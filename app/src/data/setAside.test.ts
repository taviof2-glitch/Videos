import { describe, expect, it } from 'vitest'
import { setAside } from './setAside'

describe('apartados del mes', () => {
  it('separa gastos y sueldo, y dice qué queda libre', () => {
    const p = setAside(60_000_00, 10_000_00, { regime: 'ninguno', chargesIva: false, invoicedPct: 0 }, 20_000, 8_000)
    expect(p.rows.map((r) => r.cents)).toEqual([0, 8_000_00, 20_000_00])
    // 60 − 10 pagados − 20 sueldo − 8 gastos + 8 (los gastos ya pagados no se restan doble) = 30
    expect(p.freeCents).toBe(30_000_00)
    expect(p.shortCents).toBe(0)
  })
  it('avisa cuánto falta si no alcanza', () => {
    const p = setAside(10_000_00, 2_000_00, { regime: 'ninguno', chargesIva: false, invoicedPct: 0 }, 20_000, 8_000)
    expect(p.freeCents).toBe(0)
    expect(p.shortCents).toBe(18_000_00)
  })
})
