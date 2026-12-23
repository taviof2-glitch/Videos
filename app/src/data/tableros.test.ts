// Muebles de distinto tablero en la misma cotización u obra, y lo que la Lista de cortes le deja a la obra.
import { beforeEach, describe, expect, it } from 'vitest'
import { calcBase, defaultOpts, defaultValues, tablaKey, tablerosDe, templateOf, type BaseState, type BPiece, type SheetSpec } from './bases'
import { createBusiness } from './business'
import { sellarBase } from './carpentry'
import { createContact } from './contacts'
import { repeatQuote } from './repeatJob'
import { db } from './db'
import { listJobs, startJob, updateJob } from './jobs'
import { expandLabels } from './labels'
import { DEFAULT_FORM, lineOf, quoterSettings, saveQuoteCut, saveQuoterQuote, type QuoterForm } from './quoter'
import { createQuote, getQuote, getQuoteItems } from './quotes'
import { draftDeGuardada, leerBorrador } from '../ui/quoterDraft'
import { planSheets } from './sheetPlan'
import type { Business, QuoterSnapshot } from './types'
import { cutPlan, formPieces, guardarLista, hojasEmpezadas, jobSketchCut, newSheets, saveJobPieces, setPieceStates, shopData } from './workshop'

let biz: Business
beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); biz = await createBusiness({ name: 'House Lite' }) })
const k = () => quoterSettings(biz)
const mueble = (key: string, opts: Partial<BaseState['opts']> = {}, values: Record<string, number> = {}): BaseState => { const t = templateOf(key); return sellarBase({ key, values: { ...defaultValues(t), ...values }, opts: { ...defaultOpts(k().cfg, t), ...opts } }, 3) }
const forma = (base?: BaseState): QuoterForm => ({ ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, tv: 3, ...(base && { base, xmat: 1, xhrs: 1 }) }) as QuoterForm
async function obra(...bases: BaseState[]) {
  const ana = await createContact(biz.id, 'customer', { name: 'Ana', phone: '3781112233' })
  const q = await createQuote(biz.id, { title: 'Muebles', contactId: ana.id, validUntil: '2027-01-30', items: [{ name: 'Muebles', quantity: 1, unitPriceCents: 500000 }] })
  if (bases.length) await db.quote.update(q.id, { quoter: { ...forma(bases[0]), lines: bases.slice(1).map((b) => ({ form: forma(b) })) } as unknown as QuoterSnapshot })
  await startJob(q.id)
  return q.id
}
const ve = async (id: string) => { const j = (await listJobs(biz.id)).find((x) => x.id === id)!, d = shopData(j.quote, biz, j.job, j.title); return { j, d, plan: cutPlan(j.quote, biz, j.job, j.title) } }
const que = (d: { pieces: BPiece[] }, nos: number[]) => { const u = expandLabels(d.pieces); return nos.map((n) => `${u[n - 1].name.replace(/ \(.*/, '')} ${u[n - 1].l}×${u[n - 1].a}`).sort() }

