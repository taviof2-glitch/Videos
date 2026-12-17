import { describe, expect, it } from 'vitest'
import { pickRefs } from './refPhoto'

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
