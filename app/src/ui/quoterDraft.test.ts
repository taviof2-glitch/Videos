import { describe, expect, it } from 'vitest'
import { calcQuote, DEFAULT_CONFIG, DEFAULT_FORM, DEFAULT_TYPES, type QuoterForm } from '../data/quoter'
import { F0, nextF, wholeQty, type QuoterF } from './quoterDraft'

const num = (s: string) => Math.max(0, parseFloat(s) || 0)
/** Lo mismo que hace la pantalla con las opciones escritas. */
const formOf = (f: QuoterF): QuoterForm => ({ type: f.type, q: wholeQty(DEFAULT_TYPES[f.type]?.u ?? 'piezas', num(f.q)), km: num(f.km), suave: f.suave, pint: f.pint, cub: f.cub, xmat: num(f.xmat), xhrs: num(f.xhrs) })
const price = (f: QuoterF) => calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, formOf(f)).priceCents
const fresh = (type: string): QuoterF => ({ ...F0, type, km: String(DEFAULT_FORM.km) })

describe('cambiar de mueble en el Cotizador', () => {
  it('A → B → A da el mismo precio que A recién abierto, aunque en medio se muevan las opciones', () => {
    const keys = Object.keys(DEFAULT_TYPES)
    for (const a of keys) for (const b of keys) {
      // En A se quita la cubierta y se pinta; en B se ponen extras y otra cantidad.
      const enA: QuoterF = { ...fresh(a), cub: false, pint: true, suave: false }
      const enB: QuoterF = { ...nextF(enA, b), xmat: '2000', xhrs: '10', q: '2.4' }
      expect(price(nextF(enB, a)), `${a} → ${b} → ${a}`).toBe(price(fresh(a)))
    }
  })
  it('solo se conserva la distancia a la obra', () => {
    expect(nextF({ ...fresh('closet'), km: '18', q: '2.4', xmat: '500', cub: false }, 'puerta')).toEqual({ ...F0, type: 'puerta', km: '18' })
  })
  it('piezas y juegos se cobran enteros; metros y m² aceptan decimales', () => {
    expect(wholeQty('piezas', 2.4)).toBe(2)
    expect(wholeQty('piezas', 0.3)).toBe(1)
    expect(wholeQty('juego', 1.6)).toBe(2)
    expect(wholeQty('metros lineales', 2.4)).toBe(2.4)
    expect(wholeQty('piezas', 0)).toBe(0)
  })
})
