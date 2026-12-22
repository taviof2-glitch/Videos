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

  it('da el mismo acomodo de siempre: las obras a medio cortar y el nido dependen de eso', () => {
    const r = (fast: boolean, o = {}) => { const l = optimize(closet, all(closet), sheet, false, fast, o); return [l.sheets.length, l.cutCount, l.cutM, l.tried, l.sheets.map((s) => s.placed.reduce((a, p) => (a * 31 + p.i + p.x + p.y * 7) % 1000003, 0)).join()] }
    expect([r(true), r(false), r(true, { dir: 'largo', stock: [{ l: 1200, a: 600, q: 1 }], stockRefile: 0 })]).toMatchInlineSnapshot(`
      [
        [
          4,
          48,
          39.8,
          150,
          "701710,928882,942365,151032",
        ],
        [
          4,
          48,
          39.8,
          153,
          "701710,928882,942365,151032",
        ],
        [
          5,
          47,
          45.5,
          45,
          "907,324934,167977,562810,283122",
        ],
      ]
    `)
  })

  it('los retazos chicos no cuentan', () => {
    expect(usefulOffcuts([{ w: 80, h: 900 }, { w: 400, h: 1200 }, { w: 250, h: 250 }])).toEqual([{ w: 1200, h: 400 }])
  })
})

import { cutSize, fmtLen, newPiece, newProject, planDxf, planLightburn, quoteProject, toMm, DEFAULT_PRICES } from './cutProject'
import { DEFAULT_CONFIG } from './quoter'

