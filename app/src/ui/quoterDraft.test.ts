import { describe, expect, it } from 'vitest'
import { calcBase, defaultOpts, defaultValues, templateOf, type BaseState } from '../data/bases'
import { nuevo, sellar } from '../data/carpentry'
import { DEFAULT_SPECS } from '../data/cutlist'
import type { QuoteInbox } from '../data/quoteInbox'
import { calcQuote, DEFAULT_CONFIG, DEFAULT_FORM, DEFAULT_TYPES, quoterSettings, type QLine, type QuoterForm } from '../data/quoter'
import type { Business, Product } from '../data/types'
import { borradorDe, conExtras, DESK_0, DOOR_0, draftDeForm, draftDePlantilla, entrar, extrasDe, F0, formDeBorrador, huellaDe, leerBorrador, MED_0, nextF, propioDe, SIMPLE_0, wholeQty, type Hoy, type Pantalla, type QuoterDraft, type QuoterF } from './quoterDraft'

const num = (s: string) => Math.max(0, parseFloat(s) || 0)
/** Lo mismo que hace la pantalla con las opciones escritas. */
const formOf = (f: QuoterF): QuoterForm => ({ type: f.type, q: wholeQty(DEFAULT_TYPES[f.type]?.u ?? 'piezas', num(f.q)), km: num(f.km), suave: f.suave, pint: f.pint, cub: f.cub, xmat: num(f.xmat), xhrs: num(f.xhrs) })
const price = (f: QuoterF) => calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, formOf(f)).priceCents
const fresh = (type: string): QuoterF => ({ ...F0, type, km: String(DEFAULT_FORM.km) })

describe('cambiar de mueble en el Cotizador', () => {
  it('A → B → A da el mismo precio que A recién abierto, aunque en medio se muevan las opciones', () => {
    const keys = Object.keys(DEFAULT_TYPES)
    for (const a of keys) for (const b of keys) {
      // En A se quita la cubierta y se pinta; en B se ponen extras y otra cantidad.
      const enA: QuoterF = { ...fresh(a), cub: false, pint: true, suave: false }
      const enB: QuoterF = { ...nextF(enA, b), xmat: '2000', xhrs: '10', q: '2.4' }
      expect(price(nextF(enB, a)), `${a} → ${b} → ${a}`).toBe(price(fresh(a)))
    }
  })
  it('solo se conserva la distancia a la obra', () => {
    expect(nextF({ ...fresh('closet'), km: '18', q: '2.4', xmat: '500', cub: false }, 'puerta')).toEqual({ ...F0, type: 'puerta', km: '18' })
  })
  it('piezas y juegos se cobran enteros; metros y m² aceptan decimales', () => {
    expect(wholeQty('piezas', 2.4)).toBe(2)
    expect(wholeQty('piezas', 0.3)).toBe(1)
    expect(wholeQty('juego', 1.6)).toBe(2)
    expect(wholeQty('metros lineales', 2.4)).toBe(2.4)
    expect(wholeQty('piezas', 0)).toBe(0)
  })
})

const biz = { id: 'b', name: 'Taller', currency: 'MXN', country: 'MX' } as unknown as Business
const cfg = DEFAULT_CONFIG
const estado = (key: string, iguales = 1): BaseState => { const t = templateOf(key); return { key, values: defaultValues(t), opts: { ...defaultOpts(cfg, t), iguales } } }
const trabajo = (st: BaseState): QuoterForm => { const b = calcBase(st, cfg); return { ...DEFAULT_FORM, type: 'otro', q: 1, cub: false, base: st, xmat: b.material, xhrs: b.hours } }
/** El borrador de una pantalla, de vuelta a trabajo (lo que hace el Cotizador al pintarlo). */
const aForm = (d: QuoterDraft): QuoterForm => formDeBorrador({ simple: SIMPLE_0, desk: DESK_0, door: DOOR_0, med: MED_0(), ...d } as unknown as Pantalla, DEFAULT_TYPES, [])
const buzon = (form: QuoterForm, accion: QuoteInbox['accion'] = 'auto'): QuoteInbox => ({ v: 1, id: 'x', at: '', accion, origen: 'foto', items: [{ kind: 'form', form, label: 'Cómoda' }] })
const hoy = (draft: QuoterDraft, todo: QLine[] = []): Hoy => ({ draft, form: aForm(draft), todo, vacio: false, solo: false })

