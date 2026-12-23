import { describe, expect, it } from 'vitest'
import type { BPiece, SheetSpec } from './bases'
import { movePiece, snapSpots, type SheetMove } from './sheetEdit'
import { checkPlan, planSheets, sawSteps, type PlanOpts, type SheetPlan } from './sheetPlan'

const HOJA: SheetSpec = { l: 2440, a: 1220, sierra: 2, refile: 0 }
const mk = (rows: number[][]): BPiece[] => rows.map(([l, a, q], i) => ({ n: `P${i + 1}`, l, a, q, e: '----' }))
const all = (p: BPiece[]) => p.map((_, i) => i)
const rng = (s: number) => () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
/** Plan armado a mano: cada hoja es una lista de [pieza, x, y, girada]. */
function plan(pieces: BPiece[], sheets: [number, number, number, boolean?][][], spec = HOJA): SheetPlan {
  const fijas = sheets.map((l) => ({ usedPct: 0, free: [], placed: l.map(([i, x, y, rot = false]) => ({ i, x, y, w: rot ? pieces[i].a : pieces[i].l, h: rot ? pieces[i].l : pieces[i].a, rot })) }))
  return { ...planSheets(pieces, all(pieces), spec, { fijas }), bound: 1 }
}
const ok = (r: ReturnType<typeof movePiece>) => { if ('error' in r) throw new Error(r.error); return r.plan }
const no = (r: ReturnType<typeof movePiece>) => ('error' in r ? r.error : 'se aceptó')
const mm2 = (l: { w: number; h: number }[]) => l.reduce((s, b) => s + b.w * b.h, 0)

