// Agregar algo nuevo en el 3D: cada cosa del catálogo encuentra dónde ir, cabe de verdad, no estorba y se puede mover, repetir y quitar.
import { describe, expect, it } from 'vitest'
import { accDe, busca, CATALOGO, JALADERAS, type AccItem } from './accesorios'
import { acomodoDe, calcBase, type BaseState } from './bases'
import { sellarBase } from './carpentry'
import { accsTodos, DESIGN_PRESETS, findNode, leaf, split, type Design, type DNode, type Leaf, type Split } from './design'
import { cambiaCampo, camposMueble, desdeCero, otroAcc, piezaDe, ponAlMueble, ponSuelta, quitaAcc } from './designEdit'
import { cajasDe, cuantasPiezas, lugarEn, lugares, movidos, mueve, noCaben, noSeToma, tomasDe, type LugarMover, type Toma } from './designMove'
import { DEFAULT_CONFIG as cfg } from './quoter'
import { A_DISENO, toDesign } from './toDesign'
import { azar, de, libre, revisa, revisaCampos } from './toDesign/revisa.testutil'

const dis = (root: DNode, x: Partial<Design> = {}): Design => ({ root, zoclo: 0, fondo: true, v: 2, ...x })
const caja = (w: number, h: number, d: number, root: DNode = leaf(), x: Partial<Design> = {}) => libre(dis(root, x), w, h, d)
const nuevo = (que: string): Toma => ({ t: 'nuevo', que })
const precio = (s: BaseState) => calcBase(sellarBase(s, 3), cfg).precio!
const accs = CATALOGO.filter((c): c is AccItem => c.tipo === 'acc'), deLugar = CATALOGO.filter((c) => c.tipo === 'lugar')
const con = (que: string, fill: Partial<Leaf> = {}): Leaf => ({ ...leaf(), ...fill, id: que })
/** Una caja donde cabe ese accesorio. */
const paraEl = (it: AccItem, x: Partial<Design> = {}): BaseState => {
  const m = (v: AccItem['w']) => (typeof v === 'number' ? v : v.min), w = Math.max(m(it.w) + 180, 500), h = Math.max(m(it.h) + 200, 800), d = Math.max(m(it.d) + 60, 550)
  return it.va === 'cajon' ? caja(w, 600, d, con('c', { fill: 'cajones', n: 3 }), x) : it.va === 'frente' ? caja(w, h, d, con('p', { fill: 'puerta' }), x) : it.va === 'cubierta' ? caja(900, 900, 600, leaf(), { ...x, cubierta: { mat: 'piedra', esp: 20, vuelo: { f: 20, i: 0, d: 0 } } }) : caja(w, h, d, leaf(), x)
}
const ids = (s: BaseState) => accsTodos(s.design!).map((a) => a.id).sort()

