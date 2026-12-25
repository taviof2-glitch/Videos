import { describe, expect, it } from 'vitest'
import { addRoom, extent, houseBoxes, newHousePlan, overlaps, snapRoom } from './houseplan'
import { newItem, newRoom, roomBoxes, roomWarnings, type RoomState } from './room'
import { activeName, addVariant, allWarnings, arrangeOptions, fixtureWarnings, installerHtml, newFixture, packBoxes, planSvg, removeVariant, squareness, squareWarnings, switchVariant, unpackBoxes, variantsOf } from './room2'

const empty = (over: Partial<RoomState> = {}): RoomState => ({ ...newRoom('Recámara'), openings: [], items: [], ...over })

describe('plano: contactos, columnas, escuadra', () => {
  it('avisa si un mueble tapa un contacto y no si va arriba', () => {
    const r0 = empty({ largo: 4000, ancho: 3000 })
    const closet = { ...newItem('closet', r0), x: 1000, z: 0, rot: 0 as const }
    const c = { ...newFixture('contacto', 0, 1500) }
    expect(fixtureWarnings({ ...r0, items: [closet], fixtures: [c] }).some((w) => w.includes('tapa el contacto'))).toBe(true)
    expect(fixtureWarnings({ ...r0, items: [closet], fixtures: [{ ...c, pos: 3700 }] })).toEqual([])
    const tv = { ...newItem('tv', r0), x: 1000, z: 0 }
    expect(fixtureWarnings({ ...r0, items: [tv], fixtures: [{ ...c, y: 1100 }] })).toEqual([])
  })

  it('mueble de baño lejos de la salida de agua', () => {
    const r0 = empty({ largo: 2000, ancho: 1500 })
    const m = { ...newItem('bano', r0), x: 0, z: 0, rot: 0 as const }
    const agua = newFixture('agua', 0, 1500)
    expect(fixtureWarnings({ ...r0, items: [m], fixtures: [agua] }).some((w) => w.includes('cm de la salida de agua'))).toBe(true)
    expect(fixtureWarnings({ ...r0, items: [m], fixtures: [{ ...agua, pos: 400 }] })).toEqual([])
    const closet = { ...newItem('closet', r0), w: 1200, x: 0, z: 0 }
    expect(fixtureWarnings({ ...r0, items: [closet], fixtures: [{ ...agua, pos: 400 }] }).some((w) => w.includes('no se va a poder conectar'))).toBe(true)
  })

  it('columnas: chocan, y los muebles nuevos las esquivan', () => {
    const r0 = empty({ largo: 3000, ancho: 3000, obstacles: [{ id: 'c', kind: 'columna', x: 0, z: 0, w: 300, d: 300, y: 0, h: 2400 }] })
    const it = { ...newItem('buro', { ...r0, obstacles: [] }), x: 100, z: 100 }
    expect(roomWarnings({ ...r0, items: [it] }).some((w) => w.includes('choca con la columna'))).toBe(true)
    const closet = newItem('closet', r0)
    expect(roomWarnings({ ...r0, items: [closet] }).some((w) => w.includes('columna'))).toBe(false)
    expect(roomBoxes(r0).boxes.some((b) => b.name === 'columna')).toBe(true)
  })

  it('fuera de escuadra con diagonales y desplome', () => {
    const r = empty({ largo: 4000, ancho: 3000, diag1: 5010, diag2: 4990 })
    const sq = squareness(r)!
    expect(sq.diff).toBe(20)
    expect(sq.shift).toBe(Math.round((5010 ** 2 - 4990 ** 2) / 16000))
    expect(squareWarnings(r)[0]).toContain('fuera de escuadra')
    expect(squareWarnings({ ...r, diag1: 5000, diag2: 5001 })).toEqual([])
    const closet = { ...newItem('closet', r), x: 0, z: 0 }
    expect(squareWarnings({ ...r, diag1: undefined, items: [closet], plomo: { 0: 8 } })[0]).toContain('Closet')
  })
})

