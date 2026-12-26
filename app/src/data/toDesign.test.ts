import { describe, expect, it } from 'vitest'
import { acomodoDe, baseTitle, buildBase, calcBase, closetDe, conPatas, fieldIssues, medidas, templateOf, TEMPLATES, type BaseState } from './bases'
import { sellarBase } from './carpentry'
import { conRuedas, DESIGN_KEY, DESIGN_PRESETS, esRueda, findNode, internos, jaladeraDe, leaf, split, type Design, type Leaf } from './design'
import { arrastraPieza, cambiaCampo, cambiaMedidas, piezaDe, setAltoCajon, setAlturaRepisa, setCubierta, setEspacio, setPuertas, setRepisas } from './designEdit'
import { DEFAULT_CONFIG as cfg } from './quoter'
import { pieceRole } from './standards'
import { packBoxes, unpackBoxes } from './room2'
import { A_DISENO, comoEstaba, toDesign } from './toDesign'
import { BAJOS } from './toDesign/bajos'
import { CLOSETS } from './toDesign/closets'
import { MESAS } from './toDesign/mesas'
import { azar, de, libre, pasa, revisa, revisaCampos } from './toDesign/revisa.testutil'

/** Los que por fuera miden lo mismo que en el catálogo; los de cocina, baño y negocio y los demás de `mesas` tienen sus pruebas. */
const IGUALES = Object.keys({ ...BAJOS, ...CLOSETS, ...MESAS })

