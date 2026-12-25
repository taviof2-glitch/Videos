// Diseñador de muebles por módulos: el mueble es una caja que se divide en columnas y niveles; cada espacio lleva
// algo (repisas, tubo, puerta, cajones o nada). De ahí salen la vista 3D, el despiece, los herrajes y el precio (con el
// mismo cálculo de Bases: el diseño vive en BaseState.design con la clave «disenador»). Medidas en mm.
import type { BaseOpts, BPiece, Built, CubiertaTipo, FrontPart, Hardware } from './bases'

export type Fill = 'abierto' | 'repisas' | 'tubo' | 'tubo2' | 'puerta' | 'puertas' | 'cajones'
export const FILL_LABEL: Record<Fill, string> = { abierto: 'Abierto', repisas: 'Repisas', tubo: 'Tubo', tubo2: 'Doble tubo', puerta: 'Puerta', puertas: '2 puertas', cajones: 'Cajones' }

// Los campos opcionales son de la versión 2 (`Design.v`): sin ellos el mueble sale idéntico a como salía antes.
export type Leaf = {
  id: string; kind: 'leaf'; fill: Fill
  /** Repisas o cajones; en `puertas`, cuántas si son 3 o más. */
  n: number
  /** Alto fijo (mm) del frente de cada cajón, de abajo hacia arriba; null = se reparte. */
  altos?: (number | null)[]
  /** A qué altura va cada repisa (mm, del piso del espacio a su cara de abajo), de abajo hacia arriba; null = se reparte. */
  pos?: (number | null)[]
  /** Lo que va atrás de las puertas (repisas, tubo o divisiones; ahí adentro no van frentes). */
  dentro?: DNode
}
export type Split = { id: string; kind: 'split'; /** col = lado a lado; row = uno arriba de otro (el primero es el de arriba). */ dir: 'col' | 'row'; parts: DNode[]; /** Medida fija de cada parte (mm); null = se reparte. */ sizes: (number | null)[] }
export type DNode = Leaf | Split
/** `tablero`: del mismo tablero, encima de los laterales (en lugar del techo). Los demás son comprados, van sobre el techo y se cobran por metro. */
export type Cubierta = { mat: 'tablero' | CubiertaTipo; /** Grueso (mm); de tablero va en capas del grueso del mueble. */ esp: number; /** Lo que vuela al frente, a la izquierda y a la derecha (mm). */ vuelo: { f: number; i: number; d: number } }
export type Design = {
  root: DNode; /** Alto del zoclo (0 = sin zoclo). */ zoclo: number; /** Lleva fondo de 3 mm. */ fondo: boolean
  /** 2 = usa algo que una app vieja no entiende (cortaría o cobraría mal): sus piezas se fijan al entrar a una obra. */
  v?: 2
  cubierta?: Cubierta
  /** Armado como los muebles del catálogo: cómo va el fondo, si lleva amarre atrás del zoclo y soportes a la pared. Lo pone `toDesign`. */
  armado?: { fondo: 'sobrepuesto' | 'embutido'; amarre?: true; soportes?: number }
  /** El mueble del catálogo de donde salió, para poder regresar a él. */
  origen?: { key: string; values: Record<string, number>; opts: BaseOpts }
  /** Lo que se supuso al leer una foto y hay que confirmar. */
  revisa?: { id: string; que: string }[]
}

export const DESIGN_KEY = 'disenador'
const uid = () => Math.random().toString(36).slice(2, 10)
export const leaf = (fill: Fill = 'abierto', n = 0): Leaf => ({ id: uid(), kind: 'leaf', fill, n })
export const split = (dir: 'col' | 'row', parts: DNode[], sizes?: (number | null)[]): Split => ({ id: uid(), kind: 'split', dir, parts, sizes: sizes ?? parts.map(() => null) })

export const DEFAULT_DESIGN: Design = { zoclo: 0, fondo: true, root: split('col', [split('row', [leaf('repisas', 1), leaf('tubo')], [350, null]), split('row', [leaf('repisas', 1), leaf('repisas', 4)], [350, null])]) }

