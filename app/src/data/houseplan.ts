// Plano de toda la casa: los cuartos guardados se acomodan juntos (se pegan pared con pared) y se ven en un solo 3D.
import type { Box } from './design'
import type { acomodoDe } from './bases'
import { roomBoxes, type RoomState } from './room'

export type HousePlanRoom = { roomId: string; ox: number; oz: number }
export type HousePlan = { id: string; name: string; rooms: HousePlanRoom[] }
const T = 100

export const newHousePlan = (name = 'Casa'): HousePlan => ({ id: crypto.randomUUID(), name, rooms: [] })

/** Los cuartos del plano con sus datos actuales (se saltan los que ya se borraron). */
export function placed(plan: HousePlan, rooms: RoomState[]): (HousePlanRoom & { room: RoomState })[] {
  return plan.rooms.map((p) => ({ ...p, room: rooms.find((r) => r.id === p.roomId)! })).filter((p) => p.room)
}

/** Lo que ocupa toda la casa por dentro (sin muros). */
export function extent(plan: HousePlan, rooms: RoomState[]): { x0: number; z0: number; x1: number; z1: number } {
  const ps = placed(plan, rooms)
  if (!ps.length) return { x0: 0, z0: 0, x1: 0, z1: 0 }
  return { x0: Math.min(...ps.map((p) => p.ox)), z0: Math.min(...ps.map((p) => p.oz)), x1: Math.max(...ps.map((p) => p.ox + p.room.largo)), z1: Math.max(...ps.map((p) => p.oz + p.room.ancho)) }
}

/** Agregar un cuarto: queda a la derecha de lo que ya hay, pared con pared. */
export function addRoom(plan: HousePlan, rooms: RoomState[], roomId: string): HousePlan {
  if (plan.rooms.some((p) => p.roomId === roomId)) return plan
  const e = extent(plan, rooms)
  const ox = plan.rooms.length ? e.x1 + T : 0
  return { ...plan, rooms: [...plan.rooms, { roomId, ox, oz: plan.rooms.length ? e.z0 : 0 }] }
}

/** Mover un cuarto con el dedo: se pega a los otros (compartiendo el muro) y se alinea con sus orillas. */
export function snapRoom(plan: HousePlan, rooms: RoomState[], roomId: string, ox: number, oz: number, near = 250): { ox: number; oz: number } {
  const me = rooms.find((r) => r.id === roomId)
  if (!me) return { ox, oz }
  const others = placed(plan, rooms).filter((p) => p.roomId !== roomId)
  const xs: number[] = [], zs: number[] = []
  for (const o of others) {
    // Pegado por un lado (muro compartido) o alineado con su orilla.
    xs.push(o.ox + o.room.largo + T, o.ox - me.largo - T, o.ox, o.ox + o.room.largo - me.largo)
    zs.push(o.oz + o.room.ancho + T, o.oz - me.ancho - T, o.oz, o.oz + o.room.ancho - me.ancho)
  }
  const best = (v: number, list: number[]) => {
    let out = Math.round(v / 10) * 10, dist = near
    for (const c of list) if (Math.abs(c - v) < dist) { dist = Math.abs(c - v); out = c }
    return out
  }
  return { ox: best(ox, xs), oz: best(oz, zs) }
}

/** Cuartos que se enciman (mal acomodados). */
export function overlaps(plan: HousePlan, rooms: RoomState[]): string[] {
  const ps = placed(plan, rooms)
  const out: string[] = []
  ps.forEach((a, i) => ps.slice(i + 1).forEach((b) => {
    const x = Math.min(a.ox + a.room.largo, b.ox + b.room.largo) - Math.max(a.ox, b.ox)
    const z = Math.min(a.oz + a.room.ancho, b.oz + b.room.ancho) - Math.max(a.oz, b.oz)
    if (x > 20 && z > 20) out.push(`${a.room.name} y ${b.room.name} se enciman.`)
  }))
  return out
}

/** Toda la casa en cajas para el 3D (empezando en 0,0). */
export function houseBoxes(plan: HousePlan, rooms: RoomState[], opt: { low?: boolean; esp?: number; cfg?: Parameters<typeof acomodoDe>[1] } = {}): { boxes: Box[]; W: number; D: number; H: number } {
  const ps = placed(plan, rooms)
  const e = extent(plan, rooms)
  const boxes: Box[] = []
  for (const p of ps) for (const b of roomBoxes(p.room, opt).boxes) boxes.push({ ...b, x: b.x + p.ox - e.x0, z: b.z + p.oz - e.z0 })
  return { boxes, W: Math.max(1000, e.x1 - e.x0), D: Math.max(1000, e.z1 - e.z0), H: Math.max(2400, ...ps.map((p) => p.room.alto)) }
}

/** Metros cuadrados por dentro de todos los cuartos. */
export const houseArea = (plan: HousePlan, rooms: RoomState[], area: (r: RoomState) => number) => Math.round(placed(plan, rooms).reduce((s, p) => s + area(p.room), 0) * 100) / 100
