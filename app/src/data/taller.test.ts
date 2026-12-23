import { beforeEach, describe, expect, it } from 'vitest'
import { buildBase, calcBase, defaultOpts, defaultValues, planesDe, templateOf, type BaseState, type BPiece } from './bases'
import { createBusiness } from './business'
import { fixNotes, sellarBase } from './carpentry'
import { planGuardado } from './cutlist'
import { createContact } from './contacts'
import { db } from './db'
import { listJobs, startJob } from './jobs'
import { createQuote } from './quotes'
import { expandLabels } from './labels'
import { cutHabits } from './priceLearning'
import { DEFAULT_CONFIG, DEFAULT_FORM, type QuoterForm } from './quoter'
import { pieceCodes } from './sheetPlan'
import type { Business, QuoterSnapshot } from './types'
import { assemblySteps, cambiosDe, cutPlan, dejarPiezas, obraAvisos, proposePieces, saveJobPieces, setPieceState, setPieceStates, shopData, shopUnits, stateOf, toggleAssemblyStep, usarPiezas, voiceCommand, type CutSheet, type ShopData } from './workshop'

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

  it('corregir el despiece sin decir cuál se estaba viendo empieza el avance de cero', async () => {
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
    // Se fijan las piezas que se veían, sin contar como corregidas por el dueño.
    expect(j2.job).toMatchObject({ pieces: shopData(j.quote, biz, j.job).pieces, piecesAuto: true })
    expect(j2.job.pieceState).toEqual({ [no]: 1 })
    expect(expandLabels(d.pieces).map((u) => [u.no, u.name, u.l, u.a])).toEqual(units.map((u) => [u.no, u.name, u.l, u.a]))
    // Con las corregidas la mesa trae su división: el buró se recorrería una pieza.
    expect(expandLabels(buildBase(sellarBase(mesa), cfg).pieces)).toHaveLength(nMesa + 1)
  })

  it('la primera marca guarda el acomodo que se ve; si se cambia por otras piezas sin decir cuáles había, empieza de cero', async () => {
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

// ── La obra que se está cortando ──

const dueno = { ...DEFAULT_CONFIG, sierra: 2, refile: 0 }
const taller = () => ({ ...biz, quoter: { ...biz.quoter, cfg: dueno } }) as Business
const mueble = (key: string, tv?: 2 | 3): BaseState => { const t = templateOf(key), b: BaseState = { key, values: defaultValues(t), opts: defaultOpts(dueno, t) }; return tv ? sellarBase(b, tv) : b }
async function abre(quoter: Record<string, unknown>, title = 'Mueble') {
  const c = await createContact(biz.id, 'customer', { name: 'Ana', phone: '3781112233' })
  const q = await createQuote(biz.id, { title, contactId: c.id, validUntil: '2026-12-30', items: [{ name: title, quantity: 1, unitPriceCents: 500000 }] })
  await db.quote.update(q.id, { quoter: { ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, ...quoter } as unknown as QuoterSnapshot })
  await startJob(q.id)
  return ve()
}
const ve = async () => { const b = taller(), j = (await listJobs(biz.id))[0]; return { b, j, d: shopData(j.quote, b, j.job, j.title), plan: cutPlan(j.quote, b, j.job, j.title) } }
const tableros = (s: CutSheet[]) => s.filter((x) => x.kind === 'Tablero')
/** Dónde está cada pieza de la hoja, sin su número (que puede cambiar si se agregan piezas antes). */
const donde = (s: CutSheet) => s.steps.map((p) => `${p.name.replace(/ \(\d+ de \d+\)$/, '')} ${p.l}×${p.a} en ${p.x},${p.y}`).sort()
const pone = (nos: number[], st: number) => ve().then(({ j, d }) => setPieceStates(j.id, nos, st, d))
const ancho: BPiece = { n: 'Costado', l: 1100, a: 600, q: 8, e: 'D---' }
const varias: BPiece[] = [ancho, { n: 'Repisa', l: 900, a: 500, q: 8, e: 'D---' }, { n: 'Frente', l: 700, a: 300, q: 8, e: 'DDDD' }, { n: 'Fondo', l: 1100, a: 900, q: 4, e: '----', mdf: true }]
/** Una obra con varias hojas, sacada de un despiece guardado. */
const conVarias = async () => { const { j } = await abre({}); await saveJobPieces(j.id, varias); return ve() }
const bien = (v: Awaited<ReturnType<typeof ve>>) => {
  const units = v.plan.sheets.flatMap((s) => s.steps.map((p) => p.no)).sort((a, b) => a - b)
  expect(units).toEqual(shopUnits(v.j.quote, v.b, v.j.job, v.j.title).map((u) => u.no))
  for (const s of v.plan.sheets) for (const [i, p] of s.steps.entries()) {
    expect(p.x >= 0 && p.y >= 0 && p.x + p.w <= s.l + 0.1 && p.y + p.h <= s.a + 0.1).toBe(true)
    for (const o of s.steps.slice(i + 1)) expect(p.x + p.w <= o.x + 0.1 || o.x + o.w <= p.x + 0.1 || p.y + p.h <= o.y + 0.1 || o.y + o.h <= p.y + 0.1).toBe(true)
  }
}

describe('la obra corta las hojas de la cotización', () => {
  it('con el acomodo guardado enseña esas hojas, y la primera marca lo guarda en la obra', async () => {
    const s = mueble('isla', 3), pieces = calcBase(s, dueno).built.pieces, de = planesDe(pieces, dueno, s.opts.veta), plan = planGuardado(de)!
    // Volteadas a propósito: si la obra acomodara sola, saldrían en otro orden.
    const guardado = { ...plan, tablero: { ...plan.tablero!, plan: { ...plan.tablero!.plan, sheets: [...plan.tablero!.plan.sheets].reverse(), cuts: [...plan.tablero!.plan.cuts].reverse() } } }
    const v = await abre({ base: s, tv: 3, sheetPlan: guardado })
    const esperado = guardado.tablero.plan.sheets.map((h) => h.placed.map((p) => [p.x, p.y, p.w, p.h].join()).sort())
    const ver = (sheets: CutSheet[]) => tableros(sheets).map((h) => h.steps.map((p) => [p.x, p.y, p.w, p.h].join()).sort())
    expect(ver(v.plan.sheets)).toEqual(esperado)
    await setPieceState(v.j.id, 1, 1, v.d)
    const v2 = await ve()
    expect(v2.j.job.sheetPlan?.tablero?.plan.sheets).toEqual(guardado.tablero.plan.sheets)
    expect(ver(v2.plan.sheets)).toEqual(esperado)
  })
})

describe('corregir una pieza con hojas ya cortadas', () => {
  it('la hoja 1 no se mueve ni pierde marcas; la pieza corregida de otra hoja se acomoda de nuevo', async () => {
    const v = await conVarias()
    const h = tableros(v.plan.sheets)
    expect(h.length).toBeGreaterThanOrEqual(4)
    await setPieceStates(v.j.id, h[0].steps.map((p) => p.no), 1, v.d)
    await pone([h[0].steps[0].no], 2)
    const a = await ve(), antes = tableros(a.plan.sheets)
    expect(antes.map(donde)).toEqual(h.map(donde))
    // Se corrige una pieza que va en la hoja 3.
    const mala = antes[2].steps[0], units = expandLabels(a.d.pieces), quien = units.find((u) => u.no === mala.no)!
    let falta = 1
    const nuevas = a.d.pieces.flatMap((p): BPiece[] => {
      if (!falta || p.n !== quien.name.replace(/ \(.*$/, '') || p.l !== quien.l) return [p]
      falta = 0
      return [{ ...p, q: p.q - 1 }, { ...p, q: 1, l: p.l - 40 }]
    })
    await saveJobPieces(a.j.id, nuevas, a.d)
    const b = await ve(), des = tableros(b.plan.sheets)
    expect(donde(des[0])).toEqual(donde(antes[0]))
    expect(des[0].cuts).toEqual(antes[0].cuts)
    const marcas = des[0].steps.map((p) => stateOf(b.j.job, p.no)).sort()
    expect(marcas).toEqual([...antes[0].steps.slice(1).map(() => 1), 2])
    expect(Object.keys(b.j.job.pieceState!)).toHaveLength(antes[0].steps.length)
    expect(b.plan.tooBig).toEqual([])
    bien(b)
    // Otra marca en la hoja 2: lo cortado sigue en su lugar.
    await setPieceStates(b.j.id, [des[1].steps[0].no], 1, b.d)
    const c = await ve()
    expect(tableros(c.plan.sheets).map(donde)).toEqual(des.map(donde))
    bien(c)
  })

  it('agregar una pieza antes recorre los números, y cada marca sigue en su pieza', async () => {
    const v = await conVarias(), h = tableros(v.plan.sheets)
    await setPieceStates(v.j.id, h[1].steps.map((p) => p.no), 1, v.d)
    const a = await ve()
    await saveJobPieces(a.j.id, [{ n: 'Amarre', l: 800, a: 90, q: 3, e: '----', fiel: true }, ...a.d.pieces], a.d)
    const b = await ve()
    expect(donde(tableros(b.plan.sheets)[1])).toEqual(donde(h[1]))
    expect(tableros(b.plan.sheets)[1].steps.every((p) => stateOf(b.j.job, p.no) === 1)).toBe(true)
    expect(Object.keys(b.j.job.pieceState!)).toHaveLength(h[1].steps.length)
    bien(b)
  })

  it('cambiar el canto o el nombre conserva el corte; cambiar la medida de una ya cortada la regresa a por cortar', async () => {
    const v = await conVarias()
    await setPieceStates(v.j.id, [1, 9], 2, v.d)
    const a = await ve()
    await saveJobPieces(a.j.id, a.d.pieces.map((p) => (p.n === 'Costado' ? { ...p, e: 'DD--' } : p.n === 'Repisa' ? { ...p, a: 480 } : p)), a.d)
    const b = await ve()
    expect(b.j.job.pieceState).toEqual({ 1: 1 }) // el costado hay que volver a enchaparlo
    bien(b)
  })

  it('un retazo, el sentido o el giro que se cambian después no mueven las hojas empezadas', async () => {
    const v = await conVarias(), h = tableros(v.plan.sheets)
    await setPieceStates(v.j.id, h[0].steps.map((p) => p.no), 1, v.d)
    for (const cambio of [{ cutDir: 'ancho' }, { rotate: false }, { useOffcuts: [{ l: 1200, a: 700, kind: 'tablero' }] }] as const) {
      await db.quote.where('id').equals(v.j.quote!.id).modify((q) => { Object.assign(q.job!, cambio) })
      const b = await ve(), des = tableros(b.plan.sheets).filter((s) => !s.offcut)
      expect(des.map(donde), JSON.stringify(cambio)).toContainEqual(donde(h[0]))
      expect(b.j.job.pieceState).toEqual(Object.fromEntries(h[0].steps.map((p) => [p.no, 1])))
      bien(b)
    }
  })

  it('volver al despiece automático tampoco borra lo que sigue igual', async () => {
    const v = await abre({ base: mueble('isla', 3), tv: 3 })
    await setPieceStates(v.j.id, [1, 2], 1, v.d)
    const a = await ve()
    await saveJobPieces(a.j.id, [...a.d.pieces, { n: 'Extra', l: 300, a: 200, q: 1, e: '----' }], a.d)
    const b = await ve()
    expect(b.d.source).toBe('guardado')
    await saveJobPieces(b.j.id, undefined, b.d)
    const c = await ve()
    expect(c.d).toMatchObject({ source: 'medidas', pieces: v.d.pieces })
    expect(c.j.job.pieceState).toEqual({ 1: 1, 2: 1 })
  })
})

describe('obras de antes y cotizaciones que cambian', () => {
  it('una obra de antes con marcas las conserva todas y dice qué se corrigió, sin ofrecer cambiarla', async () => {
    const s = mueble('mesa_centro')
    s.values.cajones = 2
    const v = await abre({ base: s })
    const notas = fixNotes({ ...DEFAULT_FORM, type: 'otro', base: s } as QuoterForm)
    expect(notas.length).toBeGreaterThan(0)
    // Sin marcas se pueden usar las corregidas.
    const libre = obraAvisos(v.d, v.j.quote, v.b, v.j.job, v.j.title)
    expect(libre.corrige?.notas).toEqual(notas)
    expect(libre.corrige?.corregidas?.map(({ mat: _m, ...p }: BPiece) => p)).toEqual(buildBase(sellarBase(s), dueno).pieces)
    // Como la guardaba la app de antes: solo las marcas.
    await db.quote.where('id').equals(v.j.quote!.id).modify((q) => { q.job!.pieceState = { 1: 1, 2: 3, 5: 2 } })
    const m = await ve(), av = obraAvisos(m.d, m.j.quote, m.b, m.j.job, m.j.title)
    expect(av.corrige?.notas).toEqual(notas)
    expect(av.corrige?.corregidas).toBeUndefined()
    expect(m.d.pieces).toEqual(v.d.pieces.map(({ mat: _m, ...p }) => p))
    await setPieceState(m.j.id, 3, 1, m.d)
    const n = await ve()
    expect(n.j.job.pieceState).toEqual({ 1: 1, 2: 3, 3: 1, 5: 2 })
    expect(n.d.pieces).toEqual(m.d.pieces)
    expect(n.plan.sheets.map((x) => x.steps)).toEqual(m.plan.sheets.map((x) => x.steps))
  })

  it('«Usar las piezas corregidas» las pone y el aviso se va', async () => {
    const s = mueble('mesa_centro')
    s.values.cajones = 2
    const v = await abre({ base: s }), av = obraAvisos(v.d, v.j.quote, v.b, v.j.job, v.j.title)
    await usarPiezas(v.j.id, av.corrige!.corregidas!, v.d)
    const b = await ve()
    expect(b.d.pieces).toEqual(av.corrige!.corregidas)
    expect(b.d.source).toBe('medidas')
    expect(obraAvisos(b.d, b.j.quote, b.b, b.j.job, b.j.title)).toEqual({})
    // La cotización no se toca: ni el precio ni sus piezas.
    expect(b.j.quote!.quoter).toEqual(v.j.quote!.quoter)
  })

  it('un mueble al que no le cambió nada no enseña avisos', async () => {
    const v = await abre({ base: mueble('isla', 3), tv: 3 })
    expect(obraAvisos(v.d, v.j.quote, v.b, v.j.job, v.j.title)).toEqual({})
  })

  it('si la cotización cambia después de empezar se avisa y nada se mueve solo', async () => {
    const s = mueble('isla', 3), v = await abre({ base: s, tv: 3 })
    const h = tableros(v.plan.sheets)
    await setPieceStates(v.j.id, h[0].steps.slice(0, 2).map((p) => p.no), 1, v.d)
    const cambia = (values: Record<string, number>, more: object = {}) => db.quote.where('id').equals(v.j.quote!.id).modify((q) => { Object.assign(q.quoter!, { base: { ...s, values: { ...s.values, ...values } } }, more) })
    // Mover los kilómetros no cuenta.
    await cambia({}, { km: 30 })
    let a = await ve()
    expect(obraAvisos(a.d, a.j.quote, a.b, a.j.job, a.j.title)).toEqual({})
    await cambia({ alto: s.values.alto + 50 })
    a = await ve()
    const av = obraAvisos(a.d, a.j.quote, a.b, a.j.job, a.j.title)
    expect(av.cambio?.notas.length).toBeGreaterThan(0)
    expect(a.d.pieces).toEqual(v.d.pieces)
    expect(a.plan.sheets.map(donde)).toEqual(v.plan.sheets.map(donde))
    // Dejarla como está: ya no avisa. Si vuelve a cambiar, sí.
    await dejarPiezas(a.j.id, a.d)
    a = await ve()
    expect(obraAvisos(a.d, a.j.quote, a.b, a.j.job, a.j.title)).toEqual({})
    await cambia({ alto: s.values.alto + 80 })
    a = await ve()
    const otra = obraAvisos(a.d, a.j.quote, a.b, a.j.job, a.j.title).cambio!
    await usarPiezas(a.j.id, otra.nuevas, a.d)
    a = await ve()
    expect(a.d.pieces).toEqual(otra.nuevas)
    expect(obraAvisos(a.d, a.j.quote, a.b, a.j.job, a.j.title)).toEqual({})
    bien(a)
  })

  it('dice qué cambia en palabras del taller', () => {
    expect(cambiosDe([{ n: 'Costado', l: 720, a: 560, q: 2, e: '' }, { n: 'Tapa', l: 800, a: 560, q: 1, e: '' }], [{ n: 'Costado', l: 750, a: 560, q: 2, e: '' }, { n: 'División', l: 700, a: 540, q: 1, e: '' }]))
      .toEqual(['Costado: 2 de 750 × 560 mm (antes 2 de 720 × 560 mm)', 'División: se agrega 1 de 700 × 540 mm', 'Tapa: ya no lleva 1 de 800 × 560 mm'])
  })
})

describe('cortes guiados', () => {
  it.each([[0], [10]])('con refilado de %i: van en orden, cada pieza sale una sola vez y a su medida', async (refile) => {
    const base = await conVarias(), b = { ...base.b, quoter: { ...base.b.quoter, cfg: { ...dueno, refile } } } as Business
    const { sheets } = cutPlan(base.j.quote, b, base.j.job, base.j.title)
    for (const s of sheets) {
      expect(s.saw!.length).toBeGreaterThan(0)
      expect(s.saw![0].tipo === 'refila').toBe((refile > 0 && s.kind === 'Tablero') || s.saw!.length === 1) // el fondo de 3 mm no se refila
      expect(s.saw!.flatMap((c) => c.salen).sort((x, y) => x - y)).toEqual(s.steps.map((p) => p.no).sort((x, y) => x - y))
      for (const c of s.saw!) if (c.linea) {
        // El disco va dentro del pedazo y a la medida de la guía desde una de sus orillas.
        const v = c.linea.x1 === c.linea.x2, d = v ? c.linea.x1 - c.trozo.x : c.linea.y1 - c.trozo.y, lado = v ? c.trozo.w : c.trozo.h
        expect(Math.min(Math.abs(d - c.guia), Math.abs(lado - d - c.guia))).toBeLessThan(0.6)
        for (const no of c.salen) { const p = s.steps.find((x) => x.no === no)!; expect(p.x >= c.trozo.x - 0.1 && p.x + p.w <= c.trozo.x + c.trozo.w + 0.1 && p.y >= c.trozo.y - 0.1 && p.y + p.h <= c.trozo.y + c.trozo.h + 0.1).toBe(true) }
      }
    }
  })
})

describe('la misma letra en todos lados', () => {
  it('40 piezas: lista, dibujo, etiqueta, armado y taller', async () => {
    const pieces: BPiece[] = Array.from({ length: 40 }, (_, i) => ({ n: ['Lateral', 'Base', 'Repisa', 'Tapa de cajón', 'Fondo'][i % 5], l: 900 - i * 10, a: 400 - i * 5, q: 1 + (i % 2), e: i % 5 === 4 ? '----' : 'D---', ...(i % 5 === 4 && { mdf: true }) }))
    const { j } = await abre({})
    await saveJobPieces(j.id, pieces)
    const v = await ve(), codes = pieceCodes(v.d.pieces)
    expect(new Set(codes).size).toBe(40)
    expect(codes.join('')).not.toMatch(/[IO]/)
    const de = new Map(expandLabels(v.d.pieces).map((u) => [u.no, u.code]))
    let no = 0
    v.d.pieces.forEach((p, i) => { for (let k = 0; k < p.q; k++) expect(de.get(++no)).toBe(codes[i]) })
    for (const u of shopUnits(v.j.quote, v.b, v.j.job, v.j.title)) expect(u.code).toBe(de.get(u.no))
    const dibujo = v.plan.sheets.flatMap((s) => s.steps)
    expect(dibujo).toHaveLength(de.size)
    for (const p of dibujo) expect(p.code).toBe(de.get(p.no))
    for (const t of assemblySteps(v.d).flatMap((s) => s.pieces)) {
      const [, c, l, a] = t.match(/^([A-Z]+) · .* de (\d+) × (\d+)$/)!
      const i = v.d.pieces.findIndex((p) => p.l === +l && p.a === +a)
      expect(c).toBe(codes[i])
    }
  })
})
