import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { db } from './db'
import { addRefPhoto, firstRefPhoto, loadRefs, MAX_REF_PHOTOS, pickRefs, removeRefPhoto, setRefPhoto } from './refPhoto'
import { createSale } from './transactions'

const blob = new Blob(['x'])

describe('pickRefs', () => {
  it('prefiere la foto de referencia sobre la del producto', () => {
    const r = pickRefs([{ id: 'a', refPhoto: 'data:1' }], [{ docId: 'a', productId: 'p' }], new Map([['p', blob]]))
    expect(r.get('a')).toEqual({ src: 'data:1', own: true })
  })
  it('usa la foto del primer producto que tenga una', () => {
    const r = pickRefs([{ id: 'a' }], [{ docId: 'a', productId: 'z', position: 0 }, { docId: 'a', productId: 'p', position: 1 }], new Map([['p', blob]]))
    expect(r.get('a')).toEqual({ blob })
  })
  it('sin foto no trae nada', () => {
    expect(pickRefs([{ id: 'a' }], [{ docId: 'a' }], new Map()).has('a')).toBe(false)
  })
  it('la cotización y su venta comparten la foto, ganando la de referencia', () => {
    const r = pickRefs([{ id: 'q', linkedId: 't' }, { id: 't', refPhoto: 'data:2' }], [{ docId: 'q', productId: 'p' }], new Map([['p', blob]]))
    expect(r.get('q')).toEqual({ src: 'data:2', own: true })
    const s = pickRefs([{ id: 'q', refPhoto: 'data:3', linkedId: 't' }, { id: 't' }], [], new Map())
    expect(s.get('t')).toEqual({ src: 'data:3', own: true })
  })
})

describe('varias fotos de referencia', () => {
  beforeEach(async () => { await db.delete(); await db.open() })
  const f = (n: number) => `data:image/jpeg;base64,AAA${n}`

  it('la primera sale en chico; se agregan, se reordenan y se quitan', async () => {
    const b = await createBusiness({ name: 'Taller' })
    const sale = await createSale(b.id, { amountCents: 100000, concept: 'Cocina y closet', paymentMethod: 'cash' })
    await addRefPhoto(sale.id, f(1))
    await addRefPhoto(sale.id, f(2))
    await addRefPhoto(sale.id, f(3))
    expect((await loadRefs(b.id)).get(sale.id)).toEqual({ src: f(1), own: true, more: [f(2), f(3)] })
    await firstRefPhoto(sale.id, 2)
    expect((await loadRefs(b.id)).get(sale.id)).toEqual({ src: f(3), own: true, more: [f(1), f(2)] })
    await removeRefPhoto(sale.id, 0)
    expect((await loadRefs(b.id)).get(sale.id)).toEqual({ src: f(1), own: true, more: [f(2)] })
    await setRefPhoto(sale.id, f(9))
    expect((await loadRefs(b.id)).get(sale.id)).toEqual({ src: f(9), own: true, more: [f(2)] })
    for (let i = 0; i < MAX_REF_PHOTOS - 2; i++) await addRefPhoto(sale.id, f(20 + i))
    await expect(addRefPhoto(sale.id, f(99))).rejects.toThrow('Máximo')
    await setRefPhoto(sale.id)
    expect((await loadRefs(b.id)).has(sale.id)).toBe(false)
    expect((await db.txn.get(sale.id))?.refMore).toBeUndefined()
  })
})
