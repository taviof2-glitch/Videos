import { db } from './db'
import { listProducts } from './products'
import { listQuotes } from './quotes'
import { listTransactions } from './transactions'

/** La foto que da idea de qué mueble es: la de referencia que mandó el cliente o, si no hay, la del producto. */
export type Ref = { src?: string; blob?: Blob; own?: boolean; more?: string[] }

const MAX_REF_CHARS = 200_000
/** Cuántas fotos de referencia caben en un encargo (la fila viaja completa al otro teléfono). */
export const MAX_REF_PHOTOS = 6

type Holder = { refPhoto?: string; refMore?: string[] }
const listOf = (h: Holder): string[] => [...(h.refPhoto ? [h.refPhoto] : []), ...(h.refMore ?? [])]

/** Cambia la lista de fotos de referencia de una cotización o venta; la primera es la que sale en chico. */
async function patchRefs(id: string, fn: (list: string[]) => string[]): Promise<void> {
  const updatedAt = new Date().toISOString()
  const put = <T extends Holder>(row: T): T => {
    const { refPhoto: _r, refMore: _m, ...rest } = row
    const [first, ...more] = fn(listOf(row))
    return { ...rest, ...(first && { refPhoto: first }), ...(more.length && { refMore: more }), updatedAt } as unknown as T
  }
  const q = await db.quote.get(id)
  if (q && !q.deletedAt) return void (await db.quote.put(put(q)))
  const t = await db.txn.get(id)
  if (t && !t.deletedAt && t.type === 'sale') return void (await db.txn.put(put(t)))
  throw new Error('No se encontró la cotización ni la venta')
}

function valid(dataUri: string): void {
  if (!/^data:image\/jpeg;base64,/.test(dataUri)) throw new Error('La foto no es válida')
  if (dataUri.length > MAX_REF_CHARS) throw new Error('La foto pesa demasiado')
}

/** Pone la foto principal (reemplaza la primera) o, sin foto, quita todas. */
export async function setRefPhoto(id: string, dataUri?: string): Promise<void> {
  if (dataUri !== undefined) valid(dataUri)
  await patchRefs(id, (list) => (dataUri ? [dataUri, ...list.slice(1)] : []))
}

/** Agrega otra foto de referencia al final (la primera que se pone queda como principal). */
export async function addRefPhoto(id: string, dataUri: string): Promise<void> {
  valid(dataUri)
  await patchRefs(id, (list) => {
    if (list.length >= MAX_REF_PHOTOS) throw new Error(`Máximo ${MAX_REF_PHOTOS} fotos de referencia`)
    return [...list, dataUri]
  })
}

/** Quita una foto por su lugar (0 = la principal; la siguiente pasa a ser la principal). */
export async function removeRefPhoto(id: string, index: number): Promise<void> {
  await patchRefs(id, (list) => list.filter((_, i) => i !== index))
}

/** Pasa una foto al primer lugar: es la que sale en chico en las listas. */
export async function firstRefPhoto(id: string, index: number): Promise<void> {
  await patchRefs(id, (list) => (list[index] ? [list[index], ...list.filter((_, i) => i !== index)] : list))
}

/**
 * Elige la foto de cada documento: primero la de referencia; si no, la del primer producto que lleve.
 * Una cotización y la venta que salió de ella comparten la foto.
 */
export function pickRefs(
  docs: { id: string; refPhoto?: string; refMore?: string[]; linkedId?: string }[],
  items: { docId: string; productId?: string; position?: number }[],
  photos: Map<string, Blob>,
): Map<string, Ref> {
  const out = new Map<string, Ref>()
  for (const d of docs) if (d.refPhoto) out.set(d.id, { src: d.refPhoto, own: true, ...(d.refMore?.length && { more: d.refMore }) })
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
    [...quotes.map((q) => ({ id: q.id, refPhoto: q.refPhoto, refMore: q.refMore, linkedId: q.transactionId })), ...sales.map((t) => ({ id: t.id, refPhoto: t.refPhoto, refMore: t.refMore }))],
    [...qi.map((i) => ({ docId: i.quoteId, productId: i.productId, position: i.position })), ...ti.map((i) => ({ docId: i.transactionId, productId: i.productId, position: i.position }))],
    photos,
  )
}
