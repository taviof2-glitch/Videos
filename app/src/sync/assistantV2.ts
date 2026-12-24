// Asistente v2, del lado del teléfono: qué se manda y qué contesta `/api/assistant` con `v: 2`. Una petición es una sola
// llamada a Claude; las vueltas (leer datos, armar tarjetas) las da `assistantLoop.ts`, que es donde están los datos.
// El servidor valida por su cuenta en `api/_v2.ts`: si cambia algo aquí, cambia allá.
import { corta } from '../data/privado'
import { can, type Actor, type Permission } from '../data/team'
import { AssistantError } from './assistant'
import { sessionToken } from './runner'

export type Nivel = 'normal' | 'pensar'
export type Puede = Permission | 'owner'

export type ToolUse = { type: 'tool_use'; id: string; name: string; input: unknown }
export type ToolResult = { type: 'tool_result'; tool_use_id: string; content: string; is_error?: true }
export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'thinking'; thinking: string; signature: string }
  | { type: 'redacted_thinking'; data: string }
  | ToolUse
  | ToolResult
export type MessageParam = { role: 'user' | 'assistant'; content: ContentBlock[] }

export interface PideV2 {
  v: 2
  /** Versión de instrucciones y herramientas con la que nació el hilo. Falta en la primera. */
  pv?: string
  nivel: Nivel
  /** Solo para no ofrecer lo que no puede: el permiso real se revisa en el teléfono. */
  puede: Puede[]
  /** Esta app ya abre la Papelera y Horas del equipo. A una de antes no se le ofrecen. */
  pantallas?: 1
  claves: string
  /** Congelado mientras viva el hilo: si cambia, se pierde el caché. */
  resumen: string
  hilo: MessageParam[]
  /** Última vuelta: que conteste ya, sin herramientas. */
  cierra?: boolean
}
export interface Uso { modelo: string; entrada: number; cache_leida: number; cache_escrita: number; salida: number }
export interface RespuestaV2 {
  v: 2
  pv: string
  estado: 'sigue' | 'listo' | 'cortado' | 'rechazo'
  text: string
  /** Se guarda sin tocar, con sus bloques de razonamiento aunque vengan vacíos. */
  turno?: { role: 'assistant'; content: ContentBlock[] }
  uso: Uso
}

const MENSAJES = {
  malo: 'No se pudo seguir con esta plática. Empieza una nueva y vuelve a preguntar.',
  sin_permiso: 'Entra a tu cuenta en «Cuenta y nube» para usar el asistente.',
  reinicia: 'El asistente se acaba de actualizar. Vuelve a preguntar.',
  largo: 'La plática ya es muy larga. Empieza una nueva.',
  ocupado: 'Hay muchas preguntas a la vez. Espera un momento e intenta de nuevo.',
  usa_v1: 'El asistente no pudo contestar. Vuelve a intentar.',
  tardo: 'El asistente tardó demasiado. Vuelve a intentar.',
  sin_red: 'No se pudo conectar con el asistente. Revisa tu internet.',
  sin_llave: 'El asistente todavía no está activado: falta la llave en el servidor.',
  falla: 'El asistente no pudo contestar. Vuelve a intentar.',
}
export type CodigoV2 = keyof typeof MENSAJES

/** Por qué no se pudo; el mensaje ya se le puede mostrar a la persona. */
export class ErrorV2 extends AssistantError {
  readonly codigo: CodigoV2
  constructor(codigo: CodigoV2) {
    super(MENSAJES[codigo])
    this.codigo = codigo
  }
}

const POR_ESTADO: Record<number, CodigoV2> = { 401: 'sin_permiso', 403: 'sin_permiso', 409: 'reinicia', 413: 'largo', 429: 'ocupado', 504: 'tardo' }
function codigoDe(status: number, error: unknown): CodigoV2 {
  // Así contesta el servidor de antes, que no conoce `v: 2`: hay que usar el ciclo viejo.
  if (error === 'peticion') return 'usa_v1'
  if (typeof error === 'string' && Object.hasOwn(MENSAJES, error)) return error as CodigoV2
  return POR_ESTADO[status] ?? 'falla'
}

export const puedeDe = (actor: Actor | null): Puede[] =>
  actor ? [...(['balance', 'expenses', 'inventory', 'void'] as const).filter((p) => can(actor, p)), ...(actor.role === 'owner' ? ['owner' as const] : [])] : []

/** Hasta el último renglón completo que cabe. Siempre igual con el mismo texto, para no perder el caché. */
const recorta = (s: string, max: number) => (s.length <= max ? s : corta(s, s.lastIndexOf('\n', max - 1) + 1 || max))

function esRespuesta(b: Partial<RespuestaV2> | null): b is RespuestaV2 {
  if (b?.v !== 2 || typeof b.pv !== 'string' || typeof b.text !== 'string') return false
  if (b.estado === 'cortado' || b.estado === 'rechazo') return true
  if (b.turno?.role !== 'assistant' || !Array.isArray(b.turno.content)) return false
  const usa = b.turno.content.some((x) => x.type === 'tool_use')
  return b.estado === 'sigue' ? usa : b.estado === 'listo' && !usa
}

/** Una llamada al servidor. Lanza `ErrorV2`; el tiempo límite lo pone quien llama, con `signal`. */
export async function pideV2(p: PideV2, signal: AbortSignal): Promise<RespuestaV2> {
  if (!navigator.onLine) throw new ErrorV2('sin_red')
  const token = await sessionToken().catch(() => undefined)
  if (!token) throw new ErrorV2('sin_permiso')
  let res: Response, body: unknown
  try {
    res = await fetch('/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...p, claves: recorta(p.claves, 20_000), resumen: recorta(p.resumen, 40_000) }),
      signal,
    })
    const crudo = await res.text()
    try { body = JSON.parse(crudo) } catch { body = null }
  } catch {
    throw new ErrorV2(signal.aborted ? 'tardo' : 'sin_red')
  }
  if (!res.ok) throw new ErrorV2(codigoDe(res.status, (body as { error?: unknown } | null)?.error))
  if (!esRespuesta(body as Partial<RespuestaV2> | null)) throw new ErrorV2('falla')
  return body as RespuestaV2
}
