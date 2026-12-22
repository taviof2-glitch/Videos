// Borrar un movimiento no debe dejar nada colgando: la cotización de la que salió, la obra, los gastos de esa obra,
// la factura y los pagos de nómina.
import { beforeEach, describe, expect, it } from 'vitest'
import { listShifts, payWorkerWeek, saveShift, saveWorker, undoWorkerPay, weekPayments, weekRows, listWorkers } from './attendance'
import { balanceForRange } from './balance'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { db } from './db'
import { listPayments } from './debts'
import { quoteSaleConcept } from './folio'
import { listJobs, setJobPaid, startJob } from './jobs'
import { formatMoneyShort } from './money'
import { payKey, payWeek, undoPayWeek } from './payroll'
import { addMove, listMoves, removeMove } from './personal'
import { convertQuote, createQuote, getQuote, reopenQuote, saleGone } from './quotes'
import { settleJob } from './settle'
import { createProduct } from './products'
import { createExpense, createSale, getItems, getTransaction, listTransactions, quoteOfSale, restoreTransaction, updateSale, voidTransaction } from './transactions'

const B = 'negocio-1'
beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())) })

const cliente = () => createContact(B, 'customer', { name: 'Olga', phone: '33 1234 5678' })
async function cotizacion() {
  const c = await cliente()
  const q = await createQuote(B, { title: 'Clóset de 2 m', contactId: c.id, validUntil: '2027-01-31', items: [{ name: 'Clóset', quantity: 1, unitPriceCents: 2000000 }] })
  return { c, q }
}

describe('borrar la venta de una cotización', () => {
  it('regresa la cotización a aceptada y se puede volver a convertir, con un solo ingreso', async () => {
    const { q } = await cotizacion()
    const { sale } = await convertQuote(q.id)
    expect((await quoteOfSale(sale))?.id).toBe(q.id)
    await voidTransaction(sale.id)
    const back = await getQuote(q.id)
    expect(back).toMatchObject({ status: 'accepted' })
    expect(back?.transactionId).toBeUndefined()
    const again = await convertQuote(q.id)
    expect(again.quote).toMatchObject({ status: 'converted', transactionId: again.sale.id })
    expect((await balanceForRange(B, {})).incomeCents).toBe(2000000)
    expect(await listTransactions(B, { type: 'sale' })).toHaveLength(1)
  })

  it('la obra de la cotización se queda, sin la marca de cobrada, y se vuelve a cobrar de verdad', async () => {
    const { q } = await cotizacion()
    await startJob(q.id)
    const { sale } = await convertQuote(q.id)
    await setJobPaid(q.id, true)
    await voidTransaction(sale.id)
    const [job] = await listJobs(B)
    expect(job.job.paid).toBeUndefined()
    expect(job.balanceCents).toBe(2000000)
    expect(await settleJob(B, q.id)).toMatchObject({ cents: 2000000, how: 'venta' })
    expect((await balanceForRange(B, {})).incomeCents).toBe(2000000)
  })

  it('una «convertida» que ya había quedado sin venta se puede cobrar, convertir o reabrir', async () => {
    const { q } = await cotizacion()
    await startJob(q.id)
    const { sale } = await convertQuote(q.id)
    // Así quedaban los datos antes del arreglo: la venta borrada y la cotización sin enterarse.
    await db.txn.update(sale.id, { deletedAt: new Date().toISOString() })
    expect(await saleGone((await getQuote(q.id))!)).toBe(true)
    expect(await settleJob(B, q.id)).toMatchObject({ cents: 2000000, how: 'venta' })
    expect((await balanceForRange(B, {})).incomeCents).toBe(2000000)

    const otra = await cotizacion()
    const r = await convertQuote(otra.q.id)
    await expect(reopenQuote(otra.q.id)).rejects.toThrow('sigue viva')
    await db.txn.update(r.sale.id, { deletedAt: new Date().toISOString() })
    await reopenQuote(otra.q.id)
    expect(await getQuote(otra.q.id)).toMatchObject({ status: 'accepted' })
  })
})

describe('borrar una venta que es obra', () => {
  it('suelta los gastos que eran de esa obra', async () => {
    const c = await cliente()
    const sale = await createSale(B, { amountCents: 800000, concept: 'Cocina', contactId: c.id, credit: true })
    await startJob(sale.id)
    const bisagras = await createExpense(B, { amountCents: 35000, concept: 'Bisagras', jobId: sale.id })
    const otro = await createExpense(B, { amountCents: 1000, concept: 'Pijas', jobId: 'otra-obra' })
    await voidTransaction(sale.id)
    expect(await listJobs(B)).toHaveLength(0)
    expect((await getTransaction(bisagras.id))?.jobId).toBeUndefined()
    expect((await getTransaction(otro.id))?.jobId).toBe('otra-obra')
  })
})

describe('anticipo con fecha atrasada', () => {
  it('al convertir una cotización, el anticipo queda en el día de la venta', async () => {
    const { q } = await cotizacion()
    const date = '2026-12-01T18:00:00.000Z'
    await convertQuote(q.id, { credit: true, advanceCents: 500000, date })
    const [abono] = await listPayments(B)
    expect(abono.date).toBe(date)
  })
})

