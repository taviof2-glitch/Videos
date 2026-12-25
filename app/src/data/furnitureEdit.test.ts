import { beforeEach, describe, expect, it } from 'vitest'
import { passToJob } from './accept'
import { calcBaseOnce, defaultOpts, defaultValues, templateOf, type BaseState } from './bases'
import { createBusiness } from './business'
import { nuevo } from './carpentry'
import { db } from './db'
import { addPayment } from './debts'
import { DEFAULT_DESIGN, DESIGN_KEY, setSize, split, leaf, type Design } from './design'
import { firmaMuebles, mergeEdits, mergeStaleQuote } from './edits'
import { cambiarMueble, huellaMueble, leerMueble, MuebleCambiado, mueblesDe, vistaPrevia, type Slot } from './furnitureEdit'
import { DEFAULT_KITCHEN, kitchenTitle } from './kitchen'
import { listJobs, mutateJob, setJobStage, startJob } from './jobs'
import { convertQuote, getQuoteItems } from './quotes'
import { conId, DEFAULT_CONFIG as cfg, DEFAULT_FORM, lineOf, quoterSettings, saveQuoterQuote, type QuoterForm } from './quoter'
import type { Business, JobStage, Quote } from './types'
import { attachView, makeView, vistaAtrasada } from './view3d'
import { cutPlan, hasMarks, hojasEmpezadas, obraAvisos, saveJobPieces, setPieceStates, shopData } from './workshop'

let biz: Business
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' })
})

const st = (key: string, v: Record<string, number> = {}): BaseState => { const t = templateOf(key); return { key, values: { ...defaultValues(t), ...v }, opts: defaultOpts(cfg, t) } }
const tres: Design = { ...DEFAULT_DESIGN, root: split('col', [leaf('cajones', 4), leaf('repisas', 3), leaf('puertas')]) }
const dis = (ancho = 1800, d: Design = tres): BaseState => ({ ...st(DESIGN_KEY, { ancho, alto: 1200, fondo: 450 }), design: d })
const form = (base: BaseState, x: Partial<QuoterForm> = {}) => nuevo({ ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, xmat: calcBaseOnce(base, cfg).material, xhrs: calcBaseOnce(base, cfg).hours, base, ...x } as QuoterForm)
const extra = { customer: 'Ana', phone: '', description: '', delivery: '', iva: false, ivaRate: 0 } as Parameters<typeof saveQuoterQuote>[2]
const cotiza = (base: BaseState, x: Partial<typeof extra> = {}, f: Partial<QuoterForm> = {}) => saveQuoterQuote(biz, form(base, f), { ...extra, ...x })
const lee = async (id: string) => (await db.quote.get(id))!
const negocio = async () => (await db.business.get(biz.id))!
const ancho = (b: BaseState, mm: number): BaseState => ({ ...b, values: { ...b.values, ancho: mm } })
/** Abre el mueble, lo cambia y lo guarda, como lo hace la pantalla. */
async function edita(id: string, slot: Slot, fn: (b: BaseState) => BaseState) {
  const q = await lee(id), { base, huella } = leerMueble(q, slot)!, nuevo = fn(base), pv = await vistaPrevia(q, await negocio(), slot, nuevo)
  await cambiarMueble(await negocio(), id, slot, nuevo, { huella })
  return { pv, antes: q, q: await lee(id) }
}
const todo = async () => JSON.stringify(await Promise.all(db.tables.map((t) => t.toArray())))
async function ve() {
  const b = await negocio(), j = (await listJobs(b.id))[0], d = shopData(j.quote, b, j.job, j.title)
  return { b, j, d, av: obraAvisos(d, j.quote, b, j.job, j.title), hojas: hojasEmpezadas(j.job, d) }
}
async function obra(base: BaseState, stage: JobStage = 'anticipo') {
  const q = await cotiza(base)
  await startJob(q.id)
  if (stage !== 'anticipo') await setJobStage(q.id, stage)
  return q.id
}
const dinero = async (id: string) => { const q = await lee(id); return { total: q.totalCents, sub: q.subtotalCents, adv: q.advanceCents, title: q.title, notes: q.notes, items: await getQuoteItems(id), txn: await db.txn.toArray(), pagos: await db.payment.toArray(), txnItems: await db.txnItem.toArray() } }
/** Marca como cortadas las piezas de la primera hoja. */
async function corta(id: string) {
  const v = await ve(), hoja = cutPlan(v.j.quote, v.b, v.j.job, v.j.title).sheets[0]
  await setPieceStates(id, hoja.steps.map((s) => s.no), 1, v.d)
  return hoja
}

