// El 3D guardado con la cotización y su link para el cliente (/v/<código>). El link solo se crea cuando el dueño lo manda.
import type { Jala } from './accesorios'
import { db } from './db'
import type { Box } from './design'
import { firmaMuebles } from './edits'
import { newTrackToken } from './jobs'
import { packBoxes, tonosDe } from './room2'
import type { Quote, View3D } from './types'

export function makeView(title: string, boxes: Box[], dims: { W: number; H: number; D: number }, look: { color: string; wallColor?: string; floorColor?: string; counterColor?: string; view?: 'frente' | 'cocina'; handle?: 'barra' | 'boton' | 'ninguna'; /** La del mueble, si es especial. */ jala?: Jala; shaker?: boolean }): View3D {
  const tonos = tonosDe(boxes)
  return { title, boxes: packBoxes(boxes, tonos), ...(tonos.length && { tonos }), W: Math.round(dims.W), H: Math.round(dims.H), D: Math.round(dims.D), color: look.color, view: look.view ?? 'frente', ...(look.wallColor && { wallColor: look.wallColor }), ...(look.floorColor && { floorColor: look.floorColor }), ...(look.counterColor && { counterColor: look.counterColor }), ...(look.handle && look.handle !== 'barra' && { handle: look.handle }), ...(look.jala && { jala: look.jala }), ...(look.shaker && { shaker: true }) }
}

/** Guarda el 3D en la cotización, con la huella de los muebles de los que salió. Si el cliente ya tenía su link, le sigue sirviendo. */
export async function attachView(quoteId: string, view: View3D): Promise<void> {
  await db.transaction('rw', db.quote, async () => {
    const q = await db.quote.get(quoteId), token = view.token ?? q?.view3d?.token
    await db.quote.update(quoteId, { view3d: { ...view, ...(token && { token }), de: firmaMuebles(q?.quoter) }, updatedAt: new Date().toISOString() })
  })
}

/** ¿El 3D guardado es de antes de cambiar los muebles? («Puede estar atrasado».) Uno guardado antes de que hubiera huella no se sabe: no se avisa. */
export const vistaAtrasada = (q: Pick<Quote, 'view3d' | 'quoter'>): boolean => q.view3d?.de !== undefined && q.view3d.de !== firmaMuebles(q.quoter)

export async function ensureViewToken(quote: Quote): Promise<string> {
  if (!quote.view3d) throw new Error('Esta cotización no tiene 3D')
  if (quote.view3d.token) return quote.view3d.token
  const token = newTrackToken()
  await db.quote.update(quote.id, { view3d: { ...quote.view3d, token }, updatedAt: new Date().toISOString() })
  return token
}

export const viewLink = (token: string, origin = location.origin) => `${origin}/v/${token}`
