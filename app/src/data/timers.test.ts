import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addTimer, dueTimers, loadTimers, onTimersChange, removeTimer } from './timers'

describe('relojes de secado', () => {
  beforeEach(() => {
    const m = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) })
  })

  it('avisa de cada reloj vencido una sola vez, también del segundo', () => {
    addTimer('Prensas', 45, 0)
    addTimer('Barniz', 240, 0)
    expect(dueTimers(44 * 60000)).toEqual([])
    expect(dueTimers(46 * 60000).map((t) => t.label)).toEqual(['Prensas'])
    expect(dueTimers(47 * 60000)).toEqual([])
    expect(dueTimers(241 * 60000).map((t) => t.label)).toEqual(['Barniz'])
    expect(dueTimers(300 * 60000)).toEqual([])
    // Siguen en la lista (como «Ya está») hasta que se quitan.
    expect(loadTimers()).toHaveLength(2)
  })

  it('poner y quitar avisa a la pantalla que los muestra', () => {
    const seen = vi.fn()
    const off = onTimersChange(seen)
    addTimer('Laca', 20, 0)
    removeTimer(loadTimers()[0].id)
    expect(seen).toHaveBeenCalledTimes(2)
    expect(loadTimers()).toEqual([])
    off()
    addTimer('Tinta', 30, 0)
    expect(seen).toHaveBeenCalledTimes(2)
  })
})
