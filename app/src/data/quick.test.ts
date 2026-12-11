import { describe, expect, it } from 'vitest'
import { repeatsFrom } from './quick'
import type { Transaction } from './types'

const t = (concept: string, amountCents: number, date: string, extra: Partial<Transaction> = {}) => ({ id: date + concept, concept, amountCents, date, categoryId: 'c1', paymentMethod: 'cash', ...extra }) as Transaction

describe('atajos para repetir gastos y ventas', () => {
  it('los conceptos más repetidos primero, con el monto de la última vez', () => {
    const r = repeatsFrom([t('Gasolina', 60000, '2026-11-30'), t('Comida', 15000, '2026-11-29'), t('gasolina', 50000, '2026-11-28'), t('Tornillos', 9000, '2026-11-27'), t('', 100, '2026-11-26'), t('Compra de hojas', 900000, '2026-11-25', { purchaseId: 'p' })])
    expect(r.map((x) => x.concept)).toEqual(['Gasolina', 'Comida', 'Tornillos'])
    expect(r[0]).toMatchObject({ amountCents: 60000, times: 2, categoryId: 'c1' })
  })
})

import { categoryOf } from './galleryCats'
describe('tipo de mueble por el título', () => {
  it('una cotización sin título no truena', () => {
    expect(categoryOf('')).toBe('otro')
    expect(categoryOf(undefined)).toBe('otro')
    expect(categoryOf('Closet de 2.4 m')).toBe('closet')
  })
})
