import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BPiece, Sheet, SheetSpec } from './bases'
import { candidateSteps, drain } from './cutSearch'
import { optimize, type Turn } from './cutOptimizer'
import { checkPlan, improvePlan, mejorPlan, pieceCodes, planSheets, planSig, sawSteps, vueltasPara, type PlanOpts, type SheetPlan } from './sheetPlan'

const HOJA: SheetSpec = { l: 2440, a: 1220, sierra: 4, refile: 10 }
const mk = (rows: number[][]): BPiece[] => rows.map(([l, a, q], i) => ({ n: `P${i + 1}`, l, a, q, e: '----' }))
const all = (p: BPiece[]) => p.map((_, i) => i)
const nuevas = (p: { sheets: Sheet[] }) => p.sheets.filter((s) => !s.size).length
const rng = (s: number) => () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

// Las 15 filas del despiece de muestra: a lo rápido salen 5 hojas y se puede en 4.
const MUESTRA = mk([[720, 560, 2], [868, 560, 2], [868, 540, 1], [868, 100, 2], [715, 397, 2], [2000, 560, 2], [868, 450, 4], [700, 180, 4], [430, 180, 4], [1200, 600, 1], [715, 297, 2], [560, 300, 2], [1764, 100, 2], [600, 350, 3], [450, 350, 3]])
const TV = [[2000, 400, 2], [400, 220, 2], [378, 220, 4], [358, 176, 10], [356, 176, 10], [390, 216, 5], [1400, 200, 2], [600, 200, 2], [1400, 100, 2], [970, 100, 2], [1000, 100, 2], [570, 100, 2]]

/** Sierra simulada: solo sigue los pasos, sin ver el dibujo. Regresa la medida con la que sale cada pieza. */
function sierra(s: Sheet, spec: SheetSpec, steps = sawSteps(s, spec)): Map<number, [number, number]> {
  type Panel = { w: number; h: number; ids: number[] }
  expect(steps[0]).toMatchObject({ n: 0, tipo: 'refila' })
  const r = steps[0].guia
  let panels: Panel[] = [{ w: (s.size?.l ?? spec.l) - 2 * r, h: (s.size?.a ?? spec.a) - 2 * r, ids: steps[0].piezas }]
  for (const [i, st] of steps.slice(1).entries()) {
    expect(st.n).toBe(i + 1)
    expect(st.piezas.length).toBeGreaterThan(0)
    const from: Panel = panels.find((p) => st.piezas.every((x) => p.ids.includes(x)))!
    const v = st.sentido === 'ancho', total = v ? from.w : from.h
    expect(st.guia).toBeLessThan(total)
    const off: Panel = v ? { w: st.guia, h: from.h, ids: st.piezas } : { w: from.w, h: st.guia, ids: st.piezas }
    const left = total - st.guia - spec.sierra, ids = from.ids.filter((x) => !st.piezas.includes(x))
    const last: Panel = v ? { w: left, h: from.h, ids } : { w: from.w, h: left, ids }
    panels = [...panels.filter((p) => p !== from), off, ...(left > 0 ? [last] : [])]
    expect(left > 0 || !ids.length).toBe(true)
  }
  const out = new Map<number, [number, number]>()
  for (const p of panels) if (p.ids.length) { expect(p.ids).toHaveLength(1); out.set(p.ids[0], [p.w, p.h]) }
  return out
}
function cuadra(p: { sheets: Sheet[] }, spec: SheetSpec) {
  for (const s of p.sheets) {
    const got = sierra(s, spec)
    expect(got.size).toBe(s.placed.length)
    s.placed.forEach((q, j) => { expect(got.get(j)![0]).toBeCloseTo(q.w, 1); expect(got.get(j)![1]).toBeCloseTo(q.h, 1) })
  }
}

