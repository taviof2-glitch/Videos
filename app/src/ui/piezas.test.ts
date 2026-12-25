import { afterEach, describe, expect, it, vi } from 'vitest'
import { acomodoDe, conApoyo, defaultOpts, defaultValues, templateOf, type BaseState } from '../data/bases'
import { DEFAULT_DESIGN, DESIGN_KEY, findNode, type Design, type DNode, type Leaf } from '../data/design'
import { cambiaCampo, cambiaPatas, libreNueva, piezaDe, ponLibre, setDentro, setAltoCajon, setCubierta } from '../data/designEdit'
import { acomodoEn, cajasDuda, cambiaAcomodo, camposEspacio, dudasDe, dudasTexto, sinDuda, guardarEdicion, juntaEspacio, leerEdicion, listaPiezas, otraIgual, otroEspacio, quitaPieza, trasOtro } from './piezas'
import { DEFAULT_CONFIG } from '../data/quoter'
import { toDesign } from '../data/toDesign'

const hoja = (id: string, fill: Leaf['fill'], n = 1, mas: Partial<Leaf> = {}): Leaf => ({ kind: 'leaf', id, fill, n, ...mas })
const mueble = (root: DNode, mas: Partial<Design> = {}): BaseState => ({ key: DESIGN_KEY, values: { ancho: 1200, alto: 900, fondo: 450 }, opts: { esp: 15, mat: 'blanca', fondo: 'sobrepuesto', cantos: 'visibles', veta: false, cubierta: false, suave: false, iguales: 1, gola: false, estilo: 'A' }, design: { ...DEFAULT_DESIGN, v: 2, root, ...mas } } as unknown as BaseState)
const dos = () => mueble({ kind: 'split', id: 'g', dir: 'col', sizes: [null, null], parts: [hoja('a', 'cajones', 3), hoja('b', 'repisas', 2)] })
const n = (s: BaseState, id: string) => findNode(s.design!.root, id) as Leaf

describe('quitar y poner otra igual', () => {
  it('quita un cajón y los demás conservan su alto', () => {
    const s = dos(), f = { ...s, design: setAltoCajon(s.design!, 'a', 2, 250) }
    const r = quitaPieza(f, { node: 'a', part: 'cajon', i: 0 })!
    expect(r.ok).toBe(true); expect(n(r.base, 'a')).toMatchObject({ n: 2, altos: [null, 250] }); expect(acomodoDe(r.base).cajones).toBe(2)
  })
  it('el último cajón deja el espacio abierto', () => {
    const s = mueble(hoja('a', 'cajones', 1))
    expect(n(quitaPieza(s, { node: 'a', part: 'cajon', i: 0 })!.base, 'a').fill).toBe('abierto')
  })
  it('una repisa más y una menos', () => {
    const s = dos(), r = otraIgual(s, { node: 'b', part: 'repisa', i: 0 })!
    expect(n(r.base, 'b').n).toBe(3); expect(n(quitaPieza(r.base, r.ref)!.base, 'b').n).toBe(2)
  })
  it('quitar la división junta los dos espacios y se queda el que lleva algo', () => {
    const s = mueble({ kind: 'split', id: 'g', dir: 'col', sizes: [null, null], parts: [hoja('a', 'cajones', 3), hoja('b', 'abierto')] })
    const r = quitaPieza(s, { node: 'g', part: 'division', i: 0 })!
    expect(r.ok).toBe(true); expect(acomodoDe(r.base)).toMatchObject({ cajones: 3 }); expect(acomodoDe(r.base).regions).toHaveLength(1)
  })
  it('la cubierta y el fondo se quitan; el lateral no', () => {
    const s = dos(), c = { ...s, design: setCubierta(s.design!, s.design!.cubierta ?? { esp: 15, vuelo: { f: 0, i: 0, d: 0 } } as never, 15) }
    expect(quitaPieza(c, { part: 'cubierta' })!.base.design!.cubierta).toBeUndefined()
    expect(quitaPieza(s, { part: 'fondo' })!.base.design!.fondo).toBe(false)
    expect(quitaPieza(s, { part: 'lateral', i: 0 })).toBeUndefined()
  })
  it('lo que ya no cabe no se hace y dice por qué', () => {
    let s = mueble(hoja('a', 'cajones', 6))
    for (let i = 0; i < 40; i++) { const r = otraIgual(s, { node: 'a', part: 'cajon', i: 0 })!; if (!r.ok) { expect(r.base).toBe(s); expect(r.avisos.join('')).not.toBe(''); return } s = r.base }
    throw new Error('nunca dijo que no')
  })
  it('otro espacio igual queda pegado y todo sigue cabiendo', () => {
    const r = otroEspacio(dos(), 'a')
    expect(r.ok).toBe(true); expect(acomodoDe(r.base).regions).toHaveLength(3); expect(acomodoDe(r.base).cajones).toBe(6)
  })
  it('juntar deja un solo espacio', () => expect(acomodoDe(juntaEspacio(dos(), 'a').base).regions).toHaveLength(1))
})

