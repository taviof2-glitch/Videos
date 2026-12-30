// Editar un mueble tocando sus piezas en el 3D: qué se le puede cambiar a cada una, entre qué medidas, y cómo queda.
// Puro: cada función regresa un diseño o un mueble nuevo. Nunca se cambia una pieza de corte: se cambia el espacio, el cajón o el mueble y
// de ahí salen juntos el 3D, el despiece y el precio (`layoutDesign`). Medidas en mm.
import { conTope, HOJA_ALTO, MALETERO_MM } from './altos'
import { acomodoDe, altosDe, CLOSET_POR_METRO, conApoyo, conPatas, CUBIERTA_LABEL, CUERPO_MIN, patasDe, type BaseState, type CubiertaTipo, type Extra, type Taller } from './bases'
import { accDe, FUENTE, jalaDe, JALADERAS, LED, type Jala } from './accesorios'
import {
  ALTO_TUBO, alturasRepisa, alturasTubo, anclaDe, CAJON_MIN, cuantasLibre, DEFAULT_DESIGN, DESIGN_KEY, accsTodos, cambiaAcc, conLoDe, cuantosAcc, cuantosFrentes, disenoCuerpo, dragDivider, duenoAcc, enFrente, frentesDe, conFrentes, jaladeraDe, mismaRef, pideAcc,  ESPACIO_MIN, estira, findNode, gruesoCubierta, gruesoLibre, gruesoRepisa, internos, leaf, MARCO, parentOf, puertasDe,
  RIEL_FONDO, seEnciman, sinJalas, setFill, split, tubosDe, type Acc, type Ancla, type Box, type BoxRef, type Cubierta, type Cuerpo, type Design, type DesignLayout, type DNode, type Fill, type Leaf, type Parte, type PiezaLibre, type Split,
  trasDe,
  altoCaja, cabeATope, CAJON, conFrentesEn, setCaja,
} from './design'

/** La holgura del cajón sola, como se pasaba antes, o todo lo de «Mis costos» que cambia medidas (también la regla de las corredizas). */
export type Holgura = number | Taller
const taller = (h?: Holgura): Taller | undefined => (typeof h === 'number' ? (h ? { holgCajon: h } : undefined) : h)

// ── Cambios al diseño ───────────────────────────────────────────────────────────────────────────────────────────────
const cambia = (n: DNode, id: string, fn: (x: DNode) => DNode): DNode => (n.id === id ? fn(n) : n.kind === 'split' ? { ...n, parts: n.parts.map((p) => cambia(p, id, fn)) } : n.dentro ? { ...n, dentro: cambia(n.dentro, id, fn) } : n)
const enHoja = (d: Design, id: string, fn: (x: Leaf) => Leaf): Design => ({ ...d, v: 2, root: cambia(d.root, id, (x) => (x.kind === 'leaf' ? fn(x) : x)) })
const lista = (l: (number | null)[] | undefined, k: number) => Array.from({ length: k }, (_, i) => l?.[i] ?? null)
/** Alguna parte tiene que absorber lo que queda: si todas quedaron fijas se suelta la de junto. */
const suelta = (l: (number | null)[], i: number) => { if (l.length > 1 && !l.includes(null)) l[i + 1 < l.length ? i + 1 : i - 1] = null; return l }
const cuantos = (n: Leaf) => Math.max(1, Math.round(n.n))

/** Fija el alto del frente de un cajón (`i` = de abajo hacia arriba); null = que se reparta. Con uno solo no hace nada: mide lo que su espacio. */
export function setAltoCajon(d: Design, id: string, i: number, mm: number | null): Design {
  const n = findNode(d.root, id)
  if (n?.kind !== 'leaf' || n.fill !== 'cajones' || i < 0 || i >= cuantos(n) || cuantos(n) === 1) return d
  const altos = lista(n.altos, cuantos(n))
  altos[i] = mm && mm > 0 ? Math.round(mm) : null
  suelta(altos, i)
  return enHoja(d, id, ({ altos: _a, ...x }) => ({ ...x, ...(altos.some((a) => a != null) && { altos }) }))
}
/** Fija a qué altura va una repisa (del piso de su espacio a su cara de abajo); null = que se reparta. */
export function setAlturaRepisa(d: Design, id: string, i: number, mm: number | null): Design {
  const n = findNode(d.root, id)
  if (n?.kind !== 'leaf' || n.fill !== 'repisas' || i < 0 || i >= cuantos(n)) return d
  const pos = lista(n.pos, cuantos(n))
  pos[i] = mm != null && mm >= 0 ? Math.round(mm) : null
  return enHoja(d, id, ({ pos: _p, ...x }) => ({ ...x, ...(pos.some((a) => a != null) && { pos }) }))
}
/** Fija el ancho de una columna o el alto de un nivel (por dentro, `id` = la parte); null = que se reparta. A diferencia de `setSize`, la medida escrita siempre se cumple: si las demás ya eran fijas, se suelta la de junto. */
export function setEspacio(d: Design, id: string, mm: number | null): Design {
  const p = parentOf(d.root, id)
  if (!p) return d
  const i = p.parts.findIndex((x) => x.id === id), sizes = lista(p.sizes, p.parts.length)
  sizes[i] = mm && mm > 0 ? Math.round(mm) : null
  suelta(sizes, i)
  return { ...d, root: cambia(d.root, p.id, (x) => (x.kind === 'split' ? { ...x, sizes } : x)) }
}
/** Cuántas puertas lleva un espacio. Al ponerlas, las repisas o el tubo que había quedan atrás; al quitarlas (0), quedan a la vista. */
export function setPuertas(d: Design, id: string, k: number): Design {
  const n = findNode(d.root, id)
  if (n?.kind !== 'leaf') return d
  const q = Math.max(0, Math.round(k)), hay = puertasDe(n) > 0
  if (!q) return !hay ? d : { ...d, root: cambia(d.root, id, () => (n.dentro ? ({ ...n.dentro, id } as DNode) : leafCon(id, 'abierto'))) }
  const dentro = hay ? n.dentro : n.fill === 'repisas' || n.fill === 'tubo' || n.fill === 'tubo2' || (n.fill === 'abierto' && n.acc?.length) ? { ...n, id: leaf().id } : undefined
  return { ...d, ...((dentro || q > 2) && { v: 2 as const }), root: cambia(d.root, id, () => conLoDe(hay ? n : leaf(), { ...leafCon(id, q === 1 ? 'puerta' : 'puertas', q > 2 ? q : 0), ...(dentro && { dentro }), ...(hay && { ...(n.corrediza && q > 1 && { corrediza: true as const }), ...(n.abatible && { abatible: true as const }), ...(n.vidrio && { vidrio: true as const }) }) })) }
}
const leafCon = (id: string, fill: Leaf['fill'], n = 0): Leaf => ({ id, kind: 'leaf', fill, n })
/** Cuántas repisas lleva un espacio, a la vista o atrás de sus puertas. 0 = ninguna. */
export function setRepisas(d: Design, id: string, k: number): Design {
  const n = findNode(d.root, id), q = Math.max(0, Math.round(k))
  if (n?.kind !== 'leaf') return d
  if (!puertasDe(n)) return q ? setFill(d, id, 'repisas', q) : setFill(d, id, 'abierto')
  if (n.dentro) return q ? setFill(d, n.dentro.id, 'repisas', q) : n.dentro.kind === 'leaf' && n.dentro.acc?.length ? setFill(d, n.dentro.id, 'abierto') : enHoja(d, id, ({ dentro: _d, ...x }) => x)
  return q ? enHoja(d, id, (x) => ({ ...x, dentro: leaf('repisas', q) })) : d
}
/** Cómo abren las puertas de un espacio: con bisagras a los lados, corredizas (mínimo dos hojas) o hacia arriba con pistones. */
export type Abre = 'normal' | 'corrediza' | 'arriba'
export const abreDe = (n: Leaf): Abre => (n.corrediza && n.fill === 'puertas' ? 'corrediza' : n.abatible ? 'arriba' : 'normal')
export function setAbre(d: Design, id: string, a: Abre): Design {
  const n = findNode(d.root, id)
  if (n?.kind !== 'leaf' || !puertasDe(n)) return d
  return enHoja(d, id, ({ corrediza: _c, abatible: _a, vidrio, ...x }) => ({ ...x, ...(a === 'corrediza' ? { fill: 'puertas' as const, n: x.fill === 'puerta' ? 0 : x.n, corrediza: true as const } : { ...(vidrio && a === 'normal' && { vidrio }), ...(a === 'arriba' && { abatible: true as const }) }) }))
}
/** Puertas o repisas de vidrio en lugar de tablero. */
export const setVidrio = (d: Design, id: string, si: boolean): Design => enHoja(d, id, ({ vidrio: _v, ...x }) => ({ ...x, ...(si && (puertasDe(x) > 0 || x.fill === 'repisas') && { vidrio: true as const }) }))
/** Qué va atrás de las puertas de un espacio; 'abierto' = nada. Los cajones van con su frente metido. También acepta un acomodo completo. */
export function setDentro(d: Design, id: string, que: Fill | DNode, n = 0): Design {
  const x = findNode(d.root, id)
  if (x?.kind !== 'leaf' || !puertasDe(x)) return d
  return enHoja(d, id, ({ dentro: v, ...y }) => {
    const nuevo = typeof que === 'string' ? leaf(que, n || (que === 'repisas' ? 2 : que === 'cajones' ? 3 : 0)) : que, r = typeof que === 'string' && v?.kind === 'leaf' ? conLoDe(v, nuevo as Leaf) : nuevo
    return { ...y, ...((que !== 'abierto' || (r as Leaf).acc) && { dentro: internos(r) }) }
  })
}
/** Fija a qué altura va un tubo (del piso de su espacio a su cara de abajo; `i` = de arriba hacia abajo); null = donde siempre. */
export function setAlturaTubo(d: Design, id: string, i: number, mm: number | null): Design {
  const n = findNode(d.root, id)
  if (n?.kind !== 'leaf' || i < 0 || i >= tubosDe(n)) return d
  const pos = lista(n.pos, tubosDe(n))
  pos[i] = mm != null && mm >= 0 ? Math.round(mm) : null
  return enHoja(d, id, ({ pos: _p, ...x }) => ({ ...x, ...(pos.some((a) => a != null) && { pos }) }))
}
/** Cuántos tubos lleva un espacio; 0 = queda abierto. Al cambiar cuántos son, se vuelven a repartir. */
export const setTubos = (d: Design, id: string, k: number): Design => enHoja(d, id, (x) => conLoDe(x, leafCon(x.id, k < 1 ? 'abierto' : k < 2 ? 'tubo' : 'tubo2', k > 2 ? Math.round(k) : 0)))
/** Dónde va el maletero: atrás de las puertas si tapan todo el mueble; si no, arriba de todo. */
const maleteroDe = (n: DNode): Split | undefined => (n.kind === 'leaf' ? n.dentro && maleteroDe(n.dentro) : n.maletero ? n : (n.dir === 'col' ? n.parts : n.parts.slice(0, 1)).map(maleteroDe).find(Boolean))
/** Lo de hasta arriba de cada columna: en las divididas a lo ancho, cada una; en las de niveles, el primero. */
const enLoAlto = (n: DNode, fn: (x: DNode) => DNode): DNode => (n.kind === 'leaf' ? fn(n) : { ...n, parts: n.parts.map((p, i) => (n.dir === 'col' || !i ? enLoAlto(p, fn) : p)) })
const algunaAlta = (n: DNode): boolean => (n.kind === 'leaf' ? puertasDe(n) > 0 : (n.dir === 'col' ? n.parts : n.parts.slice(0, 1)).some(algunaAlta))
/** Pone (de `alto` mm por dentro) o quita la repisa del maletero, a todo lo ancho; si cada columna lleva sus puertas, atrás de cada una. Al quitarla se queda lo de abajo. */
export function setMaletero(d: Design, si: boolean, alto = MALETERO_MM): Design {
  const hay = maleteroDe(d.root)
  if (!!hay === si) return d
  if (hay) {
    let root = d.root
    for (let m: Split | undefined = hay; m; m = maleteroDe(root)) { const x = m; root = cambia(root, x.id, () => { const [, ...r] = x.parts; return r.length === 1 ? r[0] : { ...x, maletero: undefined, parts: r, sizes: x.sizes.slice(1) } }) }
    return { ...d, root }
  }
  const con = (n?: DNode): Split => ({ ...split('row', [leaf(), n ?? leaf()], [alto, null]), maletero: true })
  if (d.root.kind === 'split' && algunaAlta(d.root)) return { ...d, v: 2, root: enLoAlto(d.root, (x) => (x.kind === 'leaf' && puertasDe(x) ? { ...x, dentro: con(x.dentro) } : con(x))) }
  return { ...d, v: 2, root: d.root.kind === 'leaf' && puertasDe(d.root) ? { ...d.root, dentro: con(d.root.dentro) } : con(d.root) }
}
/** ¿El maletero va aparte, con sus propias puertas? */
export const maleteroAparte = (d: Design): boolean => d.root.kind === 'split' && !!d.root.maletero && algunaAlta(d.root.parts[0])
/** Le pone sus propias puertas al maletero (si no llevaba, se le hace uno de 50 cm) o regresa a la puerta completa. */
export function setAparte(d: Design, si: boolean, ancho: number): Design {
  if (maleteroAparte(d) === si) return d
  const r = d.root
  if (!si) {
    const { parts: [, ...abajo], sizes } = r as Split, uno = abajo.length === 1 ? abajo[0] : { ...(r as Split), maletero: undefined, parts: abajo, sizes: sizes.slice(1) }, alto = sizes[0] ?? MALETERO_MM
    return setMaletero({ ...d, root: uno }, true, alto)
  }
  const hay = maleteroDe(r), alto = hay?.sizes[0] ?? MALETERO_MM, abajo = setMaletero(d, false).root
  // Tantas como abajo, una sobre otra; con corredizas o sin puertas abajo, de unos 60 cm.
  const cuenta = (n: DNode): number => (n.kind === 'split' ? n.parts.reduce((a, p) => a + cuenta(p), 0) : n.corrediza ? 0 : puertasDe(n)), k = cuenta(abajo) || Math.max(1, Math.round(ancho / 600))
  // Con columnas de distinto ancho, cada puerta de arriba cae sobre las de abajo.
  if (abajo.kind === 'split' && abajo.dir === 'col') {
    const de = (n: DNode): number => (n.kind === 'leaf' ? (n.corrediza ? 0 : puertasDe(n)) : n.dir === 'row' ? de(n.parts[0]) : 0), ks = abajo.parts.map(de)
    if (ks.every((q) => q > 0)) return { ...d, v: 2, root: { ...split('row', [split('col', ks.map((q) => leaf(q === 1 ? 'puerta' : 'puertas', q > 2 ? q : 0)), [...abajo.sizes]), abajo], [alto, null]), maletero: true } }
  }
  return { ...d, v: 2, root: { ...split('row', [leafCon('', k === 1 ? 'puerta' : 'puertas', k > 2 ? k : 0), abajo], [alto, null]), maletero: true } }
}
/** Lo de la caja: con o sin base, qué lleva arriba, traseras para la pared y patas niveladoras. */
export const setCasco = (d: Design, x: { base?: boolean; arriba?: 'techo' | 'amarres' | 'abierto'; traseras?: number; niveladoras?: number }): Design => {
  const { sinBase, arriba, armado, ...r } = d, arr = x.arriba ?? arriba ?? 'techo', { traseras: t0, niveladoras: n0, ...a } = armado ?? { fondo: 'sobrepuesto' as const }, t = x.traseras ?? t0 ?? 0, n = x.niveladoras ?? n0 ?? 0
  return { ...r, v: 2, ...(!(x.base ?? !sinBase) && { sinBase: true as const }), ...(arr !== 'techo' && { arriba: arr }), ...((armado || t || n) && { armado: { ...a, ...(t > 0 && { traseras: (t > 1 ? 2 : 1) as 1 | 2 }), ...(n > 0 && { niveladoras: Math.round(n) }) } }) }
}

