// El Cotizador de una sola pantalla: lo que ya estaba a medias abre con el mismo precio, y las hojas son las mismas en todas partes.
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { calcBase, conPatas, conTablero, defaultOpts, defaultValues, initialBase, TEMPLATES, type BaseState } from '../../data/bases'
import { createBusiness, getCurrentBusiness } from '../../data/business'
import { sellarBase } from '../../data/carpentry'
import { db } from '../../data/db'
import { DEFAULT_SPECS } from '../../data/cutlist'
import { DEFAULT_DESIGN, DESIGN_KEY } from '../../data/design'
import { restyle, type Style } from '../../data/library'
import { DEFAULT_KITCHEN } from '../../data/kitchen'
import { leerCm } from '../../data/medida'
import { DEFAULT_FORM, guardarAcomodo, lineOf, linesWithKm, quoterSettings, saveQuoterQuote, TABLAS_KEY, calcQuote, type QLine, type QuoterForm } from '../../data/quoter'
import type { QuoteInbox } from '../../data/quoteInbox'
import { getQuote, getQuoteItems } from '../../data/quotes'
import { serviceDefaults, SERVICES, type Part } from '../../data/services'
import type { Business, QuoteJob } from '../../data/types'
import { formDeBase, resolverFicha } from '../../data/ficha'
import { learnPrices, priceHabits } from '../../data/priceLearning'
import { huella3D, resumenMueble } from '../../data/resumenMueble'
import { cutPlan } from '../../data/workshop'
import { acomodoDe, borradorDe, calcular, conElegido, copiaDe, conMueble, conSinPasar, deVuelta, draftDeForm, draftDeGuardada, F0, hojasDe, leerBorrador, lineasDe, mejorAcomodo, planDe, planEnOtroOrden, saveQuoterDraft, conLineaEnPantalla, entrar, id3D, llevarA3D, pendiente3D, quitarDe, sinLinea, tiraDeNueva, type Estado, type QuoterDraft } from '../quoterDraft'
import { medForm, NORMAL } from '../MedFields'
import { conMedida, conEstilo, conSuCalculo, listaDelBuscador, noCabe, otroCalculo, puestasPorApp, todoLoCotizable, usadosEn } from './catalogo'
import { toDesign } from '../../data/toDesign'
import { cuadrado, enDosCuerpos, precioEnDos } from './cuerpos'
import { useCotizador, type Cot } from './useCotizador'

const cajon = new Map<string, string>()
globalThis.localStorage = { getItem: (k: string) => cajon.get(k) ?? null, setItem: (k: string, v: string) => void cajon.set(k, v), removeItem: (k: string) => void cajon.delete(k), clear: () => cajon.clear() } as unknown as Storage

// Los costos del dueño: con ellos se sacaron los precios de abajo en la pantalla de antes.
const DUENO = { km: 3.5, esp: 15, jal: 12, sop: 25, tcD: 5, tcG: 18, tor: 0.6, bisN: 17, bisS: 32, corr: 50, desp: 15, dias: 24, hDia: 10, hoja: 500, pata: 15, push: 45, tapa: 0.4, clavo: 0.15, cubML: 950, deslz: 4, fondo: 172.73, hInst: 1.5, hPint: 0.8, hojaA: 1220, hojaL: 2440, m2Min: 200, rueda: 35, tor17: 0.25, tor30: 0.4, angulo: 1.5, gastos: 3000, hCajon: 0.6, hPieza: 0.15, m2Herr: 20, margen: 30, piston: 180, refile: 0, rielML: 500, sierra: 2, sueldo: 20000, tuboML: 150, hPuerta: 0.3, anticipo: 50, m2Precio: 700, holgCajon: 20, cubPiedra: 2800, cubSolido: 3500 }
let biz: Business
beforeEach(async () => {
  cajon.clear()
  await Promise.all(db.tables.map((t) => t.clear()))
  const b = await createBusiness({ name: 'House Lite' })
  await db.business.update(b.id, { quoter: { ...b.quoter, cfg: { ...quoterSettings(b).cfg, ...DUENO } } })
  biz = (await getCurrentBusiness())!
})
const k = () => quoterSettings(biz)
const mueble = (key: string, tv?: 2 | 3): BaseState => {
  const t = TEMPLATES.find((x) => x.key === key)!, { cfg } = k()
  const b: BaseState = { ...initialBase(cfg), key, values: defaultValues(t), opts: defaultOpts(cfg, t), ...(key === 'cocina' && { kitchen: structuredClone(DEFAULT_KITCHEN) }), ...(key === DESIGN_KEY && { design: structuredClone(DEFAULT_DESIGN), values: { ancho: 1800, alto: 2400, fondo: 600 } }) }
  return tv ? sellarBase(b, tv) : b
}
const f = (x: object) => ({ ...F0, km: '10', ...x })
/** Abre la pantalla con ese borrador guardado en el teléfono. */
function abre(d: QuoterDraft): Cot {
  saveQuoterDraft(biz.id, d)
  let c: Cot | undefined
  const Ver = () => { c = useCotizador(biz); return null }
  renderToString(createElement(MemoryRouter, { initialEntries: ['/cotizador'] }, createElement(Ver)))
  return c!
}
const servicio = () => ({ key: SERVICES[0].key, values: serviceDefaults(SERVICES[0]) })
const partidas = (): Part[] => [{ id: 'a', name: 'Buró a mano', material: 400, hours: 3, base: mueble('buro') }, { id: 'b', name: 'Servicio', material: 100, hours: 2, serv: servicio() }, { id: 'c', name: 'Suelto', material: 900, hours: 1 }]

describe('un borrador de antes abre con el mismo precio (pesos sacados de la pantalla de antes)', () => {
  it.each([['cocina_inf', 7250], ['cocina_sup', 4900], ['closet', 7100], ['tv', 8050], ['barra', 10550], ['puerta', 8350], ['rest', 1400], ['closet_sencillo', 4650], ['barra_recepcion', 20200], ['mesa_picnic', 12550], ['base_nido', 14550], ['tapizado', 4500], ['tarima', 4350], ['tabla_picar', 280], ['tablas_melamina', 350]])('trabajo %s, con la pestaña Bases abierta', (type, pesos) => {
    const c = abre({ tab: 'bases', f: f({ type, q: '2' }) })
    expect([c.tab, c.price]).toEqual(['cotizar', pesos * 100])
  })
  it.each([['buro', undefined, 1450], ['closet', undefined, 7500], ['closet', 2, 7500], ['closet', 3, 7000], ['ropero', undefined, 5600], ['ropero', 3, 7850], ['cocina', undefined, 13100], ['cocina', 3, 28150], [DESIGN_KEY, undefined, 7750], ['carrito', 3, 1650], ['litera', 3, 7500]] as [string, 2 | 3 | undefined, number][])('mueble %s (piezas %s) con $100 y 1 h extra: manda el que se cobraba, no el de Bases', (key, tv, pesos) => {
    const st = mueble(key, tv), r = calcBase(st, k().cfg)
    const c = abre({ tab: 'bases', ...(tv && { tv }), f: f({ type: 'otro', xmat: String(r.material + 100), xhrs: String(r.hours + 1) }), baseSnap: st, base: { ...mueble(key), values: { ...st.values, ancho: 999 } } })
    expect(c.price).toBe(pesos * 100)
    expect(c.form.base?.values).toEqual(st.values)
    // Lo que se le movió en Bases no se tira: se ofrece.
    expect(c.e.sinPasar?.base?.values.ancho).toBe(999)
  })
  it('servicio, partidas pasadas y partidas sin pasar', () => {
    expect(abre({ tab: 'servicios', f: f({ type: 'otro', xmat: '300', xhrs: '5' }), servSnap: servicio(), serv: servicio() }).price).toBe(115000)
    expect(abre({ f: f({ type: 'otro', xmat: '1400', xhrs: '6' }), partsSnap: partidas(), parts: partidas() }).price).toBe(270000)
    const c = abre({ f: f({ type: 'cocina_inf', q: '2' }), parts: partidas() })
    expect(c.price).toBe(725000)
    expect(c.e.sinPasar?.parts).toHaveLength(3)
  })
  it('se vuelve a guardar igual: los campos de siempre siguen ahí', () => {
    const d = { f: f({ type: 'otro' }), baseSnap: mueble('buro'), base: mueble('buro') }
    const otra = borradorDe(leerBorrador(d, k()))
    expect(otra.base).toEqual(d.baseSnap)
    expect(calcular(leerBorrador(otra, k()), k()).price).toBe(calcular(leerBorrador(d, k()), k()).price)
  })
})

