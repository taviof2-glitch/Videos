// Citas como archivo de calendario (.ics) con sus avisos, para el calendario del teléfono.
// Sin importar nada: también lo usa la función del servidor (api/_cal.ts).
/** Los mismos de `types.ts`. */
type AppointmentKind = 'medir' | 'instalar' | 'entregar' | 'otro' | 'recordatorio'

export interface CalEvent {
  id: string
  /** Versión: con el mismo id, la más alta reemplaza a la anterior. */
  rev: number
  title: string
  /** Día (AAAA-MM-DD) y hora (HH:MM) del negocio; sin hora ocupa todo el día. */
  date: string
  time?: string
  minutes?: number
  location?: string
  note?: string
  /** Minutos antes; sin hora se cuentan desde las 8:00 de ese día. */
  alarms: number[]
  cancelled?: boolean
  updatedAt: string
}

export const MAX_ALARMS = 5
/** Sin hora, los avisos se cuentan desde las 8:00. */
const MORNING = 8 * 60

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

/** Avisos de siempre por tipo, en minutos antes. Entregar: un día antes y a las 8:00 de ese día. */
export function defaultAlarms(kind: AppointmentKind, time?: string): number[] {
  switch (kind) {
    case 'medir': return [1440, 60]
    case 'instalar': return [1440, 120]
    case 'entregar': return [1440, time ? Math.max(0, minutesOf(time) - MORNING) : 0]
    case 'recordatorio': return [0]
    default: return [60]
  }
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[,;]/g, (c) => `\\${c}`).replace(/\r\n|\r|\n/g, '\\n')
const stamp = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z'
const dayOnly = (ms: number) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, '')

/** Dobla a 75 bytes por renglón, sin partir una letra con acento ni un emoji. */
function fold(line: string): string {
  const enc = new TextEncoder()
  let out = ''
  let used = 0
  for (const ch of line) {
    const n = enc.encode(ch).length
    if (used + n > 75) {
      out += '\r\n '
      used = 1
    }
    out += ch
    used += n
  }
  return out
}

/** Diferencia (ms) entre la hora de la zona y UTC en un instante. */
function offsetMs(ms: number, timeZone: string): number {
  const p: Record<string, number> = {}
  const f = new Intl.DateTimeFormat('en-CA', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  for (const x of f.formatToParts(ms)) if (x.type !== 'literal') p[x.type] = Number(x.value)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms
}

/** Hora del negocio → instante UTC (se corrige dos veces por si ese día cambia el horario). */
function toUtc(date: string, time: string, timeZone: string): number {
  const wall = Date.parse(`${date}T${time}:00Z`)
  return wall - offsetMs(wall - offsetMs(wall, timeZone), timeZone)
}

/** Cuánto antes (o después, en citas sin hora) del inicio suena. */
function trigger(before: number): string {
  const n = Math.abs(before)
  const size = n && n % 1440 === 0 ? `P${n / 1440}D` : n && n % 60 === 0 ? `PT${n / 60}H` : `PT${n}M`
  return `TRIGGER:${before > 0 ? '-' : ''}${size}`
}

function vevent(e: CalEvent, timeZone: string): string[] {
  const timed = !!e.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)
  let when: string[]
  if (timed) {
    const start = toUtc(e.date, e.time!, timeZone)
    when = [`DTSTART:${stamp(start)}`, `DTEND:${stamp(start + (e.minutes ?? 90) * 60_000)}`]
  } else {
    const day = Date.parse(`${e.date}T00:00:00Z`)
    when = [`DTSTART;VALUE=DATE:${dayOnly(day)}`, `DTEND;VALUE=DATE:${dayOnly(day + 86_400_000)}`]
  }
  const changed = stamp(Date.parse(e.updatedAt) || Date.now())
  const alarms = e.cancelled ? [] : [...new Set(e.alarms)].filter((m) => Number.isInteger(m) && m >= 0).slice(0, MAX_ALARMS)
  return [
    'BEGIN:VEVENT', `UID:${e.id}@houselite`, `SEQUENCE:${e.rev}`, `DTSTAMP:${changed}`, `LAST-MODIFIED:${changed}`, ...when,
    `STATUS:${e.cancelled ? 'CANCELLED' : 'CONFIRMED'}`, `SUMMARY:${esc(e.title)}`,
    ...(e.location ? [`LOCATION:${esc(e.location)}`] : []), ...(e.note ? [`DESCRIPTION:${esc(e.note)}`] : []),
    ...alarms.flatMap((m) => ['BEGIN:VALARM', 'ACTION:DISPLAY', trigger(timed ? m : m - MORNING), `DESCRIPTION:${esc(e.title)}`, 'END:VALARM']),
    'END:VEVENT',
  ]
}

export function calendarIcs(events: CalEvent[], o: { name: string; timeZone: string; method?: 'PUBLISH'; /** Solo en un calendario suscrito: cada cuánto se sugiere volver a leerlo. */ refreshHours?: number }): string {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Houselite//Agenda//ES', 'CALSCALE:GREGORIAN', ...(o.method ? [`METHOD:${o.method}`] : []),
    `X-WR-CALNAME:${esc(o.name)}`, ...(o.refreshHours ? [`REFRESH-INTERVAL;VALUE=DURATION:PT${o.refreshHours}H`, `X-PUBLISHED-TTL:PT${o.refreshHours}H`] : []), ...events.flatMap((e) => vevent(e, o.timeZone)), 'END:VCALENDAR',
  ]
  return lines.map(fold).join('\r\n') + '\r\n'
}

/** Una sola cita con un aviso de una hora: envoltura de siempre sobre `calendarIcs`. */
export function appointmentIcs(a: { id: string; date: string; time?: string; title: string; address?: string; note?: string }, summary: string, timeZone: string, now = new Date()): string {
  return calendarIcs([{ id: a.id, rev: 0, title: summary, date: a.date, time: a.time, location: a.address, note: a.note, alarms: [60], updatedAt: now.toISOString() }], { name: 'Houselite', timeZone })
}
