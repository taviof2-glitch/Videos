// Cotizar una casa: en la visita se van apuntando puertas, closets, cocina y lo demás con sus medidas; cada renglón
// saca su precio con los costos del cotizador y todo se guarda como una sola cotización.
import { createContact, listContacts } from './contacts'
import { addDays, dayKey } from './dates'
import { db } from './db'
import { calcQuote, DELIVERY_NOTE, quoterSettings } from './quoter'
import { deliveryNow } from './deliveryNow'
import { createQuote, DEFAULT_VALIDITY_DAYS, updateQuote, type QuoteItemInput } from './quotes'
import { drumDoor } from './shopCalc3'
import type { Business, HouseLine, Quote } from './types'

const line = (type: string, name: string, place: string, ancho: number, alto: number, on = true): HouseLine => ({ id: crypto.randomUUID(), on, type, name, place, ancho, alto, qty: 1, note: '', tv: 3 })

/** Lo que normalmente lleva una casa; se apaga lo que no se va a poner y se corrigen las medidas. */
export function houseTemplate(): HouseLine[] {
  return [
    line('puerta', 'Puerta principal', 'Entrada', 1, 2.1),
    line('puerta', 'Puerta', 'Recámara principal', 0.9, 2.1), line('puerta', 'Puerta', 'Recámara 2', 0.9, 2.1), line('puerta', 'Puerta', 'Recámara 3', 0.9, 2.1, false),
    line('puerta', 'Puerta', 'Baño 1', 0.8, 2.1), line('puerta', 'Puerta', 'Baño 2', 0.8, 2.1, false),
    line('cocina_inf', 'Cocina: muebles bajos', 'Cocina', 3, 0.9), line('cocina_sup', 'Cocina: alacenas', 'Cocina', 3, 0.7),
    line('closet', 'Closet', 'Recámara principal', 2.4, 2.4), line('closet', 'Closet', 'Recámara 2', 1.8, 2.4), line('closet', 'Closet', 'Recámara 3', 1.8, 2.4, false),
    line('otro', 'Mueble de baño', 'Baño 1', 0.8, 0.85), line('otro', 'Mueble de baño', 'Baño 2', 0.8, 0.85, false),
    line('tv', 'Mueble de TV', 'Sala', 2, 0.5, false), line('barra', 'Barra desayunador', 'Cocina', 1.5, 1.05, false),
  ]
}

export const newHouseLine = (type: string, name: string): HouseLine => line(type, name, '', type === 'puerta' ? 0.9 : 1, type === 'puerta' ? 2.1 : 0)

/** Cuánto se cobra del renglón: metros lineales = ancho × cantidad; piezas = cantidad; m² = ancho × alto × cantidad. */
export function lineQty(business: Business, l: HouseLine): { q: number; unit: string } {
  const t = quoterSettings(business).types[l.type]
  const n = Math.max(0, l.qty || 0)
  if (!t || l.type === 'otro') return { q: n, unit: n === 1 ? 'pieza' : 'piezas' }
  if (/metro/i.test(t.u)) {
    // En L o en U la esquina se cuenta en los dos muros: se quita una vez por esquina (el fondo del mueble).
    // En lo nuevo, los mismos 60 cm para bajos y alacenas: así la cocina vale lo mismo que dibujada en 3D.
    const corner = (l.corners ?? 0) * (l.type === 'cocina_sup' && !l.tv ? 0.35 : 0.6)
    return { q: Math.max(0, Math.round((l.ancho - corner) * n * 100) / 100), unit: 'm lineales' }
  }
  if (/m²|m2/i.test(t.u)) return { q: Math.round(l.ancho * l.alto * n * 100) / 100, unit: 'm²' }
  return { q: n, unit: n === 1 ? 'pieza' : 'piezas' }
}

const lugar = (l: HouseLine) => l.place.trim().toLowerCase()
/** Las alacenas van con unos muebles bajos si en su mismo lugar hay un renglón prendido de ellos (sin lugar escrito, cuenta cualquiera). */
export const vaConBajos = (l: HouseLine, todos: HouseLine[]) => l.type === 'cocina_sup' && todos.some((x) => x.on && x.type === 'cocina_inf' && (!lugar(l) || !lugar(x) || lugar(l) === lugar(x)))

