// Clósets de más de 2.44 m, los tres precios por metro y «por metro o por material».
import { describe, expect, it } from 'vitest'
import { calcBase, defaultOpts, defaultValues, dosPrecios, templateOf, type BaseState } from './bases'
import { nuevo, sellar, sellarBase } from './carpentry'
import { cutList, DEFAULT_SPECS, type CutSpec } from './cutlist'
import { crear3D } from './crear3D'
import { calcQuote, DEFAULT_CONFIG, DEFAULT_FORM, DEFAULT_TYPES, dosPreciosDe, noCaben, type QuoterConfig, type QuoterForm } from './quoter'
import { setAparte, maleteroAparte, setEmpotrado } from './designEdit'
import { DESIGN_KEY, leaf, split } from './design'
import { toDesign } from './toDesign'
import type { Business } from './types'

const DUENO: QuoterConfig = { ...DEFAULT_CONFIG, m2Precio: 700, hoja: 500, fondo: 172.73, sueldo: 20000, gastos: 3000, dias: 24, hDia: 10, corr: 50, jal: 12, bisN: 17, bisS: 32, cubML: 950, rielML: 500, tuboML: 150, margen: 30, m2Min: 200, tcD: 5, tcG: 18 }
const biz = { id: 'b', name: 'T', quoter: { cfg: DUENO } } as unknown as Business
const flat: QuoterForm = { ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, cub: false }
const est = (key: string, v: Record<string, number> = {}, x: Partial<BaseState['opts']> = {}): BaseState => { const t = templateOf(key); return { key, values: { ...defaultValues(t), ...v }, opts: { ...defaultOpts(DUENO, t), tv: 4, ...x } } }
const pesos = (f: QuoterForm) => calcQuote(DUENO, DEFAULT_TYPES, f).priceCents / 100
const deBase = (s: BaseState) => { const r = calcBase(s, DUENO); return pesos({ ...flat, tv: s.opts.tv, base: s, xmat: r.material, xhrs: r.hours }) }
const cl = (v: Partial<CutSpec> = {}): CutSpec => ({ ...DEFAULT_SPECS.closet, puertas: 4, cajones: 2, ...v })
const deMed = (v: Partial<CutSpec>) => pesos(nuevo({ ...flat, type: 'closet', med: cl(v) }))
const desdeCero = (ancho = 2400, alto = 2400, x: Partial<BaseState['opts']> = {}): BaseState => ({ key: DESIGN_KEY, values: { ancho, alto, fondo: 600 }, opts: { ...defaultOpts(DUENO, templateOf(DESIGN_KEY)), tv: 4, ...x }, design: { v: 2, zoclo: 0, fondo: true, root: { ...leaf('puertas', 4), dentro: split('col', [leaf('cajones', 4), leaf('tubo')]) } } })
const piezasMed = (v: Partial<CutSpec>) => cutList({ ...cl(v), tv: 4 }).filter((p) => p.material !== 'tubo').map((p) => ({ n: p.name, l: p.largo * 10, a: p.ancho * 10, q: p.qty, e: '----', ...(p.material === 'fondo' && { mdf: true }) }))