/**
 * La de arriba y la de abajo iguales, a todo lo ancho, y los costados entre ellas. El mueble queda del ancho completo de su cubierta: lo que
 * volaba a los lados pasa a ser del mueble y sus espacios se reparten sobre esa medida.
 */
export function setATope(s: BaseState, si: boolean): BaseState {
  const d = s.design ?? DEFAULT_DESIGN
  if (d.sinCaja) return { ...s, design: { ...d, cuerpos: d.cuerpos?.map((c) => { const { aTope: _t, ...x } = c.design; return { ...c, design: { ...x, ...(si && { aTope: true as const }) } } }) } }
  if (!si) { const { aTope: _t, ...r } = d; return { ...s, design: r } }
  const c = d.cubierta, mas = c?.mat === 'tablero' ? c.vuelo.i + c.vuelo.d : 0
  return { ...s, values: { ...s.values, ancho: s.values.ancho + mas }, design: { ...d, v: 2, aTope: true, ...(mas > 0 && { cubierta: { ...c!, vuelo: { ...c!.vuelo, i: 0, d: 0 } } }) } }
}

/** Va por metro como clóset sin contar si va empotrado. */
const esCloset = (d?: Design) => CLOSET_POR_METRO.includes(d?.origen?.key ?? '')
/** Se puede empotrar: los clósets y lo que él arma desde cero de buen alto. */
export const cabeEmpotrar = (s: BaseState): boolean => { const d = s.design ?? DEFAULT_DESIGN; return !d.sinCaja && !d.empotrado?.banco && (!!d.empotrado || esCloset(d) || (!d.origen && altosDe(s).total >= 1500)) }
/** Lo hace empotrado (solo su marco; las paredes son las de la casa) o le regresa su caja como estaba. Mide lo mismo por fuera. */
export function setEmpotrado(s: BaseState, si: boolean): BaseState {
  const d = s.design ?? DEFAULT_DESIGN
  if (!!d.empotrado === si) return s
  // Sigue siendo un clóset: con sus paredes también se cobra por metro.
  if (!si) { const { empotrado, sinBase: _b, arriba: _a, armado: _r, cubierta: _c, ...r } = d, { apoyo, patas, ...antes } = empotrado!.antes, x: BaseState = { ...s, ...(!s.opts.cobro && conTope(s.opts.tv) && { opts: { ...s.opts, cobro: 'metro' as const } }), design: { ...r, ...antes } }; return !apoyo ? x : apoyo === 'madera' && patas ? conPatas(x, x.values.alto, patas) : conApoyo(x, apoyo) }
  const { sinBase, arriba, armado, cubierta, zoclo, fondo, ...r } = d
  const antes = { zoclo, fondo, ...(sinBase && { sinBase }), ...(arriba && { arriba }), ...(armado && { armado }), ...(cubierta && { cubierta }), ...(s.opts.apoyo && s.opts.apoyo !== 'normal' && { apoyo: s.opts.apoyo }), ...(patasDe(s) > 0 && { patas: patasDe(s) }) }
  return { ...(s.opts.apoyo && s.opts.apoyo !== 'normal' ? conApoyo(s, 'normal') : s), key: DESIGN_KEY, design: { ...r, v: 2, zoclo: 0, fondo: false, sinBase: true, empotrado: { marco: MARCO, antes } } }
}

// ── LED y lo demás que no es tablero ────────────────────────────────────────────────────────────────────────────────
type ExtraDe = NonNullable<Design['extras']>[number]
/** Los extras de un mueble del catálogo para su diseño: crecen con el ancho (los que van por metro o por pieza de LED) o con el frente (m²). */
export const extrasDe = (xs: Extra[] | undefined, W: number, H: number): ExtraDe[] => (xs ?? []).map((x) => ({ ...x, ...(x.unit === 'm²' ? { de: { area: W * H } } : x.unit === 'metros' || x.name === FUENTE ? { de: { ancho: W } } : {}) }))
/** Metros de luz LED (0 = sin luz), con una fuente por cada 5 m. Al cambiar el ancho del mueble cambian en proporción. */
export function setLed(d: Design, metros: number, W: number): Design {
  const { extras, ...r } = d, otros = (extras ?? []).filter((x) => x.name !== LED && x.name !== FUENTE), m = Math.max(0, metros)
  const todo: ExtraDe[] = [...otros, ...(m ? [{ name: LED, qty: m, unit: 'metros' as const, price: 'ledML' as const, hours: 'hLed' as const, de: { ancho: W } }, { name: FUENTE, qty: Math.max(1, Math.ceil(m / 5)), unit: 'piezas' as const, price: 'ledFuente' as const, de: { ancho: W } }] : [])]
  return { ...r, v: 2, ...(todo.length && { extras: todo }) }
}

/** Grueso de fábrica de cada cubierta comprada (mm). */
export const CUBIERTA_ESP: Record<CubiertaTipo, number> = { post: 30, piedra: 20, solido: 20 }
/** Pone, cambia o quita (null) la cubierta. Al cambiar de material se conserva lo que vuela. */
export function setCubierta(d: Design, c: Partial<Cubierta> | null, esp: number): Design {
  if (!c) { const { cubierta: _c, ...x } = d; return x }
  const antes = d.cubierta, mat = c.mat ?? antes?.mat ?? 'tablero'
  const v = { ...(antes?.vuelo ?? { f: 20, i: 0, d: 0 }), ...c.vuelo }, mm = (x: number) => Math.max(0, Math.round(x) || 0)
  return { ...d, v: 2, cubierta: { mat, esp: c.esp ?? (antes?.mat === mat ? antes.esp : mat === 'tablero' ? esp : CUBIERTA_ESP[mat]), vuelo: { f: mm(v.f), i: mm(v.i), d: mm(v.d) } } }
}
export const setZoclo = (d: Design, mm: number): Design => ({ ...d, zoclo: Math.max(0, Math.round(mm) || 0) })

// ── Lo menos que puede medir ────────────────────────────────────────────────────────────────────────────────────────
/** Lo que piden varias partes: las fijas lo suyo y las automáticas, que siempre son iguales, lo de la más exigente cada una. */
const pide = (min: number[], fijas: (number | null)[]) => { const autos = min.filter((_, i) => fijas[i] == null); return fijas.reduce<number>((a, x) => a + (x ?? 0), 0) + (autos.length ? autos.length * Math.max(...autos) : 0) }
/** Lo menos que puede medir un espacio (mm) a lo ancho o a lo alto con lo que lleva y sus medidas fijas. */
export function minimoDe(n: DNode, dir: 'col' | 'row', esp: number, dentro = false): number {
  if (n.kind === 'split') {
    const m = n.parts.map((p) => minimoDe(p, dir, esp, dentro))
    if (n.dir !== dir) return Math.max(...m)
    const f = lista(n.sizes, n.parts.length)
    if (!f.includes(null)) f[f.length - 1] = null
    return pide(m, f) + esp * (m.length - 1)
  }
  const k = cuantos(n), corre = abreDe(n) === 'corrediza'
  // Los accesorios piden lo suyo; los de una puerta o un cajón, por cada uno.
  const acc = (n.acc ?? []).reduce((q, a) => { const it = accDe(a.k); if (!it) return q; const m = pideAcc(a, it); return Math.max(q, dir === 'row' ? (n.fill === 'cajones' ? 0 : m.h) : it.va === 'cajon' ? m.w + 26 + 2 * esp : it.va === 'frente' && n.fill !== 'cajones' ? puertasDe(n) * (m.w + 3) - esp + 3 : m.w) }, 0)
  const adentro = Math.max(acc, n.dentro ? minimoDe(n.dentro, dir, esp, dentro) : 0)
  if (dir === 'col') return Math.max(ESPACIO_MIN, adentro, n.fill === 'cajones' ? 86 + 2 * esp : corre ? puertasDe(n) * 200 : puertasDe(n) * 123 - esp + 3 + (dentro ? esp + puertasDe(n) - 1 : 0))
  if (corre) return Math.max(260, adentro)
  // El frente del cajón tapa por lo menos medio grueso de arriba y de abajo, menos si arriba va la cubierta.
  if (n.fill === 'cajones') { const a = lista(n.altos, k); if (!a.includes(null)) a[k - 1] = null; return a.reduce<number>((s, x) => s + (x ?? CAJON_MIN), 0) + 3 * (k - 1) + (dentro ? 6 : 4 - (n.interno ? 0 : Math.floor(esp / 2))) }
  if (n.fill === 'repisas') { const p = lista(n.pos, k), j = p.reduce<number>((q, x, i) => (x != null ? i : q), -1); return Math.max(ESPACIO_MIN, adentro, (j < 0 ? 0 : p[j]! + gruesoRepisa(n, esp)) + (k - 1 - j) * (gruesoRepisa(n, esp) + 1) + 1) }
  const t = tubosDe(n)
  if (t && (n.pos || t > 2)) { const cabe = (h: number) => alturasTubo(n, h).every((y, i, a) => y >= 0 && y + ALTO_TUBO <= (i ? a[i - 1] : h)); let h = 200; while (h < 6000 && !cabe(h)) h += 5; return h }
  return Math.max(t ? 200 : ESPACIO_MIN, adentro)
}
/** Lo que pide de fondo lo que lleva adentro (mm); `riel` = lo que ya le quitó una corrediza. */
function fondoDe(n: DNode, d: Design, esp: number, riel = 0): number {
  if (n.kind === 'split') return Math.max(...n.parts.map((p) => fondoDe(p, d, esp, riel)))
  const atras = Math.max(d.armado && d.fondo && d.armado.fondo === 'embutido' ? 22 : 0, d.armado?.traseras ? esp : 0)
  if (n.fill === 'cajones') return 250 + (d.armado ? atras : Math.max(20, atras)) + 20 + riel + (d.frentes === 'dentro' || (d.frentes && riel) ? esp : 0) + (d.frentes ? Math.max(0, CAJON.menosFondo - 20 - atras) : 0)
  const corre = abreDe(n) === 'corrediza' ? RIEL_FONDO : riel
  const acc = (n.acc ?? []).reduce((q, a) => { const it = accDe(a.k); return it && it.va !== 'frente' ? Math.max(q, pideAcc(a, it).d + atras + corre) : q }, 0)
  return Math.max(100, acc, corre ? atras + corre + 100 : 0, n.dentro ? fondoDe(n.dentro, d, esp, corre) : 0)
}
/** Entre uno que no cabe y uno que sí, el último que sí (de 1 en 1 mm). */
function limite(cabe: (v: number) => boolean, mal: number, bien: number): number {
  if (cabe(mal)) return mal
  while (Math.abs(mal - bien) > 1) { const m = Math.round((mal + bien) / 2); if (cabe(m)) bien = m; else mal = m }
  return bien
}
/** Lleva piezas sueltas u otros cuerpos: lo que puede medir depende de que no choquen, y se prueba. */
const suelto = (d?: Design) => !!(d?.libres?.length || d?.cuerpos?.length)
const cabeCon = (s: BaseState, holg?: Holgura) => (k: 'ancho' | 'alto' | 'fondo') => (v: number) => { const L = acomodoDe({ ...s, design: alDia(s), values: { ...s.values, [k]: v } }, taller(holg)); return L.ok && !L.faltas.length }
/** Lo menos que mide un mueble del diseñador (mm), con patas el alto: con menos no se guarda (ver `fieldIssues`). */
const ALTO_MIN = 100, ANCHO_MIN = 150
/** Lo menos que puede medir el mueble por fuera sin cubierta volada (mm): `cuerpo` sin patas. */
export function minimos(s: BaseState, holgCajon?: Holgura): { ancho: number; cuerpo: number; fondo: number } {
  const d = s.design ?? DEFAULT_DESIGN, e = s.opts.esp, z = patasDe(s) || d.sinBase ? 0 : d.zoclo, techo = d.cubierta?.mat === 'tablero' || d.arriba === 'abierto' ? 0 : e, base = d.sinBase ? 0 : e, tras = trasDe(d).reduce((a, t) => a + t.h, 0)
  const bajo = patasDe(s) ? CUERPO_MIN : ALTO_MIN
  const m = d.sinCaja ? { ancho: ANCHO_MIN, cuerpo: bajo, fondo: 20 } : {
    ancho: Math.max(ANCHO_MIN, Math.ceil(minimoDe(d.root, 'col', e, d.frentes === 'dentro') + 2 * e)), cuerpo: Math.max(bajo, Math.ceil(Math.max(tras, minimoDe(d.root, 'row', e, d.frentes === 'dentro')) + base + techo + z + gruesoCubierta(d.cubierta, e))),
    fondo: Math.max(fondoDe(d.root, d, e), d.arriba === 'amarres' ? 90 : 0, d.empotrado ? d.empotrado.marco + 150 : 0),
  }
  for (const a of d.acc ?? []) { const it = accDe(a.k), p = it && pideAcc(a, it); if (p) { m.ancho = Math.max(m.ancho, p.w + (a.k === 'tarja' && !d.sinCaja ? 2 * e : 0)); m.fondo = Math.max(m.fondo, it.abajo?.fondo ?? p.d) } }
  if (!suelto(d)) return m
  const prueba = cabeCon(s, holgCajon), { ancho, alto, fondo } = s.values
  return { ancho: limite(prueba('ancho'), Math.min(m.ancho, ancho), ancho), cuerpo: limite(prueba('alto'), Math.min(m.cuerpo, alto), alto), fondo: limite(prueba('fondo'), Math.min(m.fondo, fondo), fondo) }
}

