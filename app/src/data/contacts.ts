import { contactBalance } from './debts'
import { db } from './db'
import type { Contact, ContactType } from './types'

export type ContactInput = {
  name: string
  phone?: string
  documentId?: string
  notes?: string
  address?: string
  referredBy?: string
  birthday?: string
}

/** Un teléfono, si se escribe, debe tener al menos 7 dígitos (acepta espacios, guiones, paréntesis y +). */
export function checkPhone(phone: string) {
  if (!phone) return
  if (!/^[\d\s()+-]+$/.test(phone) || phone.replace(/\D/g, '').length < 7) throw new Error('El teléfono no es válido')
}

function clean(input: ContactInput) {
  const name = input.name.trim()
  if (!name) throw new Error('El nombre es obligatorio')
  const phone = (input.phone ?? '').trim()
  checkPhone(phone)
  const address = (input.address ?? '').trim()
  const referredBy = (input.referredBy ?? '').trim()
  const birthday = /^\d{2}-\d{2}$/.test(input.birthday ?? '') ? input.birthday : undefined
  return { name, phone, documentId: (input.documentId ?? '').trim(), notes: (input.notes ?? '').trim(), ...(address && { address }), ...(referredBy && { referredBy }), ...(birthday && { birthday }) }
}

export async function createContact(businessId: string, type: ContactType, input: ContactInput): Promise<Contact> {
  const now = new Date().toISOString()
  const contact: Contact = { id: crypto.randomUUID(), businessId, type, ...clean(input), createdAt: now, updatedAt: now }
  await db.contact.add(contact)
  return contact
}

export async function updateContact(id: string, input: ContactInput): Promise<Contact> {
  return db.transaction('rw', db.contact, async () => {
    const current = await db.contact.get(id)
    if (!current || current.deletedAt) throw new Error('El contacto no existe')
    const { address: _old, referredBy: _r, birthday: _b, ...rest } = current
    const next: Contact = { ...rest, ...clean(input), updatedAt: new Date().toISOString() }
    await db.contact.put(next)
    return next
  })
}

/** Borrado lógico: ventas, deudas y cotizaciones que lo referencian conservan su historial. */
export async function deleteContact(id: string): Promise<void> {
  const reason = await deleteBlock(id)
  if (reason) throw new Error(reason)
  const now = new Date().toISOString()
  await db.contact.update(id, { deletedAt: now, updatedAt: now })
}

export async function getContact(id: string): Promise<Contact | undefined> {
  const c = await db.contact.get(id)
  return c && !c.deletedAt ? c : undefined
}

