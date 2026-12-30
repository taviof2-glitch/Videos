// Cocina en 3D: acomoda los módulos de la cocina (los de Bases → Cocina completa) en sus paredes y saca las cajas
// para verlos en 3D: bajos con zoclo y cubierta, alacenas, torre, refri, estufa y tarja. Medidas en mm.
import type { Box } from './design'
import { tonoAjuste, tonosModulo } from './kitchenTonos'
import { isUpper, KIND_NAME, modDoors, modDrawers, modHeight, modulesOf, planKitchen, rowStart, SOBRE_REFRI_ALTO, UPPER, wallLen, walls, type KitchenState, type KKind, type KModule, type Pared, type Preset } from './kitchen'

const ZOCLO = 100, CAJA = 780, CUB = 30, FONDO = 550, CUB_FONDO = 600
const ALA_Y = ZOCLO + CAJA + CUB + 540, ALA_H = 700, ALA_D = 300
const TORRE_D = 600, REFRI_H = 1750, REFRI_D = 650, PASILLO = 1200
export const COUNTER_KINDS: KKind[] = ['bajo', 'cajonera', 'fregadero', 'estufa', 'esquinero', 'ajuste']
export { isUpper, UPPER }

/** Cómo corre cada pared en el plano: origen, dirección y hacia dónde queda el frente de los muebles. */
type Frame = { ox: number; oz: number; dx: number; dz: number; nx: number; nz: number; start: number }
export function frames(k: KitchenState): Partial<Record<Pared, Frame>> {
  const A = wallLen(k, 'A'), B = wallLen(k, 'B')
  switch (k.forma) {
    case 'lineal': return { A: { ox: 0, oz: 0, dx: 1, dz: 0, nx: 0, nz: 1, start: 0 } }
    case 'paralela': return { A: { ox: 0, oz: 0, dx: 1, dz: 0, nx: 0, nz: 1, start: 0 }, B: { ox: 0, oz: PASILLO + 2 * FONDO, dx: 1, dz: 0, nx: 0, nz: -1, start: 0 } }
    case 'L': return { A: { ox: 0, oz: 0, dx: 1, dz: 0, nx: 0, nz: 1, start: 0 }, B: { ox: A, oz: 0, dx: 0, dz: 1, nx: -1, nz: 0, start: rowStart(k, 'B') } }
    case 'U': return {
      A: { ox: 0, oz: A, dx: 0, dz: -1, nx: 1, nz: 0, start: 0 },
      B: { ox: 0, oz: 0, dx: 1, dz: 0, nx: 0, nz: 1, start: 0 },
      C: { ox: B, oz: 0, dx: 0, dz: 1, nx: -1, nz: 0, start: rowStart(k, 'C') },
    }
    default: return { A: { ox: 0, oz: 0, dx: 1, dz: 0, nx: 0, nz: 1, start: 0 } }
  }
}

/** Caja alineada a los ejes a partir de una posición en la pared: `pos` a lo largo, `ancho`, `y`, `alto` y profundidad desde la pared. */
function boxAt(f: Frame, pos: number, ancho: number, y: number, alto: number, fondoDesde: number, fondo: number, b: Omit<Box, 'x' | 'y' | 'z' | 'w' | 'h' | 'd'>): Box {
  const a0 = f.ox + f.dx * pos, a1 = f.ox + f.dx * (pos + ancho)
  const c0 = f.oz + f.dz * pos, c1 = f.oz + f.dz * (pos + ancho)
  // Profundidad hacia el frente (normal).
  const p0x = f.nx * fondoDesde, p1x = f.nx * (fondoDesde + fondo)
  const p0z = f.nz * fondoDesde, p1z = f.nz * (fondoDesde + fondo)
  const xs = f.dx !== 0 ? [a0, a1] : [f.ox + p0x, f.ox + p1x]
  const zs = f.dz !== 0 ? [c0, c1] : [f.oz + p0z, f.oz + p1z]
  const x = Math.min(...xs), z = Math.min(...zs)
  return { ...b, x, y, z, w: Math.abs(xs[1] - xs[0]), h: alto, d: Math.abs(zs[1] - zs[0]) }
}

