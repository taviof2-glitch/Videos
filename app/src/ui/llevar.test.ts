// Llevar con el dedo: a qué lugar le atina, qué dice y que al guardar se cuente lo que pasó de un lado a otro.
import { describe, expect, it } from 'vitest'
import { acomodoDe, type BaseState } from '../data/bases'
import { leaf, split, type DNode } from '../data/design'
import { cajasDe, movidos, type Toma } from '../data/designMove'
import { DEFAULT_CONFIG as cfg } from '../data/quoter'
import { libre } from '../data/toDesign/revisa.testutil'
import type { Apunta } from './Design3D'
import { destino, elegidoDe, lleva, loQueSube, queSeToma, soltarEn } from './llevar'

const hoja = (n: DNode, id: string): DNode => ({ ...n, id } as DNode)
const mueble = (x: object = {}): BaseState => libre({ root: split('col', [hoja(leaf('cajones', 3), 'c'), hoja(leaf('abierto'), 'v'), hoja(leaf('puerta'), 'p')]), zoclo: 0, fondo: true, v: 2, armado: { fondo: 'embutido' }, ...x }, 1800, 900, 500)
const D = 500, frente = (x: number, y: number, mmPx = 5): Apunta => ({ en: () => ({ x, y }), mmPx })
const cajon: Toma = { t: 'pieza', ref: { node: 'c', part: 'cajon', i: 0 } }
const toma = (s: BaseState, t: Toma, a?: Apunta) => lleva(t, '', loQueSube(s, t, acomodoDe(s, cfg), D), a)

describe('llevar', () => {
  const s = mueble(), L = acomodoDe(s, cfg), v = L.regions.find((r) => r.id === 'v')!, p = L.regions.find((r) => r.id === 'p')!
  it('toma la pieza tocada; en un hueco vacío, su columna', () => {
    expect(queSeToma(s, { ref: cajon.ref })!.t).toEqual(cajon)
    expect(queSeToma(s, { id: 'v' })!.t.t).toBe('parte')
    expect(cajasDe(s, cajon, L)).toHaveLength(1)
    expect(loQueSube(s, { t: 'parte', id: 'v' }, L, D)).toEqual([expect.objectContaining({ x: v.x, w: v.w, d: D })])
  })
  it('encima de un hueco lo deja ahí y se cuenta', () => {
    const d = destino(s, toma(s, cajon), frente(v.x + v.w / 2, 100), D, cfg)
    expect(d.l?.label).toContain('columna 2')
    expect(movidos(s, d.l!.base, cfg)).toEqual(['Cajón: pasó de la columna 1 a la columna 2'])
    expect(elegidoDe(d.l!.base, d.l!.sel, acomodoDe(d.l!.base, cfg))).toMatchObject({ t: 'pieza', ref: { part: 'cajon' } })
    expect(movidos(s, s, cfg)).toEqual([])
  })
  it('poco afuera se va al más cercano; lejos, a ninguno', () => {
    const y = v.y + v.h + 100
    expect(destino(s, toma(s, cajon), frente(v.x + v.w / 2, y), D, cfg).l?.label).toContain('columna 2')
    expect(destino(s, toma(s, cajon), frente(v.x + v.w / 2, y, 1), D, cfg)).toEqual({ no: undefined })
  })
  it('atrás de la puerta cabe y la abre', () => {
    const t = toma(s, cajon)
    expect(soltarEn(s, cajon, undefined, cfg).puertas).toBe(true)
    expect(destino(s, t, frente(p.x + p.w / 2, 100), D, cfg).l).toMatchObject({ adentro: true })
  })
  it('todos los cajones', () => {
    const t: Toma = { t: 'cajones', id: 'c' }, d = destino(s, toma(s, t), frente(v.x + v.w / 2, 200), D, cfg)
    expect(movidos(s, d.l!.base, cfg)).toEqual(['3 cajones: pasaron de la columna 1 a la columna 2'])
  })
  it('una pieza suelta: poquito no la mueve; de lado sí, sin levantarla', () => {
    const q = mueble({ libres: [{ id: 't', n: 'Repisa', x: 100, y: 950, z: 0, w: 300, h: 18, d: 300 }] }), t: Toma = { t: 'pieza', ref: { node: 't', part: 'libre', i: 0 } }, x = toma(q, t, frente(200, 1000))
    expect(destino(q, x, frente(215, 1010), D, cfg)).toEqual({})
    const d = destino(q, x, frente(500, 1010), D, cfg)
    expect(d.l!.caja).toMatchObject({ x: 400, y: x.caja.y })
    expect(movidos(q, d.l!.base, cfg)[0]).toContain('cambió de lugar')
  })
})
