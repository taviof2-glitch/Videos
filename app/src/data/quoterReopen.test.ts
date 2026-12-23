// Reabrir, juntar productos y migrar precios: nada de esto mueve solo un total que ya se le dio al cliente.
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_ANUNCIO } from './anuncio'
import { TEMPLATES, calcBase, defaultOpts, defaultValues, type BaseState } from './bases'
import { createBusiness, getCurrentBusiness } from './business'
import { createContact } from './contacts'
import { DEFAULT_SPECS } from './cutlist'
import { db } from './db'
import { getQuoteItems, createQuote, updateQuote } from './quotes'
import { chooseOption, optionsToApply, saveOptions } from './quoteOptions'
import { DEFAULT_CONFIG as cfg, DEFAULT_DESK, DEFAULT_RECEPTION, DEFAULT_SIMPLE, SIMPLE_KEY, DEFAULT_TYPES as types, DESK_KEY, TAPIZ_KEY, calcQuote, itemKey, lineOf, linesWithKm, localToUpload, mergeLocalExtras, projectExtras, projectLines, fillSpecs, heldKeyOf, ANUNCIO_KEY, NIDO_KEY, PICNIC_KEY, RECEPTION_KEY, TARIMA_KEY, quoterSettings, saveQuoterQuote, saveQuoterExtras, saveQuoterSettings, savedPrice, todayBase, todayParts, type QuoterForm } from './quoter'
import { DEFAULT_PICNIC, PICNIC_PRICES } from './picnic'
import { DEFAULT_DESIGN, DESIGN_KEY } from './design'
import { DEFAULT_KITCHEN } from './kitchen'
import { DEFAULT_TAPIZ, TAPIZ_PRICES } from './tapiz'
import { DEFAULT_TARIMA, TARIMA_PRICES } from './tarima'
import { DEFAULT_BASE, DEFAULT_NIDO } from './nido'
import { stableKey } from './stableKey'
import { sellar, sellarBase } from './carpentry'
import { shopData } from './workshop'
import { pick, startSpec } from '../ui/quoterDraft'
import type { Business, Quote } from './types'

let biz: Business
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' })
})
const opts0 = { q: 1, km: 5, suave: true, pint: false, cub: false, xmat: 0, xhrs: 0 }
const x = { customer: 'Olga', description: '', delivery: '2 semanas', iva: false, ivaRate: 16, phone: '' }
const state = (key: string, iguales = 1): BaseState => { const t = TEMPLATES.find((v) => v.key === key)!; return { key, values: defaultValues(t), opts: { ...defaultOpts(cfg, t), iguales } } }
const formOf = (base: BaseState, extra = 0): QuoterForm => { const b = calcBase(base, cfg); return { ...opts0, type: 'otro', base, xmat: b.material + extra, xhrs: b.hours } }
const price = (f: QuoterForm) => calcQuote(cfg, types, f).priceCents
/** Lo que hace el Cotizador al abrir una guardada y darle «Actualizar» sin tocar nada. */
async function reopen(q: Quote, change: Partial<QuoterForm> = {}, hold = true): Promise<Quote> {
  const now = (await getCurrentBusiness())!
  const s = q.quoter!
  const { cfg: c, over } = quoterSettings(now)
  const form = { ...(s as QuoterForm), ...(s.base && todayBase(c, { ...s, base: s.base }, over)), ...(s.parts && todayParts(c, { ...s, parts: s.parts }, over)), ...change }
  const was = savedPrice(now, q)!
  return saveQuoterQuote(now, form, { ...x, iva: s.iva, quoteId: q.id, lines: s.lines, ...(s.cut && { cutPrefs: { grosor: s.cut.spec.grosor, girar: s.cut.girar, more: s.cut.more } }), ...(hold && { heldCents: was.mainCents }) })
}