describe('muebles de distinto tablero', () => {
  it('cada tablero lleva sus hojas, su veta y su archivo; ninguna hoja mezcla', async () => {
    const id = await obra(mueble('buro', { esp: 15 }), mueble('mesa_centro', { tablero: 'madera', esp: 18, veta: true })), { j, d, plan } = await ve(id)
    const tabs = tablerosDe(d.pieces)
    expect(tabs.map((t) => [t.nombre, t.veta])).toEqual([['melamina 15', false], ['madera 18', true]])
    const suyo = expandLabels(d.pieces).map((u) => u.no), deQuien = new Map<number, string>()
    let n = 0
    for (const p of d.pieces) for (let i = 0; i < p.q; i++) deQuien.set(suyo[n++], p.mdf ? 'fondo' : tabs.find((t) => t.idx.includes(d.pieces.indexOf(p)))!.nombre)
    for (const s of plan.sheets) expect(new Set(s.steps.map((x) => deQuien.get(x.no)))).toEqual(new Set([s.mat ? `${s.mat.t} ${s.mat.esp}` : 'fondo']))
    expect(plan.sheets.filter((s) => s.kind === 'Tablero').map((s) => [s.mat!.t, s.index])).toEqual([['melamina', 1], ['madera', 1]])
    // La madera no se gira; el buró sí puede.
    expect(plan.sheets.filter((s) => s.mat?.t === 'madera').flatMap((s) => s.steps).every((x) => x.w === x.l)).toBe(true)
    expect(jobSketchCut(j.quote, biz, j.job, 'x').filter((f) => /madera-18|melamina-15/.test(f.name))).toHaveLength(2)
    expect(newSheets(j.quote!, biz).filter((m) => !/fondo|3 mm/i.test(m.name)).map((m) => [m.name, m.qty])).toEqual([['Hoja de melamina de 15 mm', 1], ['Tablero de madera de 18 mm', 1]])
  })
  it('al marcar una pieza no se mueve nada y cada tablero guarda su acomodo', async () => {
    const id = await obra(mueble('buro'), mueble('mesa_centro', { tablero: 'madera', esp: 18 })), a = await ve(id)
    await setPieceStates(id, [a.plan.sheets[1].steps[0].no], 1, a.d)
    const b = await ve(id)
    expect(b.plan.sheets).toEqual(a.plan.sheets)
    expect([b.j.job.sheetPlan?.tablero?.mat, b.j.job.sheetPlan?.otros?.[0].mat]).toEqual(['melamina|15', 'madera|18'])
  })
  it('las hojas empezadas salen con sus piezas para la Lista de cortes, y se dice cuál va a medias', async () => {
    const id = await obra(mueble('buro'), mueble('mesa_centro', { tablero: 'madera', esp: 18 })), a = await ve(id)
    expect(hojasEmpezadas(a.j.job, a.d)).toEqual([])
    const [uno, dos] = a.plan.sheets
    await setPieceStates(id, uno.steps.map((s) => s.no), 1, a.d)
    await setPieceStates(id, [dos.steps[0].no], 1, (await ve(id)).d)
    const b = await ve(id), hs = hojasEmpezadas(b.j.job, b.d), con = b.d.pieces.filter((x) => x.q > 0)
    expect(hs.map((h) => !!h.parte)).toEqual([false, dos.steps.length > 1])
    // Cada lugar dice su pieza de la lista, del mismo tablero y a su medida.
    for (const h of hs) for (const s of h.sheet.placed) { const x = con[s.i]; expect([s.w, s.h].sort((m, n) => m - n)).toEqual([x.l, x.a].sort((m, n) => m - n)) }
    expect(hs[0].sheet.placed.length).toBe(uno.steps.length)
  })
  it('una obra empezada antes de separar los tableros no cambia sus hojas', async () => {
    const id = await obra(mueble('buro'), mueble('mesa_centro', { tablero: 'madera', esp: 18 }))
    await db.quote.where('id').equals(id).modify((q) => { q.job!.pieceState = { 1: 1 } })
    const a = await ve(id)
    expect(a.plan.sheets.some((s) => s.mat)).toBe(false)
    await setPieceStates(id, [2], 1, a.d)
    expect((await ve(id)).plan.sheets.map((s) => s.steps)).toEqual(a.plan.sheets.map((s) => s.steps))
  })
  it.each([['grueso', { esp: 15 }, { esp: 18 }], ['material', { tablero: 'mdf', esp: 15 }, { esp: 15 }]] as const)('una obra empezada en 95e35c6 con dos tableros de distinto %s no mueve sus hojas cortadas', async (_, x, y) => {
    const id = await obra(mueble('comoda', x), mueble('buro', y))
    // Así la dejaba esa versión: todo junto, `conSueltas` y el acomodo sin decir de qué tablero, sin guardar las piezas.
    const { j, d } = await ve(id), sinMat = d.pieces.map(({ mat: _m, ...p }) => p)
    const sheetPlan = shopData(j.quote, biz, { ...j.job, pieces: sinMat }, j.title).acomodo!()!
    expect([sheetPlan.tablero?.mat, sheetPlan.otros]).toEqual([undefined, undefined])
    const antes = cutPlan(j.quote, biz, { ...j.job, pieces: sinMat, sheetPlan }, j.title).sheets.map((s) => s.steps)
    await db.quote.where('id').equals(id).modify((q) => { q.job = { ...q.job!, conSueltas: true, sheetPlan, pieceState: Object.fromEntries(antes[0].map((s) => [s.no, 1])) } })
    const a = await ve(id)
    expect(a.plan.sheets.map((s) => s.steps)).toEqual(antes)
    // Y al seguir cortando tampoco.
    await setPieceStates(id, [antes[antes.length - 1][0].no], 1, a.d)
    expect((await ve(id)).plan.sheets.map((s) => s.steps)).toEqual(antes)
  })
})

