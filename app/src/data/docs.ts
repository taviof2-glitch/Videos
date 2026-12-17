// Planos de cuartos, diseños 3D, casas completas y despieces: cada uno es su propia fila (tabla `doc`) para que dos
// teléfonos que guardan cosas distintas al mismo tiempo no se borren lo del otro. Antes vivían dentro del negocio.
import { db } from './db'
import type { Business } from './types'

export type DocKind = 'room' | 'design' | 'housePlan' | 'cutProject' | 'pmove' | 'worker' | 'shift'
export interface Doc {
  id: string
  businessId: string
  kind: DocKind
  data: unknown
  createdAt: string
  updatedAt: string
  deletedAt?: string
}

const LIMIT: Record<DocKind, number> = { room: 60, design: 60, housePlan: 30, cutProject: 40, pmove: 100000, worker: 200, shift: 100000 }

/** Los guardados de un tipo, el más reciente primero. */
export async function listDocs<T>(businessId: string, kind: DocKind): Promise<T[]> {
  const rows = await db.doc.where({ businessId, kind }).toArray()
  return rows.filter((d) => !d.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((d) => d.data as T)
}

/** Guarda (o reemplaza) uno; los más viejos de más se borran. */
export async function saveDoc<T extends { id: string }>(businessId: string, kind: DocKind, data: T): Promise<void> {
  const now = new Date().toISOString()
  await db.transaction('rw', db.doc, async () => {
    const old = await db.doc.get(data.id)
    await db.doc.put({ id: data.id, businessId, kind, data, createdAt: old?.createdAt ?? now, updatedAt: now })
    const live = (await db.doc.where({ businessId, kind }).toArray()).filter((d) => !d.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    for (const extra of live.slice(LIMIT[kind])) await db.doc.update(extra.id, { deletedAt: now, updatedAt: now })
  })
}

/** Quitar uno (queda marcado como borrado para que se borre también en el otro teléfono). */
export async function removeDoc(id: string): Promise<void> {
  const now = new Date().toISOString()
  await db.doc.update(id, { deletedAt: now, updatedAt: now })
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
        const old = await db.doc.get(item.id)
        if (old) continue
        await db.doc.put({ id: item.id, businessId, kind, data: item, createdAt: item.updatedAt ?? now, updatedAt: item.updatedAt ?? now })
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