describe('movePiece', () => {
  const P = mk([[720, 560, 2], [400, 300, 1]])
  const base = () => plan(P, [[[0, 0, 0], [0, 722, 0]], [[1, 0, 0]]])
  const m = (x: Partial<SheetMove>): SheetMove => ({ de: 1, pieza: 0, a: 0, x: 1444, y: 0, girar: false, ...x })

  it('pasa la pieza a la otra hoja, quita la hoja vacía y rehace sobrantes y cortes', () => {
    const p = base(), antes = JSON.stringify(p), q = ok(movePiece(p, m({}), P, HOJA))
    expect(JSON.stringify(p)).toBe(antes)
    expect(q.sheets).toHaveLength(1)
    expect(q).toMatchObject({ aMano: true, terminado: true, optimo: true, motor: 2 })
    expect(q.sheets[0].usedPct).toBe(Math.round((mm2(q.sheets[0].placed) / (2440 * 1220)) * 100))
    expect(q.cuts).toHaveLength(1)
    expect(q.cutCount).toBe(sawSteps(q.sheets[0], HOJA).length - 1)
    expect(checkPlan(q, P, all(P), HOJA)).toEqual([])
    // El sobrante de abajo queda entero.
    expect(Math.max(...q.sheets[0].free.map((f) => f.w * f.h))).toBe(2440 * (1220 - 562))
  })
  it('la gira y abre hoja nueva', () => {
    const q = ok(movePiece(base(), m({ de: 0, pieza: 1, a: 2, x: 0, y: 0, girar: true }), P, HOJA))
    expect(q.sheets).toHaveLength(3)
    expect(q.sheets[2].placed[0]).toMatchObject({ w: 560, h: 720, rot: true })
    expect(q.optimo).toBe(false)
    // Y regresa a como estaba.
    expect(ok(movePiece(q, m({ de: 2, x: 722, y: 0, girar: true }), P, HOJA)).sheets[0].placed).toEqual(base().sheets[0].placed)
  })
  it('dice por qué no: encimada, sin lugar para el disco, fuera de la hoja o un lugar que no existe', () => {
    expect(no(movePiece(base(), m({ x: 100, y: 100 }), P, HOJA))).toBe('«P2» queda encima de «P1».')
    expect(no(movePiece(base(), m({ x: 1443 }), P, HOJA))).toContain('no cabe el disco')
    for (const x of [{ x: 2100 }, { x: -5 }, { y: 1000 }]) expect(no(movePiece(base(), m(x), P, HOJA))).toContain('se sale de la hoja')
    expect(no(movePiece(base(), m({ x: 5 , y: 562 }), P, { ...HOJA, refile: 10 }))).toContain('se sale de la hoja')
    for (const x of [{ a: 3 }, { a: -1 }, { x: NaN }]) expect(no(movePiece(base(), m(x), P, HOJA))).toBe('Ese lugar no existe.')
    for (const x of [{ de: 9 }, { pieza: 7 }]) expect(no(movePiece(base(), m(x), P, HOJA))).toBe('Esa pieza ya no está ahí.')
  })
  it('no gira con veta, ni la que está sujeta, ni la atravesada; la que manda «libre» sí', () => {
    const g = m({ girar: true })
    for (const o of [{ veta: true }, { lock: [false, true] }, { turn: [undefined, 'largo'] }] as PlanOpts[]) expect(no(movePiece(base(), g, P, HOJA, o))).toContain('no se puede girar')
    const cruz = plan(P, [[[0, 0, 0], [0, 722, 0]], [[1, 0, 0, true]]])
    expect(no(movePiece(cruz, g, P, HOJA, { turn: [undefined, 'cruz'] }))).toContain('no se puede girar')
    expect(ok(movePiece(base(), g, P, HOJA, { veta: true, turn: [undefined, 'libre'] })).sheets[0].placed[2].rot).toBe(true)
  })
  it('no acepta un remolino: caben, pero no salen con cortes de lado a lado', () => {
    const R = mk([[700, 300, 4], [300, 300, 1]])
    // Cuatro alrededor de un hueco; la cuarta cierra el remolino.
    const p = plan(R, [[[0, 0, 0], [0, 702, 0, true], [0, 302, 702]], [[0, 0, 0, true]], [[1, 0, 0]]])
    expect(no(movePiece(p, { de: 1, pieza: 0, a: 0, x: 0, y: 302, girar: false }, R, HOJA))).toBe('Ahí no sale con cortes de lado a lado.')
  })
  it('no toca las hojas fijas, y sí las demás', () => {
    const p = base(), o: PlanOpts = { fijas: [p.sheets[0]] }
    expect(no(movePiece(p, m({}), P, HOJA, o))).toContain('está fija')
    expect(no(movePiece(p, m({ de: 0, a: 1, x: 402 }), P, HOJA, o))).toContain('está fija')
    expect(ok(movePiece(p, m({ a: 1, x: 500, y: 500 }), P, HOJA, o)).sheets[0]).toEqual(p.sheets[0])
  })
  it('un hueco más delgado que el disco se cierra solo contra la orilla', () => {
    expect(ok(movePiece(base(), m({ a: 1, x: 1, y: 1.5 }), P, HOJA)).sheets[1].placed[0]).toMatchObject({ x: 0, y: 0 })
  })
  it('conserva las piezas que no cupieron y no se rinde con décimas ni pulgadas', () => {
    const T = mk([[720.55, 558.8, 2], [3000, 400, 1], [609.6, 304.8, 1]]), p = planSheets(T, all(T), HOJA)
    const h = p.sheets.findIndex((s) => s.placed.some((x) => x.i === 2)), j = p.sheets[h].placed.findIndex((x) => x.i === 2)
    const q = ok(movePiece(p, { de: h, pieza: j, a: p.sheets.length, x: 0, y: 0, girar: false }, T, HOJA))
    expect(q.tooBig).toEqual([1])
    expect(checkPlan(q, T, all(T), HOJA)).toEqual([])
  })
})

