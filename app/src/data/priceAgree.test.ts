import { sellarBase } from './carpentry'
import { describe, expect, it } from 'vitest'
import { deFabrica, DEFAULT_SPECS } from './cutlist'
import { calcBase, defaultOpts, defaultValues, templateOf, type BaseState } from './bases'
import { moduleLine, projectTotals } from './library'
import { baseStd, calcQuote, DEFAULT_FORM, MEASURED_KIND, priceFromCost, quoterSettings } from './quoter'
import { learnedFor, learnPrices } from './priceLearning'
import type { Quote, QuoterSnapshot } from './types'

describe('los caminos del cotizador dan el mismo precio', () => {
  const { cfg, types, mats } = quoterSettings({})
  const both = (type: string) => {
    const spec = deFabrica(MEASURED_KIND[type])
    const base = { ...DEFAULT_FORM, type, km: 0 }
    return [calcQuote(cfg, types, { ...base, q: 1, med: spec }, mats).priceCents, calcQuote(cfg, types, { ...base, q: spec.largo / 100 }, mats).priceCents]
  }
  it.each(['cocina_inf', 'cocina_sup', 'closet', 'tv', 'barra'])('%s: el mueble de fábrica vale igual por medidas que por metro', (type) => {
    const [med, metro] = both(type)
    expect(med).toBe(metro)
  })
  it('cocina y clóset siguen en el precio de referencia por metro; TV y barra van al estándar por m²', () => {
    expect(both('cocina_inf')[1]).toBe(550000)
    expect(both('closet')[1]).toBe(1310000)
    expect(both('tv')[1]).toBe(315000)
    expect(both('barra')[1]).toBe(490000)
  })
  it('por medidas, más puertas en el clóset cuesta más aunque esté amarrado a la lista', () => {
    const spec = DEFAULT_SPECS.closet
    const p = (puertas: number) => calcQuote(cfg, types, { ...DEFAULT_FORM, type: 'closet', q: 1, km: 0, med: { ...spec, puertas } }, mats).priceCents
    expect(p(4)).toBeGreaterThan(p(0))
  })
})

describe('el algoritmo que aprende a cotizar', () => {
  const now = Date.parse('2026-12-01')
  const q = (type: string, ratio: number | undefined, status: string, daysAgo = 0) =>
    ({ status, createdAt: new Date(now - daysAgo * 86400000).toISOString(), quoter: { type, ...(ratio && { mine: { cents: Math.round(10000 * ratio), sugCents: 10000 } }) } as unknown as QuoterSnapshot }) as Pick<Quote, 'quoter' | 'status' | 'createdAt'>

  it('con una sola cotización se mueve poco; con más, se acerca a lo que cobra y sube la confianza', () => {
    const one = learnPrices([q('closet', 1.2, 'pending')], now).find((x) => x.key === 'closet')!
    const many = learnPrices(Array.from({ length: 6 }, () => q('closet', 1.2, 'pending')), now).find((x) => x.key === 'closet')!
    expect(one.pct).toBeGreaterThan(0)
    expect(one.pct).toBeLessThan(many.pct)
    expect(many.pct).toBeGreaterThanOrEqual(14)
    expect(many.conf).toBeGreaterThan(one.conf)
  })
  it('la aceptada pesa más que la rechazada, y la vieja menos que la nueva', () => {
    const a = learnPrices([q('tv', 1.2, 'accepted'), q('tv', 0.8, 'rejected')], now).find((x) => x.key === 'tv')!
    expect(a.pct).toBeGreaterThan(0)
    expect(a).toMatchObject({ won: 1, lost: 1 })
    const b = learnPrices([q('tv', 1.2, 'pending', 720), q('tv', 0.8, 'pending', 0)], now).find((x) => x.key === 'tv')!
    expect(b.pct).toBeLessThan(0)
  })
  it('un mueble nuevo se apoya en cómo cobra en general, y sin datos no propone nada', () => {
    const l = learnPrices([...Array.from({ length: 8 }, () => q('closet', 1.15, 'accepted')), q('barra', undefined, 'pending')], now)
    expect(l.find((x) => x.key === 'barra')!.pct).toBeGreaterThan(5)
    expect(learnedFor(l, 'closet')?.pct).toBeGreaterThan(10)
    expect(learnedFor(l, 'tv')).toBeUndefined()
    expect(learnedFor(learnPrices([], now), 'closet')).toBeUndefined()
  })
})

