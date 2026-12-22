import { describe, expect, it } from 'vitest'
import { profitVerdict } from './jobProfit'

describe('veredicto de ganancia', () => {
  it('bien si gana lo planeado; sugiere subir si queda corto o pierde', () => {
    expect(profitVerdict({ incomeCents: 10000, estimatedCostCents: 6000, realCostCents: 6000, profitCents: 4000 }).tone).toBe('good')
    const ok = profitVerdict({ incomeCents: 10000, estimatedCostCents: 6000, realCostCents: 8000, profitCents: 2000 })
    expect(ok).toMatchObject({ tone: 'ok', planned: 4000, raisePct: 20 })
    expect(profitVerdict({ incomeCents: 10000, realCostCents: 12000, profitCents: -2000 })).toMatchObject({ tone: 'bad', raisePct: 38 })
  })
})
