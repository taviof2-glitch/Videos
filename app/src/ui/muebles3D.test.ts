import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { calcBaseOnce, defaultOpts, defaultValues, templateOf, type BaseState } from '../data/bases'
import { DEFAULT_DESIGN, DESIGN_KEY } from '../data/design'
import { leerMueble } from '../data/furnitureEdit'
import type { QuoteInbox } from '../data/quoteInbox'
import { DEFAULT_CONFIG as cfg, DEFAULT_FORM, type QLine, type QuoterForm } from '../data/quoter'
import { toDesign } from '../data/toDesign'
import type { Business, Quote } from '../data/types'
import Editar3D from './Editar3D'
import { deCotizador3D, muebles3D, vuelveDe3D } from './muebles3D'
import { deVuelta, leerBorrador } from './quoterDraft'
import { quoterSettings } from '../data/quoter'

const st = (key: string): BaseState => { const t = templateOf(key); return { key, values: defaultValues(t), opts: defaultOpts(cfg, t), ...(key === DESIGN_KEY && { design: DEFAULT_DESIGN }) } }
const form = (base?: BaseState, x: Partial<QuoterForm> = {}) => ({ ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, xmat: base ? calcBaseOnce(base, cfg).material : 0, xhrs: 0, ...(base && { base }), ...x }) as QuoterForm
const linea = (name: string, f: QuoterForm) => ({ name, form: f }) as QLine
const quote = (main: QuoterForm, lines: QLine[] = [], x = {}) => ({ id: 'q1', title: 'Trabajo', quoter: { ...main, lines, ...x } }) as unknown as Quote
const biz = { id: 'b', name: 'House Lite', currency: 'MXN' } as Business
const pinta = (q: Quote, abierta = true) => renderToString(createElement(MemoryRouter, { initialEntries: ['/cotizaciones/q1'] }, createElement(Editar3D, { business: biz, quote: q, abierta })))

describe('qué muebles se abren en 3D', () => {
  it('cada uno con su lugar, y ese lugar abre justo ese mueble', () => {
    const q = quote(form(st('buro')), [linea('Cómoda', form(st('comoda'))), linea('Diseño', form(st(DESIGN_KEY)))])
    const v = muebles3D(q, cfg, true)
    expect(v).toMatchObject([{ slot: 'main' }, { slot: 'line:0', nombre: 'Cómoda' }, { slot: 'line:1', nombre: 'Diseño' }])
    expect(v.map((m) => 'slot' in m && leerMueble(q, m.slot)?.base.key)).toEqual(['buro', 'comoda', DESIGN_KEY])
  })
  it('el que no se puede dice por qué; un producto suelto no dice nada', () => {
    const q = quote(form(st('buro')), [linea('Bote de basura', form(st('bote_basura'))), linea('Silla', form()), linea('Clóset', form(undefined, { type: 'closet', simple: { ancho: 200, alto: 240 } as never }))])
    const v = muebles3D(q, cfg, true).slice(1)
    expect(v.every((m) => 'no' in m)).toBe(true)
    expect(v.map((m) => m.nombre)).toEqual(['Bote de basura', 'Clóset'])
  })
  it('la cocina abre en su propio diseñador, en cotización o en obra', () => {
    const q = quote(form(st('buro')), [linea('Cocina', form(st('cocina')))])
    for (const abierta of [true, false]) expect(muebles3D(q, cfg, abierta)[1]).toEqual({ nombre: 'Cocina', slot: 'line:0', ruta: '/cocina-3d' })
    expect(leerMueble(q, 'line:0')?.base.key).toBe('cocina')
  })
  it('sin Cotizador, o si solo cuentan los productos de la lista, no inventa muebles', () => {
    expect(muebles3D({ title: '', quoter: undefined }, cfg, true)).toEqual([])
    expect(muebles3D(quote(form(st('buro')), [linea('Silla', form())], { soloLineas: true }), cfg, true)).toEqual([])
  })
})

describe('el botón', () => {
  it('con uno es un botón directo; con varios van plegados con su nombre', () => {
    const uno = pinta(quote(form(st('buro')))), dos = pinta(quote(form(st('buro')), [linea('Cómoda', form(st('comoda')))]))
    expect(uno).toContain('/disenar?q=q1&amp;pieza=main')
    expect(uno).not.toContain('<details')
    expect(dos).toMatch(/<details[^]*pieza=main[^]*pieza=line:0[^]*Cómoda/)
  })
  it('si no se puede, no queda un botón muerto', () => {
    const x = pinta(quote(form(st('bote_basura'))))
    expect(x).not.toContain('<a ')
    expect(x).toContain('todavía no se puede editar en 3D')
  })
})

describe('ida y vuelta desde el Cotizador', () => {
  it('uno del catálogo sale ya editable, sin tocar el de pantalla; la cocina y el diseño usan su propio botón', () => {
    const f = form(st('buro')), antes = JSON.stringify(f)
    expect(deCotizador3D(f, cfg)).toMatchObject({ base: { key: DESIGN_KEY, design: { origen: { key: 'buro' } } } })
    expect(JSON.stringify(f)).toBe(antes)
    expect(deCotizador3D(form(st('cocina')), cfg)).toBeUndefined()
    expect(deCotizador3D(form(st(DESIGN_KEY)), cfg)).toBeUndefined()
    expect(deCotizador3D(form(st('bote_basura')), cfg)).toHaveProperty('no')
    expect(deCotizador3D({ ...f, partido: { par: 'x' } as never }, cfg)).toMatchObject({ no: expect.stringContaining('dos cuerpos') })
  })
  it('al regresar cambia ese mismo mueble y dice qué cambió; si es otro, entra como nuevo', () => {
    const f = form(st('comoda'), { km: 12 }), d = toDesign(f.base!, cfg)
    if ('no' in d) throw new Error(d.no)
    const x = { v: 1, id: 'x', at: '', accion: 'auto', origen: 'disenador', items: [{ kind: 'form', form: form(d.base), label: '' }] } as QuoteInbox
    const r = vuelveDe3D(x, f, cfg)!, e = { ...leerBorrador({}, quoterSettings(biz)), en3D: true }
    expect(r.avisos.map((a) => a.texto)).toEqual(d.perdidas)
    expect(deVuelta(x, e, r.form)).toMatchObject({ accion: 'cambiar', items: [{ form: { km: 12, base: { key: DESIGN_KEY } } }] })
    expect(vuelveDe3D(x, form(st('buro')), cfg)).toBeUndefined()
    expect(vuelveDe3D({ ...x, origen: 'foto' }, f, cfg)).toBeUndefined()
  })
})
