// Quinta vuelta: armado palomeado y proyectos sin marcas al actualizar, casa guardada, «abierto» de una parte,
// lo que vio el cliente en línea, la tira de un mueble que ya no está y el buscador con palabras de pedir.
import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness, getCurrentBusiness } from './business'
import { nuevo } from './carpentry'
import { DEFAULT_SPECS } from './cutlist'
import { db } from './db'
import { resolverFicha, type FichaDato } from './ficha'
import { abrirCasa, casaDeHoy, houseTotal, newHouseLine, saveHouseQuote, viajeCents } from './house'
import type { QuoteInbox } from './quoteInbox'
import { getQuote, getQuoteItems, updateQuote } from './quotes'
import { abrirGuardada, calcQuote, DEFAULT_CONFIG, DEFAULT_FORM, DEFAULT_TYPES as types, projectExtras, quoterSettings, savedPrice, saveQuoterQuote, type QLine, type QuoterConfig, type QuoterForm, type SaveExtras } from './quoter'
import { mueblesQueCotizar } from './search'
import type { Business, HouseLine, Quote } from './types'
import { shopData } from './workshop'
import { contestar, entrar, mudarPantalla, tiraDeAhora } from '../ui/quoterDraft'

const DUENO: QuoterConfig = { ...DEFAULT_CONFIG, m2Precio: 700, hoja: 500, fondo: 172.73, sueldo: 20000, gastos: 3000, dias: 24, hDia: 10, corr: 50, jal: 12, bisN: 17, bisS: 32, cubML: 950, rielML: 500, tuboML: 150, margen: 30, m2Min: 200, tcD: 5, tcG: 18 }
const CAROS: QuoterConfig = { ...DUENO, hoja: 640, corr: 70, bisS: 40, sueldo: 26000, m2Precio: 850, km: DUENO.km * 2, closetMl: 7500, cocinaMl: 8000 }
let biz: Business
const costos = async (cfg: QuoterConfig) => { await db.business.update(biz.id, { quoter: { cfg } as Business['quoter'] }); biz = (await getCurrentBusiness())! }
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  await createBusiness({ name: 'Taller' })
  biz = (await getCurrentBusiness())!
  await costos(DUENO)
})
const flat: QuoterForm = { ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, cub: false }
const ve = async (q: Quote) => (await getQuoteItems(q.id)).map((i) => [i.name, i.quantity, i.unitPriceCents, i.discountValue ?? 0])

describe('actualizar un proyecto con costos subidos no mueve sus muebles del taller', () => {
  const x: SaveExtras = { customer: 'Nora', description: '', delivery: '2 semanas', iva: false, ivaRate: 16, phone: '' }
  it.each([['pasos de armado palomeados', true, true], ['pasos, de las de antes', true, false], ['sin marcas', false, true], ['sin marcas, de las de antes', false, false]])('%s', async (_, pasos, nueva) => {
    const tv = nueva ? { tv: 3 as const } : {}, f: QuoterForm = { ...flat, type: 'cocina_inf', cub: true, med: { ...DEFAULT_SPECS.bajo, largo: 100 } }
    let q = await saveQuoterQuote(biz, nueva ? nuevo(f) : f, { ...x, cutPrefs: { grosor: 15, girar: true, more: [{ ...DEFAULT_SPECS.alacena, ...tv }, { ...DEFAULT_SPECS.alacena, largo: 60, ...tv }] } })
    await db.quote.update(q.id, { job: { stage: 'assembly', startedAt: q.createdAt, ...(pasos && { assemblyDone: [0, 1, 2, 3] }) } as unknown as Quote['job'] })
    q = (await getQuote(q.id))!
    const piezas = () => shopData(q, biz, q.job, q.title).pieces.map((p) => [p.n, p.l, p.a, p.q, p.e])
    const antes = await ve(q), total = q.totalCents, p0 = piezas()
    await costos(CAROS)
    for (let i = 0; i < 2; i++) {
      const g = abrirGuardada(biz, q, await getQuoteItems(q.id)), s = q.quoter!, was = savedPrice(biz, q, g.lines, g.more)
      expect(g.lines).toEqual([])
      await saveQuoterQuote(biz, s as QuoterForm, { ...x, quoteId: q.id, lines: g.lines, sumMore: s.sumMore, cutPrefs: { grosor: s.cut!.spec.grosor, girar: s.cut!.girar, more: g.more }, heldCents: was!.mainCents })
      q = (await getQuote(q.id))!
      expect(await ve(q)).toEqual(antes)
      expect(q.totalCents).toBe(total)
      expect(piezas()).toEqual(p0)
      expect(q.job!.assemblyDone).toEqual(pasos ? [0, 1, 2, 3] : undefined)
    }
  })
})

