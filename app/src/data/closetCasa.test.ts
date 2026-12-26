// El clóset de la casa: cajonera de 50, puertas grandes con dos tubos y el fijo corrido arriba de 2.44 m.
import { describe, expect, it } from 'vitest'
import { acomodoDe, buildBase, calcBase, closetDe, defaultOpts, templateOf, type BaseState } from './bases'
import { sellarBase } from './carpentry'
import { CLOSET_CASA, closetLayout, comoCasa, puertasCasa, cutList, DEFAULT_SPECS, type CutSpec } from './cutlist'
import { cambiaMedidas, setAparte, setEmpotrado, setMaletero, maleteroAparte } from './designEdit'
import { DESIGN_KEY, DESIGN_PRESETS, type Design, type Leaf, type Split } from './design'
import { calcQuote, DEFAULT_CONFIG, DEFAULT_FORM, DEFAULT_TYPES, type QuoterForm } from './quoter'
import { crear3D } from './crear3D'
import { FIJO } from './altos'
import { revisa } from './toDesign/revisa.testutil'
import type { Business } from './types'

const cfg = DEFAULT_CONFIG, biz = { id: 'b', name: 'T' } as Business
const modelo = (v = {}, d: Design = DESIGN_PRESETS[0].make()): BaseState => sellarBase({ key: DESIGN_KEY, values: { ...DESIGN_PRESETS[0].v, ...v }, opts: { ...defaultOpts(cfg, templateOf(DESIGN_KEY)), tv: 4 }, design: d }, 4)
const de = (s: BaseState, part: string) => acomodoDe(s, cfg).boxes.filter((b) => b.ref?.part === part).sort((a, b) => a.x - b.x)
const alto = (b: { y: number; h: number }) => Math.round(b.y + b.h)
const pesos = (f: QuoterForm) => calcQuote(cfg, DEFAULT_TYPES, f).priceCents

describe('el modelo del diseñador', () => {
  it('lleva una puerta sobre 3 cajones, dos puertas grandes, 2 tubos y un solo fijo a todo lo ancho', () => {
    const s = modelo(), p = de(s, 'puerta'), f = de(s, 'fijo'), L = revisa(s, 'modelo')
    expect([p.length, L.cajones, de(s, 'tubo').length, f.length]).toEqual([3, 3, 2, 1])
    expect(new Set(p.map(alto)).size).toBe(1)
    expect(Math.max(...p.map((b) => b.h))).toBeCloseTo(2440, 0)
    expect(f[0].x).toBeCloseTo(p[0].x, 0); expect(f[0].x + f[0].w).toBeCloseTo(p[2].x + p[2].w, 0)
    expect(Math.round(f[0].y)).toBe(alto(p[0]) + 3)
    expect(buildBase(s, cfg).pieces.filter((x) => x.n === FIJO).map((x) => x.q)).toEqual([1])
    expect(calcBase(s, cfg).precio).toBeCloseTo(cfg.closetMl * 1.6, 0)
  })
  it('la cajonera sigue de 50 al cambiar el ancho y la línea sigue pareja a cualquier alto', () => {
    for (const ancho of [1200, 1540, 1700]) for (const h of [2300, 2440, 2470, 2500, 2600, 2800, 2950]) {
      const r = cambiaMedidas(modelo(), { ancho, total: h }), s = r.base, que = `${ancho}×${h}`
      expect([s.values.ancho, s.values.alto], que).toEqual([ancho, h])
      expect(Math.round(de(s, 'division')[0].x + 15), que).toBe(500)
      const p = de(s, 'puerta'); revisa(s, que)
      expect(new Set(p.map(alto)).size, que).toBe(1); expect(Math.max(...p.map((b) => b.h)), que).toBeLessThanOrEqual(2440.01)
      expect(de(s, 'fijo').length, que).toBe(h > 2460 ? 1 : 0)
    }
  })
  it('se le quita y pone el maletero, va aparte sobre sus puertas y se desempotra', () => {
    const s = modelo(), sin = setMaletero(s.design!, false), con = setMaletero(sin, true), ap = setAparte(s.design!, true, 1600)
    const tablas = (d: Design) => acomodoDe(modelo({}, d), cfg).boxes.filter((b) => b.name === 'Maletero').length
    expect([tablas(s.design!), tablas(sin), tablas(con), tablas(ap)]).toEqual([2, 0, 2, 1])
    const x = modelo({}, ap), p = de(x, 'puerta'); revisa(x, 'aparte')
    expect(maleteroAparte(ap)).toBe(true); expect(maleteroAparte(setAparte(ap, false, 1600))).toBe(false)
    expect([p.length, de(x, 'fijo').length, new Set(p.map((b) => Math.round(b.x))).size]).toEqual([6, 0, 3])
    expect(closetDe(x)!.puertas).toBe(3)
    const y = setEmpotrado(s, false); revisa(y, 'con paredes'); expect(de(y, 'fijo').length).toBe(1)
  })
})

