import { describe, expect, it } from 'vitest'
import { calcQuote, DEFAULT_CONFIG, DEFAULT_FORM, DEFAULT_TYPES, doorFijo, doorSummary, jobSummary } from './quoter'

const form = (door?: { ancho: number; alto: number }, q = 1) => ({ ...DEFAULT_FORM, type: 'puerta', q, cub: false, ...(door && { door }) })

describe('fijo de puerta', () => {
  it('sin medida o dentro de 1.00 × 2.40 m no lleva fijo ni cambia el precio', () => {
    const base = calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, form())
    expect(doorFijo({ ancho: 90, alto: 210 }).m2).toBe(0)
    expect(doorFijo({ ancho: 100, alto: 240 }).m2).toBe(0)
    expect(calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, form({ ancho: 90, alto: 210 })).priceCents).toBe(base.priceCents)
    expect(base.fijoCents).toBeUndefined()
  })
  it('más ancha de 1 m: fijo lateral por lo que se pasa', () => {
    const f = doorFijo({ ancho: 120, alto: 210 })
    expect(f.lateral).toEqual([20, 210])
    expect(f.superior).toBeUndefined()
    expect(f.m2).toBeCloseTo(0.42)
  })
  it('más alta de 2.40 m: fijo de arriba a todo lo ancho; con solo el alto se toma el ancho normal', () => {
    expect(doorFijo({ ancho: 0, alto: 270 }).superior).toEqual([100, 30])
    const f = doorFijo({ ancho: 120, alto: 255 })
    expect(f.lateral).toEqual([20, 240])
    expect(f.superior).toEqual([120, 15])
    expect(f.m2).toBeCloseTo(0.66)
  })
  it('el fijo se cobra en proporción al precio de la puerta y sale en el texto', () => {
    const base = calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, form())
    const r = calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, form({ ancho: 120, alto: 255 }))
    expect(r.fijoCents).toBe(Math.ceil((base.priceCents * 0.66) / 2.4 / 5000) * 5000)
    expect(r.priceCents).toBe(base.priceCents + r.fijoCents!)
    expect(r.profitCents).toBe(r.priceCents - r.costCents)
    expect(jobSummary(DEFAULT_TYPES, form({ ancho: 120, alto: 255 }))).toBe('vano de 120 × 255 cm con fijo lateral de 20 × 240 cm y fijo de arriba de 120 × 15 cm')
    expect(doorSummary({ ancho: 90, alto: 210 })).toBe('vano de 90 × 210 cm')
  })
})
