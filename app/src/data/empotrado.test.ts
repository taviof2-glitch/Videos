import { describe, expect, it } from 'vitest'
import { acomodoDe, calcBase, defaultOpts, templateOf, type BaseState } from './bases'
import { sellarBase } from './carpentry'
import { cambiaCampo, camposCasco, desdeCero, piezaDe, ponAlMueble, setEmpotrado } from './designEdit'
import { conMuros, DESIGN_KEY, leaf, split, type Design } from './design'
import { llevaAcc } from './jobs'
import { DEFAULT_CONFIG as cfg } from './quoter'
import { assemblySteps, drillPlans, type ShopData } from './workshop'

const base = (design: Design, ancho = 1800, alto = 2400, fondo = 600): BaseState => ({ key: DESIGN_KEY, values: { ancho, alto, fondo }, opts: defaultOpts(cfg, templateOf(DESIGN_KEY)), design })
const closet = (): Design => ({ v: 2, zoclo: 80, fondo: true, root: { ...split('row', [leaf(), split('col', [split('row', [leaf('repisas', 2), leaf('cajones', 3)], [null, 700]), leaf('tubo')])], [350, null]), maletero: true } })
const emp = (d = closet()) => setEmpotrado(base(d), true)
const pza = (s: BaseState, n: RegExp) => acomodoDe(s, cfg).pieces.filter((p) => n.test(p.n))
const precio = (s: BaseState) => calcBase(sellarBase(s, 3), cfg).precio