// ── Piezas sueltas y otros cuerpos ──────────────────────────────────────────────────────────────────────────────────
type Eje = 'x' | 'y' | 'z'
const EJES: Eje[] = ['x', 'y', 'z'], LARGO = { x: 'w', y: 'h', z: 'd' } as const, MIDE = { x: 'ancho', y: 'alto', z: 'fondo' } as const
/** El diseño con sus piezas sueltas y cuerpos en las medidas de hoy: así se les puede cambiar lo suyo. */
export const alDia = (s: BaseState): Design => estira(s.design ?? DEFAULT_DESIGN, s.values.ancho || 1000, s.values.alto || 1000, s.values.fondo || 500)
/** Cuánto se puede mover o crecer `mias` hacia cada lado de un eje antes de topar con otra pieza o salirse. */
function lugar(s: BaseState, mias: Omit<Box, 'name' | 'role'>[], otras: Box[], k: Eje): [number, number] {
  const p = patasDe(s), M = { x: [0, s.values.ancho], y: [p, p + s.values.alto], z: [0, s.values.fondo] }[k], l = LARGO[k], [a, b] = EJES.filter((x) => x !== k)
  const cruza = (m: Omit<Box, 'name' | 'role'>, o: Box, q: Eje) => Math.min(m[q] + m[LARGO[q]], o[q] + o[LARGO[q]]) - Math.max(m[q], o[q]) > 0.4
  let menos = Infinity, mas = Infinity
  for (const m of mias) {
    menos = Math.min(menos, m[k] - M[0]); mas = Math.min(mas, M[1] - m[k] - m[l])
    for (const o of otras) if (o.role !== 'fondo' && cruza(m, o, a) && cruza(m, o, b)) { if (o[k] + o[l] / 2 < m[k] + m[l] / 2) menos = Math.min(menos, m[k] - o[k] - o[l]); else mas = Math.min(mas, o[k] - m[k] - m[l]) }
  }
  return [Math.max(0, menos), Math.max(0, mas)]
}
const anclaCuerpo = (s: BaseState, c: Cuerpo | PiezaLibre, k: Eje): Ancla => c.ancla?.[k] ?? anclaDe(c[k], c[LARGO[k]], s.values[MIDE[k]])
/** Al cambiar de tamaño se queda quieto el lado del que está agarrada. */
const crece = <T extends Cuerpo | PiezaLibre>(s: BaseState, c: T, k: Eje, l: number): T => { const an = anclaCuerpo(s, c, k), dif = c[LARGO[k]] - l; return { ...c, [LARGO[k]]: l, [k]: c[k] + (an === 'f' ? dif : an === 'c' ? dif / 2 : 0) } }
/** Hasta cuánto puede crecer en ese eje con lo que tiene junto. */
const tope = (s: BaseState, c: Cuerpo | PiezaLibre, k: Eje, [menos, mas]: [number, number]) => { const an = anclaCuerpo(s, c, k); return c[LARGO[k]] + (an === 'f' ? menos : an === 'c' ? 2 * Math.min(menos, mas) : mas) }
/** Un cuerpo visto como un mueble solo, para editarlo con lo mismo. */
export function muebleDe(s: BaseState, c: Cuerpo): BaseState {
  const { patas: _p, ...opts } = s.opts
  return { key: DESIGN_KEY, values: { ancho: c.w, alto: c.h, fondo: c.d }, opts: { ...opts, apoyo: 'normal' }, design: disenoCuerpo(c, patasDe(s)) }
}
/** El mueble con ese cuerpo cambiado. */
function conCuerpo(s: BaseState, id: string, sub: BaseState): BaseState {
  const d = alDia(s)
  return { ...s, design: { ...d, v: 2, cuerpos: d.cuerpos!.map((c) => (c.id !== id ? c : EJES.reduce((x, k) => crece(s, x, k, sub.values[MIDE[k]]), { ...c, design: { ...sub.design!, zoclo: patasDe(s) > 0 && c.y < 1 ? c.design.zoclo : sub.design!.zoclo } }))) } }
}
const ANCHO_MAX = 6000, ALTO_MAX = 3000, FONDO_MAX = 3000, MAXIMO = { ancho: ANCHO_MAX, alto: ALTO_MAX, fondo: FONDO_MAX } as const
/** De dónde a dónde llega en ese eje, con todas sus copias. */
const tramo = (o: Cuerpo | PiezaLibre, k: Eje): [number, number] => { const p = 'paso' in o ? (o.paso?.[k] ?? 0) * (cuantasLibre(o) - 1) : 0; return [Math.min(o[k], o[k] + p), Math.max(o[k], o[k] + p) + (('mat' in o && o.eje === k && gruesoLibre(o, 15)) || o[LARGO[k]])] }
const hasta = (d: Design, k: Eje) => Math.max(0, ...[...(d.cuerpos ?? []), ...(d.libres ?? [])].map((o) => tramo(o, k)[1]))
/** El mueble cambia lo mismo que cambió hasta donde llegan sus cajas y piezas (`antes`): lo que vuela o lleva encima se queda igual. Con caja propia solo crece. */
function ajusta(s: BaseState, antes: Design, d: Design): BaseState {
  const v = s.values, values = { ...v, ...Object.fromEntries(EJES.map((k) => [MIDE[k], Math.round(d.sinCaja ? v[MIDE[k]] + hasta(d, k) - hasta(antes, k) : Math.max(v[MIDE[k]], hasta(d, k)))])) }
  return { ...s, values, design: { ...d, v: 2, para: { W: values.ancho, H: values.alto, D: values.fondo } } }
}
/** Cambia lo que mide una caja o una pieza suelta recorriendo lo que tiene después; lo que la tapa de lado a lado se alarga con ella. */
function empuja(s: BaseState, id: string, k: Eje, largo: number, /** Las piezas sueltas que lleva pegadas la siguen: la de la orilla se recorre y la que la cruza cambia con ella. */ pegadas = false): BaseState {
  const d = alDia(s), yo = d.cuerpos?.find((c) => c.id === id) ?? d.libres?.find((p) => p.id === id)
  if (!yo) return s
  const l = LARGO[k], [a, b] = tramo(yo, k), mas = largo - yo[l]
  // Se recorre lo que tiene enfrente en ese eje y lo que va pegado a eso (lo que está arriba de una caja se va con ella).
  const van = new Set<string>(), junto = (m: Cuerpo | PiezaLibre, o: Cuerpo | PiezaLibre, q: Eje, t: number) => { const [i, j] = tramo(m, q), [x, y] = tramo(o, q); return Math.min(j, y) - Math.max(i, x) > t }, todo = [...(d.cuerpos ?? []), ...(d.libres ?? [])].filter((o) => o.id !== id && tramo(o, k)[0] >= b - 0.5)
  const cola: (Cuerpo | PiezaLibre)[] = [yo]
  for (let n = 0; n < cola.length; n++) for (const o of todo) if (!van.has(o.id) && EJES.every((q) => (n ? junto(cola[n], o, q, -0.6) : q === k || junto(yo, o, q, 0.5)))) { van.add(o.id); cola.push(o) }
  // Al achicar, lo que también se apoya en otra que no se mueve se queda donde está.
  const todas = [...(d.cuerpos ?? []), ...(d.libres ?? [])], apoyo = (m: Cuerpo | PiezaLibre, o: Cuerpo | PiezaLibre) => Math.abs(tramo(m, k)[1] - tramo(o, k)[0]) < 0.6 && EJES.every((q) => q === k || junto(m, o, q, 0.5))
  for (let sigue = mas < 0; sigue; ) { sigue = false; for (const o of todo) if (van.has(o.id) && todas.some((m) => m.id !== id && m.id !== o.id && !van.has(m.id) && apoyo(m, o))) { van.delete(o.id); sigue = true } }
  const mueve = <T extends Cuerpo | PiezaLibre>(o: T): T => {
    if (o.id === id) return { ...o, [l]: largo }
    const [x, y] = tramo(o, k)
    if (van.has(o.id)) return { ...o, [k]: o[k] + mas }
    if (x >= b - 0.5) return o
    if (pegadas && 'mat' in o && x > a - 0.5 && y < b + 0.5 && !(x < a + 0.5 && y > b - 0.5)) {
      const q = cuantasLibre(o), paso = o.paso?.[k] ?? 0, fija = o.eje === k && gruesoLibre(o, 15), an = anclaDe(x - a, y - x, b - a, !fija || !!paso), t = (n: number) => ({ ...o, [k]: o[k] + n })
      return an === 'i' ? o : an === 'f' ? t(mas) : an === 'c' ? t(mas / 2) : an === 'e' && paso && q > 1 ? { ...t(paso < 0 ? mas : 0), paso: { ...o.paso, [k]: paso + (Math.sign(paso) * mas) / (q - 1) } } : an === 'e' && !fija ? { ...o, [l]: o[l] + mas } : t(((x - a) * mas) / (b - a))
    }
    if (!('mat' in o) || x > a + 0.5 || y < b - 0.5) return o
    const q = cuantasLibre(o), paso = o.paso?.[k]
    return paso && q > 1 ? { ...o, paso: { ...o.paso, [k]: paso + (Math.sign(paso) * mas) / (q - 1) }, ...(paso < 0 && { [k]: o[k] + mas }) } : o.eje === k && gruesoLibre(o, 15) ? o : { ...o, [l]: o[l] + mas }
  }
  const r: Design = { ...d, ...(d.cuerpos && { cuerpos: d.cuerpos.map(mueve) }), ...(d.libres && { libres: d.libres.map(mueve) }) }
  return ajusta(s, d, r)
}
/** El mueble con esa caja cambiada, recorriendo las de junto si cambió de medida. */
function conCuerpoEmpuja(s: BaseState, id: string, sub: BaseState, pegadas = false): BaseState {
  let r = s
  const c = alDia(s).cuerpos!.find((x) => x.id === id)!
  for (const k of EJES) if (Math.abs(c[LARGO[k]] - sub.values[MIDE[k]]) > 0.05) r = empuja(r, id, k, sub.values[MIDE[k]], pegadas)
  return conCuerpo(r, id, sub)
}
const NUEVA = { x: 'p', y: 'p', z: 'p' } as const
export type LadoCaja = 'd' | 'i' | 'arriba'
/** Pone otra caja completa a un lado o arriba. El mueble de una sola caja pasa a ser la primera, con todo lo suyo: así cada una se edita aparte. */
export function agregaCaja(s: BaseState, m: { lado: LadoCaja; w: number; h: number; d: number }, holg?: Holgura): Cambio & { id?: string } {
  const d0 = alDia(s), no = (t: string) => ({ base: s, ok: false, avisos: [t] }), { ancho: W, alto: H, fondo: D } = s.values
  if (d0.empotrado) return no('Va empotrado en su hueco: para partirlo usa una pared vertical.')
  if (d0.acc?.length) return no(`Primero quita ${(accDe(d0.acc[0].k)?.nombre ?? 'el accesorio').toLowerCase()} de la cubierta; ya con la otra caja no se puede tener ahí.`)
  // La cubierta corrida va arriba de todas las cajas: la nueva queda debajo de ella.
  const corrida = d0.sinCaja && d0.cubierta ? H - gruesoCubierta(d0.cubierta, s.opts.esp) : undefined, alto = corrida && Math.abs(m.h - H) < 0.6 ? corrida : m.h
  if (corrida && (m.lado === 'arriba' || alto > corrida + 0.5)) return no(`La cubierta va corrida sobre las cajas: a un lado caben de hasta ${cm(corrida)} de alto. Para una más alta o arriba, quita primero la cubierta.`)
  let cuerpos = d0.cuerpos ?? [], d: Design = d0
  if (!d0.sinCaja) {
    const { root, zoclo, fondo, cubierta, armado, arriba, sinBase, aTope, cuerpos: _c, libres: _l, para: _p, ...resto } = d0
    cuerpos = [{ id: ID(), n: 'Caja 1', x: 0, y: 0, z: 0, w: W, h: H, d: D, ancla: NUEVA, nueva: true, design: { v: 2, root, zoclo, fondo, ...(cubierta && { cubierta }), ...(armado && { armado }), ...(arriba && { arriba }), ...(sinBase && { sinBase }), ...(aTope && { aTope }) } }, ...cuerpos]
    d = { ...resto, v: 2, root: leaf(), zoclo: 0, fondo: false, sinCaja: true, ...(d0.libres && { libres: d0.libres }) }
  }
  // Donde se pega la caja nueva la cubierta ya no vuela.
  const k = m.lado
  if (k !== 'arriba') cuerpos = cuerpos.map((c) => { const q = c.design.cubierta, toca = k === 'd' ? c.x + c.w > W - 0.6 : c.x < 0.6; return q?.vuelo[k] && toca ? { ...c, design: { ...c.design, cubierta: { ...q, vuelo: { ...q.vuelo, [k]: 0 } } } } : c })
  const mio = ID(), dx = m.lado === 'i' ? m.w : 0, n = Math.max(cuerpos.length, ...cuerpos.map((c) => Number(/^Caja (\d+)$/.exec(c.n ?? '')?.[1] ?? 0))) + 1, corre = <T extends Cuerpo | PiezaLibre>(o: T): T => ({ ...o, x: o.x + dx, ancla: { ...NUEVA, ...(('mat' in o) && { y: o.ancla?.y, z: o.ancla?.z }) } })
  // Arriba se apoya en lo más alto que tenga debajo.
  const encima = Math.max(0, ...[...cuerpos, ...(d.libres ?? [])].filter((o) => tramo(o, 'x')[0] < m.w - 0.5).map((o) => tramo(o, 'y')[1]))
  const zoclo = m.lado === 'arriba' ? 0 : Math.max(0, ...cuerpos.filter((c) => c.y < 1).map((c) => c.design.zoclo))
  const caja: Cuerpo = { id: mio, n: `Caja ${n}`, x: m.lado === 'd' ? W : 0, y: m.lado === 'arriba' ? encima : 0, z: 0, w: Math.round(m.w), h: Math.round(alto), d: Math.round(m.d), ancla: NUEVA, nueva: true, design: { v: 2, root: leaf(), zoclo, fondo: true, ...(cuerpos.some((c) => c.design.aTope) && { aTope: true as const }) } }
  const values = { ...s.values, ancho: m.lado === 'arriba' ? Math.max(W, caja.w) : W + caja.w, alto: Math.max(H, caja.y + caja.h), fondo: Math.max(D, caja.d) }
  const base: BaseState = { ...s, values, design: { ...d, v: 2, para: { W: values.ancho, H: values.alto, D: values.fondo }, ...(d.libres && { libres: d.libres.map(corre) }), cuerpos: [...cuerpos.map(corre), caja] } }
  for (const k of ['ancho', 'alto', 'fondo'] as const) if (base.values[k] > MAXIMO[k]) return no(`Así el mueble quedaría de ${cm(base.values[k])} de ${k}: lo más es ${cm(MAXIMO[k])}.`)
  const r = revisaCon(s, base, holg)
  return r.ok ? { ...r, id: mio } : r
}
const cambiaLibre = (s: BaseState, id: string, fn: (p: PiezaLibre) => PiezaLibre): BaseState => { const d = alDia(s); return { ...s, design: { ...d, v: 2, libres: d.libres!.map((p) => (p.id === id ? fn(p) : p)) } } }
const ID = () => leaf().id
/** Por donde corren los cajones: su espacio completo, de atrás hasta el frente. */
export const deCajones = (L: DesignLayout, D: number): Box[] => [...L.regions, ...L.adentro].filter((r) => r.fill === 'cajones').map((r) => ({ name: 'los cajones', role: 'ref', x: r.x, y: r.y, z: 0, w: r.w, h: r.h, d: D }))
/** Pone una pieza suelta donde dice `p`; sin lugar dicho (`x`, `y`, `z`), en el primer hueco donde quepa. */
export function ponLibre(s: BaseState, p: Omit<PiezaLibre, 'id' | 'x' | 'y' | 'z'> & Partial<Record<Eje, number>>, holgCajon?: Holgura): Cambio & { ref: BoxRef } {
  const d = alDia(s), id = ID(), e = s.opts.esp, ref: BoxRef = { node: id, part: 'libre', i: 0 }, g = gruesoLibre({ ...p, id, x: 0, y: 0, z: 0 }, e), m = { w: p.w, h: p.h, d: p.d, ...(g && { [LARGO[p.eje]]: g }) }
  const con = (x: number, y: number, z: number): BaseState => ({ ...s, key: DESIGN_KEY, design: { ...d, v: 2, para: d.para ?? { W: s.values.ancho, H: s.values.alto, D: s.values.fondo }, libres: [...(d.libres ?? []), { ...p, ...m, id, x, y, z, nueva: true }] } })
  if (p.x != null && p.y != null && p.z != null) return { ...revisaCon(s, con(p.x, p.y, p.z), holgCajon), ref }
  // Donde corren los cajones no se deja nada: quedaría escondido y les estorbaría.
  const L = acomodoDe(s, taller(holgCajon)), otras = [...L.boxes.filter((b) => b.role !== 'fondo'), ...deCajones(L, s.values.fondo)], patas = patasDe(s)
  const pasos = (k: Eje) => { const libre = s.values[MIDE[k]] - m[LARGO[k]], n = Math.max(1, Math.ceil(libre / 50)); return p[k] != null ? [p[k]!] : libre < 0 ? [] : Array.from({ length: n + 1 }, (_, i) => Math.round((libre * i) / n)) }
  for (const y of pasos('y')) for (const z of pasos('z')) for (const x of pasos('x')) if (!otras.some((o) => seEnciman({ name: '', role: 'casco', x, y: y + patas, z, ...m }, o))) return { ...revisaCon(s, con(x, y, z), holgCajon), ref }
  return { base: s, ok: false, avisos: [`No hay lugar para «${p.n}»: quita algo o hazla más chica.`], ref }
}
/** Lo que se le puede agregar suelto a un mueble, con medidas para empezar. */
export function libreNueva(s: BaseState, que: 'tabla' | 'costado' | 'frente' | 'pata_madera' | 'pata_metal'): Omit<PiezaLibre, 'id' | 'x' | 'y' | 'z'> {
  const { ancho: W, alto: H, fondo: D } = s.values, r = (v: number, max: number) => Math.max(50, Math.min(max, Math.round(v / 10) * 10))
  if (que === 'pata_madera' || que === 'pata_metal') return { n: 'Pata', mat: que === 'pata_madera' ? 'madera' : 'metal', eje: 'y', w: 45, h: r(H / 2, 750), d: 45 }
  return { n: que === 'tabla' ? 'Tabla' : que === 'costado' ? 'Costado suelto' : 'Tabla de frente', mat: 'tablero', eje: que === 'tabla' ? 'y' : que === 'costado' ? 'x' : 'z', w: r(W / 3, 800), h: r(H / 3, 800), d: r(D / 2, 400), e: 'D---' }
}
/** Otra igual a esa pieza suelta, en el primer hueco donde quepa. */
export function otraLibre(s: BaseState, id: string, holgCajon?: Holgura): (Cambio & { ref: BoxRef }) | undefined {
  const p = alDia(s).libres?.find((x) => x.id === id)
  if (!p) return undefined
  const { id: _i, x: _x, y, z: _z, q: _q, paso: _p, ancla: _a, ...r } = p, a = ponLibre(s, { ...r, y }, holgCajon)
  return a.ok ? a : ponLibre(s, r, holgCajon)
}
/** Quita una pieza suelta o un cuerpo completo. */
export function quitaSuelto(s: BaseState, ref: BoxRef, holgCajon?: Holgura): Cambio {
  const d = alDia(s), { libres, cuerpos, ...r } = d, l = libres?.filter((p) => !(ref.part === 'libre' && p.id === ref.node)), c = cuerpos?.filter((x) => x.id !== ref.cuerpo)
  if (d.sinCaja && !l?.length && !c?.length) return { base: s, ok: false, avisos: ['Es lo último que le queda al mueble.'] }
  const yo = cuerpos?.find((x) => x.id === ref.cuerpo)
  if (yo?.nueva && d.sinCaja) {
    // Donde estaba esa caja se cierra, si no hay otra arriba o abajo que ocupe ese ancho.
    const quedan = [...(c ?? []), ...(l ?? [])], cierran = (['x', 'y'] as const).filter((k) => !quedan.some((x) => tramo(x, k)[0] < tramo(yo, k)[1] - 0.5 && tramo(x, k)[1] > tramo(yo, k)[0] + 0.5))
    const cierra = <T extends Cuerpo | PiezaLibre>(o: T): T => ({ ...o, ...Object.fromEntries(cierran.map((k) => [k, tramo(o, k)[0] >= tramo(yo, k)[1] - 0.5 ? o[k] - yo[LARGO[k]] : o[k]])) })
    const q: Design = { ...r, v: 2, ...(l?.length && { libres: l.map(cierra) }), ...(c?.length && { cuerpos: c.map(cierra) }) }
    // Si no se cerró, el mueble baja hasta lo que queda; con cubierta corrida, o si le sobran unos milímetros como antes, se queda.
    const mide = (k: Eje) => { const v = s.values[MIDE[k]]; return Math.round((cierran as Eje[]).includes(k) ? v - yo[LARGO[k]] : r.cubierta || v - hasta(q, k) <= 60 ? v : Math.min(v, v + hasta(q, k) - hasta(d, k))) }
    const values = { ...s.values, ancho: mide('x'), alto: mide('y'), fondo: mide('z') }
    return revisaCon(s, { ...s, values, design: { ...q, para: { W: values.ancho, H: values.alto, D: values.fondo } } }, holgCajon)
  }
  return revisaCon(s, { ...s, design: { ...r, ...(l?.length && { libres: l }), ...(c?.length && { cuerpos: c }) } }, holgCajon)
}

