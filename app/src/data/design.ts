// Diseñador de muebles por módulos: el mueble es una caja que se divide en columnas y niveles; cada espacio lleva
// algo (repisas, tubo, puerta, cajones o nada). De ahí salen la vista 3D, el despiece, los herrajes y el precio (con el
// mismo cálculo de Bases: el diseño vive en BaseState.design con la clave «disenador»). Medidas en mm.
import type { BaseOpts, BPiece, Built, Hardware } from './bases'

export type Fill = 'abierto' | 'repisas' | 'tubo' | 'tubo2' | 'puerta' | 'puertas' | 'cajones'
export const FILL_LABEL: Record<Fill, string> = { abierto: 'Abierto', repisas: 'Repisas', tubo: 'Tubo', tubo2: 'Doble tubo', puerta: 'Puerta', puertas: '2 puertas', cajones: 'Cajones' }

export type Leaf = { id: string; kind: 'leaf'; fill: Fill; /** Repisas o cajones. */ n: number }
export type Split = { id: string; kind: 'split'; /** col = lado a lado; row = uno arriba de otro (el primero es el de arriba). */ dir: 'col' | 'row'; parts: DNode[]; /** Medida fija de cada parte (mm); null = se reparte. */ sizes: (number | null)[] }
export type DNode = Leaf | Split
export type Design = { root: DNode; /** Alto del zoclo (0 = sin zoclo). */ zoclo: number; /** Lleva fondo de 3 mm. */ fondo: boolean }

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
const mapNode = (n: DNode, id: string, fn: (x: DNode) => DNode): DNode => (n.id === id ? fn(n) : n.kind === 'split' ? { ...n, parts: n.parts.map((p) => mapNode(p, id, fn)) } : n)
export const findNode = (n: DNode, id: string): DNode | undefined => (n.id === id ? n : n.kind === 'split' ? n.parts.map((p) => findNode(p, id)).find(Boolean) : undefined)
export function parentOf(n: DNode, id: string): Split | undefined {
  if (n.kind !== 'split') return undefined
  if (n.parts.some((p) => p.id === id)) return n
  for (const p of n.parts) { const r = parentOf(p, id); if (r) return r }
  return undefined
}

/** Divide un espacio en `count` partes (lo que tenía se queda en la primera). */
/** La primera parte conserva el id del espacio, para que siga elegido después de dividir. */
export const divide = (d: Design, id: string, dir: 'col' | 'row', count: number): Design => ({ ...d, root: mapNode(d.root, id, (x) => split(dir, [x, ...Array.from({ length: Math.max(1, count - 1) }, () => leaf())])) })
export const setFill = (d: Design, id: string, fill: Fill, n?: number): Design => ({ ...d, root: mapNode(d.root, id, (x) => (x.kind === 'leaf' ? { ...x, fill, n: n ?? (fill === 'repisas' ? Math.max(1, x.n || 2) : fill === 'cajones' ? Math.max(1, x.n || 3) : 0) } : x)) })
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

const reId = (n: DNode): DNode => (n.kind === 'leaf' ? { ...n, id: uid() } : { ...n, id: uid(), parts: n.parts.map(reId) })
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
/** Caja 3D: posición desde la esquina de atrás, abajo, izquierda (x a la derecha, y hacia arriba, z hacia el frente). */
export type Box = { name: string; role: 'casco' | 'fondo' | 'frente' | 'repisa' | 'tubo' | 'zoclo' | 'cubierta' | 'aparato' | 'tarja' | 'parrilla' | 'pared' | 'piso' | 'vidrio' | 'ref' | 'colchon' | 'tela' | 'madera'; x: number; y: number; z: number; w: number; h: number; d: number; /** Puertas: de qué lado van las bisagras. */ hinge?: 'l' | 'r'; /** Frentes de cajón. */ drawer?: boolean; /** Hacia dónde ve el frente (normal +z si falta). */ face?: '+z' | '-z' | '+x' | '-x'; /** Se puede arrastrar en el 3D: qué es (`id`), sobre qué eje se mueve y hacia dónde crece la medida. */ grab?: { id: string; axis: 'x' | 'y' | 'z'; sign: 1 | -1 } }
export type Region = { id: string; x: number; y: number; w: number; h: number; fill: Fill; n: number }
export type DesignLayout = { /** Medida real (mm) de cada parte de cada grupo, por id del grupo. */ splits: Record<string, number[]>; boxes: Box[]; regions: Region[]; pieces: BPiece[]; hw: Hardware; puertas: number; cajones: number; notes: string[]; ok: boolean }

const noHw = (): Hardware => ({ bis: 0, corr: {}, jal: 0, pata: 0, sop: 0, tubo: 0, riel: 0, piston: 0 })
const hinges = (alto: number) => (alto <= 900 ? 2 : alto <= 1500 ? 3 : alto <= 2000 ? 4 : 5)
const SLIDES = [250, 300, 350, 400, 450, 500, 550, 600]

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

