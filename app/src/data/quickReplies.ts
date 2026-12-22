// Mensajes listos de WhatsApp: textos ya escritos para lo que más se repite. Nunca se mandan solos:
// la app solo abre WhatsApp con el texto puesto y el dueño le da enviar.
import { formatDay } from './dates'
import { db } from './db'
import { formatMoney } from './money'
import type { Business } from './types'

export type QuickReply = { id: string; title: string; text: string; /** Lo escribió el dueño (se puede borrar). */ mine?: boolean }
export type ReplyContext = { customer?: string; business: string; title?: string; balanceCents?: number; currency?: string; date?: string }

export const DEFAULT_REPLIES: QuickReply[] = [
  { id: 'listo', title: 'Ya está tu mueble', text: 'Hola {nombre}, te saluda {negocio}. Ya terminamos tu {mueble}. ¿Qué día y a qué hora te lo podemos llevar?' },
  { id: 'instalar', title: 'Mañana instalamos', text: 'Hola {nombre}, te saluda {negocio}. Mañana vamos a instalar tu {mueble}. ¿A qué hora nos puedes recibir? Si puedes, deja despejado el lugar.' },
  { id: 'anticipo', title: 'Falta el anticipo', text: 'Hola {nombre}, te saluda {negocio}. Para apartar tu lugar en el taller y comprar el material de tu {mueble} solo falta el anticipo. ¿Cuándo te queda bien darlo?' },
  { id: 'saldo', title: 'Recordar el saldo', text: 'Hola {nombre}, te saluda {negocio}. Te recuerdo que de tu {mueble} queda un saldo de {saldo}. ¿Cómo prefieres pagarlo, efectivo o transferencia?' },
  { id: 'camino', title: 'Vamos en camino', text: 'Hola {nombre}, te saluda {negocio}. Ya vamos en camino con tu {mueble}. Llegamos en un ratito.' },
  { id: 'avance', title: 'Cómo va tu mueble', text: 'Hola {nombre}, te saluda {negocio}. Vamos avanzando con tu {mueble}; la entrega está para el {fecha}. Cualquier duda aquí estamos.' },
  { id: 'medir', title: 'Ir a medir', text: 'Hola {nombre}, te saluda {negocio}. Para darte un precio exacto necesito ir a medir. ¿Qué día y a qué hora te queda bien?' },
  { id: 'gracias', title: 'Gracias por tu compra', text: 'Hola {nombre}, muchas gracias por confiar en {negocio}. Esperamos que lo disfrutes mucho. Si conoces a alguien que necesite un mueble, con gusto lo atendemos.' },
]

export const listReplies = (business: Pick<Business, 'quickReplies'>): QuickReply[] => [...(business.quickReplies ?? []).map((r) => ({ ...r, mine: true })), ...DEFAULT_REPLIES]

/** Llena {nombre}, {negocio}, {mueble}, {saldo} y {fecha}. Lo que no se sabe se quita sin dejar huecos raros. */
export function fillReply(text: string, c: ReplyContext): string {
  const first = (c.customer ?? '').trim().split(/\s+/)[0] ?? ''
  const vals: Record<string, string> = {
    nombre: first, negocio: c.business.trim(), mueble: (c.title ?? '').trim().toLowerCase(),
    saldo: c.balanceCents && c.balanceCents > 0 ? formatMoney(c.balanceCents, c.currency ?? 'MXN') : '', fecha: c.date ? formatDay(c.date) : '',
  }
  return text
    .replace(/\{(\w+)\}/g, (all, k: string) => (k in vals ? vals[k] : all))
    .replace(/Hola\s*,/g, 'Hola,')
    .replace(/\s*\(\s*\)/g, '')
    .replace(/ queda un saldo de\s*\./g, ' queda un saldo pendiente.')
    .replace(/; la entrega está para el\s*\./g, '.')
    .replace(/\btu\s+(?=[,.;?]|se\b|solo\b|queda\b)/g, 'tu pedido ')
    .replace(/\btu (?=(?:[2-9]|[1-9]\d+) )/g, 'tus ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;?])/g, '$1')
    .trim()
}

/** ¿El mensaje sirve con lo que se sabe? (uno que habla del saldo no sale si no debe nada). */
export const replyFits = (r: QuickReply, c: ReplyContext) => !(r.text.includes('{saldo}') && !(c.balanceCents && c.balanceCents > 0)) && !(r.text.includes('{fecha}') && !c.date)

export async function saveReply(businessId: string, input: { title: string; text: string }): Promise<void> {
  const title = input.title.trim()
  const text = input.text.trim()
  if (!title) throw new Error('Ponle un nombre corto al mensaje')
  if (text.length < 5) throw new Error('Escribe el mensaje')
  const b = await db.business.get(businessId)
  if (!b) throw new Error('Negocio no encontrado')
  await db.business.update(businessId, { quickReplies: [...(b.quickReplies ?? []), { id: crypto.randomUUID(), title: title.slice(0, 40), text: text.slice(0, 600) }].slice(-30), updatedAt: new Date().toISOString() })
}

export async function removeReply(businessId: string, id: string): Promise<void> {
  const b = await db.business.get(businessId)
  if (!b) return
  await db.business.update(businessId, { quickReplies: (b.quickReplies ?? []).filter((r) => r.id !== id), updatedAt: new Date().toISOString() })
}
