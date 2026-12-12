import { describe, expect, it } from 'vitest'
import { buildBase, defaultOpts, defaultValues, templateOf, type BaseState } from './bases'
import { quoteSketches } from './quote-document'
import type { Quote } from './types'
import { MIRROR_DEPTH, vanitySketch, VANITY_KEYS } from './vanity-sketch'

const state = (key: string, values: Record<string, number> = {}): BaseState => { const t = templateOf(key); return { key, values: { ...defaultValues(t), ...values }, opts: defaultOpts({ esp: 15 }, t) } }

describe('boceto del vanity', () => {
  it('dibuja cada vanity y no dibuja otros muebles', () => {
    for (const k of VANITY_KEYS) expect(vanitySketch(state(k)), k).toBeDefined()
    expect(vanitySketch(state('coc_bajo'))).toBeUndefined()
  })

  it('el espejo es un cuerpo aparte de 5 cm de fondo y el mueble lleva su fondo real', () => {
    const sk = vanitySketch(state('vanity', { ancho: 800, alto: 800, fondo: 400, espejo: 700 }))!
    const sides = sk.shapes.filter((s) => s.t === 'poly' && s.role === 'side') as { pts: [number, number][] }[]
    expect(sides).toHaveLength(2)
    const run = (p: { pts: [number, number][] }) => Math.round((p.pts[1][0] - p.pts[0][0]) * 10) / 10
    // primero el espejo, luego el mueble: lo que se corre cada costado va con su fondo (5 y 40 cm)
    expect(run(sides[1]) / run(sides[0])).toBeCloseTo(40 / MIRROR_DEPTH, 1)
    expect(sk.notes).toContain('Espejo 80 × 70 × 5 cm')
    expect(sk.notes).toContain('Mueble 80 × 80 × 40 cm')
    expect(sk.front!.w).toBe(80)
    expect(sk.front!.y2 - sk.front!.y1).toBeCloseTo(80, 5)
    expect(sk.front!.y2).toBe(sk.h)
  })

  it('sin espejo no lo dibuja ni lo cobra', () => {
    const s = state('vanity_flotado', { espejo: 0 })
    const sk = vanitySketch(s)!
    expect(sk.shapes.some((h) => h.t === 'poly' && h.role === 'mirror')).toBe(false)
    expect(buildBase(s, { holgCajon: 20 }).extras ?? []).toHaveLength(0)
    const con = buildBase(state('vanity_flotado'), { holgCajon: 20 })
    expect(con.extras?.[0]).toMatchObject({ name: 'Espejo de 3 mm', price: 'espejoM2' })
    expect(con.pieces.some((p) => p.n === 'Respaldo del espejo')).toBe(true)
  })

  it('sale en la cotización solo si se pidió', () => {
    const base = state('vanity_doble')
    const q = (sketch: boolean) => ({ quoter: { base, ...(sketch && { sketch: true }) } }) as unknown as Quote
    expect(quoteSketches(q(false))).toHaveLength(0)
    expect(quoteSketches(q(true))).toHaveLength(1)
  })
})
