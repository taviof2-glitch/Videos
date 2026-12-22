// Ganancia por hora por tipo de mueble: lo que deja cada hora de trabajo (cobrado sin IVA menos material y gastos de la obra).
import { jobHours } from './capacity'
import { categoryLabel, categoryOf } from './galleryCats'
import { type JobItem } from './jobs'
import { jobProfit } from './jobProfit'
import { dayKey } from './dates'
import type { Business } from './types'

export type HourProfitRow = { key: string; label: string; jobs: number; hours: number; profitCents: number; perHourCents: number; estimated: boolean }

/** `since` ('YYYY-MM-DD') deja solo las obras empezadas desde ese día. Sin costos anotados se usa lo que calcula el cotizador (sale marcado como estimado). */
export function hourProfitByType(business: Business, jobs: JobItem[], since?: string): HourProfitRow[] {
  const acc = new Map<string, { jobs: number; hours: number; profit: number; estimated: boolean }>()
  for (const j of jobs) {
    if (since && dayKey(j.job.startedAt, business.timezone) < since) continue
    const p = jobProfit(business, j)
    const hours = p.hours > 0 ? p.hours : jobHours(business, j)
    if (!(hours > 0)) continue
    const k = categoryOf(j.title)
    const cur = acc.get(k) ?? { jobs: 0, hours: 0, profit: 0, estimated: false }
    acc.set(k, { jobs: cur.jobs + 1, hours: cur.hours + hours, profit: cur.profit + (p.incomeCents - p.materialCents), estimated: cur.estimated || p.hoursFrom !== 'real' || p.materialFrom !== 'real' })
  }
  return [...acc].map(([key, v]) => ({ key, label: categoryLabel(key), jobs: v.jobs, hours: Math.round(v.hours * 10) / 10, profitCents: v.profit, perHourCents: Math.round(v.profit / v.hours), estimated: v.estimated }))
    .sort((a, b) => b.perHourCents - a.perHourCents)
}
