// Los sobrantes entran solos a la retacera al cortar cada hoja, y los retazos guardados se aprovechan de un toque.
import { beforeEach, describe, expect, it } from 'vitest'
import { prepareAction } from './actions'
import { avisaSobrantes, avisoSobrantes, sobrasText } from './avisoSobrantes'
import { baseTitle, defaultOpts, defaultValues, templateOf, type BaseState } from './bases'
import { createBusiness } from './business'
import { sellarBase } from './carpentry'
import { createContact } from './contacts'
import { db } from './db'
import { listJobs, mutateJob, removeJob, setJobStage, startJob, updateJob } from './jobs'
import { applyMaterialUse, planMaterialUse, undoMaterialUse } from './materialUse'
import { saveMaterial } from './materials'
import { colorLimpio, juntaRetacera, listOffcuts, removeOffcut, saveOffcuts, setOffcutVeta, type OffcutDraft } from './offcuts'
import { DEFAULT_SPECS, projectTitle } from './cutlist'
import { DEFAULT_KITCHEN, type KitchenState } from './kitchen'
import { DEFAULT_FORM, quoterSettings, saveQuoterQuote, type QLine, type QuoterForm } from './quoter'
import { createQuote } from './quotes'
import { repeatQuote } from './repeatJob'
import { apuntaRetazos, claveHoja, clavesDe, conSobrantes, deshacerSobrantes, guardaDeLista, mismoNombre, porSobrar, restosDe, retazosApartados, retazosPropios, retazosQueSirven, sacaRetazos, sinGuardados, usarRetazos } from './sobrantes'
import { setQuoteColor } from './swatches'
import { can } from './team'
import type { Business, Offcut, QuoterSnapshot } from './types'
import { cutPlan, saveJobPieces, setPieceState, setPieceStates, shopData, type CutSheet } from './workshop'

let biz: Business
beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); biz = await createBusiness({ name: 'House Lite' }); avisaSobrantes(undefined) })
const fresh = async () => (await db.business.get(biz.id))!
const off = async () => listOffcuts(await fresh())
const mueble = (key: string, opts: Partial<BaseState['opts']> = {}): BaseState => { const t = templateOf(key); return sellarBase({ key, values: defaultValues(t), opts: { ...defaultOpts(quoterSettings(biz).cfg, t), ...opts } }, 3) }
const forma = (base: BaseState): QuoterForm => ({ ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, tv: 3, base, xmat: 1, xhrs: 1 }) as QuoterForm
async function obra(bases: BaseState[], color = 'Nogal', title = 'Muebles') {
  const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
  const q = await createQuote(biz.id, { title, contactId: ana.id, validUntil: '2027-01-30', items: [{ name: title, quantity: 1, unitPriceCents: 500000 }] })
  await db.quote.update(q.id, { quoter: { ...forma(bases[0]), lines: bases.slice(1).map((b) => ({ form: forma(b) })) } as unknown as QuoterSnapshot })
  if (color) await setQuoteColor(q.id, color)
  await startJob(q.id)
  return q.id
}
const ve = async (id: string) => { const b = await fresh(), j = (await listJobs(biz.id)).find((x) => x.id === id)!, h = j.hint ?? j.title; return { j, b, d: shopData(j.quote, b, j.job, h), plan: cutPlan(j.quote, b, j.job, h) } }
const nos = (s: CutSheet) => s.steps.map((x) => x.no)
const corta = async (id: string, s: CutSheet, state = 1) => setPieceStates(id, nos(s), state, (await ve(id)).d)
const medidas = (xs: { l: number; a: number }[]) => xs.map((o) => `${o.l}x${o.a}`).sort()
/** Una hoja de la obra que deje sobrantes. */
const conRestos = (sheets: CutSheet[]) => sheets.find((s) => restosDe(s).length > 0)!
const retazo = (o: Partial<OffcutDraft> = {}): OffcutDraft => ({ l: 900, a: 600, esp: 15, color: 'Nogal', kind: 'tablero', from: 'Otra', ...o })

