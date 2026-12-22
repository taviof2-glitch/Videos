import { describe, expect, it } from 'vitest'
import { followUpDue, followUpMessage, monthQuotes } from './followup'
import type { Quote } from './types'

const q = (p: Partial<Quote>): Quote => ({ id: 'q', businessId: 'b', number: 1, title: 'Cocina', contactId: 'c', validUntil: '2026-12-31', status: 'pending', taxRate: 0, discountCents: 0, subtotalCents: 0, taxCents: 0, totalCents: 1000000, advanceCents: 0, notes: '', createdAt: '2026-11-20T10:00:00Z', updatedAt: '', ...p })

const TZ = 'America/Mexico_City'

describe('seguimiento de cotizaciones', () => {
  it('cuenta los días en la hora del negocio, no en UTC', () => {
    // Hecha el 20 a las 7 pm de México (ya es 21 en UTC): el día 3 es el 23.
    expect(followUpDue(q({ createdAt: '2026-11-21T01:00:00Z' }), '2026-11-23', TZ)).toBe(0)
    // Hecha el 30 de noviembre a las 9 pm: cuenta en noviembre.
    expect(monthQuotes([q({ createdAt: '2026-12-01T03:00:00Z' })], '2026-11', '2026-12-05', TZ).made).toBe(1)
  })

  it('toca a los 3, 7 y 15 días, una vez cada una', () => {
    expect(followUpDue(q({}), '2026-11-22', TZ)).toBeUndefined()
    expect(followUpDue(q({}), '2026-11-23', TZ)).toBe(0)
    expect(followUpDue(q({ followUps: ['2026-11-23'] }), '2026-11-23', TZ)).toBeUndefined()
    expect(followUpDue(q({ followUps: ['2026-11-23'] }), '2026-11-26', TZ)).toBeUndefined()
    expect(followUpDue(q({ followUps: ['2026-11-23'] }), '2026-11-27', TZ)).toBe(1)
    expect(followUpDue(q({ followUps: ['a', 'b'] }), '2026-12-05', TZ)).toBe(2)
    expect(followUpDue(q({ followUps: ['a', 'b', 'c'] }), '2026-12-20', TZ)).toBeUndefined()
    expect(followUpDue(q({ status: 'converted' }), '2026-11-27', TZ)).toBeUndefined()
    expect(followUpMessage(0, { customer: 'Luis Pérez', title: 'Cocina', business: 'House Lite' })).toContain('Hola Luis')
    expect(followUpMessage(0, { customer: 'Luis', title: 'Clóset Sra. Lupita', business: 'House Lite' })).toContain('clóset Sra. Lupita')
  })
  it('el mensaje no supone el género del mueble ni deja el saludo cojo si el cliente ya no está', () => {
    for (const stage of [0, 1, 2]) {
      const sinNombre = followUpMessage(stage, { customer: '', title: 'Cocina integral', business: 'House Lite' })
      expect(sinNombre.startsWith('Hola, ')).toBe(true)
      expect(sinNombre).toContain('la cotización de su cocina integral')
      expect(sinNombre).not.toMatch(/del cocina|Hola ,/)
      expect(followUpMessage(stage, { customer: '  Ana   López', title: '', business: 'House Lite' })).toMatch(/^Hola Ana, .*la cotización[ .,]/)
    }
  })
  it('resumen del mes', () => {
    const list = [q({ status: 'converted' }), q({ status: 'rejected', totalCents: 500000 }), q({}), q({ createdAt: '2026-10-01T00:00:00Z' })]
    expect(monthQuotes(list, '2026-11', '2026-11-27', TZ)).toMatchObject({ made: 3, closed: 1, closedCents: 1000000, lost: 1, lostCents: 500000, waiting: 1, rate: 33 })
  })
})
