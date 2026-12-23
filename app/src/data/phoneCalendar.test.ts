import { beforeEach, describe, expect, it, vi } from 'vitest'
import { calendarEvent, calendarPending, createAppointment, findTest, forgetCalendar, handAdded, markInCalendar, removeAppointment, TEST_TITLE, testAppointment } from './agenda'
import { createBusiness } from './business'
import { db } from './db'
import { arrivesAlone, detectPhone, linkWorks, phoneLink, setPhoneLink } from './phoneCalendar'
import { noteGoogle } from '../sync/googleCalendar'
import { noteFeeds } from '../sync/phoneCalendar'

const TZ = 'America/Mexico_City'
const NOW = Date.parse('2026-12-10T18:00:00Z')
const seen = '2026-12-10T12:00:00Z'
let biz: string
beforeEach(async () => {
  const box = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) })
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = (await createBusiness({ name: 'House Lite' })).id
})

describe('cómo recibe las citas este teléfono', () => {
  it('reconoce Android, iPhone y iPad; de una computadora no supone nada', () => {
    expect(detectPhone({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8)' })).toBe('google')
    expect(detectPhone({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' })).toBe('iphone')
    expect(detectPhone({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5 })).toBe('iphone')
    expect(detectPhone({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 0 })).toBeUndefined()
  })
  it('solo se da por hecha si la conexión sirve y está fresca; si no, se vuelve a ofrecer la alarma a mano', () => {
    expect(linkWorks(undefined, NOW)).toBe(false)
    expect(linkWorks({ via: 'iphone', id: 'a' }, NOW)).toBe(false)
    expect(linkWorks({ via: 'google', id: 'a', seen, bad: true }, NOW)).toBe(false)
    expect(linkWorks({ via: 'google', id: 'a', seen }, NOW)).toBe(true)
    expect(linkWorks({ via: 'google', id: 'a', seen }, NOW + 4 * 86_400_000)).toBe(false)
  })
  it('en iPhone, las de hoy y mañana se agregan a mano; con Google no hace falta', () => {
    const i = { via: 'iphone' as const, id: 'a', seen }
    expect(['2026-12-10', '2026-12-11', '2026-12-12'].map((d) => arrivesAlone(i, d, TZ, NOW))).toEqual([false, false, true])
    expect(arrivesAlone({ ...i, via: 'google' }, '2026-12-10', TZ, NOW)).toBe(true)
  })
  it('a más de 12 meses el servidor todavía no la manda: no se promete', () => {
    for (const via of ['google', 'iphone'] as const) expect(['2027-12-10', '2027-12-11', '2028-04-20'].map((d) => arrivesAlone({ via, id: 'a', seen }, d, TZ, NOW))).toEqual([true, false, false])
  })
  it('lo que contesta la nube pone al día, marca para reconectar o quita la conexión', () => {
    setPhoneLink(biz, { via: 'google', id: 'g1' })
    noteFeeds(biz, [])
    noteGoogle(biz, [{ id: 'g1', label: '', status: 'ok', lastOk: seen, mine: true }])
    expect(phoneLink(biz)).toEqual({ via: 'google', id: 'g1', seen })
    noteGoogle(biz, [{ id: 'g1', label: '', status: 'reconectar', lastOk: seen, mine: true }])
    expect(phoneLink(biz)?.bad).toBe(true)
    noteGoogle(biz, [])
    expect(phoneLink(biz)).toBeUndefined()
  })
  it('lo agregado a mano se puede listar y olvidar, y la que ya se borró aquí no cuenta como repetida: se pide quitarla', async () => {
    const a = await createAppointment(biz, { kind: 'medir', date: '2099-01-02', time: '10:00', title: 'Cocina' })
    markInCalendar(a, calendarEvent(a))
    const b = await createAppointment(biz, { kind: 'medir', date: '2099-01-03', time: '10:00', title: 'Closet' })
    markInCalendar(b, calendarEvent(b))
    await removeAppointment(a.id)
    expect((await handAdded(biz, '2026-12-10')).map((e) => e.id)).toEqual([b.id])
    expect((await calendarPending(biz, '2026-12-10')).map((p) => [p.id, p.why])).toEqual([[a.id, 'cancelada']])
    forgetCalendar(biz, b.id)
    expect(await handAdded(biz, '2026-12-10')).toEqual([])
  })
  it('la prueba cae 10 minutos después, también al cruzar la medianoche, y no se amontona', async () => {
    const night = Date.parse('2026-12-11T05:55:00Z') // 23:55 en México
    const t = await testAppointment(biz, TZ, night)
    expect(t).toMatchObject({ title: TEST_TITLE, date: '2026-12-11', time: '00:05', alarms: [5] })
    expect((await testAppointment(biz, TZ, night + 60_000)).id).toBe(t.id)
    await removeAppointment(t.id)
    expect(await findTest(biz)).toBeUndefined()
  })
})
