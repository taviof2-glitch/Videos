import { describe, expect, it } from 'vitest'
import { liveMoney, typedMoney } from './MoneyInput'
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

describe('teclear en el campo de dinero', () => {
  /** Teclea tecla por tecla al final del campo, como en el teléfono. */
  const type = (keys: string, commaIsDecimal: boolean) => [...keys].reduce((shown, k) => typedMoney(shown + k, shown.length + 1, k, commaIsDecimal).text, '')
  it('en México la coma tecleada es de miles: «1,500.5» son $1,500.50, no $1.50', () => {
    expect(type('1,500.5', false)).toBe('1,500.5')
    expect(parseMoney(type('1,500.5', false))).toBe(150050)
    expect(type('12,5', false)).toBe('125')
  })
  it('donde la región usa coma decimal, la coma vale como punto', () => {
    expect(type('12,5', true)).toBe('12.5')
    expect(type('1500,25', true)).toBe('1,500.25')
  })
  it('deja el cursor después de lo tecleado', () => {
    expect(typedMoney('1500', 4, '0', false)).toEqual({ text: '1,500', caret: 4 })
    expect(typedMoney('12,', 3, ',', true)).toEqual({ text: '12.', caret: 3 })
  })
})