// ── Cambiar el mueble completo ──────────────────────────────────────────────────────────────────────────────────────
export type Cambio = { base: BaseState; /** Falso: así no se puede armar; `avisos` dice qué ya no cabe. */ ok: boolean; avisos: string[] }
/** Cómo queda el mueble: si todo cabe y, si no, qué no. */
function revisa(base: BaseState, extra: string[] = [], holgCajon?: Holgura): Cambio {
  const L = acomodoDe(base, taller(holgCajon))
  return { base, ok: L.ok && !L.faltas.length, avisos: [...new Set([...L.faltas.map((f) => f.texto), ...extra])] }
}
/** Los accesorios que ya no están y él no quitó: se le dice, nada se va callado. */
export function perdidos(s: BaseState, r: BaseState): string[] {
  const hay = new Set(accsTodos(r.design ?? DEFAULT_DESIGN).map((a) => a.id))
  return [...new Set(accsTodos(s.design ?? DEFAULT_DESIGN).filter((a) => !hay.has(a.id)).map((a) => `Se quitó ${(accDe(a.k)?.nombre ?? 'un accesorio').toLowerCase()}: ya no tiene dónde ir.`))]
}
/** Lo mismo, contra cómo estaba: si no cabe, regresa el de antes. */
function revisaCon(s: BaseState, r: BaseState, holgCajon?: Holgura, extra: string[] = perdidos(s, r)): Cambio {
  const x = revisa(r, [], holgCajon)
  return x.ok || (acomodoDe(s, taller(holgCajon)).faltas.length >= x.avisos.length && x.avisos.length > 0) ? { ...x, ok: true, avisos: [...x.avisos, ...extra] } : { ...x, base: s, avisos: x.avisos.length ? x.avisos : ['Así no se puede armar.'] }
}
const cm = (mm: number) => `${Math.round(mm) / 10} cm`

/**
 * Cambia el tamaño del mueble completo: `total` va del piso hasta arriba, con patas y cubierta; las patas no cambian. Lo que no está fijo se
 * vuelve a repartir solo y lo fijo se respeta; `ok` en falso y `avisos` dicen lo que ya no cabe. Donde todo estaba fijo (así queda al arrastrar una
 * división) se suelta la parte más grande y se avisa. Regresa el mueble aunque no quepa, para poder enseñarlo: no se guarda si `ok` es falso.
 */
export function cambiaMedidas(s: BaseState, m: { ancho?: number; total?: number; fondo?: number }, holgCajon?: Holgura): Cambio {
  const antes = altosDe(s), avisos: string[] = []
  const ancho = Math.round(m.ancho ?? s.values.ancho), alto = Math.round((m.total ?? antes.total) - antes.patas), fondo = Math.round(m.fondo ?? s.values.fondo)
  const mueve = { col: ancho !== s.values.ancho, row: alto !== s.values.alto }, L = acomodoDe(s)
  const libera = (n: DNode): DNode => {
    if (n.kind === 'leaf') return n.dentro ? { ...n, dentro: libera(n.dentro) } : n
    const parts = n.parts.map(libera), igual = parts.every((p, i) => p === n.parts[i])
    const fijas = lista(n.sizes, n.parts.length)
    if (!mueve[n.dir] || fijas.includes(null)) return igual ? n : { ...n, parts }
    const sz = L.splits[n.id] ?? (fijas as number[]), i = sz.indexOf(Math.max(...sz))
    // Las demás se quedan con la medida que de verdad tenían.
    const sizes = sz.map((x, k) => (k === i ? null : x))
    avisos.push(n.dir === 'col' ? `Todas las columnas tenían medida fija: cambió la más ancha (${cm(sz[i])}).` : `Todos los niveles tenían medida fija: cambió el más alto (${cm(sz[i])}).`)
    return { ...n, parts, sizes }
  }
  const d = alDia(s)
  return revisa({ ...s, key: DESIGN_KEY, values: { ...s.values, ancho, alto, fondo }, design: { ...d, root: libera(d.root) } }, avisos, holgCajon)
}

// ── Tocar una pieza ─────────────────────────────────────────────────────────────────────────────────────────────────
export type CampoK = 'ancho' | 'alto_total' | 'fondo' | 'patas' | 'zoclo' | 'respaldo' | 'cubierta' | 'cubierta_esp' | 'vuelo_f' | 'vuelo_i' | 'vuelo_d' | 'ancho_espacio' | 'alto_espacio' | 'alto_cajon' | 'cajones' | 'altura_repisa' | 'repisas' | 'puertas'
  | 'abre' | 'vidrio' | 'adentro' | 'altura_tubo' | 'tubos' | 'base' | 'arriba' | 'maletero' | 'traseras' | 'niveladoras' | 'led' | 'extra' | 'empotrado' | 'marco' | 'a_tope' | 'frentes' | 'caja_alto' | 'caja_largo' | 'aparte' | 'fijo_arriba' | 'fijo_alto'
  | 'libre_x' | 'libre_y' | 'libre_z' | 'libre_w' | 'libre_h' | 'libre_d' | 'libre_q' | 'libre_capas' | 'libre_canto' | 'acc_x' | 'acc_y' | 'acc_w' | 'acc_h' | 'acc_n' | 'acc_lado'
export type Campo = {
  k: CampoK; label: string
  /** mm = medida, cuenta = cuántos, si = lleva o no (0/1), opcion = una de `opciones`. */
  tipo: 'mm' | 'cuenta' | 'si' | 'opcion'
  valor: number | string; min: number; max: number
  /** La puso él (se respeta al cambiar el mueble); falso = automática. */
  fijo: boolean
  /** Se puede dejar automática mandando null. */
  auto: boolean
  /** Con más de `max` el mueble crece lo que falte (lo demás se queda como estaba). */
  crece?: true
  opciones?: { v: string; label: string }[]
  /** A qué espacio y a cuál de sus piezas se le aplica. */
  node?: string; i?: number; /** De cuál de los `cuerpos` es. */ cuerpo?: string
}
export type Pieza = { ref: BoxRef; nombre: string; /** Lo que mide la pieza ahora (mm), para enseñarlo: no se edita. */ mide: { w: number; h: number; d: number }; campos: Campo[]; /** Qué más se mueve o por qué no se cambia. */ nota?: string }

const NOMBRE: Record<Parte, string> = { gola: 'Perfil gola', lateral: 'Lateral', base: 'Base', techo: 'Techo', zoclo: 'Zoclo', amarre: 'Amarre de atrás', fondo: 'Fondo', cubierta: 'Cubierta', division: 'Pared vertical (división)', repisa_fija: 'Pared horizontal (repisa fija)', repisa: 'Repisa', tubo: 'Tubo', puerta: 'Puerta', cajon: 'Cajón', pata: 'Patas', trasera: 'Trasera para fijar a la pared', libre: 'Pieza suelta', fijo: 'Fijo de arriba', accesorio: 'Accesorio' }
const NOTA: Partial<Record<Parte, string>> = {
  division: 'Al arrastrarla, un lado crece y el otro se encoge.', repisa_fija: 'Al arrastrarla, un nivel crece y el otro se encoge.', gola: 'De aquí se abre metiendo los dedos. Para quitarlo, toca su cajón o su puerta y cambia la jaladera.', cajon: 'Los demás cajones se reparten lo que queda.', puerta: 'La puerta mide lo de su espacio.', fijo: 'La hoja mide 2.44 m: esto es lo que falta para arriba. Si le pones el maletero con sus propias puertas, se quita.',
  repisa: 'Las que no tienen medida se reparten.', pata: 'El alto total no cambia: el mueble se hace más chico o más alto.', tubo: 'Los que no tienen medida van donde siempre.', libre: 'Se mueve hasta topar con otra pieza.', accesorio: 'Déjalo presionado para llevarlo a otro lado.',
}

/** El grupo más cercano que parte ese espacio en esa dirección, y cuál de sus partes lo contiene. */
function grupo(root: DNode, id: string, dir: 'col' | 'row'): { s: Split; i: number } | undefined {
  let mejor: { s: Split; i: number } | undefined
  const baja = (n: DNode): boolean => {
    if (n.id === id) return true
    if (n.kind === 'leaf') return !!n.dentro && baja(n.dentro)
    const i = n.parts.findIndex(baja)
    if (i >= 0 && !mejor && n.dir === dir) mejor = { s: n, i }
    return i >= 0
  }
  baja(root)
  return mejor
}
function campoEspacio(L: DesignLayout, s: Split, i: number, esp: number, dentro: boolean, label?: string): Campo {
  const sz = L.splits[s.id] ?? [], f = lista(s.sizes, s.parts.length), min = minimoDe(s.parts[i], s.dir, esp, dentro), libre = sz.reduce((a, x) => a + x, 0)
  const fijo = f[i] != null && !(i === f.length - 1 && !f.includes(null)), prueba = [...f]
  prueba[i] = 0
  suelta(prueba, i)
  const otros = pide(s.parts.map((p) => minimoDe(p, s.dir, esp, dentro)), prueba)
  const valor = sz[i] ?? min
  return { k: s.dir === 'col' ? 'ancho_espacio' : 'alto_espacio', label: label ?? (s.dir === 'col' ? 'Ancho del espacio (por dentro)' : 'Alto del espacio (por dentro)'), tipo: 'mm', valor, min: Math.min(valor, Math.ceil(min)), max: Math.max(valor, Math.floor(libre - otros)), fijo, auto: true, crece: true, node: s.parts[i].id }
}
const cuenta = (k: CampoK, label: string, valor: number, min: number, max: number, node?: string): Campo => ({ k, label, tipo: 'cuenta', valor, min, max: Math.max(valor, max), fijo: true, auto: false, ...(node && { node }) })

/** Con accesorios o jaladeras escogidas, lo menos y lo más de cada dato se prueba: uno junto a otro, el de adentro de un cajón o una jaladera larga piden más de lo que dice la pura cuenta. */
function afina(s: BaseState, campos: Campo[], holg?: Holgura): Campo[] {
  if (!s.design || !/"(acc|jalas?|empotrado)":/.test(JSON.stringify(s.design))) return campos
  return campos.map((c) => {
    if ((c.tipo !== 'mm' && c.tipo !== 'cuenta') || typeof c.valor !== 'number' || c.max <= c.min) return c
    const cabe = (v: number) => cambiaCampo(s, c, v, holg).ok, v = Math.round(c.valor), bien = Math.max(c.min, Math.min(c.max, v))
    return { ...c, min: Math.min(c.valor, limite(cabe, Math.ceil(c.min), bien)), max: Math.max(c.valor, limite(cabe, Math.floor(c.max), bien)) }
  })
}
/** Los campos del mueble completo (también para una hoja «Todo el mueble»). */
export const camposMueble = (s: BaseState, holgCajon?: Holgura): Campo[] => afina(s, medidasMueble(s, holgCajon), holgCajon)
function medidasMueble(s: BaseState, holgCajon?: Holgura): Campo[] {
  const { total, patas, cuerpo } = altosDe(s), m = minimos(s, holgCajon), cabe = suelto(s.design) ? cabeCon(s, holgCajon) : undefined
  const max = (k: 'ancho' | 'alto' | 'fondo', v: number) => (cabe && s.values[k] < v ? limite(cabe(k), v, s.values[k]) : v)
  const de = (k: CampoK, label: string, valor: number, min: number, max: number): Campo => ({ k, label, tipo: 'mm', valor, min: Math.min(valor, min), max: Math.max(valor, max), fijo: true, auto: false })
  return [
    de('ancho', 'Ancho del mueble', s.values.ancho, m.ancho, max('ancho', 6000)), de('alto_total', patas ? 'Alto total con patas' : 'Alto del mueble', total, Math.max(ALTO_MIN, m.cuerpo + patas), max('alto', 3000 - patas) + patas), de('fondo', 'Fondo del mueble', s.values.fondo, m.fondo, max('fondo', FONDO_MAX)),
    ...(patas ? [de('patas', 'Alto de las patas', patas, 30, Math.max(30, total - m.cuerpo))] : s.design?.sinCaja || s.design?.sinBase ? [] : [de('zoclo', 'Alto del zoclo', s.design?.zoclo ?? 0, 0, Math.min(250, (s.design?.zoclo ?? 0) + cuerpo - m.cuerpo))]),
  ]
}
/** Los campos de la cubierta; sin cubierta solo sale de qué ponerla. */
export function camposCubierta(s: BaseState): Campo[] {
  const c = s.design?.cubierta, e = s.opts.esp
  const mat: Campo = { k: 'cubierta', label: 'Cubierta', tipo: 'opcion', valor: c?.mat ?? 'no', min: 0, max: 0, fijo: true, auto: false, opciones: [{ v: 'no', label: 'Sin cubierta' }, { v: 'tablero', label: 'Del mismo tablero' }, ...(Object.keys(CUBIERTA_LABEL) as CubiertaTipo[]).map((v) => ({ v, label: CUBIERTA_LABEL[v] }))] }
  if (!c) return [mat]
  const mm = (k: CampoK, label: string, valor: number, max: number, min = 0): Campo => ({ k, label, tipo: 'mm', valor, min: Math.min(min, valor), max: Math.max(valor, max), fijo: true, auto: false })
  const g = gruesoCubierta(c, e)
  return [mat, c.mat === 'tablero'
    ? { ...mat, k: 'cubierta_esp', label: 'Grueso', valor: String(Math.round(g / e)), opciones: [1, 2].map((n) => ({ v: String(n), label: n === 1 ? `Sencilla (${cm(e)})` : `Doble (${cm(2 * e)})` })) }
    : mm('cubierta_esp', 'Grueso', g, 100, 10), mm('vuelo_f', 'Vuela al frente', c.vuelo.f, 400), mm('vuelo_i', 'Vuela a la izquierda', c.vuelo.i, 400), mm('vuelo_d', 'Vuela a la derecha', c.vuelo.d, 400)]
}

