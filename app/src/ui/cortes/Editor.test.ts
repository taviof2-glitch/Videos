import { describe, expect, it } from 'vitest'
import { writeSct, type BPiece } from '../../data/bases'
import { checkPlan, pieceCodes, sawSteps, type SheetPlan } from '../../data/sheetPlan'
import { aLaVista, conFijas, conLugares, firma, lugaresEn, lugarTocado, noGira, poner } from './Editor'
import { lasCortadas, lectorDe, type Grupo } from './Hojas'

const L: [number, number, number][] = [[720, 560, 2], [868, 560, 2], [868, 540, 1], [868, 100, 2], [715, 397, 2], [2000, 560, 2], [868, 450, 4], [700, 180, 4], [430, 180, 4], [1200, 600, 1], [715, 297, 2], [300, 560, 2], [1764, 100, 2], [600, 350, 3], [450, 350, 3]]
const pieces: BPiece[] = L.map(([l, a, q], i) => ({ n: `P${i}`, l, a, q, e: '----' }))
const grupo = (extra: Partial<Grupo> = {}): Grupo => ({ id: 'm', nombre: 'M', pieces, idx: pieces.map((_, i) => i), spec: { l: 2440, a: 1220, sierra: 2, refile: 0 }, opts: { veta: false }, cods: pieceCodes(pieces), ...extra })
/** El primer movimiento a otra hoja que se pueda. */
const aOtra = (g: Grupo, plan: SheetPlan) => {
  for (const [de, s] of plan.sheets.entries()) for (const j of s.placed.keys()) for (const a of plan.sheets.keys()) {
    const l = a !== de ? lugaresEn(g, plan, { de, j, girar: false }, a)[0] : undefined
    if (l) return { m: { de, j, girar: false }, a, l }
  }
  throw new Error('no hay a dónde mover')
}

