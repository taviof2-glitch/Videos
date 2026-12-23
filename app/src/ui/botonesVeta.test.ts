// Todos los botones «Pasar al despiece» le dicen a la Lista de cortes si el mueble va con veta.
import { createElement, type ComponentType } from 'react'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { sellarBase } from '../data/carpentry'
import { newMaterial } from '../data/cutProject'
import { calcBase, conTablero, conVetaDeMadera, defaultOpts, defaultValues, templateOf, type BaseState, type BPiece } from '../data/bases'
import { DEFAULT_DESIGN, DESIGN_KEY } from '../data/design'
import { DEFAULT_KITCHEN } from '../data/kitchen'
import { projectTotals } from '../data/library'
import { DEFAULT_NIDO } from '../data/nido'
import { conSuVeta, readSct } from '../data/priceLearning'
import { DEFAULT_CONFIG, DEFAULT_TYPES } from '../data/quoter'
import { fromDesign, newRoom } from '../data/room'
import type { Business } from '../data/types'
import KitchenDesigner from '../pages/KitchenDesigner'
import Designer from '../pages/Designer'
import CutListPanel from './CutListPanel'
import { materialesDeMueble } from './cortes/materiales'
import NidoFields from './NidoFields'
import type { CutInbox } from './ToCuts'

const cajas: CutInbox[] = [], guardado = new Map<string, string>()
vi.mock('./ToCuts', () => ({ default: (p: CutInbox) => { cajas.push(p); return null } }))
beforeEach(() => {
  cajas.length = 0; guardado.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => { guardado.set(k, v) }, removeItem: (k: string) => { guardado.delete(k) } })
})
const biz = { id: 'b1', name: 'House Lite', country: 'MX', currency: 'MXN', timezone: 'America/Mexico_City' } as Business
const pinta = <P extends object>(C: ComponentType<P>, p: P) => { renderToString(createElement(MemoryRouter, null, createElement(C, p))); return cajas.map((c) => c.veta) }
/** Los diseñadores abren con su último borrador, guste la llave que guste. */
const borrador = (state: BaseState) => vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ state, color: 'Nogal' }), setItem: () => {}, removeItem: () => {} })
const opts = (veta: boolean) => ({ esp: 15, veta, suave: true, cubierta: true, iguales: 1, fondo: 'embutido', estilo: 'A' }) as BaseState['opts']
const modulo = (key: string, veta: boolean): BaseState => { const t = templateOf(key); return { key, values: defaultValues(t), opts: { ...defaultOpts(DEFAULT_CONFIG, t), esp: 15, veta } } }