describe('empotrado, con paredes y difícil', () => {
  it('por metro: 6,250, 7,000 y 7,500', () => {
    expect([undefined, 1, 2].map((paredes) => pesos(nuevo({ ...flat, type: 'closet', q: 2, paredes: paredes as 1 })))).toEqual([12500, 14000, 15000])
  })
  it('por medidas, según sus costados', () => {
    expect([deMed({}), deMed({ costados: 1 }), deMed({ costados: 2 }), deMed({ costados: 2, dificil: true }), deMed({ dificil: true })]).toEqual([15000, 16800, 16800, 18000, 15000])
  })
  it('los del catálogo llevan paredes; al empotrarlo en 3D baja a su precio', () => {
    const s = est('ropero', { ancho: 2400, alto: 2400, fondo: 600, puertas: 4, cajones: 4 })
    expect([deBase(s), deBase({ ...s, opts: { ...s.opts, dificil: true } })]).toEqual([16800, 18000])
    const d = toDesign(s, DUENO)
    if ('no' in d) throw new Error(d.no)
    expect(Math.abs(deBase(sellarBase(d.base, 4)) - 16800)).toBeLessThanOrEqual(50)
    expect(Math.abs(deBase(setEmpotrado(sellarBase(d.base, 4), true)) - 15000)).toBeLessThanOrEqual(50)
  })
  it('lo guardado con el precio de antes no se mueve', () => {
    for (const s of [est('ropero'), est('closet', { alto: 2600 }), est('closet_corredizo')]) expect(deBase(sellarBase(s, 3))).not.toBe(deBase(s))
    expect(pesos(sellar({ ...flat, type: 'closet', med: cl({ costados: 2, alto: 260 }) }, 3))).toBeLessThan(deMed({ costados: 2, alto: 260 }))
    expect(cutList({ ...cl({ alto: 260 }), tv: 3 }).map((p) => p.name).join()).not.toMatch(/Fijo|abajo/)
  })
})

describe('uno más ancho nunca sale más barato', () => {
  it.each([[4, false, 4], [2, false, 2], [0, false, 0], [3, true, 5], [2, true, 3], [6, false, 6], [8, false, 1]])('%i puertas, corredizas %s, %i cajones', (puertas, corr, cajones) => {
    let antes = 0
    for (let ancho = 80; ancho <= 420; ancho += 0.5) {
      const p = deMed({ largo: ancho, divisiones: 0, puertas, cajones, puertaTipo: corr ? 'corrediza' : 'abatible' })
      expect(p, `${ancho} cm`).toBeGreaterThanOrEqual(antes)
      antes = p
    }
  })
})

describe('por metro y por material', () => {
  it('da los dos, dice cuál va y cuál conviene', () => {
    const x = dosPrecios(est('ropero'), DUENO)!, y = dosPrecios(desdeCero(), DUENO)!
    expect([x.va, y.va]).toEqual(['metro', 'material'])
    expect(x.metro).toBe(8400)
    expect(y.material).toBe(deBase(desdeCero()))
    for (const z of [x, y]) expect(z.mejor).toBe(Math.abs(z.metro - z.material) <= 0.04 * Math.max(z.metro, z.material) ? 'igual' : z.metro > z.material ? 'metro' : 'material')
  })
  it('se cobra como él escoja, en el catálogo, desde cero y por medidas', () => {
    for (const s of [est('ropero'), desdeCero(), setEmpotrado(desdeCero(), true)]) {
      const d = dosPrecios(s, DUENO)!
      for (const cobro of ['metro', 'material'] as const) expect(Math.abs(deBase({ ...s, opts: { ...s.opts, cobro } }) - d[cobro])).toBeLessThanOrEqual(50)
    }
    const d = dosPreciosDe(nuevo({ ...flat, type: 'closet', med: cl({ costados: 2 }) }), DUENO)!
    expect(d.metro).toBe(16800)
    expect(deMed({ costados: 2, cobro: 'material' })).toBe(d.material)
  })
  it('un librero, una alacena o lo guardado de antes no preguntan', () => {
    expect(dosPrecios(est('librero'), DUENO)).toBeUndefined()
    expect(dosPrecios(sellarBase(est('ropero'), 3), DUENO)).toBeUndefined()
  })
})

