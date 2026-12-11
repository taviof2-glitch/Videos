import { expect, test } from 'vitest'
import { calcBase, defaultOpts, defaultValues, TEMPLATES } from './bases'
import { baseStd, calcQuote, DEFAULT_CONFIG, DEFAULT_TYPES, priceFromCost } from './quoter'

const t = TEMPLATES.find((x) => x.key === 'carrito')!
const calc = (v: Record<string, number> = {}) => calcBase({ key: 'carrito', values: { ...defaultValues(t), ...v }, opts: defaultOpts(DEFAULT_CONFIG, t) }, DEFAULT_CONFIG)
const price = (v: Record<string, number> = {}) => { const r = calc(v); return priceFromCost(DEFAULT_CONFIG, r.material, r.hours, 0, true, baseStd(r)).priceCents / 100 }

test('carrito: el de referencia sale en su precio (redondeado a 50) y los demás en proporción', () => {
  expect(price()).toBe(1300)
  expect(price({ cajones: 4 })).toBeGreaterThan(1300)
  expect(price({ cajones: 1 })).toBeLessThan(1300)
  expect(price({ ancho: 800, alto: 1200, fondo: 500 })).toBeGreaterThan(1300)
})

test('carrito: 3 cajones, ruedas y sin jaladeras', () => {
  const r = calc()
  expect(r.built.cajones).toBe(3)
  expect(r.apoyo).toEqual({ tipo: 'ruedas', n: 4 })
  expect(r.built.hw.jal).toBe(0)
  expect(r.built.pieces.find((p) => p.n === 'Tapa de cajón')).toMatchObject({ l: 496, q: 3 })
  expect(r.built.notes.some((n) => n.includes('Precio amarrado'))).toBe(true)
})

test('carrito en Cotizar: sale en su precio aunque «Otro a la medida» tenga costos puestos', () => {
  const st = { key: 'carrito', values: defaultValues(t), opts: defaultOpts(DEFAULT_CONFIG, t) }
  const r = calcBase(st, DEFAULT_CONFIG)
  const types = { ...DEFAULT_TYPES, otro: { ...DEFAULT_TYPES.otro, h: 1.3, c: 1, hr: 8, m: 500 } }
  const q = calcQuote(DEFAULT_CONFIG, types, { type: 'otro', q: 1, km: 0, suave: true, pint: false, cub: false, xmat: r.material, xhrs: r.hours, base: st })
  expect(q.priceCents).toBe(130000)
})
