// Agenda: visitas para medir, instalaciones, entregas y otras citas del taller.
import { db } from './db'
import { dayKey, timeKey } from './dates'
import type { Appointment, AppointmentKind } from './types'
import { defaultAlarms, MAX_ALARMS, type CalEvent } from './ics'
import { actorId } from './team'

export const KIND_LABEL: Record<AppointmentKind, string> = { medir: 'Ir a medir', instalar: 'Instalar', entregar: 'Entregar', otro: 'Otra cita', recordatorio: 'Recordatorio' }
export const KINDS = Object.keys(KIND_LABEL) as AppointmentKind[]
/** El nombre del tipo. Uno que esta versión todavía no conoce (llegó de un teléfono más nuevo) es una cita, no una falla. */
export const kindLabel = (k: string) => KIND_LABEL[k as AppointmentKind] ?? 'Cita'

export type AppointmentInput = {
  kind: AppointmentKind
  date: string
  time?: string
  contactId?: string
  title?: string
  address?: string
  note?: string
  linkId?: string
  /** Minutos antes. Sin mandar: los de su tipo; vacío: ninguno. */
  alarms?: number[]
}

function cleanAlarms(list: number[]): number[] {
  const out = [...new Set(list)].sort((a, b) => b - a)
  if (out.some((m) => !Number.isInteger(m) || m < 0 || m > 28 * 1440)) throw new Error('Ese aviso no es válido')
  if (out.length > MAX_ALARMS) throw new Error(`Son máximo ${MAX_ALARMS} avisos por cita`)
  return out
}

function clean(input: AppointmentInput) {
  if (!KINDS.includes(input.kind)) throw new Error('Elige qué tipo de cita es')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new Error('Elige el día')
  const time = (input.time ?? '').trim()
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('La hora no es válida')
  const title = (input.title ?? '').trim()
  if (!title && !input.contactId) throw new Error(input.kind === 'recordatorio' ? 'Escribe qué quieres recordar' : 'Escribe a quién se visita o elige un cliente')
  return {
    kind: input.kind, date: input.date, title, address: (input.address ?? '').trim(), note: (input.note ?? '').trim(),
    ...(time && { time }), ...(input.contactId && { contactId: input.contactId }), ...(input.linkId && { linkId: input.linkId }),
    ...(input.alarms && { alarms: cleanAlarms(input.alarms) }),
  }
}

export async function createAppointment(businessId: string, input: AppointmentInput): Promise<Appointment> {
  const now = new Date().toISOString()
  const by = await actorId(businessId)
  const a: Appointment = { id: crypto.randomUUID(), businessId, ...clean(input), ...(by && { createdBy: by }), createdAt: now, updatedAt: now }
  await db.appointment.add(a)
  return a
}

export async function updateAppointment(id: string, input: AppointmentInput): Promise<Appointment> {
  return db.transaction('rw', db.appointment, async () => {
    const cur = await db.appointment.get(id)
    if (!cur || cur.deletedAt) throw new Error('La cita ya no existe')
    const { time: _t, contactId: _c, linkId: _l, alarms: _a, recordatorio: _r, ...rest } = cur as Appointment & { recordatorio?: unknown }
    const next: Appointment = { ...rest, ...clean(input), rev: (cur.rev ?? 0) + 1, updatedAt: new Date().toISOString() }
    await db.appointment.put(next)
    return next
  })
}

export async function setAppointmentDone(id: string, done: boolean): Promise<void> {
  await db.transaction('rw', db.appointment, async () => {
    const a = await db.appointment.get(id)
    if (a) await db.appointment.update(id, { done, rev: (a.rev ?? 0) + 1, updatedAt: new Date().toISOString() })
  })
}

/** Marca o desmarca una cosa de la lista para salir a instalar. */
export async function toggleChecked(id: string, key: string): Promise<void> {
  await db.transaction('rw', db.appointment, async () => {
    const a = await db.appointment.get(id)
    if (!a) return
    const cur = a.checked ?? []
    await db.appointment.update(id, { checked: cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key], updatedAt: new Date().toISOString() })
  })
}

export async function removeAppointment(id: string): Promise<void> {
  const now = new Date().toISOString()
  await db.transaction('rw', db.appointment, async () => {
    const a = await db.appointment.get(id)
    if (a && !a.deletedAt) await db.appointment.update(id, { deletedAt: now, rev: (a.rev ?? 0) + 1, updatedAt: now })
  })
}

export async function getAppointment(id: string): Promise<Appointment | undefined> {
  const a = await db.appointment.get(id)
  return a && !a.deletedAt ? a : undefined
}

const byWhen = (a: Appointment, b: Appointment) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99')

