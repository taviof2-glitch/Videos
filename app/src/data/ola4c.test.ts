// Cuarta vuelta de Cotizaciones: cajones de la alacena, obras con piezas marcadas, «abierto» de una parte, casa, buscador,
// preguntas de la tira (dos clósets iguales, deshacer un paso) y la distancia después de un mueble de precio fijo.
import { beforeEach, describe, expect, it } from 'vitest'
import { calcBase, defaultOpts, defaultValues, templateOf } from './bases'
import { createBusiness, getCurrentBusiness } from './business'
import { nuevo } from './carpentry'
import { DEFAULT_SPECS, type CutSpec } from './cutlist'
import { db } from './db'
import { datosDeNota, resolverFicha, type FichaDato } from './ficha'
import { houseTotal, linePrice } from './house'
import type { QuoteInbox } from './quoteInbox'
import { getQuote, getQuoteItems, updateQuote } from './quotes'
import { abrirGuardada, calcQuote, DEFAULT_CONFIG, DEFAULT_FORM, DEFAULT_TYPES as types, itemKey, kmSiguiente, lineOf, projectExtras, quoterSettings, regresarCobrado, savedPrice, saveQuoterQuote, sinCobrado, type QLine, type QuoterConfig, type QuoterForm, type SaveExtras } from './quoter'
import { mueblesQueCotizar } from './search'
import type { Business, HouseLine, Quote } from './types'
import { contestar, draftDeForm, entrar, juntarConAnterior, mudarPantalla, pasoAtras, preguntasVivas, tocada, type QuoterDraft } from '../ui/quoterDraft'

const DUENO: QuoterConfig = { ...DEFAULT_CONFIG, m2Precio: 700, hoja: 500, fondo: 172.73, sueldo: 20000, gastos: 3000, dias: 24, hDia: 10, corr: 50, jal: 12, bisN: 17, bisS: 32, cubML: 950, rielML: 500, tuboML: 150, margen: 30, m2Min: 200, tcD: 5, tcG: 18 }
let biz: Business
const costos = async (cfg: QuoterConfig) => { await db.business.update(biz.id, { quoter: { cfg } as Business['quoter'] }); biz = (await getCurrentBusiness())! }
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  await createBusiness({ name: 'Taller' })
  biz = (await getCurrentBusiness())!
  await costos(DUENO)
})
const flat: QuoterForm = { ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, cub: false }
const alacena = (med: Partial<CutSpec>, more: Partial<QuoterForm> = {}) => calcQuote(DUENO, types, nuevo({ ...flat, type: 'cocina_sup', med: { ...DEFAULT_SPECS.alacena, ...med }, ...more }))

describe('alacena suelta', () => {
  it('con módulos de cajones sube de precio y nunca se cobra por debajo de su costo', () => {
    for (const largo of [100, 200, 300]) for (const conBajos of [undefined, true as const]) {
      const r = [0, 1, 2].filter((n) => n * 100 <= largo).map((n) => alacena({ largo, cajones: n ? 3 : 0, modCajones: n }, { conBajos }))
      r.forEach((x, i) => { expect(x.priceCents, `${largo} cm, ${i}`).toBeGreaterThan(x.costCents); if (i) expect(x.priceCents, `${largo} cm, ${i}`).toBeGreaterThan(r[i - 1].priceCents) })
    }
    expect(alacena({ largo: 200, cajones: 0, modCajones: 0 }).priceCents).toBe(265000)
  })
  it('el fondo nunca abarata, y sus tres caminos usan el mismo de fábrica', () => {
    expect(DEFAULT_SPECS.alacena.fondo * 10).toBe(defaultValues(templateOf('alacena')).fondo)
    for (const largo of [100, 200]) { let a = 0; for (let fondo = 25; fondo <= 45; fondo++) { const p = alacena({ largo, fondo }).priceCents; expect(p, `${largo}×${fondo}`).toBeGreaterThanOrEqual(a); a = p } }
  })
})

