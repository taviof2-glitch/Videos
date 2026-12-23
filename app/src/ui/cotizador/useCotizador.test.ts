// El Cotizador de una sola pantalla: lo que ya estaba a medias abre con el mismo precio, y las hojas son las mismas en todas partes.
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { calcBase, defaultOpts, defaultValues, initialBase, TEMPLATES, type BaseState } from '../../data/bases'
import { createBusiness, getCurrentBusiness } from '../../data/business'
import { sellarBase } from '../../data/carpentry'
import { db } from '../../data/db'
import { DEFAULT_DESIGN, DESIGN_KEY } from '../../data/design'
import { DEFAULT_KITCHEN } from '../../data/kitchen'
import { DEFAULT_FORM, guardarAcomodo, lineOf, quoterSettings, saveQuoterQuote, type QLine } from '../../data/quoter'
import type { QuoteInbox } from '../../data/quoteInbox'
import { getQuote, getQuoteItems } from '../../data/quotes'
import { serviceDefaults, SERVICES, type Part } from '../../data/services'
import type { Business, QuoteJob } from '../../data/types'
import { huella3D, resumenMueble } from '../../data/resumenMueble'
import { cutPlan } from '../../data/workshop'
import { acomodoDe, borradorDe, calcular, conElegido, conMueble, conSinPasar, deVuelta, draftDeGuardada, F0, hojasDe, leerBorrador, lineasDe, mejorAcomodo, planDe, saveQuoterDraft, conLineaEnPantalla, entrar, llevarA3D, quitarDe, sinLinea, type Estado, type QuoterDraft } from '../quoterDraft'
import { listaDelBuscador, todoLoCotizable } from './catalogo'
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
    expect([x.baseSnap?.key, x.tv, x.mat, x.f.q]).toEqual(['buro', 3, '', '1'])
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
    expect(x.desc).toContain('4000')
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
    const lleva = () => llevarA3D(biz.id, b, () => { preguntas++; return false })
    localStorage.setItem(key, JSON.stringify({ state: a, color: 'Blanco', enviado: huella3D(a, 'Blanco') }))
    expect([lleva(), preguntas]).toEqual([true, 0])
    localStorage.setItem(key, JSON.stringify({ state: a, color: 'Blanco' }))
    expect([lleva(), preguntas]).toEqual([false, 1])
  })
})