it('si los costos cambian con la cotización ya abierta, los renglones tampoco se reparten de otra forma', async () => {
  const x: SaveExtras = { customer: 'Nora', description: '', delivery: '', iva: false, ivaRate: 16, phone: '' }
  const q = await saveQuoterQuote(biz, nuevo({ ...flat, type: 'cocina_inf', cub: true, med: DEFAULT_SPECS.bajo }), { ...x, cutPrefs: { grosor: 15, girar: true, more: [{ ...DEFAULT_SPECS.alacena, tv: 3 }] } }), antes = await ve(q)
  const g = abrirGuardada(biz, q, await getQuoteItems(q.id)), s = q.quoter!, total = savedPrice(biz, q, g.lines, g.more)!.cents
  await costos(CAROS)
  const { cfg, mats, over } = quoterSettings(biz), otros = projectExtras(cfg, types, s as QuoterForm, g.more, mats, over).reduce((a, e) => a + e.result.priceCents, 0)
  await saveQuoterQuote(biz, s as QuoterForm, { ...x, quoteId: q.id, cutPrefs: { grosor: 15, girar: true, more: g.more }, heldCents: total - otros })
  expect(await ve(q)).toEqual(antes)
})

describe('casa guardada', () => {
  const l = (type: string, name: string, ancho: number, more: Partial<HouseLine> = {}): HouseLine => ({ ...newHouseLine(type, name), ancho, ...more })
  const casa = () => [l('cocina_sup', 'Alacenas', 2), l('closet', 'Closet', 2, { alto: 2.4, note: 'blanco' }), l('puerta', 'Puerta', 0.9, { qty: 3 }), l('otro', 'Baño', 0.8, { manualCents: 333333 }), l('closet', 'Closet', 1.8, { on: false })]
  const base = { customer: 'Ana', phone: '', iva: false, ivaRate: 16 }
  /** Abrirla y «Actualizar» como la pantalla. */
  const otraVez = async (q0: Quote, cambia: (ls: HouseLine[]) => HouseLine[] = (x) => x, km?: number) => {
    const q = (await getQuote(q0.id))!, g = abrirCasa(q, await getQuoteItems(q.id))
    await saveHouseQuote(biz, { ...base, iva: q.taxRate > 0, lines: cambia(g.lines), km: km ?? g.km, viaje: g.viaje, casas: q.houseInfo?.casas, descPct: q.houseInfo?.descPct, quoteId: q.id })
    return (await getQuote(q.id))!
  }
  it.each([['una casa', {}], ['varias, con descuento', { casas: 5, descPct: 7 }], ['varias, sin descuento', { casas: 3, descPct: 0 }], ['con IVA', { iva: true }]])('%s: actualizar sin tocar nada deja todo igual, con los mismos costos o con otros', async (_, more) => {
    const q = await saveHouseQuote(biz, { ...base, lines: casa(), km: 10, ...more }), antes = await ve(q)
    expect(q.houseInfo!.km).toBe(10)
    expect(antes.at(-1)![0]).toBe('Traslado e instalación (10 km)')
    for (const cfg of [DUENO, CAROS, CAROS]) {
      await costos(cfg)
      const r = await otraVez(q)
      expect(await ve(r)).toEqual(antes)
      expect([r.totalCents, r.advanceCents]).toEqual([q.totalCents, q.advanceCents])
      expect(r.house!.some((x) => 'cobrado' in x)).toBe(false)
    }
  })
  it('una de antes, sin la distancia guardada, la lee de su renglón', async () => {
    const q = await saveHouseQuote(biz, { ...base, lines: casa(), km: 12.5 }), antes = await ve(q)
    await db.quote.update(q.id, { houseInfo: {} })
    await costos(CAROS)
    expect(abrirCasa((await getQuote(q.id))!, await getQuoteItems(q.id)).km).toBe(12.5)
    expect(await ve(await otraVez(q))).toEqual(antes)
  })
  it('lo cambiado a mano se queda: precio, nombre, descuento, uno quitado y uno agregado', async () => {
    const q = await saveHouseQuote(biz, { ...base, lines: casa(), km: 10 }), it0 = (await getQuoteItems(q.id)).map((i) => ({ name: i.name, unit: i.unit, quantity: i.quantity, unitPriceCents: i.unitPriceCents }))
    const items = [{ ...it0[0], unitPriceCents: 299900 }, { ...it0[1], name: 'Closet de Ana', discount: { type: 'percent' as const, value: 5 } }, it0[3], { name: 'Espejo', unit: 'Pieza', quantity: 2, unitPriceCents: 45050 }, it0[4]]
    const m = await updateQuote(q.id, { title: q.title, contactId: q.contactId, validUntil: q.validUntil, taxRate: 0, advanceCents: 100000, notes: `${q.notes}\nTraer escalera`, items }), antes = (await ve(m)).sort()
    await costos(CAROS)
    for (let i = 0; i < 2; i++) {
      const r = await otraVez(q)
      expect((await ve(r)).sort()).toEqual(antes)
      expect([r.totalCents, r.advanceCents]).toEqual([m.totalCents, 100000])
      expect(r.notes).toContain('Traer escalera')
    }
  })
  it('solo cambia de precio lo que se toca, y «Usar el de hoy» los pone todos', async () => {
    const q = await saveHouseQuote(biz, { ...base, lines: casa(), km: 10 }), antes = await ve(q)
    await costos(CAROS)
    const g = abrirCasa((await getQuote(q.id))!, await getQuoteItems(q.id))
    expect(houseTotal(biz, casaDeHoy(g.lines))).toBe(houseTotal(biz, casa()))
    expect(houseTotal(biz, casaDeHoy(g.lines))).toBeGreaterThan(houseTotal(biz, g.lines))
    expect(viajeCents(biz, 10)).toBe(2 * viajeCents(biz, 10, g.viaje))
    const r = await ve(await otraVez(q, (ls) => ls.map((x) => (x.name === 'Closet' && x.on ? { ...x, ancho: 3 } : x)), 20))
    expect([r[0], r[2], r[3]]).toEqual([antes[0], antes[2], antes[3]])
    expect(r[1][2]).toBe(houseTotal(biz, [l('closet', 'Closet', 3, { alto: 2.4 })]))
    expect(r[4]).toEqual(['Traslado e instalación (20 km)', 1, viajeCents(biz, 20), 0])
  })
})

