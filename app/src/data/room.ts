// Plano del cuarto: se dibuja el cuarto (recto o en L) con puertas y ventanas, se acomodan muebles propios (con precio)
// y de referencia (cama, sofá, refri…) en la vista de arriba, y sale el 3D, los avisos de espacio y lo que se cobra.
// Medidas en mm. x crece a la derecha y z hacia abajo en el plano (hacia quien mira en el 3D).
import { acomodoDe, conVetaDeMadera, CUERPO_MIN, patasDe, type BaseState, type Taller } from './bases'
import { DEFAULT_DESIGN, type Box } from './design'
import { layoutKitchen } from './kitchen3d'
import { DEFAULT_KITCHEN } from './kitchen'
import type { HouseLine } from './types'

export type Rot = 0 | 90 | 180 | 270
export type Opening = { id: string; kind: 'puerta' | 'ventana'; wall: number; pos: number; ancho: number; alto: number; /** Ventanas: altura desde el piso. */ sill: number; /** Puertas: hacia dónde abre la hoja. */ swing?: 'in' | 'out'; /** Puertas: de qué lado van las bisagras viendo la pared desde adentro (a = izquierda, b = derecha). */ hinge?: 'a' | 'b' }
export type RoomItem = {
  id: string
  /** Clave del catálogo, «diseno» (del diseñador 3D) o «cocina» (de la cocina 3D). */
  ref: string
  name: string
  w: number; d: number; h: number
  /** Esquina de arriba a la izquierda de lo que ocupa en el plano (ya girado). */
  x: number; z: number
  /** Altura desde el piso (tele en la pared, alacenas). */
  y: number
  rot: Rot
  /** Es mueble tuyo (se cobra) o solo de referencia. */
  mine: boolean
  /** Trabajo del cotizador para sacar su precio (closet, tv…); «otro» usa el precio a mano. */
  type?: string
  manualCents?: number
  /** Diseño o cocina de donde salió, para verlo igual en 3D. */
  src?: BaseState
  /** Renglón de «Cotizar una casa» de donde vino (para no duplicarlo al regresar). */
  lineId?: string
}
export type RoomState = {
  id: string
  name: string
  forma: 'rect' | 'L'
  largo: number; ancho: number; alto: number
  /** Cuarto en L: lo que le falta en la esquina de abajo a la derecha. */
  cutX: number; cutZ: number
  openings: Opening[]
  items: RoomItem[]
  wallColor: string; floorColor: string
  /** Contactos, apagadores y salidas de agua, desagüe o gas en las paredes. */
  fixtures?: Fixture[]
  /** Columnas, castillos, vigas y bajadas de plafón. */
  obstacles?: Obstacle[]
  /** Diagonales medidas de esquina a esquina (para saber si está a escuadra). */
  diag1?: number; diag2?: number
  /** Desplome de cada pared en mm (de arriba contra abajo), por número de pared. */
  plomo?: Record<string, number>
  /** Otras propuestas del mismo cuarto (A, B…); `items` es la que se está viendo. */
  variants?: Variant[]
  /** Nombre de la propuesta que se está viendo. */
  active?: string
}
export type FixtureKind = 'contacto' | 'apagador' | 'agua' | 'desague' | 'gas'
export type Fixture = { id: string; kind: FixtureKind; wall: number; pos: number; y: number }
export type Obstacle = { id: string; kind: 'columna' | 'viga' | 'bajada'; x: number; z: number; w: number; d: number; y: number; h: number }
export const FIXTURE_NAME: Record<FixtureKind, string> = { contacto: 'Contacto', apagador: 'Apagador', agua: 'Salida de agua', desague: 'Desagüe', gas: 'Gas' }
export const FIXTURE_Y: Record<FixtureKind, number> = { contacto: 300, apagador: 1200, agua: 550, desague: 450, gas: 600 }
export type Variant = { id: string; name: string; items: RoomItem[] }

/** Columnas y vigas como si fueran muebles fijos (para encimados, acomodo y pegarse a ellas). */
export const obsItems = (r: RoomState): RoomItem[] => (r.obstacles ?? []).map((o) => ({ id: `obs-${o.id}`, ref: o.kind, name: o.kind === 'columna' ? 'la columna' : o.kind === 'viga' ? 'la viga' : 'la bajada de plafón', w: o.w, d: o.d, h: o.h, x: o.x, z: o.z, y: o.y, rot: 0, mine: false }))

const uid = () => crypto.randomUUID()
export const newRoom = (name = 'Recámara'): RoomState => ({ id: uid(), name, forma: 'rect', largo: 3500, ancho: 3000, alto: 2400, cutX: 1200, cutZ: 1000, openings: [{ id: uid(), kind: 'puerta', wall: 3, pos: 300, ancho: 900, alto: 2100, sill: 0 }, { id: uid(), kind: 'ventana', wall: 0, pos: 1100, ancho: 1500, alto: 1200, sill: 900 }], items: [], wallColor: '#ece9e2', floorColor: '#c9a77c' })

