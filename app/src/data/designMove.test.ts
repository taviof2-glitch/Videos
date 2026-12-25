// Mover cosas en el 3D: lo que se ofrece siempre se puede armar, nada se pierde y de ida y vuelta queda igual.
import { describe, expect, it } from 'vitest'
import { acomodoDe, calcBase, type BaseState } from './bases'
import { sellarBase } from './carpentry'
import { ESPACIO_MIN, findNode, leaf, split, type Box, type Design, type DNode, type Leaf, type Split } from './design'
import { cuantasPiezas, lugarEn, lugares, mueve, noCaben, noSeToma, razonNoCabe, tomasDe, type LugarMover, type Toma } from './designMove'
import { DEFAULT_CONFIG as cfg } from './quoter'
import { A_DISENO, toDesign } from './toDesign'
import { azar, de, libre, revisa } from './toDesign/revisa.testutil'

const armado = { fondo: 'embutido' as const }
const dis = (root: DNode, x: Partial<Design> = {}): Design => ({ root, zoclo: 0, fondo: true, v: 2, armado, ...x })
const cuenta = (s: BaseState) => { const L = acomodoDe(s, cfg); return { ...cuantasPiezas(s, L), libres: L.boxes.filter((b) => b.ref!.part === 'libre').length } }
const precio = (s: BaseState) => calcBase(sellarBase(s, 3), cfg).precio!
const hoja = (n: Leaf, id: string, x: Partial<Leaf> = {}): Leaf => ({ ...n, id, ...x })
const pieza = (node: string, part: 'cajon' | 'puerta' | 'repisa' | 'repisa_fija' | 'tubo' | 'libre' | 'lateral', i = 0, cuerpo?: string): Toma => ({ t: 'pieza', ref: { node, part, i, ...(cuerpo && { cuerpo }) } })
const en = (s: BaseState, t: Toma, fin: string): LugarMover => { const l = lugares(s, t, cfg).find((x) => x.id.endsWith(fin)); if (!l) throw new Error(`${fin}: ${JSON.stringify(noCaben(s, t, cfg))} ${lugares(s, t, cfg).map((x) => x.id)}`); return l }
/** Las cajas de lo que se tomó. */
const suyas = (s: BaseState, t: Toma): Box[] => acomodoDe(s, cfg).boxes.filter(({ ref }) => (t.t === 'pieza' ? ref!.node === t.ref.node && ref!.part === t.ref.part && ref!.cuerpo === t.ref.cuerpo && (t.ref.part === 'puerta' || t.ref.part === 'libre' || (ref!.i ?? 0) === (t.ref.i ?? 0)) : t.t === 'cuerpo' ? ref!.cuerpo === t.id : t.t === 'cajones' && ref!.part === 'cajon' && ref!.node === t.id && ref!.cuerpo === t.cuerpo))
/** Se ve igual: las mismas cajas en el mismo lugar (una repisa suelta es 1 mm más angosta por lado que una fija y, en lo que no es del catálogo, 2 cm menos honda). */
const igual = (a: BaseState, b: BaseState, T: number): boolean => {
  const pon = (s: BaseState) => acomodoDe(s, cfg).boxes.map((x) => ({ n: x.name.replace('Repisa fija', 'Repisa'), m: [x.x, x.y, x.z, x.w, x.h, x.d] })), q = pon(b)
  return pon(a).every((x) => { const i = q.findIndex((y) => y.n === x.n && y.m.every((v, k) => Math.abs(v - x.m[k]) <= (k === 5 && x.n === 'Repisa' ? 21 : T))); if (i >= 0) q.splice(i, 1); return i >= 0 }) && !q.length
}
/** Todo lo que se puede tomar de un mueble. */
const tomas = (s: BaseState): Toma[] => {
  const L = acomodoDe(s, cfg), out = new Map<string, Toma>()
  for (const x of [...L.boxes.flatMap((b) => tomasDe(s, { ref: b.ref! })), ...[...L.regions, ...L.adentro].flatMap((r) => tomasDe(s, r))]) out.set(JSON.stringify(x.t), x.t)
  return [...out.values()]
}
const suelta = (t: Toma) => t.t === 'cuerpo' || (t.t === 'pieza' && t.ref.part === 'libre')
/** Cada lugar que se ofrece se arma, no pierde nada, deja elegido lo mismo y tiene regreso. Regresa cuántos probó. */
function prueba(s: BaseState, que: string, toca: () => boolean = () => true): number {
  const antes = JSON.stringify(s), n0 = cuenta(s)
  let n = 0
  for (const t of tomas(s)) {
    const ls = lugares(s, t, cfg), no = noCaben(s, t, cfg)
    expect(new Set([...ls, ...no].map((l) => l.id)).size, `${que} ${JSON.stringify(t)}`).toBe(ls.length + no.length)
    if (!ls.length) expect(noSeToma(s, t, cfg), que).toBeTruthy()
    for (const l of ls) {
      if (!toca()) continue
      n++
      const di = `${que} ${JSON.stringify(t)} a ${l.id} (${l.label})`, m = mueve(s, t, l.id, cfg)
      expect(m.ok, di).toBe(true)
      expect(razonNoCabe(s, t, l.id, cfg), di).toBeUndefined()
      revisa(m.base, di)
      const n1 = cuenta(m.base)
      expect({ ...n1, repisas: 0 }, di).toEqual({ ...n0, repisas: 0 })
      expect(n1.repisas, di).toBeGreaterThanOrEqual(n0.repisas)
      if (t.t === 'parte' || t.t === 'cuerpo' || (t.t === 'pieza' && t.ref.part !== 'cajon')) expect(n1.repisas, di).toBe(n0.repisas)
      expect(!!l.label && l.caja.w > 0 && l.caja.h > 0 && l.caja.d > 0 && l.zonas.every((z) => z.w > 0 && z.h > 0), di).toBe(true)
      // Sigue elegido lo que se movió y está donde se dijo.
      const b = suyas(m.base, m.sel)
      expect(b.length, di).toBe(suyas(s, t).length)
      if (b.length) { expect(Math.min(...b.map((x) => x.x)), di).toBeCloseTo(l.caja.x, 3); expect(Math.min(...b.map((x) => x.y)), di).toBeCloseTo(l.caja.y, 3) }
      if (l.rango) for (const y of [l.rango[0], (l.rango[0] + l.rango[1]) / 2, l.rango[1]]) {
        const f = mueve(s, t, l.id, cfg, { y })
        // Solo una pieza suelta que esté ahí mismo lo puede estorbar.
        if (!f.ok && (s.design!.libres || s.design!.cuerpos)) { expect(f.avisos[0], di).toContain('se encima'); continue }
        expect(f.ok, `${di} y=${y} ${f.avisos}`).toBe(true)
        revisa(f.base, `${di} y=${y}`)
        expect(Math.abs(suyas(f.base, f.sel)[0].y - y), `${di} y=${y}`).toBeLessThan(11)
      }
      // De regreso: algún lugar deja el mueble como se veía. Si algo tuvo que cambiar de medida para caber, se avisó.
      // Un cajón que era él solo de más de 60 cm no se vuelve a hacer así: se queda del alto que ya tiene.
      if (l.avisos.length || (t.t === 'pieza' && t.ref.part === 'cajon' && suyas(s, t)[0].h > 600)) continue
      const yo = suyas(s, t), x = Math.min(...yo.map((q) => q.x)), y = Math.min(...yo.map((q) => q.y)), vuelve = lugares(m.base, m.sel, cfg)
      const quedan = function* () { yield* vuelve.map((v) => v.base); for (const v of vuelve) if (v.rango) yield mueve(m.base, m.sel, v.id, cfg, { y }).base; if (suelta(t)) yield mueve(m.base, m.sel, 'punto', cfg, { x, y }).base }
      let hay = false
      for (const q of quedan()) if (igual(s, q, suelta(t) ? 13 : t.t === 'pieza' && /repisa|tubo/.test(t.ref.part) ? 6 : 2)) { hay = true; break }
      expect(hay, `${di}: no regresa`).toBe(true)
    }
    for (const x of no) { expect(x.razon, `${que} ${x.id}`).toBeTruthy(); expect(mueve(s, t, x.id, cfg)).toMatchObject({ ok: false, base: s, avisos: [x.razon] }) }
  }
  expect(JSON.stringify(s), `${que}: no se toca el de antes`).toBe(antes)
  return n
}

