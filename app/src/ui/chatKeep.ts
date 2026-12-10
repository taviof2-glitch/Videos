// La plática con el Asistente se guarda en este teléfono: sigue ahí aunque se cierre la app.
// Solo los últimos mensajes y por unos días, para que no crezca ni estorbe.
import type { ChatMessage } from '../sync/assistant'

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
