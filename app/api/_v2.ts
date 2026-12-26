// Asistente nuevo (`v: 2`): el ciclo corre en el teléfono, que es donde están los datos. Aquí solo se revisa la petición
// y se hace UNA llamada a Claude. Lo que pide Claude (consultar, proponer) lo hace el teléfono y vuelve a llamar.
// Se apaga con ASISTENTE_V2=0 en Vercel: contesta `usa_v1` y la app usa el de antes.
import { createHash } from 'node:crypto'
import Anthropic from '@anthropic-ai/sdk'
import { allowed } from './_auth.js'
import { SYSTEM_V2 } from './_promptV2.js'
import { NAMES_V2, PUEDE, toolsV2, type Puede } from './_toolsV2.js'

const MODELO = 'claude-sonnet-5-6'
const MAX_TOKENS = 8000
/** Esfuerzo y cuánto se espera cada intento. Siempre piensa antes de contestar: cortarlo pronto y repetirlo sería empezar de nuevo. */
const NIVEL = { normal: { effort: 'medium', ms: 40_000 }, pensar: { effort: 'high', ms: 45_000 } } as const
/** Todo, con sesión y reintento, antes de los 60 s en que Vercel apaga la función. */
const TOPE_MS = 54_000
const MAX = { mensajes: 80, hilo: 200_000, claves: 20_000, resumen: 40_000 }

type Nivel = keyof typeof NIVEL
interface Pide { pv?: string; nivel: Nivel; puede: Puede[]; claves: string; resumen: string; hilo: Anthropic.MessageParam[]; cierra: boolean; pantallas: boolean }
export interface RespuestaV2 {
  v: 2
  pv: string
  estado: 'sigue' | 'listo' | 'cortado' | 'rechazo'
  text: string
  /** Se guarda sin tocar, con sus bloques `thinking` aunque estén vacíos. No viene si se cortó: no se corre nada. */
  turno?: { role: 'assistant'; content: Anthropic.ContentBlock[] }
  uso: { modelo: string; entrada: number; cache_leida: number; cache_escrita: number; salida: number }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
const ERRORES = {
  malo: [400, 'La petición no es válida.'],
  sin_permiso: [401, 'Entra a tu cuenta en «Cuenta y nube» para usar el asistente.'],
  reinicia: [409, 'El asistente se actualizó. Vuelve a preguntar.'],
  largo: [413, 'La conversación ya es muy larga. Empieza una nueva.'],
  ocupado: [429, 'Hay muchas preguntas a la vez. Espera un momento e intenta de nuevo.'],
  servidor: [502, 'El asistente no pudo contestar. Intenta de nuevo en un momento.'],
  usa_v1: [503, 'Se usa el asistente anterior.'],
  sin_llave: [503, 'El asistente todavía no está activado: falta la llave de Anthropic en el servidor.'],
  llave: [503, 'La llave de Anthropic del servidor no es válida. Revísala en Vercel.'],
  tardo: [504, 'El asistente tardó demasiado. No se guardó nada; vuelve a intentar.'],
} as const
type Falla = keyof typeof ERRORES
const falla = (f: Falla) => json({ error: f, message: ERRORES[f][1] }, ERRORES[f][0])

// --- Sesión: se recuerda 3 minutos para no preguntarle a la nube en cada vuelta. Nunca el token, solo su huella. ---
const RECUERDA_MS = 3 * 60_000
const MAX_SESIONES = 100
const sesiones = new Map<string, number>()
async function conPermiso(token: string): Promise<boolean> {
  const huella = createHash('sha256').update(token).digest('hex')
  const vence = sesiones.get(huella)
  if (vence && vence > Date.now()) return true
  sesiones.delete(huella)
  if (!(await allowed(token))) return false
  if (sesiones.size >= MAX_SESIONES) sesiones.delete(sesiones.keys().next().value!)
  sesiones.set(huella, Date.now() + RECUERDA_MS)
  return true
}

/** Con qué instrucciones, herramientas y modelo nació el hilo. Si cambia algo, su razonamiento guardado ya no vale. */
export const versionDe = (puede: readonly Puede[], pantallas = true) => createHash('sha256').update(JSON.stringify([MODELO, SYSTEM_V2, toolsV2(puede, pantallas)])).digest('hex').slice(0, 8)

// --- Revisión de lo que manda el teléfono ---
/** Sin medios emojis: un texto cortado a la mitad de uno hace que la API rechace todo. Siempre igual, para no romper la caché. */
export const entero = (s: string) => s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
type Obj = Record<string, unknown>
const esObj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x)
const lleno = (x: unknown): x is string => typeof x === 'string' && x.trim() !== ''

