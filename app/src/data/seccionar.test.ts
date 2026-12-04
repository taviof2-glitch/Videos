import { describe, expect, it } from 'vitest'
import { cutText, sectionCuts } from './workshop'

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
