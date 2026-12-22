import { describe, expect, it } from 'vitest'
import { buildBase, calcBase, defaultOpts, templateOf, type BaseState } from './bases'
import { applianceSpots, DEFAULT_KITCHEN, fill, kitchenWarnings, planKitchen, STD, type KitchenState, type KModule } from './kitchen'
import { DEFAULT_CONFIG as BASE_CONFIG } from './quoter'

// Medidas calculadas con tablero de 16 mm (lo de fábrica ahora es 15).
const DEFAULT_CONFIG = { ...BASE_CONFIG, esp: 16 }

const k = (over: Partial<KitchenState>): KitchenState => ({ ...DEFAULT_KITCHEN, ...over })

describe('asistente de cocinas', () => {
  it('reparte un tramo en anchos estándar de máximo 1 m y deja ≤ 10 cm para el panel de ajuste', () => {
    const r = fill(2430)
    expect(r.mods.every((w) => STD.includes(w) && w <= 1000)).toBe(true)
    expect(r.rest).toBeLessThanOrEqual(100)
    expect(r.mods.reduce((a, b) => a + b, 0) + r.rest).toBe(2430)
  })
  it('el fregadero y la estufa quedan completos en su módulo, nunca partidos', () => {
    const mods = planKitchen(k({ forma: 'lineal', paredes: { A: 3600, B: 0, C: 0 }, fregadero: { pared: 'A', pos: 1000, ancho: 900 }, estufa: { pared: 'A', pos: 2400, ancho: 600 }, refri: { pared: 'A', pos: 0, ancho: 750 }, alacenas: false, sobreRefri: false }))
    expect(mods.filter((m) => m.kind === 'fregadero')).toEqual([expect.objectContaining({ ancho: 900 })])
    expect(mods.filter((m) => m.kind === 'estufa')).toEqual([expect.objectContaining({ ancho: 600 })])
    expect(mods.reduce((a, m) => a + m.ancho, 0)).toBe(3600)
  })
  it('en L lleva esquinero bajo de 900 × 900 con 550 de fondo', () => {
    const mods = planKitchen(k({ forma: 'L' }))
    expect(mods.filter((m) => m.kind === 'esquinero')).toHaveLength(1)
    const s: BaseState = { key: 'esquinero_L', values: { ladoA: 900, ladoB: 900, alto: 780, fondo: 550 }, opts: defaultOpts(DEFAULT_CONFIG, templateOf('esquinero_L')) }
    expect(buildBase(s, DEFAULT_CONFIG).pieces.find((p) => p.n === 'Base (caja ciega)')).toMatchObject({ l: 868, a: 550 })
  })
  it('las alacenas van sobre los bajos y el fregadero, no sobre la estufa ni el refri', () => {
    const mods = planKitchen(k({ forma: 'lineal', paredes: { A: 3000, B: 0, C: 0 }, fregadero: { pared: 'A', pos: 900, ancho: 900 }, estufa: { pared: 'A', pos: 2100, ancho: 600 }, refri: { pared: 'A', pos: 0, ancho: 750 }, sobreRefri: false }))
    const low = mods.filter((m) => ['bajo', 'cajonera', 'fregadero'].includes(m.kind)).reduce((a, m) => a + m.ancho, 0)
    expect(mods.filter((m) => m.kind === 'alacena').reduce((a, m) => a + m.ancho, 0)).toBe(low)
  })
  it('avisa si el triángulo de trabajo queda fuera de 1.2 a 2.7 m', () => {
    const w = kitchenWarnings(k({ forma: 'lineal', paredes: { A: 6000, B: 0, C: 0 }, fregadero: { pared: 'A', pos: 0, ancho: 900 }, estufa: { pared: 'A', pos: 4500, ancho: 600 }, refri: { pared: 'A', pos: 1000, ancho: 750 } }))
    expect(w.some((x) => x.includes('fregadero–estufa'))).toBe(true)
  })
  it('con los módulos movidos a mano, el triángulo se mide donde quedaron de verdad', () => {
    // Lo que se pidió al principio deja todo cerca; a mano la estufa se fue a la otra punta de la pared.
    const base = k({ forma: 'lineal', paredes: { A: 6000, B: 0, C: 0 }, fregadero: { pared: 'A', pos: 0, ancho: 900 }, estufa: { pared: 'A', pos: 1500, ancho: 600 }, refri: { pared: 'A', pos: 3000, ancho: 900 }, alacenas: false, torre: false })
    expect(kitchenWarnings(base).some((x) => x.includes('fregadero–estufa'))).toBe(false)
    const mod = (id: string, kind: KModule['kind'], ancho: number): KModule => ({ id, pared: 'A', kind, ancho })
    const moved = { ...base, modules: [mod('a', 'fregadero', 900), mod('b', 'bajo', 1000), mod('c', 'bajo', 1000), mod('d', 'refri', 900), mod('e', 'bajo', 1000), mod('f', 'estufa', 600)] }
    expect(applianceSpots(moved).estufa).toEqual({ pared: 'A', pos: 4800, ancho: 600 })
    expect(kitchenWarnings(moved).some((x) => x.includes('fregadero–estufa') && x.includes('4.65'))).toBe(true)
  })
  it('las alacenas no cuentan para el lugar de los de abajo y la pared que sale del esquinero empieza después de él', () => {
    const base = k({ forma: 'L', paredes: { A: 3000, B: 3000, C: 0 } })
    const spots = applianceSpots({ ...base, modules: [{ id: 'u', pared: 'B', kind: 'alacena', ancho: 800 }, { id: 'x', pared: 'B', kind: 'bajo', ancho: 600 }, { id: 'y', pared: 'B', kind: 'estufa', ancho: 760 }] })
    expect(spots.estufa).toEqual({ pared: 'B', pos: 900 + 600, ancho: 760 })
  })
  it('en U, el final de la pared A y el principio de la C son los que tocan el fondo', () => {
    // Fregadero al fondo; la estufa, al final de A, le queda cerca. Al principio de A (la punta abierta) quedaría lejos.
    const u = (pos: number) => k({ forma: 'U', paredes: { A: 4000, B: 3000, C: 4000 }, fregadero: { pared: 'B', pos: 1050, ancho: 900 }, estufa: { pared: 'A', pos, ancho: 600 }, refri: { pared: 'C', pos: 900, ancho: 800 } })
    const side = (pos: number) => kitchenWarnings(u(pos)).find((x) => x.includes('fregadero–estufa'))
    expect(side(2500)).toBeUndefined() // 1.5 m al centro del fondo y 1.2 m sobre A: 1.92 m
    expect(side(0)).toContain('3.99 m')
  })
  it('si se quitó un aparato de la lista, sus lados del triángulo ya no salen', () => {
    const base = k({ forma: 'lineal', paredes: { A: 6000, B: 0, C: 0 }, fregadero: { pared: 'A', pos: 0, ancho: 900 }, estufa: { pared: 'A', pos: 4500, ancho: 600 }, refri: { pared: 'A', pos: 1000, ancho: 750 } })
    expect(kitchenWarnings(base).some((x) => x.includes('estufa'))).toBe(true)
    const w = kitchenWarnings({ ...base, modules: [{ id: 'a', pared: 'A', kind: 'fregadero', ancho: 900 }, { id: 'b', pared: 'A', kind: 'bajo', ancho: 600 }, { id: 'c', pared: 'A', kind: 'refri', ancho: 900 }] })
    expect(w.some((x) => x.includes('estufa'))).toBe(false)
  })
  it('la cocina completa junta el despiece y el precio de todos los módulos', () => {
    const s: BaseState = { key: 'cocina', values: {}, opts: { ...defaultOpts(DEFAULT_CONFIG, templateOf('cocina')), cubierta: true }, kitchen: DEFAULT_KITCHEN }
    const r = calcBase(s, DEFAULT_CONFIG)
    expect(r.board.sheets.length).toBeGreaterThan(3)
    expect(r.parts.find(([n]) => n === 'Cubierta')![1]).toBeGreaterThan(0)
  })
})

describe('cocina paralela', () => {
  it('dos filas sin esquinero', () => {
    const mods = planKitchen(k({ forma: 'paralela', paredes: { A: 3000, B: 2400, C: 0 }, fregadero: { pared: 'A', pos: 1000, ancho: 900 }, estufa: { pared: 'B', pos: 900, ancho: 600 }, refri: { pared: 'A', pos: 0, ancho: 750 } }))
    expect(mods.some((m) => m.kind === 'esquinero')).toBe(false)
    expect(mods.filter((m) => m.pared === 'B' && m.kind !== 'alacena').reduce((a, m) => a + m.ancho, 0)).toBe(2400)
  })
})
