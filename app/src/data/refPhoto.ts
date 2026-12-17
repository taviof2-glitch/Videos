import { db } from './db'
import { listProducts } from './products'
import { listQuotes } from './quotes'
import { listTransactions } from './transactions'

/** La foto que da idea de qué mueble es: la de referencia que mandó el cliente o, si no hay, la del producto. */
export type Ref = { src?: string; blob?: Blob; own?: boolean }

const MAX_REF_CHARS = 200_000

/** Pone o quita la foto de referencia de una cotización o venta (data URI de JPEG ya reducido). */
export async function setRefPhoto(id: string, dataUri?: string): Promise<void> {
  if (dataUri !== undefined) {
    if (!/^data:image\/jpeg;base64,/.test(dataUri)) throw new Error('La foto no es válida')
    if (dataUri.length > MAX_REF_CHARS) throw new Error('La foto pesa demasiado')
  }
  const updatedAt = new Date().toISOString()
  const q = await db.quote.get(id)
  if (q && !q.deletedAt) {
    const { refPhoto: _r, ...rest } = q
    return void (await db.quote.put({ ...rest, ...(dataUri && { refPhoto: dataUri }), updatedAt }))
  }
  const t = await db.txn.get(id)
  if (t && !t.deletedAt && t.type === 'sale') {
    const { refPhoto: _r, ...rest } = t
    return void (await db.txn.put({ ...rest, ...(dataUri && { refPhoto: dataUri }), updatedAt }))
  }
  throw new Error('No se encontró la cotización ni la venta')
}

/**
 * Elige la foto de cada documento: primero la de referencia; si no, la del primer producto que lleve.
 * Una cotización y la venta que salió de ella comparten la foto.
 */
export function pickRefs(
  docs: { id: string; refPhoto?: string; linkedId?: string }[],
  items: { docId: string; productId?: string; position?: number }[],
  photos: Map<string, Blob>,
): Map<string, Ref> {
  const out = new Map<string, Ref>()
  for (const d of docs) if (d.refPhoto) out.set(d.id, { src: d.refPhoto, own: true })
  for (const i of [...items].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))) {
    if (out.has(i.docId) || !i.productId) continue
    const blob = photos.get(i.productId)
    if (blob) out.set(i.docId, { blob })
  }
  for (const d of docs) {
    if (!d.linkedId) continue
    const a = out.get(d.id), b = out.get(d.linkedId)
    if (a && (!b || (a.own && !b.own))) out.set(d.linkedId, a)
    else if (b && (!a || (b.own && !a.own))) out.set(d.id, b)
  }
  return out
}

/** Foto de cada cotización y venta del negocio (las que no tienen ninguna no vienen). */
export async function loadRefs(businessId: string): Promise<Map<string, Ref>> {
  const [quotes, sales, products] = await Promise.all([listQuotes(businessId), listTransactions(businessId, { type: 'sale' }), listProducts(businessId)])
  const photos = new Map<string, Blob>()
  for (const p of products) if (p.photos?.[0]) photos.set(p.id, p.photos[0])
  const need = (d: { id: string; refPhoto?: string }) => !d.refPhoto
  const [qi, ti] = photos.size
    ? await Promise.all([
        db.quoteItem.where('quoteId').anyOf(quotes.filter(need).map((q) => q.id)).toArray(),
        db.txnItem.where('transactionId').anyOf(sales.filter(need).map((t) => t.id)).toArray(),
      ])
    : [[], []]
  return pickRefs(
    [...quotes.map((q) => ({ id: q.id, refPhoto: q.refPhoto, linkedId: q.transactionId })), ...sales.map((t) => ({ id: t.id, refPhoto: t.refPhoto }))],
    [...qi.map((i) => ({ docId: i.quoteId, productId: i.productId, position: i.position })), ...ti.map((i) => ({ docId: i.transactionId, productId: i.productId, position: i.position }))],
    photos,
  )
}
