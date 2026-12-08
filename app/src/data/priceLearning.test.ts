import { describe, expect, it } from 'vitest'
import { basicChecks, forgetPrompt, learnKey, myAdjust, parseSuggestions, priceHabits } from './priceLearning'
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