const face = (f: Frame): Box['face'] => (f.nz === 1 ? '+z' : f.nz === -1 ? '-z' : f.nx === 1 ? '+x' : '-x')

export type KitchenLayout = { boxes: Box[]; W: number; D: number; H: number; placed: { m: KModule; pos: number }[] }

/** Las cajas de un módulo visto de frente: `x` desde su orilla izquierda, `y` desde el piso (la alacena, desde su base) y `z` desde la pared. `pierna`: lo que sale del esquinero por la otra pared. */
export type Detalle = { boxes: Box[]; pierna?: Box[] }
/** `detalle`: las piezas de cada módulo, para dibujarlas en lugar del bloque (ver `cocinaDetallada`). */
export function layoutKitchen(k: KitchenState, esp = 15, detalle?: (m: KModule) => Detalle | undefined): KitchenLayout {
  const mods = modulesOf(k)
  /** Lleva unas cajas a su lugar. Viéndola de frente, la fila de enfrente de una paralela corre al revés. */
  const lleva = (f: Frame, pos: number, w: number, y: number, bs: Box[], grab: Box['grab']) => { for (const { x, y: by, z, w: bw, h, d, ...b } of bs) boxes.push({ ...boxAt(f, pos + (f.nz === -1 ? w - x - bw : x), bw, y + by, h, z, d, { ...b, ...(b.role !== 'pared' && { face: face(f) }) }), grab }) }
  // Lo nuevo lleva sus frentes por dentro: se ven al ras, entre las tablas de su caja.
  const ras = (k.tv ?? 0) >= 5, o = ras ? esp : 0, sale = ras ? 1 - esp : 0
  const fr = frames(k)
  const boxes: Box[] = []
  const placed: { m: KModule; pos: number }[] = []
  /** Los colores del dibujo de bloques: el del mueble y el de sus frentes. */
  const tine = (m: KModule, desde: number) => {
    const t = tonosModulo(k, m)
    let puerta = 0, cajon = 0
    for (const b of boxes.slice(desde)) {
      const p = b.role !== 'frente' ? undefined : b.drawer ? { p: 'cajon', i: cajon++ } : { p: 'puerta', i: puerta++ }
      const c = p ? t.piezas?.find((x) => x.p === p.p && x.i === p.i)?.c ?? t.frentes ?? t.todo : b.role === 'repisa' ? t.dentro ?? t.todo : b.role === 'casco' ? (m.kind === 'ajuste' ? tonoAjuste(k, m) : t.todo) : b.role === 'zoclo' ? t.todo : undefined
      if (c) b.tono = c
    }
  }
  for (const pared of walls(k)) {
    const f = fr[pared]
    if (!f) continue
    const len = wallLen(k, pared)
    // Pared de atrás, para dar contexto.
    boxes.push(boxAt(f, 0, len, 0, 2400, -40, 40, { name: 'Pared', role: 'pared', face: face(f) }))
    const fc = face(f)
    let at = f.start
    const lower = mods.filter((m) => m.pared === pared && !isUpper(m))
    const upper = mods.filter((m) => m.pared === pared && isUpper(m))
    const slots: number[] = []
    const fridges: number[] = []
    const grabOf = (m: KModule): Box['grab'] => ({ id: m.id, axis: f.dx !== 0 ? 'x' : 'z', sign: (f.dx || f.dz) > 0 ? 1 : -1 })
    for (const m of lower) {
      const from = boxes.length
      const pos = at
      placed.push({ m, pos })
      const w = m.ancho, de = detalle?.(m)
      at += w
      const front = (n: number, kind: 'door' | 'drawer', y: number, h: number, depthFrom: number) => {
        const each = (w - 2 * o - 3 * (n + 1)) / n
        for (let i = 0; i < n; i++) {
          const fh = kind === 'drawer' ? (h - 2 * o - 3 * (n + 1)) / n : h - 2 * o - 6
          const fy = kind === 'drawer' ? y + o + 3 + i * (fh + 3) : y + o + 3
          const bw = kind === 'drawer' ? w - 2 * o - 6 : each
          const bp = kind === 'drawer' ? pos + o + 3 : pos + o + 3 + i * (each + 3)
          boxes.push({ ...boxAt(f, bp, bw, fy, fh, depthFrom + sale, esp, { name: kind === 'drawer' ? 'Cajón' : 'Puerta', role: 'frente', drawer: kind === 'drawer', hinge: n === 2 && (i === 1) !== (fc === '-z') ? 'r' : 'l', face: fc }) })
        }
      }
      switch (m.kind) {
        case 'refri':
          boxes.push(boxAt(f, pos + 25, w - 50, 0, REFRI_H, 0, REFRI_D, { name: 'Refri', role: 'aparato', face: fc }))
          fridges.push(pos)
          break
        case 'torre':
          if (de) { lleva(f, pos, w, 0, de.boxes, grabOf(m)); break }
          boxes.push(boxAt(f, pos, w, 0, modHeight(m), 0, TORRE_D, { name: 'Torre', role: 'casco' }))
          front(w >= 500 ? 2 : 1, 'door', 0, modHeight(m), TORRE_D)
          break
        default: {
          if (!de) boxes.push(boxAt(f, pos + 2, w - 4, 0, ZOCLO, 60, FONDO - 120, { name: 'Zoclo', role: 'zoclo' }))
          if (!de) boxes.push(boxAt(f, pos, w, ZOCLO, CAJA, 0, FONDO, { name: KIND_NAME[m.kind], role: 'casco' }))
          if (de) lleva(f, pos, w, 0, de.boxes, grabOf(m))
          else if (m.kind === 'cajonera') front(modDrawers(m), 'drawer', ZOCLO, CAJA, FONDO)
          else if (modDoors(m)) front(modDoors(m), 'door', ZOCLO, CAJA, FONDO)
          else if (m.kind === 'bajo') for (let i = 1; i <= 2; i++) boxes.push(boxAt(f, pos + esp, w - 2 * esp, ZOCLO + (CAJA * i) / 3, esp, FONDO - 20, 20, { name: 'Repisa', role: 'repisa' }))
          if (m.kind === 'bajo' || m.kind === 'cajonera' || m.kind === 'fregadero') slots.push(pos)
          if (m.kind === 'fregadero') boxes.push(boxAt(f, pos + w / 2 - Math.min(380, w / 2 - 60), Math.min(760, w - 120), ZOCLO + CAJA + CUB - 2, 4, 90, 420, { name: 'Tarja', role: 'tarja', face: fc }))
          if (m.kind === 'estufa') boxes.push(boxAt(f, pos + 30, w - 60, ZOCLO + CAJA + CUB - 1, 8, 60, 480, { name: 'Parrilla', role: 'parrilla', face: fc }))
        }
      }
      for (let i = from; i < boxes.length; i++) boxes[i].grab = grabOf(m)
      if (!de) tine(m, from)
    }
    // Lo que sale del esquinero por la otra pared, con su cubierta.
    for (const { m } of placed.filter((x) => x.m.pared === pared && x.m.kind === 'esquinero')) {
      const de = detalle?.(m), i = lower.indexOf(m), otra: Pared | undefined = !de?.pierna ? undefined : k.forma === 'L' && pared === 'A' ? 'B' : k.forma === 'U' && pared === 'B' ? (i === 0 ? 'A' : 'C') : undefined, g = otra && fr[otra]
      if (!otra || !g || !de?.pierna) continue
      const p = otra === 'A' ? wallLen(k, 'A') - 900 : 600
      lleva(g, p, 300, 0, de.pierna, { id: m.id, axis: f.dx !== 0 ? 'x' : 'z', sign: (f.dx || f.dz) > 0 ? 1 : -1 })
      boxes.push(boxAt(g, otra === 'A' ? p : CUB_FONDO, 300, ZOCLO + CAJA, CUB, 0, CUB_FONDO, { name: 'Cubierta', role: 'cubierta' }))
    }
    // Cubierta corrida sobre los bajos (tramos seguidos).
    const runs: [number, number][] = []
    for (const { m, pos } of placed.filter((x) => x.m.pared === pared && COUNTER_KINDS.includes(x.m.kind))) {
      const last = runs[runs.length - 1]
      if (last && Math.abs(last[1] - pos) < 1) last[1] = pos + m.ancho
      else runs.push([pos, pos + m.ancho])
    }
    for (const [a, b] of runs) boxes.push(boxAt(f, a, b - a, ZOCLO + CAJA, CUB, 0, CUB_FONDO, { name: 'Cubierta', role: 'cubierta' }))
    // Alacenas: sobre los bajos que las llevan, en orden; las que sobren, seguidas.
    let ap = slots.length ? slots[slots.length - 1] : f.start
    // Las que van sobre el refri se ponen encima de él y no gastan lugar de las demás.
    let si = 0, fi = 0
    upper.forEach((m) => {
      const pos = m.sobre === 'refri' && fridges[fi] !== undefined ? fridges[fi++] : slots[si++] ?? ap
      if (m.sobre !== 'refri') ap = pos + m.ancho
      placed.push({ m, pos })
      const from = boxes.length
      // Todas las alacenas rematan a la misma altura por arriba; las cortas (sobre campana o refri) quedan más arriba.
      const ah = modHeight(m), ay = ALA_Y + ALA_H - ah
      const de = detalle?.(m)
      if (de) { lleva(f, pos, m.ancho, ay, de.boxes, grabOf(m)); return }
      boxes.push(boxAt(f, pos, m.ancho, ay, ah, 0, ALA_D, { name: 'Alacena', role: 'casco' }))
      const n = modDoors(m)
      const each = n ? (m.ancho - 2 * o - 3 * (n + 1)) / n : 0
      if (!n) boxes.push(boxAt(f, pos + esp, m.ancho - 2 * esp, ay + ah / 2, esp, ALA_D - 20, 20, { name: 'Repisa', role: 'repisa' }))
      for (let j = 0; j < n; j++) boxes.push(boxAt(f, pos + o + 3 + j * (each + 3), each, ay + o + 3, ah - 2 * o - 6, ALA_D + sale, esp, { name: 'Puerta', role: 'frente', hinge: n === 2 && (j === 1) !== (face(f) === '-z') ? 'r' : 'l', face: face(f) }))
      for (let q = from; q < boxes.length; q++) boxes[q].grab = grabOf(m)
      tine(m, from)
    })
    // Campana sobre cada estufa: va debajo de la alacena si hay una encima; si no, lleva su ducto hasta arriba.
    for (const { m, pos } of placed.filter((x) => x.m.pared === pared && x.m.kind === 'estufa')) {
      const over = placed.some((x) => x.m.pared === pared && isUpper(x.m) && x.pos < pos + m.ancho - 1 && x.pos + x.m.ancho > pos + 1)
      const from = boxes.length
      boxes.push(boxAt(f, pos + 20, m.ancho - 40, ALA_Y - (over ? 70 : 0), 70, 0, 480, { name: 'Campana', role: 'aparato', face: fc }))
      if (!over) boxes.push(boxAt(f, pos + m.ancho / 2 - 130, 260, ALA_Y + 70, ALA_H - 70, 0, 280, { name: 'Ducto de campana', role: 'aparato' }))
      for (let q = from; q < boxes.length; q++) boxes[q].grab = grabOf(m)
    }
  }
  const solid = boxes.filter((b) => b.role !== 'pared')
  const W = Math.max(1000, ...solid.map((b) => b.x + b.w)) - Math.min(0, ...solid.map((b) => b.x))
  const D = Math.max(800, ...solid.map((b) => b.z + b.d)) - Math.min(0, ...solid.map((b) => b.z))
  return { boxes, W, D, H: 2400, placed }
}