const dato = (campo: string, valor: number, unidad: FichaDato['unidad'] = 'pieza', dicho = ''): FichaDato => ({ campo, valor, unidad, dicho, origen: 'dicho' })
const pide = (clave: string, detalles: string[] = [], ancho = 2.4) => {
  const r = resolverFicha({ accion: 'nuevo', muebles: [{ clave, cantidad: 1, datos: clave === 'buro' ? [] : [dato('ancho', ancho, 'm')], color: '', material: '', detalles }], cambios: [], falta: [], cliente: {} }, biz, [])
  const it = r.items[0], form = it.kind === 'form' ? it.form : undefined!
  return { r, form, precio: calcQuote(DUENO, types, { ...form, km: 0 }).priceCents / 100, botones: r.preguntas.flatMap((p) => p.botones.map((b) => b.texto)) }
}

describe('«abierto» de una parte o de todo, en clóset y ropero', () => {
  const PARTE = ['abierto de un lado', 'abierto en medio', 'abierto abajo para zapatos', 'la mitad abierto', 'abierto a la mitad', 'con cajonera abierta', 'sin puertas en la zapatera', 'sin puertas de un lado', 'abajo abierto', 'lo de arriba sin puertas', 'abierto del lado derecho', 'abierto por en medio', 'abierto un lado']
  const TODO = ['abierto', 'todo abierto', 'abierto con tubos', 'abierto con nicho para tele', 'abierto de arriba a abajo', 'abierto para la recámara', 'de 2 metros y medio abierto']
  it.each(['cot_closet', 'closet', 'ropero'])('%s', (clave) => {
    for (const d of PARTE) { const x = pide(clave, [d]); expect([x.precio, x.botones], d).toEqual([clave === 'ropero' ? 16800 : 15000, ['Sin puertas']]) }
    for (const d of TODO) {
      const x = pide(clave, [d])
      expect(x.precio, d).toBeLessThan(clave === 'ropero' ? 12000 : 11000)
      expect(x.botones, d).toEqual(['Con puertas'])
      const c = contestar({ modo: 'puesto', origen: 'asistente', lugares: ['*'], antes: {}, preguntas: x.r.preguntas }, 0, x.r.preguntas[0].botones[0].cambios, {}, x.form, false, biz)!
      expect(calcQuote(DUENO, types, { ...c.form!, km: 0 }).priceCents, d).toBe(clave === 'ropero' ? 1680000 : 1500000)
    }
    expect(pide(clave, ['sin puertas']).botones).toEqual([])
  })
  it('el corredizo «abierto» sigue con sus hojas: no dice que va sin puertas', () => { expect(pide('closet_corredizo', ['abierto']).botones).not.toContain('Con puertas') })
})

