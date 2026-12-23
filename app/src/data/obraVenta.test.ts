// Pasar una cotización a obra deja su venta por cobrar, venga de donde venga, y esa venta sigue a la cotización mientras
// nadie haya pagado nada.
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { acceptQuote, dismissJobSales, jobsWithoutSale, passToJob, registerJobSale, removeJobAndSale } from './accept'
import { prepareAction } from './actions'
import { balanceForRange } from './balance'
import { createBusiness } from './business'
import { addChange, applyChanges, setChangeStatus } from './changes'
import { createContact } from './contacts'
import { db } from './db'
import { addPayment, contactBalance, voidPayment } from './debts'
import { awaitingAdvance, incomingItems, recordIncomingPayment } from './incoming'
import { findJob, keepSale, listJobs, pendingJobs, removeJob, setJobPaid, setJobStage, startJob } from './jobs'
import { houseTemplate, saveHouseQuote } from './house'
import { createProduct, deleteProduct } from './products'
import { chooseOption, optionsToApply, saveOptions } from './quoteOptions'
import { convertQuote, createQuote, editableSales, getQuote, getQuoteItems, openQuotes, quoteLock, setQuoteStatus, updateQuote, type QuoteInput } from './quotes'
import { DEFAULT_SIMPLE, saveQuoterQuote, type QuoterForm } from './quoter'
import { settleJob } from './settle'
import { getItems, listTransactions, restoreTransaction, updateSale, voidTransaction } from './transactions'
import type { Business } from './types'

let biz: Business
let contactId: string
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'Taller' })
  contactId = (await createContact(biz.id, 'customer', { name: 'Olga' })).id
})

const base = (extra: Partial<QuoteInput> = {}): QuoteInput => ({ title: 'Clóset', contactId, validUntil: '2027-01-31', items: [{ name: 'Clóset', quantity: 1, unitPriceCents: 1000000 }], ...extra })
const cotiza = (extra: Partial<QuoteInput> = {}) => createQuote(biz.id, base(extra))
const ventas = () => listTransactions(biz.id, { type: 'sale' })
const hoy = '2026-12-23'

