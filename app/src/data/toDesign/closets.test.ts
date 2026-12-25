import { describe, expect, it } from 'vitest'
import { acomodoDe, baseTitle, buildBase, calcBase, closetDe, conPatas, fieldIssues, medidas, templateOf, type BaseState } from '../bases'
import { sellarBase } from '../carpentry'
import { DEFAULT_SPECS, type CutSpec } from '../cutlist'
import { cambiaCampo, cambiaMedidas, piezaDe } from '../designEdit'
import { calcQuote, DEFAULT_CONFIG as cfg, DEFAULT_FORM, DEFAULT_SIMPLE, DEFAULT_TYPES, SIMPLE_KEY, type QuoterForm } from '../quoter'
import { comoEstaba, toDesign } from '../toDesign'
import { CLOSETS } from './closets'
import { closetPorMedidas, closetPorMetro, sencilloPorMedidas, type Creado3D } from './closetsCotizados'
import { azar, de, pasa, revisa, revisaCampos } from './revisa.testutil'

const CLAVES = Object.keys(CLOSETS), precio = (s: BaseState) => calcBase(sellarBase(s, 3), cfg).precio!
/** Los dos que de fábrica piden decidir algo antes de pasarlos: el alto de las patas y dónde va el tubo. */
const listo = (key: string, v: Record<string, number> = {}): BaseState => (key === 'ropero_infantil' ? conPatas(de(key, v), v.alto ?? 1450, 200) : de(key, { ...(key === 'lavanderia' && { tubo: 0 }), ...v }))