type Cat = { name: string; w: number; d: number; h: number; y?: number; mine?: boolean; type?: string; group: string }
/** Muebles para acomodar: los tuyos se cobran; los de referencia solo dan la escala. */
export const CATALOG: Record<string, Cat> = {
  closet: { name: 'Closet', w: 2400, d: 600, h: 2400, mine: true, type: 'closet', group: 'Tuyos' },
  tv: { name: 'Mueble de TV', w: 2000, d: 450, h: 500, mine: true, type: 'tv', group: 'Tuyos' },
  cocina_inf: { name: 'Cocina: bajos', w: 2400, d: 600, h: 900, mine: true, type: 'cocina_inf', group: 'Tuyos' },
  cocina_sup: { name: 'Alacenas', w: 2400, d: 350, h: 700, y: 1450, mine: true, type: 'cocina_sup', group: 'Tuyos' },
  barra: { name: 'Barra', w: 1500, d: 500, h: 1050, mine: true, type: 'barra', group: 'Tuyos' },
  bano: { name: 'Mueble de baño', w: 800, d: 500, h: 850, mine: true, type: 'otro', group: 'Tuyos' },
  librero: { name: 'Librero', w: 900, d: 350, h: 2000, mine: true, type: 'otro', group: 'Tuyos' },
  cajonera: { name: 'Cajonera', w: 900, d: 500, h: 900, mine: true, type: 'otro', group: 'Tuyos' },
  escritorio_m: { name: 'Escritorio a medida', w: 1200, d: 600, h: 750, mine: true, type: 'otro', group: 'Tuyos' },
  cama_ind: { name: 'Cama individual', w: 1000, d: 1900, h: 450, group: 'Recámara' },
  cama_mat: { name: 'Cama matrimonial', w: 1400, d: 1900, h: 450, group: 'Recámara' },
  cama_queen: { name: 'Cama queen', w: 1600, d: 2000, h: 450, group: 'Recámara' },
  cama_king: { name: 'Cama king', w: 2000, d: 2000, h: 450, group: 'Recámara' },
  buro: { name: 'Buró', w: 450, d: 400, h: 550, group: 'Recámara' },
  sofa: { name: 'Sofá 3 plazas', w: 2100, d: 900, h: 850, group: 'Sala y comedor' },
  sofa2: { name: 'Sofá 2 plazas', w: 1600, d: 900, h: 850, group: 'Sala y comedor' },
  sillon: { name: 'Sillón', w: 900, d: 900, h: 850, group: 'Sala y comedor' },
  mesa_centro: { name: 'Mesa de centro', w: 1100, d: 600, h: 450, group: 'Sala y comedor' },
  tele: { name: 'Tele 55"', w: 1250, d: 80, h: 720, y: 900, group: 'Sala y comedor' },
  comedor4: { name: 'Comedor 4 sillas', w: 1200, d: 800, h: 760, group: 'Sala y comedor' },
  comedor6: { name: 'Comedor 6 sillas', w: 1800, d: 900, h: 760, group: 'Sala y comedor' },
  escritorio: { name: 'Escritorio', w: 1200, d: 600, h: 750, group: 'Sala y comedor' },
  silla: { name: 'Silla', w: 450, d: 500, h: 900, group: 'Sala y comedor' },
  refri: { name: 'Refri', w: 800, d: 750, h: 1800, group: 'Cocina y baño' },
  estufa: { name: 'Estufa', w: 760, d: 650, h: 900, group: 'Cocina y baño' },
  lavadora: { name: 'Lavadora', w: 700, d: 700, h: 1000, group: 'Cocina y baño' },
  excusado: { name: 'Excusado', w: 400, d: 700, h: 780, group: 'Cocina y baño' },
  lavabo: { name: 'Lavabo', w: 550, d: 450, h: 850, group: 'Cocina y baño' },
}

/** Lo que ocupa en el plano (ancho en x y fondo en z) ya girado. */
export const foot = (it: Pick<RoomItem, 'w' | 'd' | 'rot'>) => (it.rot === 90 || it.rot === 270 ? { fw: it.d, fd: it.w } : { fw: it.w, fd: it.d })

export function newItem(ref: string, room: RoomState, over: Partial<RoomItem> = {}): RoomItem {
  const c = CATALOG[ref]
  const base: RoomItem = { id: uid(), ref, name: c?.name ?? 'Mueble', w: c?.w ?? 1000, d: c?.d ?? 500, h: c?.h ?? 800, y: c?.y ?? 0, rot: 0, x: 0, z: 0, mine: !!c?.mine, ...(c?.type && { type: c.type }), ...over }
  return { ...base, ...freeSpot(room, base) }
}