/** Para editar: fija la lista de módulos (si se repartía sola) y la regresa. */
export const frozen = (k: KitchenState): KModule[] => k.modules ?? planKitchen(k)

let n = 0
export const newModule = (pared: Pared, kind: KKind, ancho: number, extra: Partial<Pick<KModule, 'puertas' | 'cajones' | 'alto'>> = {}): KModule => ({ id: `e${Date.now().toString(36)}${++n}`, pared, kind, ancho, ...extra })

/** Agrega un módulo del catálogo: después del elegido si van en la misma fila (abajo/arriba); si no, al final de la pared. */
export function addPreset(list: KModule[], p: Preset, pared: Pared, afterId?: string): { list: KModule[]; id: string } {
  const m = newModule(pared, p.kind, p.ancho, { ...(p.puertas !== undefined && { puertas: p.puertas }), ...(p.cajones !== undefined && { cajones: p.cajones }), ...(p.alto !== undefined && { alto: p.alto }) })
  if (p.sobre) { m.sobre = p.sobre; m.fijo = true }
  const i = list.findIndex((x) => x.id === afterId && x.pared === pared && isUpper(x) === isUpper(m))
  return { list: i >= 0 ? [...list.slice(0, i + 1), m, ...list.slice(i + 1)] : [...list, m], id: m.id }
}

