// Boceto del vanity para la cotización: vista con profundidad. El mueble de abajo y el espejo de arriba son dos
// cuerpos separados, los dos pegados a la pared: el mueble con su fondo real y el espejo con 5 cm.
import { buildBase, defaultValues, templateOf, type BaseState } from './bases'
import { toeOf } from './front'
import type { Shape, Sketch } from './sketch'

export const VANITY_KEYS = ['vanity', 'vanity_flotado', 'vanity_doble', 'cubierta_lavabo', 'vanity_maquillaje']
export const isVanity = (key: string | undefined): boolean => !!key && VANITY_KEYS.includes(key)

/** Fondo del cuerpo del espejo, en cm. */
export const MIRROR_DEPTH = 5
/** Cuánto se corre el dibujo por cada cm de fondo (a la derecha y hacia arriba). */
const KX = 0.5, KY = 0.32
/** Altura a la que queda la cubierta de un vanity colgado, en cm. */
const TOP_AT = 85
/** Claro entre la cubierta y el espejo de un vanity de baño, en cm. */
const MIRROR_GAP = 20

const r1 = (n: number) => Math.round(n * 10) / 10
const cm = (n: number) => String(r1(n))

export function vanitySketch(s: BaseState): Sketch | undefined {
  if (!isVanity(s.key)) return undefined
  const t = templateOf(s.key)
  const v = { ...defaultValues(t), ...s.values }
  const W = v.ancho / 10, Hc = v.alto / 10, D = v.fondo / 10
  if (!(W > 0 && Hc > 0 && D > 0)) return undefined
  const built = buildBase(s, { holgCajon: 20 })
  const makeup = s.key === 'vanity_maquillaje'
  const floating = s.key === 'vanity_flotado' || s.key === 'cubierta_lavabo'
  const Emm = (v.espejo || 0) >= 200 ? v.espejo : 0
  const E = Emm / 10
  const lift = floating ? Math.max(15, TOP_AT - Hc) : 0
  const gap = E && !makeup ? MIRROR_GAP : 0
  const dx = D * KX, dy = D * KY
  const H = r1(lift + Hc + gap + E + dy)
  const yB = H - lift, yT = yB - Hc
  const fs = Math.max(W + dx, H * 1.4) / 27
  const P = (x: number, y: number, z: number): [number, number] => [r1(x + z * KX), r1(y - z * KY)]
  const shapes: Shape[] = []

  if (E) {
    const y1 = yT - gap, y0 = y1 - E, z0 = D - MIRROR_DEPTH, m = makeup ? 8 : 3
    shapes.push(
      { t: 'poly', role: 'side', pts: [P(W, y0, z0), P(W, y0, D), P(W, y1, D), P(W, y1, z0)] },
      { t: 'poly', role: 'cap', pts: [P(0, y0, z0), P(W, y0, z0), P(W, y0, D), P(0, y0, D)] },
      { t: 'poly', role: 'frame', pts: [P(0, y0, z0), P(W, y0, z0), P(W, y1, z0), P(0, y1, z0)] },
      { t: 'poly', role: 'mirror', pts: [P(m, y0 + m, z0), P(W - m, y0 + m, z0), P(W - m, y1 - m, z0), P(m, y1 - m, z0)] },
      { t: 'text', role: 'note', anchor: 'middle', x: P(W / 2, 0, z0)[0], y: r1(P(0, y0 + E * 0.74, z0)[1] + fs * 0.25), text: `Espejo · ${MIRROR_DEPTH} cm de fondo` },
    )
  }

  // cuerpo de abajo: costado, tapa de arriba y frente
  shapes.push(
    { t: 'poly', role: 'side', pts: [P(W, yT, 0), P(W, yT, D), P(W, yB, D), P(W, yB, 0)] },
    { t: 'poly', role: 'cap', pts: [P(0, yT, 0), P(W, yT, 0), P(W, yT, D), P(0, yT, D)] },
  )
  if (!makeup) {
    const centers = s.key === 'vanity_doble' ? [W / 4, (W * 3) / 4] : [W / 2]
    const rx = Math.min(24, (W / centers.length) * 0.3), rz = D * 0.3
    for (const cx of centers) {
      shapes.push({ t: 'poly', role: 'sink', pts: Array.from({ length: 24 }, (_, i) => P(cx + rx * Math.cos((i * Math.PI) / 12), yT, D * 0.45 + rz * Math.sin((i * Math.PI) / 12))) })
    }
  }
  const toe = toeOf(built.pieces) / 10
  shapes.push({ t: 'rect', role: 'body', x: 0, y: r1(yT), w: W, h: r1(Hc - toe) })
  if (toe) shapes.push({ t: 'rect', role: 'zoclo', x: 2, y: r1(yB - toe), w: W - 4, h: r1(toe) })
  let door = 0
  for (const p of built.front ?? []) {
    if (makeup && p.kind === 'door') continue // el respaldo con espejo ya va dibujado arriba
    const x = r1(p.x / 10), y = r1(yT + (p.y - (makeup ? Emm : 0)) / 10), w = r1(p.w / 10), h = r1(p.h / 10)
    if (p.kind === 'open') {
      for (let k = 1; k <= (p.shelves ?? 0); k++) shapes.push({ t: 'line', role: 'shelf', x1: x, y1: r1(y + (h * k) / ((p.shelves ?? 0) + 1)), x2: x + w, y2: r1(y + (h * k) / ((p.shelves ?? 0) + 1)) })
      continue
    }
    shapes.push({ t: 'rect', role: p.kind, x, y, w, h })
    if (p.liso) continue
    if (p.kind === 'drawer') { const l = Math.min(14, w * 0.3); shapes.push({ t: 'line', role: 'handle', x1: r1(x + w / 2 - l / 2), y1: r1(y + h / 2), x2: r1(x + w / 2 + l / 2), y2: r1(y + h / 2) }) }
    else { const hx = r1(door++ % 2 ? x + 3.5 : x + w - 3.5), l = Math.min(12, h * 0.25); shapes.push({ t: 'line', role: 'handle', x1: hx, y1: r1(y + 5), x2: hx, y2: r1(y + 5 + l) }) }
  }

  shapes.push(
    { t: 'text', role: 'dim', anchor: 'middle', x: W / 2, y: H, text: `${cm(W)} cm` },
    { t: 'text', role: 'dim', anchor: 'middle', x: 0, y: (yT + yB) / 2, text: `${cm(Hc)} cm` },
    { t: 'text', role: 'note', anchor: 'middle', x: r1(W + dx / 2 + fs * 1.3), y: r1(yB - dy / 2 + fs * 1.5), text: `Fondo ${cm(D)} cm` },
  )
  const notes = [`Mueble ${cm(W)} × ${cm(Hc)} × ${cm(D)} cm`]
  if (E) notes.push(`Espejo ${cm(W)} × ${cm(E)} × ${MIRROR_DEPTH} cm`, 'Son dos piezas separadas')
  if (floating) notes.push('Flotado, colgado a la pared')
  return { w: r1(W + dx), h: H, shapes, notes, front: { w: W, y1: r1(yT), y2: r1(yB) } }
}