describe('lista y medidas', () => {
  it('trae una entrada por pieza y todas se pueden abrir', () => {
    const s = dos(), l = listaPiezas(s, acomodoDe(s)), todas = l.flatMap((g) => g.piezas)
    expect(l.find((g) => g.grupo === 'Cajones')!.piezas).toHaveLength(3)
    expect(new Set(todas.map((p) => JSON.stringify([p.ref.part, p.ref.node, p.ref.i]))).size).toBe(todas.length)
    for (const p of todas) expect(piezaDe(s, p.ref), p.nombre).toBeDefined()
  })
  it('también patas, cubierta, puertas y divisiones se pueden elegir', () => {
    const s = cambiaPatas(conApoyo(mueble({ kind: 'split', id: 'g', dir: 'col', sizes: [null, null], parts: [hoja('a', 'puertas', 2), hoja('b', 'cajones', 2)] } as never, { zoclo: 0, cubierta: { mat: 'tablero', esp: 15, vuelo: { f: 20, i: 0, d: 0 } } as never }), 'madera'), 120), L = acomodoDe(s)
    const partes = new Set(listaPiezas(s, L).flatMap((g) => g.piezas.map((p) => p.ref.part)))
    for (const p of ['pata', 'cubierta', 'puerta', 'division', 'lateral', 'cajon', 'fondo'] as const) expect(partes.has(p), p).toBe(true)
  })
  it('el espacio da su ancho por dentro y, sin niveles, el alto del mueble', () => {
    const [a, b] = camposEspacio(dos(), 'b')
    expect(a).toMatchObject({ label: 'Ancho del espacio (por dentro)', node: 'b' }); expect(b.k).toBe('alto_total')
  })
})

describe('borrador por mueble', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('es de esa cotización y ese mueble, y no sirve si el mueble cambió', () => {
    const m = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) })
    guardarEdicion('q1', 'main', 'h1', dos())
    expect(leerEdicion('q1', 'main', 'h1').state?.design).toBeDefined(); expect(leerEdicion('q1', 'extra:0', 'h1')).toEqual({}); expect(leerEdicion('q1', 'main', 'h2')).toEqual({ viejo: true })
    guardarEdicion('q1', 'main', 'h1', undefined); expect(m.size).toBe(0)
  })
})

describe('los topes de los campos se pueden guardar', () => {
  it('«Cuántos cajones» descuenta los de alto fijo: su máximo cabe y uno más no', () => {
    const s = dos(), f = { ...s, design: setAltoCajon(s.design!, 'a', 0, 400) }, ref = { node: 'a', part: 'cajon' as const, i: 0 }
    const c = piezaDe(f, ref)!.campos.find((x) => x.k === 'cajones')!
    expect(c.max).toBeLessThan(piezaDe(s, ref)!.campos.find((x) => x.k === 'cajones')!.max)
    expect(cambiaCampo(f, c, c.max).ok).toBe(true)
    expect(cambiaCampo(f, { ...c, max: 99 }, c.max + 1).ok).toBe(false)
  })
  it('el alto total no baja de 10 cm, que es lo menos que se guarda', () => {
    const [, alto] = camposEspacio(mueble(hoja('a', 'abierto')), 'a')
    expect(alto).toMatchObject({ k: 'alto_total' }); expect(alto.min).toBeGreaterThanOrEqual(100)
  })
})

describe('lo que falta confirmar de una foto', () => {
  const conDudas = () => { const s = dos(); return { ...s, design: { ...s.design!, revisa: [{ id: 'g', que: 'El ancho no se dijo: confírmalo.' }, { id: 'b', que: 'No se ve adentro: puse lo normal.' }, { id: 'ya no está', que: 'x' }] } } }
  it('solo cuenta lo que todavía existe y se marca donde va', () => {
    const s = conDudas(), L = acomodoDe(s), cs = cajasDuda(s, L, 450)
    expect(dudasDe(s).map((d) => d.id)).toEqual(['g', 'b']); expect(dudasDe(dos())).toEqual([]); expect(dudasTexto([])).toBe('')
    const b = L.regions.find((r) => r.id === 'b')!
    expect(cs).toHaveLength(2); expect(cs[1]).toMatchObject({ x: b.x, w: b.w, h: b.h }); expect(cs[0].w).toBeGreaterThan(cs[1].w)
  })
  it('confirmar una deja las demás; confirmar todas no deja rastro ni cambia las piezas', () => {
    const s = conDudas(), una = sinDuda(s, dudasDe(s)[0])
    expect(dudasDe(una).map((d) => d.id)).toEqual(['b']); expect(sinDuda(s)).toEqual(dos()); expect(acomodoDe(una).boxes).toEqual(acomodoDe(s).boxes)
  })
})