describe('acomodo automático', () => {
  it('recámara: cama contra la pared con burós a los lados y sin encimarse', () => {
    const r = empty({ largo: 4000, ancho: 3600, openings: [{ id: 'p', kind: 'puerta', wall: 3, pos: 2600, ancho: 900, alto: 2100, sill: 0 }] })
    const opts = arrangeOptions(r, ['cama_queen', 'buro', 'buro', 'closet'])
    expect(opts.length).toBeGreaterThan(0)
    const best = opts[0]
    expect(best).toHaveLength(4)
    expect(allWarnings({ ...r, items: best }).some((w) => w.includes('enciman') || w.includes('estorba'))).toBe(false)
    const cama = best.find((x) => x.ref === 'cama_queen')!
    const buros = best.filter((x) => x.ref === 'buro')
    // Los burós quedan pegados a la cama.
    for (const b of buros) expect(Math.min(Math.abs(b.x - (cama.x + (cama.rot % 180 ? cama.d : cama.w))), Math.abs(b.x + (b.rot % 180 ? b.d : b.w) - cama.x), Math.abs(b.z - (cama.z + (cama.rot % 180 ? cama.w : cama.d))), Math.abs(b.z + (b.rot % 180 ? b.w : b.d) - cama.z))).toBeLessThan(5)
  })

  it('sala: la tele va sobre el mueble de TV y la mesa frente al sofá', () => {
    const r = empty({ largo: 5000, ancho: 4000 })
    const [best] = arrangeOptions(r, ['sofa', 'mesa_centro', 'tv', 'tele'])
    const tv = best.find((x) => x.ref === 'tv')!, tele = best.find((x) => x.ref === 'tele')!, sofa = best.find((x) => x.ref === 'sofa')!
    expect(tele.y).toBeGreaterThan(tv.y + tv.h)
    expect(tele.rot).toBe(tv.rot)
    expect((tv.rot + 180) % 360).toBe(sofa.rot)
    expect(best.find((x) => x.ref === 'mesa_centro')).toBeTruthy()
  })
})

describe('opciones A/B', () => {
  it('agregar, cambiar y quitar opciones sin perder muebles', () => {
    let r = empty()
    r = { ...r, items: [newItem('closet', r)] }
    r = addVariant(r)
    expect(activeName(r)).toBe('Opción B')
    expect(variantsOf(r)).toHaveLength(2)
    r = { ...r, items: [...r.items, newItem('tv', r)] }
    r = switchVariant(r, 'Opción A')
    expect(r.items).toHaveLength(1)
    expect(variantsOf(r).find((v) => v.name === 'Opción B')!.items).toHaveLength(2)
    r = removeVariant(r)
    expect(variantsOf(r)).toHaveLength(1)
    expect(activeName(r)).toBe('Opción B')
  })
})

describe('instalador, 3D empacado y casa completa', () => {
  it('hoja del instalador y SVG', () => {
    const r = empty({ name: 'Recámara 1', fixtures: [newFixture('contacto', 0, 500)] })
    const html = installerHtml({ ...r, items: [{ ...newItem('closet', r), x: 0, z: 0 }] }, 'House Lite', 'Ana')
    expect(html).toContain('Closet')
    expect(html).toContain('Contacto en la pared 1')
    expect(planSvg(r)).toMatch(/^<svg/)
  })

  it('empacar y desempacar cajas', () => {
    const r = empty({ items: [] })
    const b = roomBoxes({ ...r, items: [newItem('closet', r)] }).boxes
    const back = unpackBoxes(packBoxes(b))
    expect(back).toHaveLength(b.length)
    expect(back.filter((x) => x.role === 'frente').every((x) => x.face)).toBe(true)
    expect(JSON.stringify(packBoxes(b)).length).toBeLessThan(JSON.stringify(b).length / 2)
  })

  it('la hoja corrediza empacada conserva cuánto se recorre y lo demás se empaca igual que antes', () => {
    const b = [{ name: 'Hoja', role: 'frente' as const, x: 0, y: 0, z: 0, w: 900, h: 2000, d: 15, face: '+z' as const, corre: 870.4 }, { name: 'Lateral', role: 'casco' as const, x: 0, y: 0, z: 0, w: 15, h: 9, d: 9 }]
    expect(packBoxes(b).map((x) => x.length)).toEqual([11, 10]); expect(unpackBoxes(packBoxes(b)).map((x) => x.corre)).toEqual([870, undefined])
  })
  it('cuartos juntos pared con pared', () => {
    const a = { ...empty({ name: 'Sala', largo: 4000, ancho: 3000 }), id: 'a' }
    const b = { ...empty({ name: 'Cocina', largo: 3000, ancho: 3000 }), id: 'b' }
    let plan = addRoom(newHousePlan(), [a, b], 'a')
    plan = addRoom(plan, [a, b], 'b')
    expect(plan.rooms[1]).toEqual({ roomId: 'b', ox: 4100, oz: 0 })
    expect(snapRoom(plan, [a, b], 'b', 4180, 40)).toEqual({ ox: 4100, oz: 0 })
    expect(extent(plan, [a, b])).toEqual({ x0: 0, z0: 0, x1: 7100, z1: 3000 })
    expect(overlaps({ ...plan, rooms: [plan.rooms[0], { roomId: 'b', ox: 2000, oz: 0 }] }, [a, b])).toHaveLength(1)
    const hb = houseBoxes(plan, [a, b])
    expect(hb.W).toBe(7100)
    expect(hb.boxes.filter((x) => x.role === 'piso')).toHaveLength(2)
  })
})
