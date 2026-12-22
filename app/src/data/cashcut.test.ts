import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { db } from './db'
import { addPayment } from './debts'
import { cashCut, cashDrawer, closeCut, lastMonthAnchor, listCloses, monthGoal, saveMonthGoal } from './cashcut'
import { createExpense, createSale } from './transactions'

let biz: string
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = (await createBusiness({ name: 'Taller' })).id
})

describe('corte de caja y meta', () => {
  it('suma por forma de pago lo que entró y salió', async () => {
    const when = '2026-11-27T18:00:00.000Z'
    await createSale(biz, { amountCents: 100000, paymentMethod: 'cash', date: when })
    await createSale(biz, { amountCents: 50000, paymentMethod: 'transfer', date: when })
    const c = await createContact(biz, 'customer', { name: 'Ana' })
    await createSale(biz, { amountCents: 400000, credit: true, contactId: c.id, date: when })
    await addPayment(c.id, 150000, { method: 'cash', date: when })
    await createExpense(biz, { amountCents: 30000, paymentMethod: 'cash', date: when })
    const cut = await cashCut(biz, 'day', '2026-11-27', 'America/Mexico_City')
    expect(cut.cashCents).toBe(220000)
    expect(cut.rows.find((r) => r.method === 'transfer')).toMatchObject({ inCents: 50000, outCents: 0 })
    expect(cut).toMatchObject({ inCents: 300000, outCents: 30000, netCents: 270000, salesCount: 2 })
    const g = await monthGoal(biz, 10000000, '2026-11-27', 'America/Mexico_City')
    expect(g).toMatchObject({ soldCents: 550000, pct: 6, daysLeft: 3 })
    expect(lastMonthAnchor('2026-12-01')).toBe('2026-11-01')
  })

  it('cerrar el corte: lo contado pasa al día siguiente junto con el efectivo que se movió', async () => {
    const tz = 'America/Mexico_City'
    await createSale(biz, { amountCents: 100000, paymentMethod: 'cash', date: '2026-11-27T18:00:00.000Z' })
    await createSale(biz, { amountCents: 70000, paymentMethod: 'transfer', date: '2026-11-27T18:00:00.000Z' })
    expect(await cashDrawer(biz, '2026-11-27', tz)).toEqual({ closed: undefined, movedCents: 100000 })
    const c = await closeCut(biz, '2026-11-27', tz, { openCents: 50000, countedCents: 145000 })
    expect(c).toMatchObject({ expectedCents: 150000, diffCents: -5000 })
    // El 28 no se cerró: su efectivo también cuenta para lo que había el 29.
    await createExpense(biz, { amountCents: 20000, paymentMethod: 'cash', date: '2026-11-28T18:00:00.000Z' })
    await createSale(biz, { amountCents: 30000, paymentMethod: 'cash', date: '2026-11-29T18:00:00.000Z' })
    expect(await cashDrawer(biz, '2026-11-29', tz)).toMatchObject({ openCents: 125000, since: '2026-11-27', movedCents: 30000 })
    // Corregir el mismo día no crea otro corte.
    await closeCut(biz, '2026-11-27', tz, { openCents: 50000, countedCents: 150000 })
    expect((await listCloses(biz)).map((x) => [x.day, x.diffCents])).toEqual([['2026-11-27', 0]])
    await expect(closeCut(biz, '2026-11-29', tz, { openCents: 0, countedCents: -1 })).rejects.toThrow()
  })

  it('la meta no se borra con algo que no es un monto', async () => {
    await saveMonthGoal(biz, 8000000)
    await expect(saveMonthGoal(biz, Number.NaN)).rejects.toThrow(/solo el número/)
    await expect(saveMonthGoal(biz, 0)).rejects.toThrow()
    expect((await db.business.get(biz))?.monthGoalCents).toBe(8000000)
    await saveMonthGoal(biz, undefined)
    expect((await db.business.get(biz))?.monthGoalCents).toBeUndefined()
  })
})
