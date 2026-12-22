import { describe, expect, it } from 'vitest'
import type { FurnitureGuess } from '../sync/assistant'
import { formDeIntent } from './photoCatalog'
import type { Business } from './types'
import { baseTitle, calcBase, cutText, defaultValues, templateOf, type BaseState } from './bases'
import { DEFAULT_CONFIG, DEFAULT_MATS, quoterSettings } from './quoter'

const state = (tablero?: 'melamina' | 'mdf' | 'madera'): BaseState => {
  const t = templateOf('closet')
  return { key: 'closet', values: defaultValues(t), opts: { esp: 16, veta: false, suave: true, cubierta: false, iguales: 1, fondo: 'embutido', estilo: 'A', ...(tablero && { tablero }) } }
}

describe('material del tablero en Bases', () => {
  it('melamina lleva canto; MDF y madera no, pero llevan acabado y más horas', () => {
    const mel = calcBase(state(), DEFAULT_CONFIG)
    const mdf = calcBase(state('mdf'), DEFAULT_CONFIG)
    const wood = calcBase(state('madera'), DEFAULT_CONFIG)
    expect(mel.edge.d + mel.edge.g).toBeGreaterThan(0)
    expect(mdf.edge.d + mdf.edge.g).toBe(0)
    expect(mdf.parts.map(([n]) => n)).toContain('Hojas de MDF')
    expect(mdf.parts.map(([n]) => n)).toContain('Pintura o laca y sellador')
    expect(wood.parts.map(([n]) => n)).toContain('Tableros de madera')
    expect(wood.parts.map(([n]) => n)).toContain('Barniz o tinta')
    expect(mdf.hours).toBeGreaterThan(mel.hours)
    expect(wood.material).toBeGreaterThan(mel.material)
  })
  it('título y despiece dicen el material', () => {
    const s = state('madera')
    expect(baseTitle(s)).toContain('en madera')
    expect(cutText(s, calcBase(s, DEFAULT_CONFIG), DEFAULT_CONFIG)).toContain('sin cubrecanto')
  })
  it('Servicios trae MDF y madera de fábrica', () => {
    expect(quoterSettings({} as never).mats).toEqual(DEFAULT_MATS)
  })
})

import { suggestedPrice, variantFactor } from './woods'
describe('variantes de madera', () => {
  it('parota y grande suben el precio; pino mediana es el base', () => {
    expect(variantFactor(['Pino', 'Mediana'])).toBe(1)
    expect(suggestedPrice(30000, ['Parota'])).toBe(48000)
    expect(suggestedPrice(30000, ['Cedro', 'Grande'])).toBe(57000)
    expect(suggestedPrice(30000, ['Otra madera'])).toBe(30000)
  })
})

import { BOARD_KEY, boardUnitCents, calcQuote, DEFAULT_BOARD, DEFAULT_TYPES, quoteMessage } from './quoter'
describe('tablas de picar en Cotizar', () => {
  const cfg = DEFAULT_CONFIG
  it('cm² × precio de la madera, redonda +%, con mango cuenta el largo total', () => {
    expect(boardUnitCents(cfg, DEFAULT_BOARD)).toBe(14000) // 25 × 35 = 875 cm² × 0.16
    expect(boardUnitCents(cfg, { ...DEFAULT_BOARD, madera: 'parota' })).toBe(17500)
    expect(boardUnitCents(cfg, { ...DEFAULT_BOARD, madera: 'cedro' })).toBe(17500)
    expect(boardUnitCents(cfg, { ...DEFAULT_BOARD, redonda: true })).toBe(15400)
    expect(boardUnitCents(cfg, { ...DEFAULT_BOARD, mango: true, mangoLargo: 12 })).toBe(18800) // 25 × 47
  })
  it('se multiplica por la cantidad y el texto dice la madera', () => {
    const f = { type: BOARD_KEY, q: 3, km: 0, suave: false, pint: false, cub: false, xmat: 0, xhrs: 0, board: { ...DEFAULT_BOARD, madera: 'parota' as const, mango: true, mangoLargo: 10 } }
    const r = calcQuote(cfg, DEFAULT_TYPES, f)
    expect(r.perUnitCents).toBe(22500) // 25 × 45 = 1125 cm² × 0.2
    expect(r.priceCents).toBe(67500)
    const text = quoteMessage({ name: 'House Lite', currency: 'MXN' }, cfg, DEFAULT_TYPES, f, r, { customer: 'Ana', description: '', delivery: '1 semana', iva: false, ivaRate: 16 })
    expect(text).toContain('Parota, 25 × 35 cm + mango de 10 cm')
    expect(text).toContain('$225.00 cada una')
  })
})

