// La cocina con sus piezas de verdad: cada módulo se dibuja con las mismas tablas de su despiece, para poder abrir sus puertas y
// cajones y ver adentro. Los que no se pueden dibujar así (el esquinero) se arman aquí.
import { acomodoDe, ESQUINA_BANCO, type BaseState, type Taller } from './bases'
import { MARCO, type Box } from './design'
import { DEFAULT_KITCHEN, isUpper, modHeight, modulesOf, moduleState, vaEnBanco, type KitchenState, type KModule } from './kitchen'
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

/** El banco de material (su piso y sus muritos, atrás del marco), solo para verlo: no son piezas. */
const banco3D = (w: number, t: number): Box[] => {
  const una = (x: number, y: number, bw: number, h: number, d: number): Box => ({ name: 'Banco de material', role: 'pared', x, y, z: 0, w: bw, h, d })
  return [una(0, 0, w, ZOCLO, FONDO), una(0, ZOCLO, t, CAJA, FONDO - MARCO), una(w - t, ZOCLO, t, CAJA, FONDO - MARCO)]
}
const sube = (bs: Box[]): Box[] => bs.map((b) => ({ ...b, y: b.y + ZOCLO }))
/** El esquinero en banco de material: su panel ciego en una pared y su marco con puerta en la otra. */
function esquineroEnBanco(k: KitchenState, m: KModule, s: BaseState, cfg: Medidas): Detalle | undefined {
  const { puerta, panel } = ESQUINA_BANCO, pierna = delBajo({ key: 'coc_bajo', values: { ancho: puerta, alto: CAJA, fondo: FONDO, puertas: 1, repisas: 0 }, opts: { ...moduleState(m, s.opts, k)!.opts } }, cfg)
  // En U, el primero de la pared del fondo tiene su esquina a la izquierda.
  const izq = k.forma === 'U' && m.pared === 'B' && modulesOf(k).find((x) => x.pared === 'B' && !isUpper(x))?.id === m.id
  return pierna && { boxes: [...banco3D(m.ancho, s.opts.esp), { name: 'Panel de ajuste', role: 'casco', x: izq ? m.ancho - panel : 0, y: ZOCLO, z: FONDO - s.opts.esp, w: panel, h: CAJA - 4, d: s.opts.esp, ref: { part: 'fijo', i: 0 } }], pierna: [...banco3D(puerta, s.opts.esp), ...sube(pierna)] }
}
const delBajo = (st: BaseState, cfg: Medidas): Box[] | undefined => { const x = toDesign(st, cfg), l = 'no' in x ? undefined : acomodoDe(x.base, cfg); return l?.ok ? l.boxes : undefined }

function detalle(k: KitchenState, m: KModule, s: BaseState, cfg: Medidas): Detalle | undefined {
  const st = moduleState(m, s.opts, k), banco = vaEnBanco(k, m), ras = (s.opts.tv ?? 0) >= 5, esp = s.opts.esp
  if (m.kind === 'ajuste') return { boxes: [{ name: 'Panel de ajuste', role: 'casco', x: 0, y: ZOCLO, z: FONDO - esp, w: m.ancho, h: modHeight(m), d: esp, ref: { part: 'fijo', i: 0 } }] }
  if (!st) return undefined
  if (m.kind === 'esquinero') return banco ? esquineroEnBanco(k, m, s, cfg) : esquinero(esp, ras)
  const key = JSON.stringify([st.key, st.values, st.opts, cfg])
  if (!memo.has(key)) {
    if (memo.size > 200) memo.clear()
    let d: Detalle | undefined
    try { const b = delBajo(st, cfg); d = b && { boxes: banco ? [...banco3D(m.ancho, esp), ...sube(b)] : b } } catch { /* sin detalle: se ve como bloque */ }
    memo.set(key, d)
  }
  return memo.get(key)
}

/** La cocina con todas sus tablas, sus cajones con caja y sus colores. */
export function cocinaDetallada(s: BaseState, cfg: Medidas): KitchenLayout {
  const k = s.kitchen ?? DEFAULT_KITCHEN, van = new Map(modulesOf(k).map((m) => {
    const d = detalle(k, m, s, cfg), t = tonosModulo(k, m), mia = (b: Box): Box => ({ ...b, ref: { ...(b.ref ?? { part: 'libre' as const }), cuerpo: m.id } })
    // Los números de las piezas corren por todo el módulo, también por la pierna del esquinero.
    const n = d?.boxes.length ?? 0, todas = d && pintaCajas([...d.boxes, ...(d.pierna ?? [])], t).map(mia)
    return [m.id, todas && { boxes: todas.slice(0, n), ...(d.pierna && { pierna: todas.slice(n) }) }] as const
  }))
  return layoutKitchen(k, s.opts.esp, (m) => van.get(m.id))
}
