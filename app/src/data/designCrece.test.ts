// Pedir más de lo que hay por dentro: el mueble crece justo lo que falta y lo demás se queda como estaba.
import { describe, expect, it } from 'vitest'
import { acomodoDe, buildBase, calcBase, defaultOpts, defaultValues, TEMPLATES, templateOf, type BaseState } from './bases'
import { sellarBase } from './carpentry'
import { closetPorMl } from './precioMetro'
import { toDesign } from './toDesign'
import { leaf, split } from './design'
import barra from './fixtures-barra.json'
import { agregaCaja, cambiaCampo, camposMueble, piezaDe, quitaSuelto } from './designEdit'
import { DEFAULT_CONFIG as cfg } from './quoter'
import { libre, revisa, revisaCampos } from './toDesign/revisa.testutil'
import { camposEspacio } from '../ui/piezas'
import type { Design } from './design'

const caja = (root: Design['root'], w: number, h: number): ReturnType<typeof libre> => libre({ v: 2, zoclo: 0, fondo: true, root } as Design, w, h, 500, { tv: 4 })
const campo = (s: ReturnType<typeof libre>, id: string, k: string) => camposEspacio(s, id, cfg.holgCajon as never).find((c) => c.k === k)!

describe('el mueble crece con la medida que se pide', () => {
  it('una columna más ancha de lo que cabe: crece el ancho y la otra conserva lo suyo', () => {
    const a = leaf(), b = leaf(), root = split('col', [a, b]), s = caja(root, 900, 900), antes = acomodoDe(s, cfg).splits[root.id], c = campo(s, a.id, 'ancho_espacio')
    expect(c.max).toBeLessThan(900)
    const r = cambiaCampo(s, c, 1000)
    expect(r.ok, r.avisos.join()).toBe(true)
    const sz = acomodoDe(r.base, cfg).splits[root.id]
    expect(sz[0]).toBeCloseTo(1000, 0); expect(Math.abs(sz[1] - antes[1])).toBeLessThan(1); expect(r.avisos[0]).toMatch(/creció: ahora mide .* de ancho/)
    revisa(r.base, 'columna')
  })
  it('un espacio adentro de otro: crecen los dos y los vecinos no se mueven', () => {
    const a = leaf(), b = leaf(), c0 = leaf(), otro = leaf(), dentro = split('col', [a, b]), nivel = split('row', [dentro, c0]), root = split('col', [nivel, otro]), s = caja(root, 1200, 900)
    const L = acomodoDe(s, cfg), r = cambiaCampo(s, campo(s, a.id, 'ancho_espacio'), 800), L2 = acomodoDe(r.base, cfg)
    expect(r.ok, r.avisos.join()).toBe(true)
    expect(L2.splits[dentro.id][0]).toBeCloseTo(800, 0); expect(Math.abs(L2.splits[dentro.id][1] - L.splits[dentro.id][1])).toBeLessThan(1); expect(Math.abs(L2.splits[root.id][1] - L.splits[root.id][1])).toBeLessThan(1)
  })
  it('un nivel más alto y un cajón más alto hacen crecer el alto', () => {
    const a = leaf(), caj = leaf('cajones', 3), root = split('row', [a, caj]), s = caja(root, 600, 730)
    const r = cambiaCampo(s, campo(s, a.id, 'alto_espacio'), 900)
    expect([r.ok, Math.round(acomodoDe(r.base, cfg).splits[root.id][0])]).toEqual([true, 900])
    const ref = { node: caj.id, part: 'cajon' as const, i: 1 }, c = piezaDe(s, ref)!.campos.find((x) => x.k === 'alto_cajon')!, t = cambiaCampo(s, c, 450)
    expect(t.ok, t.avisos.join()).toBe(true); expect(piezaDe(t.base, ref)!.mide.h).toBeCloseTo(450, 0)
    revisa(t.base, 'cajón')
  })
  it('hasta el tope del mueble, y en uno empotrado manda el hueco', () => {
    const a = leaf(), root = split('col', [a, leaf()]), s = caja(root, 900, 900)
    expect(cambiaCampo(s, campo(s, a.id, 'ancho_espacio'), 9000)).toMatchObject({ ok: false, avisos: [expect.stringMatching(/lo más es 600 cm/)] })
    const e = { ...s, values: { ...s.values, alto: 2300 }, design: { ...s.design!, empotrado: { marco: 70 } } } as unknown as typeof s, r = cambiaCampo(e, campo(e, a.id, 'ancho_espacio'), 1500)
    expect(r).toMatchObject({ ok: false, avisos: [expect.stringMatching(/hueco de la pared mide 90 cm/)] })
  })
})