describe('poner algo nuevo', () => {
  it.each(accs.map((a) => [a.id, a] as const))('%s: se ofrece, cabe, se mueve, se repite y se quita', (id, it2) => {
    for (const x of [{}, { armado: { fondo: 'embutido' as const } }, { zoclo: 80 }]) {
      const s = paraEl(it2, x), ls = lugares(s, nuevo(id), cfg)
      expect(ls.length, `${JSON.stringify(noCaben(s, nuevo(id), cfg))} ${noSeToma(s, nuevo(id), cfg)}`).toBeGreaterThan(0)
      for (const l of ls) {
        const L = revisa(l.base, `${id} ${l.id}`), suyo = l.sel.t === 'pieza' ? l.sel.ref : undefined
        expect(suyo?.part).toBe('accesorio')
        expect(cajasDe(l.base, l.sel, L).length).toBeGreaterThan(0)
        expect(ids(l.base)).toHaveLength(1)
        if (it2.compra || it2.hrs) expect(precio(l.base), id).toBeGreaterThan(precio(s))
        const q = quitaAcc(l.base, suyo!, cfg)
        expect(q).toMatchObject({ ok: true, avisos: [] })
        if (it2.va !== 'llena' && !it2.abajo) expect(precio(q.base), id).toBe(precio(s))
        for (const m of lugares(l.base, l.sel, cfg)) { revisa(m.base, `${id} otra vez ${m.id}`); expect(ids(m.base)).toEqual(ids(l.base)) }
        expect(tomasDe(l.base, { ref: suyo! })[0]).toMatchObject({ label: 'Este accesorio' })
        const o = otroAcc(l.base, suyo!, cfg)
        if (o?.ok) { revisa(o.base, `${id} otro`); expect(ids(o.base)).toHaveLength(2) }
        if (l.rango) for (const v of l.rango) { const p = mueve(s, nuevo(id), l.id, cfg, { [l.eje ?? 'y']: v }); expect(p.ok, `${id} ${l.id} ${v} ${p.avisos}`).toBe(true); revisa(p.base, `${id} a ${v}`) }
      }
    }
  })
  it('en una caja de 20 × 20 × 20 cm dice por qué no', () => {
    for (const a of accs) {
      const s = caja(200, 200, 200, a.va === 'cajon' ? leaf('cajones', 1) : a.va === 'frente' ? leaf('puerta') : leaf())
      if (!lugares(s, nuevo(a.id), cfg).length) expect(noSeToma(s, nuevo(a.id), cfg), a.id).toMatch(/necesita|No hay|cubierta|no cabe|mide|agrega|no entra/i)
    }
    expect(noSeToma(caja(200, 200, 200), nuevo('bote'), cfg)).toMatch(/Bote de basura: necesita/)
  })
  it('cada lugar del catálogo cabe en una caja vacía de 100 × 100 × 50 y deja las piezas que dice', () => {
    const espera: Record<string, Partial<ReturnType<typeof cuantasPiezas>>> = { pared_v: {}, pared_h: { repisas: 1 }, repisa: { repisas: 1 }, repisa_vidrio: { repisas: 1 }, cajon: { cajones: 1 }, cajones: { cajones: 3 }, puerta: { puertas: 1 }, puertas: { puertas: 2 }, corredizas: { puertas: 2 }, abatible: { puertas: 1 }, puerta_vidrio: { puertas: 1 }, tubo: { tubos: 1 }, tubo2: { tubos: 2 } }
    for (const { id } of deLugar) {
      const s = id === 'tubo2' ? caja(1000, 2200, 500) : caja(1000, 1000, 500), ls = lugares(s, nuevo(id), cfg)
      expect(ls.length, id).toBeGreaterThan(0)
      for (const l of ls) { revisa(l.base, l.id); expect(cuantasPiezas(l.base), `${id} ${l.id}`).toEqual({ cajones: 0, puertas: 0, tubos: 0, repisas: 0, ...espera[id] }); expect(precio(l.base), id).toBeGreaterThanOrEqual(precio(s)) }
    }
    expect(noSeToma(caja(1000, 1000, 500), nuevo('tubo2'), cfg)).toMatch(/1\.80 m/)
  })
  it('la pared queda donde está el dedo, cerrada a 1 cm, y lo que había se queda del lado grande con su nombre', () => {
    const s = caja(1000, 1000, 500, con('a', { fill: 'repisas', n: 2 })), l = lugares(s, nuevo('pared_v'), cfg)[0]
    expect(l).toMatchObject({ id: '|a|pared', eje: 'x' })
    const r = mueve(s, nuevo('pared_v'), l.id, cfg, { x: 333 }), L = revisa(r.base), pared = L.boxes.find((b) => b.ref?.part === 'division')!, root = r.base.design!.root as Split
    expect(pared.x).toBe(330)
    expect(root.parts.map((p) => (p as Leaf).fill)).toEqual(['abierto', 'repisas'])
    expect(root.parts[1].id).toBe('a')
    expect((mueve(s, nuevo('pared_v'), l.id, cfg, { x: 700 }).base.design!.root as Split).parts.map((p) => (p as Leaf).fill)).toEqual(['repisas', 'abierto'])
    // Acostada: las de abajo se quedan abajo y las de arriba, arriba.
    const h = mueve(s, nuevo('pared_h'), '|a|pared', cfg, { y: 500 })
    expect(h.ok).toBe(true)
    expect((h.base.design!.root as Split).parts.map((p) => (p as Leaf).n)).toEqual([1, 1])
    revisa(h.base)
    expect(noCaben(caja(600, 700, 500, con('c', { fill: 'cajones', n: 3 })), nuevo('pared_h'), cfg)[0].razon).toBe('Ahí van cajones: pon la pared en otro espacio.')
    expect(noCaben(caja(150, 700, 500), nuevo('pared_v'), cfg)[0].razon).toBe('En 12 cm no caben dos espacios.')
  })
  it('una pared acostada deja cada accesorio de su lado', () => {
    let s = caja(600, 1200, 550)
    s = lugares(s, nuevo('bote'), cfg)[0].base
    s = lugares(s, nuevo('luz'), cfg)[0].base
    const r = lugares(s, nuevo('pared_h'), cfg)[0], root = r.base.design!.root as Split
    revisa(r.base)
    expect(root.parts.map((p) => (p as Leaf).acc?.[0].k)).toEqual(['luz', 'bote'])
  })
  it('el cajón se lleva su cubiertero y su jaladera; la puerta, su espejo', () => {
    const s = caja(1200, 700, 550, split('col', [{ ...con('a', { fill: 'cajones', n: 3 }), jalas: [null, { k: 'concha' }, null], acc: [{ id: 'x', k: 'cubiertero', i: 1 }] }, con('b', { fill: 'cajones', n: 2 })]))
    const t: Toma = { t: 'pieza', ref: { node: 'a', part: 'cajon', i: 1 } }, l = lugares(s, t, cfg).find((q) => q.id === '|b|0')!, n = (id: string) => findNode(l.base.design!.root, id) as Leaf
    expect(n('b')).toMatchObject({ n: 3, jalas: [{ k: 'concha' }, null, null], acc: [{ id: 'x', k: 'cubiertero' }] })
    expect(n('a').jalas).toBeUndefined(); expect(n('a').acc).toBeUndefined()
    expect(movidos(s, l.base, cfg)).toContain('Cubiertero: pasó de la columna 1 a la columna 2')
    revisa(l.base)
    const p = caja(1400, 1800, 550, split('col', [{ ...con('a', { fill: 'puertas' }), jalas: [null, { k: 'arco' }], acc: [{ id: 'e', k: 'espejo', i: 1 }] }, con('b')]))
    const una = lugares(p, { t: 'pieza', ref: { node: 'a', part: 'puerta', i: 1 }, sola: true }, cfg).find((q) => q.id.startsWith('|b|'))!
    expect(findNode(una.base.design!.root, 'b')).toMatchObject({ fill: 'puerta', jalas: [{ k: 'arco' }], acc: [{ id: 'e', k: 'espejo' }] })
    expect((findNode(una.base.design!.root, 'a') as Leaf).acc).toBeUndefined()
  })
})