describe('leer y ver antes de guardar', () => {
  it('no escriben nada, y guardar lo mismo tampoco', async () => {
    const q = await cotiza(dis()), antes = await todo()
    const m = leerMueble(q, 'main')!
    expect((await vistaPrevia(q, biz, 'main', ancho(m.base, 1200))).cambios.length).toBeGreaterThan(0)
    expect(await vistaPrevia(q, biz, 'main', m.base)).toMatchObject({ igual: true, cambios: [], avisos: [] })
    await cambiarMueble(biz, q.id, 'main', m.base, { huella: m.huella })
    expect(await todo()).toBe(antes)
  })
  it('lo que no cabe no se guarda y dice por qué', async () => {
    const q = await cotiza(dis()), m = leerMueble(q, 'main')!, d = m.base.design!, col = (d.root as { parts: { id: string }[] }).parts
    const fijo = { ...ancho(m.base, 900), design: setSize(setSize(d, col[0].id, 500), col[1].id, 500) }, antes = await todo()
    expect((await vistaPrevia(q, biz, 'main', fijo)).error).toBeTruthy()
    await expect(cambiarMueble(biz, q.id, 'main', fijo, { huella: m.huella })).rejects.toThrow()
    expect((await vistaPrevia(q, biz, 'main', { ...st('buro'), opts: { ...st('buro').opts, apoyo: 'madera' } })).error).toMatch(/patas/)
    expect(await todo()).toBe(antes)
  })
  it('si cambió mientras se editaba, no se encima', async () => {
    const q = await cotiza(dis()), m = leerMueble(q, 'main')!
    await edita(q.id, 'main', (b) => ancho(b, 1500))
    const antes = await todo()
    await expect(cambiarMueble(biz, q.id, 'main', ancho(m.base, 1000), { huella: m.huella })).rejects.toBeInstanceOf(MuebleCambiado)
    expect(await todo()).toBe(antes)
  })
  it('la huella no cambia aunque la nube regrese las llaves en otro orden', () => {
    const alreves = (x: unknown): unknown => (Array.isArray(x) ? x.map(alreves) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).reverse().map(([k, v]) => [k, alreves(v)])) : x)
    expect(huellaMueble(alreves(dis()) as BaseState)).toBe(huellaMueble(dis()))
  })
})

