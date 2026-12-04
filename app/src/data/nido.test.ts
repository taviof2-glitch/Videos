import { describe, expect, it } from 'vitest'
import { DEFAULT_BASE, DEFAULT_NIDO, nido, nidoSketch, nidoSummary } from './nido'
import { calcQuote, DEFAULT_CONFIG, DEFAULT_TYPES, NIDO_KEY, priceFromCost } from './quoter'

describe('base King con individual que se saca y cajones', () => {
  it('medidas, cajones y hojas', () => {
    const r = nido(DEFAULT_NIDO, DEFAULT_CONFIG)
    if ('error' in r) throw new Error(r.error)
    expect(r.baseL).toBe(2050)
    expect(r.baseA).toBe(1950)
    expect(r.nidoProf).toBe(1040)
    // Lo que queda para cajones: 1950 − 3 espesores − 1040.
    expect(r.cajonProf).toBe(865)
    expect(r.piezas.find((p) => p.n === 'Frentes de cajón')!.q).toBe(3)
    expect(r.hojas).toBeGreaterThanOrEqual(4)
    expect(r.hojas).toBeLessThan(10)
    expect(r.materialPesos).toBeGreaterThan(r.hojas * DEFAULT_CONFIG.hoja)
  })
  it('en Queen o Matrimonial quedan cajones más cortos y avisa si no cabe', () => {
    const q = nido({ ...DEFAULT_NIDO, colchonA: 152 }, DEFAULT_CONFIG)
    expect('cajonProf' in q && q.cajonProf).toBe(455)
    const m = nido({ ...DEFAULT_NIDO, colchonA: 137, colchonL: 190 }, DEFAULT_CONFIG)
    expect('error' in m).toBe(true)
  })
  it('en el cotizador sale el precio directo', () => {
    const r = nido(DEFAULT_NIDO, DEFAULT_CONFIG)
    if ('error' in r) throw new Error(r.error)
    const f = { type: NIDO_KEY, q: 1, km: 0, suave: true, pint: false, cub: false, xmat: 0, xhrs: 0, nido: DEFAULT_NIDO }
    // Estándar del taller: $1,000 por m² de tablero (17.94 m²), redondeado a $50.
    expect(calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, f).priceCents).toBe(1795000)
    expect(calcQuote({ ...DEFAULT_CONFIG, m2Precio: 0 }, DEFAULT_TYPES, f).priceCents).toBe(priceFromCost(DEFAULT_CONFIG, r.materialPesos, r.horas, 0, true).priceCents)
  })
})

describe('base con individual: material', () => {
  it('melamina, MDF pintado y madera (triplay + sólida) dan precios distintos', () => {
    const get = (m: 'melamina' | 'mdf' | 'madera') => { const r = nido({ ...DEFAULT_NIDO, material: m }, DEFAULT_CONFIG); if ('error' in r) throw new Error(r.error); return r }
    const mel = get('melamina'), mdf = get('mdf'), mad = get('madera')
    expect(mdf.cantoM).toBe(0)
    expect(mad.solidas.map((p) => p.n)).toContain('Frentes de cajón')
    expect(mad.solidas.some((p) => p.n === 'Tapa (donde va el colchón)')).toBe(false)
    expect(mad.pt).toBeGreaterThan(0)
    expect(mad.hojas).toBeLessThan(mel.hojas)
    expect(mdf.horas).toBeGreaterThan(mel.horas)
    expect(mad.materialPesos).toBeGreaterThan(mel.materialPesos)
    const tri = nido({ ...DEFAULT_NIDO, material: 'triplay' }, DEFAULT_CONFIG)
    if ('error' in tri) throw new Error(tri.error)
    expect(tri.solidas).toHaveLength(0)
    expect(tri.cantoM).toBe(0)
    expect(tri.hojas).toBe(mel.hojas)
  })

  it('base sencilla: sin individual ni cajones cuesta menos, y los cajones y la cama extra se agregan aparte', () => {
    const ok = (x: ReturnType<typeof nido>) => { if ('error' in x) throw new Error(x.error); return x }
    const simple = ok(nido(DEFAULT_BASE, DEFAULT_CONFIG))
    expect(simple.piezas.some((p) => /Individual|caj/i.test(p.n))).toBe(false)
    expect(simple.notas[0]).toMatch(/Base sencilla de 205 × 195/)
    const drawers = ok(nido({ ...DEFAULT_BASE, cajones: 2 }, DEFAULT_CONFIG))
    expect(drawers.piezas.find((p) => p.n === 'Frentes de cajón')!.q).toBe(2)
    const full = ok(nido({ ...DEFAULT_BASE, individual: true, cajones: 3, alto: 40 }, DEFAULT_CONFIG))
    expect(simple.materialPesos).toBeLessThan(drawers.materialPesos)
    expect(drawers.materialPesos).toBeLessThan(full.materialPesos)
    expect(simple.horas).toBeLessThan(full.horas)
    // Las cotizaciones de antes (sin el campo) siguen llevando la individual.
    expect(ok(nido(DEFAULT_NIDO, DEFAULT_CONFIG)).piezas.some((p) => /Individual/.test(p.n))).toBe(true)
    expect(nidoSummary(DEFAULT_BASE)).toMatch(/sencilla/)
    expect(nido({ ...DEFAULT_BASE, alto: 20, cajones: 2 }, DEFAULT_CONFIG)).toHaveProperty('error')
  })

  it('base sencilla con cajones por los dos lados y su boceto', () => {
    const uno = nido({ ...DEFAULT_BASE, cajones: 2 }, DEFAULT_CONFIG)
    const dos = nido({ ...DEFAULT_BASE, cajones: 2, cajonesLados: 2 }, DEFAULT_CONFIG)
    if ('error' in uno || 'error' in dos) throw new Error('no debe fallar')
    const cuenta = (r: typeof uno, re: RegExp) => r.piezas.filter((p) => re.test(p.n)).reduce((t, p) => t + p.q, 0)
    expect(cuenta(dos, /frente/i)).toBe(cuenta(uno, /frente/i) * 2)
    expect(dos.materialPesos).toBeGreaterThan(uno.materialPesos)
    expect(dos.notas.join(' ')).toContain('por cada lado')
    expect(nidoSummary({ ...DEFAULT_BASE, cajones: 2, cajonesLados: 2 })).toContain('4 cajones')
    const sk = nidoSketch({ ...DEFAULT_BASE, cajones: 3 })
    expect(sk.shapes.filter((h) => h.t === 'rect' && h.role === 'drawer')).toHaveLength(3)
    expect(nidoSketch(DEFAULT_NIDO).shapes.some((h) => h.t === 'rect' && h.role === 'door')).toBe(true)
  })
})
