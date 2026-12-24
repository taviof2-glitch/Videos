// Papelera: lo borrado en los últimos 30 días se puede recuperar.
// En la nube «el borrado gana» (una fila borrada no revive), así que recuperar = crear una copia nueva con los mismos datos.
import { formatTime } from './agenda'
import { CONTACT_STORES, moveContactRows } from './contacts'
import { addDays, dayKey, formatDayLong } from './dates'
import { db } from './db'
import { restoreDoc } from './docs'
import { isLinked } from './folio'
import { formatMoney } from './money'
import { AUTO_DELETE_DAYS, autoDeletable } from './quotes'
import { jobHome, restorable, restoreTransaction } from './transactions'
import type { Appointment, Contact, Product, Quote } from './types'

export const TRASH_DAYS = 30
export type TrashKind = 'quote' | 'contact' | 'product' | 'appointment' | 'doc' | 'txn'
export type TrashItem = { kind: TrashKind; id: string; title: string; detail: string; deletedAt: string }

const DOC_NAME: Record<string, string> = { room: 'Plano', design: 'Diseño 3D', housePlan: 'Plano de casa', cutProject: 'Despiece', note: 'Nota', compra: 'Por comprar' }
const KIND_NAME: Record<TrashKind, string> = { quote: 'Cotización', contact: 'Contacto', product: 'Producto', appointment: 'Cita', doc: 'Guardado', txn: 'Dinero' }
export const trashKindName = (k: TrashKind) => KIND_NAME[k]

type Restored = { restoredFrom?: string }

