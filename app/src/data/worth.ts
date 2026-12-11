// ¿Me conviene este trabajo? Con lo que ofrece pagar el cliente: cuánto queda, cuánto por hora, el mínimo aceptable
// y para cuándo podría entregarse con lo que ya hay en el taller.
import { capacity } from './capacity'
import type { JobItem } from './jobs'
import { quoterSettings } from './quoter'
import type { Business } from './types'

export type WorthInput = { offeredCents: number; materialCents: number; hours: number; withTax: boolean; km?: number }
export type Worth = {
  /** Lo que entra sin IVA. */
  incomeCents: number
  /** Lo que queda después del material y los gastos del taller por esas horas (tu sueldo sale de aquí). */
  leftCents: number
  perHourCents: number
  /** Lo que te pagas normalmente por hora (sueldo ÷ horas del mes). */
  wageHourCents: number
  /** Material + taller + tu sueldo: debajo de esto pierdes. */
  minCents: number
  /** Con tu ganancia normal. */
  idealCents: number
  verdict: 'bien' | 'justo' | 'mal'
  delivery: string
  backlogDays: number
}

export function worth(business: Business, jobs: JobItem[], today: string, i: WorthInput): Worth {
  const { cfg } = quoterSettings(business)
  const hMes = cfg.dias * cfg.hDia || 1
  const tax = i.withTax ? 1.16 : 1
  const hours = Math.max(0, i.hours)
  const shop = Math.round(((hours * cfg.gastos) / hMes + Math.max(0, i.km ?? 0) * 2 * cfg.km) * 100)
  const wageHour = Math.round((cfg.sueldo / hMes) * 100)
  const income = Math.round(i.offeredCents / tax)
  const left = income - i.materialCents - shop
  const min = i.materialCents + shop + Math.round(wageHour * hours)
  const ideal = Math.ceil((min * (1 + cfg.margen / 100)) / 5000) * 5000
  const perHour = hours > 0 ? Math.round(left / hours) : 0
  const cap = capacity(business, jobs, today, hours || undefined)
  return {
    incomeCents: income, leftCents: left, perHourCents: perHour, wageHourCents: wageHour,
    minCents: Math.round(min * tax), idealCents: Math.round(ideal * tax),
    verdict: income >= ideal ? 'bien' : income >= min ? 'justo' : 'mal',
    delivery: cap.nextDelivery, backlogDays: cap.backlogDays,
  }
}