describe('opciones del despiece', () => {
  const sheet = { l: 2440, a: 1220, sierra: 4, refile: 10 }
  const mk = (rows: [number, number, number][]): BPiece[] => rows.map(([l, a, q], i) => ({ n: `P${i + 1}`, l, a, q, e: '----' }))
  const all = (p: BPiece[]) => p.map((_, i) => i)
  const set = mk([[1100, 580, 6], [760, 380, 10], [400, 200, 14]])

  it('«no girar» por pieza se respeta', () => {
    const r = optimize(set, all(set), sheet, false, false, { lock: [true, false, true] })
    for (const q of r.sheets.flatMap((s) => s.placed)) if (q.i !== 1) expect(q.rot).toBe(false)
    expect(r.sheets.flatMap((s) => s.placed)).toHaveLength(30)
  })
  it('una pieza fija que solo cabe girada no cabe', () => {
    const tall = mk([[1000, 2000, 1]])
    expect(optimize(tall, [0], sheet, false).tooBig).toEqual([])
    expect(optimize(tall, [0], sheet, false, false, { lock: [true] }).tooBig).toEqual([0])
  })
  it('cada pieza elige: girada, sin girar o como caiga (manda sobre la veta)', () => {
    const r = optimize(set, all(set), sheet, true, false, { turn: ['cruz', 'largo', 'libre'] })
    const placed = r.sheets.flatMap((s) => s.placed)
    expect(placed).toHaveLength(30)
    expect(placed.filter((q) => q.i === 0).every((q) => q.rot && q.w === 580 && q.h === 1100)).toBe(true)
    expect(placed.filter((q) => q.i === 1).every((q) => !q.rot)).toBe(true)
    // Girada a fuerza y no cabe atravesada: no cabe.
    const long = mk([[2000, 500, 1]])
    expect(optimize(long, [0], sheet, false, false, { turn: ['cruz'] }).tooBig).toEqual([0])
    // Material con veta pero la pieza «como caiga»: sí puede ir girada.
    const tall = mk([[1000, 2000, 1]])
    expect(optimize(tall, [0], sheet, true).tooBig).toEqual([0])
    expect(optimize(tall, [0], sheet, true, false, { turn: ['libre'] }).tooBig).toEqual([])
  })
  it('sentido del corte: a lo largo todos los cortes completos van horizontales', () => {
    const r = optimize(set, all(set), sheet, false, false, { dir: 'largo' })
    expect(r.sheets.flatMap((s) => s.placed)).toHaveLength(30)
    // El primer corte de cada hoja cruza todo el largo útil.
    for (const c of r.cuts) expect(c.some((x) => x.y1 === x.y2 && Math.abs(x.x2 - x.x1) === 2420)).toBe(true)
  })
  it('menos cortes: no usa más hojas y no corta más metros', () => {
    const a = optimize(set, all(set), sheet, false), b = optimize(set, all(set), sheet, false, false, { goal: 'cortes' })
    expect(b.sheets.length).toBeLessThanOrEqual(a.sheets.length)
    expect(b.cutM).toBeLessThanOrEqual(a.cutM)
  })
  it('usa primero los retazos y no los cuenta como hoja', () => {
    const small = mk([[500, 300, 2]])
    const r = optimize(small, [0], sheet, false, false, { stock: [{ l: 1200, a: 400, q: 1 }] })
    expect(r.sheets).toHaveLength(1)
    expect(r.sheets[0].size).toEqual({ l: 1200, a: 400 })
    for (const q of r.sheets[0].placed) { expect(q.x + q.w).toBeLessThanOrEqual(1190); expect(q.y + q.h).toBeLessThanOrEqual(390) }
    const p = newProject(DEFAULT_CONFIG)
    p.materials[0].stock = [{ l: 1200, a: 400, q: 1 }]
    p.pieces = [newPiece(p.materials[0].id, { l: 500, a: 300, qty: 2 })]
    const q = quoteProject(p, DEFAULT_PRICES, 4, 10)
    expect(q.plans[0].sheets).toBe(0)
    expect(q.plans[0].stockUsed).toBe(1)
    expect(q.boardsCents).toBe(0)
    expect(planDxf(q, () => 1)).toContain('retazo')
    const svg = planLightburn(q, () => 7)
    expect(svg).toContain('stroke="#FF0000"')
    expect(svg).toMatch(/width="\d+mm"/)
    expect(svg).toContain('>7 · ')
  })
  it('descontar el canto y unidades', () => {
    const x = { l: 700, a: 400, c1: 'G', c2: 'G', l1: 'D', l2: '' } as const
    expect(cutSize({}, x)).toEqual({ l: 700, a: 400 })
    expect(cutSize({ descCanto: true }, x)).toEqual({ l: 699.5, a: 396 })
    expect(cutSize({ descCanto: true, cantoGmm: 1 }, x)).toEqual({ l: 699.5, a: 398 })
    expect(fmtLen(1220, 'cm')).toBe('122')
    expect(fmtLen(1220, 'in')).toBe('48.03')
    expect(toMm(48, 'in')).toBe(1219.2)
    expect(toMm(56.5, 'cm')).toBe(565)
  })
  it('el giro elegido en la pieza llega al acomodo', () => {
    const p = newProject(DEFAULT_CONFIG)
    p.pieces = [newPiece(p.materials[0].id, { l: 1000, a: 500, qty: 1, giro: 'cruz' })]
    expect(quoteProject(p, DEFAULT_PRICES, 4, 10).plans[0].layout.sheets[0].placed[0]).toMatchObject({ rot: true, w: 500, h: 1000 })
    p.pieces[0].giro = 'largo'
    expect(quoteProject(p, DEFAULT_PRICES, 4, 10).plans[0].layout.sheets[0].placed[0]).toMatchObject({ rot: false, w: 1000, h: 500 })
  })
  it('corte por metro de sierra se suma al servicio', () => {
    const p = newProject(DEFAULT_CONFIG)
    p.pieces = [newPiece(p.materials[0].id, { l: 700, a: 400, qty: 4 })]
    const a = quoteProject(p, DEFAULT_PRICES, 4, 10), b = quoteProject(p, { ...DEFAULT_PRICES, corteM: 10 }, 4, 10)
    expect(b.corteCents - a.corteCents).toBe(Math.round(a.cutM * 10 * 100))
  })
})