describe('los sobrantes se guardan solos', () => {
  it('al completar la hoja, no antes, con su medida, grosor, color y obra', async () => {
    const id = await obra([mueble('buro')]), a = await ve(id), s = conRestos(a.plan.sheets), [primera, ...resto] = nos(s)
    expect(resto.length).toBeGreaterThan(0)
    expect(await setPieceState(id, primera, 1, a.d)).toBeUndefined()
    expect(await off()).toEqual([])
    const r = await setPieceStates(id, resto, 1, (await ve(id)).d)
    const got = await off()
    expect(medidas(got)).toEqual(medidas(restosDe(s)))
    expect(r).toMatchObject({ guardados: got.length, quitados: 0, usados: 0 })
    expect(avisoSobrantes()).toEqual(r)
    expect(sobrasText(r!)).toBe(got.length === 1 ? '1 retazo guardado en Mis retazos.' : `${got.length} retazos guardados en Mis retazos.`)
    for (const o of got) expect(o).toMatchObject({ job: id, from: 'Muebles', esp: s.kind === 'Tablero' ? 15 : 3, kind: s.kind === 'Tablero' ? 'tablero' : 'fondo', sheet: s.index })
    if (s.kind === 'Tablero') expect(got.every((o) => o.color === 'Nogal')).toBe(true)
    // Las hojas no se movieron.
    expect((await ve(id)).plan.sheets.map((x) => x.steps)).toEqual(a.plan.sheets.map((x) => x.steps))
  })
  it('dos toques seguidos, enchapar o armar no los repiten', async () => {
    const id = await obra([mueble('buro')]), a = await ve(id), s = conRestos(a.plan.sheets)
    await Promise.all([setPieceStates(id, nos(s), 1, a.d), setPieceStates(id, nos(s), 1, a.d)])
    const got = await off()
    expect(got).toHaveLength(restosDe(s).length)
    await corta(id, s, 2); await corta(id, s, 3)
    expect(await off()).toEqual(got)
  })
  it('al quitar la marca salen; al volver a marcar entran otra vez, una sola', async () => {
    const id = await obra([mueble('buro')]), a = await ve(id), s = conRestos(a.plan.sheets)
    await corta(id, s)
    const una = await off()
    expect(await setPieceState(id, nos(s)[0], 0, (await ve(id)).d)).toMatchObject({ quitados: una.length, guardados: 0 })
    expect(await off()).toEqual([])
    await corta(id, s)
    expect(medidas(await off())).toEqual(medidas(una))
    expect((await off()).some((o) => una.some((x) => x.id === o.id))).toBe(false)
  })
  it('el que ya se borró o se usó no regresa nunca', async () => {
    const id = await obra([mueble('buro')]), a = await ve(id), s = conRestos(a.plan.sheets)
    await corta(id, s)
    const [x, ...mas] = await off()
    await removeOffcut(biz.id, x.id)
    await setPieceState(id, nos(s)[0], 0, (await ve(id)).d)
    expect(await off()).toEqual([])
    await corta(id, s)
    expect(await off()).toHaveLength(mas.length)
    await setJobStage(id, 'armado'); await setJobStage(id, 'instalado')
    expect((await off()).filter((o) => o.kind === x.kind && o.l === x.l && o.a === x.a && o.sheet === x.sheet)).toHaveLength(mas.filter((o) => o.l === x.l && o.a === x.a).length)
  })
  it('el que ya escogió otra obra no se le quita', async () => {
    const id = await obra([mueble('buro')]), otra = await obra([mueble('buro')], 'Nogal', 'Otra'), a = await ve(id), s = conRestos(a.plan.sheets)
    await corta(id, s)
    const [x] = await off()
    await updateJob(otra, { useOffcuts: [{ id: x.id, l: x.l, a: x.a, kind: x.kind }] })
    await setPieceState(id, nos(s)[0], 0, (await ve(id)).d)
    expect((await off()).map((o) => o.id)).toEqual([x.id])
    await corta(id, s)
    expect(medidas(await off())).toEqual(medidas(restosDe(s)))
  })
  it('«Deshacer» del aviso los quita y ya no regresan; las piezas siguen marcadas', async () => {
    const id = await obra([mueble('buro')]), a = await ve(id), s = conRestos(a.plan.sheets), r = (await corta(id, s))!
    expect(await deshacerSobrantes(id, r.hojas)).toBe(r.guardados)
    expect(await off()).toEqual([])
    expect((await ve(id)).j.job.pieceState![String(nos(s)[0])]).toBe(1)
    await setJobStage(id, 'armado')
    expect((await off()).filter((o) => o.sheet === s.index && o.kind === (s.kind === 'Tablero' ? 'tablero' : 'fondo'))).toEqual([])
  })
  it('sin saber el color queda «Sin color»', async () => {
    const id = await obra([mueble('buro')], ''), s = (await ve(id)).plan.sheets.find((x) => x.kind === 'Tablero' && restosDe(x).length)!
    await corta(id, s)
    expect((await off()).map((o) => o.color)).toEqual(restosDe(s).map(() => 'Sin color'))
  })
  it('con veta, el retazo dice por dónde corre', async () => {
    const id = await obra([mueble('buro', { veta: true })]), s = (await ve(id)).plan.sheets.find((x) => x.kind === 'Tablero' && restosDe(x).length)!
    await corta(id, s)
    expect((await off()).length).toBeGreaterThan(0)
    expect((await off()).every((o) => o.veta)).toBe(true)
  })
  it('tableros mezclados: cada uno con su grosor y su color', async () => {
    const id = await obra([mueble('buro'), mueble('mesa_centro', { tablero: 'madera', esp: 18 })]), a = await ve(id)
    for (const s of a.plan.sheets) await corta(id, s)
    const got = await off(), de = (esp: number) => got.filter((o) => o.kind === 'tablero' && o.esp === esp)
    expect(new Set(de(15).map((o) => o.color))).toEqual(new Set(['Nogal']))
    expect(new Set(de(18).map((o) => o.color))).toEqual(new Set(['Madera']))
    expect(got).toHaveLength(a.plan.sheets.flatMap((s) => restosDe(s)).length)
  })
})

describe('al cambiar de etapa', () => {
  it('pasar de corte cuenta todas las hojas como cortadas, una vez; al cotizar o entrar a corte, nada', async () => {
    const id = await obra([mueble('buro')]), todos = (await ve(id)).plan.sheets.flatMap((s) => restosDe(s))
    await setJobStage(id, 'material'); await setJobStage(id, 'corte')
    expect(await off()).toEqual([])
    expect(await setJobStage(id, 'armado')).toMatchObject({ guardados: todos.length })
    expect(medidas(await off())).toEqual(medidas(todos))
    expect(await setJobStage(id, 'instalado')).toBeUndefined()
    expect(await off()).toHaveLength(todos.length)
    expect(await setJobStage(id, 'corte')).toMatchObject({ quitados: todos.length })
    expect(await off()).toEqual([])
  })
  it('las hojas ya marcadas no se guardan otra vez al pasar de etapa', async () => {
    const id = await obra([mueble('buro')]), a = await ve(id)
    for (const s of a.plan.sheets) await corta(id, s)
    const got = await off()
    expect(await setJobStage(id, 'armado')).toBeUndefined()
    expect(await off()).toEqual(got)
  })
  it('una obra que ya iba adelantada no vacía sus sobrantes de antes', async () => {
    const id = await obra([mueble('buro')]), a = await ve(id), s = conRestos(a.plan.sheets)
    // Como la dejaba la versión anterior: en armado y sin nada anotado.
    await mutateJob(id, (j) => ({ ...j, stage: 'armado' }))
    await corta(id, s, 3); await setJobStage(id, 'instalado')
    expect(await off()).toEqual([])
  })
  it('una hoja cortada antes del cambio no se guarda, ni quitando y poniendo la marca; las demás sí', async () => {
    const id = await obra([mueble('buro')]), a = await ve(id), [uno, dos] = a.plan.sheets
    await mutateJob(id, (j) => ({ ...j, stage: 'corte', sheetPlan: a.d.acomodo?.(), pieces: a.d.pieces, pieceState: Object.fromEntries(nos(uno).map((x) => [x, 1])) }))
    await setPieceState(id, nos(uno)[0], 0, (await ve(id)).d)
    await corta(id, uno)
    expect(await off()).toEqual([])
    // Ni a la segunda vuelta.
    await setPieceState(id, nos(uno)[0], 0, (await ve(id)).d)
    await corta(id, uno)
    expect(await off()).toEqual([])
    await setJobStage(id, 'armado')
    expect(medidas(await off())).toEqual(medidas(restosDe(dos)))
  })
  it('una obra de antes que regresa a corte dos veces tampoco vacía los suyos', async () => {
    const id = await obra([mueble('buro')]), s = conRestos((await ve(id)).plan.sheets)
    await mutateJob(id, (j) => ({ ...j, stage: 'armado' }))
    for (const e of ['corte', 'armado', 'corte'] as const) await setJobStage(id, e)
    await corta(id, s)
    expect(await off()).toEqual([])
  })
  it('un despiece propuesto que nadie usó no inventa sobrantes', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
    const q = await createQuote(biz.id, { title: 'Closet', contactId: ana.id, validUntil: '2027-01-30', items: [{ name: 'Closet', quantity: 1, unitPriceCents: 500000 }] })
    await startJob(q.id)
    await setJobStage(q.id, 'armado')
    expect(await off()).toEqual([])
  })
  it('el asistente también los guarda y lo dice', async () => {
    const id = await obra([mueble('buro')])
    const p = await prepareAction(await fresh(), { type: 'obra', referencia: 'Muebles', etapa: 'armado' } as never)
    const r = await p.run()
    expect(r.message).toMatch(/retazos? guardados? en Mis retazos/)
    expect((await off()).every((o) => o.job === id)).toBe(true)
  })
  it('si algo falla no queda la mitad hecha', async () => {
    const id = await obra([mueble('buro')])
    await expect(conSobrantes(id, async () => { await mutateJob(id, (j) => ({ ...j, stage: 'armado' })); throw new Error('x') })).rejects.toThrow('x')
    expect((await ve(id)).j.job.stage).toBe('anticipo')
    expect(await off()).toEqual([])
  })
})

