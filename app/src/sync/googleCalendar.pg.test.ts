// 0024 contra un Postgres real: quién puede conectar, qué sale de la cita y que una vuelta atrasada no pise a la nueva. Se salta sin SYNC_PG_URL.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestServer, PG_URL, type TestServer } from './pgTestServer'

const uuid = () => crypto.randomUUID()
const now = new Date().toISOString()
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
type Row = { id: string; sig: string | null; deleted: boolean; kind: string; title: string; address: string; who: string }
type Work = { zone: string; busy: number; connections: { id: string; lease: string; calendar: string | null; rows: Row[] }[] }

describe.skipIf(!PG_URL)('calendario de Google en la base (0024)', () => {
  let s: TestServer
  const [owner, employee, stranger, biz, contact, a1, a2, old] = Array.from({ length: 8 }, uuid)
  const KEY = 'clave-de-prueba'
  const H = 'a'.repeat(64)
  const cita = (id: string, x: object = {}) => ({ tbl: 'appointment', row: { id, businessId: biz, kind: 'medir', date: day(3), time: '10:00', title: 'Closet', address: '', note: 'Me debe $900', createdAt: now, updatedAt: now, ...x } })
  const work = (user: string | null = owner, session = true, key = KEY) => s.rpc<Work>(user, 'google_calendar_work', [key, biz, session])
  const save = (google: string) => s.rpc<{ id: string; calendar: string | null }>(null, 'google_calendar_save', [KEY, biz, owner, google, 'cifrado', 'Juan'])
  const done = (id: string, lease: string | null, sent: object[] = [], gone: string[] = [], cal: string | null = null, status: string | null = null) =>
    s.rpc<boolean>(null, 'google_calendar_done', [KEY, id, lease, cal, JSON.stringify(sent), JSON.stringify(gone), status, true])

  beforeAll(async () => {
    s = await createTestServer()
    const sql = readFileSync(fileURLToPath(new URL('../../supabase/migrations/0024_google_calendar.sql', import.meta.url)), 'utf8')
    await s.admin(sql)
    await s.admin(sql) // se puede aplicar dos veces
    await s.admin(`insert into digest_key (id, key_hash) values (1, encode(digest($1, 'sha256'), 'hex')) on conflict (id) do update set key_hash = excluded.key_hash`, [KEY])
    await s.rpc(owner, 'sync_claim_business', [biz])
    await s.admin(`insert into business_member (business_id, user_id, role) values ($1, $2, 'employee')`, [biz, employee])
    await s.rpc(owner, 'sync_push', [biz, [
      { tbl: 'business', row: { id: biz, name: 'Taller', timezone: 'America/Mexico_City', createdAt: now, updatedAt: now } },
      { tbl: 'contact', row: { id: contact, businessId: biz, type: 'customer', name: 'Marta López', phone: '3781112233', createdAt: now, updatedAt: now } },
      cita(a1, { kind: 'otro', recordatorio: true, contactId: contact, title: 'Closet, cobrar $5,000 cel 378 123 4567', address: 'Morelos 12, tel 3781234567' }),
      cita(old, { date: day(-20) }),
    ]])
  })
  afterAll(async () => { await s?.close() })

  it('las tablas están cerradas y cada función pide lo suyo', async () => {
    for (const u of [null, owner]) for (const t of ['google_calendar', 'google_calendar_event', 'google_calendar_state']) await expect(s.queryAs(u, `select * from ${t}`)).rejects.toThrow(/permission denied/)
    await expect(s.rpc(employee, 'google_calendar_status', [biz])).rejects.toThrow(/sin permiso/)
    await expect(s.rpc(employee, 'google_calendar_begin', [KEY, biz, H, 'v'.repeat(30), ''])).rejects.toThrow(/sin permiso/)
    await expect(s.rpc(owner, 'google_calendar_begin', ['mala', biz, H, 'v'.repeat(30), ''])).rejects.toThrow(/sin permiso/)
    await expect(s.rpc(null, 'google_calendar_status', [biz])).rejects.toThrow(/permission denied/)
    await expect(work(stranger)).rejects.toThrow(/sin permiso/)
    await expect(work(null, true)).rejects.toThrow(/sin permiso/)
    await expect(work(null, false, 'mala')).rejects.toThrow(/sin permiso/)
  })

  it('el código de regreso se usa una vez y vence', async () => {
    await s.rpc(owner, 'google_calendar_begin', [KEY, biz, H, 'v'.repeat(30), 'Juan'])
    expect(await s.rpc(null, 'google_calendar_take', [KEY, H])).toMatchObject({ business: biz, user: owner, label: 'Juan' })
    expect(await s.rpc(null, 'google_calendar_take', [KEY, H])).toBeNull()
    await s.rpc(owner, 'google_calendar_begin', [KEY, biz, H, 'v'.repeat(30), ''])
    await s.admin(`update google_calendar_state set expires_at = now() - interval '1 minute'`)
    expect(await s.rpc(null, 'google_calendar_take', [KEY, H])).toBeNull()
  })

  it('de la cita no salen notas, teléfonos ni montos; las viejas no se mandan', async () => {
    const c = await save('g1')
    const w = await work(null, false)
    expect(w.connections).toHaveLength(1)
    expect(w.connections[0].rows.map((r) => r.id)).toEqual([a1])
    expect(w.connections[0].rows[0]).toMatchObject({ kind: 'recordatorio', who: 'Marta', sig: null, deleted: false })
    expect(w.connections[0].rows[0].title).toContain('Closet')
    expect(w.connections[0].rows[0].address).toContain('Morelos 12')
    // Sin identificadores ni horas: al azar pueden traer «900» o «debe» adentro.
    const dicho = JSON.stringify(w.connections[0].rows).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d{4}-\d\d-\d\d[T ][\d:.]+/g, '')
    expect(dicho).not.toMatch(/5,000|4567|900|debe|López|1112233/)
    expect(await done(c.id, w.connections[0].lease, [{ id: a1, sig: 'x', day: day(3) }], [], 'cal1')).toBe(true)
  })

  it('una vuelta a la vez, y la que perdió su turno no apunta nada', async () => {
    const w = await work()
    expect((await work()).busy).toBe(1)
    const id = w.connections[0].id
    await s.admin(`update google_calendar set busy_until = now() - interval '1 second'`)
    const w2 = await work()
    expect(await done(id, w.connections[0].lease, [{ id: a1, sig: 'vieja' }])).toBe(false)
    expect(w2.connections[0].rows[0].sig).toBe('x')
    expect(await done(id, w2.connections[0].lease)).toBe(true)
  })

  it('lo que cambia el otro miembro también cuenta; una borrada sale para quitarse y una nueva sin mandar, no', async () => {
    await s.rpc(employee, 'sync_push', [biz, [cita(a1, { deletedAt: now }), cita(a2, { deletedAt: now })]])
    const w = await work(employee)
    expect(w.connections[0].rows).toMatchObject([{ id: a1, sig: 'x', deleted: true }])
    await done(w.connections[0].id, w.connections[0].lease, [], [a1])
    const w2 = await work()
    expect(w2.connections[0].rows).toEqual([])
    await done(w2.connections[0].id, w2.connections[0].lease)
  })

  it('la misma cuenta de Google es la misma conexión; otra es otra; un calendario nuevo empieza de cero', async () => {
    const again = await save('g1')
    expect(again.calendar).toBe('cal1')
    await done(again.id, null, [{ id: a1, sig: 'x', day: day(3) }])
    await done(again.id, null, [], [], 'cal2')
    expect(await s.admin('select * from google_calendar_event')).toEqual([])
    const other = await save('g2')
    expect(other.id).not.toBe(again.id)
    const st = await s.rpc<Record<string, unknown>[]>(owner, 'google_calendar_status', [biz])
    expect(st).toHaveLength(2)
    expect(JSON.stringify(st)).not.toMatch(/cifrado|g1|cal2/)
  })

  it('volver a conectar a media vuelta: el «reconectar» de la vuelta vieja no marca el permiso nuevo', async () => {
    const w = await work()
    const c = w.connections[0]
    await s.admin(`update google_calendar set saved_at = now() - interval '1 hour' where id = $1`, [c.id])
    const google = (await s.admin('select google_hash as g from google_calendar where id = $1', [c.id]))[0].g as string
    await s.rpc(null, 'google_calendar_save', [KEY, biz, owner, google, 'NUEVO', 'Juan'])
    expect(await done(c.id, c.lease, [], [], null, 'reconectar')).toBe(false)
    expect(await s.admin('select status, refresh_enc, busy_until from google_calendar where id = $1', [c.id])).toEqual([{ status: 'ok', refresh_enc: 'NUEVO', busy_until: null }])
    // Una vuelta que sí usó el permiso guardado lo puede marcar.
    await s.admin(`update google_calendar set refresh_enc = 'cifrado', saved_at = now() - interval '1 hour', busy_until = null`)
    const c2 = (await work()).connections.find((x) => x.id === c.id)!
    expect(await done(c.id, c2.lease, [], [], null, 'reconectar')).toBe(true)
    expect(await s.admin('select status from google_calendar where id = $1', [c.id])).toEqual([{ status: 'reconectar' }])
    await s.admin(`update google_calendar set status = 'ok', busy_until = null`)
  })

  it('la conexión de quien salió del negocio se aparta para quitarla, no se enseña y no queda su permiso', async () => {
    const wife = uuid()
    await s.admin(`insert into business_member (business_id, user_id, role) values ($1, $2, 'owner')`, [biz, wife])
    const { id } = await s.rpc<{ id: string }>(null, 'google_calendar_save', [KEY, biz, wife, 'g-esposa', 'cifrado-esposa', 'Esposa'])
    const st = () => s.rpc<{ id: string }[]>(owner, 'google_calendar_status', [biz])
    expect((await st()).map((c) => c.id)).toContain(id)
    await s.admin(`delete from business_member where user_id = $1`, [wife])
    expect((await st()).map((c) => c.id)).not.toContain(id)
    expect(await s.rpc(null, 'google_calendar_businesses', [KEY])).toEqual([biz])
    const w = await work() as Work & { leaving: { id: string; refresh: string; lease: string; shared: boolean }[] }
    expect(w.connections.map((c) => c.id)).not.toContain(id)
    expect(w.leaving).toMatchObject([{ id, refresh: 'cifrado-esposa', shared: false }])
    await expect(s.rpc(owner, 'google_calendar_forget', [KEY, id, w.leaving[0].lease])).rejects.toThrow(/permission denied/)
    expect(await s.rpc(null, 'google_calendar_forget', [KEY, w.connections[0].id, w.connections[0].lease])).toBe(false) // la de un dueño no
    expect(await s.rpc(null, 'google_calendar_forget', [KEY, id, w.leaving[0].lease])).toBe(true)
    expect(await s.admin(`select 1 from google_calendar where refresh_enc = 'cifrado-esposa'`)).toEqual([])
    await s.admin('update google_calendar set busy_until = null')
  })

  it('quien deja de ser dueño deja de recibir la agenda', async () => {
    await s.admin(`update business_member set role = 'employee' where user_id = $1`, [owner])
    expect((await work(null, false)).connections).toEqual([])
    await s.admin(`update business_member set role = 'owner' where user_id = $1`, [owner])
    await s.admin('update google_calendar set busy_until = null')
  })

  it('desconectar: solo el dueño, no a media vuelta, y al final no queda nada', async () => {
    const [{ id }] = await s.rpc<{ id: string }[]>(owner, 'google_calendar_status', [biz])
    await expect(s.rpc(employee, 'google_calendar_drop', [KEY, biz, id, false])).rejects.toThrow(/sin permiso/)
    expect(await s.rpc(owner, 'google_calendar_drop', [KEY, biz, id, false])).toMatchObject({ refresh: 'cifrado', shared: false })
    await expect(s.rpc(owner, 'google_calendar_drop', [KEY, biz, id, false])).rejects.toThrow(/ocupado/)
    await s.rpc(owner, 'google_calendar_drop', [KEY, biz, id, true])
    expect(await s.rpc<unknown[]>(owner, 'google_calendar_status', [biz])).toHaveLength(1)
  })
})
