// Fecha de entrega realista: cuántas horas de trabajo quedan en las obras del taller y, con las horas que se
// trabajan al día, para cuándo podría entregarse una obra nueva. Es aproximado.
import { addDays, isHoliday } from './dates'
import type { JobItem } from './jobs'
import { calcQuote, projectExtras, quoterSettings, type QuoterForm } from './quoter'
import type { Business, JobStage, Quote } from './types'

/** Qué parte del trabajo falta en cada etapa. */
export const LEFT: Record<JobStage, number> = { anticipo: 1, material: 1, corte: 0.8, armado: 0.45, listo: 0.1, instalado: 0, liquidado: 0 }
/** Si la obra no salió del cotizador, se supone esto (dos días). */
export const DEFAULT_JOB_HOURS = 16

/** Horas que da el cotizador para todo lo que lleva la cotización: el mueble, los demás del proyecto y los otros productos. */
function snapHours(business: Business, snap: NonNullable<Quote['quoter']>): number | undefined {
  try {
    const { cfg, types, mats, over } = quoterSettings(business)
    const form = snap as unknown as QuoterForm
    const own = snap.soloLineas ? 0 : calcQuote(cfg, types, form, mats, over).hours + (snap.sumMore === false ? 0 : projectExtras(cfg, types, form, snap.cut?.more, mats, over).reduce((a, e) => a + e.result.hours, 0))
    const h = own + (snap.lines ?? []).reduce((a, l) => a + (l.hours || 0), 0)
    return h > 0 && Number.isFinite(h) ? h : undefined
  } catch { return undefined } // cotización vieja o incompleta: se usa el estimado
}

/** Horas que lleva la obra: las que puso el dueño o, si no, las que calcula el cotizador (`calc` = solo lo calculado). */
export function jobHours(business: Business, item: JobItem, calc = false): number {
  if (!calc && item.job.planHours && item.job.planHours > 0) return item.job.planHours
  const snap = item.quote?.quoter
  return (snap && snapHours(business, snap)) ?? DEFAULT_JOB_HOURS
}

