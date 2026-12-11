import { describe, expect, it } from 'vitest'
import { statementRows, statementText } from './statement'

describe('estado de cuenta', () => {
  it('lleva el saldo en orden de fecha', () => {
    const rows = statementRows(
      [{ date: '2026-11-01T10:00', concept: 'Closet', amountCents: 2000000, status: 'credit' }, { date: '2026-11-20T10:00', concept: 'Repisa', amountCents: 150000, status: 'paid' }, { date: '2026-10-01', concept: 'Borrada', amountCents: 9, status: 'credit', deletedAt: 'x' }] as never,
      [{ date: '2026-11-01T10:05', amountCents: 1000000, direction: 'in' }, { date: '2026-11-15T09:00', amountCents: 400000, direction: 'in' }, { date: '2026-11-16', amountCents: 500, direction: 'in', deletedAt: 'x' }] as never,
    )
    expect(rows.map((r) => r.balanceCents)).toEqual([2000000, 1000000, 600000, 600000])
    expect(statementText('Ana', 'House Lite', rows, (c) => `$${c / 100}`, (d) => d.slice(0, 10))).toContain('Saldo pendiente: $6000')
  })
})
