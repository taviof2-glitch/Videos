import { describe, expect, it } from 'vitest'
import { backupHealth } from './cloudBackup'

const now = new Date('2026-12-22T15:00:00Z')
const at = (daysAgo: number) => ({ id: daysAgo, rows: 10, created_at: new Date(now.getTime() - daysAgo * 86_400_000).toISOString() })

describe('cómo va el respaldo semanal de la nube', () => {
  it('al día: dice hace cuánto fue el último', () => {
    expect(backupHealth([at(0)], now)).toEqual({ tone: 'ok', text: 'Último respaldo: hoy.' })
    expect(backupHealth([at(1), at(8)], now)).toEqual({ tone: 'ok', text: 'Último respaldo: ayer.' })
    expect(backupHealth([at(15), at(8)], now)).toMatchObject({ tone: 'ok', text: 'Último respaldo: hace 8 días.' })
  })

  it('atrasado: con más de 9 días avisa', () => {
    const h = backupHealth([at(10), at(17)], now)
    expect(h.tone).toBe('warn')
    expect(h.text).toContain('hace 10 días')
  })

  it('sin respaldos: el primer par de días espera; después avisa', () => {
    expect(backupHealth([], now).tone).toBe('wait')
    expect(backupHealth([], now, at(1).created_at).tone).toBe('wait')
    expect(backupHealth([], now, at(3).created_at)).toMatchObject({ tone: 'warn' })
  })
})
