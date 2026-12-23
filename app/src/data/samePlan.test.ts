import { sellarBase } from './carpentry'
import { describe, expect, it } from 'vitest'
import { calcBase, defaultOpts, defaultValues, planesDe, sheetOf, sketchCutFromCm, templateOf, writeSct, type BaseState, type BPiece } from './bases'
import { cortecloudJson, cutSize, DEFAULT_PRICES, fromBases, newMaterial, newPiece, newProject, parsePieces, projectCsv, quoteProject, type CutProject } from './cutProject'
import { optimize } from './cutOptimizer'
import { cutListText, DEFAULT_SPECS, pack, planCm, planGuardado, projectPieces, type FurnitureKind } from './cutlist'
import { jobProfit, shoppingList } from './jobProfit'
import { planMaterialUse } from './materialUse'
import { expandLabels, fromCutPieces } from './labels'
import { projectTotals } from './library'
import { DEFAULT_CONFIG, DEFAULT_TYPES, type QuoterConfig } from './quoter'
import { checkPlan, type SavedPlan } from './sheetPlan'
import type { Business, Quote, QuoteJob, QuoterSnapshot } from './types'
import { cutPlan, cutText, jobSketchCut, shopData } from './workshop'

// Que todas las pantallas digan las mismas hojas para el mismo mueble: el Cotizador, el proyecto, la Lista de cortes, la
// cotización guardada (lo que hay que comprar) y la obra. Con la hoja de fábrica de antes y con la del dueño (sin refilar).
const CFGS: [string, QuoterConfig][] = [
  ['disco 4 y refilado 10', { ...DEFAULT_CONFIG, sierra: 4, refile: 10 }],
  ['disco 2 y sin refilar', { ...DEFAULT_CONFIG, sierra: 2, refile: 0 }],
]
const bizOf = (cfg: QuoterConfig) => ({ id: 'b1', name: 'T', quoter: { cfg } }) as unknown as Business
const stateOf = (cfg: QuoterConfig, key: string, iguales: number, veta = false): BaseState => { const t = templateOf(key); return sellarBase({ key, values: defaultValues(t), opts: { ...defaultOpts(cfg, t), iguales, veta } }, 3) }
const quoteOf = (quoter: Partial<QuoterSnapshot>) => JSON.parse(JSON.stringify({ id: 'q1', title: 'Mueble', items: [], quoter })) as Quote
const lista = (pieces: BPiece[], veta: boolean, cfg: QuoterConfig, sheetPlan?: SavedPlan) => {
  const m = { id: 'm1', name: 'Tablero', esp: 15, l: cfg.hojaL, a: cfg.hojaA, veta, price: 0 }, f = { ...m, id: 'm2', esp: 3, l: 2440, a: 1220, veta: false }
  const p = { id: 'p', name: 'x', materials: [m, f], pieces: fromBases(pieces, m, f), ...(sheetPlan && { sheetPlan }) } as unknown as CutProject
  const q = quoteProject(p, DEFAULT_PRICES, cfg.sierra, cfg.refile)
  return [m.id, f.id].map((id) => q.plans.find((x) => x.material.id === id)?.sheets ?? 0)
}
const obra = (q: Quote, b: Business) => { const s = cutPlan(q, b, {} as QuoteJob, 'Mueble').sheets; return [s.filter((x) => x.kind === 'Tablero').length, s.filter((x) => x.kind !== 'Tablero').length] }

const BASES: [string, number][] = [['librero', 1], ['librero', 2], ['consola', 1], ['consola', 2], ['consola', 3], ['tv_modular', 1], ['tv_modular', 2], ['isla', 1], ['isla', 2], ['coc_bajo', 2], ['cava', 1], ['cantina', 1], ['credenza', 1], ['mesa_centro', 2], ['escritorio', 1], ['juguetero', 1]]
const MEDIDAS = (Object.keys(DEFAULT_SPECS) as FurnitureKind[]).flatMap((k) => [1, 2].map((n) => [k, n] as [FurnitureKind, number]))

it('son 32 casos', () => expect(BASES.length + MEDIDAS.length).toBe(32))