/** `H` es el alto del cuerpo. Con `patas` (mm) el zoclo se quita, todo sube y abajo van las 4 patas de madera; las piezas no cambian por ellas. */
export function layoutDesign(d: Design, W: number, H: number, D: number, esp: number, holg = 20, patas = 0): DesignLayout {
  const boxes: Box[] = []
  const regions: Region[] = []
  const splits: Record<string, number[]> = {}
  const pieces: BPiece[] = []
  const hw = noHw()
  const notes: string[] = []
  let puertas = 0, cajones = 0, ok = true
  const z0 = d.zoclo > 0 && !(patas > 0) ? d.zoclo : 0
  const iw = W - 2 * esp
  const piece = (n: string, l: number, a: number, e: string, q = 1, mdf = false) => { if (l > 0 && a > 0) pieces.push({ n, l: Math.round(l), a: Math.round(a), q, e, ...(mdf && { mdf: true }) }) }
  // Casco.
  boxes.push({ name: 'Lateral', role: 'casco', x: 0, y: 0, z: 0, w: esp, h: H, d: D }, { name: 'Lateral', role: 'casco', x: W - esp, y: 0, z: 0, w: esp, h: H, d: D, grab: { id: 'W', axis: 'x', sign: 1 } })
  piece('Lateral', H, D, 'D---', 2)
  boxes.push({ name: 'Base', role: 'casco', x: esp, y: z0, z: 0, w: iw, h: esp, d: D }, { name: 'Techo', role: 'casco', x: esp, y: H - esp, z: 0, w: iw, h: esp, d: D, grab: { id: 'H', axis: 'y', sign: 1 } })
  piece('Base y techo', iw, D, 'D---', 2)
  if (z0 > 0) { boxes.push({ name: 'Zoclo', role: 'zoclo', x: esp, y: 0, z: D - 60 - esp, w: iw, h: z0, d: esp }); piece('Zoclo', iw, z0, 'D---') }
  if (d.fondo) { boxes.push({ name: 'Fondo', role: 'fondo', x: 0, y: 0, z: -3, w: W, h: H, d: 3 }); piece('Fondo', W, H, '----', 1, true) }
  const inner = { x: esp, y: z0 + esp, w: iw, h: H - 2 * esp - z0 }
  if (inner.w <= 50 || inner.h <= 50) ok = false

  const place = (n: DNode, x: number, y: number, w: number, h: number) => {
    if (w <= 0 || h <= 0) { ok = false; return }
    if (n.kind === 'split') {
      const sz = sizesOf(n.dir === 'col' ? w : h, n.sizes.length === n.parts.length ? n.sizes : n.parts.map(() => null), esp)
      splits[n.id] = sz
      if (sz.some((s) => s < 60)) { ok = false; notes.push('Hay un espacio de menos de 6 cm: revisa las medidas fijas.') }
      let cur = n.dir === 'col' ? x : y + h // las filas se acomodan de arriba hacia abajo
      n.parts.forEach((p, i) => {
        const s = sz[i]
        if (n.dir === 'col') {
          place(p, cur, y, s, h)
          cur += s
          if (i < n.parts.length - 1) { boxes.push({ name: 'División', role: 'casco', x: cur, y, z: 0, w: esp, h, d: D, grab: { id: `${n.id}:${i}`, axis: 'x', sign: 1 } }); piece('División vertical', h, D, 'D---'); cur += esp }
        } else {
          cur -= s
          place(p, x, cur, w, s)
          if (i < n.parts.length - 1) { cur -= esp; boxes.push({ name: 'Repisa fija', role: 'casco', x, y: cur, z: 0, w, h: esp, d: D, grab: { id: `${n.id}:${i}`, axis: 'y', sign: -1 } }); piece('Repisa fija', w, D, 'D---') }
        }
      })
      return
    }
    regions.push({ id: n.id, x, y, w, h, fill: n.fill, n: n.n })
    // Lo que tapa la puerta o el cajón: el grueso entero por fuera y la mitad sobre divisiones.
    const ov = (outer: boolean) => (outer ? esp - 1.5 : esp / 2 - 1.5)
    const ovL = ov(Math.abs(x - inner.x) < 1), ovR = ov(Math.abs(x + w - (inner.x + inner.w)) < 1)
    const ovB = ov(Math.abs(y - inner.y) < 1), ovT = ov(Math.abs(y + h - (inner.y + inner.h)) < 1)
    const fx = x - ovL, fy = y - ovB, fw = w + ovL + ovR, fh = h + ovB + ovT
    switch (n.fill) {
      case 'repisas': {
        const k = Math.max(1, Math.round(n.n))
        for (let i = 1; i <= k; i++) boxes.push({ name: 'Repisa', role: 'repisa', x: x + 1, y: y + (i * (h - k * esp)) / (k + 1) + (i - 1) * esp, z: 0, w: w - 2, h: esp, d: D - 20 })
        piece('Repisa', w - 2, D - 20, 'D---', k)
        hw.sop += 4 * k
        break
      }
      case 'tubo': case 'tubo2': {
        const ys = n.fill === 'tubo' ? [y + h - 60] : [y + h - 60, y + h / 2 - 60]
        for (const ty of ys) boxes.push({ name: 'Tubo', role: 'tubo', x, y: ty, z: D / 2 - 12, w, h: 25, d: 25 })
        hw.tubo += (w / 1000) * ys.length
        hw.sop += 2 * ys.length
        if (n.fill === 'tubo2' && h < 1800) notes.push('El doble tubo necesita unos 1.80 m de alto para colgar camisas arriba y abajo.')
        break
      }
      case 'puerta': case 'puertas': {
        const k = n.fill === 'puerta' ? 1 : 2
        const dw = k === 1 ? fw : (fw - 3) / 2
        for (let i = 0; i < k; i++) boxes.push({ name: 'Puerta', role: 'frente', x: fx + i * (dw + 3), y: fy, z: D, w: dw, h: fh, d: esp, hinge: k === 2 && i === 1 ? 'r' : 'l' })
        piece('Puerta', fh, dw, 'GGGG', k)
        hw.bis += k * hinges(fh)
        hw.jal += k
        puertas += k
        if (dw > 600) notes.push(`Una puerta queda de ${Math.round(dw / 10)} cm de ancho: mejor ponle 2 puertas.`)
        break
      }
      case 'cajones': {
        const k = Math.max(1, Math.round(n.n))
        const th = (fh - 3 * (k - 1)) / k
        const room = D - 20 - holg
        const lc = [...SLIDES].reverse().find((s) => s <= room) ?? SLIDES[0]
        const lateral = Math.min(lc + 30, room)
        const hb = Math.max(80, Math.min(250, th - 40))
        for (let i = 0; i < k; i++) boxes.push({ name: 'Tapa de cajón', role: 'frente', x: fx, y: fy + i * (th + 3), z: D, w: fw, h: th, d: esp, drawer: true })
        piece('Lateral de cajón', lateral, hb, 'D---', 2 * k)
        piece('Frente y contrafrente de cajón', w - 26 - 2 * esp, hb, 'D---', 2 * k)
        piece('Tapa de cajón', fw, th, 'GGGG', k)
        piece('Fondo de cajón', lateral - 22, w - 48, '----', k, true)
        hw.corr[lc] = (hw.corr[lc] ?? 0) + k
        hw.jal += k
        cajones += k
        if (th < 100) notes.push('Hay cajones de menos de 10 cm de alto: quita uno o dale más alto al espacio.')
        break
      }
      default: break
    }
  }
  place(d.root, inner.x, inner.y, inner.w, inner.h)
  if (W > 2440 || H > 2440) notes.push('El mueble mide más que una hoja (2.44 m): los laterales o la base van en dos partes.')
  if (patas > 0) {
    for (const b of boxes) b.y += patas
    for (const r of regions) r.y += patas
    const g = Math.min(45, W / 4, D / 4), m = Math.min(40, W / 8, D / 8)
    for (const z of [m, D - m - g]) for (const x of [m, W - m - g]) boxes.push({ name: 'Pata de madera', role: 'madera', x, y: 0, z, w: g, h: patas, d: g })
  }
  return { splits, boxes, regions, pieces, hw, puertas, cajones, notes: [...new Set(notes)], ok }
}

