// «Me la aceptaron»: en un solo paso se anota la venta (con lo que dieron, o por cobrar) y la cotización queda como obra del taller.
import { isValidDayKey } from './dates'
import { db } from './db'
import { autoDeliveryDate, fija3D, listJobs, removeJob, startJob, startJobIn, updateJob, type JobItem } from './jobs'
import { convertIn, getQuote, listQuotes, QUOTE_SALE_STORES, saleGone } from './quotes'
import { actorId } from './team'
import { voidTransaction } from './transactions'
import type { PaymentMethod, Quote, Transaction } from './types'

export type AcceptInput = {
  /** Lo que el cliente dio ahora: el anticipo, o el total si pagó todo. */
  paidCents: number
  method: PaymentMethod
  /** Fecha de entrega prometida ('YYYY-MM-DD'). */
  deliveryDate?: string
  /** Hasta cuándo paga el resto ('YYYY-MM-DD'); solo si dejó anticipo. */
  dueDate?: string
}

export type Accepted = { sale: Transaction; paidCents: number; restCents: number }

/**
 * Cobra la cotización y la deja en Obras. Si pagó todo, la venta queda de contado; si dejó anticipo, queda fiada con ese
 * abono y el resto se cobra después. La obra va sobre la cotización (así conserva su despiece); si ya era obra, solo se
 * le pone la fecha de entrega.
 */
export async function acceptQuote(id: string, input: AcceptInput): Promise<Accepted> {
  const q = await getQuote(id)
  if (!q) throw new Error('La cotización no existe')
  if (!Number.isInteger(input.paidCents) || input.paidCents <= 0) throw new Error('Escribe cuánto dio el cliente')
  if (input.paidCents > q.totalCents) throw new Error('No puede dar más que el total')
  if (input.deliveryDate && !isValidDayKey(input.deliveryDate)) throw new Error('La fecha de entrega no es válida')
  const full = input.paidCents === q.totalCents
  const deliveryDate = input.deliveryDate || (q.job ? undefined : await autoDeliveryDate(q))
  const by = await actorId(q.businessId), fija = q.job ? undefined : await fija3D(q)
  const sale = await db.transaction('rw', QUOTE_SALE_STORES(), async () => {
    const r = await convertIn(id, full ? { method: input.method } : { credit: true, advanceCents: input.paidCents, method: input.method, dueDate: input.dueDate }, by)
    if (!r.quote.job) await startJobIn(id, deliveryDate, fija)
    else if (deliveryDate && deliveryDate !== r.quote.job.deliveryDate) await updateJob(id, { deliveryDate })
    return r.sale
  })
  return { sale, paidCents: input.paidCents, restCents: q.totalCents - input.paidCents }
}

/** ¿Le falta su venta? Ninguna, o la que tenía se borró. (Si aún no llega del otro teléfono, no le falta.) */
const needsSale = async (q: Quote) => q.status !== 'converted' || (await saleGone(q))

/**
 * Pasa a obra una cotización (o una venta) sin cobrar nada: la única función para todas las pantallas y el asistente. La
 * cotización deja su venta por cobrar en Ventas y Deudas por el total, y la obra vive en ella. Todo o nada; si ya tenía
 * venta no se hace otra. Devuelve dónde quedó la obra y la venta que se anotó, para avisar.
 */
export async function passToJob(id: string, input: { deliveryDate?: string } = {}): Promise<{ jobId: string; sale?: Transaction }> {
  const q = await getQuote(id)
  if (!q) return { jobId: await startJob(id, input) }
  if (input.deliveryDate && !isValidDayKey(input.deliveryDate)) throw new Error('La fecha de entrega no es válida')
  const deliveryDate = input.deliveryDate || (await autoDeliveryDate(q))
  const by = await actorId(q.businessId), fija = await fija3D(q)
  return db.transaction('rw', QUOTE_SALE_STORES(), async () => {
    const jobId = await startJobIn(id, deliveryDate, fija)
    const now = (await db.quote.get(id))!
    if (!(await needsSale(now))) return { jobId }
    return { jobId, sale: (await convertIn(id, { credit: true, dueDate: now.payBy }, by, true)).sale }
  })
}

/** Quita la obra y también su venta por cobrar (p. ej. el cliente se arrepintió o se pasó por error). Con abonos no se puede. */
export async function removeJobAndSale(id: string): Promise<void> {
  await db.transaction('rw', QUOTE_SALE_STORES(), async () => {
    const saleId = (await db.quote.get(id))?.transactionId
    await removeJob(id)
    if (saleId) await voidTransaction(saleId)
  })
}

// ——— Obras de cuando pasar a obra no anotaba la venta ———

/**
 * Obras de una cotización que no están en Ventas: sin venta viva, sin marcar como pagadas ni liquidadas, sin rechazar y sin haberlas
 * descartado. No se registran solas: con dos teléfonos y datos atrasados se anotarían de más.
 */
export async function jobsWithoutSale(businessId: string, known?: JobItem[]): Promise<JobItem[]> {
  const out: JobItem[] = []
  for (const j of known ?? (await listJobs(businessId, await listQuotes(businessId)))) {
    const q = j.kind === 'quote' && !j.sale ? j.quote : undefined
    if (q && q.status !== 'rejected' && !q.noSale && !j.job.paid && j.job.stage !== 'liquidado' && q.totalCents > 0 && (await needsSale(q))) out.push(j)
  }
  return out
}

/** Anota en Ventas, por cobrar, una de esas obras, con la fecha en que pasó a obra. Si ya tiene venta no hace nada. */
export async function registerJobSale(id: string): Promise<void> {
  const by = await actorId((await getQuote(id))?.businessId ?? '')
  await db.transaction('rw', QUOTE_SALE_STORES(), async () => {
    const q = await getQuote(id)
    if (!q?.job) throw new Error('La obra ya no existe')
    if (!(await needsSale(q))) return
    if (q.status !== 'accepted') await db.quote.update(id, { status: 'accepted' }) // obras viejas que quedaron «pendientes» o «rechazadas»
    await convertIn(id, { credit: true, dueDate: q.payBy, date: q.job.startedAt }, by, true)
  })
}

/** «No avisar más» de esas obras. Se guarda en cada cotización, así vale en los dos teléfonos. */
export async function dismissJobSales(ids: string[]): Promise<void> {
  const updatedAt = new Date().toISOString()
  await db.transaction('rw', db.quote, async () => { for (const id of ids) await db.quote.update(id, { noSale: true, updatedAt }) })
}
