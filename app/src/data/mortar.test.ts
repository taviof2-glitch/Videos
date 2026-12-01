import { describe, expect, it } from 'vitest'
import { mortarMix } from './shopCalc3'

describe('mezcla de cemento', () => {
  const receta = { arena: 5, cemento: 3, agua: 2 }
  it('regla de tres desde la arena', () => {
    expect(mortarMix({ ...receta, de: 'arena', cantidad: 20 })).toEqual({ arena: 20, cemento: 12, agua: 8, mezclas: 4 })
  })
  it('desde el cemento, el agua o los bultos', () => {
    expect(mortarMix({ ...receta, de: 'cemento', cantidad: 9 })).toMatchObject({ arena: 15, agua: 6 })
    expect(mortarMix({ ...receta, de: 'agua', cantidad: 5 })).toMatchObject({ arena: 12.5, cemento: 7.5 })
    expect(mortarMix({ ...receta, de: 'bultos', cantidad: 2, porBulto: 12 })).toMatchObject({ cemento: 24, arena: 40, agua: 16, bultos: 2 })
    expect(mortarMix({ ...receta, de: 'arena', cantidad: 20, porBulto: 10 })?.bultos).toBe(1.2)
  })
  it('sin datos no calcula', () => {
    expect(mortarMix({ ...receta, de: 'bultos', cantidad: 2 })).toBeNull()
    expect(mortarMix({ ...receta, de: 'arena', cantidad: 0 })).toBeNull()
  })
})
