import { describe, expect, it } from 'vitest'
import { optimize } from './cutOptimizer'
import type { BPiece } from './bases'

const sheet = { l: 2440, a: 1220, sierra: 4, refile: 10 }

describe('retazos con piezas giradas', () => {
  it('a un retazo de 12.5 × 31 le mete las piezas de 12.5, aunque vengan giradas, y no las de 25', () => {
    const pieces: BPiece[] = [
      { n: 'Costado 25', l: 250, a: 110, q: 4, e: '----' },
      { n: 'Tira 12.5', l: 125, a: 240, q: 2, e: '----' },
      { n: 'Fondo', l: 800, a: 500, q: 12, e: '----' },
    ]
    const lay = optimize(pieces, [0, 1, 2], sheet, false, true, { stock: [{ l: 125, a: 310, q: 2 }], stockRefile: 0 })
    const offs = lay.sheets.filter((s) => s.size)
    expect(offs).toHaveLength(2)
    for (const s of offs) {
      expect(s.placed.map((p) => pieces[p.i].n)).toEqual(['Tira 12.5'])
      expect(s.placed[0]).toMatchObject({ w: 240, h: 125, rot: true })
    }
  })
})
