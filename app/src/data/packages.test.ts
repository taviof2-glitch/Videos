import { describe, expect, it } from 'vitest'
import { applianceLine, PACKAGES, packageLines } from './packages'
import { DEFAULT_FORM, lineOf, quoterSettings } from './quoter'

describe('paquetes', () => {
  const { cfg, types, mats } = quoterSettings({})

  it('arma los renglones con su descuento', () => {
    const pk = PACKAGES[0]
    const lines = packageLines(cfg, types, pk, mats)
    expect(lines).toHaveLength(2)
    const full = lineOf(cfg, types, { ...DEFAULT_FORM, type: 'cocina_inf', q: 3, tv: 3 }, mats).priceCents
    expect(lines[0].priceCents).toBeLessThan(full)
    expect(lines[0].priceCents).toBeGreaterThan(full * 0.94)
    expect(lines[0].priceCents % 100).toBe(0)
    expect(lines[0].detail).toContain('5% menos')
  })

  it('el electrodoméstico se cobra tal cual', () => {
    const l = applianceLine(' Estufa ', 850000, 700000)
    expect(l.name).toBe('Estufa (electrodoméstico)')
    expect(l.priceCents).toBe(850000)
    expect(l.costCents).toBe(700000)
    expect(l.hours).toBe(0)
  })
})
