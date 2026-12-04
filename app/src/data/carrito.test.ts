import { expect, test } from 'vitest'
import { calcBase, defaultOpts, defaultValues, TEMPLATES } from './bases'
import { baseStd, DEFAULT_CONFIG, priceFromCost } from './quoter'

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