/** Un mueble al azar que se puede armar. */
function alAzar(r: () => number): BaseState {
  const n = (a: number, c: number) => Math.round(a + r() * (c - a)), es = (p: number) => r() < p
  const suelto = (dentro: boolean): Leaf => {
    const q = r()
    if (q < 0.2) return leaf()
    if (q < 0.45) { const k = n(1, 4); return { ...leaf('repisas', k), ...(es(0.3) && { pos: [n(100, 300), ...Array<null>(k - 1).fill(null)] }), ...(es(0.1) && { vidrio: true as const }) } }
    if (q < 0.6) return es(0.5) ? leaf('tubo') : { ...leaf('tubo2'), ...(es(0.3) && { pos: [null, n(300, 700)] }) }
    if (q < 0.85) { const k = n(1, 4); return { ...leaf('cajones', k), ...(k > 1 && es(0.4) && { altos: [n(120, 260), ...Array<null>(k - 1).fill(null)] }), ...(dentro && { interno: true as const }) } }
    return dentro ? leaf() : puertas()
  }
  const puertas = (): Leaf => ({ ...leaf(es(0.3) ? 'puerta' : 'puertas'), ...(es(0.7) && { dentro: arbol(1, true) }) })
  const arbol = (hondo: number, dentro = false): DNode => {
    if (hondo <= 0 || es(0.25)) return suelto(dentro)
    const k = n(2, 3), dir = es(0.5) ? 'col' : 'row'
    return split(dir, Array.from({ length: k }, () => arbol(hondo - 1, dentro)), Array.from({ length: k }, (_, i) => (i && es(0.3) ? n(300, 600) : null)))
  }
  for (;;) {
    const vieja = es(0.15), root = es(0.1) ? { ...leaf('puertas'), corrediza: true as const, dentro: arbol(2, true) } : arbol(2)
    const d: Design = vieja ? { root, zoclo: n(0, 1) * 80, fondo: true } : dis(root, { zoclo: n(0, 1) * 80, ...(es(0.3) && { cubierta: { mat: es(0.5) ? 'tablero' : 'post', esp: 30, vuelo: { f: 20, i: 0, d: 0 } } }), ...(es(0.2) && { arriba: 'amarres' }), ...(es(0.15) && { sinBase: true }) })
    const s = libre(d, n(90, 260) * 10, n(120, 240) * 10, n(45, 60) * 10, es(0.2) ? { apoyo: 'madera', patas: 150 } : es(0.2) ? { esp: 18 } : {}), L = acomodoDe(s, cfg)
    if (L.ok && !L.faltas.length && [...L.regions, ...L.adentro].every((q) => Math.min(q.w, q.h) >= (/tubo/.test(q.fill) ? 200 : ESPACIO_MIN))) return s
  }
}

