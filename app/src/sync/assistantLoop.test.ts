// El ciclo del asistente en el teléfono, contra un servidor de mentira que revisa lo mismo que el de verdad:
// quién empieza, que ninguna herramienta quede sin respuesta, los topes y la versión con la que nació el hilo.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ahoraTexto, aTexto, correrTurno, mensajeDe, tocaHiloNuevo, type Correr } from './assistantLoop'
import { ErrorV2, pideV2, puedeDe, type ContentBlock, type MessageParam, type PideV2, type RespuestaV2 } from './assistantV2'
import { SOLO_OWNER } from '../data/team'

const sesion = vi.hoisted(() => ({ token: 't-1' as string | undefined }))
vi.mock('./runner', () => ({ sessionToken: async () => sesion.token }))

const uso = { modelo: 'prueba', entrada: 10, cache_leida: 100, cache_escrita: 0, salida: 5 }
const texto = (text: string): ContentBlock => ({ type: 'text', text })
const usar = (id: string, name: string, input: unknown = {}): ContentBlock => ({ type: 'tool_use', id, name, input })
const piensa: ContentBlock = { type: 'thinking', thinking: '', signature: 'firma-1' }

type Contesta = { estado: RespuestaV2['estado']; content?: ContentBlock[]; text?: string } | { status: number; error?: string }
type Paso = Contesta | ((p: PideV2, signal: AbortSignal) => Contesta | Promise<Contesta>)

let pv = 'a91c'
let pedidos: PideV2[] = []
let guion: Paso[] = []
let fallas: string[] = []

/** Lo que revisa el servidor antes de llamar a Claude. */
function revisa(p: PideV2): string | undefined {
  if (p.v !== 2 || !p.hilo.length || p.hilo.length > 80 || JSON.stringify(p.hilo).length > 200_000) return 'tamaño'
  if (p.hilo[0].role !== 'user' || p.hilo.at(-1)!.role !== 'user') return 'empieza o termina mal'
  for (const [i, m] of p.hilo.entries()) {
    if (i && p.hilo[i - 1].role === m.role) return 'dos seguidos del mismo'
    if (!m.content.length) return 'mensaje vacío'
    const pide = m.content.flatMap((b) => (b.type === 'tool_use' ? [b.id] : []))
    if (!pide.length) continue
    const sigue = p.hilo[i + 1]?.content ?? []
    if (pide.join() !== sigue.flatMap((b) => (b.type === 'tool_result' ? [b.tool_use_id] : [])).join()) return 'herramienta sin respuesta'
  }
}

beforeEach(() => {
  pv = 'a91c'; pedidos = []; guion = []; fallas = []; sesion.token = 't-1'
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    expect(url).toBe('/api/assistant')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer t-1')
    const p = JSON.parse(String(init.body)) as PideV2
    pedidos.push(p)
    const di = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
    if (p.pv && p.pv !== pv) return di({ error: 'reinicia' }, 409)
    const mal = revisa(p)
    if (mal) { fallas.push(mal); return di({ error: 'malo' }, 400) }
    const paso = guion.shift()
    if (!paso) throw new Error('el guion se acabó')
    const r = typeof paso === 'function' ? await paso(p, init.signal!) : paso
    if ('status' in r) return r.error ? di({ error: r.error }, r.status) : new Response('<html>', { status: r.status })
    const content = r.content ?? (r.text ? [texto(r.text)] : [])
    const t = r.text ?? content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n')
    return di({ v: 2, pv, estado: r.estado, text: t, uso, ...((r.estado === 'listo' || r.estado === 'sigue') && { turno: { role: 'assistant', content } }) })
  })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); expect(fallas).toEqual([]) })

const pregunta = (t = 'pasa lo de Lupita al viernes'): MessageParam => ({ role: 'user', content: [texto(t)] })
const pide = (o: Partial<PideV2> = {}): PideV2 => ({ v: 2, nivel: 'normal', puede: ['balance'], claves: 'c', resumen: 'r', hilo: [pregunta()], ...o })
const corre = (o: Partial<Correr> = {}): Correr => ({ pide: pideV2, usa: async (n) => ({ content: `resultado de ${n}` }), ahora: () => Date.now(), ...o })
const nunca = () => new AbortController().signal
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const viejo: MessageParam[] = [pregunta('hola'), { role: 'assistant', content: [piensa, texto('¿Qué hacemos?')] }]

