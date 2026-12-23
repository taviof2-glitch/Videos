// Enlace del calendario (migración 0023) contra un Postgres real. Se salta sin SYNC_PG_URL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { CalData } from '../../api/_cal'
import { newFeedToken, tokenHash, type Feed } from './calendar'
import { createTestServer, PG_URL, type TestServer } from './pgTestServer'

const uuid = () => crypto.randomUUID()
const now = () => new Date().toISOString()
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)

describe.skipIf(!PG_URL)('enlace del calendario (0023)', () => {
  let s: TestServer
  const [owner, wife, worker, stranger, biz, other, ana] = Array.from({ length: 7 }, (): string => uuid())
  const put = (tbl: string, r: Record<string, unknown>, b = biz, u = owner) => s.rpc(u, 'sync_push', [b, [{ tbl, row: { businessId: b, createdAt: now(), updatedAt: now(), ...r } }]])
  const cita = async (r: Record<string, unknown>) => {
    const id: string = uuid()
    await put('appointment', { id, kind: 'instalar', date: day(3), title: '', address: '', note: '', ...r })
    return id
  }
  const create = async (user = owner, b = biz, opts: unknown = {}) => {
    const token = newFeedToken()
    const id = await s.rpc<string>(user, 'calendar_feed_create', [b, await tokenHash(token), 'iPhone', opts])
    return { id, token }
  }
  const read = (token: string) => s.rpc<CalData | null>(null, 'calendar_feed_read', [token])
  const text = async (t: string, n = 7) => (await s.admin('select calendar_safe_text($1, $2) as v', [t, n]))[0].v

  beforeAll(async () => {
    s = await createTestServer()
    await s.rpc(owner, 'sync_claim_business', [biz])
    await s.rpc(stranger, 'sync_claim_business', [other])
    await s.admin(`insert into business_member values ($1, $2, 'owner'), ($1, $3, 'employee')`, [biz, wife, worker])
    await put('business', { id: biz, name: 'Taller', timezone: 'America/Mexico_City' })
    await put('business', { id: other, name: 'Ajeno' }, other, stranger)
    await put('contact', { id: ana, type: 'customer', name: 'Ana López Ruiz', phone: '3781234567' })
  })
  afterAll(async () => {
    await s?.close()
  })

  it('no salen montos, teléfonos, notas ni apellidos; sí lo que hace falta para llegar', async () => {
    const id = await cita({ contactId: ana, title: 'Cocina, cobrar $12,500 y llamar al 378 123 4567', address: 'Hidalgo 12, 47600 Tepa, tel 3789998888', note: 'NOTA-SECRETA', time: '10:30', rev: 4, alarms: [30] })
    const { token } = await create()
    const d = (await read(token))!
    expect(d).toMatchObject({ name: 'Taller', timezone: 'America/Mexico_City' })
    expect(d.events.find((e) => e.id === id)).toMatchObject({ who: 'Ana', kind: 'instalar', rev: 4, time: '10:30', alarms: [30], address: 'Hidalgo 12, 47600 Tepa, tel' })
    const all = JSON.stringify(d)
    for (const no of ['NOTA', 'López', '12,500', '4567', '9998888']) expect(all).not.toContain(no)
  })

  it('limpia el texto sin llevarse medidas ni fechas cortas', async () => {
    expect(await text('Cobrar 500 a Beto')).toBe('Cobrar a Beto')
    expect(await text('Pagar 5 mil pesos de la luz')).toBe('Pagar de la luz')
    expect(await text('Anticipo de 8000 y 1,200.50')).toBe('Anticipo de y')
    expect(await text('Beto +52 1 (378) 123-4567')).toBe('Beto')
    expect(await text('Closet 2.40 x 60, 3 puertas')).toBe('Closet 2.40 x 60, 3 puertas')
    expect(await text('Hidalgo 1250 47600 Tepa', 10)).toBe('Hidalgo 1250 47600 Tepa')
  })

  it.each([
    ['Cobrar a doña Marta 500', 'Cobrar a doña Marta'], ['Anticipo de Juan Carlos 800', 'Anticipo de Juan Carlos'], ['Faltan 800 del closet', 'Faltan del closet'],
    ['Restan 950', 'Restan'], ['Closet 12k', 'Closet'], ['Cobrar 12 500', 'Cobrar'], ['Llamar 378 / 123 / 4567', 'Llamar'], ['500 de anticipo', 'de anticipo'],
    ['Marta 800 de resto', 'Marta de resto'], ['faltan 700', 'faltan'], ['liquidar 850', 'liquidar'], ['cobrar mil quinientos', 'cobrar'], ['cobrar a Marta 50', 'cobrar a Marta'],
    ['treinta y cinco mil de saldo', 'de saldo'], ['Cobrar 1’500', 'Cobrar'], ['Marta 378\u00a0123\u00a04567', 'Marta'], ['casa 120 debe 450', 'casa debe'], ['Mesas 2 x 1500', 'Mesas 2 x'],
    ['closet 240x60x220', 'closet 240x60x220'], ['Closet 240 x 60 cm, cobrar 500', 'Closet 240 x 60 cm, cobrar'], ['Closet 90 cm, 3 puertas y cobrar', 'Closet 90 cm, 3 puertas y cobrar'],
    ['Depto 304, medir a las 10:30', 'Depto 304, medir a las 10:30'], ['Restaurar 3 sillas', 'Restaurar 3 sillas'],
    ['Llamar al 378*123*4567', 'Llamar al'], ['Beto 33*1234*5678', 'Beto'], ['Closet 240*60*90', 'Closet 240*60*90'], ['Mueble 600*450*1800 mm', 'Mueble 600*450*1800 mm'],
    ['Recoger cheque por 80', 'Recoger cheque por'], ['Quedó en 80', 'Quedó en'], ['La puerta quedó en 80 cm', 'La puerta quedó en 80 cm'],
  ])('título «%s»', async (from, to) => expect(await text(from)).toBe(to))

  it.each([
    ['Hidalgo 12, cobrar 1500', 'Hidalgo 12, cobrar'], ['Hidalgo 12, cobrar 12,500', 'Hidalgo 12, cobrar'], ['Hidalgo 12, tel 122 3344', 'Hidalgo 12, tel'], ['Hidalgo 12, tel 378/123/4567', 'Hidalgo 12, tel'],
    ['Hidalgo 12 122 3344', 'Hidalgo 12'], ['Hidalgo 1250 378 123 4567', 'Hidalgo 1250'], ['Hidalgo 12 37 81 23 45 67', 'Hidalgo 12'], ['Hidalgo 12, 500 de anticipo', 'Hidalgo 12, anticipo'],
    ['Hidalgo 12 saldo 800', 'Hidalgo 12 saldo'], ['Hidalgo 12, cobrar mil quinientos', 'Hidalgo 12, cobrar'], ['Hidalgo 12 5 mil pesos', 'Hidalgo 12'], ['Hidalgo 12, cobrar en la casa 1500', 'Hidalgo 12, cobrar en la casa'],
    ['anticipo 500/800, Hidalgo 12', 'anticipo, Hidalgo 12'], ['Morelos 12 (3781234567)', 'Morelos 12'], ['Morelos 12 ((378) 123-4567)', 'Morelos 12'],
    ['Av. Hidalgo 1250 47600 12', 'Av. Hidalgo 1250 47600 12'], ['Hidalgo 1250 - 47600 - 3', 'Hidalgo 1250 - 47600 - 3'], ['Blvd. Juárez 12345 22000', 'Blvd. Juárez 12345 22000'],
    ['cobrar en Hidalgo 12', 'cobrar en Hidalgo 12'], ['Mil Cumbres 45', 'Mil Cumbres 45'], ['20 de Noviembre 300 int 4', '20 de Noviembre 300 int 4'], ['Calle 60 #123 x 45 y 47, 97000 Mérida', 'Calle 60 #123 x 45 y 47, 97000 Mérida'],
    ['https://maps.google.com/?q=20.8169123,-102.7635123', 'https://maps.google.com/?q=20.8169123,-102.7635123'], ['https://maps.app.goo.gl/AbC123456789x', 'https://maps.app.goo.gl/AbC123456789x'],
    ['https://maps.google.com/?q=Hidalgo+12+3781234567', 'https://maps.google.com/?q=Hidalgo+12'],
    ['Privada del Pago 120', 'Privada del Pago 120'], ['Calle de los Abonos #14, anticipo 500', 'Calle de los Abonos #14, anticipo'], ['Calle del Pago 120, 4500 pesos', 'Calle del Pago 120'],
    ['Hidalgo 12 quedó en 4500', 'Hidalgo 12 quedó en'], ['Hidalgo 12, quedamos en $4,500', 'Hidalgo 12, quedamos en'], ['La casa queda en 12 de Octubre 45', 'La casa queda en 12 de Octubre 45'], ['La obra quedó en Hidalgo 12', 'La obra quedó en Hidalgo 12'], ['Hidalgo 12, cheque por 800', 'Hidalgo 12, cheque por'],
  ])('dirección «%s»', async (from, to) => expect(await text(from, 10)).toBe(to))

  it('recordatorio, borrada, hecha y fuera de rango', async () => {
    const rec = await cita({ kind: 'otro', recordatorio: true, title: 'Comprar bisagras' })
    const gone = await cita({ title: 'Borrada' })
    await put('appointment', { id: gone, kind: 'medir', date: day(3), title: 'Borrada', address: '', note: '', deletedAt: now() })
    const done = await cita({ title: 'Hecha', done: true })
    const out = [await cita({ date: day(-40) }), await cita({ date: day(400) }), await cita({ date: 'mañana' })]
    const { token } = await create()
    const ev = (await read(token))!.events
    expect(ev.find((e) => e.id === rec)).toMatchObject({ kind: 'recordatorio', title: 'Comprar bisagras' })
    expect(ev.find((e) => e.id === gone)).toMatchObject({ cancelled: true })
    expect(ev.find((e) => e.id === done)).toMatchObject({ done: true })
    expect(ev.filter((e) => out.includes(e.id))).toEqual([])
  })

  it('opciones: sin dirección y sin alarmas', async () => {
    const { token } = await create(owner, biz, { direccion: false, alarmas: false })
    const ev = (await read(token))!.events
    expect(ev.every((e) => !e.address && e.alarms?.length === 0)).toBe(true)
  })

  it('empleado, ajeno y sin sesión no crean, ven ni quitan; la tabla está cerrada', async () => {
    for (const u of [worker, stranger]) {
      await expect(create(u)).rejects.toThrow(/forbidden/)
      await expect(s.rpc(u, 'calendar_feed_list', [biz])).rejects.toThrow(/forbidden/)
      await expect(s.rpc(u, 'calendar_feed_revoke', [biz, null])).rejects.toThrow(/forbidden/)
    }
    await expect(create(null as never)).rejects.toThrow(/permission denied/)
    for (const u of [owner, null]) {
      await expect(s.queryAs(u, 'select * from calendar_feed')).rejects.toThrow(/permission denied/)
      await expect(s.rpc(u, 'calendar_events', [biz, {}])).rejects.toThrow(/permission denied/)
    }
    const { token } = await create(stranger, other)
    expect(await read(token)).toMatchObject({ name: 'Ajeno', events: [] })
  })

  it('un enlace por teléfono: quitar uno no toca el otro, con la misma cuenta o con dos', async () => {
    await s.rpc(owner, 'calendar_feed_revoke', [biz, null])
    const a = await create(), b = await create(), c = await create(wife)
    const list = await s.rpc<Feed[]>(wife, 'calendar_feed_list', [biz])
    expect(list.map((f) => f.id)).toEqual([a.id, b.id, c.id])
    expect(JSON.stringify(list)).not.toMatch(/hash|token/)
    expect(list[1].readAt).toBeNull()
    await read(b.token)
    expect((await s.rpc<Feed[]>(owner, 'calendar_feed_list', [biz]))[1].readAt).toBeTruthy()
    expect(await s.rpc(owner, 'calendar_feed_revoke', [biz, a.id])).toBe(1)
    expect(await read(a.token)).toBeNull()
    expect(await read(b.token)).not.toBeNull()
    // Quien deja de ser dueño pierde también su enlace.
    await s.admin(`update business_member set role = 'employee' where user_id = $1`, [wife])
    expect(await read(c.token)).toBeNull()
    expect((await s.rpc<Feed[]>(owner, 'calendar_feed_list', [biz])).map((f) => f.id)).toEqual([b.id])
  })

  it('token malo: null; huella mala y más de 6: no', async () => {
    expect(await read(newFeedToken())).toBeNull()
    expect(await read(`x' or true --`)).toBeNull()
    await expect(s.rpc(owner, 'calendar_feed_create', [biz, 'abc', '', {}])).rejects.toThrow(/bad_token/)
    await s.rpc(owner, 'calendar_feed_revoke', [biz, null])
    for (let i = 0; i < 6; i++) await create()
    await expect(create()).rejects.toThrow(/too_many/)
  })

  it('más de 500: se quedan las que vienen, y se puede aplicar dos veces', async () => {
    await s.admin(`insert into sync_row (business_id, tbl, id, data) select $1, 'appointment', gen_random_uuid(), jsonb_build_object('kind', 'medir', 'date', to_char(now() + (case when n % 2 = 0 then 5 else -5 end) * interval '1 day', 'YYYY-MM-DD')) from generate_series(1, 900) n`, [biz])
    await s.rpc(owner, 'calendar_feed_revoke', [biz, null])
    const ev = (await read((await create()).token))!.events
    expect(ev).toHaveLength(500)
    expect(ev.filter((e) => e.date === day(5)).length).toBeGreaterThanOrEqual(449)
    const { readFileSync } = await import('node:fs')
    await s.admin(readFileSync(new URL('../../supabase/migrations/0023_calendar_feed.sql', import.meta.url), 'utf8'))
  })
})
