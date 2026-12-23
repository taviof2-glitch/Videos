// El teléfono: la cita que se guarda sin señal queda anotada y se manda a Google cuando sube.
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import Dexie from 'dexie'
import { createAppointment } from '../data/agenda'
import { db } from '../data/db'
import { calendarMark, phoneLink, setPhoneLink } from '../data/phoneCalendar'
import { markRemote } from './outbox'

const sync = vi.hoisted(() => ({ status: { phase: 'offline', lastSyncAt: 'a' } as { phase: string; lastSyncAt?: string }, subs: new Set<() => void>() }))
vi.mock('./runner', () => ({
  getSyncStatus: () => sync.status,
  subscribeSync: (f: () => void) => { sync.subs.add(f); return () => sync.subs.delete(f) },
  sessionToken: async () => 'sesion',
  syncNow: async () => undefined,
}))
const { connectGoogle, googleResult, googleState, syncGoogle, watchGoogleCalendar } = await import('./googleCalendar')

const B = '11111111-1111-4111-8111-111111111111'
const KEY = `houselite-google-pendiente-${B}`
let store: Map<string, string>
let answers: { status: number; body: unknown }[]
let asked: string[]
let stop: (() => void) | undefined
const uploaded = async (at: string) => {
  await db.outbox.clear()
  sync.status = { phase: 'idle', lastSyncAt: at }
  sync.subs.forEach((f) => f())
}
beforeEach(async () => {
  await Promise.all([db.appointment.clear(), db.outbox.clear(), db.employee.clear(), db.business.clear()])
  store = new Map()
  vi.stubGlobal('localStorage', { get length() { return store.size }, key: (i: number) => [...store.keys()][i] ?? null, getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })
  answers = []
  asked = []
  sync.status = { phase: 'offline', lastSyncAt: 'a' }
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url)
    const a = answers.shift() ?? { status: 200, body: { connections: 1, reconnect: 0, pending: false } }
    return new Response(JSON.stringify(a.body), { status: a.status })
  })
})
afterEach(() => { stop?.(); stop = undefined; vi.unstubAllGlobals() })
const nueva = () => createAppointment(B, { kind: 'medir', date: '2027-01-15', time: '10:00', title: 'Closet' })

describe('citas que se guardan sin señal', () => {
  it('quedan anotadas y se piden una vez, cuando ya subieron', async () => {
    stop = watchGoogleCalendar()
    await nueva()
    await vi.waitFor(() => expect(store.has(KEY)).toBe(true))
    expect(asked).toEqual([])
    await uploaded('b')
    await vi.waitFor(() => expect(store.has(KEY)).toBe(false))
    expect(asked).toEqual(['/api/push?google=sync'])
  })

  it('se acuerda aunque se cierre la app', async () => {
    await nueva()
    stop = watchGoogleCalendar()
    await vi.waitFor(() => expect(store.has(KEY)).toBe(true))
  })

  it('si algo queda a medias o no hay señal, lo repite en la siguiente vuelta', async () => {
    answers = [{ status: 200, body: { connections: 1, reconnect: 0, pending: true } }, { status: 502, body: {} }]
    stop = watchGoogleCalendar()
    await nueva()
    await vi.waitFor(() => expect(store.has(KEY)).toBe(true))
    for (const [i, at] of ['b', 'c', 'd'].entries()) {
      await uploaded(at)
      await vi.waitFor(() => expect(asked).toHaveLength(i + 1))
      await new Promise((r) => setTimeout(r, 20))
    }
    expect(store.has(KEY)).toBe(false)
  })

  it('sin las llaves en el servidor deja de insistir', async () => {
    answers = [{ status: 503, body: {} }]
    stop = watchGoogleCalendar()
    await nueva()
    await vi.waitFor(() => expect(store.has(KEY)).toBe(true))
    await uploaded('b')
    await vi.waitFor(() => expect(store.has(KEY)).toBe(false))
  })

  it('mandar ahora con la cita todavía sin subir dice «pendiente» y no pregunta en balde', async () => {
    await nueva()
    expect(await syncGoogle(B)).toBe('pendiente')
    expect(asked).toEqual([])
  })
})