/** Un mensaje de la persona, rehecho solo con lo permitido. Los resultados van antes que el texto, como lo pide la API. */
function deLaPersona(content: unknown): (Anthropic.TextBlockParam | Anthropic.ToolResultBlockParam)[] | undefined {
  const bloques = typeof content === 'string' ? [{ type: 'text', text: content }] : content
  if (!Array.isArray(bloques) || !bloques.length) return undefined
  const out: (Anthropic.TextBlockParam | Anthropic.ToolResultBlockParam)[] = []
  for (const b of bloques as unknown[]) {
    if (!esObj(b)) return undefined
    if (b.type === 'text' && typeof b.text === 'string' && lleno(entero(b.text))) out.push({ type: 'text', text: entero(b.text) })
    else if (b.type === 'tool_result' && lleno(b.tool_use_id) && out.at(-1)?.type !== 'text') {
      const partes = typeof b.content === 'string' ? [b.content] : Array.isArray(b.content) ? (b.content as unknown[]).map((x) => (esObj(x) && x.type === 'text' ? x.text : undefined)) : []
      if (!partes.length || !partes.every((x): x is string => typeof x === 'string')) return undefined
      out.push({ type: 'tool_result', tool_use_id: b.tool_use_id, content: entero(partes.join('\n')), ...(b.is_error === true && { is_error: true }) })
    } else return undefined
  }
  return out
}

/** Lo que contestó Claude antes: se revisa y se regresa tal cual, sin tocarlo, porque su razonamiento va firmado. */
function delAsistente(content: unknown): Anthropic.MessageParam['content'] | undefined {
  if (typeof content === 'string') return lleno(content) ? content : undefined
  if (!Array.isArray(content) || !content.length) return undefined
  const bien = (content as unknown[]).every((b) => {
    if (!esObj(b) || 'cache_control' in b) return false
    if (b.type === 'text') return typeof b.text === 'string'
    if (b.type === 'thinking') return typeof b.thinking === 'string' && typeof b.signature === 'string'
    if (b.type === 'redacted_thinking') return typeof b.data === 'string'
    return b.type === 'tool_use' && lleno(b.id) && typeof b.name === 'string' && NAMES_V2.has(b.name) && esObj(b.input)
  })
  return bien ? (content as Anthropic.ContentBlockParam[]) : undefined
}

