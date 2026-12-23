import { beforeEach, describe, expect, it } from 'vitest'
import { buildBase, defaultOpts, defaultValues, templateOf, type BaseState } from './bases'
import { createBusiness } from './business'
import { sellarBase } from './carpentry'
import { createContact } from './contacts'
import { db } from './db'
import { listJobs, startJob } from './jobs'
import { createQuote } from './quotes'
import { expandLabels } from './labels'
import { cutHabits } from './priceLearning'
import { DEFAULT_CONFIG, DEFAULT_FORM, type QuoterForm } from './quoter'
import type { Business, QuoterSnapshot } from './types'
import { cutPlan, proposePieces, saveJobPieces, setPieceState, shopData, toggleAssemblyStep, voiceCommand, type ShopData } from './workshop'

let biz: Business
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' })
})

async function job() {
  const ana = await createContact(biz.id, 'customer', { name: 'Ana', phone: '3781112233' })
  const q = await createQuote(biz.id, { title: 'Buró', contactId: ana.id, validUntil: '2026-12-30', items: [{ name: 'Buró', quantity: 1, unitPriceCents: 205000 }] })
  await startJob(q.id)
  return (await listJobs(biz.id))[0]
}
const saved = async () => (await listJobs(biz.id))[0].job

describe('pasos del armado', () => {
  it('las palomitas se guardan en la obra y se pueden quitar', async () => {
    const j = await job()
    await toggleAssemblyStep(j.id, 2)
    await toggleAssemblyStep(j.id, 0)
    expect((await saved()).assemblyDone).toEqual([0, 2])
    await toggleAssemblyStep(j.id, 2)
    expect((await saved()).assemblyDone).toEqual([0])
    await toggleAssemblyStep(j.id, 0)
    expect((await saved()).assemblyDone).toBeUndefined()
  })

  it('dos toques seguidos no se pisan, ni con el avance de las piezas', async () => {
    const j = await job()
    await Promise.all([toggleAssemblyStep(j.id, 1), toggleAssemblyStep(j.id, 3), setPieceState(j.id, 4, 1)])
    expect(await saved()).toMatchObject({ assemblyDone: [1, 3], pieceState: { '4': 1 } })
  })

  it('corregir el despiece a mano reinicia los pasos, igual que el avance de las piezas', async () => {
    const j = await job()
    await toggleAssemblyStep(j.id, 1)
    await saveJobPieces(j.id, [{ n: 'Lateral', l: 700, a: 400, q: 2, e: '----' }])
    expect((await saved()).assemblyDone).toBeUndefined()
  })
})

describe('manos libres en el corte', () => {
  it('solo las palabras completas marcan la pieza', () => {
    for (const t of ['listo', 'Listo.', 'ya quedó', 'ya quedo', 'ya está', 'la siguiente', 'cortada', 'está lista']) expect(voiceCommand(t), t).toBe('listo')
    for (const t of ['pásame la raya', 'vaya', 'en la playa', 'apoya aquí', 'ya casi', 'ya', 'playlist', '']) expect(voiceCommand(t), t).toBeUndefined()
  })
  it('regresar a la pieza anterior', () => {
    for (const t of ['atrás', 'atras', 'la anterior', 'regresa']) expect(voiceCommand(t), t).toBe('atras')
    expect(voiceCommand('contraste')).toBeUndefined()
  })
})

