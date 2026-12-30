import { describe, expect, it } from 'vitest'
import { acomodoDe, buildBase, calcBase, cobroDe, closetDe, defaultOpts, defaultValues, templateOf, baseTitle, type BaseState } from './bases'
import './medidoHoy'
import { cutList, DEFAULT_SPECS } from './cutlist'
import { conMuros } from './design'
import { cabeEmpotrar, camposCasco } from './designEdit'
import { cabeBanco, DEFAULT_KITCHEN, modDoors, modulesOf, ponBanco, ponBancoModulo, vaEnBanco, type KitchenState } from './kitchen'
import { cocinaDetallada } from './kitchenDetalle'
import { pintaPiezas, tonosModulo } from './kitchenTonos'
import { anchoredJob, DEFAULT_CONFIG as cfg, DEFAULT_TYPES } from './quoter'
import { resumenMueble } from './resumenMueble'
import { toDesign } from './toDesign'
import { assemblySteps, drillPlans } from './workshop'

const suelto = (key: string, values = {}, opts = {}): BaseState => { const t = templateOf(key); return { key, values: { ...defaultValues(t), ...values }, opts: { ...defaultOpts(cfg, t), tv: 5, ...opts } } }
const cocina = (k: Partial<KitchenState> = {}, opts = {}): BaseState => ({ ...suelto('cocina', {}, { cubierta: true, ...opts }), kitchen: { ...DEFAULT_KITCHEN, tv: 5, ...k } })
const ps = (s: BaseState) => buildBase(s, cfg).pieces.map((p) => `${p.q} ${p.n} ${p.l}x${p.a}`)
const cuantas = (s: BaseState, re: RegExp) => buildBase(s, cfg).pieces.reduce((n, p) => n + (re.test(p.n) ? p.q : 0), 0)