describe('pasar un mueble del catálogo al 3D editable', () => {
  it('con sus medidas de siempre y sus modelos: mismas medidas, puertas y cajones, y se puede regresar', () => {
    for (const key of IGUALES) for (const v of [{}, ...(templateOf(key).presets ?? []).map((p) => p.v)]) {
      const s = de(key, v), { base } = pasa(s), a = buildBase(s, cfg), b = buildBase(base, cfg), que = `${key} ${JSON.stringify(v)}`
      revisa(base, que)
      // La cafetera con repisero va en dos partes: por fuera cuenta también lo que vuela su cubierta.
      const m = medidas(s), vuela = key === 'coffee_bar' && s.values.alzada ? 20 : 0
      expect([b.puertas, b.cajones, medidas(base)], que).toEqual([a.puertas, a.cajones, vuela ? { ...m, D: m.D + vuela } : m])
      expect(base.opts, que).toBe(s.opts)
      expect(comoEstaba(base), que).toEqual(s)
      expect(baseTitle(base).replace(`×${(m.D + vuela) / 10} cm`, `×${m.D / 10} cm`), que).toBe(baseTitle(s))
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
  it('dice cada diferencia y el precio casi no se mueve', () => {
    const s = de('tv_piso'), { base, perdidas } = pasa(s)
    expect(perdidas).toMatchInlineSnapshot(`
      [
        "División vertical: antes 2 de 41 × 38 cm, ahora 2 de 41 × 40 cm.",
        "Repisa: antes 1 de 48 × 37 y 2 de 48 × 36 cm, ahora 3 de 47.8 × 38 cm.",
        "Cambian menos de 6 mm: Puerta.",
      ]
    `)
    // Toda pieza que cambia está dicha.
    for (const key of IGUALES) {
      const x = de(key), r = pasa(x), a = calcBase(sellarBase(x, 3), cfg), b = calcBase(sellarBase(r.base, 3), cfg)
      const lista = !!r.base.design!.origen!.lista
      expect(lista, key).toBe(key === 'tv' || key === 'multiusos8')
      expect(Math.abs(b.precio! / a.precio! - 1), `${key} ${a.precio} ${b.precio}`).toBeLessThan(0.05)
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
  it('lo que no se puede dice por qué, cada uno lo suyo', () => {
    for (const t of TEMPLATES.filter((x) => !A_DISENO.includes(x.key) && x.key !== DESIGN_KEY)) {
      const r = toDesign(de(t.key)) as { no: string }
      expect(r.no, t.key).toBeTruthy()
      expect(r.no, t.key).not.toContain('todavía no se puede')
    }
  })
  it('la cafetera con repisero, con patas y a cualquier medida, y vuelve a crecer entera', () => {
    const r = azar(9), t = templateOf('coffee_bar')
    for (let q = 0; q < 120; q++) {
      const v: Record<string, number> = { ...Object.fromEntries(t.fields.filter((f) => !f.choices).map((f) => [f.k, Math.round(f.min! + r() * (f.max! - f.min!))])), alzada: 1 }
      const s = r() < 0.4 ? conPatas(de('coffee_bar', v), v.alto + 150, 150) : de('coffee_bar', v), x = pasa(s)
      revisa(x.base, JSON.stringify([v, s.opts.patas]))
      const g = cambiaMedidas(x.base, { ancho: x.base.values.ancho + 200 })
      expect(g.ok, g.avisos.join(' ')).toBe(true)
      revisa(g.base)
    }
  })
  it('las piezas que solo cambian de nombre no se dicen como perdidas', () => {
    for (const [key, re] of [['cama_baja', /Travesaño|Lateral: antes ninguna/], ['cama_sofa', /Travesaño|Lateral: antes ninguna/], ['sobre_wc', /ningun[ao]/], ['vanity_maquillaje', /ningun[ao]/], ['escritorio_L', /División vertical/]] as const) expect(pasa(de(key)).perdidas.filter((p) => re.test(p)), key).toEqual([])
    for (const key of ['escritorio', 'closet_corredizo', 'coc_bajo', 'alacena', 'barra', 'cabecera_buros']) expect(pasa(de(key)).perdidas.filter((p) => /ningun[ao]/.test(p)), key).toEqual([])
  })
})

describe('lo que no lleva jaladeras', () => {
  it('el carrito y el locker siguen sin ellas y sin cobrarlas; al escoger una, llegan', () => {
    for (const [key, n] of [['carrito', 3], ['locker', 6]] as const) {
      const { base, perdidas } = pasa(de(key)), jal = (o: Partial<BaseState['opts']>) => buildBase({ ...base, opts: { ...base.opts, ...o } }, cfg)
      expect(jal({}).hw.jal, key).toBe(0); expect(perdidas.join()).not.toMatch(/Jaladeras/)
      expect(jal({}).notes.join()).toMatch(/^Sin jaladeras/)
      expect(jaladeraDe(base)).toBe('ninguna')
      expect(jal({ jaladera: 'barra' }).hw.jal).toBe(n); expect(jal({ pushOpen: true }).hw.jal).toBe(n)
      expect(jaladeraDe({ ...base, opts: { ...base.opts, jaladera: 'boton' } })).toBe('boton')
    }
  })
  it('las 4 ruedas del carrito se dibujan sin ser piezas, y no se dibujan donde el mueble llega al piso', () => {
    const { base } = pasa(de('carrito')), L = acomodoDe(base, cfg), v = base.values, todo = conRuedas(L.boxes, base.opts.apoyo, v.ancho, v.fondo), ruedas = todo.filter(esRueda)
    expect(ruedas).toHaveLength(4)
    for (const x of ruedas) { expect([x.y, x.h]).toEqual([0, 50]); expect(x.x >= 0 && x.x + x.w <= v.ancho && x.z >= 0 && x.z + x.d <= v.fondo).toBe(true) }
    expect(unpackBoxes(packBoxes(todo)).filter(esRueda)).toHaveLength(4)
    expect(L.boxes.some(esRueda)).toBe(false)
    expect(conRuedas(L.boxes, undefined, v.ancho, v.fondo)).toBe(L.boxes)
    const c = pasa(de('comoda')).base; expect(conRuedas(acomodoDe(c, cfg).boxes, 'ruedas', c.values.ancho, c.values.fondo).some(esRueda)).toBe(false)
  })
  it('el faldón de un escritorio se llama faldón al tocarlo', () => {
    const { base } = pasa(de('escritorio')), b = acomodoDe(base, cfg).boxes.find((x) => x.ref?.part === 'trasera')!
    expect(piezaDe(base, b.ref!)!.nombre).toBe(b.name); expect(b.name).toBe('Faldón')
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
    for (const key of IGUALES) for (let q = 0; q < 25; q++) {
      const s = pasa(de(key)).base, m = { ancho: Math.round(s.values.ancho * (0.6 + r())), total: Math.round(s.values.alto * (0.6 + r())), fondo: Math.round(s.values.fondo * (0.8 + r() / 2)) }
      const x = cambiaMedidas(s, m)
      if (x.ok) revisa(x.base, `${key} ${JSON.stringify(m)}`)
      else expect(x.avisos.length, `${key} ${JSON.stringify(m)}`).toBeGreaterThan(0)
    }
  })
  it('cada pieza que se toca dice qué se le cambia; su mínimo y su máximo de verdad se pueden armar', () => {
    const muebles = [...Object.keys(BAJOS).map((k) => pasa(de(k)).base), pasa(conPatas(de('comoda'), 900, 150)).base, ...DESIGN_PRESETS.map((p) => libre(p.make(), p.v.ancho, p.v.alto, p.v.fondo))]
    for (const s of muebles) revisaCampos(s)
  }, 30000)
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

describe('lo que se arma con lo que ya no se veía', () => {
  it('cada pieza de un mueble hecho en el 3D dice dónde va y la trasera sale en la hoja de armado', () => {
    for (const key of A_DISENO) for (const p of buildBase(pasa(de(key, key === 'cabecera' ? { repisa: 1 } : {})).base, cfg).pieces) expect(pieceRole(p.n).where, `${key}: ${p.n}`).not.toContain('pregunta antes')
  })
  it('el faldón de un escritorio es una sola tabla atrás, no dos encimadas, y se le puede quitar', () => {
    for (const [key, n] of [['escritorio', 'Faldón'], ['escritorio_gamer', 'Faldón'], ['mesa_manicure', 'Faldón'], ['estacion', 'Faldón'], ['mesa_centro', 'Amarre'], ['consola', 'Amarre']]) {
      const b = pasa(de(key)).base, ps = revisa(b, key).pieces, atras = acomodoDe(b).boxes.filter((x) => x.ref?.part === 'trasera')
      expect(ps.some((p) => p.n.startsWith(n)), key).toBe(true)
      expect(ps.some((p) => p.n.startsWith('Trasera')), key).toBe(false)
      expect(atras.length, key).toBeGreaterThan(0)
      const c = piezaDe(b, atras[0].ref!)!.campos.find((x) => x.k === 'traseras')!
      expect(c.label).toContain('faldón')
    }
  })
  it('la trasera que ya no cabe sobre la base se dice', () => {
    const s = libre({ ...DESIGN_PRESETS[1].make(), root: leaf(), zoclo: 0, fondo: false, v: 2, armado: { fondo: 'sobrepuesto', traseras: 1 } }, 600, 400, 300)
    expect(acomodoDe(s).faltas).toEqual([])
    expect(acomodoDe({ ...s, values: { ...s.values, alto: 140 } }).faltas.map((f) => f.texto).join()).toContain('No caben las traseras')
  })
  it('una puerta con otra adentro muestra lo de más adentro sin repetir puertas', () => {
    const fondo: Leaf = { ...leaf('puerta'), dentro: { ...leaf(), dentro: leaf('repisas', 2) } }, d = internos(fondo) as Leaf
    expect([d.kind, d.fill, d.n, d.dentro]).toEqual(['leaf', 'repisas', 2, undefined])
  })
})

describe('el clóset por metro cuenta lo que se ve', () => {
  it('una puerta de vidrio sigue siendo una puerta', () => {
    const b = pasa(de('closet')).base, puerta = acomodoDe(b).boxes.find((x) => x.ref?.part === 'puerta')!, v = cambiaCampo(b, piezaDe(b, puerta.ref!)!.campos.find((c) => c.k === 'vidrio')!, 1).base
    expect(acomodoDe(v).boxes.some((x) => x.ref?.part === 'puerta' && x.role === 'vidrio') || (buildBase(v, cfg).extras ?? []).some((x) => x.price === 'vidrioM2')).toBe(true)
    expect(closetDe(v)!.puertas).toBe(closetDe(b)!.puertas)
  })
})
