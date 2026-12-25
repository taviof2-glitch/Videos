// Los precios por metro del dueño: clóset y ropero completos a $6,250, cocina con todo a $6,750 y la alacena suelta por su
// despiece. El mismo mueble vale lo mismo por cualquier camino, y agregarle algo nunca lo abarata.
import { describe, expect, it } from 'vitest'
import { calcBase, defaultOpts, defaultValues, metrosCocina, TEMPLATES, templateOf, type BaseState } from './bases'
import { nuevo, sellar, sellarBase } from './carpentry'
import { cutList, DEFAULT_SPECS, type CutSpec } from './cutlist'
import { houseTotal, newHouseLine } from './house'
import { DEFAULT_KITCHEN, type KitchenState } from './kitchen'
import { moduleLine } from './library'
import { calcQuote, conRegla, DEFAULT_CONFIG, DEFAULT_FORM, DEFAULT_TYPES, lineOf, projectExtras, type QuoterConfig, type QuoterForm } from './quoter'
import { quoterSettings } from './quoter'
import type { Business } from './types'

/** Los costos del dueño (los mismos de ola2.test.ts). */
const DUENO: QuoterConfig = { ...DEFAULT_CONFIG, m2Precio: 700, hoja: 500, fondo: 172.73, sueldo: 20000, gastos: 3000, dias: 24, hDia: 10, corr: 50, jal: 12, bisN: 17, bisS: 32, cubML: 950, rielML: 500, tuboML: 150, margen: 30, m2Min: 200, tcD: 5, tcG: 18 }
const flat: QuoterForm = { ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, cub: false }
const pesos = (cfg: QuoterConfig, f: QuoterForm) => calcQuote(cfg, DEFAULT_TYPES, f).priceCents / 100
const est = (key: string, v: Record<string, number> = {}, x: Partial<BaseState> = {}): BaseState => { const t = templateOf(key); return { key, values: { ...defaultValues(t), ...v }, opts: defaultOpts(DEFAULT_CONFIG, t), ...x } }
const deBase = (cfg: QuoterConfig, s: BaseState, sello = nuevo) => { const f = sello({ ...flat, base: s }), r = calcBase(f.base!, cfg); return pesos(cfg, { ...f, xmat: r.material, xhrs: r.hours }) }
const deMed = (cfg: QuoterConfig, type: string, med: CutSpec, x: Partial<QuoterForm> = {}) => pesos(cfg, nuevo({ ...flat, type, med, ...x }))
const porMetro = (cfg: QuoterConfig, type: string, q: number, cub = false, conBajos?: true) => pesos(cfg, nuevo({ ...flat, type, q, cub, ...(conBajos && { conBajos }) }))
const cl = (v: Partial<CutSpec> = {}): CutSpec => ({ ...DEFAULT_SPECS.closet, puertas: 4, cajones: 2, ...v })
const CFGS: [string, QuoterConfig][] = [['costos del dueño', DUENO], ['costos de fábrica', DEFAULT_CONFIG]]

