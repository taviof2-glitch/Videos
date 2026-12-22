import { describe, expect, it } from 'vitest'
import { acceptedHours, addWorkDays, capacity, deliveryWindow, isWorkDay, rangeText, windowWhy, workDaysUntil } from './capacity'
import { isHoliday } from './dates'
import type { JobItem } from './jobs'
import type { Business, Quote } from './types'

const biz = { quoter: { cfg: { hDia: 8 } } } as unknown as Business
const sinSurtir = { quoter: { cfg: { hDia: 8, diasSurtir: 0 } } } as unknown as Business
const job = (stage: string, extra = {}) => ({ id: stage, kind: 'sale', title: '', folio: '', totalCents: 0, incomeCents: 0, balanceCents: 0, job: { stage, startedAt: '', ...extra } }) as unknown as JobItem

describe('capacidad del taller', () => {
  it('suma lo que falta y salta domingos', () => {
    expect(addWorkDays('2026-11-28', 1)).toBe('2026-11-30') // sábado → lunes (domingo no cuenta)
    const cap = capacity(biz, [job('anticipo'), job('armado'), job('instalado')], '2026-11-28')
    // 16 + 16×0.45 = 23.2 h de pendiente; + 16 h de la nueva = 39.2 h → 5 días de 8 h, después de 3 días para el material
    expect(cap.backlogHours).toBe(23)
    expect(cap.leadDays).toBe(3)
    expect(cap.nextDelivery).toBe('2026-12-08')
    // Sin días de material, como antes.
    expect(capacity(sinSurtir, [job('anticipo'), job('armado'), job('instalado')], '2026-11-28').nextDelivery).toBe('2026-12-04')
  })
  it('la entrega de una cotización nueva va después de lo que hay en el taller, en rango', () => {
    expect(rangeText('2026-12-28', '2026-12-30', '2026-12-21')).toBe('del 28 al 30 de diciembre')
    expect(rangeText('2026-12-29', '2027-01-04', '2026-12-21')).toBe('del 29 de diciembre al 4 de enero de 2027')
    // Sin obras: 3 días de material + 12 h (2 días) desde el lunes 21, sin contar Navidad ni el domingo → lunes 28.
    const libre = deliveryWindow(biz, [], '2026-12-21', 12)
    expect(libre.from).toBe('2026-12-28')
    expect(libre.text).toBe('del 28 al 30 de diciembre')
    expect(windowWhy(libre)).toBe('3 días para el material + 12 h de esto')
    // Con 5 obras por empezar (80 h) se recorre: 92 h = 12 días de trabajo, y brinca también el 1 de enero.
    const lleno = deliveryWindow(biz, [1, 2, 3, 4, 5].map(() => job('anticipo')), '2026-12-21', 12)
    expect(lleno.backlogHours).toBe(80)
    expect(lleno.from).toBe('2027-01-09')
    expect(lleno.from > libre.to).toBe(true)
    expect(lleno.text).toContain('enero de 2027')
  })
  it('no promete en día festivo ni en los días que el dueño apuntó', () => {
    for (const d of ['2026-12-25', '2027-01-01', '2026-02-02', '2026-03-16', '2026-05-01', '2026-09-16', '2026-11-16']) expect(isHoliday(d), d).toBe(true)
    for (const d of ['2026-12-24', '2026-02-09', '2026-11-23']) expect(isHoliday(d), d).toBe(false)
    // Jueves 24 → el viernes es Navidad → sábado 26.
    expect(addWorkDays('2026-12-24', 1)).toBe('2026-12-26')
    expect(workDaysUntil('2026-12-23', '2026-12-28')).toBe(3) // 24, 26 y 28
    // Vacaciones del 26 (ese año) y el 24 de cada año.
    const off = ['2026-12-26', '12-24']
    expect(isWorkDay('2026-12-24', off)).toBe(false)
    expect(isWorkDay('2027-12-24', off)).toBe(false)
    expect(addWorkDays('2026-12-23', 1, off)).toBe('2026-12-28')
    const vacaciones = { quoter: { cfg: { hDia: 8, diasSurtir: 0 }, diasNo: off } } as unknown as Business
    expect(capacity(vacaciones, [], '2026-12-23', 8).nextDelivery).toBe('2026-12-28')
    expect(capacity(sinSurtir, [], '2026-12-23', 8).nextDelivery).toBe('2026-12-24')
  })
  it('las cotizaciones aceptadas que aún no son obra también ocupan el taller', () => {
    const quote = (id: string, extra = {}) => ({ id, title: 'Closet', status: 'accepted', ...extra }) as unknown as Quote
    const quotes = [quote('a'), quote('b'), quote('c', { status: 'pending' }), quote('d', { job: { stage: 'corte', startedAt: '' } }), quote('e', { noJob: true })]
    // Solo «a» y «b» cuentan: 16 h cada una (hechas a mano).
    expect(acceptedHours(biz, quotes)).toBe(32)
    expect(acceptedHours(biz, quotes, 'a')).toBe(16)
    const solo = deliveryWindow(biz, [], '2026-11-02', 8)
    const con = deliveryWindow(biz, [], '2026-11-02', 8, quotes)
    expect(con.acceptedHours).toBe(32)
    expect(con.from > solo.from).toBe(true)
    expect(windowWhy(con)).toBe('3 días para el material + 32 h de cotizaciones aceptadas + 8 h de esto')
  })
})

import { jobHours } from './capacity'
import { jobProfit } from './jobProfit'
describe('horas que pone el dueño', () => {
  it('mandan sobre lo calculado', () => {
    expect(jobHours(biz, job('anticipo', { planHours: 6 }))).toBe(6)
    expect(jobHours(biz, job('anticipo', { planHours: 6 }), true)).toBe(16)
    expect(capacity(biz, [job('anticipo', { planHours: 6 })], '2026-11-28').backlogHours).toBe(6)
    expect(jobProfit(biz, { ...job('anticipo', { planHours: 6 }), incomeCents: 100000 })).toMatchObject({ hours: 6, hoursFrom: 'plan' })
  })
})