import { wholesalePct } from './quoter'
describe('mayoreo de tablas', () => {
  it('escalones 15/50/100 → 5/10/15 %', () => {
    expect(wholesalePct(DEFAULT_CONFIG, 14)).toBe(0)
    expect(wholesalePct(DEFAULT_CONFIG, 15)).toBe(5)
    expect(wholesalePct(DEFAULT_CONFIG, 50)).toBe(10)
    expect(wholesalePct(DEFAULT_CONFIG, 120)).toBe(15)
  })
  it('descuenta el precio por pieza y el total', () => {
    const f = { type: BOARD_KEY, q: 50, km: 0, suave: false, pint: false, cub: false, xmat: 0, xhrs: 0, board: DEFAULT_BOARD }
    const r = calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, f)
    expect(r.listUnitCents).toBe(14000)
    expect(r.perUnitCents).toBe(12600) // 140 − 10 %
    expect(r.priceCents).toBe(630000)
    expect(calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, { ...f, q: 10 }).wholesalePct).toBeUndefined()
  })
})

import { boardFromGuess, photoCatalog, photoIntent } from './photoCatalog'
describe('tabla desde la foto', () => {
  it('convierte mm a cm, madera y mango', () => {
    expect(boardFromGuess({ madera: 2, ancho: 300, largo: 300, redonda: 1, mango: 1, mangoLargo: 100, piezas: 20 })).toEqual({ board: { madera: 'parota', ancho: 30, largo: 30, redonda: true, mango: true, mangoLargo: 10 }, q: 20 })
    expect(boardFromGuess({ ancho: 400, largo: 250 }).board).toMatchObject({ madera: 'pino', ancho: 25, largo: 40, redonda: false, mango: false })
  })
})