function revisa(b: Obj): Pide | Falla {
  if ('system' in b || typeof b.nivel !== 'string' || !Object.hasOwn(NIVEL, b.nivel)) return 'malo'
  if (typeof b.claves !== 'string' || typeof b.resumen !== 'string' || !Array.isArray(b.puede) || !Array.isArray(b.hilo) || !b.hilo.length) return 'malo'
  if ((b.pv !== undefined && typeof b.pv !== 'string') || (b.cierra !== undefined && typeof b.cierra !== 'boolean')) return 'malo'
  if (!b.puede.every((p) => (PUEDE as readonly unknown[]).includes(p))) return 'malo'
  if (b.claves.length > MAX.claves || b.resumen.length > MAX.resumen || b.hilo.length > MAX.mensajes || JSON.stringify(b.hilo).length > MAX.hilo) return 'largo'

  const hilo: Anthropic.MessageParam[] = []
  /** Las herramientas que pidió el mensaje anterior: el que sigue tiene que contestarlas todas. */
  let esperan: string[] = []
  for (const m of b.hilo as unknown[]) {
    if (!esObj(m)) return 'malo'
    if (m.role === 'user') {
      const content = deLaPersona(m.content)
      if (!content) return 'malo'
      const contestadas = content.flatMap((x) => (x.type === 'tool_result' ? [x.tool_use_id] : []))
      if (contestadas.length !== esperan.length || !esperan.every((id) => contestadas.includes(id))) return 'malo'
      esperan = []
      hilo.push({ role: 'user', content })
    } else if (m.role === 'assistant' && hilo.length && !esperan.length) {
      const content = delAsistente(m.content)
      if (!content) return 'malo'
      esperan = typeof content === 'string' ? [] : content.flatMap((x) => (x.type === 'tool_use' ? [x.id] : []))
      if (new Set(esperan).size !== esperan.length) return 'malo'
      hilo.push({ role: 'assistant', content })
    } else return 'malo'
  }
  if (hilo.at(-1)!.role !== 'user') return 'malo'
  return { pv: b.pv as string | undefined, nivel: b.nivel as Nivel, puede: b.puede as Puede[], claves: entero(b.claves), resumen: entero(b.resumen), hilo, cierra: b.cierra === true, pantallas: b.pantallas === 1 }
}

/** ¿El hilo trae razonamiento o herramientas de Claude? Eso solo vale con las instrucciones con que nació. */
const amarrado = (hilo: Anthropic.MessageParam[]) => hilo.some((m) => m.role === 'assistant' && typeof m.content !== 'string' && m.content.some((b) => b.type !== 'text'))

// --- La llamada ---
const HORA = { type: 'ephemeral', ttl: '1h' } as const
const CINCO = { type: 'ephemeral' } as const
/** Un nombre guardado no puede cerrar la etiqueta y pasar por instrucciones. Siempre cambia igual, para no romper la caché. */
const dato = (s: string) => s.replace(/</g, '‹').replace(/>/g, '›')

/** Lo que se le manda a Claude (se exporta para probarlo). */
export function arma(p: Pide): Anthropic.MessageCreateParamsNonStreaming {
  // Caché, en este orden porque las marcas de 1 hora van antes que las de 5 minutos: herramientas e instrucciones, claves,
  // resumen y el último mensaje. En la última vuelta `tool_choice` cambia y lo de los mensajes ni se lee ni sirve después:
  // guardarlo costaría de más, así que solo se marca lo primero.
  const marca = !p.cierra
  const contexto: Anthropic.TextBlockParam[] = []
  if (p.claves.trim()) contexto.push({ type: 'text', text: `<claves_para_cotizar>\n${dato(p.claves)}\n</claves_para_cotizar>`, ...(marca && { cache_control: HORA }) })
  if (p.resumen.trim()) contexto.push({ type: 'text', text: `<resumen_del_negocio>\n${dato(p.resumen)}\n</resumen_del_negocio>`, ...(marca && { cache_control: CINCO }) })
  const messages = p.hilo.map((m, i): Anthropic.MessageParam => {
    if (m.role !== 'user' || typeof m.content === 'string') return m
    const content = i === 0 ? [...contexto, ...m.content] : [...m.content]
    if (marca && i === p.hilo.length - 1) content[content.length - 1] = { ...(content.at(-1) as Anthropic.TextBlockParam), cache_control: CINCO }
    return { role: 'user', content }
  })
  return {
    model: MODELO,
    max_tokens: MAX_TOKENS,
    output_config: { effort: NIVEL[p.nivel].effort },
    system: [{ type: 'text', text: SYSTEM_V2, cache_control: HORA }],
    tools: toolsV2(p.puede, p.pantallas),
    ...(p.cierra && { tool_choice: { type: 'none' } }),
    messages,
  }
}

