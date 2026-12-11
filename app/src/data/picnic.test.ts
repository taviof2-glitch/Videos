import { describe, expect, it } from 'vitest'
import { DEFAULT_PICNIC, picnic } from './picnic'

describe('mesa de picnic', () => {
  it('para 6 personas: 1.80 m, piezas y pies tablares', () => {
    const r = picnic(DEFAULT_PICNIC)!
    expect(r.largoCm).toBe(180)
    expect(r.piezas.find((p) => p.n.startsWith('Tablas de la cubierta'))).toMatchObject({ q: 4, ancho: 8, largoCm: 180 })
    // 4 tablas de 2×8 de 180 cm: 2×8×5.9 pies /12 = 7.87 pt cada una.
    expect(r.piezas[0].pt).toBe(31.5)
    expect(r.pt).toBeGreaterThan(70)
    expect(r.maderaPesos).toBe(Math.round(r.pt * 35))
    expect(r.horas).toBe(10)
  })
  it('más personas = más larga y con patas al centro', () => {
    const r = picnic({ ...DEFAULT_PICNIC, personas: 10 })!
    expect(r.largoCm).toBe(300)
    expect(r.piezas.find((p) => p.n.startsWith('Patas'))!.q).toBe(6)
    expect(picnic({ ...DEFAULT_PICNIC, personas: 1 })).toBeNull()
  })
})

import { calcQuote, DEFAULT_CONFIG, DEFAULT_TYPES, PICNIC_KEY, priceFromCost } from './quoter'
describe('mesa de picnic en el cotizador', () => {
  it('sale el precio directo y en el mensaje van personas y medidas', () => {
    const f = { type: PICNIC_KEY, q: 1, km: 0, suave: false, pint: false, cub: false, xmat: 0, xhrs: 0, picnic: DEFAULT_PICNIC }
    const r = calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, f)
    const p = picnic(DEFAULT_PICNIC)!
    expect(r.priceCents).toBe(priceFromCost(DEFAULT_CONFIG, p.materialPesos, p.horas, 0, false).priceCents)
    const two = calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, { ...f, q: 2 })
    expect(two.priceCents).toBeGreaterThan(r.priceCents)
    expect(two.perUnitCents).toBe(Math.round(two.priceCents / 2))
  })
})

import { packBoards } from './picnic'
describe('mesa de picnic toda en 2×4', () => {
  it('cuántas tablas de 2.20 m y qué se corta de cada una', () => {
    const r = picnic({ ...DEFAULT_PICNIC, tablaCubierta: 4 })!
    expect(r.piezas.every((p) => p.ancho === 4)).toBe(true)
    expect(r.piezas[0]).toMatchObject({ q: 8, largoCm: 180 })
    const plan = r.plan!
    // Cada corte cabe en su tabla con lo que se va en la sierra.
    for (const g of plan.grupos) expect(g.cuts.reduce((a, c) => a + c, 0) + 0.3 * (g.cuts.length - 1) + g.sobra).toBeCloseTo(220, 1)
    const cortes = plan.grupos.reduce((a, g) => a + g.cuts.length * g.veces, 0)
    expect(cortes).toBe(r.piezas.reduce((a, p) => a + p.q, 0))
    // 14 tablas largas de 180 + las cortas: no menos de 14.
    expect(plan.tablas).toBeGreaterThanOrEqual(14)
    expect(r.maderaPesos).toBe(plan.tablas * plan.precioTabla)
  })
  it('las piezas más largas que la tabla van en tramos unidos', () => {
    const r = picnic({ ...DEFAULT_PICNIC, tablaCubierta: 4, personas: 8 })!
    expect(r.largoCm).toBe(240)
    expect(r.plan!.uniones[0]).toContain('2 tramos de 120 cm')
    expect(picnic({ ...DEFAULT_PICNIC, tablaCubierta: 4, precioTabla: 150 })!.plan!.precioTabla).toBe(150)
  })
  it('acomodo en tablas', () => {
    expect(packBoards([100, 100, 100, 50], 220).length).toBe(2)
  })
})