describe('cotización abierta', () => {
  it('toma el precio del Cotizador: lo que se vio es lo que queda, y las piezas son las del mueble nuevo', async () => {
    const id = (await cotiza(dis(), { iva: true, ivaRate: 16 }, { xmat: calcBaseOnce(dis(), cfg).material + 500 })).id
    await db.quote.update(id, { quoter: { ...(await lee(id)).quoter!, sheetPlan: { at: 'x' } as never } })
    const { pv, antes, q } = await edita(id, 'main', (b) => ancho(b, 1200))
    expect(pv.antesCents).toBe(antes.totalCents)
    expect(pv.ahoraCents).toBe(q.totalCents)
    expect(q.totalCents).toBeLessThan(antes.totalCents)
    // El extra del dueño se queda.
    expect(q.quoter!.xmat - q.quoter!.std!.mat).toBeCloseTo(500, 5)
    expect(q.quoter!.sheetPlan).toBeUndefined()
    expect(q.contactId).toBe(antes.contactId)
    // Igual que si se hubiera cotizado así desde el principio.
    const otra = await cotiza(ancho(dis(1800, antes.quoter!.base!.design!), 1200), { iva: true, ivaRate: 16 }, { xmat: calcBaseOnce(ancho(dis(1800, antes.quoter!.base!.design!), 1200), cfg).material + 500 })
    expect(q.totalCents).toBe(otra.totalCents)
    expect(shopData(q, biz).pieces).toEqual(shopData(otra, biz).pieces)
    expect((await getQuoteItems(id))[0].name).toMatch(/120 × /)
  })
  it('en cada lugar: producto, parte y parte de un producto; lo demás conserva su precio', async () => {
    const k = quoterSettings(biz), l = (f: QuoterForm) => conId(lineOf(k.cfg, k.types, f, k.mats, k.over))
    const parte = (b: BaseState) => { const r = calcBaseOnce(b, cfg); return { id: b.key, name: 'Mi mueble', material: r.material, hours: r.hours, base: b } }
    const juntos = (bs: BaseState[]) => nuevo({ ...form(bs[0]), base: undefined, parts: bs.map(parte), xmat: bs.reduce((a, b) => a + parte(b).material, 0), xhrs: bs.reduce((a, b) => a + parte(b).hours, 0) })
    const q = await saveQuoterQuote(biz, juntos([st('buro'), st('comoda')]), { ...extra, lines: [l(form(dis())), l(juntos([st('buro'), dis(1000)]))] })
    expect(mueblesDe(q).map((m) => m.slot)).toEqual(['part:0', 'part:1', 'line:0', 'line:1:part:0', 'line:1:part:1'])
    let v = q
    for (const { slot } of mueblesDe(q)) {
      const items = await getQuoteItems(q.id), b0 = leerMueble(v, slot)!.base
      const r = await edita(q.id, slot, (b) => ancho(b, b.values.ancho * 0.75))
      const luego = await getQuoteItems(q.id), i = slot.startsWith('line:') ? Number(slot[5]) : 2
      expect(r.pv.error).toBeUndefined()
      expect(r.q.totalCents, slot).toBe(r.pv.ahoraCents)
      expect(r.q.totalCents).toBeLessThan(v.totalCents)
      expect(luego.map((x) => x.unitPriceCents).filter((_, j) => j !== i)).toEqual(items.map((x) => x.unitPriceCents).filter((_, j) => j !== i))
      expect(leerMueble(r.q, slot)!.base).toEqual(ancho(b0, b0.values.ancho * 0.75))
      v = r.q
    }
    expect(v.quoter!.parts![0].name).toBe('Mi mueble')
  })
  it('«Mi precio» se mueve en proporción y avisa; al cambiar otro producto se queda', async () => {
    const k = quoterSettings(biz), q = await cotiza(dis(), { myPriceCents: 2_000_000, lines: [conId(lineOf(k.cfg, k.types, form(st('buro')), k.mats, k.over))] })
    const a = await edita(q.id, 'line:0', (b) => ancho(b, 700))
    expect(a.q.quoter!.mine!.cents).toBe(2_000_000)
    expect(a.pv.ahoraCents).toBe(a.q.totalCents)
    const b = await edita(q.id, 'main', (b) => ancho(b, 1200))
    expect(b.q.quoter!.mine!.cents).toBeLessThan(2_000_000)
    expect(b.pv.ahoraCents).toBe(b.q.totalCents)
    expect(b.pv.avisos.join()).toMatch(/tu propio precio/)
  })
  it('ya aceptada por el cliente: avisa', async () => {
    const q = await cotiza(dis())
    await db.quote.update(q.id, { status: 'accepted', acceptedOnline: '2026-01-01T00:00:00Z' })
    expect((await edita(q.id, 'main', (b) => ancho(b, 1200))).pv.avisos.join()).toMatch(/ya la aceptó/)
  })
  it('un mueble de antes (sin sello) sigue como estaba: no se le pone', async () => {
    const q = await saveQuoterQuote(biz, { ...DEFAULT_FORM, type: 'otro', q: 1, base: st('closet') } as QuoterForm, extra)
    const r = await edita(q.id, 'main', (b) => ({ ...ancho(b, 1500), opts: { ...b.opts, tv: 3 } }))
    expect(r.q.quoter!.base!.opts.tv).toBeUndefined()
    expect(r.q.quoter!.tv).toBeUndefined()
  })
})