/** Dónde cae un mueble nuevo: con la espalda contra una pared libre (sin tapar puertas ni ventanas) y viendo al cuarto. */
/** Muebles que se ven mejor al centro de la pared (camas, sofás, TV, comedor). */
const CENTERED = new Set(['cama_ind', 'cama_mat', 'cama_queen', 'cama_king', 'sofa', 'sofa2', 'tv', 'comedor4', 'comedor6'])
export function freeSpot(room: RoomState, it: RoomItem, order?: Rot[]): { x: number; z: number; rot: Rot } {
  const blocked = (p: RoomItem) => room.openings.some((o) => {
    const z = openingZone(room, o)
    if (!z || !rOverlap(rectOf(p), z)) return false
    return o.kind === 'puerta' ? p.y < o.alto : p.y < o.sill + o.alto && p.y + p.h > o.sill + 20
  })
  const ok = (p: RoomItem) => inside(room, p) && ![...room.items, ...obsItems(room)].some((o) => overlap(p, o) && vOverlap(p, o))
  // Arriba (frente hacia abajo), izquierda, derecha y abajo.
  const sides: [Rot, (fw: number, fd: number, t: number) => { x: number; z: number }, number][] = [
    [0, (_fw, _fd, t) => ({ x: t, z: 0 }), room.largo],
    [270, (_fw, _fd, t) => ({ x: 0, z: t }), room.ancho],
    [90, (fw, _fd, t) => ({ x: room.largo - fw, z: t }), room.ancho],
    [180, (_fw, fd, t) => ({ x: t, z: room.ancho - fd }), room.largo],
  ]
  if (order) sides.sort((a, b) => (order.indexOf(a[0]) + 9) % 9 - (order.indexOf(b[0]) + 9) % 9)
  for (const [rot, at, len] of sides.filter((x) => !order || order.includes(x[0]))) {
    const { fw, fd } = foot({ ...it, rot })
    const size = rot === 0 || rot === 180 ? fw : fd
    const mid = Math.round((len - size) / 2 / 10) * 10
    // Primero pegado a una esquina o a otro mueble; si no, en cualquier lugar de la pared.
    const along = rot === 0 || rot === 180 ? (o: RoomItem) => [rectOf(o).x0, rectOf(o).x1] : (o: RoomItem) => [rectOf(o).z0, rectOf(o).z1]
    const flush = [...(CENTERED.has(it.ref) ? [mid] : []), 0, len - size, ...[...room.items, ...obsItems(room)].flatMap((o) => { const [a, b] = along(o); return [b, a - size] })].filter((t) => t >= 0 && t + size <= len)
    const grid: number[] = []
    for (let t = 0; t + size <= len; t += 50) grid.push(t)
    // Que no deje huecos chicos (ni pegado ni con paso) contra la pared.
    const score = (t: number) => Math.abs(t - mid) + ((t > 0 && t < 450) || (len - size - t > 0 && len - size - t < 450) ? 1e5 : 0)
    const ts = [...flush.sort((a, b) => score(a) - score(b)), ...grid.sort((a, b) => score(a) - score(b))]
    for (const t of ts) { const p = { ...it, rot, ...at(fw, fd, t) }; if (ok(p) && !blocked(p)) return { x: p.x, z: p.z, rot } }
  }
  // Si ninguna pared tiene lugar: donde quepa, lo más cerca del centro.
  const { fw, fd } = foot(it)
  const tries: { x: number; z: number }[] = []
  for (let z = 0; z + fd <= room.ancho; z += 100) for (let x = 0; x + fw <= room.largo; x += 100) tries.push({ x, z })
  const c = { x: (room.largo - fw) / 2, z: (room.ancho - fd) / 2 }
  tries.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))
  const f = tries.find((p) => ok({ ...it, ...p })) ?? { x: Math.max(0, Math.round(c.x)), z: Math.max(0, Math.round(c.z)) }
  return { ...f, rot: it.rot }
}

// ---------- Geometría del cuarto ----------

/** Esquinas del cuarto en orden (las paredes van de una a la siguiente). */
export function corners(r: RoomState): [number, number][] {
  if (r.forma !== 'L') return [[0, 0], [r.largo, 0], [r.largo, r.ancho], [0, r.ancho]]
  const cx = clamp(r.cutX, 100, r.largo - 100), cz = clamp(r.cutZ, 100, r.ancho - 100)
  return [[0, 0], [r.largo, 0], [r.largo, r.ancho - cz], [r.largo - cx, r.ancho - cz], [r.largo - cx, r.ancho], [0, r.ancho]]
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

export type Wall = { i: number; ax: number; az: number; dx: number; dz: number; len: number; /** Hacia adentro del cuarto. */ nx: number; nz: number }
export function wallsOf(r: RoomState): Wall[] {
  const p = corners(r)
  return p.map(([ax, az], i) => {
    const [bx, bz] = p[(i + 1) % p.length]
    const len = Math.hypot(bx - ax, bz - az)
    const dx = Math.sign(bx - ax), dz = Math.sign(bz - az)
    return { i, ax, az, dx, dz, len, nx: -dz || 0, nz: dx || 0 }
  })
}
const WALL_NAMES = ['de arriba', 'de la derecha', 'de abajo', 'de la izquierda']
export function wallName(r: RoomState, i: number): string {
  if (r.forma !== 'L') return `Pared ${i + 1} (${WALL_NAMES[i]})`
  return `Pared ${i + 1}`
}

export type Rect = { x0: number; z0: number; x1: number; z1: number }
export const rectOf = (it: RoomItem): Rect => { const { fw, fd } = foot(it); return { x0: it.x, z0: it.z, x1: it.x + fw, z1: it.z + fd } }
export const rOverlap = (a: Rect, b: Rect, tol = 5) => a.x0 < b.x1 - tol && b.x0 < a.x1 - tol && a.z0 < b.z1 - tol && b.z0 < a.z1 - tol
export const overlap = (a: RoomItem, b: RoomItem) => a.id !== b.id && rOverlap(rectOf(a), rectOf(b))
export const vOverlap = (a: RoomItem, b: RoomItem) => a.y < b.y + b.h - 5 && b.y < a.y + a.h - 5

/** La esquina que le falta al cuarto en L. */
const notch = (r: RoomState): Rect | null => (r.forma === 'L' ? { x0: r.largo - clamp(r.cutX, 100, r.largo - 100), z0: r.ancho - clamp(r.cutZ, 100, r.ancho - 100), x1: r.largo + 1, z1: r.ancho + 1 } : null)
export function inside(r: RoomState, it: RoomItem): boolean {
  const a = rectOf(it)
  if (a.x0 < -5 || a.z0 < -5 || a.x1 > r.largo + 5 || a.z1 > r.ancho + 5) return false
  const n = notch(r)
  return !n || !rOverlap(a, n)
}

/** Zona de una puerta o ventana (puerta: lo que barre la hoja, adentro o afuera del cuarto; ventana: junto a ella por dentro). */
export function openingZone(r: RoomState, o: Opening): Rect | null {
  const w = wallsOf(r)[o.wall]
  if (!w) return null
  // Hacia afuera la hoja barre del otro lado del muro (después de su grueso).
  const out = o.kind === 'puerta' && o.swing === 'out'
  const depth = o.kind === 'puerta' ? (out ? -o.ancho : o.ancho) : 150
  const off = out ? -100 : 0
  const a = { x: w.ax + w.dx * o.pos + w.nx * off, z: w.az + w.dz * o.pos + w.nz * off }
  const b = { x: a.x + w.dx * o.ancho + w.nx * depth, z: a.z + w.dz * o.ancho + w.nz * depth }
  return { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) }
}