/** El renglón en el Cotizador. Una alacena sola vale su despiece, así que varias iguales se cotizan una por una. */
function calcular(business: Business, l: HouseLine, todos: HouseLine[], q: number): { priceCents: number; hours: number; materialCents: number } {
  const { cfg, types, mats, over } = quoterSettings(business), junta = vaConBajos(l, todos)
  const n = l.type === 'cocina_sup' && l.tv === 3 && !junta ? Math.max(1, l.qty || 1) : 1
  const r = calcQuote(cfg, types, { type: l.type, q: q / n, km: 0, suave: true, pint: false, cub: !!types[l.type].cub, xmat: 0, xhrs: 0, ...(l.tv && { tv: l.tv }), ...(junta && { conBajos: true }) }, mats, over)
  return { priceCents: Math.round(r.priceCents * n), hours: r.hours * n, materialCents: Math.round(r.materialCents * n) }
}

/** Precio del renglón sin IVA (centavos). `auto`: lo calculó el cotizador. `todos`: los demás renglones de la casa. */
export function linePrice(business: Business, l: HouseLine, todos: HouseLine[] = [l]): { cents: number; auto: boolean } {
  const n = Math.max(0, l.qty || 0)
  if (l.manualCents !== undefined) return { cents: Math.round(l.manualCents * n), auto: false }
  const { types } = quoterSettings(business)
  if (!types[l.type] || l.type === 'otro') return { cents: 0, auto: false }
  const { q } = lineQty(business, l)
  if (!(q > 0)) return { cents: 0, auto: true }
  try {
    return { cents: calcular(business, l, todos, q).priceCents, auto: true }
  } catch { return { cents: 0, auto: true } }
}

/** Horas de trabajo de un renglón con precio calculado (0 si el precio se puso a mano o no tiene medida). */
function lineHours(business: Business, l: HouseLine, todos: HouseLine[] = [l]): number {
  const { types } = quoterSettings(business)
  const { q } = lineQty(business, l)
  if (l.manualCents !== undefined || !types[l.type] || l.type === 'otro' || !(q > 0)) return 0
  try { return calcular(business, l, todos, q).hours } catch { return 0 }
}

/** Para una puerta: la medida de corte de la hoja y de su marco (con los claros de siempre). */
export function doorCut(l: HouseLine, muro = 150): string {
  const d = drumDoor({ mide: 'vano', ancho: l.ancho * 1000, alto: l.alto * 1000, grosorMarco: 30, muro, claroAncho: 15, claroAlto: 15, claroMuro: 10, bastidor: 45 })
  return d ? `Puerta ${d.puerta.w} × ${d.puerta.h} mm · cabecera ${d.cabecera.largo} mm · marcos ${d.marcos.largo} mm` : ''
}

/** Horas y material del renglón según el cotizador (para planear y para varias casas). */
export function lineCost(business: Business, l: HouseLine, todos: HouseLine[] = [l]): { hours: number; materialCents: number } {
  const { types } = quoterSettings(business)
  const { q } = lineQty(business, l)
  if (!types[l.type] || l.type === 'otro' || !(q > 0)) return { hours: l.type === 'otro' ? 6 * Math.max(1, l.qty || 1) : 0, materialCents: 0 }
  try {
    const r = calcular(business, l, todos, q)
    return { hours: r.hours, materialCents: r.materialCents }
  } catch { return { hours: 0, materialCents: 0 } }
}

export const houseTotal = (business: Business, lines: HouseLine[]) => lines.filter((l) => l.on).reduce((s, l) => s + linePrice(business, l, lines).cents, 0)

const m = (x: number) => (Math.round(x * 100) / 100).toString()
export const lineTitle = (l: HouseLine) => [l.name.trim() || 'Mueble', l.place.trim(), l.ancho > 0 ? `${m(l.ancho)}${l.alto > 0 ? ` × ${m(l.alto)}` : ''} m` : ''].filter(Boolean).join(' · ')

