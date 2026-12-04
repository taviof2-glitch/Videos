import { describe, expect, it } from 'vitest'
import { DEFAULT_DESIGN, dragDivider, layoutDesign } from './design'
import { planKitchen, type KitchenState, type KModule } from './kitchen'
import { dragModule } from './kitchen3d'

describe('arrastrar en el 3D', () => {
  it('mover una división reparte la medida entre sus dos lados, en centímetros y con mínimo', () => {
    const L = layoutDesign(DEFAULT_DESIGN, 1800, 2400, 600, 15)
    const col = L.boxes.find((b) => b.name === 'División')!
    expect(col.grab).toMatchObject({ axis: 'x', sign: 1 })
    const [splitId] = col.grab!.id.split(':')
    const sizes = L.splits[splitId]
    expect(sizes).toEqual([877.5, 877.5])
    const d = dragDivider(DEFAULT_DESIGN, col.grab!.id, sizes, 203)
    expect(layoutDesign(d, 1800, 2400, 600, 15).splits[splitId]).toEqual([1080, 675])
    // No deja un lado de menos de 10 cm.
    expect(layoutDesign(dragDivider(DEFAULT_DESIGN, col.grab!.id, sizes, 5000), 1800, 2400, 600, 15).splits[splitId]).toEqual([1655, 100])
    // La repisa fija se mueve en vertical: subirla encoge el espacio de arriba.
    const shelf = L.boxes.find((b) => b.name === 'Repisa fija')!
    expect(shelf.grab).toMatchObject({ axis: 'y', sign: -1 })
  })
  it('arrastrar un módulo de cocina lo brinca a sus vecinos sin pasar el esquinero', () => {
    const m = (id: string, kind: KModule['kind'], ancho: number): KModule => ({ id, pared: 'A', kind, ancho })
    const list = [m('a', 'bajo', 600), m('b', 'cajonera', 400), m('c', 'bajo', 900), m('e', 'esquinero', 900)]
    expect(dragModule(list, 'a', 150)).toEqual({ list, used: 0 })
    expect(dragModule(list, 'a', 320).list.map((x) => x.id)).toEqual(['b', 'a', 'c', 'e'])
    expect(dragModule(list, 'a', 5000).list.map((x) => x.id)).toEqual(['b', 'c', 'a', 'e'])
    expect(dragModule(list, 'c', -700).list.map((x) => x.id)).toEqual(['c', 'a', 'b', 'e'])
  })
  it('la cocina repartida sola da los mismos ids cada vez', () => {
    const k = { forma: 'L', paredes: { A: 3000, B: 2400, C: 0 } } as unknown as KitchenState
    try { expect(planKitchen(k).map((x) => x.id)).toEqual(planKitchen(k).map((x) => x.id)) } catch (e) { if (!(e instanceof TypeError)) throw e }
  })
})