describe('la hoja que era un retazo', () => {
  async function conRetazo() {
    const id = await obra([mueble('buro')])
    const [o] = await saveOffcuts(biz.id, [retazo({ l: 1800, a: 900 })])
    await updateJob(id, { useOffcuts: [{ id: o.id, l: o.l, a: o.a, kind: 'tablero', color: o.color }] })
    const s = (await ve(id)).plan.sheets.find((x) => x.offcut)!
    expect(s.steps.length).toBeGreaterThan(0)
    return { id, o, s }
  }
  it('sale de la retacera al cortarla y entra lo que le sobró; al quitar la marca regresa', async () => {
    const { id, o, s } = await conRetazo(), antes = (await ve(id)).plan.sheets.map((x) => x.steps)
    expect(await corta(id, s)).toMatchObject({ usados: 1, guardados: restosDe(s).length })
    expect((await off()).some((x) => x.id === o.id)).toBe(false)
    expect(medidas(await off())).toEqual(medidas(restosDe(s)))
    expect((await off()).every((x) => x.color === 'Nogal' && x.esp === 15)).toBe(true)
    expect((await ve(id)).j.job.useOffcuts![0].taken).toBe(true)
    expect((await ve(id)).plan.sheets.map((x) => x.steps)).toEqual(antes)
    await setPieceState(id, nos(s)[0], 0, (await ve(id)).d)
    expect(medidas(await off())).toEqual(['1800x900'])
    const c = (await ve(id)).j.job.useOffcuts![0]
    expect([c.taken, c.id]).toEqual([undefined, (await off())[0].id])
    expect((await ve(id)).plan.sheets.map((x) => x.steps)).toEqual(antes)
    await corta(id, s)
    expect(medidas(await off())).toEqual(medidas(restosDe(s)))
  })
  it('si ya se había quitado con «Ya los corté», no sale dos veces ni regresa', async () => {
    const { id, o, s } = await conRetazo()
    await sacaRetazos(id, biz.id, [{ id: o.id }])
    expect(await off()).toEqual([])
    expect((await corta(id, s))?.usados ?? 0).toBe(0)
    expect(medidas(await off())).toEqual(medidas(restosDe(s)))
    await setPieceState(id, nos(s)[0], 0, (await ve(id)).d)
    expect(await off()).toEqual([])
  })
})

it('si la obra escogió su propio sobrante, quitar y poner la marca no deja un retazo que ya no existe', async () => {
  const id = await obra([mueble('comoda'), mueble('buro')]), hojas = (await ve(id)).plan.sheets.filter((x) => x.kind === 'Tablero'), h = hojas[hojas.length - 1]
  await corta(id, h)
  const { j, b } = await ve(id), r = retazosQueSirven(b, j, new Set())
  expect(r.picks.length).toBeGreaterThan(0)
  await updateJob(id, { useOffcuts: r.picks })
  const antes = (await off()).map((o) => o.id)
  await setPieceState(id, nos(h)[0], 0, (await ve(id)).d)
  await corta(id, h)
  expect((await off()).map((o) => o.id)).toEqual(expect.arrayContaining(r.picks.map((o) => o.id)))
  expect(await off()).toHaveLength(antes.length)
  for (const s of (await ve(id)).plan.sheets.filter((x) => x.offcut)) await corta(id, s)
  expect((await off()).some((o) => r.picks.some((x) => x.id === o.id || (x.l === o.l && x.a === o.a)))).toBe(false)
})