describe('obra con piezas marcadas: «Actualizar» sin tocar nada no reparte los precios de otra forma', () => {
  const x: SaveExtras = { customer: 'Nora', description: '', delivery: '2 semanas', iva: false, ivaRate: 16, phone: '' }
  const proyecto = (viejo = false) => {
    const f: QuoterForm = { ...flat, type: 'cocina_inf', cub: true, med: DEFAULT_SPECS.bajo }, tv = viejo ? {} : { tv: 3 as const }
    return saveQuoterQuote(biz, viejo ? f : nuevo(f), { ...x, cutPrefs: { grosor: 15, girar: true, more: [{ ...DEFAULT_SPECS.alacena, ...tv }, { ...DEFAULT_SPECS.alacena, largo: 60, ...tv }] } })
  }
  const marcada = async (q: Quote) => { await db.quote.update(q.id, { job: { stage: 'cutting', startedAt: q.createdAt, pieceState: { '0-1': 'cut' } } as unknown as Quote['job'] }); return (await getQuote(q.id))! }
  const ve = async (q: Quote) => (await getQuoteItems(q.id)).map((i) => [i.name, i.quantity * i.unitPriceCents])
  const otraVez = async (q: Quote) => {
    const g = abrirGuardada(biz, q, await getQuoteItems(q.id)), s = q.quoter!, was = g.sinPantalla ? undefined : savedPrice(biz, q, g.lines, g.more)
    return saveQuoterQuote(biz, s as QuoterForm, { ...x, quoteId: q.id, lines: g.lines, soloLineas: g.sinPantalla, sumMore: s.sumMore, ...(s.cut && { cutPrefs: { grosor: s.cut.spec.grosor, girar: s.cut.girar, more: g.more } }), heldCents: was?.mainCents })
  }
  const mas = { m2Precio: 800, hoja: 600 }
  const casos: [string, boolean, Partial<QuoterConfig>, boolean?, string?][] = [['precio a mano', true, {}], ['otros costos', false, mas], ['las dos cosas', true, mas], ['una de antes, a mano', true, {}, true], ['una de antes, otros costos', false, mas, true], ['otro nombre', true, mas, false, 'Alacena del refri']]
  it.each(casos)('%s', async (_, mano, cfg, viejo, nombre) => {
    let q = await proyecto(viejo)
    if (mano) { const items = (await getQuoteItems(q.id)).map((i, k) => ({ name: k === 1 && nombre ? nombre : i.name, unit: i.unit, quantity: i.quantity, unitPriceCents: k === 1 ? 99900 : i.unitPriceCents })); q = await updateQuote(q.id, { title: q.title, contactId: q.contactId, validUntil: q.validUntil, taxRate: q.taxRate, advanceCents: 0, notes: q.notes, items }) }
    q = await marcada(q)
    const antes = await ve(q), total = q.totalCents, muebles = q.quoter!.cut!.more!.map((s) => s.largo)
    await costos({ ...DUENO, ...cfg })
    for (let i = 0; i < 2; i++) {
      q = await otraVez(q)
      expect(await ve(q)).toEqual(antes)
      expect(q.totalCents).toBe(total)
      // Los muebles no cambian de lugar: las marcas del taller van por número.
      expect(q.quoter!.cut!.more!.map((s) => s.largo)).toEqual(muebles)
    }
  })
  it('lo cobrado se respeta solo mientras el mueble siga igual, y sobrevive al despiece', async () => {
    const q0 = await proyecto()
    await costos({ ...DUENO, m2Precio: 1100 })
    const q = await marcada(q0), g = abrirGuardada(biz, q, await getQuoteItems(q.id)), s = q.quoter as unknown as QuoterForm, { cfg, mats } = quoterSettings(biz)
    const p = (more: CutSpec[]) => projectExtras(cfg, types, s, more, mats).map((e) => e.result.priceCents)
    const cobrado = p(g.more!), hoy = p(sinCobrado(g.more!))
    expect(cobrado).toEqual((await ve(q)).slice(1).map(([, c]) => c))
    expect(hoy[0]).not.toBe(cobrado[0])
    expect(p([{ ...g.more![0], largo: 140 }])).toEqual(p(sinCobrado([{ ...g.more![0], largo: 140 }])))
    expect(p(regresarCobrado(sinCobrado(g.more!), g.more, s))).toEqual(cobrado)
  })
})