describe('reabrir y guardar sin cambios no mueve el total', () => {
  it('los muebles que cambiaron «Piso» por «Base» cuestan lo mismo que antes', () => {
    // Antes ese «Piso» no contaba ángulos: contarlos subía el material y bajaba el precio de lo ya guardado.
    for (const key of ['locker', 'ropero_infantil', 'banca_baul', 'casa_mascota']) {
      const r = calcBase(state(key), cfg)
      const bases = r.built.pieces.filter((p) => p.n.startsWith('Base')).reduce((a, p) => a + p.q, 0)
      expect(bases, key).toBeGreaterThan(0)
      const others = r.built.pieces.filter((p) => /^(Repisa|Techo|División|Vertical|Entrepaño|Maletero)/.test(p.n)).reduce((a, p) => a + p.q, 0)
      expect(r.angulos, key).toBe(2 * others)
    }
  })
  it('si el mueble hoy cuesta más material que lo guardado, eso no se resta del precio; los extras sí se suman', () => {
    for (const key of ['locker', 'buro', 'ropero_infantil']) for (const n of [1, 3]) {
      const f = formOf(state(key, n))
      expect(price({ ...f, xmat: f.xmat - 80, xhrs: f.xhrs - 0.5 }), key).toBe(price(f))
      expect(price({ ...f, xmat: f.xmat + 500 }), key).toBeGreaterThan(price(f))
    }
  })
  it('ningún mueble de Bases cambia de total, ni aunque hayan cambiado los costos', async () => {
    const saved: Quote[] = []
    for (const t of TEMPLATES) {
      const f = formOf(state(t.key, 2), 130)
      if (calcQuote(cfg, types, f).error) continue
      saved.push(await saveQuoterQuote(biz, f, { ...x, iva: saved.length % 2 === 0 }))
    }
    expect(saved.length).toBeGreaterThan(50)
    await saveQuoterSettings(biz.id, { ...cfg, hoja: 1500, m2Precio: 1180, bisS: 55, sueldo: 26000 }, types)
    for (const q of saved) {
      const again = await reopen(q)
      expect([again.totalCents, again.subtotalCents], q.title).toEqual([q.totalCents, q.subtotalCents])
      expect((await reopen(again)).totalCents, q.title).toBe(q.totalCents)
    }
  }, 60000)
  it('al cambiar algo sale con los costos de hoy y conserva los extras del dueño', async () => {
    const q = await saveQuoterQuote(biz, formOf(state('buro'), 400), x)
    await saveQuoterSettings(biz.id, { ...cfg, hoja: 1500, m2Precio: 1300 }, types)
    const now = quoterSettings((await getCurrentBusiness())!).cfg
    const b = calcBase(state('buro'), now)
    const fresh = calcQuote(now, types, { ...opts0, km: 20, type: 'otro', base: state('buro'), xmat: b.material + 400, xhrs: b.hours })
    const next = await reopen(q, { km: 20 }, false)
    expect(Math.abs(next.totalCents - fresh.priceCents)).toBeLessThanOrEqual(5000)
    expect(next.quoter!.xmat).toBeCloseTo(b.material + 400, 4)
  })
  it('partidas con muebles de Bases y proyecto de varios muebles tampoco se mueven', async () => {
    const b = calcBase(state('locker'), cfg)
    const parts = [{ id: 'a', name: 'Lockers', material: b.material, hours: b.hours, base: state('locker') }, { id: 'b', name: 'Instalar', material: 300, hours: 2 }]
    const p = await saveQuoterQuote(biz, { ...opts0, type: 'otro', parts, xmat: b.material + 300, xhrs: b.hours + 2 }, x)
    const med = { ...opts0, type: 'cocina_inf', cub: true, med: DEFAULT_SPECS.bajo }
    const m = await saveQuoterQuote(biz, med, { ...x, cutPrefs: { grosor: 15, girar: true, more: [DEFAULT_SPECS.alacena] } })
    await saveQuoterSettings(biz.id, { ...cfg, hoja: 1500, m2Precio: 1300 }, types)
    for (const q of [p, m]) expect((await reopen(q)).totalCents).toBe(q.totalCents)
  })
})