describe('lo que se quedó sin pasar', () => {
  const con = (d: QuoterDraft) => { const e = leerBorrador(d, k()), c = calcular(e, k()); return { e, c, x: { ...e, ...conSinPasar(e, c, k(), biz).pon } as Estado } }
  it('el mismo mueble toma los cambios; otro mueble y las partidas entran como productos y el flete no se repite', () => {
    const uno = con({ f: f({ type: 'otro' }), baseSnap: mueble('buro'), base: { ...mueble('buro'), values: { ...mueble('buro').values, ancho: 600 } } })
    expect([uno.x.baseSnap?.values.ancho, uno.x.lines.length, uno.x.sinPasar]).toEqual([600, 0, undefined])
    const dos = con({ f: f({ type: 'cocina_inf', q: '2' }), base: mueble('comoda'), parts: partidas() })
    expect(dos.x.lines).toHaveLength(4)
    expect(dos.x.lines.every((l) => l.form.km === 0)).toBe(true)
    expect(calcular(dos.x, k()).price).toBe(dos.c.price + dos.x.lines.reduce((a, l) => a + l.priceCents, 0))
  })
})

describe('productos', () => {
  const nuevo = () => leerBorrador({ f: f({ type: 'cocina_inf', q: '2' }) }, k())
  it('elegir un mueble del buscador lo deja con precio, sin arrastrar nada del anterior', () => {
    const e = { ...nuevo(), mat: 'MDF' }, x = { ...e, ...conElegido(e, calcular(e, k()), k(), 'base:buro')!.pon } as Estado
    expect([x.baseSnap?.key, x.tv, x.mat, x.f.q]).toEqual(['buro', 4, '', '1'])
    expect(calcular(x, k()).price).toBeGreaterThan(0)
  })
  it('las partidas de Servicios se suman cobrando el flete una sola vez', () => {
    const e = leerBorrador({}, k()), l = lineasDe(e, calcular(e, k()), k(), partidas().map((p) => ({ form: { ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, xmat: p.material, xhrs: p.hours }, nombre: p.name })))
    expect(l.map((x) => x.form.km > 0)).toEqual([true, false, false])
  })
  it('al quitar el producto que llevaba el flete, el flete pasa al que queda', () => {
    const { cfg, types } = k(), linea = (km: number): QLine => lineOf(cfg, types, { ...DEFAULT_FORM, type: 'closet', q: 2, km })
    const e: Estado = { ...nuevo(), f: { ...nuevo().f, km: '0' }, lines: [linea(40), linea(0)] }
    expect(sinLinea(e, calcular(e, k()), k(), 0).f?.km).toBe('40')
    expect(sinLinea(e, calcular(e, k()), k(), 1)).toEqual({ lines: [e.lines[0]] })
    const s: Estado = { ...e, soloKey: calcular(e, k()).soloNow }, c = calcular(s, k())
    expect(c.solo).toBe(true)
    expect(sinLinea(s, c, k(), 0).lines![0].form.km).toBe(40)
  })
  it('lo que regresa de «Editar en 3D» cambia ese mismo mueble; si no se salió de aquí, entra como siempre', () => {
    const e = { ...leerBorrador({ f: f({ type: 'otro' }), baseSnap: mueble('cocina', 3) }, k()), en3D: true }, form = calcular(e, k()).form
    const x: QuoteInbox = { id: 'x', at: '', accion: 'auto', origen: 'cocina3d', items: [{ kind: 'form', form: { ...form, km: 0 } }] } as unknown as QuoteInbox
    expect(deVuelta(x, e, form)).toMatchObject({ accion: 'cambiar', items: [{ form: { km: 10 } }] })
    expect(deVuelta(x, { ...e, en3D: undefined }, form)).toBe(x)
    const foto = { ...x, origen: 'foto' } as QuoteInbox
    expect(deVuelta(foto, e, form)).toBe(foto)
  })
  it('el buscador no repite muebles', () => {
    const l = listaDelBuscador(todoLoCotizable(k().types), [])
    expect(new Set(l.map((i) => i.v)).size).toBe(l.length)
  })
})

describe('las mismas hojas en pantalla, borrador, guardada y obra', () => {
  const cuenta = (p: { board: { sheets: unknown[] }; mdf: { sheets: unknown[] } }) => [p.board.sheets.length, p.mdf.sheets.length]
  it.each([['comoda', false], ['closet', true], ['cocina', false], [DESIGN_KEY, true]] as [string, boolean][])('%s (con otro producto: %s)', async (key, otro) => {
    let e = leerBorrador({ f: f({ type: 'otro' }) }, k())
    e = { ...e, ...conMueble(e, calcular(e, k()), k(), mueble(key), true), ...(otro && { lines: [lineOf(k().cfg, k().types, { ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, xmat: 1, xhrs: 1, base: mueble('buro', 3) })] }) }
    const c = calcular(e, k()), a = acomodoDe(biz, e, c.form, c.solo, 'x'), rapido = hojasDe(a)
    const plan = await mejorAcomodo(a), guarda = planDe(a, plan), pantalla = hojasDe(a, plan)
    expect(pantalla.listo).toBe(true)
    expect(pantalla.board.sheets.length).toBeLessThanOrEqual(rapido.board.sheets.length)
    // Borrador recargado
    const e2 = leerBorrador(JSON.parse(JSON.stringify(borradorDe({ ...e, plan }))) as QuoterDraft, k()), c2 = calcular(e2, k())
    expect(hojasDe(acomodoDe(biz, e2, c2.form, c2.solo, 'x'), e2.plan)).toEqual(pantalla)
    // Guardada, reabierta y en la obra; el total no se mueve
    const q0 = await saveQuoterQuote(biz, c.form, { customer: 'Olga', description: '', delivery: '', iva: false, ivaRate: 16, phone: '', lines: e.lines, propio: e.propio, sheetPlan: guarda })
    const q = (await getQuote(q0.id))!
    expect(q.quoter?.sheetPlan).toEqual(JSON.parse(JSON.stringify(guarda)))
    const e3 = leerBorrador(draftDeGuardada(biz, q, await getQuoteItems(q.id), undefined)!.draft, k()), c3 = calcular(e3, k())
    expect(c3.price).toBe(c.price)
    expect(hojasDe(acomodoDe(biz, e3, c3.form, c3.solo, 'x'), e3.plan)).toEqual(JSON.parse(JSON.stringify(pantalla)))
    const s = cutPlan(q, biz, {} as QuoteJob, 'Mueble').sheets
    expect([s.filter((x) => x.kind === 'Tablero').length, s.filter((x) => x.kind !== 'Tablero').length]).toEqual(cuenta(pantalla))
  }, 60000)
  it('buró en melamina 15 y mesa en madera 18: hojas aparte, iguales en pantalla, borrador, guardada y obra', async () => {
    const m = mueble('mesa_centro', 3), mesa = { ...m, opts: { ...m.opts, tablero: 'madera' as const, esp: 18, veta: true } }
    let e = leerBorrador({ f: f({ type: 'otro' }) }, k())
    e = { ...e, ...conMueble(e, calcular(e, k()), k(), mesa, true), lines: [lineOf(k().cfg, k().types, { ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, xmat: 1, xhrs: 1, base: mueble('buro', 3) })] }
    const c = calcular(e, k()), a = acomodoDe(biz, e, c.form, c.solo, 'x'), plan = await mejorAcomodo(a), v = hojasDe(a, plan)
    expect(v.listo).toBe(true)
    expect(v.tableros.map((t) => [t.nombre, t.veta, t.plan.sheets.length]).sort()).toEqual([['madera 18', true, 1], ['melamina 15', false, 1]])
    expect(v.board.sheets).toHaveLength(2)
    for (const t of v.tableros) expect(t.plan.sheets.every((s) => s.placed.every((p) => t.idx.includes(p.i)))).toBe(true)
    const e2 = leerBorrador(JSON.parse(JSON.stringify(borradorDe({ ...e, plan }))) as QuoterDraft, k()), c2 = calcular(e2, k())
    expect(hojasDe(acomodoDe(biz, e2, c2.form, c2.solo, 'x'), e2.plan)).toEqual(v)
    const q0 = await saveQuoterQuote(biz, c.form, { customer: 'Olga', description: '', delivery: '', iva: false, ivaRate: 16, phone: '', lines: e.lines, propio: e.propio, sheetPlan: planDe(a, plan) })
    const s = cutPlan((await getQuote(q0.id))!, biz, {} as QuoteJob, 'Mueble').sheets.filter((x) => x.kind === 'Tablero')
    expect(s.map((x) => x.mat!.t).sort()).toEqual(['madera', 'melamina'])
  }, 60000)
  it('el acomodo que termina tarde se le pone a la recién guardada, nunca a una que ya es obra', async () => {
    const c = calcular(leerBorrador({ f: f({ type: 'closet', q: '2' }) }, k()), k()), plan = { at: '2026-01-01' }
    const q = await saveQuoterQuote(biz, c.form, { customer: 'Olga', description: '', delivery: '', iva: false, ivaRate: 16, phone: '' })
    await guardarAcomodo(q.id, plan)
    expect((await getQuote(q.id))!.quoter?.sheetPlan).toEqual(plan)
    await db.quote.update(q.id, { job: {} as QuoteJob })
    await guardarAcomodo(q.id, { at: '2027-01-01' })
    expect((await getQuote(q.id))!.quoter?.sheetPlan).toEqual(plan)
  })
})

