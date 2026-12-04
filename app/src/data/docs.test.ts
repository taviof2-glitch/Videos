import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { db } from './db'
import { listDocs, migrateDocs, removeDoc, saveDoc } from './docs'
import { newRoom } from './room'

beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())) })

describe('planos y diseños en su propia fila', () => {
  it('pasa lo guardado dentro del negocio a filas propias, sin duplicar ni revivir borrados', async () => {
    const b = await createBusiness({ name: 'House Lite' })
    const r1 = { ...newRoom('Sala'), id: 'r1' }, r2 = { ...newRoom('Cocina'), id: 'r2' }
    await db.business.update(b.id, { rooms: [r1, r2], designs: [{ id: 'd1', name: 'Closet', state: { key: 'x', values: {}, opts: {} } as never, color: 'Roble' }], cutProjects: [{ id: 'c1' } as never] })
    expect(await migrateDocs(b.id)).toBe(4)
    const after = await db.business.get(b.id)
    expect(after?.rooms).toBeUndefined()
    expect(after?.designs).toBeUndefined()
    expect((await listDocs(b.id, 'room')).map((r) => (r as { id: string }).id).sort()).toEqual(['r1', 'r2'])
    // Se borra uno y luego un teléfono viejo vuelve a mandar la lista dentro del negocio: no revive.
    await removeDoc('r1')
    await db.business.update(b.id, { rooms: [r1, r2] })
    expect(await migrateDocs(b.id)).toBe(0)
    expect(await listDocs(b.id, 'room')).toHaveLength(1)
    // Lo que va a la nube: una entrada por fila en la cola.
    expect((await db.outbox.toArray()).some((e) => e.tbl === 'doc' && e.rowId === 'r2')).toBe(true)
  })

  it('guardar dos cosas distintas no se pisa y el más reciente sale primero', async () => {
    const b = await createBusiness({ name: 'House Lite' })
    await saveDoc(b.id, 'room', { ...newRoom('Sala'), id: 'a' })
    await new Promise((r) => setTimeout(r, 5))
    await saveDoc(b.id, 'room', { ...newRoom('Baño'), id: 'b' })
    await saveDoc(b.id, 'design', { id: 'x', name: 'Closet' })
    const rooms = await listDocs<{ id: string; name: string }>(b.id, 'room')
    expect(rooms.map((r) => r.name)).toEqual(['Baño', 'Sala'])
    expect(await listDocs(b.id, 'design')).toHaveLength(1)
    expect((await db.business.get(b.id))?.rooms).toBeUndefined()
  })
})