describe('escritorio en L', () => {
  it('con retorno lleva más piezas, más tablero y cuesta más; un retorno más largo, más', async () => {
    const { cutList } = await import('./cutlist')
    const { deskJob, deskSummary, DESK_KEY } = await import('./quoter')
    const { cfg, types, mats } = quoterSettings({})
    const recto = { largo: 150, fondo: 60, alto: 75, cajones: 2 }
    const price = (desk: typeof recto & { retorno?: number }) => calcQuote(cfg, types, { ...DEFAULT_FORM, type: DESK_KEY, q: 1, km: 0, desk }, mats).priceCents
    expect(price({ ...recto, retorno: 120 })).toBeGreaterThan(price(recto))
    expect(price({ ...recto, retorno: 160 })).toBeGreaterThan(price({ ...recto, retorno: 120 }))
    // Un retorno que no pasa del fondo no cuenta: queda recto.
    expect(price({ ...recto, retorno: 70 })).toBe(price(recto))
    expect(deskJob({ ...recto, retorno: 120 }).n).toBe('Escritorio en L')
    expect(deskSummary({ ...recto, retorno: 120 })).toContain('en L con retorno de 120 cm')
    const names = cutList({ kind: 'escritorio', ...recto, puertas: 0, entrepanos: 0, divisiones: 0, grosor: 15, retorno: 120 }).map((p) => p.name)
    expect(names).toEqual(expect.arrayContaining(['Cubierta del retorno', 'Costado del retorno', 'Faldón del retorno']))
    const ret = cutList({ kind: 'escritorio', ...recto, puertas: 0, entrepanos: 0, divisiones: 0, grosor: 15, retorno: 120 }).find((p) => p.name === 'Cubierta del retorno')!
    expect([ret.largo, ret.ancho]).toEqual([60, 60])
  })
})

describe('un módulo vale lo mismo en Biblioteca, Bases y Cotizar', () => {
  const { cfg, types, mats, over } = quoterSettings({})
  const st = (key: string): BaseState => { const t = templateOf(key); return sellarBase({ key, values: defaultValues(t), opts: defaultOpts(cfg, t) }, 3) }
  const enBases = (s: BaseState, km: number) => { const r = calcBase(s, cfg); return priceFromCost(cfg, r.material, r.hours, km, s.opts.suave, baseStd(r)).priceCents }
  const enCotizar = (s: BaseState, km: number) => { const r = calcBase(s, cfg); return calcQuote(cfg, types, { type: 'otro', q: 1, km, suave: s.opts.suave, pint: false, cub: false, xmat: r.material, xhrs: r.hours, base: s, tv: 3 }, mats, over).priceCents }

  it.each(['coc_bajo', 'coc_caj', 'alacena', 'ropero'])('%s: mismo precio sin flete y con flete', (key) => {
    const s = st(key)
    expect(moduleLine(s, cfg, types, mats, over).priceCents).toBe(enBases(s, 0))
    expect(enCotizar(s, 0)).toBe(enBases(s, 0))
    expect(enCotizar(s, 5)).toBe(enBases(s, 5))
  })
  it('el proyecto cobra el flete una sola vez y da lo mismo que al cotizarlo', () => {
    const a = st('coc_bajo'), b = st('coc_caj')
    const t = projectTotals([{ id: '1', state: a }, { id: '2', state: b }], cfg, types, mats, over, 5)
    expect(t.fleteCents).toBeGreaterThan(0)
    expect(t.totalCents).toBe(t.priceCents + t.fleteCents)
    // Al cotizar: el primero es el mueble principal, con los km del formulario; los demás van como productos.
    expect(t.totalCents).toBe(enCotizar(a, 5) + t.lines[1].priceCents)
  })
})