describe('la descripción dice lo que se cobra', () => {
  const cocina = (cambia: Partial<NonNullable<BaseState['kitchen']>> = {}, opts: Partial<BaseState['opts']> = {}): BaseState => { const b = mueble('cocina', 3); return { ...b, opts: { ...b.opts, ...opts }, kitchen: { ...b.kitchen!, ...cambia } } }
  /** Como queda después de «Pasar al Cotizador». */
  const de3D = (st: BaseState, color = '. Color Nogal') => leerBorrador({ f: f({ type: 'otro', q: '1', km: '0' }), tv: 3, baseSnap: st, desc: resumenMueble(st) + color }, k())
  const mas = (st: BaseState, w: number): BaseState => ({ ...st, kitchen: { ...st.kitchen!, paredes: { ...st.kitchen!.paredes, A: w }, modules: undefined } })
  it('al cambiar una pared cambia la medida y se quedan el color y lo del dueño', () => {
    const e = de3D(cocina({}, { cubierta: true }), '. Color Nogal · entregar en martes'), x = conMueble(e, calcular(e, k()), k(), mas(e.baseSnap!, 4000))
    expect(x.desc).toContain('400 +')
    // Lo guardado antes en milímetros también se reconoce y no queda la medida vieja.
    const viejo = { ...e, desc: `${resumenMueble(e.baseSnap!, true)}. Color Nogal · entregar en martes` }
    expect(conMueble(viejo, calcular(viejo, k()), k(), mas(e.baseSnap!, 4000)).desc).toBe(x.desc)
    expect(x.desc).toBe(`${resumenMueble(mas(e.baseSnap!, 4000))}. Color Nogal · entregar en martes`)
  })
  it('sin cubierta ya no la promete', () => {
    const e = de3D(cocina({}, { cubierta: true })), x = conMueble(e, calcular(e, k()), k(), cocina({}, { cubierta: false }))
    expect(e.desc).toContain('cubierta de postformado')
    expect(x.desc).toBe(`${resumenMueble(cocina({}, { cubierta: false }))}. Color Nogal`)
    expect(x.desc).not.toContain('postformado')
  })
  it('lo que escribió el dueño no se toca', () => {
    const e = { ...de3D(cocina()), desc: 'Como la de su hermana' }
    expect(conMueble(e, calcular(e, k()), k(), mas(e.baseSnap!, 4000)).desc).toBe('Como la de su hermana')
  })
  it('al regresar del diseñador 3D queda una sola medida, la nueva, con su color', () => {
    const antes = mueble(DESIGN_KEY, 3), ahora = { ...antes, values: { ...antes.values, ancho: 3000 } }
    const vuelve = (desc: string) => {
      const e = { ...de3D(antes), desc, en3D: true }, c = calcular(e, k()), nueva = `${resumenMueble(ahora)}. Color Blanco mate`
      const x = deVuelta({ v: 1, id: 'x', at: '', accion: 'auto', origen: 'disenador', items: [{ kind: 'form', form: { ...c.form, base: ahora }, label: '' }], desc: nueva } as QuoteInbox, e, c.form)
      return { nueva, desc: entrar(x, { draft: borradorDe(e), form: c.form, todo: [], vacio: false, solo: false }, biz, []).draft.desc }
    }
    const a = vuelve(`${resumenMueble(antes)}. Color Nogal`), b = vuelve('Lo que yo puse')
    expect(a.desc).toBe(a.nueva)
    expect(b.desc).toBe('Lo que yo puse')
  })
})

describe('quitar y cambiar productos no mueve lo que no se tocó', () => {
  const linea = (km: number): QLine => ({ ...lineOf(k().cfg, k().types, { ...DEFAULT_FORM, type: 'closet', q: 2, km }), id: `c${km}` })
  const conCarrito = () => leerBorrador({ f: f({ type: 'otro', km: '0' }), tv: 3, baseSnap: mueble('carrito', 3) }, k())
  it('el carrito de $1,299 se queda en $1,299 al quitar el producto que llevaba el flete', () => {
    const e = { ...conCarrito(), lines: [linea(40)] }, x = { ...e, ...quitarDe(e, calcular(e, k()), k(), 0).pon }
    expect([calcular(e, k()).r.priceCents, calcular(x, k()).price, x.f.km, x.kmAntes]).toEqual([129900, 129900, '0', '40'])
  })
  it('con solo productos en la lista, el flete se brinca el carrito', () => {
    const c0 = conCarrito(), carrito: QLine = { ...lineOf(k().cfg, k().types, calcular(c0, k()).form), id: 'car' }
    const e0 = { ...c0, lines: [linea(40), carrito, { ...linea(0) }] }, e = { ...e0, soloKey: calcular(e0, k()).soloNow }, r = quitarDe(e, calcular(e, k()), k(), 0)
    expect(r.pon.lines!.map((l) => [l.form.km, l.id])).toEqual([[0, 'car'], [40, 'c0']])
    expect(r.pon.lines![0].priceCents).toBe(129900)
    expect(r.msg).toContain('El flete que llevaba pasó a')
    const s = { ...e, lines: [linea(40), carrito] }, q = quitarDe(s, calcular(s, k()), k(), 0).pon
    expect([q.lines![0].priceCents, q.kmAntes]).toEqual([129900, '40'])
  })
  it('«Cambiar» un producto no ofrece el mueble anterior como si no se hubiera pasado', () => {
    const e = { ...leerBorrador({ f: f({ type: 'otro' }), tv: 3, baseSnap: mueble('buro', 3) }, k()), lines: [linea(0)] }
    const x = leerBorrador(conLineaEnPantalla(e, calcular(e, k()), k(), 0), k())
    expect([x.sinPasar, x.f.type, x.lines.length]).toEqual([undefined, 'closet', 1])
  })
  it('«Editar en 3D» solo pregunta si el diseñador trae algo que no se ha pasado', () => {
    const a = mueble('cocina', 3), b = { ...a, kitchen: { ...a.kitchen!, forma: 'U' as const } }, key = `houselite-cocina3d-${biz.id}`
    let preguntas = 0
    const lleva = () => llevarA3D(biz.id, b, 'a', () => { preguntas++; return false })
    localStorage.setItem(key, JSON.stringify({ state: a, color: 'Blanco', enviado: huella3D(a, 'Blanco') }))
    expect([lleva(), preguntas]).toEqual([true, 0])
    localStorage.setItem(key, JSON.stringify({ state: a, color: 'Blanco' }))
    expect([lleva(), preguntas]).toEqual([false, 1])
  })
  it('al volver a entrar al 3D con el mismo mueble sigue lo que quedó a medias, sin preguntar ni borrarlo', () => {
    const pasa = () => { const r = toDesign(mueble('buro', 3)); if ('no' in r) throw new Error(r.no); return r.base }, key = `houselite-diseno-${biz.id}`
    localStorage.removeItem(key)
    const no = () => { throw new Error('no debe preguntar') }
    expect([llevarA3D(biz.id, pasa(), 'a', no), pendiente3D(biz.id, pasa(), 'a')]).toEqual([true, false])
    const d = JSON.parse(localStorage.getItem(key)!), movido = { ...d, state: { ...d.state, values: { ...d.state.values, ancho: 777 } } }
    localStorage.setItem(key, JSON.stringify(movido))
    expect([pendiente3D(biz.id, pasa(), 'a'), llevarA3D(biz.id, pasa(), 'a', no)]).toEqual([true, true])
    expect(JSON.parse(localStorage.getItem(key)!).state.values.ancho).toBe(777)
    const otro = { ...pasa(), values: { ...pasa().values, alto: 700 } }
    expect([pendiente3D(biz.id, otro, 'a'), llevarA3D(biz.id, otro, 'a', () => false)]).toEqual([false, false])
    // El mismo buró en otra cotización, o en una nueva, no trae lo de esta.
    expect([pendiente3D(biz.id, pasa(), 'b'), pendiente3D(biz.id, pasa(), undefined), llevarA3D(biz.id, pasa(), 'b', () => false)]).toEqual([false, false, false])
    const abierta = leerBorrador({ f: f({ type: 'otro' }), quoteId: 'q1', baseSnap: pasa() }, k())
    expect([id3D(abierta), id3D({ ...abierta, en3D: 'd1' }), id3D(leerBorrador({}, k()))]).toEqual(['q1', 'd1', undefined])
    expect(conMueble({ ...abierta, en3D: 'd1' }, calcular(abierta, k()), k(), pasa(), true)).toHaveProperty('en3D', undefined)
  })
})