/** Lista al azar, con sus opciones: piezas en «cruz», retazos, veta, décimas de milímetro y sentido fijo. */
function lista(t: number) {
  const r = rng(1000 + t), z = (a: number, b: number) => { const v = a + r() * (b - a); return t % 3 ? Math.round(v) : Math.round(v * 10) / 10 }
  const p = mk(Array.from({ length: 1 + Math.floor(r() * 12) }, () => [z(150, t % 11 ? 2300 : 2500), z(60, 700), 1 + Math.floor(r() * 4)]))
  const spec: SheetSpec = { l: 2440, a: 1220, sierra: [4, 3.2, 3, 0][t % 4], refile: [10, 5, 0][t % 3] }
  const o: PlanOpts = { veta: t % 2 === 0 }
  if (t % 5 === 0) { o.stock = [{ l: z(500, 1500), a: z(300, 1100), q: 2 }, { l: 1220, a: 800, q: 1 }]; o.stockRefile = t % 10 ? 0 : 5 }
  if (t % 7 === 0) o.mode = t % 2 ? 'largo' : 'ancho'
  if (t % 4 === 1) o.turn = p.map((): Turn => (['libre', 'largo', 'cruz'] as const)[Math.floor(r() * 3)])
  if (t % 6 === 0) o.goal = 'cortes'
  return { p, spec, o }
}