describe('todas las entradas anotan la venta por cobrar', () => {
  it('pasar a obra: venta fiada por el total, sin abonos, ligada, y la obra en la cotización', async () => {
    const q = await cotiza({ taxRate: 16, payBy: '2027-02-01' })
    const r = await passToJob(q.id, { deliveryDate: '2027-01-20' })
    expect(r.jobId).toBe(q.id)
    const [v, ...mas] = await ventas()
    expect(mas).toHaveLength(0)
    expect(v).toMatchObject({ id: r.sale!.id, status: 'credit', amountCents: 1160000, contactId, concept: 'Cotización #1 · Clóset', dueDate: '2027-02-01' })
    expect(await getQuote(q.id)).toMatchObject({ status: 'converted', transactionId: v.id, job: { stage: 'anticipo', deliveryDate: '2027-01-20' } })
    expect(await db.payment.count()).toBe(0)
    // Se debe una sola vez, en la obra y en Deudas, y no cuenta como cobrado.
    expect(await contactBalance(contactId)).toBe(1160000)
    expect((await listJobs(biz.id)).map((j) => j.balanceCents)).toEqual([1160000])
    expect((await incomingItems(biz.id, hoy)).map((i) => [i.kind, i.cents, i.saleId])).toEqual([['obra', 1160000, v.id]])
    expect((await balanceForRange(biz.id, {})).incomeCents).toBe(0)
    expect(await pendingJobs(biz.id)).toHaveLength(0)
  })

  it('el asistente', async () => {
    const q = await cotiza()
    await (await prepareAction(biz, { type: 'estado_cotizacion', numero: q.number, estado: 'obra' })).run()
    expect(await ventas()).toMatchObject([{ status: 'credit', amountCents: 1000000 }])
  })

  // Las pantallas no se montan aquí (van en e2e-flows): se revisa que ninguna se brinque la función que anota la venta.
  it.each(['src/ui/AcceptPanel.tsx', 'src/pages/QuoteDetail.tsx', 'src/pages/Quotes.tsx', 'src/pages/Jobs.tsx', 'src/pages/Receipt.tsx', 'src/data/actions.ts'])('%s usa la función que anota la venta', (file) => {
    const code = readFileSync(file, 'utf8')
    expect(code).toContain('passToJob(')
    expect(code).not.toMatch(/\bstartJob\(/)
  })

  it('dos toques no hacen dos ventas ni dos obras', async () => {
    const q = await cotiza()
    const r = await Promise.allSettled([passToJob(q.id), passToJob(q.id)])
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1)
    await expect(passToJob(q.id)).rejects.toThrow('ya es una obra')
    expect(await ventas()).toHaveLength(1)
  })

  it('si ya tenía venta viva no crea otra; si se había borrado, sí', async () => {
    const q = await cotiza()
    const { sale } = await convertQuote(q.id, { credit: true })
    expect((await passToJob(q.id)).sale).toBeUndefined()
    expect((await ventas()).map((v) => v.id)).toEqual([sale.id])
    const otra = await cotiza()
    const r = await convertQuote(otra.id)
    // «Convertida» que se quedó sin venta (así las dejaba una versión anterior).
    await db.txn.update(r.sale.id, { deletedAt: new Date().toISOString() })
    await passToJob(otra.id)
    expect((await ventas()).filter((v) => v.concept.startsWith('Cotización #2'))).toMatchObject([{ status: 'credit' }])
  })

  it('la venta (no la cotización) también pasa a obra, sin otra venta', async () => {
    const q = await cotiza()
    const { sale } = await convertQuote(q.id, { credit: true })
    expect(await passToJob(sale.id)).toEqual({ jobId: q.id })
    expect(await ventas()).toHaveLength(1)
  })

  it('una rechazada se reabre', async () => {
    const q = await cotiza()
    await setQuoteStatus(q.id, 'rejected')
    await passToJob(q.id)
    expect(await getQuote(q.id)).toMatchObject({ status: 'converted', acceptedAt: expect.any(String) })
    expect(await ventas()).toHaveLength(1)
  })

  it('todo o nada: si la venta falla no queda ni obra ni cambio de estado', async () => {
    const q = await cotiza()
    await db.quote.update(q.id, { totalCents: 999 }) // no cuadra con sus artículos
    await expect(passToJob(q.id)).rejects.toThrow('no coincide')
    await expect(acceptQuote(q.id, { paidCents: 500, method: 'cash' })).rejects.toThrow('no coincide')
    const back = await getQuote(q.id)
    expect(back?.status).toBe('pending')
    expect(back?.job).toBeUndefined()
    expect(await ventas()).toHaveLength(0)
  })

  it('descuenta existencias igual que con anticipo; un producto ya borrado pasa como renglón a mano', async () => {
    const silla = await createProduct(biz.id, { name: 'Silla', priceCents: 50000, costCents: 20000, stock: 5 })
    const viejo = await createProduct(biz.id, { name: 'Banco', priceCents: 30000, stock: 5 })
    const q = await cotiza({ items: [{ productId: silla.id, quantity: 2, unitPriceCents: 50000 }, { productId: viejo.id, quantity: 1, unitPriceCents: 30000 }] })
    await deleteProduct(viejo.id)
    const { sale } = await passToJob(q.id)
    expect((await db.product.get(silla.id))?.stock).toBe(3)
    expect(sale?.amountCents).toBe(130000)
    expect((await getItems(sale!.id)).map((i) => [i.name, i.productId])).toEqual([['Silla', silla.id], ['Banco', undefined]])
  })
})

describe('el anticipo que llega después', () => {
  it('es un abono a esa venta, desde la obra, Deudas o «Ya me pagó»', async () => {
    const q = await cotiza()
    const { sale } = await passToJob(q.id)
    await addPayment(contactId, 400000, { transactionId: sale!.id })
    const [i] = await incomingItems(biz.id, hoy)
    await recordIncomingPayment(biz.id, i, 100000)
    expect((await listJobs(biz.id))[0].balanceCents).toBe(500000)
    expect((await balanceForRange(biz.id, {})).incomeCents).toBe(500000)
    expect(await settleJob(biz.id, q.id)).toMatchObject({ cents: 500000, how: 'abono' })
    expect((await balanceForRange(biz.id, {})).incomeCents).toBe(1000000)
    expect(await ventas()).toHaveLength(1)
  })

  it('sin anticipo a los 3 días se sigue avisando; con abono, ya no', async () => {
    const q = await cotiza()
    const { sale } = await passToJob(q.id)
    await db.quote.update(q.id, { acceptedAt: '2026-12-01T12:00:00.000Z' })
    const avisa = async () => { const qs = await db.quote.toArray(); return awaitingAdvance(qs, hoy, 'America/Mexico_City', 3, await editableSales(qs)).length }
    expect(await avisa()).toBe(1)
    await addPayment(contactId, 1000, { transactionId: sale!.id })
    expect(await avisa()).toBe(0)
  })
})

