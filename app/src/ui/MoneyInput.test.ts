import { describe, expect, it } from 'vitest'
import { liveMoney } from './MoneyInput'
import { parseMoney } from '../data/money'

describe('liveMoney', () => {
  it('pone comas de miles mientras se escribe', () => {
    expect(liveMoney('1')).toBe('1')
    expect(liveMoney('1500')).toBe('1,500')
    expect(liveMoney('1234567')).toBe('1,234,567')
    expect(liveMoney('1,2345')).toBe('12,345')
  })
  it('respeta el punto y deja solo dos decimales', () => {
    expect(liveMoney('1500.')).toBe('1,500.')
    expect(liveMoney('1500.5')).toBe('1,500.5')
    expect(liveMoney('1500.509')).toBe('1,500.50')
    expect(liveMoney('.5')).toBe('0.5')
    expect(liveMoney('1.2.3')).toBe('1.23')
  })
  it('quita ceros de sobra y letras', () => {
    expect(liveMoney('007')).toBe('7')
    expect(liveMoney('$ 2,500 pesos')).toBe('2,500')
    expect(liveMoney('')).toBe('')
  })
  it('lo que muestra siempre se puede guardar', () => {
    for (const raw of ['1', '999', '1500', '12345.6', '1500.00', '1234567.89']) expect(parseMoney(liveMoney(raw))).toBe(parseMoney(raw))
  })
})
