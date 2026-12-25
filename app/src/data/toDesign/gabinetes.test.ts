import { describe, expect, it } from 'vitest'
import { acomodoDe, buildBase, calcBase, fieldIssues, medidas, templateOf, type BaseState } from '../bases'
import { sellarBase } from '../carpentry'
import { cambiaCampo, cambiaMedidas, piezaDe } from '../designEdit'
import { DEFAULT_CONFIG as cfg } from '../quoter'
import { comoEstaba, toDesign } from '../toDesign'
import { GABINETES } from './gabinetes'
import { azar, de, pasa, revisa, revisaCampos } from './revisa.testutil'

const CLAVES = Object.keys(GABINETES)
/** De siempre mide 12 cm de grueso y el editor empieza en 20. */
const normal = (key: string) => de(key, key === 'cubierta_lavabo' ? { alto: 220 } : {})
/** Lo que se queda en el catálogo y dice por qué: en L, con repisero colgado, de menos de 20 cm o de varios tramos. */
const seQueda = (s: BaseState) => s.values.retorno > 0 || s.values.repisero === 1 || (s.key === 'recepcion' && s.values.ancho > 2400) || s.values.ancho < 200 || (s.key === 'cubierta_lavabo' && s.values.alto < 200)
const modelos = (key: string) => [{}, ...(templateOf(key).presets ?? []).map((p) => p.v as Record<string, number>)]
/** Lo que el mueble sin caja o con cubierta comprada mide de más que «Alto» y «Fondo» del catálogo. */
const de_mas = (s: BaseState): [number, number] => {
  const e = s.opts.esp, cub = s.opts.cubierta ? 30 : 0, v = s.values, espejo = (v.espejo ?? 0) >= 200 ? v.espejo : 0
  if (['coc_bajo', 'coc_caj', 'coc_fregadero', 'lavabo'].includes(s.key)) return [100 + cub, 0]
  if (s.key === 'isla') return [cub, 0]
  if (s.key === 'mostrador') return [cub && cub - e, 0]
  if (['vanity', 'vanity_flotado', 'vanity_doble'].includes(s.key)) return [cub + espejo, 0]
  return s.key === 'cantina' ? [0, v.vuelo] : [0, 0]
}
const cuadra = (s: BaseState, que: string) => {
  const { base } = pasa(s), a = buildBase(s, cfg), b = buildBase(base, cfg), m = medidas(s), n = medidas(base), [h, d] = de_mas(s)
  revisa(base, que)
  expect([b.puertas, b.cajones, n.W, n.total, n.D], que).toEqual([a.puertas, a.cajones, m.W, m.total + h, m.D + d])
  expect(comoEstaba(base), que).toEqual(s)
  expect(fieldIssues(base), que).toEqual({})
  return base
}