/** Mover un módulo un lugar a la izquierda (-1) o derecha (+1) dentro de su pared y su fila (bajos o alacenas). */
export function moveModule(list: KModule[], id: string, dir: -1 | 1): KModule[] {
  const m = list.find((x) => x.id === id)
  if (!m) return list
  const same = list.filter((x) => x.pared === m.pared && isUpper(x) === isUpper(m))
  const i = same.findIndex((x) => x.id === id), j = i + dir
  if (j < 0 || j >= same.length) return list
  const a = list.indexOf(same[i]), b = list.indexOf(same[j])
  const next = [...list]
  ;[next[a], next[b]] = [next[b], next[a]]
  return next
}

/** Lo que ocupan los bajos de una pared contra lo que mide (para avisar si sobra o falta). */
export function wallFit(k: KitchenState, pared: Pared): { used: number; len: number; diff: number } {
  const start = frames(k)[pared]?.start ?? 0
  // En U, el final de A ya lo ocupa el esquinero de B: ese lugar no sobra.
  const end = k.forma === 'U' && pared === 'A' ? 900 : 0
  const used = start + end + frozen(k).filter((m) => m.pared === pared && !isUpper(m)).reduce((s, m) => s + m.ancho, 0)
  const len = wallLen(k, pared)
  return { used, len, diff: len - used }
}

