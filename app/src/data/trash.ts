// Papelera: lo borrado en los últimos 30 días se puede recuperar.
// En la nube «el borrado gana» (una fila borrada no revive), así que recuperar = crear una copia nueva con los mismos datos.
import { db } from './db'
import { isLinked } from './folio'
import type { Appointment, Contact, Product, Quote } from './types'

export const TRASH_DAYS = 30
export type TrashKind = 'quote' | 'contact' | 'product' | 'appointment' | 'doc'
export type TrashItem = { kind: TrashKind; id: string; title: string; detail: string; deletedAt: string }

const DOC_NAME: Record<string, string> = { room: 'Plano', design: 'Diseño 3D', housePlan: 'Plano de casa', cutProject: 'Despiece' }
const KIND_NAME: Record<TrashKind, string> = { quote: 'Cotización', contact: 'Contacto', product: 'Producto', appointment: 'Cita', doc: 'Guardado' }
export const trashKindName = (k: TrashKind) => KIND_NAME[k]

type Restored = { restoredFrom?: string }

/** Lo borrado hace poco, lo más reciente primero. Lo que ya se recuperó no vuelve a salir. */
export async function listTrash(businessId: string, now = Date.now()): Promise<TrashItem[]> {
  const since = new Date(now - TRASH_DAYS * 86_400_000).toISOString()
  const recent = <T extends { deletedAt?: string }>(rows: T[]) => rows.filter((r) => r.deletedAt && r.deletedAt >= since)
  const [quotes, contacts, products, appts, docs] = await Promise.all([
    db.quote.where('[businessId+number]').between([businessId, 0], [businessId, Number.MAX_SAFE_INTEGER]).toArray(),
    db.contact.where('[businessId+type]').between([businessId, ''], [businessId, '￿']).toArray(),
    db.product.where('[businessId+name]').between([businessId, ''], [businessId, '￿']).toArray(),
    db.appointment.where({ businessId }).toArray(),
    db.doc.where({ businessId }).toArray(),
  ])
  const done = new Set<string>()
  for (const r of [...quotes, ...contacts, ...products, ...appts, ...docs] as Restored[]) if (r.restoredFrom) done.add(r.restoredFrom)
  const names = new Map(contacts.map((c) => [c.id, c.name]))
  const out: TrashItem[] = [
    ...recent(quotes).map((q): TrashItem => ({ kind: 'quote', id: q.id, title: `Cotización #${q.number}${q.title ? ` · ${q.title}` : ''}`, detail: names.get(q.contactId) ?? '', deletedAt: q.deletedAt! })),
    ...recent(contacts).map((c): TrashItem => ({ kind: 'contact', id: c.id, title: c.name, detail: c.type === 'supplier' ? 'Proveedor' : 'Cliente', deletedAt: c.deletedAt! })),
    ...recent(products).map((p): TrashItem => ({ kind: 'product', id: p.id, title: p.name, detail: 'Producto del inventario', deletedAt: p.deletedAt! })),
    ...recent(appts).map((a): TrashItem => ({ kind: 'appointment', id: a.id, title: a.title || names.get(a.contactId ?? '') || 'Cita', detail: `Cita del ${a.date}${a.time ? ` a las ${a.time}` : ''}`, deletedAt: a.deletedAt! })),
    ...recent(docs).filter((d) => d.kind in DOC_NAME).map((d): TrashItem => ({ kind: 'doc', id: d.id, title: (d.data as { name?: string } | null)?.name || DOC_NAME[d.kind], detail: DOC_NAME[d.kind], deletedAt: d.deletedAt! })),
  ]
  return out.filter((x) => !done.has(x.id)).sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
}

/** Recupera una cosa borrada como copia nueva. Regresa un aviso para el dueño cuando algo no vuelve igual. */
export async function restoreTrash(businessId: string, kind: TrashKind, id: string): Promise<string> {
  const now = new Date().toISOString()
  const newId = crypto.randomUUID()
  const fresh = <T extends { id: string; deletedAt?: string; updatedAt: string }>(row: T): T => {
    const copy = { ...row, id: newId, updatedAt: now, restoredFrom: row.id }
    delete copy.deletedAt
    return copy
  }
  if (kind === 'quote') {
    const pending = await isLinked(businessId)
    return db.transaction('rw', db.quote, db.quoteItem, async () => {
      const q = await db.quote.get(id)
      if (!q?.deletedAt || q.businessId !== businessId) throw new Error('Esa cotización ya no está en la papelera')
      const last = await db.quote.where('[businessId+number]').between([businessId, 0], [businessId, Number.MAX_SAFE_INTEGER]).last()
      const copy: Quote = { ...fresh(q), number: (last?.number ?? 0) + 1, ...(pending && { numberPending: true }) }
      await db.quote.put(copy)
      const items = await db.quoteItem.where({ quoteId: id }).toArray()
      await db.quoteItem.bulkPut(items.map((it) => ({ ...it, id: crypto.randomUUID(), quoteId: newId })))
      return `Volvió como cotización #${copy.number}. Los enlaces que ya habías mandado de la anterior dejan de servir.`
    })
  }
  if (kind === 'contact') {
    const c = await db.contact.get(id)
    if (!c?.deletedAt || c.businessId !== businessId) throw new Error('Ese contacto ya no está en la papelera')
    await db.contact.put(fresh<Contact>(c))
    return 'Contacto recuperado. Sus ventas y cotizaciones anteriores siguen guardadas, pero ligadas al registro viejo.'
  }
  if (kind === 'product') {
    const p = await db.product.get(id)
    if (!p?.deletedAt || p.businessId !== businessId) throw new Error('Ese producto ya no está en la papelera')
    await db.product.put({ ...fresh<Product>(p), stock: 0 })
    return 'Producto recuperado con existencia en 0: anota cuántos tienes.'
  }
  if (kind === 'appointment') {
    const a = await db.appointment.get(id)
    if (!a?.deletedAt || a.businessId !== businessId) throw new Error('Esa cita ya no está en la papelera')
    await db.appointment.put(fresh<Appointment>(a))
    return 'Cita recuperada.'
  }
  const d = await db.doc.get(id)
  if (!d?.deletedAt || d.businessId !== businessId) throw new Error('Eso ya no está en la papelera')
  const data = d.data && typeof d.data === 'object' ? { ...(d.data as object), id: newId } : d.data
  await db.doc.put({ ...fresh(d), data })
  return 'Recuperado.'
}
