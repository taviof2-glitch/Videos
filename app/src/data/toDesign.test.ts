import { describe, expect, it } from 'vitest'
import { acomodoDe, baseTitle, buildBase, calcBase, conPatas, defaultOpts, defaultValues, fieldIssues, medidas, templateOf, TEMPLATES, type BaseState, type BPiece } from './bases'
import { sellarBase } from './carpentry'
import { DESIGN_KEY, DESIGN_PRESETS, findNode, leaf, split, type Box, type Design, type DNode } from './design'
import { arrastraPieza, cambiaCampo, cambiaMedidas, piezaDe, setAltoCajon, setAlturaRepisa, setCubierta, setEspacio, setPuertas, setRepisas } from './designEdit'
import { DEFAULT_CONFIG as cfg } from './quoter'
import { packBoxes, unpackBoxes } from './room2'
import { A_DISENO, comoEstaba, toDesign } from './toDesign'

const de = (key: string, values: Record<string, number> = {}, opts: Partial<BaseState['opts']> = {}): BaseState => { const t = templateOf(key); return { key, values: { ...defaultValues(t), ...(key === 'coffee_bar' && { alzada: 0 }), ...values }, opts: { ...defaultOpts(cfg, t), ...opts } } }
const libre = (design: Design, ancho: number, alto: number, fondo: number, opts: Partial<BaseState['opts']> = {}): BaseState => ({ ...de(DESIGN_KEY, { ancho, alto, fondo }, opts), design })
const pasa = (s: BaseState) => { const r = toDesign(s, cfg); if ('no' in r) throw new Error(`${s.key}: ${r.no}`); return r }
const azar = (semilla: number) => () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647 }

const CAJA = /^(Lateral de cajón|Frente y contrafrente de cajón|Fondo de cajón)/
/** Cada caja de tablero es una pieza y cada pieza una caja (la caja del cajón va con su tapa), nada se encima y todo suma. */
function revisa(s: BaseState, que = '') {
  const L = acomodoDe(s, cfg), { W, total } = medidas(s), e = s.opts.esp
  expect(L.ok, `${que} ${L.faltas.map((f) => f.texto).join(' ')}`).toBe(true)
  const tabla = L.boxes.filter((b) => !['tubo', 'madera', 'cubierta'].includes(b.role))
  const clave = (a: number, b: number) => [Math.round(a), Math.round(b)].sort((x, y) => y - x).join('x')
  const deCaja = (b: Box) => clave(...([b.w, b.h, b.d].sort((x, y) => y - x).slice(0, 2) as [number, number]))
  const dePieza = (p: BPiece) => Array.from({ length: p.q }, () => clave(p.l, p.a))
  // Se comparan sin estilo (oculta y shaker cambian piezas después del acomodo).
  expect(L.pieces.filter((p) => !CAJA.test(p.n)).flatMap(dePieza).sort(), que).toEqual(tabla.map(deCaja).sort())
  expect(L.pieces.filter((p) => CAJA.test(p.n)).reduce((a, p) => a + p.q, 0), que).toBe(5 * L.cajones)
  // Todo se puede tocar y ninguna referencia se repite.
  expect(new Set(L.boxes.map((b) => JSON.stringify(b.ref))).size, que).toBe(L.boxes.length)
  // Nada se encima, salvo el fondo que entra en su ranura.
  const cuerpos = L.boxes.filter((b) => b.role !== 'fondo'), T = 0.35 // cada parte se redondea a décimas
  for (let i = 0; i < cuerpos.length; i++) for (let j = i + 1; j < cuerpos.length; j++) {
    const a = cuerpos[i], b = cuerpos[j]
    if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > T && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > T && Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z) > T) throw new Error(`${que}: «${a.name}» se encima con «${b.name}»`)
  }
  // Patas + caja + cubierta = total, y no sobresale nada más que lo que vuela la cubierta.
  const alto = (part: string) => L.boxes.filter((b) => b.ref?.part === part)
  const lat = alto('lateral')[0].h, cub = alto('cubierta').reduce((a, b) => a + b.h, 0), pata = alto('pata')[0]?.h ?? 0
  expect(pata + lat + cub, que).toBeCloseTo(total, 3)
  expect(Math.max(...L.boxes.map((b) => b.y + b.h)), que).toBeCloseTo(total, 3)
  for (const b of L.boxes) { expect(b.w > 0 && b.h > 0 && b.d > 0, `${que} ${b.name}`).toBe(true); if (b.ref?.part !== 'cubierta') { expect(b.x, que).toBeGreaterThan(-0.2); expect(b.x + b.w, que).toBeLessThan(W + 0.2) } }
  // Las partes de cada grupo más sus divisiones dan el espacio completo.
  const suma = (n: DNode, w: number, h: number) => {
    if (n.kind === 'leaf') { if (n.dentro) suma(n.dentro, w, h); return }
    const sz = L.splits[n.id]
    expect(Math.abs(sz.reduce((a, x) => a + x, 0) + e * (sz.length - 1) - (n.dir === 'col' ? w : h)), que).toBeLessThan(0.1 * sz.length + 0.01)
    n.parts.forEach((p, i) => suma(p, n.dir === 'col' ? sz[i] : w, n.dir === 'row' ? sz[i] : h))
  }
  const caja = alto('base')[0], techo = alto('techo')[0] ?? alto('cubierta')[0]
  suma(s.design!.root, caja.w, techo.y - caja.y - e)
  // El cotizador, el despiece y el 3D salen de lo mismo.
  expect(buildBase({ ...s, opts: { ...s.opts, corredera: 'tele', frente: 'liso' } }, cfg).pieces.reduce((a, p) => a + p.q, 0), que).toBe(L.pieces.reduce((a, p) => a + p.q, 0) * (s.opts.iguales || 1))
  return L
}

