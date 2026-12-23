import { describe, expect, it } from 'vitest'
import { readPieces } from '../data/piecesReader'
import { leida, noSeGuardan } from './PiecesEditor'

const lee = (t: string) => readPieces(t, { unidad: 'mm' }).piezas
describe('pegar una lista en el despiece de una obra', () => {
  it('avisa qué material no se guarda y marca los fondos', () => {
    const ps = lee('MDF 18\n2 laterales 720 x 560\nFondo triplay 6 mm\n1 trasera 900 x 720\nPuertas melamina nogal\n2 pzas 715 x 397')
    expect(noSeGuardan(ps)).toEqual(['La obra usa su propio tablero; «MDF 18 mm» y «Melamina nogal» no se guardan.', 'Los fondos van como fondo de 3 mm; «Triplay 6 mm» no se guarda.'])
    expect(ps.map((p) => leida(p).mdf)).toEqual([false, true, false])
  })
  it('un fondo de 3 mm no tiene nada que avisar; uno de 18 no es de 3', () => {
    expect(noSeGuardan(lee('Fondo\n1 pza 900 x 720\nFondo MDF 3 mm\n1 pza 800 x 700'))).toEqual([])
    expect(leida(lee('Fondo MDF 18 mm\n1 pza 900 x 720')[0]).mdf).toBe(false)
  })
})