function normalize(s: string) {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

const last10 = (phone: string) => phone.replace(/\D/g, '').slice(-10)

/** Contactos vivos por nombre. La búsqueda ignora acentos y mayúsculas, y también busca por teléfono (solo dígitos). */
export async function listContacts(businessId: string, type: ContactType, search = ''): Promise<Contact[]> {
  const q = normalize(search.trim())
  const digits = search.replace(/\D/g, '')
  const rows = await db.contact
    .where({ businessId, type })
    .filter(
      (c) =>
        !c.deletedAt &&
        (!q || normalize(c.name).includes(q) || (digits.length >= 3 && c.phone.replace(/\D/g, '').includes(digits))),
    )
    .toArray()
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

/** El contacto vivo con ese teléfono (compara los últimos 10 dígitos), para no crear dos veces al mismo cliente. */
export async function findContactByPhone(businessId: string, type: ContactType, phone: string): Promise<Contact | undefined> {
  const digits = phone.replace(/\D/g, '').slice(-10)
  if (digits.length < 10) return undefined
  return db.contact.where({ businessId, type }).filter((c) => !c.deletedAt && c.phone.replace(/\D/g, '').slice(-10) === digits).first()
}

/**
 * Un contacto vivo que parece ser el mismo: igual nombre (sin acentos, mayúsculas ni espacios de más) o el mismo
 * teléfono (últimos 10 dígitos). `exceptId` deja fuera al que se está editando.
 */
export async function findSimilarContact(businessId: string, type: ContactType, input: { name: string; phone?: string }, exceptId?: string): Promise<Contact | undefined> {
  const name = normalize(input.name.trim().replace(/\s+/g, ' '))
  const digits = last10(input.phone ?? '')
  if (!name && digits.length < 10) return undefined
  return db.contact
    .where({ businessId, type })
    .filter((c) => !c.deletedAt && c.id !== exceptId && ((!!name && normalize(c.name.trim().replace(/\s+/g, ' ')) === name) || (digits.length === 10 && last10(c.phone) === digits)))
    .first()
}

/** Tablas que toca `moveContactRows`: quien la llame debe traerlas en su transacción. */
export const CONTACT_STORES = () => [db.contact, db.txn, db.payment, db.quote, db.appointment, db.purchase]

/**
 * Pasa todo lo de un contacto a otro: ventas o gastos, compras, abonos, cotizaciones y citas.
 * Los abonos son un libro que solo crece: no se les cambia el dueño, se anulan y se anotan iguales a nombre del otro.
 */
export async function moveContactRows(fromId: string, intoId: string, now: string): Promise<void> {
  await db.txn.where('contactId').equals(fromId).modify({ contactId: intoId, updatedAt: now })
  await db.quote.where('contactId').equals(fromId).modify({ contactId: intoId, updatedAt: now })
  await db.appointment.filter((a) => a.contactId === fromId).modify({ contactId: intoId, updatedAt: now })
  await db.purchase.where('supplierId').equals(fromId).modify({ supplierId: intoId, updatedAt: now })
  const pays = await db.payment.where('contactId').equals(fromId).filter((p) => !p.deletedAt).toArray()
  const batches = new Map<string, string>()
  for (const p of pays) if (!batches.has(p.batchId)) batches.set(p.batchId, crypto.randomUUID())
  await db.payment.where('contactId').equals(fromId).filter((p) => !p.deletedAt).modify({ deletedAt: now, updatedAt: now })
  await db.payment.bulkAdd(pays.map((p) => ({ ...p, id: crypto.randomUUID(), contactId: intoId, batchId: batches.get(p.batchId)!, updatedAt: now })))
}

/**
 * Junta un contacto repetido con otro: sus ventas o gastos, compras, abonos, cotizaciones y citas pasan a `intoId` y el
 * repetido se borra. Lo que le faltaba al que se queda (teléfono, dirección, notas…) se toma del repetido.
 */
export async function mergeContacts(fromId: string, intoId: string): Promise<Contact> {
  if (fromId === intoId) throw new Error('Elige a otro contacto para juntarlo')
  return db.transaction('rw', CONTACT_STORES(), async () => {
    const from = await db.contact.get(fromId)
    const into = await db.contact.get(intoId)
    if (!from || from.deletedAt || !into || into.deletedAt) throw new Error('El contacto no existe')
    if (from.type !== into.type || from.businessId !== into.businessId) throw new Error('Solo se juntan dos clientes o dos proveedores')
    const now = new Date().toISOString()
    await moveContactRows(fromId, intoId, now)
    const notes = [into.notes, from.notes].filter(Boolean).join('\n')
    const next: Contact = {
      ...into, phone: into.phone || from.phone, documentId: into.documentId || from.documentId, notes,
      ...(!into.address && from.address && { address: from.address }), ...(!into.referredBy && from.referredBy && { referredBy: from.referredBy }), ...(!into.birthday && from.birthday && { birthday: from.birthday }), ...(!into.fiscal && from.fiscal && { fiscal: from.fiscal }),
      updatedAt: now,
    }
    await db.contact.put(next)
    await db.contact.update(fromId, { deletedAt: now, updatedAt: now })
    return next
  })
}

/** Por qué no se puede borrar un contacto; undefined = sí se puede. */
export async function deleteBlock(id: string): Promise<string | undefined> {
  if ((await contactBalance(id)) > 0) return 'No se puede borrar: tiene un saldo pendiente'
  // Una cotización aceptada que aún no es venta también es dinero por cobrar: su anticipo se anota a nombre del cliente.
  const owing = await db.quote.where('contactId').equals(id).filter((q) => !q.deletedAt && q.status === 'accepted' && !q.job?.paid && q.job?.stage !== 'liquidado').count()
  return owing > 0 ? 'No se puede borrar: tiene una cotización aceptada o una obra sin cobrar' : undefined
}