describe('con pagos o en obra, el precio no se mueve', () => {
  it('venta con abono: cambian el mueble y sus piezas; total, artículos, venta y pagos quedan idénticos', async () => {
    const q = await cotiza(dis())
    await convertQuote(q.id, { credit: true })
    await addPayment(q.contactId, 100_000)
    const d0 = await dinero(q.id)
    const r = await edita(q.id, 'main', (b) => ancho(b, 2200))
    expect(await dinero(q.id)).toEqual(d0)
    expect(r.pv).toMatchObject({ antesCents: d0.total, ahoraCents: d0.total })
    expect(r.pv.precioFijo).toBeTruthy()
    expect(r.pv.diferenciaCents).toBeGreaterThan(0)
    expect(r.q.quoter!.costCents).toBeGreaterThan(q.quoter!.costCents)
    expect(r.q.edits!.length).toBe((r.antes.edits?.length ?? 0) + 1)
    expect(shopData(r.q, biz).pieces).not.toEqual(shopData(r.antes, biz).pieces)
  })
  it('venta por cobrar sin abonos y sin obra: la venta sigue a la cotización, como siempre', async () => {
    const q = await cotiza(dis())
    await convertQuote(q.id, { credit: true })
    const r = await edita(q.id, 'main', (b) => ancho(b, 1200))
    expect((await db.txn.toArray())[0].amountCents).toBe(r.q.totalCents)
    expect(r.q.totalCents).toBe(r.pv.ahoraCents)
  })
  it('obra que no se corta todavía: las piezas salen solas del mueble nuevo, sin avisos', async () => {
    const q = await cotiza(dis())
    await passToJob(q.id)
    const d0 = await dinero(q.id)
    await edita(q.id, 'main', (b) => ancho(b, 1200))
    const v = await ve()
    expect(await dinero(q.id)).toEqual(d0)
    expect(v.j.job.pieces).toBeUndefined()
    expect(v.av).toEqual({})
    expect(v.d.pieces).toEqual(shopData({ ...(await lee(q.id)), job: undefined }, biz).pieces)
  })
  it('obra en corte sin marcas: mueble y piezas cambian juntos', async () => {
    const id = await obra(dis(), 'corte')
    await edita(id, 'main', (b) => ancho(b, 1200))
    const v = await ve()
    expect(v.j.job.pieces).toEqual(v.d.calculado!().pieces)
    expect(v.av).toEqual({})
  })
  it('obra con marcas: las piezas que no cambian siguen marcadas, la hoja empezada se queda y los herrajes son los nuevos', async () => {
    const id = await obra(dis(), 'corte')
    const hoja = await corta(id), antes = await ve(), d0 = await dinero(id)
    // Un cajón menos en el primer espacio: las demás piezas son las mismas.
    const r = await edita(id, 'main', (b) => { const root = b.design!.root as Extract<Design['root'], { kind: 'split' }>; return { ...b, design: { ...b.design!, root: { ...root, parts: root.parts.map((p, i) => (i === 0 && p.kind === 'leaf' ? { ...p, n: 3 } : p)) } } } })
    const v = await ve()
    expect(await dinero(id)).toEqual(d0)
    expect(r.pv.cambios.length).toBeGreaterThan(0)
    expect(hasMarks(v.j.job)).toBe(true)
    expect(v.av).toEqual({})
    expect(v.d.pieces).toEqual(v.d.calculado!().pieces)
    expect(v.d.hw).toEqual(v.d.calculado!().hw)
    expect(v.d.hw.corr).not.toEqual(antes.d.hw.corr)
    const n = Object.keys(antes.j.job.pieceState!).length - Object.keys(v.j.job.pieceState!).length
    expect(n > 0).toBe(r.pv.avisos.some((a) => /Ya cortaste/.test(a)))
    expect(v.hojas.length).toBe(antes.hojas.length)
    // Lo que sigue en la hoja está donde estaba.
    const lugares = new Set(hoja.steps.map((s) => [s.x, s.y].join()))
    for (const p of v.hojas[0].sheet.placed) expect(lugares.has([p.x, p.y].join())).toBe(true)
  })
  it('obra de antes que vive en la venta: también cambian juntas', async () => {
    const id = await obra(dis(), 'corte')
    await corta(id)
    const { job, ...q } = await lee(id)
    await db.quote.put(q)
    const { sale } = await convertQuote(id, { credit: true })
    await db.txn.update(sale.id, { job })
    const total = (await lee(id)).totalCents, r = await edita(id, 'main', (b) => ancho(b, 1200)), t = (await db.txn.get(sale.id))!
    expect([r.q.totalCents, t.amountCents, r.q.job]).toEqual([total, total, undefined])
    expect(t.job!.pieces).toEqual(shopData(r.q, biz, undefined).pieces)
    expect(obraAvisos(shopData(r.q, biz, t.job), r.q, biz, t.job).cambio).toBeUndefined()
  })
  it('una plantilla se puede volver diseño libre y la cocina se cambia igual, con obra o sin ella', async () => {
    for (const conObra of [false, true]) for (const [a, b] of [[st('comoda'), dis(1000)], [{ ...st('cocina'), kitchen: structuredClone(DEFAULT_KITCHEN) }, undefined]] as const) {
      await db.quote.clear()
      const q = await cotiza(a)
      if (conObra) { await startJob(q.id); await setJobStage(q.id, 'corte') }
      const r = await edita(q.id, 'main', (x) => b ?? { ...x, kitchen: { ...x.kitchen!, paredes: { ...x.kitchen!.paredes, A: x.kitchen!.paredes.A + 600 } } })
      expect(r.pv.error).toBeUndefined()
      expect(r.pv.cambios.length).toBeGreaterThan(0)
      expect(r.q.totalCents).toBe(r.pv.ahoraCents)
      expect(r.q.totalCents === q.totalCents).toBe(conObra)
      expect(shopData(r.q, biz).pieces).toEqual(shopData({ ...r.q, job: undefined }, biz).pieces)
    }
  })
  it('si algo falla a medias, no cambia nada', async () => {
    const id = await obra(dis(), 'corte')
    await corta(id)
    const { base, huella } = leerMueble(await lee(id), 'main')!, antes = await todo()
    const falla = () => { throw new Error('sin espacio') }
    // Falla justo al guardar la obra, cuando la cotización ya se escribió en la misma transacción.
    let n = 0
    const hook = () => { if (++n > 1) falla() }
    db.quote.hook('updating').subscribe(hook)
    try { await expect(cambiarMueble(await negocio(), id, 'main', ancho(base, 1200), { huella })).rejects.toThrow() } finally { db.quote.hook('updating').unsubscribe(hook) }
    expect(n).toBeGreaterThan(1)
    expect(await todo()).toBe(antes)
  })
  it('avisa del material ya usado, la lista a mano, las piezas corregidas y la firma', async () => {
    const id = await obra(dis(), 'corte'), v = await ve()
    await saveJobPieces(id, v.d.pieces.map((p, i) => (i ? p : { ...p, l: p.l - 5 })), v.d)
    await mutateJob(id, (j) => ({ ...j, materialList: [{ name: 'Tablero', qty: 1, unit: 'hojas' }], materialUse: {} as never }))
    await db.quote.update(id, { contract: { date: '', place: '', deliveryDate: '', warrantyMonths: 0, extra: '', signature: 'data:' } })
    const m = leerMueble(await lee(id), 'main')!, pv = await vistaPrevia(await lee(id), biz, 'main', ancho(m.base, 1200)), t = pv.avisos.join('\n')
    for (const re of [/piezas a mano/, /lista de material/, /descontó el material/, /firmó el contrato/]) expect(t).toMatch(re)
    await cambiarMueble(biz, id, 'main', ancho(m.base, 1200), { huella: m.huella })
    const l = await ve()
    expect(l.j.job.piecesAuto).toBe(true)
    expect(l.j.job.materialList).toHaveLength(1)
    expect(l.d.pieces).toEqual(l.d.calculado!().pieces)
  })
})

