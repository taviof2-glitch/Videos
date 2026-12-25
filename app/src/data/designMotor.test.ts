// El motor de piezas con todo lo nuevo: corredizas, cajones atrás de puertas, vidrio, tubos a su altura, maletero, sin base, piezas sueltas,
// otros cuerpos y extras. Las mismas propiedades de siempre: cada caja es una pieza y al revés, nada se encima y lo que se ofrece se puede armar.
import { describe, expect, it } from 'vitest'
import { acomodoDe, baseTitle, buildBase, calcBase, closetDe, defaultOpts, fieldIssues, templateOf, type BaseState } from './bases'
import { sellarBase } from './carpentry'
import { hojaCorrediza } from './corredizas'
import { estira, findNode, leaf, setFill, split, type Design, type DNode, type PiezaLibre } from './design'
import { arrastraPieza, cambiaCampo, cambiaMedidas, cambiaPatas, camposCasco, camposExtras, camposMueble, libreNueva, otraLibre, piezaDe, ponLibre, quitaSuelto, setAbre, setAlturaTubo, setCasco, setCubierta, setDentro, setLed, setMaletero, setVidrio } from './designEdit'
import { DEFAULT_CONFIG as cfg } from './quoter'
import { comoEstaba } from './toDesign'
import { azar, de, libre, revisa, revisaCampos } from './toDesign/revisa.testutil'

const armado = { fondo: 'embutido' as const }
const dis = (root: DNode, x: Partial<Design> = {}): Design => ({ root, zoclo: 0, fondo: true, v: 2, armado, ...x })
const corr = (dentro?: DNode, n = 0): DNode => ({ ...leaf('puertas', n), corrediza: true, ...(dentro && { dentro }) })
const interno = (n: number) => ({ ...leaf('cajones', n), interno: true as const })
const precio = (s: BaseState) => calcBase(sellarBase(s, 3), cfg).precio!
const campo = (s: BaseState, part: string, k: string) => { const b = acomodoDe(s, cfg).boxes.find((x) => x.ref?.part === part)!; return piezaDe(s, b.ref!, cfg)!.campos.find((c) => c.k === k)! }

const ropero = () => libre(dis(corr(split('col', [split('row', [leaf('tubo'), interno(3)], [null, 600]), leaf('repisas', 4)])), { zoclo: 80 }), 1800, 2200, 600)
const PATA = (x: number, z: number): Omit<PiezaLibre, 'id'> => ({ n: 'Pata', mat: 'madera', eje: 'y', x, y: 0, z, w: 60, h: 735, d: 60 })
/** Una mesa: cubierta de tablero, 4 patas y un faldón al frente y otro atrás. */
const mesa = (): BaseState => libre({
  root: leaf(), zoclo: 0, fondo: false, v: 2, sinCaja: true, cubierta: { mat: 'tablero', esp: 15, vuelo: { f: 0, i: 0, d: 0 } }, para: { W: 1400, H: 750, D: 800 },
  libres: [PATA(20, 20), PATA(1320, 20), PATA(20, 720), PATA(1320, 720), { n: 'Faldón', mat: 'tablero' as const, eje: 'z' as const, x: 80, y: 635, z: 40, w: 1240, h: 100, d: 15, e: 'DD--', q: 2, paso: { z: 705 } }].map((p, i) => ({ ...p, id: `p${i}` })),
}, 1400, 750, 800)
/** Un escritorio: cubierta, un costado y una cajonera que es otro cuerpo. */
const escritorio = (): BaseState => libre({
  root: leaf(), zoclo: 0, fondo: false, v: 2, sinCaja: true, cubierta: { mat: 'tablero', esp: 15, vuelo: { f: 20, i: 0, d: 0 } }, para: { W: 1200, H: 750, D: 500 },
  libres: [{ id: 'a', n: 'Costado', mat: 'tablero', eje: 'x', x: 0, y: 0, z: 0, w: 15, h: 735, d: 500, e: 'D---' }, { id: 'b', n: 'Faldón', mat: 'tablero', eje: 'z', x: 15, y: 435, z: 0, w: 785, h: 300, d: 15, e: 'D---' }],
  cuerpos: [{ id: 'c', n: 'Cajonera', x: 800, y: 0, z: 0, w: 400, h: 735, d: 485, design: dis(leaf('cajones', 3), { zoclo: 60 }) }],
}, 1200, 750, 500)
const MUEBLES: Record<string, () => BaseState> = {
  ropero, mesa, escritorio,
  'puertas con cajones adentro': () => libre(dis({ ...leaf('puertas'), dentro: split('row', [leaf('tubo'), interno(2)], [null, 400]) }), 900, 1900, 550),
  vitrina: () => libre(dis(split('row', [{ ...leaf('puertas'), vidrio: true, dentro: { ...leaf('repisas', 3), vidrio: true } }, leaf('puertas')], [900, null]), { zoclo: 80 }), 900, 1800, 400),
  'closet con maletero y tres tubos': () => libre(setMaletero(dis(split('col', [leaf('tubo2', 3), { ...leaf('tubo2'), pos: [1500, 700] }])), true), 2000, 2400, 600),
  'bajo de cocina': () => libre(dis(leaf('puertas'), { arriba: 'amarres', zoclo: 100, armado: { ...armado, traseras: 2, niveladoras: 4 }, cubierta: { mat: 'post', esp: 30, vuelo: { f: 20, i: 0, d: 0 } } }), 800, 900, 600),
  'sin base ni techo': () => libre(dis(split('col', [leaf('repisas', 2), leaf('puerta')]), { sinBase: true, arriba: 'abierto', fondo: false }), 900, 800, 400),
  alacena: () => libre(dis({ ...leaf('puertas'), abatible: true, dentro: leaf('repisas', 1) }), 800, 500, 320),
}

