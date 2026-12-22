import { describe, expect, it } from 'vitest'
import { cantidad, pedido, sameUnit } from './quantity'

describe('cantidades con su unidad', () => {
  it('dice una en singular y varias en plural', () => {
    expect(cantidad(1, 'hojas')).toBe('1 hoja')
    expect(cantidad(2, 'hojas')).toBe('2 hojas')
    expect(cantidad(1, 'pares')).toBe('1 par')
    expect(cantidad(0.5, 'metros')).toBe('0.5 metros')
    expect(cantidad(1, 'm²')).toBe('1 m²')
  })
  it('sabe cuándo dos unidades cuentan lo mismo', () => {
    expect(sameUnit('piezas', 'Pieza')).toBe(true)
    expect(sameUnit('pzas', 'piezas')).toBe(true)
    expect(sameUnit('piezas', 'cajas')).toBe(false)
  })
  it('arma el renglón del pedido sin repetir la unidad', () => {
    expect(pedido(1, 'hojas', 'Hoja de fondo de 3 mm (2.44 × 1.22 m)')).toBe('1 hoja de fondo de 3 mm (2.44 × 1.22 m)')
    expect(pedido(2, 'hojas', 'Hoja de melamina de 15 mm (2.44 × 1.22 m)')).toBe('2 hojas de melamina de 15 mm (2.44 × 1.22 m)')
    expect(pedido(4, 'piezas', 'Bisagras')).toBe('4 bisagras')
    expect(pedido(1, 'piezas', 'Bisagras')).toBe('1 pieza de bisagras')
    expect(pedido(9, 'metros', 'Cubrecanto')).toBe('9 metros de cubrecanto')
    expect(pedido(3, 'hojas', 'MDF de 15 mm')).toBe('3 hojas de MDF de 15 mm')
    expect(pedido(6, 'cajas', 'Tornillos')).toBe('6 cajas de tornillos')
  })
})