/** Citas entre dos días (incluidos), en orden de día y hora. */
export async function listAppointments(businessId: string, from: string, to: string): Promise<Appointment[]> {
  const rows = await db.appointment.where('[businessId+date]').between([businessId, from], [businessId, to], true, true).toArray()
  return rows.filter((a) => !a.deletedAt).sort(byWhen)
}

/** Citas pendientes de días pasados (no se marcaron como hechas). */
export async function overdueAppointments(businessId: string, today: string): Promise<Appointment[]> {
  const rows = await db.appointment.where('[businessId+date]').between([businessId, '0000-00-00'], [businessId, today], true, false).toArray()
  return rows.filter((a) => !a.deletedAt && !a.done).sort(byWhen)
}

/** Enlace para abrir la dirección en Google Maps (o la app de mapas del teléfono). */
export const mapsLink = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`

/** «10:30» → «10:30 a. m.» */
export function formatTime(t?: string): string {
  if (!t) return 'Sin hora'
  const [h, m] = t.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`
}

/** Avisos que le tocan a la cita: los escogidos o, si no se escogió, los de su tipo. */
export const alarmsOf = (a: Pick<Appointment, 'kind' | 'time' | 'alarms'>): number[] => a.alarms ?? defaultAlarms(a.kind, a.time)

const enMinutos = (day: string, time: string) => Date.parse(`${day}T${time}:00Z`) / 60_000

/** ¿Ya empezó? Sin hora dura todo el día. */
export const yaPaso = (a: { date: string; time?: string }, timeZone: string, now = Date.now()): boolean => {
  const hoy = dayKey(now, timeZone)
  return a.date < hoy || (a.date === hoy && !!a.time && a.time < timeKey(now, timeZone))
}

/** Los avisos que todavía alcanzan a sonar; los de una hora que ya pasó, no. Sin hora se cuentan desde las 8:00. */
export function avisosPorSonar(alarms: number[], a: { date: string; time?: string }, timeZone: string, now = Date.now()): number[] {
  const ahora = enMinutos(dayKey(now, timeZone), timeKey(now, timeZone)), empieza = enMinutos(a.date, a.time || '08:00')
  return alarms.filter((m) => empieza - m > ahora)
}

/** Los avisos en un renglón: «1 día antes; ese día, 8:00 a. m.». */
export const avisosTexto = (alarms: number[], time?: string) => alarms.map((m) => alarmLabel(m, time).replace(/^\p{L}/u, (l) => l.toLowerCase())).join('; ')

/** «1 hora antes»; sin hora, contado desde las 8:00: «1 día antes, 8:00 a. m.». */
export function alarmLabel(minutes: number, time?: string): string {
  const [h, m] = (time || '08:00').split(':').map(Number)
  const at = h * 60 + m - minutes
  const clock = ((at % 1440) + 1440) % 1440
  const days = -Math.floor(at / 1440)
  const before = days === 0 ? 'Ese día' : days === 1 ? '1 día antes' : `${days} días antes`
  const exact = `${before}, ${formatTime(`${String(Math.floor(clock / 60)).padStart(2, '0')}:${String(clock % 60).padStart(2, '0')}`)}`
  if (!time) return exact
  if (minutes === 0) return 'A la hora'
  if (minutes % 1440 === 0) return before
  if (minutes < 60) return `${minutes} minutos antes`
  if (minutes % 60 === 0 && minutes <= 240) return minutes === 60 ? '1 hora antes' : `${minutes / 60} horas antes`
  return exact
}

// Lo que ya se agregó al calendario de ESTE teléfono: cada teléfono tiene su calendario, por eso no se sincroniza.
type Sent = { sig: string; event: CalEvent }
const SENT_KEY = (businessId: string) => `houselite-calendario-${businessId}`

function readSent(businessId: string): Record<string, Sent> {
  try {
    const d = JSON.parse(localStorage.getItem(SENT_KEY(businessId)) ?? 'null') as Record<string, Sent> | null
    if (!d || typeof d !== 'object') return {}
    return Object.fromEntries(Object.entries(d).filter(([, s]) => typeof s?.sig === 'string' && typeof s.event?.date === 'string' && typeof s.event.rev === 'number'))
  } catch {
    return {}
  }
}

function writeSent(businessId: string, all: Record<string, Sent>): void {
  // Lo de hace más de un mes ya no sirve para avisar.
  const old = new Date(Date.now() - 31 * 86_400_000).toISOString().slice(0, 10)
  try {
    localStorage.setItem(SENT_KEY(businessId), JSON.stringify(Object.fromEntries(Object.entries(all).filter(([, s]) => s.event.date >= old))))
  } catch { /* sin espacio: solo no se avisará si cambia */ }
}

/** Lo que se ve en el calendario; marcarla hecha o revisar su lista no lo cambia. */
const signature = (a: Appointment) => JSON.stringify([a.kind, a.date, a.time ?? '', a.contactId ?? '', a.title, a.address, a.note, alarmsOf(a)])