describe('un mueble desde cero', () => {
  const cero = (ancho: number, total: number, fondo: number) => desdeCero(libre(dis(leaf()), 900, 900, 500), { ancho, total, fondo })
  /** Pone algo en el lugar que está bajo el dedo (mm). */
  const pon = (s: BaseState, que: string, x: number, y: number): BaseState => {
    const t = nuevo(que), ls = lugares(s, t, cfg), l = lugarEn<LugarMover>(ls, { x, y }) ?? lugarEn<LugarMover>(ls, { x, y }, { abierto: true })
    if (!l) throw new Error(`${que}: ${noSeToma(s, t, cfg)} ${JSON.stringify(noCaben(s, t, cfg).map((n) => n.razon))}`)
    const p = l.rango && /^pared/.test(que) ? mueve(s, t, l.id, cfg, { [l.eje ?? 'y']: que === 'pared_v' ? x : y }) : l
    expect('ok' in p ? p.ok : true, que).toBe(true)
    revisa(p.base, que)
    expect(precio(p.base), que).toBeGreaterThanOrEqual(precio(s))
    return p.base
  }
  it('un clóset completo', () => {
    let s = cero(2400, 2300, 580)
    s = ponAlMueble(s, 'maletero', cfg).base
    s = pon(s, 'pared_v', 800, 800); s = pon(s, 'pared_v', 1600, 800)
    s = pon(s, 'tubo', 400, 1700); s = pon(s, 'cajones', 1200, 100); s = pon(s, 'zapatera', 2000, 200); s = pon(s, 'pantalonero', 1200, 1700); s = pon(s, 'luz', 400, 1700); s = pon(s, 'corredizas', 1200, 1000)
    const L = revisa(s)
    expect(cuantasPiezas(s, L)).toMatchObject({ cajones: 3, tubos: 1, puertas: 2 })
    expect(accsTodos(s.design!).map((a) => a.k).sort()).toEqual(['luz', 'pantalonero', 'zapatera'])
  })
  it('un mueble bajo de cocina', () => {
    let s = cero(1800, 900, 600)
    s = ponAlMueble(s, 'zoclo', cfg).base; s = ponAlMueble(s, 'cubierta', cfg).base
    s = pon(s, 'pared_v', 600, 400); s = pon(s, 'pared_v', 1200, 400)
    s = pon(s, 'bote', 300, 200); s = pon(s, 'cajones', 900, 400); s = pon(s, 'cubiertero', 900, 700); s = pon(s, 'parrilla', 900, 890)
    s = pon(s, 'puerta', 300, 400); s = pon(s, 'especiero_puerta', 300, 400)
    expect(accsTodos(s.design!).map((a) => a.k).sort()).toEqual(['bote', 'cubiertero', 'especiero_puerta', 'parrilla'])
  })
  it('un mueble de baño y un escritorio', () => {
    let b = cero(900, 800, 550)
    b = libre({ ...b.design!, cubierta: { mat: 'piedra', esp: 20, vuelo: { f: 0, i: 0, d: 0 } } }, 900, 800, 550)
    b = pon(b, 'tarja', 450, 790)
    expect(b.design!.arriba).toBe('amarres')
    b = pon(b, 'puertas', 450, 400); b = pon(b, 'reten', 200, 400)
    let e = cero(1400, 750, 600)
    e = pon(e, 'pared_v', 900, 300); e = pon(e, 'cajones', 1150, 300); e = pon(e, 'pasacables', 450, 600); e = pon(e, 'cerradura', 1150, 650)
    expect(accsTodos(e.design!)).toHaveLength(2)
  })
})