describe('una pregunta', () => {
  it('sin herramientas: una llamada, y el hilo queda con la respuesta', async () => {
    guion = [{ estado: 'listo', text: 'Tienes 3 citas.' }]
    const p = pide()
    const v = await correrTurno(p, corre(), nunca())
    expect(v).toMatchObject({ estado: 'listo', text: 'Tienes 3 citas.', pv: 'a91c', uso: [uso] })
    expect(v.hilo).toEqual([pregunta(), { role: 'assistant', content: [texto('Tienes 3 citas.')] }])
    expect(p.hilo).toHaveLength(1)
    expect(pedidos[0]).not.toHaveProperty('cierra')
  })

  it('tres herramientas se contestan en un solo mensaje, en el orden en que se pidieron', async () => {
    guion = [{ estado: 'sigue', content: [usar('1', 'listar'), usar('2', 'proponer_cita'), usar('3', 'buscar')] }, { estado: 'listo', text: 'Va.' }]
    const v = await correrTurno(pide(), corre({
      usa: async (n) => { await espera(n === 'listar' ? 20 : 1); return n === 'buscar' ? { content: 'Hay dos Lupitas', is_error: true } : { content: n } },
    }), nunca())
    expect(v.hilo).toHaveLength(4)
    expect(v.hilo[2]).toEqual({ role: 'user', content: [
      { type: 'tool_result', tool_use_id: '1', content: 'listar' },
      { type: 'tool_result', tool_use_id: '2', content: 'proponer_cita' },
      { type: 'tool_result', tool_use_id: '3', content: 'Hay dos Lupitas', is_error: true },
    ] })
    expect(pedidos[1].pv).toBe('a91c')
  })

  it('las lecturas van juntas y las propuestas una por una, en orden', async () => {
    guion = [{ estado: 'sigue', content: [usar('1', 'proponer_venta'), usar('2', 'listar'), usar('3', 'proponer_cita'), usar('4', 'sumar')] }, { estado: 'listo', text: 'Va.' }]
    const pasos: string[] = []
    await correrTurno(pide(), corre({ usa: async (n) => { pasos.push(`+${n}`); await espera(n === 'proponer_venta' ? 10 : 3); pasos.push(`-${n}`); return { content: 'ok' } } }), nunca())
    expect(pasos.indexOf('+sumar')).toBeLessThan(pasos.indexOf('-listar'))
    expect(pasos.indexOf('+proponer_cita')).toBeGreaterThan(pasos.indexOf('-proponer_venta'))
  })

  it('los bloques de razonamiento vacíos y los campos que no conoce regresan igual', async () => {
    const raro = { ...piensa, nuevo: { a: 1 } } as ContentBlock
    const turno = [raro, { type: 'redacted_thinking', data: 'xx' } as ContentBlock, usar('1', 'listar', { que: 'citas' })]
    guion = [{ estado: 'sigue', content: turno }, { estado: 'listo', content: [piensa, texto('Listo.')] }]
    const v = await correrTurno(pide(), corre(), nunca())
    expect(pedidos[1].hilo[1]).toEqual({ role: 'assistant', content: turno })
    expect(v.hilo.at(-1)).toEqual({ role: 'assistant', content: [piensa, texto('Listo.')] })
  })

  it('lo anterior del hilo nunca cambia entre llamadas', async () => {
    guion = [{ estado: 'sigue', content: [usar('1', 'listar')] }, { estado: 'sigue', content: [usar('2', 'ver')] }, { estado: 'listo', text: 'Va.' }]
    await correrTurno(pide({ pv: 'a91c', hilo: [...viejo, pregunta()] }), corre(), nunca())
    for (const i of [1, 2]) expect(pedidos[i].hilo.slice(0, pedidos[i - 1].hilo.length)).toEqual(pedidos[i - 1].hilo)
  })

  it('a la sexta vuelta pide cerrar', async () => {
    guion = [...Array.from({ length: 5 }, (_, i): Paso => ({ estado: 'sigue', content: [usar(`${i}`, 'listar')] })), { estado: 'listo', text: 'Con lo que vi…' }]
    const v = await correrTurno(pide(), corre(), nunca())
    expect(v.estado).toBe('listo')
    expect(pedidos.map((p) => !!p.cierra)).toEqual([false, false, false, false, false, true])
    expect(v.uso).toHaveLength(6)
  })

  it('si en la última todavía quiere usar algo, no se corre', async () => {
    guion = Array.from({ length: 6 }, (_, i): Paso => ({ estado: 'sigue', content: [usar(`${i}`, 'listar')] }))
    const usa = vi.fn(async () => ({ content: 'ok' }))
    const v = await correrTurno(pide({ hilo: [...viejo, pregunta()] }), corre({ usa }), nunca())
    expect(v.estado).toBe('cortado')
    expect(v.hilo).toEqual(viejo)
    expect(usa).toHaveBeenCalledTimes(5)
  })

  it('una herramienta que truena se contesta como error y sigue', async () => {
    guion = [{ estado: 'sigue', content: [usar('1', 'ver')] }, { estado: 'listo', text: 'No pude.' }]
    const v = await correrTurno(pide(), corre({ usa: async () => { throw new Error('se cerró la base') } }), nunca())
    expect(v.hilo[2].content[0]).toMatchObject({ type: 'tool_result', is_error: true })
  })

  it('si termina sin decir nada después de proponer, invita a revisar; si no propuso, lo dice', async () => {
    guion = [{ estado: 'sigue', content: [usar('1', 'proponer_cita')] }, { estado: 'listo', content: [] }]
    const v = await correrTurno(pide(), corre(), nunca())
    expect(v.text).toBe('Revisa y confirma:')
    guion = [{ estado: 'listo', text: 'Va.' }]
    expect((await correrTurno(pide({ pv: v.pv, hilo: [...v.hilo, pregunta('otra')] }), corre(), nunca())).estado).toBe('listo')
    guion = [{ estado: 'listo', content: [] }]
    expect((await correrTurno(pide(), corre(), nunca())).text).toBe('No tengo respuesta para eso.')
  })
})