describe('con lo que se guarda a mano', () => {
  /** Una obra del cotizador, con su despiece guardado: es la que tiene tarjeta de material. */
  const conTarjeta = async () => {
    const q = await saveQuoterQuote(await fresh(), { type: 'tv', q: 1, km: 0, suave: true, pint: false, cub: false, xmat: 0, xhrs: 0, med: DEFAULT_SPECS.tv }, { customer: 'Ana', description: '', delivery: '2 semanas', iva: false, ivaRate: 16, phone: '' })
    await startJob(q.id)
    return q.id
  }
  it('la tarjeta de material no ofrece los que ya entraron, y su «Deshacer» solo quita los suyos', async () => {
    await saveMaterial(biz.id, { name: 'Hoja de melamina 15 mm', unit: 'hojas', stock: 5 })
    const id = await conTarjeta()
    const a = await ve(id), s = conRestos(a.plan.sheets), todos = a.plan.sheets.flatMap((x) => restosDe(x)).length
    await corta(id, s)
    const solos = await off(), p = planMaterialUse(await fresh(), (await ve(id)).j.quote!)!
    expect(p.offcuts).toHaveLength(todos - solos.length)
    expect(p.offcuts.some((o) => o.de!.hoja === claveHoja(s))).toBe(false)
    await applyMaterialUse(biz.id, id, p.lines, p.offcuts)
    expect(await off()).toHaveLength(todos)
    // Al cortar lo demás no se repiten.
    await setJobStage(id, 'armado')
    expect(await off()).toHaveLength(todos)
    await undoMaterialUse(biz.id, id)
    expect((await off()).map((o) => o.id)).toEqual(solos.map((o) => o.id))
  })
  it('deshacer la tarjeta no vuelve a ofrecer el retazo que ya se usó', async () => {
    const id = await conTarjeta(), p = planMaterialUse(await fresh(), (await ve(id)).j.quote!)!
    await applyMaterialUse(biz.id, id, [], p.offcuts)
    await removeOffcut(biz.id, (await off())[0].id)
    await undoMaterialUse(biz.id, id)
    expect(planMaterialUse(await fresh(), (await ve(id)).j.quote!)!.offcuts).toHaveLength(p.offcuts.length - 1)
    await setJobStage(id, 'armado')
    expect(await off()).toHaveLength(p.offcuts.length - 1)
  })
  it('los que se desmarcaron en la tarjeta no entran al cortar', async () => {
    const id = await conTarjeta()
    const p = planMaterialUse(await fresh(), (await ve(id)).j.quote!)!
    expect(p.offcuts.length).toBeGreaterThan(0)
    await applyMaterialUse(biz.id, id, [], [], p.offcuts)
    await setJobStage(id, 'armado')
    expect(await off()).toEqual([])
  })
  it('si la tarjeta de antes ya los había guardado, al cortar no se repiten', async () => {
    const id = await obra([mueble('buro')])
    const [o] = await saveOffcuts(biz.id, [retazo()])
    await updateJob(id, { materialUse: { at: '2026-12-01', lines: [], offcutIds: [o.id] } })
    await setJobStage(id, 'armado')
    expect((await off()).map((x) => x.id)).toEqual([o.id])
  })
  it('los que se guardaron al cotizar se quedan, sin otro igual', async () => {
    const id = await obra([mueble('buro')]), s = conRestos((await ve(id)).plan.sheets), fondo = s.kind !== 'Tablero'
    const mios = await saveOffcuts(biz.id, restosDe(s).map((r) => ({ ...r, esp: fondo ? 3 : 15, color: 'nogal', kind: fondo ? 'fondo' : 'tablero', from: 'Muebles' })))
    expect(await corta(id, s)).toBeUndefined()
    expect((await off()).map((o) => [o.id, o.color, o.job])).toEqual(mios.map((o) => [o.id, 'nogal', id]))
    // Eran del dueño desde antes: ni quitar la marca ni volverla a poner los mueve.
    await setPieceState(id, nos(s)[0], 0, (await ve(id)).d)
    expect((await off()).map((o) => o.id)).toEqual(mios.map((o) => o.id))
    await corta(id, s)
    expect((await off()).map((o) => o.id)).toEqual(mios.map((o) => o.id))
  })
  it('los de la lista de cortes ligada a la obra tampoco se repiten, ni guardándolos después', async () => {
    const id = await obra([mueble('buro')]), s = conRestos((await ve(id)).plan.sheets), kind = s.kind === 'Tablero' ? 'tablero' as const : 'fondo' as const
    const ds = restosDe(s).map((r): OffcutDraft => ({ ...r, esp: 16, color: 'Melamina', kind, from: 'Lista de cortes' }))
    const mios = await saveOffcuts(biz.id, ds)
    await apuntaRetazos(id, biz.id, mios.map((o) => o.id))
    await corta(id, s)
    expect((await off()).map((o) => o.id)).toEqual(mios.map((o) => o.id))
    expect(sinGuardados(ds, (await ve(id)).j.job, (o) => o.kind)).toEqual([])
    expect(sinGuardados([...ds, ds[0]], (await ve(id)).j.job, (o) => o.kind)).toHaveLength(1)
  })
  it('nunca se queda con los de otra obra que se llama igual, ni con los de otro color', async () => {
    const id = await obra([mueble('buro')]), s = conRestos((await ve(id)).plan.sheets), n = restosDe(s).length
    const como = (color: string) => restosDe(s).map((r): OffcutDraft => ({ ...r, esp: 15, color, kind: 'tablero', from: 'Muebles' }))
    const blancos = await saveOffcuts(biz.id, como('Blanco'))
    await corta(id, s)
    expect(await off()).toHaveLength(n * 2)
    await setPieceState(id, nos(s)[0], 0, (await ve(id)).d)
    expect((await off()).map((o) => o.id)).toEqual(blancos.map((o) => o.id))
    // Mismo nombre, mismo color: los guardó la tarjeta de la otra obra.
    const otra = await obra([mueble('buro')]), suyos = await saveOffcuts(biz.id, como('Nogal'))
    await updateJob(id, { materialUse: { at: '2026-12-01', lines: [], offcutIds: suyos.map((o) => o.id) } })
    await corta(otra, s)
    expect(await off()).toHaveLength(n * 3)
    await setPieceState(otra, nos(s)[0], 0, (await ve(otra)).d)
    expect((await off()).map((o) => o.id)).toEqual([...blancos, ...suyos].map((o) => o.id))
  })
  it('«Guardar retazos» otra vez en la lista de cortes no borra ni repite los que la obra ya hizo suyos', async () => {
    const id = await obra([mueble('buro')]), s = conRestos((await ve(id)).plan.sheets)
    const ds = restosDe(s).map((r): OffcutDraft => ({ ...r, esp: 15, color: 'Nogal', kind: s.kind === 'Tablero' ? 'tablero' : 'fondo', from: 'Lista' })), extra: OffcutDraft = { ...ds[0], l: 777, a: 333 }
    const a = await guardaDeLista(biz.id, id, [...ds, extra])
    await corta(id, s)
    expect((await off()).filter((o) => o.job === id && o.hoja)).toHaveLength(ds.length)
    const b = await guardaDeLista(biz.id, id, [...ds, extra], a.ids)
    expect(b.nuevos).toHaveLength(1)
    expect(medidas(await off())).toEqual(medidas([...ds, extra]))
    expect((await ve(id)).j.job.yaRetazos).toEqual([expect.objectContaining({ id: b.nuevos[0].id })])
    // Y una tercera, aunque la lista ya no esté ligada a la obra.
    await guardaDeLista(biz.id, undefined, [...ds, extra], b.ids)
    expect(medidas(await off())).toEqual(medidas([...ds, extra]))
  })
  it('deshacer la tarjeta no quita los que ya estaban guardados a mano', async () => {
    const id = await conTarjeta(), p = planMaterialUse(await fresh(), (await ve(id)).j.quote!)!
    const mios = await saveOffcuts(biz.id, p.offcuts.map(({ de: _d, ...o }) => ({ ...o, color: 'Cedro' })))
    await applyMaterialUse(biz.id, id, [], p.offcuts.map((o) => ({ ...o, color: 'Cedro' })))
    expect((await off()).map((o) => o.id)).toEqual(mios.map((o) => o.id))
    await undoMaterialUse(biz.id, id)
    expect((await off()).map((o) => o.id)).toEqual(mios.map((o) => o.id))
    await setJobStage(id, 'armado')
    expect((await off()).map((o) => o.id)).toEqual(mios.map((o) => o.id))
  })
  it('deshacer la tarjeta regresa los que se habían desmarcado', async () => {
    const id = await conTarjeta(), p = planMaterialUse(await fresh(), (await ve(id)).j.quote!)!, todos = p.offcuts.length
    await applyMaterialUse(biz.id, id, [], [], p.offcuts)
    await undoMaterialUse(biz.id, id)
    expect(planMaterialUse(await fresh(), (await ve(id)).j.quote!)!.offcuts).toHaveLength(todos)
    await applyMaterialUse(biz.id, id, [], p.offcuts.slice(1), p.offcuts.slice(0, 1))
    await undoMaterialUse(biz.id, id)
    await setJobStage(id, 'armado')
    expect(await off()).toHaveLength(todos)
  })
  it('deshacer la tarjeta con las hojas ya cortadas: se ofrecen otra vez y, si no, entran en el siguiente cambio', async () => {
    const id = await conTarjeta(), p = planMaterialUse(await fresh(), (await ve(id)).j.quote!)!, todos = p.offcuts.length
    await applyMaterialUse(biz.id, id, [], p.offcuts)
    for (const s of (await ve(id)).plan.sheets) await corta(id, s)
    expect(await off()).toHaveLength(todos)
    await undoMaterialUse(biz.id, id)
    expect(await off()).toEqual([])
    expect(planMaterialUse(await fresh(), (await ve(id)).j.quote!)!.offcuts).toHaveLength(todos)
    expect(await setJobStage(id, 'armado')).toMatchObject({ guardados: todos })
    await setJobStage(id, 'instalado')
    expect(await off()).toHaveLength(todos)
  })
  it('lo mismo con una tarjeta de antes del cambio, sin regresar el que ya se usó', async () => {
    const id = await conTarjeta(), p = planMaterialUse(await fresh(), (await ve(id)).j.quote!)!, todos = p.offcuts.length
    const vieja = await saveOffcuts(biz.id, p.offcuts.map(({ de: _d, ...o }) => ({ ...o, color: 'Cedro' })))
    await updateJob(id, { materialUse: { at: '2026-12-01', lines: [], offcutIds: vieja.map((o) => o.id) } })
    await removeOffcut(biz.id, vieja[0].id)
    for (const s of (await ve(id)).plan.sheets) await corta(id, s)
    expect((await off()).map((o) => o.id)).toEqual(vieja.slice(1).map((o) => o.id))
    await undoMaterialUse(biz.id, id)
    expect(await off()).toEqual([])
    expect(planMaterialUse(await fresh(), (await ve(id)).j.quote!)!.offcuts).toHaveLength(todos - 1)
    await setJobStage(id, 'armado')
    expect(await off()).toHaveLength(todos - 1)
  })
  it('«Deshacer» del aviso solo quita los que ese aviso dijo', async () => {
    const id = await obra([mueble('buro')]), s = conRestos((await ve(id)).plan.sheets), [r0, ...mas] = restosDe(s)
    expect(mas.length).toBeGreaterThan(0)
    const [mio] = await saveOffcuts(biz.id, [{ ...r0, esp: 15, color: 'Nogal', kind: 'tablero', from: 'Muebles' }])
    const r = (await corta(id, s))!
    expect(r.guardados).toBe(mas.length)
    expect(await deshacerSobrantes(id, r.hojas, r.nuevos)).toBe(mas.length)
    expect((await off()).map((o) => o.id)).toEqual([mio.id])
  })
  it('corregir las piezas no guarda dos veces la hoja que sigue cortada', async () => {
    const id = await obra([mueble('buro')]), s = conRestos((await ve(id)).plan.sheets)
    await corta(id, s)
    const got = await off(), { d } = await ve(id)
    await saveJobPieces(id, [...d.pieces, { ...d.pieces[0], n: 'Repisa extra', q: 1, mat: { t: 'madera', esp: 18 } }], d)
    expect(await off()).toEqual(got)
  })
})

