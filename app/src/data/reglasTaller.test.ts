import { describe, expect, it } from 'vitest'
import { acomodoDe, buildBase, calcBase, defaultOpts, defaultValues, NOTA_POR_FUERA, TEMPLATES, templateOf, type BaseState } from './bases'
import { cutList, DEFAULT_SPECS, type FurnitureKind } from './cutlist'
import { AEREOS, altoCaja, DESIGN_KEY, layoutDesign, leaf, split, type Design } from './design'
import { camposCasco, desdeCero } from './designEdit'
import { DEFAULT_CONFIG as cfg } from './quoter'
import './workshop'
import { toDesign } from './toDesign'
import { revisa, revisaCampos } from './toDesign/revisa.testutil'
import { drillPlans } from './workshop'

const nuevo = (key: string, v = {}, o = {}): BaseState => { const t = templateOf(key); return { key, values: { ...defaultValues(t), ...v }, opts: { ...defaultOpts(cfg, t), tv: 5, ...o } } }
const caja = (d: Partial<Design>): Design => ({ v: 2, zoclo: 0, fondo: true, armado: { fondo: 'sobrepuesto' }, root: leaf(), aTope: true, frentes: 'dentro', ...d })
const pz = (L: { pieces: { n: string; q: number; l: number; a: number }[] }, n: string) => L.pieces.filter((p) => p.n === n).map((p) => [p.q, p.l, p.a])

