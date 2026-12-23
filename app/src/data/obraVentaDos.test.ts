// La misma cotización pasa a obra, se cobra o se cambia en dos teléfonos sin señal: al juntarse, la obra y su venta dicen lo
// mismo en los dos, hay una sola venta, no se pierde dinero y el inventario baja una vez.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLASH_KEY, type Clash } from '../sync/clash'
import { CHILD_TABLES, tableKind } from '../sync/tables'
import { createTestServer, PG_URL, type TestServer } from '../sync/pgTestServer'
import { type Change, pull, type PullRow, push, syncData, type SyncTransport } from '../sync/engine'
import { acceptQuote, jobsWithoutSale, passToJob, registerJobSale, removeJobAndSale } from './accept'
import { balanceForRange } from './balance'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { db } from './db'
import { addPayment, contactPayments, debtSummary, contactBalance, contactDebts, dropRepeatedPayments, orphanPayments, overpaidCents, voidPayment } from './debts'
import { recordIncomingPayment } from './incoming'
import { setSaleInvoice } from './invoicing'
import { listJobs, removeJob, setJobStage, startJob } from './jobs'
import { createProduct } from './products'
import { convertQuote, createQuote, getQuoteItems, quoteLock, setQuoteStatus, updateQuote } from './quotes'
import { chooseOption, saveOptions } from './quoteOptions'
import { matchSale, saleMismatch, settlePairs } from './salePair'
import { settleJob } from './settle'
import { statementRows } from './statement'
import type { SaleInvoice, Transaction } from './types'
import { createSale, getItems, listTransactions, restoreTransaction, updateSale, voidTransaction } from './transactions'

type Row = Record<string, unknown> & { id: string; deletedAt?: string }
/** Las reglas del servidor en memoria: el borrado gana, abonos y existencias solo se añaden, las líneas se reemplazan con su documento. */
function server(page: number): SyncTransport {
  const rows = new Map<string, PullRow>()
  let rev = 0
  const set = (tbl: string, d: Row, parent: string | null = null, del: string | null = null) =>
    void rows.set(`${tbl}:${d.id}`, structuredClone({ tbl, id: d.id, parent_id: parent, data: d, deleted_at: del ?? d.deletedAt ?? null, rev: ++rev }))
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y)
  return {
    push: async (_b, changes: Change[]) => {
      for (const c of changes) {
        if ('rows' in c) {
          const list = c.rows as Row[]
          if (rows.get(`${CHILD_TABLES[c.tbl as keyof typeof CHILD_TABLES].parent}:${c.parentId}`)?.deleted_at) continue
          const ids = new Set(list.map((r) => r.id))
          for (const r of [...rows.values()]) if (r.tbl === c.tbl && r.parent_id === c.parentId && !ids.has(r.id) && !r.deleted_at) set(r.tbl, r.data as Row, r.parent_id, 'x')
          // Un renglón idéntico no se reenvía, salvo que estuviera borrado.
          for (const r of list) { const was = rows.get(`${c.tbl}:${r.id}`); if (!same(was?.data, r) || was?.deleted_at) set(c.tbl, r, c.parentId) }
          continue
        }
        const d = c.row as Row, old = rows.get(`${c.tbl}:${d.id}`), was = old?.data as Row
        if (old && tableKind(c.tbl) === 'ledger') {
          if (!old.deleted_at && d.deletedAt) set(c.tbl, { ...was, deletedAt: d.deletedAt })
          else if (!same(was, d)) set(c.tbl, was, null, old.deleted_at)
        } else if (old?.deleted_at) { if (!same(was, d)) set(c.tbl, was, null, old.deleted_at) } else set(c.tbl, d)
      }
      return []
    },
    pull: async (_b, after) => [...rows.values()].filter((r) => Number(r.rev) > after).sort((x, y) => Number(x.rev) - Number(y.rev)).slice(0, page).map((r) => structuredClone(r)),
  }
}

/** El mismo teléfono contra el servidor de verdad (solo con SYNC_PG_URL). */
const user = crypto.randomUUID()
let pg: TestServer | undefined
const pgServer = (page: number): SyncTransport => ({
  push: (biz, changes) => pg!.rpc(user, 'sync_push', [biz, changes]),
  pull: (biz, after) => pg!.rpc<PullRow[]>(user, 'sync_pull', [biz, after, page]),
})

type Dump = Record<string, unknown[]>
const dump = async (): Promise<Dump> => Object.fromEntries(await Promise.all(db.tables.map(async (t) => [t.name, await t.toArray()])))
const load = async (d: Dump) => {
  await Promise.all(db.tables.map((t) => t.clear()))
  for (const t of db.tables) if (d[t.name].length && t.name !== 'outbox') await t.bulkPut(d[t.name])
  await db.outbox.clear() // lo que se anotó al cargar no es un cambio
  if (d.outbox.length) await db.outbox.bulkPut(d.outbox as never[])
}

