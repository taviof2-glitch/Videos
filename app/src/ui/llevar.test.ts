// Llevar con el dedo: a qué lugar le atina, qué dice y que al guardar se cuente lo que pasó de un lado a otro.
import { describe, expect, it, vi } from 'vitest'
import { acomodoDe, type BaseState } from '../data/bases'
import { leaf, split, type DNode } from '../data/design'
import { cajasDe, movidos, type Toma } from '../data/designMove'
import { DEFAULT_CONFIG as cfg } from '../data/quoter'
import { toDesign } from '../data/toDesign'
import { de, libre } from '../data/toDesign/revisa.testutil'
import type { Apunta } from './Design3D'
import { destino, elegidoDe, faltaPista, levantaDe, lleva, loQueSube, queSeToma, soltarEn, traeNuevo, vioPista } from './llevar'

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
  it('un buró jalado de lado no se levanta del piso; si no cabe, dice con qué se encima', () => {
    const r = toDesign(de('cabecera_buros'), cfg)
    if ('no' in r) throw new Error(r.no)
    const q = r.base, t: Toma = { t: 'cuerpo', id: 'buro_izq' }, x = toma(q, t, frente(300, 300)), d = destino(q, x, frente(800, 330), D, cfg)
    expect(d.l?.caja.y ?? x.caja.y).toBe(x.caja.y)
    const c = toDesign(de('closet'), cfg)
    if ('no' in c) throw new Error(c.no)
    const u: Toma = { t: 'cuerpo', id: 'torre1' }, y = toma(c.base, u, frente(300, 900))
    expect(destino(c.base, y, frente(560, 900), D, cfg)).toEqual({ no: 'Ahí se encima con Torre 2.' })
    // Encima de la otra torre se cambia por ella, con el dedo o tocándola.
    expect(destino(c.base, y, frente(900, 900), D, cfg).l?.label).toBe('Cambiar por Torre 2')
    expect(destino(c.base, toma(c.base, u), frente(900, 900), D, cfg).l?.label).toBe('Cambiar por Torre 2')
    expect(soltarEn(c.base, u, undefined, cfg).zonas.length).toBeGreaterThan(0)
  })
  it('por la cara de adentro de un costado o una división se toma lo del espacio; por su canto, no', () => {
    const L = acomodoDe(s, cfg), hueco = (q: { x: number; y: number }) => L.regions.find((r) => q.x >= r.x - 8 && q.x <= r.x + r.w + 8 && q.y >= r.y && q.y <= r.y + r.h), va = (part: 'lateral' | 'division', adentro: boolean) => { const b = L.boxes.find((x) => x.ref?.part === part)!; return levantaDe(s, [{ p: { x: b.x + b.w, y: b.y + b.h / 2, z: adentro ? 200 : b.z + b.d }, ref: b.ref }], L, hueco, cfg) }
    expect(va('lateral', true)).toMatchObject({ t: { t: 'cajones', id: 'c' } })
    expect(va('lateral', false)).toEqual({ no: expect.stringContaining('va fija') })
    expect(va('division', true)).toMatchObject({ t: { t: 'parte', id: 'v' } })
    expect(va('division', false)).toEqual({ no: 'Las divisiones se arrastran de lado, sin esperar.' })
    // Lo de junto al dedo va primero; si no se puede levantar, lo que de verdad se tocó.
    expect(levantaDe(s, [{ p: { x: 0, y: 0, z: D }, ref: cajon.ref }, { p: { x: v.x + 50, y: 300, z: 10 }, ref: { part: 'fondo' } }], L, hueco, cfg)).toMatchObject({ t: cajon })
  })
  it('lo que no tiene a dónde ir no se levanta y dice por qué', () => {
    const q = mueble({ libres: [{ id: 't', n: 'Tapa', x: 0, y: 900, z: 0, w: 1800, h: 18, d: 500 }] }), b = libre(q.design!, 1800, 918, 500)
    expect(levantaDe(b, [{ p: { x: 900, y: 918, z: 100 }, ref: { node: 't', part: 'libre', i: 0 } }], acomodoDe(b, cfg), () => undefined, cfg)).toEqual({ no: expect.any(String) })
  })
  it('la pista vuelve a salir hasta que se lleve una pieza o en tres visitas', () => {
    const m = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, x: string) => { m.set(k, x) } })
    const ve: boolean[] = []
    for (let i = 0; i < 4; i++) { ve.push(faltaPista()); vioPista() }
    expect(ve).toEqual([true, true, true, false])
    m.clear(); vioPista(true)
    expect(faltaPista()).toBe(false)
    vi.unstubAllGlobals()
  })
  it('algo nuevo: la pared queda justo donde está el dedo, aunque solo se toque', () => {
    const r = mueble({ root: hoja(leaf('abierto'), 'u') }), w = traeNuevo(r, 'pared_v', 'Pared vertical', cfg)
    for (const toque of [false, true]) {
      const d = destino(r, w, frente(500, 400), D, cfg, true, toque)
      expect(Math.abs(d.l!.caja.x + d.l!.caja.w / 2 - 500)).toBeLessThanOrEqual(5)
      expect(d.l!.label).toMatch(/^Izquierda [\d.]+ cm · derecha [\d.]+ cm$/)
    }
    const h = destino(r, traeNuevo(r, 'pared_h', '', cfg), frente(500, 300), D, cfg)
    expect(Math.abs(h.l!.caja.y + h.l!.caja.h / 2 - 300)).toBeLessThanOrEqual(5)
    expect(h.l!.label).toMatch(/^Arriba .* abajo /)
  })
  it('un accesorio sigue al dedo de lado; si solo se toca, queda centrado', () => {
    const r = mueble({ root: hoja(leaf('abierto'), 'u') }), w = traeNuevo(r, 'bote', 'Bote de basura', cfg), mitad = (x: { x: number; w: number }) => x.x + x.w / 2
    expect(Math.abs(mitad(destino(r, w, frente(400, 100), D, cfg).l!.caja) - 400)).toBeLessThanOrEqual(5)
    expect(Math.abs(mitad(destino(r, w, frente(400, 100), D, cfg, true, true).l!.caja) - 900)).toBeLessThanOrEqual(5)
    const g = destino(r, traeNuevo(r, 'pasacables', '', cfg), frente(600, 500), D, cfg).l!.caja
    expect([Math.abs(mitad(g) - 600) <= 5, Math.abs(g.y + g.h / 2 - 500) <= 5]).toEqual([true, true])
    // Y ya puesto también se lleva así.
    const p1 = destino(r, w, frente(400, 100), D, cfg).l!, t = p1.sel
    expect(Math.abs(mitad(destino(p1.base, toma(p1.base, t, frente(400, 100)), frente(1200, 100), D, cfg).l!.caja) - 1200)).toBeLessThanOrEqual(5)
  })
  it('donde no cabe dice por qué', () => {
    const d = destino(s, traeNuevo(s, 'bote', '', cfg), frente(p.x - 300 - v.w, 400), D, cfg)
    expect(d.l ? '' : d.no).toContain('cajones')
  })
})
