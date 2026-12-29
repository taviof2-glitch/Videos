// Arriba de las puertas él escoge: con fijo (y de qué alto), maletero aparte o sin fijo. También en un clóset guardado con las reglas de antes.
import { describe, expect, it } from 'vitest'
import { acomodoDe, buildBase, defaultOpts, templateOf, type BaseState } from './bases'
import type { Tv } from './carpentry'
import { cutList, CLOSET_CASA, type CutSpec } from './cutlist'
import { DESIGN_KEY, leaf, split, type Design } from './design'
import { cambiaCampo, camposFijo, puertaPasada, setEmpotrado } from './designEdit'
import { FIJO } from './altos'
import { DEFAULT_CONFIG as cfg } from './quoter'
import { closetPorMedidas } from './toDesign/closetsCotizados'
import './medidoHoy'

/** Como los que hay en obra: empotrado de 2.60, torre de cajones de 47 y dos puertas grandes. */
const viejo = (alto: number, tv: Tv, empotrado = true): BaseState => {
  const root = split('col', [split('row', [leaf('puerta'), { ...leaf('cajones', 4), interno: true }], [null, 813]), { ...leaf('puertas'), dentro: leaf('tubo2') }], [470, null])
  const s: BaseState = { key: DESIGN_KEY, values: { ancho: 1600, alto, fondo: 570 }, opts: { ...defaultOpts(cfg, templateOf(DESIGN_KEY)), tv }, design: { v: 2, zoclo: 0, fondo: true, root } as Design }
  return empotrado ? setEmpotrado(s, true) : s
}
const L = (s: BaseState) => acomodoDe(s, cfg), fijo = (s: BaseState) => L(s).boxes.filter((b) => b.ref?.part === 'fijo')
const pon = (s: BaseState, k: string, v: string | number | null) => cambiaCampo(s, camposFijo(s).find((c) => c.k === k)!, v)
const cabe = (s: BaseState) => buildBase(s, cfg).pieces.every((p) => Math.max(p.l, p.a) <= 2440.01 && Math.min(p.l, p.a) <= 1220.01)

describe('arriba de las puertas en más de 2.44 m', () => {
  for (const tv of [2, 3, 4, 5] as Tv[]) for (const emp of [true, false]) it(`guardado con las reglas ${tv}${emp ? ', empotrado' : ''}: con fijo todo cabe en la hoja y las puertas quedan parejas`, () => {
    const s = viejo(2600, tv, emp)
    if (tv! < 4) { expect(puertaPasada(L(s))).toBeGreaterThan(2440); expect(camposFijo(s)[0].valor).toBe('sin'); expect(cabe(s)).toBe(false) }
    const r = pon(s, 'fijo_arriba', 'fijo'); expect(r.ok, r.avisos.join()).toBe(true)
    expect(fijo(r.base).length).toBeGreaterThan(0); expect(puertaPasada(L(r.base))).toBe(0); expect(cabe(r.base)).toBe(true)
    expect(buildBase(r.base, cfg).pieces.some((p) => p.n === FIJO)).toBe(true)
    const ps = L(r.base).boxes.filter((b) => b.ref?.part === 'puerta'); expect(new Set(ps.map((b) => Math.round(b.y + b.h))).size).toBe(1)
    const m = pon(r.base, 'fijo_arriba', 'aparte'); expect(m.ok, m.avisos.join()).toBe(true); expect(fijo(m.base)).toHaveLength(0); expect(cabe(m.base)).toBe(true); expect(camposFijo(m.base)[0].valor).toBe('aparte')
    const f = pon(m.base, 'fijo_arriba', 'fijo'); expect(f.ok, f.avisos.join()).toBe(true); expect(fijo(f.base).length).toBeGreaterThan(0)
  })
  it('el alto del fijo se cambia y regresa a automático', () => {
    const s = pon(viejo(2600, 3), 'fijo_arriba', 'fijo').base, solo = fijo(s)[0].h, r = pon(s, 'fijo_alto', 300)
    expect(r.ok, r.avisos.join()).toBe(true); expect(Math.round(fijo(r.base)[0].h)).toBe(300); expect(buildBase(r.base, cfg).pieces.find((p) => p.n === FIJO)!.a).toBe(300)
    expect(fijo(pon(r.base, 'fijo_alto', null).base)[0].h).toBeCloseTo(solo, 1)
    expect(pon(s, 'fijo_alto', 50).ok).toBe(false)
  })
  it('sin fijo solo cuando las puertas caben; si no, dice por qué', () => {
    const alto = viejo(2600, 5), no = pon(alto, 'fijo_arriba', 'sin'); expect(no.ok).toBe(false); expect(no.avisos.join()).toMatch(/hoja mide 244 cm/); expect(no.base).toBe(alto)
    const justo = viejo(2450, 5); expect(fijo(justo).length).toBeGreaterThan(0)
    const si = pon(justo, 'fijo_arriba', 'sin'); expect(si.ok, si.avisos.join()).toBe(true); expect(fijo(si.base)).toHaveLength(0); expect(cabe(si.base)).toBe(true)
    // Si luego crece y ya no caben, el fijo regresa solo.
    expect(fijo({ ...si.base, values: { ...si.base.values, alto: 2700 } }).length).toBeGreaterThan(0)
  })
  it('lo que no pasa de 2.44, o no lleva puertas, no pregunta', () => {
    expect(camposFijo(viejo(2400, 5))).toEqual([])
    const s = viejo(2600, 5); expect(camposFijo({ ...s, design: { ...s.design!, root: leaf('repisas', 4) } })).toEqual([])
  })
  it('por medidas: sin fijo si caben, y el 3D sale igual', () => {
    const c = { ...CLOSET_CASA, alto: 245, tv: 5 } as CutSpec, tiene = (x: CutSpec) => cutList(x).some((p) => p.name === FIJO)
    expect(tiene(c)).toBe(true); expect(tiene({ ...c, sinFijo: true })).toBe(false); expect(tiene({ ...c, alto: 260, sinFijo: true })).toBe(true)
    const d = closetPorMedidas({ ...c, sinFijo: true }, cfg, { tv: 5 }); if ('no' in d) throw new Error(d.no); expect(fijo(d.base)).toHaveLength(0)
  })
})
