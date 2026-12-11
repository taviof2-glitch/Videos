import { describe, expect, it } from 'vitest'
import { readSct, basicChecks, forgetPrompt, learnKey, lessonFrom, looksBinary, myAdjust, parsePiecesText, parseSuggestions, priceHabits } from './priceLearning'
import { withMyPrice, type QuoterResult } from './quoter'
import type { Quote, QuoterSnapshot } from './types'

const q = (type: string, cents: number, sugCents: number, extras?: { t: string; cents: number }[], base?: string) =>
  ({ quoter: { type, ...(base && { base: { key: base } }), mine: { cents, sugCents, ...(extras && { extras }) } } as unknown as QuoterSnapshot }) as Pick<Quote, 'quoter'>

describe('aprender cómo cotiza el dueño', () => {
  it('junta por mueble y saca su ajuste de siempre (mediana)', () => {
    const h = priceHabits([q('closet', 9000, 10000), q('closet', 8800, 10000), q('closet', 5000, 10000), q('tv', 11000, 10000), { quoter: undefined }])
    const closet = h.find((x) => x.key === 'closet')!
    expect(closet.n).toBe(3)
    expect(closet.pct).toBe(-12)
    expect(myAdjust(h, 'closet')?.pct).toBe(-12)
    // Con una sola cotización todavía no propone nada.
    expect(myAdjust(h, 'tv')).toBeUndefined()
  })

  it('las Bases se aprenden por plantilla, no todas juntas', () => {
    expect(learnKey({ type: 'otro', base: { key: 'barra' } } as unknown as QuoterSnapshot)).toBe('base:barra')
    const h = priceHabits([q('otro', 12000, 10000, undefined, 'barra'), q('otro', 12000, 10000, undefined, 'barra'), q('otro', 8000, 10000, undefined, 'librero')])
    expect(myAdjust(h, 'base:barra')?.pct).toBe(20)
    expect(myAdjust(h, 'base:librero')).toBeUndefined()
  })

  it('recuerda lo que más agrega de las sugerencias', () => {
    const h = priceHabits([q('closet', 10500, 10000, [{ t: 'Consumibles', cents: 500 }]), q('closet', 10700, 10000, [{ t: 'Consumibles', cents: 700 }, { t: 'Flete', cents: 300 }])])
    expect(h[0].extras[0]).toEqual({ t: 'Consumibles', n: 2, cents: 700 })
  })

  it('lee la lista del asistente e ignora lo demás', () => {
    const s = parseSuggestions('Claro:\n- Jaladeras: no están contadas | 350\n* **Flete** a la obra | $1,200.50\n2) Silicón | 80\nun renglón cualquiera\n- sin precio')
    expect(s).toEqual([{ t: 'Jaladeras: no están contadas', cents: 35000 }, { t: 'Flete a la obra', cents: 120050 }, { t: 'Silicón', cents: 8000 }])
  })

  it('el mensaje al asistente lleva el despiece y su costumbre', () => {
    const p = forgetPrompt({ name: 'Clóset', detail: '', pieces: [{ n: 'Lateral', l: 2400, a: 600, q: 2 }], hw: '', materialPesos: 3000, hours: 12, pricePesos: 9000, km: 5, habit: { key: 'closet', n: 3, pct: -12, extras: [] } })
    expect(p).toContain('2× Lateral 2400×600')
    expect(p).toContain('12 % menos')
  })

  it('revisiones básicas con pesos de arranque', () => {
    expect(basicChecks(1000000).every((s) => s.cents > 0)).toBe(true)
  })

  it('mi precio reemplaza al sugerido y la ganancia se mueve igual', () => {
    const r = { priceCents: 10000, perUnitCents: 5000, profitCents: 3000 } as QuoterResult
    expect(withMyPrice(r, 2)).toBe(r)
    expect(withMyPrice(r, 2, 10000)).toBe(r)
    expect(withMyPrice(r, 2, 9000)).toMatchObject({ priceCents: 9000, perUnitCents: 4500, profitCents: 2000 })
  })
})

describe('enseñarle mi despiece', () => {
  it('lee un CSV con nombre, largo, ancho y cantidad', () => {
    const ps = parsePiecesText('Lateral;485;400;2\nBase;420;400;1\n3, Techo, 450, 420, 1')
    expect(ps.map((p) => [p.n, p.l, p.a, p.q])).toEqual([['Lateral', 485, 400, 2], ['Base', 420, 400, 1], ['Techo', 450, 420, 1]])
  })
  it('si venía en centímetros lo pasa a milímetros y pone el largo primero', () => {
    expect(parsePiecesText('40 x 48.5 x 2')[0]).toMatchObject({ l: 485, a: 400, q: 2 })
  })
  it('un texto que no es lista de piezas no se adivina', () => {
    expect(parsePiecesText('<xml>\n<a/>\n<b/>\n<p l="485" a="400"/>')).toEqual([])
    expect(looksBinary('PK\u0003\u0004\u0000\u0000\u0001\u0002abc')).toBe(true)
    expect(looksBinary('Lateral;485;400;2')).toBe(false)
  })
  it('compara por medida: lo que él trae de más y lo que no puso', () => {
    const calc = [{ n: 'Lateral', l: 485, a: 400, q: 2 }, { n: 'Base', l: 420, a: 400, q: 1 }, { n: 'Fondo', l: 450, a: 450, q: 1, mdf: true }]
    const mine = [{ n: 'Tabla 1', l: 486, a: 400, q: 2 }, { n: 'Tabla 2', l: 420, a: 100, q: 2 }]
    const l = lessonFrom('base:buro', mine, calc, 'hoy')
    expect(l.added).toEqual(['2 × 420×100'])
    expect(l.removed).toEqual(['1 × Base 420×400', '1 × Fondo 450×450'])
    expect(l.m2Ratio).toBeGreaterThan(0.8)
    expect(l.m2Ratio).toBeLessThan(0.9)
  })
})

describe('leer un archivo de SketchCut (.sct)', () => {
  it('lee lo mismo que la app escribe: piezas, hoja y giros', async () => {
    const { writeSct } = await import('./bases')
    const pieces = [{ n: 'Lateral', l: 700, a: 400, q: 2, e: '----' }, { n: 'Base', l: 500, a: 400, q: 1, e: '----' }] as import('./bases').BPiece[]
    const lay = { tooBig: [], sheets: [{ usedPct: 50, free: [], placed: [{ i: 0, x: 10, y: 10, w: 700, h: 400, rot: false }, { i: 0, x: 10, y: 414, w: 700, h: 400, rot: false }, { i: 1, x: 714, y: 10, w: 400, h: 500, rot: true }] }] } as unknown as Parameters<typeof writeSct>[1]
    const r = readSct(writeSct(pieces, lay, [0, 1], { l: 2440, a: 1220 }, 10, false))!
    expect(r.pieces.map((p) => [p.l, p.a, p.q])).toEqual([[700, 400, 2], [500, 400, 1]])
    expect(r.sheet).toEqual({ l: 2440, a: 1220 })
    expect(r.sheets).toBe(1)
    expect(r.rotated).toBe(1)
    expect(r.fixed).toBe(0)
    expect(readSct('hola')).toBeUndefined()
  })
})