/** Cajones en la columna 1, abierto en la 2, repisas y tubo en la 3 y puertas en la 4. */
const closet = () => libre(dis(split('col', [hoja(leaf('cajones', 3), 'A'), hoja(leaf(), 'B'), split('row', [hoja(leaf('repisas', 3), 'C'), hoja(leaf('tubo'), 'D')], [700, null]), hoja(leaf('puertas'), 'E')])), 2400, 2000, 550)
const nodo = (s: BaseState, id: string) => findNode(s.design!.root, id)

describe('mover un cajón', () => {
  it('sale de su grupo, los otros se reparten y entra abajo o arriba del espacio abierto con su alto', () => {
    const s = closet(), t = pieza('A', 'cajon', 1), alto = suyas(s, t)[0].h, l = en(s, t, 'B|0'), a = suyas(l.base, l.sel)[0]
    expect(l).toMatchObject({ label: 'Abajo · columna 2', avisos: [] })
    expect(nodo(l.base, 'A')).toMatchObject({ fill: 'cajones', n: 2 })
    expect(a.h).toBeCloseTo(alto, 0)
    expect(a.y).toBeLessThan(5)
    expect(suyas(en(s, t, 'B|1').base, en(s, t, 'B|1').sel)[0].y).toBeGreaterThan(1300)
    // El siguiente se pone encima del primero, en el mismo hueco: crece y no lleva otra tabla en medio.
    const t2 = pieza('A', 'cajon', 0), tapa = lugarEn(lugares(l.base, t2, cfg), { x: a.x + a.w / 2, y: a.y + a.h + 80 })!, dos = suyas(tapa.base, { t: 'cajones', id: (tapa.sel as { ref: { node: string } }).ref.node })
    expect(dos).toHaveLength(2)
    expect(cuantasPiezas(tapa.base)).toMatchObject({ cajones: 3, repisas: cuantasPiezas(s).repisas })
    expect(Math.min(...dos.map((b) => b.h))).toBeGreaterThan(alto - 2)
    revisa(tapa.base)
  })
  it('si era el único, su espacio queda abierto; de regreso queda igual, con todo y su alto fijo', () => {
    const s = libre(dis(split('col', [hoja(leaf('cajones', 1), 'A'), split('row', [hoja(leaf(), 'B'), hoja(leaf('cajones', 3), 'C', { altos: [150, null, null] })], [null, 700])])), 1200, 1300, 500)
    const m = en(s, pieza('A', 'cajon'), 'C|1')
    expect(nodo(m.base, 'A')).toMatchObject({ fill: 'abierto' })
    expect(nodo(m.base, 'C')).toMatchObject({ n: 4, altos: [150, null, null, null] })
    const f = en(s, pieza('C', 'cajon', 0), 'B|0')
    expect(suyas(f.base, f.sel)[0].h).toBeCloseTo(150, 0)
    expect(en(f.base, f.sel, 'C|0').base.design!.root).toEqual(s.design!.root)
  })
  it('se acomoda dentro de su propio grupo', () => {
    const s = libre(dis(hoja(leaf('cajones', 3), 'A', { altos: [150, null, null] })), 600, 900, 500), l = en(s, pieza('A', 'cajon', 0), 'A|2')
    expect(l).toMatchObject({ label: 'Cajón 3 de 3', sel: { ref: { node: 'A', i: 2 } } })
    expect(nodo(l.base, 'A')).toMatchObject({ n: 3, altos: [null, null, 150] })
    expect(razonNoCabe(s, pieza('A', 'cajon', 0), '|A|0', cfg)).toContain('igual')
  })
  it('entra entre repisas y atrás de las puertas, y lo demás no pierde nada', () => {
    const s = closet(), chico = libre({ ...s.design!, root: { ...(s.design!.root as Split), parts: [hoja(leaf('cajones', 9), 'A'), ...(s.design!.root as Split).parts.slice(1)] } }, 2400, 2000, 550)
    const l = en(chico, pieza('A', 'cajon', 0), 'C|2'), p = en(chico, pieza('A', 'cajon', 0), 'E~|0')
    expect(l.label).toBe('Entre repisas · columna 3')
    expect(cuantasPiezas(l.base)).toEqual(cuantasPiezas(chico))
    expect(p).toMatchObject({ adentro: true, label: 'Abajo · columna 4 · atrás de la puerta' })
    const b = suyas(p.base, p.sel)[0]
    expect(b.z + b.d).toBeLessThanOrEqual(550)
    // Al sacarlo de ahí su frente vuelve a tapar los cantos.
    const q = en(p.base, p.sel, 'B|0')
    expect(suyas(q.base, q.sel)[0].z).toBe(550)
    expect(nodo(q.base, 'E')).not.toHaveProperty('dentro')
  })
  it('todos juntos: a otro espacio, o por los de otro grupo', () => {
    const s = libre(dis(split('col', [hoja(leaf('cajones', 3), 'A'), hoja(leaf(), 'B'), hoja(leaf('cajones', 2), 'C')], [500, null, null])), 1800, 700, 500), t: Toma = { t: 'cajones', id: 'A' }
    expect(suyas(en(s, t, 'B|todo').base, { t: 'cajones', id: 'B' })).toHaveLength(3)
    expect(nodo(en(s, t, 'B|todo').base, 'A')).toMatchObject({ fill: 'abierto' })
    expect((en(s, t, 'C|todo').base.design!.root as Split).parts.map((p) => (p as Leaf).n)).toEqual([2, 0, 3])
  })
  it('dice por qué no cabe', () => {
    const s = libre(dis(split('col', [hoja(leaf('cajones', 1), 'A'), hoja(leaf(), 'B'), hoja(leaf('tubo'), 'C')], [null, 70, null])), 1000, 330, 400), t = pieza('A', 'cajon')
    expect(razonNoCabe(s, t, '|B|todo', cfg)).toMatch(/no cabe su caja/)
    expect(razonNoCabe(s, t, '|C|0', cfg)).toMatch(/no queda lugar para colgar|no cabe/)
    expect(mueve(s, t, '|C|0', cfg)).toMatchObject({ ok: false, base: s })
    expect(noSeToma(s, pieza('', 'lateral'), cfg)).toBeTruthy()
    expect(noSeToma(s, t, cfg)).toBeTruthy()
  })
})

