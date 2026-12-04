import { expect, test } from 'vitest'
import { DEFAULT_CONFIG } from './quoter'
import { proposePieces, shopData } from './workshop'
import type { Business, Quote, QuoteJob } from './types'

const business = { id: 'b', name: 'x' } as unknown as Business
const job = { stage: 'anticipo' } as unknown as QuoteJob

test('una obra sin medidas trae un despiece propuesto por su nombre', () => {
  const d = shopData(undefined, business, job, 'Closet para recámara')
  expect(d.source).toBe('propuesto')
  expect(d.pieces.length).toBeGreaterThan(5)
  expect(d.from).toMatch(/Closet/)
})

test('por metro lineal: sale del tipo de mueble con sus metros', () => {
  const q = { title: 'Cocina', quoter: { type: 'cocina_inf', q: 2.5 } } as unknown as Quote
  const g = proposePieces(q, 'Cocina', DEFAULT_CONFIG)!
  expect(g.from).toContain('2.5 m')
  expect(g.pieces.length).toBeGreaterThan(5)
})

test('si no se sabe qué mueble es, queda vacío para capturarlo', () => {
  expect(shopData(undefined, business, job, 'Trabajo varios').source).toBe('vacio')
})

test('el despiece guardado manda sobre el calculado', () => {
  const saved = [{ n: 'Lateral', l: 700, a: 400, q: 2, e: 'D---' }]
  const d = shopData(undefined, business, { ...job, pieces: saved } as QuoteJob, 'Closet')
  expect(d.source).toBe('guardado')
  expect(d.pieces).toEqual(saved)
})