/** Las horas de esta obra son un supuesto: nadie las puso y no viene del cotizador. */
export function hoursAssumed(business: Business, item: JobItem): boolean {
  if (item.job.planHours && item.job.planHours > 0) return false
  return !item.quote?.quoter || snapHours(business, item.quote.quoter) === undefined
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

/** Días que el dueño apuntó que no trabaja (Mis costos): «MM-DD» se repite cada año, «AAAA-MM-DD» es un solo día. */
export const offDays = (business: Pick<Business, 'quoter'>): readonly string[] => business.quoter?.diasNo ?? []

/** ¿Se trabaja ese día? No en domingo, ni en día festivo oficial, ni en los días que apuntó el dueño. */
export function isWorkDay(day: string, off: readonly string[] = []): boolean {
  return new Date(`${day}T12:00:00Z`).getUTCDay() !== 0 && !isHoliday(day) && !off.includes(day) && !off.includes(day.slice(5))
}

/** Suma días de trabajo (sin domingos, festivos ni los días de `off`) a partir de mañana. */
export function addWorkDays(from: string, days: number, off: readonly string[] = []): string {
  let d = from
  let n = Math.max(1, Math.ceil(days))
  // Tope de vueltas: con una lista de días libres absurda (todo el año) no se queda dando vueltas.
  for (let i = 0; n > 0 && i < 4000; i++) {
    d = addDays(d, 1)
    if (isWorkDay(d, off)) n--
  }
  return d
}

export type Capacity = { backlogHours: number; backlogDays: number; hoursPerDay: number; /** Días de trabajo que tarda en llegar el material. */ leadDays: number; /** Entrega de una obra nueva de `newHours`. */ nextDelivery: string; newHours: number }

/**
 * Para cuándo saldría una obra nueva: primero llega el material (`diasSurtir`), luego lo que ya hay en el taller
 * (`jobs`, más `extraHours` de trabajo ya apalabrado) y al final sus horas.
 */
export function capacity(business: Business, jobs: JobItem[], today: string, newHours = DEFAULT_JOB_HOURS, extraHours = 0): Capacity {
  const { cfg } = quoterSettings(business)
  const perDay = Math.max(1, cfg.hDia || 8)
  const lead = Math.max(0, Math.round(cfg.diasSurtir || 0))
  const back = backlogHours(business, jobs) + Math.max(0, extraHours)
  return { backlogHours: Math.round(back), backlogDays: Math.round((back / perDay) * 10) / 10, hoursPerDay: perDay, leadDays: lead, newHours, nextDelivery: addWorkDays(today, lead + (back + newHours) / perDay, offDays(business)) }
}

/** Días de trabajo desde mañana hasta `date`, incluido. */
export function workDaysUntil(today: string, date: string, off: readonly string[] = []): number {
  let n = 0
  for (let d = addDays(today, 1); d <= date; d = addDays(d, 1)) if (isWorkDay(d, off)) n++
  return n
}

export type DeliveryLoad = { neededHours: number; availableHours: number; over: boolean; others: number }

/** ¿Cabe todo lo que hay que entregar de aquí a `date`? Suma las horas que les faltan a las obras con entrega ese día o antes. */
export function deliveryLoad(business: Business, jobs: JobItem[], today: string, date: string): DeliveryLoad {
  const perDay = Math.max(1, quoterSettings(business).cfg.hDia || 8)
  const due = jobs.filter((j) => j.job.deliveryDate && j.job.deliveryDate <= date && LEFT[j.job.stage] > 0)
  const needed = backlogHours(business, due)
  const available = workDaysUntil(today, date, offDays(business)) * perDay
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

/** La cotización como obra por empezar, para contar sus horas igual que las de una obra. */
const asJob = (q: Quote): JobItem => ({ id: q.id, kind: 'quote', job: { stage: 'anticipo', startedAt: '' }, title: q.title, folio: '', totalCents: 0, incomeCents: 0, balanceCents: 0, quote: q })

/** Horas que lleva lo que pide una cotización (las del cotizador o, si se hizo a mano, el supuesto de dos días). */
export const quoteHours = (business: Business, q: Quote): number => jobHours(business, asJob(q))

/** Horas de las cotizaciones ya aceptadas que todavía no pasan a obra: es trabajo apalabrado que también ocupa el taller. */
export function acceptedHours(business: Business, quotes: Quote[], exceptId?: string): number {
  return quotes.filter((q) => q.status === 'accepted' && !q.job && !q.noJob && !q.deletedAt && q.id !== exceptId).reduce((s, q) => s + quoteHours(business, q), 0)
}

export type DeliveryWindow = { from: string; to: string; text: string; backlogHours: number; backlogDays: number; hours: number; /** Días de trabajo para que llegue el material. */ leadDays: number; /** De `backlogHours`, lo que viene de cotizaciones aceptadas sin obra. */ acceptedHours: number }
/**
 * Entrega de un trabajo nuevo de `hours` horas si lo aceptan hoy: va después de lo que ya hay en el taller y de las
 * cotizaciones aceptadas que aún no son obra (`quotes`).
 * Se da un rango: la fecha que sale de las horas y unos días de colchón (la cuarta parte del plazo, de 2 a 6 días de trabajo).
 */
export function deliveryWindow(business: Business, jobs: JobItem[], today: string, hours: number, quotes: Quote[] = [], exceptId?: string): DeliveryWindow {
  const h = hours > 0 && Number.isFinite(hours) ? hours : DEFAULT_JOB_HOURS
  const accepted = acceptedHours(business, quotes, exceptId)
  const off = offDays(business)
  const cap = capacity(business, jobs.filter((j) => j.job.stage !== 'liquidado' && j.id !== exceptId), today, h, accepted)
  const days = workDaysUntil(today, cap.nextDelivery, off)
  const to = addWorkDays(cap.nextDelivery, Math.min(6, Math.max(2, Math.round(days * 0.25))), off)
  return { from: cap.nextDelivery, to, text: rangeText(cap.nextDelivery, to, today), backlogHours: cap.backlogHours, backlogDays: cap.backlogDays, hours: Math.round(h), leadDays: cap.leadDays, acceptedHours: Math.round(accepted) }
}

/** De dónde salió la fecha, en una frase: «3 días para el material + 16 h en el taller + 7 h de esto». */
export function windowWhy(w: DeliveryWindow): string {
  const shop = w.backlogHours - w.acceptedHours
  return [w.leadDays > 0 && `${w.leadDays} ${w.leadDays === 1 ? 'día' : 'días'} para el material`, shop > 0 && `${shop} h en el taller`, w.acceptedHours > 0 && `${w.acceptedHours} h de cotizaciones aceptadas`, `${w.hours} h de esto`].filter(Boolean).join(' + ')
}
