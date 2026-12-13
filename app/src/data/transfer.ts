// Foto de la transferencia: con lo que leyó el asistente (monto y quién pagó) se busca a cuál cobro pendiente corresponde.
// Aquí no se guarda nada: solo se ordenan los candidatos; el pago se anota cuando la persona confirma.
import type { IncomingItem } from './incoming'

export type TransferCandidate = { item: IncomingItem; name: string; score: number; /** Por qué se parece, para explicarlo. */ why: string }

const SKIP = new Set(['del', 'los', 'las', 'san', 'pago', 'por', 'para', 'con', 'una', 'uno', 'transferencia', 'spei', 'anticipo', 'abono', 'saldo'])
const words = (s: string) => new Set(s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !SKIP.has(w)))

/**
 * Ordena los cobros pendientes del más al menos probable para un comprobante.
 * Pesa más el nombre de quien pagó (o lo que escribió en el concepto) y luego que el monto sea justo lo que debe o su mitad.
 * Lo que debe menos de lo transferido se va al final: ahí no cabe el pago.
 */
export function matchTransfer(read: { amountCents: number; payer: string; concept: string }, items: IncomingItem[], names: Map<string, string>): TransferCandidate[] {
  const said = words(`${read.payer} ${read.concept}`)
  return items.map((item) => {
    const name = names.get(item.contactId ?? '') ?? ''
    const shared = [...words(name)].filter((w) => said.has(w)).length
    const title = [...words(item.title)].filter((w) => said.has(w)).length
    const exact = read.amountCents > 0 && read.amountCents === item.cents
    const half = read.amountCents > 0 && Math.abs(read.amountCents * 2 - item.cents) <= 100
    const over = read.amountCents > item.cents
    const score = shared * 3 + title + (exact ? 4 : half ? 2 : 0) - (over ? 4 : 0)
    const why = [shared ? 'coincide el nombre' : '', exact ? 'es justo lo que debe' : half ? 'es la mitad de lo que debe' : '', over ? 'debe menos que eso' : ''].filter(Boolean).join(' · ')
    return { item, name, score, why }
  }).sort((a, b) => b.score - a.score || Math.abs(a.item.cents - read.amountCents) - Math.abs(b.item.cents - read.amountCents))
}

/** Huella del comprobante, para avisar si ya se había anotado. */
export const transferKey = (r: { amountCents: number; date: string; reference: string }) => (r.reference.trim() ? `${r.reference.trim().toLowerCase()}|${r.amountCents}` : '')