/** Mover con el dedo: redondea a 1 cm, no deja salir del cuarto y se pega a paredes y a otros muebles cercanos. */
export function snapMove(r: RoomState, it: RoomItem, x: number, z: number, near = 80): { x: number; z: number } {
  const { fw, fd } = foot(it)
  let nx = Math.round(x / 10) * 10, nz = Math.round(z / 10) * 10
  nx = clamp(nx, 0, Math.max(0, r.largo - fw)); nz = clamp(nz, 0, Math.max(0, r.ancho - fd))
  const xs = [0, r.largo], zs = [0, r.ancho]
  const n = notch(r)
  if (n) { xs.push(n.x0); zs.push(n.z0) }
  for (const o of [...r.items, ...obsItems(r)]) { if (o.id === it.id) continue; const b = rectOf(o); xs.push(b.x0, b.x1); zs.push(b.z0, b.z1) }
  const best = (v: number, size: number, lines: number[]) => {
    let out = v, dist = near
    for (const l of lines) for (const cand of [l, l - size]) { const dd = Math.abs(cand - v); if (dd < dist) { dist = dd; out = cand } }
    return out
  }
  return { x: clamp(best(nx, fw, xs), 0, Math.max(0, r.largo - fw)), z: clamp(best(nz, fd, zs), 0, Math.max(0, r.ancho - fd)) }
}

/** Girar 90° sin moverlo de lugar (gira sobre su centro). */
export function rotate(r: RoomState, it: RoomItem): RoomItem {
  const { fw, fd } = foot(it)
  const cx = it.x + fw / 2, cz = it.z + fd / 2
  const rot = ((it.rot + 90) % 360) as Rot
  const n = { ...it, rot }
  const f = foot(n)
  return { ...n, x: clamp(Math.round(cx - f.fw / 2), 0, Math.max(0, r.largo - f.fw)), z: clamp(Math.round(cz - f.fd / 2), 0, Math.max(0, r.ancho - f.fd)) }
}

/** Lo que queda libre de cada lado hasta la pared (para acomodar al centímetro). */
export function gaps(r: RoomState, it: RoomItem): { izq: number; der: number; arr: number; aba: number } {
  const a = rectOf(it)
  return { izq: Math.round(a.x0), der: Math.round(r.largo - a.x1), arr: Math.round(a.z0), aba: Math.round(r.ancho - a.z1) }
}

// ---------- Avisos ----------