/** Módulos que se estiran o encogen solos para repartir lo que sobra de la pared. */
const FLEX: KKind[] = ['bajo', 'cajonera', 'alacena']
const MIN_FLEX = 300, MAX_FLEX = 1000

/**
 * Reparte en partes iguales lo que queda de una fila (abajo o arriba de una pared) entre los módulos que no tienen
 * medida puesta a mano. Abajo la fila mide la pared (menos la esquina ocupada); arriba se queda con el largo que ya
 * tenía. Si a cada uno le tocaría más de 1 m se agrega otro; si menos de 30 cm, se quita uno. Los ajustes de esa fila
 * se quitan porque ya no hacen falta.
 */
export function rebalanceRow(k: KitchenState, list: KModule[], pared: Pared, upper: boolean): KModule[] {
  const inRow = (m: KModule) => m.pared === pared && isUpper(m) === upper
  const row = list.filter(inRow)
  let flex = row.filter((m) => FLEX.includes(m.kind) && !m.fijo)
  if (!flex.length && upper) return list
  // En U, el final de A lo ocupa el esquinero de B.
  const endBlock = k.forma === 'U' && pared === 'A' ? 900 : 0
  const target = upper ? row.reduce((s, m) => s + m.ancho, 0) : wallLen(k, pared) - (frames(k)[pared]?.start ?? 0) - endBlock
  const fixed = row.filter((m) => !flex.includes(m) && m.kind !== 'ajuste').reduce((s, m) => s + m.ancho, 0)
  const free = target - fixed
  if (!flex.length) {
    // Abajo ya no queda ninguno sin medida: lo que sobre va en módulos nuevos (o en un ajuste si es poquito).
    const rest = Math.round(free)
    const lastRow = row.filter((m) => m.kind !== 'ajuste').pop()
    const add: KModule[] = []
    if (rest >= MIN_FLEX) {
      const n = Math.ceil(rest / MAX_FLEX), base = Math.floor(rest / n)
      for (let i = 0; i < n; i++) add.push({ ...newModule(pared, 'bajo', 0), ancho: base + (i < rest - base * n ? 1 : 0) })
    } else if (rest >= 20) add.push({ ...newModule(pared, 'ajuste', rest) })
    const out = list.filter((m) => !(inRow(m) && m.kind === 'ajuste'))
    const at = lastRow ? out.findIndex((m) => m.id === lastRow.id) + 1 : out.length
    return [...out.slice(0, at), ...add, ...out.slice(at)]
  }
  if (free <= 0) return list
  let n = flex.length
  while (free / n > MAX_FLEX) n++
  while (n > 1 && free / n < MIN_FLEX) n--
  const drop = new Set(flex.slice(n).map((m) => m.id))
  flex = flex.slice(0, n)
  const extra: KModule[] = []
  const last = flex[flex.length - 1]
  for (let i = flex.length; i < n; i++) extra.push({ ...newModule(pared, last.kind, 0), ...(last.puertas !== undefined && { puertas: last.puertas }), ...(last.cajones !== undefined && { cajones: last.cajones }), ...(last.alto !== undefined && { alto: last.alto }) })
  const base = Math.floor(free / n), left = Math.round(free - base * n)
  const all = [...flex, ...extra]
  const width = new Map(all.map((m, i) => [m.id, base + (i < left ? 1 : 0)]))
  const out: KModule[] = []
  for (const m of list) {
    if (inRow(m) && (m.kind === 'ajuste' || drop.has(m.id))) continue
    out.push(width.has(m.id) ? { ...m, ancho: width.get(m.id)! } : m)
    if (m.id === last.id) out.push(...extra.map((e) => ({ ...e, ancho: width.get(e.id)! })))
  }
  return out
}