describe('mover puertas, repisas, tubos y espacios', () => {
  it('las puertas tapan otro espacio y lo de atrás se queda; con otras puertas se cambian', () => {
    const s = libre(dis(split('col', [hoja(leaf('puertas'), 'A', { dentro: leaf('repisas', 2) }), split('row', [hoja(leaf('cajones', 2), 'B'), hoja(leaf('tubo'), 'C')]), hoja(leaf('puerta'), 'E')])), 1800, 1800, 500), t = pieza('A', 'puerta')
    const l = en(s, t, 'B|puertas'), n = nodo(l.base, 'B') as Leaf
    expect(n).toMatchObject({ fill: 'puertas', dentro: { fill: 'cajones', n: 2, interno: true } })
    expect(nodo(l.base, 'A')).toMatchObject({ fill: 'repisas', n: 2 })
    const g = lugares(s, t, cfg).find((x) => x.label.startsWith('Tapar todo el grupo · columna 2'))!
    expect(revisa(g.base).cajones).toBe(2)
    const c = en(s, t, 'E|puertas')
    expect([nodo(c.base, 'A'), nodo(c.base, 'E')]).toMatchObject([{ fill: 'puerta', dentro: { fill: 'repisas' } }, { fill: 'puertas' }])
    // Entre el espacio y el grupo, el dedo da el que más se parece a la puerta.
    const r = suyas(s, t), z = g.zonas[0]
    expect(lugarEn(lugares(s, t, cfg), { x: z.x + 50, y: z.y + 50 }, { mide: { w: 2 * r[0].w, h: r[0].h } })!.id).toBe(g.id)
  })
  it('la repisa va a otro espacio y queda a la altura donde se suelta', () => {
    const s = closet(), t = pieza('C', 'repisa', 1), l = en(s, t, 'B|0'), y = l.rango![0] + 700
    expect(nodo(l.base, 'C')).toMatchObject({ n: 2 })
    const m = mueve(s, t, l.id, cfg, { y })
    expect(nodo(m.base, 'B')).toMatchObject({ fill: 'repisas', n: 1, pos: [700] })
    expect(suyas(m.base, m.sel)[0].y).toBeCloseTo(y, 1)
    // En su propio espacio cambia de altura.
    const p = en(s, t, 'C|0'), q = mueve(s, t, p.id, cfg, { y: p.rango![0] + 50 })
    expect(nodo(q.base, 'C')).toMatchObject({ n: 3, pos: [50, null, null] })
    // Arriba de un tubo es la tabla que divide, y de ahí también se puede tomar.
    const a = en(s, t, 'D|1')
    expect(a.sel).toMatchObject({ ref: { part: 'repisa_fija' } })
    expect(nodo(en(a.base, a.sel, 'C|1').base, 'D')).toMatchObject({ fill: 'tubo' })
  })
  it('el tubo va a lo abierto, con otro tubo o entre dos repisas', () => {
    const s = libre(dis(split('col', [hoja(leaf('tubo'), 'A'), hoja(leaf(), 'B'), hoja(leaf('tubo'), 'C'), hoja(leaf('repisas', 3), 'D')])), 2400, 2200, 550), t = pieza('A', 'tubo')
    expect(nodo(en(s, t, 'B|0').base, 'B')).toMatchObject({ fill: 'tubo' })
    expect(nodo(en(s, t, 'C|0').base, 'C')).toMatchObject({ fill: 'tubo2' })
    const m = en(s, t, 'D|1')
    expect(cuantasPiezas(m.base)).toEqual(cuantasPiezas(s))
    expect(nodo(en(m.base, m.sel, 'A|0').base, 'D')).toEqual(nodo(s, 'D'))
  })
  it('cambiar espacios parejos y columnas no cambia el precio', () => {
    const s = libre(dis(split('col', [hoja(leaf('cajones', 3), 'A'), hoja(leaf('repisas', 3), 'B'), hoja(leaf('tubo'), 'C')], [500, null, 500])), 1545, 1800, 500), p = precio(s)
    const x = en(s, { t: 'espacio', id: 'A' }, 'C|todo'), c = en(s, { t: 'parte', id: 'A' }, '|1')
    expect((x.base.design!.root as Split).parts.map((n) => n.id)).toEqual(['C', 'B', 'A'])
    expect(precio(x.base)).toBeCloseTo(p, 4)
    expect(c.base.design!.root).toMatchObject({ parts: [{ id: 'B' }, { id: 'A' }, { id: 'C' }], sizes: [null, 500, 500] })
    const area = (b: BaseState) => acomodoDe(b, cfg).pieces.filter((q) => !q.mdf).reduce((a, q) => a + q.l * q.a * q.q, 0)
    expect(Math.abs(area(c.base) / area(s) - 1)).toBeLessThan(0.02)
    expect(en(c.base, c.sel, '|0').base.design!.root).toEqual(s.design!.root)
  })
  it('entre las cajas de un mismo mueble, y las piezas sueltas hasta topar', () => {
    const caja = (id: string, x: number, root: DNode) => ({ id, n: id, x, y: 0, z: 0, w: 400, h: 600, d: 450, design: dis(root) })
    const s = libre({ root: leaf(), zoclo: 0, fondo: false, v: 2, sinCaja: true, para: { W: 1400, H: 600, D: 450 }, cuerpos: [caja('Buró 1', 0, hoja(leaf('cajones', 3), 'A')), caja('Buró 2', 1000, hoja(leaf('repisas', 1), 'B'))], libres: [{ id: 'T', n: 'Tabla', mat: 'tablero', eje: 'y', x: 400, y: 300, z: 0, w: 600, h: 15, d: 400 }] }, 1400, 600, 450)
    const l = en(s, pieza('A', 'cajon', 2, 'Buró 1'), 'Buró 2|B|0')
    expect(l.sel).toMatchObject({ ref: { cuerpo: 'Buró 2' } })
    expect(l.label).toContain('Buró 2')
    revisa(l.base)
    const t = pieza('T', 'libre'), m = mueve(s, t, 'punto', cfg, { x: 405, y: 452 })
    expect(m.base.design!.libres![0]).toMatchObject({ x: 400, y: 450 })
    expect(mueve(s, t, 'punto', cfg, { x: 100, y: 452 })).toMatchObject({ ok: false, base: s })
    expect(prueba(s, 'burós')).toBeGreaterThan(12)
  })
})