describe('editar la cotización de una obra sin abonos', () => {
  it('la venta queda al día: total, artículos, cliente, concepto y existencias, sin otra venta', async () => {
    const silla = await createProduct(biz.id, { name: 'Silla', priceCents: 50000, costCents: 20000, stock: 10 })
    const q = await cotiza({ items: [{ productId: silla.id, quantity: 2, unitPriceCents: 50000 }] })
    const { sale } = await passToJob(q.id)
    const otra = await createContact(biz.id, 'customer', { name: 'Rosa' })
    await updateQuote(q.id, base({ title: 'Comedor', contactId: otra.id, taxRate: 16, items: [{ productId: silla.id, quantity: 6, unitPriceCents: 40000 }, { name: 'Mesa', quantity: 1, unitPriceCents: 300000 }] }))
    const [v, ...mas] = await ventas()
    expect(mas).toHaveLength(0)
    expect(v).toMatchObject({ id: sale!.id, amountCents: 626400, status: 'credit', concept: 'Cotización #1 · Comedor', contactId: otra.id, date: sale!.date })
    expect((await getItems(v.id)).map((i) => [i.name, i.quantity, i.unitCostCents])).toEqual([['Silla', 6, 20000], ['Mesa', 1, 0], ['IVA 16%', 1, 86400]])
    expect((await db.product.get(silla.id))?.stock).toBe(4)
    expect(await db.txnItem.count()).toBe(3)
    expect(await getQuote(q.id)).toMatchObject({ status: 'converted', transactionId: v.id, totalCents: 626400, job: { stage: 'anticipo' } })
    expect((await listJobs(biz.id))[0].balanceCents).toBe(626400)
    expect(await contactBalance(contactId)).toBe(0)
    expect(await contactBalance(otra.id)).toBe(626400)
  })

  it('desde el Cotizador y desde Casa completa', async () => {
    const f = { ...DEFAULT_SIMPLE, type: 'otro', q: 1, km: 5, suave: true, pint: false, cub: false, xmat: 3000, xhrs: 10 } as QuoterForm
    const x = { customer: 'Olga', description: '', delivery: '2 semanas', iva: false, ivaRate: 16, phone: '' }
    const mueble = await saveQuoterQuote(biz, f, x)
    await passToJob(mueble.id)
    const mas = await saveQuoterQuote(biz, { ...f, xmat: 9000 }, { ...x, quoteId: mueble.id })
    expect(mas.totalCents).toBeGreaterThan(mueble.totalCents)

    const lines = houseTemplate()
    lines.find((l) => l.name === 'Mueble de baño')!.manualCents = 450000
    const casa = await saveHouseQuote(biz, { customer: 'Olga', phone: '', lines, iva: true, ivaRate: 16, km: 10 })
    await passToJob(casa.id)
    const menos = await saveHouseQuote(biz, { customer: 'Olga', phone: '', lines: lines.map((l) => (l.type === 'closet' ? { ...l, on: false } : l)), iva: true, ivaRate: 16, km: 10, quoteId: casa.id })
    expect(menos.totalCents).toBeLessThan(casa.totalCents)

    const byId = new Map((await ventas()).map((v) => [v.id, v.amountCents]))
    expect(byId.size).toBe(2)
    for (const q of [mas, menos]) expect(byId.get((await getQuote(q.id))!.transactionId!)).toBe(q.totalCents)
    expect((await listJobs(biz.id)).map((j) => j.balanceCents).sort()).toEqual([mas.totalCents, menos.totalCents].sort())
  })

  it('cambiar solo las notas no toca la venta', async () => {
    const q = await cotiza()
    const { sale } = await passToJob(q.id)
    const antes = [await db.txn.get(sale!.id), await getItems(sale!.id)]
    await updateQuote(q.id, base({ notes: 'Con jaladera negra' }))
    expect([await db.txn.get(sale!.id), await getItems(sale!.id)]).toEqual(antes)
  })

  it('si algo no es válido, no cambia ni la cotización ni la venta', async () => {
    const q = await cotiza()
    await passToJob(q.id)
    await expect(updateQuote(q.id, base({ items: [{ productId: 'no-existe', quantity: 1, unitPriceCents: 1 }] }))).rejects.toThrow('ya no existe')
    expect((await ventas())[0].amountCents).toBe(1000000)
    expect(await getQuoteItems(q.id)).toHaveLength(1)
  })

  it('con abono o factura ya no se edita; al anular el abono, otra vez sí', async () => {
    const q = await cotiza()
    const { sale } = await passToJob(q.id)
    expect(await quoteLock((await getQuote(q.id))!)).toBeUndefined()
    const abono = await addPayment(contactId, 1000, { transactionId: sale!.id })
    await expect(updateQuote(q.id, base())).rejects.toThrow('no se puede editar')
    expect(await openQuotes(biz.id)).toHaveLength(0)
    await voidPayment(abono)
    await updateQuote(q.id, base({ items: [{ name: 'Clóset', quantity: 1, unitPriceCents: 900000 }] }))
    expect((await ventas())[0].amountCents).toBe(900000)
    expect(await openQuotes(biz.id)).toHaveLength(1)
    await db.txn.update(sale!.id, { invoice: { uuid: 'x' } as never })
    await expect(updateQuote(q.id, base())).rejects.toThrow('no se puede editar')
  })

  it('si la venta se cambió aparte, no se pisa: se dice dónde cambiarla', async () => {
    const q = await cotiza()
    const { sale } = await passToJob(q.id)
    await updateSale(sale!.id, { items: [{ name: 'Clóset', quantity: 1, unitPriceCents: 1000000 }, { name: 'Entrepaño extra', quantity: 1, unitPriceCents: 50000 }], concept: sale!.concept, contactId, credit: true })
    await expect(updateQuote(q.id, base())).rejects.toThrow('Ventas')
    expect((await ventas())[0].amountCents).toBe(1050000)
  })

  it('los cambios con costo se suman a la cotización y a la venta; con abonos, aparte', async () => {
    const q = await cotiza()
    const { sale } = await passToJob(q.id)
    const obra = async () => findJob(await listJobs(biz.id), q.id)!
    const cambio = async (t: string) => { await addChange(await obra(), t, 50000); const c = (await obra()).job.changes!.at(-1)!; await setChangeStatus(await obra(), c.id, 'aceptado'); return applyChanges(await obra()) }
    expect(await cambio('Cajón')).toEqual({ applied: 1, manual: false })
    expect((await ventas())[0].amountCents).toBe(1050000)
    expect((await obra()).balanceCents).toBe(1050000)
    await addPayment(contactId, 1000, { transactionId: sale!.id })
    expect(await cambio('Luz')).toEqual({ applied: 1, manual: true })
    expect((await ventas())[0].amountCents).toBe(1050000)
  })

  it('la opción que eligió el cliente se puede poner, y la venta queda en ese precio', async () => {
    const q = await cotiza()
    await saveOptions(q.id, [{ name: 'Básica', priceCents: 1000000, desc: '' }, { name: 'Media', priceCents: 1200000, desc: 'x' }])
    await db.quote.update(q.id, { acceptedOnline: '2026-12-01T00:00:00Z', chosenOption: 1, optionApplied: false })
    await passToJob(q.id)
    const qs = await db.quote.toArray()
    expect(optionsToApply(qs)).toHaveLength(0)
    expect(optionsToApply(qs, await editableSales(qs))).toHaveLength(1)
    await chooseOption(q.id, 1)
    expect((await ventas())[0].amountCents).toBe(1200000)
  })
})