const dato = (campo: string, valor: number, unidad: FichaDato['unidad'] = 'pieza', dicho = ''): FichaDato => ({ campo, valor, unidad, dicho, origen: 'dicho' })
const pide = (detalles: string[], datos: FichaDato[] = [], clave = 'cot_closet') => {
  const r = resolverFicha({ accion: 'nuevo', muebles: [{ clave, cantidad: 1, datos: [dato('ancho', 2.4, 'm'), ...datos], color: '', material: '', detalles }], cambios: [], falta: [], cliente: { km: 0 } }, biz, [])
  const it = r.items[0], form = it.kind === 'form' ? it.form : undefined!
  return { r, med: form.med!, form, botones: r.preguntas.flatMap((p) => p.botones), precio: calcQuote(DUENO, types, form).priceCents / 100 }
}

describe('«abierto» en el clóset', () => {
  it('una parte abierta no le quita las puertas', () => {
    for (const d of [['con puertas', 'nicho abierto en medio'], ['un módulo abierto para tele'], ['con espacio abierto para maletas'], ['con puertas y nicho abierto'], ['nicho sin puertas en medio'], ['una repisa abierta']]) {
      const { med, precio } = pide(d)
      expect([med.puertas, precio], d.join(' / ')).toEqual([5, 15000])
    }
    expect(pide([], [dato('puertas', 0, 'pieza', 'nicho abierto en medio')]).med.puertas).toBe(5)
  })
  it('el clóset abierto sí, y ofrece «Con puertas»', () => {
    for (const d of ['abierto', 'clóset abierto', 'lo quiero abierto', 'closet abierto con un nicho para tele']) {
      const { med, botones, form } = pide([d])
      expect(med.puertas, d).toBe(0)
      expect(botones.map((b) => b.texto), d).toEqual(['Con puertas'])
      expect(contestar({ modo: 'puesto', origen: 'asistente', lugares: ['*'], antes: {}, preguntas: pide([d]).r.preguntas }, 0, botones[0].cambios, {}, form, false, biz)!.form!.med!.puertas).toBe(5)
    }
    expect(pide(['sin puertas']).med.puertas).toBe(0)
    expect(pide(['sin puertas']).botones).toEqual([])
    expect(pide(['con puertas']).botones).toEqual([])
  })
  it('el ropero dice «puertas», no «puertas abatibles»', () => {
    expect(pide([], [dato('puertas', 1)], 'ropero').r.entendi).toMatch(/1 puerta(?! abatible|s)/)
    expect(pide(['sin puertas'], [], 'ropero').r.entendi).toMatch(/sin puertas(?! abatibles)/)
  })
  it('la nota del pedido en línea se lee igual', () => {
    expect(pide([], datosDeNota('lo quiero abierto, sin puertas')).precio).toBe(10450)
    expect(pide([], datosDeNota('Con 2 puertas por favor')).med.puertas).toBe(2)
    expect(pide([], datosDeNota('con dos puertas y sin cajones')).med).toMatchObject({ puertas: 2, cajones: 0 })
    expect(datosDeNota('es para el cuarto de 2.40, urge')).toEqual([])
    expect(datosDeNota('con un nicho abierto para la tele')).toEqual([])
  })
})

