import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { createExpense, createSale, listTransactions, voidLinkedTransaction } from './transactions'
import { listTrash, restoreTrash } from './trash'

const B = 'b1'
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString()

describe('papelera', () => {
  beforeEach(async () => { await db.delete(); await db.open() })
  it('muestra lo borrado en 30 días y lo recupera como copia', async () => {
    await db.contact.bulkPut([
      { id: 'c1', businessId: B, type: 'customer', name: 'Ana', phone: '', documentId: '', notes: '', createdAt: iso(40), updatedAt: iso(2), deletedAt: iso(2) },
      { id: 'c2', businessId: B, type: 'customer', name: 'Viejo', phone: '', documentId: '', notes: '', createdAt: iso(90), updatedAt: iso(45), deletedAt: iso(45) },
      { id: 'c3', businessId: B, type: 'customer', name: 'Vivo', phone: '', documentId: '', notes: '', createdAt: iso(9), updatedAt: iso(9) },
    ] as never)
    expect((await listTrash(B)).map((x) => x.title)).toEqual(['Ana'])
    await restoreTrash(B, 'contact', 'c1')
    const live = (await db.contact.toArray()).filter((c) => !c.deletedAt).map((c) => c.name).sort()
    expect(live).toEqual(['Ana', 'Vivo'])
    expect(await listTrash(B)).toEqual([]) // ya recuperado: no se ofrece dos veces
    await expect(restoreTrash(B, 'contact', 'c3')).rejects.toThrow()
  })

  it('una cotización vieja recuperada no se vuelve a borrar sola y pierde sus enlaces', async () => {
    const { purgeStaleQuotes } = await import('./quotes')
    const { dayKey } = await import('./dates')
    const tz = 'America/Mexico_City'
    await db.business.put({ id: B, name: 'Taller', timezone: tz, currency: 'MXN', createdAt: iso(200), updatedAt: iso(200) } as never)
    await db.quote.put({ id: 'q1', businessId: B, number: 7, contactId: '', status: 'pending', title: 'Clóset', subtotalCents: 500000, discountCents: 0, taxRate: 0, taxCents: 0, totalCents: 500000, validUntil: '', notes: '', shareToken: 'abc', createdAt: iso(60), updatedAt: iso(60) } as never)
    const today = dayKey(Date.now(), tz)
    expect(await purgeStaleQuotes(B, today, tz)).toBe(1)
    await restoreTrash(B, 'quote', 'q1')
    expect(await purgeStaleQuotes(B, today, tz)).toBe(0)
    const live = (await db.quote.toArray()).filter((q) => !q.deletedAt)
    expect(live).toHaveLength(1)
    expect(live[0]).toMatchObject({ number: 8, title: 'Clóset' })
    expect(live[0].shareToken).toBeUndefined()
    expect(live[0].keepUntil! > today).toBe(true)
  })

  it('una obra recuperada pierde el enlace de seguimiento que ya se había mandado', async () => {
    await db.quote.put({ id: 'q2', businessId: B, number: 3, contactId: '', status: 'accepted', title: 'Cocina', job: { stage: 'pendiente', note: 'Portón café', trackToken: 'xyz' }, createdAt: iso(5), updatedAt: iso(1), deletedAt: iso(1) } as never)
    await restoreTrash(B, 'quote', 'q2')
    const back = (await db.quote.toArray()).find((q) => !q.deletedAt)!
    expect(back.job).toEqual({ stage: 'pendiente', note: 'Portón café' })
    expect(back.keepUntil).toBeUndefined()
  })

  it('la cita borrada dice su día y su hora como se leen', async () => {
    await db.appointment.put({ id: 'a1', businessId: B, kind: 'medir', date: '2031-03-05', time: '10:00', title: 'Medir closet', createdAt: iso(3), updatedAt: iso(1), deletedAt: iso(1) } as never)
    expect((await listTrash(B))[0].detail).toBe('Cita del miércoles 5 de marzo de 2031, 10:00 a. m.')
  })

  it('recupera ventas y gastos borrados, menos lo que nació en compras, pedidos o nómina', async () => {
    const venta = await createSale(B, { amountCents: 250000, concept: 'Buró' })
    const gasto = await createExpense(B, { amountCents: 40000, concept: 'Tornillos' })
    const nomina = await createExpense(B, { amountCents: 100000, concept: 'Nómina', ownerPay: true })
    for (const t of [venta, gasto, nomina]) await voidLinkedTransaction(t.id)
    const items = await listTrash(B)
    expect(items.map((x) => [x.kind, x.title]).sort()).toEqual([['txn', 'Gasto de $400.00 · Tornillos'], ['txn', 'Venta de $2,500.00 · Buró']])
    await restoreTrash(B, 'txn', venta.id)
    expect((await listTransactions(B)).map((t) => [t.concept, t.amountCents])).toEqual([['Buró', 250000]])
    expect((await listTrash(B)).map((x) => x.title)).toEqual(['Gasto de $400.00 · Tornillos'])
    await expect(restoreTrash(B, 'txn', nomina.id)).rejects.toThrow()
  })
})
