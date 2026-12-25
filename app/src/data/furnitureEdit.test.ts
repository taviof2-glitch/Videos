import { beforeEach, describe, expect, it } from 'vitest'
import { acceptQuote, passToJob } from './accept'
import { calcBaseOnce, defaultOpts, defaultValues, templateOf, type BaseState } from './bases'
import { createBusiness } from './business'
import { nuevo } from './carpentry'
import { db } from './db'
import { addPayment } from './debts'
import { DEFAULT_DESIGN, DESIGN_KEY, setSize, split, leaf, type Design } from './design'
import { firmaMuebles, mergeEdits, mergeStaleQuote } from './edits'
import { DEFAULT_SPECS } from './cutlist'
import { DESK_KEY, DEFAULT_DESK, DEFAULT_RECEPTION, RECEPTION_KEY } from './quoter'
import { cambiaDeMedida, cambiarMueble, huellaMueble, leerMueble, MuebleCambiado, mueblesDe, separaNotas, textoCambio, vistaPrevia, type Slot } from './furnitureEdit'
import { DEFAULT_KITCHEN, kitchenTitle } from './kitchen'
import { listJobs, mutateJob, setJobStage, startJob } from './jobs'
import { convertQuote, getQuoteItems } from './quotes'
import { conId, DEFAULT_CONFIG as cfg, DEFAULT_FORM, displayName, lineOf, quoterSettings, saveQuoteCut, saveQuoterQuote, type QuoterForm } from './quoter'
import { quoteItems } from './materialNeeds'
import { materialCount } from './standards'
import { sellarBase } from './carpentry'
import { toDesign } from './toDesign'
import type { Business, JobStage, Quote } from './types'
import { attachView, makeView, vistaAtrasada } from './view3d'
import { cambiosDe, cutPlan, dejarPiezas, guardaPiezas, hasMarks, hojasEmpezadas, obraAvisos, saveJobPieces, setPieceStates, shopData, toggleAssemblyStep, usarPiezas } from './workshop'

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
  it('el carrito ya cotizado sigue en $1,299 al pasarlo al 3D y, más grande, sube', async () => {
    const q = await cotiza(sellarBase(st('carrito'), 3)), d = toDesign(leerMueble(q, 'main')!.base, cfg)
    if ('no' in d) throw new Error(d.no)
    expect(await vistaPrevia(q, biz, 'main', d.base)).toMatchObject({ antesCents: 129900, ahoraCents: 129900 })
    expect((await vistaPrevia(q, biz, 'main', { ...d.base, values: { ...d.base.values, ancho: 700 } })).ahoraCents).toBeGreaterThan(129900)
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

describe('un mueble editado en 3D entra al taller', () => {
  const a3D = (key: string, v: Record<string, number> = {}): BaseState => { const r = toDesign(st(key, v)); if ('no' in r) throw new Error(r.no); return r.base }
  const piedra = (b: BaseState): BaseState => ({ ...b, design: { ...b.design!, cubierta: { mat: 'piedra', esp: 20, vuelo: { f: 20, i: 0, d: 0 } } } })
  const sinPiezas = (id: string) => mutateJob(id, ({ pieces: _p, piecesAuto: _a, herrajes: _h, piezasDe: _d, ...j }) => j)

  it('la obra nace con sus piezas guardadas por los tres caminos; una del catálogo, no', async () => {
    const pasos: ((id: string) => Promise<unknown>)[] = [(id) => startJob(id), (id) => passToJob(id), async (id) => acceptQuote(id, { paidCents: (await lee(id)).totalCents, method: 'cash' })]
    for (const pasa of pasos) {
      const q = await cotiza(a3D('buro')), esperadas = shopData(q, biz).pieces
      await pasa(q.id)
      const { job } = await lee(q.id)
      expect(job!.pieces).toEqual(esperadas)
      expect(job).toMatchObject({ piecesAuto: true, stage: 'anticipo' })
      expect(job!.herrajes && job!.piezasDe).toBeTruthy()
      expect(obraAvisos(shopData(await lee(q.id), biz), await lee(q.id), biz, job)).toEqual({})
      const c = await cotiza(st('buro'))
      await pasa(c.id)
      expect((await lee(c.id)).job!.pieces).toBeUndefined()
    }
  })
  it('también si el 3D va en un producto de la lista, o la obra sale de su venta', async () => {
    const k = quoterSettings(biz), q = await cotiza(st('buro'), { lines: [conId(lineOf(k.cfg, k.types, form(a3D('comoda')), k.mats, k.over))] })
    const { sale } = await convertQuote(q.id, { credit: true })
    await startJob(sale.id)
    expect((await lee(q.id)).job!.pieces).toEqual(shopData(q, biz).pieces)
  })
  it('sin empezar, sigue a la cotización desde el 3D y desde el Cotizador; con piezas corregidas o cortadas, avisa', async () => {
    const q = await cotiza(a3D('comoda'))
    await startJob(q.id)
    await edita(q.id, 'main', (b) => ancho(b, 1300))
    expect((await lee(q.id)).job!.pieces).toEqual(shopData({ ...(await lee(q.id)), job: undefined }, biz).pieces)
    const guarda = async (mm: number) => { const b = ancho((await lee(q.id)).quoter!.base!, mm); return saveQuoterQuote(biz, form(b), { ...extra, quoteId: q.id }) }
    const r = await guarda(1000)
    expect(r.job!.pieces).toEqual(shopData({ ...r, job: undefined }, biz).pieces)
    expect((await ve()).av).toEqual({})
    // De regreso al del catálogo ya no hace falta guardarlas.
    const v = await saveQuoterQuote(biz, form(st('comoda')), { ...extra, quoteId: q.id })
    expect(v.job!.pieces).toBeUndefined()
    await guarda(1000)
    await corta(q.id)
    const cortadas = (await lee(q.id)).job!.pieces
    await guarda(1400)
    expect((await lee(q.id)).job!.pieces).toEqual(cortadas)
    expect((await ve()).av.cambio).toBeTruthy()
  })
  it('empezada por un teléfono sin actualizar: no se marca nada hasta revisarla', async () => {
    const q = await cotiza(a3D('buro'))
    await startJob(q.id)
    await sinPiezas(q.id)
    const v = await ve()
    expect(v.av.revisa3D).toBe(true)
    await expect(setPieceStates(q.id, [1], 1, v.d)).rejects.toThrow(/revisa las piezas/)
    await expect(toggleAssemblyStep(q.id, 0, v.d)).rejects.toThrow(/revisa las piezas/)
    expect(hasMarks((await lee(q.id)).job)).toBe(false)
    await guardaPiezas(q.id, v.d)
    const w = await ve()
    expect(w.av).toEqual({})
    await setPieceStates(q.id, [1], 1, w.d)
    expect((await lee(q.id)).job!.pieceState).toEqual({ 1: 1 })
  })
  it('las piezas que guardó un teléfono sin actualizar avisan aunque la cotización sea la misma', async () => {
    const q = await cotiza(a3D('buro'))
    await startJob(q.id)
    await mutateJob(q.id, (j) => ({ ...j, pieces: j.pieces!.map((p, i) => (i ? p : { ...p, l: p.l - 20 })), piezasDe: `${j.piezasDe!.split('-')[0]}-otras`, herrajes: undefined }))
    const v = await ve()
    expect(v.av.cambio).toMatchObject({ otro: true })
    await usarPiezas(q.id, v.av.cambio!.nuevas, v.d)
    expect((await ve()).av).toEqual({})
    expect((await lee(q.id)).job!.pieces).toEqual(shopData(q, biz).pieces)
  })
  it('en corte y sin marcas, cambiar la cotización no mueve sus hojas ni su veta', async () => {
    const b0 = a3D('librero'), b = { ...b0, opts: { ...b0.opts, veta: true } }, q = await cotiza(b)
    await startJob(q.id)
    await setJobStage(q.id, 'corte')
    const hojas = async () => { const v = await ve(), c = cutPlan(v.j.quote, v.b, v.j.job); return [c.veta, c.sheets.map((s) => s.steps)] }, antes = await hojas()
    await saveQuoterQuote(biz, form({ ...ancho(b, 1000), opts: { ...b.opts, veta: false } }), { ...extra, quoteId: q.id })
    expect(await hojas()).toEqual(antes)
    expect((await ve()).av.cambio).toBeTruthy()
  })
  it('mover «Mis costos» no dice que las guardó otro teléfono, y sin empezar sigue a su cotización', async () => {
    const q = await cotiza(a3D('comoda')), holg = (n: number) => db.business.update(biz.id, { quoter: { ...biz.quoter, cfg: { ...biz.quoter?.cfg, holgCajon: n } } as never })
    await startJob(q.id)
    await holg(60)
    expect((await ve()).av).toEqual({})
    const r = await saveQuoterQuote(await negocio(), form(ancho(q.quoter!.base!, 1100)), { ...extra, quoteId: q.id })
    expect(r.job!.pieces).toEqual(shopData({ ...r, job: undefined }, await negocio()).pieces)
    expect((await ve()).av).toEqual({})
    // Sin la marca, pero con las mismas piezas, tampoco avisa; y lo que se dejó como está ya no vuelve a avisar.
    await mutateJob(q.id, (j) => ({ ...j, herrajes: undefined }))
    expect((await ve()).av).toEqual({})
    await holg(20)
    const v = await ve()
    await dejarPiezas(q.id, v.d)
    await holg(60)
    expect((await ve()).av).toEqual({})
  })
  it('conserva su nombre en todos lados', async () => {
    const b = a3D('buro', { ancho: 500 }), q = await cotiza(b)
    expect(mueblesDe(q)[0].nombre).toBe(templateOf('buro').name)
    const k = quoterSettings(biz)
    expect(displayName(k.types, form(b), k.cfg)).not.toMatch(/libre/)
    expect((await getQuoteItems(q.id))[0].name).toMatch(/^Buró/)
  })
  it('la cubierta comprada se pide, se cuenta por sus iguales, se ve en el taller y se dice al cambiarla', async () => {
    const b = piedra(a3D('comoda', { ancho: 1200 })), q = await cotiza({ ...b, opts: { ...b.opts, iguales: 2 } })
    const cub = (l: { name: string; qty: number; unit: string }[]) => l.filter((i) => /^Cubierta de/.test(i.name))
    expect(cub(quoteItems(q, biz))).toEqual([{ name: 'Cubierta de piedra (cuarzo, granito, mármol)', qty: 2.4, unit: 'metros' }])
    await startJob(q.id)
    const v = await ve()
    expect(cub(quoteItems(v.j.quote!, biz))).toHaveLength(1)
    expect(v.d.cubiertas).toEqual([{ tipo: 'piedra', m: 2.4 }])
    expect(materialCount([], v.d.pieces, v.d.hw, false, v.d.apoyo, v.d.cubiertas).herrajes.join()).toMatch(/Cubierta de piedra.*2\.4 m/)
    const s = await cotiza(a3D('comoda', { ancho: 1200 }))
    expect((await vistaPrevia(s, biz, 'main', piedra(s.quoter!.base!))).cambios.join()).toMatch(/Cubierta: piedra .*1\.2 m \(antes no se compra\)/)
    expect(cub(quoteItems(s, biz))).toEqual([])
  })
  it('respeta la holgura del cajón de «Mis costos»: lo que no cabe allá no se guarda', async () => {
    await db.business.update(biz.id, { quoter: { ...biz.quoter, cfg: { ...biz.quoter?.cfg, holgCajon: 200 } } as never })
    biz = await negocio()
    const q = await cotiza(a3D('buro')), b = q.quoter!.base!
    expect((await vistaPrevia(q, biz, 'main', { ...b, values: { ...b.values, fondo: 330 } })).error).toBeTruthy()
    expect((await vistaPrevia(q, { ...biz, quoter: undefined } as Business, 'main', { ...b, values: { ...b.values, fondo: 330 } })).error).toBeUndefined()
  })
  it('al guardar se dicen en centímetros las piezas que cambian, no las que solo cambian de nombre', () => {
    const p = (n: string, l: number, a: number, q = 1) => ({ n, l, a, q, e: '----' })
    expect(cambiosDe([p('Techo', 600, 400), p('Repisa', 500, 380, 2)], [p('Cubierta', 600, 400), p('Repisa', 500, 380, 3)], true)).toEqual(['Repisa: 3 de 50 × 38 cm (antes 2 de 50 × 38 cm)'])
    expect(cambiosDe([p('Techo', 600, 400)], [p('Cubierta', 600, 400)], true)).toEqual([])
    expect(cambiosDe([p('Techo', 600, 400)], [p('Cubierta', 600, 400)])).toHaveLength(2)
  })
  it('avisos: opciones del cliente, dos cuerpos y firmada de recibido', async () => {
    const id = (await cotiza(a3D('buro'))).id, avisos = async () => { const q = await lee(id); return (await vistaPrevia(q, await negocio(), 'main', ancho(q.quoter!.base!, 700))).avisos.join('|') }
    await db.quote.update(id, { options: [{}] as never })
    expect(await avisos()).toMatch(/opciones para el cliente/)
    await db.quote.update(id, { quoter: { ...(await lee(id)).quoter!, partido: { clave: `base:${DESIGN_KEY}`, veces: 2, suma: {} } as never } })
    expect(await avisos()).toMatch(/dos cuerpos/)
    await startJob(id)
    await mutateJob(id, (j) => ({ ...j, signature: 'data:x' } as never))
    expect(await avisos()).toMatch(/firmó de recibido/)
  })
  it('pagada y sin obra: cambia el mueble y no el precio', async () => {
    const q = await cotiza(a3D('buro')), { sale } = await convertQuote(q.id, { credit: true })
    await addPayment(q.contactId!, 10_000, { method: 'cash', transactionId: sale.id })
    const antes = await dinero(q.id), r = await edita(q.id, 'main', (b) => ancho(b, 700))
    expect(await dinero(q.id)).toEqual(antes)
    expect(r.pv.precioFijo).toMatch(/pagos/)
    // Sin obra no hay dónde anotar el cambio.
    expect(r.pv.obra).toBeUndefined()
    expect(r.q.quoter!.base!.values.ancho).toBe(700)
    expect(r.q.job).toBeUndefined()
    await startJob(q.id)
    expect((await vistaPrevia(await lee(q.id), biz, 'main', ancho(r.q.quoter!.base!, 800))).obra).toBe(true)
  })
})

describe('pasar a piezas uno del catálogo que ya es obra', () => {
  it('sin moverle nada el cambio vale $0, no dice medidas que él no movió y no trae el precio de lista', async () => {
    for (const key of ['cama_baja', 'tv', 'comoda']) {
      const id = await obra(sellarBase(st(key), 3)), q = await lee(id), viejo = leerMueble(q, 'main')!.base, d = toDesign(viejo, cfg)
      if ('no' in d) throw new Error(d.no)
      const v = await vistaPrevia(q, await negocio(), 'main', d.base)
      expect([v.diferenciaCents, v.mide, v.suyos], key).toEqual([0, [], []])
      expect([...v.avisos, ...v.normas].join(), key).not.toMatch(/Precio amarrado/)
      expect(cambiaDeMedida(viejo, d.base).length > 0, key).toBe(key === 'cama_baja')
      const mas = await vistaPrevia(q, await negocio(), 'main', ancho(d.base, d.base.values.ancho + 100))
      expect(mas.mide, key).toHaveLength(1); expect(mas.diferenciaCents, key).toBeGreaterThanOrEqual(0); expect(mas.diferenciaCents, key).toBeLessThan(100000)
    }
  })
  it('lo que se anota en la obra es lo que él movió, no lo que cambia por pasarlo', () => {
    expect(textoCambio('Tele', { mide: [], cambios: ['Lateral: 2 de 40 × 35 cm'], suyos: ['Repisa: 1 más'] })).toBe('Tele: Repisa: 1 más')
    expect(textoCambio('Tele', { mide: [], cambios: ['Lateral: 2 de 40 × 35 cm'], suyos: [] })).toBe('Tele: cambio en el mueble')
  })
  it('los consejos del taller van aparte y lo que dicen dos notas se dice una vez', () => {
    const e = 'Aviso de estándar: ', no = '«Lateral» de 250 × 60 cm no cabe en una hoja: pártela en 2 o cambia la medida.', puerta = 'Una puerta queda de 75 cm de ancho: mejor ponle 2 puertas.'
    expect(separaNotas([puerta, 'El mueble mide más que una hoja (2.44 m): los laterales o la base van en dos partes.', 'Sin jaladeras.', `${e}Puerta de 75 cm de ancho: lo estándar es máximo 60 cm.`, `${e}${no}`])).toEqual({ avisos: ['Sin jaladeras.'], normas: [puerta, no] })
  })
})

describe('lo cotizado sin piezas se edita en 3D ya guardado', () => {
  const medido = (type: string, med?: object, x: object = {}) => ({ ...DEFAULT_FORM, type, q: 1, km: 0, tv: 3, ...(med && { med }), ...x }) as QuoterForm
  const casos: [string, () => QuoterForm][] = [
    ['TV', () => medido('tv', { ...DEFAULT_SPECS.tv, tv: 3, cajones: 2 })], ['bajo de cocina', () => medido('cocina_inf', { ...DEFAULT_SPECS.bajo, tv: 3, largo: 240 }, { cub: true })],
    ['clóset por medidas', () => medido('closet', { ...DEFAULT_SPECS.closet, tv: 3 })], ['clóset por metro', () => medido('closet', undefined, { q: 2 })], ['escritorio', () => medido(DESK_KEY, undefined, { desk: DEFAULT_DESK })],
    ['barra de recepción', () => medido(RECEPTION_KEY, undefined, { recep: { ...DEFAULT_RECEPTION, largo: 200, retorno: 0 } })],
  ]
  const abre = async (id: string, slot: Slot) => leerMueble(await lee(id), slot, await negocio())!
  it.each(casos)('%s en cotización abierta: abrir no escribe; al guardar queda con piezas y el precio que se vio', async (_n, f) => {
    const q = await saveQuoterQuote(biz, f(), extra), antes = await todo(), m = await abre(q.id, 'main')
    expect(m.nuevo!.length).toBeGreaterThan(0)
    const nuevo = ancho(m.base, m.base.values.ancho + 50), pv = await vistaPrevia(q, biz, 'main', nuevo)
    expect(pv.error).toBeUndefined(); expect(pv.mide[0]).toMatch(/^Ancho/)
    expect(await todo()).toBe(antes)
    await cambiarMueble(biz, q.id, 'main', nuevo, { huella: m.huella })
    const y = await lee(q.id)
    expect(y.totalCents).toBe(pv.ahoraCents)
    expect([y.quoter!.type, y.quoter!.med, y.quoter!.cut, y.quoter!.desk]).toEqual(['otro', undefined, undefined, undefined])
    expect(leerMueble(y, 'main')!.base.values.ancho).toBe(nuevo.values.ancho)
  })
  it.each(casos)('%s en obra: el precio, los artículos y los pagos no se mueven y el taller corta las piezas del 3D', async (_n, f) => {
    const q = await saveQuoterQuote(biz, f(), extra)
    await startJob(q.id); await setJobStage(q.id, 'corte')
    const antes = await dinero(q.id), m = await abre(q.id, 'main'), nuevo = ancho(m.base, m.base.values.ancho + 50), pv = await vistaPrevia(await lee(q.id), await negocio(), 'main', nuevo)
    expect(pv).toMatchObject({ antesCents: antes.total, ahoraCents: antes.total }); expect(pv.error).toBeUndefined()
    await cambiarMueble(await negocio(), q.id, 'main', nuevo, { huella: m.huella })
    expect(await dinero(q.id)).toEqual(antes)
    const v = await ve(), n = (l: { mdf?: boolean; q: number }[]) => l.reduce((a, p) => a + p.q, 0)
    expect(n(v.d.pieces)).toBe(n(calcBaseOnce(leerMueble(await lee(q.id), 'main')!.base, cfg).built.pieces))
    // Ya guardado, es un mueble en 3D como cualquiera.
    expect((await abre(q.id, 'main')).nuevo).toBeUndefined()
  })
  it('la medida corregida en el despiece es la que se abre, y lo que cambió otro teléfono no se encima', async () => {
    const q = await saveQuoterQuote(biz, casos[0][1](), extra), m = await abre(q.id, 'main')
    await saveQuoteCut(q.id, { ...DEFAULT_SPECS.tv, tv: 3, cajones: 2, largo: 210 }, true)
    const y = await abre(q.id, 'main')
    expect([m.base.values.ancho, y.base.values.ancho]).toEqual([DEFAULT_SPECS.tv.largo * 10, 2100])
    await expect(cambiarMueble(biz, q.id, 'main', ancho(m.base, 1900), { huella: m.huella })).rejects.toBeInstanceOf(MuebleCambiado)
    // Guardar sin moverle el ancho no lo regresa al de antes.
    await cambiarMueble(biz, q.id, 'main', { ...y.base, values: { ...y.base.values, fondo: y.base.values.fondo + 20 } }, { huella: y.huella })
    expect((await lee(q.id)).quoter!.base!.values.ancho).toBe(2100)
  })
  it('la huella cuenta cubierta, pintura, tablero, fondo y cierre', async () => {
    const q = await saveQuoterQuote(biz, casos[1][1](), extra), h = (await abre(q.id, 'main')).huella, s = (await lee(q.id)).quoter!
    for (const x of [{ cub: false }, { pint: true }, { mat: 'MDF' }, { sinFondo: true }, { suave: !s.suave }]) expect(leerMueble({ quoter: { ...s, ...x } }, 'main', biz)!.huella, JSON.stringify(x)).not.toBe(h)
  })
  it('en obra «El cambio vale» solo cuenta lo que él movió, no lo que brinca por pasarlo a piezas', async () => {
    const vale = async (f: QuoterForm, mas: number) => { const q = await saveQuoterQuote(biz, f, extra); await startJob(q.id); const m = await abre(q.id, 'main'); return vistaPrevia(await lee(q.id), await negocio(), 'main', ancho(m.base, m.base.values.ancho + mas)) }
    const base = (type: string, kind: 'tv' | 'bano', x: object = {}) => medido(type, { ...DEFAULT_SPECS[kind], tv: 3, ...x })
    for (const [f, mas] of [[base('tv', 'tv', { largo: 180 }), 200], [base('bano', 'bano', { largo: 90 }), 100], [casos[4][1](), 100]] as const) {
      const quieto = await vale(f, 0), v = await vale(f, mas)
      expect([quieto.diferenciaCents, quieto.mide, quieto.suyos]).toEqual([0, [], []])
      expect(quieto.avisos.join()).not.toMatch(/Precio amarrado/)
      expect(v.diferenciaCents, f.type).toBeGreaterThan(0); expect(v.diferenciaCents, f.type).toBeLessThanOrEqual(40000)
    }
  })
  it('en un producto de la lista también, y si otro ya lo cambió no se encima', async () => {
    const k = quoterSettings(biz), l = conId(lineOf(k.cfg, k.types, casos[0][1](), k.mats, k.over)), q = await cotiza(dis(), { lines: [l] }), m = await abre(q.id, 'line:0')
    await cambiarMueble(biz, q.id, 'line:0', ancho(m.base, 2000), { huella: m.huella })
    await expect(cambiarMueble(biz, q.id, 'line:0', m.base, { huella: m.huella })).rejects.toThrow(MuebleCambiado)
    const y = await lee(q.id); expect(y.quoter!.base).toEqual(q.quoter!.base); expect(mueblesDe(y).map((x) => x.slot)).toEqual(['main', 'line:0']); expect(y.quoter!.lines![0].form.med).toBeUndefined()
  })
})

describe('el cambio de una cocina se dice con sus paredes y módulos', () => {
  it('pared, forma y módulos salen en «Qué cambia» y eso es lo que se anota en la obra', async () => {
    const c: BaseState = { ...st('cocina'), kitchen: { ...DEFAULT_KITCHEN, forma: 'lineal' } }, id = await obra(c, 'corte'), q = await lee(id), con = (x: object) => vistaPrevia(q, biz, 'main', { ...c, kitchen: { ...c.kitchen!, ...x } })
    const p = await con({ paredes: { ...DEFAULT_KITCHEN.paredes, A: 3300 } })
    expect(p.mide[0]).toBe('Pared A: 330 cm (antes 300)')
    expect(textoCambio('Cocina', p)).toMatch(/^Cocina: Pared A: 330 cm \(antes 300\)/)
    expect(p.mide.join()).toMatch(/Módulos que entran: .* de .* cm/)
    expect((await con({ forma: 'L' })).mide.slice(0, 2)).toEqual(['Forma: en L (antes recta)', 'Pared B: 240 cm (antes no llevaba)'])
    expect(textoCambio('Buró', { mide: [], cambios: ['Puerta: 2'] })).toBe('Buró: Puerta: 2')
  })
})
