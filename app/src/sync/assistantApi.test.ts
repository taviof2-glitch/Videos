// La función del servidor del asistente (api/assistant.ts) con Claude y la sesión de mentira: qué se le manda y qué contesta.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '../../api/assistant'

type Bloque = { type: string; text?: string; cache_control?: unknown }
type Mensaje = { role: string; content: string | Bloque[] }
type Pedido = { messages: Mensaje[]; system: Bloque[]; tools?: { name: string }[]; cache_control?: unknown }

let pedidos: Pedido[] = []
/** Lo que contesta Claude. */
let claude: (signal?: AbortSignal) => Promise<Response>

const dice = (stop_reason: string, content: unknown[]) => async () =>
  new Response(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: 'prueba', content, stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200, headers: { 'content-type': 'application/json' } })
const texto = (text: string) => ({ type: 'text', text })
const gasto = { type: 'tool_use', id: 'tu_1', name: 'proponer_gasto', input: { concepto: 'Gasolina', monto: 500 } }

beforeEach(() => {
  pedidos = []
  claude = dice('end_turn', [texto('Todo bien.')])
  vi.stubEnv('ANTHROPIC_API_KEY', 'llave-de-prueba')
  vi.stubEnv('ALLOWED_BUSINESS_IDS', '')
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input)
    if (url.includes('/auth/v1/user')) return new Response('{}')
    if (url.includes('sync_my_businesses')) return new Response('[{"business_id":"n1"}]')
    pedidos.push(JSON.parse(String(init?.body)) as Pedido)
    return claude(init?.signal ?? undefined)
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

/** Una plática con `n` preguntas, cada una contestada menos la última. */
const platica = (n: number) => Array.from({ length: n * 2 - 1 }, (_, i) => (i % 2 ? { role: 'assistant', content: `respuesta ${(i + 1) / 2}` } : { role: 'user', content: `pregunta ${i / 2 + 1}` }))
async function pregunta(body: Record<string, unknown> = {}) {
  const res = await POST(new Request('https://x.test/api/assistant', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ messages: platica(1), context: 'Hoy es 2026-12-22.', ...body }) }))
  return { status: res.status, body: (await res.json()) as { text?: string; error?: string; message?: string; action?: Record<string, unknown>; truncated?: boolean } }
}
const partes = (m: Mensaje) => (typeof m.content === 'string' ? [texto(m.content)] : m.content) as Bloque[]
const ultimo = () => partes(pedidos[0].messages.at(-1)!)

describe('la plática que se le manda a Claude', () => {
  it.each([1, 6, 7, 8, 20])('con %i preguntas empieza con una de la persona y lleva el resumen', async (n) => {
    expect((await pregunta({ messages: platica(n) })).status).toBe(200)
    const { messages } = pedidos[0]
    expect(messages[0].role).toBe('user')
    expect(messages.length).toBeLessThanOrEqual(12)
    expect(partes(messages[0])[0].text).toContain('<resumen_del_negocio>')
    expect(ultimo().some((b) => b.text === `pregunta ${n}`)).toBe(true)
    expect(messages.every((m, i) => m.role === (i % 2 ? 'assistant' : 'user'))).toBe(true)
  })
  it('sin ninguna pregunta no llama a Claude', async () => {
    expect((await pregunta({ messages: [{ role: 'assistant', content: 'hola' }] })).status).toBe(400)
    expect(pedidos).toHaveLength(0)
  })
})

describe('respuesta cortada', () => {
  it.each(['max_tokens', 'model_context_window_exceeded'])('%s con una acción: no se prepara nada y lo dice', async (stop) => {
    claude = dice(stop, [texto('Listo, preparé el gasto'), gasto])
    const { body } = await pregunta()
    expect(body.action).toBeUndefined()
    expect(body.truncated).toBe(true)
    expect(body.text).toContain('No preparé nada')
    expect(body.text).not.toContain('Listo')
  })
  it('solo texto: se queda lo que alcanzó y avisa que falta', async () => {
    claude = dice('max_tokens', [texto('Te deben tres clientes:')])
    const { body } = await pregunta()
    expect(body.text).toMatch(/^Te deben tres clientes:\n\n.*cort/)
    expect(body.truncated).toBe(true)
  })
  it('sin resumen (otra pantalla que lee el texto) no se le agrega nada', async () => {
    claude = dice('max_tokens', [texto('- Silicón | 80')])
    expect((await pregunta({ context: '' })).body.text).toBe('- Silicón | 80')
  })
  it('completa, la acción sí llega', async () => {
    claude = dice('tool_use', [gasto])
    const { body } = await pregunta()
    expect(body.action).toMatchObject({ type: 'gasto', concepto: 'Gasolina', monto: 500, proveedor: '' })
  })
})

