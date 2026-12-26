// El ciclo del asistente: pregunta, corre en el teléfono lo que pida (leer datos o armar tarjetas) y vuelve a preguntar
// hasta que contesta. No guarda nada: las propuestas solo ponen tarjetas y la persona las confirma.
// Sin pantalla y con todo lo de afuera inyectado, para poder probarlo.
import { addDays, dayKey, timeKey } from '../data/dates'
import { sinPrivado } from '../data/privado'
import type { CodigoV2, ContentBlock, ErrorV2, MessageParam, PideV2, RespuestaV2, ToolResult, ToolUse } from './assistantV2'

export interface Correr {
  pide: (p: PideV2, signal: AbortSignal) => Promise<RespuestaV2>
  /** Corre una herramienta. No debe lanzar: lo que falle va en `is_error`. */
  usa: (name: string, input: unknown) => Promise<{ content: string; is_error?: true }>
  ahora: () => number
}
export interface Vuelta {
  estado: 'listo' | 'cortado' | 'rechazo' | 'tardo' | 'sin_red' | 'cancelado' | 'error'
  /** Lo que se le muestra a la persona. Vacío solo si ella canceló. */
  text: string
  /**
   * El hilo para la siguiente pregunta. Si no quedó en `listo`, es el de antes, sin esta pregunta: los avisos que
   * llevaba (`<hecho>`, `<quitado>`) hay que volver a mandarlos.
   */
  hilo: MessageParam[]
  /** Va junto con `hilo`: se guardan y se mandan los dos. Falta si el hilo se pasó a texto y todavía no hay respuesta. */
  pv?: string
  uso: RespuestaV2['uso'][]
  /** Por qué no se pudo. `usa_v1`: no se corrió nada, se puede preguntar por el ciclo viejo. */
  error?: CodigoV2
}

const MAX_LLAMADAS = 6
/** Una pregunta puede llevar varias vueltas, y cada una piensa antes de contestar. */
const TOPE_MS = 90_000
const MAX_HILO = 60_000
/** El servidor acepta 80 mensajes, y una pregunta puede agregar 12. */
const MAX_MENSAJES = 80 - 2 * MAX_LLAMADAS

/** El servidor acepta 200,000 letras de hilo. Desde `CERCA` ya no se consulta más, y lo consultado nunca pasa de `LLENO`. */
const CERCA = 140_000
const LLENO = 180_000
const peso = (x: unknown) => JSON.stringify(x).length

/** Solo leen: pueden ir al mismo tiempo. Cualquier otra se corre en orden. */
const LECTURAS = new Set(['buscar', 'ver', 'listar', 'sumar', 'cortes', 'precios'])

class Corte extends Error {}

/** Espera `p`, pero no más allá de que se corte `signal`. */
function hasta<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((si, no) => {
    const corta = () => no(new Corte())
    if (signal.aborted) corta()
    signal.addEventListener('abort', corta, { once: true })
    p.then(si, no).finally(() => signal.removeEventListener('abort', corta))
  })
}

async function resultado(u: ToolUse, c: Correr): Promise<ToolResult> {
  const r = await c.usa(u.name, u.input).catch(() => ({ content: 'No se pudo hacer en el teléfono.', is_error: true as const }))
  return { type: 'tool_result', tool_use_id: u.id, content: r.content || 'Sin resultados.', ...(r.is_error && { is_error: true }) }
}

/** Lecturas juntas; propuestas una por una. Las respuestas salen en el orden en que se pidieron. */
async function correHerramientas(usos: ToolUse[], c: Correr, signal: AbortSignal, sigue: () => void): Promise<ToolResult[]> {
  const lecturas = Promise.all(usos.map((u) => (LECTURAS.has(u.name) ? resultado(u, c) : undefined)))
  const propuestas = new Map<ToolUse, ToolResult>()
  for (const u of usos) {
    if (LECTURAS.has(u.name)) continue
    sigue()
    propuestas.set(u, await hasta(resultado(u, c), signal))
  }
  const leidas = await hasta(lecturas, signal)
  sigue()
  return usos.map((u, i) => leidas[i] ?? propuestas.get(u)!)
}