/** Diseños para empezar (medidas sugeridas en `v`). */
export const DESIGN_PRESETS: { name: string; v: { ancho: number; alto: number; fondo: number }; make: () => Design }[] = [
  { name: 'Closet de 2 torres', v: { ancho: 1800, alto: 2400, fondo: 600 }, make: () => ({ zoclo: 0, fondo: true, root: split('col', [split('row', [leaf('repisas', 1), leaf('tubo')], [350, null]), split('row', [leaf('repisas', 1), leaf('repisas', 4)], [350, null])]) }) },
  { name: 'Closet con cajonera', v: { ancho: 2400, alto: 2400, fondo: 600 }, make: () => ({ zoclo: 0, fondo: true, root: split('col', [split('row', [leaf('repisas', 1), leaf('tubo')], [350, null]), split('row', [leaf('repisas', 1), leaf('repisas', 2), leaf('cajones', 4)], [350, null, 800]), split('row', [leaf('repisas', 1), leaf('tubo2')], [350, null])]) }) },
  { name: 'Ropero con puertas', v: { ancho: 1200, alto: 2000, fondo: 550 }, make: () => ({ zoclo: 80, fondo: true, root: split('row', [leaf('puertas'), leaf('cajones', 2)], [null, 400]) }) },
  { name: 'Librero', v: { ancho: 1200, alto: 1800, fondo: 300 }, make: () => ({ zoclo: 80, fondo: true, root: split('col', [leaf('repisas', 4), leaf('repisas', 4)]) }) },
  { name: 'Mueble de TV', v: { ancho: 1800, alto: 500, fondo: 400 }, make: () => ({ zoclo: 0, fondo: true, root: split('col', [leaf('puerta'), leaf('abierto'), leaf('cajones', 2)], [450, null, 450]) }) },
  { name: 'Cajonera', v: { ancho: 600, alto: 900, fondo: 500 }, make: () => ({ zoclo: 80, fondo: true, root: leaf('cajones', 4) }) },
  { name: 'Closet de 3 torres con puertas', v: { ancho: 2400, alto: 2400, fondo: 600 }, make: () => ({ zoclo: 80, fondo: true, root: split('col', [split('row', [leaf('puertas'), leaf('cajones', 2)], [null, 450]), leaf('puertas'), split('row', [leaf('puertas'), leaf('cajones', 2)], [null, 450])]) }) },
  { name: 'Cómoda de 6 cajones', v: { ancho: 1200, alto: 850, fondo: 450 }, make: () => ({ zoclo: 80, fondo: true, root: split('col', [leaf('cajones', 3), leaf('cajones', 3)]) }) },
  { name: 'Buró', v: { ancho: 450, alto: 550, fondo: 400 }, make: () => ({ zoclo: 60, fondo: true, root: split('row', [leaf('abierto'), leaf('cajones', 2)], [140, null]) }) },
  { name: 'Zapatera', v: { ancho: 800, alto: 1200, fondo: 350 }, make: () => ({ zoclo: 60, fondo: true, root: split('col', [leaf('repisas', 5), leaf('repisas', 5)]) }) },
  { name: 'Despensero', v: { ancho: 800, alto: 2100, fondo: 500 }, make: () => ({ zoclo: 80, fondo: true, root: split('row', [leaf('puertas'), leaf('cajones', 2), leaf('puertas')], [null, 400, 700]) }) },
  { name: 'Mueble de baño', v: { ancho: 900, alto: 750, fondo: 450 }, make: () => ({ zoclo: 100, fondo: true, root: split('col', [leaf('puertas'), leaf('cajones', 3)], [null, 350]) }) },
  { name: 'Centro de entretenimiento', v: { ancho: 2400, alto: 1900, fondo: 400 }, make: () => ({ zoclo: 60, fondo: true, root: split('col', [split('row', [leaf('repisas', 3), leaf('puerta')], [null, 500]), split('row', [leaf('repisas', 1), leaf('abierto'), leaf('cajones', 2)], [350, null, 400]), split('row', [leaf('repisas', 3), leaf('puerta')], [null, 500])], [500, null, 500]) }) },
  { name: 'Caja vacía', v: { ancho: 1000, alto: 1000, fondo: 500 }, make: () => ({ zoclo: 0, fondo: true, root: leaf('abierto') }) },
]

// ── Edición del árbol ───────────────────────────────────────────────────────────────────────────────────────────────
const mapNode = (n: DNode, id: string, fn: (x: DNode) => DNode): DNode => (n.id === id ? fn(n) : n.kind === 'split' ? { ...n, parts: n.parts.map((p) => mapNode(p, id, fn)) } : n.dentro ? { ...n, dentro: mapNode(n.dentro, id, fn) } : n)
export const findNode = (n: DNode, id: string): DNode | undefined => (n.id === id ? n : n.kind === 'split' ? n.parts.map((p) => findNode(p, id)).find(Boolean) : n.dentro && findNode(n.dentro, id))
export function parentOf(n: DNode, id: string): Split | undefined {
  if (n.kind !== 'split') return n.dentro && parentOf(n.dentro, id)
  if (n.parts.some((p) => p.id === id)) return n
  for (const p of n.parts) { const r = parentOf(p, id); if (r) return r }
  return undefined
}

/** Divide un espacio en `count` partes (lo que tenía se queda en la primera). */
/** La primera parte conserva el id del espacio, para que siga elegido después de dividir. */
export const divide = (d: Design, id: string, dir: 'col' | 'row', count: number): Design => ({ ...d, root: mapNode(d.root, id, (x) => split(dir, [x, ...Array.from({ length: Math.max(1, count - 1) }, () => leaf())])) })
export const setFill = (d: Design, id: string, fill: Fill, n?: number): Design => ({ ...d, root: mapNode(d.root, id, (x) => (x.kind === 'leaf' ? ajustaListas(x, fill, n ?? (fill === 'repisas' ? Math.max(1, x.n || 2) : fill === 'cajones' ? Math.max(1, x.n || 3) : 0)) : x)) })
/** Cambia lo que lleva un espacio sin dejar medidas fijas que ya no le tocan (los cajones y repisas que quedan conservan la suya). */
function ajustaListas({ altos, pos, dentro, ...x }: Leaf, fill: Fill, n: number): Leaf {
  const lista = (l: (number | null)[] | undefined, suya: boolean) => { const r = suya && l ? Array.from({ length: Math.max(1, Math.round(n)) }, (_, i) => l[i] ?? null) : []; return r.some((v) => v != null) ? r : undefined }
  const a = lista(altos, fill === 'cajones'), p = lista(pos, fill === 'repisas')
  // Con un cajón fijo de menos, alguno tiene que absorber lo que queda.
  if (a && !a.includes(null)) a[a.length - 1] = null
  return { ...x, fill, n, ...(a?.some((v) => v != null) && { altos: a }), ...(p && { pos: p }), ...(dentro && (fill === 'puerta' || fill === 'puertas') && { dentro }) }
}
/** Quita la división: el grupo vuelve a ser un solo espacio (con lo que tenía su primera parte si era un espacio). */
export function unsplit(d: Design, id: string): Design {
  const p = parentOf(d.root, id)
  if (!p) return d
  const first = p.parts[0]
  return { ...d, root: mapNode(d.root, p.id, () => (first.kind === 'leaf' ? { ...first, id: uid() } : leaf())) }
}
/** Medida fija (mm) de una parte dentro de su grupo; null = automática. */
export function setSize(d: Design, id: string, mm: number | null): Design {
  const p = parentOf(d.root, id)
  if (!p) return d
  const i = p.parts.findIndex((x) => x.id === id)
  return { ...d, root: mapNode(d.root, p.id, (x) => (x.kind === 'split' ? { ...x, sizes: x.sizes.map((s, k) => (k === i ? (mm && mm > 0 ? Math.round(mm) : null) : s)) } : x)) }
}