describe('dos teléfonos', () => {
  it('los dos cortan la misma hoja: salen los mismos retazos, con el mismo id', async () => {
    const id = await obra([mueble('buro')]), a = await ve(id), s = conRestos(a.plan.sheets)
    const q0 = (await db.quote.get(id))!, b0 = await fresh()
    await corta(id, s)
    const uno = (await off()).map((o) => o.id)
    await db.quote.put(q0); await db.business.put(b0) // el otro teléfono, que no sabía
    await corta(id, s)
    expect((await off()).map((o) => o.id)).toEqual(uno)
    // La obra del otro ganó, pero la retacera ya los traía: no se repiten.
    await db.quote.put(q0)
    await corta(id, s)
    expect((await off()).map((o) => o.id)).toEqual(uno)
  })
  it('si la obra regresa a una copia de antes, volver a cortar sí guarda; lo usado no regresa', async () => {
    const id = await obra([mueble('buro')]), s = conRestos((await ve(id)).plan.sheets), q0 = (await db.quote.get(id))!, n = restosDe(s).length
    for (let i = 0; i < 2; i++) {
      await corta(id, s)
      expect(await off()).toHaveLength(n)
      await setPieceState(id, nos(s)[0], 0, (await ve(id)).d)
      await db.quote.put(q0)
    }
    await corta(id, s)
    await removeOffcut(biz.id, (await off())[0].id)
    await db.quote.put(q0)
    await corta(id, s)
    expect(await off()).toHaveLength(n - 1)
  })
  it('la copia atrasada de otro teléfono tampoco borra los anotados a mano; los de antes del cambio sí mandan', () => {
    const o = (id: string, x: Partial<Offcut>): Offcut => ({ id, l: 600, a: 400, esp: 15, color: 'Nogal', kind: 'tablero', at: '', ...x })
    expect(juntaRetacera({ offcuts: [], offcutsSueltos: ['z'] }, { offcuts: [o('a', { junta: true }), o('b', {}), o('c', { job: 'x' })], offcutsSueltos: ['y'] })).toMatchObject({ offcuts: [{ id: 'a' }, { id: 'c' }], offcutsSueltos: ['z', 'y'] })
  })
  it('un empleado sin permiso de inventario puede cortar y se guardan igual', async () => {
    const id = await obra([mueble('buro')]), s = conRestos((await ve(id)).plan.sheets)
    expect(can({ id: 'e', name: 'Beto', role: 'seller', permissions: [] } as never, 'inventory')).toBe(false)
    await corta(id, s)
    expect((await off()).length).toBeGreaterThan(0)
  })
})

describe('usar los que sirven', () => {
  const sirven = async (id: string) => { const { j, b } = await ve(id); return retazosQueSirven(b, j, await retazosApartados(biz.id, id)) }
  const guarda = async (...os: Partial<OffcutDraft>[]): Promise<Offcut[]> => saveOffcuts(biz.id, os.map(retazo))
  it('solo los del mismo grosor y color en los que cae alguna pieza', async () => {
    const id = await obra([mueble('buro')])
    const [bueno] = await guarda({ l: 1200, a: 600 }, { l: 1200, a: 600, color: 'Blanco' }, { l: 1200, a: 600, color: 'Sin color' }, { l: 1200, a: 600, esp: 18 }, { l: 200, a: 150 })
    const r = await sirven(id)
    expect(r.picks.map((p) => p.id)).toEqual([bueno.id])
    expect(r.piezas).toBeGreaterThan(0)
    expect(await usarRetazos(id, biz.id, r.picks)).toBe(1)
    expect((await ve(id)).plan.sheets.find((s) => s.offcut)!.steps).toHaveLength(r.piezas)
    expect((await sirven(id)).picks).toEqual([])
    expect(await usarRetazos(id, biz.id, r.picks)).toBe(0) // dos toques
  })
  it('reconoce el color de los que vienen de la lista de cortes', async () => {
    const id = await obra([mueble('buro')])
    const [o] = await guarda({ l: 1200, a: 600, color: 'Melamina Nogal' })
    expect((await sirven(id)).picks.map((p) => p.id)).toEqual([o.id])
    expect(['Melamina blanca', 'Hoja de melamina 15 mm Nogal Tzalam', 'melamina', 'Blanco', 'MDF 15 mm', 'Fondo 3 mm', 'Sin color'].map(colorLimpio)).toEqual(['Blanca', 'Nogal Tzalam', '', 'Blanco', 'MDF', '', ''])
  })
  it('sin color conocido en la obra no escoge ninguno', async () => {
    const id = await obra([mueble('buro')], '')
    await guarda({ l: 1200, a: 600 })
    expect((await sirven(id)).picks.filter((p) => p.kind === 'tablero')).toEqual([])
  })
  it('no toma el que otra obra abierta ya escogió', async () => {
    const id = await obra([mueble('buro')]), otra = await obra([mueble('buro')], 'Nogal', 'Otra')
    await guarda({ l: 1200, a: 600, from: 'Suelto' })
    const r = await sirven(id)
    await usarRetazos(otra, biz.id, r.picks)
    expect((await sirven(id)).picks).toEqual([])
    expect(await usarRetazos(id, biz.id, r.picks)).toBe(0)
  })
  it('con veta, el que no la trae dicha espera a que se pregunte', async () => {
    const id = await obra([mueble('buro', { veta: true })])
    const [o] = await guarda({ l: 1200, a: 600 })
    expect((await sirven(id)).picks).toEqual([])
    await setOffcutVeta(biz.id, o.id, true)
    expect((await sirven(id)).picks.map((p) => p.id)).toEqual([o.id])
  })
  it('una obra empezada no mueve sus hojas, y pasada de corte no se ofrece', async () => {
    const id = await obra([mueble('comoda')]), a = await ve(id), s = a.plan.sheets.filter((x) => x.kind === 'Tablero')
    expect(s.length).toBeGreaterThan(1)
    await corta(id, s[0])
    await guarda({ l: 1200, a: 600 })
    const r = await sirven(id)
    expect(r.picks).toHaveLength(1)
    await usarRetazos(id, biz.id, r.picks)
    expect((await ve(id)).plan.sheets.find((x) => claveHoja(x) === claveHoja(s[0]))!.steps).toEqual(s[0].steps)
    await setJobStage(id, 'armado')
    expect((await sirven(id)).picks).toEqual([])
  })
})