/** Lo borrado hace poco, lo más reciente primero. Lo que ya se recuperó no vuelve a salir. */
export async function listTrash(businessId: string, now = Date.now()): Promise<TrashItem[]> {
  const since = new Date(now - TRASH_DAYS * 86_400_000).toISOString()
  const recent = <T extends { deletedAt?: string }>(rows: T[]) => rows.filter((r) => r.deletedAt && r.deletedAt >= since)
  const [quotes, contacts, products, appts, docs, txns, business] = await Promise.all([
    db.quote.where('[businessId+number]').between([businessId, 0], [businessId, Number.MAX_SAFE_INTEGER]).toArray(),
    db.contact.where('[businessId+type]').between([businessId, ''], [businessId, '￿']).toArray(),
    db.product.where('[businessId+name]').between([businessId, ''], [businessId, '￿']).toArray(),
    db.appointment.where({ businessId }).toArray(),
    db.doc.where({ businessId }).toArray(),
    db.txn.where('[businessId+date]').between([businessId, ''], [businessId, '￿']).toArray(),
    db.business.get(businessId),
  ])
  const done = new Set<string>()
  for (const r of [...quotes, ...contacts, ...products, ...appts, ...docs, ...txns] as Restored[]) if (r.restoredFrom) done.add(r.restoredFrom)
  const names = new Map(contacts.map((c) => [c.id, c.name]))
  const out: TrashItem[] = [
    ...recent(quotes).map((q): TrashItem => ({ kind: 'quote', id: q.id, title: `Cotización #${q.number}${q.title ? ` · ${q.title}` : ''}`, detail: names.get(q.contactId) ?? '', deletedAt: q.deletedAt! })),
    ...recent(contacts).map((c): TrashItem => ({ kind: 'contact', id: c.id, title: c.name, detail: c.type === 'supplier' ? 'Proveedor' : 'Cliente', deletedAt: c.deletedAt! })),
    ...recent(products).map((p): TrashItem => ({ kind: 'product', id: p.id, title: p.name, detail: 'Producto del inventario', deletedAt: p.deletedAt! })),
    ...recent(appts).map((a): TrashItem => ({ kind: 'appointment', id: a.id, title: a.title || names.get(a.contactId ?? '') || 'Cita', detail: `Cita del ${formatDayLong(a.date)}${a.time ? `, ${formatTime(a.time)}` : ''}`, deletedAt: a.deletedAt! })),
    // Ventas y gastos; lo que nació en Compras, Pedidos o nómina se vuelve a anotar desde ahí.
    ...recent(txns).filter(restorable).map((t): TrashItem => ({ kind: 'txn', id: t.id, title: `${t.type === 'sale' ? 'Venta' : 'Gasto'} de ${formatMoney(t.amountCents, business?.currency ?? 'MXN')}${t.concept ? ` · ${t.concept}` : ''}`, detail: names.get(t.contactId ?? '') ?? '', deletedAt: t.deletedAt! })),
    // De la lista de compras, solo lo que se quitó sin comprar: lo ya comprado que se limpia no llena la Papelera.
    ...recent(docs).filter((d) => d.kind in DOC_NAME && !(d.kind === 'compra' && (d.data as { done?: string } | null)?.done)).map((d): TrashItem => ({ kind: 'doc', id: d.id, title: (d.data as { name?: string; text?: string } | null)?.name || (d.kind === 'compra' && (d.data as { text?: string } | null)?.text) || DOC_NAME[d.kind], detail: DOC_NAME[d.kind], deletedAt: d.deletedAt! })),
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
  // Otro toque, u otro teléfono, ya la regresó: otra copia sería otra cotización o el mismo cliente dos veces.
  const unaVez = (rows: object[], que: string) => { if ((rows as Restored[]).some((r) => r.restoredFrom === id)) throw new Error(`${que} ya se recuperó`) }
  if (kind === 'quote') {
    const pending = await isLinked(businessId)
    const timeZone = (await db.business.get(businessId))?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
    return db.transaction('rw', [db.quote, db.quoteItem, db.txn, db.appointment], async () => {
      const q = await db.quote.get(id)
      if (!q?.deletedAt || q.businessId !== businessId) throw new Error('Esa cotización ya no está en la papelera')
      unaVez(await db.quote.where('[businessId+number]').between([businessId, 0], [businessId, Number.MAX_SAFE_INTEGER]).toArray(), 'Esa cotización')
      const last = await db.quote.where('[businessId+number]').between([businessId, 0], [businessId, Number.MAX_SAFE_INTEGER]).last()
      const copy: Quote = { ...fresh(q), number: (last?.number ?? 0) + 1, ...(pending && { numberPending: true }) }
      // Los enlaces que se mandaron eran de la cotización borrada: la copia nace sin ellos.
      delete copy.shareToken
      if (copy.job?.trackToken) { copy.job = { ...copy.job }; delete copy.job.trackToken }
      // Si sigue sin concretarse, empieza otros 30 días desde hoy; con su fecha vieja la limpieza la borraría de nuevo.
      if (autoDeletable(copy)) copy.keepUntil = addDays(dayKey(now, timeZone), AUTO_DELETE_DAYS)
      await db.quote.put(copy)
      const items = await db.quoteItem.where({ quoteId: id }).toArray()
      await db.quoteItem.bulkPut(items.map((it) => ({ ...it, id: crypto.randomUUID(), quoteId: newId })))
      // Sus gastos y sus citas la siguen: si no, la obra volvería sin nada gastado y con ganancia de más.
      await db.txn.where('[businessId+type]').equals([businessId, 'expense']).filter((t) => t.jobId === id && !t.deletedAt).modify({ jobId: newId, updatedAt: now })
      await db.appointment.where({ businessId }).filter((a) => a.linkId === id && !a.deletedAt).modify({ linkId: newId, updatedAt: now })
      return `Volvió como cotización #${copy.number}. Los enlaces que ya habías mandado de la anterior dejan de servir.`
    })
  }
  if (kind === 'txn') {
    const t = await db.txn.get(id)
    if (!t?.deletedAt || t.businessId !== businessId) throw new Error('Ese movimiento ya no está en la papelera')
    const back = await restoreTransaction(id)
    return back.type === 'sale' ? 'Venta recuperada con su misma fecha. Si traía productos, el inventario se descontó otra vez.' : 'Gasto recuperado con su misma fecha.'
  }
  if (kind === 'contact') {
    return db.transaction('rw', CONTACT_STORES(), async () => {
      const c = await db.contact.get(id)
      if (!c?.deletedAt || c.businessId !== businessId) throw new Error('Ese contacto ya no está en la papelera')
      unaVez(await db.contact.where('[businessId+type]').between([businessId, ''], [businessId, '\uffff']).toArray(), 'Ese contacto')
      await db.contact.put(fresh<Contact>(c))
      // Lo suyo pasa al registro nuevo: si no, sus cotizaciones y deudas seguirían a nombre del borrado y no se podrían cobrar.
      await moveContactRows(id, newId, now)
      return 'Contacto recuperado, con sus ventas, cotizaciones, abonos y citas.'
    })
  }
  if (kind === 'product') {
    return db.transaction('rw', db.product, async () => {
      const p = await db.product.get(id)
      if (!p?.deletedAt || p.businessId !== businessId) throw new Error('Ese producto ya no está en la papelera')
      unaVez(await db.product.where('[businessId+name]').between([businessId, ''], [businessId, '\uffff']).toArray(), 'Ese producto')
      await db.product.put({ ...fresh<Product>(p), stock: 0 })
      return 'Producto recuperado con existencia en 0: anota cuántos tienes.'
    })
  }
  if (kind === 'appointment') {
    // Su obra pudo borrarse y recuperarse mientras tanto: la cita apunta a donde vive hoy.
    const link = (await db.appointment.get(id))?.linkId, home = link && (await jobHome(link))
    return db.transaction('rw', db.appointment, async () => {
      const a = await db.appointment.get(id)
      if (!a?.deletedAt || a.businessId !== businessId) throw new Error('Esa cita ya no está en la papelera')
      unaVez(await db.appointment.where({ businessId }).toArray(), 'Esa cita')
      await db.appointment.put({ ...fresh<Appointment>(a), ...(home && { linkId: home }) })
      return 'Cita recuperada.'
    })
  }
  await restoreDoc(businessId, id)
  return 'Recuperado.'
}
