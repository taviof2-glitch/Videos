import { beforeEach, describe, expect, it } from 'vitest'
import { acceptQuote } from './accept'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { db } from './db'
import { contactDebts } from './debts'
import { listJobs, startJob } from './jobs'
import { createQuote, getQuote } from './quotes'

let biz: string
let customer: string
const make = () => createQuote(biz, { contactId: customer, validUntil: '2027-01-31', title: 'Cocina', advanceCents: 500000, items: [{ name: 'Cocina integral', quantity: 1, unitPriceCents: 1000000 }] })
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = (await createBusiness({ name: 'Taller' })).id
  customer = (await createContact(biz, 'customer', { name: 'Luis' })).id
})

describe('me la aceptaron', () => {
  it('con anticipo: venta fiada con su abono y la cotización queda como obra con fecha de entrega', async () => {
    const q = await make()
    const r = await acceptQuote(q.id, { paidCents: 500000, method: 'transfer', deliveryDate: '2027-01-20', dueDate: '2027-01-25' })
    expect(r).toMatchObject({ paidCents: 500000, restCents: 500000 })
    expect(r.sale).toMatchObject({ status: 'credit', amountCents: 1000000, dueDate: '2027-01-25' })
    expect((await contactDebts(customer)).find((d) => d.txn.id === r.sale.id)?.paidCents).toBe(500000)
    expect(await getQuote(q.id)).toMatchObject({ status: 'converted', transactionId: r.sale.id, job: { stage: 'anticipo', deliveryDate: '2027-01-20' } })
    // Es una sola obra (la de la cotización), no una de la cotización y otra de la venta.
    const jobs = await listJobs(biz)
    expect(jobs.map((j) => j.id)).toEqual([q.id])
    expect(jobs[0].balanceCents).toBe(500000)
  })
  it('si pagó todo, la venta queda de contado y sin saldo', async () => {
    const q = await make()
    const r = await acceptQuote(q.id, { paidCents: 1000000, method: 'cash' })
    expect(r.restCents).toBe(0)
    expect(r.sale.status).toBe('paid')
    expect((await listJobs(biz))[0].balanceCents).toBe(0)
  })
  it('si ya era obra, no se duplica: solo se cobra y se cambia la fecha de entrega', async () => {
    const q = await make()
    await startJob(q.id, { deliveryDate: '2027-01-10' })
    await acceptQuote(q.id, { paidCents: 300000, method: 'cash', deliveryDate: '2027-01-15' })
    expect((await getQuote(q.id))!.job).toMatchObject({ deliveryDate: '2027-01-15' })
    expect(await listJobs(biz)).toHaveLength(1)
  })
  it('sin anticipo: pasa a obra sin venta, se debe todo, y el dinero se anota después', async () => {
    const q = await make()
    await startJob(q.id, { deliveryDate: '2027-01-20' })
    const got = await getQuote(q.id)
    expect(got).toMatchObject({ status: 'accepted', job: { deliveryDate: '2027-01-20' } }); expect(got!.transactionId).toBeUndefined()
    expect((await listJobs(biz)).map((j) => j.balanceCents)).toEqual([1000000])
    expect(await acceptQuote(q.id, { paidCents: 200000, method: 'cash' })).toMatchObject({ restCents: 800000 })
    expect((await listJobs(biz)).map((j) => j.balanceCents)).toEqual([800000])
  })
  it('sin dinero o con más que el total no hace nada', async () => {
    const q = await make()
    await expect(acceptQuote(q.id, { paidCents: 0, method: 'cash' })).rejects.toThrow('cuánto dio')
    await expect(acceptQuote(q.id, { paidCents: 1000001, method: 'cash' })).rejects.toThrow('más que el total')
    expect(await getQuote(q.id)).toMatchObject({ status: 'pending' })
    expect((await getQuote(q.id))!.job).toBeUndefined()
  })
})
