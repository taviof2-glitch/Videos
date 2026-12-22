import { describe, expect, it } from 'vitest'
import { DEFAULT_PRICES, MAX_QTY, newPiece, newProject, parsePieces, quoteProject } from './cutProject'

const cfg = { esp: 15, hojaL: 2440, hojaA: 1220, hoja: 1100 }
const project = (pieces: { l: number; a: number; qty?: number; name?: string }[]) => { const p = newProject(cfg); return { ...p, pieces: pieces.map((x) => newPiece(p.materials[0].id, x)) } }

describe('despiece libre: hojas y costo', () => {
  it('las piezas que no caben no se cuentan ni se cobran como hojas', () => {
    const q = quoteProject(project([{ l: 700, a: 500, qty: 2 }, { l: 3000, a: 500, qty: 2, name: 'Larguero' }, { l: 2600, a: 300, name: 'Zoclo' }]), DEFAULT_PRICES, 3, 10)
    const pl = q.plans[0]
    expect(pl.layout.sheets).toHaveLength(1)
    expect(pl.sheets).toBe(1)
    expect(q.tooBigCount).toBe(3)
    expect(q.boardsCents).toBe(110000)
    expect(q.corteCents).toBe(DEFAULT_PRICES.corteHoja * 100)
  })
  it('una hoja entera con refilado no cabe: cero hojas y cero tableros, con el aviso', () => {
    const q = quoteProject(project([{ l: 2440, a: 1220 }]), DEFAULT_PRICES, 3, 10)
    expect(q.plans[0].sheets).toBe(0)
    expect(q.tooBigCount).toBe(1)
    expect(q.boardsCents).toBe(0)
    // Sin refilado sí cabe y se cobra su hoja.
    const ok = quoteProject(project([{ l: 2440, a: 1220 }]), DEFAULT_PRICES, 3, 0)
    expect(ok.plans[0].sheets).toBe(1)
    expect(ok.tooBigCount).toBe(0)
  })
  it('lo pegado de Excel no pasa de 500 por renglón', () => {
    expect(parsePieces('720\t560\t99999\tLateral', 'm')[0].qty).toBe(MAX_QTY)
  })
})