describe('planSheets y improvePlan', () => {
  it('el despiece de muestra: rápido 5 hojas sin terminar, mejorado 4', async () => {
    const q = planSheets(MUESTRA, all(MUESTRA), HOJA)
    expect(nuevas(q)).toBe(5)
    expect(q).toMatchObject({ motor: 2, terminado: false, optimo: false })
    const p = await improvePlan(MUESTRA, all(MUESTRA), HOJA, q)
    expect(nuevas(p)).toBe(4)
    expect(p).toMatchObject({ terminado: true, optimo: true, bound: 4 })
    expect(checkPlan(p, MUESTRA, all(MUESTRA), HOJA)).toEqual([])
    cuadra(p, HOJA)
  })

  // Cada uno: piezas, veta y las hojas que debe dar; el acomodo completo de antes da una más.
  const casos: [string, number[][], boolean, number][] = [
    ['librero', [[1800, 300, 2], [770, 300, 2], [770, 278, 4], [770, 100, 1]], false, 1],
    ['consola', [[1100, 400, 1], [785, 400, 2], [1070, 120, 1], [1070, 380, 2], [1070, 60, 1], [380, 160, 1], [330, 116, 4], [471, 116, 4], [545, 156, 2]], false, 1],
    ['mueble de TV', TV, false, 2],
    ['mueble de TV con veta', TV, true, 2],
    ['isla', [[785, 535, 2], [1470, 535, 1], [1470, 100, 2], [1500, 785, 1], [1500, 100, 1], [1540, 800, 1], [770, 513, 1], [480, 217, 6], [672, 217, 6], [745, 257, 3], [728, 493, 1], [781, 367, 2]], false, 3],
    ['oficina con veta', [[1500, 550, 2], [650, 550, 2], [735, 530, 8], [1470, 300, 2], [635, 300, 2], [510, 153, 12], [344, 153, 12], [396, 193, 6], [1285, 600, 6], [600, 470, 3], [600, 440, 3], [440, 80, 3], [580, 250, 24], [384, 250, 24], [464, 297, 12], [735, 420, 2], [1600, 440, 1], [1570, 420, 1], [1570, 80, 2], [640, 398, 1], [778, 398, 2], [651, 391, 4], [2400, 1100, 1], [800, 735, 2], [1785, 400, 1], [2200, 100, 2]], true, 12],
    ['una hoja casi llena', [[783, 177, 1], [231, 870, 1], [98, 659, 1], [669, 206, 1], [371, 356, 1], [262, 659, 1], [155, 422, 1], [669, 146, 1], [410, 260, 1], [737, 233, 1], [211, 870, 1], [304, 326, 1], [669, 93, 1], [330, 326, 1], [188, 422, 1], [386, 422, 1], [408, 356, 1], [188, 870, 1], [669, 207, 1], [410, 268, 1]], false, 1],
    ['tres hojas casi llenas', [[359, 771, 1], [853, 400, 1], [479, 400, 1], [1668, 189, 1], [1080, 400, 1], [695, 771, 1], [490, 659, 1], [639, 465, 1], [863, 346, 1], [627, 617, 1], [462, 617, 1], [863, 421, 1], [829, 656, 1], [808, 579, 1], [491, 771, 1], [748, 425, 1], [490, 537, 1], [1223, 465, 1], [281, 579, 1], [829, 540, 1], [550, 465, 1], [1668, 232, 1], [688, 327, 1]], false, 3],
  ]
  it.each(casos)('%s: una hoja menos que el acomodo completo de antes', async (_n, rows, veta, hojas) => {
    const p = mk(rows), i = all(p), r = await improvePlan(p, i, HOJA, planSheets(p, i, HOJA, { veta }), { veta })
    expect(nuevas(r)).toBe(hojas)
    expect(nuevas(optimize(p, i, HOJA, veta))).toBe(hojas + 1)
    expect(r.optimo).toBe(true)
    expect(checkPlan(r, p, i, HOJA, { veta })).toEqual([])
  }, 20000)

  it('200 listas al azar (40 con la búsqueda): se pueden cortar, salen a su medida y se repiten igual', () => {
    for (let t = 0; t < 200; t++) {
      const { p, spec, o } = lista(t), i = all(p), a = planSheets(p, i, spec, o)
      expect(checkPlan(a, p, i, spec, o), `lista ${t}`).toEqual([])
      expect(planSheets(p, i, spec, o)).toEqual(a)
      expect(nuevas(a)).toBeGreaterThanOrEqual(a.bound)
      expect(a.optimo).toBe(nuevas(a) === a.bound)
      cuadra(a, spec)
      expect(a.cutCount).toBe(a.sheets.reduce((n, s) => n + sawSteps(s, spec).length - 1, 0))
      // La búsqueda, en una de cada cinco para que la prueba no tarde.
      if (t % 5) continue
      const job = { pieces: p, idx: i, sheet: spec, fixed: !!o.veta, dirs: [o.mode === 'largo' || o.mode === 'ancho' ? o.mode : 'mixto' as const], rounds: 250, o: { turn: o.turn, stock: o.veta || o.turn ? o.stock : o.stock?.map((x) => ({ ...x, l: Math.max(x.l, x.a), a: Math.min(x.l, x.a) })), stockRefile: o.stockRefile, goal: o.goal, exacto: true } }
      const b = drain(candidateSteps(job)).value
      for (const c of b) { expect(checkPlan(c.layout, p, i, spec, o), `lista ${t}`).toEqual([]); expect(nuevas(c.layout)).toBeGreaterThanOrEqual(a.bound); cuadra(c.layout, spec) }
      expect(drain(candidateSteps(job)).value).toEqual(b)
    }
  }, 60000)

  it('hojas fijas: se quedan igual y lo demás se acomoda aparte, también si la fija es un retazo', async () => {
    for (const t of [3, 5, 10, 25, 41, 70]) {
      const { p, spec, o } = lista(t), i = all(p), a = planSheets(p, i, spec, o)
      if (a.sheets.length < 2) continue
      const f: PlanOpts = { ...o, fijas: [a.sheets[0]] }, b = planSheets(p, i, spec, f), c = await improvePlan(p, i, spec, b, f)
      for (const x of [b, c]) { expect(x.sheets[0]).toEqual(a.sheets[0]); expect(checkPlan(x, p, i, spec, f)).toEqual([]); expect(x.optimo).toBe(nuevas(x) === x.bound) }
      expect(nuevas(c)).toBeLessThanOrEqual(nuevas(b))
      expect(await improvePlan(p, i, spec, b, f)).toEqual(c)
    }
  }, 30000)

  it('todo cortado, nada que cortar y piezas que no caben', async () => {
    const p = mk([[500, 400, 2]]), a = planSheets(p, [0], HOJA), f = { fijas: a.sheets }
    expect(planSheets(p, [0], HOJA, f).sheets).toEqual(a.sheets)
    expect((await improvePlan(p, [0], HOJA, a, f)).sheets).toEqual(a.sheets)
    const none = planSheets([], [], HOJA)
    expect(none).toMatchObject({ sheets: [], terminado: true })
    expect((await improvePlan([], [], HOJA, none)).sheets).toEqual([])
    const big = mk([[2600, 400, 1], [1000, 500, 2]]), q = planSheets(big, [0, 1], HOJA), r = await improvePlan(big, [0, 1], HOJA, q)
    expect(q.tooBig).toEqual([0]); expect(r.tooBig).toEqual([0])
  })

  it('no regresa algo peor que lo que ya había, y se queda con lo hecho a mano si va igual', async () => {
    const good = await improvePlan(MUESTRA, all(MUESTRA), HOJA, planSheets(MUESTRA, all(MUESTRA), HOJA))
    const mano: SheetPlan = { ...good, aMano: true }
    // Solo pesa el desempate: con uno que prefiera lo de mano, eso es lo que queda.
    const r = await improvePlan(MUESTRA, all(MUESTRA), HOJA, mano, { puntaje: (l) => [(l as SheetPlan).aMano ? 0 : 1] })
    expect(r.aMano).toBe(true)
    // Si lo que había es de otro despiece, no cuenta.
    const otro = mk([[500, 400, 2]])
    expect(checkPlan(await improvePlan(otro, [0], HOJA, good), otro, [0], HOJA)).toEqual([])
  }, 20000)

  it('desempate propio: escoge entre los tres sentidos sin gastar más hojas', () => {
    const p = mk([[1100, 580, 6], [760, 380, 10], [400, 200, 14]]), i = all(p), seen: number[] = []
    const a = planSheets(p, i, HOJA, { puntaje: (l) => { seen.push(l.cutM); return [l.cutM] } })
    expect(seen).toHaveLength(3)
    expect(nuevas(a)).toBe(nuevas(planSheets(p, i, HOJA)))
  })

  it('en sentido fijo, las tiras van en ese sentido', () => {
    const p = mk([[700, 500, 5], [600, 300, 6]])
    expect(sawSteps(planSheets(p, all(p), HOJA, { mode: 'ancho' }).sheets[0], HOJA)[1].sentido).toBe('ancho')
    expect(planSheets(p, all(p), HOJA, { mode: 'largo' }).mode).toBe('largo')
  })
})