describe('una sola pantalla', () => {
  it('una pestaña que ya no existe abre en Cotizar, con lo que se llevaba', () => {
    for (const tab of ['biblioteca', 'servicios', 'despiece', 'bases', 'otra']) {
      const c = abre({ tab, tv: 3, f: f({ type: 'otro' }), baseSnap: mueble('buro', 3) } as QuoterDraft)
      expect([c.tab, c.form.base?.key, c.pristine]).toEqual(['cotizar', 'buro', false])
    }
  })
  it('un servicio se cotiza aquí mismo, con su precio', () => {
    const c = abre({ tab: 'servicios', tv: 3, f: f({ type: 'otro' }), servSnap: servicio() } as QuoterDraft)
    expect(c.form.serv?.key).toBe(SERVICES[0].key)
    expect(c.price).toBeGreaterThan(0)
  })
  it.each([['librero', 'base:librero'], ['tv', 'base:tv'], ['escritorio', 'base:escritorio'], ['barra', 'base:barra']])('%s: asistente, foto y buscador ponen el mismo cálculo, y el otro se ve con su precio', (clave, exacto) => {
    const dos = (usados: Record<string, number>) => {
      const deFicha = (c: string) => { const it = resolverFicha({ accion: 'nuevo', muebles: [{ clave: c, cantidad: 1, datos: [], color: '', material: '', detalles: [] }], cambios: [], falta: [], cliente: {} }, biz, [], usados).items[0]; return it.kind === 'form' ? !!it.form.base : undefined }
      const b = conSuCalculo(exacto, biz, usados)
      return [deFicha(clave), deFicha(`cot_${clave}`), b.form ? !!b.form.base : b.v.startsWith('base:')]
    }
    expect(dos({})).toEqual([true, true, true])
    // Si el dueño ya guardó más con el otro, los tres se van a ese.
    expect(new Set(dos({ [clave]: 9 })).size).toBe(1)
    const c = abre({ tv: 3, f: f({ type: 'otro' }), baseSnap: mueble(clave, 3) })
    const otro = otroCalculo(c.form, biz)
    expect(otro?.exacto).toBe(false)
    expect(otro!.cents).toBeGreaterThan(0)
  })
  it('el otro cálculo dice todo lo que no lleva y nunca sale de otra medida', () => {
    const tv = (x: object) => otroCalculo({ ...DEFAULT_FORM, type: 'tv', tv: 3, med: { ...DEFAULT_SPECS.tv, tv: 3, ...x } } as QuoterForm, biz)
    expect(tv({ cajones: 3 })?.falta.join()).toMatch(/cajones \(3\)/)
    expect(tv({ alto: 180 })).toBeUndefined()
  })
  it('con patas de madera no se ofrece el otro cálculo, que no las lleva', () => {
    const s = mueble('librero', 3), con = (base: BaseState) => otroCalculo(abre({ tv: 3, f: f({ type: 'otro' }), baseSnap: base }).form, biz)
    expect(con(s)).toBeDefined()
    expect(con(conPatas(s, 1800, 200))).toBeUndefined()
  })
  it('sin decir si el alto ya incluye las patas no se guarda; una guardada sin tocar sigue con su precio', () => {
    const s = mueble('tv_piso', 3), sin = { ...s, opts: { ...s.opts, apoyo: 'madera' as const } }, c = abre({ tv: 3, f: f({ type: 'otro' }), baseSnap: sin })
    expect([c.pidePatas, c.miss]).toEqual([true, 'Contesta si el alto ya incluye las patas'])
    for (const base of [s, conPatas(s, 700, 350), mueble('ropero_infantil', 3)]) { const x = abre({ tv: 3, f: f({ type: 'otro' }), baseSnap: base }); expect([x.pidePatas, x.miss]).toEqual([false, undefined]) }
    const e = leerBorrador({ tv: 3, f: f({ type: 'otro' }), baseSnap: sin }, k()), g = calcular({ ...e, quoteId: 'q', held: { key: '*', cents: 500000 } } as Estado, k())
    expect([g.pidePatas, g.miss, g.r.priceCents]).toEqual([false, undefined, 500000])
  })
  it('un costado de 260 no cabe: «Partir en 2» deja piezas que sí caben y cuesta lo mismo', () => {
    for (const key of ['ropero', 'librero']) {
      const st = mueble(key, 3), c = abre({ tv: 3, f: f({ type: 'otro' }), baseSnap: { ...st, values: { ...st.values, alto: 2600 } } })
      const x = noCabe(c.form, biz)!
      expect([x.k, x.mm, x.hasta]).toEqual(['alto', 2600, 2440])
      const dos = enDosCuerpos(c.form, x, biz)!
      expect([noCabe(dos.abajo, biz), dos.arriba && noCabe(dos.arriba, biz)]).toEqual([undefined, undefined])
      const p = precioEnDos(dos, c.shownName, biz)!, d = enPantalla(p)
      expect([d.price, d.my]).toEqual([c.price, undefined])
    }
    expect(noCabe(abre({ tv: 3, f: f({ type: 'otro' }), baseSnap: mueble('buro', 3) }).form, biz)).toBeUndefined()
  })
  const enPantalla = (p: NonNullable<ReturnType<typeof precioEnDos>>, mas: QuoterDraft = {}) => abre({ ...draftDeForm(p.form), lines: p.linea ? [p.linea] : [], ...mas })
  const parte = (st: BaseState, km = '0') => {
    const c = abre({ ...draftDeForm({ ...formDeBase(st, biz, +km), tv: 3 }) }), x = noCabe(c.form, biz)!
    return { c, p: precioEnDos(enDosCuerpos(c.form, x, biz)!, c.shownName, biz)! }
  }
  it('partido en dos, el precio sigue al mueble entero: km y medidas lo mueven igual que antes de partirlo', () => {
    const st = mueble('ropero', 3), alto = { ...st, values: { ...st.values, alto: 2600 } }, { c, p } = parte(alto)
    const entero = (values: Record<string, number>, km: string) => abre(draftDeForm({ ...formDeBase({ ...alto, values: { ...alto.values, ...values } }, biz, +km), tv: 3 })).price
    expect(c.price).toBe(entero({}, '0'))
    expect(enPantalla(p).price).toBe(c.price)
    const d = draftDeForm(p.form), lejos = enPantalla(p, { f: { ...(d.f as object), km: '40' } as never })
    expect(lejos.price).toBe(entero({}, '40'))
    expect(lejos.price).toBeGreaterThan(c.price)
    const b = p.form.base!, ancho = enPantalla(p, { baseSnap: { ...b, values: { ...b.values, ancho: 1800 } } })
    expect(ancho.price).toBe(entero({ ancho: 1800 }, '0'))
    // El de arriba mide lo mismo que el de abajo.
    expect(ancho.lines[0].form.base!.values.ancho).toBe(1800)
    expect(ancho.lines[0].name).toBe(p.linea!.name)
  })
  it('partir no es «Mi precio»: se guarda sin él, no enseña un descuento y al abrirla vale lo mismo', async () => {
    const st = mueble('ropero', 3), { c, p } = parte({ ...st, values: { ...st.values, alto: 2600 } }), d = enPantalla(p)
    const q = await saveQuoterQuote(biz, d.form, { customer: 'Ana', phone: '', description: '', delivery: '', iva: false, ivaRate: 16, lines: d.lines } as never)
    expect([q.quoter!.mine, q.totalCents]).toEqual([undefined, c.price])
    const x = draftDeGuardada(biz, q, await getQuoteItems(q.id))!, y = abre(x.draft)
    expect([y.price, y.form.partido?.menosCents]).toEqual([c.price, p.linea!.priceCents])
  })
  it('también se parte a lo ancho un ropero, y uno por medidas; si no se puede, no se ofrece', () => {
    const st = mueble('ropero', 3), ancho = { ...st, values: { ...st.values, ancho: 2600, puertas: 5 } }, { c, p } = parte(ancho)
    expect([p.linea, p.form.base!.opts.iguales, enPantalla(p).price]).toEqual([undefined, 2, c.price])
    const m = abre({ tv: 3, f: f({ type: 'tv', q: '1' }), byMed: true, med: medForm({ ...DEFAULT_SPECS.tv, largo: 280 }) } as QuoterDraft), g = noCabe(m.form, biz)
    expect(g?.k).toBe('largo')
    const dos = enDosCuerpos(m.form, g!, biz)!, pm = precioEnDos(dos, m.shownName, biz)!
    expect([pm.form.q, enPantalla(pm).price]).toEqual([2, m.price])
    expect(enDosCuerpos(p.form, { k: 'alto', piezas: [], hasta: 2440, mm: 2600 }, biz)).toBeUndefined()
  })
  it('una tabla de 300 × 30 avisa que no cabe, aunque ya esté en la lista; los muebles normales no avisan', () => {
    const tablas = { tablas: [{ n: 'Tabla', largo: 300, ancho: 30, q: 1, e: '----' }] }, c = abre({ tv: 3, f: f({ type: TABLAS_KEY }), tablas } as QuoterDraft)
    expect(c.sinHoja).toEqual(['Tabla (300 × 30 cm)'])
    const l = lineOf(k().cfg, k().types, c.form, k().mats, k().over)
    expect(abre({ tv: 3, f: f({ type: 'otro' }), baseSnap: mueble('buro', 3), lines: [l] }).sinHoja).toEqual(['Tabla (300 × 30 cm)'])
    // El diseño libre trae un fondo de 240 × 180: ese sí hay que partirlo.
    for (const t of TEMPLATES.filter((x) => x.key !== DESIGN_KEY)) { const x = abre({ tv: 3, f: f({ type: 'otro' }), baseSnap: mueble(t.key, 3) }); expect([t.key, x.sinHoja]).toEqual([t.key, []]) }
  })
  it('«Usar ese» se lleva los extras, el tablero, el grosor y la veta, y los precios se comparan con ellos', () => {
    const st = mueble('librero', 3), r = calcBase(st, k().cfg), con = abre({ tv: 3, f: f({ type: 'otro', xmat: String(r.material + 500), xhrs: String(r.hours + 4) }), propio: { mat: r.material, hrs: r.hours }, baseSnap: { ...st, opts: { ...st.opts, esp: 18, veta: true } } })
    const a = otroCalculo(con.form, biz)!, sin = otroCalculo(abre({ tv: 3, f: f({ type: 'otro' }), baseSnap: st }).form, biz)!
    expect(a.cents).toBeGreaterThan(sin.cents)
    expect(a.prefs).toEqual({ grosor: 18, girar: false })
    const v = otroCalculo(a.form, biz, a.prefs)!
    expect([v.form.base!.opts.esp, v.form.base!.opts.veta, Math.round(v.form.xmat - calcBase(v.form.base!, k().cfg).material)]).toEqual([18, true, Math.round(a.form.xmat)])
    const mdf = otroCalculo({ ...con.form, base: { ...st, opts: conTablero(st.opts, 'mdf') } }, biz)!
    expect([mdf.form.mat, mdf.falta]).toEqual(['MDF para pintar', []])
  })
  it('«Cambiar el estilo de todos» respeta el precio puesto a mano, los extras y el nombre', () => {
    const { cfg, types, mats, over } = k(), g = formDeBase(mueble('coc_bajo', 3), biz, 0), l = lineOf(cfg, types, { ...g, xmat: g.xmat + 300 }, mats, over)
    const [x, y] = [conEstilo({ ...l, priceCents: l.priceCents * 2, name: 'El de Ana' }, { gola: true, pushOpen: false } as never, biz), conEstilo(l, { gola: true, pushOpen: false } as never, biz)]
    expect([x.suyo, y.suyo, x.linea.name]).toEqual([true, false, 'El de Ana'])
    expect(Math.abs(x.linea.priceCents - 2 * y.linea.priceCents)).toBeLessThanOrEqual(5000)
    expect(y.linea.form.xmat - formDeBase(y.linea.form.base!, biz, 0).xmat).toBeCloseTo(300)
    expect(conEstilo({ ...l, priceCents: 0 }, { gola: true } as never, biz).linea.priceCents).toBe(0)
  })
  it('«Nueva cotización» con algo a medias lo aparta con su «Deshacer»; sin cambios, no', () => {
    const a = { customer: 'Ana' } as QuoterDraft
    expect(tiraDeNueva(a, undefined)).toMatchObject({ modo: 'nueva', antes: a })
    expect([tiraDeNueva({ clean: true }, undefined), tiraDeNueva({ vacio: true }, undefined)]).toEqual([undefined, undefined])
    expect(tiraDeNueva({ customer: 'Luis' }, tiraDeNueva(a, undefined))?.apartadas).toEqual([a])
  })
  it('600, 60 y 0.60 son el mismo fondo; 240, 2.40 y 2400 el mismo largo; 240 metros se avisan', () => {
    expect(['600', '60', '0.60'].map((t) => leerCm(t, NORMAL.fondo)?.mm)).toEqual([600, 600, 600])
    expect(['240', '2.40', '2400', '3'].map((t) => leerCm(t, NORMAL.corrido)?.mm)).toEqual([2400, 2400, 2400, 3000])
    expect(['30', '300'].map((t) => leerCm(t, NORMAL.tablaAncho)?.mm)).toEqual([300, 300])
    expect(abre({ tv: 3, f: f({ type: 'closet', q: '240' }), byMed: false } as QuoterDraft).r0.warn).toMatch(/240 metros/)
    expect(abre({ tv: 3, f: f({ type: 'closet', q: '2.4' }), byMed: false } as QuoterDraft).r0.warn).toBeUndefined()
  })
  it('las medidas que puso la app se avisan una vez y al revisarlas ya no', () => {
    const st = mueble('librero', 3), todas = puestasPorApp(st, [])
    expect(todas.some((x) => x.k === 'fondo' && /fondo \d+/.test(x.texto))).toBe(true)
    expect(puestasPorApp(st, ['fondo']).some((x) => x.k === 'fondo')).toBe(false)
    expect(puestasPorApp(st, ['*'])).toEqual([])
    expect(usadosEn([])).toEqual({})
  })
})