/** Lo más que se espera para reintentar cuando Claude está saturado. */
const ESPERA_MS = 5_000
/** Si pide esperar más que eso no se reintenta: se dice «ocupado» de una vez, en lugar de tener a la persona esperando. */
const sinEsperar: typeof fetch = async (url, init) => {
  const r = await fetch(url, init), pide = r.ok ? null : r.headers.get('retry-after')
  if (!pide) return r
  const ms = Number.isNaN(Number(pide)) ? Date.parse(pide) - Date.now() : Number(pide) * 1000
  if (!(ms > ESPERA_MS)) return r
  const headers = new Headers(r.headers)
  headers.set('x-should-retry', 'false')
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers })
}

const CORTADA = 'La respuesta salió cortada. Pídemelo otra vez, más corto o por partes.'
const RECHAZO = 'No puedo ayudar con esa petición. Prueba a preguntarlo de otra forma.'

function lee(r: Anthropic.Message, pv: string): RespuestaV2 {
  const uso = { modelo: r.model, entrada: r.usage.input_tokens, cache_leida: r.usage.cache_read_input_tokens ?? 0, cache_escrita: r.usage.cache_creation_input_tokens ?? 0, salida: r.usage.output_tokens }
  if (r.stop_reason === 'refusal') return { v: 2, pv, estado: 'rechazo', text: RECHAZO, uso }
  const text = r.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim()
  const pidio = r.content.filter((b) => b.type === 'tool_use')
  const turno = { role: 'assistant' as const, content: r.content }
  if (r.stop_reason === 'tool_use' && pidio.length && pidio.every((b) => NAMES_V2.has(b.name))) return { v: 2, pv, estado: 'sigue', text, turno, uso }
  if (r.stop_reason === 'end_turn' && !pidio.length && text) return { v: 2, pv, estado: 'listo', text, turno, uso }
  // Se cortó, contestó vacío o pidió algo que no existe: ese mensaje no se puede guardar en el hilo ni se corre nada de él.
  return { v: 2, pv, estado: 'cortado', text: CORTADA, uso }
}

export async function contestarV2(token: string, body: Record<string, unknown>): Promise<Response> {
  if (process.env.ASISTENTE_V2 === '0') return falla('usa_v1')
  if (!token) return falla('sin_permiso')
  if (!process.env.ANTHROPIC_API_KEY) return falla('sin_llave')
  const p = revisa(body)
  if (typeof p === 'string') return falla(p)

  const tope = new AbortController()
  const reloj = setTimeout(() => tope.abort(), TOPE_MS)
  try {
    if (!(await conPermiso(token))) return falla('sin_permiso')
    const pv = versionDe(p.puede, p.pantallas)
    if (p.pv === undefined ? amarrado(p.hilo) : p.pv !== pv) return falla('reinicia')
    const r = await new Anthropic({ timeout: NIVEL[p.nivel].ms, maxRetries: 1, fetch: sinEsperar }).messages.create(arma(p), { signal: tope.signal })
    const res = lee(r, pv)
    // Solo cuánto se gastó: nunca lo que se preguntó ni lo que se contestó.
    console.log(JSON.stringify({ asistente: 'v2', estado: res.estado, nivel: p.nivel, ...res.uso }))
    return json(res)
  } catch (e) {
    return falla(porque(e, p))
  } finally {
    clearTimeout(reloj)
  }
}

function porque(e: unknown, p: Pide): Falla {
  if (e instanceof Anthropic.APIConnectionTimeoutError || e instanceof Anthropic.APIUserAbortError) return 'tardo'
  if (!(e instanceof Anthropic.APIError)) return 'servidor'
  // Sin el mensaje de la API, que puede citar lo que se escribió.
  console.error('assistant v2 api error', e.status, e.type, e.requestID)
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return 'llave'
  // 529: Claude está saturado.
  if (e instanceof Anthropic.RateLimitError || e.status === 529) return 'ocupado'
  if (e.status === 413) return 'largo'
  // El razonamiento guardado ya no concuerda con lo de antes (p. ej. cambió el resumen): el chat pasa a texto y sigue.
  if (e instanceof Anthropic.BadRequestError && amarrado(p.hilo)) return 'reinicia'
  return 'servidor'
}
