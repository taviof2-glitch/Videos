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

const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** «del 12 al 17 de enero» · «del 29 de enero al 3 de febrero» (con el año si no es el de hoy). */
export function rangeText(from: string, to: string, today: string): string {
  const d = (k: string) => Number(k.slice(8, 10)), m = (k: string) => MES[Number(k.slice(5, 7)) - 1]
  const y = to.slice(0, 4) !== today.slice(0, 4) ? ` de ${to.slice(0, 4)}` : ''
  if (from === to) return `el ${d(to)} de ${m(to)}${y}`
  return from.slice(0, 7) === to.slice(0, 7) ? `del ${d(from)} al ${d(to)} de ${m(to)}${y}` : `del ${d(from)} de ${m(from)} al ${d(to)} de ${m(to)}${y}`
}

export type DeliveryWindow = { from: string; to: string; text: string; backlogHours: number; backlogDays: number; hours: number }
/**
 * Entrega de un trabajo nuevo de `hours` horas si lo aceptan hoy: va después de lo que ya hay en el taller.
 * Se da un rango: la fecha que sale de las horas y unos días de colchón (la cuarta parte del plazo, de 2 a 6 días de trabajo).
 */
export function deliveryWindow(business: Business, jobs: JobItem[], today: string, hours: number): DeliveryWindow {
  const h = hours > 0 && Number.isFinite(hours) ? hours : DEFAULT_JOB_HOURS
  const cap = capacity(business, jobs.filter((j) => j.job.stage !== 'liquidado'), today, h)
  const days = workDaysUntil(today, cap.nextDelivery)
  const to = addWorkDays(cap.nextDelivery, Math.min(6, Math.max(2, Math.round(days * 0.25))))
  return { from: cap.nextDelivery, to, text: rangeText(cap.nextDelivery, to, today), backlogHours: cap.backlogHours, backlogDays: cap.backlogDays, hours: Math.round(h) }
}
