import { describe, expect, it } from 'vitest'
import { buildBase, calcBase, calcBaseOnce, defaultOpts, defaultValues, templateOf, GOLA_LUZ, GOLA_UNERO, type BaseState } from './bases'
import { COLLECTIONS, itemsOf, moduleLine, projectTotals, restyle, searchItems } from './library'
import { DEFAULT_CONFIG, DEFAULT_TYPES } from './quoter'

const cfg = DEFAULT_CONFIG
const st = (key: string, v: Record<string, number> = {}): BaseState => { const t = templateOf(key); return { key, values: { ...defaultValues(t), ...v }, opts: defaultOpts(cfg, t) } }
const piece = (s: BaseState, name: string) => buildBase(s, cfg).pieces.find((p) => p.n.startsWith(name))!

describe('biblioteca de módulos', () => {
  it('cada colección trae módulos y todos se pueden armar con precio', () => {
    for (const c of COLLECTIONS) {
      const items = itemsOf(c, cfg)
      expect(items.length, c.name).toBeGreaterThan(0)
      for (const it of items) expect(moduleLine(it.state, cfg, DEFAULT_TYPES).priceCents, `${c.name} / ${it.name}`).toBeGreaterThan(0)
    }
  })

  it('cada módulo se calcula una sola vez y se vuelve a calcular si cambian las medidas o los costos', () => {
    const s = st('coc_bajo')
    const r = calcBaseOnce(s, cfg)
    expect(r).toEqual(calcBase(s, cfg))
    expect(calcBaseOnce(structuredClone(s), cfg)).toBe(r)
    expect(calcBaseOnce(st('coc_bajo', { ancho: 1200 }), cfg).m2).toBeGreaterThan(r.m2)
    expect(calcBaseOnce(s, { ...cfg, hoja: cfg.hoja * 2 }).material).toBeGreaterThan(r.material)
  })

  it('la colección de gola solo trae muebles de cocina y sin jaladeras', () => {
    const gola = itemsOf(COLLECTIONS.find((c) => c.key === 'coc_gola')!, cfg)
    for (const it of gola) {
      expect(it.state.opts.gola).toBe(true)
      expect(buildBase(it.state, cfg).hw.jal, it.name).toBe(0)
    }
  })

  it('gola: el bajo acorta la puerta, quita jaladeras y suma el perfil', () => {
    const normal = st('coc_bajo', { ancho: 900 })
    const gola = restyle(normal, { gola: true })
    expect(piece(gola, 'Puerta').l).toBe(piece(normal, 'Puerta').l - GOLA_LUZ)
    const b = buildBase(gola, cfg)
    expect(b.hw.jal).toBe(0)
    expect(b.extras?.find((x) => x.name === 'Perfil gola')).toMatchObject({ qty: 0.9, price: 'golaML' })
    expect(b.front?.every((p) => p.kind === 'open' || p.liso)).toBe(true)
  })

  it('gola: la cajonera de 3 lleva perfil L y un C; la alacena baja la puerta', () => {
    const caj = buildBase(restyle(st('coc_caj', { ancho: 600, cajones: 3 }), { gola: true }), cfg)
    expect(caj.extras?.find((x) => x.name === 'Perfil gola')?.qty).toBe(1.2)
    const normal = st('alacena')
    expect(piece(restyle(normal, { gola: true }), 'Puerta').l).toBe(piece(normal, 'Puerta').l + GOLA_UNERO)
  })

  it('gola no aplica a un ropero', () => {
    const r = restyle(st('ropero'), { gola: true })
    expect(r.opts.gola).toBe(false)
    expect(buildBase(r, cfg).hw.jal).toBeGreaterThan(0)
  })

  it('shaker: suma los marcos, quita el canto de los frentes, cobra pintura y sube el precio', () => {
    const normal = st('coc_bajo', { ancho: 900 })
    const shaker = restyle(normal, { frente: 'shaker' })
    const b = buildBase(shaker, cfg)
    const puertas = b.pieces.filter((p) => p.n === 'Puerta').reduce((a, p) => a + p.q, 0)
    expect(b.pieces.find((p) => p.n === 'Marco shaker (larguero)')).toMatchObject({ q: puertas * 2, mdf: true, a: 70 })
    expect(b.pieces.find((p) => p.n === 'Puerta')!.e).toBe('----')
    expect(b.extras?.some((x) => x.price === 'pintM2')).toBe(true)
    expect(calcBase(shaker, cfg).precio!).toBeGreaterThan(calcBase(normal, cfg).precio!)
  })

  it('corredera oculta: caja más ancha y cuesta más', () => {
    const normal = st('coc_caj')
    const oculta = restyle(normal, { corredera: 'oculta' })
    expect(piece(oculta, 'Frente y contrafrente').l).toBe(piece(normal, 'Frente y contrafrente').l + 16)
    expect(calcBase(oculta, cfg).material).toBeGreaterThan(calcBase(normal, cfg).material)
  })

  it('el proyecto suma precios y junta el despiece de todos los módulos', () => {
    const a = st('coc_bajo', { ancho: 900 }), b = st('coc_caj'), c = { ...st('alacena'), opts: { ...st('alacena').opts, iguales: 2 } }
    const t = projectTotals([{ id: '1', state: a }, { id: '2', state: b }, { id: '3', state: c }], cfg, DEFAULT_TYPES)
    expect(t.modules).toBe(4)
    expect(t.priceCents).toBe(t.lines.reduce((x, l) => x + l.priceCents, 0))
    const suma = [a, b, c].reduce((x, s) => x + buildBase(s, cfg).pieces.reduce((y, p) => y + p.q, 0), 0)
    expect(t.built.pieces.reduce((x, p) => x + p.q, 0)).toBe(suma)
    expect(t.board.sheets.length).toBeGreaterThan(0)
    expect(t.board.tooBig).toEqual([])
  })

  it('busca sin acentos y en todas las colecciones', () => {
    expect(searchItems('cajon', cfg).length).toBeGreaterThan(0)
    expect(searchItems('ropero', cfg).some((x) => x.state.key === 'ropero')).toBe(true)
    expect(searchItems('zzzz', cfg)).toEqual([])
  })
})

describe('estilos en todas las áreas', () => {
  it('la cocina completa con gola y shaker lo aplica a cada módulo', () => {
    const t = templateOf('cocina')
    const base: BaseState = { key: 'cocina', values: {}, opts: { ...defaultOpts(cfg, t), cubierta: false } }
    const normal = buildBase(base, cfg)
    const estilo = buildBase(restyle(base, { gola: true, frente: 'shaker', corredera: 'oculta' }), cfg)
    expect(normal.hw.jal).toBeGreaterThan(0)
    expect(estilo.extras?.some((x) => x.name === 'Perfil gola')).toBe(true)
    expect(estilo.pieces.some((p) => p.n.startsWith('Marco shaker'))).toBe(true)
    expect(calcBase(restyle(base, { gola: true, frente: 'shaker' }), cfg).precio!).toBeGreaterThan(calcBase(base, cfg).precio!)
  })

  it('las medidas del estilo salen de Mis costos', () => {
    const gola = restyle(st('coc_bajo', { ancho: 900 }), { gola: true, frente: 'shaker' })
    const a = buildBase(gola, cfg), b = buildBase(gola, { ...cfg, golaLuz: 30, shakerMarco: 60 })
    expect(b.pieces.find((p) => p.n === 'Puerta')!.l).toBe(a.pieces.find((p) => p.n === 'Puerta')!.l - 6)
    expect(b.pieces.find((p) => p.n === 'Marco shaker (larguero)')!.a).toBe(60)
  })
})
