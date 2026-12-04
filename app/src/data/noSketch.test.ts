import { expect, test } from 'vitest'
import { DEFAULT_NIDO } from './nido'
import { buildQuoteDoc, quoteSketches } from './quote-document'
import type { Business, Quote } from './types'

const business = { id: 'b', name: 'x', currency: 'MXN', timezone: 'America/Mexico_City' } as unknown as Business
const quote = { id: 'q', number: 1, title: 'Base', createdAt: '2026-12-01T00:00:00Z', validUntil: '2026-12-15', subtotalCents: 0, taxRate: 0, taxCents: 0, totalCents: 0, notes: '', quoter: { type: 'nido', nido: DEFAULT_NIDO } } as unknown as Quote

test('la cotización lleva su boceto, y con noSketch ya no', () => {
  expect(quoteSketches(quote)).toHaveLength(1)
  expect(buildQuoteDoc({ business, quote, items: [] }).sketches).toHaveLength(1)
  expect(buildQuoteDoc({ business, quote: { ...quote, noSketch: true }, items: [] }).sketches).toBeUndefined()
})
