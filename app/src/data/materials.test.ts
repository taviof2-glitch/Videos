import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { db } from './db'
import { adjustMaterial, adjustMaterials, bestPrice, deleteMaterial, isLow, listMaterials, saveMaterial, stockValueCents } from './materials'
import type { Business } from './types'

let biz: Business
const list = async () => listMaterials((await db.business.get(biz.id))!)
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'Taller' })
})

describe('material del taller', () => {
  it('se agrega con precios por proveedor, se ajusta la existencia y avisa cuando falta', async () => {
    const hoja = await saveMaterial(biz.id, { name: ' Hoja de melamina 16 mm ', unit: 'hojas', stock: 6, min: 2, prices: [{ supplier: 'Maderas Tepa', priceCents: 62000 }, { supplier: 'El Roble', priceCents: 58000 }, { supplier: '', priceCents: 100 }] })
    expect(hoja.prices.length).toBe(2)
    expect(bestPrice(hoja)).toEqual({ supplier: 'El Roble', priceCents: 58000 })
    await expect(saveMaterial(biz.id, { name: 'hoja de melamina 16 mm', unit: 'hojas', stock: 1 })).rejects.toThrow('Ya tienes')
    await adjustMaterial(biz.id, hoja.id, -4)
    expect((await list())[0].stock).toBe(2)
    expect(isLow((await list())[0])).toBe(true)
    await adjustMaterial(biz.id, hoja.id, -10)
    expect((await list())[0].stock).toBe(0)
    await adjustMaterial(biz.id, hoja.id, 5)
    expect(stockValueCents(await list())).toBe(5 * 58000)
    await saveMaterial(biz.id, { id: hoja.id, name: 'Hoja blanca', unit: 'hojas', stock: 5 })
    expect((await list())[0]).toMatchObject({ name: 'Hoja blanca', prices: [] })
    await deleteMaterial(biz.id, hoja.id)
    expect(await list()).toEqual([])
  })
})

describe('varios cambios al mismo tiempo', () => {
  it('cinco toques seguidos en «+» suman cinco (antes el último pisaba a los demás)', async () => {
    const canto = await saveMaterial(biz.id, { name: 'Cubrecanto', unit: 'metros', stock: 0 })
    await Promise.all(Array.from({ length: 5 }, () => adjustMaterial(biz.id, canto.id, 1)))
    expect((await list())[0].stock).toBe(5)
  })
  it('adjustMaterials suma todos los renglones en una sola escritura', async () => {
    const a = await saveMaterial(biz.id, { name: 'Bisagras', unit: 'cajas', stock: 2 })
    const b = await saveMaterial(biz.id, { name: 'Cubrecanto', unit: 'metros', stock: 0 })
    const c = await saveMaterial(biz.id, { name: 'Hoja de melamina 15 mm', unit: 'hojas', stock: 1 })
    await adjustMaterials(biz.id, [{ id: a.id, delta: 6 }, { id: b.id, delta: 40 }, { id: c.id, delta: 5 }])
    expect((await list()).map((m) => m.stock)).toEqual([8, 40, 6])
  })
})
