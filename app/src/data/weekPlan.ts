// Plan de la semana en el taller: qué obra se trabaja cada día (lunes a sábado), con las horas que le faltan a cada
// una repartidas entre sus días, y aviso cuando un día pasa de las horas de trabajo.
import { addDays, weekStart } from './dates'
import { jobLeftHours } from './capacity'
import { updateJob, type JobItem } from './jobs'
import { quoterSettings } from './quoter'
import type { Business } from './types'

const DONE = ['instalado', 'liquidado']
export const planWeekDays = (anyDay: string) => Array.from({ length: 6 }, (_, i) => addDays(weekStart(anyDay), i))
export const isPlannable = (j: JobItem) => !DONE.includes(j.job.stage)
export const hoursPerDay = (b: Business) => Math.max(1, quoterSettings(b).cfg.hDia || 8)

export type PlanEntry = { job: JobItem; hours: number }
export type PlanDay = { day: string; entries: PlanEntry[]; hours: number; over: boolean }

const byDelivery = (jobs: JobItem[]) => jobs.filter(isPlannable).sort((a, b) => (a.job.deliveryDate ?? '9999').localeCompare(b.job.deliveryDate ?? '9999'))

/**
 * Reparto de horas de todas las obras en TODOS sus días planeados de hoy en adelante (no solo una semana): cada obra
 * gasta sus horas en orden de fecha, así lo que ya se trabaja una semana no se repite en la siguiente. Los días se
 * llenan hasta las horas de trabajo (entrega más cercana primero); lo que no cabe se reparte igual y sobrecarga.
 */
function allocate(business: Business, jobs: JobItem[], today: string, only?: (day: string) => boolean) {
  const cap = hoursPerDay(business)
  const used = new Map<string, number>()
  const got = new Map<string, Map<string, number>>()
  for (const j of byDelivery(jobs)) {
    const planned = [...new Set(j.job.planDays ?? [])].filter((d) => d >= today && (!only || only(d))).sort()
    if (!planned.length) continue
    let left = jobLeftHours(business, j)
    const mine = new Map(planned.map((d) => [d, 0]))
    for (const d of planned) {
      const u = used.get(d) ?? 0
      const take = Math.max(0, Math.min(cap - u, left))
      mine.set(d, take); used.set(d, u + take); left -= take
    }
    if (left > 0.05) for (const d of planned) { const extra = left / planned.length; mine.set(d, mine.get(d)! + extra); used.set(d, (used.get(d) ?? 0) + extra) }
    got.set(j.id, mine)
  }
  return { cap, used, got }
}

/** Horas de cada obra en los días pedidos (normalmente una semana), ya descontando lo planeado en días anteriores. */
export function planByDay(business: Business, jobs: JobItem[], days: string[], today: string): PlanDay[] {
  const { cap, used, got } = allocate(business, jobs, today)
  const order = byDelivery(jobs)
  return days.map((day) => {
    const entries = order.filter((j) => got.get(j.id)?.has(day)).map((j) => ({ job: j, hours: Math.round(got.get(j.id)!.get(day)! * 10) / 10 }))
    const hours = Math.round((used.get(day) ?? 0) * 10) / 10
    return { day, entries, hours, over: hours > cap + 0.05 }
  })
}

/**
 * Acomodo automático: las obras por fecha de entrega (las atrasadas y más cercanas primero), llenando cada día hasta
 * las horas de trabajo, desde hoy (o el primer día si es futuro) en los `days` dados (una semana o varias seguidas).
 * A cada obra se le descuentan las horas que ya tiene planeadas en días anteriores a `days`. Regresa obra → días.
 */
export function autoPlan(business: Business, jobs: JobItem[], days: string[], today: string): Map<string, string[]> {
  const cap = hoursPerDay(business)
  const open = days.filter((d) => d >= today).sort()
  const free = new Map(open.map((d) => [d, cap]))
  const out = new Map<string, string[]>()
  const first = open[0] ?? ''
  const before = allocate(business, jobs, today, (d) => d < first).got
  for (const j of byDelivery(jobs)) {
    let left = jobLeftHours(business, j)
    for (const h of before.get(j.id)?.values() ?? []) left -= h
    const mine: string[] = []
    for (const d of open) {
      if (left <= 0.05) break
      const f = free.get(d)!
      if (f <= 0.05) continue
      const take = Math.min(f, left)
      free.set(d, f - take)
      left -= take
      mine.push(d)
    }
    if (mine.length) out.set(j.id, mine)
  }
  return out
}

/** Días de trabajo (lunes a sábado) de `weeks` semanas seguidas, empezando en la semana de `anyDay`. */
export const planHorizon = (anyDay: string, weeks = 12) => Array.from({ length: weeks }, (_, w) => planWeekDays(addDays(anyDay, w * 7))).flat()

/** Guarda el plan de la semana: reemplaza los días de esta semana de cada obra y conserva los de otras semanas. */
export async function savePlan(jobs: JobItem[], days: string[], plan: Map<string, string[]>): Promise<void> {
  const inWeek = new Set(days)
  for (const j of jobs.filter(isPlannable)) {
    const keep = (j.job.planDays ?? []).filter((d) => !inWeek.has(d))
    const next = [...keep, ...(plan.get(j.id) ?? [])].sort()
    const cur = [...(j.job.planDays ?? [])].sort()
    if (next.join() !== cur.join()) await updateJob(j.id, { planDays: next.length ? next : undefined })
  }
}

export async function togglePlanDay(job: JobItem, day: string): Promise<void> {
  const cur = job.job.planDays ?? []
  const next = cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day].sort()
  await updateJob(job.id, { planDays: next.length ? next : undefined })
}