describe('la tira habla solo de lo que hay', () => {
  const VIO = { lo: 1330000, hi: 1790000 }
  const precioDe = (f: QuoterForm) => { const { cfg, mats, over } = quoterSettings(biz); return calcQuote(cfg, types, f, mats, over).priceCents }
  const llega = (clave: string, detalles: string[] = [], vio = VIO, ancho = 2.4) => {
    const { r, form } = pide(clave, detalles, ancho)
    const x: QuoteInbox = { v: 1, id: 'i', at: new Date().toISOString(), accion: 'auto', origen: 'pedido', items: r.items, entendi: r.entendi, preguntas: r.preguntas, avisos: [...r.avisos, { mueble: 0, nivel: 'info', texto: 'Escribió: urge' }], vioEnLinea: vio }
    return { ...entrar(x, { draft: {}, form: { ...flat }, todo: [], vacio: true, solo: false }, biz, []), form }
  }
  const linea = (t: ReturnType<typeof tiraDeAhora>) => t.avisos?.find((a) => /en línea/i.test(a.texto))
  const responde = (e: ReturnType<typeof llega>, boton: string) => { const i = e.tira.preguntas!.findIndex((p) => p.botones.some((b) => b.texto === boton)); return contestar(e.tira, i, e.tira.preguntas![i].botones.find((b) => b.texto === boton)!.cambios, e.draft, e.form, false, biz)! }
  it('lo que vio en línea se compara con el precio de ahora', () => {
    const e = llega('cot_closet'), dice = (t = e.tira, f = e.form) => linea(tiraDeAhora(t, [], precioDe(f), 'MXN'))!
    expect(dice()).toMatchObject({ nivel: 'info', texto: expect.stringContaining('15,050') })
    const sin = responde(e, 'Sin puertas')
    expect(dice(sin.tira, sin.form)).toMatchObject({ nivel: 'revisar', texto: expect.stringContaining('10,500') })
    const chico = { ...e.form, med: { ...e.form.med!, largo: 180 } }
    expect(dice(e.tira, chico).texto).toContain(new Intl.NumberFormat('es-MX').format(precioDe(chico) / 100))
    const ab = llega('cot_closet', ['abierto por favor']), con = responde(ab, 'Con puertas')
    expect(linea(tiraDeAhora(con.tira, [], precioDe(con.form!), 'MXN'))!.texto).toContain('15,050')
    const co = llega('cocina', [], { lo: 1800000, hi: 2400000 }, 3), ele = responde(co, 'En L')
    expect(linea(tiraDeAhora(co.tira, [], precioDe(co.form), 'MXN'))!.nivel).toBe('info')
    expect(precioDe(ele.form!)).toBeGreaterThan(2400000)
    expect(linea(tiraDeAhora(ele.tira, [], precioDe(ele.form!), 'MXN'))!.nivel).toBe('revisar')
  })
  it('si pasa a la lista lo sigue; si ya no está, no se dice nada de él', () => {
    const e = llega('cot_closet'), enLista = mudarPantalla(e.tira, 'k')
    expect(linea(tiraDeAhora(enLista, [{ id: 'k', priceCents: 1234500 } as QLine], 115000, 'MXN'))!.texto).toContain('12,345')
    for (const t of [tiraDeAhora(mudarPantalla(e.tira), [], 115000, 'MXN'), tiraDeAhora(enLista, [], 115000, 'MXN')]) {
      expect([t.entendi, t.cambio, t.avisos, t.nota]).toEqual([undefined, undefined, undefined, undefined])
      expect(t.antes).toBe(e.tira.antes)
    }
  })
  it('una tira guardada antes, con el texto fijo, sigue abriendo', () => {
    const vieja = { ...llega('cot_closet').tira, vioEnLinea: undefined, avisos: [{ mueble: 0, nivel: 'info' as const, texto: 'En línea el cliente vio de $1 a $2; aquí sale en $3.' }] }
    expect(tiraDeAhora(vieja, [], 1505000, 'MXN').avisos).toEqual(vieja.avisos)
  })
})

it('el buscador entiende lo que se pide con palabras de más, y un cliente no saca muebles', async () => {
  for (const [t, clave] of [['quiero un closet', /cl[oó]s/i], ['cotizar closet', /cl[oó]s/i], ['necesito litera', /litera/i], ['cuánto cuesta un clóset de 2.40', /cl[oó]s/i], ['precio de un buró', /bur/i]] as const) {
    const h = await mueblesQueCotizar(biz, t)
    expect(h.length, t).toBeGreaterThan(0)
    expect(h[0].title, t).toMatch(clave)
  }
  for (const t of ['maria closet', 'juan perez closet', 'quiero', 'cotizar']) expect(await mueblesQueCotizar(biz, t), t).toEqual([])
})
