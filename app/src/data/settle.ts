// Liquidar una obra: además de marcarla, anota el dinero. Si la cotización no era venta, se vuelve una venta pagada;
// si era una venta fiada, se abona lo que faltaba. Así lo cobrado entra a Balance, Corte y Estadísticas.
import { addPayment } from './debts'
import { listJobs, setJobPaid } from './jobs'
import { convertQuote } from './quotes'
import type { PaymentMethod } from './types'

export type Settled = { cents: number; how: 'venta' | 'abono' | 'nada' }

export async function settleJob(businessId: string, id: string, method?: PaymentMethod): Promise<Settled> {
  const item = (await listJobs(businessId)).find((j) => j.id === id)
  if (!item) throw new Error('No se encontró la obra')
  // Cotización que todavía no es venta: no hay nada cobrado en la app, entra completa como venta pagada.
  if (item.kind === 'quote' && item.quote && !item.sale && item.quote.status !== 'converted') {
    if (item.quote.status === 'rejected') throw new Error('La cotización está rechazada: márcala como pendiente para cobrarla')
    const { sale } = await convertQuote(id, { method })
    return { cents: sale.amountCents, how: 'venta' }
  }
  // Venta fiada con saldo: se abona lo que falta.
  if (item.sale?.status === 'credit' && item.sale.contactId && item.balanceCents > 0) {
    await addPayment(item.sale.contactId, item.balanceCents, { method, transactionId: item.sale.id })
    return { cents: item.balanceCents, how: 'abono' }
  }
  // Sin venta ligada (cotización convertida cuya venta ya no existe): solo queda la marca.
  if (item.balanceCents > 0) await setJobPaid(id, true)
  return { cents: 0, how: 'nada' }
}