describe('dos teléfonos', () => {
  it('uno marca piezas y el otro cambia el mueble: al juntarse, la obra avisa y ofrece las piezas nuevas', async () => {
    const id = await obra(dis(), 'corte'), base = await lee(id)
    await corta(id)
    const marcas = await lee(id)
    await db.quote.put(base)
    await edita(id, 'main', (b) => ancho(b, 1200))
    const cambio = await lee(id)
    // Al que marcó le llega el mueble; al que cambió el mueble le llegan las marcas.
    const llega = mergeEdits('quote', marcas, cambio, true).row as Quote, regresa = mergeStaleQuote(cambio, marcas).row as Quote
    for (const q of [llega, regresa]) {
      expect(q.quoter!.base!.values.ancho).toBe(1200)
      expect(q.job!.pieceState).toEqual(marcas.job!.pieceState)
      await db.quote.put(q)
      const v = await ve()
      expect(v.av.cambio!.nuevas).toEqual(v.d.calculado!().pieces)
    }
  })
})

describe('el 3D guardado', () => {
  const pon = (id: string, x: object = {}) => attachView(id, { ...makeView('Mueble 1800×1200×450', [], { W: 1800, H: 1200, D: 450 }, { color: '#abc' }), token: 'link', ...x })
  it('se redibuja con su mismo link y color, por el editor y por el Cotizador', async () => {
    const q = await cotiza(dis())
    await pon(q.id)
    let v = (await edita(q.id, 'main', (b) => ancho(b, 1200))).q
    expect(v.view3d).toMatchObject({ token: 'link', color: '#abc', W: 1200, de: firmaMuebles(v.quoter) })
    expect(v.view3d!.boxes.length).toBeGreaterThan(3)
    await saveQuoterQuote(biz, form(dis(1500)), { ...extra, quoteId: q.id })
    v = await lee(q.id)
    expect(v.view3d).toMatchObject({ token: 'link', W: 1500 })
    expect(vistaAtrasada(v)).toBe(false)
    await startJob(q.id)
    expect((await edita(q.id, 'main', (b) => ancho(b, 1600))).q.view3d).toMatchObject({ token: 'link', W: 1600 })
  })
  it('el de la cocina sola también', async () => {
    const q = await cotiza({ ...st('cocina'), kitchen: structuredClone(DEFAULT_KITCHEN) })
    await pon(q.id, { title: kitchenTitle(DEFAULT_KITCHEN), view: 'cocina', W: 1 })
    const r = await edita(q.id, 'main', (x) => ({ ...x, kitchen: { ...x.kitchen!, paredes: { ...x.kitchen!.paredes, A: x.kitchen!.paredes.A + 600 } } }))
    expect(r.q.view3d!.W).toBeGreaterThan(1)
    expect([vistaAtrasada(r.q), r.q.view3d!.token]).toEqual([false, 'link'])
  })
  it('el de un cuarto no se cambia: queda marcado', async () => {
    const q = await cotiza(dis())
    await pon(q.id, { wallColor: '#fff', view: 'cocina' })
    await db.quote.update(q.id, { view3d: (({ de: _d, ...v }) => v)((await lee(q.id)).view3d!) })
    expect(vistaAtrasada(await lee(q.id))).toBe(false)
    const r = await edita(q.id, 'main', (b) => ancho(b, 1200))
    expect(r.q.view3d).toMatchObject({ W: 1800, token: 'link' })
    expect(vistaAtrasada(r.q)).toBe(true)
    expect(r.pv.avisos.join()).toMatch(/puede estar atrasado/)
  })
})