describe('cocina, baño y negocio al 3D editable', () => {
  it('con sus medidas de siempre y sus modelos', () => {
    for (const key of CLAVES) for (const v of modelos(key)) {
      const s = de(key, v), que = `${key} ${JSON.stringify(v)}`
      if (seQueda(s)) expect(toDesign(s, cfg), que).toHaveProperty('no'); else cuadra(s, que)
    }
    for (const key of CLAVES) cuadra(normal(key), key)
  })
  it('se cobra casi igual que en el catálogo', () => {
    for (const key of CLAVES) {
      const s = normal(key), r = pasa(s), a = calcBase(sellarBase(s, 3), cfg), b = calcBase(sellarBase(r.base, 3), cfg)
      const lista = r.perdidas.some((p) => p.includes('precio de lista'))
      expect(lista, key).toBe(key === 'barra')
      if (!lista) expect(Math.abs(b.precio! / a.precio! - 1), `${key} ${a.precio} ${b.precio}`).toBeLessThan(0.07)
    }
  })
  it('con cubierta comprada mide y cobra lo mismo de cubierta', () => {
    for (const key of ['coc_bajo', 'lavabo', 'isla', 'mostrador', 'barra']) {
      const s = de(key, {}, { cubierta: true }), base = cuadra(s, key), cub = (x: BaseState) => calcBase(sellarBase(x, 3), cfg).parts.filter(([n]) => /cubierta/i.test(n)).reduce((a, [, c]) => a + c, 0)
      expect(cub(s), key).toBeGreaterThan(0)
      expect(cub(base), key).toBeCloseTo(cub(s), 2)
    }
  })
  it('con medidas al azar, o queda bien o dice por qué no', () => {
    const r = azar(7), entre = (a: number, b: number) => Math.round(a + r() * (b - a)), cuenta: Record<string, [number, number]> = {}, nos = new Set<string>()
    for (let q = 0; q < CLAVES.length * 40; q++) {
      const key = CLAVES[q % CLAVES.length], t = templateOf(key), c = (cuenta[key] ??= [0, 0])
      const v = Object.fromEntries(t.fields.map((f) => [f.k, f.choices ? f.choices[entre(0, f.choices.length - 1)][0] : entre(f.min ?? 0, f.max ?? 4)]))
      if (r() < 0.6) { if ('retorno' in v) { v.retorno = 0; v.ancho = Math.min(v.ancho, 2400) } if (v.repisero === 1) v.repisero = 0 }
      const s = de(key, v, { esp: r() < 0.3 ? 18 : 15, fondo: (['embutido', 'sobrepuesto', 'ninguno'] as const)[entre(0, 2)], cubierta: r() < 0.4 && !!t.cubierta, tv: 3 }), d = toDesign(s, cfg)
      if ('no' in d) { c[1]++; nos.add(`${key}: ${d.no}`); expect(d.no.length).toBeGreaterThan(20); continue }
      c[0]++
      revisa(d.base, `${key} ${JSON.stringify([s.values, s.opts])}`)
      const a = buildBase(s, cfg), b = buildBase(d.base, cfg)
      expect([b.puertas, b.cajones], key).toEqual([a.puertas, a.cajones])
    }
    for (const key of CLAVES) expect(cuenta[key][0], key).toBeGreaterThan(4)
  })
  it('todo lo que se toca se puede cambiar, o dice con qué se encima', () => {
    // En estos lo menos y lo más de una pieza pueden topar con una pieza suelta: no se guarda y lo dice.
    const topan = ['vanity_maquillaje', 'exhibidor', 'cantina']
    for (const key of CLAVES) {
      const s = pasa(normal(key)).base
      if (!topan.includes(key)) { revisaCampos(s, key); continue }
      for (const b of acomodoDe(s, cfg).boxes) for (const c of piezaDe(s, b.ref!, cfg)!.campos) for (const v of c.opciones ? c.opciones.map((o) => o.v) : [c.min, c.max]) {
        const r = cambiaCampo(s, c, v, cfg), que = `${key} ${b.name} ${c.k}=${v}`
        if (!r.ok) expect(r.avisos.join(' '), que).toMatch(/se encima|se sale/); else if (c.k !== 'cubierta') revisa(r.base, que)
      }
    }
  }, 240_000)
  it('más ancho sigue cuadrando', () => {
    for (const key of CLAVES) { const { base } = pasa(normal(key)), x = cambiaMedidas(base, { ancho: base.values.ancho + 100 }, cfg); expect(x.ok, `${key} ${x.avisos}`).toBe(true); revisa(x.base, key) }
  })
  it('lo que no cuadra dice por qué', () => {
    expect(toDesign(de('recepcion', { retorno: 1200 }), cfg)).toMatchObject({ no: expect.stringContaining('en L') })
    expect(toDesign(de('barra', { repisero: 1 }), cfg)).toMatchObject({ no: expect.stringContaining('colgado') })
    expect(toDesign(de('vanity', { espejo: 700 }, { cubierta: true }), cfg)).toMatchObject({ no: expect.stringContaining('espejo') })
    expect(toDesign(de('coc_bajo', {}, { gola: true }), cfg)).toMatchObject({ no: expect.stringContaining('gola') })
    expect(toDesign(de('bote_basura'), cfg)).toHaveProperty('no')
  })
})
