import { describe, expect, it } from 'vitest'
import { acomodoDe, defaultOpts, defaultValues, templateOf } from './bases'
import { DEFAULT_CONFIG } from './quoter'
import { toDesign } from './toDesign'
import { area, corners, foot, fromHouse, gaps, inside, itemLine, localBoxes, mergeLines, newItem, newRoom, openingZone, roomBoxes, roomLines, roomWarnings, rotate, snapMove, wallsOf, type RoomState } from './room'
import { forField, parseBosch, parseLeica } from '../ui/laser'
import type { HouseLine } from './types'

const empty = (over: Partial<RoomState> = {}): RoomState => ({ ...newRoom('Recámara'), openings: [], items: [], ...over })

describe('plano del cuarto', () => {
  it('cuarto recto y en L: esquinas, paredes y m²', () => {
    const r = empty({ largo: 4000, ancho: 3000 })
    expect(corners(r)).toHaveLength(4)
    expect(area(r)).toBe(12)
    const w = wallsOf(r)
    expect(w[0]).toMatchObject({ len: 4000, nx: 0, nz: 1 })
    expect(w[1]).toMatchObject({ len: 3000, nx: -1, nz: 0 })
    const l = empty({ largo: 4000, ancho: 3000, forma: 'L', cutX: 1000, cutZ: 1000 })
    expect(corners(l)).toHaveLength(6)
    expect(area(l)).toBe(11)
    expect(wallsOf(l).map((x) => x.len)).toEqual([4000, 2000, 1000, 1000, 3000, 3000])
  })

  it('un mueble nuevo cae dentro y sin encimarse', () => {
    let r = empty({ largo: 3000, ancho: 3000 })
    const a = newItem('closet', r)
    r = { ...r, items: [a] }
    const b = newItem('closet', r)
    expect(inside(r, a)).toBe(true)
    expect(b.z).toBeGreaterThanOrEqual(600)
    expect(a.mine).toBe(true)
    expect(newItem('cama_mat', r).mine).toBe(false)
  })

  it('girar sobre su centro y pegar a la pared', () => {
    const r = empty({ largo: 4000, ancho: 4000 })
    const it = { ...newItem('cama_mat', r), x: 1000, z: 1000 }
    const g = rotate(r, it)
    expect(g.rot).toBe(90)
    expect(foot(g)).toEqual({ fw: 1900, fd: 1400 })
    expect(g.x + 950).toBe(1000 + 700)
    expect(snapMove(r, it, 40, 3, 80)).toEqual({ x: 0, z: 0 })
    expect(snapMove(r, it, 5000, 5000)).toEqual({ x: 2600, z: 2100 })
    expect(gaps(r, it)).toEqual({ izq: 1000, der: 1600, arr: 1000, aba: 1100 })
  })

  it('avisa encimados, puerta, ventana, pasillo y fuera del cuarto', () => {
    const r0 = empty({ largo: 4000, ancho: 3500 })
    const cama = { ...newItem('cama_mat', r0), x: 1300, z: 0 }
    const ropero = { ...newItem('closet', r0), x: 1300, z: 2200 }
    let r = { ...r0, items: [cama, ropero] }
    expect(roomWarnings(r).some((w) => w.includes('quedan 30 cm para pasar'))).toBe(true)
    r = { ...r, items: [cama, { ...ropero, z: 1500 }] }
    expect(roomWarnings(r).some((w) => w.includes('se enciman'))).toBe(true)
    // Tele colgada arriba del mueble de TV: no se enciman.
    const tv = { ...newItem('tv', r0), x: 0, z: 0 }
    const tele = { ...newItem('tele', r0), x: 100, z: 0 }
    expect(roomWarnings({ ...r0, items: [tv, tele] }).some((w) => w.includes('enciman'))).toBe(false)
    const puerta = { id: 'p', kind: 'puerta' as const, wall: 3, pos: 0, ancho: 900, alto: 2100, sill: 0 }
    expect(openingZone(r0, puerta)).toEqual({ x0: 0, z0: 2600, x1: 900, z1: 3500 })
    const estorba = { ...ropero, x: 0, z: 2900 }
    expect(roomWarnings({ ...r0, openings: [puerta], items: [estorba] }).some((w) => w.includes('estorba la puerta'))).toBe(true)
    const ventana = { id: 'v', kind: 'ventana' as const, wall: 0, pos: 1000, ancho: 1500, alto: 1200, sill: 900 }
    expect(roomWarnings({ ...r0, openings: [ventana], items: [{ ...ropero, x: 1000, z: 0 }] }).some((w) => w.includes('tapa la ventana'))).toBe(true)
    expect(roomWarnings({ ...r0, openings: [ventana], items: [cama] }).some((w) => w.includes('tapa la ventana'))).toBe(false)
    const l = empty({ largo: 4000, ancho: 3000, forma: 'L', cutX: 1000, cutZ: 1000 })
    expect(roomWarnings({ ...l, items: [{ ...newItem('buro', l), x: 3500, z: 2500 }] }).some((w) => w.includes('se sale'))).toBe(true)
  })

  it('puerta que abre hacia afuera no estorba adentro', () => {
    const r0 = empty({ largo: 4000, ancho: 3500 })
    const fuera = { id: 'p', kind: 'puerta' as const, wall: 3, pos: 0, ancho: 900, alto: 2100, sill: 0, swing: 'out' as const }
    expect(openingZone(r0, fuera)).toEqual({ x0: -1000, z0: 2600, x1: -100, z1: 3500 })
    const pegado = { ...newItem('closet', r0), x: 0, z: 2900 }
    expect(roomWarnings({ ...r0, openings: [fuera], items: [pegado] }).some((w) => w.includes('estorba la puerta'))).toBe(false)
    const hoja = roomBoxes({ ...r0, openings: [fuera] }).boxes.find((b) => b.role === 'madera')!
    expect(hoja.x).toBe(-100)
    const hojaDentro = roomBoxes({ ...r0, openings: [{ ...fuera, swing: 'in' }] }).boxes.find((b) => b.role === 'madera')!
    expect(hojaDentro.x).toBe(-40)
  })

  it('3D: piso, paredes con huecos y muebles girados', () => {
    const r = empty({ largo: 3000, ancho: 3000, openings: [{ id: 'v', kind: 'ventana', wall: 0, pos: 1000, ancho: 1000, alto: 1000, sill: 1000 }] })
    const it = { ...newItem('closet', r), rot: 90 as const, x: 0, z: 0 }
    const b = roomBoxes({ ...r, items: [it] })
    expect(b.boxes.filter((x) => x.role === 'piso')).toHaveLength(1)
    expect(b.boxes.some((x) => x.role === 'vidrio')).toBe(true)
    const fronts = b.boxes.filter((x) => x.role === 'frente')
    expect(fronts.every((f) => f.face === '-x')).toBe(true)
    const casco = b.boxes.find((x) => x.role === 'casco')!
    expect(casco.w).toBeLessThan(casco.d)
    const paredes = b.boxes.filter((x) => x.role === 'pared')
    expect(paredes.every((x) => x.face)).toBe(true)
    // Las paredes van por fuera: el cuarto mide 3 m por dentro.
    expect(Math.min(...paredes.map((x) => x.x))).toBe(-100)
    expect(Math.max(...paredes.map((x) => x.y + x.h))).toBe(2400)
    const low = roomBoxes({ ...r, items: [it] }, { low: true })
    expect(Math.max(...low.boxes.filter((x) => x.role === 'pared').map((x) => x.y + x.h))).toBe(1000)
  })

  it('un mueble en 3D se ve en el plano con la regla de corredizas de «Mis costos»', () => {
    const t = templateOf('closet_corredizo'), d = toDesign({ key: t.key, values: defaultValues(t), opts: defaultOpts(DEFAULT_CONFIG, t) }); if ('no' in d) throw new Error(d.no)
    const { ancho: w, alto: h, fondo } = d.base.values, it0 = { ...newItem('closet', empty()), src: d.base, w, h, d: fondo }, cfg = { ...DEFAULT_CONFIG, corrAlto: 90 }, hojas = (b: { corre?: number; h: number }[]) => b.filter((x) => x.corre != null).map((x) => x.h)
    expect(hojas(localBoxes(it0, 15, cfg).boxes)).toEqual(hojas(acomodoDe(d.base, cfg).boxes)); expect(hojas(localBoxes(it0, 15, cfg).boxes)).not.toEqual(hojas(localBoxes(it0, 15).boxes))
  })
  it('precio y paso a Cotizar una casa sin duplicar', () => {
    let r = empty({ name: 'Recámara 2' })
    const c = { ...newItem('closet', r), w: 1800 }
    const ref = newItem('cama_ind', r)
    r = { ...r, items: [c, ref] }
    const ls = roomLines(r)
    expect(ls).toHaveLength(1)
    expect(ls[0]).toMatchObject({ type: 'closet', place: 'Recámara 2', ancho: 1.8, alto: 2.4 })
    const house: HouseLine[] = [{ id: 'x', on: true, type: 'puerta', name: 'Puerta', place: 'Baño', ancho: 0.8, alto: 2.1, qty: 1, note: '' }]
    const once = mergeLines(house, r)
    const twice = mergeLines(once, { ...r, items: [{ ...c, w: 2000 }, ref] })
    expect(twice).toHaveLength(2)
    expect(twice.find((l) => l.type === 'closet')!.ancho).toBe(2)
    expect(itemLine(r, { ...c, type: 'otro', manualCents: 500000 }).manualCents).toBe(500000)
  })

  it('trae lo apuntado de la casa para ese cuarto', () => {
    const lines: HouseLine[] = [
      { id: 'a', on: true, type: 'closet', name: 'Closet', place: 'recámara 2', ancho: 1.8, alto: 2.4, qty: 1, note: '' },
      { id: 'b', on: true, type: 'puerta', name: 'Puerta', place: 'Recámara 2', ancho: 0.9, alto: 2.1, qty: 1, note: '' },
      { id: 'c', on: true, type: 'closet', name: 'Closet', place: 'Recámara 3', ancho: 1.8, alto: 2.4, qty: 1, note: '' },
    ]
    const r = fromHouse(empty({ name: 'Recámara 2' }), lines)
    expect(r.items).toHaveLength(1)
    expect(r.items[0]).toMatchObject({ w: 1800, lineId: 'a', mine: true })
    expect(r.openings.filter((o) => o.kind === 'puerta')).toHaveLength(1)
    expect(fromHouse(r, lines).items).toHaveLength(1)
  })

  it('medidor láser: lee Bosch y Leica y convierte al campo', () => {
    const bosch = new DataView(new ArrayBuffer(12))
    ;[0xc0, 0x55, 0x10, 0x06].forEach((v, i) => bosch.setUint8(i, v))
    bosch.setFloat32(7, 2.4567, true)
    expect(parseBosch(bosch)).toBe(2457)
    const leica = new DataView(new ArrayBuffer(4))
    leica.setFloat32(0, 1.234, true)
    expect(parseLeica(leica)).toBe(1234)
    expect(parseBosch(leica)).toBeNull()
    expect(forField(2457, 'm')).toBe('2.457')
    expect(forField(2457, 'cm')).toBe('245.7')
    expect(forField(2457, undefined)).toBe('2457')
  })
})