it('el buscador entiende «corredizo», «sin cajones» y ofrece aunque sobre una palabra', async () => {
  const f = async (t: string) => { const hits = await mueblesQueCotizar(biz, t); expect(hits.length, t).toBeGreaterThan(0); const it = hits[0].entrada!.items[0]; return { hits, form: it.kind === 'form' ? it.form : undefined! } }
  for (const t of ['closet corredizo', 'closet corredizo de 2.40', 'clóset corrediza']) expect((await f(t)).form.base?.key, t).toBe('closet_corredizo')
  expect((await f('closet de 2.40 sin cajones')).form.med).toMatchObject({ largo: 240, cajones: 0, puertas: 4 })
  expect((await f('closet de 2.40 con puertas y nicho abierto')).form.med).toMatchObject({ largo: 240, puertas: 5 })
  expect(await mueblesQueCotizar(biz, 'juan perez closet')).toEqual([])
})

describe('casa', () => {
  const l = (type: string, ancho: number, more: Partial<HouseLine> = {}): HouseLine => ({ id: `${type}${ancho}${more.place ?? ''}`, on: true, type, name: '', place: 'Cocina', ancho, alto: 0.7, qty: 1, note: '', tv: 3, ...more }) as HouseLine
  it('la alacena sola vale lo que en el Cotizador; con muebles bajos en su lugar, su precio de cocina', () => {
    const solo = (m: number) => calcQuote(DUENO, types, nuevo({ ...flat, type: 'cocina_sup', q: m })).priceCents
    for (const m of [1, 2, 3]) expect(linePrice(biz, l('cocina_sup', m)).cents, `${m} m`).toBe(solo(m))
    expect([1, 2, 3].map((m) => linePrice(biz, l('cocina_sup', m)).cents)).toEqual([145000, 265000, 380000])
    expect(linePrice(biz, l('cocina_sup', 1, { qty: 3 })).cents).toBe(3 * 145000)
    const bajo = l('cocina_inf', 3), alac = l('cocina_sup', 3)
    expect(linePrice(biz, alac, [bajo, alac]).cents).toBe(435000)
    expect(houseTotal(biz, [bajo, alac])).toBe(2025000)
    expect(houseTotal(biz, [{ ...bajo, on: false }, alac])).toBe(380000)
    expect(linePrice(biz, alac, [l('cocina_inf', 3, { place: 'Depa 2' }), alac]).cents).toBe(380000)
  })
})