describe('sentido pedido, pulgadas y retazos', () => {
  const BUROS = mk([[600, 400, 4], [450, 400, 4], [430, 180, 6], [380, 120, 12], [442, 380, 2]])
  const COCINA = mk([[720, 560, 8], [868, 560, 4], [868, 100, 8], [715, 397, 8], [868, 540, 4]])
  it('con sentido pedido, el primer corte de cada hoja va por ahí, en lo rápido y en lo mejorado', async () => {
    for (const p of [BUROS, COCINA]) for (const mode of ['largo', 'ancho'] as const) {
      const q = planSheets(p, all(p), HOJA, { mode }), r = await improvePlan(p, all(p), HOJA, q, { mode })
      for (const x of [q, r]) {
        expect(checkPlan(x, p, all(p), HOJA, { mode })).toEqual([])
        for (const [n, s] of x.sheets.entries()) expect(sawSteps(s, HOJA)[1].sentido, `${mode}, hoja ${n + 1}`).toBe(mode)
        cuadra(x, HOJA)
        expect(x.cutCount).toBe(x.sheets.reduce((n, s) => n + sawSteps(s, HOJA).length - 1, 0))
      }
    }
  }, 60000)
  it('medidas en pulgadas (con centésimas): no tira el acomodo que usa menos hojas', async () => {
    const p = mk([[952.5, 425.45, 4], [508, 387.35, 4], [768.35, 533.4, 3], [457.2, 177.8, 4], [660.4, 514.35, 4], [990.6, 317.5, 4], [1016, 196.85, 1], [539.75, 431.8, 4]])
    const r = await improvePlan(p, all(p), HOJA, planSheets(p, all(p), HOJA))
    expect(nuevas(r)).toBe(3)
    expect(checkPlan(r, p, all(p), HOJA)).toEqual([])
  }, 20000)
  it('una pieza que solo cabe en un retazo grande va ahí; si no hay retazo para todas, lo dice', async () => {
    const p = mk([[2800, 300, 1], [600, 400, 5]]), o: PlanOpts = { stock: [{ l: 3050, a: 1220, q: 1 }] }
    for (const x of [planSheets(p, all(p), HOJA, o), await improvePlan(p, all(p), HOJA, planSheets(p, all(p), HOJA, o), o)]) {
      expect(x.tooBig).toEqual([])
      expect(checkPlan(x, p, all(p), HOJA, o)).toEqual([])
      expect(x.sheets.find((s) => s.placed.some((q) => q.i === 0))!.size).toEqual({ l: 3050, a: 1220 })
      expect(nuevas(x)).toBeGreaterThanOrEqual(x.bound)
    }
    const m = mk([[2800, 700, 2], [600, 400, 5]]), q = planSheets(m, all(m), HOJA, o)
    for (const x of [q, await improvePlan(m, all(m), HOJA, q, o)]) { expect(x.tooBig).toEqual([0]); expect(checkPlan(x, m, all(m), HOJA, o)).toEqual([]) }
    expect(planSheets(p, all(p), HOJA).tooBig).toEqual([0])
    // Lo ya guardado se acomoda como siempre.
    expect(optimize(p, all(p), HOJA, false, false, o).tooBig).toEqual([0])
  }, 20000)
  it('con veta, el retazo se usa con el largo y el ancho como se escribieron', async () => {
    const p = mk([[1100, 500, 1]]), o: PlanOpts = { veta: true, stock: [{ l: 600, a: 1200, q: 1 }], stockRefile: 0 }
    for (const x of [planSheets(p, [0], HOJA, o), await improvePlan(p, [0], HOJA, planSheets(p, [0], HOJA, o), o)]) expect(nuevas(x)).toBe(1)
    const bien: PlanOpts = { ...o, stock: [{ l: 1200, a: 600, q: 1 }] }, x = planSheets(p, [0], HOJA, bien)
    expect(nuevas(x)).toBe(0); expect(checkPlan(x, p, [0], HOJA, bien)).toEqual([])
    // Sin veta da igual cómo se escriba.
    expect(nuevas(planSheets(p, [0], HOJA, { ...o, veta: false }))).toBe(0)
  }, 20000)
})