describe('crear su 3D sale como el de la casa', () => {
  it.each([1, 1.2, 1.5, 1.54, 1.6, 2, 2.4, 2.7, 3, 3.6, 4.5])('%f m por metro: mismo precio, cajonera de 50 y puertas parejas', (q) => {
    for (const paredes of [undefined, 1, 2] as const) {
      const form: QuoterForm = { ...DEFAULT_FORM, type: 'closet', q, tv: 4, ...(paredes && { paredes }) }, r = crear3D(form, undefined, biz)!, que = `${q} ${paredes}`
      if ('no' in r) throw new Error(`${que}: ${r.no}`)
      const s = r.form.base!, p = de(s, 'puerta'); revisa(s, que)
      expect(pesos(r.form), que).toBe(pesos(form)); expect(s.values.alto, que).toBe(2600)
      expect(Math.round(p[0].w), que).toBeGreaterThan(480); expect(Math.round(p[0].w), que).toBeLessThan(502)
      expect(new Set(p.map(alto)).size, que).toBe(1); expect(Math.max(...p.map((b) => b.w)), que).toBeLessThan(612)
      expect(de(s, 'fijo').reduce((a, b) => a + b.w, 0), que).toBeGreaterThan(q * 1000 - 40)
      expect(de(s, 'tubo').length, que).toBeGreaterThan(0)
    }
  })
  it.each([[{ largo: 160, alto: 260, puertas: 3, cajones: 3, divisiones: 0, entrepanos: 2 }], [{ largo: 160, alto: 260, puertas: 3, cajones: 3, divisiones: 0, entrepanos: 2, aparte: true as const }], [{ largo: 300, alto: 255, puertas: 6, cajones: 3, divisiones: 1, entrepanos: 1 }], [{ largo: 200, alto: 240, puertas: 4, cajones: 3, divisiones: 0, entrepanos: 1, maletero: false }]])('por medidas %j: sus mismos conteos y precio', (v) => {
    const med: CutSpec = { ...DEFAULT_SPECS.closet, tv: 4, ...v }, form: QuoterForm = { ...DEFAULT_FORM, type: 'closet', q: 1, tv: 4, med }, r = crear3D(form, med, biz)!
    if ('no' in r) throw new Error(r.no)
    const s = r.form.base!, p = de(s, 'puerta'); revisa(s, JSON.stringify(v))
    expect(Math.abs(pesos(r.form) - pesos(form))).toBeLessThanOrEqual(5000)
    expect(p.some((b) => b.h < 1700 && b.h > 900)).toBe(true); expect(de(s, 'cajon').every((b) => b.w > 480 && b.w < 502)).toBe(true)
    expect(de(s, 'tubo').length).toBe(2); expect(closetDe(s)!.puertas).toBe(med.puertas)
  })
  it('la torre con cajones de lo nuevo mide 50; la de antes, 60', () => {
    expect([closetLayout({ largo: 240, divisiones: 1, tv: 4 }).ancho, closetLayout({ largo: 240, divisiones: 1, tv: 3 }).ancho]).toEqual([50, 60])
  })
})

describe('el despiece por medidas va igual que su 3D', () => {
  it.each([[{}], [{ aparte: true as const }], [{ largo: 300, puertas: 6, divisiones: 1 }]])('%j', (v) => {
    const med: CutSpec = { ...CLOSET_CASA, tv: 4, ...v }, r = crear3D({ ...DEFAULT_FORM, type: 'closet', q: 1, tv: 4, med }, med, biz)!
    if ('no' in r) throw new Error(r.no)
    const corte = cutList(med), van = (re: RegExp) => corte.filter((p) => re.test(p.name)).flatMap((p) => Array(p.qty).fill([Math.max(p.largo, 0) * 10, p.ancho * 10]) as number[][]), s = r.form.base!
    const cerca = (a: number[][], b: number[][]) => { const o = (x: number[][]) => x.map((p) => [...p].sort((m, n) => m - n)).sort((p, q) => p[0] - q[0] || p[1] - q[1]); expect(a.length).toBe(b.length); o(a).forEach((p, i) => p.forEach((y, j) => expect(Math.abs(y - o(b)[i][j]), JSON.stringify([o(a), o(b)])).toBeLessThan(25))) }
    cerca(van(/^Puerta/), de(s, 'puerta').map((b) => [b.h, b.w]))
    cerca(van(/^Frente de cajón/), de(s, 'cajon').map((b) => [b.w, b.h]))
    expect(corte.some((p) => p.name === FIJO)).toBe(!('aparte' in v))
    expect(corte.every((p) => p.material === 'tubo' || p.largo <= 244 && p.ancho <= 122)).toBe(true)
  })
})

describe('lo que encontró la revisión', () => {
  it('desempotrado sigue por metro, al precio con paredes', () => {
    expect(calcBase(setEmpotrado(modelo(), false), cfg).precio).toBeCloseTo(cfg.closetPar * 1.6, 0)
  })
  it('por medidas, a cualquier largo hay cuántas puertas lo dejan como el de la casa y vale por metro', () => {
    for (let largo = 110; largo <= 400; largo += 7) {
      const med: CutSpec = { ...CLOSET_CASA, tv: 4, largo }, k = puertasCasa(med)!
      expect(k, `${largo}`).toBeGreaterThan(1)
      expect(Math.max(...comoCasa({ ...med, puertas: k })!.anchos), `${largo}`).toBeLessThanOrEqual(60.1)
    }
  })
  it('la puerta de vidrio o que sube sigue la línea del fijo', () => {
    for (const x of [{ vidrio: true as const }, { abatible: true as const }]) {
      const d = DESIGN_PRESETS[0].make(), r = d.root as Split, c = r.parts[0] as Split, s = modelo({}, { ...d, root: { ...r, parts: [{ ...c, parts: [{ ...c.parts[0], ...x } as Leaf, c.parts[1]] }, r.parts[1]] } })
      revisa(s, JSON.stringify(x)); expect(de(s, 'fijo').length).toBe(1); expect(new Set(de(s, 'puerta').map(alto)).size).toBe(1)
    }
  })
})
