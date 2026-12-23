// Liquidar una obra: además de marcarla, anota el dinero. Si la cotización no era venta, se vuelve una venta pagada;
// si era una venta fiada, se abona lo que faltaba. Así lo cobrado entra a Balance, Corte y Estadísticas.
import { addPayment } from './debts'
import { findJob, listJobs, setJobPaid, type JobItem } from './jobs'
import { convertQuote, saleGone } from './quotes'
import type { PaymentMethod } from './types'

/** `saleId`: la venta donde quedó anotado el dinero, para poder abrirla. */
export type Settled = { cents: number; how: 'venta' | 'abono' | 'nada'; saleId?: string }

/** Qué pasa con el dinero al liquidarla: entra una venta pagada, se abona lo que falta, o no se anota nada (solo queda la marca). */
export async function comoSeLiquida(item: JobItem): Promise<Settled['how']> {
  // Cotización que todavía no es venta: no hay nada cobrado en la app, entra completa como venta pagada.
  // (Una «convertida» solo entra aquí si su venta se borró; si la venta aún no llega del otro teléfono, no se cobra dos veces.)
  if (item.kind === 'quote' && item.quote && !item.sale && (item.quote.status !== 'converted' || (await saleGone(item.quote)))) return 'venta'
  // Venta fiada con saldo: se abona lo que falta.
  if (item.sale?.status === 'credit' && item.sale.contactId && item.balanceCents > 0) return 'abono'
  return 'nada'
}

export async function settleJob(businessId: string, id: string, method?: PaymentMethod): Promise<Settled> {
  const item = findJob(await listJobs(businessId), id)
  if (!item) throw new Error('No se encontró la obra')
  const how = await comoSeLiquida(item)
  if (how === 'venta') {
    if (item.quote!.status === 'rejected') throw new Error('La cotización está rechazada: márcala como pendiente para cobrarla')
    const { sale } = await convertQuote(id, { method })
    return { cents: sale.amountCents, how: 'venta', saleId: sale.id }
  }
  if (how === 'abono' && item.sale?.contactId) {
    await addPayment(item.sale.contactId, item.balanceCents, { method, transactionId: item.sale.id })
    return { cents: item.balanceCents, how: 'abono', saleId: item.sale.id }
  }
  // Venta de contado o ya saldada (o que aún no llega a este teléfono): el dinero ya está anotado, solo falta la marca.
  if (item.balanceCents > 0) await setJobPaid(id, true)
  return { cents: 0, how: 'nada' }
}