describe('pasar un mueble del catálogo al 3D editable', () => {
  it('con sus medidas de siempre y sus modelos: mismas medidas, puertas y cajones, y se puede regresar', () => {
    for (const key of A_DISENO) for (const v of [{}, ...(templateOf(key).presets ?? []).map((p) => ({ ...p.v, ...(key === 'coffee_bar' && { alzada: 0 }) }))]) {
      const s = de(key, v), { base } = pasa(s), a = buildBase(s, cfg), b = buildBase(base, cfg), que = `${key} ${JSON.stringify(v)}`
      revisa(base, que)
      expect([b.puertas, b.cajones, medidas(base)], que).toEqual([a.puertas, a.cajones, medidas(s)])
      expect(base.opts, que).toBe(s.opts)
      expect(comoEstaba(base), que).toEqual(s)
      expect(baseTitle(base), que).toBe(baseTitle(s))
      expect(fieldIssues(base), que).toEqual({})
    }
  })
  it('con patas, otro grueso, otro fondo y medidas al azar, o se pasa bien o dice por qué no', () => {
    const r = azar(11), entre = (a: number, b: number) => Math.round(a + r() * (b - a))
    let bien = 0, no = 0
    for (let q = 0; q < 600; q++) {
      const key = A_DISENO[q % A_DISENO.length], t = templateOf(key)
      const v = Object.fromEntries(t.fields.map((f) => [f.k, f.choices ? 0 : entre(f.min ?? 0, f.max ?? 4)]))
      let s = de(key, v, { esp: r() < 0.3 ? 18 : 15, fondo: (['embutido', 'sobrepuesto', 'ninguno'] as const)[entre(0, 2)], iguales: entre(1, 2), ...(r() < 0.5 && { tv: 3 as const }) })
      if (r() < 0.4) s = conPatas(s, s.values.alto + 200, 200)
      const d = toDesign(s, cfg)
      if ('no' in d) { no++; expect(d.no.length).toBeGreaterThan(20); continue }
      bien++
      revisa(d.base, `${key} ${JSON.stringify([s.values, s.opts])}`)
      const a = buildBase(s, cfg), b = buildBase(d.base, cfg)
      expect([b.puertas, b.cajones]).toEqual([a.puertas, a.cajones])
    }
    expect(bien).toBeGreaterThan(450)
    expect(no).toBeLessThan(150)
  })
  it('dice cada diferencia y el precio sigue siendo por material', () => {
    const s = de('tv_piso'), { base, perdidas } = pasa(s)
    expect(perdidas).toMatchInlineSnapshot(`
      [
        "División vertical: antes 2 de 41 × 38 cm, ahora 2 de 41 × 40 cm.",
        "Repisa: antes 1 de 48 × 37 y 2 de 48 × 36 cm, ahora 3 de 47.8 × 38 cm.",
        "Cambian menos de 6 mm: Puerta.",
      ]
    `)
    // Toda pieza que cambia está dicha.
    for (const key of A_DISENO) {
      const x = de(key), r = pasa(x), a = calcBase(sellarBase(x, 3), cfg), b = calcBase(sellarBase(r.base, 3), cfg)
      const lista = r.perdidas.some((p) => p.includes('precio de lista'))
      expect(lista, key).toBe(key === 'tv')
      if (!lista) expect(Math.abs(b.precio! / a.precio! - 1), `${key} ${a.precio} ${b.precio}`).toBeLessThan(0.05)
    }
    expect(calcBase(base, cfg).m2).toBeCloseTo(calcBase(s, cfg).m2, 0)
  })
  it('la tele de 70 con patas de 35 se corta de 35', () => {
    const { base, perdidas } = pasa(conPatas(de('tv_piso', { alto: 700 }), 700, 350)), L = revisa(base)
    expect(buildBase(base, cfg).pieces.find((p) => p.n === 'Lateral')).toMatchObject({ l: 400, a: 335 })
    expect(L.boxes.filter((b) => b.role === 'madera')).toHaveLength(4)
    expect(L.boxes.some((b) => b.role === 'zoclo')).toBe(false)
    expect(perdidas.some((p) => p.startsWith('Amarre'))).toBe(true)
  })
  it('lo que no se puede dice por qué', () => {
    expect(toDesign(de('coffee_bar', { alzada: 1 }))).toHaveProperty('no')
    for (const t of TEMPLATES.filter((x) => !A_DISENO.includes(x.key) && x.key !== DESIGN_KEY)) expect(toDesign(de(t.key)), t.key).toHaveProperty('no')
  })
})

