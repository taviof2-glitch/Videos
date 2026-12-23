// Más para «Cotizar una casa»: plantillas, cuartos, varias casas, precio por m², plan de instalación y etiquetas.
import { addDays } from './dates'
import { db } from './db'
import { casaSubtotal, houseTemplate, lineCost, linePrice, vaAparte } from './house'
import { quoterSettings } from './quoter'
import type { Business, HouseLine, HouseTemplate, Quote } from './types'

const mk = (type: string, name: string, place: string, ancho: number, alto: number): HouseLine => ({ id: crypto.randomUUID(), on: true, type, name, place, ancho, alto, qty: 1, note: '' })

/** Plantillas de fábrica (además de las que guarde el dueño). */
export const BUILTIN_TEMPLATES: { id: string; name: string; make: () => HouseLine[] }[] = [
  { id: 'tipica', name: 'Casa típica (3 recámaras)', make: houseTemplate },
  { id: 'social', name: 'Casa de interés social (2 recámaras)', make: () => [
    mk('puerta', 'Puerta principal', 'Entrada', 0.9, 2.1), mk('puerta', 'Puerta', 'Recámara 1', 0.8, 2.1), mk('puerta', 'Puerta', 'Recámara 2', 0.8, 2.1), mk('puerta', 'Puerta', 'Baño', 0.7, 2.1),
    mk('cocina_inf', 'Cocina: muebles bajos', 'Cocina', 1.8, 0.9), mk('cocina_sup', 'Cocina: alacenas', 'Cocina', 1.8, 0.7),
    mk('closet', 'Closet', 'Recámara 1', 1.5, 2.4), mk('closet', 'Closet', 'Recámara 2', 1.2, 2.4), mk('otro', 'Mueble de baño', 'Baño', 0.6, 0.85),
  ] },
  { id: 'depa', name: 'Departamento', make: () => [
    mk('puerta', 'Puerta', 'Recámara 1', 0.8, 2.1), mk('puerta', 'Puerta', 'Recámara 2', 0.8, 2.1), mk('puerta', 'Puerta', 'Baño', 0.7, 2.1),
    mk('cocina_inf', 'Cocina: muebles bajos', 'Cocina', 2.4, 0.9), mk('cocina_sup', 'Cocina: alacenas', 'Cocina', 2.4, 0.7), mk('barra', 'Barra desayunador', 'Cocina', 1.2, 1.05),
    mk('closet', 'Closet', 'Recámara 1', 1.8, 2.4), mk('closet', 'Closet', 'Recámara 2', 1.2, 2.4), mk('tv', 'Mueble de TV', 'Sala', 1.8, 0.5), mk('otro', 'Mueble de baño', 'Baño', 0.7, 0.85),
  ] },
  { id: 'grande', name: 'Casa grande (4 recámaras)', make: () => [
    mk('puerta', 'Puerta principal', 'Entrada', 1.2, 2.4), ...['Recámara principal', 'Recámara 2', 'Recámara 3', 'Recámara 4', 'Baño 1', 'Baño 2', 'Baño 3', 'Estudio'].map((p) => mk('puerta', 'Puerta', p, p.startsWith('Baño') ? 0.8 : 0.9, 2.1)),
    { ...mk('cocina_inf', 'Cocina: muebles bajos', 'Cocina', 6, 0.9), corners: 1 }, { ...mk('cocina_sup', 'Cocina: alacenas', 'Cocina', 5, 0.7), corners: 1 }, mk('barra', 'Isla', 'Cocina', 2, 0.9),
    mk('closet', 'Vestidor', 'Recámara principal', 3.5, 2.4), mk('closet', 'Closet', 'Recámara 2', 2.4, 2.4), mk('closet', 'Closet', 'Recámara 3', 2, 2.4), mk('closet', 'Closet', 'Recámara 4', 2, 2.4),
    mk('otro', 'Mueble de baño', 'Baño 1', 1.2, 0.85), mk('otro', 'Mueble de baño', 'Baño 2', 0.8, 0.85), mk('otro', 'Mueble de baño', 'Baño 3', 0.6, 0.85),
    mk('tv', 'Mueble de TV', 'Sala', 2.4, 0.5), mk('tv', 'Librero', 'Estudio', 2, 2.4), mk('otro', 'Cuarto de lavado', 'Lavado', 1.8, 0.9),
  ] },
]

