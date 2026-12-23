// La plática con el Asistente se guarda en este teléfono: sigue ahí aunque se cierre la app.
// Solo los últimos mensajes y por unos días, para que no crezca ni estorbe.
import type { Lote } from '../data/assistantBatch'
import type { ChatMessage } from '../sync/assistant'
import type { MessageParam } from '../sync/assistantV2'

const KEY = (businessId: string) => `houselite-asistente-${businessId}`
export const CHAT_MAX = 40
const DAYS = 3

export function loadChat(businessId: string, now = Date.now()): ChatMessage[] {
  try {
    const d = JSON.parse(localStorage.getItem(KEY(businessId)) ?? 'null') as { at?: unknown; m?: unknown } | null
    if (!d || typeof d.at !== 'number' || now - d.at > DAYS * 86_400_000 || !Array.isArray(d.m)) return []
    return (d.m as ChatMessage[]).filter((x) => x && (x.role === 'user' || x.role === 'assistant') && typeof x.content === 'string').slice(-CHAT_MAX)
  } catch { return [] }
}

export function saveChat(businessId: string, messages: ChatMessage[], now = Date.now()): void {
  try {
    if (messages.length === 0) localStorage.removeItem(KEY(businessId))
    else localStorage.setItem(KEY(businessId), JSON.stringify({ at: now, m: messages.slice(-CHAT_MAX) }))
  } catch { /* sin espacio: se queda en memoria */ }
}

// La tarjeta por confirmar (venta, gasto, cita…) también se guarda: solo la acción, y la tarjeta se arma de nuevo al volver.
const ACT_KEY = (businessId: string) => `houselite-asistente-tarjeta-${businessId}`
const ACT_HOURS = 2
export function loadAct<T>(businessId: string, now = Date.now()): T | undefined {
  try {
    const d = JSON.parse(localStorage.getItem(ACT_KEY(businessId)) ?? 'null') as { at?: unknown; a?: unknown } | null
    if (!d || typeof d.at !== 'number' || now - d.at > ACT_HOURS * 3_600_000 || !d.a || typeof d.a !== 'object') return undefined
    return d.a as T
  } catch { return undefined }
}
export function saveAct(businessId: string, act: unknown, now = Date.now()): void {
  try {
    if (!act) localStorage.removeItem(ACT_KEY(businessId))
    else localStorage.setItem(ACT_KEY(businessId), JSON.stringify({ at: now, a: act }))
  } catch { /* sin espacio */ }
}

// Lo del asistente nuevo: el hilo como lo pide el servidor (con lo que consultó), lo congelado con que empezó y las tarjetas.
// Va aparte del chat de arriba, que es lo que se ve: un chat de antes se sigue viendo como texto.
export interface HiloV2 { hilo: MessageParam[]; pv?: string; /** Día del negocio en que empezó. */ dia: string; claves: string; resumen: string }
export interface Platica {
  hilo?: HiloV2
  lote?: Lote
  /** Lo que pasó con las tarjetas y el asistente todavía no sabe. */
  hechos: string[]
  quitados: string[]
  /** El lote ya guardado que quedó dicho en el chat: su tarjeta solo vuelve para deshacer. */
  oculto?: string
}
const V2_KEY = (clave: string) => `houselite-asistente-v2-${clave}`
const V2_HORAS = 24
const textos = (x: unknown): string[] => (Array.isArray(x) ? x.filter((t): t is string => typeof t === 'string') : [])

export function loadPlatica(clave: string, now = Date.now()): Platica {
  try {
    const d = JSON.parse(localStorage.getItem(V2_KEY(clave)) ?? 'null') as ({ at?: unknown } & Partial<Platica>) | null
    if (!d || typeof d.at !== 'number' || now - d.at > V2_HORAS * 3_600_000) return { hechos: [], quitados: [] }
    const h = d.hilo, l = d.lote
    return {
      hechos: textos(d.hechos), quitados: textos(d.quitados),
      ...(h && Array.isArray(h.hilo) && typeof h.dia === 'string' && typeof h.claves === 'string' && typeof h.resumen === 'string' && { hilo: h }),
      ...(typeof d.oculto === 'string' && { oculto: d.oculto }),
      ...(l && l.v === 1 && typeof l.id === 'string' && Array.isArray(l.pasos) && l.pasos.length > 0 && { lote: l }),
    }
  } catch { return { hechos: [], quitados: [] } }
}

/**
 * `false` si no cupieron ni las tarjetas. El hilo es lo que más pesa: si no cabe se guarda lo demás, y al volver la plática
 * sigue con lo que se ve en el chat.
 */
export function savePlatica(clave: string, p: Platica, now = Date.now()): boolean {
  const pon = (x: Platica) => localStorage.setItem(V2_KEY(clave), JSON.stringify({ at: now, ...x }))
  try {
    if (!p.hilo && !p.lote?.pasos.length && !p.hechos.length && !p.quitados.length) { localStorage.removeItem(V2_KEY(clave)); return true }
    try { pon(p) } catch { const { hilo: _hilo, ...resto } = p; pon(resto) }
    return true
  } catch { return false }
}