/** Lista para WhatsApp o para copiar (lo que se pone y lo que quedó fuera). */
export function houseText(business: Business, customer: string, lines: HouseLine[], fmt: (c: number) => string): string {
  const on = lines.filter((l) => l.on)
  return [`*Casa${customer ? ` de ${customer}` : ''}*`, ...on.map((l) => `• ${l.qty > 1 ? `${l.qty} × ` : ''}${lineTitle(l)}: ${fmt(linePrice(business, l, lines).cents)}${l.note.trim() ? ` (${l.note.trim()})` : ''}`), `Total: ${fmt(houseTotal(business, lines))} (sin IVA)`].join('\n')
}

export type HouseSave = { customer: string; phone: string; lines: HouseLine[]; iva: boolean; ivaRate: number; km: number; quoteId?: string; m2?: number; casas?: number; descPct?: number }

export async function saveHouseQuote(business: Business, x: HouseSave): Promise<Quote> {
  const name = x.customer.trim()
  if (!name) throw new Error('Escribe el nombre del cliente')
  const on = x.lines.filter((l) => l.on)
  if (!on.length) throw new Error('Prende al menos un renglón')
  const zero = on.find((l) => linePrice(business, l, on).cents <= 0)
  if (zero) throw new Error(`«${lineTitle(zero)}» no tiene precio: ponle medida o precio`)
  const { cfg } = quoterSettings(business)
  const existing = (await listContacts(business.id, 'customer')).find((c) => c.name.localeCompare(name, 'es', { sensitivity: 'base' }) === 0)
  const contact = existing ?? (await createContact(business.id, 'customer', { name, ...(x.phone.trim().replace(/\D/g, '').length >= 7 && { phone: x.phone.trim() }) }))
  const items: QuoteItemInput[] = on.map((l) => {
    const n = Math.max(1, l.qty || 1)
    return { name: `${lineTitle(l)}${l.note.trim() ? ` · ${l.note.trim()}` : ''}`, quantity: n, unitPriceCents: Math.round(linePrice(business, l, on).cents / n) }
  })
  const casas = Math.max(1, Math.round(x.casas ?? 1))
  if (casas > 1) for (const i of items) i.quantity = i.quantity * casas
  const desc = Math.max(0, Math.min(50, x.descPct ?? 0))
  // Descuento por volumen: va en cada renglón para que el total y el anticipo salgan bien.
  if (casas > 1 && desc > 0) for (const i of items) i.discount = { type: 'percent', value: desc }
  if (x.km > 0) items.push({ name: `Traslado e instalación (${x.km} km)`, quantity: 1, unitPriceCents: Math.round(x.km * 2 * cfg.km * 100) })
  const sub = items.reduce((s, i) => s + Math.round(Math.round(i.quantity * i.unitPriceCents) * (1 - (i.discount?.type === 'percent' ? i.discount.value / 100 : 0))), 0)
  const taxRate = x.iva ? x.ivaRate : 0
  const total = Math.round(sub * (1 + taxRate / 100))
  // La entrega sale de la carga del taller: las horas de cada renglón con precio calculado (lo puesto a mano no las trae).
  const win = await deliveryNow(business, on.reduce((s, l) => s + lineHours(business, l, on), 0) * casas, x.quoteId)
  const input = { title: casas > 1 ? `${casas} casas iguales (${on.length} trabajos cada una)` : `Casa completa (${on.length} ${on.length === 1 ? 'trabajo' : 'trabajos'})`, contactId: contact.id, validUntil: addDays(dayKey(Date.now(), business.timezone), DEFAULT_VALIDITY_DAYS), taxRate, advanceCents: Math.round((total * cfg.anticipo) / 100), notes: `${DELIVERY_NOTE} ${win.text}`, items }
  const q = x.quoteId ? await updateQuote(x.quoteId, input) : await createQuote(business.id, input)
  const houseInfo = { ...(x.m2 && x.m2 > 0 && { m2: x.m2 }), ...(casas > 1 && { casas }), ...(desc > 0 && casas > 1 && { descPct: desc }) }
  await db.quote.update(q.id, { house: x.lines, houseInfo, updatedAt: new Date().toISOString() })
  return { ...q, house: x.lines, houseInfo }
}
