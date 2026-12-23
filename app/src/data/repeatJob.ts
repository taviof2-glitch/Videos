// Repetir una obra pasada: una cotización nueva con los mismos artículos, medidas, despiece y color, para otro cliente.
import { addDays } from './dates'
import { createQuote, getQuoteItems, DEFAULT_VALIDITY_DAYS, type QuoteItemInput } from './quotes'
import { db } from './db'
import type { Quote } from './types'

export async function repeatQuote(quoteId: string, contactId: string, today: string): Promise<Quote> {
  const q = await db.quote.get(quoteId)
  if (!q || q.deletedAt) throw new Error('La cotización original ya no existe')
  const items: QuoteItemInput[] = (await getQuoteItems(quoteId)).filter((i) => !i.name.startsWith('Cambio: ')).map((i) => ({
    productId: i.productId, variantId: i.variantId, name: i.name, unit: i.unit, quantity: i.quantity, unitPriceCents: i.unitPriceCents,
    ...(i.width && i.height ? { width: i.width, height: i.height } : {}),
  }))
  const made = await createQuote(q.businessId, { title: q.title, contactId, validUntil: addDays(today, DEFAULT_VALIDITY_DAYS), taxRate: q.taxRate, notes: q.notes, items, ...(q.quoter && { quoter: { ...q.quoter, vetaAparte: true as const } }) })
  const extra = { ...(q.color && { color: q.color }) }
  if (Object.keys(extra).length) await db.quote.update(made.id, extra)
  return { ...made, ...extra }
}