describe('obras de antes con marcas y un mueble que se quitó a mano', () => {
  it('actualizar la cotización sin cambiarla deja cada marca en su pieza', async () => {
    const bases = [mueble('comoda'), mueble('buro')], lines = [lineOf(k().cfg, k().types, forma(bases[1]))]
    const x = { customer: 'Olga', description: '', delivery: '', iva: false, ivaRate: 16, phone: '', lines }
    const q = await saveQuoterQuote(biz, forma(bases[0]), x)
    await startJob(q.id)
    // Como la guardaba la app de antes: solo las marcas.
    await db.quote.where('id').equals(q.id).modify((y) => { y.job!.pieceState = { 1: 1, 2: 1, 30: 1 } })
    const a = await ve(q.id), marcadas = que(a.d, [1, 2, 30])
    // Al actualizar se quita el primer mueble: las etiquetas de la cotización se recorren, las de la obra no.
    await saveQuoterQuote(biz, forma(bases[1]), { ...x, lines: [], quoteId: q.id })
    const b = await ve(q.id)
    expect(b.d.pieces).toEqual(a.d.pieces)
    expect(que(b.d, Object.keys(b.j.job.pieceState!).map(Number))).toEqual(marcadas)
    expect(b.plan.sheets.map((s) => s.steps)).toEqual(a.plan.sheets.map((s) => s.steps))
  })
  it('guardar el despiece de la cotización tampoco mueve las marcas', async () => {
    const q = await saveQuoterQuote(biz, { ...DEFAULT_FORM, type: 'closet', q: 2, km: 0, med: { kind: 'closet', largo: 160, alto: 200, fondo: 50, puertas: 2, cajones: 1, entrepanos: 2, divisiones: 0, grosor: 15 } } as QuoterForm, { customer: 'Olga', description: '', delivery: '', iva: false, ivaRate: 16, phone: '', lines: [lineOf(k().cfg, k().types, forma(mueble('buro')))] })
    await startJob(q.id)
    await db.quote.where('id').equals(q.id).modify((y) => { y.job!.pieceState = { 3: 1 } })
    const a = await ve(q.id)
    await saveQuoteCut(q.id, [{ kind: 'closet', largo: 150, alto: 200, fondo: 50, puertas: 2, cajones: 1, entrepanos: 2, divisiones: 0, grosor: 15 }], true)
    const b = await ve(q.id)
    expect(a.d.source).toBe('medidas')
    expect(b.d.pieces).toEqual(a.d.pieces)
    expect((await getQuote(q.id))!.job!.pieceState).toEqual({ 3: 1 })
  })
})

