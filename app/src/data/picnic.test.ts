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
