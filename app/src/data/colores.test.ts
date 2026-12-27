import { describe, expect, it } from 'vitest'
import { acomodoDe, bisagrasPorPuerta, calcBase, initialBase, piezasDe, tablerosDe, type BaseState } from './bases'
import { DESIGN_KEY, leaf, ponTono, split, tonosSin, type Design, type Tono } from './design'
import { leerDiseno, disenoDeFoto } from './designGuess'
import { desdeCero } from './designEdit'
import { quoterSettings } from './quoter'
import { packBoxes, tonosDe, unpackBoxes } from './room2'
import type { Business } from './types'

const biz = { id: 'b', name: 'X', currency: 'MXN', timezone: 'America/Mexico_City' } as Business, { cfg } = quoterSettings(biz)
const NOGAL: Tono = { n: 'Nogal', hex: '#8a5a36' }, NEGRO: Tono = { n: 'Negro', hex: '#2e2e2e' }
const caja = desdeCero(initialBase(cfg), { ancho: 1000, total: 900, fondo: 450, empotrado: false })
const con = (d: Partial<Design>): BaseState => ({ ...caja, design: { ...caja.design!, ...d } })
const cajones = leaf('cajones', 3), puerta = leaf('puerta'), base = con({ root: split('col', [cajones, puerta]) })
const pinta = (d: Design) => ({ ...base, design: d })

describe('colores por pieza', () => {
  it('cada color va en su tablero, con el mismo precio y las mismas medidas', () => {
    const a = calcBase(base, cfg), sb = pinta(ponTono(base.design!, 'frentes', NOGAL)), b = calcBase(sb, cfg), pa = piezasDe(base, a.built.pieces), pb = piezasDe(sb, b.built.pieces)
    expect(tablerosDe(pb).length).toBe(tablerosDe(pa).length + 1)
    expect(pb.filter((p) => /Nogal/.test(p.mat?.t ?? '')).reduce((s, p) => s + p.q, 0)).toBe(4)
    expect(b.built.pieces.reduce((s, p) => s + p.q * p.l * p.a, 0)).toBe(a.built.pieces.reduce((s, p) => s + p.q * p.l * p.a, 0))
    expect(b.built.hw).toEqual(a.built.hw)
  })
  it('la tapa de un color y la caja del cajón de otro, de uno solo', () => {
    let d = ponTono(base.design!, { ref: { node: cajones.id, part: 'cajon', i: 1 } }, NOGAL)
    d = ponTono(d, { ref: { node: cajones.id, part: 'cajon', i: 1 }, caja: true }, NEGRO)
    const xs = acomodoDe(pinta(d), cfg).boxes.filter((x) => x.drawer)
    expect(xs.map((x) => [x.tono?.n, x.caja?.tono?.n])).toEqual([[undefined, undefined], ['Nogal', 'Negro'], [undefined, undefined]])
  })
  it('del mismo color que el mueble no se aparta hoja', () => {
    expect(JSON.stringify(tonosSin(ponTono(base.design!, 'frentes', NOGAL), 'Nogal'))).not.toContain('Nogal')
  })
  it('el enlace del cliente lleva colores, bisagras y la caja de cada cajón', () => {
    const { boxes } = acomodoDe(pinta(ponTono(base.design!, 'cajones', NOGAL)), cfg), t = tonosDe(boxes), y = unpackBoxes(packBoxes(boxes, t), t)
    const c = y.filter((x) => x.drawer), p = y.find((x) => x.role === 'frente' && !x.drawer)!
    expect(c.every((x) => x.caja!.tono?.hex === NOGAL.hex && x.caja!.l === 400)).toBe(true); expect(p.bis?.n).toBe(2)
  })
  it('dice cuántas bisagras lleva cada puerta', () => {
    const b = calcBase(base, cfg).built, t = bisagrasPorPuerta(b)
    expect(t).toHaveLength(1); expect(t[0]).toMatch(/^2 en la puerta de [\d.]+ × 86\.4$/)
  })
})

describe('de la foto con sus colores', () => {
  const raw = {
    acomodo: 'columnas', maletero: { mide: 0, puertas: 0 }, frente: { puertas: 0, corredizas: false }, base: { tipo: 'zoclo', mide: 8 }, cubierta: 'no', fondo: 'si',
    partes: [
      { mide: 60, espacios: [{ mide: 50, lleva: 'partido', cuantos: 0, partido: { en: 'columnas', espacios: [{ mide: 50, lleva: 'abierto', cuantos: 0 }, { mide: 50, lleva: 'puertas', cuantos: 1, adentro: 'vacio', color: 'Negro #2e2e2e' }] } }, { mide: 50, lleva: 'cajones', cuantos: 2 }] },
      { mide: 40, espacios: [{ mide: 100, lleva: 'puertas', cuantos: 1, adentro: 'repisas', atras: 2 }] },
    ],
    acabado: { cuerpo: 'Blanco #f1f0ec', frentes: 'nogal #8A5A36', cajones: 'Blanco #f1f0ec', dentro: '', fondo: '', jaladera: 'arco', estilo: 'liso' },
  }
  const b: BaseState = { ...initialBase(cfg), key: 'credenza', values: { ...initialBase(cfg).values, ancho: 1500, alto: 800, fondo: 400 } }
  it('respeta la división de adentro, los colores y la jaladera', () => {
    const r = disenoDeFoto(leerDiseno(raw), b, { dicho: {} }, cfg)!
    expect(r.base.key).toBe(DESIGN_KEY); expect([r.puertas, r.cajones]).toEqual([2, 2])
    const d = r.base.design!, x = acomodoDe(r.base, cfg).boxes.filter((q) => q.role === 'frente')
    expect(d.tonos?.todo?.n).toBe('Blanco'); expect(d.tonos?.cajones).toBeUndefined(); expect(d.jala?.k).toBe('arco')
    expect(x.map((q) => q.tono?.n).sort()).toEqual(['Negro', 'Nogal', 'Nogal', 'Nogal'])
  })
  it('un formato raro no truena y sin acabado queda como siempre', () => {
    expect(leerDiseno({ ...raw, acabado: { cuerpo: 7, frentes: 'sin color' } })!.acabado).toEqual({ colores: {}, jaladera: 'no_se_ve' })
    const { acabado: _a, ...viejo } = raw
    expect(disenoDeFoto(leerDiseno(viejo), b, { dicho: {} }, cfg)!.base.design!.tonos).toBeUndefined()
  })
})
