import { describe, expect, it } from 'vitest'
import { daysBetween, isFutureDay, isValidDayKey } from './dates'

describe('claves de día', () => {
  it('valida fechas reales y rechaza las que se desbordan', () => {
    for (const ok of ['2026-02-28', '2028-02-29', '2026-12-31']) expect(isValidDayKey(ok)).toBe(true)
    for (const bad of ['2026-02-31', '2027-02-29', '2026-13-01', '2026-1-1', '31/12/2026', '', 'hoy']) expect(isValidDayKey(bad)).toBe(false)
  })
  it('cuenta días entre fechas', () => {
    expect(daysBetween('2026-03-01', '2026-03-04')).toBe(3)
    expect(daysBetween('2026-03-04', '2026-03-01')).toBe(-3)
    expect(daysBetween('2026-02-28', '2026-03-01')).toBe(1)
    expect(daysBetween('2026-05-05', '2026-05-05')).toBe(0)
  })
})

describe('movimientos con fecha de después', () => {
  it('se decide con el día del negocio, no con la hora ni con UTC', () => {
    const mx = 'America/Mexico_City'
    const now = new Date('2026-12-23T02:00:00.000Z') // 22 de diciembre, 8 p. m. en México
    expect(isFutureDay('2026-12-23T05:59:00.000Z', mx, now)).toBe(false) // hoy a las 11:59 p. m.
    expect(isFutureDay('2026-12-23T06:00:00.000Z', mx, now)).toBe(true)
    expect(isFutureDay('2026-12-01T12:00:00.000Z', mx, now)).toBe(false)
  })
})