const PASO = 900
const cm = (mm: number) => Math.round(mm / 10)
export function roomWarnings(r: RoomState): string[] {
  const out: string[] = []
  const floor = (it: RoomItem) => it.y < 300 && it.h > 300
  for (const it of r.items) if (!inside(r, it)) out.push(`${it.name} se sale del cuarto.`)
  r.items.forEach((a, i) => r.items.slice(i + 1).forEach((b) => { if (overlap(a, b) && vOverlap(a, b)) out.push(`${a.name} y ${b.name} se enciman.`) }))
  for (const o of obsItems(r)) for (const it of r.items) if (overlap(it, o) && vOverlap(it, o)) out.push(`${it.name} choca con ${o.name}${it.mine ? ': hay que recortarlo o hacerle la muesca' : ''}.`)
  for (const o of r.openings) {
    const z = openingZone(r, o)
    if (!z) continue
    for (const it of r.items) {
      if (!rOverlap(rectOf(it), z)) continue
      if (o.kind === 'puerta' && it.y < o.alto) out.push(`${it.name} estorba la puerta (no abre completa).`)
      if (o.kind === 'ventana' && it.y < o.sill + o.alto && it.y + it.h > o.sill + 20) out.push(`${it.name} tapa la ventana (llega a ${cm(it.y + it.h)} cm y la ventana empieza a ${cm(o.sill)} cm).`)
    }
  }
  // Pasillos: entre dos muebles de piso que se ven de frente.
  const fl = r.items.filter(floor)
  fl.forEach((a, i) => fl.slice(i + 1).forEach((b) => {
    const A = rectOf(a), B = rectOf(b)
    const xOver = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0), zOver = Math.min(A.z1, B.z1) - Math.max(A.z0, B.z0)
    const gz = Math.max(B.z0 - A.z1, A.z0 - B.z1), gx = Math.max(B.x0 - A.x1, A.x0 - B.x1)
    if (xOver > 200 && gz > 10 && gz < PASO) out.push(`Entre ${a.name} y ${b.name} quedan ${cm(gz)} cm para pasar (lo cómodo es ${cm(PASO)}).`)
    else if (zOver > 200 && gx > 10 && gx < PASO) out.push(`Entre ${a.name} y ${b.name} quedan ${cm(gx)} cm para pasar (lo cómodo es ${cm(PASO)}).`)
  }))
  // Huecos chicos contra la pared: ni pegado ni con paso.
  for (const it of fl) {
    const g = gaps(r, it)
    const tight = (Object.entries(g) as [string, number][]).filter(([, v]) => v > 80 && v < 450)
    for (const [side, v] of tight) out.push(`${it.name} queda a ${cm(v)} cm de la pared ${side === 'izq' ? 'izquierda' : side === 'der' ? 'derecha' : side === 'arr' ? 'de arriba' : 'de abajo'}: pégalo o deja más espacio.`)
  }
  for (const o of r.openings) { const w = wallsOf(r)[o.wall]; if (!w || o.pos < 0 || o.pos + o.ancho > w.len + 1) out.push(`La ${o.kind} no cabe en la ${wallName(r, o.wall).toLowerCase()}.`) }
  return [...new Set(out)]
}

/** Metros cuadrados del piso (para el cliente y para cotizar). */
export function area(r: RoomState): number {
  const n = r.forma === 'L' ? clamp(r.cutX, 100, r.largo - 100) * clamp(r.cutZ, 100, r.ancho - 100) : 0
  return Math.round(((r.largo * r.ancho - n) / 1e6) * 100) / 100
}

// ---------- Precio: los muebles tuyos como renglones de «Cotizar una casa» ----------

export function itemLine(r: RoomState, it: RoomItem): HouseLine {
  return { id: it.lineId ?? `p-${it.id}`, on: true, type: it.type ?? 'otro', name: it.name, place: r.name, ancho: Math.round(it.w / 10) / 100, alto: Math.round(it.h / 10) / 100, qty: 1, tv: 3, note: `${it.w} × ${it.h} × ${it.d} mm (del plano)`, ...(it.manualCents !== undefined && { manualCents: it.manualCents }) }
}
export const roomLines = (r: RoomState): HouseLine[] => r.items.filter((it) => it.mine).map((it) => itemLine(r, it))

/** Junta los renglones del plano con los de la casa: los que ya venían se actualizan y los nuevos se agregan. */
export function mergeLines(house: HouseLine[], r: RoomState): HouseLine[] {
  const mine = roomLines(r)
  const ids = new Set(mine.map((l) => l.id))
  const kept = house.filter((l) => !ids.has(l.id))
  const updated = house.filter((l) => ids.has(l.id)).map((l) => ({ ...l, ...mine.find((m) => m.id === l.id)!, on: true }))
  const fresh = mine.filter((m) => !house.some((l) => l.id === m.id))
  return [...kept, ...updated, ...fresh]
}

/** Lo que se apuntó en la casa para ese cuarto, como muebles del plano (las puertas como puertas). */
export function fromHouse(r: RoomState, lines: HouseLine[]): RoomState {
  const mine = lines.filter((l) => l.on && l.place.trim().toLowerCase() === r.name.trim().toLowerCase())
  let room = { ...r }
  for (const l of mine) {
    if (room.items.some((it) => it.lineId === l.id)) continue
    if (l.type === 'puerta') {
      if (room.openings.some((o) => o.kind === 'puerta' && Math.abs(o.ancho - l.ancho * 1000) < 20)) continue
      room = { ...room, openings: [...room.openings, { id: uid(), kind: 'puerta', wall: 3, pos: 200, ancho: Math.round(l.ancho * 1000) || 900, alto: Math.round(l.alto * 1000) || 2100, sill: 0 }] }
      continue
    }
    const ref = CATALOG[l.type] ? l.type : 'cajonera'
    const c = CATALOG[ref]
    const it = newItem(ref, room, { name: l.name || c.name, w: Math.round(l.ancho * 1000) || c.w, h: Math.round(l.alto * 1000) || c.h, mine: true, type: l.type, lineId: l.id, ...(l.manualCents !== undefined && { manualCents: l.manualCents }) })
    room = { ...room, items: [...room.items, it] }
  }
  return room
}