describe('clóset empotrado', () => {
  it('solo lleva su marco: ni laterales, ni techo, ni base, ni fondo, ni zoclo', () => {
    const L = acomodoDe(emp(), cfg)
    expect(L.faltas).toEqual([]); expect(L.ok).toBe(true)
    expect(L.pieces.map((p) => p.n).filter((n) => /^(Lateral|Techo|Base|Zoclo|Fondo)(?! de caj)/.test(n))).toEqual([])
    expect(pza(emp(), /^Marco/)).toEqual([{ n: 'Marco de lado', l: 2400, a: 70, q: 2, e: 'D---' }, { n: 'Marco de arriba', l: 1770, a: 70, q: 1, e: 'D---' }])
  })
  it('lo de adentro llega al muro; lo fijo llega al frente con su saque y los cajones llevan costado', () => {
    const s = emp(), L = acomodoDe(s, cfg)
    // El hueco mide 1800: el maletero va de muro a muro; la división, hasta abajo del maletero.
    expect(pza(s, /^Maletero/)).toMatchObject([{ n: 'Maletero (con saque)', l: 1800, a: 600 }])
    expect(pza(s, /^División/)).toMatchObject([{ n: 'División vertical', l: 2400 - 15 - 350 - 15, a: 600 }])
    const div = L.boxes.find((b) => b.ref?.part === 'division')!, rep = L.boxes.find((b) => b.ref?.part === 'repisa')!, tubo = L.boxes.find((b) => b.ref?.part === 'tubo')!
    expect([rep.x, rep.x + rep.w, rep.z + rep.d]).toEqual([1, div.x - 1, 530])
    expect([tubo.x, tubo.x + tubo.w]).toEqual([div.x + 15, 1800])
    expect(pza(s, /^Costado contra/)).toEqual([{ n: 'Costado contra el muro', l: 700, a: 530, q: 1, e: '----' }])
    expect(L.notes.join(' ')).toMatch(/1\.5 cm × 7 cm/)
  })
  it('con corredizas lo de adentro queda atrás del riel y no lleva saque', () => {
    const s = emp({ v: 2, zoclo: 0, fondo: true, root: { ...leaf('puertas', 2), corrediza: true, dentro: split('col', [leaf('repisas', 3), leaf('tubo')]) } }), L = acomodoDe(s, cfg)
    expect(L.faltas).toEqual([]); expect(L.pieces.some((p) => /saque/.test(p.n))).toBe(false)
    // Doble J: el vano entre marcos menos 5 cm de alto y la mitad más 5 cm de ancho.
    expect(pza(s, /^Hoja/)).toMatchObject([{ l: 2385 - 50, a: 1770 / 2 + 50, q: 2 }])
  })
  it('la puerta libra el piso y el techo, y las bases de sus bisagras quedan a su altura', () => {
    const s = emp({ v: 2, zoclo: 0, fondo: true, root: split('col', [leaf('puertas', 2), leaf('puertas', 2)]) }), L = acomodoDe(s, cfg), p = L.boxes.find((b) => b.ref?.part === 'puerta')!
    expect([p.y, p.y + p.h]).toEqual([10, 2395])
    const ds = drillPlans(L.pieces), puerta = ds.find((d) => d.name === 'Puerta')!, marco = ds.find((d) => d.name === 'Marco de lado')!, div = ds.find((d) => /^División/.test(d.name))!
    expect(marco.holes.map((h) => h.x)).toEqual(puerta.holes.map((h) => h.x + 5)); expect(div.holes.map((h) => h.x)).toEqual(marco.holes.map((h) => h.x))
  })
  it('las bisagras caen en su lugar con maletero, y si la puerta no llega arriba no se marcan mal', () => {
    for (const alto of [350, 100]) {
      const L = acomodoDe(emp({ v: 2, zoclo: 0, fondo: true, root: { ...split('row', [leaf(), split('col', [leaf('puertas', 2), leaf('puertas', 2)])], [alto, null]), maletero: true } }), cfg)
      const ds = drillPlans(L.pieces), cups = ds.find((d) => d.name === 'Puerta')!.holes.map((h) => h.x), div = L.boxes.find((b) => b.ref?.part === 'division')!, p = L.boxes.find((b) => b.ref?.part === 'puerta')!, baja = div.y + div.h - p.y - p.h
      const xs = ds.find((d) => /^División/.test(d.name))!.holes.map((h) => h.x); expect(xs).toHaveLength(cups.length); xs.forEach((x, i) => expect(Math.abs(x - cups[i] - baja)).toBeLessThan(1))
      expect(ds.find((d) => d.name === 'Marco de lado')!.holes).toEqual([])
    }
  })
  it('vale lo mismo por metro que con su caja, y al quitarlo regresa igual', () => {
    const o = { ...closet(), origen: { key: 'cot_closet', values: {}, opts: defaultOpts(cfg, templateOf(DESIGN_KEY)) } }, s = base(o)
    expect(precio(emp(o))).toBeCloseTo(precio(s)!, 2)
    expect(setEmpotrado(emp(o), false).design).toEqual({ ...o, zoclo: 80, fondo: true })
    // El que arma desde cero también va por metro en cuanto es empotrado.
    expect(precio(emp())).toBeCloseTo(precio(s)!, 2)
  })
  it('más ancho el marco no cambia el precio, solo la pieza', () => {
    const s = emp(), c = camposCasco(s, cfg).find((x) => x.k === 'marco')!, r = cambiaCampo(s, c, 100, cfg)
    expect(r.ok).toBe(true); expect(pza(r.base, /^Marco de lado/)[0].a).toBe(100); expect(precio(r.base)).toBeCloseTo(precio(s)!, 2)
  })
  it('se ofrece en clósets y en lo alto de cero, no en un buró ni en una cocina', () => {
    const hay = (s: BaseState) => camposCasco(s, cfg).some((c) => c.k === 'empotrado')
    expect(hay(base(closet()))).toBe(true); expect(hay(base(closet(), 600, 700, 400))).toBe(false)
    expect(hay(base({ ...closet(), origen: { key: 'alacena', values: {}, opts: defaultOpts(cfg, templateOf(DESIGN_KEY)) } }))).toBe(false)
  })
  it('se toca el marco y dice qué es; no deja ponerle patas ni cubierta', () => {
    expect(piezaDe(emp(), { part: 'lateral', i: 0 }, cfg)?.nombre).toBe('Marco de lado'); expect(piezaDe(emp(), { part: 'techo' }, cfg)?.campos.map((c) => c.k)).toContain('marco')
    for (const q of ['cubierta', 'zoclo', 'patas', 'ruedas']) expect(ponAlMueble(emp(), q, cfg).ok).toBe(false)
  })
  it('con patas de madera se quitan y el hueco mide el alto total', () => {
    const s = base(closet()), p: BaseState = { ...s, values: { ...s.values, alto: 2200 }, opts: { ...s.opts, apoyo: 'madera', patas: 200 } }
    expect(setEmpotrado(p, true).values.alto).toBe(2400)
    const r = setEmpotrado(setEmpotrado(p, true), false); expect(r.values).toEqual(p.values); expect(r.opts).toEqual(p.opts)
    const w: BaseState = { ...s, opts: { ...s.opts, apoyo: 'ruedas' } }; expect(setEmpotrado(setEmpotrado(w, true), false).opts).toEqual(w.opts)
  })
  it('de cero, un teléfono viejo y la hoja de armado', () => {
    const s = desdeCero(base(closet()), { ancho: 1800, total: 2400, fondo: 600, empotrado: true })
    expect(acomodoDe(s, cfg).pieces).toHaveLength(2)
    expect(llevaAcc({ quoter: { base: s } } as never)).toBe(true)
    const L = acomodoDe(emp(), cfg), pasos = assemblySteps({ pieces: L.pieces, hw: L.hw, puertas: 0, cajones: 3 } as unknown as ShopData)
    expect(pasos.map((x) => x.title)).toContain('Pon el marco'); expect(pasos.find((x) => x.title === 'Pon el marco')!.pieces).toHaveLength(3)
  })
  it('los muros solo se dibujan', () => {
    const L = acomodoDe(emp(), cfg)
    expect(conMuros(L.boxes, emp().design, 1800, 2400, 600)).toHaveLength(L.boxes.length + 3); expect(conMuros(L.boxes, closet(), 1800, 2400, 600)).toBe(L.boxes)
  })
})