const reId = (n: DNode): DNode => (n.kind === 'leaf' ? { ...n, id: uid(), ...(n.dentro && { dentro: reId(n.dentro) }) } : { ...n, id: uid(), parts: n.parts.map(reId) })
const firstLeaf = (n: DNode): Leaf => (n.kind === 'leaf' ? n : firstLeaf(n.parts[0]))

/** Lo que se le puede poner a un espacio con un toque: lo sencillo y combinaciones ya armadas. */
export const COMBOS: { name: string; make: () => DNode }[] = [
  { name: 'Abierto', make: () => leaf('abierto') },
  { name: 'Repisas', make: () => leaf('repisas', 3) },
  { name: 'Tubo', make: () => leaf('tubo') },
  { name: 'Doble tubo', make: () => leaf('tubo2') },
  { name: 'Puerta', make: () => leaf('puerta') },
  { name: '2 puertas', make: () => leaf('puertas') },
  { name: 'Cajones', make: () => leaf('cajones', 3) },
  { name: 'Repisa y tubo', make: () => split('row', [leaf('repisas', 1), leaf('tubo')], [350, null]) },
  { name: 'Tubo y cajones', make: () => split('row', [leaf('tubo'), leaf('cajones', 3)], [null, 600]) },
  { name: 'Repisas y cajones', make: () => split('row', [leaf('repisas', 3), leaf('cajones', 2)], [null, 400]) },
  { name: 'Puertas y cajones', make: () => split('row', [leaf('puertas'), leaf('cajones', 2)], [null, 400]) },
  { name: 'Nicho y puerta', make: () => split('row', [leaf('abierto'), leaf('puerta')], [300, null]) },
]
/** Pone en un espacio algo del catálogo; regresa también qué espacio queda elegido. */
export function applyCombo(d: Design, id: string, make: () => DNode, room?: { w: number; h: number }): { design: Design; id: string } {
  let made = make()
  // Si la medida fija de la combinación no cabe bien en el espacio (más de 60 %), se reparte parejo.
  if (made.kind === 'split' && room) {
    const avail = made.dir === 'col' ? room.w : room.h
    if (made.sizes.reduce<number>((a, s) => a + (s ?? 0), 0) > avail * 0.6) made = { ...made, sizes: made.parts.map(() => null) }
  }
  const node = made.kind === 'leaf' ? { ...made, id } : made
  return { design: { ...d, root: mapNode(d.root, id, () => node) }, id: firstLeaf(node).id }
}
/** Otro espacio igual, pegado al elegido (en su mismo grupo; si es todo el mueble, se parte en dos columnas). */
export function duplicatePart(d: Design, id: string): { design: Design; id: string } {
  const n = findNode(d.root, id)
  if (!n) return { design: d, id }
  const copy = reId(n)
  const p = parentOf(d.root, id)
  if (!p) return { design: { ...d, root: split('col', [n, copy]) }, id: firstLeaf(copy).id }
  const i = p.parts.findIndex((x) => x.id === id)
  const sizes = p.sizes.length === p.parts.length ? p.sizes : p.parts.map(() => null)
  return { design: { ...d, root: mapNode(d.root, p.id, (x) => (x.kind === 'split' ? { ...x, parts: [...p.parts.slice(0, i + 1), copy, ...p.parts.slice(i + 1)], sizes: [...sizes.slice(0, i + 1), sizes[i], ...sizes.slice(i + 1)] } : x)) }, id: firstLeaf(copy).id }
}
/** Quita un espacio de su grupo (los demás se reparten el lugar). Si quedaba uno solo, el grupo desaparece. */
export function removePart(d: Design, id: string): Design {
  const p = parentOf(d.root, id)
  if (!p) return d
  const i = p.parts.findIndex((x) => x.id === id)
  const parts = p.parts.filter((_, k) => k !== i)
  if (parts.length === 1) return { ...d, root: mapNode(d.root, p.id, () => parts[0]) }
  return { ...d, root: mapNode(d.root, p.id, (x) => (x.kind === 'split' ? { ...x, parts, sizes: (p.sizes.length === p.parts.length ? p.sizes : p.parts.map(() => null)).filter((_, k) => k !== i).map((s, k, all) => (all.every((v) => v !== null) && k === all.length - 1 ? null : s)) } : x)) }
}
/** Agrega una torre (columna) al final del mueble. */
export function addColumn(d: Design): { design: Design; id: string } {
  const nl = leaf('repisas', 3)
  const r = d.root
  if (r.kind === 'split' && r.dir === 'col') return { design: { ...d, root: { ...r, parts: [...r.parts, nl], sizes: [...(r.sizes.length === r.parts.length ? r.sizes : r.parts.map(() => null)), null] } }, id: nl.id }
  return { design: { ...d, root: split('col', [r, nl]) }, id: nl.id }
}