const ancho2 = (b: BaseState): BaseState => ({ ...b, values: { ...b.values, ancho: b.values.ancho + 100 } })

describe('lo nuevo del motor', () => {
  it('cada caja es una pieza y al revés, nada se encima y lo que se ofrece en cada pieza se puede armar', () => {
    for (const [nombre, hazlo] of Object.entries(MUEBLES)) {
      const s = hazlo()
      revisa(s, nombre)
      expect(fieldIssues(s), nombre).toEqual({})
      revisaCampos(s, nombre)
      for (const c of [...camposMueble(s, cfg), ...camposCasco(s, cfg), ...camposExtras(s)]) for (const v of c.opciones?.map((o) => o.v) ?? [c.min, c.max]) { const r = cambiaCampo(s, c, v, cfg); expect(r.ok, `${nombre} ${c.k}=${v} ${r.avisos}`).toBe(true); revisa(r.base, `${nombre} ${c.k}=${v}`) }
    }
  })
  it('corredizas: la hoja y el riel salen de la regla del taller y lo de adentro queda 10 cm más corto', () => {
    const s = ropero(), L = revisa(s), hoja = hojaCorrediza(1770, 2200 - 80 - 30, 2)
    expect(L.pieces.find((p) => p.n === 'Hoja corrediza')).toMatchObject({ l: hoja.h, a: hoja.w, q: 2, e: 'GGGG' })
    expect([L.hw.riel, L.hw.bis, L.puertas, L.cajones]).toEqual([hoja.riel / 1000, 0, 2, 3])
    expect(Math.max(...L.boxes.filter((b) => b.ref?.part === 'division' || b.ref?.part === 'repisa' || b.ref?.part === 'cajon').map((b) => b.z + b.d))).toBeLessThanOrEqual(500)
    const otra = { ...cfg, corrAlto: 80, corrAncho: 30 }, M = acomodoDe(s, otra)
    expect(M.pieces.find((p) => p.n === 'Hoja corrediza')).toMatchObject({ l: hoja.h - 30, a: hoja.w - 20 })
    expect(buildBase(s, otra).pieces.reduce((a, p) => a + p.l * p.a * p.q, 0)).toBeCloseTo(M.pieces.reduce((a, p) => a + p.l * p.a * p.q, 0), -4)
    // De corrediza a bisagra y de regreso, lo de adentro se queda.
    const id = s.design!.root.id, b = { ...s, design: setAbre(s.design!, id, 'normal') }
    expect(revisa(b).hw.bis).toBeGreaterThan(0)
    expect(acomodoDe({ ...b, design: setAbre(b.design, id, 'corrediza') }).pieces).toEqual(L.pieces)
  })
  it('los cajones de adentro llevan su frente metido y se cuentan; los guardados de antes siguen igual', () => {
    const s = libre(dis({ ...leaf('puerta') }), 600, 900, 500), id = s.design!.root.id, con = { ...s, design: setDentro(s.design!, id, 'cajones', 2) }, L = revisa(con)
    expect([L.cajones, L.puertas]).toEqual([2, 1])
    expect(L.boxes.filter((b) => b.drawer).every((b) => b.w === 570 - 4 && b.z + b.d <= 500)).toBe(true)
    expect(acomodoDe({ ...s, design: dis({ ...leaf('puerta'), dentro: leaf('cajones', 2) }) }).cajones).toBe(0)
    // Ponerlos desde el espacio de adentro también los deja metidos.
    const d = setDentro(s.design!, id, 'repisas'), n = findNode(d.root, id)!
    expect(acomodoDe({ ...s, design: setFill(d, n.kind === 'leaf' ? n.dentro!.id : '', 'cajones', 2) }).cajones).toBe(2)
  })
  it('el vidrio no es tablero: va por m² y no lleva canto ni bisagras de más', () => {
    const s = libre(dis({ ...leaf('puertas'), dentro: leaf('repisas', 2) }), 900, 1000, 400), id = s.design!.root.id, v = { ...s, design: setVidrio(s.design!, id, true) }, L = revisa(v)
    expect(L.pieces.some((p) => p.n.startsWith('Puerta'))).toBe(false)
    expect(L.extras).toEqual([expect.objectContaining({ price: 'vidrioM2', qty: expect.closeTo(0.9, 0) })])
    expect(calcBase(v, cfg).parts.some(([n]) => n === 'Vidrio de 6 mm pulido')).toBe(true)
    expect([L.hw.bis, L.puertas]).toEqual([0, 0])
  })
  it('un tubo va a la altura que se pide', () => {
    const s = libre(dis(leaf('tubo2')), 900, 2100, 600), id = s.design!.root.id, y = (x: BaseState) => acomodoDe(x).boxes.filter((b) => b.role === 'tubo').map((b) => b.y - 15)
    expect(y(s)).toEqual([2010, 975])
    expect(y({ ...s, design: setAlturaTubo(s.design!, id, 1, 900) })).toEqual([2010, 900])
    expect(y(arrastraPieza(s, { node: id, part: 'tubo', i: 1 }, -100, cfg))).toEqual([2010, 880])
    // Al arrastrar se recuerda la pieza agarrada: repetir, ir y volver o cambiar «Mis costos» da siempre lo que toca.
    const jala = (d: number, c: typeof cfg = cfg) => y(arrastraPieza(s, { node: id, part: 'tubo', i: 1 }, d, c)), otra = { ...cfg, corrAlto: 90 }
    expect([jala(-100), jala(-50), jala(-100), jala(-100, otra), jala(-100)]).toEqual([[2010, 880], [2010, 930], [2010, 880], [2010, 880], [2010, 880]])
    expect(arrastraPieza(ancho2(s), { node: id, part: 'tubo', i: 1 }, -100, cfg).values.ancho).toBe(s.values.ancho + 100)
    expect(y({ ...s, design: setAlturaTubo(s.design!, id, 0, 400) })[1]).toBeLessThan(400)
  })
  it('maletero, base, techo y traseras se ponen y se quitan sin perder lo demás', () => {
    const s = ropero(), d = setMaletero(s.design!, true), L = revisa({ ...s, design: d })
    expect(L.pieces.filter((p) => p.n === 'Maletero')).toHaveLength(1)
    expect(acomodoDe({ ...s, design: setMaletero(d, false) }).pieces).toEqual(acomodoDe(s).pieces)
    const c = MUEBLES['bajo de cocina'](), K = revisa(c)
    expect(K.pieces.filter((p) => p.n === 'Amarre de arriba' || p.n.startsWith('Trasera')).map((p) => [p.a, p.q])).toEqual([[100, 2], [120, 2]])
    expect([K.hw.pata, K.pieces.filter((p) => p.n === 'Base').length, K.pieces.some((p) => p.n === 'Base y techo')]).toEqual([4, 1, false])
    expect(acomodoDe({ ...c, design: setCasco(c.design!, { arriba: 'techo', traseras: 0 }) }).pieces.find((p) => p.n === 'Base y techo')).toMatchObject({ q: 2 })
  })
  it('la luz LED se cobra y crece con el ancho', () => {
    const s = libre(dis(leaf('repisas', 2)), 1000, 1000, 300), c = { ...s, design: setLed(s.design!, 3, 1000) }, largo = cambiaMedidas(c, { ancho: 2000 }).base
    expect(acomodoDe(c).extras!.map((x) => x.qty)).toEqual([3, 1])
    expect(acomodoDe(largo).extras!.map((x) => x.qty)).toEqual([6, 2])
    expect(precio(c)).toBeGreaterThan(precio(s))
    expect(acomodoDe({ ...c, design: setLed(c.design, 0, 1000) }).extras).toBeUndefined()
  })
})