describe('teléfono conectado a Google', () => {
  const now = new Date().toISOString()
  const estado = (status: string) => ({ status: 200, body: { ready: true, connections: [{ id: 'g1', label: '', status, lastOk: now, mine: true }] } })
  const baja = (id: string) => db.transaction('rw', db.appointment, async () => {
    markRemote(Dexie.currentTransaction.idbtrans)
    await db.appointment.put({ id, businessId: B, kind: 'medir', date: '2027-01-15', title: 'La guardo la esposa', address: '', note: '', createdAt: now, updatedAt: now })
  })
  beforeEach(() => setPhoneLink(B, { via: 'google', id: 'g1', seen: now }))

  it('la cita que baja de otro teléfono también se pide poner en Google', async () => {
    stop = watchGoogleCalendar()
    await baja('c1')
    expect(calendarMark(B)?.ids).toEqual(['c1'])
    answers = [{ status: 200, body: { connections: 1, reconnect: 0, pending: false } }, estado('ok')]
    await uploaded('b')
    await vi.waitFor(() => expect(asked).toEqual(['/api/push?google=sync', '/api/push?google=estado']))
    expect(store.has(KEY)).toBe(false)
  })

  it('sin conexión de Google en este teléfono, lo que baja no pide nada', async () => {
    setPhoneLink(B, undefined)
    stop = watchGoogleCalendar()
    await baja('c1')
    await uploaded('b')
    await new Promise((r) => setTimeout(r, 30))
    expect(asked).toEqual([])
  })

  it('al abrir la app pregunta una vez, sin decir que falta algo', async () => {
    await db.business.add({ id: B, name: 'Taller' } as never)
    answers = [{ status: 200, body: { connections: 1, reconnect: 0, pending: false } }, estado('ok')]
    stop = watchGoogleCalendar()
    for (const at of ['b', 'c']) {
      await uploaded(at)
      await new Promise((r) => setTimeout(r, 60))
    }
    expect(asked.filter((u) => u.includes('sync'))).toHaveLength(1)
    expect(calendarMark(B)).toBeUndefined()
  })

  it('si Google cortó la conexión, se apunta al momento y deja de decir que llegan solas', async () => {
    answers = [{ status: 200, body: { connections: 1, reconnect: 1, pending: false } }, estado('reconectar')]
    expect(await syncGoogle(B)).toBe('reconectar')
    expect(phoneLink(B)?.bad).toBe(true)
    // La cortada era la de otra persona.
    answers = [{ status: 200, body: { connections: 2, reconnect: 1, pending: false } }, estado('ok')]
    await syncGoogle(B)
    expect(phoneLink(B)?.bad).toBeUndefined()
    // Sin poder preguntar cuál, mejor no prometer.
    answers = [{ status: 200, body: { connections: 1, reconnect: 1, pending: false } }, { status: 502, body: {} }]
    await syncGoogle(B)
    expect(phoneLink(B)?.bad).toBe(true)
  })

  it('mientras no se mande, se sabe qué cita falta', async () => {
    stop = watchGoogleCalendar()
    const a = await nueva()
    await vi.waitFor(() => expect(calendarMark(B)?.ids).toEqual([a.id]))
    answers = [{ status: 200, body: { connections: 1, reconnect: 0, pending: true } }]
    await uploaded('b')
    await vi.waitFor(() => expect(calendarMark(B)).toMatchObject({ ids: [a.id], late: true }))
  })
})

it('con PINs, el empleado no ve la opción ni puede conectar', async () => {
  const now = '2026-12-01T00:00:00.000Z'
  await db.employee.add({ id: 'o', businessId: B, name: 'Dueño', role: 'owner', permissions: [], active: true, pinHash: 'x', pinSalt: 'x', createdAt: now, updatedAt: now })
  expect(await googleState(B)).toEqual({ ready: false, connections: [] })
  await expect(connectGoogle(B, 'x', () => undefined)).rejects.toThrow(/Solo el dueño/)
  expect(asked).toEqual([])
})

it('solo sale de la app hacia Google', async () => {
  answers = [{ status: 200, body: { url: 'https://malo.example/' } }]
  const go = vi.fn()
  await expect(connectGoogle(B, 'x', go)).rejects.toThrow()
  expect(go).not.toHaveBeenCalled()
  expect(googleResult('listo')?.ok).toBe(true)
  expect(googleResult(null)).toBeUndefined()
})