describe('borrar, quitar y recuperar', () => {
  it('borrar la venta deja la cotización aceptada con su obra; recuperarla la vuelve a ligar, al día', async () => {
    const q = await cotiza()
    const { sale } = await passToJob(q.id)
    await voidTransaction(sale!.id)
    expect(await getQuote(q.id)).toMatchObject({ status: 'accepted', job: { stage: 'anticipo' } })
    await updateQuote(q.id, base({ title: 'Clóset grande', items: [{ name: 'Clóset', quantity: 1, unitPriceCents: 1500000 }] }))
    const back = await restoreTransaction(sale!.id)
    expect(await db.txn.get(back.id)).toMatchObject({ amountCents: 1500000, concept: 'Cotización #1 · Clóset grande', status: 'credit' })
    expect(await getQuote(q.id)).toMatchObject({ status: 'converted', transactionId: back.id })
    expect((await listJobs(biz.id))[0].balanceCents).toBe(1500000)
    await updateQuote(q.id, base())
    expect((await ventas()).map((v) => v.amountCents)).toEqual([1000000])
  })

  it('quitar la obra: la venta se puede quedar (y no se repite al regresarla) o irse con ella', async () => {
    const q = await cotiza()
    const { sale } = await passToJob(q.id)
    await removeJob(q.id)
    expect((await ventas()).map((v) => v.id)).toEqual([sale!.id])
    await passToJob(sale!.id)
    expect(await ventas()).toHaveLength(1)
    await removeJobAndSale(q.id)
    expect(await ventas()).toHaveLength(0)
    expect(await getQuote(q.id)).toMatchObject({ status: 'accepted' })
    expect((await getQuote(q.id))?.job).toBeUndefined()
    await passToJob(q.id)
    expect(await ventas()).toHaveLength(1)
  })

  it('con un abono, la venta no se va con la obra', async () => {
    const q = await cotiza()
    const { sale } = await passToJob(q.id)
    await addPayment(contactId, 1000, { transactionId: sale!.id })
    await expect(removeJobAndSale(q.id)).rejects.toThrow('abonos')
    expect((await getQuote(q.id))?.job).toBeTruthy()
  })
})

