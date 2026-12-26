// Los totales del gadget (0025) contra un Postgres real: deben dar lo mismo que la app. Se salta sin SYNC_PG_URL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { balanceForRange } from '../data/balance'
import { monthGoal } from '../data/cashcut'
import { addDays, dayKey, periodRange, shiftAnchor } from '../data/dates'
import { db } from '../data/db'
import { loadIncoming } from '../data/incoming'
import { listJobs, STAGES, summarizeJobs } from '../data/jobs'
import { newFeedToken, tokenHash } from './calendar'
import { createTestServer, PG_URL, type TestServer } from './pgTestServer'

const uuid = (): string => crypto.randomUUID()
const TZ = 'America/Mexico_City'
type Totals = { hoy: string; dia: { cobrado: number; gastado: number }; vendido: number; meta: number; meses: { mes: string; cobrado: number; gastado: number }[]; deben: { total: number; vencido: number }; obras: { activas: number; atrasadas: number }; cotizaciones: number }

describe.skipIf(!PG_URL)('totales del gadget (0025)', () => {
  let s: TestServer
  const [owner, worker, stranger, biz, ana] = Array.from({ length: 5 }, uuid)
  // Azar con semilla: siempre los mismos datos.
  let seed = 7
  const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647)
  const pick = <T>(l: readonly T[]) => l[Math.floor(rnd() * l.length)]
  const cents = () => 100 * (1 + Math.floor(rnd() * 9000))
  // De noche en México ya es otro día en UTC: ahí es donde las cuentas se separan.
  const NOW = new Date('2026-12-01T03:30:00Z')
  const today = dayKey(NOW.getTime(), TZ)
  const at = () => new Date(NOW.getTime() - Math.floor(rnd() * (rnd() < 0.4 ? 3 : 190) * 86_400_000)).toISOString()
  const day = () => addDays(today, Math.floor(rnd() * 40) - 20)
  const link = async () => {
    const token = newFeedToken()
    await s.admin('insert into metrics_feed (business_id, user_id, token_hash) values ($1, $2, $3)', [biz, owner, await tokenHash(token)])
    return token
  }
  const read = (token: string) => s.rpc<Totals | null>(null, 'metrics_feed_read', [token])

  beforeAll(async () => {
    s = await createTestServer()
    await s.rpc(owner, 'sync_claim_business', [biz])
    await s.admin(`insert into business_member values ($1, $2, 'employee')`, [biz, worker])
    const rows: [string, Record<string, unknown>][] = [
      ['business', { id: biz, name: 'Taller', timezone: TZ, currency: 'MXN', monthGoalCents: 6_000_000 }],
      ['contact', { id: ana, type: 'customer', name: 'Ana Secreta', phone: '3781234567' }],
    ]
    const job = () => ({ stage: pick(STAGES), startedAt: at(), ...(rnd() < 0.8 && { deliveryDate: day() }), ...(rnd() < 0.2 && { payDate: day() }), ...(rnd() < 0.15 && { paid: true }) })
    const dead = () => rnd() < 0.12 && { deletedAt: NOW.toISOString() }
    const sales: string[] = []
    for (let i = 0; i < 160; i++) {
      const id = uuid(), type = rnd() < 0.6 ? 'sale' : 'expense', status = rnd() < 0.5 ? 'paid' : 'credit', amountCents = cents()
      if (type === 'sale') sales.push(id)
      rows.push(['txn', { id, type, status, amountCents, contactId: ana, date: at(), paymentMethod: 'cash', concept: 'CONCEPTO', ...(rnd() < 0.5 && { dueDate: day() }), ...(rnd() < 0.1 && { noJob: true }), ...(type === 'sale' && rnd() < 0.25 && { job: job() }), ...dead() }])
      if (status === 'credit' && rnd() < 0.7) rows.push(['payment', { id: uuid(), batchId: uuid(), transactionId: id, contactId: ana, direction: type === 'sale' ? 'in' : 'out', amountCents: Math.round(amountCents * pick([0.3, 0.6, 1, 1.2])), method: 'cash', date: at(), ...dead() }])
    }
    for (let i = 0; i < 90; i++) {
      const sale = rnd() < 0.5 && sales.length ? sales.shift() : undefined
      rows.push(['quote', { id: uuid(), number: i + 1, contactId: ana, title: 'Closet', status: sale ? 'accepted' : pick(['pending', 'accepted', 'rejected']), totalCents: cents(), subtotalCents: 1, validUntil: day(), ...(sale && { transactionId: sale }), ...(rnd() < 0.5 && { job: job() }), ...(rnd() < 0.1 && { noJob: true }), ...(rnd() < 0.2 && { payDate: day() }), ...dead() }])
    }
    for (const [tbl, r] of rows) {
      const row = { businessId: biz, createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(), ...r } as Record<string, unknown>
      await s.admin('insert into sync_row (business_id, tbl, id, data, deleted_at) values ($1, $2, $3, $4, $5)', [biz, tbl, row.id, JSON.stringify(row), row.deletedAt ?? null])
      await db.table(tbl).put(row)
    }
  }, 60_000)
  afterAll(async () => { await s?.close() })

  it('da lo mismo que las pantallas de la app', async () => {
    const t = (await s.admin('select metrics_totals($1, $2) as v', [biz, NOW.toISOString()]))[0].v as Totals
    expect(t.hoy).toBe(today)
    const d = await balanceForRange(biz, periodRange('day', today, TZ))
    expect(t.dia).toEqual({ cobrado: d.incomeCents, gastado: d.expenseCents })
    const months = [today]
    while (months.length < 6) months.unshift(shiftAnchor('month', months[0], -1))
    expect(t.meses).toEqual(await Promise.all(months.map(async (m) => { const b = await balanceForRange(biz, periodRange('month', m, TZ)); return { mes: m.slice(0, 7), cobrado: b.incomeCents, gastado: b.expenseCents } })))
    expect(t.meses.every((m) => m.cobrado > 0 && m.gastado > 0)).toBe(true)
    const g = await monthGoal(biz, 6_000_000, today, TZ)
    expect([t.vendido, t.meta]).toEqual([g.soldCents, g.goalCents])
    const inc = await loadIncoming(biz, today)
    expect(t.deben).toEqual({ total: inc.totalCents, vencido: inc.lateCents })
    const j = summarizeJobs(await listJobs(biz), today)
    expect([t.obras.activas, t.obras.atrasadas]).toEqual([j.active, j.late])
    expect(Math.min(inc.totalCents, inc.lateCents, j.active, j.late, t.cotizaciones)).toBeGreaterThan(0)
  })
  it('el enlace solo da totales; nadie más llega a ellos', async () => {
    const token = await link()
    const text = JSON.stringify(await read(token))
    for (const no of ['Ana', 'CONCEPTO', '3781234567', 'Closet', 'Taller']) expect(text).not.toContain(no)
    expect(await read(newFeedToken())).toBeNull()
    expect(await read('x')).toBeNull()
    for (const u of [null, owner]) await expect(s.rpc(u, 'metrics_totals', [biz])).rejects.toThrow(/permission denied/)
    await expect(s.queryAs(owner, 'select * from metrics_feed')).rejects.toThrow(/permission denied/)
    for (const u of [worker, stranger]) for (const f of ['metrics_feed_status', 'metrics_feed_revoke']) await expect(s.rpc(u, f, [biz])).rejects.toThrow(/forbidden/)
  })
  it('quitar el acceso lo corta al momento', async () => {
    const token = await link()
    expect((await read(token))!.meta).toBe(6_000_000)
    expect(await s.rpc(owner, 'metrics_feed_status', [biz])).toMatchObject({ count: 2, readAt: expect.any(String) })
    expect(await s.rpc(owner, 'metrics_feed_revoke', [biz])).toBe(2)
    expect(await read(token)).toBeNull()
    expect(await s.rpc(owner, 'metrics_feed_status', [biz])).toEqual({ count: 0, readAt: null })
  })
  it('si quien lo creó deja de ser dueño, el enlace no sirve', async () => {
    const token = await link()
    await s.admin(`update business_member set role = 'employee' where business_id = $1 and user_id = $2`, [biz, owner])
    expect(await read(token)).toBeNull()
  })
})