export const listHouseTemplates = (b: Pick<Business, 'houseTemplates'>): HouseTemplate[] => b.houseTemplates ?? []

/** Copia los renglones con ids nuevos (para que dos casas no compartan renglones). */
export const freshLines = (lines: HouseLine[]) => lines.map((l) => ({ ...l, id: crypto.randomUUID() }))

export async function saveHouseTemplate(businessId: string, name: string, lines: HouseLine[]): Promise<void> {
  const n = name.trim()
  if (!n) throw new Error('Ponle nombre a la plantilla')
  if (!lines.length) throw new Error('La lista está vacía')
  // Se guarda sin notas ni precios a mano: es la forma de la casa, no la cotización de un cliente.
  const clean = lines.map(({ note: _n, manualCents: _m, cobrado: _c, suelto: _s, ...l }) => ({ ...l, note: '' }))
  await db.transaction('rw', db.business, async () => {
    const b = await db.business.get(businessId)
    if (!b) throw new Error('Negocio no encontrado')
    const list = listHouseTemplates(b).filter((t) => t.name.toLowerCase() !== n.toLowerCase())
    await db.business.update(businessId, { houseTemplates: [...list, { id: crypto.randomUUID(), name: n, lines: clean }], updatedAt: new Date().toISOString() })
  })
}

export async function removeHouseTemplate(businessId: string, id: string): Promise<void> {
  await db.transaction('rw', db.business, async () => {
    const b = await db.business.get(businessId)
    if (!b) return
    await db.business.update(businessId, { houseTemplates: listHouseTemplates(b).filter((t) => t.id !== id), updatedAt: new Date().toISOString() })
  })
}

/** Renglones agrupados por cuarto, en el orden en que aparecen. */
export function byRoom(business: Business, lines: HouseLine[]): { room: string; lines: HouseLine[]; cents: number }[] {
  const out: { room: string; lines: HouseLine[]; cents: number }[] = []
  for (const l of lines) {
    const room = l.place.trim() || 'Sin cuarto'
    let g = out.find((x) => x.room.toLowerCase() === room.toLowerCase())
    if (!g) out.push((g = { room, lines: [], cents: 0 }))
    g.lines.push(l)
    if (l.on) g.cents += linePrice(business, l, lines).cents
  }
  return out
}

/** Duplicar un renglón (queda abajo del original). */
export function duplicateLine(lines: HouseLine[], id: string): HouseLine[] {
  const i = lines.findIndex((l) => l.id === id)
  if (i < 0) return lines
  return [...lines.slice(0, i + 1), { ...lines[i], id: crypto.randomUUID() }, ...lines.slice(i + 1)]
}

