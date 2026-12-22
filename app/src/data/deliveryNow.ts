// La entrega que se le puede prometer hoy a un cliente, para las pantallas que no tienen ya a la mano las obras
// (Mueble 3D, Cocina 3D, Casa completa y la cotización a mano). El Cotizador usa `deliveryWindow` directo.
import { deliveryWindow, DEFAULT_JOB_HOURS, type DeliveryWindow } from './capacity'
import { dayKey } from './dates'
import { listJobs } from './jobs'
import { listQuotes } from './quotes'
import type { Business } from './types'

/** Entrega de un trabajo de `hours` horas con la carga del taller de hoy (`exceptId` = la cotización que se está cambiando). */
export async function deliveryNow(business: Business, hours = DEFAULT_JOB_HOURS, exceptId?: string): Promise<DeliveryWindow> {
  const quotes = await listQuotes(business.id)
  return deliveryWindow(business, await listJobs(business.id, quotes), dayKey(Date.now(), business.timezone), hours, quotes, exceptId)
}