/** La cita como evento de calendario. Si ya se había agregado y cambió, lleva una versión más alta para que la reemplace. */
export function calendarEvent(a: Appointment, contactName?: string): CalEvent {
  const sent = readSent(a.businessId)[a.id]
  const next = sent ? sent.event.rev + (sent.sig === signature(a) ? 0 : 1) : 0
  return {
    id: a.id, rev: Math.max(a.rev ?? 0, next), title: `${kindLabel(a.kind)}: ${[contactName, a.title].filter(Boolean).join(' · ')}`,
    date: a.date, ...(a.time && { time: a.time }), minutes: a.kind === 'recordatorio' ? 15 : 90,
    ...(a.address && { location: a.address }), ...(a.note && { note: a.note }), alarms: alarmsOf(a), updatedAt: a.updatedAt,
  }
}

/** Una cita guardada y su evento; nada si ya se borró. */
export async function calendarFor(id: string): Promise<{ appointment: Appointment; event: CalEvent } | undefined> {
  const a = await db.appointment.get(id)
  if (!a || a.deletedAt) return undefined
  return { appointment: a, event: calendarEvent(a, a.contactId ? (await db.contact.get(a.contactId))?.name : undefined) }
}

/** ¿Está en el calendario de este teléfono? «cambio»: está, pero con datos viejos. */
export function calendarState(a: Appointment): 'no' | 'si' | 'cambio' {
  const sent = readSent(a.businessId)[a.id]
  return !sent ? 'no' : sent.sig === signature(a) ? 'si' : 'cambio'
}

export function markInCalendar(a: Appointment, event: CalEvent): void {
  writeSent(a.businessId, { ...readSent(a.businessId), [a.id]: { sig: signature(a), event } })
}

/** Ya no se avisa de esa cita en este teléfono (se quitó del calendario). */
export function forgetCalendar(businessId: string, id: string): void {
  const all = readSent(businessId)
  delete all[id]
  writeSent(businessId, all)
}

export type CalendarPending = { id: string; why: 'cambio'; appointment: Appointment; event: CalEvent } | { id: string; why: 'cancelada'; event: CalEvent }

/** Citas que se agregaron al calendario de este teléfono y luego cambiaron o se borraron (aquí o en otro teléfono). */
export async function calendarPending(businessId: string, today: string): Promise<CalendarPending[]> {
  const sent = readSent(businessId)
  const rows = await db.appointment.bulkGet(Object.keys(sent))
  const out: CalendarPending[] = []
  for (const a of rows) {
    if (!a || a.businessId !== businessId) continue
    const { event, sig } = sent[a.id]
    if (a.deletedAt) {
      if (event.date >= today) out.push({ id: a.id, why: 'cancelada', event: { ...event, title: `Cancelada: ${event.title}`, rev: Math.max(a.rev ?? 0, event.rev + 1), cancelled: true, updatedAt: a.updatedAt } })
    } else if (!a.done && sig !== signature(a) && (event.date >= today || a.date >= today)) {
      const name = a.contactId ? (await db.contact.get(a.contactId))?.name : undefined
      out.push({ id: a.id, why: 'cambio', appointment: a, event: calendarEvent(a, name) })
    }
  }
  return out.sort((x, y) => x.event.date.localeCompare(y.event.date))
}

/** Citas por venir que se agregaron a mano al calendario de este teléfono. Las que ya se borraron aquí salen en `calendarPending`, para quitarlas. */
export async function handAdded(businessId: string, today: string): Promise<CalEvent[]> {
  const sent = Object.entries(readSent(businessId))
  const rows = await db.appointment.bulkGet(sent.map(([id]) => id))
  return sent.filter((_, i) => rows[i] && !rows[i].deletedAt).map(([, s]) => s.event).filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''))
}

export const TEST_TITLE = 'Prueba de Houselite'

/** Cita de prueba: dentro de 10 minutos, con aviso a los 5. Si ya hay una, se mueve esa. */
export async function testAppointment(businessId: string, timeZone: string, now = Date.now()): Promise<Appointment> {
  const at = now + 10 * 60_000
  const input: AppointmentInput = { kind: 'recordatorio', title: TEST_TITLE, date: dayKey(at, timeZone), time: timeKey(at, timeZone), alarms: [5] }
  const old = await findTest(businessId)
  return old ? updateAppointment(old.id, input) : createAppointment(businessId, input)
}

export async function findTest(businessId: string): Promise<Appointment | undefined> {
  return (await db.appointment.where('businessId').equals(businessId).toArray()).find((a) => a.title === TEST_TITLE && a.kind === 'recordatorio' && !a.deletedAt)
}
