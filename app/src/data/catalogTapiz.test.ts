import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { addTapizToCatalog, tapizStandardPrice } from './catalogTapiz'
import { db } from './db'
import { listProducts } from './products'
import type { Business } from './types'

let biz: Business
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' })
})

describe('tapizados en el catálogo', () => {
  it('agrega uno por tipo, visible y sobre pedido; la segunda vez solo actualiza', async () => {
    expect(await addTapizToCatalog(biz)).toEqual({ added: 8, updated: 0 })
    const ps = await listProducts(biz.id)
    const silla = ps.find((p) => p.name === 'Silla con brazos tapizada')!
    expect(silla).toMatchObject({ visibleInCatalog: true, madeToOrder: true, priceCents: tapizStandardPrice(biz, 'silla_brazos') })
    expect(silla.priceCents).toBeGreaterThan(200000)
    expect(await addTapizToCatalog(biz, { prices: { telaM: 400 } })).toEqual({ added: 0, updated: 8 })
    const after = (await listProducts(biz.id)).find((p) => p.name === 'Silla con brazos tapizada')!
    expect(after.priceCents).toBeGreaterThan(silla.priceCents)
    expect(after.visibleInCatalog).toBe(true)
  })
})
