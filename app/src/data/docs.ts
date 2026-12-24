// Planos de cuartos, diseños 3D, casas completas y despieces: cada uno es su propia fila (tabla `doc`) para que dos
// teléfonos que guardan cosas distintas al mismo tiempo no se borren lo del otro. Antes vivían dentro del negocio.
import { claveNube } from './claves'
import { db } from './db'
import type { HousePlan } from './houseplan'
import type { Business } from './types'

export type DocKind = 'room' | 'design' | 'housePlan' | 'cutProject' | 'pmove' | 'worker' | 'shift' | 'campaignSent' | 'corte' | 'compra'
  /** Notas: medidas de una visita o texto libre (`data/notes.ts`), y sus fotos en fila aparte para que la nota viaje ligera. */
  | 'note' | 'notePhoto'
export interface Doc {
  id: string
  businessId: string
  kind: DocKind
  data: unknown
  createdAt: string
  updatedAt: string
  deletedAt?: string
  /** Copia de uno borrado: el id de aquel. En la nube una fila borrada no revive, por eso vuelve con otro id. */
  restoredFrom?: string
  /** Solo en notas y lista por comprar que bajó la app de antes: la marca de la nube, cierta mientras no se cambie la fila (ver noteMerge.ts). */
  vv?: Record<string, number>
}

// Son filas chicas: el tope solo evita que la lista crezca sin fin. Lo que se quite por el tope se avisa (ver `saveDoc`).
const LIMIT: Record<DocKind, number> = { room: 500, design: 500, housePlan: 500, cutProject: 500, pmove: 100000, worker: 200, shift: 100000, campaignSent: 100000, corte: 100000, compra: 100000, note: 100000, notePhoto: 100000 }