describe('foto: reconoce de todo', () => {
  const biz = { id: 'b', name: 'House Lite', currency: 'MXN', quoter: { serv: { on: ['drywall'] } } } as never
  const prod = { id: 'abc-123-def', name: 'Tabla de quesos', priceCents: 45000, description: '' } as never
  const opts = { esp: 16, veta: false, suave: true, cubierta: false, iguales: 1, fondo: 'embutido', estilo: 'A' } as never
  it('la lista trae Bases, tabla, Cotizar, servicios y productos', () => {
    const keys = photoCatalog(biz, [prod]).map((c) => c.key)
    expect(keys).toContain('tabla_picar')
    expect(keys).toContain('cot_closet')
    expect(keys).toContain('cot_escritorio')
    expect(keys.some((k) => k.startsWith('srv_'))).toBe(true)
    expect(keys).toContain('prod_abc123def')
    expect(keys.every((k) => /^[A-Za-z0-9_]{2,40}$/.test(k))).toBe(true)
  })
  it('cada respuesta abre lo que corresponde', () => {
    expect(photoIntent({ key: 'cot_closet', values: { largo: 240, alto: 250, fondo: 60, puertas: 4 } }, biz, [prod], opts)).toMatchObject({ kind: 'cotizar', type: 'closet', med: { largo: 240, alto: 250, puertas: 4 } })
    expect(photoIntent({ key: 'cot_escritorio', values: { largo: 150, cajones: 3 } }, biz, [], opts)).toMatchObject({ kind: 'cotizar', desk: { largo: 150, fondo: 60, cajones: 3 } })
    expect(photoIntent({ key: 'prod_abc123def', values: { piezas: 5 } }, biz, [prod], opts)).toMatchObject({ kind: 'product', q: 5 })
    expect(photoIntent({ key: 'tabla_picar', values: { madera: 3, ancho: 300, largo: 450, piezas: 20 } }, biz, [], opts)).toMatchObject({ kind: 'board', q: 20, board: { madera: 'cedro' } })
    const srvKey = photoCatalog(biz).find((c) => c.key.startsWith('srv_'))!.key
    expect(photoIntent({ key: srvKey, values: {} }, biz, [], opts)?.kind).toBe('serv')
    expect(photoIntent({ key: 'nada', values: {} }, biz, [], opts)).toBeUndefined()
    expect(photoCatalog(biz).map((c) => c.key)).toContain('tablas_melamina')
    const t = photoIntent({ key: 'tablas_melamina', values: { t1_largo: 600, t1_ancho: 350, t1_cant: 4, t1_canto: 1, t2_largo: 300, t2_ancho: 900, t2_cant: 2, t2_canto: 5, t4_largo: 120, t4_ancho: 0 } }, biz, [], opts)
    expect(t).toMatchObject({ kind: 'tablas', label: 'Tablas de melamina (6 piezas)', tablas: { tablas: [{ largo: 60, ancho: 35, q: 4, e: 'D---' }, { largo: 90, ancho: 30, q: 2, e: 'DDDD' }] } })
  })
})

describe('foto: closet con corredizas', () => {
  it('si son corredizas lleva al menos 2 puertas y riel', () => {
    const i = photoIntent({ key: 'cot_closet', values: { largo: 240, alto: 250, puertas: 0, corredizas: 1 } }, { id: 'b' } as never, [], {} as never)
    expect(i).toMatchObject({ kind: 'cotizar', med: { puertas: 2, puertaTipo: 'corrediza' } })
  })
})

import { DEFAULT_SPECS as SPECS15 } from './cutlist'
describe('melamina de 15 mm', () => {
  it('lo de fábrica es 15 mm y una configuración guardada con 16 pasa a 15', () => {
    expect(DEFAULT_CONFIG.esp).toBe(15)
    expect(Object.values(SPECS15).every((s) => s.grosor === 15)).toBe(true)
    expect(quoterSettings({ quoter: { cfg: { esp: 16 } } } as never).cfg.esp).toBe(15)
    expect(quoterSettings({ quoter: { cfg: { esp: 18 } } } as never).cfg.esp).toBe(18)
  })
})

import { baseStd, priceFromCost } from './quoter'
describe('barra de recepción', () => {
  const rec = (values: Record<string, number>): BaseState => {
    const t = templateOf('recepcion')
    return { key: 'recepcion', values: { ...defaultValues(t), ...values }, opts: { esp: 15, veta: false, suave: true, cubierta: false, iguales: 1, fondo: 'sobrepuesto', estilo: 'A' } }
  }
  const price = (s: BaseState) => { const r = calcBase(s, DEFAULT_CONFIG); return { r, cents: priceFromCost(DEFAULT_CONFIG, r.material, r.hours).priceCents } }
  it('recta con 1 cajonera: LED, fuente, lambrín y 3 cajones; todo cabe en la hoja', () => {
    const { r } = price(rec({}))
    expect(r.built.cajones).toBe(3)
    expect(r.board.tooBig).toHaveLength(0)
    expect(r.built.extras!.map((x) => [x.name, x.qty])).toEqual([['Tira LED con perfil y difusor', 2.4], ['Fuente para LED', 1], ['Lambrín para el frente', 2.4]])
    expect(r.parts.map(([n]) => n)).toEqual(expect.arrayContaining(['Tira LED con perfil y difusor', 'Fuente para LED', 'Lambrín para el frente']))
  })
  it('en L y con 2 cajoneras cuesta más; sin LED ni lambrín cuesta menos', () => {
    const recta = price(rec({})).cents
    const ele = price(rec({ retorno: 1500 }))
    const ele2 = price(rec({ retorno: 1500, cajoneras: 2 }))
    expect(ele.cents).toBeGreaterThan(recta)
    expect(ele2.cents).toBeGreaterThan(ele.cents)
    expect(ele2.r.built.cajones).toBe(6)
    expect(ele.r.built.extras![0].qty).toBe(3.9)
    expect(ele.r.board.tooBig).toHaveLength(0)
    const lisa = price(rec({ led: 0, lambrin: 0 }))
    expect(lisa.r.built.extras ?? []).toHaveLength(0)
    expect(lisa.cents).toBeLessThan(recta)
  })
})