describe('muchas consultas grandes', () => {
  it('no pasa del tope del servidor: cierra antes y contesta con lo que tiene', async () => {
    const ocho = (v: number) => ({ estado: 'sigue' as const, content: Array.from({ length: 8 }, (_, i) => usar(`t${v}-${i}`, 'buscar', { texto: 'x' })) })
    for (let v = 1; v <= 5; v++) guion.push((p) => (p.cierra ? { estado: 'listo', text: 'Con lo que alcancé.' } : ocho(v)))
    guion.push({ estado: 'listo', text: 'Con lo que alcancé.' })
    const r = await correrTurno({ v: 2, nivel: 'normal', puede: ['owner'], claves: 'c', resumen: 'r', hilo: [{ role: 'user', content: [texto('hola')] }] }, { pide: pideV2, usa: async () => ({ content: `<datos>\n${'"é\n'.repeat(1_900)}</datos>` }), ahora: () => Date.now() }, new AbortController().signal)
    expect(r).toMatchObject({ estado: 'listo', text: 'Con lo que alcancé.' })
    expect(pedidos.at(-1)!.cierra).toBe(true)
  })
  it('una sola vuelta enorme también se recorta', async () => {
    guion = [{ estado: 'sigue', content: Array.from({ length: 60 }, (_, i) => usar(`t${i}`, 'buscar')) }, { estado: 'listo', text: 'Va.' }]
    const r = await correrTurno({ v: 2, nivel: 'normal', puede: ['owner'], claves: 'c', resumen: 'r', hilo: [{ role: 'user', content: [texto('hola')] }] }, { pide: pideV2, usa: async () => ({ content: 'x'.repeat(6_000) }), ahora: () => Date.now() }, new AbortController().signal)
    expect(r.estado).toBe('listo')
    expect(JSON.stringify(pedidos[1].hilo)).toContain('No cupo')
  })
})

