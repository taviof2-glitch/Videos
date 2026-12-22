import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { db } from './db'
import { droppedNote, listDocs, migrateDocs, removeDoc, saveDoc } from './docs'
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

  it('caben cientos de guardados y, si se pasa del tope, dice cuál quitó', async () => {
    const b = await createBusiness({ name: 'House Lite' })
    // 61 planos: antes el tope era 60 y el más viejo se iba sin avisar.
    for (let i = 0; i < 61; i++) expect(await saveDoc(b.id, 'room', { ...newRoom(`Cuarto ${i}`), id: `r${i}` })).toEqual([])
    expect(await listDocs(b.id, 'room')).toHaveLength(61)
    // Con el tope lleno (500), guardar uno más quita el más viejo y regresa su nombre.
    const stamp = (i: number) => new Date(Date.UTC(2020, 0, 1, 0, 0, i)).toISOString()
    await db.doc.bulkPut(Array.from({ length: 500 }, (_, i) => ({ id: `d${i}`, businessId: b.id, kind: 'design' as const, data: { id: `d${i}`, name: `Diseño ${i}` }, createdAt: stamp(i), updatedAt: stamp(i) })))
    const gone = await saveDoc(b.id, 'design', { id: 'nuevo', name: 'Clóset nuevo' })
    expect(gone).toEqual(['Diseño 0'])
    expect(await listDocs(b.id, 'design')).toHaveLength(500)
    expect(droppedNote(gone)).toBe(' Se quitó el más viejo: «Diseño 0».')
    expect(droppedNote([])).toBe('')
  })
})