describe.each(CFGS)('clóset y ropero por metro (%s)', (_, cfg) => {
  it('2.40 m completo: $15,000 empotrado y $16,800 con sus paredes, por los cinco caminos', () => {
    expect(porMetro(cfg, 'closet', 2.4)).toBe(15000)
    expect(deMed(cfg, 'closet', cl())).toBe(15000)
    expect(deBase(cfg, est('closet', { torres: 4, alto: 2400, puertas: 1, cajones: 1 }))).toBe(16800)
    expect(deMed(cfg, 'closet', cl({ costados: 2 }))).toBe(16800)
    expect(deBase(cfg, est('ropero', { ancho: 2400, alto: 2400, fondo: 600, puertas: 4, cajones: 4 }))).toBe(16800)
    expect(deBase(cfg, est('closet_corredizo', { ancho: 2400, alto: 2400, cajones: 4 }))).toBe(16800)
  })
  it('ropero de 1.20 con 2 puertas y 2 cajones = $8,400', () => expect(deBase(cfg, est('ropero'))).toBe(8400))
  it('la Biblioteca y la casa dicen lo mismo que el Cotizador', () => {
    expect(moduleLine(est('ropero'), cfg, DEFAULT_TYPES).priceCents).toBe(840000)
    const biz = { id: 'b', name: 'T', quoter: { cfg } } as unknown as Business
    expect(houseTotal(biz, [{ ...newHouseLine('closet', 'Closet'), ancho: 2.4, alto: 2.4 }])).toBe(1500000)
    expect(houseTotal(biz, [{ ...newHouseLine('cocina_inf', 'Bajos'), ancho: 3 }, { ...newHouseLine('cocina_sup', 'Alacenas'), ancho: 3 }])).toBe(2025000)
  })
  it('una casa guardada de antes no cambia de precio', () => {
    const biz = { id: 'b', name: 'T', quoter: { cfg } } as unknown as Business, { types } = quoterSettings(biz)
    const { tv: _t, ...vieja } = { ...newHouseLine('closet', 'Closet'), ancho: 2.4 }
    expect(houseTotal(biz, [vieja])).toBe(calcQuote(cfg, types, { ...DEFAULT_FORM, type: 'closet', q: 2.4, km: 0, cub: false }).priceCents)
  })
  it('un tablero más caro, los extras y el flete suben el precio', () => {
    const mats = [{ n: 'Fina', hoja: cfg.hoja + 400 }], f = nuevo({ ...flat, type: 'closet', med: cl() })
    expect(calcQuote(cfg, DEFAULT_TYPES, { ...f, mat: 'Fina' }, mats).priceCents).toBeGreaterThan(1500000)
    expect(pesos(cfg, { ...f, xmat: 300 })).toBeGreaterThan(15000)
    expect(pesos(cfg, { ...f, km: 20 })).toBeGreaterThan(15000)
    expect(deBase(cfg, est('ropero', {}, { opts: { ...est('ropero').opts, frente: 'shaker', corredera: 'oculta' } }))).toBeGreaterThan(8400)
  })
  it('con el precio por metro en 0 se cobra como siempre', () => {
    const c = { ...cfg, closetMl: 0, cocinaMl: 0 }
    expect(deBase(c, est('ropero'))).toBe(deBase(c, est('ropero'), (f) => sellar(f, 2)))
    expect(deMed(c, 'closet', cl())).toBe(pesos(c, { ...flat, type: 'closet', med: cl() }))
    expect(porMetro(c, 'cocina_inf', 3, true)).toBe(pesos(c, { ...flat, type: 'cocina_inf', q: 3, cub: true }))
  })
})

describe('agregar nunca baja el precio y quitar nunca lo sube', () => {
  const sube = (xs: number[], que: string) => xs.forEach((x, i) => { if (i) expect(x, `${que} ${xs.join(' → ')}`).toBeGreaterThanOrEqual(xs[i - 1]) })
  it.each(CFGS)('puertas y cajones en ropero, torres, corredizo y por medidas (%s)', (_, cfg) => {
    for (const ancho of [600, 900, 1200, 1500, 1800, 2400]) for (const alto of [1500, 1800, 2400]) for (const fondo of [450, 600]) {
      const n = `${ancho}×${alto}×${fondo}`
      for (const cajones of [0, 2]) sube([0, 1, 2, 3, 4].map((puertas) => deBase(cfg, est('ropero', { ancho, alto, fondo, puertas, cajones }))), `ropero ${n} puertas`)
      for (const puertas of [0, 2]) sube([0, 1, 2, 3, 4, 5, 6].map((cajones) => deBase(cfg, est('ropero', { ancho, alto, fondo, puertas, cajones }))), `ropero ${n} cajones`)
      sube([0, 1, 2, 3, 4, 6].map((puertas) => deMed(cfg, 'closet', cl({ largo: ancho / 10, alto: alto / 10, fondo: fondo / 10, puertas }))), `medidas ${n} puertas`)
      sube([0, 1, 2, 3].map((cajones) => deMed(cfg, 'closet', cl({ largo: ancho / 10, alto: alto / 10, fondo: fondo / 10, cajones }))), `medidas ${n} cajones`)
      if (ancho >= 1200) sube([0, 1, 2, 3, 4, 6].map((cajones) => deBase(cfg, est('closet_corredizo', { ancho, alto: Math.max(1800, alto), fondo, cajones }))), `corredizo ${n}`)
    }
    for (const torres of [1, 2, 4]) for (const alto of [1800, 2400]) {
      sube([0, 1, 2].map((puertas) => deBase(cfg, est('closet', { torres, alto, puertas }))), `torres ${torres} puertas`)
      sube([0, 1, 2, 3, 4].map((cajones) => deBase(cfg, est('closet', { torres, alto, cajones }))), `torres ${torres} cajones`)
    }
  }, 60_000)
})