describe('más alto que la hoja', () => {
  const nada = (ps: { n: string; l: number; a: number; mdf?: boolean }[], que: string) => expect(noCaben(DUENO, ps), que).toEqual([])
  const casos: [string, BaseState][] = [2500, 2600, 2800, 3000].flatMap((alto) => [0, 1, 2].flatMap((maletero): [string, BaseState][] => [
    [`torres ${alto} ${maletero}`, est('closet', { alto, maletero })], [`torres corredizas ${alto} ${maletero}`, est('closet', { alto, maletero, corrediza: 1, torres: 3 })],
    [`ropero ${alto} ${maletero}`, est('ropero', { alto, maletero, ancho: 2400, puertas: 4 })], [`ropero corredizo ${alto} ${maletero}`, est('ropero', { alto, maletero, ancho: 2000, corrediza: 1 })],
    [`corredizo ${alto} ${maletero}`, est('closet_corredizo', { alto, maletero })], [`sencillo ${alto}`, est('closet_sencillo', { alto, puertas: 2 })], [`puertas ${alto}`, est('puertas_closet', { alto })],
  ]))
  it.each(casos)('%s: todo cabe en la hoja', (n, s) => {
    const b = calcBase(s, DUENO).built
    nada(b.pieces, n)
    expect(b.notes.join(' ')).not.toMatch(/no cabe/)
  })
  it('y en 3D también, con las mismas puertas y el mismo precio', () => {
    for (const [n, s] of casos) {
      if (/puertas|sencillo/.test(n)) continue
      const d = toDesign(s, DUENO)
      if ('no' in d) throw new Error(`${n}: ${d.no}`)
      const base = sellarBase(d.base, 4), b = calcBase(base, DUENO).built
      nada(b.pieces, n)
      expect(b.puertas, n).toBe(calcBase(s, DUENO).built.puertas)
      expect(Math.abs(deBase(base) - deBase(s)), n).toBeLessThanOrEqual(50)
    }
  })
  it('puerta completa: 2.44 y el resto de fijo; maletero aparte: 50 cm y sus puertas', () => {
    const p = piezasMed({ alto: 260 }), q = piezasMed({ alto: 260, aparte: true })
    expect(p.find((x) => x.n === 'Puerta')!.l).toBe(2440)
    expect(p.find((x) => x.n === 'Fijo de arriba')!.a).toBe(154)
    expect(q.find((x) => x.n === 'Puerta')!.l).toBe(2090)
    expect(q.find((x) => x.n === 'Puerta de maletero')!.q).toBe(4)
    expect(q.some((x) => x.n === 'Fijo de arriba')).toBe(false)
    const r = calcBase(est('ropero', { alto: 2600, maletero: 2 }), DUENO).built.pieces.filter((x) => /^Puerta/.test(x.n))
    expect(r.map((x) => x.n)).toEqual(['Puerta', 'Puerta de maletero'])
    expect(Math.max(...r.map((x) => x.l))).toBeLessThan(2440)
  })
  it('por medidas y su 3D, de 2.45 a 3 m y hasta 4.20 de largo', () => {
    for (const alto of [245, 260, 300]) for (const largo of [120, 240, 420]) for (const costados of [0, 2]) for (const aparte of [undefined, true] as const) for (const puertaTipo of ['abatible', 'corrediza'] as const) {
      const v = { alto, largo, costados, aparte, puertaTipo, puertas: puertaTipo === 'corrediza' ? Math.ceil(largo / 110) : Math.round(largo / 60), divisiones: largo > 200 ? 1 : 0 }, n = JSON.stringify(v)
      nada(piezasMed(v), n)
      const x = crear3D(nuevo({ ...flat, type: 'closet', med: cl(v) }), { ...cl(v), tv: 4 }, biz)
      if (!x || 'no' in x) throw new Error(`${n}: ${x?.no}`)
      nada(calcBase(x.form.base!, DUENO).built.pieces, n)
      expect(Math.abs(x.ahoraCents - x.antesCents), n).toBeLessThanOrEqual(5000)
    }
  })
  it('en 3D se le pone y se le quita el maletero aparte', () => {
    for (const s of [desdeCero(2400, 2700), setEmpotrado(desdeCero(2400, 2700), true)]) {
      const d = setAparte(s.design!, true, 2400), con = calcBase({ ...s, design: d }, DUENO).built
      expect(maleteroAparte(d)).toBe(true)
      nada(con.pieces, 'aparte')
      expect(con.pieces.some((p) => p.n === 'Fijo de arriba')).toBe(false)
      const sin = calcBase({ ...s, design: setAparte(d, false, 2400) }, DUENO).built
      expect(sin.pieces.some((p) => p.n === 'Fijo de arriba')).toBe(true)
      nada(sin.pieces, 'completa')
    }
  })
})