const tienePuertas = (n: DNode): boolean => (n.kind === 'split' ? n.parts.some(tienePuertas) : puertasDe(n) > 0)
/** Las puertas (en la hoja de tablero) que miden más que ella: lo más alto que llega una, o 0 si todas caben. */
export const puertaPasada = (L: DesignLayout): number => { const m = Math.max(0, ...L.boxes.filter((b) => b.ref?.part === 'puerta' && b.role === 'frente').map((b) => b.h)); return m > HOJA_ALTO + 0.01 ? m : 0 }
export type Arriba = 'fijo' | 'aparte' | 'sin'
/** Lo que lleva arriba de las puertas un mueble de más de 2.44 m. Sin puertas que lleguen hasta arriba no se pregunta. */
export function camposFijo(s: BaseState, holgCajon?: Holgura): Campo[] {
  const d = s.design ?? DEFAULT_DESIGN, total = altosDe(s).total, L = acomodoDe(s, taller(holgCajon)), llevan = tienePuertas(d.root) || !!d.cuerpos?.some((c) => tienePuertas(c.design.root))
  if (total <= HOJA_ALTO || !llevan) return []
  const aparte = !d.sinCaja && maleteroAparte(d), tiras = L.boxes.filter((b) => b.ref?.part === 'fijo'), va = (x: BaseState) => { const y = acomodoDe(x, taller(holgCajon)); return y.ok && !y.faltas.length }
  const conF = ponArriba(s, 'fijo'), cabeFijo = !!tiras.length || (va(conF) && acomodoDe(conF, taller(holgCajon)).boxes.some((b) => b.ref?.part === 'fijo'))
  if (!cabeFijo && !aparte) return []
  const valor: Arriba = aparte ? 'aparte' : tiras.length ? 'fijo' : 'sin', alto = tiras[0]?.h ?? 0
  const opciones = [...(cabeFijo ? [{ v: 'fijo', label: 'Con fijo (moldura)' }] : []), ...(aparte || (!d.sinCaja && va(ponArriba(s, 'aparte'))) ? [{ v: 'aparte', label: 'Maletero aparte, con puertas' }] : []), { v: 'sin', label: 'Sin fijo, puertas completas' }]
  const sinPedir = valor === 'fijo' ? acomodoDe(ponArriba(s, 'fijo'), taller(holgCajon)).boxes.find((b) => b.ref?.part === 'fijo')?.h ?? alto : 0
  return [{ k: 'fijo_arriba', label: 'Arriba de las puertas', tipo: 'opcion', valor, min: 0, max: 0, fijo: true, auto: false, opciones },
    ...(valor === 'fijo' ? [{ k: 'fijo_alto' as const, label: 'Alto del fijo', tipo: 'mm' as const, valor: alto, min: Math.min(alto, Math.ceil(sinPedir)), max: Math.max(alto, 900), fijo: !!d.fijo?.alto, auto: true }] : [])]
}
/** Cambia lo que va arriba de las puertas, sin mover lo demás. */
export function ponArriba(s: BaseState, que: Arriba): BaseState {
  const d0 = s.design ?? DEFAULT_DESIGN, d = que !== 'aparte' && !d0.sinCaja && maleteroAparte(d0) ? setAparte(d0, false, s.values.ancho) : d0
  if (que === 'aparte') return { ...s, design: setAparte(d, true, s.values.ancho) }
  return { ...s, design: { ...d, v: 2, fijo: { si: que === 'fijo' } } }
}
/** Los campos de la caja (base, qué lleva arriba, maletero, fondo, traseras): para la hoja «Todo el mueble» y para volver a poner lo que se quitó. */
export function camposCasco(s: BaseState, holgCajon?: Holgura): Campo[] {
  const d = s.design ?? DEFAULT_DESIGN, si = (k: CampoK, label: string, v: boolean): Campo => ({ k, label, tipo: 'si', valor: v ? 1 : 0, min: 0, max: 1, fijo: true, auto: false })
  const hayFrentes = !!d.cuerpos?.length || !d.sinCaja, frentes: Campo[] = hayFrentes ? [{ k: 'frentes', label: 'Puertas y cajones', tipo: 'opcion', valor: d.frentes ?? 'antes', min: 0, max: 0, fijo: true, auto: false, opciones: [{ v: 'dentro', label: 'Por dentro, al ras' }, { v: 'fuera', label: 'Por fuera, tapan el canto' }, ...(d.frentes ? [] : [{ v: 'antes', label: 'Por fuera, como antes' }])] }] : []
  const tope = (v: boolean): Campo => si('a_tope', 'Arriba y abajo a todo lo ancho, con los costados entre ellas', v)
  if (d.sinCaja) return d.cuerpos?.length ? [tope(d.cuerpos.every((c) => !!c.design.aTope)), ...frentes, ...camposFijo(s, holgCajon)] : []
  const va = (x: Design) => { const L = acomodoDe({ ...s, design: x }, taller(holgCajon)); return L.ok && !L.faltas.length }, hay = !!maleteroDe(d.root), arr = d.arriba ?? 'techo', t = d.armado?.traseras ?? 0
  const aparte = maleteroAparte(d), W = s.values.ancho, arribaF = camposFijo(s, holgCajon)
  const maletero = [...arribaF, ...(hay || (s.values.alto >= 1500 && va(setMaletero(d, true))) ? [si('maletero', 'Lleva maletero', hay)] : []), ...(arribaF.length ? [] : aparte || (s.values.alto >= 1800 && tienePuertas(d.root) && va(setAparte(d, true, W))) ? [si('aparte', 'Maletero aparte, con sus propias puertas', aparte)] : [])]
  const emp: Campo[] = cabeEmpotrar(s) ? [si('empotrado', 'Clóset empotrado (usa tus paredes, solo lleva marco)', !!d.empotrado)] : []
  if (d.empotrado) return [...emp, ...frentes, { k: 'marco', label: 'Ancho del marco (hacia adentro)', tipo: 'mm', valor: d.empotrado.marco, min: 30, max: Math.max(d.empotrado.marco, Math.min(200, s.values.fondo - 150)), fijo: true, auto: false }, ...(d.empotrado.banco ? [] : maletero)]
  return [
    ...emp,
    ...(cabeATope(d) ? [tope(!!d.aTope)] : []), ...frentes,
    ...(d.sinBase || va(setCasco(d, { base: false })) ? [si('base', 'Lleva base', !d.sinBase)] : []),
    ...(d.cubierta?.mat === 'tablero' ? [] : [{ k: 'arriba' as const, label: 'Arriba lleva', tipo: 'opcion' as const, valor: arr, min: 0, max: 0, fijo: true, auto: false, opciones: ([['techo', 'Techo completo'], ['amarres', 'Dos amarres de 10 cm'], ['abierto', 'Nada']] as const).filter(([v]) => v === arr || va(setCasco(d, { arriba: v }))).map(([v, label]) => ({ v, label })) }]),
    ...maletero,
    ...(d.armado ? [cuenta('traseras', d.armado.faldon ? 'Tablas de atrás (faldón y amarre)' : 'Traseras para fijar a la pared', t, 0, [2, 1].find((k) => va(setCasco(d, { traseras: k }))) ?? 0), ...(patasDe(s) || (s.opts.apoyo ?? 'normal') !== 'normal' ? [] : [cuenta('niveladoras', 'Patas niveladoras', d.armado.niveladoras ?? 0, 0, 12)])] : []),
  ]
}
/** La luz LED y los demás extras que trae, para quitarlos o cambiarlos. */
export function camposExtras(s: BaseState): Campo[] {
  const xs = s.design?.extras ?? [], led = acomodoDe(s).extras?.find((x) => x.name === LED)?.qty ?? 0
  return [cuenta('led', 'Metros de luz LED', Math.round(led), 0, 30), ...xs.flatMap((x, i): Campo[] => (x.name === LED || x.name === FUENTE ? [] : [{ k: 'extra', label: x.name, tipo: 'si', valor: 1, min: 0, max: 1, fijo: true, auto: false, i }]))]
}
const CANTOS: [string, string][] = [['----', 'Sin canto'], ['D---', 'Delgado en un largo'], ['DD--', 'Delgado en los dos largos'], ['DDDD', 'Delgado en los cuatro lados'], ['G---', 'Grueso en un largo'], ['G-GG', 'Grueso al frente y a los lados'], ['GGGG', 'Grueso en los cuatro lados']]
/** Una pieza suelta: dónde va, cuánto mide, cuántas son y su canto. Sus límites son hasta topar con las demás. */
function piezaLibre(s: BaseState, L: DesignLayout, ref: BoxRef, holgCajon?: Holgura): Pieza | undefined {
  const p = alDia(s).libres?.find((x) => x.id === ref.node), mias = L.boxes.filter((b) => b.ref?.part === 'libre' && b.ref.node === ref.node)
  if (!p || !mias.length) return undefined
  const otras = L.boxes.filter((b) => !mias.includes(b)), g = gruesoLibre(p, s.opts.esp), q = cuantasLibre(p), id = p.id, pata = p.mat === 'madera' || p.mat === 'metal'
  const hueco = Object.fromEntries(EJES.map((k) => [k, lugar(s, mias, otras, k)])) as Record<Eje, [number, number]>
  const mm = (k: CampoK, label: string, valor: number, min: number, max: number): Campo => ({ k, label, tipo: 'mm', valor, min: Math.min(valor, Math.ceil(min)), max: Math.max(valor, Math.floor(max)), fijo: true, auto: false, node: id })
  const LADO: Record<Eje, string> = { x: 'Desde la izquierda', y: patasDe(s) ? 'Altura (sin contar las patas)' : 'Altura desde el piso', z: 'Desde atrás' }, MEDIDA: Record<Eje, string> = { x: 'Ancho', y: 'Alto', z: 'Fondo' }
  const campos = [...EJES.filter((k) => k === p.eje), ...EJES.filter((k) => k !== p.eje)].map((k) => mm(`libre_${k}`, LADO[k], p[k], p[k] - hueco[k][0], p[k] + hueco[k][1]))
  for (const k of EJES) if (p.mat === 'tubo' ? k === 'x' : !g || k !== p.eje) { const l = LARGO[k], paso = q > 1 ? Math.abs(p.paso?.[k] ?? 0) : 0, solo = !EJES.some((x) => x !== k && p.paso?.[x]); campos.push({ crece: true as const, ...mm(`libre_${l}`, `${MEDIDA[k]} de la pieza`, p[l], pata ? 20 : 30, Math.min(k === 'x' ? 6000 : 3000, paso && solo ? Math.min(paso, tope(s, p, k, hueco[k])) : tope(s, p, k, hueco[k]))) }) }
  const va = (r: BaseState) => { const x = acomodoDe(r, taller(holgCajon)); return x.ok && !x.faltas.length }, pasos = EJES.filter((k) => p.paso?.[k])
  if (q > 1 && pasos.length === 1) { let m = q; while (m < 20 && va(cambiaLibre(s, id, (x) => cuantasSon(x, m + 1)))) m++; let n = q; while (n > 2 && va(cambiaLibre(s, id, (x) => cuantasSon(x, n - 1)))) n--; campos.push(cuenta('libre_q', 'Cuántas iguales', q, n, m, id)) }
  if (p.mat === 'tablero') {
    const c = Math.max(1, Math.round(p.capas ?? 1)), e = p.e ?? 'D---', opciones = [1, 2, 3].filter((n) => n === c || va(cambiaLibre(s, id, (x) => conCapas(s, x, n)))).map((n) => ({ v: String(n), label: `${n === 1 ? 'Sencilla' : n === 2 ? 'Doble' : 'Triple'} (${cm(n * s.opts.esp)})` }))
    const op = (k: CampoK, label: string, valor: string, os: { v: string; label: string }[]): Campo => ({ k, label, tipo: 'opcion', valor, min: 0, max: 0, fijo: true, auto: false, opciones: os, node: id })
    campos.push(op('libre_capas', 'Grueso', String(c), opciones), op('libre_canto', 'Canto', e, [...CANTOS, ...(CANTOS.some(([v]) => v === e) ? [] : [[e, 'Como estaba'] as [string, string]])].map(([v, label]) => ({ v, label }))))
  }
  const b = mias.find((x) => (x.ref!.i ?? 0) === (ref.i ?? 0)) ?? mias[0]
  return { ref, nombre: q > 1 ? `${p.n} (${q} iguales)` : p.n, mide: { w: b.w, h: b.h, d: b.d }, campos, nota: q > 1 ? 'Las iguales se mueven y se cambian juntas.' : NOTA.libre! }
}
/** Más o menos copias entre la primera y la última, a la misma distancia. */
const cuantasSon = (p: PiezaLibre, n: number): PiezaLibre => ({ ...p, q: n, paso: Object.fromEntries(EJES.filter((k) => p.paso?.[k]).map((k) => [k, (p.paso![k]! * (cuantasLibre(p) - 1)) / (n - 1)])) })
const conCapas = (s: BaseState, p: PiezaLibre, n: number): PiezaLibre => ({ ...crece(s, { ...p, [LARGO[p.eje]]: gruesoLibre(p, s.opts.esp)! }, p.eje, n * s.opts.esp), capas: n })

