import { describe, expect, it } from 'vitest'
import { pauseTimer, startPhase } from './jobTimer'
import { payKey, weekPay } from './payroll'
import type { JobTimer } from './types'

const at = (day: string, h: number, m = 0) => new Date(`${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).getTime()

describe('cronómetro por persona', () => {
  it('apunta el rato a quien lo corrió, en el día en que empezó', () => {
    let t: JobTimer | undefined
    t = startPhase(t, 'corte', at('2026-12-07', 9), 'Luis')
    t = pauseTimer(t, at('2026-12-07', 11))
    t = startPhase(t, 'armado', at('2026-12-07', 12), 'Ana')
    t = pauseTimer(t, at('2026-12-07', 12, 30))
    t = startPhase(t, 'armado', at('2026-12-08', 9), 'Luis')
    t = startPhase(t, 'instalado', at('2026-12-08', 10), 'Luis') // cambiar de fase también lo apunta
    t = pauseTimer(t, at('2026-12-08', 10, 30))
    expect(t.log).toEqual([
      { who: 'Luis', day: '2026-12-07', ms: 2 * 3600_000 },
      { who: 'Ana', day: '2026-12-07', ms: 1800_000 },
      { who: 'Luis', day: '2026-12-08', ms: 1.5 * 3600_000 },
    ])
    expect(t.ms).toEqual({ corte: 2 * 3600_000, armado: 1.5 * 3600_000, instalado: 1800_000 })
  })
  it('sin nombre se apunta al dueño y pausar dos veces no duplica', () => {
    let t = startPhase(undefined, 'corte', at('2026-12-07', 9))
    t = pauseTimer(t, at('2026-12-07', 10))
    t = pauseTimer(t, at('2026-12-07', 12))
    expect(t.log).toEqual([{ who: 'Dueño', day: '2026-12-07', ms: 3600_000 }])
  })
})

describe('weekPay', () => {
  const jobs = [
    { title: 'Closet', timer: { ms: {}, log: [{ who: 'Luis', day: '2026-12-07', ms: 2 * 3600_000 }, { who: 'Luis', day: '2026-12-13', ms: 3600_000 }, { who: 'Ana', day: '2026-12-09', ms: 1800_000 }, { who: 'Luis', day: '2026-12-14', ms: 9 * 3600_000 }] } },
    { title: 'Cocina', timer: { ms: {}, log: [{ who: 'Luis', day: '2026-12-10', ms: 4.5 * 3600_000 }, { who: 'Luis', day: '2026-12-06', ms: 9 * 3600_000 }] } },
    { title: 'Sin reloj' },
  ]
  it('suma solo de lunes a domingo, por persona y por obra', () => {
    const rows = weekPay(jobs, '2026-12-07', { payRates: { Luis: 8000 } })
    expect(rows.map((r) => [r.who, r.hours, r.payCents])).toEqual([['Luis', 7.5, 60000], ['Ana', 0.5, 0]])
    expect(rows[0].jobs).toEqual([{ title: 'Cocina', ms: 4.5 * 3600_000 }, { title: 'Closet', ms: 3 * 3600_000 }])
  })
  it('marca la semana ya pagada', () => {
    const rows = weekPay(jobs, '2026-12-07', { payPaid: [payKey('Ana', '2026-12-07'), payKey('Luis', '2026-11-30')] })
    expect(rows.find((r) => r.who === 'Ana')!.paid).toBe(true)
    expect(rows.find((r) => r.who === 'Luis')!.paid).toBe(false)
  })
  it('semana sin horas regresa vacío', () => {
    expect(weekPay(jobs, '2026-11-02', {})).toEqual([])
  })
})
