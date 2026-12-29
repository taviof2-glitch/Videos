// La cocina con sus piezas de verdad: cada módulo se dibuja con las mismas tablas de su despiece, para poder abrir sus puertas y
// cajones y ver adentro. Los que no se pueden dibujar así (el esquinero) se arman aquí.
import { acomodoDe, type BaseState, type Taller } from './bases'
import type { Box } from './design'
import { DEFAULT_KITCHEN, modHeight, modulesOf, moduleState, type KModule } from './kitchen'
import { layoutKitchen, type Detalle, type KitchenLayout } from './kitchen3d'
import { pintaCajas, tonosModulo } from './kitchenTonos'
import { toDesign } from './toDesign'

type Medidas = Taller & { holgCajon: number }

const memo = new Map<string, Detalle | undefined>()
const CAJA = 780, FONDO = 550, ZOCLO = 100

/** El esquinero: la caja ciega contra la pared y, saliendo de la esquina, la caja con su puerta. */
function esquinero(esp: number, ras: boolean): Detalle {
  const t = esp, caja = (w: number): Box[] => [
    { name: 'Lateral', role: 'casco', x: 0, y: ZOCLO, z: 0, w: t, h: CAJA, d: FONDO, ref: { part: 'lateral', i: 0 } }, { name: 'Lateral', role: 'casco', x: w - t, y: ZOCLO, z: 0, w: t, h: CAJA, d: FONDO, ref: { part: 'lateral', i: 1 } },
    { name: 'Base', role: 'casco', x: t, y: ZOCLO, z: 0, w: w - 2 * t, h: t, d: FONDO, ref: { part: 'base' } }, { name: 'Amarre', role: 'casco', x: t, y: ZOCLO + CAJA - t, z: FONDO - 100, w: w - 2 * t, h: t, d: 100, ref: { part: 'amarre', i: 0 } },
    { name: 'Fondo', role: 'fondo', x: t, y: ZOCLO + t, z: 8, w: w - 2 * t, h: CAJA - 2 * t, d: 3, ref: { part: 'fondo' } }, { name: 'Repisa', role: 'repisa', x: t, y: ZOCLO + CAJA / 2, z: 22, w: w - 2 * t, h: t, d: FONDO - 42, ref: { part: 'repisa', i: 0 } },
    { name: 'Zoclo', role: 'zoclo', x: 0, y: 0, z: FONDO - 75, w, h: ZOCLO, d: t, ref: { part: 'zoclo', i: 0 } }]
  const o = ras ? t : 0, z = ras ? FONDO - t : FONDO
  return {
    boxes: [...caja(900), { name: 'Panel de ajuste', role: 'casco', x: t, y: ZOCLO + t, z: FONDO - t, w: 900 - 2 * t, h: CAJA - t, d: t, ref: { part: 'fijo', i: 0 } }],
    pierna: [...caja(300), { name: 'Puerta', role: 'frente', x: o + 3, y: ZOCLO + o + 3, z, w: 294 - 2 * o, h: CAJA - 2 * o - 6, d: t, hinge: 'r', ref: { part: 'puerta', i: 0 } }],
  }
}

function detalle(m: KModule, s: BaseState, cfg: Medidas): Detalle | undefined {
  const st = moduleState(m, s.opts), ras = (s.opts.tv ?? 0) >= 5, esp = s.opts.esp
  if (m.kind === 'ajuste') return { boxes: [{ name: 'Panel de ajuste', role: 'casco', x: 0, y: ZOCLO, z: FONDO - esp, w: m.ancho, h: modHeight(m), d: esp, ref: { part: 'fijo', i: 0 } }] }
  if (!st) return undefined
  if (m.kind === 'esquinero') return esquinero(esp, ras)
  const key = JSON.stringify([st.key, st.values, st.opts, cfg])
  if (!memo.has(key)) {
    if (memo.size > 200) memo.clear()
    let d: Detalle | undefined
    try { const x = toDesign(st, cfg), l = 'no' in x ? undefined : acomodoDe(x.base, cfg); d = l?.ok ? { boxes: l.boxes } : undefined } catch { /* sin detalle: se ve como bloque */ }
    memo.set(key, d)
  }
  return memo.get(key)
}

/** La cocina con todas sus tablas, sus cajones con caja y sus colores. */
export function cocinaDetallada(s: BaseState, cfg: Medidas): KitchenLayout {
  const k = s.kitchen ?? DEFAULT_KITCHEN, van = new Map(modulesOf(k).map((m) => {
    const d = detalle(m, s, cfg), t = tonosModulo(k, m), mia = (b: Box): Box => ({ ...b, ref: { ...(b.ref ?? { part: 'libre' as const }), cuerpo: m.id } })
    // Los números de las piezas corren por todo el módulo, también por la pierna del esquinero.
    const n = d?.boxes.length ?? 0, todas = d && pintaCajas([...d.boxes, ...(d.pierna ?? [])], t).map(mia)
    return [m.id, todas && { boxes: todas.slice(0, n), ...(d.pierna && { pierna: todas.slice(n) }) }] as const
  }))
  return layoutKitchen(k, s.opts.esp, (m) => van.get(m.id))
}