it('cada sobrante igual tiene su propia clave', () => {
  expect(clavesDe([{ l: 600, a: 400 }, { l: 600, a: 400 }, { l: 500, a: 300 }]).map((r) => r.k)).toEqual(['600x400.0', '600x400.1', '500x300.0'])
})

describe('los que guardó el botón de antes, al cotizar, se conocen por su nombre', () => {
  const NOMBRE = 'Buró / mesa de noche', CON_MEDIDAS = `${NOMBRE} en MDF 45×50×40 cm (×2)`
  const ids = (xs: Offcut[]) => xs.map((o) => o.id).sort()
  /** Como los dejaba: sin obra y con el nombre del mueble. */
  const viejos = async (id: string, from: string, color = 'Nogal') => saveOffcuts(biz.id, (await ve(id)).plan.sheets.flatMap((s) => restosDe(s).map((r): OffcutDraft => ({ ...r, esp: s.kind === 'Tablero' ? 15 : 3, color, kind: s.kind === 'Tablero' ? 'tablero' : 'fondo', from }))))

  it('aunque traiga las medidas; con otras medidas en los dos, no', () => {
    for (const x of [NOMBRE, CON_MEDIDAS, `${NOMBRE} 45×50×40 cm`, `${NOMBRE} de 45.5 × 50 × 40 cm (2 módulos: 20 + 25 cm)`, `${NOMBRE} (asistente) 450×500 mm`]) expect(mismoNombre(x, NOMBRE), x).toBe(true)
    expect(mismoNombre(`${NOMBRE} 45×50×40 cm`, `${NOMBRE} 60×50×40 cm`)).toBe(false)
    expect(mismoNombre('', '')).toBe(false)
    expect(mismoNombre('Mesa 2', 'Mesa')).toBe(false)
  })
  it('no se repiten, aunque una cotización que no es obra se llame igual', async () => {
    const id = await obra([mueble('buro')], 'Nogal', NOMBRE), mios = await viejos(id, CON_MEDIDAS)
    const beto = await createContact(biz.id, 'customer', { name: 'Beto' })
    await repeatQuote(id, beto.id, '2026-12-23')
    await setJobStage(id, 'armado')
    expect(ids(await off())).toEqual(ids(mios))
    expect((await off()).every((o) => o.job === id && !!o.hoja)).toBe(true)
  })
  it('si otra obra, o unos retazos que ya son de otra, se llaman igual, no se adivina', async () => {
    const id = await obra([mueble('buro')], 'Nogal', NOMBRE), otra = await obra([mueble('buro')], 'Nogal', `${NOMBRE} 45×50×40 cm`), mios = await viejos(id, NOMBRE)
    await setJobStage(otra, 'armado')
    expect(await off()).toHaveLength(mios.length * 2)
    expect((await off()).filter((o) => mios.some((m) => m.id === o.id)).every((o) => !o.job)).toBe(true)
    await removeJob(otra)
    await setJobStage(id, 'armado')
    expect(await off()).toHaveLength(mios.length * 3)
  })
  it('los de otro color no son', async () => {
    const id = await obra([mueble('buro')], 'Nogal', NOMBRE), s = (await ve(id)).plan.sheets.find((x) => x.kind === 'Tablero' && restosDe(x).length)!
    const mios = await viejos(id, CON_MEDIDAS, 'Blanco')
    await corta(id, s)
    expect(await off()).toHaveLength(mios.length + restosDe(s).length)
  })
})

