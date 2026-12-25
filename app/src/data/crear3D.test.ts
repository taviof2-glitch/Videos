import { describe, expect, it } from 'vitest'
import { acomodoDe, buildBase, calcBase, cubiertaDe } from './bases'
import { DESIGN_KEY, gruesoCubierta } from './design'
import { cambiaCampo, piezaDe } from './designEdit'
import { azar, revisa } from './toDesign/revisa.testutil'
import { calcQuote, DEFAULT_DESK, DEFAULT_FORM, DEFAULT_SIMPLE, DESK_KEY, NIDO_KEY, quoterSettings, SIMPLE_KEY, type QuoterForm } from './quoter'
import { cutList, DEFAULT_SPECS, type CutSpec } from './cutlist'
import { DEFAULT_NIDO } from './nido'
import type { Business } from './types'
import { crear3D, sinPiezas } from './crear3D'

const b = { id: 'b', name: 'Taller' } as Business, { cfg, types, mats, over } = quoterSettings(b)
const f = (x: Partial<QuoterForm>): QuoterForm => ({ ...DEFAULT_FORM, tv: 3, ...x })
const precio = (x: QuoterForm) => calcQuote(cfg, types, x, mats, over).priceCents

describe('crear el 3D de lo que se cotizó sin piezas', () => {
  const casos: [string, QuoterForm][] = [
    ['clóset por metro', f({ type: 'closet', q: 2 })],
    ['clóset sencillo', f({ type: SIMPLE_KEY, simple: DEFAULT_SIMPLE })],
    ['escritorio', f({ type: DESK_KEY, desk: DEFAULT_DESK })],
    ['base de cama', f({ type: NIDO_KEY, nido: { ...DEFAULT_NIDO, individual: false, cajones: 0 } })],
  ]
  it.each(casos)('%s: queda en piezas que caben, avisa y dice el precio que de verdad da', (_n, form) => {
    expect(sinPiezas(form)).toBe(true)
    const antes = structuredClone(form), x = crear3D(form, undefined, b)!
    if ('no' in x) throw new Error(x.no)
    expect(form).toEqual(antes)
    const base = x.form.base!, L = acomodoDe(base, cfg)
    expect(base.key).toBe(DESIGN_KEY); expect(L.ok).toBe(true); expect(L.faltas).toEqual([]); expect(buildBase(base, cfg).pieces.length).toBeGreaterThan(2)
    expect([x.antesCents, x.ahoraCents]).toEqual([precio(form), precio(x.form)])
  })
  it('el clóset completo por metro sigue valiendo por metro', () => {
    const x = crear3D(casos[0][1], undefined, b)!; if ('no' in x) throw new Error(x.no); expect(x.ahoraCents).toBe(x.antesCents)
  })
  it('la cama que saca otra con ruedas dice por qué no', () => { const x = crear3D(f({ type: NIDO_KEY, nido: { ...DEFAULT_NIDO, individual: true } }), undefined, b)!; expect('no' in x && x.no).toMatch(/ruedas/) })
  it('el clóset por medidas conserva su ancho y su precio por metro', () => {
    const med = { ...DEFAULT_SPECS.closet, puertas: 4, tv: 3 as const }, x = crear3D(f({ type: 'closet', q: 1, med }), med, b)!; if ('no' in x) throw new Error(x.no)
    expect(x.form.base!.values.ancho).toBe(med.largo * 10); expect(acomodoDe(x.form.base!, cfg).faltas).toEqual([]); expect(x.ahoraCents).toBe(x.antesCents)
  })
  it('conserva sus extras y las piezas iguales', () => {
    const x = crear3D({ ...casos[2][1], q: 2, xmat: 500, km: 30 }, undefined, b)!; if ('no' in x) throw new Error(x.no)
    expect(x.form.base!.opts.iguales).toBe(2); expect(x.form.km).toBe(30); expect(x.form.xmat).toBeGreaterThanOrEqual(500)
  })
  it('lo que ya tiene piezas no lo ofrece', () => {
    const x = crear3D(casos[2][1], undefined, b)!; if ('no' in x) throw new Error(x.no)
    expect(crear3D(x.form, undefined, b)).toBeUndefined()
  })
  const kinds = [['cocina_inf', 'bajo'], ['cocina_sup', 'alacena'], ['tv', 'tv'], ['librero', 'librero'], ['bano', 'bano'], ['barra', 'barra']] as const
  it.each(kinds)('%s por medidas: mide lo mismo y lleva sus mismas puertas y cajones a cualquier medida, o dice por qué no', (type, kind) => {
    const r = azar(17), n = (a: number, c: number) => Math.round(a + r() * (c - a))
    let bien = 0
    for (let q = 0; q < 60; q++) {
      const m = DEFAULT_SPECS[kind], med = { ...m, tv: 3 as const, ...(q && { largo: n(50, 300), alto: Math.round(m.alto * (0.9 + r() / 2)), fondo: n(28, 60), puertas: n(0, 4), cajones: r() < 0.5 ? 0 : n(1, 4), entrepanos: n(0, 4), divisiones: n(0, 2) }) }
      const form = f({ type, q: 1, med, cub: r() < 0.5 }), x = crear3D(form, med, b)!, que = JSON.stringify([med, form.cub])
      if ('no' in x) { expect(q, x.no).toBeGreaterThan(0); expect(x.no.length, que).toBeGreaterThan(20); continue }
      bien++
      const base = x.form.base!, van = (re: RegExp) => cutList(med).filter((p) => re.test(p.name)).reduce((a, p) => a + p.qty, 0), L = revisa(base, que)
      expect([base.values.ancho, base.values.fondo], que).toEqual([med.largo * 10, med.fondo * 10])
      expect(base.values.alto - gruesoCubierta(base.design!.cubierta, 15), que).toBe(med.alto * 10)
      expect([L.puertas, L.cajones], que).toEqual([van(/^Puerta/), van(/^Frente de cajón/)])
      expect(!!cubiertaDe(base), que).toBe(form.cub && (type === 'cocina_inf' || type === 'barra'))
    }
    expect(bien).toBeGreaterThan(35)
  })
  it('los bajos de cocina siguen valiendo por metro y un cajón o una puerta de más los mueve', () => {
    for (const cub of [false, true]) for (const q of [1, 1.8, 3]) {
      const x = crear3D(f({ type: 'cocina_inf', q, cub }), undefined, b)!; if ('no' in x) throw new Error(x.no)
      expect(Math.abs(x.ahoraCents / x.antesCents - 1), `${q} ${cub} ${x.antesCents} ${x.ahoraCents}`).toBeLessThan(0.01)
    }
    const con = (med: Partial<CutSpec>) => { const m = { ...DEFAULT_SPECS.bajo, tv: 3 as const, ...med }, x = crear3D(f({ type: 'cocina_inf', q: 1, med: m }), m, b)!; if ('no' in x) throw new Error(x.no); return x }
    const solo = con({}), caj = con({ cajones: 3 })
    expect(caj.ahoraCents).toBeGreaterThan(solo.ahoraCents)
    expect(Math.abs(caj.ahoraCents / caj.antesCents - 1), `${caj.antesCents} ${caj.ahoraCents}`).toBeLessThan(0.12)
    // Editado: con una repisa menos baja y no se vuelve de precio por hoja.
    const rep = acomodoDe(solo.form.base!).boxes.find((y) => y.ref?.part === 'repisa')!, c = piezaDe(solo.form.base!, rep.ref!)!.campos.find((y) => y.k === 'repisas')!, sin = cambiaCampo(solo.form.base!, c, 0).base
    expect(calcBase(sin, cfg).porMetro).toBe(true)
    expect(calcBase(sin, cfg).precio!).toBeLessThan(calcBase(solo.form.base!, cfg).precio!)
  })
  it('un bajo más ancho nunca sale más barato ni más angosto más caro', () => {
    for (const largo of [100, 120, 200, 240]) {
      const med = { ...DEFAULT_SPECS.bajo, tv: 3 as const, largo }, x = crear3D(f({ type: 'cocina_inf', q: 1, med }), med, b)!; if ('no' in x) throw new Error(x.no)
      const base = x.form.base!, p = [-20, -1, 0, 1, 5, 20, 40, 100].map((cm) => calcBase({ ...base, values: { ...base.values, ancho: (largo + cm) * 10 } }, cfg).precio!)
      p.slice(1).forEach((y, i) => expect(y, `${largo}: ${p.map(Math.round)}`).toBeGreaterThan(p[i]))
    }
  })
  it('el clóset por metro cotizado sin fondo se arma sin fondo', () => {
    const x = crear3D(f({ type: 'closet', q: 2, sinFondo: true }), undefined, b)!; if ('no' in x) throw new Error(x.no)
    expect(x.form.base!.design!.fondo).toBe(false); expect(buildBase(x.form.base!, cfg).pieces.some((p) => p.n === 'Fondo')).toBe(false)
  })
  it('dice cuántas divisiones se quedan fuera y si se cotizó por medidas o por metro', () => {
    const med = { ...DEFAULT_SPECS.bajo, tv: 3 as const, largo: 180, cajones: 3, divisiones: 1 }, x = crear3D(f({ type: 'cocina_inf', q: 1, med }), med, b)!; if ('no' in x) throw new Error(x.no)
    const lleva = acomodoDe(x.form.base!, cfg).boxes.filter((y) => y.ref?.part === 'division').length, eran = cutList(med).filter((p) => /^División/.test(p.name)).reduce((a, p) => a + p.qty, 0)
    expect(lleva).toBeLessThan(eran)
    expect(x.avisos).toContain(`Divisiones: por medidas llevaba ${eran}, en 3D lleva ${lleva}.`)
    expect(x.avisos[0]).toMatch(/^Se cotizó por medidas/)
    const m = crear3D(f({ type: 'cocina_inf', q: 2 }), undefined, b)!; expect('no' in m ? m.no : m.avisos[0]).toMatch(/^Se cotizó por metro/)
  })
  it('dos clósets por medidas iguales siguen siendo dos', () => {
    const med = { ...DEFAULT_SPECS.closet, tv: 3 as const }, x = crear3D(f({ type: 'closet', q: 2, med }), med, b)!; if ('no' in x) throw new Error(x.no)
    expect(x.form.base!.opts.iguales).toBe(2); expect(Math.abs(x.ahoraCents - x.antesCents)).toBeLessThanOrEqual(5000)
  })
})
