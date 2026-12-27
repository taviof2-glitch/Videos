import { describe, expect, it } from 'vitest'
import { buildBase, defaultValues, templateOf, defaultOpts, type BaseState } from './bases'
import { cuentaAncho, DESIGN_KEY, layoutDesign, leaf, split, type Design } from './design'
import { desdeCero, setATope } from './designEdit'
import { DEFAULT_CONFIG } from './quoter'
import { drillPlans } from './workshop'

// El ropero de la cotización 30: cubierta de 122 sobre una caja de 120. Las puertas salieron 1 cm angostas cada una.
const ropero = (): Design => ({
  v: 2, zoclo: 0, fondo: true, armado: { fondo: 'sobrepuesto' }, cubierta: { mat: 'tablero', esp: 15, vuelo: { f: 10, i: 10, d: 10 } },
  root: split('col', [split('row', [leaf(), leaf('cajones', 3)], [null, 800]), { ...leaf('puertas'), dentro: split('row', [leaf(), leaf()], [null, 250]) }], [505, null]),
})
const estado = (design: Design, ancho: number, alto = 1250): BaseState => ({ key: DESIGN_KEY, values: { ancho, alto, fondo: 450 }, opts: { ...defaultOpts(DEFAULT_CONFIG, templateOf(DESIGN_KEY)), cubierta: false }, design })
const pz = (L: ReturnType<typeof layoutDesign>, n: string) => L.pieces.filter((p) => p.n === n).map((p) => [p.q, p.l, p.a])

describe('arriba y abajo a todo lo ancho, con los costados entre ellas', () => {
  it('la cotización 30 queda de 122 y sus espacios suman bien', () => {
    const s = setATope(estado(ropero(), 1200), true), L = layoutDesign(s.design!, s.values.ancho, 1250, 450, 15, 20, 200)
    expect(s.values.ancho).toBe(1220)
    expect(pz(L, 'Base')).toEqual([[1, 1220, 450]])
    expect(pz(L, 'Cubierta')).toEqual([[1, 1220, 460]])
    expect(pz(L, 'Lateral')).toEqual([[2, 1220, 450]])
    expect(pz(L, 'Puerta')).toEqual([[2, 1231, 343]])
    expect(pz(L, 'Repisa fija')).toEqual([[1, 505, 450], [1, 670, 450]])
    expect(cuentaAncho(L, s.design!, 1220, 15)).toEqual({ partes: [15, 505, 15, 670, 15], suma: 1220 })
  })
  it('ninguna tabla de la caja se encima con otra y los costados llenan justo el hueco', () => {
    for (const cubierta of [undefined, ropero().cubierta]) {
      const s = setATope(estado({ ...ropero(), cubierta }, 1200), true), W = s.values.ancho, L = layoutDesign(s.design!, W, 1250, 450, 15)
      const c = L.boxes.filter((b) => b.role === 'casco')
      for (const [i, a] of c.entries()) for (const b of c.slice(i + 1)) expect(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.1 && Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z) > 0.1, `${a.name}/${b.name}`).toBe(false)
      expect(L.pieces.find((p) => p.n === 'Lateral')!.l).toBe(1220)
      expect(L.ok && !L.faltas.length).toBe(true)
    }
  })
  it('con zoclo la de abajo también va completa, sobre un marco de zoclo', () => {
    const L = layoutDesign({ ...ropero(), zoclo: 80, aTope: true }, 1220, 1250, 450, 15)
    expect(pz(L, 'Base')).toEqual([[1, 1220, 450]]); expect(pz(L, 'Lateral')).toEqual([[2, 1140, 450]]); expect(pz(L, 'Zoclo')).toEqual([[1, 1220, 80]]); expect(pz(L, 'Zoclo de lado')).toEqual([[2, 360, 80]])
  })
  it('lo guardado antes no cambia solo', () => { expect(pz(layoutDesign(ropero(), 1200, 1250, 450, 15), 'Puerta')).toEqual([[2, 1231, 333]]) })
  it('lo que se arma desde cero ya sale así', () => {
    const s = desdeCero(estado(ropero(), 1200), { ancho: 1220, total: 900, fondo: 400 }), L = layoutDesign(s.design!, 1220, 900, 400, 15)
    expect(pz(L, 'Base y techo')).toEqual([[2, 1220, 400]]); expect(pz(L, 'Lateral')).toEqual([[2, 870, 400]])
  })
  it('el ropero infantil del catálogo ya no vuela a los lados', () => {
    const t = templateOf('ropero_infantil'), b = buildBase({ key: t.key, values: { ...defaultValues(t), ancho: 1220 }, opts: { ...defaultOpts(DEFAULT_CONFIG, t), tv: 5 } }, { ...DEFAULT_CONFIG })
    expect(b.pieces.filter((p) => /^Base$|^Cubierta$/.test(p.n) && p.a >= 400).map((p) => p.l)).toEqual([1220, 1220])
  })
  it('las bases de bisagra caen donde las cazoletas', () => {
    const bis = (d: Design, W: number) => { const L = layoutDesign(d, W, 1250, 450, 15), lat = L.boxes.find((b) => b.ref?.part === 'lateral')!, p = L.boxes.find((b) => b.ref?.part === 'puerta')!, plan = drillPlans(L.pieces), y = (n: string) => plan.find((x) => x.name === n)!.holes[0]
      return [lat.y + lat.h - y('Lateral').x, p.y + p.h - plan.find((x) => x.name === 'Puerta')!.holes[0].x] }
    for (const d of [ropero(), { ...ropero(), aTope: true as const }, { ...ropero(), cubierta: undefined, aTope: true as const }, { ...ropero(), cubierta: undefined, zoclo: 80 }, { ...ropero(), zoclo: 80 }]) { const [a, b] = bis(d, 1200); expect(Math.abs(a - b), JSON.stringify([a, b])).toBeLessThanOrEqual(1.5) }
  })
})