/** Pone la medida de un módulo a mano (queda fija) y reparte lo demás de su fila en partes iguales. */
export function setModuleWidth(k: KitchenState, list: KModule[], id: string, ancho: number): KModule[] {
  const m = list.find((x) => x.id === id)
  if (!m) return list
  const next = list.map((x) => (x.id === id ? { ...x, ancho: Math.round(ancho), fijo: true } : x))
  return rebalanceRow(k, next, m.pared, isUpper(m))
}

/** Le quita la medida fija a un módulo y vuelve a repartir su fila. */
export function releaseModule(k: KitchenState, list: KModule[], id: string): KModule[] {
  const m = list.find((x) => x.id === id)
  if (!m) return list
  const next = list.map((x) => (x.id === id ? { ...x, fijo: undefined } : x))
  return rebalanceRow(k, next, m.pared, isUpper(m))
}

/**
 * Arrastrar un módulo en el 3D: `delta` (mm) a lo largo de su pared desde donde se agarró. Brinca a sus vecinos de la
 * misma fila cuando pasa de la mitad de cada uno. Regresa la lista nueva y cuánto del arrastre ya se «gastó».
 */
export function dragModule(list: KModule[], id: string, delta: number): { list: KModule[]; used: number } {
  let cur = list, used = 0
  for (let guard = 0; guard < 40; guard++) {
    const m = cur.find((x) => x.id === id)
    if (!m) break
    const same = cur.filter((x) => x.pared === m.pared && isUpper(x) === isUpper(m))
    const i = same.findIndex((x) => x.id === id)
    const rest = delta - used
    const nb = rest > 0 ? same[i + 1] : same[i - 1]
    // El esquinero y los ajustes no se brincan: van pegados a su esquina.
    if (!nb || nb.kind === 'esquinero' || nb.kind === 'ajuste' || Math.abs(rest) < nb.ancho / 2) break
    cur = moveModule(cur, id, rest > 0 ? 1 : -1)
    used += rest > 0 ? nb.ancho : -nb.ancho
  }
  return { list: cur, used }
}

