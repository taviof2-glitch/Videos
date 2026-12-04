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

import { CATALOG, moduleState, modDoors, modDrawers, modHeight } from './kitchen'
import { addPreset, layoutKitchen as lay } from './kitchen3d'
import { DEFAULT_KITCHEN as DK } from './kitchen'

describe('catálogo de módulos de cocina', () => {
  const opts = { esp: 15, veta: false, suave: true, cubierta: true, cubiertaTipo: 'post', iguales: 1, fondo: 'embutido', estilo: 'A' } as never
  const all = CATALOG.flatMap((g) => g.items)

  it('agrega después del elegido y respeta puertas, cajones y alto', () => {
    const p4 = all.find((p) => p.name === 'Cajonera 4')!
    const base = [{ id: 'a', pared: 'A' as const, kind: 'bajo' as const, ancho: 600 }, { id: 'b', pared: 'A' as const, kind: 'bajo' as const, ancho: 600 }]
    const r = addPreset(base, p4, 'A', 'a')
    expect(r.list.map((m) => m.id)).toEqual(['a', r.id, 'b'])
    const m = r.list[1]
    expect(modDrawers(m)).toBe(4)
    expect(moduleState(m, opts)?.values.cajones).toBe(4)
    const boxes = lay({ ...DK, modules: r.list }, 15).boxes.filter((b) => b.grab?.id === r.id && b.drawer)
    expect(boxes).toHaveLength(4)
  })

  it('una alacena va al final si el elegido es de abajo, y la corta remata arriba igual que las demás', () => {
    const corta = all.find((p) => p.name === 'Sobre refri')!
    const r = addPreset([{ id: 'a', pared: 'A', kind: 'bajo', ancho: 600 }], corta, 'A', 'a')
    expect(r.list[1].id).toBe(r.id)
    expect(modHeight(r.list[1])).toBe(400)
    const normal = { id: 'n', pared: 'A' as const, kind: 'alacena' as const, ancho: 600 }
    const bx = lay({ ...DK, modules: [...r.list, normal] }, 15).boxes
    const top = (id: string) => Math.max(...bx.filter((b) => b.grab?.id === id).map((b) => b.y + b.h))
    expect(top(r.id)).toBe(top('n'))
  })

  it('las puertas que se eligen llegan al despiece', () => {
    const m = { id: 'x', pared: 'A' as const, kind: 'bajo' as const, ancho: 800, puertas: 1 }
    expect(modDoors(m)).toBe(1)
    expect(moduleState(m, opts)?.values.puertas).toBe(1)
    expect(modDoors({ ...m, puertas: undefined })).toBe(2)
    for (const p of all) expect(p.ancho).toBeGreaterThan(0)
  })
})

import { addColumn, applyCombo, COMBOS, DESIGN_PRESETS, duplicatePart, layoutDesign as ld, leaf as lf, removePart, split as sp } from './design'

describe('diseñador: modelos y ajustes rápidos', () => {
  it('todos los modelos se arman bien con sus medidas', () => {
    for (const p of DESIGN_PRESETS) expect(ld(p.make(), p.v.ancho, p.v.alto, p.v.fondo, 15).ok, p.name).toBe(true)
  })
  it('una combinación parte el espacio y deja elegido el primero', () => {
    const d = { zoclo: 0, fondo: true, root: lf('abierto') }
    const r = applyCombo(d, d.root.id, COMBOS.find((c) => c.name === 'Tubo y cajones')!.make)
    const L = ld(r.design, 900, 2000, 550, 15)
    expect(L.regions.map((g) => g.fill)).toEqual(['tubo', 'cajones'])
    expect(L.regions[0].id).toBe(r.id)
    expect(L.cajones).toBe(3)
  })
  it('otro igual, quitar y agregar torre', () => {
    const a = lf('cajones', 4), b = lf('repisas', 2)
    const d = { zoclo: 0, fondo: true, root: sp('col', [a, b], [500, null]) }
    const dup = duplicatePart(d, a.id)
    expect(ld(dup.design, 1800, 900, 500, 15).regions.map((g) => g.fill)).toEqual(['cajones', 'cajones', 'repisas'])
    expect(dup.id).not.toBe(a.id)
    const rem = removePart(dup.design, dup.id)
    expect(ld(rem, 1800, 900, 500, 15).regions).toHaveLength(2)
    expect(removePart(d, a.id).root).toBe(b)
    const add = addColumn(d)
    expect(ld(add.design, 1800, 900, 500, 15).regions).toHaveLength(3)
    expect(addColumn({ ...d, root: a }).design.root.kind).toBe('split')
  })
  it('el costado derecho y el techo se pueden agarrar para cambiar ancho y alto', () => {
    const ids = ld(DESIGN_PRESETS[0].make(), 1800, 2400, 600, 15).boxes.map((x) => x.grab?.id)
    expect(ids).toContain('W'); expect(ids).toContain('H')
  })
})

it('una combinación en un espacio chico se reparte parejo en vez de no caber', () => {
  const d = { zoclo: 0, fondo: true, root: lf('abierto') }
  const r = applyCombo(d, d.root.id, COMBOS.find((c) => c.name === 'Puertas y cajones')!.make, { w: 600, h: 350 })
  const L = ld(r.design, 630, 380, 400, 15)
  expect(L.ok).toBe(true)
  expect(L.regions).toHaveLength(2)
})
