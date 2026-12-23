import { describe, expect, it } from 'vitest'
import { appointmentIcs, calendarIcs, defaultAlarms, type CalEvent } from './ics'

const MX = 'America/Mexico_City'
const base: CalEvent = { id: 'a1', rev: 0, title: 'Instalar: Ana', date: '2026-12-05', time: '16:30', alarms: [60], updatedAt: '2026-12-01T10:20:30.123Z' }
const make = (e: Partial<CalEvent> = {}, tz = MX) => calendarIcs([{ ...base, ...e }], { name: 'Houselite', timeZone: tz, method: 'PUBLISH' })
/** Como lo lee un calendario: une los renglones doblados. */
const unfold = (s: string) => s.replace(/\r\n /g, '')
const bytes = (s: string) => new TextEncoder().encode(s).length

describe('archivo de calendario', () => {
  it('trae lo que pide el formato, con las horas en UTC', () => {
    const s = make({ rev: 3, location: 'Hidalgo 12, Tepa', note: 'Uno; dos\\tres\nCuatro' })
    const lines = unfold(s).split('\r\n')
    expect(s.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(s.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
    for (const l of ['METHOD:PUBLISH', 'UID:a1@houselite', 'SEQUENCE:3', 'DTSTAMP:20261201T102030Z', 'DTSTART:20261205T223000Z', 'DTEND:20261206T000000Z', 'STATUS:CONFIRMED', 'SUMMARY:Instalar: Ana', 'LOCATION:Hidalgo 12\\, Tepa', 'DESCRIPTION:Uno\\; dos\\\\tres\\nCuatro']) expect(lines).toContain(l)
    expect(s).not.toContain('TZID')
  })
  it('una cita de noche cae al día siguiente en UTC, y respeta el cambio de horario de la zona', () => {
    expect(make({ time: '20:00' })).toContain('DTSTART:20261206T020000Z')
    expect(make({ date: '2026-12-31', time: '23:30', minutes: 60 })).toContain('DTEND:20270101T063000Z')
    expect(make({ date: '2026-03-08', time: '01:30' }, 'America/Tijuana')).toContain('DTSTART:20260308T093000Z')
    expect(make({ date: '2026-03-08', time: '10:00' }, 'America/Tijuana')).toContain('DTSTART:20260308T170000Z')
    expect(make({ date: '2026-11-01', time: '10:00' }, 'America/Tijuana')).toContain('DTSTART:20261101T180000Z')
  })
  it('dobla los renglones a 75 bytes sin partir un acento', () => {
    // «SUMMARY:» son 8 bytes: con 66 letras la «é» ocuparía los bytes 75 y 76.
    const title = `${'x'.repeat(66)}é${'ñ'.repeat(80)}📅${'z'.repeat(90)}`
    const s = make({ title })
    for (const l of s.split('\r\n')) expect(bytes(l)).toBeLessThanOrEqual(75)
    expect(s).not.toContain('\uFFFD')
    expect(unfold(s)).toContain(`SUMMARY:${title}\r\n`)
    expect(s).toContain(`SUMMARY:${'x'.repeat(66)}\r\n é`)
  })
  it('sin hora ocupa el día y los avisos cuentan desde las 8:00', () => {
    const s = make({ date: '2026-12-31', time: undefined, alarms: [0, 60, 1440, 2880] })
    expect(s).toContain('DTSTART;VALUE=DATE:20261231')
    expect(s).toContain('DTEND;VALUE=DATE:20270101')
    expect(s.match(/TRIGGER:.*/g)?.map((t) => t.trim())).toEqual(['TRIGGER:PT8H', 'TRIGGER:PT7H', 'TRIGGER:-PT16H', 'TRIGGER:-PT40H'])
  })
  it('un aviso por alarma: máximo 5, sin repetidos ni números malos', () => {
    const s = make({ alarms: [1440, 120, 60, 60, -5, NaN, 10, 0, 5] })
    expect(s.match(/TRIGGER:.*/g)?.map((t) => t.trim())).toEqual(['TRIGGER:-P1D', 'TRIGGER:-PT2H', 'TRIGGER:-PT1H', 'TRIGGER:-PT10M', 'TRIGGER:PT0M'])
    expect(s.match(/END:VALARM/g)).toHaveLength(5)
    expect(make({ alarms: [] })).not.toContain('VALARM')
  })
  it('cancelada: mismo UID, versión más alta y sin avisos', () => {
    const s = make({ cancelled: true, rev: 4 })
    expect(s).toContain('STATUS:CANCELLED')
    expect(s).toContain('UID:a1@houselite')
    expect(s).toContain('SEQUENCE:4')
    expect(s).not.toContain('VALARM')
  })
  it('un salto de línea en el título no mete renglones ajenos', () => {
    expect(make({ title: 'Ana\r\nATTENDEE:x\rSTATUS:Y' }).split('\r\n').some((l) => /^(ATTENDEE|STATUS:Y)/.test(l))).toBe(false)
  })
  it('avisos de siempre por tipo', () => {
    expect(defaultAlarms('medir')).toEqual([1440, 60])
    expect(defaultAlarms('instalar')).toEqual([1440, 120])
    expect(defaultAlarms('otro')).toEqual([60])
    expect(defaultAlarms('recordatorio')).toEqual([0])
    // Entregar: un día antes y a las 8:00 de ese día.
    expect(defaultAlarms('entregar')).toEqual([1440, 0])
    expect(defaultAlarms('entregar', '16:30')).toEqual([1440, 510])
    expect(defaultAlarms('entregar', '07:30')).toEqual([1440, 0])
  })
  it('la envoltura de siempre sigue sirviendo', () => {
    const s = appointmentIcs({ id: 'a2', date: '2026-12-05', time: '16:30', title: 'Ana', address: 'Calle 1, Tepa' }, 'Ir a medir: Ana', MX, new Date('2026-12-01T00:00:00Z'))
    expect(s).toContain('DTSTART:20261205T223000Z')
    expect(s).toContain('LOCATION:Calle 1\\, Tepa')
    expect(s).toContain('TRIGGER:-PT1H')
  })
})
