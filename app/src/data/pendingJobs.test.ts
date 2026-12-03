import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { db } from './db'
import { pendingJobs, setNoJob, startJob } from './jobs'
import type { Business, Transaction } from './types'

let biz: Business
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' })
})

const sale = async (id: string, status: 'paid' | 'credit', date = new Date().toISOString()): Promise<Transaction> => {
  const t = { id, businessId: biz.id, type: 'sale', amountCents: 500000, concept: `Closet ${id}`, date, paymentMethod: 'cash', status, createdAt: date, updatedAt: date } as Transaction
  await db.txn.put(t)
  return t
}

describe('ventas sin pasar a obra', () => {
  it('salen las ventas recientes y dejan de salir al pasarlas a obra o marcar «No es obra»', async () => {
    await sale('a', 'credit'); await sale('b', 'paid'); await sale('c', 'paid')
    expect((await pendingJobs(biz.id)).map((p) => p.id).sort()).toEqual(['a', 'b', 'c'])
    await startJob('a')
    await setNoJob('b', true)
    expect((await pendingJobs(biz.id)).map((p) => p.id)).toEqual(['c'])
    await setNoJob('b', false)
    expect((await pendingJobs(biz.id)).map((p) => p.id).sort()).toEqual(['b', 'c'])
  })
  it('las ventas pagadas de hace más de 6 meses ya no salen', async () => {
    await sale('viejo', 'paid', '2020-01-10T12:00:00.000Z')
    expect(await pendingJobs(biz.id)).toEqual([])
  })
})
