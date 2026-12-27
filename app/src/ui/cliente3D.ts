// Lo que se le enseña al cliente en pantalla completa: cada mueble con su dibujo, sin precios ni costos.
import { acomodoDe, medidas, type BaseState, type CubiertaTipo, type Taller } from '../data/bases'
import { conMuros, conRuedas, DESIGN_KEY, jaladeraDe, type Box, type Tono } from '../data/design'
import { leerMueble } from '../data/furnitureEdit'
import { DEFAULT_KITCHEN } from '../data/kitchen'
import { layoutKitchen } from '../data/kitchen3d'
import { quoterSettings } from '../data/quoter'
import { listSwatches } from '../data/swatches'
import { toDesign } from '../data/toDesign'
import type { Business, Quote } from '../data/types'
import { MELAMINA_COLORS, MELAMINA_FALLBACK } from './colors'
import { muebles3D } from './muebles3D'

/** Cómo se dibuja cada cubierta. */
export const COUNTER: Record<CubiertaTipo, string> = { post: '#d8d4cc', piedra: '#3a3836', solido: '#f2f0ea' }

export type MuebleCliente = { id: string; nombre: string; /** Ya en piezas (o la cocina). */ base: BaseState }
export type Dibujo = { boxes: Box[]; W: number; H: number; D: number; view: 'frente' | 'cocina'; handle: 'barra' | 'boton' | 'ninguna'; shaker: boolean; counterColor?: string }

/** El mueble listo para dibujarse. */
export function dibujoDe(b: BaseState, cfg: Taller): Dibujo {
  const pinta = { handle: jaladeraDe(b), shaker: b.opts.frente === 'shaker' }
  if (b.key === 'cocina') { const l = layoutKitchen(b.kitchen ?? DEFAULT_KITCHEN, b.opts.esp); return { ...pinta, boxes: l.boxes, W: l.W, H: l.H, D: l.D, view: 'cocina', counterColor: COUNTER[b.opts.cubiertaTipo ?? 'post'] } }
  const { W, total, D } = medidas(b)
  return { ...pinta, boxes: conMuros(conRuedas(acomodoDe(b, cfg).boxes, b.opts.apoyo, W, D), b.design, W, total, D), W, H: total, D, view: 'frente' }
}

/** El mismo mueble en piezas, para poder abrirlo; nada si todavía no se puede. */
export function enPiezas(b: BaseState | undefined, cfg: { holgCajon: number }): BaseState | undefined {
  if (!b) return undefined
  if (b.key === 'cocina' || b.key === DESIGN_KEY) return b
  const x = toDesign(b, cfg)
  return 'no' in x ? undefined : x.base
}

/** Un mueble sin nombre propio no se le enseña al cliente como «Diseño libre». */
export const paraCliente = (n: string): string => (n === 'Diseño libre' ? 'Tu mueble' : n)

/** Los muebles de una cotización que se pueden abrir en 3D. */
export function mueblesCliente(q: Quote, business: Business): MuebleCliente[] {
  const { cfg } = quoterSettings(business)
  return muebles3D(q, business).flatMap((m) => {
    const base = 'slot' in m ? enPiezas(leerMueble(q, m.slot, business)?.base, cfg) : undefined
    return base && 'slot' in m ? [{ id: m.slot, nombre: paraCliente(m.nombre), base }] : []
  })
}

/** Cómo se ve el color de un mueble: por su nombre, con la foto del muestrario si la tiene. */
export function colorDe(nombre: string | undefined, business: Business, guardado?: string): { color: string; texture?: string } {
  const s = nombre ? listSwatches(business).find((x) => !x.kind && x.photo && x.name === nombre) : undefined
  return s ? { color: '#ffffff', texture: s.photo } : { color: MELAMINA_COLORS[nombre ?? ''] ?? guardado ?? (nombre ? MELAMINA_FALLBACK : MELAMINA_COLORS.Blanco) }
}

/** Las fotos del muestrario por su id, para las piezas que van de esos colores. */
export const fotosDe = (business: Business): Record<string, string> => Object.fromEntries(listSwatches(business).flatMap((s) => (!s.kind && s.photo ? [[s.id, s.photo]] : [])))

/** El color de en medio de una foto: con él se dibuja donde la foto no llega (el enlace del cliente). */
async function tonoFoto(url: string): Promise<string> {
  try {
    const img = new Image(); img.crossOrigin = 'anonymous'; img.src = url; await img.decode()
    const c = document.createElement('canvas'); c.width = c.height = 8
    const g = c.getContext('2d')!; g.drawImage(img, 0, 0, 8, 8)
    const d = g.getImageData(0, 0, 8, 8).data, s = [0, 0, 0]
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += d[i + k]
    return `#${s.map((x) => Math.round(x / 64).toString(16).padStart(2, '0')).join('')}`
  } catch { return MELAMINA_FALLBACK }
}
/** Los colores que se pueden escoger: los de siempre y los del muestrario. */
export const paletaDe = (business: Business): (Tono & { foto?: string })[] => [...Object.entries(MELAMINA_COLORS).map(([n, hex]) => ({ n, hex })), ...listSwatches(business).flatMap((s) => (!s.kind && s.photo ? [{ n: s.name, hex: MELAMINA_FALLBACK, m: s.id, foto: s.photo }] : []))]
export const tonoListo = async ({ foto, ...t }: Tono & { foto?: string }): Promise<Tono> => (foto ? { ...t, hex: await tonoFoto(foto) } : t)