import { DEFAULT_RECEPTION, RECEPTION_KEY, receptionState } from './quoter'
describe('barra de recepción en Cotizar', () => {
  const form = (recep = DEFAULT_RECEPTION, q = 1) => ({ type: RECEPTION_KEY, q, km: 0, suave: true, pint: false, cub: false, xmat: 0, xhrs: 0, recep })
  it('da el mismo precio que el mueble de Bases', () => {
    for (const r of [DEFAULT_RECEPTION, { ...DEFAULT_RECEPTION, retorno: 150, cajoneras: 2 }, { ...DEFAULT_RECEPTION, led: 0, lambrin: false, cajoneras: 0 }]) {
      const b = calcBase(receptionState(r, DEFAULT_CONFIG), DEFAULT_CONFIG)
      expect(calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, form(r)).priceCents).toBe(priceFromCost(DEFAULT_CONFIG, b.material, b.hours, 0, true, baseStd(b)).priceCents)
    }
  })
  it('el texto dice forma, cajoneras, LED y lambrín; 2 barras cuestan más', () => {
    const f = form({ ...DEFAULT_RECEPTION, retorno: 150, cajoneras: 2 })
    const r = calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, f)
    const text = quoteMessage({ name: 'House Lite', currency: 'MXN' }, DEFAULT_CONFIG, DEFAULT_TYPES, f, r, { customer: 'Ana', description: '', delivery: '2 semanas', iva: false, ivaRate: 16 })
    expect(text).toContain('Barra de recepción')
    expect(text).toContain('en L de 240 × 150 cm')
    expect(text).toContain('2 cajoneras de 3 cajones')
    expect(text).toContain('luz LED')
    expect(calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, { ...f, q: 2 }).priceCents).toBeGreaterThan(r.priceCents)
  })
})

describe('la foto siempre llega a Cotizar con precio', () => {
  const b = { id: 'b', currency: 'MXN' } as Business
  const g = (key: string, values: Record<string, number> = {}): FurnitureGuess => ({ key, values, explanation: '', assumptions: [], confidence: 'alta' })
  const { cfg, types, mats, over } = quoterSettings(b)
  it('mueble, cocina y servicio quedan como un trabajo con precio', () => {
    for (const key of ['buro', 'cot_cocina_inf', 'cot_closet', 'srv_espejo', 'tabla_picar']) {
      const i = photoIntent(g(key), b, [])
      const x = i && formDeIntent(i, b)
      expect([key, x?.kind]).toEqual([key, 'form'])
      if (x?.kind === 'form') expect(calcQuote(cfg, types, x.form, mats, over).priceCents).toBeGreaterThan(0)
    }
  })
  it('los iguales y el tablero del mueble que estaba en pantalla no se heredan', () => {
    const antes = { ...state('madera').opts, iguales: 4 }
    const i = photoIntent(g('buro'), b, [], antes)
    expect(i?.kind === 'base' && i.state.opts.iguales).toBe(1)
    expect(i?.kind === 'base' && i.state.opts.tablero).toBeUndefined()
  })
})