// ---------- 3D ----------

/** Gira cajas 90° en planta dentro de un mueble de fondo D (x,z) → (D − z, x). */
function rot90(boxes: Box[], D: number): Box[] {
  const f: Record<string, Box['face']> = { '+z': '-x', '-x': '-z', '-z': '+x', '+x': '+z' }
  return boxes.map((b) => ({ ...b, x: D - (b.z + b.d), z: b.x, w: b.d, d: b.w, ...((b.role === 'frente' || b.acc) && { face: f[b.face ?? '+z'] }) }))
}

/** Un gabinete sencillo viendo hacia +z: casco, frentes y, si va, zoclo y cubierta. */
function cabinet(w: number, h: number, d: number, o: { doors?: number; drawers?: number; zoclo?: number; cub?: boolean }): Box[] {
  const z0 = o.zoclo ?? 0, ch = h - z0 - (o.cub ? 30 : 0)
  const out: Box[] = []
  if (z0) out.push({ name: 'Zoclo', role: 'zoclo', x: 20, y: 0, z: 60, w: w - 40, h: z0, d: d - 120 })
  out.push({ name: 'Casco', role: 'casco', x: 0, y: z0, z: 0, w, h: ch, d: d - 18 })
  if (o.cub) out.push({ name: 'Cubierta', role: 'cubierta', x: 0, y: h - 30, z: 0, w, h: 30, d })
  const n = o.drawers ?? 0
  if (n) for (let i = 0; i < n; i++) { const fh = (ch - 3 * (n + 1)) / n; out.push({ name: 'Cajón', role: 'frente', drawer: true, x: 3, y: z0 + 3 + i * (fh + 3), z: d - 18, w: w - 6, h: fh, d: 18, face: '+z' }) }
  const m = o.doors ?? 0
  if (m) for (let i = 0; i < m; i++) { const fw = (w - 3 * (m + 1)) / m; out.push({ name: 'Puerta', role: 'frente', x: 3 + i * (fw + 3), y: z0 + 3, z: d - 18, w: fw, h: ch - 6, d: 18, hinge: i % 2 ? 'r' : 'l', face: '+z' }) }
  return out
}

function table(w: number, d: number, h: number): Box[] {
  const leg = (x: number, z: number): Box => ({ name: 'Pata', role: 'ref', x, y: 0, z, w: 50, h: h - 30, d: 50 })
  return [{ name: 'Cubierta', role: 'madera', x: 0, y: h - 30, z: 0, w, h: 30, d }, leg(30, 30), leg(w - 80, 30), leg(30, d - 80), leg(w - 80, d - 80)]
}

/** Lo menos que puede medir de alto en el plano (mm): con patas de madera, ellas y algo de mueble. */
export const altoMinimo = (it: Pick<RoomItem, 'src'>): number => { const patas = it.src ? patasDe(it.src) : 0; return patas ? patas + CUERPO_MIN : 20 }

