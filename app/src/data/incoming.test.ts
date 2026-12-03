import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { db } from './db'
import { groupIncoming, loadIncoming, setPayDate, type IncomingItem } from './incoming'
import { startJob, updateJob } from './jobs'
import type { Business, Transaction } from './types'

const T = '2026-12-03'
const it_ = (id: string, cents: number, date: string): IncomingItem => ({ id, kind: 'fiado', title: id, cents, date, why: date ? 'limite' : '' })

describe('acomodo por semana', () => {
  it('separa lo atrasado, cada semana, más adelante y sin fecha', () => {
    const r = groupIncoming([it_('viejo', 100, '2026-11-20'), it_('hoy', 200, T), it_('sem2', 300, '2026-12-11'), it_('lejos', 400, '2027-02-01'), it_('nada', 500, ''), it_('cero', 0, T)], T)
    const g = Object.fromEntries(r.groups.map((x) => [x.key, x.items.map((i) => i.id)]))
    expect(g).toEqual({ tarde: ['viejo'], s0: ['hoy'], s1: ['sem2'], s2: [], s3: [], despues: ['lejos'], sinfecha: ['nada'] })
    expect(r.totalCents).toBe(1500)
    expect(r.lateCents).toBe(100)
    expect(r.next4Cents).toBe(500)
    expect(r.undatedCents).toBe(500)
  })
})

describe('lo que te deben', () => {
  let biz: Business
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
    biz = await createBusiness({ name: 'House Lite' })
  })
  const sale = async (id: string, extra: Partial<Transaction> = {}) => {
    const d = new Date().toISOString()
    await db.txn.put({ id, businessId: biz.id, type: 'sale', amountCents: 500000, concept: `Closet ${id}`, date: d, paymentMethod: 'cash', status: 'credit', createdAt: d, updatedAt: d, ...extra } as Transaction)
  }

  it('fiados con su fecha límite y obras con su entrega o el día acordado', async () => {
    await sale('f', { dueDate: '2026-12-05' })
    await sale('o')
    await startJob('o', { deliveryDate: '2026-12-15' })
    let r = await loadIncoming(biz.id, T)
    expect(r.totalCents).toBe(1000000)
    expect(r.groups.find((g) => g.key === 's0')!.items.map((i) => i.id)).toEqual(['f'])
    expect(r.groups.find((g) => g.key === 's1')!.items[0]).toMatchObject({ id: 'o', kind: 'obra', why: 'entrega' })

    await setPayDate({ id: 'o', kind: 'obra' }, '2026-12-04')
    r = await loadIncoming(biz.id, T)
    expect(r.groups.find((g) => g.key === 's0')!.items.map((i) => i.id).sort()).toEqual(['f', 'o'])
    await setPayDate({ id: 'f', kind: 'fiado' }, '')
    r = await loadIncoming(biz.id, T)
    expect(r.undatedCents).toBe(500000)
    expect((await db.txn.get('f'))!.dueDate).toBeUndefined()
  })

  it('las obras liquidadas o marcadas como pagadas no salen', async () => {
    await sale('o')
    await startJob('o')
    await updateJob('o', { payDate: '2026-12-04' })
    const j = (await db.txn.get('o'))!
    await db.txn.put({ ...j, job: { ...j.job!, paid: true } })
    expect((await loadIncoming(biz.id, T)).totalCents).toBe(0)
  })
})