/** Para Bases: el mueble diseñado como cualquier otro (piezas, herrajes y conteos). */
export function designBuild(d: Design, v: Record<string, number>, o: BaseOpts): Built {
  const L = layoutDesign(d, v.ancho || 1000, v.alto || 1000, v.fondo || 500, o.esp || 15, v.__holg || 20, o.patas)
  return { pieces: L.pieces, hw: L.hw, puertas: L.puertas, cajones: L.cajones, notes: L.notes }
}

/** Resumen corto para el título. */
export function designSummary(d: Design): string {
  const c: Record<Fill, number> = { abierto: 0, repisas: 0, tubo: 0, tubo2: 0, puerta: 0, puertas: 0, cajones: 0 }
  const walk = (n: DNode) => { if (n.kind === 'split') n.parts.forEach(walk); else c[n.fill] += n.fill === 'cajones' || n.fill === 'repisas' ? n.n : 1 }
  walk(d.root)
  const doors = c.puerta + 2 * c.puertas
  return [doors && `${doors} puerta${doors > 1 ? 's' : ''}`, c.cajones && `${c.cajones} ${c.cajones > 1 ? 'cajones' : 'cajón'}`, (c.tubo + 2 * c.tubo2) && `${c.tubo + 2 * c.tubo2} tubo${c.tubo + 2 * c.tubo2 > 1 ? 's' : ''}`, c.repisas && `${c.repisas} repisa${c.repisas > 1 ? 's' : ''}`].filter(Boolean).join(', ')
}
