import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, priceFromCost } from './quoter'
import { calcService, metrosDeMas, SERVICES, type ServState } from './services'

const qty = (st: ServState, name: RegExp) => calcService(st, DEFAULT_CONFIG).lines.find((l) => name.test(l.n))?.qty

describe('servicios extra', () => {
  it('muro de drywall de 4 × 2.44 m, una cara, postes a 61 cm', () => {
    const st: ServState = { key: 'drywall', values: { tipo: 1, largo: 4, alto: 2.44, caras: 1, sep: 0.61 } }
    expect(qty(st, /^Canal/)).toBe(3)
    expect(qty(st, /^Poste/)).toBe(8)
    expect(qty(st, /^Placa/)).toBe(4)
    expect(qty(st, /^Tornillo 1/)).toBe(100)
    const a = calcService(st, DEFAULT_CONFIG)
    const b = calcService({ ...st, values: { ...st.values, sep: 0.406 } }, DEFAULT_CONFIG)
    expect(priceFromCost(DEFAULT_CONFIG, b.material, b.hours).costCents).toBeGreaterThan(priceFromCost(DEFAULT_CONFIG, a.material, a.hours).costCents)
  })
  it('mesa de río de 1800 × 900 con río de 200 y 40 de espesor: unos 15.8 L de resina', () => {
    expect(qty({ key: 'resina', values: { tipo: 1, largo: 180, ancho: 90, espesor: 4, rio: 20 } }, /^Resina/)).toBeCloseTo(15.84, 1)
  })
  it('la estantería industrial del ejemplo lleva 2 tramos de tubo de 20×20', () => {
    expect(qty({ key: 'herreria', values: { m20: 9.6, repisas: 4, repL: 600, repA: 300, tornillos: 20 } }, /^Tubo 20×20/)).toBe(2)
  })
  it('todos los servicios calculan algo con sus valores iniciales', () => {
    for (const s of SERVICES) {
      const r = calcService({ key: s.key, values: {} }, DEFAULT_CONFIG)
      expect(r.hours, s.key).toBeGreaterThan(0)
      expect(Number.isFinite(r.material), s.key).toBe(true)
    }
  })
})

describe('servicios: detalles', () => {
  it('perfil J y bruña Z en drywall, y m² en aluminio para el precio por m²', () => {
    expect(qty({ key: 'drywall', values: { tipo: 1, largo: 4, alto: 2.44, perfilJ: 6, brunaZ: 3 } }, /^Perfil J/)).toBe(2)
    expect(calcService({ key: 'aluminio', values: { ancho: 1.2, alto: 1.2, cantidad: 2 } }, DEFAULT_CONFIG).m2).toBeCloseTo(2.88)
  })
})

describe('espejo por cm²', () => {
  it('60 × 100 cm a $0.06 el cm² cuesta $360 y siempre está encendido', async () => {
    const { isOn, serviceTitle } = await import('./services')
    const st: ServState = { key: 'espejo', values: { ancho: 60, alto: 100 } }
    const r = calcService(st, DEFAULT_CONFIG)
    expect(r.material).toBeCloseTo(360)
    expect(r.lines).toHaveLength(1)
    expect(isOn('espejo')).toBe(true)
    expect(isOn('drywall')).toBe(false)
    expect(serviceTitle(st)).toBe('Espejo a la medida · 60 cm × 100 cm')
  })
  it('con tu precio por cm², varios espejos y pegado suma el silicón', () => {
    const r = calcService({ key: 'espejo', values: { ancho: 50, alto: 80, cantidad: 2, inst: 1 } }, DEFAULT_CONFIG, { p: { espejo: { cm2: 0.1 } } })
    expect(r.material).toBeCloseTo(8000 * 0.1 + 90)
  })
})

describe('metros que en realidad eran centímetros', () => {
  const campos = SERVICES.flatMap((s) => s.fields.map((f) => ({ s: s.key, f })))
  it('todo campo de largo, ancho o alto en metros tiene con qué avisar', () => {
    const sinAviso = campos.filter(({ s, f }) => f.unit === 'm' && ['drywall', 'aluminio', 'madera'].includes(s) && /^(largo|ancho|alto)$/i.test(f.k) && !f.tope && !f.rango)
    expect(sinAviso.map((x) => `${x.s}.${x.f.k}`)).toEqual([])
  })
  it('120 m de muro avisa y propone 1.2; 4 m no dice nada', () => {
    const { f } = campos.find((x) => x.s === 'drywall' && x.f.k === 'largo')!
    expect(metrosDeMas(f, 120)).toBe(1.2)
    expect(metrosDeMas(f, 4)).toBeUndefined()
  })
})
