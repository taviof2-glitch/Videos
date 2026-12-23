import { describe, expect, it } from 'vitest'
import { defaultOpts, defaultValues, templateOf, type BaseState } from './bases'
import { sellar } from './carpentry'
import { cortecloudJson, fromBases, newMaterial, newProject } from './cutProject'
import { DEFAULT_SPECS } from './cutlist'
import { shoppingList } from './jobProfit'
import { quoteItems } from './materialNeeds'
import { planMaterialUse } from './materialUse'
import { DEFAULT_BASE, nido } from './nido'
import { planWithOffcuts } from './offcuts'
import { applianceLine } from './packages'
import { DEFAULT_CONFIG, DEFAULT_FORM, DEFAULT_TYPES, formCut, lineOf, type QuoterConfig, type QuoterForm } from './quoter'
import type { SavedPlan } from './sheetPlan'
import type { Business, Quote, QuoteJob, QuoterSnapshot } from './types'
import { cutPlan, drillPlans, shopData } from './workshop'

// Los costos del dueño (sus números de «Mis costos»).
export const DUENO: QuoterConfig = { ...DEFAULT_CONFIG, m2Precio: 700, hoja: 500, fondo: 172.73, sueldo: 20000, gastos: 3000, dias: 24, hDia: 10, corr: 50, jal: 12, bisN: 17, bisS: 32, cubML: 950, rielML: 500, tuboML: 150, margen: 30, m2Min: 200, tcD: 5, tcG: 18 }
const biz = { id: 'b1', name: 'T', quoter: { cfg: DUENO } } as unknown as Business
const st = (key: string, v: Record<string, number> = {}, iguales = 1): BaseState => { const t = templateOf(key); return { key, values: { ...defaultValues(t), ...v }, opts: { ...defaultOpts(DUENO, t), iguales, tv: 2 } } }
const base = (key: string, v = {}, n = 1): QuoterForm => sellar({ ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, cub: false, base: st(key, v, n) })
const quote = (f: QuoterForm, lines: QuoterForm[] = [], extra: Partial<QuoterSnapshot> = {}) => {
  const cut = formCut(DEFAULT_TYPES, f)
  return JSON.parse(JSON.stringify({ id: 'q1', title: 'Obra', items: [], quoter: { ...f, ...(cut && { cut }), ...(lines.length && { lines: lines.map((l) => lineOf(DUENO, DEFAULT_TYPES, l)) }), ...extra } })) as Quote
}
const hojas = (items: { name: string; qty: number; unit: string }[]) => [items.filter((i) => i.unit === 'hojas' && !/fondo/.test(i.name)), items.filter((i) => i.unit === 'hojas' && /fondo/.test(i.name))].map((l) => l.reduce((a, i) => a + i.qty, 0))
const obra = (q: Quote) => { const s = cutPlan(q, biz, q.job).sheets.filter((x) => !x.offcut); return [s.filter((x) => x.kind === 'Tablero').length, s.filter((x) => x.kind !== 'Tablero').length] }