describe.each(CFGS)('mismas hojas en todas las pantallas (%s)', (_, cfg) => {
  const b = bizOf(cfg)
  it.each(BASES)('mueble %s x%i', async (key, n) => {
    const s = stateOf(cfg, key, n, key === 'librero')
    const todas = (plan?: SavedPlan) => {
      const r = calcBase(s, cfg), p = projectTotals([{ id: 'a', state: s }], cfg, DEFAULT_TYPES)
      const cot = [r.board.sheets.length, r.mdf.sheets.length]
      expect([p.board.sheets.length, p.mdf.sheets.length]).toEqual(cot)
      expect(obra(quoteOf({ base: s, tv: 3 }), b)).toEqual(cot)
      if (plan) {
        expect(lista(r.built.pieces, s.opts.veta, cfg, plan)).toEqual(cot)
        expect(obra(quoteOf({ base: s, tv: 3, sheetPlan: plan }), b)).toEqual(cot)
      }
      return cot
    }
    const pieces = calcBase(s, cfg).built.pieces
    const de = planesDe(pieces, cfg, s.opts.veta)
    // Recién calculado: la lista de cortes y lo guardado llevan el acomodo que se vio.
    const antes = todas(planGuardado(de))
    // La lista de cortes sola busca más a fondo; desde ahí las demás dicen lo mismo.
    const sola = lista(pieces, s.opts.veta, cfg)
    expect(todas()).toEqual(sola)
    // Ya mejorado.
    const mejor = [await de.board.mejora(), await de.mdf.mejora()]
    const fin = todas(planGuardado(de))
    expect(fin).toEqual(mejor.map((x) => x.sheets.length))
    expect(lista(pieces, s.opts.veta, cfg)).toEqual(fin)
    for (const [i, x] of fin.entries()) { expect(x).toBeLessThanOrEqual(sola[i]); expect(sola[i]).toBeLessThanOrEqual(antes[i]) }
    expect(checkPlan(mejor[0], pieces, de.boardIdx, sheetOf(cfg), { veta: s.opts.veta })).toEqual([])
  }, 60000)

  it.each(MEDIDAS)('por medidas %s x%i', async (kind, n) => {
    const specs = Array.from({ length: n }, () => DEFAULT_SPECS[kind]), pieces = projectPieces(specs), hoja = sheetOf(cfg), girar = kind !== 'librero'
    const cut = { spec: specs[0], ...(n > 1 && { more: specs.slice(1) }), pieces, girar }
    const comprar = (q: Quote) => { const l = shoppingList(q, cfg); return [/^Hoja de melamina/, /^Hoja de fondo/].map((re) => l.find((x) => re.test(x.name))?.qty ?? 0) }
    const todas = (plan?: SavedPlan) => {
      const cot = (['melamina', 'fondo'] as const).map((m) => pack(pieces, m, girar, { hoja }).sheets.length)
      const q = quoteOf({ cut } as never)
      expect(comprar(q)).toEqual(cot)
      expect(obra(q, b)).toEqual(cot)
      if (plan) {
        const g = quoteOf({ cut, sheetPlan: plan } as never)
        expect(comprar(g)).toEqual(cot)
        expect(obra(g, b)).toEqual(cot)
        expect(lista(fromCutPieces(pieces), !girar, cfg, plan)).toEqual(cot)
      }
      return cot
    }
    const board = planCm(pieces, 'melamina', girar, { hoja }).lector, mdf = planCm(pieces, 'fondo', girar, { hoja }).lector
    const antes = todas(planGuardado({ board, mdf }))
    const sola = lista(fromCutPieces(pieces), !girar, cfg)
    expect(todas()).toEqual(sola)
    await board.mejora(); await mdf.mejora()
    const fin = todas(planGuardado({ board, mdf }))
    expect(lista(fromCutPieces(pieces), !girar, cfg)).toEqual(fin)
    for (const [i, x] of fin.entries()) { expect(x).toBeLessThanOrEqual(sola[i]); expect(sola[i]).toBeLessThanOrEqual(antes[i]) }
  }, 60000)
})

