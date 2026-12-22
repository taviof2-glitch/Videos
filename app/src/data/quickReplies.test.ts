import { describe, expect, it } from 'vitest'
import { DEFAULT_REPLIES, fillReply, listReplies, replyFits } from './quickReplies'

const by = (id: string) => DEFAULT_REPLIES.find((r) => r.id === id)!

describe('fillReply', () => {
  it('pone nombre, negocio y mueble', () => {
    expect(fillReply(by('listo').text, { customer: 'María Pérez', business: 'House Lite', title: 'Closet de recámara' }))
      .toBe('Hola María, te saluda House Lite. Ya terminamos tu closet de recámara. ¿Qué día y a qué hora te lo podemos llevar?')
  })
  it('sin cliente ni mueble no deja huecos', () => {
    const t = fillReply(by('listo').text, { business: 'House Lite' })
    expect(t.startsWith('Hola, te saluda House Lite. Ya terminamos tu pedido. ¿Qué día')).toBe(true)
    expect(t).not.toMatch(/\{|\(|\s,| {2}/)
  })
  it('pone el saldo con formato de dinero', () => {
    expect(fillReply(by('saldo').text, { customer: 'Juan', business: 'House Lite', title: 'Cocina', balanceCents: 350000, currency: 'MXN' })).toContain('queda un saldo de $3,500.00.')
  })
  it('sin saldo o sin fecha el texto sigue teniendo sentido', () => {
    expect(fillReply(by('saldo').text, { business: 'X' })).toContain('queda un saldo pendiente.')
    expect(fillReply(by('avance').text, { business: 'X', title: 'Closet' })).toContain('Vamos avanzando con tu closet. Cualquier duda')
  })
  it('un mensaje del dueño con {mueble} y sin obra no queda cojo', () => {
    expect(fillReply('Hola {nombre}, tu {mueble} se recorre un día.', { customer: 'Ana', business: 'X' })).toBe('Hola Ana, tu pedido se recorre un día.')
    expect(fillReply('Hola {nombre}, ya está tu {mueble}.', { customer: 'Ana', business: 'X' })).toBe('Hola Ana, ya está tu pedido.')
  })
  it('los de fábrica dicen «tu mueble», sin repetir «pedido», y «tus» si son varios', () => {
    expect(fillReply(by('camino').text, { business: 'X', title: '2 Clósets' })).toContain('con tus 2 clósets.')
    for (const r of DEFAULT_REPLIES) {
      expect(fillReply(r.text, { customer: 'Ana', business: 'X', title: 'Cocina', balanceCents: 100, date: '2026-12-20' })).not.toMatch(/pedido/)
      expect(fillReply(r.text, { customer: 'Ana', business: 'X', balanceCents: 100, date: '2026-12-20' })).not.toMatch(/\btu (solo|queda|\W)/)
    }
  })
  it('deja en paz las llaves que no conoce', () => {
    expect(fillReply('Hola {nombre}, tu clave es {clave}', { customer: 'Ana', business: 'X' })).toBe('Hola Ana, tu clave es {clave}')
  })
  it('ningún mensaje de fábrica queda con llaves sin llenar', () => {
    for (const r of DEFAULT_REPLIES) expect(fillReply(r.text, { customer: 'Ana', business: 'House Lite', title: 'Closet', balanceCents: 100, currency: 'MXN', date: '2026-12-20' })).not.toMatch(/[{}]/)
  })
})

describe('replyFits y listReplies', () => {
  it('esconde los que hablan de saldo o fecha cuando no hay', () => {
    expect(replyFits(by('saldo'), { business: 'X' })).toBe(false)
    expect(replyFits(by('saldo'), { business: 'X', balanceCents: 1 })).toBe(true)
    expect(replyFits(by('avance'), { business: 'X' })).toBe(false)
    expect(replyFits(by('listo'), { business: 'X' })).toBe(true)
  })
  it('los del dueño van primero', () => {
    const l = listReplies({ quickReplies: [{ id: 'a', title: 'Mío', text: 'Hola' }] })
    expect(l[0]).toEqual({ id: 'a', title: 'Mío', text: 'Hola', mine: true })
    expect(l.length).toBe(DEFAULT_REPLIES.length + 1)
  })
})