describe('venta con factura', () => {
  const factura = { id: 'f1', uuid: 'u', series: 'A', folio: '1', at: '2026-12-01T00:00:00.000Z' }
  it('no se borra ni se edita mientras la factura esté viva', async () => {
    const sale = await createSale(B, { amountCents: 100000, concept: 'Mesa' })
    await db.txn.update(sale.id, { invoice: factura })
    await expect(voidTransaction(sale.id)).rejects.toThrow('tiene factura')
    await expect(updateSale(sale.id, { amountCents: 50000, concept: 'Mesa' })).rejects.toThrow('tiene factura')
    expect((await getTransaction(sale.id))?.amountCents).toBe(100000)
  })
  it('cancelada o de prueba sí se puede', async () => {
    const a = await createSale(B, { amountCents: 100000, concept: 'Mesa' })
    await db.txn.update(a.id, { invoice: { ...factura, canceled: true } })
    await updateSale(a.id, { amountCents: 90000, concept: 'Mesa' })
    await voidTransaction(a.id)
    const b = await createSale(B, { amountCents: 100000, concept: 'Silla' })
    await db.txn.update(b.id, { invoice: { ...factura, test: true } })
    await voidTransaction(b.id)
    expect(await listTransactions(B, { type: 'sale' })).toHaveLength(0)
  })
})

describe('pagos de nómina', () => {
  it('raya: el gasto no se borra suelto; deshacer el pago lo borra y la semana se puede pagar otra vez', async () => {
    const b = await createBusiness({ name: 'Taller' })
    const gasto = await payWeek(b.id, { who: 'Luis', hours: 10 }, '2026-12-14', 50000)
    await expect(payWeek(b.id, { who: 'Luis', hours: 10 }, '2026-12-14', 50000)).rejects.toThrow('ya está pagada')
    await expect(voidTransaction(gasto.id)).rejects.toThrow('Empleados')
    await undoPayWeek(b.id, 'Luis', '2026-12-14')
    expect((await db.business.get(b.id))?.payPaid).not.toContain(payKey('Luis', '2026-12-14'))
    expect((await balanceForRange(b.id, {})).expenseCents).toBe(0)
    await payWeek(b.id, { who: 'Luis', hours: 10 }, '2026-12-14', 50000)
    expect((await balanceForRange(b.id, {})).expenseCents).toBe(50000)
  })

  it('raya: dos toques seguidos anotan un solo gasto', async () => {
    const b = await createBusiness({ name: 'Taller' })
    const pay = () => payWeek(b.id, { who: 'Luis', hours: 10 }, '2026-12-14', 50000)
    const r = await Promise.allSettled([pay(), pay()])
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1)
    expect(await listTransactions(b.id, { type: 'expense' })).toHaveLength(1)
  })

  it('raya pagada antes de que el gasto guardara su semana: también se deshace', async () => {
    const b = await createBusiness({ name: 'Taller' })
    const gasto = await payWeek(b.id, { who: 'Luis', hours: 10 }, '2026-12-14', 50000)
    await db.txn.update(gasto.id, { payroll: undefined })
    await undoPayWeek(b.id, 'Luis', '2026-12-14')
    expect((await balanceForRange(b.id, {})).expenseCents).toBe(0)
  })

  it('horas: deshacer el pago suelta los turnos y se pueden pagar otra vez', async () => {
    const b = await createBusiness({ name: 'Taller' })
    const w = await saveWorker(b.id, { name: 'Chuy', rateCents: 5000 })
    await saveShift(b.id, { workerId: w.id, day: '2026-12-14', in: '08:00', out: '16:00' })
    const row = async () => weekRows(await listWorkers(b.id), await listShifts(b.id), '2026-12-14')[0]
    const first = await row()
    const gasto = await payWorkerWeek(b.id, first, '2026-12-14', first.dueCents)
    // La pantalla todavía trae la fila vieja: un segundo toque no vuelve a pagar.
    await expect(payWorkerWeek(b.id, first, '2026-12-14', first.dueCents)).rejects.toThrow('No hay turnos')
    await expect(voidTransaction(gasto.id)).rejects.toThrow('Horas del equipo')
    const paid = await row()
    expect(weekPayments(paid.shifts)).toEqual([gasto.id])
    await undoWorkerPay(b.id, gasto.id)
    const open = await row()
    expect(open.dueCents).toBe(first.dueCents)
    expect(open.shifts[0].paidAt).toBeUndefined()
    expect((await balanceForRange(b.id, {})).expenseCents).toBe(0)
    await payWorkerWeek(b.id, open, '2026-12-14', open.dueCents)
    expect(await listTransactions(b.id, { type: 'expense' })).toHaveLength(1)
  })

  it('mi dinero: el gasto del retiro no se borra suelto; borrar el retiro se lleva su gasto', async () => {
    const b = await createBusiness({ name: 'Taller' })
    const move = await addMove(b.id, { kind: 'retiro', amountCents: 50000, concept: 'Mi sueldo', category: 'Sueldo', date: '2026-12-10' })
    await expect(voidTransaction(move.expenseId!)).rejects.toThrow('Mi dinero')
    expect(await listMoves(b.id)).toHaveLength(1)
    await removeMove(move)
    expect(await listMoves(b.id)).toHaveLength(0)
    expect((await balanceForRange(b.id, {})).expenseCents).toBe(0)
  })

  it('mi dinero: si el gasto de nómina no se puede anotar, tampoco queda el retiro', async () => {
    const b = await createBusiness({ name: 'Taller' })
    await expect(addMove(b.id, { kind: 'retiro', amountCents: 50000, concept: 'Mi sueldo', category: 'Sueldo', date: 'no-es-fecha' })).rejects.toThrow()
    expect(await listMoves(b.id)).toHaveLength(0)
    expect(await listTransactions(b.id, { type: 'expense' })).toHaveLength(0)
  })
})