describe('piezas corregidas (tv) en el borrador', () => {
  it('con «4 iguales» en pantalla, una cómoda de foto cotiza 1 y con las piezas corregidas', () => {
    const cuatro = draftDeForm(sellar(trabajo(estado('buro', 4))))
    const { draft } = entrar(buzon(trabajo(estado('comoda'))), hoy(cuatro), biz, [])
    const f = aForm(draft)
    expect(f.base?.opts.iguales || 1).toBe(1)
    expect(f.q).toBe(1)
    expect([f.tv, f.base?.opts.tv]).toEqual([3, 3])
    expect(calcQuote(cfg, DEFAULT_TYPES, f).priceCents).toBe(calcQuote(cfg, DEFAULT_TYPES, trabajo(estado('comoda'))).priceCents)
  })
  it('un borrador de antes no trae tv y se arma como siempre; cambiarlo tampoco se lo pone', () => {
    const viejo = draftDeForm(trabajo(estado('comoda')))
    expect(aForm(viejo).tv).toBeUndefined()
    const { draft } = entrar(buzon(trabajo(estado('comoda')), 'cambiar'), { ...hoy(viejo) }, biz, [])
    expect(aForm(draft).tv).toBeUndefined()
    expect(aForm(entrar(buzon(trabajo(estado('buro')), 'cambiar'), hoy(viejo), biz, []).draft).tv).toBe(3)
  })
  it('un producto del inventario entra como renglón, con su costo para el anticipo', () => {
    const p = { id: 'p', name: 'Sala', priceCents: 900000, costCents: 500000 } as Product
    const { draft } = entrar({ ...buzon(trabajo(estado('buro'))), accion: 'agregar', items: [{ kind: 'product', productId: 'p', q: 2, label: 'Sala' }] }, hoy(draftDeForm(trabajo(estado('buro')))), biz, [p])
    expect(draft.lines).toMatchObject([{ name: 'Sala', q: 2, priceCents: 1800000, costCents: 1000000, materialCents: 1000000 }])
    expect((draft.lines as QLine[])[0].id).toBeTruthy()
  })
})

describe('material y horas extra', () => {
  it('empiezan en 0 y $300 se conservan al cambiar el ancho', () => {
    const a = trabajo(estado('comoda')), pa = propioDe(a, cfg)!
    const f = { ...F0, type: 'otro', km: '5', xmat: String(a.xmat), xhrs: String(a.xhrs) }
    expect(extrasDe(f, pa)).toEqual({ mat: 0, hrs: 0 })
    const con300 = { ...f, ...conExtras(pa, { mat: 300, hrs: 0 }) }
    expect(extrasDe(con300, pa).mat).toBe(300)
    const st = estado('comoda'), b = trabajo({ ...st, values: { ...st.values, ancho: st.values.ancho + 200 } }), pb = propioDe(b, cfg)!
    const ancha = { ...f, ...conExtras(pb, extrasDe(con300, pa)) }
    expect(extrasDe(ancha, pb).mat).toBe(300)
    const p = (x: typeof f, base: BaseState) => calcQuote(cfg, DEFAULT_TYPES, { ...b, base, xmat: Number(x.xmat), xhrs: Number(x.xhrs) }).priceCents
    // $300 más la ganancia, redondeado a $50.
    expect(p(ancha, b.base!) - p({ ...f, ...conExtras(pb, { mat: 0, hrs: 0 }) }, b.base!)).toBeGreaterThanOrEqual(35000)
  })
})

describe('«Mis muebles de siempre»', () => {
  it('un mueble con despiece vuelve con el material de hoy, sus extras, su distancia y las piezas corregidas; no trae renglones', () => {
    const a = trabajo(estado('comoda')), propio = propioDe(a, cfg)!
    const caro = { ...cfg, hoja: cfg.hoja + 400 }
    const d = draftDePlantilla({ form: { ...a, xmat: a.xmat + 300 }, propio }, caro, '12')
    expect('lines' in d || 'quoteId' in d || 'customer' in d).toBe(false)
    const f = aForm(d)
    expect(f.xmat).toBeCloseTo(calcBase(a.base!, caro).material + 300, 2)
    expect([f.km, f.tv, f.base?.opts.tv]).toEqual([12, 3, 3])
  })
  it('los guardados antes (por medidas) llevan el precio de hoy, con sus extras', () => {
    const form: QuoterForm = { ...DEFAULT_FORM, type: 'closet', q: 1, xmat: 200, med: DEFAULT_SPECS.closet }
    const f = aForm(draftDePlantilla({ form, byMed: true }, cfg, '5'))
    expect(calcQuote(cfg, DEFAULT_TYPES, f).priceCents).toBe(calcQuote(cfg, DEFAULT_TYPES, nuevo(form)).priceCents)
    expect(f.xmat).toBe(200)
  })
})

describe('un solo mueble en el borrador', () => {
  const k = quoterSettings({} as Business), st = (key: string): BaseState => { const t = templateOf(key); return { key, values: defaultValues(t), opts: defaultOpts(DEFAULT_CONFIG, t) } }
  it('si Bases traía otro mueble, manda el que se cobraba y el otro se ofrece; si era el mismo, no hay nada que ofrecer', () => {
    const d = { f: { ...F0, type: 'otro', km: '5' }, baseSnap: st('buro') }
    expect(leerBorrador({ ...d, base: st('comoda') }, k).baseSnap?.key).toBe('buro')
    expect(leerBorrador({ ...d, base: st('comoda') }, k).sinPasar?.base?.key).toBe('comoda')
    expect(leerBorrador({ ...d, base: st('buro') }, k).sinPasar).toBeUndefined()
  })
  it('el acomodo de las hojas no cuenta como un cambio de la cotización', () => {
    const e = leerBorrador({ f: { ...F0, type: 'otro', km: '5' }, baseSnap: st('buro') }, k)
    expect(huellaDe({ ...e, plan: { at: 'x' } })).toBe(huellaDe(e))
    expect(huellaDe({ ...e, desc: 'nogal' })).not.toBe(huellaDe(e))
    expect(leerBorrador(borradorDe({ ...e, plan: { at: 'x' } }), k).plan).toEqual({ at: 'x' })
  })
})