describe('cancelar y seguro de tiempo', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.resetModules() })
  it('si se cancela, regresa lo que había', async () => {
    const q = planSheets(MUESTRA, all(MUESTRA), HOJA), ya = new AbortController(), luego = new AbortController()
    ya.abort()
    expect(await improvePlan(MUESTRA, all(MUESTRA), HOJA, q, {}, ya.signal)).toBe(q)
    setTimeout(() => luego.abort(), 20)
    expect(await improvePlan(MUESTRA, all(MUESTRA), HOJA, q, {}, luego.signal)).toBe(q)
  })
  it('si el teléfono es lentísimo, para y lo dice', async () => {
    const q = planSheets(MUESTRA, all(MUESTRA), HOJA)
    let t = 0
    vi.spyOn(performance, 'now').mockImplementation(() => (t += 40))
    const p = await improvePlan(MUESTRA, all(MUESTRA), HOJA, q)
    expect(p.terminado).toBe(p.optimo)
    expect(p.optimo).toBe(false)
    expect(nuevas(p)).toBeLessThanOrEqual(nuevas(q))
    expect(checkPlan(p, MUESTRA, all(MUESTRA), HOJA)).toEqual([])
  })
  it('si la página no deja usar trabajos de fondo, lo hace por pedacitos y da lo mismo', async () => {
    const q = planSheets(MUESTRA, all(MUESTRA), HOJA), normal = await improvePlan(MUESTRA, all(MUESTRA), HOJA, q)
    vi.stubGlobal('Worker', class { constructor() { throw new Error('bloqueado') } })
    expect(await improvePlan(MUESTRA, all(MUESTRA), HOJA, q)).toEqual(normal)
  })
})