describe('editar pieza por pieza', () => {
  const comoda = () => pasa(de('comoda')).base
  const hoja = (s: BaseState, i = 0) => { const r = s.design!.root; const n = r.kind === 'split' ? r.parts[i] : r; if (n.kind !== 'leaf') throw new Error('no es hoja'); return n }

  it('un cajón de 25 se corta de 25, los demás se reparten y al soltarlo queda como estaba', () => {
    const s = comoda(), id = hoja(s).id, con = (d: Design): BaseState => ({ ...s, design: d })
    const d = setAltoCajon(s.design!, id, 0, 250), L = revisa(con(d))
    const frentes = L.boxes.filter((b) => b.ref?.node === id)
    expect(frentes.map((b) => Math.round(b.h * 10) / 10)).toEqual([250, 147.3, 147.3, 147.3])
    expect(L.pieces.filter((p) => p.n === 'Tapa de cajón' && p.a === 250)).toHaveLength(1)
    expect(L.pieces).toContainEqual(expect.objectContaining({ n: 'Lateral de cajón', a: 210, q: 2 }))
    expect(buildBase(con(setAltoCajon(d, id, 0, null)), cfg)).toEqual(buildBase(s, cfg))
    // Fijar todos suelta uno: la suma siempre es la del espacio.
    let t = s.design!
    for (let i = 0; i < 4; i++) t = setAltoCajon(t, id, i, 160)
    revisa(con(t))
    expect((findNode(t.root, id) as { altos: (number | null)[] }).altos.filter((x) => x == null)).toHaveLength(1)
  })
  it('una repisa va a la altura que se pide y las demás se reparten entre ella y las orillas', () => {
    const s = libre({ root: leaf('repisas', 3), zoclo: 0, fondo: true }, 900, 1800, 300), id = hoja(s).id
    const L = revisa({ ...s, design: setAlturaRepisa(s.design!, id, 1, 1200) }), r = L.boxes.filter((b) => b.role === 'repisa')
    expect(r.map((b) => Math.round(b.y - 15))).toEqual([593, 1200, 1485])
    expect(acomodoDe({ ...s, design: setAlturaRepisa(setAlturaRepisa(s.design!, id, 1, 1200), id, 1, null) }).pieces).toEqual(acomodoDe(s).pieces)
  })
  it('ancho de columna: lo que se escribe se cumple aunque todas fueran fijas', () => {
    const a = leaf('cajones', 3), b = leaf('repisas', 2), s = libre({ root: split('col', [a, b], [500, 670]), zoclo: 0, fondo: true }, 1215, 900, 450)
    const L = revisa({ ...s, design: setEspacio(s.design!, b.id, 400) })
    expect(Object.values(L.splits)[0]).toEqual([770, 400])
  })
  it('puertas y repisas: las repisas quedan atrás y regresan al quitar las puertas', () => {
    const s = libre({ root: leaf('repisas', 3), zoclo: 80, fondo: true }, 1200, 900, 400), id = hoja(s).id
    const tres = { ...s, design: setPuertas(s.design!, id, 3) }, L = revisa(tres)
    expect([L.puertas, L.boxes.filter((b) => b.role === 'repisa').length]).toEqual([3, 3])
    expect(buildBase(tres, cfg).front?.filter((p) => p.kind === 'door')).toHaveLength(3)
    expect(revisa({ ...s, design: setRepisas(tres.design, id, 1) }).boxes.filter((b) => b.role === 'repisa')).toHaveLength(1)
    expect(acomodoDe({ ...s, design: setPuertas(tres.design, id, 0) }).pieces.filter((p) => p.n === 'Repisa')).toEqual(acomodoDe(s).pieces.filter((p) => p.n === 'Repisa'))
  })
  it('cubierta: de tablero hace de techo; comprada va encima y se cobra una sola vez por metro, con lo que vuela', () => {
    const s = libre({ root: leaf('cajones', 3), zoclo: 0, fondo: true }, 1000, 900, 450)
    const propia = revisa({ ...s, design: setCubierta(s.design!, { mat: 'tablero', esp: 30, vuelo: { f: 20, i: 50, d: 50 } }, 15) })
    expect(propia.pieces).toContainEqual(expect.objectContaining({ n: 'Cubierta (2 pegadas)', l: 1100, a: 470, q: 2 }))
    expect(propia.pieces.find((p) => p.n === 'Lateral')!.l).toBe(870)
    const piedra = { ...s, opts: { ...s.opts, cubierta: true }, design: setCubierta(s.design!, { mat: 'piedra', vuelo: { f: 20, i: 100, d: 0 } }, 15) }
    revisa(piedra)
    const r = calcBase(piedra, cfg)
    expect(r.parts.filter(([n]) => /cubierta/i.test(n))).toEqual([['Cubierta', 1.1 * cfg.cubPiedra]])
    expect(r.built.pieces.some((p) => p.n.startsWith('Cubierta'))).toBe(false)
    expect(calcBase({ ...s, opts: { ...s.opts, cubierta: true } }, cfg)).toEqual(expect.objectContaining({ precio: calcBase(s, cfg).precio }))
  })
  it('hacer más chico el mueble reparte lo automático, respeta lo fijo y avisa lo que ya no cabe', () => {
    const s0 = comoda(), id = hoja(s0).id, s = { ...s0, design: setAltoCajon(setEspacio(s0.design!, id, 700), id, 3, 300) }
    revisa(s)
    const menos = cambiaMedidas(s, { ancho: 1000, total: 760 })
    expect(menos).toMatchObject({ ok: true, avisos: [] })
    const L = revisa(menos.base)
    expect(L.splits[menos.base.design!.root.id]).toEqual([700, 255])
    expect(L.boxes.filter((b) => b.ref?.node === id).map((b) => Math.round(b.h))).toEqual([117, 117, 117, 300])
    const no = cambiaMedidas(s, { ancho: 700 })
    expect(no.ok).toBe(false)
    expect(no.avisos.join(' ')).toMatch(/70 cm/)
    expect(fieldIssues(no.base).ancho?.level).toBe('error')
    const bajo = cambiaMedidas(s, { total: 600 })
    expect(bajo.ok).toBe(false)
    expect(bajo.avisos.join(' ')).toMatch(/alto fijo suman 30 cm/)
  })
  it('si todo estaba fijo, se suelta lo más grande y lo dice', () => {
    const a = leaf(), b = leaf(), s = libre({ root: split('col', [a, b], [1080, 675]), zoclo: 0, fondo: true }, 1800, 900, 400)
    const r = cambiaMedidas(s, { ancho: 1500 })
    expect(r.ok).toBe(true)
    expect(Object.values(acomodoDe(r.base).splits)[0]).toEqual([780, 675])
    expect(r.avisos).toHaveLength(1)
  })
  it('cambiar el tamaño al azar conserva las sumas', () => {
    const r = azar(5)
    for (const key of A_DISENO) for (let q = 0; q < 25; q++) {
      const s = pasa(de(key)).base, m = { ancho: Math.round(s.values.ancho * (0.6 + r())), total: Math.round(s.values.alto * (0.6 + r())), fondo: Math.round(s.values.fondo * (0.8 + r() / 2)) }
      const x = cambiaMedidas(s, m)
      if (x.ok) revisa(x.base, `${key} ${JSON.stringify(m)}`)
      else expect(x.avisos.length, `${key} ${JSON.stringify(m)}`).toBeGreaterThan(0)
    }
  })
  it('cada pieza que se toca dice qué se le cambia; su mínimo y su máximo de verdad se pueden armar', () => {
    const muebles = [...A_DISENO.map((k) => pasa(de(k)).base), pasa(conPatas(de('comoda'), 900, 150)).base, ...DESIGN_PRESETS.map((p) => libre(p.make(), p.v.ancho, p.v.alto, p.v.fondo))]
    for (const s of muebles) for (const b of acomodoDe(s).boxes) {
      const p = piezaDe(s, b.ref!)!, que = `${s.design?.origen?.key} ${JSON.stringify(b.ref)}`
      expect(p.campos.length, que).toBeGreaterThan(0)
      for (const c of p.campos) {
        expect(c.label && c.max >= c.min, `${que} ${c.k}`).toBe(true)
        if (typeof c.valor === 'number') { expect(c.valor, `${que} ${c.k}`).toBeGreaterThanOrEqual(c.min); expect(c.valor, `${que} ${c.k}`).toBeLessThanOrEqual(c.max) }
        const valores: (string | number)[] = c.opciones ? c.opciones.map((o) => o.v) : [c.min, c.max]
        for (const v of valores) {
          // Lo que ya estaba por abajo o por arriba de lo normal se queda; lo demás siempre se arma.
          const r = cambiaCampo(s, c, v)
          expect(r.ok, `${que} ${c.k}=${v} (${c.min} a ${c.max}): ${r.avisos.join(' ')}`).toBe(true)
          if (c.k !== 'cubierta') revisa(r.base, `${que} ${c.k}=${v}`)
        }
        if (c.tipo === 'mm') expect(cambiaCampo(s, c, c.max + 50)).toMatchObject({ ok: false, base: s })
      }
    }
  })
  it('arrastrar mueve la pieza de 1 en 1 cm y no se pasa', () => {
    const s = comoda(), L = acomodoDe(s), cajon = L.boxes.find((b) => b.ref?.part === 'cajon' && b.ref.i === 0)!
    const r = arrastraPieza(s, cajon.ref!, 50), h = acomodoDe(r).boxes.find((b) => b.ref?.part === 'cajon' && b.ref.i === 0)!.h
    expect(h).toBe(Math.round((cajon.h + 50) / 10) * 10)
    revisa(r)
    const div = L.boxes.find((b) => b.ref?.part === 'division')!
    const x = arrastraPieza(s, div.ref!, 9000)
    revisa(x)
    expect(revisa(arrastraPieza(s, div.ref!, 100)).boxes.find((b) => b.ref?.part === 'division')!.x).toBeGreaterThan(div.x + 90)
  })
  it('sin tocar, abrir y preguntar no cambia nada', () => {
    const s = comoda(), antes = JSON.stringify(s)
    for (const b of acomodoDe(s).boxes) for (const c of piezaDe(s, b.ref!)!.campos) cambiaCampo(s, c, c.max)
    cambiaMedidas(s, { ancho: 900 })
    expect(JSON.stringify(s)).toBe(antes)
  })
  it('el 3D del cliente lleva las piezas nuevas', () => {
    const s = { ...comoda() }, x = acomodoDe({ ...s, design: setCubierta(s.design!, { mat: 'piedra' }, 15) }).boxes
    expect(unpackBoxes(packBoxes(x)).map((b) => b.role)).toEqual(x.map((b) => b.role))
  })
})