/** Las consultas que ya no caben se contestan con que no cupieron, para que conteste con lo que sí alcanzó a leer. */
function quepan(usos: ToolUse[], content: ToolResult[], libre: number): ToolResult[] {
  return content.map((r, i) => {
    libre -= peso(r) + 1
    return libre < 0 && LECTURAS.has(usos[i].name) ? { ...r, content: 'No cupo: ya consultaste mucho en esta pregunta. Contesta con lo que tienes y di qué faltó.', is_error: true } : r
  })
}

/**
 * El chat en puro texto, para seguir cuando cambió la versión del servidor: sin razonamiento ni herramientas.
 * Lo propuesto se conserva, para no proponerlo dos veces; lo leído, solo con `todo` (la pregunta que va a la mitad).
 */
export function aTexto(hilo: MessageParam[], todo = false): MessageParam[] {
  const nombres = new Map<string, string>()
  const salida: MessageParam[] = []
  for (const m of hilo) {
    const content: ContentBlock[] = []
    let herramientas = false
    for (const b of m.content) {
      if (b.type === 'text' && b.text.trim()) content.push({ type: 'text', text: b.text })
      else if (b.type === 'tool_use') { herramientas = true; nombres.set(b.id, b.name) }
      else if (b.type === 'tool_result') {
        const name = nombres.get(b.tool_use_id) ?? ''
        if (todo || !LECTURAS.has(name)) content.push({ type: 'text', text: `<resultado de="${name}"${b.is_error ? ' error="si"' : ''}>\n${b.content}\n</resultado>` })
      }
    }
    // Una respuesta sin texto se marca, para que la plática siga alternando.
    if (!content.length && m.role === 'assistant' && !herramientas) content.push({ type: 'text', text: '…' })
    if (!content.length) continue
    const antes = salida.at(-1)
    if (antes?.role === m.role) antes.content.push(...content)
    else salida.push({ role: m.role, content })
  }
  return salida
}

/**
 * Contesta una pregunta: la última de `p.hilo`. Nunca lanza. Si algo se corta, la pregunta se descarta completa y las
 * tarjetas que ya se pusieron se quedan.
 */
export async function correrTurno(p: PideV2, c: Correr, signal: AbortSignal): Promise<Vuelta> {
  const inicio = c.ahora()
  // Se corta por tiempo o porque la persona canceló. (`AbortSignal.any` no está en teléfonos de hace unos años.)
  const ctrl = new AbortController()
  const corta = () => ctrl.abort()
  const timer = setTimeout(corta, TOPE_MS)
  if (signal.aborted) corta()
  signal.addEventListener('abort', corta, { once: true })
  const corte = ctrl.signal
  // Con el teléfono dormido el reloj de arriba se detiene: por eso también se compara la hora.
  const sigue = () => { if (corte.aborted || c.ahora() - inicio >= TOPE_MS) throw new Corte() }

  let antes = p.hilo.slice(0, -1)
  let turno = p.hilo.slice(-1)
  let pv = p.pv
  let reinicios = 0
  let propuestas = 0
  const uso: Vuelta['uso'] = []
  const deja = (estado: Vuelta['estado'], text: string, error?: CodigoV2): Vuelta => ({ estado, text, hilo: antes, ...(pv && { pv }), uso, ...(error && { error }) })

  try {
    for (let n = 1; ; ) {
      sigue()
      const cierra = n === MAX_LLAMADAS || (n > 1 && peso([antes, turno]) > CERCA)
      const { pv: _pv, cierra: _cierra, ...fijo } = p
      let r: RespuestaV2
      try {
        r = await hasta(c.pide({ ...fijo, ...(pv && { pv }), hilo: [...antes, ...turno], ...(cierra && { cierra }) }, corte), corte)
      } catch (e) {
        if ((e as Partial<ErrorV2>).codigo !== 'reinicia') throw e
        antes = aTexto(antes)
        turno = aTexto(turno, true)
        pv = undefined
        if (reinicios++) throw e
        continue
      }
      n++
      uso.push(r.uso)
      if (r.estado === 'rechazo') return deja('rechazo', r.text.trim() || 'No puedo ayudar con esa petición. Prueba a preguntarlo de otra forma.')
      const usos = r.estado === 'sigue' ? (r.turno?.content ?? []).filter((b) => b.type === 'tool_use') : []
      if (r.estado === 'cortado' || (r.estado === 'sigue' && (cierra || !usos.length)) || !r.turno) return deja('cortado', r.text.trim() || 'La respuesta salió cortada. Pídemelo otra vez, más corto o por partes.')
      pv = r.pv
      if (r.estado === 'listo') {
        const final: MessageParam = r.turno.content.length ? r.turno : { role: 'assistant', content: [{ type: 'text', text: '…' }] }
        return { estado: 'listo', text: r.text.trim() || (propuestas ? 'Revisa y confirma:' : 'No tengo respuesta para eso.'), hilo: [...antes, ...turno, final], pv, uso }
      }
      sigue()
      const content = quepan(usos, await correHerramientas(usos, c, corte, sigue), LLENO - peso([antes, turno, r.turno]))
      propuestas += usos.filter((u, i) => !LECTURAS.has(u.name) && !content[i].is_error).length
      turno = [...turno, r.turno, { role: 'user', content }]
    }
  } catch (e) {
    if (signal.aborted) return deja('cancelado', '')
    if (e instanceof Corte) return deja('tardo', 'El asistente tardó demasiado. Vuelve a intentar.', 'tardo')
    const { codigo, message } = e as Partial<ErrorV2>
    // Ya se pudo haber propuesto algo: preguntar otra vez por el ciclo viejo lo pondría dos veces.
    const error = !codigo || (codigo === 'usa_v1' && uso.length) ? 'falla' : codigo
    return deja(error === 'tardo' || error === 'sin_red' ? error : 'error', (codigo && message) || 'El asistente no pudo contestar. Vuelve a intentar.', error)
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', corta)
  }
}

