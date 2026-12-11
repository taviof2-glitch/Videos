import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { recentChanges } from './activity'
import { db } from './db'
import type { Contact } from './types'

const base = { businessId: 'b1', type: 'customer' as const, phone: '', notes: '' }

describe('últimos cambios', () => {
  beforeEach(async () => { await db.contact.clear() })

  it('ordena por lo más reciente y dice si es nuevo, cambio o borrado', async () => {
    const now = Date.parse('2026-12-10T12:00:00Z')
    await db.contact.bulkAdd([
      { ...base, id: 'a', name: 'Ana', createdAt: '2026-12-09T10:00:00.000Z', updatedAt: '2026-12-09T10:00:00.000Z' },
      { ...base, id: 'b', name: 'Beto', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-10T09:00:00.000Z' },
      { ...base, id: 'c', name: 'Caro', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-10T10:00:00.000Z', deletedAt: '2026-12-10T10:00:00.000Z' },
      { ...base, id: 'd', name: 'Viejo', createdAt: '2026-01-01T10:00:00.000Z', updatedAt: '2026-01-01T10:00:00.000Z' },
    ] as unknown as Contact[])
    const list = await recentChanges('b1', 'MXN', 14, 60, now)
    expect(list.map((c) => [c.what, c.action])).toEqual([['Cliente Caro', 'borrado'], ['Cliente Beto', 'cambio'], ['Cliente Ana', 'nuevo']])
  })
})
