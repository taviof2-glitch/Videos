// La misma cotización pasa a obra, se cobra o se cambia en dos teléfonos sin señal: al juntarse, la obra y su venta dicen lo
// mismo en los dos, hay una sola venta, no se pierde dinero y el inventario baja una vez.
import { beforeEach, describe, expect, it } from 'vitest'
import { CHILD_TABLES, tableKind } from '../sync/tables'
import { type Change, type PullRow, syncData, type SyncTransport } from '../sync/engine'
import { acceptQuote, jobsWithoutSale, passToJob, registerJobSale, removeJobAndSale } from './accept'
import { balanceForRange } from './balance'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { db } from './db'
import { addPayment, debtSummary, dropRepeatedPayments } from './debts'
import { listJobs, removeJob, setJobStage, startJob } from './jobs'
import { createProduct } from './products'
import { convertQuote, createQuote, getQuoteItems, quoteLock, setQuoteStatus, updateQuote } from './quotes'
import { chooseOption, saveOptions } from './quoteOptions'
import { matchSale, saleMismatch, settlePairs } from './salePair'
import type { Transaction } from './types'
import { getItems, listTransactions, restoreTransaction, updateSale, voidTransaction } from './transactions'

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
          for (const r of list) if (!same(rows.get(`${c.tbl}:${r.id}`)?.data, r)) set(c.tbl, r, c.parentId)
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
const sync = async (n: number) => { await go(n); await syncData(db, srv, B) }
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

// Con páginas chicas, los renglones llegan aparte de su documento.
describe.each([['de una vez', 500], ['en páginas de 1', 1]])('dos teléfonos, bajando %s', (_n, page) => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
    srv = server(page)
    cur = A
    B = (await createBusiness({ name: 'Taller' })).id
    C = (await createContact(B, 'customer', { name: 'Olga' })).id
    P = (await createProduct(B, { name: 'Bisagra', priceCents: 1000, costCents: 500, stock: 20 })).id
    Q = (await createQuote(B, input(10000, 2))).id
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

  it('quitar solo la obra deja su venta por cobrar', async () => {
    await passToJob(Q)
    await removeJob(Q)
    expect((await debtSummary(B, 'receivable', '2026-12-23')).totalCents).toBe(12000)
  })
})
