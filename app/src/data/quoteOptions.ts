// Cotización con opciones (Básica, Media, Premium) y enlace para que el cliente la vea y la acepte.
import { db } from './db'
import { stamped } from './edits'
import { newTrackToken } from './jobs'
import { getQuoteItems, quoteLineDiscount, quoteLineNet, quoteTotals, updateQuote, type QuoteItemInput } from './quotes'
import type { Quote, QuoteOption } from './types'

const OPTION_PREFIX = 'Opción '

/** Opciones sugeridas a partir del total: la básica es la cotización como está. */
export function defaultOptions(totalCents: number): QuoteOption[] {
  const round = (c: number) => Math.round(c / 10000) * 10000
  return [
    { name: 'Básica', priceCents: totalCents, desc: 'Melamina estándar y bisagras normales' },
    { name: 'Media', priceCents: round(totalCents * 1.15), desc: 'Bisagras y correderas de cierre suave' },
    { name: 'Premium', priceCents: round(totalCents * 1.35), desc: 'Cierre suave, jaladeras ocultas (gola) e iluminación LED' },
  ]
}

export async function saveOptions(quoteId: string, options: QuoteOption[] | undefined): Promise<void> {
  const clean = (options ?? []).filter((o) => o.name.trim() && o.priceCents > 0).slice(0, 4).map((o) => ({ name: o.name.trim(), priceCents: Math.round(o.priceCents), desc: o.desc.trim() }))
  const q = await db.quote.get(quoteId)
  await db.quote.update(quoteId, { options: clean.length ? clean : undefined, optionEdits: stamped(q?.optionEdits), updatedAt: new Date().toISOString() })
}

/** Subtotal (sin IVA) que deja el total lo más cerca posible de `totalCents`: con IVA hay totales que no existen, y ahí queda a un centavo. */
function subtotalFor(totalCents: number, taxRate: number): number {
  const guess = Math.round(totalCents / (1 + taxRate / 100))
  const withTax = (s: number) => s + Math.round((s * Math.round(taxRate * 100)) / 10000)
  return [guess, guess - 1, guess + 1].filter((s) => s >= 0).reduce((best, s) => (Math.abs(withTax(s) - totalCents) < Math.abs(withTax(best) - totalCents) ? s : best))
}

/**
 * El cliente eligió una opción: la cotización queda en el precio de esa opción, sea más cara o más barata que lo cotizado.
 * Si cuesta más, la diferencia va en un renglón («Opción Media: …»); si cuesta menos, va como descuento (primero en el artículo más grande).
 * Siempre se parte de la cotización como estaba antes de elegir (`optionBase`), así se puede cambiar de opción las veces que haga falta.
 */
export async function chooseOption(quoteId: string, index: number): Promise<Quote> {
  const q = await db.quote.get(quoteId)
  if (!q || q.deletedAt) throw new Error('La cotización ya no existe')
  const opt = q.options?.[index]
  if (!opt) throw new Error('Esa opción no existe')
  const taxRate = q.taxRate ?? 0
  // Los artículos como estaban antes de elegir: sin el renglón «Opción …» y con sus descuentos de origen.
  const items = (await getQuoteItems(quoteId)).filter((i) => !i.name.startsWith(OPTION_PREFIX)).map((i) => ({ ...i }))
  for (const d of q.optionBase?.discounts ?? []) if (items[d.index]) { items[d.index].discountType = d.discountType; items[d.index].discountValue = d.discountValue }
  if (!items.length) throw new Error('La cotización no tiene artículos')
  const subtotal = quoteTotals(items, taxRate).subtotalCents
  const base = { advanceCents: q.optionBase?.advanceCents ?? q.advanceCents ?? 0, totalCents: q.optionBase?.totalCents ?? quoteTotals(items, taxRate).totalCents }
  const target = subtotalFor(opt.priceCents, taxRate)
  const diff = target - subtotal

  // Más barata: los renglones no aceptan precio negativo, así que la rebaja va como descuento, del artículo mayor al menor.
  const discounts: NonNullable<Quote['optionBase']>['discounts'] = []
  let left = -diff
  for (const k of items.map((_, i) => i).sort((x, y) => quoteLineNet(items[y]) - quoteLineNet(items[x]))) {
    if (left <= 0) break
    const it = items[k]
    const take = Math.min(left, quoteLineNet(it))
    if (!take) continue
    discounts.push({ index: k, ...(it.discountType && it.discountValue ? { discountType: it.discountType, discountValue: it.discountValue } : {}) })
    it.discountValue = quoteLineDiscount(it) + take
    it.discountType = 'amount'
    left -= take
  }
  const input: QuoteItemInput[] = items.map((i) => ({
    productId: i.productId, variantId: i.variantId, name: i.name, unit: i.unit, quantity: i.quantity, unitPriceCents: i.unitPriceCents,
    ...(i.discountType && i.discountValue ? { discount: { type: i.discountType, value: i.discountValue } } : {}),
    ...(i.width && i.height ? { width: i.width, height: i.height } : {}),
  }))
  if (diff > 0) input.push({ name: `${OPTION_PREFIX}${opt.name}${opt.desc ? `: ${opt.desc}` : ''}`, quantity: 1, unitPriceCents: diff })
  // Nunca se guarda otro número: el total tiene que ser el de la opción (con IVA puede quedar a un centavo).
  const total = quoteTotals([...items, ...(diff > 0 ? [{ quantity: 1, unitPriceCents: diff }] : [])], taxRate).totalCents
  if (Math.abs(total - opt.priceCents) > 1) throw new Error('No se pudo dejar la cotización en el precio de esa opción. Ábrela en el Cotizador y guárdala con ese material.')
  // El anticipo sube o baja en la misma proporción, en pesos cerrados y nunca más que el total.
  const advanceCents = Math.min(total, Math.round((base.advanceCents * opt.priceCents) / Math.max(1, base.totalCents) / 100) * 100)
  const next = await updateQuote(quoteId, { title: q.title, contactId: q.contactId, validUntil: q.validUntil, taxRate: q.taxRate, advanceCents, payBy: q.payBy, notes: q.notes, items: input, quoter: q.quoter })
  const chosen = { chosenOption: index, optionApplied: true, optionBase: { ...base, discounts } }
  await db.quote.update(quoteId, chosen)
  return { ...next, ...chosen }
}

/** Cotizaciones donde el cliente ya eligió una opción en su enlace y falta poner ese precio (para el aviso de Inicio). `editable`: ver `editableSales`. */
export function optionsToApply(quotes: Quote[], editable: Set<string> = new Set()): { quote: Quote; option: QuoteOption }[] {
  return quotes.flatMap((quote) => {
    const option = quote.chosenOption !== undefined ? quote.options?.[quote.chosenOption] : undefined
    return option && quote.acceptedOnline && (quote.status === 'accepted' || editable.has(quote.id)) && !quote.optionApplied && !quote.deletedAt ? [{ quote, option }] : []
  })
}

export async function ensureShareToken(quote: Quote): Promise<string> {
  if (quote.shareToken) return quote.shareToken
  const token = newTrackToken()
  await db.quote.update(quote.id, { shareToken: token, updatedAt: new Date().toISOString() })
  return token
}

export const quoteLink = (token: string, origin = location.origin) => `${origin}/c/${token}`