describe('«Agregar otro producto»', () => {
  const kitchen: QuoterForm = { ...opts0, type: 'cocina_inf', cub: true, med: DEFAULT_SPECS.bajo }
  it('se lleva también los demás muebles del proyecto: el total no cambia', async () => {
    const more = [DEFAULT_SPECS.alacena, DEFAULT_SPECS.escritorio, DEFAULT_SPECS.librero]
    for (const f of [kitchen, { ...kitchen, sinFondo: true }]) {
      const project = projectExtras(cfg, types, f, more)
      const before = await saveQuoterQuote(biz, f, { ...x, cutPrefs: { grosor: 15, girar: true, more } })
      const lines = [lineOf(cfg, types, f), ...projectLines(cfg, types, f, project)]
      expect(lines).toHaveLength(4)
      // Cada uno se vuelve a calcular igual por su cuenta: guarda bien sus medidas.
      for (const l of lines) expect(calcQuote(cfg, types, l.form).priceCents, l.name).toBe(l.priceCents)
      expect(lines[2].form.type).toBe(DESK_KEY)
      expect((await saveQuoterQuote(biz, f, { ...x, lines, soloLineas: true })).totalCents).toBe(before.totalCents)
    }
  })
  it('cambiar la distancia no lo vuelve otro mueble, solo mueve el flete', () => {
    const f = formOf(state('buro'))
    expect(itemKey({ ...f, km: 30 })).toBe(itemKey(f))
    expect(itemKey({ ...f, q: 2 })).not.toBe(itemKey(f))
    const far = calcQuote(cfg, types, { ...f, km: 30 }).priceCents
    const lines = [lineOf(cfg, types, f), { ...lineOf(cfg, types, { ...kitchen, km: 0 }), priceCents: 700000 }]
    const moved = linesWithKm(cfg, types, lines, 30)
    expect(moved).toHaveLength(2)
    expect(moved.map((l) => l.priceCents)).toEqual([far, 700000])
    // Teclear «3» y luego «30» llega a lo mismo, y de regreso queda como estaba.
    expect(linesWithKm(cfg, types, linesWithKm(cfg, types, lines, 3), 30)).toEqual(moved)
    expect(linesWithKm(cfg, types, moved, 5)).toEqual(lines)
    // Con precio propio, el flete se suma a ese precio.
    expect(linesWithKm(cfg, types, [{ ...lines[0], priceCents: 300000 }], 30)[0].priceCents).toBe(300000 + far - lines[0].priceCents)
    expect(linesWithKm(cfg, types, [lineOf(cfg, types, { ...f, km: 0 }), lines[1]], 30)[0].priceCents).toBe(far)
  })
})

/** Como regresa la nube (jsonb): las llaves más cortas primero y luego por letra. */
const cloud = <T,>(v: T): T => (Array.isArray(v) ? v.map(cloud) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1)).map(([k, x]) => [k, cloud(x)])) : v) as T