describe('lo guardado y las obras empezadas', () => {
  const cfg = CFGS[0][1], b = bizOf(cfg), hoja = sheetOf(cfg)
  const specs = [DEFAULT_SPECS.closet], pieces = projectPieces(specs)
  const cut = { spec: specs[0], pieces, girar: true }

  it('una guardada por medidas con `cut` y `sheetPlan` da la misma lista, compra y ganancia; sin el campo nuevo también', async () => {
    const board = planCm(pieces, 'melamina', true, { hoja }).lector, mdf = planCm(pieces, 'fondo', true, { hoja }).lector
    const plan = planGuardado({ board, mdf })
    const con = quoteOf({ cut, sheetPlan: plan, material: 900000, hours: 20 } as never), sin = quoteOf({ cut, material: 900000, hours: 20 } as never)
    expect(con.quoter!.cut).toEqual(sin.quoter!.cut)
    expect(con.quoter!.cut!.spec).toEqual(specs[0])
    expect(shoppingList(con, cfg)).toEqual(shoppingList(sin, cfg))
    expect(cutListText(specs, true, pieces, { hoja, guardado: con.quoter!.sheetPlan })).toBe(cutListText(specs, true, pieces, { hoja }))
    const item = (quote: Quote) => ({ job: { stage: 'corte' } as unknown as QuoteJob, incomeCents: 2000000, spentCents: 0, quote })
    expect(jobProfit(b, item(con))).toEqual(jobProfit(b, item(sin)))
    expect(planMaterialUse(b, con)).toEqual(planMaterialUse(b, sin))
    // El guardado manda aunque el del momento sea otro, mientras las piezas y la hoja sean las mismas.
    const volteado = { ...plan, tablero: { ...plan.tablero!, plan: { ...plan.tablero!.plan, sheets: [...plan.tablero!.plan.sheets].reverse() } } }
    expect(cutPlan(quoteOf({ cut, sheetPlan: volteado } as never), b, {} as QuoteJob).sheets[0].usedPct).toBe(plan.tablero!.plan.sheets.at(-1)!.usedPct)
    // Con otro disco ya no es el mismo acomodo: se hace de nuevo.
    expect(pack(pieces, 'melamina', true, { hoja: { ...hoja, sierra: 3 }, guardado: volteado })).toEqual(pack(pieces, 'melamina', true, { hoja: { ...hoja, sierra: 3 } }))
    expect(await board.mejora()).toBeTruthy()
  }, 30000)

  it('obra con marcas y sin acomodo guardado: sale del optimizador de siempre, pieza por pieza', () => {
    const base = stateOf(cfg, 'isla', 1), q = quoteOf({ base })
    const units = expandLabels(shopData(q, b, {} as QuoteJob, 'x').pieces)
    const one = units.map((u) => ({ n: u.name, l: u.l, a: u.a, q: 1, e: '----', mdf: u.mdf }))
    const idx = one.flatMap((p, i) => (p.mdf ? [] : [i]))
    const got = cutPlan(q, b, { pieceState: { 1: 1 }, cutDir: 'largo' } as unknown as QuoteJob).sheets.filter((s) => s.kind === 'Tablero')
    const old = optimize(one, idx, hoja, false, true, { dir: 'largo', stock: [], stockRefile: 0 })
    const at = (l: { no: number; x: number; y: number; w: number; h: number }[]) => l.map((p) => [p.no, p.x, p.y, p.w, p.h]).sort((m, n) => m[0] - n[0])
    expect(got.map((s) => at(s.steps))).toEqual(old.sheets.map((s) => at(s.placed.map((p) => ({ ...p, no: units[p.i].no })))))
  })

  it('la primera marca guarda el acomodo, y ya no se mueve aunque cambie el disco en «Mis costos»', () => {
    const base = stateOf(cfg, 'isla', 1), q = quoteOf({ base })
    const plan = shopData(q, b, {} as QuoteJob, 'x').acomodo!()!
    const job = JSON.parse(JSON.stringify({ pieceState: { 1: 1 }, sheetPlan: plan })) as QuoteJob
    const antes = cutPlan(q, b, {} as QuoteJob).sheets
    expect(cutPlan(q, b, job).sheets).toEqual(antes)
    expect(cutPlan(q, bizOf({ ...cfg, sierra: 2, refile: 0 }), job).sheets).toEqual(antes)
  })

  it('la guía se mide desde la orilla refilada: la primera pieza de 560 pide guía de 560', () => {
    const q = (p: BPiece[]) => ({ pieces: p }) as unknown as QuoteJob
    const con = cutPlan(undefined, b, q([{ n: 'Costado', l: 2420, a: 560, q: 1, e: 'D---' }])).sheets[0]
    expect(con.steps[0]).toMatchObject({ x: 10, y: 10 })
    expect(con.saw!.map((s) => [s.tipo, s.guia])).toEqual([['refila', 10], ['tira', 560]])
    expect(con.saw![1].nos).toEqual([1])
    expect(cutText(con.cuts[0])).toContain('a 560 mm de la orilla')
    // Sin refilar no sale el paso de refilado.
    const sin = cutPlan(undefined, bizOf(CFGS[1][1]), q([{ n: 'Costado', l: 2440, a: 560, q: 1, e: 'D---' }])).sheets[0]
    expect(sin.saw!.map((s) => [s.tipo, s.guia])).toEqual([['tira', 560]])
  })
})