let phones: Dump[], cur: number, srv: SyncTransport, B: string, C: string, P: string, Q: string
const A = 0, OTRO = 1
const go = async (n: number) => { if (n !== cur) { phones[cur] = await dump(); await load(phones[n]); cur = n } }
// Cada teléfono con su propio motor: recuerda aparte lo que él subió.
const motor: { pull: typeof pull; push: typeof push; syncData: typeof syncData }[] = [{ pull, push, syncData }, await import(`../sync/engine?${'otro'}`)]
const sync = async (n: number) => { await go(n); await motor[n].syncData(db, srv, B) }
/** Suben y bajan los dos hasta quedar al día, empezando por `first`. */
const both = async (first = A) => { for (let i = 0; i < 6; i++) await sync(i % 2 ? 1 - first : first); await go(A) }
const input = (cents: number, qty = 0) => ({ title: 'Clóset', contactId: C, validUntil: '2027-01-31', items: [{ name: 'Clóset', quantity: 1, unitPriceCents: cents }, ...(qty ? [{ productId: P, quantity: qty, unitPriceCents: 1000 }] : [])] })

/** Lo que ve cada teléfono; se exige que los dos vean lo mismo. */
async function seen() {
  const out = []
  for (const n of [A, OTRO]) {
    await go(n)
    const q = (await db.quote.get(Q))!
    const sales = await listTransactions(B, { type: 'sale' })
    const job = (await listJobs(B)).find((x) => x.id === Q)
    out.push({
      cotizacion: q.totalCents, renglones: (await getQuoteItems(Q)).reduce((s, i) => s + i.quantity * i.unitPriceCents, 0), ventas: sales.map((s) => [s.amountCents, s.status]), ligada: sales.length === 1 && sales[0].id === q.transactionId,
      porCobrar: (await debtSummary(B, 'receivable', '2026-12-23')).totalCents, saldo: job?.balanceCents, cobrado: (await balanceForRange(B)).incomeCents,
      stock: (await db.product.get(P))!.stock, sinVenta: (await jobsWithoutSale(B)).length, candado: !!(await quoteLock(q)), etapa: q.job?.stage, mismoCliente: sales.every((s) => s.contactId === q.contactId),
    })
  }
  expect(out[1]).toEqual(out[0])
  return out[0]
}
const owed = (cents: number, stock: number) => ({ cotizacion: cents, renglones: cents, ventas: [[cents, 'credit']], ligada: true, porCobrar: cents, saldo: cents, cobrado: 0, stock, sinVenta: 0, candado: false, mismoCliente: true })
// La obra (etapa, marcas) la decide quien sube al último, como siempre: aquí se cuida el dinero.
const etapa = (first: number) => (first === A ? { etapa: 'corte' } : {})
const saleId = async () => (await db.quote.get(Q))!.transactionId!

const factura = (id: string, extra: Partial<SaleInvoice> = {}): SaleInvoice => ({ id, uuid: 'u', series: 'A', folio: '1', at: '2026-12-23T10:00:00.000Z', ...extra })
/** Uno baja, el otro hace su vuelta completa y hasta entonces el primero sube lo suyo. */
const cruzados = async (n: number) => { await go(n); await motor[n].pull(db, srv, B); await sync(1 - n); await go(n); await motor[n].push(db, srv, B); await both(1 - n) }
const deContado = async () => { const s = (await db.txn.get(await saleId()))!; await updateSale(s.id, { items: await getItems(s.id), contactId: C, concept: s.concept }) }
const renglones = async () => (await getItems(await saleId())).map((i) => [i.name, i.quantity, i.unitPriceCents])

