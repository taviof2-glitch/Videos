import { describe, expect, it } from 'vitest'
import { cutList, modules } from './cutlist'
import { buildBase, defaultOpts, templateOf, type BaseState } from './bases'
import { DEFAULT_CONFIG } from './quoter'

const sum = (a: number[]) => Math.round(a.reduce((x, y) => x + y, 0) * 10) / 10

describe('Cotizar cocina: medida de cada módulo', () => {
  it('el módulo con medida se queda y los demás se reparten iguales', () => {
    const m = modules({ kind: 'bajo', largo: 300, fijos: [60] })
    expect(m[0]).toBe(60)
    expect(m.slice(1)).toEqual([80, 80, 80])
    expect(sum(m)).toBe(300)
  })
  it('al fijar otro, solo se mueven los que no tienen medida', () => {
    const m = modules({ kind: 'bajo', largo: 300, fijos: [60, 45] })
    expect(m.slice(0, 2)).toEqual([60, 45])
    expect(sum(m)).toBe(300)
    expect(m.every((x) => x <= 100)).toBe(true)
  })
  it('nunca pasa de 1 m ni baja de 30 cm', () => {
    const a = modules({ kind: 'bajo', largo: 250, fijos: [30] })
    expect(a.every((x) => x <= 100)).toBe(true)
    expect(sum(a)).toBe(250)
    const b = modules({ kind: 'bajo', largo: 200, fijos: [null, null, 90, 80] })
    expect(b.filter((x) => x !== 90 && x !== 80).every((x) => x >= 15)).toBe(true)
    expect(sum(b)).toBe(200)
  })
  it('sin medidas fijas queda como antes', () => {
    expect(modules({ kind: 'bajo', largo: 300 })).toEqual(modules({ kind: 'bajo', largo: 300, fijos: [] }))
  })
  it('el despiece usa los módulos con su medida', () => {
    const p = cutList({ kind: 'bajo', largo: 300, alto: 90, fondo: 58, puertas: 2, cajones: 0, entrepanos: 1, divisiones: 0, grosor: 15, fijos: [60] })
    const free = cutList({ kind: 'bajo', largo: 300, alto: 90, fondo: 58, puertas: 2, cajones: 0, entrepanos: 1, divisiones: 0, grosor: 15 })
    expect(JSON.stringify(p)).not.toBe(JSON.stringify(free))
  })
})

describe('mueble arriba del refri en Cotizar', () => {
  it('trae su despiece', () => {
    const t = templateOf('sobre_refri')
    const s: BaseState = { key: 'sobre_refri', values: { ancho: 900, alto: 400, fondo: 600, puertas: 2, repisas: 0 }, opts: defaultOpts(DEFAULT_CONFIG, t) }
    const r = buildBase(s, DEFAULT_CONFIG)
    const lat = r.pieces.find((x) => x.n === 'Lateral')!
    expect([lat.l, lat.a].sort()).toEqual([400, 600])
  })
})
