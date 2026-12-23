// El calendario del iPhone lee aquí la agenda: /cal/<token>.ics → api/galeria.ts?cal=<token>.
// Los datos ya salen de la base sin notas, montos ni teléfonos (0023_calendar_feed.sql). El token nunca se escribe en los registros.
import { calendarIcs, defaultAlarms, type CalEvent } from '../src/data/ics.js'
import { dayKey, timeKey } from '../src/data/dates.js'
import { SUPABASE_KEY, SUPABASE_URL } from './_auth.js'

type Res = { status: (n: number) => Res; setHeader: (k: string, v: string) => void; send: (b: string) => void }
/** Una cita como la entrega `calendar_events`. */
export type CalRow = { id: string; rev?: number; kind?: string; who?: string; title?: string; address?: string; date: string; time?: string; alarms?: unknown[]; done?: boolean; cancelled?: boolean; updatedAt?: string }
export type CalData = { name?: string; timezone?: string; events: CalRow[] }

const KIND: Record<string, string> = { medir: 'Ir a medir', instalar: 'Instalar', entregar: 'Entregar', otro: 'Otra cita', recordatorio: 'Recordatorio' }
const minutes = (day: string, time: string) => Date.parse(`${day}T${time}:00Z`) / 60_000

export function safeZone(tz?: string): string {
  try {
    if (tz) return new Intl.DateTimeFormat('es', { timeZone: tz }).resolvedOptions().timeZone
  } catch { /* zona que no existe */ }
  return 'America/Mexico_City'
}

/** La cita como evento. Hecha o cancelada no suena, y un aviso cuya hora ya pasó no va: algunos calendarios lo sonarían al bajarlo. Nada si el día no existe. */
export function eventOf(r: CalRow, timeZone: string, now = Date.now()): CalEvent | undefined {
  const starts = minutes(r.date, r.time ?? '08:00')
  if (Number.isNaN(starts) || new Date(starts * 60_000).toISOString().slice(0, 10) !== r.date) return undefined
  const kind = r.kind && r.kind in KIND ? (r.kind as Parameters<typeof defaultAlarms>[0]) : 'otro'
  const current = minutes(dayKey(now, timeZone), timeKey(now, timeZone))
  const alarms = (r.alarms ?? defaultAlarms(kind, r.time)).filter((m): m is number => Number.isInteger(m) && (m as number) >= 0 && (m as number) <= 28 * 1440)
  const what = [r.who, r.title].filter(Boolean).join(' · ')
  return {
    id: r.id, rev: Number.isInteger(r.rev) && r.rev! >= 0 ? r.rev! : 0,
    title: `${r.cancelled ? 'Cancelada: ' : ''}${KIND[kind]}${what ? `: ${what}` : ''}`,
    date: r.date, ...(r.time && { time: r.time }), minutes: kind === 'recordatorio' ? 15 : 90, ...(r.address && { location: r.address }),
    alarms: r.done || r.cancelled ? [] : alarms.filter((m) => starts - m > current), ...(r.cancelled && { cancelled: true }), updatedAt: r.updatedAt ?? '',
  }
}

export function feedIcs(d: CalData, now = Date.now()): string {
  const timeZone = safeZone(d.timezone)
  const events = (Array.isArray(d.events) ? d.events : []).map((r) => eventOf(r, timeZone, now)).filter((e): e is CalEvent => !!e)
  return calendarIcs(events, { name: d.name ? `Houselite · ${d.name}` : 'Houselite', timeZone, method: 'PUBLISH', refreshHours: 1 })
}

export async function sendFeed(raw: string, res: Res): Promise<void> {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  res.setHeader('Referrer-Policy', 'no-referrer')
  const token = raw.replace(/\.ics$/i, '')
  const text = (code: number, body: string) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.status(code).send(body)
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return text(404, 'No existe.')
  const corte = new AbortController()
  const reloj = setTimeout(() => corte.abort(), 8_000)
  let data: CalData | null
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/calendar_feed_read`, { method: 'POST', signal: corte.signal, headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: token }) })
    // Falla de la nube: 503, no 404 ni un calendario vacío. Así el teléfono conserva las citas que ya tenía y vuelve a intentar.
    if (!r.ok) return text(503, 'Intenta más tarde.')
    data = (await r.json()) as CalData | null
  } catch {
    return text(503, 'Intenta más tarde.')
  } finally {
    clearTimeout(reloj)
  }
  if (!data) return text(404, 'No existe.')
  const body = feedIcs(data)
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8')
  res.setHeader('Content-Disposition', 'inline; filename="houselite.ics"')
  res.status(200).send(body)
}
