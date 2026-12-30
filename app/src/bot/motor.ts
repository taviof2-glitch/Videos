// Lo que usa el bot de WhatsApp para cotizar: el mismo Cotizador de la app, con los precios y costos del negocio.
// La IA solo dice qué mueble y qué medidas; el precio y el dibujo salen de aquí. Corre en el servidor (`npm run build:motor`).
import { crear3D } from '../data/crear3D'
import { clavesCortas, leerFicha, resolverFicha } from '../data/ficha'
import { estimateRange } from '../data/leadTypes'
import { calcQuote, cutSpecOf, quoterSettings, type QuoterForm } from '../data/quoter'
import type { EntradaItem } from '../data/quoteInbox'
import type { Business } from '../data/types'
import { dibujoDe, enPiezas } from '../ui/cliente3D'
import { MELAMINA_COLORS } from '../ui/colors'
import { pinta, type Lienzo } from './pinta'

/** Lo que el dueño recibe para revisarlo y ponerle su precio exacto en el Cotizador. */
export type ParaCotizador = { items: EntradaItem[]; entendi: string; precioVistoCents: number; vioEnLinea: { lo: number; hi: number } }
export type PrecioBot =
  | { ok: true; entendi: string; lo: number; hi: number; preguntas: string[]; para: ParaCotizador; dibujos: Lienzo[] }
  | { ok: false; motivo: string }

/** Cuántas imágenes se mandan de una vez, a lo más. */
const MAX_DIBUJOS = 2
/** Servicios de obra y trabajos que no son muebles: esos los ve el dueño. */
export const clavesBot = (business: Business) => clavesCortas(business).split('\n').filter((l) => !/^(srv_|cot_rest=|por_hojas=)/.test(l)).join('\n')

/** El mueble en piezas, para dibujarlo; nada si ese no se puede armar. */
function dibuja(form: QuoterForm, business: Business, color: string): Lienzo | undefined {
  try {
    const { cfg, types } = quoterSettings(business), r = form.base ? undefined : crear3D(form, cutSpecOf(types, form), business)
    const base = enPiezas(form.base ?? (r && !('no' in r) ? r.form.base : undefined), cfg)
    if (!base) return undefined
    const d = dibujoDe(base, cfg)
    return d.boxes.length ? pinta(d, color) : undefined
  } catch { return undefined }
}

const llano = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const colorDe = (dicho: string) => Object.entries(MELAMINA_COLORS).find(([n]) => llano(dicho).includes(llano(n)))?.[1] ?? MELAMINA_COLORS.Blanco

export function cotizaBot(raw: unknown, business: Business): PrecioBot {
  const { ficha } = leerFicha(raw)
  // Nada de servicios ni de productos del inventario por aquí, aunque la IA los pida.
  const muebles = ficha.muebles.filter((m) => !/^(srv|prod)_/.test(m.clave))
  if (!muebles.length) return { ok: false, motivo: 'No se reconoció el mueble: pregunta qué necesita o pásalo con el dueño.' }
  const r = resolverFicha({ ...ficha, accion: 'nuevo', muebles, cambios: [], falta: [] }, business, [])
  const mal = r.avisos.filter((a) => a.nivel === 'error').map((a) => a.texto)
  if (mal.length || !r.items.length) return { ok: false, motivo: `No se pudo cotizar así. ${mal.join(' ')}`.trim() }
  const { cfg, types, mats, over } = quoterSettings(business)
  for (const i of r.items) if (i.kind === 'form') {
    const q = calcQuote(cfg, types, i.form, mats, over)
    if (q.error || !(q.priceCents > 0)) return { ok: false, motivo: 'Con esas medidas no sale un precio confiable: pásalo con el dueño.' }
  }
  const [lo, hi] = estimateRange(r.precioCents, 1)
  const dibujos = r.items.slice(0, MAX_DIBUJOS).flatMap((i, n) => { const d = i.kind === 'form' && dibuja(i.form, business, colorDe(muebles[n]?.color ?? '')); return d ? [d] : [] })
  return { ok: true, entendi: r.entendi, lo, hi, preguntas: r.preguntas.map((p) => p.texto), para: { items: r.items, entendi: r.entendi, precioVistoCents: r.precioCents, vioEnLinea: { lo, hi } }, dibujos }
}