describe('sawSteps', () => {
  it('el refilado va primero y las guías se miden ya refilado; sin refilar también cuadra', () => {
    for (const refile of [10, 0]) {
      const spec = { ...HOJA, refile }, p = mk([[720, 560, 2], [868, 540, 2]]), a = planSheets(p, all(p), spec), st = sawSteps(a.sheets[0], spec)
      expect(st[0]).toMatchObject({ n: 0, tipo: 'refila', guia: refile, piezas: [0, 1, 2, 3] })
      expect(st[1].tipo).toBe('tira')
      expect(a.refilados).toBe(refile ? 4 : 0)
      cuadra(a, spec)
    }
  })
  it('cuenta el corte aunque sobre menos que el disco', () => {
    const p = mk([[2417, 1200, 1]]), a = planSheets(p, [0], HOJA)
    expect(a.cutCount).toBe(1)
    expect(sawSteps(a.sheets[0], HOJA)[1]).toMatchObject({ tipo: 'ajuste', sentido: 'ancho', guia: 2417, piezas: [0] })
  })
  it('una pieza que va suelta a media hoja (acomodo a mano) también sale', () => {
    const p = mk([[500, 400, 2]]), s: Sheet = { usedPct: 0, free: [], placed: [{ i: 0, x: 200, y: 10, w: 500, h: 400, rot: false }, { i: 0, x: 900, y: 300, w: 500, h: 400, rot: false }] }
    expect(checkPlan({ sheets: [s], tooBig: [] }, p, [0], HOJA)).toEqual([])
    cuadra({ sheets: [s] }, HOJA)
  })
  it('no parte el retazo grande: el sobrante de abajo queda entero', () => {
    const p = mk([[600, 400, 4]]), s: Sheet = { usedPct: 0, placed: [0, 1, 2, 3].map((n) => ({ i: 0, x: 10 + n * 604, y: 10, w: 600, h: 400, rot: false })), free: [{ x: 10, y: 414, w: 2420, h: 796 }] }, st = sawSteps(s, HOJA)
    expect(checkPlan({ sheets: [s], tooBig: [] }, p, [0], HOJA)).toEqual([])
    expect(st.slice(1).filter((x) => x.sentido === 'largo')).toHaveLength(1)
    expect(st[1]).toMatchObject({ tipo: 'tira', sentido: 'largo', guia: 400, piezas: [0, 1, 2, 3], texto: 'Guía a 40 cm. Corta una tira a lo largo; ahí van 4 piezas.' })
  })
})

describe('checkPlan', () => {
  const p = mk([[500, 400, 2]]), put = (...q: [number, number, boolean?][]) => ({ tooBig: [], sheets: [{ usedPct: 0, free: [], placed: q.map(([x, y, rot = false]) => ({ i: 0, x, y, w: rot ? 400 : 500, h: rot ? 500 : 400, rot })) }] })
  const mal = (l: ReturnType<typeof put>, o?: PlanOpts) => checkPlan(l, p, [0], HOJA, o).join(' ')
  it('encuentra lo que no se puede cortar', () => {
    expect(mal(put([10, 10], [514, 10]))).toBe('')
    expect(mal(put([10, 10], [512, 10]))).toMatch(/disco/)
    expect(mal(put([5, 10], [600, 10]))).toMatch(/se sale/)
    expect(mal(put([10, 10]))).toMatch(/van 1 de 2/)
    expect(mal(put([10, 10], [514, 10, true]), { veta: true })).toMatch(/girada/)
    expect(mal(put([10, 10, true], [414, 10, true]), { turn: ['cruz'] })).toBe('')
    expect(mal(put([10, 10], [514, 10]), { fijas: put([10, 10], [600, 10]).sheets })).toMatch(/fija/)
  })
  it('molinete: no sale con cortes de lado a lado', () => {
    const m = mk([[700, 400, 2], [400, 700, 2]].map(([a, b, q]) => [Math.max(a, b), Math.min(a, b), q]))
    const placed = [[0, 10, 10, 700, 400], [1, 714, 10, 400, 700], [0, 414, 714, 700, 400], [1, 10, 414, 400, 700]].map(([i, x, y, w, h]) => ({ i, x, y, w, h, rot: h > w }))
    expect(checkPlan({ tooBig: [], sheets: [{ usedPct: 0, free: [], placed }] }, m, [0, 1], HOJA)).toEqual(['Hoja 1: no se puede cortar de lado a lado.'])
  })
  it('un retazo que no está en la lista', () => {
    const o: PlanOpts = { stock: [{ l: 1100, a: 420, q: 1 }] }, a = planSheets(p, [0], HOJA, o)
    expect(a.sheets[0].size).toEqual({ l: 1100, a: 420 })
    expect(checkPlan(a, p, [0], HOJA, o)).toEqual([])
    expect(checkPlan(a, p, [0], HOJA).join()).toMatch(/retazo/)
  })
})