describe('clósets, roperos, zapateras, lockers y gabinetes altos al 3D', () => {
  it('con sus medidas de siempre y sus modelos: igual por fuera, mismas puertas y cajones, y se puede regresar', () => {
    for (const key of CLAVES) for (const v of [{}, ...(templateOf(key).presets ?? []).map((p) => p.v)]) {
      const s = listo(key, v), { base } = pasa(s), a = buildBase(s, cfg), b = buildBase(base, cfg), que = `${key} ${JSON.stringify(v)}`
      revisa(base, que)
      expect([b.puertas, b.cajones, medidas(base), baseTitle(base), comoEstaba(base)], que).toEqual([a.puertas, a.cajones, medidas(s), baseTitle(s), s])
      expect(fieldIssues(base), que).toEqual({})
      // El tubo se conserva siempre; lo que cobra por lista guarda contra qué se compara.
      expect(Math.abs(b.hw.tubo - a.hw.tubo), que).toBeLessThan(0.1)
      expect(!!base.design!.origen!.lista, key).toBe(key === 'multiusos8')
      if (closetDe(s)) expect(precio(base), que).toBeCloseTo(precio(s), 2)
      else expect(Math.abs(precio(base) / precio(s) - 1), que).toBeLessThan(0.05)
    }
  })
  it('con cualquier medida, o se pasa bien y el de por metro vale lo mismo, o dice por qué no', () => {
    const r = azar(77), en = (a: number, b: number) => Math.round(a + r() * (b - a)), bien: Record<string, number> = {}
    for (let q = 0; q < 80 * CLAVES.length; q++) {
      const key = CLAVES[q % CLAVES.length], v = Object.fromEntries(templateOf(key).fields.map((f) => [f.k, f.choices ? f.choices[en(0, f.choices.length - 1)][0] : en(f.min ?? 0, f.max ?? 4)]))
      const s = de(key, { ...v, ...(key === 'cubo' && { cantidad: 1 }) }, { esp: r() < 0.3 ? 18 : 15, fondo: (['embutido', 'sobrepuesto', 'ninguno'] as const)[en(0, 2)], ...(key === 'ropero_infantil' && { patas: 200 }), ...(key === 'ropero' && r() < 0.5 && { estilo: 'B' as const }) })
      const d = toDesign(s, cfg), que = `${key} ${JSON.stringify([s.values, s.opts])}`
      if ('no' in d) { expect(d.no.length, que).toBeGreaterThan(20); continue }
      bien[key] = (bien[key] ?? 0) + 1
      revisa(d.base, que)
      // La de lavandería colgada mide además los 10 cm donde va su tubo.
      const m = medidas(s), x = key === 'lavanderia' && s.values.tubo && !s.values.piso ? 100 : 0
      expect(medidas(d.base), que).toEqual({ ...m, cuerpo: m.cuerpo + x, total: m.total + x })
      // Las tablas que separan salen de sus repisas cuando esas ya van en el metro: el precio no se mueve.
      if (closetDe(s)) { expect({ ...closetDe(d.base), repisas: 0 }, que).toEqual({ ...closetDe(s), repisas: 0 }); expect(precio(d.base), que).toBeCloseTo(precio(s), 2) }
    }
    for (const key of CLAVES) expect(bien[key], key).toBeGreaterThan(8)
  })
  it('todo lo que se ofrece cambiar se puede armar', () => {
    for (const key of CLAVES.filter((k) => k !== 'planchador')) revisaCampos(pasa(listo(key)).base, key)
    // En el planchador, la repisa puede topar con el porta-planchador: no se cambia nada y se dice con qué topa.
    const s = pasa(listo('planchador')).base, b = acomodoDe(s, cfg).boxes.find((x) => x.role === 'tubo')!
    const r = cambiaCampo(s, piezaDe(s, b.ref!, cfg)!.campos.find((c) => c.k === 'alto_espacio')!, 200, cfg)
    expect(r).toMatchObject({ ok: false, base: s })
    expect(r.avisos.join(' ')).toContain('Porta-planchador')
  }, 60_000)
  it('un cajón o una puerta de más mueven el precio igual que en el catálogo', () => {
    const cambia = (s: BaseState, part: string, k: string, v: number) => {
      const b = acomodoDe(s, cfg).boxes.find((x) => x.ref?.part === part)!, r = cambiaCampo(s, piezaDe(s, b.ref!, cfg)!.campos.find((c) => c.k === k)!, v, cfg)
      expect(r.ok, r.avisos.join(' ')).toBe(true)
      return r.base
    }
    const s = de('ropero', { ancho: 1800, alto: 2200, cajones: 3, puertas: 4 }), d = pasa(s).base
    expect(precio(cambia(d, 'cajon', 'cajones', 2))).toBeCloseTo(precio({ ...s, values: { ...s.values, cajones: 2 } }), 2)
    expect(precio(cambia(d, 'puerta', 'puertas', 5))).toBeCloseTo(precio({ ...s, values: { ...s.values, puertas: 5 } }), 2)
    expect(precio(cambia(d, 'cajon', 'cajones', 4))).toBeGreaterThan(precio(d))
  })
  it('al estirar el clóset de torres, todas crecen y siguen juntas', () => {
    const r = cambiaMedidas(pasa(de('closet', { torres: 3, puertas: 2 })).base, { ancho: 2100 }, cfg)
    expect(r.ok).toBe(true)
    const L = revisa(r.base)
    expect(Math.max(...L.boxes.map((b) => b.x + b.w))).toBeCloseTo(2100, 0)
  })
  it('lo que no se puede dice qué hacer', () => {
    const no = (key: string, v: Record<string, number> = {}) => (toDesign(de(key, v, { patas: undefined }), cfg) as { no: string }).no
    // Sin decir de cuánto son sus patas, son las de siempre: 20 cm.
    expect(medidas(pasa(de('ropero_infantil', {}, { patas: undefined })).base)).toMatchObject({ patas: 200, total: 1450 })
    expect(comoEstaba(pasa(de('ropero_infantil', {}, { patas: undefined })).base)!.opts.patas).toBeUndefined()
    // El tubo que cuelga por fuera del gabinete se pasa: mide 10 cm más de alto y conserva sus metros de tubo.
    const colgada = de('lavanderia', { tubo: 1 }), L = revisa(pasa(colgada).base)
    expect(medidas(pasa(colgada).base).total).toBe(medidas(colgada).total + 100)
    expect([L.hw.tubo, L.hw.sop, L.puertas]).toEqual([buildBase(colgada, cfg).hw.tubo, 3, 3])
    revisaCampos(pasa(colgada).base)
    expect(no('cubo', { cantidad: 3 })).toContain('¿Cuántos iguales?')
    expect(no('zapatera', { puertas: 2, arriba: 2 })).toContain('deja solo unas')
    expect(no('closet', { torres: 5, corrediza: 1 })).toContain('2.40')
    expect(no('ropero', { tapeta: 10 })).toContain('tapeta')
  })
})