describe('cuando algo se corta', () => {
  it.each(['cortado', 'rechazo'] as const)('%s: no corre nada y descarta la pregunta', async (estado) => {
    guion = [{ estado: 'sigue', content: [usar('1', 'listar')] }, { estado, text: '' }]
    const v = await correrTurno(pide({ hilo: [...viejo, pregunta()] }), corre(), nunca())
    expect(v.estado).toBe(estado)
    expect(v.text).not.toBe('')
    expect(v.hilo).toEqual(viejo)
    expect(v.uso).toHaveLength(2)
  })

  it('cancelar mientras contesta', async () => {
    const ctrl = new AbortController()
    guion = [{ estado: 'sigue', content: [usar('1', 'listar')] }, (_, s) => new Promise((_r, no) => { s.addEventListener('abort', () => no(s.reason)); ctrl.abort() })]
    const v = await correrTurno(pide({ hilo: [...viejo, pregunta()] }), corre(), ctrl.signal)
    expect(v).toMatchObject({ estado: 'cancelado', hilo: viejo })
  })

  it('cancelar entre dos propuestas: la primera se queda, la segunda no se prepara', async () => {
    const ctrl = new AbortController()
    guion = [{ estado: 'sigue', content: [usar('1', 'proponer_cita'), usar('2', 'proponer_venta')] }]
    const hechas: string[] = []
    const v = await correrTurno(pide(), corre({ usa: async (n) => { hechas.push(n); ctrl.abort(); return { content: 'Lista como a1' } } }), ctrl.signal)
    expect(hechas).toEqual(['proponer_cita'])
    expect(v).toMatchObject({ estado: 'cancelado', hilo: [] })
    expect(pedidos).toHaveLength(1)
  })

  it('ya cancelada no llama al servidor', async () => {
    expect((await correrTurno(pide(), corre(), AbortSignal.abort())).estado).toBe('cancelado')
    expect(pedidos).toHaveLength(0)
  })

  it('a los 45 segundos se rinde aunque el servidor no conteste', async () => {
    vi.useFakeTimers()
    guion = [{ estado: 'sigue', content: [usar('1', 'listar')] }]
    let n = 0
    const c = corre({ pide: (p, s) => (n++ ? new Promise(() => undefined) : pideV2(p, s)) })
    const r = correrTurno(pide(), c, nunca())
    await vi.advanceTimersByTimeAsync(44_900)
    let ya = false
    void r.then(() => { ya = true })
    await vi.advanceTimersByTimeAsync(50)
    expect(ya).toBe(false)
    await vi.advanceTimersByTimeAsync(100)
    expect(await r).toMatchObject({ estado: 'tardo', hilo: [] })
  })

  it('una consulta colgada tampoco lo deja esperando', async () => {
    vi.useFakeTimers()
    guion = [{ estado: 'sigue', content: [usar('1', 'cortes')] }]
    const r = correrTurno(pide(), corre({ usa: () => new Promise(() => undefined) }), nunca())
    await vi.advanceTimersByTimeAsync(45_001)
    expect((await r).estado).toBe('tardo')
  })

  it('si el teléfono se durmió y ya pasó el tiempo, no pone tarjetas tarde', async () => {
    let t = 0
    guion = [() => { t = 60_000; return { estado: 'sigue', content: [usar('1', 'proponer_venta')] } }]
    const usa = vi.fn(async () => ({ content: 'ok' }))
    expect((await correrTurno(pide(), corre({ usa, ahora: () => t }), nunca())).estado).toBe('tardo')
    expect(usa).not.toHaveBeenCalled()
  })

  it.each([
    [401, 'sin_permiso', 'error', 'sin_permiso'], [413, 'largo', 'error', 'largo'], [429, 'ocupado', 'error', 'ocupado'],
    [503, 'usa_v1', 'error', 'usa_v1'], [503, 'sin_llave', 'error', 'sin_llave'], [504, 'tardo', 'tardo', 'tardo'], [504, undefined, 'tardo', 'tardo'],
    [500, undefined, 'error', 'falla'], [503, undefined, 'error', 'falla'], [400, 'peticion', 'error', 'usa_v1'],
  ])('error %i %s', async (status, error, estado, codigo) => {
    guion = [{ status, error }]
    const v = await correrTurno(pide({ hilo: [...viejo, pregunta()] }), corre(), nunca())
    expect(v).toMatchObject({ estado, error: codigo, hilo: viejo })
    expect(v.text).toMatch(/\w/)
  })

  it('usa_v1 a media pregunta no manda al ciclo viejo: podría proponer lo mismo dos veces', async () => {
    guion = [{ estado: 'sigue', content: [usar('1', 'proponer_venta')] }, { status: 503, error: 'usa_v1' }]
    expect(await correrTurno(pide(), corre(), nunca())).toMatchObject({ estado: 'error', error: 'falla' })
  })

  it('sin red y sin sesión', async () => {
    guion = [() => { throw new TypeError('Failed to fetch') }]
    expect((await correrTurno(pide(), corre(), nunca())).estado).toBe('sin_red')
    vi.stubGlobal('navigator', { onLine: false })
    expect((await correrTurno(pide(), corre(), nunca())).estado).toBe('sin_red')
    vi.stubGlobal('navigator', { onLine: true })
    sesion.token = undefined
    expect(await correrTurno(pide(), corre(), nunca())).toMatchObject({ estado: 'error', error: 'sin_permiso' })
    expect(pedidos).toHaveLength(1)
  })
})