describe('lo que salió en la revisión', () => {
  const V = { f: 20, i: 0, d: 0 }, pared = (s: BaseState, x: number) => { const t = nuevo('pared_v'), l = lugares(s, t, cfg).find((q) => q.zonas.some((z) => x > z.x && x < z.x + z.w && 500 > z.y && 500 < z.y + z.h))!; return mueve(s, t, l.id, cfg, { x }) }
  const tres = (maletero = true) => { let s = desdeCero(libre(dis(leaf()), 900, 900, 500), { ancho: 2400, total: 2400, fondo: 600 }); if (maletero) s = ponAlMueble(s, 'maletero', cfg).base; return pared(pared(s, 800).base, 1600) }
  it('la segunda pared entra al mismo grupo: cada columna se mide sola, nada más se mueve y se reparten iguales', () => {
    const una = pared(ponAlMueble(desdeCero(libre(dis(leaf()), 900, 900, 500), { ancho: 2400, total: 2400, fondo: 600 }), 'maletero', cfg).base, 800), r = tres(), s = r.base, L = revisa(s), col = (s.design!.root as Split).parts[1] as Split
    expect(col).toMatchObject({ dir: 'col', sizes: [785, 785, null] })
    expect(col.parts.every((p) => p.kind === 'leaf')).toBe(true)
    const xs = (q: BaseState) => acomodoDe(q, cfg).boxes.filter((b) => b.ref?.part === 'division').map((b) => b.x)
    expect(xs(una.base)).toEqual([800]); expect(xs(s)).toEqual([800, 1600])
    expect(r.sel).toEqual({ t: 'pieza', ref: { node: col.id, part: 'division', i: 1 } })
    // Lo que dice su hoja es lo que se ve.
    const c0 = piezaDe(s, { node: col.id, part: 'division', i: 0 }, cfg)!.campos
    expect(c0.map((c) => [c.label, c.valor])).toEqual([['Ancho a la izquierda', 785], ['Ancho a la derecha', 785]])
    // «Se reparte» en las dos deja tres columnas iguales.
    let q = cambiaCampo(s, c0[0], null, cfg).base
    q = cambiaCampo(q, piezaDe(q, { node: col.id, part: 'division', i: 0 }, cfg)!.campos[1], null, cfg).base
    const sz = acomodoDe(q, cfg).splits[col.id]
    expect(Math.max(...sz) - Math.min(...sz)).toBeLessThan(0.2)
    expect(L.regions.filter((g) => g.y < 100)).toHaveLength(3)
  })
  it('una pared entre dos que ya estaban no mueve a las demás, y las acostadas igual', () => {
    const s = tres(false).base, r = pared(s, 400), xs = acomodoDe(r.base, cfg).boxes.filter((b) => b.ref?.part === 'division').map((b) => b.x)
    expect(xs).toEqual([400, 800, 1600]); revisa(r.base)
    const h = (b: BaseState, y: number) => { const t = nuevo('pared_h'), l = lugarEn<LugarMover>(lugares(b, t, cfg), { x: 500, y })!; return mueve(b, t, l.id, cfg, { y }).base }
    const a = h(h(h(caja(900, 2000, 500), 700), 1300), 300), ys = acomodoDe(a, cfg).boxes.filter((b) => b.ref?.part === 'repisa_fija').map((b) => b.y)
    revisa(a)
    expect([...ys].sort((p, q) => p - q)).toEqual([300, 700, 1300]); expect((a.design!.root as Split).parts.every((p) => p.kind === 'leaf')).toBe(true)
  })
  it('con maletero, cada lugar dice su columna', () => {
    const l = lugares(tres().base, nuevo('puerta'), cfg).map((x) => x.label)
    for (const c of [1, 2, 3]) expect(l).toContain(`Tapar este espacio · columna ${c}`)
    expect(new Set(l).size).toBe(l.length)
  })
  it('una puerta tocada a la mitad de cualquier columna tapa solo ese espacio; tapar todo se escoge aparte', () => {
    const s = tres().base
    for (const que of ['puerta', 'puertas', 'corredizas', 'puerta_vidrio']) {
      const ls = lugares(s, nuevo(que), cfg)
      for (const x of [400, 1200, 2000]) { const l = lugarEn<LugarMover>(ls, { x, y: 1000 })!; revisa(l.base, que); expect(l.caja.w, `${que} ${x}`).toBeLessThan(830); expect(Math.abs(l.caja.x + l.caja.w / 2 - x), que).toBeLessThan(20) }
      expect(ls.filter((l) => !l.zonas.length).every((l) => /^Tapar todo/.test(l.label))).toBe(true)
    }
    expect(lugares(s, nuevo('corredizas'), cfg).map((l) => l.label)).toEqual(expect.arrayContaining(['Tapar todo el mueble', 'Tapar todo abajo del maletero']))
    // Una hoja de 2.40 m no sale de un tablero: no se ofrece y dice por qué.
    expect(lugares(s, nuevo('puerta'), cfg).some((l) => /todo/.test(l.label))).toBe(false)
    expect(noCaben(s, nuevo('puerta'), cfg).find((n) => n.label === 'Tapar todo el mueble')?.razon).toMatch(/239\.7 cm × 239\.7 cm: no sale de una hoja/)
    // En uno más angosto sí, y avisa que es ancha.
    const g = lugares(caja(900, 900, 500, split('col', [leaf(), leaf()])), nuevo('puerta'), cfg).find((l) => !l.zonas.length)!
    expect(g.label).toBe('Tapar todo el mueble'); expect(g.avisos.join()).toMatch(/89\.7 cm de ancho: es muy ancha/)
  })
  it('la parrilla pide techo de amarres, 12 cm libres abajo y 55 cm de fondo', () => {
    const piedra = { cubierta: { mat: 'piedra' as const, esp: 20, vuelo: V } }, base = (root: DNode, d = 600, w = 700) => caja(w, 900, d, root, piedra), con3 = base(con('c', { fill: 'cajones', n: 3 }))
    expect(lugares(con3, nuevo('parrilla'), cfg)).toEqual([])
    expect(noSeToma(con3, nuevo('parrilla'), cfg)).toBe('Abajo de la parrilla no van cajones: recórrela o quítalos.')
    expect(noSeToma(base(leaf(), 500), nuevo('parrilla'), cfg)).toBe('Parrilla: necesita un mueble de 55 cm de fondo y este mide 50 cm.')
    const l = lugares(base(leaf()), nuevo('parrilla'), cfg)[0], L = revisa(l.base)
    expect(l.base.design!.arriba).toBe('amarres'); expect(l.avisos[0]).toMatch(/dos amarres para que quepa la parrilla/)
    expect(L.boxes.some((b) => b.ref?.part === 'techo')).toBe(false)
    // Una repisa muy arriba le estorba; más abajo, no.
    const rep = (y: number) => lugares(base(con('r', { fill: 'repisas', n: 1, pos: [y] })), nuevo('parrilla'), cfg).length
    expect(rep(780)).toBe(0); expect(rep(600)).toBe(1)
    expect(noSeToma(base(con('r', { fill: 'repisas', n: 1, pos: [780] })), nuevo('parrilla'), cfg)).toMatch(/necesita 12 cm libres debajo de la cubierta y ahí está la repisa 1/)
    // Con cajones de un lado se va al otro.
    const dos = lugares(base(split('col', [con('c', { fill: 'cajones', n: 3 }), leaf()]), 600, 1300), nuevo('parrilla'), cfg)[0]
    expect(dos.caja.x).toBeGreaterThan(600); revisa(dos.base)
  })
  it('la tarja pide 53 cm de fondo', () => {
    const piedra = { cubierta: { mat: 'piedra' as const, esp: 20, vuelo: V } }
    expect(noSeToma(caja(900, 900, 480, leaf(), piedra), nuevo('tarja'), cfg)).toMatch(/necesita un mueble de 53 cm de fondo y este mide 48 cm/)
    expect(lugares(caja(900, 900, 530, leaf(), piedra), nuevo('tarja'), cfg)).toHaveLength(1)
  })
  it('una tabla suelta nunca queda escondida entre los cajones', () => {
    const lleno = caja(1000, 750, 600, con('c', { fill: 'cajones', n: 3 }))
    for (const que of ['tabla', 'costado'] as const) {
      expect(ponSuelta(lleno, que, cfg)).toMatchObject({ ok: false, base: lleno })
      const s = caja(1600, 750, 600, split('col', [con('c', { fill: 'cajones', n: 3 }), con('v')])), r = ponSuelta(s, que, cfg)
      expect(r.ok).toBe(true)
      const L = revisa(r.base), b = L.boxes.find((x) => x.ref?.node === r.ref.node)!, v = L.regions.find((x) => x.id === 'v')!
      expect(b.x).toBeGreaterThanOrEqual(v.x)
      expect(mueve(r.base, { t: 'pieza', ref: r.ref }, 'punto', cfg, { x: 200, y: 200 })).toMatchObject({ ok: false, avisos: ['Ahí corren los cajones: déjala en otro lado.'] })
    }
  })
  it('un cajón de más de un metro avisa', () => {
    expect(lugares(caja(1330, 700, 500), nuevo('cajones'), cfg)[0].avisos.join()).toMatch(/Queda un cajón de 132\.7 cm de ancho: es muy ancho/)
    expect(lugares(caja(900, 700, 500), nuevo('cajones'), cfg)[0].avisos).toEqual([])
  })
  it('lo menos y lo más que se ofrece siempre se arma: accesorios juntos, jaladera larga, cubiertero y tarja', () => {
    const casos: Record<string, BaseState> = {
      juntos: caja(900, 900, 550, split('col', [con('a', { acc: [{ id: 'b', k: 'bote', x: 0 }, { id: 'e', k: 'especiero', x: 260 }] }), leaf()])),
      larga: caja(1400, 700, 500, split('col', [con('a', { fill: 'cajones', n: 3, jalas: [{ k: 'larga' }, null, null] }), leaf()])),
      cubiertero: caja(900, 700, 550, split('col', [con('a', { fill: 'cajones', n: 3, acc: [{ id: 'q', k: 'cubiertero', i: 1 }] }), leaf()])),
      tarja: caja(900, 900, 600, leaf(), { arriba: 'amarres', cubierta: { mat: 'piedra', esp: 20, vuelo: V }, acc: [{ id: 't', k: 'tarja' }] }),
    }
    for (const [que, s] of Object.entries(casos)) { revisa(s, que); if (que !== 'tarja') revisaCampos(s, que); for (const c of camposMueble(s, cfg)) for (const v of [c.min, c.max]) { const r = cambiaCampo(s, c, v, cfg); expect(r.ok, `${que} ${c.k}=${v} ${r.avisos}`).toBe(true); revisa(r.base, que) } }
    expect(camposMueble(casos.tarja, cfg).find((c) => c.k === 'fondo')!.min).toBe(530)
    // El de los dos juntos pide lo de los dos, no lo del más grande.
    expect(piezaDe(casos.juntos, { node: casos.juntos.design!.root.id, part: 'division', i: 0 }, cfg)!.campos[0].min).toBeGreaterThanOrEqual(335)
  })
  it('el buscador entiende las palabras de siempre', () => {
    const halla: Record<string, string> = { lavabo: 'tarja', fregadero: 'tarja', cristal: 'puerta_vidrio', vitrina: 'puerta_vidrio', llanta: 'ruedas', cajonera: 'cajones', separador: 'divisor', televisión: 'soporte_tv', tapa: 'cubierta', colgador: 'tubo', relojero: 'joyero', botes: 'bote', Estufa: 'parrilla', cerraduras: 'cerradura', 'luces led': 'luz', 'puerta vidrio': 'puerta_vidrio', cajones: 'cajon', repisas: 'repisa' }
    for (const [q, id] of Object.entries(halla)) expect(busca(q).items.map((c) => c.id), q).toContain(id)
    expect(busca('estufa').items.map((c) => c.id)).toContain('horno')
    expect(busca('manija').jalas).toHaveLength(JALADERAS.length); expect(busca('argolla').jalas.map((j) => j.id)).toEqual(['argolla'])
    expect(busca('xyz')).toEqual({ items: [], jalas: [] }); expect(busca(' de ')).toEqual({ items: [], jalas: [] })
  })
})