describe('un mueble partido en dos: los dos cuerpos suman lo del entero, y uno solo se cobra normal', () => {
  const con = (key: string, v: Record<string, number>, o: Partial<BaseState['opts']> = {}): BaseState => { const b = mueble(key, 3); return { ...b, values: { ...b.values, ...v }, opts: { ...b.opts, ...o } } }
  const pone = (st: BaseState, km = 0): QuoterDraft => draftDeForm({ ...formDeBase(st, biz, km), tv: 3 })
  const vale = (st: BaseState, km = 0) => abre(pone(st, km)).price
  /** Lo que se ve después de un cambio, ya con los dos cuerpos de acuerdo. */
  const mueve = (e: Estado, pon: Partial<Estado> = {}) => { const x = cuadrado(e, pon, k(), biz), s = { ...e, ...x.pon }; return { e: s, c: calcular(s, k()), aviso: x.aviso, pon: x.pon } }
  const lee = (d: QuoterDraft) => leerBorrador(d, k())
  const parte = (st: BaseState, km = 0, mas: QuoterDraft = {}) => {
    const c = abre({ ...pone(st, km), ...mas }), p = precioEnDos(enDosCuerpos(c.form, noCabe(c.form, biz)!, biz)!, c.shownName, biz)!
    return { entero: c.price, p, ...mueve(lee({ ...draftDeForm(p.form), lines: p.linea ? [p.linea] : [] })) }
  }
  const alto = { alto: 2600 }, cambia = (e: Estado, v: Record<string, number>, o: Partial<BaseState['opts']> = {}) => { const c = calcular(e, k()), b = e.baseSnap!; return mueve(e, conMueble(e, c, k(), { ...b, values: { ...b.values, ...v }, opts: { ...b.opts, ...o } })) }
  const edita = (e: Estado, i = 0) => mueve(lee(conLineaEnPantalla(e, calcular(e, k()), k(), i)))

  it('quitar el de arriba: el de abajo se cobra como uno puesto desde cero y se avisa; al regresarlo, igual que antes', () => {
    for (const km of [0, 10]) {
      const { e, c, entero } = parte(con('ropero', alto), km), q = mueve(e, quitarDe(e, c, k(), 0).pon)
      expect(c.price).toBe(entero)
      expect([q.c.price, q.c.form.partido, q.e.lines.length]).toEqual([vale(con('ropero', { alto: 2200 }), km), undefined, 0])
      expect(q.aviso).toMatch(/ya no va con su otro cuerpo: se cobra como mueble normal/)
      expect(mueve({ ...q.e, lines: e.lines, partido: e.partido }).c.price).toBe(entero)
    }
  })
  it('quitar el de abajo: el de arriba se cobra normal, esté el de abajo en pantalla o en la lista', () => {
    const { e, c, p } = parte(con('ropero', alto)), { partido: _p, ...caja } = p.linea!.form, normal = abre(draftDeForm(caja)).price
    expect(normal).toBeGreaterThan(p.linea!.priceCents)
    const a = mueve(e, { partido: undefined, soloKey: calcular({ ...e, partido: undefined }, k()).soloNow })
    expect([a.c.solo, a.c.price, a.aviso !== undefined]).toEqual([true, normal, true])
    const x = edita(e), i = x.e.lines.findIndex((l) => l.form.partido?.cuerpo === 'abajo'), b = mueve(x.e, quitarDe(x.e, x.c, k(), i).pon)
    expect([b.c.price, b.c.form.partido, b.e.lines]).toEqual([normal, undefined, []])
    expect(c.price).toBe(x.c.price)
  })
  it('el ropero como viene, de 260 y de 300 de ancho, se parte y dice cuántas puertas lleva', () => {
    for (const [key, ancho] of [['ropero', 2600], ['ropero', 3000], ['gabinete_multiusos', 2600]] as const) {
      const { e, c, entero, p } = parte(con(key, { ancho }))
      expect([key, noCabe(p.form, biz), p.linea, e.baseSnap!.opts.iguales, c.price]).toEqual([key, undefined, undefined, 2, entero])
      const f0 = formDeBase(con(key, { ancho }), biz, 0)
      expect(enDosCuerpos(f0, noCabe(f0, biz)!, biz)!.dice).toContain(`con ${p.form.base!.values.puertas} puertas cada uno`)
      // Quitar una puerta nunca sube el precio; ponerla nunca lo baja.
      const n = p.form.base!.values.puertas, precios = [0, 1, 2, 3, 4].map((d) => cambia(e, { puertas: d }).c.price)
      if (key === 'ropero') expect(precios).toEqual([...precios].sort((a, b) => a - b))
      expect(precios[n]).toBe(entero)
    }
  })
  it('a lo ancho, una mitad sola se cobra como mueble normal y se avisa; tres son un entero y una mitad', () => {
    const { e, c, entero } = parte(con('ropero', { ancho: 2600 })), uno = cambia(e, {}, { iguales: 1 }), tres = cambia(e, {}, { iguales: 3 }), normal = vale({ ...e.baseSnap!, opts: { ...e.baseSnap!.opts, iguales: 1 } })
    expect([uno.c.price, tres.c.price, c.r0.warn]).toEqual([normal, entero + normal, undefined])
    expect(uno.c.r0.warn).toMatch(/falta una mitad/)
  })
  it('editar el de arriba no pone «Mi precio» ni enseña un descuento, aunque se guarde', async () => {
    const { e, entero } = parte(con('ropero', alto)), x = edita(e)
    expect([x.e.mine, x.c.price, x.c.form.partido?.cuerpo]).toEqual([undefined, entero, 'arriba'])
    const qs = []
    for (let i = 0; i < 3; i++) qs.push(await saveQuoterQuote(biz, x.c.form, { customer: 'Ana', phone: '', description: '', delivery: '', iva: false, ivaRate: 16, lines: x.e.lines } as never))
    expect([qs[0].quoter!.mine, qs[0].totalCents]).toEqual([undefined, entero])
    // Ni aunque el dueño le ponga su precio a esa parte.
    const conMio = qs.map((q) => ({ ...q, quoter: { ...q.quoter!, mine: { cents: 100000, sugCents: 130000 } } }))
    for (const l of [qs, conMio]) expect([priceHabits(l), learnPrices(l)]).toEqual([[], []])
    const y = mueve(lee(draftDeGuardada(biz, qs[0], await getQuoteItems(qs[0].id))!.draft))
    expect([y.c.price, y.aviso]).toEqual([entero, undefined])
  })
  it('cambiar cualquiera de los dos los mueve a los dos, y suman el entero con ese cambio', () => {
    const { e } = parte(con('ropero', alto))
    const casos: [Record<string, number>, Partial<BaseState['opts']>][] = [[{ ancho: 1800 }, {}], [{ fondo: 500 }, {}], [{}, { iguales: 2 }], [{}, { frente: 'shaker' }], [{}, conTablero(e.baseSnap!.opts, 'mdf')]]
    for (const [v, o] of casos) {
      const quiere = vale(con('ropero', { ...alto, ...v }, o)), a = cambia(e, v, o), b = cambia(edita(e).e, v, o)
      expect([v, o, a.c.price, b.c.price]).toEqual([v, o, quiere, quiere])
      const caja = a.e.lines[0].form.base!, abajo = b.e.lines[0].form.base!
      for (const [n, x] of Object.entries(v)) expect([caja.values[n], abajo.values[n]]).toEqual([x, x])
      expect([caja.opts.iguales, abajo.opts.iguales, caja.opts.frente, abajo.opts.frente, caja.opts.tablero, abajo.opts.tablero]).toEqual([o.iguales ?? 1, o.iguales ?? 1, a.e.baseSnap!.opts.frente, a.e.baseSnap!.opts.frente, a.e.baseSnap!.opts.tablero, a.e.baseSnap!.opts.tablero])
      // De regreso como estaba, cuesta lo de antes.
      expect(cambia(a.e, e.baseSnap!.values, { frente: undefined, tablero: undefined, ...e.baseSnap!.opts }).c.price).toBe(calcular(e, k()).price)
    }
    // Más alto el de arriba: el entero es más alto. Un cajón arriba lo sube y quitarlo lo regresa.
    const x = edita(e), mas = cambia(x.e, { alto: 600 }), quiere = vale(con('ropero', { alto: 2800 }))
    expect(mas.c.price).toBe(quiere)
    const caj = cambia(x.e, { cajones: 2 })
    expect(caj.c.price).toBeGreaterThan(x.c.price)
    expect(caj.c.r.priceCents).toBeGreaterThan(x.c.r.priceCents)
    expect(cambia(caj.e, { cajones: 0 }).c.price).toBe(x.c.price)
  })
  it('la distancia se cobra una vez, la lleve el de abajo, el de arriba o la lista', () => {
    const { e } = parte(con('ropero', alto)), lejos = vale(con('ropero', alto), 40), x = edita(e)
    expect(mueve(e, { f: { ...e.f, km: '40' } }).c.price).toBe(lejos)
    expect(mueve(x.e, { f: { ...x.e.f, km: '40' } }).c.price).toBe(lejos)
    const { cfg, types, mats, over } = k(), c = calcular(e, k()), abajo = lineOf(cfg, types, c.form, mats, over)
    for (const lines of [[...e.lines, abajo], [abajo, ...e.lines]]) {
      const s = { ...e, lines, partido: undefined }, solo = { ...s, soloKey: calcular(s, k()).soloNow }
      expect(mueve(solo, { lines: linesWithKm(cfg, types, lines, 40, mats, over) }).c.price).toBe(lejos)
    }
  })
  it('partido a 40 km: el cuerpo que se edita enseña esa distancia, y cambiarla mueve el flete en vez de sumar otro', () => {
    const st = con('ropero', alto), { e, entero } = parte(st, 40), x = edita(e), a = x.e.lines.findIndex((l) => l.form.partido?.cuerpo === 'abajo')
    expect([x.c.form.partido?.cuerpo, x.e.f.km, x.e.lines[a].form.km, x.e.mine, x.pon, x.c.price]).toEqual(['arriba', '40', 0, undefined, {}, entero])
    for (const km of [40, 10, 0]) expect([km, mueve(x.e, { f: { ...x.e.f, km: String(km) } }).c.price]).toEqual([km, vale(st, km)])
    // De regreso al de abajo, la distancia se va con él; con 0 ya no hay flete en ninguno.
    const y = edita(x.e, a)
    expect([y.c.form.partido?.cuerpo, y.e.f.km, y.e.lines[0].form.km, y.e.mine, y.c.price]).toEqual(['abajo', '40', 0, undefined, entero])
    expect(edita(mueve(x.e, { f: { ...x.e.f, km: '0' } }).e, a).c.price).toBe(vale(st))
    // Con los dos en la lista también, y un precio puesto a mano no se pierde.
    const { cfg, types, mats, over } = k(), abajo = lineOf(cfg, types, calcular(e, k()).form, mats, over), s = { ...e, lines: [{ ...abajo, priceCents: abajo.priceCents - 20000 }, ...e.lines], partido: undefined }, z = edita({ ...s, soloKey: calcular(s, k()).soloNow }, 1)
    expect([z.e.f.km, z.c.price]).toEqual(['40', entero - 20000])
    // Al pasar a la lista con el flete en el de arriba, cambiar la distancia sigue moviendo ese mismo.
    const t = { ...x.e, lines: [...x.e.lines, lineOf(cfg, types, x.c.form, mats, over)], partido: undefined }, solo = { ...t, soloKey: calcular(t, k()).soloNow }
    for (const km of [10, 0]) expect([km, mueve(solo, { lines: linesWithKm(cfg, types, solo.lines, km, mats, over) }).c.price]).toEqual([km, vale(st, km)])
  })
  it('subir los costos y luego editar un cuerpo de una guardada con flete no mueve el total', async () => {
    const { e, c, entero } = parte(con('ropero', alto), 40), q = await saveQuoterQuote(biz, c.form, { customer: 'Ana', phone: '', description: '', delivery: '', iva: false, ivaRate: 16, lines: e.lines } as never)
    biz = { ...biz, quoter: { ...biz.quoter, cfg: { ...k().cfg, hoja: 900 } } } as Business
    const x = edita(lee(draftDeGuardada(biz, q, await getQuoteItems(q.id))!.draft))
    expect([x.e.f.km, x.c.price]).toEqual(['40', entero])
  })
  it('lo que se le agrega al de arriba lo cobra el de arriba', () => {
    const st = con('ropero', alto), { e } = parte(st), x = edita(e), mas = mueve(x.e, { f: { ...x.e.f, xmat: String(Number(x.e.f.xmat) + 500) } }), a = (s: Estado) => s.lines.find((l) => l.form.partido?.cuerpo === 'abajo')!.priceCents
    expect(a(mas.e)).toBe(a(x.e))
    expect(mas.c.price).toBeGreaterThan(x.c.price)
    expect(mas.c.r.priceCents - x.c.r.priceCents).toBe(mas.c.price - x.c.price)
    const d = pone(st), f0 = d.f as { xmat: string }
    expect(mas.c.price).toBe(abre({ ...d, f: { ...f0, xmat: String(Number(f0.xmat) + 500) } } as QuoterDraft).price)
  })
  it('en todos los muebles: si sale «Partir en 2», parte y cuesta lo mismo; puertas, cabeceras y paneles no llevan otra caja encima', () => {
    const { cfg, types, mats, over } = k(), vale1 = (g: QuoterForm) => calcQuote(cfg, types, g, mats, over).priceCents, mal: string[] = [], encima = new Set<string>()
    for (const t of TEMPLATES) for (const campo of ['ancho', 'alto', 'fondo'].filter((x) => t.fields.some((y) => y.k === x))) for (const mm of [2450, 2600, 3600]) {
      const g = formDeBase(con(t.key, { [campo]: mm }, { iguales: mm === 2600 ? 2 : 1 }), biz, mm === 2600 ? 40 : 0), x = noCabe(g, biz), dos = x && enDosCuerpos(g, x, biz)
      if (!dos) continue
      if (dos.arriba) encima.add(t.key)
      const p = precioEnDos(dos, t.name, biz)
      if (!p || vale1(p.form) + (p.linea?.priceCents ?? 0) !== vale1(g)) mal.push(`${t.key} ${campo} ${mm}`)
    }
    expect(mal).toEqual([])
    expect(['puerta_mueble', 'puertas_closet', 'cabecera', 'panel_tv'].filter((x) => encima.has(x))).toEqual([])
    expect(encima.has('ropero')).toBe(true)
    // Aunque la cabecera lleve repisa (y con eso, fondo).
    const cab = formDeBase(con('cabecera', { alto: 2600, repisa: 1 }), biz, 0)
    expect(enDosCuerpos(cab, noCabe(cab, biz)!, biz)).toBeUndefined()
  }, 60000)
  it('editar el de arriba: el cliente sigue leyendo «Ropero: cuerpo de arriba»', async () => {
    const { e, p } = parte(con('ropero', alto)), x = edita(e), abajo = x.e.lines.find((l) => l.form.partido?.cuerpo === 'abajo')!
    expect(p.linea!.name).toMatch(/: cuerpo de arriba$/)
    expect(x.c.shownName).toBe(p.linea!.name)
    const q = await saveQuoterQuote(biz, x.c.form, { customer: 'Ana', phone: '', description: '', delivery: '', iva: false, ivaRate: 16, lines: x.e.lines } as never)
    const nombres = [q.title, ...(await getQuoteItems(q.id)).map((i) => i.name)].join(' / ')
    expect(nombres).toContain('cuerpo de arriba')
    expect(nombres).not.toMatch(/caja libre|a la medida/i)
    // De regreso a la lista tampoco pierde su nombre.
    expect(edita(x.e, x.e.lines.indexOf(abajo)).e.lines[0].name).toBe(p.linea!.name)
  })
  it('el clóset corredizo y los que traen puertas sin decirlo en sus medidas llevan puertas en la caja de encima', () => {
    for (const key of ['closet_corredizo', 'locker', 'cocinero']) {
      const g = formDeBase(con(key, alto), biz, 0), d = enDosCuerpos(g, noCabe(g, biz)!, biz)!
      expect([key, d.arriba!.base!.values.puertas > 0]).toEqual([key, true])
    }
    // Un librero abierto sigue sin puertas.
    const l = formDeBase(con('librero', { ...alto, puertas: 0 }), biz, 0)
    expect(enDosCuerpos(l, noCabe(l, biz)!, biz)!.arriba!.base!.values.puertas).toBe(0)
  })
  it('cambiar el ancho desde el de arriba y regresarlo deja las mismas puertas y el mismo precio', () => {
    const { e, entero } = parte(con('ropero', alto)), x = edita(e), v0 = x.e.baseSnap!.values, a = cambia(x.e, { ancho: 1800 }), b = cambia(a.e, { ancho: v0.ancho })
    expect(a.e.baseSnap!.values.puertas).toBe(cambia(e, { ancho: 1800 }).e.lines[0].form.base!.values.puertas)
    expect([b.e.baseSnap!.values.puertas, b.e.baseSnap!.values.divisiones, b.c.price]).toEqual([v0.puertas, v0.divisiones, entero])
    // Las que puso la persona se quedan.
    const suya = cambia(x.e, { puertas: v0.puertas + 1 })
    expect(cambia(suya.e, { ancho: 1800 }).e.baseSnap!.values.puertas).toBe(v0.puertas + 1)
  })
  it('lo que la persona le puso al de arriba se queda aunque el ancho se escriba dígito por dígito', () => {
    for (const [ancho, pone, de, dedos] of [[1800, { puertas: 2 }, 1900, [10, 190]], [1200, { divisiones: 0 }, 1250, [10, 120, 125]]] as const) {
      const x = parte(con('ropero', { ...alto, ancho })), arriba = edita(x.e), v0 = arriba.e.baseSnap!.values, [campo, n] = Object.entries(pone)[0]
      expect(v0[campo]).not.toBe(n)
      // Se cambia el de arriba y se regresa al de abajo para escribirle el ancho.
      let e = edita(cambia(arriba.e, pone).e).e
      const otro = Object.keys({ puertas: 0, divisiones: 0 }).find((y) => y !== campo)!
      for (const mm of [...dedos, de]) { e = cambia(e, { ancho: mm }).e; expect([mm, e.lines[0].form.base!.values[campo]]).toEqual([mm, n]) }
      expect(e.lines[0].form.base!.values.ancho).toBe(de)
      // Lo que no tocó sí va con el ancho nuevo.
      expect(e.lines[0].form.base!.values[otro]).toBe(cambia(x.e, { ancho: de }).e.lines[0].form.base!.values[otro])
    }
  })
  it('un clóset corredizo que se pasa de ancho y de alto ofrece el primer paso, y luego partirlo', () => {
    const f0 = formDeBase(con('closet_corredizo', { ancho: 2400, alto: 2600 }), biz, 0), g = noCabe(f0, biz)!
    expect(g).toMatchObject({ k: 'ancho', luego: 'alto' }); expect(g.hasta).toBeGreaterThan(2000)
    const f1 = conMedida(f0, g.k, g.hasta), g1 = noCabe(f1, biz)!
    expect(g1.k).toBe('alto'); expect(enDosCuerpos(f1, g1, biz)).toBeTruthy()
  })
  it('las hojas movidas a mano siguen iguales al editar otro producto', () => {
    const acomodo = (e: Estado) => { const c = calcular(e, k()); return acomodoDe(biz, e, c.form, c.solo, c.type.n) }
    const otro = parte(con('ropero', alto)).e, buro = { ...lee(pone(con('ropero', {}))), lines: [lineOf(k().cfg, k().types, formDeBase(con('buro', {}), biz, 0))] } as Estado
    for (const e of [otro, buro]) {
      const a = acomodo(e), h = hojasDe(a), t = h.tableros[0], ult = t.plan.sheets.length - 1
      // Se voltea el orden de las hojas: ningún acomodo automático lo deja así.
      const mano = { ...t.plan, aMano: true, sheets: t.plan.sheets.map((s, i) => (i === ult ? { ...s, placed: s.placed.map((q) => ({ ...q })).reverse() } : s)) }
      const plan = { at: 'x', tablero: { ...a.tableros[0].lector.paraGuardar(mano), ...(a.tableros.length > 1 && { mat: a.tableros[0].key }) } }
      expect(hojasDe(a, plan).tableros[0].plan.aMano).toBe(true)
      const y = lee(conLineaEnPantalla(e, calcular(e, k()), k(), 0)), b = acomodo(y), pasado = planEnOtroOrden(a, b, plan)
      const ve = (x: typeof a, g: ReturnType<typeof hojasDe>) => g.tableros[0].plan.sheets.map((s) => s.placed.map((q) => [x.rows[q.i].n, q.x, q.y, q.w, q.h]))
      expect(b.rows.map((r) => r.n)).not.toEqual(a.rows.map((r) => r.n))
      expect(hojasDe(b, plan).tableros[0].plan.aMano).toBeFalsy()
      expect(hojasDe(b, pasado).tableros[0].plan.aMano).toBe(true)
      expect(ve(b, hojasDe(b, pasado))).toEqual(ve(a, hojasDe(a, plan)))
    }
    // Si ya no son las mismas piezas no se pasa nada.
    expect(planEnOtroOrden(acomodo(buro), acomodo(otro), { at: 'x' })).toBeUndefined()
  })
  it('duplicar un cuerpo agrega un mueble normal y no toca a los otros dos', () => {
    const { e, entero, p } = parte(con('ropero', alto)), { partido: _p, ...caja } = p.linea!.form, x = edita(e)
    const a = mueve(e, { lines: [...e.lines, copiaDe(e.lines[0], k())] }), b = mueve(x.e, { lines: [...x.e.lines, copiaDe(x.e.lines[0], k())] })
    expect([a.c.price, b.c.price]).toEqual([entero + abre(draftDeForm(caja)).price, entero + vale(con('ropero', { alto: 2200 }))])
    expect([a.aviso, b.aviso]).toEqual([undefined, undefined])
  })
  it('«Cambiar el estilo de todos» deja lo del entero con ese estilo y no habla de un precio que nadie puso', () => {
    const st = con('ropero', { ...alto, ancho: 1800 }), { e, c } = parte(st), shaker = { frente: 'shaker' } as Style, l = conEstilo(e.lines[0], shaker, biz)
    const r = mueve(e, { ...conMueble(e, c, k(), restyle(e.baseSnap!, shaker)), lines: [l.linea] })
    expect([l.suyo, r.c.price]).toEqual([false, vale(restyle(st, shaker))])
    // Partido ya con ese estilo cuesta lo mismo.
    expect(parte(restyle(st, shaker)).c.price).toBe(r.c.price)
  })
  it('con «Mi precio», al quitar un cuerpo el que queda guarda la misma proporción', () => {
    const { e, p } = parte(con('ropero', alto)), s = { ...e, mine: { key: 'base:ropero', cents: Math.round((calcular(e, k()).r0.priceCents * 0.9) / 5000) * 5000, extras: [], sugCents: calcular(e, k()).r0.priceCents } }
    expect(p.linea).toBeDefined()
    const q = mueve(s, { lines: [] }), normal = vale(con('ropero', { alto: 2200 }))
    expect(q.c.r0.priceCents).toBe(normal)
    expect(Math.abs(q.c.price - normal * 0.9)).toBeLessThanOrEqual(5000)
    expect(q.c.drift).toBe(false)
  })
  it('uno por medidas también: cambiar la cantidad o el largo, y quitar el de arriba', () => {
    const d = { tv: 3, f: f({ type: 'librero', q: '1', km: '0' }), byMed: true, med: medForm({ ...DEFAULT_SPECS.librero, alto: 260 }) } as QuoterDraft, c = abre(d), g = noCabe(c.form, biz)!
    const p = precioEnDos(enDosCuerpos(c.form, g, biz)!, c.shownName, biz)!, a = mueve(lee({ ...draftDeForm(p.form), lines: [p.linea!] }))
    expect(a.c.price).toBe(c.price)
    expect(mueve(a.e, { f: { ...a.e.f, q: '2' } }).c.price).toBe(abre({ ...d, f: f({ type: 'librero', q: '2', km: '0' }) } as QuoterDraft).price)
    const x = cambia(edita(a.e).e, { ancho: 1200 })
    expect(x.e.lines[0].form.med!.largo).toBe(120)
    expect(x.c.price).toBe(abre({ ...d, med: medForm({ ...DEFAULT_SPECS.librero, alto: 260, largo: 120 }) } as QuoterDraft).price)
    expect(mueve(a.e, { lines: [] }).c.price).toBe(abre({ ...d, med: medForm(p.form.med!) } as QuoterDraft).price)
  })
  it('subir los costos no mueve una guardada; lo que no está partido no se toca', async () => {
    const { e, c, entero } = parte(con('ropero', alto)), q = await saveQuoterQuote(biz, c.form, { customer: 'Ana', phone: '', description: '', delivery: '', iva: false, ivaRate: 16, lines: e.lines } as never)
    biz = { ...biz, quoter: { ...biz.quoter, cfg: { ...k().cfg, hoja: 900 } } } as Business
    const y = mueve(lee(draftDeGuardada(biz, q, await getQuoteItems(q.id))!.draft))
    expect([y.c.price, y.pon, y.aviso]).toEqual([entero, {}, undefined])
    const z = lee({ ...pone(con('buro', {})), lines: [lineOf(k().cfg, k().types, formDeBase(mueble('comoda', 3), biz, 0))] })
    expect(mueve(z).pon).toEqual({})
  })
})