describe('la veta llega a la Lista de cortes', () => {
  it.each([true, false])('del diseñador de cocinas y del de muebles (%s)', (veta) => {
    borrador({ key: 'cocina', values: {}, opts: opts(veta), kitchen: structuredClone(DEFAULT_KITCHEN) })
    expect(pinta(KitchenDesigner, { business: biz })).toEqual([veta])
    cajas.length = 0
    borrador({ key: DESIGN_KEY, values: { ancho: 1800, alto: 2400, fondo: 600 }, opts: opts(veta), design: structuredClone(DEFAULT_DESIGN) })
    expect(pinta(Designer, { business: biz })).toEqual([veta])
  })
  it('del despiece por medidas: sin girar es con veta', () => {
    expect(pinta(CutListPanel, { business: biz, initialGirar: false })).toEqual([true])
    cajas.length = 0
    expect(pinta(CutListPanel, { business: biz, initialGirar: true })).toEqual([false])
  })
  it('de la base de cama, que se acomoda girando', () => expect(pinta(NidoFields, { spec: DEFAULT_NIDO, onChange: () => {}, cfg: DEFAULT_CONFIG })).toEqual([false]))
  it('del proyecto de la Biblioteca: cada módulo con la suya', () => {
    const de = (...v: boolean[]) => projectTotals(v.map((x, i) => ({ id: String(i), state: modulo(i ? 'buro' : 'comoda', x) })), DEFAULT_CONFIG, DEFAULT_TYPES)
    expect([de(true, true).cortes.veta, de(false, false).cortes.veta]).toEqual([true, false])
    const mixto = de(true, false), tab = mixto.cortes.pieces.filter((p) => !p.mdf)
    expect(new Set(tab.map((p) => `${p.mat?.esp} ${!!p.mat?.veta}`))).toEqual(new Set(['15 true', '15 false']))
    expect(mixto.hojas).toMatch(/con veta/)
  })
  it('del archivo que enseña el dueño: si nada se gira va con veta; si son algunas, cada una la suya', () => {
    const p = (n: string, giro?: 'largo'): BPiece => ({ n, l: 700, a: 400, q: 1, e: '----', ...(giro && { giro }) })
    expect(conSuVeta([p('A', 'largo'), p('B', 'largo')])).toEqual({ veta: true, pieces: [p('A'), p('B')] })
    expect(conSuVeta([p('A', 'largo'), p('B')])).toEqual({ veta: false, pieces: [p('A', 'largo'), p('B')] })
    expect(conSuVeta([p('A')], true).veta).toBe(true)
    const sct = readSct(['2440X1220_1', '<Parts>', '700X400X2', '00', '500X300X1', '11'].join('\n'))!
    expect(sct.pieces.map((x) => x.giro)).toEqual(['largo', undefined])
  })
})
describe('mueble de madera en los diseñadores 3D', () => {
  const madera = (esp: number): BaseState => ({ key: DESIGN_KEY, values: { ancho: 1800, alto: 2400, fondo: 600 }, opts: { ...opts(false), esp, tablero: 'madera' }, design: structuredClone(DEFAULT_DESIGN) })
  const lista = (c: CutInbox) => materialesDeMueble(c.pieces, { mats: [newMaterial(DEFAULT_CONFIG, 'Melamina blanca')], pieces: [] }, DEFAULT_CONFIG, { nueva: true, veta: c.veta })
  it.each([15, 18])('un borrador de antes en madera de %s llega con veta, su nombre y su grueso; el precio no se mueve', (esp) => {
    borrador(madera(esp)); pinta(Designer, { business: biz })
    const x = lista(cajas[0])
    expect([cajas[0].veta, x.mats.filter((m) => !/fondo/i.test(m.name)).map((m) => [m.name, m.esp, m.veta])]).toEqual([true, [['Madera', esp, true]]])
    const a = calcBase(sellarBase(madera(esp), 3), DEFAULT_CONFIG), b = calcBase(sellarBase(conVetaDeMadera(madera(esp)), 3), DEFAULT_CONFIG)
    expect([b.precio, b.material, b.hours, b.built.pieces]).toEqual([a.precio, a.material, a.hours, a.built.pieces])
  })
  it('una cocina de madera que vino del Cotizador también llega con su nombre', () => {
    borrador({ key: 'cocina', values: {}, opts: { ...opts(true), esp: 18, tablero: 'madera' }, kitchen: structuredClone(DEFAULT_KITCHEN) }); pinta(KitchenDesigner, { business: biz })
    expect(lista(cajas[0]).mats[0]).toMatchObject({ name: 'Madera', esp: 18, veta: true })
  })
  it.each([15, 18])('una cocina de antes en madera de %s, sin veta, llega con veta; el precio no se mueve', (esp) => {
    const s: BaseState = { key: 'cocina', values: {}, opts: { ...opts(false), esp, tablero: 'madera' }, kitchen: structuredClone(DEFAULT_KITCHEN) }
    borrador(s); pinta(KitchenDesigner, { business: biz })
    expect([cajas[0].veta, lista(cajas[0]).mats[0]]).toMatchObject([true, { name: 'Madera', esp, veta: true }])
    const a = calcBase(sellarBase(s, 3), DEFAULT_CONFIG), b = calcBase(sellarBase(conVetaDeMadera(s), 3), DEFAULT_CONFIG)
    expect([b.precio, b.material, b.hours, b.built.pieces]).toEqual([a.precio, a.material, a.hours, a.built.pieces])
    // Y en el plano del cuarto.
    expect(fromDesign('Cocina', s, newRoom(), 0).src!.opts.veta).toBe(true)
  })
  it('la melamina sigue llegando como siempre', () => {
    borrador({ ...madera(15), opts: opts(false) }); pinta(Designer, { business: biz })
    expect(lista(cajas[0]).mats[0]).toMatchObject({ name: 'Melamina blanca', esp: 15, veta: false })
  })
})
it('cambiar el tablero: madera con veta y de 18 para arriba, MDF sin veta, melamina de 15', () => {
  const o = opts(false), m = conTablero(o, 'madera')
  expect([m.veta, m.esp, conTablero({ ...o, esp: 25 }, 'madera').esp]).toEqual([true, 18, 25])
  expect(conTablero(m, 'mdf')).toMatchObject({ veta: false, esp: 18 })
  // De ida y vuelta no se queda la veta que puso la madera; la que puso la persona sí.
  expect(conTablero(m, 'melamina')).toMatchObject({ esp: 15, veta: false })
  expect(conTablero(m, 'melamina')).not.toHaveProperty('vetaSola')
  expect(conTablero(conTablero(m, 'mdf'), 'melamina').veta).toBe(false)
  expect(conTablero(conTablero(opts(true), 'madera'), 'melamina').veta).toBe(true)
  const suyo = { ...o, esp: 18, veta: true }
  expect(conTablero(suyo, 'melamina')).toBe(suyo)
})
it('ningún botón se queda sin decir la veta', () => {
  const archivos = { ...import.meta.glob('./**/*.tsx', { query: '?raw', import: 'default', eager: true }), ...import.meta.glob('../pages/**/*.tsx', { query: '?raw', import: 'default', eager: true }) } as Record<string, string>
  const sin = Object.entries(archivos).flatMap(([f, s]) => [...s.matchAll(/<ToCutsButton[^\n]*/g)].filter((m) => !/veta|cortes|conSuVeta/.test(m[0])).map(() => f))
  expect(sin).toEqual([])
})