describe('cocina por metro', () => {
  const recta = (A: number): KitchenState => ({ ...DEFAULT_KITCHEN, forma: 'lineal', paredes: { ...DEFAULT_KITCHEN.paredes, A }, estufa: { pared: 'A', pos: Math.min(2200, A - 700), ancho: 600 } })
  const cocina = (cfg: QuoterConfig, kitchen: KitchenState, cubierta = true) => deBase(cfg, est('cocina', {}, { opts: { ...defaultOpts(cfg, templateOf('cocina')), cubierta }, kitchen }))
  it.each(CFGS)('recta de 2, 3 y 4 m = 13,500, 20,250 y 27,000 pesos, dibujada y por metro (%s)', (_, cfg) => {
    for (const [m, p] of [[2, 13500], [3, 20250], [4, 27000]]) {
      expect(cocina(cfg, recta(m * 1000))).toBe(p)
      expect(porMetro(cfg, 'cocina_inf', m, true) + porMetro(cfg, 'cocina_sup', m, false, true)).toBe(p)
      expect(deMed(cfg, 'cocina_inf', { ...DEFAULT_SPECS.bajo, largo: m * 100 }, { cub: true }) + deMed(cfg, 'cocina_sup', { ...DEFAULT_SPECS.alacena, largo: m * 100 }, { conBajos: true })).toBe(p)
    }
  })
  it('en L y en U cada esquina se cuenta una vez (60 cm)', () => {
    const p = { A: 3000, B: 2400, C: 2000 }
    expect(metrosCocina({ ...DEFAULT_KITCHEN, forma: 'L', paredes: p })).toBeCloseTo(4.8)
    expect(metrosCocina({ ...DEFAULT_KITCHEN, forma: 'U', paredes: p })).toBeCloseTo(6.2)
    expect(metrosCocina({ ...DEFAULT_KITCHEN, forma: 'paralela', paredes: p })).toBeCloseTo(5.4)
    const L = cocina(DUENO, { ...DEFAULT_KITCHEN, forma: 'L', paredes: p }), biz = { id: 'b', name: 'T', quoter: { cfg: DUENO } } as unknown as Business
    // La casa llega al mismo precio con el largo de los dos muros y su esquina.
    const casa = houseTotal(biz, [{ ...newHouseLine('cocina_inf', 'Bajos'), ancho: 5.4, corners: 1 }, { ...newHouseLine('cocina_sup', 'Alacenas'), ancho: 5.4, corners: 1 }]) / 100
    expect(Math.abs(casa - L)).toBeLessThanOrEqual(50)
    expect(Math.abs(L - 4.8 * 6750)).toBeLessThanOrEqual(50)
  })
  it('sin cubierta baja lo que cuesta la cubierta; sin alacenas también baja', () => {
    const k = recta(3000)
    expect(20250 - cocina(DUENO, k, false)).toBeGreaterThan(2500)
    expect(cocina(DUENO, k, false)).toBeLessThan(20250)
    expect(cocina(DUENO, { ...k, alacenas: false, sobreRefri: false })).toBeLessThan(20250)
    expect(porMetro(DUENO, 'cocina_inf', 3, true) - porMetro(DUENO, 'cocina_inf', 3)).toBe(3700)
  })
  it('la alacena suelta de 1 m vale $1,450 por medidas y por metro', () => {
    expect(porMetro(DUENO, 'cocina_sup', 1)).toBe(1450)
    expect(deMed(DUENO, 'cocina_sup', DEFAULT_SPECS.alacena)).toBe(1450)
  })
  it('los demás muebles del proyecto llevan el mismo precio que solos', () => {
    const f = nuevo({ ...flat, type: 'cocina_inf', med: DEFAULT_SPECS.bajo, cub: true })
    const [a, c] = projectExtras(DUENO, DEFAULT_TYPES, f, [DEFAULT_SPECS.alacena, cl()])
    expect([a.result.priceCents, c.result.priceCents]).toEqual([145000, 1500000])
  })
})

