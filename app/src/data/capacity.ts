// Fecha de entrega realista: cuántas horas de trabajo quedan en las obras del taller y, con las horas que se
// trabajan al día, para cuándo podría entregarse una obra nueva. Es aproximado.
import { addDays } from './dates'
import type { JobItem } from './jobs'
import { calcQuote, quoterSettings, type QuoterForm } from './quoter'
import type { Business, JobStage } from './types'

/** Qué parte del trabajo falta en cada etapa. */
export const LEFT: Record<JobStage, number> = { anticipo: 1, material: 1, corte: 0.8, armado: 0.45, listo: 0.1, instalado: 0, liquidado: 0 }
/** Si la obra no salió del cotizador, se supone esto (dos días). */
export const DEFAULT_JOB_HOURS = 16

/** Horas que lleva la obra: las que puso el dueño o, si no, las que calcula el cotizador (`calc` = solo lo calculado). */
export function jobHours(business: Business, item: JobItem, calc = false): number {
  if (!calc && item.job.planHours && item.job.planHours > 0) return item.job.planHours
  const snap = item.quote?.quoter
  if (snap) {
    try {
      const { cfg, types, mats, over } = quoterSettings(business)
      const h = calcQuote(cfg, types, snap as unknown as QuoterForm, mats, over).hours
      if (h > 0 && Number.isFinite(h)) return h
    } catch { /* cotización vieja o incompleta: se usa el estimado */ }
  }
  return DEFAULT_JOB_HOURS
}

/** Las horas de esta obra son un supuesto: nadie las puso y no viene del cotizador. */
export function hoursAssumed(business: Business, item: JobItem): boolean {
  if (item.job.planHours && item.job.planHours > 0) return false
  if (!item.quote?.quoter) return true
  try {
    const { cfg, types, mats, over } = quoterSettings(business)
    const h = calcQuote(cfg, types, item.quote.quoter as unknown as QuoterForm, mats, over).hours
    return !(h > 0 && Number.isFinite(h))
  } catch { return true }
}

/** Horas que le faltan a una obra (según su etapa y las horas reales ya anotadas). */
export function jobLeftHours(business: Business, j: JobItem): number {
  const total = jobHours(business, j)
  const left = total * LEFT[j.job.stage]
  return Math.max(0, j.job.realHours ? Math.min(left, total - j.job.realHours) : left)
}

/** Horas que faltan de las obras en el taller (descontando las horas reales ya anotadas). */
export function backlogHours(business: Business, jobs: JobItem[]): number {
  return jobs.reduce((s, j) => s + jobLeftHours(business, j), 0)
}

/** Suma días de trabajo (sin domingos) a partir de mañana. */
export function addWorkDays(from: string, days: number): string {
  let d = from
  let n = Math.max(1, Math.ceil(days))
  while (n > 0) {
    d = addDays(d, 1)
    if (new Date(`${d}T12:00:00Z`).getUTCDay() !== 0) n--
  }
  return d
}

export type Capacity = { backlogHours: number; backlogDays: number; hoursPerDay: number; /** Entrega de una obra nueva de `newHours`. */ nextDelivery: string; newHours: number }

export function capacity(business: Business, jobs: JobItem[], today: string, newHours = DEFAULT_JOB_HOURS): Capacity {
  const perDay = Math.max(1, quoterSettings(business).cfg.hDia || 8)
  const back = backlogHours(business, jobs)
  return { backlogHours: Math.round(back), backlogDays: Math.round((back / perDay) * 10) / 10, hoursPerDay: perDay, newHours, nextDelivery: addWorkDays(today, (back + newHours) / perDay) }
}

/** Días de trabajo (sin domingos) desde mañana hasta `date`, incluido. */
export function workDaysUntil(today: string, date: string): number {
  let n = 0
  for (let d = addDays(today, 1); d <= date; d = addDays(d, 1)) if (new Date(`${d}T12:00:00Z`).getUTCDay() !== 0) n++
  return n
}

export type DeliveryLoad = { neededHours: number; availableHours: number; over: boolean; others: number }

/** ¿Cabe todo lo que hay que entregar de aquí a `date`? Suma las horas que les faltan a las obras con entrega ese día o antes. */
export function deliveryLoad(business: Business, jobs: JobItem[], today: string, date: string): DeliveryLoad {
  const perDay = Math.max(1, quoterSettings(business).cfg.hDia || 8)
  const due = jobs.filter((j) => j.job.deliveryDate && j.job.deliveryDate <= date && LEFT[j.job.stage] > 0)
  const needed = backlogHours(business, due)
  const available = workDaysUntil(today, date) * perDay
  return { neededHours: Math.round(needed), availableHours: available, over: needed > available + 0.5, others: Math.max(0, due.length - 1) }
}
