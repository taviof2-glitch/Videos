import { describe, expect, it } from 'vitest'
import type { BPiece } from '../data/bases'
import { pieceCodes, planSheets, sawSteps } from '../data/sheetPlan'
import { pieceSvg, sheetSvg } from './sheetSvg'

const HOJA = { l: 2440, a: 1220, sierra: 2, refile: 0 }
const L: [number, number, number][] = [[720, 560, 2], [868, 560, 2], [868, 540, 1], [868, 100, 2], [715, 397, 2], [2000, 560, 2], [868, 450, 4], [700, 180, 4], [430, 180, 4], [1200, 600, 1], [715, 297, 2], [300, 560, 2], [1764, 100, 2], [600, 350, 3], [450, 350, 3]]
const lista = (x: [number, number, number][]): BPiece[] => x.map(([l, a, q], i) => ({ n: `P${i}`, l, a, q, e: '----' }))
/** Listas revueltas, siempre las mismas. */
const revueltas = (n: number) => { let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; const Ls = [300, 430, 600, 720, 868, 1200, 1764, 2000], As = [30, 50, 70, 100, 180, 297, 350, 450, 560]; return Array.from({ length: n }, () => lista(Array.from({ length: 6 + Math.floor(r() * 10) }, () => [Ls[Math.floor(r() * Ls.length)], As[Math.floor(r() * As.length)], 1 + Math.floor(r() * 5)]))) }
const draw = (pieces: BPiece[], veta: boolean, o: Parameters<typeof sheetSvg>[3]) => {
  const plan = planSheets(pieces, pieces.map((_, i) => i), HOJA, { veta }), cods = pieceCodes(pieces)
  return plan.sheets.map((s, si) => ({ s, cods, svg: sheetSvg({ material: { id: 'm', l: 2440, a: 1220, veta }, pieces, layout: plan }, si, cods, o) }))
}

describe('dibujo de la hoja', () => {
  it('ninguna pieza sale sin su letra: adentro, o en el margen con una línea', () => {
    let guias = 0
    for (const pieces of [lista(L), ...revueltas(40)]) for (const veta of [false, true]) for (const o of [{ min: 84 }, { min: 54, parada: true }, { min: 36 }]) {
      for (const { s, cods, svg } of draw(pieces, veta, o)) {
        const letras = [...svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)"[^>]*font-size="([\d.]+)" data-cod="(\d+)"[^>]*>([^<]*)</g)]
        expect(letras.map((m) => Number(m[4])).sort((a, b) => a - b)).toEqual(s.placed.map((_, j) => j))
        for (const m of letras) expect(m[5].split(' · ')[0]).toBe(cods[s.placed[Number(m[4])].i])
        // Las de afuera traen su línea.
        const [, , vw] = /viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+)/.exec(svg)!.slice(0).map(Number)
        expect(vw).not.toBe(0)
        const W = o.parada ? 1220 : 2440, afuera = letras.filter((m) => Number(m[1]) < 0 || Number(m[1]) > W).map((m) => m[4]).sort()
        expect([...svg.matchAll(/data-guia="(\d+)"/g)].map((m) => m[1]).sort()).toEqual(afuera)
        guias += afuera.length
        // Las letras del margen no se enciman.
        for (const lado of [0, 1]) { const ys = letras.filter((m) => (lado ? Number(m[1]) > W : Number(m[1]) < 0)).map((m) => [Number(m[2]), Number(m[3])]).sort((a, b) => a[0] - b[0]); ys.slice(1).forEach(([y, fs], i) => expect(y - ys[i][0]).toBeGreaterThanOrEqual(fs * 0.95)) }
      }
    }
    expect(guias).toBeGreaterThan(20)
  })
  it('dibuja cantos, ranura, cazoletas y veta, también de pie', () => {
    const pieces = [{ n: 'Puerta', l: 700, a: 400, q: 1, e: 'GG-D' as const, ranura: true, caz: 2 }]
    for (const parada of [false, true]) {
      const [{ svg }] = draw(pieces, true, { min: 40, parada })
      expect(svg.match(/stroke="#d2691e"/g)).toHaveLength(2)
      expect(svg.match(/stroke="#1f8a4c"/g)).toHaveLength(1)
      expect(svg.match(/data-ranura/g)).toHaveLength(1)
      expect(svg.match(/data-caz/g)).toHaveLength(2)
      expect(svg).toContain('#8a5a2b')
    }
  })
  it('sin refilado el primer paso no pide refilar', () => {
    const [{ s }] = draw(lista(L), false, {})
    expect(sawSteps(s, HOJA)[0].guia).toBe(0)
  })
  it('la etiqueta lleva la pieza con sus cantos', () => {
    expect(pieceSvg({ l: 700, a: 400, e: 'D--G' }).match(/<line/g)).toHaveLength(2)
  })
})