/** Las cajas del mueble en su lugar, viendo hacia +z antes de girar. */
export function localBoxes(it: RoomItem, esp = 15, cfg?: Taller): { boxes: Box[]; W: number; D: number } {
  const { w, d, h } = it
  if (it.src?.design) {
    // El alto en el plano es el total: el cuerpo va arriba de sus patas.
    const patas = patasDe(it.src), alto = patas ? Math.max(CUERPO_MIN, h - patas) : h
    return { boxes: acomodoDe({ ...it.src, values: { ...it.src.values, ancho: w, alto, fondo: d }, opts: { ...it.src.opts, esp: it.src.opts.esp ?? esp } }, cfg).boxes, W: w, D: d }
  }
  if (it.src?.kitchen) {
    const k = layoutKitchen(it.src.kitchen ?? DEFAULT_KITCHEN, esp)
    const solid = k.boxes.filter((b) => b.role !== 'pared')
    const mx = Math.min(...solid.map((b) => b.x)), mz = Math.min(...solid.map((b) => b.z))
    return { boxes: solid.map((b) => ({ ...b, x: b.x - mx, z: b.z - mz })), W: w, D: d }
  }
  const W = w, D = d
  switch (it.ref) {
    case 'closet': { const n = Math.max(2, Math.round(w / 550)); return { boxes: cabinet(w, h, d, { doors: n }), W, D } }
    case 'tv': return { boxes: cabinet(w, h, d, { drawers: 1, zoclo: 80 }), W, D }
    case 'cocina_inf': return { boxes: cabinet(w, h, d, { doors: Math.max(2, Math.round(w / 450)), zoclo: 100, cub: true }), W, D }
    case 'cocina_sup': return { boxes: cabinet(w, h, d, { doors: Math.max(2, Math.round(w / 450)) }), W, D }
    case 'barra': return { boxes: cabinet(w, h, d, { doors: Math.max(1, Math.round(w / 500)), zoclo: 100, cub: true }), W, D }
    case 'bano': return { boxes: cabinet(w, h, d, { doors: w >= 700 ? 2 : 1, zoclo: 100, cub: true }), W, D }
    case 'librero': return { boxes: [{ name: 'Casco', role: 'casco', x: 0, y: 0, z: 0, w, h, d }, ...[1, 2, 3, 4].map((i): Box => ({ name: 'Repisa', role: 'repisa', x: 15, y: (h / 5) * i, z: 20, w: w - 30, h: 15, d: d - 20 }))], W, D }
    case 'cajonera': return { boxes: cabinet(w, h, d, { drawers: Math.max(2, Math.round(h / 250)), zoclo: 80 }), W, D }
    case 'escritorio_m': return { boxes: [...table(w, d, h).slice(0, 1), ...cabinet(450, h - 30, d, { drawers: 3 })], W, D }
    case 'cama_ind': case 'cama_mat': case 'cama_queen': case 'cama_king':
      return { boxes: [{ name: 'Cabecera', role: 'madera', x: 0, y: 0, z: 0, w, h: 1050, d: 60 }, { name: 'Base', role: 'madera', x: 0, y: 0, z: 60, w, h: 280, d: d - 60 }, { name: 'Colchón', role: 'colchon', x: 20, y: 280, z: 70, w: w - 40, h: h - 280 + 120, d: d - 80 }, { name: 'Almohadas', role: 'colchon', x: 80, y: h + 120, z: 120, w: w - 160, h: 100, d: 400 }], W, D }
    case 'sofa': case 'sofa2': case 'sillon':
      return { boxes: [{ name: 'Asiento', role: 'tela', x: 150, y: 0, z: 200, w: w - 300, h: 430, d: d - 200 }, { name: 'Respaldo', role: 'tela', x: 0, y: 0, z: 0, w, h, d: 220 }, { name: 'Brazo', role: 'tela', x: 0, y: 0, z: 200, w: 150, h: 620, d: d - 200 }, { name: 'Brazo', role: 'tela', x: w - 150, y: 0, z: 200, w: 150, h: 620, d: d - 200 }], W, D }
    case 'mesa_centro': case 'comedor4': case 'comedor6': case 'escritorio': return { boxes: table(w, d, h), W, D }
    case 'silla': return { boxes: [{ name: 'Asiento', role: 'madera', x: 0, y: 430, z: 0, w, h: 30, d }, { name: 'Respaldo', role: 'madera', x: 0, y: 430, z: 0, w, h: h - 430, d: 30 }, ...[[0, 0], [w - 40, 0], [0, d - 40], [w - 40, d - 40]].map(([x, z]): Box => ({ name: 'Pata', role: 'ref', x, y: 0, z, w: 40, h: 430, d: 40 }))], W, D }
    case 'tele': return { boxes: [{ name: 'Tele', role: 'parrilla', x: 0, y: 0, z: 0, w, h, d }], W, D }
    case 'refri': case 'estufa': case 'lavadora': return { boxes: [{ name: it.name, role: 'aparato', x: 0, y: 0, z: 0, w, h, d }], W, D }
    case 'excusado': return { boxes: [{ name: 'Tanque', role: 'colchon', x: 20, y: 400, z: 0, w: w - 40, h: h - 400, d: 200 }, { name: 'Taza', role: 'colchon', x: 30, y: 0, z: 180, w: w - 60, h: 400, d: d - 180 }], W, D }
    case 'lavabo': return { boxes: [{ name: 'Pedestal', role: 'colchon', x: w / 2 - 90, y: 0, z: 60, w: 180, h: h - 150, d: 180 }, { name: 'Lavabo', role: 'colchon', x: 0, y: h - 150, z: 0, w, h: 150, d }], W, D }
    default: return { boxes: [{ name: it.name, role: it.mine ? 'casco' : 'ref', x: 0, y: 0, z: 0, w, h, d }], W, D }
  }
}