/**
 * Arrastrar una división (o repisa fija) en el 3D: la parte de antes crece `delta` mm y la de después se encoge lo mismo.
 * `sizes` son las medidas reales del grupo al empezar a arrastrar. Se ajusta a centímetros y deja mínimo 10 cm por lado.
 */
export function dragDivider(d: Design, grabId: string, sizes: number[], delta: number, min = 100): Design {
  const [splitId, idx] = grabId.split(':')
  const i = Number(idx)
  if (!(i >= 0) || i + 1 >= sizes.length) return d
  const both = sizes[i] + sizes[i + 1]
  if (both < 2 * min) return d
  const a = Math.max(min, Math.min(both - min, Math.round((sizes[i] + delta) / 10) * 10))
  return { ...d, root: mapNode(d.root, splitId, (x) => (x.kind === 'split' ? { ...x, sizes: sizes.map((_s, k) => (k === i ? a : k === i + 1 ? Math.round((both - a) * 10) / 10 : (x.sizes[k] ?? null))) } : x)) }
}

// ── Acomodo ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export type Parte = 'lateral' | 'base' | 'techo' | 'zoclo' | 'amarre' | 'fondo' | 'cubierta' | 'division' | 'repisa_fija' | 'repisa' | 'tubo' | 'puerta' | 'cajon' | 'pata'
/** Qué pieza es una caja: `node` = el espacio (repisa, tubo, puerta, cajón) o el grupo (división, repisa fija); `i` = cuál, contando de abajo hacia arriba y de izquierda a derecha (las repisas fijas, de arriba hacia abajo como sus partes). */
export type BoxRef = { node?: string; part: Parte; i?: number }
export const mismaRef = (a?: BoxRef, b?: BoxRef) => !!a && !!b && a.part === b.part && a.node === b.node && (a.i ?? 0) === (b.i ?? 0)
/** Caja 3D: posición desde la esquina de atrás, abajo, izquierda (x a la derecha, y hacia arriba, z hacia el frente). */
export type Box = { name: string; role: 'casco' | 'fondo' | 'frente' | 'repisa' | 'tubo' | 'zoclo' | 'cubierta' | 'aparato' | 'tarja' | 'parrilla' | 'pared' | 'piso' | 'vidrio' | 'ref' | 'colchon' | 'tela' | 'madera'; x: number; y: number; z: number; w: number; h: number; d: number; /** Puertas: de qué lado van las bisagras. */ hinge?: 'l' | 'r'; /** Frentes de cajón. */ drawer?: boolean; /** Hacia dónde ve el frente (normal +z si falta). */ face?: '+z' | '-z' | '+x' | '-x'; /** De qué parte del mueble es (ver `BoxRef`). */ ref?: BoxRef; /** Se puede arrastrar en el 3D: qué es (`id`), sobre qué eje se mueve y hacia dónde crece la medida. */ grab?: { id: string; axis: 'x' | 'y' | 'z'; sign: 1 | -1 } }
export type Region = { id: string; x: number; y: number; w: number; h: number; fill: Fill; n: number }
export type DesignLayout = { /** Medida real (mm) de cada parte de cada grupo, por id del grupo. */ splits: Record<string, number[]>; boxes: Box[]; regions: Region[]; /** Lo que va atrás de las puertas. */ adentro: Region[]; pieces: BPiece[]; hw: Hardware; puertas: number; cajones: number; notes: string[]; ok: boolean; /** Lo que no cabe, en palabras (`x` = a lo ancho, `y` = a lo alto, `z` = a lo hondo). En un diseño de la versión 2 cualquiera deja `ok` en falso. */ faltas: Falta[] }
export type Falta = { eje: 'x' | 'y' | 'z'; texto: string }

const noHw = (): Hardware => ({ bis: 0, corr: {}, jal: 0, pata: 0, sop: 0, tubo: 0, riel: 0, piston: 0 })
const hinges = (alto: number) => (alto <= 900 ? 2 : alto <= 1500 ? 3 : alto <= 2000 ? 4 : 5)
const SLIDES = [250, 300, 350, 400, 450, 500, 550, 600]

/** Lo menos que miden el frente de un cajón y un espacio (mm). */
export const CAJON_MIN = 90, ESPACIO_MIN = 60
const cmT = (mm: number) => `${Math.round(mm) / 10} cm`