describe('la huella de lo cotizado', () => {
  const own: [keyof QuoterForm & string, string, object][] = [['picnic', PICNIC_KEY, DEFAULT_PICNIC], ['tapiz', TAPIZ_KEY, DEFAULT_TAPIZ], ['tarima', TARIMA_KEY, DEFAULT_TARIMA], ['anuncio', ANUNCIO_KEY, { ...DEFAULT_ANUNCIO, texto: 'CAFE' }], ['recep', RECEPTION_KEY, DEFAULT_RECEPTION], ['nido', NIDO_KEY, DEFAULT_NIDO]]
  const news = { picnic: { precioPt: 90 }, tapiz: { telaM: 200 }, tarima: { precioTarima: 120 }, anuncio: { acrilicoM2: 5000 } } as Record<string, object>
  const formWith = (key: string, type: string, spec: object): QuoterForm => ({ ...opts0, type, [key]: spec })
  it('una cotización que bajó de la nube conserva su huella al recargar con un cambio sin guardar', () => {
    for (const [key, type, spec] of own) for (const missing of [false, true]) {
      const saved = cloud(spec) as Record<string, unknown>
      // Las de antes no traen lo que se agregó después.
      if (missing) for (const k of ['precioPt', 'desperdicio', 'cajoneras', 'texto2', 'individual']) delete saved[k]
      const open = fillSpecs({ [key]: saved } as Partial<QuoterForm>) as Record<string, object>
      const draft = JSON.parse(JSON.stringify({ quoteId: 'q1', [key]: open[key] })) as Record<string, unknown>
      const factory = key === 'nido' ? DEFAULT_BASE : spec
      const again = key === 'recep' || key === 'nido' ? pick(draft, key, factory) : startSpec(draft, key, factory, news[key])
      expect(heldKeyOf(formWith(key, type, again), true, [cloud(DEFAULT_SPECS.alacena)]), `${key} ${missing}`).toBe(heldKeyOf(formWith(key, type, open[key]), true, [DEFAULT_SPECS.alacena]))
      expect(price(formWith(key, type, again)), key).toBe(price(formWith(key, type, spec)))
    }
    expect(heldKeyOf(formWith('tapiz', TAPIZ_KEY, { ...DEFAULT_TAPIZ, ancho: 70 }), true, [])).not.toBe(heldKeyOf(formWith('tapiz', TAPIZ_KEY, DEFAULT_TAPIZ), true, []))
    expect(stableKey([1, 2])).not.toBe(stableKey([2, 1]))
  })
  it('con el producto ya agregado, un precio del negocio que cambia no lo vuelve otro mueble; una medida sí', () => {
    const size = { picnic: { personas: 8 }, tapiz: { ancho: 70 }, tarima: { ancho: 200 }, anuncio: { ancho: 300 } } as Record<string, object>
    for (const [key, type, spec] of own.slice(0, 4)) {
      const was = itemKey(formWith(key, type, spec))
      expect(itemKey(formWith(key, type, cloud({ ...spec, ...news[key] }))), key).toBe(was)
      expect(itemKey(formWith(key, type, { ...spec, ...size[key] })), key).not.toBe(was)
    }
  })
})

describe('precios de picnic, tapizado, tarima y anuncios', () => {
  const local = { tapiz: { ...TAPIZ_PRICES, telaM: 260, precioPt: 50 }, tarima: { ...TARIMA_PRICES, precioTarima: 95 }, picnic: DEFAULT_PICNIC }
  it('lo de este teléfono se sube aunque el otro ya haya subido los suyos, y nunca un precio de fábrica', async () => {
    expect(localToUpload({ picnic: { ...PICNIC_PRICES } }, local)).toEqual({ tapiz: { telaM: 260, precioPt: 50 }, tarima: { precioTarima: 95 } })
    expect(localToUpload(undefined, { picnic: DEFAULT_PICNIC })).toEqual({})
    // El negocio ya tiene su propia tela: manda. El pie tablar está como de fábrica: entra el de este teléfono.
    await saveQuoterExtras(biz.id, { picnic: DEFAULT_PICNIC, tapiz: { ...TAPIZ_PRICES, telaM: 240 } })
    await mergeLocalExtras(biz.id, local)
    const got = (await getCurrentBusiness())!.quoter!.extras!
    expect(got.tapiz).toMatchObject({ telaM: 240, precioPt: 50 })
    expect(got.tarima).toEqual({ precioTarima: 95 })
    expect(got.picnic).toEqual(PICNIC_PRICES)
  })
  it('al recargar una cotización guardada mandan sus precios; en una nueva, los del negocio', () => {
    const anuncio = { ...DEFAULT_ANUNCIO, texto: 'CAFE' }, tapiz = { ...DEFAULT_TAPIZ, ancho: 70 }
    const a = (d: object) => startSpec({ anuncio, tapiz, ...d }, 'anuncio', DEFAULT_ANUNCIO, { acrilicoM2: 5000 })
    expect(a({ quoteId: 'q1' })).toEqual(anuncio)
    expect(a({})).toEqual({ ...anuncio, acrilicoM2: 5000 })
    const t = startSpec({ quoteId: 'q1', tapiz }, 'tapiz', DEFAULT_TAPIZ, { telaM: 900 })
    const p = (v: typeof tapiz) => price({ ...opts0, type: TAPIZ_KEY, tapiz: v })
    expect(p(t)).toBe(p(tapiz))
    expect(startSpec({}, 'tapiz', DEFAULT_TAPIZ, { telaM: 900 }).telaM).toBe(900)
  })
})