/** Qué se le puede cambiar a la pieza que se tocó, cuánto mide y entre qué medidas. Nada si esa pieza ya no está. */
export function piezaDe(s: BaseState, ref: BoxRef, holgCajon?: Holgura, /** Solo su nombre y lo que mide. */ rapido = false): Pieza | undefined {
  const p = piezaBase(s, ref, holgCajon)
  return p && !rapido ? { ...p, campos: afina(s, p.campos, holgCajon) } : p
}
function piezaBase(s: BaseState, ref: BoxRef, holgCajon?: Holgura): Pieza | undefined {
  const d = s.design ?? DEFAULT_DESIGN, e = s.opts.esp, L = acomodoDe(s, taller(holgCajon))
  const caja = L.boxes.find((b) => b.ref?.part === ref.part && b.ref.node === ref.node && (b.ref.i ?? 0) === (ref.i ?? 0) && b.ref.cuerpo === ref.cuerpo)
  if (!caja && ref.part === 'accesorio') return piezaAcc(s, L, ref)
  if (!caja) return undefined
  if (ref.part === 'libre') return piezaLibre(s, L, ref, holgCajon)
  if (ref.cuerpo) {
    // Otra caja dentro del mueble: se edita igual que un mueble, hasta topar con lo que tiene junto.
    const c = alDia(s).cuerpos!.find((x) => x.id === ref.cuerpo)!, { cuerpo: _c, ...r } = ref, p = piezaBase(muebleDe(s, c), r, holgCajon), otras = L.boxes.filter((b) => b.ref?.cuerpo !== c.id), y = c.y + patasDe(s)
    const mias = [{ x: c.x, y, z: c.z, w: c.w, h: c.h, d: c.d }, ...L.boxes.filter((b) => b.ref?.cuerpo === c.id && b.z + b.d > c.z + c.d + 0.4)], que = c.n ? `de «${c.n}»` : 'de esta caja'
    return p && { ...p, ref, campos: p.campos.flatMap((f): Campo[] => {
      if (/^(patas|cubierta|vuelo|maletero|aparte|fijo_|niveladoras|empotrado|marco)/.test(f.k)) return []
      const k = EJES.find((q) => f.k === (q === 'y' ? 'alto_total' : MIDE[q]))
      if (!k) return [{ ...f, cuerpo: c.id }]
      const propias = k === 'z' ? mias.map((m) => (m.z + m.d > s.values.fondo ? { ...m, d: s.values.fondo - m.z } : m)) : mias
      return [{ ...f, cuerpo: c.id, label: `${k === 'x' ? 'Ancho' : k === 'y' ? 'Alto' : 'Fondo'} ${que}`, crece: true as const, max: Math.max(Number(f.valor), Math.min(f.max, Math.floor(tope(s, c, k, lugar(s, propias, otras, k))))) }]
    }) }
  }
  if (ref.part === 'accesorio') return piezaAcc(s, L, ref)
  const mueble = medidasMueble(s, holgCajon), del = (...k: CampoK[]) => mueble.filter((c) => k.includes(c.k)), i = ref.i ?? 0
  const n = ref.node ? findNode(d.root, ref.node) : undefined, campos: Campo[] = []
  let nombre = ref.part === 'trasera' || (d.empotrado && (ref.part === 'lateral' || ref.part === 'techo')) ? caja.name : NOMBRE[ref.part], nota = NOTA[ref.part]
  const vidrio = (label: string): Campo => ({ k: 'vidrio', label, tipo: 'si', valor: (n as Leaf).vidrio ? 1 : 0, min: 0, max: 1, fijo: true, auto: false, node: n!.id })
  // El ancho y el alto del espacio donde está; si no está partido en esa dirección, los del mueble.
  const respaldo: Campo = { k: 'respaldo', label: 'Lleva fondo', tipo: 'si', valor: d.fondo ? 1 : 0, min: 0, max: 1, fijo: true, auto: false }
  const espacio = (id: string) => (['row', 'col'] as const).flatMap((dir): Campo[] => { const g = grupo(d.root, id, dir); return g ? [campoEspacio(L, g.s, g.i, e, d.frentes === 'dentro')] : del(dir === 'col' ? 'ancho' : 'alto_total') })
  if (n?.kind === 'split') {
    if (n.maletero && i === 0) nombre = 'Maletero'
    const [a, b] = n.dir === 'col' ? ['Ancho a la izquierda', 'Ancho a la derecha'] : ['Alto de arriba', 'Alto de abajo']
    campos.push(campoEspacio(L, n, i, e, d.frentes === 'dentro', a), campoEspacio(L, n, i + 1, e, d.frentes === 'dentro', b))
  } else if (n?.kind === 'leaf') {
    const k = cuantos(n)
    if (ref.part === 'cajon') {
      if (k > 1) {
        nombre = `Cajón ${i + 1} de ${k} (de abajo hacia arriba)`
        const r = [...L.boxes.filter((b) => b.ref?.node === n.id && b.ref.part === 'cajon')], hay = r.reduce((a, b) => a + b.h, 0), altos = lista(n.altos, k), prueba = [...altos]
        prueba[i] = 0
        suelta(prueba, i)
        const fijo = altos[i] != null && !(i === k - 1 && !altos.includes(null))
        campos.push({ k: 'alto_cajon', label: 'Alto del cajón (su frente)', tipo: 'mm', valor: caja.h, min: Math.min(caja.h, CAJON_MIN), max: Math.max(caja.h, Math.floor(hay - prueba.reduce<number>((a, x, j) => a + (j === i ? 0 : x ?? CAJON_MIN), 0))), fijo, auto: true, crece: true, node: n.id, i })
      } else nota = 'Es el único: mide lo de su espacio.'
      // Los que tienen su alto fijo ocupan lo suyo: solo en lo que sobra caben más, de lo menos que mide un cajón.
      const fijos = lista(n.altos, k).filter((a): a is number => a != null), hueco = L.boxes.filter((b) => b.ref?.node === n.id && b.ref.part === 'cajon').reduce((a, b) => a + b.h + 3, 0)
      campos.push(cuenta('cajones', 'Cuántos cajones', k, 1, Math.max(1, fijos.length + Math.floor((hueco - fijos.reduce((a, x) => a + x + 3, 0)) / (CAJON_MIN + 3))), n.id))
      if (d.frentes) {
        // La caja sale con la regla del taller; aquí se le cambia en casos especiales y vale para todos los de ese espacio.
        const cara = Math.min(...L.boxes.filter((b) => b.ref?.node === n.id && b.ref.part === 'cajon').map((b) => b.h)), hondo = Math.max(250, Math.min(600, s.values.fondo - 45)), h = n.caja?.h ?? Math.min(altoCaja(cara), ...L.boxes.filter((b) => b.ref?.node === n.id && b.caja).map((b) => b.caja!.h)), l = n.caja?.l ?? Math.min(CAJON.maxLargo, s.values.fondo - CAJON.menosFondo)
        campos.push({ k: 'caja_alto', label: 'Alto de la caja, por dentro', tipo: 'mm', valor: h, min: Math.min(h, 50), max: Math.max(h, Math.floor(cara - 20)), fijo: n.caja?.h != null, auto: true, node: n.id }, { k: 'caja_largo', label: 'Largo de la caja, hacia el fondo', tipo: 'mm', valor: l, min: Math.min(l, 250), max: Math.max(l, hondo), fijo: n.caja?.l != null, auto: true, node: n.id })
      }
    } else if (ref.part === 'repisa') {
      const h = [...L.regions, ...L.adentro].find((r) => r.id === n.id)!.h, g = gruesoRepisa(n, e), ys = alturasRepisa(n, h, g), pos = lista(n.pos, k)
      const abajo = pos.slice(0, i).reduce<{ y: number; j: number }>((a, p, j) => (p != null ? { y: p + g, j } : a), { y: 0, j: -1 }), j2 = pos.findIndex((p, j) => j > i && p != null), arriba = j2 < 0 ? { y: h, j: k } : { y: pos[j2]!, j: j2 }
      if (k > 1) nombre = `Repisa ${i + 1} de ${k} (de abajo hacia arriba)`
      campos.push({ k: 'altura_repisa', label: 'A qué altura va', tipo: 'mm', valor: ys[i], min: Math.min(ys[i], Math.ceil(abajo.y + (i - abajo.j - 1) * (g + 1))), max: Math.max(ys[i], Math.floor(arriba.y - g - (arriba.j - i - 1) * (g + 1))), fijo: pos[i] != null, auto: true, node: n.id, i })
      campos.push(cuenta('repisas', 'Cuántas repisas', k, 0, Math.min(20, Math.max(1, Math.floor(h / (e + 60)))), n.id), vidrio('Repisas de vidrio'))
    } else if (ref.part === 'tubo') {
      const h = [...L.regions, ...L.adentro].find((r) => r.id === n.id)!.h, t = tubosDe(n), ys = alturasTubo(n, h), pos = lista(n.pos, t), j2 = pos.findIndex((p, j) => j > i && p != null), j1 = pos.slice(0, i).reduce<number>((a, p, j) => (p != null ? j : a), -1)
      if (t > 1) nombre = `Tubo ${i + 1} de ${t} (de arriba hacia abajo)`
      campos.push({ k: 'altura_tubo', label: 'A qué altura va', tipo: 'mm', valor: ys[i], min: Math.min(ys[i], j2 < 0 ? ALTO_TUBO * (t - 1 - i) : pos[j2]! + ALTO_TUBO * (j2 - i)), max: Math.max(ys[i], Math.floor((j1 < 0 ? h : pos[j1]!) - ALTO_TUBO * (j1 < 0 ? i + 1 : i - j1))), fijo: pos[i] != null, auto: true, node: n.id, i })
      campos.push(cuenta('tubos', 'Cuántos tubos', t, 0, Math.max(2, Math.min(4, Math.floor(h / 300))), n.id))
    } else if (ref.part === 'puerta') {
      const r = L.regions.find((x) => x.id === n.id)!, adentro = !n.dentro ? 0 : n.dentro.kind === 'leaf' && (n.dentro.fill === 'repisas' || n.dentro.fill === 'abierto') ? (n.dentro.fill === 'repisas' ? cuantos(n.dentro) : 0) : undefined
      campos.push(cuenta('puertas', 'Cuántas puertas', puertasDe(n), 0, Math.max(1, Math.min(6, Math.floor((r.w + e) / 200))), n.id))
      const va = (x: Design) => { const y = acomodoDe({ ...s, design: x }, taller(holgCajon)); return y.ok && !y.faltas.length }, abre = abreDe(n)
      const op = (k: CampoK, label: string, valor: string, os: [string, string, Design][]): Campo => ({ k, label, tipo: 'opcion', valor, min: 0, max: 0, fijo: true, auto: false, node: n.id, opciones: os.filter(([v, , x]) => v === valor || va(x)).map(([v, l]) => ({ v, label: l })) })
      campos.push(op('abre', 'Cómo abren', abre, ([['normal', 'De lado, con bisagras'], ['corrediza', 'Corredizas'], ['arriba', 'Hacia arriba, con pistones']] as const).map(([v, l]) => [v, l, setAbre(d, n.id, v)])))
      if (abre === 'normal') campos.push(vidrio('Puertas de vidrio'))
      if (!n.dentro || n.dentro.kind === 'leaf') campos.push(op('adentro', 'Adentro lleva', n.dentro?.fill ?? 'abierto', ([['abierto', 'Nada'], ['repisas', 'Repisas'], ['cajones', 'Cajones'], ['tubo', 'Tubo'], ['tubo2', 'Dos tubos']] as const).filter(([v]) => v !== 'tubo2' || r.h >= 1800 || (n.dentro as Leaf | undefined)?.fill === v).map(([v, l]) => [v, l, setDentro(d, n.id, v)])))
      if (n.dentro?.kind === 'leaf' && n.dentro.fill === 'cajones') campos.push(cuenta('cajones', 'Cajones adentro', cuantos(n.dentro), 1, Math.max(1, Math.floor((r.h - 1) / (CAJON_MIN + 3))), n.dentro.id))
      if (adentro !== undefined) campos.push(cuenta('repisas', 'Repisas adentro', adentro, 0, Math.min(20, Math.max(1, Math.floor(r.h / (e + 60)))), n.id))
    }
    campos.push(...espacio(n.id))
  } else if (ref.part === 'cubierta') campos.push(...camposCubierta(s), ...del('ancho', 'fondo'))
  else if (ref.part === 'techo') campos.push(...del('alto_total', 'ancho'), ...camposCasco(s, holgCajon).filter((c) => c.k === 'arriba' || c.k === 'maletero' || c.k === 'aparte' || c.k === 'fijo_arriba' || c.k === 'fijo_alto' || c.k === 'marco' || (d.empotrado && c.k === 'empotrado')), ...(d.empotrado ? [] : camposCubierta(s)))
  else if (ref.part === 'lateral') campos.push(...del('alto_total', 'fondo', 'ancho'), ...camposCasco(s, holgCajon), ...(d.fondo || d.empotrado ? [] : [respaldo]))
  else if (ref.part === 'pata') campos.push(...del('patas', 'alto_total'))
  else if (ref.part === 'fondo') campos.push(respaldo, ...del('ancho', 'alto_total'))
  else if (ref.part === 'amarre' && i > 0) campos.push(...camposCasco(s, holgCajon).filter((c) => c.k === 'arriba'), ...del('ancho', 'fondo'))
  else if (ref.part === 'trasera') campos.push(...camposCasco(s, holgCajon).filter((c) => c.k === 'traseras'), ...del('ancho', 'alto_total'))
  else campos.push(...del('zoclo', 'ancho', 'fondo'), ...(ref.part === 'base' ? camposCasco(s, holgCajon).filter((c) => c.k === 'base') : []))
  return { ref, nombre, mide: { w: caja.w, h: caja.h, d: caja.d }, campos, ...(nota && { nota }) }
}

/** Un accesorio: dónde va, cuánto mide y cuántos lleva, dentro de su espacio, su puerta o la cubierta. El de un cajón no se mueve: se quita o se pasa a otro. */
function piezaAcc(s: BaseState, L: DesignLayout, ref: BoxRef): Pieza | undefined {
  const d = ref.cuerpo ? alDia(s).cuerpos?.find((c) => c.id === ref.cuerpo)?.design : alDia(s), x = d && duenoAcc(d, ref.node!), it = x && accDe(x.acc.k)
  const mias = [...L.boxes, ...(L.enCajon ?? [])].filter((b) => b.ref?.part === 'accesorio' && b.ref.node === ref.node && b.ref.cuerpo === ref.cuerpo)
  if (!x || !it || !mias.length) return undefined
  const { acc: a, leaf: n } = x, e = s.opts.esp, b = junta3(mias), k = cuantosAcc(a, it), nota = NOTA.accesorio
  const pega = mias[0].acc?.pega, nombre = pega && it.va === 'cajon' ? `${it.nombre} · cajón ${(pega.i ?? 0) + 1}` : it.nombre, campos: Campo[] = []
  if (it.va === 'cajon') return { ref, nombre, mide: { w: b.w, h: b.h, d: b.d }, campos, nota: 'Va adentro del cajón y se mueve con él.' }
  const r = n && [...L.regions, ...L.adentro].find((q) => q.id === n.id), f = pega && L.boxes.find((q) => mismaRef(q.ref, pega)), corta = it.cara === 'dentro' && r
  const z = f ? { x: corta ? Math.max(f.x, r.x) : f.x, y: corta ? Math.max(f.y, r.y) : f.y, w: corta ? Math.min(f.x + f.w, r.x + r.w) - Math.max(f.x, r.x) : f.w, h: corta ? Math.min(f.y + f.h, r.y + r.h) - Math.max(f.y, r.y) : f.h } : r ?? { x: it.id === 'tarja' && !d.sinCaja ? e : 0, y: b.y, w: s.values.ancho - (it.id === 'tarja' && !d.sinCaja ? 2 * e : 0), h: b.h }
  const mm = (q: CampoK, label: string, valor: number, min: number, max: number, fijo: boolean): Campo => ({ k: q, label, tipo: 'mm', valor, min: Math.min(valor, Math.ceil(min)), max: Math.max(valor, Math.floor(max)), fijo, auto: true, node: a.id }), rango = (m: number | { min: number; max: number }) => (typeof m === 'number' ? m : m.max)
  if (it.va === 'lado') campos.push({ k: 'acc_lado', label: 'De qué lado va', tipo: 'opcion', valor: a.lado ?? 'i', min: 0, max: 0, fijo: true, auto: false, node: a.id, opciones: [{ v: 'i', label: 'Izquierda' }, { v: 'd', label: 'Derecha' }] })
  else if (it.va !== 'llena' && z.w - b.w >= 1) campos.push(mm('acc_x', 'Desde la izquierda', b.x - z.x, 0, z.w - b.w, a.x != null))
  if (it.va !== 'llena' && it.va !== 'cubierta' && z.h - b.h >= 1) campos.push(mm('acc_y', 'Desde abajo', b.y - z.y, 0, z.h - b.h, a.y != null))
  const pide = pideAcc(a, it)
  if (it.edita?.includes('w')) campos.push(mm('acc_w', 'Ancho', b.w, pide.w, Math.min(rango(it.w), it.id === 'espejo' ? z.w - 120 : z.w), a.w != null))
  if (it.edita?.includes('h')) campos.push(mm('acc_h', 'Alto', b.h, pide.h, Math.min(rango(it.h), z.h), a.h != null))
  if (it.n && k) { const cabe = (q: number) => !it.paso || q * it.paso <= z.w; let max = it.n.max; while (max > k && !cabe(max)) max--; campos.push({ k: 'acc_n', label: it.n.label, tipo: 'cuenta', valor: k, min: it.n.min, max, fijo: true, auto: false, node: a.id }) }
  return { ref, nombre, mide: { w: b.w, h: b.h, d: b.d }, campos, ...(nota && { nota }) }
}
const junta3 = (bs: Box[]) => { const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y)), z = Math.min(...bs.map((b) => b.z)); return { x, y, z, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y, d: Math.max(...bs.map((b) => b.z + b.d)) - z } }