describe('al azar', () => {
  const r = azar(20260), un = <T,>(l: T[]) => l[Math.floor(r() * l.length)], ks = (s: BaseState) => accsTodos(s.design!).map((a) => a.k).sort(), cosas = CATALOGO.filter((c) => c.tipo === 'acc' || c.tipo === 'lugar')
  /** Agrega y mueve cosas; cada paso se arma, no pierde nada y, al quitar el accesorio, regresa a como estaba. */
  const arma = (s0: BaseState, veces: number, que0: string, total: Set<string>) => {
    let s = s0
    for (let k = 0; k < veces; k++) {
      const que = un(cosas).id, ls = lugares(s, nuevo(que), cfg)
      if (!ls.length) { expect(noSeToma(s, nuevo(que), cfg), que).toBeTruthy(); continue }
      const l = un(ls), di = `${que0}.${k} ${que} en ${l.id}`, p = l.rango && r() < 0.5 ? mueve(s, nuevo(que), l.id, cfg, { [l.eje ?? 'y']: l.rango[0] + r() * (l.rango[1] - l.rango[0]) }) : undefined, base = p?.ok ? p.base : l.base, sel = p?.ok ? p.sel : l.sel, it = accDe(que)
      revisa(base, di)
      const ahora = ks(base), a = cuantasPiezas(s), b = cuantasPiezas(base)
      expect(ahora, di).toEqual([...ks(s), ...(it ? [que] : [])].sort())
      for (const q of ['cajones', 'puertas', 'tubos', 'repisas'] as const) expect(b[q], di).toBeGreaterThanOrEqual(a[q])
      if (it) {
        if (it.compra) expect(precio(base), di).toBeGreaterThan(precio(s))
        const q = quitaAcc(base, sel.t === 'pieza' ? sel.ref : {} as never, cfg)
        expect(q.ok, di).toBe(true); expect(ks(q.base), di).toEqual(ks(s))
        if (it.va !== 'llena' && !it.abajo) expect(precio(q.base), di).toBe(precio(s))
      }
      total.add(que)
      s = base
      // Lo que ya lleva también se cambia de lugar sin perder nada, y un accesorio tiene regreso.
      const L = acomodoDe(s, cfg), t = un([...L.boxes, ...(L.enCajon ?? [])].flatMap((x) => tomasDe(s, { ref: x.ref! })))
      const m = t && un(lugares(s, t.t, cfg))
      if (!m) continue
      const dm = `${di} y ${JSON.stringify(t.t)} a ${m.id}`
      revisa(m.base, dm)
      expect(ks(m.base), dm).toEqual(ahora)
      if (t.label === 'Este accesorio') expect(lugares(m.base, m.sel, cfg).length, dm).toBeGreaterThan(0)
      if (r() < 0.5) s = m.base
    }
  }
  it('en cajas vacías: lo que se ofrece siempre se arma, no se pierde nada y sube el precio', () => {
    const total = new Set<string>()
    for (let v = 0; v < 40; v++) arma({ ...caja(500 + Math.round(r() * 200) * 10, 600 + Math.round(r() * 180) * 10, 350 + Math.round(r() * 30) * 10, leaf(), { ...(r() < 0.4 && { armado: { fondo: 'embutido' as const } }), ...(r() < 0.3 && { cubierta: { mat: 'piedra' as const, esp: 20, vuelo: { f: 20, i: 0, d: 0 } } }), zoclo: r() < 0.3 ? 80 : 0 }) }, 9, `caja ${v}`, total)
    expect(total.size).toBeGreaterThan(35)
  }, 60000)
  it('en los muebles que ya había, pasados al 3D', () => {
    const total = new Set<string>()
    for (const key of A_DISENO) { const x = toDesign(de(key), cfg); if ('no' in x) continue; if (acomodoDe(x.base, cfg).ok) arma(x.base, 5, key, total) }
    for (const p of DESIGN_PRESETS) { const s = libre(p.make(), p.v.ancho, p.v.alto, p.v.fondo); arma({ ...s, design: { ...s.design!, v: 2 } }, 5, p.name, total) }
    expect(total.size).toBeGreaterThan(30)
  }, 90000)
})