describe('lo que no cambia', () => {
  it.each(CFGS)('los demás muebles valen lo mismo que antes (%s)', (_, cfg) => {
    for (const t of TEMPLATES) if (!['cocina', 'closet', 'ropero', 'closet_corredizo', 'disenador', 'carrito'].includes(t.key)) expect(deBase(cfg, est(t.key)), t.key).toBe(deBase(cfg, est(t.key), (f) => f))
    for (const type of ['tv', 'barra']) expect(porMetro(cfg, type, 2)).toBe(pesos(cfg, { ...flat, type, q: 2 }))
    for (const [type, kind] of [['tv', 'tv'], ['barra', 'barra'], ['librero', 'librero']] as const) expect(deMed(cfg, type, DEFAULT_SPECS[kind])).toBe(pesos(cfg, { ...flat, type, med: DEFAULT_SPECS[kind] }))
  })
  it('un clóset guardado conserva su precio, aunque se le pongan las piezas corregidas', () => {
    const f: QuoterForm = { ...flat, type: 'closet', med: cl() }, l = lineOf(DUENO, DEFAULT_TYPES, f)
    expect(lineOf(DUENO, DEFAULT_TYPES, sellar(f)).priceCents).toBe(l.priceCents)
    expect(l.priceCents).not.toBe(1500000)
  })
})

describe('puertas corredizas: riel doble J', () => {
  const piezas = (key: string, v: Record<string, number>, cfg = DUENO) => calcBase(sellarBase(est(key, v), 3), cfg).built
  it('clóset corredizo de 1.80 × 2.30: hojas de 2,140 × 935 y riel de 1.765 m', () => {
    const b = piezas('closet_corredizo', { ancho: 1800, alto: 2300 }), h = b.pieces.find((p) => p.n === 'Hoja corrediza')!
    expect([h.l, h.a, h.q]).toEqual([2140, 935, 2])
    expect(b.hw.riel).toBeCloseTo(1.765)
  })
  it('por medidas de 2.40 × 2.40: hojas de 235 × 125 cm, con aviso de que no salen de una hoja', () => {
    const h = cutList({ ...cl({ puertas: 2, puertaTipo: 'corrediza' }), tv: 3 }).find((p) => p.name === 'Puerta corrediza')!
    expect([h.largo, h.ancho].sort((a, b) => b - a)).toEqual([235, 125])
    expect(piezas('closet_corredizo', { ancho: 2600, alto: 2300 }).notes.join(' ')).toMatch(/122/)
  })
  it('la regla se cambia en Mis costos y vale para todos', () => {
    const cfg = { ...DUENO, corrAlto: 40, corrAncho: 20 }
    const h = piezas('closet_corredizo', { ancho: 1800, alto: 2300 }, cfg).pieces.find((p) => p.n === 'Hoja corrediza')!
    expect([h.l, h.a]).toEqual([2150, 905])
    const m = cutList(conRegla({ ...cl({ puertas: 2, puertaTipo: 'corrediza' }), tv: 3 }, cfg)).find((p) => p.name === 'Puerta corrediza')!
    expect([m.largo, m.ancho].sort((a, b) => b - a)).toEqual([236, 122])
  })
  it('lo guardado de antes conserva sus hojas', () => {
    const s = est('closet_corredizo', { ancho: 1800, alto: 2300 })
    expect(calcBase(s, { ...DUENO, corrAlto: 10 }).built.pieces).toEqual(calcBase(s, DUENO).built.pieces)
  })
})
