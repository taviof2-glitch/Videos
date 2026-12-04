// Cita como archivo de calendario (.ics) para agregarla al calendario del teléfono, del negocio o del cliente.
const pad = (n: number) => String(n).padStart(2, '0')
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[,;]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n')

export function appointmentIcs(a: { id: string; date: string; time?: string; title: string; address?: string; note?: string }, summary: string, timeZone: string, now = new Date()): string {
  const d = a.date.replace(/-/g, '')
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`
  let when: string[]
  if (a.time && /^\d{2}:\d{2}$/.test(a.time)) {
    const [h, m] = a.time.split(':').map(Number)
    const end = h * 60 + m + 90
    when = [`DTSTART;TZID=${timeZone}:${d}T${pad(h)}${pad(m)}00`, `DTEND;TZID=${timeZone}:${d}T${pad(Math.min(23, Math.floor(end / 60)))}${pad(end >= 1440 ? 59 : end % 60)}00`]
  } else {
    const next = new Date(`${a.date}T12:00:00Z`)
    next.setUTCDate(next.getUTCDate() + 1)
    when = [`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${next.toISOString().slice(0, 10).replace(/-/g, '')}`]
  }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Houselite//Agenda//ES', 'BEGIN:VEVENT', `UID:${a.id}@houselite`, `DTSTAMP:${stamp}`, ...when, `SUMMARY:${esc(summary)}`,
    ...(a.address ? [`LOCATION:${esc(a.address)}`] : []), ...(a.note ? [`DESCRIPTION:${esc(a.note)}`] : []), 'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:${esc(summary)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
}