describe('códigos, huella y cuál se usa', () => {
  it('letras sin I ni O, y las mismas si las piezas vienen una por una', () => {
    const c = pieceCodes(mk(Array.from({ length: 30 }, (_, i) => [500 + i, 300, 1])))
    expect(c.slice(0, 10)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K'])
    expect(c.slice(23, 26)).toEqual(['Z', 'AA', 'AB'])
    expect(new Set(c).size).toBe(30)
    const b = (n: string): BPiece => ({ n, l: 700, a: 300, q: 1, e: '----' })
    expect(pieceCodes([b('Repisa (1 de 2)'), b('Repisa (2 de 2)'), b('Piso')])).toEqual(['A', 'A', 'B'])
  })
  it('la huella cambia con lo que mueve el acomodo y no con los nombres', () => {
    const i = all(MUESTRA), s = planSig(MUESTRA, i, HOJA)
    expect(planSig(MUESTRA.map((p) => ({ ...p, n: 'otra', e: 'DDDD' })), i, HOJA, { mode: 'auto', stock: [], fijas: [] })).toBe(s)
    const f = planSheets(MUESTRA, i, HOJA).sheets.slice(0, 1)
    const otras = [planSig(MUESTRA.map((p, n) => (n ? p : { ...p, q: 3 })), i, HOJA), planSig(MUESTRA, i, { ...HOJA, refile: 5 }), ...([{ veta: true }, { lock: [true] }, { turn: ['cruz'] }, { mode: 'largo' }, { goal: 'cortes' }, { stock: [{ l: 900, a: 500, q: 1 }] }, { stock: [{ l: 900, a: 500, q: 1 }], stockRefile: 0 }, { fijas: f }] as PlanOpts[]).map((o) => planSig(MUESTRA, i, HOJA, o))]
    expect(new Set([s, ...otras]).size).toBe(otras.length + 1)
  })
  it('primero lo guardado, luego lo mejorado y al final lo rápido', async () => {
    const p = mk([[1111, 555, 3]]), sig = planSig(p, [0], HOJA), q = planSheets(p, [0], HOJA), rapido = vi.fn(() => q)
    expect(mejorPlan(sig, undefined, rapido)).toBe(q)
    const m = await improvePlan(p, [0], HOJA, q)
    expect(mejorPlan(sig, undefined, rapido)).toBe(m)
    const g = { ...q, aMano: true }
    expect(mejorPlan(sig, { at: '', fondo: { sig, plan: g } }, rapido)).toBe(g)
    expect(mejorPlan(sig, { at: '', tablero: { sig: 'otra', plan: g } }, rapido)).toBe(m)
    expect(rapido).toHaveBeenCalledTimes(1)
    expect(mejorPlan('nada').sheets).toEqual([])
  })
  it('las vueltas dependen de cuántas piezas son', () => {
    expect([10, 40, 41, 100, 101, 161].map(vueltasPara)).toEqual([20000, 20000, 8000, 8000, 5000, 3000])
  })
})