describe('Cocina en banco de material: solo marco y puertas', () => {
  it('un bajo de 90: marco de 7 cm y sus dos puertas, nada más', () => {
    const s = suelto('coc_bajo', { ancho: 900 }, { banco: true }), b = buildBase(s, cfg), lleno = buildBase(suelto('coc_bajo', { ancho: 900 }), cfg)
    expect(ps(s).sort()).toMatchInlineSnapshot(`
      [
        "1 Marco de arriba 870x70",
        "2 Marco de lado 780x70",
        "2 Puerta 752x430",
      ]
    `)
    expect(b.puertas).toBe(2); expect(b.hw.pata).toBe(0); expect(b.hw.sop).toBe(0); expect(b.hw.bis).toBe(lleno.hw.bis)
    // Las puertas quedan por dentro del marco con la regla del taller: 1 cm menos en total que el claro.
    const p = b.pieces.find((x) => x.n === 'Puerta')!; expect(Math.min(p.l, p.a)).toBe(Math.floor((870 - 10) / 2))
    expect(b.notes.join(' ')).toMatch(/banco de material/); expect(b.notes.join(' ')).not.toMatch(/empotrado|tus paredes/)
    expect(baseTitle(s)).toMatch(/solo marco y puertas/)
  })
  it('sin puertas no hay marco, y lo que no se marcó sale igual', () => {
    expect(ps(suelto('coc_bajo', { puertas: 0 }, { banco: true }))).toEqual(ps(suelto('coc_bajo', { puertas: 0 })))
    expect(ps(suelto('coc_caj', {}, { banco: true }))).toEqual(ps(suelto('coc_caj')))
  })
  it('no se cobra como clóset, ni suelto ni en 3D, y vale menos que completo', () => {
    const s = suelto('coc_bajo', { ancho: 900 }, { banco: true }), d = toDesign(s, cfg)
    if ('no' in d) throw new Error(d.no)
    for (const x of [s, d.base]) { expect(cobroDe(x)).toBeUndefined(); expect(closetDe(x)).toBeUndefined(); expect(calcBase(x, cfg).porMetro).toBeFalsy(); expect(calcBase(x, cfg).precio!).toBeLessThan(calcBase(suelto('coc_bajo', { ancho: 900 }), cfg).precio!) }
    expect(cabeEmpotrar(d.base)).toBe(false); expect(camposCasco(d.base).map((c) => c.k)).toContain('marco'); expect(camposCasco(d.base).map((c) => c.k)).not.toContain('empotrado')
    expect(conMuros(acomodoDe(d.base).boxes, d.base.design, 900, 780, 550).some((b) => b.role === 'pared')).toBe(true)
  })
  it.each([['gola', { gola: true }], ['shaker', { frente: 'shaker' }], ['push', { pushOpen: true }], ['por fuera', { frentes: 'fuera' }], ['cubierta', { cubierta: true }], ['reglas de antes', { tv: 3 }], ['fregadero', {}]])('se arma con %s', (n, o) => {
    const key = n === 'fregadero' ? 'coc_fregadero' : 'coc_bajo', b = buildBase(suelto(key, {}, { banco: true, ...o }), cfg)
    expect(b.puertas).toBe(2); expect(b.pieces.some((p) => /^(Lateral|Base|Amarre|Zoclo|Repisa|Fondo)/.test(p.n))).toBe(false); expect(b.pieces.some((p) => p.n === 'Marco de arriba')).toBe(true)
    expect(calcBase(suelto(key, {}, { banco: true, ...o }), cfg).precio!).toBeGreaterThan(0)
  })
  it('con gola la puerta se acorta lo mismo que en el completo', () => {
    const l = (o: object) => Math.max(...buildBase(suelto('coc_bajo', {}, o), cfg).pieces.filter((p) => p.n === 'Puerta').map((p) => p.l))
    expect(l({ banco: true }) - l({ banco: true, gola: true })).toBe(l({}) - l({ gola: true }))
  })
  for (const forma of ['lineal', 'L', 'U', 'paralela'] as const) it(`cocina ${forma}: solo cambian los de puertas de abajo`, () => {
    const mods = modulesOf({ ...DEFAULT_KITCHEN, forma, tv: 5 }), con3 = mods.map((m, i) => (i === mods.findIndex((x) => x.kind === 'bajo') ? { ...m, kind: 'cajonera' as const, cajones: 3 } : m)), a = cocina({ forma, modules: con3 }), b = { ...a, kitchen: ponBanco(a.kitchen!, true) }
    const van = con3.filter(cabeBanco).length; expect(van).toBeGreaterThan(0)
    expect(cuantas(b, /^Marco de lado/)).toBe(2 * van); expect(cuantas(b, /^Marco de arriba/)).toBe(van)
    expect(cuantas(b, /^Puerta/)).toBe(cuantas(a, /^Puerta/)); expect(buildBase(b, cfg).cajones).toBe(3)
    const pa = calcBase(a, cfg).precio!, pb = calcBase(b, cfg).precio!; expect(pb).toBeLessThan(pa); expect(pb).toBeGreaterThan(pa / 4)
    // El dibujo trae lo mismo que el despiece, y todo queda dentro de su pared.
    const L = cocinaDetallada(b, cfg); expect(L.boxes.filter((x) => x.name === 'Marco de lado').length).toBe(2 * van); expect(L.boxes.filter((x) => x.name === 'Puerta' || /^Puerta/.test(x.name)).length).toBe(cuantas(b, /^Puerta/))
    const pisos = L.boxes.filter((x) => x.name === 'Banco de material'); expect(pisos.length).toBeGreaterThanOrEqual(van)
    // Quitarlo la deja como estaba.
    expect(ponBanco(b.kitchen!, false)).toEqual(a.kitchen); expect(resumenMueble(b)).toMatch(/banco de material/); expect(resumenMueble(a)).not.toMatch(/banco/)
  })
  it('un solo módulo, y uno que no', () => {
    const k0 = { ...DEFAULT_KITCHEN, tv: 5 as const }, m = modulesOf(k0).filter(cabeBanco), uno = ponBancoModulo(k0, m[0].id, true)
    expect(modulesOf(uno).filter((x) => vaEnBanco(uno, x)).map((x) => x.id)).toEqual([m[0].id])
    const menos = ponBancoModulo(ponBanco(k0, true), m[0].id, false); expect(modulesOf(menos).filter((x) => vaEnBanco(menos, x)).length).toBe(m.length - 1)
    expect(modulesOf(ponBancoModulo(uno, m[0].id, false)).some((x) => 'banco' in x)).toBe(false)
    // Al repartir otra vez, la cocina sigue en su banco.
    const otra = { ...ponBanco(k0, true), modules: undefined, forma: 'lineal' as const }; expect(modulesOf(otra).some((x) => vaEnBanco(otra, x))).toBe(true)
  })
  it('el taller pone primero los marcos y luego arma lo demás', () => {
    const b = buildBase({ ...cocina(), kitchen: ponBanco({ ...DEFAULT_KITCHEN, tv: 5 }, true) }, cfg), pasos = assemblySteps({ pieces: b.pieces, hw: b.hw } as never), t = pasos.map((x) => x.title)
    expect(t.indexOf('Pon los marcos')).toBeGreaterThan(0); expect(t.indexOf('Arma la caja')).toBe(t.indexOf('Pon los marcos') + 1); expect(pasos.find((x) => x.title === 'Pon los marcos')!.pieces.join()).not.toMatch(/Lateral/)
    const m = drillPlans(b.pieces).find((x) => x.name === 'Marco de lado')!, p = drillPlans(b.pieces).find((x) => x.name === 'Puerta' && x.l === 752)!
    expect(m.holes.map((h) => h.x)).toEqual(p.holes.map((h) => h.x + 18))
    const solo = assemblySteps({ pieces: buildBase(suelto('coc_bajo', {}, { banco: true }), cfg).pieces, hw: { corr: {}, bis: 4 } } as never).map((x) => x.title); expect(solo).not.toContain('Arma la caja')
  })
  it('se pinta igual el dibujo que el despiece', () => {
    const k = { ...ponBanco({ ...DEFAULT_KITCHEN, tv: 5 }, true), tonos: { abajo: { n: 'Nogal', hex: '#643' }, todo: { n: 'Blanco', hex: '#fff' } } }, s = { ...cocina(), kitchen: k }
    const L = cocinaDetallada(s, cfg); for (const m of modulesOf(k).filter(cabeBanco)) {
      const suyas = L.boxes.filter((b) => b.grab?.id === m.id && b.ref?.part !== 'libre' && b.tono), n = (t: string) => suyas.filter((b) => b.tono!.n === t).length
      const p = pintaPiezas(buildBase({ key: 'coc_bajo', values: { ancho: m.kind === 'esquinero' ? 300 : m.ancho, alto: 780, fondo: 550, puertas: modDoors(m) }, opts: { ...s.opts, banco: true, cubierta: false } }, cfg).pieces, tonosModulo(k, m)), q = (t: string) => p.reduce((a, x) => a + (x.tono === t ? x.q : 0), 0)
      expect([n('Blanco'), n('Nogal')]).toEqual([q('Blanco'), q('Nogal') + (m.kind === 'esquinero' ? 1 : 0)])
    }
  })
  it('por medidas: 2 m con un módulo de cajones', () => {
    const s = { ...DEFAULT_SPECS.bajo, largo: 200, puertas: 2, cajones: 3, modCajones: 1, tv: 5 as const }, t = { ...s, banco: true as const }, n = (x: typeof s, re: RegExp) => cutList(x).filter((p) => re.test(p.name)).reduce((a, p) => a + p.qty, 0)
    expect(n(t, /^Marco de lado/)).toBe(2); expect(n(t, /^Marco de arriba/)).toBe(1); expect(n(t, /^Lateral(?! de caj)/)).toBe(2); expect(n(t, /^Puerta/)).toBe(n(s, /^Puerta/)); expect(n(t, /^Frente de caj/)).toBe(3); expect(n(t, /^Repisa/)).toBe(0)
    expect(n({ ...t, tv: 4 } as never, /^Marco de lado/)).toBe(2)
    const precio = (x: typeof s) => anchoredJob(x, cfg, DEFAULT_TYPES.cocina_inf, { suave: true, conBajos: true }).precio!
    expect(precio(t)).toBeLessThan(precio(s)); expect(precio(t)).toBeGreaterThan(0)
  })
})
