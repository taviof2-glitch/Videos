import { beforeEach, describe, expect, it, vi } from 'vitest'
import { alarmLabel, alarmsOf, calendarEvent, calendarPending, calendarState, createAppointment, forgetCalendar, formatTime, markInCalendar, listAppointments, overdueAppointments, removeAppointment, setAppointmentDone, updateAppointment } from './agenda'
import { createBusiness } from './business'
import { db } from './db'
import type { Appointment } from './types'

let biz: string
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = (await createBusiness({ name: 'House Lite' })).id
})

describe('agenda', () => {
  it('crea, ordena por día y hora, y oculta las borradas', async () => {
    await createAppointment(biz, { kind: 'instalar', date: '2026-12-02', time: '16:00', title: 'Closet de Marta', address: 'Hidalgo 12' })
    const a = await createAppointment(biz, { kind: 'medir', date: '2026-12-02', time: '09:30', title: 'Cocina Luis' })
    await createAppointment(biz, { kind: 'entregar', date: '2026-12-01', title: 'Repisas' })
    const x = await createAppointment(biz, { kind: 'otro', date: '2026-12-03', title: 'Borrar' })
    await removeAppointment(x.id)
    const list = await listAppointments(biz, '2026-12-01', '2026-12-07')
    expect(list.map((i) => i.title)).toEqual(['Repisas', 'Cocina Luis', 'Closet de Marta'])
    await updateAppointment(a.id, { kind: 'medir', date: '2026-12-04', title: 'Cocina Luis' })
    expect((await db.appointment.get(a.id))?.time).toBeUndefined()
  })
  it('pide día, hora válida y a quién', async () => {
    await expect(createAppointment(biz, { kind: 'medir', date: '', title: 'x' })).rejects.toThrow(/día/)
    await expect(createAppointment(biz, { kind: 'medir', date: '2026-12-01', time: '25:00', title: 'x' })).rejects.toThrow(/hora/)
    await expect(createAppointment(biz, { kind: 'medir', date: '2026-12-01' })).rejects.toThrow(/quién/)
  })
  it('las pasadas sin marcar quedan pendientes', async () => {
    const a = await createAppointment(biz, { kind: 'medir', date: '2026-11-20', title: 'Vieja' })
    await createAppointment(biz, { kind: 'medir', date: '2026-11-27', title: 'Hoy' })
    expect((await overdueAppointments(biz, '2026-11-27')).map((i) => i.title)).toEqual(['Vieja'])
    await setAppointmentDone(a.id, true)
    expect(await overdueAppointments(biz, '2026-11-27')).toEqual([])
    expect(formatTime('09:05')).toBe('9:05 a. m.')
    expect(formatTime('16:30')).toBe('4:30 p. m.')
    expect(formatTime('12:00')).toBe('12:00 p. m.')
  })
})

