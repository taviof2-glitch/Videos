import { describe, expect, it } from 'vitest'
import { DEFAULT_KITCHEN, planKitchen, type KitchenState, type KModule } from './kitchen'
import { isUpper, releaseModule, setModuleWidth, wallFit } from './kitchen3d'

const lineal: KitchenState = { ...DEFAULT_KITCHEN, forma: 'lineal', paredes: { A: 3000, B: 0, C: 0 }, fregadero: { pared: 'A', pos: 1000, ancho: 900 }, estufa: { pared: 'B', pos: 0, ancho: 600 }, refri: { pared: 'B', pos: 0, ancho: 750 }, alacenas: false, torre: false }
const lows = (l: KModule[]) => l.filter((m) => m.pared === 'A' && !isUpper(m))

describe('medida de cada módulo de cocina', () => {
  it('el módulo con medida queda fijo y los demás sin medida se reparten en partes iguales', () => {
    const k = { ...lineal, fregadero: { pared: 'A' as const, pos: 0, ancho: 900 } }
    const list = planKitchen(k)
    const free = lows(list).filter((m) => m.kind === 'bajo')
    expect(free.length).toBeGreaterThan(1)
    const r = setModuleWidth(k, list, free[0].id, 500)
    const others = lows(r).filter((m) => m.kind === 'bajo' && !m.fijo)
    expect(r.find((m) => m.id === free[0].id)).toMatchObject({ ancho: 500, fijo: true })
    const ws = others.map((m) => m.ancho)
    expect(Math.max(...ws) - Math.min(...ws)).toBeLessThanOrEqual(1)
    expect(lows(r).some((m) => m.kind === 'ajuste')).toBe(false)
    expect(wallFit({ ...k, modules: r }, 'A').diff).toBe(0)
  })

  it('al fijar otro, solo se mueven los que no tienen medida', () => {
    const k = { ...lineal, paredes: { A: 4000, B: 0, C: 0 }, fregadero: { pared: 'A' as const, pos: 0, ancho: 900 } }
    let list = planKitchen(k)
    const b = lows(list).filter((m) => m.kind === 'bajo')
    list = setModuleWidth(k, list, b[0].id, 450)
    list = setModuleWidth(k, list, b[1].id, 600)
    expect(list.find((m) => m.id === b[0].id)!.ancho).toBe(450)
    expect(list.find((m) => m.id === b[1].id)!.ancho).toBe(600)
    expect(wallFit({ ...k, modules: list }, 'A').diff).toBe(0)
    expect(lows(list).every((m) => m.ancho <= 1000)).toBe(true)
  })

  it('nunca pasa de 1 m: si sobra mucho agrega otro módulo', () => {
    const k = { ...lineal, fregadero: { pared: 'A' as const, pos: 0, ancho: 900 } }
    const list = planKitchen(k)
    const b = lows(list).filter((m) => m.kind === 'bajo')
    const r = setModuleWidth(k, list, b[0].id, 300)
    expect(lows(r).filter((m) => !m.fijo && m.kind === 'bajo').every((m) => m.ancho <= 1000)).toBe(true)
    expect(wallFit({ ...k, modules: r }, 'A').diff).toBe(0)
  })

  it('quitar la medida fija lo vuelve a repartir con los demás', () => {
    const k = { ...lineal, fregadero: { pared: 'A' as const, pos: 0, ancho: 900 } }
    const list = planKitchen(k)
    const b = lows(list).filter((m) => m.kind === 'bajo')
    const r = releaseModule(k, setModuleWidth(k, list, b[0].id, 400), b[0].id)
    const ws = lows(r).filter((m) => m.kind === 'bajo').map((m) => m.ancho)
    expect(Math.max(...ws) - Math.min(...ws)).toBeLessThanOrEqual(1)
  })

  it('en L la pared B descuenta la esquina', () => {
    const k: KitchenState = { ...DEFAULT_KITCHEN, alacenas: false }
    const list = planKitchen(k)
    const b = list.filter((m) => m.pared === 'B' && m.kind === 'bajo')
    if (!b.length) return
    const r = setModuleWidth(k, list, b[0].id, 450)
    expect(wallFit({ ...k, modules: r }, 'B').diff).toBe(0)
  })
})

describe('mueble arriba del refri', () => {
  it('sale arriba del refri con su ancho, 40 cm de alto y medida fija, con o sin alacenas', () => {
    for (const alacenas of [true, false]) {
      const k: KitchenState = { ...DEFAULT_KITCHEN, alacenas, sobreRefri: true }
      const m = planKitchen(k).find((x) => x.sobre === 'refri')
      expect(m).toMatchObject({ kind: 'alacena', ancho: k.refri.ancho, alto: 400, fijo: true, pared: k.refri.pared })
    }
    expect(planKitchen({ ...DEFAULT_KITCHEN, sobreRefri: false }).some((x) => x.sobre === 'refri')).toBe(false)
  })
})