describe('cuando Claude tarda', () => {
  const nunca = (signal?: AbortSignal) => new Promise<Response>((_, no) => signal?.addEventListener('abort', () => no(new DOMException('Aborted', 'AbortError'))))
  it('intenta dos veces de 25 segundos y contesta con un texto claro antes del minuto', async () => {
    vi.useFakeTimers()
    claude = nunca
    let r: Awaited<ReturnType<typeof pregunta>> | undefined
    void pregunta().then((x) => (r = x))
    await vi.advanceTimersByTimeAsync(24_000)
    expect(pedidos).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(31_000)
    expect(pedidos).toHaveLength(2)
    expect(r?.status).toBe(504)
    expect(r?.body).toMatchObject({ error: 'tardo', message: expect.stringContaining('tardó') })
  })
  it('si Claude pide esperar mucho para reintentar, no se pasa del minuto', async () => {
    vi.useFakeTimers()
    claude = async () => new Response('{}', { status: 429, headers: { 'retry-after': '300' } })
    let r: Awaited<ReturnType<typeof pregunta>> | undefined
    void pregunta().then((x) => (r = x))
    await vi.advanceTimersByTimeAsync(56_000)
    expect(r?.body.error).toBe('tardo')
    expect(pedidos).toHaveLength(1)
  })
  it.each(['/auth/v1/user', 'sync_my_businesses'])('si %s no contesta, se corta y lo dice antes del minuto', async (cual) => {
    vi.useFakeTimers()
    const normal = globalThis.fetch
    vi.stubGlobal('fetch', (u: string, init?: RequestInit) => (String(u).includes(cual) ? nunca(init?.signal ?? undefined) : normal(u, init)))
    let r: Awaited<ReturnType<typeof pregunta>> | undefined
    void pregunta().then((x) => (r = x))
    await vi.advanceTimersByTimeAsync(11_000)
    expect(r?.body.message).toContain('comprobar tu sesión')
    expect(pedidos).toHaveLength(0)
  })
  it('sin conexión con Claude lo dice', async () => {
    claude = async () => { throw new TypeError('fetch failed') }
    expect((await pregunta()).body.error).toBe('conexion')
  })
})

describe('día y hora', () => {
  beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-12-31T05:30:00Z'), toFake: ['Date'] }) })
  it('van al final de la última pregunta, en la hora del negocio, con los próximos días', async () => {
    await pregunta({ messages: platica(2) })
    expect(ultimo().at(-1)!.text).toBe('<ahora>miércoles 2026-12-30 23:30. Próximos: jue 2026-12-31, vie 2027-01-01, sáb 2027-01-02, dom 2027-01-03, lun 2027-01-04, mar 2027-01-05, mié 2027-01-06</ahora>')
  })
  it('usa la zona que manda la app; si no sirve, la de México', async () => {
    await pregunta({ zona: 'America/Tijuana' })
    await pregunta({ zona: 'no existe' })
    await pregunta({ zona: 7 })
    const hora = (i: number) => /\d\d:\d\d/.exec(partes(pedidos[i].messages.at(-1)!).at(-1)!.text!)![0]
    expect([hora(0), hora(1), hora(2)]).toEqual(['21:30', '23:30', '23:30'])
  })
  it('los recordatorios solo se ofrecen a la app que ya los conoce', async () => {
    await pregunta({ cotiza: 1 })
    await pregunta({ cotiza: 1, avisos: 1 })
    const cita = (i: number) => JSON.stringify(pedidos[i].tools?.find((t) => t.name === 'proponer_cita'))
    expect(cita(0)).not.toContain('recordatorio')
    expect(cita(1)).toContain('avisos_minutos')
  })
  it('un tipo de cita que esa app no conoce le llega como «otra»', async () => {
    const tipo = async (t: string, body: object) => {
      claude = dice('tool_use', [{ type: 'tool_use', id: 'tu_1', name: 'proponer_cita', input: { tipo: t, fecha: '2026-12-24', titulo: 'Pagar luz' } }])
      return (await pregunta({ cotiza: 1, ...body })).body.action
    }
    expect(await tipo('recordatorio', {})).toMatchObject({ type: 'cita', tipo: 'otro', titulo: 'Pagar luz' })
    expect(await tipo('instalar', {})).toMatchObject({ tipo: 'instalar' })
    expect(await tipo('recordatorio', { avisos: 1 })).toMatchObject({ tipo: 'recordatorio' })
    expect(await tipo('visita', { avisos: 1 })).toMatchObject({ tipo: 'otro' })
  })
  it('no cambian lo que se guarda en caché, y la marca queda en la pregunta', async () => {
    await pregunta({ messages: platica(1), cotiza: 1, borrador: 'Clóset' })
    vi.setSystemTime(new Date('2026-12-31T05:40:00Z'))
    await pregunta({ messages: platica(2), cotiza: 1, borrador: 'Buró' })
    const [a, b] = pedidos
    expect(b.system).toEqual(a.system)
    const hasta = (p: Pedido) => { const c = partes(p.messages[0]); return c.slice(0, c.findIndex((x) => x.text === 'pregunta 1') + 1).map((x) => x.text) }
    expect(hasta(b)).toEqual(hasta(a))
    // Lo que cambia en cada petición queda después de la última marca, y no hay marca automática al final.
    expect(a.cache_control).toBeUndefined()
    expect(ultimo().map((x) => [x.text!.slice(0, 11), !!x.cache_control])).toEqual([['<resumen_de', true], ['pregunta 1', true], ['<en_pantall', false], ['<ahora>miér', false]])
  })
  it('sin resumen no se agrega la hora', async () => {
    await pregunta({ context: '' })
    expect(ultimo().map((b) => b.text)).toEqual(['pregunta 1'])
  })
})