describe('largo × ancho como se escribió (560 × 720 con veta)', () => {
  const cfg = CFGS[1][1], b = bizOf(cfg)
  const fiel: BPiece = { n: 'Costado', l: 560, a: 720, q: 2, e: 'D---', fiel: true }

  it('conserva el sentido y el canto de la lista al .sct', () => {
    const m = { ...newMaterial(cfg), veta: true }, [p] = fromBases([fiel], m, m)
    expect(p).toMatchObject({ l: 560, a: 720, l1: '', fiel: true })
    const pr: CutProject = { ...newProject(cfg), materials: [m], pieces: [p] }
    expect(cutSize(pr, p)).toEqual({ l: 560, a: 720 })
    const [pl] = quoteProject(pr, DEFAULT_PRICES, cfg.sierra, cfg.refile).plans
    expect(pl.pieces[0]).toMatchObject({ l: 560, a: 720, e: 'D---' })
    expect(pl.layout.sheets[0].placed[0]).toMatchObject({ w: 560, h: 720, rot: false })
    const sct = writeSct(pl.pieces, pl.layout, [0], m, 0, true).split('\n')
    expect(sct.slice(sct.indexOf('560X720X2'), sct.indexOf('560X720X2') + 4)).toEqual(['560X720X2', '0X0_0X0', '00', '101_-1X0X0'])
    expect(cortecloudJson(pr)).toContain('560')
    expect(projectCsv(pr)).toMatch(/560[^\n]*720/)
    expect(parsePieces('560\t720\t2\tCostado', m.id, true)[0]).toMatchObject({ l: 560, a: 720, fiel: true })
    // En la obra.
    const job = { pieces: [fiel], rotate: false } as unknown as QuoteJob
    const s = cutPlan(undefined, b, job).sheets[0].steps[0]
    expect(s).toMatchObject({ l: 560, a: 720, w: 560, h: 720 })
    expect(s.edges).toBe(expandLabels([{ ...fiel, fiel: undefined }])[0].edges)
    expect(jobSketchCut(undefined, b, job)[0].text).toContain('560X720X2\n0X0_0X0\n00\n101_-1X0X0')
    // Por medidas.
    const cm = [{ name: 'Costado', qty: 2, largo: 56, ancho: 72, material: 'melamina' as const, fiel: true as const }]
    expect(sketchCutFromCm(cm, 'melamina', false, { hoja: sheetOf(cfg) })).toContain('560X720X2\n0X0_0X0\n00\n101_-1X0X0')
    expect(fromCutPieces(cm)[0]).toMatchObject({ l: 560, a: 720, fiel: true })
  })

  it('una pieza guardada sin `fiel` sale como siempre: el largo es el lado mayor', () => {
    const m = { ...newMaterial(cfg), veta: true }, p = newPiece(m.id, { name: 'Costado', l: 560, a: 720, l1: 'D' })
    const pr: CutProject = { ...newProject(cfg), materials: [m], pieces: [p] }
    expect(cutSize(pr, p)).toEqual({ l: 720, a: 560 })
    expect(quoteProject(pr, DEFAULT_PRICES, cfg.sierra, cfg.refile).plans[0].layout.sheets[0].placed[0]).toMatchObject({ w: 720, h: 560 })
    expect(parsePieces('560\t720', m.id)[0]).toMatchObject({ l: 720, a: 560 })
    expect(parsePieces('560\t720', m.id)[0].fiel).toBeUndefined()
    expect(fromCutPieces([{ name: 'C', qty: 1, largo: 56, ancho: 72, material: 'melamina' }])[0]).toMatchObject({ l: 720, a: 560 })
  })
})

it('el precio no pide las hojas: `board` y `mdf` se calculan al leerlos y siguen siendo propiedades normales', () => {
  const r = calcBase(stateOf(CFGS[0][1], 'coc_bajo', 1), CFGS[0][1])
  expect(Object.getOwnPropertyDescriptor(r, 'board')!.get).toBeTypeOf('function')
  expect(r.board).toBe(r.board)
  expect({ ...r }.board.sheets.length).toBe(r.board.sheets.length)
  expect(JSON.parse(JSON.stringify(r)).mdf.sheets.length).toBe(r.mdf.sheets.length)
})

it('lista guardada con una pieza en «cruz» y un retazo: el mismo giro y las mismas hojas que el optimizador de siempre', () => {
  const cfg = CFGS[0][1], m = { ...newMaterial(cfg), veta: true, stock: [{ l: 1200, a: 600, q: 1 }] }
  const pieces = [newPiece(m.id, { name: 'Lateral', l: 2000, a: 560, qty: 4 }), newPiece(m.id, { name: 'Repisa', l: 1100, a: 300, qty: 6, giro: 'cruz' }), newPiece(m.id, { name: 'Zoclo', l: 800, a: 100, qty: 2 })]
  const [pl] = quoteProject({ ...newProject(cfg), materials: [m], pieces }, DEFAULT_PRICES, cfg.sierra, cfg.refile).plans
  const old = optimize(pl.pieces, [0, 1, 2], sheetOf(cfg), true, false, { lock: [false, false, false], turn: [undefined, 'cruz', undefined], stock: m.stock })
  expect(pl.layout.sheets.map((s) => s.placed)).toEqual(old.sheets.map((s) => s.placed))
  expect(pl.layout.sheets.flatMap((s) => s.placed).filter((p) => p.i === 1).every((p) => p.w === 300 && p.h === 1100)).toBe(true)
})
