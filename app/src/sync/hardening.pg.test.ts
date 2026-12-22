// Reglas de la migración 0021 (cotizador en línea con clave, avisos, resumen sin fotos, bajada por peso) contra un Postgres real.
// Se saltan sin SYNC_PG_URL, igual que las demás pruebas del servidor.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestServer, PG_URL, type TestServer } from './pgTestServer'

const uuid = () => crypto.randomUUID()
const now = () => new Date().toISOString()
type PullRow = { tbl: string; id: string; data: Record<string, unknown>; rev: string }

describe.skipIf(!PG_URL)('endurecimiento del servidor (0021)', () => {
  let s: TestServer
  const owner = uuid()
  const biz = uuid()
  const KEY = 'clave-de-prueba'
  const TOKEN = 'tok_cotizador_1234567890'
  const lead = (phone: string, key = KEY, ip = '1.2.3.4') => s.rpc<{ ok: boolean }>(null, 'public_lead', [TOKEN, 'Olga Ruiz', phone, 'Closet de 2 m', '', 650000, key, ip])

  beforeAll(async () => {
    s = await createTestServer()
    await s.admin(`insert into digest_key (id, key_hash) values (1, encode(digest($1, 'sha256'), 'hex')) on conflict (id) do update set key_hash = excluded.key_hash`, [KEY])
    await s.rpc(owner, 'sync_claim_business', [biz])
    await s.rpc(owner, 'sync_push', [biz, [{ tbl: 'business', row: { id: biz, name: 'Taller', leadToken: TOKEN, logo: 'data:image/png;base64,AAAA', createdAt: now(), updatedAt: now() } }]])
  })
  afterAll(async () => {
    await s?.close()
  })

  it('cotizador en línea: sin la clave del servidor no entra nada, ni con la firma vieja', async () => {
    await expect(lead('3781234567', 'otra-clave')).rejects.toThrow(/sin permiso/)
    await expect(s.rpc(null, 'public_lead', [TOKEN, 'Olga Ruiz', '3781234567', 'Closet', '', 650000])).rejects.toThrow(/does not exist/)
    expect(await lead('3781234567')).toMatchObject({ ok: true })
  })

  it('cotizador en línea: el mismo teléfono no pasa de 3 solicitudes por hora aunque cambie de IP, y cada IP tiene su cupo', async () => {
    const phone = '3789990000'
    for (let i = 0; i < 3; i++) expect(await lead(phone, KEY, `10.0.0.${i}`)).toMatchObject({ ok: true })
    await expect(lead(phone, KEY, '10.0.0.9')).rejects.toThrow(/rate_limited/)
    // Otro cliente, desde otra IP, sí pasa.
    expect(await lead('3785550000', KEY, '10.0.1.1')).toMatchObject({ ok: true })
  })

  it('avisos: solo se guardan suscripciones de servidores de avisos conocidos', async () => {
    await expect(s.rpc(owner, 'push_subscribe', [biz, 'https://malo.example.com/x', 'p', 'a', ''])).rejects.toThrow(/no válida/)
    await s.rpc(owner, 'push_subscribe', [biz, 'https://fcm.googleapis.com/fcm/send/abc', 'p', 'a', ''])
    await s.rpc(owner, 'push_subscribe', [biz, 'https://web.push.apple.com/QGabc', 'p', 'a', ''])
    expect(await s.admin('select endpoint from push_subscription where business_id = $1', [biz])).toHaveLength(2)
  })

  it('resumen del día: las filas viajan sin fotos, firmas ni logo, con lo que el resumen sí usa', async () => {
    const photo = `data:image/jpeg;base64,${'A'.repeat(2000)}`
    const quote = { id: uuid(), businessId: biz, number: 1, status: 'accepted', contactId: uuid(), title: 'Cocina', refPhoto: photo, measurePhotos: [photo], job: { stage: 'corte', deliveryDate: '2026-12-24', photos: [photo], before: photo, signature: photo }, createdAt: now(), updatedAt: now() }
    await s.rpc(owner, 'sync_push', [biz, [{ tbl: 'quote', row: quote }]])
    const out = await s.rpc<{ businessId: string; rows: { tbl: string; data: Record<string, unknown> }[] }[]>(null, 'push_digest_data', [KEY])
    const rows = out.find((b) => b.businessId === biz)!.rows
    expect(JSON.stringify(rows)).not.toContain('base64')
    expect(rows.find((r) => r.tbl === 'quote')!.data).toMatchObject({ title: 'Cocina', status: 'accepted', job: { stage: 'corte', deliveryDate: '2026-12-24' } })
    expect(rows.find((r) => r.tbl === 'business')!.data).toMatchObject({ name: 'Taller' })
  })

  it('bajada: la página se corta por peso, siempre trae al menos una fila y no se salta ninguna', async () => {
    const heavy = 'x'.repeat(1_400_000)
    const ids = [uuid(), uuid(), uuid(), uuid()]
    const start = Number((await s.rpc<PullRow[]>(owner, 'sync_pull', [biz, 0, 1000])).at(-1)!.rev)
    for (const id of ids) await s.rpc(owner, 'sync_push', [biz, [{ tbl: 'contact', row: { id, businessId: biz, type: 'customer', name: 'Pesado', notes: heavy, createdAt: now(), updatedAt: now() } }]])
    const got: string[] = []
    let after = start
    let pages = 0
    for (;;) {
      const page = await s.rpc<PullRow[]>(owner, 'sync_pull', [biz, after, 500])
      if (!page.length) break
      pages++
      expect(page.length).toBeLessThanOrEqual(2) // 2 × 1.4 MB caben en 3 MB; la tercera ya no
      got.push(...page.map((r) => r.id))
      after = Number(page.at(-1)!.rev)
    }
    expect(got).toEqual(ids)
    expect(pages).toBe(2)
    // Una sola fila más pesada que el tope también baja.
    const huge = uuid()
    await s.rpc(owner, 'sync_push', [biz, [{ tbl: 'contact', row: { id: huge, businessId: biz, type: 'customer', name: 'Enorme', notes: 'y'.repeat(3_200_000), createdAt: now(), updatedAt: now() } }]])
    expect((await s.rpc<PullRow[]>(owner, 'sync_pull', [biz, after, 500])).map((r) => r.id)).toEqual([huge])
  })
})