/** Los bajos que llevan alacena encima. */
const UNDER: KKind[] = ['bajo', 'cajonera', 'fregadero']
const TORRE = 600

/**
 * Con la lista ya acomodada a mano, prender o apagar «Alacenas», «Torre» o «Mueble arriba del refri» solo mete o saca
 * esos módulos; lo demás se queda como estaba. `k` es la cocina de antes (con su lista) y `patch` lo que cambió.
 */
export function withExtras(k: KitchenState, list: KModule[], patch: Partial<Pick<KitchenState, 'alacenas' | 'torre' | 'sobreRefri'>>): KModule[] {
  let out = list
  const next = { ...k, ...patch }
  if (patch.alacenas !== undefined && patch.alacenas !== k.alacenas) {
    if (!patch.alacenas) out = out.filter((m) => m.kind !== 'alacena' || m.sobre === 'refri')
    else {
      // Solo en las paredes que todavía no tienen alacenas: las que ya puso a mano no se duplican.
      const has = new Set(out.filter((m) => m.kind === 'alacena' && m.sobre !== 'refri').map((m) => m.pared))
      out = [...out, ...out.filter((m) => UNDER.includes(m.kind) && !has.has(m.pared)).map((m) => newModule(m.pared, 'alacena', m.ancho))]
    }
  }
  if (patch.sobreRefri !== undefined && !!patch.sobreRefri !== !!k.sobreRefri) {
    if (!patch.sobreRefri) out = out.filter((m) => m.sobre !== 'refri')
    else {
      const has = new Set(out.filter((m) => m.sobre === 'refri').map((m) => m.pared))
      out = [...out, ...out.filter((m) => m.kind === 'refri' && !has.has(m.pared)).map((m): KModule => ({ ...newModule(m.pared, 'alacena', m.ancho, { puertas: 2, alto: SOBRE_REFRI_ALTO }), fijo: true, sobre: 'refri' }))]
    }
  }
  if (patch.torre !== undefined && patch.torre !== k.torre) {
    if (!patch.torre) {
      const from = new Set(out.filter((m) => m.kind === 'torre').map((m) => m.pared))
      out = out.filter((m) => m.kind !== 'torre')
      for (const pared of from) out = rebalanceRow(next, out, pared, false)
    } else if (!out.some((m) => m.kind === 'torre')) {
      // Al principio de la pared A, después del refri si ahí está; los demás de abajo se encogen para hacerle lugar.
      const first = out.findIndex((m) => m.pared === 'A' && !isUpper(m))
      const at = first < 0 ? out.length : out[first].kind === 'refri' ? first + 1 : first
      out = rebalanceRow(next, [...out.slice(0, at), { ...newModule('A', 'torre', TORRE), fijo: true }, ...out.slice(at)], 'A', false)
    }
  }
  return out
}

/**
 * Cambió el largo de una pared con la lista ya acomodada a mano: se conserva la lista y solo se reparten los de abajo sin
 * medida fija para que vuelva a cerrar. Las alacenas que medían lo mismo que su mueble de abajo lo siguen. `k` ya trae
 * el largo nuevo.
 */
export function resizeWall(k: KitchenState, list: KModule[], pared: Pared): KModule[] {
  const under = list.filter((m) => m.pared === pared && UNDER.includes(m.kind))
  const next = rebalanceRow(k, list, pared, false)
  const width = new Map(next.map((m) => [m.id, m.ancho]))
  let i = 0
  return next.map((m) => {
    if (m.pared !== pared || !isUpper(m) || m.sobre === 'refri') return m
    const below = under[i++]
    const w = below && width.get(below.id)
    return below && w && !m.fijo && m.ancho === below.ancho ? { ...m, ancho: w } : m
  })
}
