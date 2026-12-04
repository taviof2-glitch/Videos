import { describe, expect, it } from 'vitest'
import { calcQuote, DEFAULT_CONFIG, DEFAULT_TYPES, jobOf, lineOf, TARIMA_KEY, type QuoterForm } from './quoter'
import { TARIMA_KINDS, tarima, tarimaItems, tarimaOf, type TarimaKind } from './tarima'

const cfg = DEFAULT_CONFIG
const form = (kind: TarimaKind, q = 1, more = {}) => ({ type: TARIMA_KEY, q, km: 0, suave: false, pint: false, cub: false, xmat: 0, xhrs: 0, tarima: tarimaOf(kind, more) }) as unknown as QuoterForm

describe('muebles de tarima', () => {
  it('todos los modelos salen con su medida estándar', () => {
    for (const k of Object.keys(TARIMA_KINDS) as TarimaKind[]) {
      const r = tarima(tarimaOf(k), cfg)
      if ('error' in r) throw new Error(`${k}: ${r.error}`)
      expect(r.tarimas).toBeGreaterThanOrEqual(1)
      expect(r.tablas).toBeGreaterThan(0)
      expect(r.materialPesos).toBeGreaterThan(0)
      expect(r.horas).toBeGreaterThan(0.5)
      expect(r.piezas.every((p) => p.largoCm > 0 && p.q > 0)).toBe(true)
    }
  })
  it('la banca con respaldo de 1 m sale de pocas tarimas y sin uniones', () => {
    const r = tarima(tarimaOf('banca_resp'), cfg)
    if ('error' in r) throw new Error(r.error)
    expect(r.tarimas).toBeLessThanOrEqual(3)
    expect(r.notas.some((n) => n.includes('tramos'))).toBe(false)
  })
  it('más larga que la tabla: avisa que va en tramos', () => {
    const r = tarima({ ...tarimaOf('banca_resp'), ancho: 180 }, cfg)
    if ('error' in r) throw new Error(r.error)
    expect(r.notas.some((n) => n.includes('tramos'))).toBe(true)
  })
  it('rústica cuesta menos y lleva menos horas que barnizada', () => {
    const a = tarima(tarimaOf('mesa'), cfg), b = tarima(tarimaOf('mesa', { acabado: 'rustico' }), cfg)
    if ('error' in a || 'error' in b) throw new Error('no salió')
    expect(b.materialPesos).toBeLessThan(a.materialPesos)
    expect(b.horas).toBeLessThan(a.horas)
  })
  it('medidas malas dan el porqué', () => {
    expect(tarima({ ...tarimaOf('banca'), ancho: 10 }, cfg)).toHaveProperty('error')
    expect(tarima({ ...tarimaOf('banca_resp'), alto: 50 }, cfg)).toHaveProperty('error')
  })
  it('se cotiza dentro del Cotizador y la cantidad multiplica', () => {
    const one = calcQuote(cfg, DEFAULT_TYPES, form('banca_resp'))
    const three = calcQuote(cfg, DEFAULT_TYPES, form('banca_resp', 3))
    expect(one.priceCents).toBeGreaterThan(0)
    expect(three.priceCents).toBeGreaterThan(one.priceCents * 2)
    expect(jobOf(DEFAULT_TYPES, form('jardinera'), cfg)?.n).toBe('Jardinera de tarima')
    expect(lineOf(cfg, DEFAULT_TYPES, form('mesa_centro')).detail).toContain('madera de tarima')
  })
  it('lista de compra: tarimas por la cantidad', () => {
    const one = tarimaItems(tarimaOf('banca_resp'), cfg, 1), four = tarimaItems(tarimaOf('banca_resp'), cfg, 4)
    expect(one[0].name).toBe('Tarima de madera')
    expect(four[0].qty).toBeGreaterThan(one[0].qty)
  })
})