/** Los guardados de un tipo, el más reciente primero. */
export async function listDocs<T>(businessId: string, kind: DocKind): Promise<T[]> {
  const rows = await db.doc.where({ businessId, kind }).toArray()
  return rows.filter((d) => !d.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((d) => d.data as T)
}

/** Los que se dibujan, arman o escriben en pantalla y se pueden recuperar. Los demás (turnos, pagos, cortes) no reviven solos. */
const PLANS: DocKind[] = ['room', 'design', 'housePlan', 'cutProject', 'note']

/** La copia viva de uno que se borró y se recuperó (una o varias veces). `undefined` si no hay. */
export function liveCopy(rows: Doc[], id: string): Doc | undefined {
  const seen = new Set([id])
  let next = [id]
  while (next.length) {
    const copies = rows.filter((d) => d.restoredFrom && next.includes(d.restoredFrom) && !seen.has(d.id))
    const live = copies.find((d) => !d.deletedAt)
    if (live) return live
    next = copies.map((d) => d.id)
    for (const x of next) seen.add(x)
  }
  return undefined
}

/** La fila viva de ese id: la misma, o la copia si se borró y volvió con otro. */
export async function liveDoc(businessId: string, kind: DocKind, id: string): Promise<Doc | undefined> {
  const d = await db.doc.get(id)
  if (!d || d.businessId !== businessId || d.kind !== kind) return undefined
  return d.deletedAt ? liveCopy(await db.doc.where({ businessId, kind }).toArray(), id) : d
}

/** Guarda la copia nueva de uno borrado. Si es un cuarto, las casas donde estaba apuntan a la copia. */
async function putCopy(gone: Doc, data: object, now: string): Promise<void> {
  const id = crypto.randomUUID()
  await db.doc.put({ id, businessId: gone.businessId, kind: gone.kind, data: { ...data, id }, createdAt: gone.createdAt, updatedAt: now, restoredFrom: gone.id })
  if (gone.kind !== 'room') return
  for (const h of await db.doc.where({ businessId: gone.businessId, kind: 'housePlan' }).toArray()) {
    const plan = h.data as HousePlan
    if (h.deletedAt || !plan.rooms?.some((r) => r.roomId === gone.id)) continue
    await db.doc.update(h.id, { data: { ...plan, rooms: plan.rooms.map((r) => (r.roomId === gone.id ? { ...r, roomId: id } : r)) }, updatedAt: now })
  }
}

/** Recupera uno borrado (para «Deshacer» y la Papelera): vuelve como copia con id nuevo, porque el borrado ya pudo subir a la nube. */
export async function restoreDoc(businessId: string, id: string): Promise<void> {
  await db.transaction('rw', db.doc, async () => {
    const d = await db.doc.get(id)
    if (!d?.deletedAt || d.businessId !== businessId) throw new Error('Eso ya no está en la papelera')
    if (liveCopy(await db.doc.where({ businessId, kind: d.kind }).toArray(), id)) return // ya se recuperó: no se duplica
    await putCopy(d, d.data as object, new Date().toISOString())
  })
}

/** La casa con sus cuartos recuperados: cambia el id de los que se borraron por el de su copia. Si nada cambió, regresa la misma. */
export async function relinkRooms(businessId: string, plan: HousePlan): Promise<HousePlan> {
  const rows = await db.doc.where({ businessId, kind: 'room' }).toArray()
  let changed = false
  const rooms = plan.rooms.map((r) => {
    if (rows.some((d) => d.id === r.roomId && !d.deletedAt)) return r
    const copy = liveCopy(rows, r.roomId)
    if (!copy) return r
    changed = true
    return { ...r, roomId: copy.id }
  })
  return changed ? { ...plan, rooms } : plan
}

/**
 * Guarda (o reemplaza) uno. Si con eso se pasa del tope, quita los más viejos y regresa sus nombres para que la
 * pantalla avise (ver `droppedNote`); lo normal es que regrese una lista vacía. Si el que está abierto en pantalla ya
 * se borró, se guarda en su copia: escribir sobre la fila borrada se perdería al sincronizar.
 */
export async function saveDoc<T extends { id: string }>(businessId: string, kind: DocKind, data: T): Promise<string[]> {
  const now = new Date().toISOString()
  return db.transaction('rw', db.doc, async () => {
    let old = await db.doc.get(data.id)
    const gone = old?.deletedAt && PLANS.includes(kind) ? old : undefined
    if (gone) old = liveCopy(await db.doc.where({ businessId, kind }).toArray(), gone.id)
    if (gone && !old) await putCopy(gone, data, now)
    else {
      const id = old?.id ?? data.id
      await db.doc.put({ id, businessId, kind, data: { ...data, id }, createdAt: old?.createdAt ?? now, updatedAt: now, ...(old?.restoredFrom && { restoredFrom: old.restoredFrom }) })
    }
    const live = (await db.doc.where({ businessId, kind }).toArray()).filter((d) => !d.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    const extra = live.slice(LIMIT[kind])
    for (const x of extra) await db.doc.update(x.id, { deletedAt: now, updatedAt: now })
    return extra.map((x) => (x.data as { name?: string }).name || 'Sin nombre')
  })
}

/** Aviso para cuando guardar quitó lo más viejo; vacío si no se quitó nada. */
export function droppedNote(names: string[]): string {
  if (!names.length) return ''
  return names.length === 1 ? ` Se quitó el más viejo: «${names[0]}».` : ` Se quitaron los ${names.length} más viejos: ${names.map((n) => `«${n}»`).join(', ')}.`
}

/** Quitar uno (queda marcado como borrado para que se borre también en el otro teléfono). */
export async function removeDoc(id: string): Promise<void> {
  const now = new Date().toISOString()
  await db.doc.update(id, { deletedAt: now, updatedAt: now, vv: undefined })
}

const FIELDS: [keyof Business, DocKind][] = [['rooms', 'room'], ['designs', 'design'], ['housePlans', 'housePlan'], ['cutProjects', 'cutProject']]

/**
 * Pasa a su propia fila lo que todavía esté guardado dentro del negocio y lo quita de ahí. Se puede correr varias
 * veces (mismo id = misma fila) y en los dos teléfonos sin duplicar nada. No revive lo que ya se borró.
 */
export async function migrateDocs(businessId: string): Promise<number> {
  return db.transaction('rw', db.business, db.doc, async () => {
    const b = await db.business.get(businessId)
    if (!b) return 0
    let moved = 0
    const strip: Partial<Business> = {}
    const now = new Date().toISOString()
    for (const [field, kind] of FIELDS) {
      const list = b[field] as { id?: string; updatedAt?: string }[] | undefined
      if (!list) continue
      for (const item of list) {
        if (!item?.id) continue
        const id = kind === 'cutProject' ? claveNube(item.id) : item.id, old = await db.doc.get(id)
        if (old) continue
        await db.doc.put({ id, businessId, kind, data: { ...item, id }, createdAt: item.updatedAt ?? now, updatedAt: item.updatedAt ?? now })
        moved++
      }
      ;(strip as Record<string, undefined>)[field] = undefined
    }
    if (Object.keys(strip).length) {
      const next = { ...b }
      for (const k of Object.keys(strip)) delete (next as Record<string, unknown>)[k]
      await db.business.put({ ...next, updatedAt: now })
    }
    return moved
  })
}
