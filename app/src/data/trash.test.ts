import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { listTrash, restoreTrash } from './trash'

const B = 'b1'
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString()

describe('papelera', () => {
  beforeEach(async () => { await db.delete(); await db.open() })
  it('muestra lo borrado en 30 días y lo recupera como copia', async () => {
    await db.contact.bulkPut([
      { id: 'c1', businessId: B, type: 'customer', name: 'Ana', phone: '', documentId: '', notes: '', createdAt: iso(40), updatedAt: iso(2), deletedAt: iso(2) },
      { id: 'c2', businessId: B, type: 'customer', name: 'Viejo', phone: '', documentId: '', notes: '', createdAt: iso(90), updatedAt: iso(45), deletedAt: iso(45) },
      { id: 'c3', businessId: B, type: 'customer', name: 'Vivo', phone: '', documentId: '', notes: '', createdAt: iso(9), updatedAt: iso(9) },
    ] as never)
    expect((await listTrash(B)).map((x) => x.title)).toEqual(['Ana'])
    await restoreTrash(B, 'contact', 'c1')
    const live = (await db.contact.toArray()).filter((c) => !c.deletedAt).map((c) => c.name).sort()
    expect(live).toEqual(['Ana', 'Vivo'])
    expect(await listTrash(B)).toEqual([]) // ya recuperado: no se ofrece dos veces
    await expect(restoreTrash(B, 'contact', 'c3')).rejects.toThrow()
  })
})