describe.each([3, 4] as const)('crear el 3D de un clóset cotizado sin piezas (reglas %i)', (tv) => {
  const cotiza = (f: Partial<QuoterForm>) => calcQuote(cfg, DEFAULT_TYPES, { ...DEFAULT_FORM, type: 'closet', q: 1, tv, ...f } as QuoterForm).priceCents
  const igual = (d: Creado3D, f: Partial<QuoterForm>, que: string) => {
    if ('no' in d) return false
    revisa(d.base, que)
    expect(d.avisos[0], que).toContain('se armó nuevo')
    expect(cotiza({ type: 'otro', q: 1, base: sellarBase(d.base, tv) }), que).toBe(cotiza(f))
    return true
  }
  it('por metro: el clóset completo de ese largo, al mismo precio', () => {
    for (const m of [0.5, 1, 1.5, 2.4, 2.75, 3.6, 6]) for (const suave of [false, true]) expect(igual(closetPorMetro(m, cfg, { suave, tv }), { q: m, suave }, `${m} m`)).toBe(true)
    expect(closetPorMetro(0, cfg)).toHaveProperty('no')
  })
  it('por medidas: mide lo mismo, lleva lo mismo y vale lo mismo', () => {
    const r = azar(5), en = (a: number, b: number) => Math.round(a + r() * (b - a))
    let bien = 0
    for (let i = 0; i < 200; i++) {
      const med: CutSpec = { ...DEFAULT_SPECS.closet, tv, ...(i && { largo: en(60, 500), alto: en(180, 280), fondo: en(40, 65), puertas: en(0, 8), cajones: en(0, 5), entrepanos: en(0, 7), divisiones: en(0, 4), tubos: en(0, 4), puertaTipo: r() < 0.4 ? 'corrediza' as const : 'abatible' as const, maletero: r() < 0.6, sinFondo: r() < 0.2, costados: en(0, 2) }) }
      const d = closetPorMedidas(med, cfg, { suave: true, tv }), que = JSON.stringify(med)
      if (igual(d, { med, suave: true, ...(med.sinFondo && { sinFondo: true }) }, que)) bien++
      if (!('no' in d)) expect(medidas(d.base), que).toMatchObject({ W: med.largo * 10, total: med.alto * 10, D: med.fondo * 10 })
    }
    expect(bien).toBeGreaterThan(190)
    expect(closetPorMedidas(DEFAULT_SPECS.librero, cfg)).toHaveProperty('no')
  })
  it('el de por medidas también se edita pieza por pieza', () => {
    for (const med of [DEFAULT_SPECS.closet, { ...DEFAULT_SPECS.closet, puertas: 4 }]) { const d = closetPorMedidas({ ...med, tv }, cfg, { tv }); if ('no' in d) throw new Error(d.no); revisaCampos(d.base, 'cot_closet') }
  }, 60_000)
  it('el sencillo sale de sus piezas y vale lo mismo', () => {
    const d = sencilloPorMedidas(DEFAULT_SIMPLE, cfg)
    if ('no' in d) throw new Error(d.no)
    revisa(d.base)
    expect(cotiza({ type: 'otro', base: sellarBase(d.base, tv) })).toBe(cotiza({ type: SIMPLE_KEY, simple: DEFAULT_SIMPLE }))
  })
})
