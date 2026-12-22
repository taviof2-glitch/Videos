import { describe, expect, it } from 'vitest'
import { lostSummary, referrals, stuckJobs, surveySummary, upcomingDates } from './crm'
import type { Contact } from './types'

const c = (id: string, name: string, x: Partial<Contact> = {}): Contact => ({ id, businessId: 'b', type: 'customer', name, phone: '', documentId: '', notes: '', createdAt: '', updatedAt: '', ...x })

describe('clientes', () => {
  it('cuenta por qué se pierden las cotizaciones', () => {
    const r = lostSummary([{ status: 'rejected', lostReason: 'Precio', totalCents: 100 }, { status: 'rejected', lostReason: 'Precio', totalCents: 300 }, { status: 'rejected', totalCents: 50 }, { status: 'pending', totalCents: 9 }] as never)
    expect(r[0]).toMatchObject({ reason: 'Precio', count: 2, cents: 400 })
    expect(r[1].reason).toBe('Sin anotar')
  })
  it('junta a quién mandó cada recomendador sin importar mayúsculas', () => {
    expect(referrals([c('1', 'Ana', { referredBy: 'Doña Lupe' }), c('2', 'Beto', { referredBy: 'doña lupe' }), c('3', 'Caro')])).toEqual([{ name: 'Doña Lupe', sent: ['Ana', 'Beto'] }])
  })
  it('avisa cumpleaños y aniversarios de entrega de esta semana, también al cruzar de año', () => {
    const d = upcomingDates([c('1', 'Ana', { birthday: '01-02' }), c('2', 'Beto')], [{ contactId: '2', title: 'Closet', job: { deliveredAt: '2025-12-30' } } as never, { contactId: '2', title: 'Nuevo', job: { deliveredAt: '2026-12-29' } } as never], '2026-12-28')
    expect(d.map((x) => [x.kind, x.day])).toEqual([['aniversario', '2026-12-30'], ['cumple', '2027-01-02']])
  })
  it('marca las obras atoradas en una etapa', () => {
    const jobs = [{ id: 'a', title: 'A', job: { stage: 'corte', stageAt: '2026-12-01', startedAt: '2026-11-01' } }, { id: 'b', title: 'B', job: { stage: 'armado', startedAt: '2026-12-09T15:00:00Z' } }, { id: 'c', title: 'C', job: { stage: 'liquidado', startedAt: '2026-01-01T15:00:00Z' } }, { id: 'd', title: 'D', job: { stage: 'corte', startedAt: '2026-12-02T02:00:00Z' } }]
    // «d» empezó el 1 de diciembre a las 8 pm de México (ya era día 2 en UTC): lleva 10 días, no 9.
    expect(stuckJobs(jobs, '2026-12-11', 'America/Mexico_City').map((j) => [j.id, j.days])).toEqual([['a', 10], ['d', 10]])
  })
  it('promedia la encuesta', () => {
    expect(surveySummary([{ job: { survey: { score: 5, recommend: true } } }, { job: { survey: { score: 4 } } }, { job: {} }])).toEqual({ count: 2, avg: 4.5, recommend: 1 })
  })
})
