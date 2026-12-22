// «Me la aceptaron»: en un solo paso se anota el cobro (todo o el anticipo) y la cotización queda como obra del taller.
import { isValidDayKey } from './dates'
import { startJob, updateJob } from './jobs'
import { convertQuote, getQuote } from './quotes'
import type { PaymentMethod, Transaction } from './types'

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
  const { sale } = await convertQuote(id, full ? { method: input.method } : { credit: true, advanceCents: input.paidCents, method: input.method, dueDate: input.dueDate })
  if (!q.job) await startJob(id, { deliveryDate: input.deliveryDate })
  else if (input.deliveryDate && input.deliveryDate !== q.job.deliveryDate) await updateJob(id, { deliveryDate: input.deliveryDate })
  return { sale, paidCents: input.paidCents, restCents: q.totalCents - input.paidCents }
}
