import { describe, expect, it } from 'vitest'
import { DEFAULT_KITCHEN, fill, MAX_WALL, planKitchen, safeKitchen, STD, type KitchenState } from './kitchen'
import { frozen, isUpper, layoutKitchen, resizeWall, wallFit, withExtras } from './kitchen3d'

const k = (over: Partial<KitchenState>): KitchenState => ({ ...DEFAULT_KITCHEN, ...over })
const lineal = k({ forma: 'lineal', paredes: { A: 3600, B: 0, C: 0 }, fregadero: { pared: 'A', pos: 1000, ancho: 900 }, estufa: { pared: 'A', pos: 2400, ancho: 600 }, refri: { pared: 'A', pos: 0, ancho: 750 } })

describe('cocina: paredes con tope', () => {
  it('llenar un tramo largo usa los menos módulos y no tarda', () => {
    const t = performance.now()
    const r = fill(12000)
    expect(performance.now() - t).toBeLessThan(200)
    expect(r.mods).toHaveLength(12)
    expect(r.mods.every((w) => STD.includes(w))).toBe(true)
    expect(fill(2430)).toEqual({ mods: [1000, 1000, 400], rest: 30 })
  })
  it('una pared con un dígito de más (o un borrador viejo) se queda en el tope y no traba', () => {
    const big = k({ forma: 'lineal', paredes: { A: 3600350, B: 0, C: 0 } })
    const t = performance.now()
    const mods = planKitchen(big)
    const lay = layoutKitchen(big)
    expect(performance.now() - t).toBeLessThan(1000)
    expect(mods.filter((m) => !isUpper(m)).reduce((s, m) => s + m.ancho, 0)).toBe(MAX_WALL)
    expect(lay.W).toBeLessThanOrEqual(MAX_WALL + 100)
    expect(wallFit(big, 'A').len).toBe(MAX_WALL)
    expect(safeKitchen(big).paredes.A).toBe(MAX_WALL)
  })
})

describe('cocina acomodada a mano', () => {
  // La lista ya tocada: el primer bajo se cambió a cajonera.
  const hand = () => { const list = frozen(lineal); const i = list.findIndex((m) => m.kind === 'bajo'); return list.map((m, j) => (j === i ? { ...m, kind: 'cajonera' as const, cajones: 4 } : m)) }

  it('quitar el mueble de arriba del refri no toca lo demás', () => {
    const list = hand()
    const out = withExtras(lineal, list, { sobreRefri: false })
    expect(out.some((m) => m.sobre === 'refri')).toBe(false)
    expect(out).toEqual(list.filter((m) => m.sobre !== 'refri'))
    expect(out.find((m) => m.kind === 'cajonera')).toMatchObject({ cajones: 4 })
    // Y al volver a ponerlo, queda sobre el refri con su ancho.
    const back = withExtras({ ...lineal, sobreRefri: false }, out, { sobreRefri: true })
    expect(back.filter((m) => m.sobre === 'refri')).toEqual([expect.objectContaining({ ancho: 750, alto: 400, fijo: true })])
  })
  it('apagar y prender alacenas solo mete o saca alacenas', () => {
    const list = hand()
    const off = withExtras(lineal, list, { alacenas: false })
    expect(off.filter((m) => m.kind === 'alacena' && m.sobre !== 'refri')).toHaveLength(0)
    expect(off.filter((m) => !isUpper(m))).toEqual(list.filter((m) => !isUpper(m)))
    const on = withExtras({ ...lineal, alacenas: false }, off, { alacenas: true })
    expect(on.filter((m) => m.kind === 'alacena' && m.sobre !== 'refri').map((m) => m.ancho)).toEqual(list.filter((m) => ['bajo', 'cajonera', 'fregadero'].includes(m.kind)).map((m) => m.ancho))
    expect(on.find((m) => m.kind === 'cajonera')).toMatchObject({ cajones: 4 })
  })
  it('la torre entra después del refri y la pared sigue cerrando', () => {
    const list = hand()
    const out = withExtras(lineal, list, { torre: true })
    const low = out.filter((m) => !isUpper(m))
    expect(low.slice(0, 2).map((m) => m.kind)).toEqual(['refri', 'torre'])
    expect(Math.abs(wallFit({ ...lineal, torre: true, modules: out }, 'A').diff)).toBeLessThanOrEqual(5)
    expect(out.find((m) => m.kind === 'cajonera')).toMatchObject({ cajones: 4 })
    expect(withExtras({ ...lineal, torre: true }, out, { torre: false }).some((m) => m.kind === 'torre')).toBe(false)
  })
  it('alargar la pared conserva la lista y la vuelve a cerrar', () => {
    const list = hand()
    const longer = { ...lineal, paredes: { ...lineal.paredes, A: 4200 } }
    const out = resizeWall(longer, list, 'A')
    expect(out.find((m) => m.kind === 'cajonera')).toMatchObject({ cajones: 4 })
    expect(out.filter((m) => m.kind === 'fregadero' || m.kind === 'estufa' || m.kind === 'refri').map((m) => m.ancho)).toEqual([750, 900, 600])
    expect(Math.abs(wallFit({ ...longer, modules: out }, 'A').diff)).toBeLessThanOrEqual(5)
    // Cada alacena que medía lo mismo que su mueble de abajo lo sigue.
    const under = out.filter((m) => ['bajo', 'cajonera', 'fregadero'].includes(m.kind)).map((m) => m.ancho)
    expect(under).not.toEqual(list.filter((m) => ['bajo', 'cajonera', 'fregadero'].includes(m.kind)).map((m) => m.ancho))
    expect(out.filter((m) => isUpper(m) && m.sobre !== 'refri').map((m) => m.ancho)).toEqual(under)
  })
})