// Las marcas van por número de pieza a lo largo de toda la obra: si una plantilla cambia y agrega una pieza, las de los
// muebles que siguen se recorren. Por eso una obra con marcas de antes se sigue armando con las piezas de siempre.
describe('las marcas siguen en su pieza', () => {
  const cfg = DEFAULT_CONFIG
  const st = (key: string, v: Record<string, number> = {}): BaseState => { const t = templateOf(key); return { key, values: { ...defaultValues(t), ...v }, opts: defaultOpts(cfg, t) } }
  const mesa = st('mesa_centro', { cajones: 2 }), buro = st('buro')
  const form = (base?: BaseState, more: Partial<QuoterForm> = {}): QuoterForm => ({ ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, ...(base && { base }), ...more })
  async function obra(quoter: Partial<QuoterForm> & { desc?: string; lines?: { form: QuoterForm }[] } | undefined, title = 'Mesa de centro y buró') {
    const c = await createContact(biz.id, 'customer', { name: 'Ana', phone: '3781112233' })
    const q = await createQuote(biz.id, { title, contactId: c.id, validUntil: '2026-12-30', items: [{ name: title, quantity: 1, unitPriceCents: 500000 }] })
    if (quoter) await db.quote.update(q.id, { quoter: quoter as unknown as QuoterSnapshot })
    await startJob(q.id)
    return (await listJobs(biz.id))[0]
  }
  const nombre = (d: ShopData, no: number) => { const u = expandLabels(d.pieces).find((x) => x.no === no)!; return `${u.name} ${u.l}×${u.a}` }
  const viejas = (...bs: BaseState[]) => expandLabels(bs.flatMap((b) => buildBase(b, cfg).pieces))

  it('con despiece de medidas: lo guardado sin el candado da las mismas piezas con los mismos números', async () => {
    const j = await obra({ ...form(mesa), lines: [{ form: form(buro) }] })
    const units = viejas(mesa, buro), nMesa = viejas(mesa).length
    const no = units[nMesa].no
    await setPieceState(j.id, no, 1, shopData(j.quote, biz, j.job))
    const j2 = (await listJobs(biz.id))[0], d = shopData(j2.quote, biz, j2.job)
    expect(d.source).toBe('medidas')
    expect(j2.job.pieces).toBeUndefined()
    expect(j2.job.pieceState).toEqual({ [no]: 1 })
    expect(expandLabels(d.pieces).map((u) => [u.no, u.name, u.l, u.a])).toEqual(units.map((u) => [u.no, u.name, u.l, u.a]))
    // Con las corregidas la mesa trae su división: el buró se recorrería una pieza.
    expect(expandLabels(buildBase(sellarBase(mesa), cfg).pieces)).toHaveLength(nMesa + 1)
  })

  it('la primera marca guarda el acomodo que se ve; al corregir las piezas se quita y el avance empieza de cero', async () => {
    const j = await obra({ ...form(mesa) })
    const antes = cutPlan(j.quote, biz, j.job).sheets
    await setPieceState(j.id, 1, 1, shopData(j.quote, biz, j.job))
    const j2 = (await listJobs(biz.id))[0]
    expect(j2.job.sheetPlan?.tablero?.plan.sheets.length).toBe(antes.filter((s) => s.kind === 'Tablero').length)
    expect(cutPlan(j2.quote, biz, j2.job).sheets).toEqual(antes)
    // Otra marca, y quitarlas todas, no lo mueven.
    await setPieceState(j.id, 2, 1, shopData(j2.quote, biz, j2.job))
    expect((await listJobs(biz.id))[0].job.sheetPlan).toEqual(j2.job.sheetPlan)
    await saveJobPieces(j.id, [{ n: 'Costado', l: 560, a: 720, q: 1, e: 'D---', fiel: true }, { n: 'Tapa', l: 300, a: 800, q: 1, e: '----' }])
    const j3 = (await listJobs(biz.id))[0].job
    expect(j3.sheetPlan).toBeUndefined()
    expect(j3.pieceState).toBeUndefined()
    expect(j3.pieces!.map((p) => [p.l, p.a])).toEqual([[560, 720], [800, 300]])
  })

  it('con despiece propuesto y marcas de antes: usa la plantilla de siempre y no guarda nada', async () => {
    const j = await obra({ ...form(undefined, { type: 'tv', q: 2 }), lines: [{ form: form(undefined, { type: 'cocina_inf', q: 2 }) }] }, 'TV y cocina')
    const vieja = proposePieces(j.quote, j.title, cfg, false)!
    const total = expandLabels(vieja.pieces).length
    await setPieceState(j.id, total, 2) // como lo guardaba la app de antes: solo la marca
    const j2 = (await listJobs(biz.id))[0], d = shopData(j2.quote, biz, j2.job)
    expect(d.source).toBe('propuesto')
    expect(d.pieces).toEqual(vieja.pieces)
    const antes = nombre(d, total)
    await setPieceState(j.id, 1, 1, d)
    await toggleAssemblyStep(j.id, 0, d)
    const j3 = (await listJobs(biz.id))[0], d3 = shopData(j3.quote, biz, j3.job)
    expect(j3.job.pieces).toBeUndefined()
    expect(nombre(d3, total)).toBe(antes)
    expect(d3.pieces).toEqual(vieja.pieces)
  })

  it('mesa de centro + buró propuestos por el nombre: la marca del buró no se mueve', async () => {
    const j = await obra({ ...form(), desc: 'Buró' }, 'Mesa de centro')
    const nMesa = viejas(st('mesa_centro')).length, units = viejas(st('mesa_centro'), buro), no = units[nMesa].no
    await setPieceState(j.id, no, 1)
    const j2 = (await listJobs(biz.id))[0], d = shopData(j2.quote, biz, j2.job)
    expect(d.source).toBe('propuesto')
    expect(expandLabels(d.pieces).map((u) => [u.no, u.name, u.l, u.a])).toEqual(units.map((u) => [u.no, u.name, u.l, u.a]))
  })

  it('por el nombre: los pasos del armado también cuentan como avance', async () => {
    const j = await obra(undefined, 'Cómoda')
    await toggleAssemblyStep(j.id, 1)
    const j2 = (await listJobs(biz.id))[0]
    const v = shopData(j2.quote, biz, j2.job).pieces.find((p) => p.n === 'Vertical')!
    expect(v.l).toBe(705)
  })

  it('una obra nueva guarda sus piezas con la primera marca, y ya no se mueven', async () => {
    const j = await obra(undefined, 'Cómoda')
    const d = shopData(j.quote, biz, j.job)
    expect(d.source).toBe('propuesto')
    expect(d.pieces.find((p) => p.n === 'Vertical')!.l).toBe(690)
    await Promise.all([setPieceState(j.id, 3, 1, d), setPieceState(j.id, 4, 1, d)])
    const j2 = (await listJobs(biz.id))[0]
    expect(j2.job).toMatchObject({ piecesAuto: true, pieceState: { '3': 1, '4': 1 } })
    expect(j2.job.pieces).toEqual(d.pieces)
    const d2 = shopData(j2.quote, biz, j2.job)
    // Sigue siendo un despiece propuesto: se puede revisar y guardar, y no cuenta como corregido por el dueño.
    expect(d2).toMatchObject({ source: 'propuesto', from: d.from, puertas: d.puertas, cajones: d.cajones })
    // Quitar la marca no borra las piezas.
    await setPieceState(j.id, 3, 0, d2); await setPieceState(j.id, 4, 0, d2)
    expect((await saved()).pieces).toEqual(d.pieces)
    await saveJobPieces(j.id, [{ n: 'Lateral', l: 700, a: 400, q: 2, e: '----' }])
    const j3 = (await listJobs(biz.id))[0]
    expect(j3.job.piecesAuto).toBeUndefined()
    expect(j3.job.pieceState).toBeUndefined()
    expect(shopData(j3.quote, biz, j3.job).source).toBe('guardado')
    await saveJobPieces(j.id, undefined)
    expect((await saved()).pieces).toBeUndefined()
  })

  it('las piezas que guardó la app sola no enseñan un despiece', async () => {
    const quoter = { ...form(undefined, { type: 'tv', q: 2 }) }
    const j = await obra(quoter, 'TV')
    const d = shopData(j.quote, biz, j.job)
    await setPieceState(j.id, 1, 1, d)
    expect(cutHabits(biz, await listJobs(biz.id))).toEqual([])
    await saveJobPieces(j.id, d.pieces.slice(1))
    expect(cutHabits(biz, await listJobs(biz.id))).toHaveLength(1)
  })
})