describe('la obra que se quita y se vuelve a empezar, o que regresa a una copia de antes', () => {
  const ids = (xs: Offcut[]) => xs.map((o) => o.id).sort()
  const sueltos = async (id: string, from = 'Lista') => (await ve(id)).plan.sheets.flatMap((s) => restosDe(s).map((r): OffcutDraft => ({ ...r, esp: s.kind === 'Tablero' ? 15 : 3, color: 'Nogal', kind: s.kind === 'Tablero' ? 'tablero' : 'fondo', from })))
  const otraVez = async (id: string) => { await removeJob(id); await startJob(id) }

  it('no repite los que guardó sola, también tras quitar y poner la marca', async () => {
    const id = await obra([mueble('buro'), mueble('comoda')]), s = conRestos((await ve(id)).plan.sheets)
    await corta(id, s); await setPieceState(id, nos(s)[0], 0, (await ve(id)).d)
    await setJobStage(id, 'armado')
    const una = ids(await off())
    await otraVez(id)
    await setJobStage(id, 'armado')
    expect(ids(await off())).toEqual(una)
    // Y los sigue reconociendo: al regresar a corte salen.
    await setJobStage(id, 'corte')
    expect(await off()).toEqual([])
  })
  it('ni los guardados a mano que ya había hecho suyos', async () => {
    const id = await obra([mueble('buro')]), mios = await saveOffcuts(biz.id, await sueltos(id, 'Muebles')), q0 = (await db.quote.get(id))!
    await setJobStage(id, 'armado')
    expect(ids(await off())).toEqual(ids(mios))
    await otraVez(id); await setJobStage(id, 'armado')
    expect(ids(await off())).toEqual(ids(mios))
    await db.quote.put(q0); await setJobStage(id, 'armado')
    expect(ids(await off())).toEqual(ids(mios))
    await setJobStage(id, 'corte')
    expect(ids(await off())).toEqual(ids(mios)) // los de a mano no se quitan solos
  })
  it('ni los de su lista de cortes, guardados antes o después de cortar', async () => {
    const id = await obra([mueble('buro')]), ds = (await sueltos(id)).map((d) => ({ ...d, esp: d.kind === 'fondo' ? 3 : 16 })), a = await guardaDeLista(biz.id, id, ds)
    await otraVez(id); await setJobStage(id, 'armado')
    expect(ids(await off())).toEqual(ids(a.nuevos))
    await otraVez(id)
    expect((await guardaDeLista(biz.id, id, ds)).nuevos).toEqual([])
    expect((await guardaDeLista(biz.id, id, ds, a.ids)).nuevos).toEqual([])
    expect(ids(await off())).toEqual(ids(a.nuevos))
  })
  it('la tarjeta de material tampoco los ofrece otra vez', async () => {
    const q = await saveQuoterQuote(await fresh(), { type: 'tv', q: 1, km: 0, suave: true, pint: false, cub: false, xmat: 0, xhrs: 0, med: DEFAULT_SPECS.tv }, { customer: 'Ana', description: '', delivery: '2 semanas', iva: false, ivaRate: 16, phone: '' })
    await startJob(q.id); await setJobStage(q.id, 'armado')
    expect((await off()).length).toBeGreaterThan(0)
    await otraVez(q.id)
    expect(planMaterialUse(await fresh(), (await ve(q.id)).j.quote!)!.offcuts).toEqual([])
  })
  it('si la hoja salió con otra medida, cambia los suyos: queda un solo juego', async () => {
    const id = await obra([mueble('buro')]), s = conRestos((await ve(id)).plan.sheets)
    await corta(id, s)
    const b = await fresh(), [x, ...mas] = listOffcuts(b)
    await db.business.update(biz.id, { offcuts: [{ ...x, l: x.l + 10 }, ...mas] })
    await otraVez(id); await corta(id, s)
    expect(medidas(await off())).toEqual(medidas(restosDe(s)))
  })
  it('el retazo que se cortó y regresó no se toma por sobrante de la obra', async () => {
    const id = await obra([mueble('buro')]), [o] = await saveOffcuts(biz.id, [retazo({ l: 1800, a: 900 })])
    await updateJob(id, { useOffcuts: [{ id: o.id, l: o.l, a: o.a, kind: 'tablero', color: o.color }] })
    const s = (await ve(id)).plan.sheets.find((x) => x.offcut)!
    await corta(id, s); await setPieceState(id, nos(s)[0], 0, (await ve(id)).d)
    expect(await off()).toEqual([expect.objectContaining({ l: 1800, a: 900, junta: true })])
    expect((await off())[0].job).toBeUndefined()
  })
  it('otro teléfono con la retacera atrasada aprende de qué obra y hoja es cada uno', () => {
    const o = (x: Partial<Offcut>): Offcut => ({ id: 'a', l: 600, a: 400, esp: 15, color: 'Nogal', kind: 'tablero', at: '', ...x })
    expect(juntaRetacera({ offcuts: [o({ veta: true, l: 400, a: 600 })] }, { offcuts: [o({ job: 'x', hoja: 't||h1' })] })).toMatchObject({ cambia: true, offcuts: [{ l: 400, a: 600, veta: true, job: 'x', hoja: 't||h1' }] })
  })
  it('la lista que se liga a otra obra ya no le quita sus sobrantes a la primera', async () => {
    const uno = await obra([mueble('buro')]), dos = await obra([mueble('buro')], 'Nogal', 'Otra'), ds = await sueltos(uno), a = await guardaDeLista(biz.id, uno, ds)
    await guardaDeLista(biz.id, dos, ds, a.ids)
    await setJobStage(uno, 'armado'); await setJobStage(dos, 'armado')
    expect(await off()).toHaveLength(ds.length * 2)
  })
  it('a una obra nunca se le ofrecen los suyos; a otra sí', async () => {
    const id = await obra([mueble('comoda'), mueble('buro')]), otra = await obra([mueble('buro')], 'Nogal', 'Otra'), hs = (await ve(id)).plan.sheets.filter((x) => x.kind === 'Tablero')
    await corta(id, hs[hs.length - 1])
    const { j, b } = await ve(id), suyos = ids(await off())
    expect(retazosQueSirven(b, j, new Set()).picks.length).toBeGreaterThan(0) // sí caben
    expect(retazosQueSirven(b, j, await retazosApartados(biz.id, id)).picks).toEqual([])
    expect(await usarRetazos(id, biz.id, retazosQueSirven(b, j, new Set()).picks)).toBe(0)
    expect([...(await retazosPropios(biz.id, id))].sort()).toEqual(suyos)
    expect([...(await retazosPropios(biz.id, otra))]).toEqual([])
    await otraVez(id)
    expect([...(await retazosPropios(biz.id, id))].sort()).toEqual(suyos)
    // Los de su lista de cortes, aunque no se haya cortado nada.
    const c = await guardaDeLista(biz.id, otra, [retazo({ from: 'Lista' })])
    expect([...(await retazosPropios(biz.id, otra))]).toEqual(c.ids)
  })
})

/** Una cotización guardada desde el Cotizador, ya en obra. */
const EXTRAS = { customer: 'Ana', description: '', delivery: '2 semanas', iva: false, ivaRate: 16, phone: '' }
const linea = (key: string) => ({ id: key, name: templateOf(key).name, detail: '', q: 1, u: 'pza', priceCents: 300000, costCents: 100000, form: forma(mueble(key)) }) as unknown as QLine
async function delCotizador(f: QuoterForm, lines: QLine[] = []) {
  const q = await saveQuoterQuote(await fresh(), f, { ...EXTRAS, lines })
  await startJob(q.id)
  return (await db.quote.get(q.id))!
}
const sobrantesDe = async (id: string, from: string) => (await ve(id)).plan.sheets.flatMap((s) => restosDe(s).map((r): OffcutDraft => ({ ...r, esp: s.kind === 'Tablero' ? 15 : 3, color: s.kind === 'Tablero' ? '' : 'Blanco', kind: s.kind === 'Tablero' ? 'tablero' : 'fondo', from })))
const idsDe = (xs: { id: string }[]) => xs.map((o) => o.id).sort()