describe('cómo se muestra', () => {
  it('separa el folio y el mueble del concepto de una venta de cotización', () => {
    expect(quoteSaleConcept('Cotización #12 · Clóset de 2 m')).toEqual({ folio: '#12', title: 'Clóset de 2 m' })
    expect(quoteSaleConcept('Cotización P-3F9A2C')).toEqual({ folio: 'P-3F9A2C', title: '' })
    expect(quoteSaleConcept('Cotización de cocina')).toBeUndefined()
  })
  it('desde $100,000 las tarjetas van sin centavos', () => {
    expect(formatMoneyShort(9999999)).toBe('$99,999.99')
    expect(formatMoneyShort(13150050)).toBe('$131,501')
    expect(formatMoneyShort(-10425075)).toBe('-$104,251')
  })
})

describe('recuperar un movimiento borrado', () => {
  it('una venta con productos vuelve como copia, descuenta otra vez el inventario y no se recupera dos veces', async () => {
    const p = await createProduct(B, { name: 'Bisagra', priceCents: 5000, costCents: 2000, stock: 10 })
    const sale = await createSale(B, { items: [{ productId: p.id, quantity: 3, unitPriceCents: 5000 }], paymentMethod: 'transfer', date: '2026-12-01T18:00:00.000Z' })
    await voidTransaction(sale.id)
    expect((await db.product.get(p.id))?.stock).toBe(10)
    const back = await restoreTransaction(sale.id)
    expect(back).toMatchObject({ amountCents: 15000, paymentMethod: 'transfer', date: sale.date, restoredFrom: sale.id })
    expect(back.id).not.toBe(sale.id)
    expect((await db.product.get(p.id))?.stock).toBe(7)
    expect((await getItems(back.id)).map((i) => [i.productId, i.quantity, i.unitCostCents])).toEqual([[p.id, 3, 2000]])
    expect((await listTransactions(B)).map((t) => t.id)).toEqual([back.id])
    await expect(restoreTransaction(sale.id)).rejects.toThrow(/ya se recuperó/)
    await expect(restoreTransaction(back.id)).rejects.toThrow(/no está borrado/)
  })

  it('la venta de una cotización vuelve a quedar ligada a ella', async () => {
    const { q } = await cotizacion()
    const { sale } = await convertQuote(q.id)
    await voidTransaction(sale.id)
    const back = await restoreTransaction(sale.id)
    expect(await getQuote(q.id)).toMatchObject({ status: 'converted', transactionId: back.id })
    expect((await quoteOfSale(back))?.id).toBe(q.id)
    expect((await balanceForRange(B, {})).incomeCents).toBe(2000000)
  })

  it('una venta que era obra regresa con su obra y sus gastos', async () => {
    const sale = await createSale(B, { amountCents: 800000, concept: 'Cocina' })
    await startJob(sale.id)
    const gasto = await createExpense(B, { amountCents: 120000, concept: 'Melamina', jobId: sale.id })
    await voidTransaction(sale.id)
    expect((await getTransaction(gasto.id))?.jobId).toBeUndefined()
    const back = await restoreTransaction(sale.id)
    expect(back.job).toBeTruthy()
    expect((await getTransaction(gasto.id))?.jobId).toBe(back.id)
    expect((await listJobs(B)).map((j) => j.id)).toEqual([back.id])
  })

  it('un gasto fiado vuelve fiado, y la nómina no se recupera desde aquí', async () => {
    const prov = await createContact(B, 'supplier', { name: 'Maderas', phone: '' })
    const g = await createExpense(B, { amountCents: 90000, concept: 'Tablero', credit: true, contactId: prov.id, dueDate: '2027-01-15' })
    await voidTransaction(g.id)
    expect(await restoreTransaction(g.id)).toMatchObject({ type: 'expense', status: 'credit', dueDate: '2027-01-15', contactId: prov.id, amountCents: 90000 })
    const m = await addMove(B, { kind: 'retiro', amountCents: 50000, concept: 'Mi sueldo', category: 'Sueldo', date: '2026-12-05', method: 'transfer' })
    expect((await getTransaction(m.expenseId!))?.paymentMethod).toBe('transfer')
    await removeMove(m)
    await expect(restoreTransaction(m.expenseId!)).rejects.toThrow(/nómina/)
  })
})