describe('cambió la versión del servidor', () => {
  const con: MessageParam[] = [
    pregunta('¿qué citas hay?'),
    { role: 'assistant', content: [piensa, usar('v1', 'listar'), usar('v2', 'proponer_cita')] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'v1', content: '<datos>muchas</datos>' }, { type: 'tool_result', tool_use_id: 'v2', content: 'Lista como a1: Cita' }] },
    { role: 'assistant', content: [piensa, texto('Te dejé una.')] },
  ]

  it('pasa el chat a texto y reintenta una sola vez', async () => {
    guion = [{ estado: 'listo', text: 'Va.' }]
    const v = await correrTurno(pide({ pv: 'vieja', hilo: [...con, pregunta()] }), corre(), nunca())
    expect(pedidos).toHaveLength(2)
    expect(pedidos[1]).not.toHaveProperty('pv')
    const plano = JSON.stringify(pedidos[1].hilo)
    expect(plano).not.toMatch(/thinking|tool_use|muchas/)
    expect(plano).toContain('Lista como a1')
    expect(v).toMatchObject({ estado: 'listo', pv: 'a91c' })
  })

  it('si otra vez cambia, ya no insiste, y el hilo queda en texto', async () => {
    const c = corre({ pide: vi.fn(async () => { throw new ErrorV2('reinicia') }) })
    const v = await correrTurno(pide({ pv: 'vieja', hilo: [...con, pregunta()] }), c, nunca())
    expect(c.pide).toHaveBeenCalledTimes(2)
    expect(v).toMatchObject({ estado: 'error', error: 'reinicia', hilo: aTexto(con) })
    expect(v.pv).toBeUndefined()
  })

  it('a media pregunta conserva lo que ya leyó y propuso, para no proponerlo otra vez', async () => {
    guion = [
      () => ({ estado: 'sigue', content: [piensa, usar('1', 'listar'), usar('2', 'proponer_cita')] }),
      { estado: 'listo', text: 'Ya está.' },
    ]
    const v = await correrTurno(pide(), corre({ usa: async (n) => { pv = 'nueva'; return { content: n === 'listar' ? 'cita del viernes' : 'Lista como a1: Cita con Lupita' } } }), nunca())
    expect(pedidos).toHaveLength(3)
    const plano = JSON.stringify(pedidos[2].hilo)
    expect(plano).toContain('cita del viernes')
    expect(plano).toContain('Lista como a1')
    expect(plano).not.toMatch(/tool_use|thinking/)
    expect(v).toMatchObject({ estado: 'listo', pv: 'nueva' })
  })
})

