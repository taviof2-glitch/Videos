import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { db } from './db'
import { chooseOption, defaultOptions, saveOptions } from './quoteOptions'
import { createQuote, getQuoteItems, updateQuote } from './quotes'

let biz: string
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = (await createBusiness({ name: 'Taller' })).id
})

describe('opciones de la cotización', () => {
  it('al elegir una opción, el total queda en el precio de esa opción', async () => {
    const c = await createContact(biz, 'customer', { name: 'Luis' })
    const q = await createQuote(biz, { contactId: c.id, validUntil: '2027-01-01', title: 'Cocina', advanceCents: 500000, items: [{ name: 'Cocina integral', quantity: 1, unitPriceCents: 1000000 }] })
    expect(defaultOptions(1000000).map((o) => o.priceCents)).toEqual([1000000, 1150000, 1350000])
    await saveOptions(q.id, defaultOptions(1000000))
    let next = await chooseOption(q.id, 2)
    expect(next.totalCents).toBe(1350000)
    expect(next.advanceCents).toBe(675000)
    next = await chooseOption(q.id, 1)
    expect(next.totalCents).toBe(1150000)
    expect((await getQuoteItems(q.id)).map((i) => i.name)).toEqual(['Cocina integral', 'Opción Media: Bisagras y correderas de cierre suave'])
    next = await chooseOption(q.id, 0)
    expect(next.totalCents).toBe(1000000)
    expect((await db.quote.get(q.id))?.chosenOption).toBe(0)
  })

  it('cambiar de opción 1 → 0 → 2 → 1 deja siempre el total de la opción y el mismo anticipo', async () => {
    const c = await createContact(biz, 'customer', { name: 'Ana' })
    for (const taxRate of [0, 16]) {
      // Artículos por $28,000 (más IVA si lleva) con un descuento que ya traía una línea.
      const q = await createQuote(biz, {
        contactId: c.id, validUntil: '2027-01-01', title: 'Clóset', taxRate, advanceCents: 1400000,
        items: [{ name: 'Clóset', quantity: 1, unitPriceCents: 2500000, discount: { type: 'percent', value: 10 } }, { name: 'Instalación', quantity: 1, unitPriceCents: 550000 }],
      })
      const options = [{ name: 'Económica', priceCents: 2500000, desc: '' }, { name: 'Media', priceCents: q.totalCents, desc: '' }, { name: 'Premium', priceCents: 3500000, desc: 'Con luz' }]
      await saveOptions(q.id, options)
      const advances: number[] = []
      for (const k of [1, 0, 2, 1]) {
        const next = await chooseOption(q.id, k)
        expect(Math.abs(next.totalCents - options[k].priceCents)).toBeLessThanOrEqual(taxRate ? 1 : 0)
        // El anticipo sale en pesos cerrados (nada de $10,775.86).
        expect(next.advanceCents).toBe(Math.round((1400000 * options[k].priceCents) / q.totalCents / 100) * 100)
        advances.push(next.advanceCents)
      }
      expect(advances[3]).toBe(advances[0])
      // De vuelta en la de en medio: los artículos quedan como al principio, sin línea de opción y con su descuento original.
      const items = await getQuoteItems(q.id)
      expect(items.map((i) => [i.name, i.discountType, i.discountValue])).toEqual([['Clóset', 'percent', 10], ['Instalación', undefined, undefined]])
    }
  })

  it('una opción más barata baja el total con descuento, sin líneas negativas', async () => {
    const c = await createContact(biz, 'customer', { name: 'Eva' })
    const q = await createQuote(biz, { contactId: c.id, validUntil: '2027-01-01', items: [{ name: 'Mueble', quantity: 1, unitPriceCents: 300000 }, { name: 'Flete', quantity: 1, unitPriceCents: 2500000 }] })
    await saveOptions(q.id, [{ name: 'Chica', priceCents: 200000, desc: '' }, { name: 'Normal', priceCents: 2800000, desc: '' }])
    const next = await chooseOption(q.id, 0)
    expect(next.totalCents).toBe(200000)
    const items = await getQuoteItems(q.id)
    expect(items.every((i) => i.unitPriceCents >= 0)).toBe(true)
    // No alcanza con el artículo mayor: la rebaja sigue en el siguiente.
    expect(items.map((i) => i.discountValue)).toEqual([100000, 2500000])
  })

  it('editar la cotización a mano suelta la opción elegida', async () => {
    const c = await createContact(biz, 'customer', { name: 'Leo' })
    const q = await createQuote(biz, { contactId: c.id, validUntil: '2027-01-01', items: [{ name: 'Mueble', quantity: 1, unitPriceCents: 1000000 }] })
    await saveOptions(q.id, defaultOptions(1000000))
    await chooseOption(q.id, 1)
    const edited = await updateQuote(q.id, { contactId: c.id, validUntil: '2027-01-01', items: [{ name: 'Mueble', quantity: 1, unitPriceCents: 900000 }] })
    expect([edited.chosenOption, edited.optionApplied, edited.optionBase]).toEqual([undefined, undefined, undefined])
    expect(edited.options).toHaveLength(3)
  })

  it('la base es el total real de la cotización, no la opción más barata', async () => {
    const c = await createContact(biz, 'customer', { name: 'Ana' })
    const q = await createQuote(biz, { contactId: c.id, validUntil: '2027-01-01', title: 'Closet', advanceCents: 657500, items: [{ name: 'Closet', quantity: 1, unitPriceCents: 1315000 }] })
    // Lo cotizado (melamina) va primero; hay una más barata y una más cara.
    await saveOptions(q.id, [{ name: 'Melamina de siempre', priceCents: 1315000, desc: '' }, { name: 'MDF para pintar', priceCents: 1140000, desc: '' }, { name: 'Madera', priceCents: 2030000, desc: '' }])
    // Elegir lo que ya estaba cotizado no mueve nada.
    let next = await chooseOption(q.id, 0)
    expect(next.totalCents).toBe(1315000)
    expect((await getQuoteItems(q.id)).length).toBe(1)
    // La más cara suma su diferencia.
    next = await chooseOption(q.id, 2)
    expect(next.totalCents).toBe(2030000)
    // La más barata baja el total a su precio, con descuento en el renglón, y el anticipo baja en pesos cerrados.
    next = await chooseOption(q.id, 1)
    expect(next.totalCents).toBe(1140000)
    expect(next.advanceCents).toBe(570000)
    const items = await getQuoteItems(q.id)
    expect(items.map((i) => i.name)).toEqual(['Closet'])
    expect(items[0].discountValue).toBe(175000)
    // Y de regreso a lo cotizado: se quita el descuento.
    next = await chooseOption(q.id, 0)
    expect(next.totalCents).toBe(1315000)
    expect((await getQuoteItems(q.id))[0].discountValue).toBeUndefined()
  })

  it('con IVA y un descuento que ya traía el renglón, el total final es el de la opción', async () => {
    const c = await createContact(biz, 'customer', { name: 'Rosa' })
    const q = await createQuote(biz, { contactId: c.id, validUntil: '2027-01-01', title: 'Puerta y closet', taxRate: 16, items: [{ name: 'Puerta', quantity: 1, unitPriceCents: 460000 }, { name: 'Closet', quantity: 1, unitPriceCents: 1315000, discount: { type: 'percent', value: 10 } }] })
    expect(q.totalCents).toBe(1906460)
    await saveOptions(q.id, [{ name: 'Melamina', priceCents: 1906460, desc: '' }, { name: 'MDF', priceCents: 1703460, desc: '' }, { name: 'Madera', priceCents: 2735860, desc: '' }])
    expect((await chooseOption(q.id, 1)).totalCents).toBe(1703460)
    expect((await chooseOption(q.id, 2)).totalCents).toBe(2735860)
    const back = await chooseOption(q.id, 0)
    expect(back.totalCents).toBe(1906460)
    const closet = (await getQuoteItems(q.id))[1]
    expect([closet.discountType, closet.discountValue]).toEqual(['percent', 10])
  })
})
