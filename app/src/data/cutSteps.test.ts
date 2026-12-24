import { describe, expect, it } from 'vitest'
import type { BPiece } from './bases'
import { beamSteps } from './cutBeam'
import { blockSteps } from './cutBlocks'
import { optimize, type OptLayout, type OptOpts } from './cutOptimizer'
import { makeRuin } from './cutRuin'
import { drain, searchCuts, searchSteps } from './cutSearch'
import { countIn, freshBin, freeIn, type Bin, type Size } from './cutTree'
import { checkPlan, improvePlan, planSheets } from './sheetPlan'

const k = (w: number, h: number, n = 1, turn = false): Size => ({ w, h, n, keep: true, turn })
const hojas = (n: number, w = 100, h = 100) => Array.from({ length: n }, () => freshBin(w, h, -1))
const cuantas = (l: Size[]) => l.map((x) => x.n)
const van = (bins: Bin[], l: Size[]) => countIn(bins, l.map(() => 0))
const arbol = (l: Size[], bins: Bin[], o: Partial<Parameters<typeof beamSteps>[3]> = {}) => drain(beamSteps(l, cuantas(l), bins, { budget: 1e6, dirs: [false, true], guide: 0.02, first: true, ...o })).value
const bloques = (l: Size[], bins: Bin[]) => drain(blockSteps(l, cuantas(l), bins, { width: 50, big: 2, dirs: [true, false] })).value
const quitar = (l: Size[], bins: Bin[], loose = false) => drain(makeRuin(l, bins.length, null, 5000, 7).solve(bins, cuantas(l), { budget: 3000, loose })).value

describe('las tres búsquedas del acomodo', () => {
  const rompecabezas = [k(60, 100), k(40, 30, 2), k(25, 40), k(15, 40), k(100, 50, 2)]
  it('arman un rompecabezas sin que sobre nada', () => {
    for (const bins of [arbol(rompecabezas, hojas(2)).bins, bloques(rompecabezas, hojas(2)).bins, quitar(rompecabezas, hojas(2))!, quitar(rompecabezas, hojas(2), true)!]) {
      expect(van(bins, rompecabezas)).toEqual(cuantas(rompecabezas))
      expect(bins.reduce((a, b) => a + freeIn(b.root), 0)).toBe(0)
    }
  })
  it('no giran lo que no se puede girar', () => {
    const fija = [k(50, 120)], libre = [k(50, 120, 1, true)], hoja = () => hojas(1, 120, 100)
    expect([arbol(fija, hoja()).full, bloques(fija, hoja()).full, !!quitar(fija, hoja())]).toEqual([false, false, false])
    expect([arbol(libre, hoja()).full, bloques(libre, hoja()).full, !!quitar(libre, hoja())]).toEqual([true, true, true])
  })
  it('si no cabe todo, dicen qué faltó y meten lo más que se puede', () => {
    const l = [k(60, 100), k(50, 100), k(40, 100)], a = arbol(l, hojas(1), { limit: 30000 })
    expect([a.full, a.left, van(a.bins, l)]).toEqual([false, [0, 1, 0], [1, 0, 1]])
    // Los bloques dejan de buscar en cuanto ya no puede caber todo, pero lo que falta siempre cuadra con lo puesto.
    const g = [k(60, 80, 3), k(30, 20, 2)], b = bloques(g, hojas(2))
    expect(b.full).toBe(false)
    expect(van(b.bins, g).map((x, i) => x + b.left[i])).toEqual(cuantas(g))
  })
  it('se saltan el retazo donde no cabe nada, y salen igual siempre', () => {
    const l = [k(60, 90, 3), k(35, 55, 4, true), k(20, 70, 3)], b = () => [freshBin(10, 10, 0), ...hojas(4)]
    const r = arbol(l, b(), { stock: 1, first: false })
    expect(r.full).toBe(true)
    expect(van([r.bins[0]], l)).toEqual([0, 0, 0])
    expect(arbol(l, b(), { stock: 1, first: false })).toEqual(r)
    expect(bloques(l, b())).toEqual(bloques(l, b()))
    expect(quitar(l, b())).toEqual(quitar(l, b()))
  })
})

describe('la búsqueda completa', () => {
  const hoja = { l: 3050, a: 1525, sierra: 2, refile: 0 }
  const lista = (m: number[][]): BPiece[] => m.map(([l, a, q], i) => ({ n: `P${i}`, l, a, q, e: 18 }) as unknown as BPiece)
  const nuevas = (l: OptLayout) => l.sheets.filter((s) => !s.size).length
  it('un escritorio con librero que siempre salía en 3 hojas sale en 2', async () => {
    const p = lista([[2200, 430, 4], [1380, 430, 2], [1380, 300, 2], [1380, 250, 2], [1380, 250, 4]]), idx = p.map((_, i) => i)
    const antes = planSheets(p, idx, hoja), r = await improvePlan(p, idx, hoja, antes)
    expect([nuevas(antes), nuevas(r), r.optimo]).toEqual([3, 2, true])
    expect(checkPlan(r, p, idx, hoja)).toEqual([])
  }, 20000)
  it('si se le pide terminar en cualquier momento, regresa algo completo y no peor que lo que ya había', () => {
    const p = lista([[1100, 480, 4], [760, 480, 6], [900, 300, 7], [1764, 100, 5], [564, 330, 6], [396, 180, 12]]), idx = p.map((_, i) => i)
    const o: OptOpts = { exacto: true, stock: [{ l: 1200, a: 600, q: 1 }] }, start = optimize(p, idx, hoja, false, true, o)
    const piezas = (l: OptLayout) => l.sheets.flatMap((s) => s.placed.map((x) => x.i)).sort((a, b) => a - b)
    const correr = (pausas: number) => { const g = searchSteps(p, idx, hoja, false, start, { ...o, rounds: 2000 }); let n = 0, r = g.next(false); while (!r.done) r = g.next(++n > pausas); return { l: r.value, n } }
    const todo = correr(Infinity)
    for (let i = 0; i <= 8; i++) {
      const { l, n } = correr(Math.floor((todo.n * i) / 8))
      expect(piezas(l)).toEqual(piezas(start))
      expect(nuevas(l)).toBeLessThanOrEqual(nuevas(start))
      expect(checkPlan(l, p, idx, hoja, o)).toEqual([])
      // Se detiene pronto: no sigue con los demás pasos.
      expect(n - Math.floor((todo.n * i) / 8)).toBeLessThan(20)
    }
  }, 60000)
  it('da lo mismo dos veces', () => {
    const p = lista([[800, 600, 5], [500, 350, 9], [1200, 250, 4]]), idx = [0, 1, 2]
    const una = () => searchCuts(p, idx, hoja, true, null, { rounds: 1500, exacto: true })
    expect(una()).toEqual(una())
  }, 20000)
})