describe('un mueble con caja, cubierta y repisero (lo que le pasó al dueño)', () => {
  const s = barra as unknown as BaseState, lat = { part: 'lateral' as const, i: 0, cuerpo: 'base' }, c = (b: BaseState, k: string) => piezaDe(b, lat)!.campos.find((x) => x.k === k)!
  it('el fondo del mueble pasa de 1.20', () => { const f = camposMueble(s).find((x) => x.k === 'fondo')!, r = cambiaCampo(s, f, 1800); expect([r.ok, r.base.values.fondo], r.avisos.join()).toEqual([true, 1800]) })
  it('la caja crece de alto: sube la cubierta y el repisero, sin estirarlos', () => {
    const r = cambiaCampo(s, c(s, 'alto_total'), 1100), y = (id: string) => r.base.design!.libres!.find((p) => p.id === id)!
    expect(r.ok, r.avisos.join()).toBe(true); expect(r.base.values.alto).toBe(2315); expect([y('cubierta').y, y('rep_costado').y, y('rep_costado').h]).toEqual([1100, 1115, 1200])
  })
  it('y de ancho y de fondo', () => {
    const r = cambiaCampo(s, c(s, 'ancho'), 800); expect(r.ok, r.avisos.join()).toBe(true); expect(c(r.base, 'ancho').valor).toBe(800)
    const f = cambiaCampo(s, c(s, 'fondo'), 1500); expect(f.ok, f.avisos.join()).toBe(true); expect(c(f.base, 'fondo').valor).toBe(1500)
  })
})

describe('agregar una caja', () => {
  const uno = () => caja(split('col', [leaf('cajones', 3), leaf('puertas')]), 900, 760), cuantas = (b: BaseState) => buildBase(b, cfg).pieces.reduce((a, p) => a + p.q, 0)
  it('la de siempre queda igual y la nueva va pegada', () => {
    const s = uno(), solo = cuantas(s)
    for (const [lado, W, H] of [['d', 1500, 760], ['i', 1500, 760], ['arriba', 900, 1160]] as const) {
      const r = agregaCaja(s, lado === 'arriba' ? { lado, w: 900, h: 400, d: 500 } : { lado, w: 600, h: 760, d: 500 })
      expect(r.ok, r.avisos.join()).toBe(true); expect([r.base.values.ancho, r.base.values.alto], lado).toEqual([W, H])
      expect(cuantas(r.base), lado).toBe(solo + cuantas(caja(leaf(), 600, 760))); revisa(r.base, lado)
      const q = quitaSuelto(r.base, { part: 'lateral', cuerpo: r.id }); expect([q.ok, q.base.values.ancho, q.base.values.alto, cuantas(q.base)], lado).toEqual([true, 900, 760, solo])
    }
  })
  it('cada una se mide aparte: la otra se recorre, crezca o se achique', () => {
    const r = agregaCaja(uno(), { lado: 'd', w: 600, h: 760, d: 500 }), [a, b] = r.base.design!.cuerpos!, c = (x: BaseState, id: string, k: string) => piezaDe(x, { part: 'lateral', i: 0, cuerpo: id })!.campos.find((q) => q.k === k)!
    for (const v of [1200, 700]) { const x = cambiaCampo(r.base, c(r.base, a.id, 'ancho'), v), d = x.base.design!; expect(x.ok, x.avisos.join()).toBe(true); expect([d.cuerpos![1].x, d.cuerpos![1].w, x.base.values.ancho]).toEqual([v, 600, v + 600]); revisa(x.base, String(v)) }
    const h = cambiaCampo(r.base, c(r.base, b.id, 'alto_total'), 1800); expect([h.ok, h.base.values.alto, h.base.design!.cuerpos![0].h]).toEqual([true, 1800, 760])
  })
  it('lo de adentro de una caja también la hace crecer', () => {
    const r = agregaCaja(uno(), { lado: 'd', w: 600, h: 760, d: 500 }), a = r.base.design!.cuerpos![0], n = a.design.root
    if (n.kind !== 'split') throw new Error('sin columnas')
    const f = camposEspacio(r.base, n.parts[0].id, undefined, a.id).find((x) => x.k === 'ancho_espacio')!, x = cambiaCampo(r.base, f, 800)
    expect(x.ok, x.avisos.join()).toBe(true); expect(x.base.design!.cuerpos![1].x).toBe(x.base.design!.cuerpos![0].w); expect(x.base.values.ancho).toBeGreaterThan(1500); revisa(x.base, 'adentro')
  })
  it('tres cajas, y todo lo que se ofrece se arma', () => {
    const r = agregaCaja(agregaCaja(uno(), { lado: 'd', w: 600, h: 760, d: 500 }).base, { lado: 'arriba', w: 900, h: 400, d: 350 }); expect(r.ok, r.avisos.join()).toBe(true)
    expect(r.base.design!.cuerpos!.map((c) => c.n)).toEqual(['Caja 1', 'Caja 2', 'Caja 3']); revisaCampos(r.base, 'tres')
  })
})

