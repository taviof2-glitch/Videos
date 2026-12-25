import { describe, expect, it } from 'vitest'
import { acomodoDe, buildBase, calcBase, clampCounts, defaultOpts, defaultValues, fieldIssues, medidas, templateOf, TEMPLATES, type BaseState } from '../bases'
import { sellarBase } from '../carpentry'
import { DESIGN_KEY } from '../design'
import { cambiaMedidas } from '../designEdit'
import { DEFAULT_NIDO, DEFAULT_BASE, nido } from '../nido'
import { cutList, DEFAULT_SPECS } from '../cutlist'
import { DEFAULT_CONFIG as cfg, DEFAULT_DESK } from '../quoter'
import { armaDiseno, comoEstaba, toDesign } from '../toDesign'
import type { Arma, Familia } from './comun'
import { baseCamaMedida, escritorioMedido, MESAS, MESAS_OTRA_MEDIDA, NO_MESAS } from './mesas'
import { azar, de, pasa, revisa, revisaCampos } from './revisa.testutil'

/** Lo mismo que `toDesign`, para los que todavía no están en su registro. */
const arma = (fam: Familia, s: BaseState): BaseState | { no: string } => {
  const t = templateOf(s.key), v = clampCounts(t, { ...defaultValues(t), ...s.values }), a = fam[s.key](v, s)
  return 'no' in a ? a : armaDiseno(a, { key: s.key, values: s.values, opts: s.opts, mide: { ancho: v.ancho, alto: v.alto, fondo: v.fondo } })
}
const bien = (x: BaseState | { no: string }): BaseState => { if ('no' in x) throw new Error(x.no); return x }
const precio = (s: BaseState) => calcBase(sellarBase(s, 3), cfg).precio!
const cuenta = (s: BaseState) => { const b = buildBase(s, cfg); return [b.puertas, b.cajones] }
const alAzar = (key: string, r: () => number): BaseState => {
  const en = (a: number, b: number) => Math.round(a + r() * (b - a)), t = templateOf(key)
  return de(key, Object.fromEntries(t.fields.map((f) => [f.k, f.choices ? f.choices[en(0, f.choices.length - 1)][0] : en(f.min ?? 0, f.max ?? 4)])), { esp: r() < 0.3 ? 18 : 15, fondo: (['embutido', 'sobrepuesto', 'ninguno'] as const)[en(0, 2)], ...(r() < 0.5 && { tv: 3 as const }) })
}
const piezas = (s: BaseState, n: RegExp) => buildBase(s, cfg).pieces.filter((p) => n.test(p.n)).map((p) => [p.q, p.l, p.a])

describe('mesas, escritorios, burós y cabeceras al 3D', () => {
  it('con sus medidas y modelos: mismo tamaño, puertas y cajones, casi el mismo precio, y se puede regresar', () => {
    for (const key of Object.keys(MESAS)) for (const v of [{}, ...(templateOf(key).presets ?? []).map((p) => p.v)]) {
      const s = de(key, v), { base } = pasa(s), que = `${key} ${JSON.stringify(v)}`
      revisa(base, que)
      expect([cuenta(base), medidas(base)], que).toEqual([cuenta(s), medidas(s)])
      expect(fieldIssues(base), que).toEqual({})
      expect(comoEstaba(base), que).toEqual(s)
      if (!Object.keys(v).length) expect(Math.abs(precio(base) / precio(s) - 1), que).toBeLessThan(0.05)
    }
  })
  it('con medidas al azar, o se arma completo o dice por qué no', () => {
    for (const key of Object.keys(MESAS)) {
      const r = azar(31)
      let si = 0
      for (let i = 0; i < 120; i++) {
        const s = alAzar(key, r), d = toDesign(s, cfg)
        if ('no' in d) { expect(d.no.length).toBeGreaterThan(20); continue }
        si++
        revisa(d.base, `${key} ${JSON.stringify([s.values, s.opts])}`)
        expect(cuenta(d.base)).toEqual(cuenta(s))
      }
      expect(si, key).toBeGreaterThan(70)
    }
  })
  it('todo lo que se ofrece cambiar se puede armar, y crecen parejo', () => {
    const r = azar(5)
    for (const key of Object.keys(MESAS)) {
      const s = pasa(de(key)).base
      revisaCampos(s)
      const mas = cambiaMedidas(s, { ancho: s.values.ancho + 100 })
      expect(mas.ok, `${key} ${mas.avisos.join(' ')}`).toBe(true)
      revisa(mas.base, key)
      for (let q = 0; q < 25; q++) {
        const x = cambiaMedidas(s, { ancho: Math.round(s.values.ancho * (0.6 + r())), total: Math.round(s.values.alto * (0.6 + r())), fondo: Math.round(s.values.fondo * (0.8 + r() / 2)) })
        if (x.ok) revisa(x.base, key)
        else expect(x.avisos.length, key).toBeGreaterThan(0)
      }
    }
  })
  it('las mesas de patas metidas salen con las mismas piezas', () => {
    for (const key of ['mesa_comedor', 'mesa_juntas', 'mesa_libre', 'mesa_abatible']) expect(pasa(de(key)).perdidas, key).toEqual([])
    expect(pasa(de('mesa_juntas', { ancho: 3000 })).perdidas).toEqual([])
  })
})