describe('la opción que eligió el cliente en su enlace', () => {
  it('sigue pendiente de aplicar aunque se edite la cotización; aplicada, solo se suelta si cambian los artículos', async () => {
    const c = await createContact(biz.id, 'customer', { name: 'Eva' })
    const input = { contactId: c.id, validUntil: '2027-01-01', items: [{ name: 'Puerta', quantity: 1, unitPriceCents: 470000 }] }
    const q = await createQuote(biz.id, input)
    await saveOptions(q.id, [{ name: 'Básica', priceCents: 470000, desc: '' }, { name: 'Madera', priceCents: 900000, desc: '' }])
    await db.quote.update(q.id, { status: 'accepted', acceptedOnline: '2026-12-20T10:00:00.000Z', chosenOption: 1 })
    const edited = await updateQuote(q.id, { ...input, notes: 'Entregar en la tarde' })
    expect([edited.chosenOption, edited.totalCents]).toEqual([1, 470000])
    expect(optionsToApply([edited]).map((o) => o.option.name)).toEqual(['Madera'])
    await chooseOption(q.id, 1)
    const applied = (await db.quote.get(q.id))!
    const items = (await getQuoteItems(q.id)).map((i) => ({ name: i.name, quantity: i.quantity, unitPriceCents: i.unitPriceCents }))
    const note = await updateQuote(q.id, { ...input, items, notes: 'Otra nota' })
    expect([note.chosenOption, note.optionApplied, note.optionBase, note.totalCents]).toEqual([1, true, applied.optionBase, 900000])
    expect((await updateQuote(q.id, input)).chosenOption).toBeUndefined()
  })
})