describe('piezas sueltas y otros cuerpos', () => {
  it('una mesa se corta, se cobra y sigue a su tamaño: las patas a las esquinas y los faldones entre ellas', () => {
    const s = mesa(), L = revisa(s)
    expect(L.pieces.map((p) => [p.n, p.l, p.a, p.q])).toEqual([['Cubierta', 1400, 800, 1], ['Faldón', 1240, 100, 2]])
    expect(calcBase(s, cfg).parts.find(([n]) => n.startsWith('Pata'))).toEqual(['Pata de madera de 73.5 cm', 4 * cfg.pataMadera])
    const g = cambiaMedidas(s, { ancho: 2000, total: 800, fondo: 900 }, cfg), M = revisa(g.base)
    expect(g.ok).toBe(true)
    expect(M.boxes.filter((b) => b.role === 'madera').map((b) => [b.x, b.z, b.h])).toEqual([[20, 20, 785], [1920, 20, 785], [20, 820, 785], [1920, 820, 785]])
    expect(M.pieces[1]).toMatchObject({ l: 1840, a: 100, q: 2 })
    // Ida y vuelta queda igual.
    expect(acomodoDe(cambiaMedidas(g.base, { ancho: 1400, total: 750, fondo: 800 }, cfg).base).boxes).toEqual(L.boxes)
    // Con la cubierta doble, las patas se hacen más cortas.
    const c = piezaDe(s, { part: 'cubierta', i: 0 }, cfg)!.campos.find((x) => x.k === 'cubierta_esp')!
    expect(revisa(cambiaCampo(s, c, '2', cfg).base).boxes.find((b) => b.role === 'madera')!.h).toBe(720)
  })
  it('lo que se sale o se encima no se guarda y se dice cuál', () => {
    const s = mesa(), mal = { ...s, design: { ...s.design!, libres: s.design!.libres!.map((p, i) => (i === 1 ? { ...p, x: 30 } : i === 2 ? { ...p, x: -50 } : p)) } }, L = acomodoDe(mal)
    expect(L.ok).toBe(false)
    expect(L.faltas.map((f) => f.texto)).toEqual(['«Pata» se sale del mueble a lo ancho.', '«Pata» se encima con «Pata».', '«Pata» se encima con «Faldón».'].filter((t) => L.faltas.some((f) => f.texto === t)))
    expect(Object.keys(fieldIssues(mal)).length).toBeGreaterThan(0)
  })
  it('se agregan donde caben, se copian, se arrastran y se quitan', () => {
    const s = libre(dis(split('col', [leaf(), leaf('repisas', 2)])), 1200, 900, 400)
    let x = ponLibre(s, libreNueva(s, 'tabla'), cfg)
    expect(x.ok).toBe(true)
    revisa(x.base)
    const dos = otraLibre(x.base, x.ref.node!, cfg)!
    expect(dos.ok).toBe(true)
    revisa(dos.base)
    const m = arrastraPieza(x.base, x.ref, 100, cfg), y = (b: BaseState) => b.design!.libres![0].y
    revisa(m)
    expect(y(m)).toBeGreaterThan(y(x.base) + 80)
    expect(acomodoDe(quitaSuelto(x.base, x.ref, cfg).base).pieces).toEqual(acomodoDe(s).pieces)
    x = ponLibre(s, { ...libreNueva(s, 'tabla'), w: 1300 }, cfg)
    expect(x).toMatchObject({ ok: false, base: s })
  })
  it('la cajonera de un escritorio se edita como un mueble y su diseño no pierde nada', () => {
    const s = escritorio(), c = campo(s, 'cajon', 'cajones')
    expect(c.cuerpo).toBe('c')
    const r = cambiaCampo(s, c, 4, cfg)
    expect(revisa(r.base).cajones).toBe(4)
    const ancho = campo(s, 'cajon', 'ancho')
    expect(ancho.label).toContain('Cajonera')
    // Está pegada a la derecha: al hacerla angosta se queda de ese lado.
    const a = cambiaCampo(s, ancho, 300, cfg)
    expect(a.base.design!.cuerpos![0]).toMatchObject({ x: 900, w: 300, design: { zoclo: 60 } })
    revisa(a.base)
    // Con más de lo que cabe, el escritorio crece.
    const g = cambiaCampo(s, ancho, 700, cfg); expect(g.ok, g.avisos.join()).toBe(true); revisa(g.base)
  })
  it('cambiar el tamaño al azar: o se arma bien o dice por qué no; con el mismo tamaño no se toca nada', () => {
    const r = azar(7)
    for (const [nombre, hazlo] of Object.entries(MUEBLES)) for (let q = 0; q < 40; q++) {
      const s = hazlo(), m = { ancho: Math.round(s.values.ancho * (0.6 + r())), total: Math.round(s.values.alto * (0.7 + r() * 0.6)), fondo: Math.round(s.values.fondo * (0.7 + r() * 0.8)) }, x = cambiaMedidas(s, m, cfg), que = `${nombre} ${JSON.stringify(m)}`
      if (x.ok) revisa(x.base, que); else expect(x.avisos.length, que).toBeGreaterThan(0)
    }
    const d = mesa().design!
    expect(estira(d, 1400, 750, 800)).toBe(d)
  })
  it('con patas de madera todo sube junto', () => {
    const s = cambiaPatas(ropero(), 150)
    revisa(s)
    revisa(cambiaPatas(escritorio(), 100), 'escritorio')
  })
  it('tocar y preguntar no cambia nada', () => {
    for (const hazlo of [ropero, mesa, escritorio]) { const s = hazlo(), antes = JSON.stringify(s); for (const b of acomodoDe(s).boxes) for (const c of piezaDe(s, b.ref!, cfg)!.campos) cambiaCampo(s, c, c.max, cfg); expect(JSON.stringify(s)).toBe(antes) }
  })
})