/** Grueso real de la cubierta (mm): la de tablero va en capas completas. */
export const gruesoCubierta = (c: Cubierta | undefined, esp: number): number => (!c ? 0 : c.mat === 'tablero' ? Math.max(1, Math.round(c.esp / esp)) * esp : Math.max(1, c.esp))
/** Alto (mm) de cada cajón de un espacio, de abajo hacia arriba. Si todos traen medida fija, el de arriba cierra la cuenta. */
export function altosCajon(n: Leaf, fh: number): number[] {
  const k = Math.max(1, Math.round(n.n)), libre = fh - 3 * (k - 1)
  const fijos = Array.from({ length: k }, (_, i) => n.altos?.[i] ?? null)
  if (!fijos.includes(null)) fijos[k - 1] = null
  const autos = fijos.filter((x) => x == null).length, cada = (libre - fijos.reduce<number>((a, x) => a + (x ?? 0), 0)) / autos
  return fijos.map((x) => x ?? cada)
}
/** A qué altura queda cada repisa (mm, del piso del espacio a su cara de abajo): las sueltas se reparten entre las fijas. */
export function alturasRepisa(n: Leaf, h: number, esp: number): number[] {
  const k = Math.max(1, Math.round(n.n)), out: number[] = []
  for (let i = 0, piso = 0; i < k;) {
    let j = i
    while (j < k && n.pos?.[j] == null) j++
    const m = j - i, hueco = ((j < k ? n.pos![j]! : h) - piso - m * esp) / (m + 1)
    for (let q = 0; q < m; q++) out.push(piso + (q + 1) * hueco + q * esp)
    if (j < k) { out.push(n.pos![j]!); piso = n.pos![j]! + esp }
    i = j + 1
  }
  return out
}

/** Reparte `total` entre partes con medida fija y automáticas, descontando las divisiones de `esp`. */
function sizesOf(total: number, sizes: (number | null)[], esp: number): number[] {
  const free = total - esp * (sizes.length - 1)
  const fixed = sizes.reduce<number>((s, x) => s + (x ?? 0), 0)
  const autos = sizes.filter((x) => x == null).length
  const each = autos ? (free - fixed) / autos : 0
  const out = sizes.map((x) => (x == null ? each : x))
  // Si no hay automáticas, la última se ajusta para cerrar la medida.
  if (!autos && out.length) out[out.length - 1] += free - fixed
  return out.map((x) => Math.round(x * 10) / 10)
}

/**
 * `H` es el alto del cuerpo con todo y cubierta. Con `patas` (mm) el zoclo se quita, todo sube y abajo van las 4 patas de madera; las piezas no
 * cambian por ellas. `holg` = lo que se deja atrás del cajón (`cfg.holgCajon`). Cada caja de tablero es una pieza del despiece y al revés; la
 * caja del cajón (4 costados y su fondo) no se dibuja: va con su tapa.
 */