describe('avisos y calendario', () => {
  const phone = () => {
    const m = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) })
  }
  beforeEach(phone)
  const visit = { kind: 'medir', date: '2026-12-02', time: '09:30', title: 'Cocina Luis' } as const
  const row = async (id: string) => (await db.appointment.get(id))!

  it('guarda los avisos escogidos; sin escoger usa los de su tipo; vacío es ninguno', async () => {
    const a = await createAppointment(biz, visit)
    expect('alarms' in a).toBe(false)
    expect(alarmsOf(a)).toEqual([1440, 60])
    const b = await updateAppointment(a.id, { ...visit, alarms: [15, 1440, 15] })
    expect(b.alarms).toEqual([1440, 15])
    expect(alarmsOf(await updateAppointment(a.id, { ...visit, alarms: [] }))).toEqual([])
    expect(alarmsOf(await updateAppointment(a.id, visit))).toEqual([1440, 60])
    await expect(createAppointment(biz, { ...visit, alarms: [1, 2, 3, 4, 5, 6] })).rejects.toThrow(/5 avisos/)
    await expect(createAppointment(biz, { ...visit, alarms: [-3] })).rejects.toThrow(/aviso/)
  })
  it('acepta recordatorios y dice qué falta', async () => {
    const a = await createAppointment(biz, { kind: 'recordatorio', date: '2026-12-02', time: '10:00', title: 'Llevar taquetes' })
    expect(alarmsOf(a)).toEqual([0])
    expect(calendarEvent(a)).toMatchObject({ title: 'Recordatorio: Llevar taquetes', minutes: 15 })
    await expect(createAppointment(biz, { kind: 'recordatorio', date: '2026-12-02' })).rejects.toThrow(/recordar/)
  })
  it('rev sube en cada cambio, también en citas viejas sin el campo', async () => {
    const a = await createAppointment(biz, visit)
    expect(a.rev).toBeUndefined()
    expect((await updateAppointment(a.id, { ...visit, time: '10:00' })).rev).toBe(1)
    await setAppointmentDone(a.id, true)
    expect((await row(a.id)).rev).toBe(2)
    await removeAppointment(a.id)
    expect(await row(a.id)).toMatchObject({ rev: 3, done: true })
    await removeAppointment(a.id)
    expect((await row(a.id)).rev).toBe(3)
  })
  it('si cambia lo ya agregado, ofrece volver a agregarlo con el mismo id y versión más alta', async () => {
    const a = await createAppointment(biz, visit)
    expect(calendarState(a)).toBe('no')
    markInCalendar(a, calendarEvent(a, 'Luis'))
    expect(calendarState(a)).toBe('si')
    // Marcarla hecha no cambia nada en el calendario.
    await setAppointmentDone(a.id, true)
    await setAppointmentDone(a.id, false)
    expect(calendarState(await row(a.id))).toBe('si')
    const b = await updateAppointment(a.id, { ...visit, date: '2026-12-04' })
    expect(calendarState(b)).toBe('cambio')
    const [p] = await calendarPending(biz, '2026-12-01')
    expect(p).toMatchObject({ id: a.id, why: 'cambio' })
    const again = calendarEvent(b, 'Luis')
    expect(again.id).toBe(a.id)
    expect(again.rev).toBeGreaterThan(0)
    markInCalendar(b, again)
    expect(await calendarPending(biz, '2026-12-01')).toEqual([])
  })
  it('la versión sube aunque el cambio venga de un teléfono viejo que no la sube', async () => {
    const a = await createAppointment(biz, visit)
    markInCalendar(a, { ...calendarEvent(a), rev: 7 })
    await db.appointment.update(a.id, { time: '12:00' })
    expect(calendarEvent(await row(a.id)).rev).toBe(8)
  })
  it('cancelada: queda pendiente quitarla, con versión más alta, hasta que se atiende', async () => {
    const a = await createAppointment(biz, visit)
    const nunca = await createAppointment(biz, visit)
    markInCalendar(a, calendarEvent(a, 'Luis'))
    await removeAppointment(a.id)
    await removeAppointment(nunca.id)
    const list = await calendarPending(biz, '2026-12-01')
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ id: a.id, why: 'cancelada', event: { id: a.id, cancelled: true, date: '2026-12-02', title: 'Cancelada: Ir a medir: Luis · Cocina Luis' } })
    expect(list[0].event.rev).toBeGreaterThan(calendarEvent(a).rev)
    // Lo que ya pasó no molesta.
    expect(await calendarPending(biz, '2026-12-03')).toEqual([])
    forgetCalendar(biz, a.id)
    expect(await calendarPending(biz, '2026-12-01')).toEqual([])
  })
  it('una cita pasada a otro día futuro sí avisa; una hecha no', async () => {
    const a = await createAppointment(biz, visit)
    markInCalendar(a, calendarEvent(a))
    await updateAppointment(a.id, { ...visit, date: '2026-12-20' })
    expect(await calendarPending(biz, '2026-12-10')).toHaveLength(1)
    await setAppointmentDone(a.id, true)
    expect(await calendarPending(biz, '2026-12-10')).toEqual([])
  })
  it('sin espacio o con lo guardado roto no truena', async () => {
    const a = await createAppointment(biz, visit)
    vi.stubGlobal('localStorage', { getItem: () => '{mal', setItem: () => { throw new Error('lleno') }, removeItem: () => {} })
    markInCalendar(a, calendarEvent(a))
    expect(calendarState(a)).toBe('no')
    expect(await calendarPending(biz, '2026-12-01')).toEqual([])
  })
  it('cita vieja, sin campos nuevos, sale completa', () => {
    const old = { id: 'v', businessId: biz, kind: 'instalar', date: '2026-12-02', title: 'Closet', address: '', note: '', createdAt: '', updatedAt: '2026-12-01T00:00:00Z' } as Appointment
    expect(calendarEvent(old)).toMatchObject({ rev: 0, alarms: [1440, 120], title: 'Instalar: Closet' })
  })
  it('dice los avisos en palabras', () => {
    expect([0, 15, 60, 120, 1440, 2880].map((m) => alarmLabel(m, '16:30'))).toEqual(['A la hora', '15 minutos antes', '1 hora antes', '2 horas antes', '1 día antes', '2 días antes'])
    expect(alarmLabel(510, '16:30')).toBe('Ese día, 8:00 a. m.')
    expect([0, 60, 1440, 2880].map((m) => alarmLabel(m))).toEqual(['Ese día, 8:00 a. m.', 'Ese día, 7:00 a. m.', '1 día antes, 8:00 a. m.', '2 días antes, 8:00 a. m.'])
  })
})

it('un tipo de cita que esta versión no conoce no tumba la pantalla', async () => {
  const { kindLabel } = await import('./agenda')
  expect([kindLabel('recordatorio'), kindLabel('de-otra-version').toLowerCase()]).toEqual(['Recordatorio', 'cita'])
})
