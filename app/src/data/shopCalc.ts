// Calculadora de taller: medida exacta de puertas y cajones a partir del hueco, con sus holguras. Todo en mm.
import { hingesFor, slideFor, type BPiece } from './bases'
import { hingePositions } from './workshop'

export type DoorKind = 'completa' | 'media' | 'interior'
export const DOOR_KIND: Record<DoorKind, { label: string; hinge: string }> = {
  completa: { label: 'Sobrepuesta completa (tapa todo el lateral)', hinge: 'Bisagra recta (codo 0)' },
  media: { label: 'Media (dos puertas comparten un lateral)', hinge: 'Bisagra de codo 9' },
  interior: { label: 'Interior (metida entre los laterales)', hinge: 'Bisagra de codo 18' },
}

export type DoorInput = { ancho: number; alto: number; esp: number; puertas: number; kind: DoorKind; luz: number }
export type DoorResult = { w: number; h: number; hinges: number; positions: number[]; hinge: string; notes: string[] }

/** `ancho` y `alto` son el hueco libre (de lateral a lateral y de base a techo, por dentro). */
export function calcDoor(i: DoorInput): DoorResult {
  const n = Math.max(1, Math.round(i.puertas))
  const luz = Math.max(0, i.luz)
  // Lo que la puerta tapa de cada lateral (y de base y techo).
  const cover = i.kind === 'completa' ? i.esp - luz / 2 : i.kind === 'media' ? i.esp / 2 - luz / 2 : -luz
  const total = i.ancho + 2 * cover
  const w = Math.floor((total - luz * (n - 1)) / n)
  const h = Math.floor(i.alto + 2 * (i.kind === 'interior' ? -luz : i.esp - luz / 2))
  const notes = [`Luz de ${luz} mm entre puertas y en las orillas.`]
  if (w > 600) notes.push('Puerta de más de 60 cm de ancho: mejor divídela en dos, se cuelga con el tiempo.')
  if (h > 2000) notes.push('Puerta de más de 2 m: usa 5 bisagras y un enderezador para que no se pandee.')
  if (w < 150) notes.push('Puerta muy angosta: revisa que quepa la cazoleta y la jaladera.')
  return { w, h, hinges: hingesFor(h), positions: hingePositions(h), hinge: DOOR_KIND[i.kind].hinge, notes }
}

export type DrawerInput = { ancho: number; fondo: number; altoFrente: number; esp: number; holgura: number; atras: number }
export type DrawerResult = { slide: number; pieces: BPiece[]; notes: string[] }

/** `ancho`: hueco libre entre laterales; `fondo`: fondo libre del mueble; `holgura`: lo que pide la corredera por lado (12.7 la telescópica). */
export function calcDrawer(i: DrawerInput): DrawerResult {
  const { lc, lateral } = slideFor(i.fondo, i.atras)
  const caja = Math.floor(i.ancho - 2 * i.holgura) // ancho exterior de la caja del cajón
  const alto = Math.max(60, Math.min(250, Math.round(i.altoFrente - 40)))
  const pieces: BPiece[] = [
    { n: 'Lateral de cajón', l: lateral, a: alto, q: 2, e: 'D---', ranura: true },
    { n: 'Frente y contrafrente', l: caja - 2 * i.esp, a: alto, q: 2, e: 'D---', ranura: true },
    { n: 'Fondo (3 mm)', l: lateral - 22, a: caja - 2 * i.esp + 16, q: 1, e: '----', mdf: true },
    { n: 'Tapa del cajón', l: Math.round(i.ancho + 2 * i.esp - 3), a: Math.round(i.altoFrente), q: 1, e: 'GGGG' },
  ]
  const notes = [
    `Laterales completos: ${lateral} mm de largo, no se les descuenta la holgura${i.atras > 0 ? ` (solo quedan ${i.atras} mm libres atrás)` : ''}.`,
    `Los ${i.holgura} mm por lado de la corredera se le quitan al frente, al contrafrente y al fondo: van entre los laterales.`,
    `Corredera de ${lc} mm. La caja armada mide ${caja} mm de ancho por fuera.`,
    'Fondo en ranura de 4 × 8 mm a 18 mm del borde de abajo.',
  ]
  if (i.fondo - i.atras < 250) notes.push('El fondo es muy corto: no cabe ni la corredera de 250 mm.')
  if (caja - 2 * i.esp < 100) notes.push('El cajón queda muy angosto: revisa las medidas.')
  return { slide: lc, pieces, notes }
}

export type SpacesInput = { total: number; espacios: number; esp: number; /** La medida es por fuera (incluye los dos laterales). */ exterior: boolean }
export type SpacesResult = { each: number; divisiones: number; /** Dónde empieza cada división, medido desde la orilla de donde se mide. */ marks: number[]; sobra: number }

/** Espacios iguales: cuánto mide cada hueco y dónde marcar cada división (repisas, divisiones verticales, torres). */
export function calcSpaces(i: SpacesInput): SpacesResult {
  const n = Math.max(1, Math.round(i.espacios))
  const tablas = i.exterior ? n + 1 : n - 1
  const libre = i.total - tablas * i.esp
  const each = Math.floor((libre / n) * 10) / 10
  const start = i.exterior ? i.esp : 0
  const marks = Array.from({ length: n - 1 }, (_, k) => Math.round((start + (k + 1) * each + k * i.esp) * 10) / 10)
  return { each, divisiones: n - 1, marks, sobra: Math.round((libre - each * n) * 10) / 10 }
}