describe('mover piezas a mano', () => {
  const g = grupo(), plan = lectorDe(g)(), x = aOtra(g, plan), r = poner(g, plan, x.m, x.a, x.l)
  if ('error' in r) throw new Error(r.error)
  it('el acomodo nuevo se puede cortar y dice dónde quedó la pieza', () => {
    expect(checkPlan(r.plan, pieces, g.idx, g.spec, g.opts)).toEqual([])
    const q = r.plan.sheets[r.si].placed[r.j]
    expect([q.i, q.x, q.y, q.w, q.h]).toEqual([plan.sheets[x.m.de].placed[x.m.j].i, x.l.x, x.l.y, x.l.w, x.l.h])
    expect(r.plan.aMano).toBe(true)
  })
  it('los pasos de la sierra y el .sct salen del dibujo nuevo', () => {
    const pasos = (p: SheetPlan) => p.sheets.map((s) => sawSteps(s, g.spec).map((y) => y.texto)), sct = (p: SheetPlan) => writeSct(pieces, p, g.idx, g.spec, 0, false)
    expect(pasos(r.plan)).not.toEqual(pasos(plan))
    expect(sct(r.plan)).not.toEqual(sct(plan))
  })
  it('guardado y vuelto a leer sigue igual, sin mandarlo a mejorar', () => {
    const slot = JSON.parse(JSON.stringify(lectorDe(g).paraGuardar(r.plan)))
    const otra = lectorDe(grupo()).guardado({ at: '', tablero: slot })!
    expect(firma(otra)).toBe(firma(r.plan))
    expect(otra.aMano).toBe(true)
  })
  it('un lugar encimado no se acepta y dice por qué', () => {
    const q = plan.sheets[x.a].placed[0], no = poner(g, plan, x.m, x.a, { x: q.x, y: q.y, girar: false })
    expect('error' in no && no.error).toMatch(/encima|se sale/)
  })
  it('de dos hojas iguales, la cortada no se ofrece', () => {
    const p: BPiece[] = [{ n: 'T', l: 1000, a: 600, q: 4, e: '----' }], h = { placed: [{ i: 0, x: 0, y: 0, w: 1000, h: 600 }], usedPct: 20, free: [{ x: 1002, y: 0, w: 1438, h: 1220 }, { x: 0, y: 602, w: 1000, h: 618 }], cuts: [] }
    const q = grupo({ pieces: p, idx: [0], cods: pieceCodes(p), cortadas: [{ n: 1, sheet: h as never }] }), dos = { ...lectorDe(q)(), sheets: [h, structuredClone(h), { ...structuredClone(h), placed: [...h.placed, { i: 0, x: 0, y: 602, w: 1000, h: 600 }] }] } as unknown as SheetPlan
    expect(lugaresEn(q, dos, { de: 0, j: 0, girar: false }, 1)).toEqual([])
    expect(lugaresEn(q, dos, { de: 2, j: 0, girar: false }, 0).length).toBeGreaterThan(0)
  })
  it('las hojas cortadas no se tocan y conservan su número', () => {
    const c = grupo({ cortadas: [{ n: x.a, sheet: plan.sheets[x.a] }] })
    expect(lugaresEn(c, plan, x.m, x.a)).toEqual([])
    expect(poner(c, plan, x.m, x.a, x.l)).toEqual({ error: expect.stringContaining('ya la cortaste') })
    const nueva = lugaresEn(c, plan, x.m, plan.sheets.length)[0], p = poner(c, plan, x.m, plan.sheets.length, nueva)
    if ('error' in p) throw new Error(p.error)
    expect([...lasCortadas(p.plan, c.cortadas).keys()]).toEqual([x.a])
    expect(checkPlan(p.plan, pieces, c.idx, c.spec, conFijas(c))).toEqual([])
  })
  it('si la hoja se queda vacía se quita, y se sabe dónde quedó', () => {
    const dos: BPiece[] = [{ n: 'A', l: 600, a: 400, q: 2, e: '----' }], h = grupo({ pieces: dos, idx: [0], cods: ['A'] }), uno = lectorDe(h)()
    const s = lugaresEn(h, uno, { de: 0, j: 0, girar: false }, 1)[0], sep = poner(h, uno, { de: 0, j: 0, girar: false }, 1, s)
    if ('error' in sep) throw new Error(sep.error)
    expect(sep.plan.sheets).toHaveLength(2)
    const de = { de: 0, j: 0, girar: false }, jun = poner(h, sep.plan, de, 1, lugaresEn(h, sep.plan, de, 1)[0])
    expect(jun).toMatchObject({ si: 0, j: 1, plan: { sheets: [{}] } })
  })
  it('con veta no se gira y se dice; sin veta sale girada si solo así cabe', () => {
    const v = grupo({ opts: { veta: true } }), p = lectorDe(v)()
    expect(noGira(v, p, { de: 0, j: 0 })).toMatch(/veta/)
    expect(lugaresEn(v, p, { de: 0, j: 0, girar: true }, 0).every((l) => !l.girar)).toBe(true)
    const larga: BPiece[] = [{ n: 'A', l: 1200, a: 1220, q: 1, e: '----' }, { n: 'B', l: 1220, a: 1000, q: 1, e: '----' }], h = grupo({ pieces: larga, idx: [0, 1], cods: ['A', 'B'] })
    const sep: SheetPlan = { ...lectorDe(h)(), sheets: [{ placed: [{ i: 0, x: 0, y: 0, w: 1200, h: 1220, rot: false }], free: [], usedPct: 0 }, { placed: [{ i: 1, x: 0, y: 0, w: 1220, h: 1000, rot: false }], free: [], usedPct: 0 }] }
    // De 1220 × 1000 sin girar cabe en los 1238 que sobran; con 1300 de vecina solo cabe girada.
    larga[0].l = 1300; sep.sheets[0].placed[0].w = 1300
    expect(lugaresEn(h, sep, { de: 1, j: 0, girar: false }, 0)[0]).toMatchObject({ girar: true, w: 1000, h: 1220 })
  })
  it('el dedo agarra el lugar más cercano y los dibujados no se enciman', () => {
    const l = [{ x: 0, y: 0, w: 100, h: 100, girar: false }, { x: 10, y: 0, w: 100, h: 100, girar: false }, { x: 300, y: 0, w: 100, h: 100, girar: false }]
    expect(aLaVista(l)).toEqual([l[0], l[2]])
    expect(lugarTocado(l, 290, 50, 20)).toBe(l[2])
    expect(lugarTocado(l, 200, 50, 20)).toBeUndefined()
    const svg = conLugares('<svg role="img"><g data-i="0"></g></svg>', l, { parada: true, ancho: 1220, hoja: 'Hoja 1', unidad: 'mm', fmt: String })
    expect(svg).toContain('data-lugar="2"')
    expect(svg).toContain('role="group"')
    expect(svg).toContain('x="1125" y="5"')
  })
})
