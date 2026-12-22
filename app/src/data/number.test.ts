import { describe, expect, it } from 'vitest'
import { formatMoneyTiny, parseMoney } from './money'
import { normalizeNumber, readNumber } from './number'
import { parseQuantity } from './quantity'

describe('números con separador de miles', () => {
  it('importes', () => {
    expect(parseMoney('1,500')).toBe(150000)
    expect(parseMoney('1,250.50')).toBe(125050)
    expect(parseMoney('$1500')).toBe(150000)
    expect(parseMoney('1.250,50')).toBe(125050)
    expect(parseMoney('12,345,678')).toBe(1234567800)
    expect(parseMoney('12,50')).toBe(1250)
    expect(parseMoney('1500.555')).toBeNull()
    expect(parseMoney('1,50,0')).toBeNull()
  })
  it('dinero para cuadros angostos: sin centavos y en millones cuando ya no cabe', () => {
    expect([1850000, 18500050, 99999999, 125000000].map((c) => formatMoneyTiny(c))).toEqual(['$18,500', '$185,001', '$1.00 M', '$1.25 M'])
  })
  it('cantidades', () => {
    expect(parseQuantity('1,500')).toBe(1500)
    expect(parseQuantity('0,250')).toBe(0.25)
    expect(parseQuantity('2,5')).toBe(2.5)
    expect(parseQuantity('1,500.25')).toBe(1500.25)
  })
  it('no confunde basura con número', () => {
    for (const x of ['', ' ', 'abc', '-3', '1..2', ',', '.5a']) expect(normalizeNumber(x)).toBeNull()
  })
})

describe('readNumber: lo que se escribe en costos y medidas', () => {
  it('lee miles, decimales y pesos; lo que no es número da null', () => {
    expect(readNumber('1,100')).toBe(1100)
    expect(readNumber('1,100.50')).toBe(1100.5)
    expect(readNumber('$ 20,000')).toBe(20000)
    expect(readNumber('12,5')).toBe(12.5)
    expect(readNumber('.5')).toBe(0.5)
    expect(readNumber('7.')).toBe(7)
    for (const x of ['', '  ', 'abc', '-3', '.', '10 cm']) expect(readNumber(x), x).toBeNull()
  })
})