/** Aplica un campo de `piezaDe` (null = automático). Si así no se puede armar, regresa el mueble como estaba, `ok` en falso y por qué. */
/** Para dónde hace crecer el mueble ese dato. */
const HACIA: Partial<Record<CampoK, 'ancho' | 'alto' | 'fondo'>> = { ancho_espacio: 'ancho', alto_espacio: 'alto', alto_cajon: 'alto', libre_w: 'ancho', libre_h: 'alto', libre_d: 'fondo', ancho: 'ancho', alto_total: 'alto', fondo: 'fondo' }
/**
 * Pide más de lo que hay por dentro: el mueble crece justo lo que falta y lo demás se queda como estaba. Nada si ese dato no hace crecer el
 * mueble. En uno empotrado manda el hueco de la pared: se dice y no se cambia.
 */
function agranda(s: BaseState, c: Campo, x: number, holg?: Holgura): Cambio | undefined {
  const k = HACIA[c.k], d = s.design ?? DEFAULT_DESIGN, espacio = /_(espacio|cajon)$/.test(c.k)
  if (!k || typeof c.valor !== 'number' || (!espacio && !c.cuerpo && !c.k.startsWith('libre'))) return undefined
  const mas = x - c.valor, { total, patas } = altosDe(s), ahora = k === 'alto' ? total : s.values[k], nuevo = Math.round(ahora + mas), max = MAXIMO[k], que = k === 'fondo' ? 'de fondo' : `de ${k}`
  const no = (t: string): Cambio => ({ base: s, ok: false, avisos: [t] })
  if (d.empotrado) return no(`Con ${cm(x)} no cabe: el hueco de la pared mide ${cm(ahora)} ${que}. Si mide más, cambia primero la medida del mueble.`)
  if (c.cuerpo || !espacio) {
    // Primero en el lugar que tiene; si no, recorriendo lo de junto; si no, creciendo todo el mueble parejo.
    const eje = k === 'ancho' ? 'x' : k === 'alto' ? 'y' : 'z', crecido = (): BaseState => ({ ...s, values: { ...s.values, [k]: s.values[k] + Math.round(mas) } })
    const intentos: (() => Cambio)[] = []
    if (c.cuerpo) {
      const { cuerpo, ...suyo } = c, sub = alDia(s).cuerpos?.find((q) => q.id === cuerpo), y = sub && cambiaCampo(muebleDe(s, sub), espacio ? suyo : { ...suyo, max: Math.max(x, c.max) }, x, holg)
      if (!sub || !y) return undefined
      if (!y.ok) return { ...y, base: s }
      if (!sub.nueva) intentos.push(() => revisa(conCuerpo(s, cuerpo!, y.base), [], holg))
      intentos.push(() => revisa(conCuerpoEmpuja(s, cuerpo!, y.base), [], holg), () => revisa(conCuerpoEmpuja(s, cuerpo!, y.base, true), [], holg))
      if (mas > 0) intentos.push(() => revisa(conCuerpo(crecido(), cuerpo!, y.base), [], holg))
    } else intentos.push(() => revisa(empuja(s, c.node!, eje, x), [], holg), () => revisa(cambiaLibre(crecido(), c.node!, (p) => crece(crecido(), p, eje, x)), [], holg))
    let porque = ''
    for (const f of intentos) {
      const r = f(), v = r.base.values[k], alto = k === 'alto' ? v + patas : v
      if (!r.ok) { porque ||= r.avisos[0] ?? ''; continue }
      if (alto > max) return no(`Con ${cm(x)} el mueble quedaría de ${cm(alto)} ${que}: lo más es ${cm(max)}.`)
      return v === s.values[k] ? r : { ...r, avisos: [`El mueble ${v > s.values[k] ? 'creció' : 'se hizo más chico'}: ahora mide ${cm(alto)} ${que}.`, ...r.avisos] }
    }
    if (mas < 0) return no(porque || 'Así no se puede armar.')
    return no(`Ahí caben hasta ${cm(c.max)}: topa con lo que tiene junto. Mueve o quita lo de al lado y ponle ${cm(x)}.`)
  }
  if (nuevo > max) return no(`Con ${cm(x)} el mueble quedaría de ${cm(nuevo)} ${que}: lo más es ${cm(max)}.`)
  const crecido = (design: Design): BaseState => ({ ...s, values: { ...s.values, [k]: k === 'alto' ? nuevo - patas : nuevo }, design }), dice = `El mueble creció: ahora mide ${cm(nuevo)} ${que}.`
  // El espacio y cada grupo donde está crecen lo mismo; sus vecinos conservan su medida.
  const dir = k === 'ancho' ? 'col' : 'row', L = acomodoDe(s, taller(holg))
  let q = c.k === 'alto_cajon' ? setAltoCajon(d, c.node!, c.i ?? 0, x) : d, id = c.node!, primero = c.k !== 'alto_cajon'
  for (;;) {
    const g = grupo(d.root, id, dir)
    if (!g) break
    const parte = g.s.parts[g.i].id, mide = L.splits[g.s.id]?.[g.i]
    if (mide == null) return undefined
    q = setEspacio(q, parte, primero ? x : mide + mas)
    primero = false; id = g.s.id
  }
  const r = revisa(crecido(q), [], holg)
  return r.ok ? { ...r, avisos: [dice, ...r.avisos] } : { ...r, base: s }
}
export function cambiaCampo(s: BaseState, c: Campo, valor: number | string | null, holgCajon?: Holgura): Cambio {
  const d = s.design ?? DEFAULT_DESIGN, e = s.opts.esp, no = (t: string): Cambio => ({ base: s, ok: false, avisos: [t] })
  const x = typeof valor === 'number' ? valor : NaN, mide = c.tipo === 'mm' || c.tipo === 'cuenta', u = (v: number) => (c.tipo === 'mm' ? cm(v) : String(v))
  if (valor === null && !c.auto) return no('Esta medida no puede quedar en automático.')
  if (valor !== null && mide && !Number.isFinite(x)) return no(`Falta: ${c.label}`)
  const suya = !!c.cuerpo && HACIA[c.k] !== undefined && valor !== null && x >= c.min - 0.5 && Math.abs(x - Number(c.valor)) > 0.5 && !!d.cuerpos?.find((q) => q.id === c.cuerpo)?.nueva
  const mayor = c.tipo === 'mm' && valor !== null && (x > c.max + 0.5 || (suya && !/_(espacio|cajon)$/.test(c.k))) ? agranda(s, c, x, holgCajon) : undefined
  if (mayor) return mayor.ok ? { ...mayor, avisos: [...new Set([...mayor.avisos, ...perdidos(s, mayor.base)])] } : { ...mayor, avisos: mayor.avisos.length ? mayor.avisos : ['Así no se puede armar.'] }
  if (valor !== null && mide && (x < c.min - 0.5 || x > c.max + 0.5)) return no(`${c.label}: ${c.min === c.max ? `solo puede ser ${u(c.min)}` : `puede ir de ${u(c.min)} a ${u(c.max)}`}.`)
  const mm = valor === null ? null : x, con = (design: Design): BaseState => ({ ...s, design }), vuela = (k: 'f' | 'i' | 'd') => con(setCubierta(d, { vuelo: { ...d.cubierta!.vuelo, [k]: x } }, e))
  // Lo suelto que va debajo de la cubierta sube o baja con su grueso.
  const cubre = (cub: Partial<Cubierta> | null): BaseState => { const r = setCubierta(alDia(s), cub, e), { ancho: W, alto: H, fondo: D } = s.values, g = gruesoCubierta(r.cubierta, e) - gruesoCubierta(d.cubierta, e); return con(!suelto(r) || !g ? r : { ...estira({ ...r, para: { W, H, D } }, W, H - g, D), para: { W, H, D } }) }
  const suelta1 = (fn: (p: PiezaLibre) => PiezaLibre) => revisa(cambiaLibre(s, c.node!, fn), [], holgCajon)
  let r: Cambio
  if (c.cuerpo) {
    const { cuerpo, ...suyo } = c, sub = alDia(s).cuerpos?.find((q) => q.id === cuerpo)
    if (!sub) return no('Esa parte ya no está en el mueble.')
    const y = cambiaCampo(muebleDe(s, sub), suyo, valor, holgCajon)
    if (!y.ok) return { ...y, base: s }
    r = revisa(conCuerpo(s, cuerpo, y.base), [], holgCajon)
  } else switch (c.k) {
    case 'abre': r = revisa(con(setAbre(d, c.node!, valor as Abre)), [], holgCajon); break
    case 'vidrio': r = revisa(con(setVidrio(d, c.node!, !!Number(valor))), [], holgCajon); break
    case 'adentro': r = revisa(con(setDentro(d, c.node!, valor as Fill)), [], holgCajon); break
    case 'altura_tubo': r = revisa(con(setAlturaTubo(d, c.node!, c.i ?? 0, mm)), [], holgCajon); break
    case 'tubos': r = revisa(con(setTubos(d, c.node!, x)), [], holgCajon); break
    case 'caja_alto': r = revisa(con(setCaja(d, c.node!, 'h', mm)), [], holgCajon); break
    case 'caja_largo': r = revisa(con(setCaja(d, c.node!, 'l', mm)), [], holgCajon); break
    case 'frentes': r = valor === 'antes' ? revisa(s, [], holgCajon) : revisa(con(conFrentesEn(d, valor === 'fuera' ? 'fuera' : 'dentro')), [], holgCajon); break
    case 'a_tope': r = revisa(setATope(s, !!Number(valor)), [], holgCajon); break
    case 'base': r = revisa(con(setCasco(d, { base: !!Number(valor) })), [], holgCajon); break
    case 'arriba': r = revisa(con(setCasco(d, { arriba: valor as 'techo' })), [], holgCajon); break
    case 'traseras': case 'niveladoras': r = revisa(con(setCasco(d, { [c.k]: x })), [], holgCajon); break
    case 'empotrado': {
      r = revisa(setEmpotrado(s, !!Number(valor)), [], holgCajon)
      if (r.ok && !esCloset(d) && !s.opts.cobro) r.avisos.push(Number(valor) ? 'Ahora se cobra por metro, como los demás clósets.' : 'Ya no se cobra por metro: vuelve a cobrarse por material.')
      break
    }
    case 'marco': r = revisa(con({ ...d, empotrado: { ...d.empotrado!, marco: Math.round(x) } }), [], holgCajon); break
    case 'maletero': r = revisa(con(setMaletero(d, !!Number(valor))), [], holgCajon); break
    case 'fijo_arriba': {
      r = revisa(ponArriba(s, valor as Arriba), [], holgCajon)
      const pasa = valor === 'sin' && r.ok ? puertaPasada(acomodoDe(r.base, taller(holgCajon))) : 0, conF = r.ok && acomodoDe(r.base, taller(holgCajon)).boxes.some((b) => b.ref?.part === 'fijo')
      if (valor === 'sin' && (pasa || conF)) return no(`Sin fijo no salen${pasa ? `: las puertas quedarían de ${cm(pasa)}` : ''} y la hoja mide ${cm(HOJA_ALTO)}. Déjale fijo, ponle maletero aparte o baja el alto del mueble.`)
      if (valor === 'fijo' && r.ok && !conF) return no('Aquí no cabe el fijo: las puertas de arriba quedarían muy cortas.')
      break
    }
    case 'fijo_alto': {
      r = revisa(con({ ...d, v: 2, fijo: { si: true, ...(mm != null && { alto: Math.round(mm) }) } }), [], holgCajon)
      const f = acomodoDe(r.base, taller(holgCajon)).boxes.find((b) => b.ref?.part === 'fijo')
      if (mm != null && (!f || Math.abs(f.h - mm) > 1)) return no('Con ese alto las puertas quedan muy cortas. Pon un fijo más angosto.')
      break
    }
    case 'aparte': r = revisa(con(setAparte(d, !!Number(valor), s.values.ancho)), [], holgCajon); break
    case 'led': r = revisa(con(setLed(d, x, s.values.ancho)), [], holgCajon); break
    case 'extra': { const { extras, ...q } = d, l = extras?.filter((_, i) => i !== c.i || !!Number(valor)); r = revisa(con({ ...q, ...(l?.length && { extras: l }) }), [], holgCajon); break }
    case 'libre_x': case 'libre_y': case 'libre_z': r = suelta1((p) => ({ ...p, [c.k.slice(6)]: x })); break
    case 'libre_w': case 'libre_h': case 'libre_d': r = suelta1((p) => crece(s, p, ({ w: 'x', h: 'y', d: 'z' } as const)[c.k.slice(6) as 'w'], x)); break
    case 'libre_q': r = suelta1((p) => cuantasSon(p, x)); break
    case 'libre_capas': r = suelta1((p) => conCapas(s, p, Number(valor))); break
    case 'libre_canto': r = suelta1((p) => ({ ...p, e: String(valor) })); break
    case 'ancho': case 'fondo': r = cambiaMedidas(s, { [c.k]: x }, holgCajon); break
    case 'alto_total': r = cambiaMedidas(s, { total: x }, holgCajon); break
    case 'patas': r = revisa(cambiaPatas(s, x), [], holgCajon); break
    case 'zoclo': r = revisa(con(setZoclo(d, x)), [], holgCajon); break
    case 'respaldo': r = revisa(con({ ...d, fondo: !!Number(valor) }), [], holgCajon); break
    case 'cubierta': r = revisa(cubre(valor === 'no' ? null : { mat: valor as Cubierta['mat'] }), [], holgCajon); break
    case 'cubierta_esp': r = revisa(cubre({ esp: d.cubierta?.mat === 'tablero' ? Number(valor) * e : x }), [], holgCajon); break
    case 'vuelo_f': r = revisa(vuela('f'), [], holgCajon); break
    case 'vuelo_i': r = revisa(vuela('i'), [], holgCajon); break
    case 'vuelo_d': r = revisa(vuela('d'), [], holgCajon); break
    case 'ancho_espacio': case 'alto_espacio': r = revisa(con(setEspacio(d, c.node!, mm)), [], holgCajon); break
    case 'alto_cajon': r = revisa(con(setAltoCajon(d, c.node!, c.i ?? 0, mm)), [], holgCajon); break
    case 'altura_repisa': r = revisa(con(setAlturaRepisa(d, c.node!, c.i ?? 0, mm)), [], holgCajon); break
    case 'cajones': r = revisa(con(setFill(d, c.node!, 'cajones', x)), [], holgCajon); break
    case 'repisas': r = revisa(con(setRepisas(d, c.node!, x)), [], holgCajon); break
    case 'puertas': r = revisa(con(setPuertas(d, c.node!, x)), [], holgCajon); break
    case 'acc_lado': r = revisa(con(cambiaAcc(d, c.node!, ({ lado: _l, ...a }) => ({ ...a, ...(valor === 'd' && { lado: 'd' as const }) }))), [], holgCajon); break
    case 'acc_x': case 'acc_y': case 'acc_w': case 'acc_h': case 'acc_n': r = revisa(con(cambiaAcc(d, c.node!, (a) => ponAcc(a, { [c.k.slice(4)]: mm ?? undefined }))), [], holgCajon); break
    default: return no('Eso todavía no se puede cambiar.')
  }
  if (r.ok) r = { ...r, avisos: [...new Set([...r.avisos, ...perdidos(s, r.base)])] }
  // Un mueble que ya traía algo que no cabe se deja arreglar poco a poco.
  const cfg = taller(holgCajon), ya = r.ok ? 0 : acomodoDe(s, cfg).faltas.length
  if (ya && acomodoDe(r.base, cfg).faltas.length <= ya) return { ...r, ok: true }
  return r.ok ? r : { ...r, base: s, avisos: r.avisos.length ? r.avisos : ['Así no se puede armar.'] }
}
/** Pone patas de madera de ese alto, o las quita con 0. El alto total no cambia. */
export const cambiaPatas = (s: BaseState, mm: number): BaseState => (mm > 0 ? conPatas(s, altosDe(s).total, Math.round(mm)) : conApoyo(s, 'normal'))