describe('piezas sueltas y lo de atrás de las puertas', () => {
  it('poner una suelta, otra igual y quitarla', () => {
    const s = dos(), r = ponLibre(s, libreNueva(s, 'tabla'))
    expect(r.ok).toBe(true); expect(listaPiezas(r.base, acomodoDe(r.base)).find((g) => g.grupo === 'Piezas sueltas')?.piezas).toHaveLength(1)
    const otra = otraIgual(r.base, r.ref)!; expect(otra.ok).toBe(true); expect(otra.base.design!.libres).toHaveLength(2)
    expect(quitaPieza(quitaPieza(otra.base, otra.ref)!.base, r.ref)!.base.design!.libres ?? []).toHaveLength(0)
  })
  it('lo de adentro se edita con las medidas de su hueco', () => {
    const s = mueble(hoja('p', 'puertas', 2)), r = cambiaAcomodo(s, undefined, (d) => setDentro(d, 'p', 'repisas', 3), 13)
    expect(r.ok).toBe(true); expect(acomodoEn(r.base)?.root.id).toBe('p')
    const a = acomodoDe(r.base).adentro[0]; expect(a).toBeDefined(); expect(camposEspacio(r.base, a.id, 13).length).toBeGreaterThan(0)
  })
})

describe('frentes de atrás de una puerta', () => {
  it('el cajón de adentro de un ropero no enseña su jaladera cerrado; el de un buró sí', () => {
    const cajones = (key: string, v: Record<string, number> = {}) => { const t = templateOf(key), d = toDesign({ key, values: { ...defaultValues(t), ...v }, opts: defaultOpts(DEFAULT_CONFIG, t) }); if ('no' in d) throw new Error(d.no); const b = acomodoDe(d.base).boxes; return b.filter((x) => x.drawer).map((x) => trasOtro(b, x)) }
    expect(cajones('ropero', { cajones: 3, puertas: 2 })).toEqual([true, true, true])
    const b = cajones('buro'); expect(b.length).toBeGreaterThan(0); expect(b).not.toContain(true)
  })
})

describe('accesorios en la lista y al quitar o repetir piezas', () => {
  const acc = (id: string, k: string, i?: number) => ({ id, k, ...(i != null && { i }) })
  const con = (): BaseState => { const s = mueble({ kind: 'split', id: 'g', dir: 'col', sizes: [null, null], parts: [hoja('a', 'cajones', 3, { jalas: [{ k: 'concha' }, null, { k: 'arco' }], acc: [acc('cu', 'cubiertero', 2)] }), hoja('b', 'abierto', 1, { acc: [acc('bo', 'bote')] })] }); return { ...s, values: { ...s.values, fondo: 550 } } }
  it('salen en su grupo, una vez cada uno, aunque vayan dentro de un cajón', () => {
    const s = con(), L = acomodoDe(s, DEFAULT_CONFIG)
    expect(L.faltas).toEqual([])
    const g = listaPiezas(s, L, DEFAULT_CONFIG).find((x) => x.grupo === 'Accesorios')!
    expect(g.piezas.map((p) => p.ref.node).sort()).toEqual(['bo', 'cu'])
    expect(listaPiezas(dos(), acomodoDe(dos()), DEFAULT_CONFIG).some((x) => x.grupo === 'Accesorios')).toBe(false)
  })
  it('quitar un cajón deja a los demás con su jaladera y lo que llevan', () => {
    const r = quitaPieza(con(), { node: 'a', part: 'cajon', i: 0 }, DEFAULT_CONFIG)!, h = n(r.base, 'a')
    expect(r.ok).toBe(true)
    expect(h.n).toBe(2); expect(h.jalas?.[1]).toMatchObject({ k: 'arco' }); expect(h.jalas?.[0] ?? null).toBeNull()
    expect(h.acc).toMatchObject([{ k: 'cubiertero', i: 1 }])
  })
  it('se quita solo ese accesorio, y otro igual se pone solo si cabe', () => {
    const s = con(), ref = { node: 'bo', part: 'accesorio' as const, i: 0 }, q = quitaPieza(s, ref, DEFAULT_CONFIG)!
    expect(q.ok).toBe(true); expect(n(q.base, 'b').acc ?? []).toHaveLength(0); expect(n(q.base, 'a').acc).toHaveLength(1)
    let x = otraIgual(s, ref, DEFAULT_CONFIG)!, veces = 0
    while (x.ok && veces++ < 12) { expect(acomodoDe(x.base, DEFAULT_CONFIG).ok).toBe(true); x = otraIgual(x.base, x.ref, DEFAULT_CONFIG)! }
    expect(veces).toBeLessThan(12); expect(x.avisos).toEqual(['Ya no cabe otro igual.'])
  })
})
