import { describe, expect, it } from 'vitest'
import { cutText, measurePlan, sectionCuts } from './workshop'

// Hoja de 2440 × 1220: dos tiras de 1800 a lo largo y, en lo que sobra, dos piezas de 600 × 500.
const steps = [
  { no: 1, x: 0, y: 0, w: 1800, h: 400 },
  { no: 2, x: 0, y: 404, w: 1800, h: 400 },
  { no: 3, x: 1804, y: 0, w: 600, h: 500 },
  { no: 4, x: 1804, y: 504, w: 600, h: 500 },
]

describe('orden de corte seccionado', () => {
  it('primero secciona a 1800 con la circular y luego cada sección en la de mesa', () => {
    const { cuts, sections } = sectionCuts(2440, 1220, steps, 4)
    const first = cuts.filter((c) => c.stage === 1)
    expect(first[0]).toMatchObject({ x1: 1800, x2: 1800, y1: 0, y2: 1220 })
    expect(cutText(first[0])).toContain('Atravesado, a 1800 mm')
    expect(sections.map((s) => [s.label, s.nos])).toEqual([['A', [1, 2]], ['B', [3, 4]]])
    // Todo lo de seccionar va antes que la sierra de mesa, y la sección A antes que la B.
    const order = cuts.map((c) => (c.stage === 1 ? '1' : c.sec))
    expect(order.join('')).toMatch(/^1+A+B+$/)
    // En la sección B la medida es desde su propia orilla: tira de 500 a lo largo.
    const b = cuts.find((c) => c.sec === 'B')!
    expect(cutText(b, sections[1])).toContain('a 500 mm de la orilla de arriba (corta 6')
  })

  it('un retazo chico va directo a la sierra de mesa', () => {
    const { cuts, sections } = sectionCuts(900, 600, [{ no: 1, x: 0, y: 0, w: 500, h: 300 }, { no: 2, x: 0, y: 304, w: 500, h: 296 }], 4)
    expect(sections).toEqual([])
    expect(cuts.every((c) => c.stage === 2)).toBe(true)
    expect(cuts.length).toBeGreaterThan(0)
  })
})

describe('cortes por medida', () => {
  it('junta todo lo que lleva la misma medida para no mover la guía', () => {
    const sec = sectionCuts(2440, 1220, steps, 4)
    const sheet = { kind: 'Tablero' as const, index: 1, l: 2440, a: 1220, usedPct: 50, steps: steps.map((s) => ({ ...s, name: `P (${s.no} de 4)`, l: s.w, a: s.h, edges: '' })), ...sec }
    const plan = measurePlan([sheet], 'Tablero')
    expect(plan.missing).toEqual([])
    expect(plan.sectioning[0].cuts.length).toBeGreaterThan(0)
    const ms = plan.groups.map((g) => g.m)
    // Cada medida sale una sola vez: no se regresa a una medida que ya se usó.
    expect(new Set(ms).size).toBe(ms.length)
    expect([...ms].sort()).toEqual([400, 500])
    const g400 = plan.groups.find((g) => g.m === 400)!
    expect(g400.cuts).toBe(2)
    expect(g400.items[0]).toMatchObject({ count: 2 })
    // Todas las piezas salen en algún corte o como lo que queda.
    expect(plan.groups.flatMap((g) => g.items.flatMap((i) => i.nos)).length).toBeGreaterThanOrEqual(3)
  })
})