describe('la petición', () => {
  it('recorta de más sin partir un renglón y no manda la sesión en el cuerpo', async () => {
    guion = [{ estado: 'listo', text: 'Va.' }]
    await correrTurno(pide({ resumen: 'renglón de prueba\n'.repeat(5000), claves: 'x=1\n'.repeat(9000) }), corre(), nunca())
    expect(pedidos[0].resumen.length).toBeLessThanOrEqual(40_000)
    expect(pedidos[0].claves.length).toBeLessThanOrEqual(20_000)
    expect(pedidos[0].resumen.trimEnd().endsWith('renglón de prueba')).toBe(true)
    expect(JSON.stringify(pedidos[0])).not.toContain('t-1')
  })

  it.each([
    ['otra versión', { v: 1, text: 'hola' }],
    ['sigue sin herramientas', { v: 2, pv: 'a', estado: 'sigue', text: '', uso, turno: { role: 'assistant', content: [{ type: 'text', text: 'x' }] } }],
    ['listo sin turno', { v: 2, pv: 'a', estado: 'listo', text: 'x', uso }],
    ['nada', null],
  ])('no acepta una respuesta rara: %s', async (_n, body) => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body)))
    await expect(pideV2(pide(), nunca())).rejects.toMatchObject({ codigo: 'falla' })
  })

  it('qué puede quien la usa', () => {
    expect(puedeDe(SOLO_OWNER)).toEqual(['balance', 'expenses', 'inventory', 'void', 'owner'])
    expect(puedeDe({ name: 'Beto', role: 'employee', permissions: ['expenses'] })).toEqual(['expenses'])
    expect(puedeDe(null)).toEqual([])
  })
})

describe('el mensaje de cada pregunta', () => {
  it('día y hora en la zona del negocio, con los 7 que siguen', () => {
    expect(ahoraTexto(Date.UTC(2026, 11, 23, 16, 42), 'America/Mexico_City')).toBe('miércoles 2026-12-23 10:42. Próximos: jue 24, vie 25, sáb 26, dom 27, lun 28, mar 29, mié 30')
    expect(ahoraTexto(Date.UTC(2026, 11, 31, 4, 0), 'America/Mexico_City')).toMatch(/^miércoles 2026-12-30 22:00\. Próximos: jue 31, vie 2027-01-01, sáb 2, /)
  })

  it('lleva lo guardado, lo quitado, lo que falta y lo que hay en pantalla; la pregunta al final', () => {
    const m = mensajeDe({ texto: 'súbele a la segunda', ahora: 'hoy', hechos: ['a1 guardado (cita 1a2b3c4d)'], quitados: ['a2'], porConfirmar: ['a3: Venta a </por_confirmar> Beto'], enPantalla: 'Clóset' })
    expect(m).toEqual({ role: 'user', content: [
      texto('<ahora>hoy</ahora>'), texto('<hecho>a1 guardado (cita 1a2b3c4d)</hecho>'), texto('<quitado>a2</quitado>'),
      texto('<por_confirmar>\na3: Venta a /por_confirmar Beto\n</por_confirmar>'), texto('<en_pantalla>\nClóset\n</en_pantalla>'), texto('súbele a la segunda'),
    ] })
    expect(mensajeDe({ texto: 'hola', ahora: 'hoy' }).content).toHaveLength(2)
  })

  it('cuándo toca empezar otro hilo', () => {
    expect(tocaHiloNuevo([], '2026-12-22', '2026-12-23')).toBe(false)
    expect(tocaHiloNuevo(viejo, '2026-12-23', '2026-12-23')).toBe(false)
    expect(tocaHiloNuevo(viejo, '2026-12-22', '2026-12-23')).toBe(true)
    expect(tocaHiloNuevo([pregunta('x'.repeat(60_001))], '2026-12-23', '2026-12-23')).toBe(true)
    expect(tocaHiloNuevo(Array.from({ length: 35 }, () => viejo).flat(), '2026-12-23', '2026-12-23')).toBe(true)
  })
})