describe('el botón de antes no usaba el título de la cotización', () => {
  const cocina = (a: number, b: number): BaseState => ({ ...mueble('cocina'), kitchen: { ...structuredClone(DEFAULT_KITCHEN), forma: 'L', paredes: { ...DEFAULT_KITCHEN.paredes, A: a, B: b } } as KitchenState })
  it('la cocina se reconoce por su forma y medidas, no se le ofrece y no se repite, aunque haya otra «Cocina completa»', async () => {
    const st = cocina(3000, 2400), q = await delCotizador(forma(st)), from = baseTitle(st)
    expect([q.title, from]).toEqual(['Cocina completa', 'Cocina en L 300 + 240 cm'])
    const otra = await delCotizador(forma(cocina(2000, 1800)))
    const mios = await saveOffcuts(biz.id, await sobrantesDe(q.id, from))
    expect(mios.length).toBeGreaterThan(0)
    expect([...(await retazosPropios(biz.id, q.id))].sort()).toEqual(idsDe(mios))
    expect([...(await retazosPropios(biz.id, otra.id))]).toEqual([])
    expect(await porSobrar(q)).toEqual([])
    await setJobStage(q.id, 'armado')
    expect(idsDe(await off())).toEqual(idsDe(mios))
  }, 30000)
  it('con otra cocina de las mismas medidas no se adivina', async () => {
    const st = cocina(3000, 2400), q = await delCotizador(forma(st)), otra = await delCotizador(forma(st))
    await saveOffcuts(biz.id, await sobrantesDe(q.id, baseTitle(st)))
    for (const x of [q, otra]) expect([...(await retazosPropios(biz.id, x.id))]).toEqual([])
  }, 30000)
  it.each([1, 2])('varios muebles: «y %i más»', async (n) => {
    const b = mueble('buro'), q = await delCotizador(forma(b), [linea('comoda'), linea('mesa_centro')].slice(0, n)), from = `${baseTitle(b)} y ${n} más`
    expect(mismoNombre(from, q.title)).toBe(false)
    const mios = await saveOffcuts(biz.id, await sobrantesDe(q.id, from))
    await setJobStage(q.id, 'armado')
    expect(idsDe(await off())).toEqual(idsDe(mios))
  })
  it('el de por medidas, con el nombre de su despiece', async () => {
    const q = await delCotizador({ ...DEFAULT_FORM, type: 'tv', med: DEFAULT_SPECS.tv } as QuoterForm)
    const mios = await saveOffcuts(biz.id, await sobrantesDe(q.id, projectTitle([q.quoter!.cut!.spec])))
    await setJobStage(q.id, 'armado')
    expect(idsDe(await off())).toEqual(idsDe(mios))
  })
})

describe('lo que falta por sobrar, en el detalle de la cotización', () => {
  const tv = () => delCotizador({ ...DEFAULT_FORM, type: 'tv', med: DEFAULT_SPECS.tv } as QuoterForm)
  const hoy = async (id: string) => porSobrar((await db.quote.get(id))!)
  it('dice justo lo que entra, baja al cortar y acaba en nada, aunque la cotización no traiga su acomodo', async () => {
    const q = await tv(), { sheetPlan: _s, ...quoter } = q.quoter!
    await db.quote.update(q.id, { quoter })
    const dice = (await hoy(q.id))!, hojas = (await ve(q.id)).plan.sheets
    expect(dice.length).toBeGreaterThan(0)
    expect(await off()).toEqual([]) // solo lo dice
    for (const s of hojas) {
      const antes = (await hoy(q.id))!.length, r = await corta(q.id, s)
      expect((await hoy(q.id))!.length).toBe(antes - (r?.guardados ?? 0))
    }
    expect(medidas(await off())).toEqual(medidas(dice))
    expect(await hoy(q.id)).toEqual([])
  })
  it('una obra que ya se cortó antes de este cambio no promete nada; la que no es obra, no aplica', async () => {
    const q = await tv()
    await mutateJob(q.id, (j) => ({ ...j, stage: 'instalado' }))
    expect(await hoy(q.id)).toEqual([])
    await mutateJob(q.id, (j) => ({ ...j, stage: 'corte' }))
    expect((await hoy(q.id))!.length).toBeGreaterThan(0)
    const s = conRestos((await ve(q.id)).plan.sheets), todos = (await hoy(q.id))!.length
    await mutateJob(q.id, (j) => ({ ...j, pieceState: Object.fromEntries(nos(s).map((n) => [String(n), 1])) }))
    expect(await hoy(q.id)).toHaveLength(todos - restosDe(s).length)
    await removeJob(q.id)
    expect(await hoy(q.id)).toBeNull()
  })
})

it('si la obra regresa a una copia en que estaba cortada, quitar y poner la marca guarda otra vez lo que nadie usó', async () => {
  const id = await obra([mueble('buro'), mueble('comoda')]), s = conRestos((await ve(id)).plan.sheets)
  await corta(id, s)
  const copia = (await db.quote.get(id))!, n = (await off()).length
  await setPieceState(id, nos(s)[0], 0, (await ve(id)).d)
  await db.quote.put(copia)
  await setPieceState(id, nos(s)[0], 0, (await ve(id)).d)
  await corta(id, s)
  expect(medidas(await off())).toEqual(medidas(restosDe(s)))
  // El que sí se usó no regresa.
  await removeOffcut(biz.id, (await off())[0].id)
  await db.quote.put(copia)
  await setPieceState(id, nos(s)[0], 0, (await ve(id)).d); await corta(id, s)
  expect(await off()).toHaveLength(n - 1)
})

describe('el guardado a mano que ya se usó no regresa al empezar la obra otra vez', () => {
  const otraVez = async (id: string) => { await removeJob(id); await startJob(id); await setJobStage(id, 'armado') }
  it.each(['después de cortar', 'antes de cortar'])('usado %s', async (cuando) => {
    const id = await obra([mueble('buro')]), a = await guardaDeLista(biz.id, id, await sobrantesDe(id, 'Lista')), usa = () => removeOffcut(biz.id, a.ids[0])
    if (cuando === 'antes de cortar') await usa()
    await setJobStage(id, 'armado')
    if (cuando !== 'antes de cortar') await usa()
    for (let i = 0; i < 2; i++) { await otraVez(id); expect(idsDe(await off())).toEqual(a.ids.slice(1).sort()) }
  })
  it('también el del botón de antes; y volver a guardar la lista no cuenta como usarlos', async () => {
    const id = await obra([mueble('buro')]), [x, ...mas] = await saveOffcuts(biz.id, await sobrantesDe(id, 'Muebles'))
    await setJobStage(id, 'armado'); await removeOffcut(biz.id, x.id); await otraVez(id)
    expect(idsDe(await off())).toEqual(idsDe(mas))
    const dos = await obra([mueble('buro')], 'Nogal', 'Otra'), ds = await sobrantesDe(dos, 'Lista'), a = await guardaDeLista(biz.id, dos, ds), b = await guardaDeLista(biz.id, dos, ds, a.ids)
    for (const i of b.ids) await db.business.where('id').equals(biz.id).modify((z) => { z.offcuts = z.offcuts!.filter((o) => o.id !== i) }) // se pierden sin anotarse
    await setJobStage(dos, 'corte'); await otraVez(dos)
    expect((await off()).filter((o) => o.job === dos)).toHaveLength(ds.length)
  })
})
