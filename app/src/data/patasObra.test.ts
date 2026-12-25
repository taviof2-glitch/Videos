import { beforeEach, describe, expect, it } from 'vitest'
import { conPatas, defaultOpts, defaultValues, templateOf, TEMPLATES, type BaseOpts, type BaseState } from './bases'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { db } from './db'
import { DESIGN_KEY } from './design'
import { listJobs, setJobStage, startJob } from './jobs'
import { baseItems, quoteItems } from './materialNeeds'
import { matchMaterial, withColor } from './materialUse'
import { createQuote } from './quotes'
import { DEFAULT_CONFIG as cfg, DEFAULT_FORM, saveQuoterQuote, type QuoterForm } from './quoter'
import { resumenMueble } from './resumenMueble'
import { materialCount } from './standards'
import type { Business, JobStage, WorkMaterial } from './types'
import { assemblySteps, cutPlan, dejarPiezas, fijaPiezas, obraAvisos, setPieceState, shopData, toggleAssemblyStep, usarPiezas } from './workshop'

let biz: Business
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' })
})

const st = (key: string, v: Record<string, number> = {}, o: Partial<BaseOpts> = {}): BaseState => { const t = templateOf(key); return { key, values: { ...defaultValues(t), ...v }, opts: { ...defaultOpts(cfg, t), ...o } } }
const tv = conPatas(st('tv_piso'), 700, 350)
const apoyos = (s: BaseState) => baseItems(s, cfg).filter((i) => /pata|rueda/i.test(i.name))
const form = (base: BaseState) => ({ ...DEFAULT_FORM, type: 'otro', q: 1, base }) as QuoterForm
const extra = { customer: 'Ana', phone: '', description: '', delivery: '', iva: false, ivaRate: 0 } as Parameters<typeof saveQuoterQuote>[2]

async function obra(base: BaseState, stage: JobStage) {
  const q = await saveQuoterQuote(biz, form(base), extra)
  await startJob(q.id)
  if (stage !== 'anticipo') await setJobStage(q.id, stage)
  return ve()
}
async function ve() {
  const b = (await db.business.get(biz.id))!, j = (await listJobs(b.id))[0], d = shopData(j.quote, b, j.job, j.title)
  return { b, j, d, av: obraAvisos(d, j.quote, b, j.job, j.title) }
}
const obraSin = async (base: BaseState) => { await db.quote.clear(); return obra(base, 'anticipo') }
/** Cambia el mueble desde el Cotizador, como lo hace el dueño. */
const cambia = async (base: BaseState, id: string) => { await saveQuoterQuote((await db.business.get(biz.id))!, form(base), { ...extra, quoteId: id }); return ve() }
const donde = (v: Awaited<ReturnType<typeof ve>>) => { const p = cutPlan(v.j.quote, v.b, v.j.job, v.j.title); return p.sheets.map((s) => [s.kind, ...s.steps.map((x) => [x.no, x.x, x.y, x.w, x.h])]) }

describe('material: patas de madera y ruedas', () => {
  it('se compran con su alto, en lugar de las niveladoras', () => {
    expect(apoyos(tv)).toEqual([{ name: 'Patas de madera de 35 cm', qty: 4, unit: 'piezas' }])
    expect(apoyos({ ...tv, opts: { ...tv.opts, iguales: 2 } })[0].qty).toBe(8)
    expect(apoyos(conPatas(st('tv_piso'), 700, 125))[0].name).toBe('Patas de madera de 12.5 cm')
    // Sin su alto dicho son las de siempre.
    expect(apoyos(st('tv_piso', {}, { apoyo: 'madera' }))).toEqual([{ name: 'Patas de madera de 20 cm', qty: 4, unit: 'piezas' }])
    expect(apoyos(st('closet', {}, { apoyo: 'ruedas' }))).toEqual([{ name: 'Ruedas', qty: 4, unit: 'piezas' }])
    expect(apoyos(st('closet')).map((i) => i.name)).toEqual(['Patas niveladoras'])
  })
  it('salen en lo que lleva la obra', async () => {
    const v = await obra(tv, 'anticipo')
    expect(quoteItems(v.j.quote!, v.b).filter((i) => /pata/i.test(i.name))).toMatchObject([{ name: 'Patas de madera de 35 cm', qty: 4 }])
    expect(materialCount([], v.d.pieces, v.d.hw, false, v.d.apoyo).herrajes).toContain('4 patas de madera de 35 cm')
  })
  it('el taller no las confunde con tableros, niveladoras ni otro alto', () => {
    const m = (id: string, name: string) => ({ id, name, unit: 'piezas', stock: 9, prices: [] }) as unknown as WorkMaterial
    const list = [m('niv', 'Patas niveladoras'), m('p20', 'Patas de madera 20 cm'), m('p35', 'Pata de madera de 35 cm'), m('tab', 'Tablero de madera de 18 mm'), m('rue', 'Rueda de 2 pulgadas')]
    expect(matchMaterial('Patas de madera de 35 cm', list, 'Nogal')).toBe('p35')
    expect(matchMaterial('Patas de madera de 40 cm', list)).toBe('')
    expect(matchMaterial('Patas niveladoras', list)).toBe('niv')
    expect(matchMaterial('Patas niveladoras', list.slice(1))).toBe('')
    expect(matchMaterial('Ruedas', list)).toBe('rue')
    expect(matchMaterial('Tablero de madera de 18 mm', list)).toBe('tab')
    expect(withColor([{ name: 'Patas de madera de 35 cm' }], 'Nogal')).toEqual([{ name: 'Patas de madera de 35 cm' }])
  })
})