describe('piezas corregidas: lo guardado se abre como estaba', () => {
  const piezas = async (id: string) => { const q = (await db.quote.get(id))!; return shopData(q, (await getCurrentBusiness())!, q.job, q.title).pieces }
  const med: QuoterForm = { ...opts0, type: 'closet', med: DEFAULT_SPECS.closet }
  const casos = (): [string, QuoterForm][] => [
    ['por medidas', med], ['por metro', { ...opts0, type: 'cocina_inf', q: 2, cub: true }], ['escritorio', { ...opts0, type: DESK_KEY, desk: DEFAULT_DESK }], ['clóset sencillo', { ...opts0, type: SIMPLE_KEY, simple: DEFAULT_SIMPLE }],
    ['recepción', { ...opts0, type: RECEPTION_KEY, recep: DEFAULT_RECEPTION }], ['base de cama', { ...opts0, type: NIDO_KEY, nido: DEFAULT_NIDO }], ['tapizado', { ...opts0, type: TAPIZ_KEY, tapiz: DEFAULT_TAPIZ }], ['tarima', { ...opts0, type: TARIMA_KEY, tarima: DEFAULT_TARIMA }],
    ['picnic', { ...opts0, type: PICNIC_KEY, picnic: DEFAULT_PICNIC }], ['anuncio', { ...opts0, type: ANUNCIO_KEY, anuncio: { ...DEFAULT_ANUNCIO, texto: 'CAFE' } }], ['a ojo', { ...opts0, type: 'otro', xmat: 900, xhrs: 5 }],
    ['partidas', { ...opts0, type: 'otro', parts: [{ id: 'a', name: 'Buró', material: calcBase(state('buro'), cfg).material, hours: calcBase(state('buro'), cfg).hours, base: state('buro') }], xmat: calcBase(state('buro'), cfg).material, xhrs: calcBase(state('buro'), cfg).hours }],
    ...['comoda', 'ropero', 'tv_modular', 'closet_corredizo', 'locker', 'tocador'].filter((k) => TEMPLATES.some((t) => t.key === k)).map((k): [string, QuoterForm] => [k, formOf(state(k), 130)]),
  ]
  it('cada tipo guardado sin tv reabre con el mismo total y las mismas piezas; la nueva lleva tv: 2 y cuesta igual', async () => {
    for (const [n, f] of casos()) {
      const q = await saveQuoterQuote(biz, f, x), antes = await piezas(q.id)
      expect(q.quoter!.tv, n).toBeUndefined()
      const again = await reopen(q)
      expect([again.totalCents, again.quoter!.tv], n).toEqual([q.totalCents, undefined])
      expect(await piezas(q.id), n).toEqual(antes)
      const nueva = await saveQuoterQuote(biz, sellar(f), x)
      expect([nueva.quoter!.tv, nueva.totalCents], n).toEqual([2, q.totalCents])
      if (f.base) expect(nueva.quoter!.base!.opts.tv, n).toBe(2)
      // «Usar las piezas corregidas» en la guardada: mismo precio, piezas de la nueva.
      const s = again.quoter!
      const corregida = await saveQuoterQuote(biz, sellar({ ...(s as QuoterForm), ...(s.base && todayBase(cfg, { ...s, base: s.base })) }), { ...x, quoteId: q.id, heldCents: savedPrice(biz, again)!.mainCents })
      expect(corregida.totalCents, n).toBe(q.totalCents)
      expect(await piezas(q.id), n).toEqual(await piezas(nueva.id))
    }
  }, 60000)
  it('la de varios productos también: sus renglones conservan sus piezas', async () => {
    const lines = [lineOf(cfg, types, formOf(state('comoda'))), lineOf(cfg, types, med)]
    const q = await saveQuoterQuote(biz, med, { ...x, lines, soloLineas: true })
    expect(q.quoter!.tv).toBeUndefined()
    const antes = await piezas(q.id)
    const again = await saveQuoterQuote(biz, { ...opts0, type: 'otro' }, { ...x, lines: q.quoter!.lines, soloLineas: true, quoteId: q.id })
    expect(again.totalCents).toBe(q.totalCents)
    expect(await piezas(q.id)).toEqual(antes)
    expect((await saveQuoterQuote(biz, med, { ...x, lines: lines.map((l) => ({ ...l, form: sellar(l.form) })), soloLineas: true })).quoter!.tv).toBe(2)
  })
})

describe('la cocina y el diseño 3D guardados, y su acomodo', () => {
  it('reabrir y actualizar con el acomodo guardado deja el mismo total y las mismas hojas', async () => {
    const cocina: BaseState = { ...state('cocina'), kitchen: structuredClone(DEFAULT_KITCHEN) }
    const diseno: BaseState = { ...state(DESIGN_KEY), design: structuredClone(DEFAULT_DESIGN), values: { ancho: 1800, alto: 2400, fondo: 600 } }
    for (const b of [sellarBase(cocina, 3), sellarBase(diseno, 3)]) {
      const sheetPlan = { at: '2026-01-01T00:00:00.000Z' }, q = await saveQuoterQuote(biz, { ...formOf(b), tv: 3 }, { ...x, sheetPlan })
      const otra = await reopen(q)
      expect(otra.totalCents, b.key).toBe(q.totalCents)
      const conPlan = await saveQuoterQuote((await getCurrentBusiness())!, { ...formOf(b), tv: 3 }, { ...x, quoteId: q.id, sheetPlan })
      expect([conPlan.totalCents, conPlan.quoter?.sheetPlan]).toEqual([q.totalCents, sheetPlan])
    }
  })
})
