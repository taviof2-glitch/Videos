// Todo lo que pasa de 2.44 m lleva fijo arriba y todas sus puertas de arriba terminan a la misma altura, también la de la torre de cajones.
import { describe, expect, it } from 'vitest'
import { acomodoDe, buildBase, calcBase, defaultOpts, defaultValues, templateOf, TEMPLATES, type BaseState } from './bases'
import { sellarBase, type Tv } from './carpentry'
import { cajonera, DESIGN_KEY, DESIGN_PRESETS, leaf, split, type Design, type DNode } from './design'
import { setAparte } from './designEdit'
import { FIJO } from './altos'
import { DEFAULT_CONFIG as cfg } from './quoter'
import { toDesign } from './toDesign'
import { cutList, CLOSET_CASA } from './cutlist'
import './medidoHoy'

const mueble = (design: Design, alto: number, ancho = 1600, tv: Tv = 5): BaseState => sellarBase({ key: DESIGN_KEY, values: { ancho, alto, fondo: 600 }, opts: defaultOpts(cfg, templateOf(DESIGN_KEY)), design }, tv)
const caja = (root: DNode, x: Partial<Design> = {}): Design => ({ v: 2, zoclo: 80, fondo: true, frentes: 'dentro', root, ...x })
const de = (s: BaseState, part: string) => acomodoDe(s, cfg).boxes.filter((b) => b.ref?.part === part)
const cima = (b: { y: number; h: number }) => Math.round(b.y + b.h)
const parejo = (s: BaseState, que: string) => {
  const f = de(s, 'fijo'), abajo = [...new Set(f.map((b) => Math.round(b.y)))]
  expect(f.length, `${que}: lleva fijo`).toBeGreaterThan(0)
  expect(abajo.length, `${que}: una sola línea`).toBe(1)
  const arriba = de(s, 'puerta').filter((b) => cima(b) > abajo[0] - 40)
  expect(arriba.length, que).toBeGreaterThan(0)
  expect([...new Set(arriba.map(cima))], `${que}: parejas`).toHaveLength(1)
  expect(Math.max(...arriba.map((b) => b.h)), que).toBeLessThanOrEqual(2440.01)
  expect(buildBase(s, cfg).pieces.some((p) => p.n === FIJO), que).toBe(true)
  return f
}

describe('más de 2.44 m: fijo siempre y puertas parejas', () => {
  const ALTOS = [2450, 2500, 2520, 2600, 2800, 3000]
  it('los modelos del diseñador', () => {
    for (const p of DESIGN_PRESETS.filter((x) => /Closet Houselite|Ropero|3 torres|Despensero/.test(x.name))) for (const h of ALTOS) parejo(mueble(p.make(), h, p.v.ancho), `${p.name} ${h}`)
  })
  it('todo el catálogo que lleva puertas hasta arriba, y el despiece dice lo mismo que el dibujo', () => {
    let vistos = 0
    for (const t of TEMPLATES) for (const alto of ALTOS) {
      const v = defaultValues(t); if (!(v.alto >= 1500)) continue
      const s = sellarBase({ key: t.key, values: { ...v, alto }, opts: defaultOpts(cfg, t) }, 5), d = toDesign(s, cfg)
      if ('no' in d || !de(d.base, 'puerta').some((b) => cima(b) > 2000)) continue
      parejo(d.base, `${t.key} ${alto}`); vistos++
      const suman = (x: BaseState) => buildBase(x, cfg).pieces.filter((p) => p.n === FIJO).reduce((a, p) => a + p.l * p.a * p.q, 0)
      expect(suman(s), t.key).toBeCloseTo(suman(d.base), -3)
    }
    expect(vistos).toBeGreaterThan(40)
  })
  it('una torre sola con cajones deja su puerta en la misma línea que una puerta larga', () => {
    for (const h of ALTOS) {
      const torre = mueble(caja(cajonera(3, 2, 0)), h, 500), larga = mueble(caja(leaf('puertas')), h, 1000)
      expect(cima(parejo(torre, `torre ${h}`)[0] && de(torre, 'puerta')[0]), `${h}`).toBe(cima(parejo(larga, `larga ${h}`)[0] && de(larga, 'puerta')[0]))
    }
  })
  it('la corrediza, la de vidrio y la que sube siguen la línea y el fijo es una sola tira', () => {
    for (const h of [2500, 2600, 2800]) {
      const corr = { ...leaf('puertas'), corrediza: true as const }, s = mueble(caja(split('col', [cajonera(3, 2, 0), corr], [470, null])), h, 2000)
      const f = de(s, 'fijo'), abren = de(s, 'puerta').filter((b) => b.corre == null), corren = de(s, 'puerta').filter((b) => b.corre != null)
      expect(f.length, `${h}`).toBe(1); expect(Math.round(f[0].w), `${h}`).toBeGreaterThan(1950)
      expect(cima(abren[0])).toBe(Math.round(f[0].y) - 3)
      for (const b of corren) { expect(cima(b)).toBeLessThan(f[0].y); expect(b.h).toBeLessThanOrEqual(2440) }
      parejo(mueble(caja(split('col', [leaf('puerta'), { ...leaf('puerta'), vidrio: true as const }])), h), `vidrio ${h}`)
    }
  })
  it('varias cajas juntas comparten la línea', () => {
    const c = (id: string, x: number, w: number, root: DNode, zoclo: number) => ({ id, x, y: 0, z: 0, w, h: 2600, d: 600, design: caja(root, { zoclo }) })
    const s = mueble({ ...caja(leaf()), sinCaja: true, cuerpos: [c('a', 0, 500, cajonera(3, 2, 0), 0), c('b', 500, 1000, leaf('puertas'), 100)] } as Design, 2600, 1500)
    expect(parejo(s, 'cajas').length).toBe(2)
  })
  it('hasta 2.44 no lleva, y el maletero aparte conserva sus puertas', () => {
    for (const h of [2000, 2440]) expect(de(mueble(DESIGN_PRESETS[0].make(), h), 'fijo')).toHaveLength(0)
    const ap = mueble(setAparte(DESIGN_PRESETS[0].make(), true, 1600), 2600)
    expect([de(ap, 'fijo').length, de(ap, 'puerta').length]).toEqual([0, 6])
  })
  it('por medidas sale igual, y el precio por metro no se mueve', () => {
    for (const alto of [245, 250, 260, 280]) {
      const p = cutList({ ...CLOSET_CASA, alto, tv: 5 })
      expect(p.some((x) => x.name === FIJO), `${alto}`).toBe(true)
    }
    const s = (tv: Tv) => mueble(DESIGN_PRESETS[0].make(), 2450, 1600, tv)
    expect(calcBase(s(5), cfg).precio).toBe(calcBase(s(4), cfg).precio)
  })
  it('lo guardado con las reglas de antes no cambia', () => {
    const s = mueble({ ...DESIGN_PRESETS[3].make() }, 2500, 1200, 4)
    expect(de(s, 'fijo')).toHaveLength(0)
  })
})