describe('armado con patas', () => {
  const paso = (d: Parameters<typeof assemblySteps>[0]) => assemblySteps(d).find((s) => s.title === 'Zoclo y apoyos')
  it('dice cuántas patas y de qué alto', async () => {
    const p = paso((await obra(tv, 'anticipo')).d)!
    expect(p.hardware).toEqual(['4 patas de madera de 35 cm'])
    expect(p.text).toMatch(/^Fija las patas de madera de 35 cm con el mueble acostado/)
  })
  it('un mueble normal dice lo mismo que siempre', async () => {
    const { d } = await obra(st('closet'), 'anticipo')
    expect(d.apoyo).toBeUndefined()
    expect(paso(d)).toMatchObject({ text: 'Fija el zoclo o las patas con el mueble acostado.', hardware: [`${d.hw.pata} patas niveladoras`] })
  })
  it('sin el alto dicho no aparece un paso nuevo: las palomitas guardadas siguen en el suyo', async () => {
    const sin = (await obra(st('caja_libre'), 'anticipo')).d, antes = assemblySteps(sin).map((s) => s.title)
    await db.quote.clear()
    const { d } = await obra(st('caja_libre', {}, { apoyo: 'madera' }), 'anticipo'), ahora = assemblySteps(d)
    expect(ahora.map((s) => s.title)).toEqual(antes)
    expect(ahora.flatMap((s) => s.hardware)).toContain('4 patas de madera de 20 cm')
  })
})

