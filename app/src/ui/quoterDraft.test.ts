import { describe, expect, it } from 'vitest'
import { pick } from './quoterDraft'

describe('borrador del cotizador', () => {
  it('usa lo guardado si es del mismo tipo', () => {
    expect(pick({ customer: 'Ana' }, 'customer', '')).toBe('Ana')
    expect(pick({ iva: true }, 'iva', false)).toBe(true)
    expect(pick({ lines: [{ a: 1 }] }, 'lines', [] as unknown[])).toEqual([{ a: 1 }])
  })
  it('si falta o viene raro, usa el valor de siempre', () => {
    expect(pick({}, 'customer', 'x')).toBe('x')
    expect(pick({ customer: 5 }, 'customer', '')).toBe('')
    expect(pick({ lines: 'no' }, 'lines', [] as unknown[])).toEqual([])
  })
  it('completa los campos nuevos de un objeto guardado con una versión vieja', () => {
    expect(pick({ f: { type: 'closet' } }, 'f', { type: 'buro', q: '1' })).toEqual({ type: 'closet', q: '1' })
  })
  it('acepta lo guardado cuando el valor de siempre es «nada»', () => {
    expect(pick<string | undefined>({ quoteId: 'abc' }, 'quoteId', undefined)).toBe('abc')
  })
})