describe('obras de antes, sin venta', () => {
  it('se listan y se registran con la fecha en que pasaron a obra, una sola vez', async () => {
    const q = await cotiza()
    await startJob(q.id)
    await db.quote.update(q.id, { job: { stage: 'corte', startedAt: '2026-11-05T18:00:00.000Z' } })
    expect((await jobsWithoutSale(biz.id)).map((j) => [j.id, j.totalCents])).toEqual([[q.id, 1000000]])
    expect(await ventas()).toHaveLength(0) // mirar no crea nada
    await Promise.all([registerJobSale(q.id), registerJobSale(q.id)])
    expect(await ventas()).toMatchObject([{ status: 'credit', amountCents: 1000000, date: '2026-11-05T18:00:00.000Z' }])
    expect(await jobsWithoutSale(biz.id)).toHaveLength(0)
    expect((await getQuote(q.id))?.job?.stage).toBe('corte')
  })

  it('no salen las pagadas, las liquidadas, las que tienen venta ni las descartadas', async () => {
    const [a, b, c, d, e] = [await cotiza(), await cotiza(), await cotiza(), await cotiza(), await cotiza()]
    for (const q of [a, b, d, e]) await startJob(q.id)
    await passToJob(c.id)
    await setJobPaid(a.id, true)
    await setJobStage(b.id, 'liquidado')
    expect((await jobsWithoutSale(biz.id)).map((j) => j.id).sort()).toEqual([d.id, e.id].sort())
    await dismissJobSales([d.id, e.id])
    expect(await jobsWithoutSale(biz.id)).toHaveLength(0)
    expect(await ventas()).toHaveLength(1)
  })

  it('una cuya venta aún no llega del otro teléfono no sale', async () => {
    const q = await cotiza()
    await startJob(q.id)
    await db.quote.update(q.id, { status: 'converted', transactionId: crypto.randomUUID() })
    expect(await jobsWithoutSale(biz.id)).toHaveLength(0)
    await registerJobSale(q.id)
    expect(await ventas()).toHaveLength(0)
  })
})

describe('dos teléfonos', () => {
  it('pasar la misma cotización en los dos da la misma venta y los mismos movimientos de inventario', async () => {
    const silla = await createProduct(biz.id, { name: 'Silla', priceCents: 50000, stock: 5 })
    const q = await cotiza({ items: [{ productId: silla.id, quantity: 2, unitPriceCents: 50000 }] })
    const foto = { quote: await db.quote.toArray(), product: await db.product.toArray(), stockMovement: await db.stockMovement.toArray() }
    const ids = async () => [(await ventas()).map((v) => v.id), (await db.stockMovement.toArray()).map((m) => m.id).sort()]
    await passToJob(q.id)
    const uno = await ids()
    // El otro teléfono parte de los mismos datos, sin saber nada.
    await Promise.all([db.txn, db.txnItem, db.stockMovement].map((t) => t.clear()))
    for (const [t, rows] of Object.entries(foto)) await db.table(t).bulkPut(rows)
    await passToJob(q.id)
    expect(await ids()).toEqual(uno)
  })

  it('si una copia atrasada le quitó la venta a la cotización, se vuelve a ligar en vez de repetirla', async () => {
    const q = await cotiza()
    const { sale } = await passToJob(q.id)
    await db.quote.update(q.id, { status: 'accepted', transactionId: undefined })
    await registerJobSale(q.id)
    expect((await ventas()).map((v) => v.id)).toEqual([sale!.id])
    expect(await getQuote(q.id)).toMatchObject({ status: 'converted', transactionId: sale!.id })
  })

  it('una copia atrasada con cambios no le quita la venta (salvo que aquí se haya borrado)', () => {
    const local = { status: 'accepted' as const, notes: 'x' }
    const remote = { status: 'converted' as const, transactionId: 'v1' }
    expect(keepSale(local, remote)).toEqual({ status: 'converted', notes: 'x', transactionId: 'v1' })
    expect(keepSale(local, remote, true)).toBeUndefined()
    expect(keepSale({ status: 'converted' as const, transactionId: 'v2' }, remote)).toBeUndefined()
    expect(keepSale({ ...local, deletedAt: 'x' }, remote)).toBeUndefined()
  })
})