describe('el número de las hojas empezadas', () => {
  it('escoger un retazo no le cambia el número a la hoja que ya se cortó', async () => {
    const id = await obra(), grandes: BPiece[] = [{ n: 'Repisa', l: 500, a: 300, q: 3, e: '----' }, { n: 'Lateral', l: 2300, a: 1100, q: 2, e: '----' }]
    await saveJobPieces(id, grandes)
    const a = await ve(id), hoja = a.plan.sheets[1]
    expect(a.plan.sheets.length).toBeGreaterThan(1)
    await setPieceStates(id, hoja.steps.map((s) => s.no), 1, a.d)
    await updateJob(id, { useOffcuts: [{ l: 1000, a: 700, kind: 'tablero' }] })
    const b = await ve(id), misma = b.plan.sheets.find((s) => !s.offcut && s.steps.some((x) => x.no === hoja.steps[0].no))!
    expect(misma.index).toBe(hoja.index)
    const nums = b.plan.sheets.filter((s) => !s.offcut).map((s) => s.index)
    expect(new Set(nums).size).toBe(nums.length)
  })
  it('del retazo que ya se está cortando no se pregunta de cuál tablero es, y no sale dos veces', async () => {
    const id = await obra(), o = { l: 1220, a: 520, kind: 'tablero' as const }, de = (n: string, t: string, veta = false): BPiece => ({ n, l: 1200, a: 500, q: 1, e: '----', mat: { t, esp: 15, veta } })
    await db.quote.where('id').equals(id).modify((y) => { y.job!.pieces = [de('Lisa', 'Melamina'), de('Puerta', 'Roble', true)] })
    const lisa = tablaKey((await ve(id)).plan.sheets.find((s) => s.steps.some((x) => x.name.startsWith('Lisa')))!.mat)
    await updateJob(id, { useOffcuts: [{ ...o, mat: lisa }] })
    const a = await ve(id), hoja = a.plan.sheets.find((s) => s.offcut)!
    expect(a.plan.tablaDe({ ...o, mat: lisa })).toBe(lisa)
    await setPieceStates(id, hoja.steps.map((s) => s.no), 1, a.d)
    // Como lo dejaban las obras de antes (sin decir el tablero), y también si se contesta otro.
    for (const x of [o, { ...o, mat: 'roble|15', veta: true as const }, { ...o, l: o.a, a: o.l, mat: 'roble|15', veta: true as const }]) {
      await updateJob(id, { useOffcuts: [x] })
      const b = await ve(id), suyo = b.j.job.useOffcuts![0], conRetazo = b.plan.sheets.filter((s) => s.offcut)
      expect([b.plan.dudaTabla(suyo), b.plan.dudaVeta(suyo)]).toEqual([[], false])
      expect(conRetazo.map((s) => s.steps)).toEqual([hoja.steps])
    }
  })
  it('en una obra empezada y con veta, el retazo nuevo espera su respuesta y la hoja empezada no se mueve', async () => {
    const id = await obra(), piezas: BPiece[] = [{ n: 'Repisa', l: 850, a: 300, q: 3, e: '----' }, { n: 'Lateral', l: 2300, a: 1100, q: 2, e: '----' }]
    await saveJobPieces(id, piezas)
    await updateJob(id, { rotate: false })
    const a = await ve(id), hoja = a.plan.sheets.find((s) => s.steps.some((x) => x.name.startsWith('Lateral')))!
    await setPieceStates(id, hoja.steps.map((s) => s.no), 1, a.d)
    const antes = await ve(id), o = { l: 1000, a: 700, kind: 'tablero' as const }
    await updateJob(id, { useOffcuts: [o] })
    const b = await ve(id)
    expect(b.plan.sheets.map((s) => s.steps)).toEqual(antes.plan.sheets.map((s) => s.steps))
    expect(b.plan.dudaVeta(o)).toBe(true)
    await updateJob(id, { useOffcuts: [{ ...o, veta: true }] })
    const c = await ve(id), misma = c.plan.sheets.find((s) => s.steps.some((x) => x.no === hoja.steps[0].no))!
    expect(c.plan.sheets.some((s) => s.offcut)).toBe(true)
    expect(misma.steps).toEqual(hoja.steps)
  })
})

