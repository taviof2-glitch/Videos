import { describe, expect, it } from 'vitest'
import { autoFront, fDoors, fDrawers, toeOf } from './front'
import { buildBase, defaultOpts, defaultValues, TEMPLATES } from './bases'
import { DEFAULT_CONFIG } from './quoter'

const piece = (n: string, l: number, a: number, q = 1) => ({ n, l, a, q, e: '----' as const })

describe('frente del mueble para el dibujo', () => {
  it('reparte puertas y cajones sin salirse', () => {
    const d = fDoors(0, 0, 900, 700, 2)
    expect(d).toHaveLength(2)
    expect(d[1].x + d[1].w).toBeCloseTo(900)
    const c = fDrawers(0, 0, 400, 600, 3)
    expect(c[2].y + c[2].h).toBeCloseTo(600)
  })
  it('sin puertas ni cajones dibuja huecos con repisas', () => {
    const f = autoFront({ pieces: [piece('División vertical', 1800, 300), piece('Repisa', 400, 280, 6)], puertas: 0, cajones: 0 }, 900, 1800)
    expect(f).toHaveLength(2)
    expect(f.every((p) => p.kind === 'open' && p.shelves === 3)).toBe(true)
  })
  it('deja libre el zoclo', () => {
    const pieces = [piece('Zoclo', 800, 80)]
    expect(toeOf(pieces)).toBe(80)
    const f = autoFront({ pieces, puertas: 2, cajones: 0 }, 900, 800)
    expect(f[0].h).toBe(720)
  })
  it('todos los muebles con medidas traen frente y cabe dentro del mueble', () => {
    for (const t of TEMPLATES) {
      if (t.key === 'cocina' || t.key === 'disenador') continue
      const v = defaultValues(t)
      const [W, H] = t.dims(v)
      if (!(W > 0 && H > 0)) continue
      const b = buildBase({ key: t.key, values: v, opts: defaultOpts(DEFAULT_CONFIG, t) }, DEFAULT_CONFIG)
      expect(b.front, t.key).toBeDefined()
      for (const p of b.front!) {
        expect(Number.isFinite(p.x + p.y + p.w + p.h), t.key).toBe(true)
        expect(p.w > 0 && p.h > 0, `${t.key} tamaño`).toBe(true)
        expect(p.x >= -1 && p.y >= -1 && p.x + p.w <= W + 1 && p.y + p.h <= H + 1, `${t.key} se sale: ${JSON.stringify(p)} en ${W}×${H}`).toBe(true)
      }
    }
  })
})
