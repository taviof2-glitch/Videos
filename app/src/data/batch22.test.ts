import { describe, expect, it } from 'vitest'
import { deliveryLoad, workDaysUntil } from './capacity'
import { hourProfitByType } from './hourProfit'
import type { JobItem } from './jobs'
import { pricesAgeDays, suggestAdvance } from './quoter'
import type { Business } from './types'

const biz = { id: 'b', name: 'T', currency: 'MXN', timezone: 'America/Mexico_City' } as unknown as Business
const job = (id: string, deliveryDate: string | undefined, stage: JobItem['job']['stage'] = 'anticipo', startedAt = '2026-12-01T18:00:00.000Z'): JobItem =>
  ({ id, kind: 'sale', title: 'Closet', totalCents: 1000000, incomeCents: 1000000, balanceCents: 0, job: { stage, startedAt, deliveryDate } }) as unknown as JobItem

describe('tanda 22', () => {
  it('anticipo sugerido cubre el material', () => {
    expect(suggestAdvance(1000000, 50, 300000)).toEqual({ cents: 500000, coversMaterial: false })
    expect(suggestAdvance(1000000, 30, 412300)).toEqual({ cents: 420000, coversMaterial: true })
    expect(suggestAdvance(1000000, 50, 2000000).cents).toBe(1000000)
  })
  it('aviso de precios viejos', () => {
    expect(pricesAgeDays({ quoter: {} })).toBeUndefined()
    expect(pricesAgeDays({ quoter: { pricedAt: '2026-10-01T00:00:00.000Z' } }, Date.parse('2026-12-10T00:00:00.000Z'))).toBe(70)
  })
  it('carga del taller para una fecha de entrega', () => {
    // Del viernes 4 al lunes 7 de diciembre de 2026: sábado y lunes (el domingo no se trabaja).
    expect(workDaysUntil('2026-12-04', '2026-12-07')).toBe(2)
    const jobs = [job('a', '2026-12-07'), job('b', '2026-12-07'), job('c', '2026-12-30'), job('d', '2026-12-05', 'instalado')]
    const l = deliveryLoad(biz, jobs, '2026-12-04', '2026-12-07')
    expect(l).toMatchObject({ neededHours: 32, availableHours: 18, over: true, others: 1 })
    expect(deliveryLoad(biz, jobs, '2026-12-04', '2026-12-30').over).toBe(false)
  })
  it('ganancia por tipo de mueble cuenta todas las obras y filtra por mes', () => {
    const rows = hourProfitByType(biz, [job('a', undefined), job('b', undefined, 'anticipo', '2026-11-10T18:00:00.000Z')])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ jobs: 2, estimated: true })
    expect(hourProfitByType(biz, [job('a', undefined), job('b', undefined, 'anticipo', '2026-11-10T18:00:00.000Z')], '2026-12-01')[0].jobs).toBe(1)
    // Empezada el 30 de noviembre a las 8 pm de México (ya era 1 de diciembre en UTC): no es de diciembre.
    expect(hourProfitByType(biz, [job('a', undefined), job('c', undefined, 'anticipo', '2026-12-01T02:00:00.000Z')], '2026-12-01')[0].jobs).toBe(1)
  })
})
