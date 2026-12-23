import { describe, expect, it } from 'vitest'
import type { BPiece } from '../../data/bases'
import { newMaterial, newPiece, pricesOf, quoteProject } from '../../data/cutProject'
import { checkPlan, pieceCodes, sawSteps } from '../../data/sheetPlan'
import { enSuLugar, lasCortadas, lectorDe, nombreHoja, type Grupo } from './Hojas'

const L: [number, number, number][] = [[720, 560, 2], [868, 560, 2], [868, 540, 1], [868, 100, 2], [715, 397, 2], [2000, 560, 2], [868, 450, 4], [700, 180, 4], [430, 180, 4], [1200, 600, 1], [715, 297, 2], [300, 560, 2], [1764, 100, 2], [600, 350, 3], [450, 350, 3]]
const pieces: BPiece[] = L.map(([l, a, q], i) => ({ n: `P${i}`, l, a, q, e: '----' }))
const grupo = (p: BPiece[], cortadas?: Grupo['cortadas']): Grupo => ({ id: 'm', nombre: 'M', pieces: p, idx: p.map((_, i) => i), spec: { l: 2440, a: 1220, sierra: 2, refile: 0 }, opts: { veta: false }, cods: pieceCodes(p), cortadas })

describe('hojas ya cortadas', () => {
  const plan = lectorDe(grupo(pieces))(), n = 2, sheet = plan.sheets[n]
  const mas: BPiece[] = [...pieces, { n: 'Nueva', l: 900, a: 500, q: 3, e: '----' }, { n: 'Otra', l: 400, a: 300, q: 2, e: '----' }]
  it('conserva su número, sus lugares y sus piezas al agregar 5 más', async () => {
    const g = grupo(mas, [{ n, sheet }]), l = lectorDe(g)
    for (const p of [l(), await l.mejora()]) {
      const x = enSuLugar(p, g.cortadas)
      expect(x.sheets[n].placed).toEqual(sheet.placed)
      expect([...lasCortadas(x, g.cortadas).keys()]).toEqual([n])
      expect(checkPlan(x, mas, g.idx, g.spec, { ...g.opts, fijas: [sheet] })).toEqual([])
      expect(x.cuts).toHaveLength(x.sheets.length)
    }
  })
  it('marcar una hoja no mueve el acomodo que se ve', () => {
    const g = grupo(pieces, [{ n, sheet }]), l = lectorDe(g), slot = l.paraGuardar(plan)
    expect(l.guardado({ at: '', tablero: slot })?.sheets).toEqual(plan.sheets)
  })
  it('las cuentas usan el mismo acomodo, con la hoja cortada', () => {
    const cfg = { esp: 15, hojaL: 2440, hojaA: 1220, hoja: 500 }, m = newMaterial(cfg)
    const g = grupo(mas, [{ n, sheet }]), p = enSuLugar(lectorDe(g)(), g.cortadas)
    const lista = mas.map((x) => newPiece(m.id, { name: x.n, l: x.l, a: x.a, qty: x.q, fiel: true }))
    const q = quoteProject({ id: 'x', name: '', customer: '', updatedAt: '', materials: [m], pieces: lista, sheetPlan: { at: '', tablero: lectorDe(grupo(mas)).paraGuardar(p) } }, pricesOf({}), 2, 0)
    expect(q.plans[0].layout.sheets).toEqual(p.sheets)
  })
  it('dos hojas iguales: solo queda marcada la que se cortó', () => {
    const dos = grupo([{ n: 'T', l: 2440, a: 1220, q: 3, e: '----' }]), x = lectorDe(dos)()
    expect([...lasCortadas(x, [{ n: 1, sheet: x.sheets[1] }]).keys()]).toEqual([1])
  })
  it('los retazos se cuentan aparte de las hojas', () => {
    const s = { placed: [], usedPct: 0, free: [] }
    expect([0, 1, 2].map((i) => nombreHoja({ sheets: [{ ...s, size: { l: 1, a: 1 } }, s, s] }, i))).toEqual(['Retazo 1', 'Hoja 1', 'Hoja 2'])
  })
  it('cada paso de la sierra dice su guía y sus piezas', () => {
    for (const s of plan.sheets) for (const x of sawSteps(s, grupo(pieces).spec).slice(1)) { expect(x.guia).toBeGreaterThan(0); expect(x.piezas.length).toBeGreaterThan(0) }
  })
})