describe('cajas en los muebles de la biblioteca', () => {
  const de = (key: string, v: Record<string, number> = {}) => { const t = templateOf(key), r = toDesign(sellarBase({ key, values: { ...defaultValues(t), ...v }, opts: defaultOpts(cfg, t) }, 4), cfg); return 'base' in r ? r.base : undefined }
  const cuantas = (b: BaseState) => buildBase(b, cfg).pieces.reduce((a, p) => a + p.q, 0), precio = (b: BaseState) => calcBase(b, cfg).precio ?? 0
  const campoDe = (b: BaseState, id: string, k: string) => piezaDe(b, { part: 'lateral', i: 0, cuerpo: id }, cfg)!.campos.find((x) => x.k === k)!
  it('en todos: se agrega, el precio sube, cada caja crece, y al quitarla todo regresa', () => {
    let van = 0
    for (const t of TEMPLATES) {
      const s = de(t.key)
      if (!s?.design || s.design.empotrado) continue
      const v = s.values, p0 = precio(s)
      for (const lado of ['d', 'i', 'arriba'] as const) {
        const que = `${t.key} ${lado}`, r = agregaCaja(s, lado === 'arriba' ? { lado, w: v.ancho, h: 400, d: v.fondo } : { lado, w: 600, h: v.alto, d: v.fondo }, cfg)
        // Con cubierta corrida arriba no se puede, y lo dice.
        if (lado === 'arriba' && s.design.sinCaja && s.design.cubierta) { expect(r.avisos.join(), que).toMatch(/quita primero la cubierta/); continue }
        expect(r.ok, `${que}: ${r.avisos.join()}`).toBe(true); expect(precio(r.base), que).toBeGreaterThan(p0 + 100); van++
        const q = quitaSuelto(r.base, { part: 'lateral', cuerpo: r.id }, cfg)
        expect([q.ok, q.base.values.ancho, q.base.values.alto, q.base.values.fondo, cuantas(q.base)], que).toEqual([true, v.ancho, v.alto, v.fondo, cuantas(s)]); expect(Math.abs(precio(q.base) - p0), que).toBeLessThan(60)
        for (const c of r.base.design!.cuerpos!.filter((x) => x.nueva)) for (const k of ['ancho', 'alto_total', 'fondo']) { const f = campoDe(r.base, c.id, k), x = cambiaCampo(r.base, f, Number(f.valor) + 200, cfg); expect(x.ok, `${que} ${c.n} ${k}: ${x.avisos.join()}`).toBe(true) }
      }
    }
    expect(van).toBeGreaterThan(100)
  }, 60000)
  it('la de arriba se apoya en lo que tiene debajo, y al bajar una caja la otra no se deforma', () => {
    const b = agregaCaja(de('caja_libre') ?? caja(leaf(), 900, 760), { lado: 'd', w: 600, h: 1800, d: 400 }).base, [a, alta] = b.design!.cuerpos!, r = agregaCaja(b, { lado: 'arriba', w: a.w, h: 400, d: 400 })
    expect(r.ok, r.avisos.join()).toBe(true); expect(r.base.design!.cuerpos!.find((x) => x.id === r.id)!.y).toBe(a.h)
    const x = cambiaCampo(r.base, campoDe(r.base, a.id, 'alto_total'), a.h - 100, cfg), c = x.base.design!.cuerpos!; expect(x.ok, x.avisos.join()).toBe(true)
    expect([c.find((q) => q.id === alta.id)!.h, c.find((q) => q.id === r.id)!.h, c.find((q) => q.id === r.id)!.y]).toEqual([1800, 400, a.h - 100])
  })
  it('no se repiten los nombres', () => {
    let s = caja(leaf(), 900, 760) as BaseState
    const dos = agregaCaja(s, { lado: 'd', w: 600, h: 760, d: 500 }); s = agregaCaja(dos.base, { lado: 'd', w: 600, h: 760, d: 500 }).base
    s = agregaCaja(quitaSuelto(s, { part: 'lateral', cuerpo: dos.id }).base, { lado: 'd', w: 600, h: 760, d: 500 }).base
    expect(new Set(s.design!.cuerpos!.map((c) => c.n)).size).toBe(3)
  })
  it('con paredes nunca es más barato que empotrado', () => { const c = { closetMl: 8000, closetPar: 7000, closetDif: 7500 }; expect([0, 1, 2].map((p) => closetPorMl(c, p as 0))).toEqual([8000, 8000, 8000]); expect([0, 1, 2].map((p) => closetPorMl(cfg, p as 0))).toEqual([6250, 7000, 7500]) })
  it('un mueble de más de 2.44 de largo no dice que no cabe en la hoja, y la tarja avisa también en 3D', () => {
    expect(calcBase(caja(leaf(), 3000, 2400), cfg).built.notes.join()).not.toMatch(/no cabe en una hoja/)
    expect(calcBase(de('coc_fregadero', { fondo: 500 })!, cfg).built.notes.join()).toMatch(/tarja no alcanza/)
  })
})