// Con páginas chicas, los renglones llegan aparte de su documento.
const CASES: [string, number, boolean][] = [['de una vez', 500, false], ['en páginas de 1', 1, false], ...(PG_URL ? [['de una vez, Postgres', 500, true], ['en páginas de 1, Postgres', 1, true]] as [string, number, boolean][] : [])]
describe.each(CASES)('dos teléfonos, bajando %s', (_n, page, real) => {
  if (real) {
    beforeAll(async () => { pg = await createTestServer() })
    afterAll(async () => { await pg?.close() })
  }
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
    srv = real ? pgServer(page) : server(page)
    cur = A
    B = (await createBusiness({ name: 'Taller' })).id
    C = (await createContact(B, 'customer', { name: 'Olga' })).id
    P = (await createProduct(B, { name: 'Bisagra', priceCents: 1000, costCents: 500, stock: 20 })).id
    Q = (await createQuote(B, input(10000, 2))).id
    if (real) await pg!.rpc(user, 'sync_claim_business', [B])
    await syncData(db, srv, B)
    phones = [await dump(), Object.fromEntries(db.tables.map((t) => [t.name, []]))]
    await sync(OTRO)
    await sync(A)
  })

  describe.each([['sube primero uno', A], ['sube primero el otro', OTRO]])('%s', (_o, first) => {
    it('los dos la pasan a obra: una sola venta', async () => {
      await passToJob(Q)
      await go(OTRO)
      await passToJob(Q)
      await both(first)
      expect(await seen()).toMatchObject(owed(12000, 18))
    })

    it('uno cobró todo y el otro la pasó a obra sin saberlo: sigue pagada', async () => {
      await go(OTRO)
      await acceptQuote(Q, { paidCents: 12000, method: 'transfer' })
      const paid = (await db.txn.get(await saleId()))!
      await go(A)
      await passToJob(Q)
      await both(first)
      expect(await seen()).toMatchObject({ ventas: [[12000, 'paid']], ligada: true, porCobrar: 0, saldo: 0, cobrado: 12000, stock: 18 })
      expect(await db.txn.get(await saleId())).toMatchObject({ paymentMethod: 'transfer', date: paid.date })
      expect(await getItems(await saleId())).toHaveLength(2)
    })

    it.each([['al aceptarla', true], ['después de pasarla', false]])('uno anotó un anticipo (%s) y el otro que pagó todo: no se pierde ningún cobro y se avisa', async (_x, accepted) => {
      if (accepted) await acceptQuote(Q, { paidCents: 4000, method: 'cash' })
      else {
        await passToJob(Q)
        await addPayment(C, 4000, { transactionId: await saleId() })
      }
      await go(OTRO)
      await acceptQuote(Q, { paidCents: 12000, method: 'cash' })
      await both(first)
      const s = await seen()
      expect(s).toMatchObject({ ventas: [[12000, 'paid']], ligada: true, porCobrar: 0, cobrado: 16000, stock: 18, sinVenta: 0 })
      expect((await listJobs(B)).find((x) => x.id === Q)?.overCents).toBe(4000)
      // El dueño quita el abono repetido y todo queda en su lugar.
      await dropRepeatedPayments(await saleId())
      await both(first)
      expect(await seen()).toMatchObject({ ventas: [[12000, 'paid']], cobrado: 12000 })
      expect((await listJobs(B)).find((x) => x.id === Q)?.overCents).toBeUndefined()
    })

    it('uno la factura y el otro cambia la cotización: la factura no se pierde', async () => {
      await passToJob(Q)
      await both(first)
      const id = await saleId()
      await db.txn.update(id, { invoice: { id: 'f1' } as Transaction['invoice'], updatedAt: new Date().toISOString() })
      await go(OTRO)
      await updateQuote(Q, input(15000, 5))
      await both(first)
      const s = await seen()
      expect(s).toMatchObject({ ligada: true, candado: true })
      expect((await db.txn.get(id))?.invoice).toMatchObject({ id: 'f1' })
    })

    it('uno guarda opciones y elige una, y el otro mueve la etapa: las opciones no se pierden', async () => {
      await passToJob(Q)
      await both(first)
      await saveOptions(Q, [{ name: 'Básica', priceCents: 12000, desc: '' }, { name: 'Media', priceCents: 15000, desc: '' }])
      await chooseOption(Q, 1)
      await go(OTRO)
      await setJobStage(Q, 'corte')
      await both(first)
      expect(await seen()).toMatchObject({ cotizacion: 15000, ventas: [[15000, 'credit']] })
      expect(await db.quote.get(Q)).toMatchObject({ chosenOption: 1, options: [{ name: 'Básica' }, { name: 'Media' }] })
    })

    it('la venta facturada conserva su importe y sus renglones aunque el otro cambie la cotización', async () => {
      await passToJob(Q)
      await both()
      await setSaleInvoice(await saleId(), factura('f1'))
      await go(OTRO)
      await updateQuote(Q, input(15000, 5))
      await both(first)
      expect(await seen()).toMatchObject({ cotizacion: 20000, ventas: [[12000, 'credit']], porCobrar: 12000, stock: 18, candado: true })
      expect(await renglones()).toEqual([['Clóset', 1, 10000], ['Bisagra', 2, 1000]])
      expect(saleMismatch(await db.quote.get(Q), await db.txn.get(await saleId()))).toEqual({ quoteCents: 20000, saleCents: 12000, can: false })
    })

    it('uno abonó y facturó, y el otro la cobró completa con otro total: gana el importe facturado y queda pagada', async () => {
      await acceptQuote(Q, { paidCents: 4000, method: 'cash' })
      await setSaleInvoice(await saleId(), factura('f1'))
      await go(OTRO)
      await updateQuote(Q, input(15000, 5))
      await acceptQuote(Q, { paidCents: 20000, method: 'cash' })
      await both(first)
      expect(await seen()).toMatchObject({ cotizacion: 20000, ventas: [[12000, 'paid']], porCobrar: 0, stock: 18 })
      expect(await renglones()).toEqual([['Clóset', 1, 10000], ['Bisagra', 2, 1000]])
      expect(await overpaidCents((await db.txn.get(await saleId()))!)).toBe(4000)
    })

    it('uno cancela la factura y el otro toca la venta: no vuelve a salir vigente', async () => {
      await passToJob(Q)
      await setSaleInvoice(await saleId(), factura('f1'))
      await both()
      await setSaleInvoice(await saleId(), factura('f1', { canceled: true }))
      await go(OTRO)
      await db.txn.update(await saleId(), { noJob: true, updatedAt: new Date().toISOString() })
      await both(first)
      expect(await seen()).toMatchObject({ candado: false })
      expect((await db.txn.get(await saleId()))?.invoice).toMatchObject({ id: 'f1', canceled: true })
    })

    it.each([['cambia los artículos', true], ['solo abona', false]])('la misma venta: uno %s y abona, el otro la pasa a contado: queda pagada', async (_x, edits) => {
      await passToJob(Q)
      await both()
      if (edits) await updateQuote(Q, input(9000, 3))
      await addPayment(C, 4000, { transactionId: await saleId() })
      await go(OTRO)
      await deContado()
      await both(first)
      expect(await seen()).toMatchObject({ ventas: [[12000, 'paid']], porCobrar: 0, cobrado: 16000, stock: 18 })
      expect(await renglones()).toEqual([['Clóset', 1, 10000], ['Bisagra', 2, 1000]])
      expect(await overpaidCents((await db.txn.get(await saleId()))!)).toBe(4000)
    })

    it('uno guarda opciones y el otro cambia el precio: quedan las dos cosas', async () => {
      await passToJob(Q)
      await both()
      await saveOptions(Q, [{ name: 'Básica', priceCents: 12000, desc: '' }, { name: 'Media', priceCents: 15000, desc: '' }])
      await go(OTRO)
      await updateQuote(Q, input(15000, 5))
      await both(first)
      expect(await seen()).toMatchObject(owed(20000, 15))
      for (const n of [A, OTRO]) { await go(n); expect((await db.quote.get(Q))?.options).toMatchObject([{ name: 'Básica' }, { name: 'Media' }]) }
    })

    it('uno quita las opciones y el otro cambia el precio: no regresan', async () => {
      await saveOptions(Q, [{ name: 'Básica', priceCents: 12000, desc: '' }])
      await both()
      await saveOptions(Q, undefined)
      await go(OTRO)
      await updateQuote(Q, input(15000, 5))
      await both(first)
      for (const n of [A, OTRO]) { await go(n); expect(await db.quote.get(Q)).toMatchObject({ totalCents: 20000 }); expect((await db.quote.get(Q))?.options).toBeUndefined() }
    })

    it('sin obra: uno anota un abono y el otro el pago completo; la venta lo avisa y no se borra con el abono puesto', async () => {
      const i = { id: Q, kind: 'aceptada' as const, contactId: C, cents: 12000 }
      await recordIncomingPayment(B, i, 4000)
      await go(OTRO)
      await recordIncomingPayment(B, i, 12000)
      await both(first)
      expect(await seen()).toMatchObject({ ventas: [[12000, 'paid']], cobrado: 16000 })
      const id = await saleId()
      expect(await overpaidCents((await db.txn.get(id))!)).toBe(4000)
      await expect(voidTransaction(id)).rejects.toThrow('primero quita el abono repetido')
      await dropRepeatedPayments(id)
      await voidTransaction(id)
      expect((await balanceForRange(B)).incomeCents).toBe(0)
      expect(statementRows(await db.txn.where('contactId').equals(C).toArray(), await db.payment.where('contactId').equals(C).toArray())).toEqual([])
    })

    it('los dos liquidan la misma obra: hay un abono de más y se puede anular en Deudas', async () => {
      await passToJob(Q)
      await both()
      await settleJob(B, Q)
      await go(OTRO)
      await settleJob(B, Q)
      await both(first)
      expect(await seen()).toMatchObject({ ventas: [[12000, 'credit']], cobrado: 24000 })
      expect(await overpaidCents((await db.txn.get(await saleId()))!)).toBe(12000)
      await voidPayment((await contactPayments(C))[0].batchId)
      expect(await overpaidCents((await db.txn.get(await saleId()))!)).toBe(0)
    })

    it('igual, si el que cobró todo ya había subido', async () => {
      await go(OTRO)
      await acceptQuote(Q, { paidCents: 12000, method: 'cash' })
      await sync(OTRO)
      await go(A)
      await passToJob(Q)
      await both(first)
      expect(await seen()).toMatchObject({ ventas: [[12000, 'paid']], porCobrar: 0, cobrado: 12000, stock: 18 })
    })

    it('uno recibió anticipo y el otro la pasó a obra: el abono queda en la única venta', async () => {
      await go(OTRO)
      await convertQuote(Q, { credit: true, advanceCents: 4000 })
      await go(A)
      await passToJob(Q)
      await both(first)
      expect(await seen()).toMatchObject({ ventas: [[12000, 'credit']], porCobrar: 8000, saldo: 8000, cobrado: 4000, stock: 18 })
    })

    it('uno cambió el precio y el otro la pasó a obra: la venta queda como la cotización', async () => {
      await go(OTRO)
      await updateQuote(Q, input(15000, 5))
      await go(A)
      await passToJob(Q)
      await both(first)
      expect(await seen()).toMatchObject(owed(20000, 15))
    })

    it('uno cambia el total y el cliente, y el otro solo mueve la etapa: no regresa lo viejo', async () => {
      await passToJob(Q)
      await both()
      await go(OTRO)
      await setJobStage(Q, 'corte')
      await go(A)
      const otro = (await createContact(B, 'customer', { name: 'Raúl' })).id
      await updateQuote(Q, { ...input(15000, 5), contactId: otro })
      await both(first)
      expect(await seen()).toMatchObject({ ...owed(20000, 15), ...etapa(first) })
      expect((await db.quote.get(Q))!.contactId).toBe(otro)
    })

    it('uno cambia el total y el otro marca algo en la venta', async () => {
      await passToJob(Q)
      await both()
      await go(OTRO)
      await db.txn.update(await saleId(), { noJob: true, updatedAt: new Date().toISOString() })
      await go(A)
      await updateQuote(Q, input(15000, 5))
      await both(first)
      expect(await seen()).toMatchObject(owed(20000, 15))
      if (first === A) expect((await db.txn.get(await saleId()))!.noJob).toBe(true)
    })

    it('los dos la cambian: gana uno completo y el inventario baja una sola vez', async () => {
      await passToJob(Q)
      await both()
      await go(OTRO)
      await updateQuote(Q, input(12000, 7))
      await go(A)
      await updateQuote(Q, input(15000, 5))
      await both(first)
      const s = await seen()
      expect(s).toMatchObject(s.cotizacion === 20000 ? owed(20000, 15) : owed(19000, 13))
    })

    it('uno la cambió y la pasó, y el otro la pasó como estaba: el inventario baja lo que dice la venta', async () => {
      await go(OTRO)
      await updateQuote(Q, input(15000, 5))
      await passToJob(Q)
      await go(A)
      await passToJob(Q)
      await both(first)
      expect(await seen()).toMatchObject(owed(20000, 15))
    })

    it('la venta se borró y se recuperó mientras el otro movía la etapa: sigue ligada y no se ofrece registrarla', async () => {
      await passToJob(Q)
      await both()
      await go(OTRO)
      await setJobStage(Q, 'corte')
      await go(A)
      const id = await saleId()
      await voidTransaction(id)
      await restoreTransaction(id)
      await both(first)
      expect(await seen()).toMatchObject({ ...owed(12000, 18), ...etapa(first) })
      await registerJobSale(Q)
      expect(await listTransactions(B, { type: 'sale' })).toHaveLength(1)
    })

    it('quitó la obra con su venta y la volvió a pasar', async () => {
      await passToJob(Q)
      await both()
      await setJobStage(Q, 'corte')
      await go(OTRO)
      await removeJobAndSale(Q)
      await passToJob(Q)
      await both(first)
      expect(await seen()).toMatchObject(owed(12000, 18))
    })

    it('los dos borran la venta: el inventario regresa una sola vez', async () => {
      await passToJob(Q)
      await both()
      const id = await saleId()
      await voidTransaction(id)
      await go(OTRO)
      await voidTransaction(id)
      await both(first)
      expect(await seen()).toMatchObject({ ventas: [], porCobrar: 0, stock: 20, sinVenta: 1 })
    })

    it('uno abona y el otro baja el total: la obra dice cuánto pagó de más', async () => {
      await passToJob(Q)
      await both()
      await go(A)
      await addPayment(C, 11000, { transactionId: await saleId() })
      await go(OTRO)
      await updateQuote(Q, input(5000))
      await both(first)
      expect(await seen()).toMatchObject({ ventas: [[5000, 'credit']], saldo: 0, cobrado: 11000, stock: 20 })
      expect((await listJobs(B))[0].overCents).toBe(6000)
    })

    it('uno abonó y el otro había subido el precio antes de pasarla: se avisa y se iguala con un toque', async () => {
      await go(OTRO)
      await updateQuote(Q, input(15000, 5))
      await go(A)
      await passToJob(Q)
      await addPayment(C, 4000, { transactionId: await saleId() })
      await both(first)
      expect(await seen()).toMatchObject({ cotizacion: 20000, ventas: [[12000, 'credit']], porCobrar: 8000, stock: 18 })
      const pair = async () => saleMismatch(await db.quote.get(Q), await db.txn.get(await saleId()))
      expect(await pair()).toEqual({ quoteCents: 20000, saleCents: 12000, can: true })
      await matchSale(Q)
      expect(await pair()).toBeUndefined()
      await both(first)
      expect(await seen()).toMatchObject({ cotizacion: 20000, ventas: [[20000, 'credit']], porCobrar: 16000, saldo: 16000, cobrado: 4000, stock: 15 })
    })
  })

  describe.each([['uno', A], ['el otro', OTRO]])('se cruzan al sincronizar y %s sube al último', (_o, last) => {
    const quieto = async () => { for (const n of [A, OTRO]) { await go(n); expect(await db.outbox.count()).toBe(0) } }

    it('uno anotó un abono y el otro que pagó todo: el pago completo no se pierde', async () => {
      await acceptQuote(Q, { paidCents: 4000, method: 'cash' })
      await go(OTRO)
      await acceptQuote(Q, { paidCents: 12000, method: 'transfer' })
      await cruzados(last)
      expect(await seen()).toMatchObject({ ventas: [[12000, 'paid']], ligada: true, porCobrar: 0, cobrado: 16000, stock: 18 })
      expect(await renglones()).toEqual([['Clóset', 1, 10000], ['Bisagra', 2, 1000]])
      expect(await db.txn.get(await saleId())).toMatchObject({ paymentMethod: 'transfer' })
      await quieto()
    })

    it('la venta pagada llevaba otros artículos: quedan los suyos completos', async () => {
      await acceptQuote(Q, { paidCents: 4000, method: 'cash' })
      await go(OTRO)
      await updateQuote(Q, input(15000, 5))
      await acceptQuote(Q, { paidCents: 20000, method: 'cash' })
      await cruzados(last)
      expect(await seen()).toMatchObject({ ventas: [[20000, 'paid']], cobrado: 24000, stock: 15 })
      expect(await renglones()).toEqual([['Clóset', 1, 15000], ['Bisagra', 5, 1000]])
      await quieto()
    })

    it('el que abonó volvió a subir la venta (sus renglones llegan antes que ella)', async () => {
      await acceptQuote(Q, { paidCents: 4000, method: 'cash' })
      await go(OTRO)
      await updateQuote(Q, input(15000, 5))
      await acceptQuote(Q, { paidCents: 20000, method: 'cash' })
      await go(A)
      await pull(db, srv, B)
      await sync(OTRO)
      await go(A)
      await push(db, srv, B)
      await db.txn.update(await saleId(), { noJob: true })
      await push(db, srv, B)
      await both(last)
      expect(await seen()).toMatchObject({ ventas: [[20000, 'paid']], cobrado: 24000, stock: 15 })
      expect(await renglones()).toEqual([['Clóset', 1, 15000], ['Bisagra', 5, 1000]])
      await quieto()
    })

    it('uno la facturó y el otro cambió la cotización: la factura sigue, con su importe', async () => {
      await passToJob(Q)
      await both()
      await setSaleInvoice(await saleId(), factura('f1'))
      await go(OTRO)
      await updateQuote(Q, input(15000, 5))
      await cruzados(last)
      expect(await seen()).toMatchObject({ ventas: [[12000, 'credit']], stock: 18 })
      expect(await renglones()).toEqual([['Clóset', 1, 10000], ['Bisagra', 2, 1000]])
      expect((await db.txn.get(await saleId()))?.invoice).toMatchObject({ id: 'f1' })
      await quieto()
    })

    it('uno canceló la factura y el otro tocó la venta: sigue cancelada', async () => {
      await passToJob(Q)
      await setSaleInvoice(await saleId(), factura('f1'))
      await both()
      await setSaleInvoice(await saleId(), factura('f1', { canceled: true }))
      await go(OTRO)
      await db.txn.update(await saleId(), { noJob: true, updatedAt: new Date().toISOString() })
      await cruzados(last)
      await seen()
      expect((await db.txn.get(await saleId()))?.invoice).toMatchObject({ id: 'f1', canceled: true })
      await quieto()
    })
  })

  describe.each([['uno', A], ['el otro', OTRO]])('los dos cambian lo mismo sin saberlo y %s sube al último', (_o, last) => {
    /** Los avisos de «dos teléfonos cambiaron lo mismo», aparte en cada teléfono. */
    const avisos: Record<string, string>[] = [{}, {}]
    beforeEach(() => {
      avisos[A] = {}
      avisos[OTRO] = {}
      vi.stubGlobal('localStorage', { getItem: (k: string) => avisos[cur][k] ?? null, setItem: (k: string, v: string) => { avisos[cur][k] = v } })
    })
    afterEach(() => { vi.unstubAllGlobals() })
    const aviso = (n: number) => (JSON.parse(avisos[n][CLASH_KEY] ?? '[]') as Clash[]).map((c) => [c.what, !!c.theirs])
    const quieto = async () => { for (const n of [A, OTRO]) { await go(n); expect(await db.outbox.count()).toBe(0) } }
    const suelta = async () => { const s = await createSale(B, { items: input(10000, 2).items, contactId: C, credit: true }); await both(); return s.id }
    const cambia = async (id: string, qty: number, credit = true) => { await updateSale(id, { items: input(10000, qty).items, contactId: C, credit }) }
    const vende = async (id: string) => {
      const out = []
      for (const n of [A, OTRO]) { await go(n); const t = await db.txn.get(id); out.push([t?.deletedAt ? 'borrada' : t?.amountCents, t?.status, (await getItems(id)).find((i) => i.productId === P)?.quantity, (await db.product.get(P))!.stock]) }
      expect(out[1]).toEqual(out[0])
      return out[0]
    }

    it('los dos la cobran completa con totales distintos: queda el cobro mayor y se avisa', async () => {
      await updateQuote(Q, input(15000, 5))
      await acceptQuote(Q, { paidCents: 20000, method: 'cash' })
      await go(OTRO)
      await acceptQuote(Q, { paidCents: 12000, method: 'transfer' })
      await cruzados(last)
      expect(await seen()).toMatchObject({ cotizacion: 20000, renglones: 20000, ventas: [[20000, 'paid']], ligada: true, cobrado: 20000, stock: 15 })
      expect(await renglones()).toEqual([['Clóset', 1, 15000], ['Bisagra', 5, 1000]])
      expect([...aviso(A), ...aviso(OTRO)]).toContainEqual(['una venta o gasto', expect.any(Boolean)])
      await quieto()
    })

    it('igual sin cruzarse: el que ya bajó el cobro mayor no lo pisa con el suyo', async () => {
      await updateQuote(Q, input(15000, 5))
      await acceptQuote(Q, { paidCents: 20000, method: 'cash' })
      await go(OTRO)
      await acceptQuote(Q, { paidCents: 12000, method: 'transfer' })
      await both(last)
      expect(await seen()).toMatchObject({ cotizacion: 20000, ventas: [[20000, 'paid']], cobrado: 20000, stock: 15 })
      expect([...aviso(A), ...aviso(OTRO)]).toContainEqual(['una venta o gasto', expect.any(Boolean)])
      await quieto()
    })

    it('uno sube el precio de la obra y el otro solo mueve la etapa: quedan las dos cosas', async () => {
      await passToJob(Q)
      await both()
      await updateQuote(Q, input(15000, 5))
      await go(OTRO)
      await setJobStage(Q, 'corte')
      await cruzados(last)
      expect(await seen()).toMatchObject({ ...owed(20000, 15), ...(last === OTRO && { etapa: 'corte' }) })
      expect(aviso(A)).not.toContainEqual(['una cotización', true])
      await quieto()
    })

    it('uno guarda opciones y el otro cambia el precio: no se borra ninguna', async () => {
      await passToJob(Q)
      await both()
      await saveOptions(Q, [{ name: 'Básica', priceCents: 12000, desc: '' }, { name: 'Media', priceCents: 15000, desc: '' }])
      await go(OTRO)
      await updateQuote(Q, input(15000, 5))
      await cruzados(last)
      expect(await seen()).toMatchObject(owed(20000, 15))
      for (const n of [A, OTRO]) { await go(n); expect((await db.quote.get(Q))?.options).toHaveLength(2) }
      await quieto()
    })

    it('los dos cambian el precio: queda uno completo y se avisa', async () => {
      await passToJob(Q)
      await both()
      await updateQuote(Q, input(15000, 5))
      await go(OTRO)
      await updateQuote(Q, input(12000, 7))
      await cruzados(last)
      const s = await seen()
      expect(s).toMatchObject(s.cotizacion === 20000 ? owed(20000, 15) : owed(19000, 13))
      expect([...aviso(A), ...aviso(OTRO)]).toContainEqual(['una cotización', false])
      await quieto()
    })

    describe.each([['cruzados', true], ['uno tras otro', false]])('venta sin cotización, %s', (_c, cross) => {
      const junta = () => (cross ? cruzados(last) : both(last))

      it('uno la factura y el otro cambia los artículos: el inventario cuadra y se avisa', async () => {
        const id = await suelta()
        await setSaleInvoice(id, factura('f1'))
        await go(OTRO)
        await cambia(id, 3)
        await junta()
        expect(await vende(id)).toEqual([12000, 'credit', 2, 18])
        expect([...aviso(A), ...aviso(OTRO)]).toContainEqual(['una venta o gasto', expect.any(Boolean)])
        await quieto()
      })

      it('uno la pasa a contado y el otro cambia los artículos', async () => {
        const id = await suelta()
        await cambia(id, 2, false)
        await go(OTRO)
        await cambia(id, 3)
        await junta()
        expect(await vende(id)).toEqual([12000, 'paid', 2, 18])
        expect([...aviso(A), ...aviso(OTRO)]).toContainEqual(['una venta o gasto', expect.any(Boolean)])
        await quieto()
      })

      it('los dos cambian los artículos', async () => {
        const id = await suelta()
        await cambia(id, 4)
        await go(OTRO)
        await cambia(id, 3)
        await junta()
        const [cents, , qty, stock] = await vende(id)
        expect(cents).toBe(10000 + (qty as number) * 1000)
        expect(stock).toBe(20 - (qty as number))
        expect([...aviso(A), ...aviso(OTRO)]).toContainEqual(['una venta o gasto', expect.any(Boolean)])
        await quieto()
      })

      it('uno la borra y el otro cambia los artículos: regresa todo al inventario', async () => {
        const id = await suelta()
        await voidTransaction(id)
        await go(OTRO)
        await cambia(id, 3)
        await junta()
        for (const n of [A, OTRO]) { await go(n); expect((await db.product.get(P))!.stock).toBe(20) }
        await quieto()
      })
    })

    it('uno borra la venta y el otro le anota un abono: se avisa del dinero suelto y se puede anular', async () => {
      await passToJob(Q)
      await both()
      const id = await saleId()
      await voidTransaction(id)
      await go(OTRO)
      await addPayment(C, 3000, { transactionId: id })
      await cruzados(last)
      for (const n of [A, OTRO]) {
        await go(n)
        expect(await orphanPayments(B)).toEqual([{ contactId: C, name: 'Olga', type: 'sale', cents: 3000 }])
      }
      await voidPayment((await contactPayments(C))[0].batchId)
      expect(await orphanPayments(B)).toEqual([])
    })
  })

  it('una vez al día, volver a revisar no escribe nada', async () => {
    await go(OTRO)
    await updateQuote(Q, input(15000, 5))
    await go(A)
    await passToJob(Q)
    await both()
    for (const n of [A, OTRO]) { await go(n); expect(await settlePairs(B)).toBe(0); expect(await db.outbox.count()).toBe(0) }
  })
})

