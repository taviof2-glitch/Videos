import { describe, expect, it } from 'vitest'
import { addWorkDays, capacity, deliveryWindow, rangeText } from './capacity'
import type { JobItem } from './jobs'
import type { Business } from './types'

const biz = { quoter: { cfg: { hDia: 8 } } } as unknown as Business
const job = (stage: string, extra = {}) => ({ id: stage, kind: 'sale', title: '', folio: '', totalCents: 0, incomeCents: 0, balanceCents: 0, job: { stage, startedAt: '', ...extra } }) as unknown as JobItem

describe('capacidad del taller', () => {
  it('suma lo que falta y salta domingos', () => {
    expect(addWorkDays('2026-11-28', 1)).toBe('2026-11-30') // sábado → lunes (domingo no cuenta)
    const cap = capacity(biz, [job('anticipo'), job('armado'), job('instalado')], '2026-11-28')
    // 16 + 16×0.45 = 23.2 h de pendiente; + 16 h de la nueva = 39.2 h → 5 días de 8 h
    expect(cap.backlogHours).toBe(23)
    expect(cap.nextDelivery).toBe('2026-12-04')
  })
  it('la entrega de una cotización nueva va después de lo que hay en el taller, en rango', () => {
    expect(rangeText('2026-12-28', '2026-12-30', '2026-12-21')).toBe('del 28 al 30 de diciembre')
    expect(rangeText('2026-12-29', '2027-01-04', '2026-12-21')).toBe('del 29 de diciembre al 4 de enero de 2027')
    // Sin obras: 12 h = 2 días de trabajo desde el lunes 21 → miércoles 23, con 2 días de colchón.
    const libre = deliveryWindow(biz, [], '2026-12-21', 12)
    expect(libre.from).toBe('2026-12-23')
    expect(libre.text).toBe('del 23 al 25 de diciembre')
    // Con 5 obras por empezar (80 h) se recorre: 92 h = 12 días de trabajo.
    const lleno = deliveryWindow(biz, [1, 2, 3, 4, 5].map(() => job('anticipo')), '2026-12-21', 12)
    expect(lleno.backlogHours).toBe(80)
    expect(lleno.from).toBe('2027-01-04')
    expect(lleno.from > libre.to).toBe(true)
    expect(lleno.text).toContain('enero de 2027')
  })

})

import { jobHours } from './capacity'
import { jobProfit } from './jobs'
describe('horas que pone el dueño', () => {
  it('mandan sobre lo calculado', () => {
    expect(jobHours(biz, job('anticipo', { planHours: 6 }))).toBe(6)
    expect(jobHours(biz, job('anticipo', { planHours: 6 }), true)).toBe(16)
    expect(capacity(biz, [job('anticipo', { planHours: 6 })], '2026-11-28').backlogHours).toBe(6)
    expect(jobProfit(biz, { ...job('anticipo', { planHours: 6 }), incomeCents: 100000 })).toMatchObject({ hours: 6, hoursFrom: 'plan' })
  })
})