export function layoutDesign(d: Design, W: number, H: number, D: number, esp: number, holg = 20, patas = 0): DesignLayout {
  const boxes: Box[] = []
  const regions: Region[] = []
  const adentro: Region[] = []
  const splits: Record<string, number[]> = {}
  const pieces: BPiece[] = []
  const hw = noHw()
  const notes: string[] = []
  const faltas: Falta[] = []
  let puertas = 0, cajones = 0, ok = true
  const z0 = d.zoclo > 0 && !(patas > 0) ? d.zoclo : 0
  const iw = W - 2 * esp
  const nuevo = d.v === 2, cub = d.cubierta, propia = cub?.mat === 'tablero', emb = d.fondo && d.armado?.fondo === 'embutido'
  // La cubierta va incluida en el alto: `Hc` es la caja. La de tablero se apoya en los laterales y hace de techo.
  const Hc = H - gruesoCubierta(cub, esp)
  // Con el fondo en ranura, lo de adentro se hace 22 mm para el frente.
  const atras = emb ? 22 : 0
  const piece = (n: string, l: number, a: number, e: string, q = 1, mdf = false, ranura = false) => { if (l > 0 && a > 0) pieces.push({ n, l: Math.round(l), a: Math.round(a), q, e, ...(mdf && { mdf: true }), ...(ranura && { ranura: true }) }) }
  const falta = (eje: Falta['eje'], texto: string) => { if (!faltas.some((f) => f.texto === texto)) faltas.push({ eje, texto }) }
  // Casco.
  boxes.push({ name: 'Lateral', role: 'casco', ref: { part: 'lateral', i: 0 }, x: 0, y: 0, z: 0, w: esp, h: Hc, d: D }, { name: 'Lateral', role: 'casco', ref: { part: 'lateral', i: 1 }, x: W - esp, y: 0, z: 0, w: esp, h: Hc, d: D, grab: { id: 'W', axis: 'x', sign: 1 } })
  piece('Lateral', Hc, D, 'D---', 2)
  boxes.push({ name: 'Base', role: 'casco', ref: { part: 'base' }, x: esp, y: z0, z: 0, w: iw, h: esp, d: D })
  if (!propia) boxes.push({ name: 'Techo', role: 'casco', ref: { part: 'techo' }, x: esp, y: Hc - esp, z: 0, w: iw, h: esp, d: D, ...(!cub && { grab: { id: 'H', axis: 'y' as const, sign: 1 as const } }) })
  piece(propia ? 'Base' : 'Base y techo', iw, D, 'D---', propia ? 1 : 2)
  if (cub) {
    const { f, i, d: der } = cub.vuelo, capas = propia ? Math.round((H - Hc) / esp) : 1, g = (H - Hc) / capas
    for (let k = 0; k < capas; k++) boxes.push({ name: 'Cubierta', role: propia ? 'casco' : 'cubierta', ref: { part: 'cubierta', i: k }, x: -i, y: Hc + k * g, z: 0, w: W + i + der, h: g, d: D + f, ...(k === capas - 1 && { grab: { id: 'H', axis: 'y' as const, sign: 1 as const } }) })
    if (propia) piece(capas > 1 ? `Cubierta (${capas} pegadas)` : 'Cubierta', W + i + der, D + f, 'GGGG', capas)
    if (i + der > 0) notes.push(`Con lo que vuela la cubierta, el mueble ocupa ${cmT(W + i + der)} de ancho.`)
  }
  if (z0 > 0) { boxes.push({ name: 'Zoclo', role: 'zoclo', ref: { part: 'zoclo' }, x: esp, y: 0, z: D - 60 - esp, w: iw, h: z0, d: esp }); piece('Zoclo', iw, z0, 'D---') }
  if (z0 > 0 && d.armado?.amarre) { boxes.push({ name: 'Amarre', role: 'casco', ref: { part: 'amarre' }, x: esp, y: 0, z: 0, w: iw, h: z0, d: esp }); piece('Amarre', iw, z0, 'D---') }
  if (d.fondo && !d.armado) { boxes.push({ name: 'Fondo', role: 'fondo', ref: { part: 'fondo' }, x: 0, y: 0, z: -3, w: W, h: Hc, d: 3 }); piece('Fondo', W, Hc, '----', 1, true) }
  if (d.fondo && d.armado) {
    // Como en el catálogo: con amarre empieza arriba del zoclo; si no cabe en la hoja de 1.22 × 2.44 va en dos partes.
    const y = (d.armado.amarre ? z0 : 0) + atras / 2, h = H - y - atras / 2 - (propia ? 0 : H - Hc), w = W - atras, z = emb ? 8 : -3
    const n = Math.max(h, w) > 2440 || Math.min(h, w) > 1220 ? 2 : 1, alto = h >= w
    for (let i = 0; i < n; i++) boxes.push({ name: 'Fondo', role: 'fondo', ref: { part: 'fondo', i }, x: atras / 2 + (alto ? 0 : (i * w) / n), y: y + (alto ? (i * h) / n : 0), z, w: alto ? w : w / n, h: alto ? h / n : h, d: 3 })
    piece(n > 1 ? 'Fondo (en 2 partes)' : 'Fondo', alto ? h / n : h, alto ? w : w / n, '----', n, true)
  }
  if (d.armado?.soportes) hw.sop += d.armado.soportes
  const inner = { x: esp, y: z0 + esp, w: iw, h: Hc - (propia ? 1 : 2) * esp - z0 }
  if (inner.w <= 50 || inner.h <= 50) { ok = false; falta(inner.w <= 50 ? 'x' : 'y', 'El mueble queda muy chico: no le queda lugar por dentro.') }

  const place = (n: DNode, x: number, y: number, w: number, h: number, tapado = false) => {
    if (w <= 0 || h <= 0) { ok = false; falta(w <= 0 ? 'x' : 'y', 'Un espacio se queda sin lugar: quita una medida fija o haz más grande el mueble.'); return }
    if (n.kind === 'split') {
      const total = n.dir === 'col' ? w : h, suyas = n.sizes.length === n.parts.length ? n.sizes : n.parts.map(() => null)
      const sz = sizesOf(total, suyas, esp)
      splits[n.id] = sz
      if (sz.some((s) => s < ESPACIO_MIN)) {
        ok = false; notes.push('Hay un espacio de menos de 6 cm: revisa las medidas fijas.')
        const fijas = suyas.reduce<number>((a, s) => a + (s ?? 0), 0), eje = n.dir === 'col' ? 'x' : 'y'
        falta(eje, fijas > 0 ? `Las medidas fijas de ${eje === 'x' ? 'ancho' : 'alto'} suman ${cmT(fijas)} y para todos los espacios solo hay ${cmT(total - esp * (n.parts.length - 1))}.` : `Los ${n.parts.length} espacios quedan de ${cmT(Math.min(...sz))} de ${eje === 'x' ? 'ancho' : 'alto'}: lo menos es ${cmT(ESPACIO_MIN)}.`)
      }
      let cur = n.dir === 'col' ? x : y + h // las filas se acomodan de arriba hacia abajo
      n.parts.forEach((p, i) => {
        const s = sz[i]
        if (n.dir === 'col') {
          place(p, cur, y, s, h, tapado)
          cur += s
          if (i < n.parts.length - 1) { boxes.push({ name: 'División', role: 'casco', ref: { node: n.id, part: 'division', i }, x: cur, y, z: atras, w: esp, h, d: D - atras, grab: { id: `${n.id}:${i}`, axis: 'x', sign: 1 } }); piece('División vertical', h, D - atras, 'D---'); cur += esp }
        } else {
          cur -= s
          place(p, x, cur, w, s, tapado)
          if (i < n.parts.length - 1) { cur -= esp; boxes.push({ name: 'Repisa fija', role: 'casco', ref: { node: n.id, part: 'repisa_fija', i }, x, y: cur, z: atras, w, h: esp, d: D - atras, grab: { id: `${n.id}:${i}`, axis: 'y', sign: -1 } }); piece('Repisa fija', w, D - atras, 'D---') }
        }
      })
      return
    }
    // Atrás de una puerta no van otros frentes: chocarían.
    const fill: Fill = tapado && (n.fill === 'cajones' || n.fill === 'puerta' || n.fill === 'puertas') ? 'abierto' : n.fill
    ;(tapado ? adentro : regions).push({ id: n.id, x, y, w, h, fill, n: n.n })
    // Lo que tapa la puerta o el cajón: el grueso entero por fuera y la mitad sobre divisiones. La cubierta de tablero no se tapa.
    const ov = (outer: boolean) => (outer ? esp - 1.5 : esp / 2 - 1.5)
    const ovL = ov(Math.abs(x - inner.x) < 1), ovR = ov(Math.abs(x + w - (inner.x + inner.w)) < 1)
    const arriba = Math.abs(y + h - (inner.y + inner.h)) < 1
    const ovB = ov(Math.abs(y - inner.y) < 1), ovT = propia && arriba ? -2.5 : ov(arriba)
    const fx = x - ovL, fy = y - ovB, fw = w + ovL + ovR, fh = h + ovB + ovT
    switch (fill) {
      case 'repisas': {
        const k = Math.max(1, Math.round(n.n)), prof = emb ? D - atras : D - 20
        if (!n.pos?.some((p) => p != null)) for (let i = 1; i <= k; i++) boxes.push({ name: 'Repisa', role: 'repisa', ref: { node: n.id, part: 'repisa', i: i - 1 }, x: x + 1, y: y + (i * (h - k * esp)) / (k + 1) + (i - 1) * esp, z: atras, w: w - 2, h: esp, d: prof })
        else {
          const ys = alturasRepisa(n, h, esp)
          ys.forEach((r, i) => boxes.push({ name: 'Repisa', role: 'repisa', ref: { node: n.id, part: 'repisa', i }, x: x + 1, y: y + r, z: atras, w: w - 2, h: esp, d: prof }))
          const mal = ys.findIndex((r, i) => r < 0 || r + esp > (ys[i + 1] ?? h))
          if (mal >= 0) falta('y', n.pos[mal] != null ? `La repisa que va a ${cmT(n.pos[mal]!)} ya no cabe: su espacio mide ${cmT(h)} de alto.` : `Las repisas no caben: su espacio mide ${cmT(h)} de alto.`)
        }
        if (k * esp >= h) falta('y', `${k} repisas no caben en ${cmT(h)} de alto.`)
        piece('Repisa', w - 2, prof, 'D---', k)
        // Las del catálogo van atornilladas con su ángulo; las de aquí, en soportes.
        if (!d.armado) hw.sop += 4 * k
        break
      }
      case 'tubo': case 'tubo2': {
        const ys = fill === 'tubo' ? [y + h - 60] : [y + h - 60, y + h / 2 - 60]
        ys.forEach((ty, i) => boxes.push({ name: 'Tubo', role: 'tubo', ref: { node: n.id, part: 'tubo', i }, x, y: ty, z: D / 2 - 12, w, h: 25, d: 25 }))
        hw.tubo += (w / 1000) * ys.length
        hw.sop += 2 * ys.length
        if (h < 120) falta('y', `En ${cmT(h)} de alto no cabe el tubo.`)
        if (fill === 'tubo2' && h < 1800) notes.push('El doble tubo necesita unos 1.80 m de alto para colgar camisas arriba y abajo.')
        break
      }
      case 'puerta': case 'puertas': {
        const k = nuevo ? puertasDe(n) : fill === 'puerta' ? 1 : 2
        const dw = k === 1 ? fw : (fw - 3 * (k - 1)) / k
        for (let i = 0; i < k; i++) boxes.push({ name: 'Puerta', role: 'frente', ref: { node: n.id, part: 'puerta', i }, x: fx + i * (dw + 3), y: fy, z: D, w: dw, h: fh, d: esp, hinge: k > 1 && i === k - 1 ? 'r' : 'l' })
        piece('Puerta', fh, dw, 'GGGG', k)
        hw.bis += k * hinges(fh)
        hw.jal += k
        puertas += k
        if (dw > 600) notes.push(`Una puerta queda de ${Math.round(dw / 10)} cm de ancho: mejor ponle ${nuevo ? k + 1 : 2} puertas.`)
        if (dw < 120) falta('x', `Las puertas quedan de ${cmT(dw)} de ancho: quita una.`)
        if (n.dentro) place(n.dentro, x, y, w, h, true)
        break
      }
      case 'cajones': {
        const k = Math.max(1, Math.round(n.n))
        const fijos = !!n.altos?.some((a) => a != null)
        const ths = fijos ? altosCajon(n, fh) : [], th0 = (fh - 3 * (k - 1)) / k, th = fijos ? Math.min(...ths) : th0
        const room = (d.armado ? D - atras : D - 20) - holg
        const lc = [...SLIDES].reverse().find((s) => s <= room) ?? SLIDES[0]
        const lateral = Math.min(lc + 30, room)
        // Fondo en ranura de 4 mm por lado; a 15 mm da lo mismo que la cuenta de antes.
        const fondoL = nuevo ? lateral - 2 * esp + 8 : lateral - 22, fondoA = nuevo ? w - 26 - 2 * esp + 8 : w - 48
        const caja = (alto: number, q: number) => {
          const hb = Math.max(80, Math.min(250, alto - 40))
          piece('Lateral de cajón', lateral, hb, 'D---', 2 * q, false, nuevo)
          piece('Frente y contrafrente de cajón', w - 26 - 2 * esp, hb, 'D---', 2 * q, false, nuevo)
          piece('Tapa de cajón', fw, alto, 'GGGG', q)
          piece('Fondo de cajón', fondoL, fondoA, '----', q, true)
        }
        const tapa = (i: number, y1: number, alto: number) => boxes.push({ name: 'Tapa de cajón', role: 'frente', ref: { node: n.id, part: 'cajon', i }, x: fx, y: y1, z: D, w: fw, h: alto, d: esp, drawer: true })
        if (fijos) { let y1 = fy; ths.forEach((a, i) => { tapa(i, y1, a); y1 += a + 3 }); for (const a of new Set(ths)) caja(a, ths.filter((t) => t === a).length) }
        else { for (let i = 0; i < k; i++) tapa(i, fy + i * (th + 3), th); caja(th, k) }
        hw.corr[lc] = (hw.corr[lc] ?? 0) + k
        hw.jal += k
        cajones += k
        if (th < 100) notes.push('Hay cajones de menos de 10 cm de alto: quita uno o dale más alto al espacio.')
        if (th < CAJON_MIN - 0.5) {
          const suma = (n.altos ?? []).slice(0, k).reduce<number>((a, x) => a + (x ?? 0), 0)
          falta('y', suma > 0 ? `Los cajones con alto fijo suman ${cmT(suma)} y no dejan lugar a los demás: su espacio mide ${cmT(h)}.` : `${k === 1 ? 'El cajón queda' : `Los ${k} cajones quedan`} de ${cmT(th)} de alto: lo menos es ${cmT(CAJON_MIN)}.`)
        }
        if (w - 26 - 2 * esp < 60) falta('x', `Un cajón queda de ${cmT(w)} de ancho por dentro: no cabe su caja.`)
        if (room < SLIDES[0]) falta('z', `Con ${cmT(D)} de fondo no entra ni la corredera más corta (25 cm).`)
        break
      }
      default: break
    }
  }
  place(d.root, inner.x, inner.y, inner.w, inner.h)
  if (W > 2440 || H > 2440) notes.push('El mueble mide más que una hoja (2.44 m): los laterales o la base van en dos partes.')
  if (patas > 0) {
    for (const b of boxes) b.y += patas
    for (const r of [...regions, ...adentro]) r.y += patas
    const g = Math.min(45, W / 4, D / 4), m = Math.min(40, W / 8, D / 8)
    let i = 0
    for (const z of [m, D - m - g]) for (const x of [m, W - m - g]) boxes.push({ name: 'Pata de madera', role: 'madera', ref: { part: 'pata', i: i++ }, x, y: 0, z, w: g, h: patas, d: g })
  }
  if (nuevo && faltas.length) ok = false
  return { splits, boxes, regions, adentro, pieces, hw, puertas, cajones, notes: [...new Set(notes)], ok, faltas }
}

