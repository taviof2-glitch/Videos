// Herramientas del taller: qué hay, cuándo se compró, hasta cuándo tiene garantía y a quién se le prestó.
import { db } from './db'
import type { Business, ShopTool } from './types'

export const listTools = (b: Pick<Business, 'tools'>): ShopTool[] => b.tools ?? []

async function write(businessId: string, fn: (l: ShopTool[]) => ShopTool[]) {
  await db.transaction('rw', db.business, async () => {
    const b = await db.business.get(businessId)
    if (!b) throw new Error('Negocio no encontrado')
    await db.business.update(businessId, { tools: fn(listTools(b)), updatedAt: new Date().toISOString() })
  })
}

/** Agrega una herramienta o cambia sus datos (con `id`). El préstamo no se toca aquí: se anota y se quita con `lendTool`. */
export async function saveTool(businessId: string, t: Omit<ShopTool, 'id'> & { id?: string }): Promise<void> {
  const name = t.name.trim()
  if (!name) throw new Error('Escribe el nombre de la herramienta')
  const clean: ShopTool = { id: t.id ?? crypto.randomUUID(), name, ...(t.brand?.trim() && { brand: t.brand.trim() }), ...(t.bought && { bought: t.bought }), ...(t.priceCents && t.priceCents > 0 && { priceCents: Math.round(t.priceCents) }), ...(t.warrantyMonths && t.warrantyMonths > 0 && { warrantyMonths: Math.round(t.warrantyMonths) }), ...(t.lentTo?.trim() && { lentTo: t.lentTo.trim(), lentAt: t.lentAt }), ...(t.note?.trim() && { note: t.note.trim() }) }
  await write(businessId, (l) => {
    const old = l.find((x) => x.id === clean.id)
    if (!old) return [...l, clean]
    const { lentTo: _a, lentAt: _b, ...data } = clean
    return l.map((x) => (x.id === clean.id ? { ...data, ...(old.lentTo && { lentTo: old.lentTo, lentAt: old.lentAt }) } : x))
  })
}

export const removeTool = (businessId: string, id: string) => write(businessId, (l) => l.filter((x) => x.id !== id))

/** Prestarla (con nombre) o marcar que ya regresó (sin nombre). */
export const lendTool = (businessId: string, id: string, to: string, today: string) =>
  write(businessId, (l) => l.map((x) => { if (x.id !== id) return x; const { lentTo: _a, lentAt: _b, ...rest } = x; return to.trim() ? { ...rest, lentTo: to.trim(), lentAt: today } : rest }))

/** Último día de garantía: el mismo día del mes, tantos meses después. */
export function warrantyEnd(t: ShopTool): string | undefined {
  if (!t.bought || !t.warrantyMonths) return undefined
  const d = new Date(`${t.bought}T12:00:00Z`)
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + t.warrantyMonths)
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()))
  return d.toISOString().slice(0, 10)
}
export const toolsValue = (l: ShopTool[]) => l.reduce((s, t) => s + (t.priceCents ?? 0), 0)