describe('guardar en la obra lo de la Lista de cortes', () => {
  const hoja: SheetSpec = { l: 2440, a: 1220, sierra: 2, refile: 0 }
  const mel = { t: 'Melamina blanca', esp: 15 }, roble = { t: 'Melamina roble', esp: 18 }
  const piezas: BPiece[] = [
    { n: 'Lateral', l: 700, a: 400, q: 2, e: '----', fiel: true, mat: mel }, { n: 'Puerta', l: 700, a: 500, q: 2, e: '----', fiel: true, mat: roble },
    { n: 'Repisa', l: 600, a: 300, q: 2, e: '----', fiel: true, mat: mel, giro: 'cruz' }, { n: 'Fondo', l: 700, a: 600, q: 1, e: '----', mdf: true },
  ]
  const lista = (cortadas: number[] = []) => [[0, 2], [1], [3]].map((de, n) => ({ de, hoja, cortadas: n ? [] : cortadas, plan: planSheets(piezas, de, hoja, { turn: piezas.map((p) => p.giro), mode: 'largo' }) }))
    // El acomodo de la lista habla de sus propios renglones: 0, 1, 2…
    .map((g) => ({ ...g, plan: { ...g.plan, sheets: g.plan.sheets.map((s) => ({ ...s, placed: s.placed.map((p) => ({ ...p, i: g.de.indexOf(p.i) })) })) } }))
  const sitio = (p: { w: number; h: number; x: number; y: number }) => [p.x, p.y, p.w, p.h].join()

  it('cada color queda en sus hojas, la girada sigue girada y las hojas son las mismas que se veían', async () => {
    const id = await obra(mueble('buro')), a = await ve(id), gs = lista([0])
    expect(await guardarLista(id, piezas, { grupos: gs, dir: 'largo' }, a.d, a.j.quote, biz)).toEqual({ acomodo: true })
    const b = await ve(id), tab = b.plan.sheets.filter((s) => s.kind === 'Tablero')
    expect(tab.map((s) => s.mat?.t)).toEqual(['Melamina blanca', 'Melamina roble'])
    expect(tab.map((s) => s.steps.map(sitio).sort())).toEqual(gs.slice(0, 2).map((g) => g.plan.sheets[0].placed.map(sitio).sort()))
    expect(tab[0].steps.filter((s) => /Repisa/.test(s.name)).every((s) => s.w === 300 && s.h === 600)).toBe(true)
    // La hoja marcada «Ya la corté» llega cortada; la otra no.
    expect(Object.keys(b.j.job.pieceState!).map(Number).sort((x, y) => x - y)).toEqual(tab[0].steps.map((s) => s.no).sort((x, y) => x - y))
    // Y lo que sigue no mueve nada.
    await setPieceStates(id, [tab[1].steps[0].no], 1, b.d)
    expect((await ve(id)).plan.sheets.map((s) => s.steps)).toEqual(b.plan.sheets.map((s) => s.steps))
  })
  it('una obra empezada abierta y guardada sin mover nada se queda igual, con sus marcas y sus hojas a mano', async () => {
    const id = await obra()
    await saveJobPieces(id, piezas)
    const a = await ve(id), s0 = a.plan.sheets[0]
    await setPieceStates(id, [s0.steps[0].no], 1, a.d)
    // La lista trae otra hoja movida (la del roble): la empezada no, así que se guarda lo que se ve.
    const m = await ve(id), gs = lista(), roble0 = gs[1].plan.sheets[0]
    gs[1].plan = { ...gs[1].plan, aMano: true, sheets: [{ ...roble0, placed: roble0.placed.map((p) => ({ ...p, y: p.y + 100 })) }] }
    expect(await guardarLista(id, piezas, { grupos: gs }, m.d, m.j.quote, biz)).toEqual({ acomodo: true })
    const b = await ve(id)
    expect(b.j.job.pieceState).toEqual(m.j.job.pieceState)
    expect(b.plan.sheets[0].steps).toEqual(s0.steps)
    expect(b.plan.sheets.find((s) => s.mat?.t === roble.t)!.steps.map(sitio).sort()).toEqual(gs[1].plan.sheets[0].placed.map(sitio).sort())
    // Y seguir cortando no mueve nada.
    await setPieceStates(id, [b.plan.sheets[1].steps[0].no], 1, b.d)
    expect((await ve(id)).plan.sheets.map((s) => s.steps)).toEqual(b.plan.sheets.map((s) => s.steps))
  })
  it('con las mismas piezas y una hoja empezada movida en la lista, la obra se queda con todas sus hojas', async () => {
    const id = await obra()
    await saveJobPieces(id, piezas)
    const a = await ve(id)
    await setPieceStates(id, [a.plan.sheets[0].steps[0].no], 1, a.d)
    // En la obra ya se había movido la del roble a mano.
    await db.quote.where('id').equals(id).modify((q) => { const s = q.job!.sheetPlan!.otros![0].plan; s.aMano = true; s.sheets[0].placed.forEach((p) => { p.y += 100 }) })
    const m = await ve(id), gs = lista(), s0 = gs[0].plan.sheets[0]
    gs[0].plan = { ...gs[0].plan, sheets: [{ ...s0, placed: s0.placed.map((p) => ({ ...p, x: p.x + 50 })) }] }
    expect(await guardarLista(id, piezas, { grupos: gs }, m.d, m.j.quote, biz)).toEqual({ acomodo: false, igual: true })
    const b = await ve(id)
    expect(b.plan.sheets.map((s) => s.steps)).toEqual(m.plan.sheets.map((s) => s.steps))
    expect(b.j.job.pieceState).toEqual(m.j.job.pieceState)
  })
  it('si la obra ya tenía cortes que la lista no conoce, sus hojas mandan y se dice', async () => {
    const id = await obra()
    await saveJobPieces(id, piezas)
    const a = await ve(id), s0 = a.plan.sheets[0]
    await setPieceStates(id, [s0.steps[0].no], 1, a.d)
    const m = await ve(id), gs = lista(), h0 = gs[0].plan.sheets[0]
    // La lista trae otras piezas y la hoja empezada en otro lugar.
    gs[0].plan = { ...gs[0].plan, sheets: [{ ...h0, placed: h0.placed.map((p) => ({ ...p, x: p.x + 50 })) }] }
    const otras = piezas.map((p) => (p.n === 'Puerta' ? { ...p, n: 'Puerta chica' } : p))
    expect(await guardarLista(id, otras, { grupos: gs }, m.d, m.j.quote, biz)).toEqual({ acomodo: false })
    const b = await ve(id)
    expect(Object.values(b.j.job.pieceState!)).toEqual([1])
    expect(b.plan.sheets[0].steps.map((s) => [s.name, sitio(s)])).toEqual(s0.steps.map((s) => [s.name, sitio(s)]))
  })
  it('una lista de un solo material conserva la veta de la obra', async () => {
    const id = await obra(mueble('buro', { veta: true })), a = await ve(id), solas = piezas.filter((p) => p.mat === mel).map(({ mat: _m, ...p }) => p), plan = planSheets(solas, [0, 1], hoja, { veta: true, turn: solas.map((p) => p.giro) })
    await guardarLista(id, solas, { grupos: [{ de: [0, 1], hoja, plan, cortadas: [] }], rotate: false }, a.d, a.j.quote, biz)
    const b = await ve(id)
    expect([b.plan.veta, b.j.job.rotate]).toEqual([true, false])
    expect(b.plan.sheets[0].steps.filter((s) => /Lateral/.test(s.name)).every((s) => s.w === 700)).toBe(true)
  })
})
it('el tablero no cambia el costo del mueble', () => { const b = mueble('buro'); expect(calcBase(b, k().cfg).built.pieces.some((p) => p.mat)).toBe(false) })

