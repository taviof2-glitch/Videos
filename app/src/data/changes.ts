// Cambios a media obra: lo que pide el cliente después de aceptar, con su precio. Se aceptan desde la app o desde el
// enlace de seguimiento del cliente; al aceptarse se suman a la cotización como un renglón («Cambio: …»).
import { db } from './db'
import { mutateJob, type JobItem } from './jobs'
import { getQuoteItems, quoteLock, updateQuote, type QuoteItemInput } from './quotes'
import type { JobChangeOrder, QuoteJob } from './types'

export const CHANGE_PREFIX = 'Cambio: '
const list = (job: QuoteJob) => job.changes ?? []
/** Aplica el cambio sobre la lista guardada en ese momento (no la copia de la pantalla): dos cambios seguidos no se pisan. */
const edit = (id: string, fn: (changes: JobChangeOrder[]) => JobChangeOrder[]) => mutateJob(id, (job) => {
  const { changes: _c, ...rest } = job
  const next = fn(list(job))
  return { ...rest, ...(next.length && { changes: next }) }
})

export async function addChange(item: JobItem, text: string, cents: number): Promise<void> {
  if (!text.trim()) throw new Error('Escribe qué cambio pidió el cliente')
  await edit(item.id, (cur) => [...cur, { id: crypto.randomUUID(), at: new Date().toISOString(), text: text.trim().slice(0, 200), cents: Math.max(0, Math.round(cents)), status: 'pendiente' }])
}

export async function removeChange(item: JobItem, id: string): Promise<void> {
  await edit(item.id, (cur) => {
    if (cur.find((x) => x.id === id)?.applied) throw new Error('Ese cambio ya está sumado a la cotización: quítalo editando la cotización')
    return cur.filter((x) => x.id !== id)
  })
}

export async function setChangeStatus(item: JobItem, id: string, status: JobChangeOrder['status']): Promise<void> {
  await edit(item.id, (cur) => cur.map((x) => (x.id === id ? { ...x, status, ...(status === 'aceptado' && !x.acceptedAt && { acceptedAt: new Date().toISOString() }) } : x)))
}

/** Cambios aceptados que todavía no están en la cotización. */
export const pendingApply = (job: QuoteJob) => list(job).filter((c) => c.status === 'aceptado' && !c.applied)
/** Lo que suman los cambios aceptados. */
export const changesTotal = (job: QuoteJob) => list(job).filter((c) => c.status === 'aceptado').reduce((s, c) => s + c.cents, 0)

/**
 * Suma a la cotización los cambios aceptados (un renglón por cambio), y a su venta si nadie ha pagado nada. En las demás
 * obras (con abonos, factura o sin cotización) se marcan como sumados y el cobro extra se anota aparte.
 */
export async function applyChanges(item: JobItem): Promise<{ applied: number; manual: boolean }> {
  const todo = pendingApply(item.job)
  if (!todo.length) return { applied: 0, manual: false }
  const q = item.kind === 'quote' ? await db.quote.get(item.id) : undefined
  const manual = !q || !!(await quoteLock(q))
  if (q && !manual) {
    const rate = q.taxRate ? 1 + q.taxRate / 100 : 1
    const items: QuoteItemInput[] = (await getQuoteItems(q.id)).map((i) => ({
      productId: i.productId, variantId: i.variantId, name: i.name, unit: i.unit, quantity: i.quantity, unitPriceCents: i.unitPriceCents,
      ...(i.discountType && i.discountValue ? { discount: { type: i.discountType, value: i.discountValue } } : {}),
      ...(i.width && i.height ? { width: i.width, height: i.height } : {}),
    }))
    for (const c of todo) if (c.cents > 0) items.push({ name: `${CHANGE_PREFIX}${c.text}`, quantity: 1, unitPriceCents: Math.round(c.cents / rate) })
    await updateQuote(q.id, { title: q.title, contactId: q.contactId, validUntil: q.validUntil, taxRate: q.taxRate, advanceCents: q.advanceCents, payBy: q.payBy, notes: q.notes, items, quoter: q.quoter })
  }
  await edit(item.id, (cur) => cur.map((c) => (todo.some((t) => t.id === c.id) ? { ...c, applied: true } : c)))
  return { applied: todo.length, manual }
}
