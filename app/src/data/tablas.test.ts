import { describe, expect, it } from 'vitest'
import { calcQuote, DEFAULT_CONFIG, tablasCalc, tablasPieces, TABLAS_KEY } from './quoter'

const cfg = { ...DEFAULT_CONFIG, m2Precio: 1000, m2Min: 400 }
const spec = { tablas: [{ n: 'Repisa', largo: 100, ancho: 30, q: 4, e: 'D---' }, { n: 'Tapa', largo: 40, ancho: 60, q: 1, e: 'DDDD' }] }

describe('tablas de melamina sueltas', () => {
  it('cobra por m² de tablero con el estándar', () => {
    const t = tablasCalc(spec, cfg)
    expect(t.m2).toBeCloseTo(1.2 + 0.24)
    expect(t.cantoM).toBeCloseTo(4 + 2)
    expect(t.precio).toBe(1440)
    const r = calcQuote(cfg, {}, { type: TABLAS_KEY, q: 1, km: 0, suave: false, pint: false, cub: false, xmat: 0, xhrs: 0, tablas: spec })
    expect(r.priceCents).toBeGreaterThanOrEqual(144000)
    expect(r.priceCents).toBeLessThan(150000)
  })
  it('respeta el mínimo y la cantidad de juegos', () => {
    const one = { tablas: [{ n: 'Tabla', largo: 30, ancho: 20, q: 1, e: '----' }] }
    expect(tablasCalc(one, cfg).precio).toBe(400)
    const two = calcQuote(cfg, {}, { type: TABLAS_KEY, q: 2, km: 0, suave: false, pint: false, cub: false, xmat: 0, xhrs: 0, tablas: spec })
    expect(two.priceCents).toBeGreaterThanOrEqual(288000)
  })
  it('sale como despiece (mm, largo el lado mayor, canto girado)', () => {
    expect(tablasPieces(spec)).toEqual([
      { n: 'Repisa', l: 1000, a: 300, q: 4, e: 'D---' },
      { n: 'Tapa', l: 600, a: 400, q: 1, e: 'DDDD' },
    ])
    expect(tablasPieces({ tablas: [{ n: 'X', largo: 20, ancho: 50, q: 1, e: 'D---' }] })[0]).toMatchObject({ l: 500, a: 200, e: '--D-' })
  })
})