describe('lo que siempre se cumple', () => {
  it('cada lugar que se ofrece se arma, no pierde nada y tiene regreso: muebles al azar', () => {
    const r = azar(5)
    let n = prueba(closet(), 'closet')
    for (let i = 0; i < 60; i++) { const s = alAzar(r); n += prueba(s, `azar ${i} ${JSON.stringify(s.design!.root)}`, () => r() < 0.5) }
    expect(n).toBeGreaterThan(1500)
  }, 120000)
  it('lo mismo con todos los del catálogo pasados al 3D', () => {
    const r = azar(11)
    let n = 0
    for (const k of A_DISENO) { const x = toDesign(de(k), cfg); if (!('no' in x)) n += prueba(x.base, k, () => r() < 0.3) }
    expect(n).toBeGreaterThan(600)
  }, 120000)
  it('muchos cambios seguidos', () => {
    const r = azar(23)
    for (let i = 0; i < 25; i++) {
      let s = alAzar(r)
      const n = cuantasPiezas(s)
      for (let j = 0; j < 12; j++) {
        const ts = tomas(s), t = ts[Math.floor(r() * ts.length)], ls = t ? lugares(s, t, cfg) : [], l = ls[Math.floor(r() * ls.length)]
        if (!l) continue
        s = mueve(s, t, l.id, cfg, l.rango && r() < 0.5 ? { y: l.rango[0] + r() * (l.rango[1] - l.rango[0]) } : undefined).base
        revisa(s, `${i}.${j} ${l.id}`)
        expect({ ...cuantasPiezas(s), repisas: 0 }).toEqual({ ...n, repisas: 0 })
        expect(cuantasPiezas(s).repisas).toBeGreaterThanOrEqual(n.repisas)
      }
    }
  }, 120000)
})