describe('snapSpots', () => {
  const P = mk([[720, 560, 2], [400, 300, 1]]), p = plan(P, [[[0, 0, 0], [0, 722, 0]], [[1, 0, 0]]])
  it('hoja nueva: la primera es una esquina', () => {
    expect(snapSpots(p, 2, 400, 300, HOJA)).toContainEqual({ x: 0, y: 0 })
    expect(snapSpots(p, 2, 400, 300, { ...HOJA, refile: 10 })).toContainEqual({ x: 10, y: 10 })
    expect(snapSpots(p, 5, 400, 300, HOJA)).toEqual([])
    expect(snapSpots(p, 2, 2441, 300, HOJA)).toEqual([])
  })
  it('todos los lugares que ofrece los acepta movePiece', () => {
    const spots = snapSpots(p, 0, 400, 300, HOJA)
    expect(spots).toContainEqual({ x: 1444, y: 0 })
    expect(spots).toContainEqual({ x: 0, y: 562 })
    for (const s of spots) expect(movePiece(p, { de: 1, pieza: 0, a: 0, ...s, girar: false }, P, HOJA)).toHaveProperty('plan')
  })
  it('al moverla en su misma hoja no se estorba a sí misma', () => {
    const solo = plan(mk([[1500, 700, 1]]), [[[0, 0, 0]]])
    expect(snapSpots(solo, 0, 1500, 700, HOJA)).toEqual([])
    expect(snapSpots(solo, 0, 1500, 700, HOJA, 0)).toContainEqual({ x: 940, y: 520 })
  })
})

it('200 movimientos aceptados, al azar: revisión limpia, cortes completos y sobrantes que no se enciman', () => {
  const r = rng(7), pick = (n: number) => Math.floor(r() * n)
  let hechos = 0, rechazados = 0
  for (let t = 0; hechos < 200 && t < 60; t++) {
    const spec: SheetSpec = { l: 2440, a: 1220, sierra: [2, 3.2, 4][t % 3], refile: t % 2 ? 10 : 0 }
    const P = mk(Array.from({ length: 3 + pick(6) }, () => [150 + pick(1500), 60 + pick(500), 1 + pick(4)]))
    const o: PlanOpts = { veta: t % 4 === 0, ...(t % 5 === 0 && { stock: [{ l: 1200, a: 600, q: 1 }], stockRefile: 5 }), ...(t % 3 === 0 && { turn: P.map((_, i) => (['libre', 'largo', 'cruz'] as const)[i % 3]) }) }
    let p = planSheets(P, all(P), spec, o)
    for (let i = 0; i < 25 && hechos < 200; i++) {
      const de = pick(p.sheets.length), pieza = pick(p.sheets[de].placed.length), a = pick(p.sheets.length + 1), q = p.sheets[de].placed[pieza], girar = r() < 0.4
      const spots = snapSpots(p, a, girar ? q.h : q.w, girar ? q.w : q.h, spec, a === de ? pieza : undefined)
      // Uno de cada tres cae donde sea, como un dedo; los demás, en un lugar sugerido.
      const at = i % 3 && spots.length ? spots[pick(spots.length)] : { x: r() * 2440, y: r() * 1220 }
      const got = movePiece(p, { de, pieza, a, ...at, girar }, P, spec, o)
      if ('error' in got) { rechazados++; expect(got.error.length).toBeGreaterThan(5); continue }
      p = got.plan; hechos++
      expect(checkPlan(p, P, all(P), spec, o)).toEqual([])
      for (const s of p.sheets) {
        for (const [n, f] of s.free.entries()) for (const g of s.free.slice(n + 1)) expect(f.x + f.w <= g.x + 0.1 || g.x + g.w <= f.x + 0.1 || f.y + f.h <= g.y + 0.1 || g.y + g.h <= f.y + 0.1).toBe(true)
        // Cada pieza queda sola en algún momento: los pasos nombran a todas.
        const vistas = new Set(sawSteps(s, spec).flatMap((x) => x.piezas))
        expect(vistas.size).toBe(s.placed.length)
      }
    }
  }
  expect(hechos).toBe(200)
  expect(rechazados).toBeGreaterThan(20)
})