describe('las preguntas de la tira', () => {
  const dos = () => {
    const r = resolverFicha({ accion: 'nuevo', muebles: [1, 2].map(() => ({ clave: 'cot_closet', cantidad: 1, datos: [dato('ancho', 2.4, 'm')], color: '', material: '', detalles: [] })), cambios: [], falta: [], cliente: { km: 0 } }, biz, [])
    const x: QuoteInbox = { v: 1, id: 'i', at: new Date().toISOString(), accion: 'auto', origen: 'asistente', items: r.items, preguntas: r.preguntas }
    const e = entrar(x, { draft: {}, form: { ...flat }, todo: [], vacio: true, solo: false }, biz, [])
    const it = r.items[0]
    return { ...e, form: it.kind === 'form' ? it.form : undefined! }
  }
  const lineas = (d: QuoterDraft) => d.lines as QLine[]
  const quita = (t: ReturnType<typeof dos>['tira'], i: number) => t.preguntas![i].botones[0].cambios
  it('con dos clósets iguales, cada respuesta cambia el suyo y se dice cuál es', () => {
    const { draft, tira, form } = dos()
    expect(itemKey({ ...form, km: 0 })).toBe(itemKey(lineas(draft)[0].form))
    const v = preguntasVivas(tira, lineas(draft), 'Closet')
    expect(v).toHaveLength(2)
    expect(new Set(v.map((p) => p.de)).size).toBe(2)
    const c = contestar(tira, 1, quita(tira, 1), draft, form, false, biz)!
    expect(c.form).toBeUndefined()
    expect(c.lines![0].form.med!.puertas).toBe(0)
    expect(c.lines![0].id).toBe(lineas(draft)[0].id)
    expect(preguntasVivas(c.tira, c.lines!, 'Closet').map((p) => p.i)).toEqual([0])
    expect(contestar(c.tira, 0, quita(c.tira, 0), { ...draft, lines: c.lines }, form, false, biz)!.form!.med!.puertas).toBe(0)
  })
  it('«Deshacer» después de contestar regresa solo esa respuesta', () => {
    const { draft, tira, form } = dos()
    const ahora: QuoterDraft = { ...draft, customer: 'Luz', phone: '55' }
    const c = contestar(tira, 0, quita(tira, 0), ahora, form, true, biz)!, p = pasoAtras(c.tira)
    expect(p.draft).toBe(ahora)
    expect(p.tira).toBe(tira)
    // Ya se había movido la pantalla: al regresar no revive el «Deshacer» de lo de antes.
    expect(p.movida).toBe(true)
    expect([tocada(c.tira), tocada(tira)]).toEqual([true, false])
    expect(pasoAtras(tira).draft).toBe(tira.antes)
  })
  it('la pregunta se va con su mueble y lo sigue si pasa a la lista', () => {
    const { draft, tira, form } = dos()
    expect(preguntasVivas(tira, [], 'Closet').map((p) => p.i)).toEqual([0])
    expect(contestar(tira, 1, quita(tira, 1), { ...draft, lines: [] }, form, false, biz)).toBeUndefined()
    expect(preguntasVivas(mudarPantalla(tira), lineas(draft), 'Buró').map((p) => p.i)).toEqual([1])
    const { cfg, mats, over } = quoterSettings(biz), linea: QLine = { ...lineOf(cfg, types, { ...form, km: 15 }, mats, over), id: 'nuevo' }
    // «Agregar a la anterior»: el de pantalla pasa a la lista con el mismo id, y su pregunta lo cambia a él.
    const junta = juntarConAnterior({ customer: 'Ana', lines: [] }, [...lineas(draft), linea], biz), t = mudarPantalla(tira, 'nuevo')
    expect(lineas(junta).map((l) => l.id)).toEqual([lineas(draft)[0].id, 'nuevo'])
    expect(contestar(t, 0, quita(t, 0), junta, undefined, false, biz)!.lines!.map((l) => l.form.med!.puertas)).toEqual([5, 0])
  })
})

describe('después de un mueble de precio fijo', () => {
  const de = (key: string): QuoterForm => { const t = templateOf(key), f = nuevo({ ...flat, base: { key, values: defaultValues(t), opts: defaultOpts(DUENO, t) } }), r = calcBase(f.base!, DUENO); return { ...f, xmat: r.material, xhrs: r.hours } }
  it('el siguiente lleva la distancia que se tenía o la normal, no 0', async () => {
    const x: SaveExtras = { customer: 'Nora', description: '', delivery: '', iva: false, ivaRate: 16, phone: '' }
    const con = (await saveQuoterQuote(biz, de('carrito'), { ...x, kmAntes: 40 })).quoter!, sin = (await saveQuoterQuote(biz, de('carrito'), x)).quoter!
    expect(kmSiguiente(con, [])).toBe(40)
    expect(kmSiguiente(sin, [])).toBe(DEFAULT_FORM.km)
    expect(calcQuote(DUENO, types, { ...de('buro'), km: kmSiguiente(sin, [])! }).priceCents).toBeGreaterThan(calcQuote(DUENO, types, de('buro')).priceCents)
    // Uno normal sin flete se queda así, y si otro producto ya lo cobra no se pone dos veces.
    expect(kmSiguiente({ km: 0, base: de('buro').base }, [])).toBeUndefined()
    expect(kmSiguiente({ km: 0, base: de('carrito').base }, [{ form: { ...flat, km: 15 } } as QLine])).toBeUndefined()
    expect(kmSiguiente({ km: 0, kmAntes: 0, base: de('carrito').base }, [])).toBe(0)
    expect(draftDeForm(de('buro')).kmAntes).toBeUndefined()
  })
})