describe('un solo teléfono', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
    B = (await createBusiness({ name: 'Taller' })).id
    C = (await createContact(B, 'customer', { name: 'Olga' })).id
    P = (await createProduct(B, { name: 'Bisagra', priceCents: 1000, costCents: 500, stock: 20 })).id
    Q = (await createQuote(B, input(10000, 2))).id
  })

  it('recuperar la venta la trae como está hoy la cotización, aunque el total sea el mismo', async () => {
    await passToJob(Q)
    const id = await saleId()
    await voidTransaction(id)
    await updateQuote(Q, { ...input(8000, 4), title: 'Otro' })
    const s = await restoreTransaction(id)
    expect(s.concept).toContain('Otro')
    expect((await getItems(s.id)).find((i) => i.productId === P)!.quantity).toBe(4)
    expect((await db.product.get(P))!.stock).toBe(16)
  })

  it('una venta cambiada a mano en Ventas no se iguala sola', async () => {
    await passToJob(Q)
    await updateSale(await saleId(), { items: [{ name: 'Clóset con luz', quantity: 1, unitPriceCents: 9000 }], contactId: C, credit: true })
    expect(await settlePairs(B)).toBe(0)
    expect((await db.txn.get(await saleId()))!.amountCents).toBe(9000)
    await matchSale(Q)
    expect((await db.txn.get(await saleId()))!).toMatchObject({ amountCents: 12000, contactId: C })
    expect((await db.product.get(P))!.stock).toBe(18)
  })

  it('una obra rechazada no sale en el aviso de «no están en Ventas»', async () => {
    await startJob(Q)
    expect(await jobsWithoutSale(B)).toHaveLength(1)
    await setQuoteStatus(Q, 'rejected')
    expect(await jobsWithoutSale(B)).toHaveLength(0)
  })

  it('igualar no deja la venta por debajo de lo que ya abonaron', async () => {
    await passToJob(Q)
    await addPayment(C, 11000, { transactionId: await saleId() })
    await db.quote.update(Q, { totalCents: 5000, subtotalCents: 5000 })
    await db.quoteItem.where('quoteId').equals(Q).delete()
    await db.quoteItem.add({ id: crypto.randomUUID(), quoteId: Q, name: 'Clóset', unit: 'pza', quantity: 1, unitPriceCents: 5000, position: 0 })
    await expect(matchSale(Q)).rejects.toThrow()
    expect((await db.txn.get(await saleId()))!.amountCents).toBe(12000)
  })

  it('lo pagado de más en una venta no se resta de lo que debe en otra', async () => {
    const cocina = await createSale(B, { amountCents: 9000, contactId: C, credit: true })
    await createSale(B, { amountCents: 5000, contactId: C, credit: true })
    await addPayment(C, 9000, { transactionId: cocina.id })
    const p = (await contactPayments(C))[0]
    await db.payment.add({ ...p, id: crypto.randomUUID(), batchId: crypto.randomUUID() })
    expect(await contactBalance(C)).toBe(5000)
    expect((await contactDebts(C)).map((i) => i.remainingCents).sort()).toEqual([-9000, 5000])
    await addPayment(C, 5000)
    expect(await contactBalance(C)).toBe(0)
  })

  it('una venta de contado con un abono no se borra hasta quitarlo', async () => {
    const s = await createSale(B, { amountCents: 5000, contactId: C, credit: true })
    await addPayment(C, 2000, { transactionId: s.id })
    await db.txn.update(s.id, { status: 'paid' })
    await expect(voidTransaction(s.id)).rejects.toThrow('primero quita el abono repetido')
    expect(await contactPayments(C)).toHaveLength(1)
    await dropRepeatedPayments(s.id)
    await voidTransaction(s.id)
    expect((await balanceForRange(B)).incomeCents).toBe(0)
  })

  it('quitar solo la obra deja su venta por cobrar', async () => {
    await passToJob(Q)
    await removeJob(Q)
    expect((await debtSummary(B, 'receivable', '2026-12-23')).totalCents).toBe(12000)
  })
})
