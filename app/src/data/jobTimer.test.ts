import { describe, expect, it } from 'vitest'
import { NOTED_BEFORE, addCost, costsBase, costsPatch, costsTotal, currentPhase, formatClock, formatDuration, looksForgotten, msToHours, nextPhaseOf, pauseTimer, phaseMs, phaseShares, phasesOf, removeCost, setNoInstall, setPhaseMinutes, startPhase, timerPatch, totalMs } from './jobTimer'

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
    expect(timerPatch(t).realHours).toBe(1.5)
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
    expect(timerPatch({ ms: {} }).realHours).toBeUndefined()
  })

  it('unos segundos no cuentan como horas y corregir a cero borra las horas guardadas', () => {
    const corto = pauseTimer(startPhase(undefined, 'corte', T0), T0 + 3000)
    expect(timerPatch(corto)).not.toHaveProperty('realHours')
    const hora = pauseTimer(startPhase(undefined, 'corte', T0), T0 + 60 * MIN)
    expect(timerPatch(hora).realHours).toBe(1)
    // La llave va con `undefined` para que updateJob borre el dato que venía del cronómetro.
    expect(timerPatch(setPhaseMinutes(hora, 'corte', 0, T0 + 60 * MIN), { timer: hora, realHours: 1 })).toHaveProperty('realHours', undefined)
  })

  it('las horas escritas a mano no se borran ni se pisan: el cronómetro se les suma', () => {
    // Quitar la instalación o empezar una fase no las toca.
    expect(timerPatch(setNoInstall(undefined, true, T0), { realHours: 12.5 })).not.toHaveProperty('realHours')
    const run = startPhase(undefined, 'corte', T0)
    expect(timerPatch(run, { realHours: 12.5 })).not.toHaveProperty('realHours')
    // Al pausar con una hora: 12.5 + 1; las siguientes no vuelven a sumar lo de mano.
    const uno = timerPatch(pauseTimer(run, T0 + 60 * MIN), { timer: run, realHours: 12.5 })
    expect(uno).toMatchObject({ realHours: 13.5, timer: { before: 12.5 } })
    const dos = timerPatch(setPhaseMinutes(uno.timer, 'armado', 30, T0), uno)
    expect(dos.realHours).toBe(14)
    // Corregido todo a cero, regresan las de mano.
    const cero = timerPatch(setPhaseMinutes(setPhaseMinutes(dos.timer, 'armado', 0, T0), 'corte', 0, T0), dos)
    expect(cero.realHours).toBe(12.5)
    expect(cero.timer).not.toHaveProperty('before')
  })

  it('sin arrancar propone la fase que toca por la etapa; ya usado, la última', () => {
    expect(currentPhase(undefined, 'material')).toBe('corte')
    expect(currentPhase(undefined, 'listo')).toBe('armado')
    expect(currentPhase(undefined, 'instalado')).toBe('instalado')
    expect(currentPhase({ ms: {}, noInstall: true }, 'instalado')).toBe('armado')
    expect(currentPhase({ ms: { corte: 60_000 }, last: 'corte' }, 'listo')).toBe('corte')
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
  it('el material anotado a mano pasa a ser el primer renglón y no se pierde', () => {
    const l = addCost(costsBase(undefined, 150000), 'Canto', 20000)
    expect(l.map((x) => x.n)).toEqual([NOTED_BEFORE, 'Canto'])
    expect(costsPatch(l).realMaterialCents).toBe(170000)
    // Con lista ya empezada, lo anotado ya es su suma: no se repite.
    expect(costsBase(l, 170000)).toBe(l)
    expect(costsBase([], undefined)).toEqual([])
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
