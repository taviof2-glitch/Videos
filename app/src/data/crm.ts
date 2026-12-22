// Cosas de clientes que ayudan a vender más: por qué se pierden cotizaciones, quién recomienda,
// fechas para volver a escribirles, lista de espera y obras atoradas.
import { dayKey } from './dates'
import { db } from './db'
import { updateBusiness } from './business'
import type { Business, Contact, Quote, WaitItem } from './types'

export const LOST_REASONS = ['Precio', 'Tiempo de entrega', 'Se fue con otro', 'Ya no lo quiso', 'No contestó', 'Otro'] as const

export async function setLostReason(quoteId: string, reason: string): Promise<void> {
  await db.quote.update(quoteId, { lostReason: reason, updatedAt: new Date().toISOString() })
}

export type LostRow = { reason: string; count: number; cents: number; share: number }
/** Por qué se perdieron las cotizaciones rechazadas, de más a menos. */
export function lostSummary(quotes: Pick<Quote, 'status' | 'lostReason' | 'totalCents' | 'deletedAt'>[]): LostRow[] {
  const lost = quotes.filter((q) => q.status === 'rejected' && !q.deletedAt)
  const by = new Map<string, { count: number; cents: number }>()
  for (const q of lost) {
    const k = q.lostReason || 'Sin anotar'
    const r = by.get(k) ?? { count: 0, cents: 0 }
    by.set(k, { count: r.count + 1, cents: r.cents + q.totalCents })
  }
  return [...by].map(([reason, r]) => ({ reason, ...r, share: lost.length ? r.count / lost.length : 0 })).sort((a, b) => b.count - a.count)
}

/** Cuánta gente mandó cada quien, de más a menos. */
export function referrals(contacts: Pick<Contact, 'referredBy' | 'deletedAt' | 'name'>[]): { name: string; sent: string[] }[] {
  const by = new Map<string, { name: string; sent: string[] }>()
  for (const c of contacts) {
    const who = c.referredBy?.trim()
    if (!who || c.deletedAt) continue
    const k = who.toLowerCase()
    const r = by.get(k) ?? { name: who, sent: [] }
    r.sent.push(c.name)
    by.set(k, r)
  }
  return [...by.values()].sort((a, b) => b.sent.length - a.sent.length)
}

const mmdd = (day: string) => day.slice(5)
const addDays = (day: string, n: number) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

export type ClientDate = { contactId: string; name: string; phone: string; day: string; kind: 'cumple' | 'aniversario'; text: string }
/** Cumpleaños y aniversarios de entrega (1, 2, 3… años) de hoy a 7 días. */
export function upcomingDates(contacts: Contact[], quotes: Pick<Quote, 'contactId' | 'job' | 'title' | 'deletedAt'>[], today: string, days = 7): ClientDate[] {
  const window = new Map(Array.from({ length: days + 1 }, (_, i) => { const d = addDays(today, i); return [mmdd(d), d] as const }))
  const live = new Map(contacts.filter((c) => !c.deletedAt).map((c) => [c.id, c]))
  const out: ClientDate[] = []
  for (const c of live.values()) {
    const day = c.birthday && window.get(c.birthday)
    if (day) out.push({ contactId: c.id, name: c.name, phone: c.phone, day, kind: 'cumple', text: `Cumpleaños de ${c.name}` })
  }
  for (const q of quotes) {
    const at = q.job?.deliveredAt
    const c = live.get(q.contactId)
    if (!at || !c || q.deletedAt) continue
    const day = window.get(mmdd(at))
    const years = day ? Number(day.slice(0, 4)) - Number(at.slice(0, 4)) : 0
    if (day && years >= 1) out.push({ contactId: c.id, name: c.name, phone: c.phone, day, kind: 'aniversario', text: `${years === 1 ? '1 año' : `${years} años`} de «${q.title || 'su mueble'}» de ${c.name}: ofrécele mantenimiento` })
  }
  return out.sort((a, b) => a.day.localeCompare(b.day))
}

/** Obras que llevan demasiados días en la misma etapa (sin contar las liquidadas). `startedAt` es un instante: su día se saca en la zona del negocio. */
export function stuckJobs<T extends { job: { stage: string; stageAt?: string; startedAt: string }; title: string; id: string }>(jobs: T[], today: string, timeZone: string, limit = 10): (T & { days: number })[] {
  return jobs
    .filter((j) => j.job.stage !== 'liquidado')
    .map((j) => ({ ...j, days: Math.floor((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${j.job.stageAt ?? dayKey(j.job.startedAt, timeZone)}T12:00:00Z`)) / 86_400_000) }))
    .filter((j) => j.days >= limit)
    .sort((a, b) => b.days - a.days)
}

export const listWait = (b: Pick<Business, 'waitlist'>): WaitItem[] => [...(b.waitlist ?? [])].sort((a, c) => a.at.localeCompare(c.at))
export async function addWait(b: Business, input: { name: string; phone?: string; what?: string }): Promise<void> {
  const name = input.name.trim()
  if (!name) throw new Error('Pon el nombre')
  await updateBusiness(b.id, { waitlist: [...(b.waitlist ?? []), { id: crypto.randomUUID(), name, phone: (input.phone ?? '').trim(), what: (input.what ?? '').trim(), at: new Date().toISOString() }] })
}
export async function removeWait(b: Business, id: string): Promise<void> {
  await updateBusiness(b.id, { waitlist: (b.waitlist ?? []).filter((w) => w.id !== id) })
}

/** Promedio de la encuesta de entrega y cuántos lo recomendarían. */
export function surveySummary(jobs: { job: { survey?: { score: number; recommend?: boolean } } }[]): { count: number; avg: number; recommend: number } | undefined {
  const s = jobs.map((j) => j.job.survey).filter((x): x is { score: number; recommend?: boolean } => !!x && x.score > 0)
  if (!s.length) return undefined
  return { count: s.length, avg: Math.round((s.reduce((a, x) => a + x.score, 0) / s.length) * 10) / 10, recommend: s.filter((x) => x.recommend).length }
}