describe('un mueble con veta y otro liso del mismo material y grueso', () => {
  const x0 = { customer: 'Olga', description: '', delivery: '', iva: false, ivaRate: 16, phone: '' }
  const liso = () => mueble('buro', { esp: 15 }), veta = () => mueble('comoda', { esp: 15, veta: true })
  const x = () => ({ ...x0, lines: [lineOf(k().cfg, k().types, forma(liso()))] })
  const nueva = () => saveQuoterQuote(biz, forma(veta()), x())
  /** Como la guardaba la app de antes. */
  const vieja = async () => { const q = await nueva(); await db.quote.where('id').equals(q.id).modify((y) => { delete y.quoter!.vetaAparte }); return (await getQuote(q.id))! }
  const tablero = (n: { name: string; qty: number }[]) => n.filter((m) => !/fondo|3 mm/i.test(m.name)).map((m) => [m.name, m.qty])
  const precio = async (id: string) => [(await getQuote(id))!.totalCents, (await getQuoteItems(id)).map((i) => i.unitPriceCents)]

  it('en una nueva cada uno lleva sus hojas, en la pantalla, la compra y la obra', async () => {
    const enPantalla = tablerosDe(formPieces(biz, forma(veta()), x().lines, undefined, 'x').pieces)
    expect(new Map(enPantalla.map((t) => [t.nombre, t.veta]))).toEqual(new Map([['melamina 15', false], ['melamina 15 con veta', true]]))
    const q = await nueva()
    expect(tablero(newSheets(q, biz)).map((n) => n[0]).sort()).toEqual(['Hoja de melamina de 15 mm', 'Hoja de melamina de 15 mm con veta'])
    await startJob(q.id)
    const { d, plan } = await ve(q.id), u = expandLabels(d.pieces), deQuien = new Map<number, boolean>()
    let n = 0
    for (const p of d.pieces) for (let i = 0; i < p.q; i++) deQuien.set(u[n++].no, !!p.mat?.veta)
    for (const s of plan.sheets.filter((h) => h.kind === 'Tablero')) expect(new Set(s.steps.map((p) => deQuien.get(p.no)))).toEqual(new Set([!!s.mat!.veta]))
  })
  it('una guardada de antes no se mueve ni cambia de precio al reabrir y actualizar', async () => {
    const q = await vieja(), antes = await precio(q.id), hojas = tablero(newSheets(q, biz))
    expect(hojas.map((h) => h[0])).toEqual(['Hoja de melamina de 15 mm'])
    const e = leerBorrador(JSON.parse(JSON.stringify(draftDeGuardada(biz, q, await getQuoteItems(q.id))!.draft)), k())
    expect(e.juntas).toBe(true)
    expect(tablerosDe(formPieces(biz, forma(veta()), x().lines, undefined, 'x', e.juntas).pieces)).toHaveLength(1)
    await saveQuoterQuote(biz, forma(veta()), { ...x(), quoteId: q.id })
    const b = (await getQuote(q.id))!
    expect([b.quoter!.vetaAparte, tablero(newSheets(b, biz)), await precio(q.id)]).toEqual([undefined, hojas, antes])
  })
  it('una obra empezada de antes conserva hojas y marcas al actualizar su cotización', async () => {
    const q = await vieja()
    await startJob(q.id)
    const a = await ve(q.id)
    await setPieceStates(q.id, a.plan.sheets[0].steps.map((s) => s.no), 1, a.d)
    const b = await ve(q.id)
    await saveQuoterQuote(biz, forma(veta()), { ...x(), quoteId: q.id })
    const c = await ve(q.id)
    expect(c.plan.sheets.map((s) => s.steps)).toEqual(a.plan.sheets.map((s) => s.steps))
    expect(que(c.d, Object.keys(c.j.job.pieceState!).map(Number))).toEqual(que(b.d, Object.keys(b.j.job.pieceState!).map(Number)))
  })
  it('repetir una de antes para otro cliente es una nueva: va con sus hojas aparte', async () => {
    const q = await vieja(), beto = await createContact(biz.id, 'customer', { name: 'Beto', phone: '3781112244' })
    expect(tablero(newSheets(await repeatQuote(q.id, beto.id, '2027-01-05'), biz))).toHaveLength(2)
    expect(tablero(newSheets((await getQuote(q.id))!, biz))).toHaveLength(1)
  })
  it('la hoja de más no cambia el precio de la cotización', async () => {
    const a = await nueva(), b = await saveQuoterQuote(biz, forma(mueble('comoda', { esp: 15 })), x())
    const v = await vieja()
    expect(await precio(a.id)).toEqual(await precio(v.id))
    if (process.env.OUT) (await import('node:fs')).appendFileSync(process.env.OUT, JSON.stringify({ conVeta: await precio(a.id), hojas: tablero(newSheets(a, biz)), antes: tablero(newSheets(v, biz)), todoLiso: await precio(b.id) }) + '\n')
  })
})