/** Cuántas puertas lleva un espacio (0 = no lleva). Solo cuenta en la versión 2: un diseño viejo con «2 puertas» siempre lleva 2. */
export const puertasDe = (n: Leaf): number => (n.fill === 'puerta' ? 1 : n.fill === 'puertas' ? Math.max(2, Math.round(n.n) || 0) : 0)

/** El frente para el plano y las hojas, sacado de las mismas cajas del 3D. `H` = alto del cuerpo. */
export function frontDe(L: DesignLayout, H: number, patas = 0): FrontPart[] {
  const y = (b: { y: number; h: number }) => H + patas - b.y - b.h
  return [
    ...L.boxes.filter((b) => b.role === 'frente').map((b): FrontPart => ({ x: b.x, y: y(b), w: b.w, h: b.h, kind: b.drawer ? 'drawer' : 'door' })),
    ...L.regions.filter((r) => r.fill !== 'cajones' && r.fill !== 'puerta' && r.fill !== 'puertas').map((r): FrontPart => ({ x: r.x, y: y(r), w: r.w, h: r.h, kind: 'open', ...(r.fill === 'repisas' && { shelves: Math.max(1, Math.round(r.n)) }) })),
  ].sort((a, b) => a.x - b.x || a.y - b.y)
}

/** Para Bases: el mueble diseñado como cualquier otro (piezas, herrajes y conteos). */
export function designBuild(d: Design, v: Record<string, number>, o: BaseOpts): Built {
  const L = layoutDesign(d, v.ancho || 1000, v.alto || 1000, v.fondo || 500, o.esp || 15, v.__holg || 20, o.patas)
  return { pieces: L.pieces, hw: L.hw, puertas: L.puertas, cajones: L.cajones, notes: L.notes, ...(d.v === 2 && { front: frontDe(L, v.alto || 1000, o.patas) }) }
}

/** Resumen corto para el título. */
export function designSummary(d: Design): string {
  const c: Record<Fill, number> = { abierto: 0, repisas: 0, tubo: 0, tubo2: 0, puerta: 0, puertas: 0, cajones: 0 }
  const walk = (n: DNode) => { if (n.kind === 'split') n.parts.forEach(walk); else if (n.fill === 'puertas' && d.v === 2) c.puertas += puertasDe(n) / 2; else c[n.fill] += n.fill === 'cajones' || n.fill === 'repisas' ? n.n : 1; if (n.kind === 'leaf' && n.dentro) walk(n.dentro) }
  walk(d.root)
  const doors = c.puerta + 2 * c.puertas
  return [doors && `${doors} puerta${doors > 1 ? 's' : ''}`, c.cajones && `${c.cajones} ${c.cajones > 1 ? 'cajones' : 'cajón'}`, (c.tubo + 2 * c.tubo2) && `${c.tubo + 2 * c.tubo2} tubo${c.tubo + 2 * c.tubo2 > 1 ? 's' : ''}`, c.repisas && `${c.repisas} repisa${c.repisas > 1 ? 's' : ''}`].filter(Boolean).join(', ')
}