/** Mover un renglón arriba (-1) o abajo (+1). */
export function moveLine(lines: HouseLine[], id: string, dir: -1 | 1): HouseLine[] {
  const i = lines.findIndex((l) => l.id === id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= lines.length) return lines
  const next = [...lines]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

// ── Varias casas iguales ────────────────────────────────────────────────────────────────────────────────────────────
/** Descuento sugerido por volumen. */
export const volumeDiscount = (casas: number) => (casas >= 20 ? 12 : casas >= 10 ? 10 : casas >= 5 ? 7 : casas >= 3 ? 5 : 0)

/** `oneCents`: una casa sin descuento. `aparteCents`: lo que va una sola vez entre todas (ya incluido en `totalCents`). */
export function multiHouse(business: Business, lines: HouseLine[], casas: number, descPct: number): { oneCents: number; aparteCents: number; totalCents: number; savedCents: number; materialCents: number; hours: number; weeks: number } {
  const n = Math.max(1, Math.round(casas)), desc = Math.max(0, descPct)
  const on = lines.filter((l) => l.on)
  const veces = (l: HouseLine) => (l.suelto ? 1 : n), aparte = (l: HouseLine) => vaAparte(l, n)
  const suma = (ls: HouseLine[]) => ls.reduce((s, l) => s + linePrice(business, l, on).cents * veces(l), 0)
  const total = casaSubtotal(business, on, n, desc)
  let hours = 0, material = 0
  for (const l of on) { const c = lineCost(business, l, on); hours += c.hours * veces(l); material += c.materialCents * veces(l) }
  const { cfg } = quoterSettings(business)
  const perWeek = Math.max(1, (cfg.hDia || 8) * 6)
  return { oneCents: Math.round(suma(on.filter((l) => !aparte(l))) / n), aparteCents: casaSubtotal(business, on, n, desc, aparte), totalCents: total, savedCents: suma(on) - total, materialCents: material, hours: Math.round(hours), weeks: Math.round((hours / perWeek) * 10) / 10 }
}

// ── Precio por m² de casa ───────────────────────────────────────────────────────────────────────────────────────────
/** Promedio de lo que se ha cotizado por m² de construcción (cotizaciones de casa con m² anotados). */
export function pricePerM2(quotes: Quote[]): { avgCents: number; n: number } {
  const xs = quotes.filter((q) => !q.deletedAt && q.house && (q.houseInfo?.m2 ?? 0) > 0).map((q) => q.subtotalCents / ((q.houseInfo!.m2 ?? 1) * Math.max(1, q.houseInfo?.casas ?? 1)))
  return { avgCents: xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : 0, n: xs.length }
}

// ── Orden de instalación ────────────────────────────────────────────────────────────────────────────────────────────
export type InstallDay = { date: string; rooms: string[]; lines: HouseLine[]; hours: number }

/** Reparte la instalación por cuartos en días de trabajo (sin domingos). La instalación es una parte de las horas del mueble. */
export function installPlan(business: Business, lines: HouseLine[], start: string, hoursPerDay: number, installPct: number): InstallDay[] {
  const days: InstallDay[] = []
  const work = (d: string) => { let x = d; while (new Date(`${x}T12:00:00Z`).getUTCDay() === 0) x = addDays(x, 1); return x }
  let date = work(start)
  let cur: InstallDay = { date, rooms: [], lines: [], hours: 0 }
  const cap = Math.max(1, hoursPerDay)
  for (const g of byRoom(business, lines.filter((l) => l.on))) {
    for (const l of g.lines) {
      const h = Math.max(0.5, Math.round(lineCost(business, l, lines).hours * (installPct / 100) * 10) / 10)
      if (cur.lines.length && cur.hours + h > cap) {
        days.push(cur)
        date = work(addDays(date, 1))
        cur = { date, rooms: [], lines: [], hours: 0 }
      }
      cur.lines.push(l)
      cur.hours = Math.round((cur.hours + h) * 10) / 10
      if (!cur.rooms.includes(g.room)) cur.rooms.push(g.room)
    }
  }
  if (cur.lines.length) days.push(cur)
  return days
}

// ── Etiquetas por cuarto ────────────────────────────────────────────────────────────────────────────────────────────
export type BoxLabel = { room: string; what: string; n: number; of: number; customer: string }
export function boxLabels(lines: HouseLine[], customer: string): BoxLabel[] {
  const out: BoxLabel[] = []
  for (const l of lines.filter((x) => x.on)) {
    const per = Math.max(1, Math.round(l.cajas ?? 1))
    const copies = Math.max(1, Math.round(l.qty || 1))
    for (let c = 0; c < copies; c++) for (let i = 1; i <= per; i++) out.push({ room: l.place.trim() || 'Sin cuarto', what: copies > 1 ? `${l.name} (${c + 1} de ${copies})` : l.name, n: i, of: per, customer })
  }
  return out
}
