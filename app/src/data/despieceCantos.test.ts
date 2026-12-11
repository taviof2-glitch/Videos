import { describe, expect, it } from 'vitest'
import { cmEdges, edgeText, TEMPLATES, calcBase, defaultOpts, defaultValues } from './bases'
import { cutList, DEFAULT_SPECS, type FurnitureKind } from './cutlist'
import { fromCutPieces } from './labels'
import { DEFAULT_NIDO } from './nido'
import { DEFAULT_CONFIG, NIDO_KEY } from './quoter'
import { shopData } from './workshop'
import type { Business, Quote } from './types'

describe('cantos del despiece por medidas', () => {
  it('cada tipo de pieza trae su canto', () => {
    expect(cmEdges('Puerta')).toBe('GGGG')
    expect(cmEdges('Frente de cajón')).toBe('GGGG')
    expect(cmEdges('Costado')).toBe('D---')
    expect(cmEdges('Entrepaño')).toBe('D---')
    expect(cmEdges('Cubierta')).toBe('G-GG')
    expect(cmEdges('Fondo')).toBe('----')
    expect(cmEdges('Costado', 'fondo')).toBe('----')
  })
  it('todos los muebles por medidas salen con cantos en lo que se ve', () => {
    for (const k of Object.keys(DEFAULT_SPECS) as FurnitureKind[]) {
      const ps = fromCutPieces(cutList(DEFAULT_SPECS[k]))
      expect(ps.length, k).toBeGreaterThan(0)
      expect(ps.some((p) => edgeText(p.e) !== ''), k).toBe(true)
      for (const p of ps.filter((x) => x.mdf)) expect(p.e, `${k} ${p.n}`).toBe('----')
    }
  })
  it('todos los muebles de Bases dan piezas con medida estándar', () => {
    for (const t of TEMPLATES) {
      if (t.key === 'cocina' || t.key === 'disenador') continue
      const ps = calcBase({ key: t.key, values: defaultValues(t), opts: defaultOpts(DEFAULT_CONFIG, t) }, DEFAULT_CONFIG).built.pieces
      expect(ps.length, t.key).toBeGreaterThan(0)
    }
  })
})

describe('despiece del taller', () => {
  const biz = { id: 'b', name: 'x' } as Business
  const base = { q: 1, suave: true, pint: false, cub: false, km: 0, xmat: 0, xhrs: 0, desc: '', delivery: '', iva: false, costCents: 0 }
  it('la base de cama entra con sus piezas de tablero', () => {
    const q = { quoter: { ...base, type: NIDO_KEY, q: 2, nido: DEFAULT_NIDO } } as unknown as Quote
    const one = shopData({ quoter: { ...base, type: NIDO_KEY, nido: DEFAULT_NIDO } } as unknown as Quote, biz).pieces.reduce((a, p) => a + p.q, 0)
    const two = shopData(q, biz).pieces.reduce((a, p) => a + p.q, 0)
    expect(one).toBeGreaterThan(0)
    expect(two).toBe(one * 2)
  })
  it('los productos extra de la cotización también entran', () => {
    const line = { form: { type: 'closet', q: 1, med: DEFAULT_SPECS.closet } }
    const q = { quoter: { ...base, type: 'otro', lines: [line] } } as unknown as Quote
    const ps = shopData(q, biz).pieces
    expect(ps.length).toBeGreaterThan(0)
    expect(ps.some((p) => /^Costado/.test(p.n) && p.e === 'D---')).toBe(true)
  })
})
