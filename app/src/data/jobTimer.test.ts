import { describe, expect, it } from 'vitest'
import { addCost, costsPatch, costsTotal, currentPhase, formatClock, formatDuration, looksForgotten, msToHours, nextPhaseOf, pauseTimer, phaseMs, phaseShares, phasesOf, removeCost, setNoInstall, setPhaseMinutes, startPhase, timerPatch, totalMs } from './jobTimer'

const T0 = Date.parse('2026-12-08T15:00:00Z')
const MIN = 60_000

describe('cronómetro de la obra', () => {
  it('corre, se pausa y continúa sin perder el tiempo', () => {
    let t = startPhase(undefined, 'corte', T0)
    expect(phaseMs(t, 'corte', T0 + 30 * MIN)).toBe(30 * MIN)
    t = pauseTimer(t, T0 + 30 * MIN)
    expect(t.run).toBeUndefined()
    // Pausado dos horas: no cuenta.
    expect(phaseMs(t, 'corte', T0 + 150 * MIN)).toBe(30 * MIN)
    t = startPhase(t, 'corte', T0 + 150 * MIN)
    t = pauseTimer(t, T0 + 165 * MIN)
    expect(t.ms.corte).toBe(45 * MIN)
  })

  it('pasar a la siguiente fase guarda la anterior y suma el total', () => {
    let t = startPhase(undefined, 'corte', T0)
    expect(nextPhaseOf(t)).toBe('enchapado')
    t = startPhase(t, 'enchapado', T0 + 60 * MIN)
    expect(t.ms.corte).toBe(60 * MIN)
    expect(currentPhase(t)).toBe('enchapado')
    t = pauseTimer(t, T0 + 90 * MIN)
    expect(totalMs(t, T0 + 999 * MIN)).toBe(90 * MIN)
    expect(timerPatch(t, 0).realHours).toBe(1.5)
  })

  it('la instalación se puede quitar y el armado queda como última fase', () => {
    let t = startPhase(undefined, 'armado', T0)
    t = setNoInstall(t, true, T0)
    expect(phasesOf(t)).toEqual(['corte', 'enchapado', 'armado'])
    expect(nextPhaseOf(t)).toBeUndefined()
    expect(nextPhaseOf(setNoInstall(t, false, T0))).toBe('instalado')
  })

  it('se corrige a mano y avisa si se quedó prendido', () => {
    let t = startPhase(undefined, 'corte', T0)
    expect(looksForgotten(t, T0 + 7 * 60 * MIN)).toBe(true)
    t = setPhaseMinutes(t, 'corte', 40, T0 + 7 * 60 * MIN)
    expect(t.run).toBeUndefined()
    expect(t.ms.corte).toBe(40 * MIN)
    expect(setPhaseMinutes(t, 'corte', 0, T0).ms.corte).toBeUndefined()
    expect(timerPatch({ ms: {} }, 0).realHours).toBeUndefined()
  })

  it('formatos', () => {
    expect(formatDuration(65 * MIN)).toBe('1 h 05 min')
    expect(formatDuration(12 * MIN)).toBe('12 min')
    expect(formatClock(3909_000)).toBe('1:05:09')
    expect(msToHours(45 * MIN)).toBe(0.75)
  })
})

describe('lo que usé en la obra', () => {
  it('suma cada cosa y esa suma es el material real', () => {
    let l = addCost(undefined, ' Tablero ', 220000)
    l = addCost(l, 'Correderas', 36000)
    expect(costsTotal(l)).toBe(256000)
    expect(costsPatch(l).realMaterialCents).toBe(256000)
    l = removeCost(l, l[0].id)
    expect(costsPatch(l).realMaterialCents).toBe(36000)
    expect(costsPatch([])).toEqual({ costs: undefined, realMaterialCents: undefined })
  })
  it('no acepta renglones sin nombre o sin costo', () => {
    expect(() => addCost([], '', 100)).toThrow()
    expect(() => addCost([], 'Canto', 0)).toThrow()
  })
})

describe('en qué se va el tiempo', () => {
  it('reparte el tiempo de todas las obras por fase', () => {
    const a = pauseTimer(startPhase(undefined, 'corte', T0), T0 + 60 * MIN)
    const b = pauseTimer(startPhase(undefined, 'armado', T0), T0 + 180 * MIN)
    const r = phaseShares([a, b, undefined, { ms: {} }], T0 + 300 * MIN)
    expect(r.jobs).toBe(2)
    expect(r.rows.map((x) => [x.phase, x.pct])).toEqual([['corte', 25], ['armado', 75]])
  })
})