describe('los que por fuera no miden lo del catálogo', () => {
  it('se arman completos con sus puertas y cajones', () => {
    for (const key of Object.keys(MESAS_OTRA_MEDIDA)) {
      const r = azar(7), presets = [{}, ...(templateOf(key).presets ?? []).map((p) => p.v)]
      let si = 0
      for (const s of [...presets.map((v) => de(key, v)), ...Array.from({ length: 120 }, () => alAzar(key, r))]) {
        const b = arma(MESAS_OTRA_MEDIDA, s), que = `${key} ${JSON.stringify([s.values, s.opts])}`
        if ('no' in b) { expect(b.no.length).toBeGreaterThan(20); continue }
        if (!acomodoDe(b, cfg).ok) continue
        si++
        revisa(b, que)
        expect(cuenta(b), que).toEqual(cuenta(s))
      }
      expect(si, key).toBeGreaterThan(45)
    }
  })
  it('miden lo que de verdad ocupan', () => {
    const m = (key: string, v = {}) => { const { W, total, D } = medidas(bien(arma(MESAS_OTRA_MEDIDA, de(key, v)))); return [W, total, D] }
    expect(m('escritorio_L')).toEqual([1500, 750, 1200])
    expect(m('escritorio_gamer')).toEqual([1400, 865, 600])
    expect(m('estacion')).toEqual([2400, 1200, 600])
    expect(m('cabecera', { repisa: 1 })).toEqual([1630, 1015, 150])
    expect(m('litera')).toEqual([1994, 1600, 1080])
  })
  it('la litera, la cama y el panel llevan las mismas piezas del catálogo', () => {
    for (const [key, v] of [['litera', {}], ['cama', {}], ['panel_tv', {}], ['cabecera', { repisa: 1 }]] as const) {
      const s = de(key, v), b = bien(arma(MESAS_OTRA_MEDIDA, s)), l = (x: BaseState) => { const m = new Map<string, number>(); for (const p of buildBase(x, cfg).pieces) { const k = [p.l, p.a].sort((a, z) => z - a).join('x'); m.set(k, (m.get(k) ?? 0) + p.q) } return m }
      expect(l(b), key).toEqual(l(s))
    }
  })
})

it('lo que no se puede lo dice, y los demás de su familia sí están', () => {
  for (const [key, por] of Object.entries(NO_MESAS)) { expect(TEMPLATES.some((t) => t.key === key), key).toBe(true); expect(por.length).toBeGreaterThan(20); expect(toDesign(de(key))).toHaveProperty('no') }
  expect(arma(MESAS_OTRA_MEDIDA, de('cama_baja', { cajones: 4 }))).toHaveProperty('no')
  expect(arma(MESAS_OTRA_MEDIDA, de('cabecera'))).toHaveProperty('no')
})

describe('lo cotizado por medidas', () => {
  const opts = defaultOpts(cfg, templateOf(DESIGN_KEY))
  const hace = (a: Arma | { no: string }, key: string, nombre: string) => { if ('no' in a) throw new Error(a.no); return armaDiseno(a, { key, nombre, values: {}, opts, mide: a.mide! }) }
  it('el escritorio, recto y en L', () => {
    for (const d of [DEFAULT_DESK, { ...DEFAULT_DESK, cajones: 0 }, { ...DEFAULT_DESK, cajones: 4 }, { ...DEFAULT_DESK, retorno: 120 }, { ...DEFAULT_DESK, cajones: 0, retorno: 120 }]) {
      const s = hace(escritorioMedido(d), 'cot_escritorio', 'Escritorio'), que = JSON.stringify(d), m = medidas(s)
      revisa(s, que)
      expect([m.W, m.total, m.D], que).toEqual([1200, 750, d.retorno ? 1200 : 600])
      expect(cuenta(s), que).toEqual([0, d.cajones])
      const suyo = (n: string) => cutList({ ...DEFAULT_SPECS.escritorio, ...d, kind: 'escritorio' }).filter((p) => p.name === n).map((p) => [p.qty, p.largo * 10, p.ancho * 10])
      if (d.cajones === 2) for (const [l, , a] of piezas(s, /^Tapa/)) expect([l, a]).toEqual([2, suyo('Frente de cajón')[0][2]])
      if (!d.retorno) { expect(piezas(s, /^Cubierta/)).toEqual(suyo('Cubierta')); expect(piezas(s, /^Lateral$/)).toEqual(suyo('Costado')); if (d.cajones < 4) revisaCampos(s) /* con 4 va justo de alto */ }
    }
  })
  it('la base de cama sencilla; la que lleva individual o cajones por los dos lados, no', () => {
    for (const b of [DEFAULT_BASE, { ...DEFAULT_BASE, cabecera: false }, { ...DEFAULT_BASE, cajones: 3, alto: 40 }]) {
      const s = hace(baseCamaMedida(b), 'cot_base_nido', 'Base de cama'), r = nido(b, cfg)
      revisa(s, JSON.stringify(b))
      expect(cuenta(s)).toEqual([0, b.cajones])
      if ('error' in r) throw new Error(r.error)
      // Las mismas piezas; un travesaño puede salir 1 mm más corto para que las dos mitades sumen el ancho.
      const todas = (ps: { l: number; a: number; q: number }[]) => ps.flatMap((p) => Array.from({ length: p.q }, () => [Math.max(p.l, p.a), Math.min(p.l, p.a)])).sort((x, y) => y[0] - x[0] || y[1] - x[1])
      if (!b.cajones) { const x = todas(buildBase(s, cfg).pieces), y = todas(r.piezas); expect(x).toHaveLength(y.length); x.forEach((p, i) => expect(Math.max(Math.abs(p[0] - y[i][0]), Math.abs(p[1] - y[i][1]))).toBeLessThanOrEqual(1)) }
    }
    for (const b of [DEFAULT_NIDO, { ...DEFAULT_BASE, cajones: 2, cajonesLados: 2 as const }, { ...DEFAULT_BASE, material: 'madera' as const }]) expect(baseCamaMedida(b)).toHaveProperty('no')
  })
})