describe('las reglas del taller', () => {
  it('dos puertas en un claro de 65 salen de 32', () => {
    const L = layoutDesign(caja({ root: leaf('puertas') }), 680, 900, 400, 15)
    expect(pz(L, 'Puerta')).toEqual([[2, 864, 320]])
    expect(L.boxes.filter((b) => b.ref?.part === 'puerta').map((b) => [b.x, b.z])).toEqual([[18, 385], [342, 385]])
  })
  it('un cajón por fuera en 50 mide 49.4 y por dentro, 46.4 en un claro de 47', () => {
    expect(pz(layoutDesign(caja({ root: leaf('cajones', 2), frentes: 'fuera' }), 500, 600, 450, 15), 'Tapa de cajón')[0][2]).toBeLessThanOrEqual(494)
    expect(layoutDesign(caja({ root: leaf('cajones', 2), frentes: 'fuera' }), 500, 600, 450, 15).boxes.find((b) => b.ref?.part === 'cajon')!.w).toBe(494)
    expect(layoutDesign(caja({ root: leaf('cajones', 2) }), 500, 600, 450, 15).boxes.find((b) => b.ref?.part === 'cajon')!.w).toBe(464)
  })
  it('la caja del cajón: 5 cm menos de fondo, 45 lo más, claro menos 2.5 y otros 3 el frente', () => {
    for (const [fondo, largo] of [[400, 350], [450, 400], [500, 450], [600, 450]]) {
      const L = layoutDesign(caja({ root: leaf('cajones', 2) }), 480, 500, fondo, 15)
      expect(pz(L, 'Lateral de cajón')[0][1], `${fondo}`).toBe(largo)
      expect(pz(L, 'Frente y contrafrente de cajón')[0][1]).toBe(395)
      expect(L.hw.corr).toEqual({ [largo]: 2 })
    }
  })
  it('la cara de 30 lleva caja de 20, la de 25 de 15, la de 20 de 10 y las chicas un poco menos', () => {
    expect([400, 300, 250, 200, 150, 100].map(altoCaja)).toEqual([200, 200, 150, 100, 100, 75])
  })
  it('en un mueble de 1.20, arriba y abajo miden 1.20 y las verticales 3 cm menos; con zoclo también', () => {
    for (const zoclo of [0, 80]) {
      const L = layoutDesign(caja({ zoclo, root: split('col', [leaf(), leaf('puertas')]) }), 1200, 1200, 450, 15)
      expect(pz(L, 'Base y techo')).toEqual([[2, 1200, 450]])
      expect(pz(L, 'Lateral')).toEqual([[2, 1170 - zoclo, 450]]); expect(pz(L, 'División vertical')).toEqual([[1, 1170 - zoclo, 450]])
    }
  })
  it('todo el catálogo: aéreos con laterales completos, los demás a tope, frentes al ras y nada encimado', () => {
    const viejos: string[] = [], mal: string[] = []
    for (const t of TEMPLATES) {
      if (t.key === 'cocina' || t.key === DESIGN_KEY) continue
      const s = nuevo(t.key), d = toDesign(s, cfg), b = buildBase(s, cfg)
      if ('no' in d) { if (b.puertas + b.cajones) { viejos.push(t.key); expect(b.notes).toContain(NOTA_POR_FUERA) } continue }
      try {
        const L = revisa(d.base, t.key), D = d.base.design!
        for (const x of [D, ...(D.cuerpos ?? []).map((c) => c.design)]) { if (!x.sinCaja) expect(!!x.aTope, t.key).toBe(!AEREOS.has(t.key)) }
        const suma = (ps: { l: number; a: number; q: number }[]) => Math.round(ps.reduce((n, p) => n + p.l * p.a * p.q, 0))
        expect(suma(b.pieces), t.key).toBe(suma(buildBase(d.base, cfg).pieces))
        for (const f of L.boxes) if (f.ref?.part === 'cajon' || f.ref?.part === 'puerta') expect(f.z + f.d, `${t.key} ${f.name}`).toBeLessThan(d.base.values.fondo + 0.5)
      } catch (e) { mal.push(`${t.key}: ${(e as Error).message.split('\n')[0]}`) }
    }
    expect(mal).toEqual([])
    expect(viejos.sort()).toEqual(['bote_basura', 'cama_alta', 'esquinero_L', 'esquinero_alto', 'puerta_mueble', 'puertas_closet', 'zapatera_abatible'])
  })
  it('el precio del catálogo no se mueve: solo cambian las piezas', () => {
    const mal = TEMPLATES.filter((t) => t.key !== DESIGN_KEY).flatMap((t) => { const s = nuevo(t.key), a = calcBase(s, cfg), b = calcBase({ ...s, opts: { ...s.opts, tv: 4 } }, cfg); return Math.abs((a.precio ?? 0) - (b.precio ?? 0)) > 0.5 ? [`${t.key} ${b.precio} ${a.precio}`] : [] })
    expect(mal).toEqual([])
  })
  it('por fuera también se puede, en el catálogo y en el 3D', () => {
    const s = nuevo('comoda', {}, { frentes: 'fuera' }), d = toDesign(s, cfg)
    expect('no' in d ? d.no : d.base.design!.frentes).toBe('fuera')
    expect(camposCasco(desdeCero(nuevo(DESIGN_KEY), { ancho: 900, total: 900, fondo: 400 })).map((c) => c.k)).toEqual(expect.arrayContaining(['a_tope', 'frentes']))
  })
  it('todo lo que se ofrece en cada pieza se puede armar', () => {
    revisaCampos({ ...desdeCero(nuevo(DESIGN_KEY), { ancho: 1200, total: 1200, fondo: 450 }), design: caja({ zoclo: 80, root: split('col', [leaf('cajones', 3), { ...leaf('puertas'), dentro: leaf('repisas', 2) }]) }) }, 'reglas')
  })
  it('lo cotizado por medidas sale igual que su 3D', () => {
    for (const k of Object.keys(DEFAULT_SPECS) as FurnitureKind[]) {
      const s = { ...DEFAULT_SPECS[k], tv: 5 as const, ...(k !== 'escritorio' && { puertas: 2 }) }, ps = cutList(s)
      expect(ps.length, k).toBeGreaterThan(3)
      if (k !== 'escritorio') expect(ps.some((p) => /^Puerta/.test(p.name) && p.dentro), k).toBe(true)
      expect(JSON.stringify(cutList({ ...s, tv: 4 }))).not.toBe(JSON.stringify(ps))
    }
  })
  it('las bases de bisagra caen con las cazoletas y van más atrás', () => {
    const p = drillPlans(layoutDesign(caja({ root: leaf('puertas') }), 680, 900, 400, 15).pieces), l = p.find((x) => x.name === 'Lateral')!, d = p.find((x) => x.name === 'Puerta')!
    expect(l.holes.map((h) => h.x)).toEqual(d.holes.map((h) => h.x + 3)); expect(l.holes[0].y).toBe(52)
  })
  it('acomodo de un clóset nuevo', () => { const d = toDesign(nuevo('closet'), cfg); expect('no' in d ? d.no : acomodoDe(d.base, cfg).ok).toBe(true) })
})