/** Todo el cuarto en cajas para el 3D: piso, paredes con sus huecos, puertas, ventanas y muebles. */
export function roomBoxes(r: RoomState, opt: { low?: boolean; esp?: number; cfg?: Taller } = {}): { boxes: Box[]; W: number; D: number; H: number } {
  const boxes: Box[] = []
  const T = 100
  const Hall = opt.low ? Math.min(1000, r.alto) : r.alto
  // Piso por partes (en L, dos rectángulos).
  const n = notch(r)
  if (n) { boxes.push({ name: 'Piso', role: 'piso', x: 0, y: -20, z: 0, w: r.largo, h: 20, d: n.z0 }, { name: 'Piso', role: 'piso', x: 0, y: -20, z: n.z0, w: n.x0, h: 20, d: r.ancho - n.z0 }) }
  else boxes.push({ name: 'Piso', role: 'piso', x: 0, y: -20, z: 0, w: r.largo, h: 20, d: r.ancho })
  for (const w of wallsOf(r)) {
    const H = Hall
    // La pared sabe hacia dónde queda el cuarto: el 3D hace transparente la que tapa la vista.
    const inward: Box['face'] = w.nz === 1 ? '+z' : w.nz === -1 ? '-z' : w.nx === 1 ? '+x' : '-x'
    // Tramo de pared de `a` a `b` a lo largo, de `y0` a `y1` de alto; por fuera del cuarto.
    const seg = (a: number, b: number, y0: number, y1: number, role: Box['role'] = 'pared', thick = T, off = -T) => {
      if (b - a < 1 || y1 - y0 < 1) return
      const p0x = w.ax + w.dx * a, p0z = w.az + w.dz * a, p1x = w.ax + w.dx * b, p1z = w.az + w.dz * b
      const q0x = p0x + w.nx * off, q0z = p0z + w.nz * off, q1x = p1x + w.nx * (off + thick), q1z = p1z + w.nz * (off + thick)
      const x0 = Math.min(p0x, p1x, q0x, q1x), x1 = Math.max(p0x, p1x, q0x, q1x), z0 = Math.min(p0z, p1z, q0z, q1z), z1 = Math.max(p0z, p1z, q0z, q1z)
      boxes.push({ name: role === 'pared' ? 'Pared' : role === 'vidrio' ? 'Ventana' : 'Puerta', role, x: x0, y: y0, z: z0, w: x1 - x0, h: y1 - y0, d: z1 - z0, ...(role === 'pared' && { face: inward }) })
    }
    const ops = r.openings.filter((o) => o.wall === w.i).sort((a, b) => a.pos - b.pos)
    let at = -T
    const end = w.len + T
    for (const o of ops) {
      const a = Math.max(0, o.pos), b = Math.min(w.len, o.pos + o.ancho)
      seg(at, a, 0, H)
      const top = o.kind === 'puerta' ? o.alto : o.sill + o.alto
      const bot = o.kind === 'puerta' ? 0 : o.sill
      seg(a, b, Math.min(top, H), H)
      if (bot > 0) seg(a, b, 0, Math.min(bot, H))
      if (o.kind === 'ventana') seg(a, b, Math.min(bot, H), Math.min(top, H), 'vidrio', 20, -T / 2 - 10)
      else seg(a, b, 0, Math.min(top, H), 'madera', 40, o.swing === 'out' ? -T : -40)
      at = b
    }
    seg(at, end, 0, H)
  }
  for (const o of r.obstacles ?? []) boxes.push({ name: o.kind, role: 'pared', x: o.x, y: o.y, z: o.z, w: o.w, h: Math.min(o.h, Math.max(0, Hall - o.y)), d: o.d })
  // Contactos y salidas: una placa chica pegada a la pared por dentro.
  const ws = wallsOf(r)
  for (const f of r.fixtures ?? []) {
    const w = ws[f.wall]
    if (!w) continue
    const big = f.kind === 'agua' || f.kind === 'desague' || f.kind === 'gas'
    const half = big ? 40 : 45, th = big ? 60 : 12
    const px = w.ax + w.dx * f.pos, pz = w.az + w.dz * f.pos
    const xs = [px - w.dx * half, px + w.dx * half, px - w.dx * half + w.nx * th, px + w.dx * half + w.nx * th]
    const zs = [pz - w.dz * half, pz + w.dz * half, pz - w.dz * half + w.nz * th, pz + w.dz * half + w.nz * th]
    boxes.push({ name: FIXTURE_NAME[f.kind], role: big ? 'aparato' : 'colchon', x: Math.min(...xs), y: Math.max(0, f.y - 60), z: Math.min(...zs), w: Math.max(...xs) - Math.min(...xs), h: big ? 80 : 120, d: Math.max(...zs) - Math.min(...zs) })
  }
  for (const it of r.items) {
    let { boxes: bs, W, D } = localBoxes(it, opt.esp, opt.cfg)
    for (let k = 0; k < it.rot / 90; k++) { bs = rot90(bs, D); [W, D] = [D, W] }
    for (const b of bs) boxes.push({ ...b, x: b.x + it.x, z: b.z + it.z, y: b.y + it.y })
  }
  return { boxes, W: r.largo, D: r.ancho, H: r.alto }
}

/** Para mandar al cliente o guardar: el plano como texto corto. */
export function roomText(r: RoomState, priceOf: (it: RoomItem) => string): string {
  const mine = r.items.filter((it) => it.mine)
  return [`*${r.name}* · ${r.largo / 1000} × ${r.ancho / 1000} m (${area(r)} m²)`, ...mine.map((it) => `• ${it.name} ${it.w} × ${it.h} × ${it.d} mm: ${priceOf(it)}`)].join('\n')
}

/** Medidas de un diseño guardado o de la cocina para meterlos al plano. */
export function fromDesign(name: string, state: BaseState, room: RoomState, manualCents: number): RoomItem {
  if (state.kitchen) {
    const k = layoutKitchen(state.kitchen, state.opts.esp)
    const solid = k.boxes.filter((b) => b.role !== 'pared')
    const W = Math.round(Math.max(...solid.map((b) => b.x + b.w)) - Math.min(...solid.map((b) => b.x)))
    const D = Math.round(Math.max(...solid.map((b) => b.z + b.d)) - Math.min(...solid.map((b) => b.z)))
    return newItem('cocina', room, { name, w: W, d: D, h: 2100, mine: true, type: 'otro', manualCents, src: conVetaDeMadera(state) })
  }
  const v = state.values
  return newItem('diseno', room, { name, w: v.ancho || 1000, d: v.fondo || 600, h: (v.alto || 2000) + patasDe(state), mine: true, type: 'otro', manualCents, src: { ...conVetaDeMadera(state), design: state.design ?? DEFAULT_DESIGN } })
}