// Al arrastrar se pregunta lo mismo muchas veces por segundo: se guarda lo último, porque el mueble del que se jala no cambia hasta soltar.
let agarrada: { s: BaseState; ref: string; holg?: Holgura; p?: Pieza } | undefined
const piezaAgarrada = (s: BaseState, ref: BoxRef, holg?: Holgura): Pieza | undefined => {
  const k = JSON.stringify(ref)
  if (agarrada?.s !== s || agarrada.ref !== k || agarrada.holg !== holg) agarrada = { s, ref: k, holg, p: piezaDe(s, ref, holg) }
  return agarrada.p
}
/** Arrastrar una pieza `delta` mm desde donde estaba al agarrarla (a la derecha o hacia arriba), de 1 cm en 1 cm y sin pasarse de lo que cabe. Del cajón se jala su orilla de arriba. `s` es el mueble al empezar. */
export function arrastraPieza(s: BaseState, ref: BoxRef, delta: number, holgCajon?: Holgura): BaseState {
  if (ref.cuerpo && (ref.part === 'division' || ref.part === 'repisa_fija')) {
    const { cuerpo, ...r } = ref, c = alDia(s).cuerpos?.find((x) => x.id === cuerpo), sub = c && muebleDe(s, c), y = sub && arrastraPieza(sub, r, delta, holgCajon)
    return !y || y === sub ? s : conCuerpo(s, cuerpo, y)
  }
  if (ref.part === 'libre') {
    // Una acostada se mueve para arriba y para abajo; las demás, a los lados.
    const p = alDia(s).libres?.find((x) => x.id === ref.node), k = p?.eje === 'y' && gruesoLibre(p, s.opts.esp) ? 'libre_y' : 'libre_x', c = piezaAgarrada(s, ref, holgCajon)?.campos.find((x) => x.k === k)
    if (!c || typeof c.valor !== 'number') return s
    const r = cambiaCampo(s, c, Math.max(c.min, Math.min(c.max, Math.round((c.valor + delta) / 10) * 10)), holgCajon)
    return r.ok ? r.base : s
  }
  if ((ref.part === 'division' || ref.part === 'repisa_fija') && ref.node) {
    const d = s.design ?? DEFAULT_DESIGN, cfg = taller(holgCajon), L = acomodoDe(s, cfg), sz = L.splits[ref.node]
    if (!sz) return s
    const r = { ...s, design: dragDivider(d, `${ref.node}:${ref.i ?? 0}`, sz, ref.part === 'division' ? delta : -delta) }
    return acomodoDe(r, cfg).faltas.length > L.faltas.length ? s : r
  }
  const k: CampoK | undefined = ({ repisa: 'altura_repisa', tubo: 'altura_tubo', cajon: 'alto_cajon', lateral: 'ancho', techo: 'alto_total', cubierta: 'alto_total' } as Partial<Record<Parte, CampoK>>)[ref.part]
  const cs = k && piezaAgarrada(s, ref, holgCajon)?.campos, c = cs && (cs.find((x) => x.k === k) ?? (ref.part === 'cubierta' ? camposMueble(s, holgCajon).find((x) => x.k === k) : undefined))
  if (!c || typeof c.valor !== 'number') return s
  const v = Math.max(c.min, Math.min(c.max, Math.round((c.valor + delta) / 10) * 10))
  const r = cambiaCampo(s, c, v, holgCajon)
  return r.ok ? r.base : s
}

// ── Accesorios, jaladeras y empezar de cero ─────────────────────────────────────────────────────────────────────────
/** Cambia el diseño de donde está la pieza: el del mueble o el de una de sus cajas. */
function enDiseno(s: BaseState, cuerpo: string | undefined, fn: (d: Design) => Design): BaseState {
  const d = alDia(s)
  return { ...s, key: DESIGN_KEY, design: cuerpo ? { ...d, v: 2, cuerpos: d.cuerpos?.map((c) => (c.id === cuerpo ? { ...c, design: fn(c.design) } : c)) } : { ...fn(d), v: 2 } }
}
/** Sin medida (`undefined`) vuelve a acomodarse solo. */
const ponAcc = (a: Acc, m: Partial<Omit<Acc, 'id' | 'k'>>): Acc => Object.fromEntries(Object.entries({ ...a, ...m }).filter(([, v]) => v !== undefined).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v) : v])) as Acc
const noEs = (s: BaseState, t: string): Cambio => ({ base: s, ok: false, avisos: [t] })
/** Pone de una vez lo que va en todo el mueble (los `mueble` del catálogo). */
export function ponAlMueble(s: BaseState, que: string, holg?: Holgura): Cambio {
  const d = alDia(s), e = s.opts.esp, con = (design: Design, r: BaseState = s): BaseState => ({ ...r, key: DESIGN_KEY, design: { ...design, v: 2 } }), op = (o: Partial<BaseState['opts']>): BaseState => ({ ...con(d), opts: { ...s.opts, ...o } })
  const usa = (r: BaseState) => revisaCon(s, r, holg)
  if (d.empotrado && ['cubierta', 'zoclo', 'patas', 'ruedas'].includes(que)) return noEs(s, 'Va empotrado: no lleva cubierta, zoclo ni patas.')
  switch (que) {
    case 'cubierta': {
      if (d.cubierta) return noEs(s, 'Ya lleva cubierta: tócala para cambiarla.')
      const con1 = setCubierta(d, { mat: 'tablero' }, e), { ancho: W, alto: H, fondo: D } = s.values, g = gruesoCubierta(con1.cubierta, e)
      return usa(con(suelto(con1) ? { ...estira({ ...con1, para: { W, H, D } }, W, H - g, D), para: { W, H, D } } : con1))
    }
    case 'zoclo': return d.sinBase || d.sinCaja ? noEs(s, 'Sin base no lleva zoclo.') : d.zoclo && !patasDe(s) ? noEs(s, 'Ya lleva zoclo.') : usa(con(setZoclo(d, 80), s.opts.apoyo && s.opts.apoyo !== 'normal' ? conApoyo(s, 'normal') : s))
    case 'patas': return patasDe(s) ? noEs(s, 'Ya lleva patas de madera.') : usa(cambiaPatas(con({ ...d, zoclo: 0 }), 100))
    case 'ruedas': return s.opts.apoyo === 'ruedas' ? noEs(s, 'Ya lleva ruedas.') : usa(conApoyo(con({ ...d, zoclo: 0 }), 'ruedas'))
    case 'caja': return agregaCaja(s, { lado: 'd', w: 600, h: s.values.alto, d: s.values.fondo }, holg)
    case 'maletero': return maleteroDe(d.root) ? noEs(s, 'Ya lleva maletero.') : d.sinCaja ? noEs(s, 'Aquí no cabe un maletero.') : usa(con(setMaletero(d, true)))
    case 'suave': return s.opts.suave ? noEs(s, 'Ya lleva bisagras de cierre suave.') : usa(op({ suave: true }))
    case 'oculta': return s.opts.corredera === 'oculta' ? noEs(s, 'Ya lleva correderas ocultas.') : usa(op({ corredera: 'oculta' }))
    case 'push': return s.opts.pushOpen ? noEs(s, 'Ya se abre empujando.') : usa(op({ pushOpen: true, gola: undefined }))
    default: return noEs(s, 'Eso todavía no se puede agregar.')
  }
}
/** Una tabla o un costado suelto en el primer lugar donde quepa; si no cabe del tamaño normal, más chico. */
export function ponSuelta(s: BaseState, que: 'tabla' | 'costado', holg?: Holgura): Cambio & { ref: BoxRef } {
  const p = libreNueva(s, que), mas = [1, 0.7, 0.45, 0.25].map((q) => ({ ...p, w: Math.max(50, Math.round(p.w * q)), h: Math.max(50, Math.round(p.h * q)), d: Math.max(50, Math.round(p.d * q)) }))
  let r = ponLibre(s, mas[0], holg)
  for (const m of mas.slice(1)) { if (r.ok) break; const x = ponLibre(s, m, holg); if (x.ok) r = x }
  return r
}
/**
 * Pone una jaladera: con `ref`, solo en esa puerta o cajón (null = la del mueble); sin `ref`, en todo el mueble. La barra y el botón
 * normales se guardan como siempre, para que un teléfono sin actualizar vea lo mismo.
 */
export function setJala(s: BaseState, j: Jala | null, ref?: BoxRef, holg?: Holgura): Cambio {
  if (j && !JALADERAS.some((x) => x.id === j.k)) return noEs(s, 'Esa jaladera no está en la lista.')
  const { pushOpen, gola, ...resto } = s.opts, avisos = pushOpen || gola ? [`Ya no se abre ${pushOpen ? 'empujando' : 'con gola'}: las demás llevan la jaladera del mueble.`] : []
  if (ref) {
    const r = enDiseno({ ...s, opts: resto }, ref.cuerpo, (d) => ({ ...d, root: cambia(d.root, ref.node!, (n) => (n.kind === 'leaf' ? conFrentes(n, frentesDe(n).map((f, i) => (i === (ref.i ?? 0) ? { ...f, jala: j } : f))) : n)) }))
    const d = ref.cuerpo ? r.design!.cuerpos?.find((c) => c.id === ref.cuerpo)?.design : r.design!, n = d && findNode(d.root, ref.node!)
    if (n?.kind !== 'leaf' || (ref.part !== 'puerta' && ref.part !== 'cajon') || (ref.i ?? 0) >= cuantosFrentes(n)) return noEs(s, 'Esa puerta o cajón ya no está.')
    return revisaCon(s, r, holg, avisos)
  }
  const { jaladera: _j, ...opts } = resto, d = sinJalas(alDia(s)), { sinJaladeras: _s, ...dis } = d, it = jalaDe(j?.k), normal = !j || (!it.precio && j.c == null && !j.o && !j.y)
  if (j?.k === 'ninguna') return revisaCon(s, { ...s, key: DESIGN_KEY, opts, design: { ...dis, v: 2, sinJaladeras: true } }, holg)
  return revisaCon(s, { ...s, key: DESIGN_KEY, opts: { ...opts, ...((it.vieja !== 'barra' || j) && { jaladera: it.vieja }) }, design: { ...dis, v: 2, ...(!normal && { jala: j }) } }, holg)
}
/** Qué jaladera lleva esa puerta o cajón, o todo el mueble. */
export function jalaEn(s: BaseState, ref?: BoxRef): Jala {
  if (s.opts.pushOpen || s.opts.gola) return { k: 'ninguna' }
  const d = s.design ?? DEFAULT_DESIGN, x = ref?.cuerpo ? d.cuerpos?.find((c) => c.id === ref.cuerpo)?.design : d, n = ref?.node && x ? findNode(x.root, ref.node) : undefined
  return (n?.kind === 'leaf' && n.jalas?.[ref!.i ?? 0]) || d.jala || { k: jaladeraDe(s) }
}
/** Le cambia su lugar, su medida o su cantidad a un accesorio. Lo que va `undefined` vuelve a acomodarse solo. */
export function setAcc(s: BaseState, ref: BoxRef, m: Partial<Omit<Acc, 'id' | 'k'>>, holg?: Holgura): Cambio {
  const r = enDiseno(s, ref.cuerpo, (d) => cambiaAcc(d, ref.node!, (a) => ponAcc(a, m)))
  return accsTodos(alDia(s)).some((a) => a.id === ref.node) ? revisaCon(s, r, holg) : noEs(s, 'Ese accesorio ya no está.')
}
export const quitaAcc = (s: BaseState, ref: BoxRef, holg?: Holgura): Cambio => revisaCon(s, enDiseno(s, ref.cuerpo, (d) => cambiaAcc(d, ref.node!, () => undefined)), holg, [])
/** Otro igual: junto al que ya está o, si ahí no cabe, en otro espacio, puerta o cajón donde sí. */
export function otroAcc(s: BaseState, ref: BoxRef, holg?: Holgura): (Cambio & { ref: BoxRef }) | undefined {
  const d0 = alDia(s), d = ref.cuerpo ? d0.cuerpos?.find((c) => c.id === ref.cuerpo)?.design : d0, x = d && duenoAcc(d, ref.node!), it = x && accDe(x.acc.k), cfg = taller(holg)
  if (!d || !x || !it) return undefined
  const L0 = acomodoDe(s, cfg), ya = L0.faltas.length, id = ID(), va = (r: BaseState) => { const L = acomodoDe(r, cfg); return L.faltas.length <= ya && (L.ok || !L0.ok) && [...L.boxes, ...(L.enCajon ?? [])].some((b) => b.ref?.node === id) }
  const { x: _x, y, i: _i, lado, ...base } = x.acc, si = (r: BaseState): (Cambio & { ref: BoxRef }) | undefined => (va(r) ? { ...revisaCon(s, r, holg), ref: { node: id, part: 'accesorio', i: 0, ...(ref.cuerpo && { cuerpo: ref.cuerpo }) } } : undefined)
  const pasos = (hasta: number) => Array.from({ length: Math.max(1, Math.floor(hasta / 50) + 1) }, (_, i) => i * 50)
  if (!x.leaf) { for (const q of pasos(s.values.ancho)) { const r = si({ ...s, design: { ...d0, acc: [...(d0.acc ?? []), { ...base, id, x: q }] } }); if (r) return r } return undefined }
  const pon = (n: Leaf, a: Acc) => si(enDiseno(s, ref.cuerpo, (q) => ({ ...q, root: cambia(q.root, n.id, (m) => (m.kind === 'leaf' ? { ...m, acc: [...(m.acc ?? []), a] } : m)) })))
  const hojas = (n: DNode): Leaf[] => (n.kind === 'split' ? n.parts.flatMap(hojas) : [n, ...(n.dentro ? hojas(n.dentro) : [])]), todas = hojas(d.root)
  for (const n of [x.leaf, ...todas.filter((q) => q.id !== x.leaf!.id)]) {
    const r = [...L0.regions, ...L0.adentro].find((q) => q.id === n.id)
    if (!r) continue
    if (enFrente(x.acc)) {
      const f = frentesDe(n)
      for (let i = 0; i < f.length; i++) if (!f[i].acc.some((a) => a.k === it.id)) { const o = pon(n, { ...base, id, ...(i && { i }) }); if (o) return o }
      continue
    }
    if (it.va === 'lado') { for (const l of lado === 'd' ? [undefined, 'd' as const] : ['d' as const, undefined]) { const o = pon(n, { ...base, id, ...(l && { lado: l }) }); if (o) return o } continue }
    // Primero en su mismo renglón, para que queden parejos.
    for (const h of it.va === 'fondo' ? [y, ...pasos(r.h).map((q) => q * 2).filter((q) => q <= r.h)] : [y]) for (const q of it.va === 'llena' ? [undefined] : [undefined, ...pasos(r.w)]) { const o = pon(n, { ...base, id, ...(q != null && { x: q }), ...(h != null && { y: h }) }); if (o) return o }
  }
  return undefined
}
/** Una caja vacía de esa medida (`total` = del piso hasta arriba), lista para agregarle cosas. Se queda el tablero que ya tenía elegido. */
export function desdeCero(s: BaseState, m: { ancho: number; total: number; fondo: number; /** Clóset empotrado: solo su marco. */ empotrado?: boolean }): BaseState {
  const { patas: _p, apoyo: _a, pushOpen: _u, gola: _g, jaladera: _j, ...opts } = s.opts, { kitchen: _k, ...r } = s
  return setEmpotrado({ ...r, key: DESIGN_KEY, values: { ancho: Math.round(m.ancho), alto: Math.round(m.total), fondo: Math.round(m.fondo) }, opts: { ...opts, cubierta: false }, design: { v: 2, root: leaf(), zoclo: 0, fondo: true, aTope: true, frentes: 'dentro' } }, !!m.empotrado)
}