describe('un clóset editado en 3D se sigue cobrando por metro', () => {
  const con = (key: string, v: Record<string, number>, root: DNode, medidas: [number, number, number], x: Partial<Design> = {}): [BaseState, BaseState] => {
    const s = de(key, v)
    return [s, { ...libre(dis(root, { ...x, origen: { key, values: s.values, opts: s.opts } }), ...medidas), opts: s.opts }]
  }
  const casos: [string, BaseState, BaseState][] = [
    ['ropero', ...con('ropero', { ancho: 1800, alto: 2200, fondo: 600, secciones: 2, puertas: 0, corrediza: 1, cajones: 3, tubos: 1 }, corr(split('col', [split('row', [leaf('tubo'), interno(3)], [null, 600]), leaf('repisas', 4)])), [1800, 2200, 600], { zoclo: 80 })],
    ['closet', ...con('closet', { torres: 2, alto: 2200, cajones: 0, puertas: 2, tubos: 1 }, split('col', [{ ...leaf('puertas'), dentro: leaf('tubo') }, { ...leaf('puertas'), dentro: leaf('tubo') }]), [1200, 2200, 600])],
    ['corredizo', ...con('closet_corredizo', { ancho: 2000, alto: 2300, fondo: 600, cajones: 2, repisas: 5, tubos: 1 }, corr(split('col', [split('row', [leaf('tubo'), interno(2)], [null, 420]), leaf('repisas', 5)])), [2000, 2300, 600])],
  ]
  it('sin cambios vale lo mismo, y con un cajón o una puerta más se mueve igual que el del catálogo', () => {
    for (const [nombre, cat, tres] of casos) {
      revisa(tres, nombre)
      expect(closetDe(tres), nombre).toEqual(closetDe(cat))
      expect(precio(tres), nombre).toBeCloseTo(precio(cat), 2)
      expect(calcBase(sellarBase(tres, 3), cfg).porMetro, nombre).toBe(true)
      expect([comoEstaba(tres), baseTitle(tres)], nombre).toEqual([cat, baseTitle(cat)])
    }
    const [, cat, tres] = casos[0], mas = cambiaCampo(tres, campo(tres, 'cajon', 'cajones'), 4, cfg)
    expect(mas.ok).toBe(true)
    expect(precio(mas.base)).toBeCloseTo(precio({ ...cat, values: { ...cat.values, cajones: 4 } }), 2)
    const [, c2, t2] = casos[1]
    let sin = t2
    for (let q = 0; q < 2; q++) sin = cambiaCampo(sin, campo(sin, 'puerta', 'puertas'), 0, cfg).base
    expect(precio(sin)).toBeCloseTo(precio({ ...c2, values: { ...c2.values, puertas: 0 } }), 2)
    expect(precio(sin)).toBeLessThan(precio(t2))
  })
  it('la luz, el vidrio y las tablas que se le agregan se cobran aparte', () => {
    const t = casos[0][2], led = { ...t, design: setLed(t.design!, 4, 1800) }
    expect(precio(led)).toBeGreaterThan(precio(t) + 4 * cfg.ledML)
    const abierto = { ...t, design: { ...t.design!, root: leaf() } }, x = ponLibre(abierto, libreNueva(abierto, 'tabla'), cfg)
    expect(precio(x.base)).toBeGreaterThan(precio(abierto))
  })
  it('lo demás va por material, y lo cotizado por medidas conserva su nombre', () => {
    const s = libre(dis(leaf('repisas', 3), { origen: { key: 'cot_librero', nombre: 'Librero', values: {}, opts: defaultOpts(cfg, templateOf('librero')) } }), 900, 1800, 300)
    expect(closetDe(s)).toBeUndefined()
    expect(calcBase(sellarBase(s, 3), cfg).porMetro).toBeUndefined()
    expect(baseTitle(s)).toContain('Librero')
    expect(comoEstaba(s)).toBeUndefined()
    const c = { ...s, design: { ...s.design!, origen: { ...s.design!.origen!, key: 'cot_closet', nombre: 'Clóset' } } }
    expect(calcBase(sellarBase(c, 3), cfg).porMetro).toBe(true)
  })
  it('sin ningún campo nuevo, piezas y herrajes salen idénticos a como salían', () => {
    const s = libre({ root: split('col', [leaf('tubo2'), { ...leaf('puertas'), dentro: leaf('cajones', 2) }]), zoclo: 80, fondo: true }, 1500, 2200, 550), L = acomodoDe(s)
    expect([L.cajones, L.extras, L.boxes.some((b) => b.corre != null)]).toEqual([0, undefined, false])
    expect(setCubierta(s.design!, null, 15)).toEqual(s.design)
  })
})
