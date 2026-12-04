import { describe, expect, it } from 'vitest'
import { packSimple, type BPiece } from './bases'
import { optimize, usefulOffcuts } from './cutOptimizer'

const sheet = { l: 2440, a: 1220, sierra: 4, refile: 10 }
const mk = (rows: [number, number, number][]): BPiece[] => rows.map(([l, a, q], i) => ({ n: `P${i + 1}`, l, a, q, e: '----' }))
const all = (p: BPiece[]) => p.map((_, i) => i)

describe('optimizador del despiece', () => {
  const closet = mk([[2000, 560, 2], [868, 560, 4], [2000, 430, 2], [800, 400, 6], [560, 300, 5], [700, 150, 8], [1200, 100, 4]])

  it('acomoda todas las piezas sin encimarlas ni salirse de la hoja', () => {
    const r = optimize(closet, all(closet), sheet, false)
    expect(r.sheets.flatMap((s) => s.placed)).toHaveLength(closet.reduce((s, p) => s + p.q, 0))
    for (const s of r.sheets) {
      for (const a of s.placed) {
        expect(a.x).toBeGreaterThanOrEqual(10); expect(a.y).toBeGreaterThanOrEqual(10)
        expect(a.x + a.w).toBeLessThanOrEqual(2430); expect(a.y + a.h).toBeLessThanOrEqual(1210)
        for (const b of s.placed) if (a !== b) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true)
      }
    }
  })

  it('nunca usa más hojas que el acomodo sencillo', () => {
    for (const set of [closet, mk([[1200, 600, 7], [900, 450, 9], [500, 350, 11]]), mk([[2400, 300, 5], [1100, 580, 6], [760, 380, 10], [400, 200, 14]])]) {
      expect(optimize(set, all(set), sheet, false).sheets.length).toBeLessThanOrEqual(packSimple(set, all(set), sheet, false).sheets.length)
      expect(optimize(set, all(set), sheet, true).sheets.length).toBeLessThanOrEqual(packSimple(set, all(set), sheet, true).sheets.length)
    }
  })

  it('con veta no gira las piezas', () => {
    const r = optimize(closet, all(closet), sheet, true)
    expect(r.sheets.flatMap((s) => s.placed).some((p) => p.rot)).toBe(false)
  })

  it('avisa de la pieza que no cabe y cuenta los cortes', () => {
    const set = mk([[2600, 400, 1], [1000, 500, 2]])
    const r = optimize(set, all(set), sheet, false)
    expect(r.tooBig).toEqual([0])
    expect(r.cutCount).toBeGreaterThan(0)
    expect(r.cutM).toBeGreaterThan(0)
    expect(r.tried).toBeGreaterThan(10)
  })

  it('los retazos chicos no cuentan', () => {
    expect(usefulOffcuts([{ w: 80, h: 900 }, { w: 400, h: 1200 }, { w: 250, h: 250 }])).toEqual([{ w: 1200, h: 400 }])
  })
})