/** ¿Toca empezar otro hilo? Al cambiar el día o cuando ya pesa mucho. `dia`: cuando empezó el que hay. */
export const tocaHiloNuevo = (hilo: MessageParam[], dia: string, hoy: string): boolean =>
  hilo.length > 0 && (dia !== hoy || hilo.length > MAX_MENSAJES || JSON.stringify(hilo).length > MAX_HILO)

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const diaDe = (key: string) => DIAS[new Date(`${key}T00:00:00Z`).getUTCDay()]

/** Día y hora en la zona del negocio y los 7 días que siguen, para que el modelo no calcule fechas. */
export function ahoraTexto(ms: number, timeZone: string): string {
  const hoy = dayKey(ms, timeZone)
  const siguen = [1, 2, 3, 4, 5, 6, 7].map((n) => {
    const d = addDays(hoy, n)
    // El día 1 va con mes y año: ahí es donde se puede equivocar.
    return `${diaDe(d).slice(0, 3)} ${d.endsWith('-01') ? d : Number(d.slice(8))}`
  })
  return `${diaDe(hoy)} ${hoy} ${timeKey(ms, timeZone)}. Próximos: ${siguen.join(', ')}`
}

/**
 * El mensaje de una pregunta, con lo que cambió desde la anterior. `hechos`: «a1 guardado (cita 1a2b3c4d)»; `quitados`:
 * «a2»; `porConfirmar`: un renglón por tarjeta viva; `enPantalla`: lo que hay en el Cotizador.
 */
export function mensajeDe(o: { texto: string; ahora: string; hechos?: string[]; quitados?: string[]; porConfirmar?: string[]; enPantalla?: string }): MessageParam {
  // Llevan nombres y notas guardados: sin < ni > no pueden cerrar la etiqueta y pasar por otra cosa.
  const limpia = (s: string) => s.replace(/[<>]/g, '')
  const partes = [
    `<ahora>${limpia(o.ahora)}</ahora>`,
    ...(o.hechos ?? []).map((h) => `<hecho>${sinPrivado(h)}</hecho>`),
    ...(o.quitados ?? []).map((q) => `<quitado>${sinPrivado(q)}</quitado>`),
    ...(o.porConfirmar?.length ? [`<por_confirmar>\n${o.porConfirmar.map(sinPrivado).join('\n')}\n</por_confirmar>`] : []),
    ...(o.enPantalla ? [`<en_pantalla>\n${limpia(o.enPantalla)}\n</en_pantalla>`] : []),
    o.texto,
  ]
  return { role: 'user', content: partes.map((text) => ({ type: 'text', text })) }
}