describe('una obra en corte no cambia sola', () => {
  it.each(['corte', 'armado'] as const)('en %s sin marcas: siguen sus piezas, avisa y ofrece las nuevas', async (stage) => {
    const v = await obra(st('tv_piso', { alto: 700 }), stage), hojas = donde(v)
    expect(v.j.job.pieces).toBeUndefined()
    const a = await cambia(conPatas(st('tv_piso'), 700, 350), v.j.quote!.id)
    expect(a.d.pieces).toEqual(v.d.pieces)
    expect(donde(a)).toEqual(hojas)
    expect(a.j.job.stage).toBe(stage)
    expect(a.av.cambio?.notas.some((n) => /^Lateral: /.test(n))).toBe(true)
    await usarPiezas(a.j.id, a.av.cambio!.nuevas, a.d)
    const b = await ve()
    expect(b.av.cambio).toBeUndefined()
    expect(b.d.pieces).toEqual(a.av.cambio!.nuevas)
    expect(b.d.pieces.some((p) => p.n === 'Lateral' && [p.l, p.a].includes(335))).toBe(true)
  })
  it('«Dejarla como está» quita el aviso, y marcar después sigue con las mismas piezas', async () => {
    const v = await obra(st('tv_piso', { alto: 700 }), 'corte')
    const a = await cambia(tv, v.j.quote!.id)
    await dejarPiezas(a.j.id, a.d)
    let b = await ve()
    expect(b.av.cambio).toBeUndefined()
    await setPieceState(b.j.id, 1, 1, b.d)
    b = await ve()
    expect(b.d.pieces).toEqual(v.d.pieces)
    expect(b.j.job.pieceState).toEqual({ 1: 1 })
  })
  it('aunque el mueble cambie de liso a con veta, las hojas no se mueven', async () => {
    const v = await obra(st('closet'), 'corte'), hojas = donde(v)
    const a = await cambia(st('closet', { alto: 2300 }, { veta: true }), v.j.quote!.id)
    expect(a.d.pieces).toEqual(v.d.pieces)
    expect(donde(a)).toEqual(hojas)
  })
  it('guardar sin cambiar el mueble no avisa nada', async () => {
    const v = await obra(tv, 'corte'), a = await cambia(tv, v.j.quote!.id)
    expect(a.d.pieces).toEqual(v.d.pieces)
    expect(a.av).toEqual({})
  })
  it.each(['anticipo', 'material'] as const)('en %s todavía sigue a la cotización', async (stage) => {
    const v = await obra(st('tv_piso', { alto: 700 }), stage), a = await cambia(tv, v.j.quote!.id)
    expect(a.j.job.pieces).toBeUndefined()
    expect(a.d.pieces).not.toEqual(v.d.pieces)
    expect(a.av).toEqual({})
  })
  it('no toca las piezas que ya tenía guardadas ni una obra sin medidas', async () => {
    const v = await obra(st('tv_piso'), 'corte'), pieces = [{ n: 'Lateral', l: 700, a: 400, q: 2, e: '----' }]
    await db.quote.where('id').equals(v.j.quote!.id).modify((q) => { q.job!.pieces = pieces })
    await fijaPiezas((await ve()).j.quote!, v.b)
    const f = (await ve()).j.job
    expect(f).toEqual({ ...v.j.job, pieces, herrajes: f.herrajes, piezasDe: f.piezasDe })
    expect(f.herrajes?.hw).toEqual(v.d.hw)
    await db.quote.clear()
    const c = await createContact(biz.id, 'customer', { name: 'Luis' })
    const q = await createQuote(biz.id, { title: 'Buró', contactId: c.id, validUntil: '2026-12-30', items: [{ name: 'Buró', quantity: 1, unitPriceCents: 100 }] })
    await startJob(q.id); await setJobStage(q.id, 'corte')
    const s = await ve()
    await fijaPiezas(s.j.quote!, s.b)
    expect((await ve()).j.job).toEqual(s.j.job)
  })
  it('las patas van con sus piezas: no se mezclan las de antes con las nuevas', async () => {
    const v = await obra(tv, 'corte'), a = await cambia(conPatas(st('tv_piso'), 700, 200), v.j.quote!.id), dice = (x: typeof a) => assemblySteps(x.d).flatMap((s) => s.hardware).filter((h) => /pata/.test(h)), compra = (x: typeof a) => quoteItems(x.j.quote!, x.b).filter((i) => /pata/i.test(i.name)).map((i) => i.name)
    expect([a.d.pieces, a.d.apoyo, a.d.hw]).toEqual([v.d.pieces, v.d.apoyo, v.d.hw])
    expect([dice(a), compra(a)]).toEqual([['4 patas de madera de 35 cm'], ['Patas de madera de 35 cm']])
    expect(a.av.cambio!.notas[0]).toBe('Apoyo: 4 patas de madera de 20 cm (antes 4 patas de madera de 35 cm)')
    await dejarPiezas(a.j.id, a.d)
    const b = await ve()
    expect([b.av.cambio, dice(b), compra(b)]).toEqual([undefined, ['4 patas de madera de 35 cm'], ['Patas de madera de 35 cm']])
    const c = await cambia(conPatas(st('tv_piso'), 700, 250), b.j.quote!.id)
    await usarPiezas(c.j.id, c.av.cambio!.nuevas, c.d)
    const d = await ve()
    expect([d.av.cambio, dice(d), compra(d)]).toEqual([undefined, ['4 patas de madera de 25 cm'], ['Patas de madera de 25 cm']])
    expect(d.d.pieces.some((p) => p.n === 'Lateral' && [p.l, p.a].includes(435))).toBe(true)
  })
  it('fijar las piezas no cambia la lista de material de ningún mueble', async () => {
    for (const t of TEMPLATES) for (const apoyo of ['normal', 'madera', 'ruedas'] as const) {
      const v = await obraSin(st(t.key, {}, { apoyo })), antes = quoteItems(v.j.quote!, v.b), job = { ...v.j.job, pieces: v.d.pieces, herrajes: undefined }
      if (!v.d.pieces.length) continue
      await usarPiezas(v.j.id, v.d.pieces, v.d)
      const a = await ve()
      expect([t.key, apoyo, quoteItems(a.j.quote!, a.b)]).toEqual([t.key, apoyo, antes])
      expect(a.d.hw).toEqual(shopData({ ...v.j.quote!, job }, v.b).hw)
    }
  }, 60000)
  it('si solo cambia el alto de las patas también avisa', async () => {
    const v = await obra(tv, 'corte'), a = await cambia(conPatas(st('tv_piso'), 550, 200), v.j.quote!.id)
    expect(a.av.cambio).toEqual({ notas: ['Apoyo: 4 patas de madera de 20 cm (antes 4 patas de madera de 35 cm)'], nuevas: v.d.pieces })
    await usarPiezas(a.j.id, a.av.cambio!.nuevas, a.d)
    const b = await ve()
    expect([b.av, b.d.apoyo?.otros[0].alto]).toEqual([{}, 200])
  })
  it('una obra que ya tenía sus piezas de antes, sin herrajes guardados, se queda con las patas que se ven', async () => {
    const v = await obra(tv, 'corte')
    await setPieceState(v.j.id, 1, 1, v.d)
    await db.quote.where('id').equals(v.j.quote!.id).modify((q) => { delete q.job!.herrajes })
    const a = await cambia(conPatas(st('tv_piso'), 700, 200), v.j.quote!.id)
    expect(a.d.apoyo?.otros[0].alto).toBe(350)
    expect(a.av.cambio?.notas[0]).toContain('Apoyo')
  })
  it('si otro teléfono cambió las piezas, los herrajes guardados ya no cuentan', async () => {
    const v = await obra(tv, 'corte')
    await setPieceState(v.j.id, 1, 1, v.d)
    await db.quote.where('id').equals(v.j.quote!.id).modify((q) => { q.job!.pieces = [{ n: 'Lateral', l: 700, a: 400, q: 2, e: '----' }]; q.job!.herrajes!.hw.bis = 99 })
    expect((await ve()).d.hw.bis).toBe(v.d.hw.bis)
  })
  it('las palomitas no se recorren si el mueble gana el paso de las patas', async () => {
    const v = await obra(st('caja_libre'), 'armado'), n = assemblySteps(v.d).findIndex((s) => s.title === 'Fondo')
    await toggleAssemblyStep(v.j.id, n, v.d)
    const hechos = (x: typeof a) => (x.j.job.assemblyDone ?? []).map((i) => assemblySteps(x.d)[i].title)
    const a = await cambia(conPatas(st('caja_libre'), 900, 200), v.j.quote!.id)
    expect(hechos(a)).toEqual(['Fondo'])
    await usarPiezas(a.j.id, a.av.cambio!.nuevas, a.d)
    const b = await ve()
    expect([hechos(b), assemblySteps(b.d).some((s) => s.title === 'Zoclo y apoyos')]).toEqual([['Fondo'], true])
  })
  it('una guardada sin contestar se avisa en el taller antes de cortar, sin cambiarla', async () => {
    const v = await obra(st('tv_piso', { alto: 700 }, { apoyo: 'madera' }), 'material')
    expect(v.av).toEqual({ patas: [700] })
    expect((await obraSin(tv)).av).toEqual({})
    expect((await obraSin(st('ropero_infantil'))).av).toEqual({})
  })
  it('las palomitas del armado siguen al usar las piezas nuevas', async () => {
    const v = await obra(st('tv_piso', { alto: 700 }), 'armado'), n = assemblySteps(v.d).findIndex((s) => s.title === 'Fondo')
    await toggleAssemblyStep(v.j.id, n, v.d)
    const a = await cambia(tv, v.j.quote!.id)
    await usarPiezas(a.j.id, a.av.cambio!.nuevas, a.d)
    const b = await ve()
    expect((b.j.job.assemblyDone ?? []).map((i) => assemblySteps(b.d)[i].title)).toEqual(['Fondo'])
  })
})

it('la descripción del diseño 3D dice el alto total', () => {
  const s = st(DESIGN_KEY, { ancho: 1500, alto: 700, fondo: 400 })
  expect(resumenMueble(s)).toMatch(/^Diseño 150×70×40 cm/)
  expect(resumenMueble(conPatas(s, 700, 350))).toMatch(/^Diseño 150×70×40 cm/)
})
