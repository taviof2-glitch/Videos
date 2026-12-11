import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { db } from './db'
import { addMove, businessSplit, defaultCfg, listMoves, owed, pocket, quoteLaborShare, removeMove, syncOwnerPay, type PMove } from './personal'
import { saveDoc } from './docs'
import { convertQuote, createQuote } from './quotes'
import { balanceForRange } from './balance'
import { createExpense, createSale } from './transactions'
import { addPayment } from './debts'

beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())) })
const cfg = { ...defaultCfg('2026-12-01'), desde: '2026-01-01' }

describe('mi dinero', () => {
  it('saca tu sueldo de cada cobro: mano de obra del cotizador o porcentaje', async () => {
    const biz = await createBusiness({ name: 'House Lite' })
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
    const q = await createQuote(biz.id, { title: 'Closet', contactId: ana.id, validUntil: '2026-12-30', items: [{ name: 'Closet', quantity: 1, unitPriceCents: 1800000 }], quoter: { type: 'closet', q: 3, suave: true, pint: false, cub: false, km: 0, xmat: 0, xhrs: 0, desc: '', delivery: '', iva: false, costCents: 900000 } })
    const share = quoteLaborShare(biz, q)!
    expect(share).toBeGreaterThan(0.05)
    expect(share).toBeLessThan(0.9)
    const { sale } = await convertQuote(q.id)
    // La obra se cobra en un abono (o ya venía pagada).
    if (sale.status !== 'paid') await addPayment(ana.id, sale.amountCents)
    await createSale(biz.id, { amountCents: 100000, concept: 'Reparación', paymentMethod: 'cash' })
    await createExpense(biz.id, { amountCents: 50000, concept: 'Gasolina', paymentMethod: 'cash' } as never)
    const s = await businessSplit(biz, cfg, {})
    const bal = await balanceForRange(biz.id, {})
    expect(s.cobradoCents).toBe(bal.incomeCents)
    expect(s.gastosCents).toBe(bal.expenseCents)
    const fromQuote = s.rows.find((r) => r.from === 'cotizador')!
    expect(fromQuote.sueldoCents).toBe(Math.round(fromQuote.cobroCents * share))
    expect(s.rows.find((r) => r.label === 'Reparación')).toMatchObject({ sueldoCents: 30000, from: 'porcentaje' })
    expect(s.negocioCents).toBe(s.cobradoCents - s.gastosCents - s.sueldoCents)
    // Todo a porcentaje fijo.
    const fijo = await businessSplit(biz, { ...cfg, mode: 'fijo', pct: 40 }, {})
    expect(fijo.sueldoCents).toBe(fijo.rows.reduce((t, r) => t + Math.round(r.cobroCents * 0.4), 0))
  })

  it('tu bolsa va aparte y no toca el balance del negocio', async () => {
    const biz = await createBusiness({ name: 'House Lite' })
    await createSale(biz.id, { amountCents: 200000, concept: 'Mesa', paymentMethod: 'cash' })
    const before = await balanceForRange(biz.id, {})
    await addMove(biz.id, { kind: 'retiro', amountCents: 50000, concept: 'Mi sueldo', category: 'Sueldo', date: '2026-12-01' })
    await addMove(biz.id, { kind: 'gasto', amountCents: 12000, concept: 'Súper', category: 'Comida', date: '2026-12-02' })
    await addMove(biz.id, { kind: 'gasto', amountCents: 3000, concept: 'Gas', category: 'Casa', date: '2026-12-03' })
    await addMove(biz.id, { kind: 'ingreso', amountCents: 10000, concept: 'Regalo', category: 'Ingreso', date: '2026-11-20' })
    // Lo que te pagaste sale del negocio como gasto de nómina; tus gastos personales no.
    const after = await balanceForRange(biz.id, {})
    expect(after.expenseCents - before.expenseCents).toBe(50000)
    expect(after.incomeCents).toBe(before.incomeCents)
    const split = await businessSplit(biz, cfg, {})
    expect(split.pagadoCents).toBe(50000)
    expect(split.gastosCents).toBe(before.expenseCents)
    const moves: PMove[] = await listMoves(biz.id)
    const retiro = moves.find((m) => m.kind === 'retiro')!
    expect((await db.txn.get(retiro.expenseId!))).toMatchObject({ type: 'expense', ownerPay: true, amountCents: 50000 })
    const p = pocket(moves, '2026-12-01', '2026-12-31')
    expect(p).toMatchObject({ retirosCents: 50000, ingresosCents: 0, gastosCents: 15000, quedaCents: 35000 })
    expect(p.byCat[0]).toEqual({ cat: 'Comida', cents: 12000 })
    expect(owed(60000, moves, '2026-12-01')).toBe(10000)
    expect(owed(60000, moves, '2026-12-02')).toBe(60000)
    await expect(addMove(biz.id, { kind: 'gasto', amountCents: 0, concept: '', category: 'Otro', date: '2026-12-01' })).rejects.toThrow()
    // Al borrar el pago, se borra también su gasto de nómina.
    await removeMove(retiro)
    expect((await balanceForRange(biz.id, {})).expenseCents).toBe(before.expenseCents)
  })

  it('a los pagos viejos sin nómina se les anota una sola vez', async () => {
    const biz = await createBusiness({ name: 'House Lite' })
    await saveDoc(biz.id, 'pmove', { id: 'viejo', kind: 'retiro', amountCents: 20000, concept: 'Mi sueldo', category: 'Sueldo', date: '2026-11-30' })
    expect(await syncOwnerPay(biz.id)).toBe(1)
    expect(await syncOwnerPay(biz.id)).toBe(0)
    expect((await balanceForRange(biz.id, {})).expenseCents).toBe(20000)
  })
})