describe('lo que hay que comprar es lo que corta la obra', () => {
  it('suma todos los productos: 2 burós, cómoda y clóset por medidas', () => {
    const med = sellar({ ...DEFAULT_FORM, type: 'closet', q: 1, km: 0, med: { ...DEFAULT_SPECS.closet, largo: 240 } })
    const q = quote(med, [base('buro', {}, 2), base('comoda')])
    const items = quoteItems(q, biz)
    expect(hojas(items)).toEqual(obra(q))
    expect(hojas(items)[0]).toBeGreaterThan(hojas(quoteItems(quote(med), biz))[0])
    // Los herrajes de los tres.
    const corr = (f: QuoterForm) => quoteItems(quote(f), biz).filter((i) => i.name === 'Correderas').reduce((a, i) => a + i.qty, 0)
    expect(items.filter((i) => i.name === 'Correderas').reduce((a, i) => a + i.qty, 0)).toBe(corr(med) + corr(base('buro', {}, 2)) + corr(base('comoda')))
    // Y al revés: el clóset como «otro producto» también cuenta.
    const r = quote(base('comoda'), [base('buro', {}, 2), med])
    expect(hojas(quoteItems(r, biz))).toEqual(obra(r))
  })
  it.each([['cava', 1], ['isla', 1], ['mesa_centro', 2], ['coc_bajo', 2]] as const)('%s ×%i con el acomodo ya guardado', (key, n) => {
    const q = quote(base(key, {}, n)), plan = shopData(q, biz, {} as QuoteJob, 'x').acomodo!() as SavedPlan
    for (const g of [{ ...q, quoter: { ...q.quoter!, sheetPlan: plan } }, { ...q, job: { stage: 'corte', sheetPlan: plan, pieceState: { 1: 1 } } as unknown as QuoteJob }] as Quote[]) expect(hojas(quoteItems(g, biz))).toEqual(obra(g))
  })
  it('un escritorio que va como otro producto también se corta y se compra', () => {
    const desk = sellar({ ...DEFAULT_FORM, type: 'escritorio', q: 1, km: 0, desk: { largo: 160, fondo: 60, alto: 75, cajones: 2 } })
    const q = quote(base('comoda'), [desk])
    expect(shopData(q, biz).pieces.length).toBeGreaterThan(shopData(quote(base('comoda')), biz).pieces.length)
    expect(hojas(quoteItems(q, biz))).toEqual(obra(q))
  })
  it('con un retazo escogido se compra una hoja menos y no deja retazos que no existen', () => {
    const f = sellar({ ...DEFAULT_FORM, type: 'escritorio', q: 1, km: 0, desk: { largo: 160, fondo: 60, alto: 75, cajones: 2 } })
    const sin = quote(f)
    if (!sin.quoter!.cut) throw new Error('sin despiece')
    const con = { ...sin, job: { stage: 'corte', useOffcuts: [{ id: 'r1', kind: 'tablero', l: 1300, a: 900, esp: 15, color: 'Blanco' }] } as unknown as QuoteJob }
    expect(hojas(shoppingList(sin, DUENO))[0] - hojas(shoppingList(con, DUENO))[0]).toBe(1)
    expect(hojas(shoppingList(con, DUENO))).toEqual(obra(con))
    const p = planMaterialUse(biz, con)!
    expect(p.offcuts.filter((o) => o.kind === 'tablero').every((o) => cutPlan(con, biz, con.job).sheets.some((s) => s.kind === 'Tablero' && (s.rest ?? []).some((r) => Math.floor(r.l) === o.l && Math.floor(r.a) === o.a)))).toBe(true)
  })
})

describe('disco de 2 mm y hoja sin refilar', () => {
  it('son los valores de fábrica, y los retazos usan ese disco', () => {
    expect([DEFAULT_CONFIG.sierra, DEFAULT_CONFIG.refile]).toEqual([2, 0])
    const stock = [{ id: 'a', kind: 'tablero' as const, esp: 15, color: 'Blanco', l: 802, a: 400, at: '' }]
    const p = [{ n: 'Repisa', l: 400, a: 400, q: 2 }]
    expect(planWithOffcuts(p, stock, { kind: 'tablero', esp: 15 }).fits).toBe(true)
    expect(planWithOffcuts(p, stock, { kind: 'tablero', esp: 15 }, { kerf: 4 }).fits).toBe(false)
  })
  it('la base de cama respeta el refilado en 0: 3 hojas y el mismo precio', () => {
    const s = { ...DEFAULT_BASE, colchonA: 100, colchonL: 190, alto: 35, cajones: 4, cabecera: false }
    const de = (c: Partial<QuoterConfig>) => { const r = nido(s, { ...DUENO, ...c }); if ('error' in r) throw new Error(r.error); return r }
    expect([de({ sierra: 4, refile: 10 }).hojas, de({}).hojas]).toEqual([4, 3])
    expect(de({}).precio).toBe(de({ sierra: 4, refile: 10 }).precio)
  })
})

it('una puerta escrita ancho × alto lleva sus bisagras en el lado largo', () => {
  const p = { n: 'Puerta', l: 600, a: 2000, q: 1, e: 'GGGG', fiel: true as const }
  expect(drillPlans([p])[0].holes.map((h) => h.x)).toEqual([100, 700, 1300, 1900])
  const m = newMaterial(DUENO), pieces = fromBases([p], m, m)
  expect(pieces[0].drills35).toBe(4)
  const v = JSON.parse(cortecloudJson({ ...newProject(DUENO), materials: [m], pieces })).parts[0].machining.verticalDrills
  expect(v.map((h: { x: number }) => h.x)).toEqual([100, 700, 1300, 1900])
  expect(v.every((h: { y: number }) => h.y === 22)).toBe(true)
})

it('un aparato lleva su material para calcular el anticipo', () => {
  expect(applianceLine('Estufa', 500000, 420000).materialCents).toBe(420000)
})
