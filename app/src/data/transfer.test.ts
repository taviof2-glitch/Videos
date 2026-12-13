import { describe, expect, it } from 'vitest'
import { matchTransfer, transferKey } from './transfer'
import type { IncomingItem } from './incoming'

const it_ = (id: string, contactId: string, cents: number, title = 'Closet'): IncomingItem => ({ id, kind: 'obra', title, contactId, cents, date: '', why: '' })
const names = new Map([['a', 'María Pérez López'], ['b', 'Juan Hernández'], ['c', 'Rosa Gómez']])
const items = [it_('1', 'a', 500000), it_('2', 'b', 300000), it_('3', 'c', 300000, 'Cocina integral')]

describe('matchTransfer', () => {
  it('pone primero a quien coincide en nombre, aunque venga en mayúsculas y sin acentos', () => {
    const r = matchTransfer({ amountCents: 250000, payer: 'MARIA PEREZ LOPEZ', concept: '' }, items, names)
    expect(r[0].item.id).toBe('1')
    expect(r[0].why).toContain('coincide el nombre')
  })
  it('sin nombre, gana el que debe justo ese monto', () => {
    const r = matchTransfer({ amountCents: 500000, payer: '', concept: '' }, items, names)
    expect(r[0].item.id).toBe('1')
    expect(r[0].why).toBe('es justo lo que debe')
  })
  it('reconoce el anticipo de la mitad', () => {
    const r = matchTransfer({ amountCents: 250000, payer: '', concept: '' }, items, names)
    expect(r[0].item.id).toBe('1')
    expect(r[0].why).toBe('es la mitad de lo que debe')
  })
  it('usa el concepto para desempatar', () => {
    const r = matchTransfer({ amountCents: 300000, payer: '', concept: 'anticipo cocina' }, items, names)
    expect(r[0].item.id).toBe('3')
  })
  it('manda al final a quien debe menos de lo transferido', () => {
    const r = matchTransfer({ amountCents: 400000, payer: 'Juan Hernandez', concept: '' }, items, names)
    expect(r[0].item.id).toBe('2') // el nombre pesa, pero queda marcado
    expect(r[0].why).toContain('debe menos que eso')
    const r2 = matchTransfer({ amountCents: 400000, payer: '', concept: '' }, items, names)
    expect(r2[0].item.id).toBe('1')
  })
  it('sin pendientes no truena', () => {
    expect(matchTransfer({ amountCents: 100, payer: 'x', concept: '' }, [], names)).toEqual([])
  })
})

describe('transferKey', () => {
  it('solo hay huella si hay referencia', () => {
    expect(transferKey({ amountCents: 100, date: '', reference: '' })).toBe('')
    expect(transferKey({ amountCents: 100, date: '', reference: ' ABC123 ' })).toBe('abc123|100')
  })
})
