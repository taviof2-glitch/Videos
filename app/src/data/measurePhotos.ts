// Fotos del espacio con las medidas marcadas encima, guardadas en la cotización (pocas y reducidas para que viaje ligera).
import { db } from './db'

export const MAX_MEASURE_PHOTOS = 2

export async function addMeasurePhoto(quoteId: string, dataUri: string): Promise<void> {
  const q = await db.quote.get(quoteId)
  if (!q || q.deletedAt) throw new Error('La cotización ya no existe')
  if (!/^data:image\/jpeg;base64,/.test(dataUri) || dataUri.length > 260_000) throw new Error('La foto pesa demasiado. Toma otra más sencilla.')
  if ((q.measurePhotos?.length ?? 0) >= MAX_MEASURE_PHOTOS) throw new Error(`Esa cotización ya tiene ${MAX_MEASURE_PHOTOS} fotos con medidas. Quita una primero.`)
  await db.quote.update(quoteId, { measurePhotos: [...(q.measurePhotos ?? []), dataUri], updatedAt: new Date().toISOString() })
}

export async function removeMeasurePhoto(quoteId: string, index: number): Promise<void> {
  const q = await db.quote.get(quoteId)
  if (!q) return
  const next = (q.measurePhotos ?? []).filter((_, i) => i !== index)
  await db.quote.update(quoteId, { measurePhotos: next.length ? next : undefined, updatedAt: new Date().toISOString() })
}
