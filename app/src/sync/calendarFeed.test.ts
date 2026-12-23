// El enlace del calendario: lo que contesta api/galeria?cal=, lo que manda el teléfono y las rutas.
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { eventOf, feedIcs, type CalRow } from '../../api/_cal'
import galeria from '../../api/galeria'
import { createFeed, feedLinks, listFeeds, newFeedToken, tokenHash } from './calendar'

const actor = vi.hoisted(() => ({ role: 'owner' }))
vi.mock('./runner', () => ({ sessionToken: async () => 'sesion' }))
vi.mock('../data/team', () => ({ currentActor: async () => actor }))

const TZ = 'America/Mexico_City'
const NOW = Date.parse('2026-12-10T18:00:00Z') // 12:00 en México
const row = (x: Partial<CalRow> = {}): CalRow => ({ id: 'c1', kind: 'instalar', who: 'Ana', title: 'Cocina', date: '2026-12-11', time: '10:00', updatedAt: '2026-12-09T00:00:00Z', ...x })
const TOKEN = 'a'.repeat(43)

async function get(cal: string, answer: { status?: number; body?: unknown } | Error) {
  const f = vi.fn(async (_u: string, _i: { body: string }) => {
    if (answer instanceof Error) throw answer
    return { ok: (answer.status ?? 200) < 400, status: answer.status ?? 200, json: async () => answer.body }
  })
  vi.stubGlobal('fetch', f)
  const headers: Record<string, string> = {}
  const out = { code: 0, body: '', headers, fetch: f }
  const res = { status: (n: number) => ((out.code = n), res), setHeader: (k: string, v: string) => void (headers[k.toLowerCase()] = v), send: (b: string) => void (out.body = b) }
  await galeria({ query: { cal } } as never, res as never)
  return out
}
afterEach(() => {
  vi.unstubAllGlobals()
  actor.role = 'owner'
})

describe('enlace del calendario', () => {
  it('bueno: calendario privado, sin caché; quita el .ics antes de preguntar', async () => {
    const log = vi.spyOn(console, 'log'), err = vi.spyOn(console, 'error')
    const r = await get(`${TOKEN}.ics`, { body: { name: 'Taller', timezone: TZ, events: [row({ date: '2099-01-05' })] } })
    expect(r.code).toBe(200)
    expect(r.headers).toMatchObject({ 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' })
    expect(JSON.parse(r.fetch.mock.calls[0][1].body)).toEqual({ p_token: TOKEN })
    expect(r.fetch.mock.calls[0][0]).not.toContain(TOKEN)
    expect(r.body).toContain('SUMMARY:Instalar: Ana · Cocina')
    expect(r.body.match(/BEGIN:VALARM/g)).toHaveLength(2)
    expect(log).not.toHaveBeenCalled()
    expect(err).not.toHaveBeenCalled()
  })
  it('malo o anulado: el mismo 404; con la nube caída, 503 para que el teléfono no borre sus citas', async () => {
    const bad = await get('corto.ics', { body: null }), gone = await get(TOKEN, { body: null })
    expect(bad.fetch).not.toHaveBeenCalled()
    expect([bad.code, bad.body, bad.headers]).toEqual([gone.code, gone.body, gone.headers])
    expect(gone.code).toBe(404)
    expect((await get(TOKEN, { status: 500 })).code).toBe(503)
    expect((await get(TOKEN, new Error('red'))).code).toBe(503)
    expect((await get('', { body: null })).code).toBe(404)
  })
})

describe('la cita en el calendario', () => {
  it('avisos: los de su tipo o los escogidos; no van los que ya pasaron, ni los de una hecha o cancelada', () => {
    expect(eventOf(row(), TZ, NOW)!.alarms).toEqual([120]) // el de un día antes era a las 10:00 de hoy
    expect(eventOf(row({ alarms: [30, -1, 'x', 99999] }), TZ, NOW)!.alarms).toEqual([30])
    expect(eventOf(row({ alarms: [] }), TZ, NOW)!.alarms).toEqual([])
    expect(eventOf(row({ done: true }), TZ, NOW)!.alarms).toEqual([])
    expect(eventOf(row({ cancelled: true }), TZ, NOW)).toMatchObject({ title: 'Cancelada: Instalar: Ana · Cocina', cancelled: true, alarms: [] })
  })
  it('un día o una zona que no existen no tiran el calendario completo', () => {
    const s = feedIcs({ timezone: 'Marte/Uno', events: [row({ id: 'mala', date: '2026-02-31' }), row({ id: 'mala2', date: '2026-13-01' }), row({ kind: 'nuevo', cancelled: true })] }, NOW)
    expect(s.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(s).toContain('SUMMARY:Cancelada: Otra cita: Ana · Cocina')
    expect(s).toContain('STATUS:CANCELLED')
    expect(s).toContain('REFRESH-INTERVAL;VALUE=DURATION:PT1H')
  })
})

describe('el teléfono', () => {
  it('manda la huella, nunca el token, y arma los dos enlaces', async () => {
    const f = vi.fn(async (_u: string, _i: { body: string }) => ({ ok: true, json: async () => 'id-1' }))
    vi.stubGlobal('fetch', f)
    vi.stubGlobal('location', { origin: 'https://casa.app' })
    const { id, links } = await createFeed('b1', 'iPhone')
    const token = /\/cal\/([\w-]{43})\.ics$/.exec(links.copiar)![1]
    expect(id).toBe('id-1')
    expect(links.abrir).toBe(`webcal://casa.app/cal/${token}.ics`)
    expect(f.mock.calls[0][1].body).not.toContain(token)
    expect(JSON.parse(f.mock.calls[0][1].body)).toMatchObject({ p_hash: await tokenHash(token) })
    expect(newFeedToken()).not.toBe(newFeedToken())
    expect(feedLinks('x', 'http://localhost:5173').abrir).toBe('webcal://localhost:5173/cal/x.ics')
  })
  it('sin la función en la nube regresa null; un empleado con PIN no llega ni a preguntar', async () => {
    const f = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ code: 'PGRST202' }) }))
    vi.stubGlobal('fetch', f)
    expect(await listFeeds('b1')).toBeNull()
    actor.role = 'employee'
    await expect(createFeed('b1', 'x')).rejects.toThrow(/Solo el dueño/)
    expect(f).toHaveBeenCalledTimes(1)
  })
})

describe('rutas', () => {
  const file = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
  it('/cal/ y /google/ van al servidor y no a la app, también con la app instalada', () => {
    const { rewrites } = JSON.parse(file('vercel.json')) as { rewrites: { source: string; destination: string }[] }
    expect(rewrites).toContainEqual({ source: '/cal/:t', destination: '/api/galeria?cal=:t' })
    expect(rewrites).toContainEqual({ source: '/google/callback', destination: '/api/push?google=callback' })
    const app = new RegExp(`^${rewrites.at(-1)!.source}$`)
    for (const p of [`/cal/${TOKEN}.ics`, '/google/callback']) expect(app.test(p)).toBe(false)
    for (const p of ['/', '/agenda', '/calendario']) expect(app.test(p)).toBe(true)
    const deny = /navigateFallbackDenylist: \[([^\]]+)\]/.exec(file('vite.config.ts'))![1]
    expect(deny).toContain('/^\\/cal\\//')
    expect(deny).toContain('/^\\/google\\//')
  })
})
