// El motor contra un servidor de mentiras en memoria (las reglas del servidor real se prueban en engine.pg.test.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { jobsWithoutSale } from '../data/accept'
import { alarmsOf, createAppointment, updateAppointment } from '../data/agenda'
import { createBusiness, updateBusiness } from '../data/business'
import { createContact, updateContact } from '../data/contacts'
import { db } from '../data/db'
import { listDocs, relinkRooms, removeDoc, restoreDoc, saveDoc } from '../data/docs'
import type { HousePlan } from '../data/houseplan'
import { listOffcuts, removeOffcut, saveOffcuts } from '../data/offcuts'
import { createQuote, setQuoteStatus } from '../data/quotes'
import { listNotes, newNote, newPiece, removeNote, restoreNote, saveNote, type Note } from '../data/notes'
import { addShop, changeShop, listShop, removeShop, restoreShop, tickShop, type ShopLine } from '../data/shoppingNotes'
import { CLASH_KEY } from './clash'
import { type Change, type PullRow, pull, type SyncTransport, syncData, UPLOAD_ORDER, uploadAll, uploadPending } from './engine'
import { LEDGER_TABLES, ROW_TABLES } from './tables'

/** Guarda lo último que llega de cada fila y lo devuelve en orden, como el servidor. */
function fakeServer() {
  const rows = new Map<string, PullRow>()
  const calls: string[] = []
  let rev = 0
  const put = (tbl: string, data: Record<string, unknown>) => rows.set(`${tbl}:${String(data.id)}`, { tbl, id: String(data.id), parent_id: null, data, deleted_at: null, rev: ++rev })
  const transport: SyncTransport = {
    push: async (_b, changes: Change[]) => {
      calls.push('push')
      for (const c of changes) if ('row' in c) put(c.tbl, c.row)
      return []
    },
    pull: async (_b, after) => {
      calls.push('pull')
      return [...rows.values()].filter((r) => Number(r.rev) > after).sort((a, b) => Number(a.rev) - Number(b.rev))
    },
  }
  return { transport, rows, calls, put }
}

let B: string
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  B = (await createBusiness({ name: 'Taller' })).id
})
afterEach(() => vi.unstubAllGlobals())

describe('recordatorios y teléfonos sin actualizar', () => {
  it('viajan como «otro» con su marca, y aquí siguen siendo recordatorio', async () => {
    const r = await createAppointment(B, { kind: 'recordatorio', date: '2026-12-24', title: 'Pagar luz' })
    const s = fakeServer()
    await uploadAll(db, s.transport, B)
    expect(s.rows.get(`appointment:${r.id}`)!.data).toMatchObject({ kind: 'otro', recordatorio: true, title: 'Pagar luz' })
    await db.outbox.clear()
    await db.appointment.clear()
    await pull(db, s.transport, B)
    expect(await db.appointment.get(r.id)).toEqual(r)
    // El teléfono viejo lo cambió a instalación: vale lo que puso.
    s.put('appointment', { ...r, kind: 'instalar', recordatorio: true })
    await pull(db, s.transport, B)
    expect((await db.appointment.get(r.id))!.kind).toBe('instalar')
  })
  it('el que se bajó antes de actualizar se arregla al abrir, sin volver a subirlo', async () => {
    const { kind: _k, ...r } = await createAppointment(B, { kind: 'recordatorio', date: '2026-12-24', time: '10:00', title: 'Pagar luz' })
    await db.appointment.put({ ...r, kind: 'otro', recordatorio: true } as never)
    await db.outbox.clear()
    db.close()
    await db.open()
    const a = (await db.appointment.get(r.id))!
    expect(a).toEqual({ ...r, kind: 'recordatorio' })
    expect(alarmsOf(a)).toEqual([0])
    expect(await db.outbox.count()).toBe(0)
  })
  it('guardarlo como «Otra cita» le quita la marca', async () => {
    const r = await createAppointment(B, { kind: 'otro', date: '2026-12-24', title: 'Pagar luz' })
    await db.appointment.put({ ...r, recordatorio: true } as never)
    await updateAppointment(r.id, { kind: 'otro', date: '2026-12-24', title: 'Pagar luz' })
    const s = fakeServer()
    await uploadAll(db, s.transport, B)
    expect(s.rows.get(`appointment:${r.id}`)!.data).not.toHaveProperty('recordatorio')
  })
})

describe('subida inicial', () => {
  it('recorre todas las tablas que se sincronizan (si falla, agrega la tabla nueva a UPLOAD_ORDER)', () => {
    expect([...UPLOAD_ORDER].sort()).toEqual([...ROW_TABLES, ...LEDGER_TABLES].sort())
    expect(UPLOAD_ORDER[0]).toBe('business')
  })

  it('sube la agenda y los guardados, y deja en la cola lo de otro negocio del aparato', async () => {
    const cita = await createAppointment(B, { kind: 'medir', date: '2026-12-24', title: 'Medir cocina', address: '', note: '' })
    const plano = crypto.randomUUID()
    await saveDoc(B, 'room', { id: plano, name: 'Sala' })
    const otro = (await createBusiness({ name: 'Mueblería' })).id
    const ajeno = await createContact(otro, 'customer', { name: 'Beto' })
    const s = fakeServer()
    await uploadAll(db, s.transport, B)
    expect(s.rows.has(`appointment:${cita.id}`)).toBe(true)
    expect(s.rows.has(`doc:${plano}`)).toBe(true)
    expect(s.rows.has(`contact:${ajeno.id}`)).toBe(false)
    expect((await db.outbox.toArray()).map((e) => e.rowId)).toContain(ajeno.id)
    expect((await db.outbox.toArray()).map((e) => e.rowId)).not.toContain(cita.id)
    expect(await uploadPending(db, B)).toBe(false)
  })

  it('un avance guardado por la versión anterior (por posición) se descarta y se sube todo', async () => {
    const cita = await createAppointment(B, { kind: 'medir', date: '2026-12-24', title: 'Medir', address: '', note: '' })
    await db.syncState.put({ key: `upload:${B}`, value: { table: 9, lastId: '', done: 5, outboxSeq: 0 } })
    expect(await uploadPending(db, B)).toBe(true)
    const s = fakeServer()
    await uploadAll(db, s.transport, B)
    expect(s.rows.has(`business:${B}`)).toBe(true)
    expect(s.rows.has(`appointment:${cita.id}`)).toBe(true)
  })
})

describe('una subida inicial que se corta en el primer envío', () => {
  it('deja la marca para que el reintento suba todo, aunque no esté en la cola', async () => {
    const c = await createContact(B, 'customer', { name: 'Ana' })
    await db.outbox.clear() // datos anteriores a la cola
    const s = fakeServer()
    const cut = { ...s.transport, push: async () => { throw new TypeError('Failed to fetch') } }
    await expect(uploadAll(db, cut, B)).rejects.toThrow('Failed to fetch')
    expect(await uploadPending(db, B)).toBe(true)
    await uploadAll(db, s.transport, B)
    expect(s.rows.has(`business:${B}`)).toBe(true)
    expect(s.rows.has(`contact:${c.id}`)).toBe(true)
  })
})

describe('la misma nota en dos teléfonos sin señal', () => {
  const nube = (s: ReturnType<typeof fakeServer>, id: string) => structuredClone(s.rows.get(`doc:${id}`)!.data) as { data: Note & ShopLine } & Record<string, unknown>
  it('junta lo que midió cada uno y sube lo junto', async () => {
    const s = fakeServer(), p = { ...newPiece('puerta'), id: 'p' }, n = { ...newNote('medidas'), pieces: [p], text: 'Nogal' }
    const uno = (await saveNote(B, n)).note
    await syncData(db, s.transport, B)
    // El otro teléfono agregó un clóset y un renglón.
    const otro = nube(s, n.id)
    s.put('doc', { ...otro, updatedAt: '2026-12-20T10:00:00.000Z', data: { ...otro.data, text: 'Nogal\nLleva LED', pieces: [...otro.data.pieces, { ...newPiece('closet'), id: 'c', mm: { fondo: 600 } }] } })
    // Aquí, sin señal, dos cambios seguidos.
    const dos = (await saveNote(B, { ...uno, pieces: [{ ...p, mm: { ancho: 800 } }] }, uno)).note
    await saveNote(B, { ...dos, customer: 'Ana' }, dos)
    await syncData(db, s.transport, B)
    for (const d of [nube(s, n.id).data, (await db.doc.get(n.id))!.data as Note]) {
      expect(d.pieces.map((x) => x.mm)).toEqual([{ ancho: 800 }, { fondo: 600 }])
      expect([d.text, d.customer]).toEqual(['Nogal\nLleva LED', 'Ana'])
    }
  })
  it('el renglón de compras palomeado en uno y corregido en el otro queda con las dos cosas; si los dos lo corrigen, se guarda lo de allá', async () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })
    const s = fakeServer(), [id] = await addShop(B, ['pijas'])
    await syncData(db, s.transport, B)
    const a = nube(s, id)
    s.put('doc', { ...a, updatedAt: '2026-12-20T10:00:00.000Z', data: { ...a.data, text: 'pijas negras' } })
    await tickShop([id], true)
    await syncData(db, s.transport, B)
    expect(nube(s, id).data).toMatchObject({ text: 'pijas negras', done: expect.any(String) })
    expect(store.get(CLASH_KEY)).toBeUndefined()
    const c = nube(s, id)
    s.put('doc', { ...c, updatedAt: '2026-12-21T10:00:00.000Z', data: { ...c.data, text: 'pijas doradas' } })
    await changeShop([id], { text: 'pijas negras 2 pulgadas' })
    await syncData(db, s.transport, B)
    expect(nube(s, id).data).toMatchObject({ text: 'pijas negras 2 pulgadas', other: 'pijas doradas' })
    expect(JSON.parse(store.get(CLASH_KEY)!)).toMatchObject([{ what: 'algo de tu lista por comprar', name: 'pijas negras 2 pulgadas', both: true }])
  })
  it('borrada en el otro teléfono mientras aquí se escribía: lo escrito queda en una copia', async () => {
    const s = fakeServer(), n = { ...newNote('libre'), text: 'uno' }, one = (await saveNote(B, n)).note
    await syncData(db, s.transport, B)
    s.put('doc', { ...nube(s, n.id), updatedAt: '2026-12-20T10:00:00.000Z', deletedAt: '2026-12-20T10:00:00.000Z' })
    await saveNote(B, { ...one, text: 'uno\ndos' }, one)
    await syncData(db, s.transport, B)
    const live = await listNotes(B)
    expect(live.map((x) => x.text)).toEqual(['uno\ndos'])
    expect(s.rows.has(`doc:${live[0].id}`)).toBe(true)
  })
})

/** Dos teléfonos de verdad sobre la misma base: cada uno con sus notas, su cola y lo que ha visto. */
describe('dos teléfonos que suben casi al mismo tiempo', () => {
  type Phone = { doc: unknown[]; outbox: unknown[]; syncState: unknown[] }
  const TABLES = ['doc', 'outbox', 'syncState'] as const
  const phones: Record<string, Phone> = {}
  let now = ''
  const save = async () => { if (now) phones[now] = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await db.table(t).toArray()]))) as Phone }
  const enTelefono = async (name: string) => {
    await save()
    now = name
    for (const t of TABLES) await db.table(t).clear()
    await db.doc.bulkPut((phones[name]?.doc ?? []) as never[])
    await db.outbox.clear()
    await db.outbox.bulkPut((phones[name]?.outbox ?? []) as never[])
    await db.syncState.bulkPut((phones[name]?.syncState ?? []) as never[])
  }
  const start = async (make: () => Promise<unknown>) => {
    const s = fakeServer(), store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })
    for (const k of Object.keys(phones)) delete phones[k]
    now = 'A'
    for (const t of TABLES) await db.table(t).clear()
    await make()
    await syncData(db, s.transport, B)
    await enTelefono('B')
    await syncData(db, s.transport, B)
    const clash = () => store.get(CLASH_KEY)
    /** Baja lo de la nube y, antes de subir, corre `mid` (el otro teléfono sube en ese momento). */
    const race = async (other: string, mid: () => Promise<unknown>) => {
      const me = now
      let done = false
      await syncData(db, { ...s.transport, push: async (b, c, sig) => {
        if (!done) { done = true; await enTelefono(other); await mid(); await enTelefono(me) }
        return s.transport.push(b, c, sig)
      } }, B)
    }
    const settle = async () => { for (const p of ['A', 'B', 'A', 'B']) { await enTelefono(p); await syncData(db, s.transport, B) } }
    return { s, race, settle, clash }
  }
  const note = async (id: string) => (await listNotes(B)).find((x) => x.id === id)!
  const edit = async (id: string, f: (n: Note) => Partial<Note>) => { const n = await note(id); await saveNote(B, { ...n, ...f(n) }, n) }
  const same = async (id: string, look: (n: Note) => unknown, want: unknown) => { for (const p of ['A', 'B']) { await enTelefono(p); expect(look(await note(id))).toEqual(want) } }
  const p = { ...newPiece('puerta'), id: 'p' }

  it('B sube sin haber visto lo de A: queda lo de los dos, sin avisos falsos', async () => {
    const n = { ...newNote('medidas'), pieces: [p] }, { s, race, settle, clash } = await start(() => saveNote(B, n))
    await enTelefono('A'); await edit(n.id, () => ({ pieces: [{ ...p, mm: { ancho: 800 } }] }))
    await enTelefono('B'); await edit(n.id, () => ({ pieces: [{ ...p, mm: { alto: 2100 } }] }))
    await race('A', () => syncData(db, s.transport, B))
    await settle()
    await same(n.id, (x) => [x.pieces[0].mm, x.pieces[0].own], [{ ancho: 800, alto: 2100 }, []])
    expect(clash()).toBeUndefined()
    const calls = s.calls.length
    await settle()
    expect(s.calls.slice(calls)).not.toContain('push') // ya nadie tiene qué subir
  })
  it('una nota libre no pierde sus renglones ni su foto; el cliente tampoco', async () => {
    const n = { ...newNote('libre'), text: 'uno' }, { s, race, settle } = await start(() => saveNote(B, n))
    await enTelefono('A'); await edit(n.id, () => ({ text: 'uno\nde A', photos: ['f1'], customer: 'Ana' }))
    await enTelefono('B'); await edit(n.id, () => ({ text: 'uno\nde B' }))
    await race('A', () => syncData(db, s.transport, B))
    await settle()
    await same(n.id, (x) => [x.text.split('\n').sort(), x.photos, x.customer], [['de A', 'de B', 'uno'], ['f1'], 'Ana'])
  })
  it('lo que el otro quitó después de verlo sí se quita', async () => {
    const n = { ...newNote('medidas'), pieces: [p] }, { s, settle } = await start(() => saveNote(B, n))
    await enTelefono('A'); await edit(n.id, () => ({ pieces: [{ ...p, mm: { ancho: 800, alto: 2100 } }] })); await syncData(db, s.transport, B)
    await enTelefono('B'); await syncData(db, s.transport, B); await edit(n.id, () => ({ pieces: [{ ...p, mm: { alto: 2100 } }] }))
    await settle()
    await same(n.id, (x) => x.pieces[0].mm, { alto: 2100 })
  })
  it('los dos cambiaron el mismo dato: se quedan los dos a la vista y no se repiten', async () => {
    const n = { ...newNote('medidas'), pieces: [p] }, { s, race, settle } = await start(() => saveNote(B, n))
    await enTelefono('A'); await edit(n.id, () => ({ pieces: [{ ...p, mm: { ancho: 800 } }] }))
    await enTelefono('B'); await edit(n.id, () => ({ pieces: [{ ...p, mm: { ancho: 900 } }] }))
    await race('A', () => syncData(db, s.transport, B))
    await settle(); await settle()
    await same(n.id, (x) => [x.pieces[0].mm.ancho, x.pieces[0].own.map((o) => o.mm)], [800, [900]])
  })
  it('el renglón corregido en uno y palomeado en el otro', async () => {
    let id = ''
    const { s, race, settle } = await start(async () => { [id] = await addShop(B, ['pijas']) })
    await enTelefono('A'); await changeShop([id], { text: 'pijas negras 200 pz' })
    await enTelefono('B'); await tickShop([id], true)
    await race('A', () => syncData(db, s.transport, B))
    await settle()
    for (const x of ['A', 'B']) { await enTelefono(x); expect(await listShop(B)).toMatchObject([{ text: 'pijas negras 200 pz', done: expect.any(String) }]) }
  })
  it('se perdió la respuesta de la subida y se cerró la app: la nota no se junta consigo misma', async () => {
    const n = { ...newNote('medidas'), text: 'x', pieces: [p] }, { s, clash } = await start(() => saveNote(B, n))
    await enTelefono('A')
    const cut: SyncTransport = { ...s.transport, push: async (b, c) => { await s.transport.push(b, c); throw new TypeError('Failed to fetch') } }
    await edit(n.id, () => ({ text: 'lleva lu', pieces: [{ ...p, mm: { ancho: 80 } }] }))
    await expect(syncData(db, cut, B)).rejects.toThrow('Failed to fetch')
    await edit(n.id, () => ({ text: 'lleva luz led', pieces: [{ ...p, mm: { ancho: 800 } }] }))
    // Abrir la app de nuevo: el módulo empieza sin memoria.
    vi.resetModules()
    const fresh = await import('./engine')
    await fresh.syncData(db, s.transport, B)
    const x = await note(n.id)
    expect([x.text, x.pieces[0].mm, x.pieces[0].own]).toEqual(['lleva luz led', { ancho: 800 }, []])
    expect(clash()).toBeUndefined()
  })
  it('allá se quitó un renglón que aquí se corrigió: la corrección queda; si solo se palomeó, se quita', async () => {
    let ids: string[] = []
    const { s } = await start(async () => { ids = await addShop(B, ['pijas', 'cola']) })
    await enTelefono('B'); await removeShop(ids); await syncData(db, s.transport, B)
    await enTelefono('A'); await changeShop([ids[0]], { text: 'pijas negras 200' }); await tickShop([ids[1]], true)
    await syncData(db, s.transport, B)
    expect((await listShop(B)).map((l) => l.text)).toEqual(['pijas negras 200'])
    await enTelefono('B'); await syncData(db, s.transport, B)
    expect((await listShop(B)).map((l) => l.text)).toEqual(['pijas negras 200'])
  })
  it('quitado y recuperado aquí mientras allá se corregía: trae lo de allá', async () => {
    for (const first of [true, false]) {
      let ids: string[] = []
      const { s, settle } = await start(async () => { ids = await addShop(B, ['cola']) })
      await enTelefono('B'); await changeShop(ids, { text: 'cola 4 L' }); await syncData(db, s.transport, B)
      await enTelefono('A'); await removeShop(ids)
      if (first) await restoreShop(B, ids)
      await syncData(db, s.transport, B)
      if (!first) await restoreShop(B, ids)
      await settle()
      for (const x of ['A', 'B']) { await enTelefono(x); expect((await listShop(B)).map((l) => l.text)).toEqual(['cola 4 L']) }
    }
  })
  it('quitado y recuperado allá, sin señal, mientras aquí se corregía: queda uno solo', async () => {
    for (const pages of [false, true]) {
      let ids: string[] = []
      const n = { ...newNote('libre'), text: 'uno' }
      const { s, settle, clash } = await start(async () => { ids = await addShop(B, ['cola', 'pijas']); await saveNote(B, n) })
      await enTelefono('B'); await removeShop(ids); await restoreShop(B, ids); await removeNote(B, n.id); await restoreNote(B, n.id)
      await enTelefono('A'); await changeShop([ids[0]], { text: 'cola 4 L' }); await tickShop([ids[1]], true); await edit(n.id, () => ({ text: 'uno\ndos' }))
      await enTelefono('B'); await syncData(db, s.transport, B)
      // Con las copias primero: la fila borrada llega cuando la copia ya está aquí.
      if (pages) for (const [k, r] of [...s.rows]) if (r.data?.deletedAt) s.put(k.split(':')[0], r.data)
      await enTelefono('A'); await syncData(db, s.transport, B)
      await settle()
      for (const x of ['A', 'B']) {
        await enTelefono(x)
        expect((await listShop(B)).map((l) => [l.text, !!l.done, l.other])).toEqual([['cola 4 L', false, undefined], ['pijas', true, undefined]])
        expect((await listNotes(B)).map((y) => y.text)).toEqual(['uno\ndos'])
      }
      expect(clash()).toBeUndefined()
      const calls = s.calls.length
      await settle()
      expect(s.calls.slice(calls)).not.toContain('push')
    }
  })
  it('allá lo corrigieron, lo quitaron y lo recuperaron; aquí se corrigió distinto: uno solo, con lo de los dos', async () => {
    let ids: string[] = []
    const { s, settle, clash } = await start(async () => { ids = await addShop(B, ['cola']) })
    await enTelefono('B'); await changeShop(ids, { text: 'cola blanca' }); await removeShop(ids); await restoreShop(B, ids)
    await enTelefono('A'); await changeShop(ids, { text: 'cola 4 L' })
    await enTelefono('B'); await syncData(db, s.transport, B)
    await enTelefono('A'); await syncData(db, s.transport, B)
    expect(JSON.parse(clash()!)).toMatchObject([{ name: 'cola 4 L', both: true }])
    await settle()
    for (const x of ['A', 'B']) { await enTelefono(x); expect(await listShop(B)).toMatchObject([{ text: 'cola 4 L', other: 'cola blanca' }]) }
  })
  it('dos choques seguidos en el mismo renglón: lo que escribió el otro sigue a la vista', async () => {
    for (const undone of [false, true]) {
      let ids: string[] = []
      const { s, settle } = await start(async () => { ids = await addShop(B, ['cola']) })
      const go = async (x: string) => { await enTelefono(x); await syncData(db, s.transport, B) }
      const fix = async (text: string) => changeShop([(await listShop(B))[0].id], { text })
      await enTelefono('A')
      if (undone) { await removeShop(ids); await restoreShop(B, ids) }
      await fix('cola blanca')
      await enTelefono('B'); await fix('cola 4 L')
      await go('A'); await go('B')
      await enTelefono('A'); await fix('cola blanca Resistol')
      await settle()
      for (const x of ['A', 'B']) { await enTelefono(x); expect((await listShop(B)).map((l) => [l.text, l.other])).toEqual([['cola blanca Resistol', 'cola 4 L']]) }
      const calls = s.calls.length
      await settle()
      expect(s.calls.slice(calls)).not.toContain('push')
    }
  })
  it('aquí se quitó sin ver lo que allá ya se había corregido: la corrección queda; si allá solo se palomeó, se quita', async () => {
    for (const undone of [false, true]) {
      let ids: string[] = []
      const n = { ...newNote('libre'), text: 'uno' }
      const { s, settle } = await start(async () => { ids = await addShop(B, ['cola', 'pijas']); await saveNote(B, n) })
      if (undone) { await enTelefono('B'); await removeShop([ids[0]]); await restoreShop(B, [ids[0]]); await syncData(db, s.transport, B) }
      await enTelefono('A'); await changeShop([ids[0]], { text: 'cola 4 L' }); await tickShop([ids[1]], true); await edit(n.id, () => ({ text: 'uno\ndos' })); await syncData(db, s.transport, B)
      await enTelefono('B'); await removeShop((await listShop(B)).map((l) => l.id)); await removeNote(B, n.id)
      await settle()
      for (const x of ['A', 'B']) {
        await enTelefono(x)
        expect((await listShop(B)).map((l) => l.text)).toEqual(['cola 4 L'])
        expect((await listNotes(B)).map((y) => y.text)).toEqual(['uno\ndos'])
      }
    }
  })
  it('una pestaña abierta con la app de antes bajó el cambio: lo que se quita después no regresa', async () => {
    const n = { ...newNote('libre'), text: 'uno\ndos' }
    const { s, settle, clash } = await start(() => saveNote(B, n))
    await enTelefono('B'); await edit(n.id, () => ({ text: 'uno\ndos\ntres' })); await syncData(db, s.transport, B)
    await enTelefono('A'); await syncData(db, s.transport, B); await edit(n.id, () => ({ text: 'uno\ndos\ntres\ncuatro' })); await syncData(db, s.transport, B)
    // La de antes guarda la fila de la nube con todo y su marca, y ya no se vuelve a bajar.
    await enTelefono('B')
    const marks = await db.syncState.filter((x) => /^(visto|base):/.test(x.key)).toArray()
    await syncData(db, s.transport, B)
    await db.syncState.filter((x) => /^(visto|base):/.test(x.key)).delete()
    await db.syncState.bulkPut(marks)
    await db.doc.put(structuredClone(s.rows.get(`doc:${n.id}`)!.data) as never)
    await edit(n.id, () => ({ text: 'uno\ndos\ntres' }))
    await settle()
    await same(n.id, (x) => x.text, 'uno\ndos\ntres')
    expect(clash()).toBeUndefined()
  })

  // La app de antes guardaba la fila tal como venía de la nube (con su marca) y no anotaba que la vio.
  describe.each([['con marca', true, false], ['sin marca', false, false], ['con marca y otra vez en la cola', true, true], ['sin marca y otra vez en la cola', false, true]])('el teléfono que bajó las notas con la app de antes (%s)', (_t, marked, queued) => {
    const setup = async () => {
      let ids: string[] = []
      const n = { ...newNote('medidas'), text: 'uno\ndos', pieces: [{ ...p, mm: { ancho: 80, alto: 2100 } }] }, gone = { ...newNote('libre'), text: 'vieja' }
      const t = await start(async () => { ids = await addShop(B, ['cola', 'pijas']); await tickShop([ids[0]], true); await saveNote(B, n); await saveNote(B, gone) })
      if (!marked) {
        for (const r of t.s.rows.values()) if (r.tbl === 'doc') delete r.data!.vv
        await enTelefono('A')
        await db.syncState.filter((x) => /^(visto|base):/.test(x.key)).delete()
      }
      await enTelefono('B')
      await db.syncState.filter((x) => /^(visto|base):/.test(x.key)).delete()
      await db.doc.clear()
      await db.doc.bulkPut([...t.s.rows.values()].filter((r) => r.tbl === 'doc').map((r) => structuredClone(r.data)) as never[])
      await db.outbox.clear()
      if (queued) for (const d of await db.doc.toArray()) await db.outbox.add({ tbl: 'doc', rowId: d.id })
      return { ...t, ids, n, gone }
    }
    const change = async (ids: string[], n: Note, gone: Note) => {
      await edit(n.id, () => ({ text: 'dos', pieces: [{ ...p, mm: { ancho: 90 } }] }))
      await tickShop([ids[0]], false); await removeShop([ids[1]]); await removeNote(B, gone.id)
    }
    const check = async (n: Note, gone: Note, text: string, customer?: string) => {
      for (const x of ['A', 'B']) {
        await enTelefono(x)
        const y = await note(n.id)
        expect([y.text, y.pieces[0].mm, y.pieces[0].own, y.customer]).toEqual([text, { ancho: 90 }, [], customer])
        expect((await listShop(B)).map((l) => [l.text, !!l.done])).toEqual([['cola', false]])
        expect((await listNotes(B)).map((z) => z.id)).toEqual([n.id])
        expect(await note(gone.id)).toBeUndefined()
      }
    }
    it('su primer cambio vale: lo que quita se queda quitado', async () => {
      const { settle, clash, ids, n, gone } = await setup()
      await enTelefono('B'); await change(ids, n, gone)
      await settle()
      await check(n, gone, 'dos')
      expect(clash()).toBeUndefined()
    })
    it('y se junta con lo que el otro cambió mientras tanto', async () => {
      for (const together of [false, true]) {
        const { s, race, settle, clash, ids, n, gone } = await setup()
        await enTelefono('A'); await edit(n.id, () => ({ customer: 'Ana', text: 'uno\ndos\ntres' }))
        if (!together) await syncData(db, s.transport, B)
        await enTelefono('B'); await change(ids, n, gone)
        if (together) await race('A', () => syncData(db, s.transport, B))
        await settle()
        await check(n, gone, 'dos\ntres', 'Ana')
        expect(clash()).toBeUndefined()
      }
    })
    it('sin cambiar nada, no regresa lo que el otro quitó', async () => {
      const { s, settle, ids, n, gone } = await setup()
      await enTelefono('A'); await change(ids, n, gone); await syncData(db, s.transport, B)
      await settle()
      await check(n, gone, 'dos')
    })
  })
})

describe('una vuelta de datos', () => {
  it('baja, sube y vuelve a bajar hasta la página vacía; sin nada que subir solo baja una vez', async () => {
    const s = fakeServer()
    await syncData(db, s.transport, B)
    expect(s.calls).toEqual(['pull', 'push', 'pull', 'pull'])
    s.calls.length = 0
    await syncData(db, s.transport, B)
    expect(s.calls).toEqual(['pull'])
  })

  it('avisa cuando otro teléfono cambió lo mismo que aquí estaba sin subir', async () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })
    const s = fakeServer()
    const c = await createContact(B, 'customer', { name: 'Ana' })
    await syncData(db, s.transport, B)
    s.put('contact', { ...(await db.contact.get(c.id)), name: 'Ana López', updatedAt: '2026-12-20T10:00:00.000Z' })
    await updateContact(c.id, { name: 'Ana Pérez' })
    await syncData(db, s.transport, B)
    expect((await db.contact.get(c.id))?.name).toBe('Ana Pérez') // gana este teléfono
    expect(JSON.parse(store.get(CLASH_KEY) ?? '[]')).toMatchObject([{ id: c.id, what: 'un contacto', name: 'Ana Pérez' }])
  })

  it('un cambio sin subir en la cotización no le quita la venta que anotó el otro teléfono', async () => {
    const s = fakeServer()
    const c = await createContact(B, 'customer', { name: 'Ana' })
    const q = await createQuote(B, { title: 'Clóset', contactId: c.id, validUntil: '2027-01-31', items: [{ name: 'Clóset', quantity: 1, unitPriceCents: 500000 }] })
    await syncData(db, s.transport, B)
    // El otro teléfono la pasó a obra: llega convertida, con su venta por cobrar.
    const at = '2026-12-20T10:00:00.000Z'
    const sale = { id: crypto.randomUUID(), businessId: B, type: 'sale', status: 'credit', amountCents: 500000, contactId: c.id, date: at, concept: 'Cotización #1', createdAt: at, updatedAt: at }
    s.put('txn', sale)
    s.put('quote', { ...q, status: 'converted', transactionId: sale.id, job: { stage: 'anticipo', startedAt: at }, updatedAt: at })
    await setQuoteStatus(q.id, 'accepted')
    await syncData(db, s.transport, B)
    for (const row of [await db.quote.get(q.id), s.rows.get(`quote:${q.id}`)?.data]) expect(row).toMatchObject({ status: 'converted', transactionId: sale.id, job: { stage: 'anticipo' } })
    expect(await jobsWithoutSale(B)).toEqual([])
    expect((await db.txn.toArray()).filter((t) => t.type === 'sale')).toHaveLength(1)
  })

  it('reparación de una vez: la agenda y los guardados que la versión anterior no subió se vuelven a encolar', async () => {
    const cita = await createAppointment(B, { kind: 'instalar', date: '2026-12-24', title: 'Instalar', address: '', note: '' })
    await db.outbox.clear() // así los dejaba la subida inicial anterior
    const s = fakeServer()
    await syncData(db, s.transport, B)
    expect(s.rows.has(`appointment:${cita.id}`)).toBe(true)
    s.calls.length = 0
    await syncData(db, s.transport, B)
    expect(s.calls).toEqual(['pull'])
  })
})

describe('recuperar un guardado con la cuenta conectada', () => {
  /** Como el servidor real (migración 0020): una fila borrada ya no cambia; se vuelve a mandar borrada. */
  function serverWhereDeleteWins() {
    const s = fakeServer()
    s.transport.push = async (_b, changes) => {
      for (const c of changes) if ('row' in c) s.put(c.tbl, (s.rows.get(`${c.tbl}:${String(c.row.id)}`)?.data?.deletedAt ? s.rows.get(`${c.tbl}:${String(c.row.id)}`)!.data : c.row) as Record<string, unknown>)
      return []
    }
    return s
  }
  type Named = { id: string; name: string }

  it.each(['design', 'room', 'housePlan', 'cutProject'] as const)('«Deshacer» después de que el borrado ya subió: el guardado se queda (%s)', async (kind) => {
    const s = serverWhereDeleteWins()
    const id = crypto.randomUUID()
    await saveDoc(B, kind, { id, name: 'Clóset', rooms: [] })
    await syncData(db, s.transport, B)
    await removeDoc(id)
    await syncData(db, s.transport, B)
    await restoreDoc(B, id)
    await restoreDoc(B, id) // dos toques no hacen dos copias
    await syncData(db, s.transport, B)
    await syncData(db, s.transport, B)
    const back = await listDocs<Named>(B, kind)
    expect(back.map((x) => x.name)).toEqual(['Clóset'])
    expect((await db.doc.get(back[0].id))?.deletedAt).toBeUndefined() // el id de adentro es el de su fila
  })

  it('seguir guardando el que estaba abierto y se borró no pierde el trabajo ni lo duplica', async () => {
    const s = serverWhereDeleteWins()
    const id = crypto.randomUUID()
    await saveDoc(B, 'room', { id, name: 'Sala' })
    await syncData(db, s.transport, B)
    await removeDoc(id)
    await syncData(db, s.transport, B)
    for (const name of ['Sala 2', 'Sala 3']) {
      await saveDoc(B, 'room', { id, name })
      await syncData(db, s.transport, B)
    }
    expect((await listDocs<Named>(B, 'room')).map((x) => x.name)).toEqual(['Sala 3'])
  })

  it('el cuarto recuperado regresa a su casa guardada y a la que está abierta sin guardar', async () => {
    const s = serverWhereDeleteWins()
    const id = crypto.randomUUID(), casa = crypto.randomUUID()
    const plan: HousePlan = { id: casa, name: 'Casa', rooms: [{ roomId: id, ox: 5, oz: 0 }] }
    await saveDoc(B, 'room', { id, name: 'Sala' })
    await saveDoc(B, 'housePlan', plan)
    for (let vuelta = 0; vuelta < 2; vuelta++) { // borrar y recuperar dos veces seguidas
      await removeDoc((await listDocs<Named>(B, 'room'))[0].id)
      await syncData(db, s.transport, B)
      const gone = (await db.doc.where({ businessId: B, kind: 'room' }).toArray()).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)).at(-1)!
      await restoreDoc(B, gone.id)
      await syncData(db, s.transport, B)
    }
    const [room] = await listDocs<Named>(B, 'room')
    expect((await listDocs<HousePlan>(B, 'housePlan'))[0].rooms).toEqual([{ roomId: room.id, ox: 5, oz: 0 }])
    expect((await relinkRooms(B, plan)).rooms[0].roomId).toBe(room.id)
  })
})

describe('subir por peso', () => {
  // Una nota tan pesada como una obra con fotos.
  const heavy = 'x'.repeat(500_000)

  it('las filas pesadas viajan en varios envíos y la cola queda vacía', async () => {
    for (const name of ['Ana', 'Beto', 'Caro']) await createContact(B, 'customer', { name, notes: heavy })
    const sizes: number[] = []
    const s = fakeServer()
    const send = s.transport.push
    s.transport.push = async (b, changes) => {
      sizes.push(JSON.stringify(changes).length)
      return send(b, changes)
    }
    await syncData(db, s.transport, B)
    expect(sizes.length).toBeGreaterThanOrEqual(3)
    expect(Math.max(...sizes)).toBeLessThan(800_000)
    expect([...s.rows.values()].filter((r) => r.tbl === 'contact')).toHaveLength(3)
    expect(await db.outbox.count()).toBe(0)
  })

  it('si el servidor rechaza una fila, las demás suben, esa se queda en la cola y el error se avisa', async () => {
    const ok = await createContact(B, 'customer', { name: 'Ana' })
    const bad = await createContact(B, 'customer', { name: 'Mala' })
    const ok2 = await createContact(B, 'customer', { name: 'Caro' })
    const s = fakeServer()
    const send = s.transport.push
    s.transport.push = async (b, changes) => {
      if (changes.some((c) => 'row' in c && c.row.id === bad.id)) throw new Error('fila no válida')
      return send(b, changes)
    }
    await expect(syncData(db, s.transport, B)).rejects.toThrow('fila no válida')
    expect(s.rows.has(`contact:${ok.id}`)).toBe(true)
    expect(s.rows.has(`contact:${ok2.id}`)).toBe(true)
    expect((await db.outbox.toArray()).map((e) => e.rowId)).toEqual([bad.id])
  })

  it('una falla de red no parte el envío: se corta y todo sigue en la cola', async () => {
    await createContact(B, 'customer', { name: 'Ana' })
    const s = fakeServer()
    let tries = 0
    s.transport.push = async () => {
      tries++
      throw new TypeError('Failed to fetch')
    }
    const before = await db.outbox.count()
    await expect(syncData(db, s.transport, B)).rejects.toThrow('Failed to fetch')
    expect(tries).toBe(1)
    expect(await db.outbox.count()).toBe(before)
  })

  it('una página ligera y corta tampoco: la siguiente fila puede ser la pesada', async () => {
    const s = fakeServer()
    for (const name of ['Ligera', 'Pesada']) s.put('contact', { id: crypto.randomUUID(), businessId: B, type: 'customer', name, createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z' })
    s.transport.pull = async (_b, after) => [...s.rows.values()].filter((r) => Number(r.rev) > after).sort((a, b) => Number(a.rev) - Number(b.rev)).slice(0, 1)
    await pull(db, s.transport, B)
    expect(await db.contact.where('businessId').equals(B).count()).toBe(2)
  })

  it('una página de bajada pesada con pocas filas no da por terminada la bajada', async () => {
    const s = fakeServer()
    for (let i = 0; i < 3; i++) s.put('contact', { id: crypto.randomUUID(), businessId: B, type: 'customer', name: `C${i}`, notes: heavy, createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z' })
    // Como el servidor real: corta la página al pasar de cierto peso.
    s.transport.pull = async (_b, after) => [...s.rows.values()].filter((r) => Number(r.rev) > after).sort((a, b) => Number(a.rev) - Number(b.rev)).slice(0, 1)
    await db.outbox.clear()
    await syncData(db, s.transport, B)
    expect(await db.contact.where('businessId').equals(B).count()).toBe(3)
  })
})

describe('la retacera entre dos teléfonos', () => {
  const at = '2026-12-23T10:00:00.000Z', de = (id: string, job?: string) => ({ id, l: 600, a: 400, esp: 15, color: 'Nogal', kind: 'tablero' as const, at, ...(job && { job }) })
  /** Como queda el negocio cuando aquí solo se guardaron retazos al cortar. */
  const corto = async (id: string) => { const b = (await db.business.get(B))!; await db.business.update(B, { offcuts: [...listOffcuts(b), de(id, 'obra')], updatedAt: at, retazosAt: at }) }
  const aqui = async () => (await db.business.get(B))!
  const alla = (s: ReturnType<typeof fakeServer>) => s.rows.get(`business:${B}`)!.data as unknown as Awaited<ReturnType<typeof aqui>>

  it('cortar en uno no pisa el precio que cambió el dueño en el otro, y se juntan los retazos', async () => {
    const s = fakeServer()
    await syncData(db, s.transport, B)
    s.put('business', { ...alla(s), name: 'Taller nuevo', offcuts: [de('b', 'otra')], updatedAt: '2026-12-23T09:00:00.000Z' })
    await corto('a')
    await syncData(db, s.transport, B)
    for (const b of [await aqui(), alla(s)]) { expect(b.name).toBe('Taller nuevo'); expect(listOffcuts(b).map((o) => o.id).sort()).toEqual(['a', 'b']) }
    s.calls.length = 0
    await syncData(db, s.transport, B)
    expect(s.calls).toEqual(['pull']) // ya no hay nada que mandar: no se quedan avisándose
  })
  it('si aquí también se cambió otra cosa, gana lo de aquí pero no se pierden los retazos de allá', async () => {
    const s = fakeServer()
    await syncData(db, s.transport, B)
    s.put('business', { ...alla(s), offcuts: [de('b', 'otra')], updatedAt: '2026-12-23T09:00:00.000Z' })
    await updateBusiness(B, { name: 'Mío' })
    await syncData(db, s.transport, B)
    expect([(await aqui()).name, listOffcuts(await aqui()).map((o) => o.id), listOffcuts(alla(s)).map((o) => o.id)]).toEqual(['Mío', ['b'], ['b']])
  })
  it('la copia atrasada de otro teléfono no borra los de aquí ni regresa el que ya se usó', async () => {
    const s = fakeServer()
    await corto('a')
    const [x] = await saveOffcuts(B, [{ l: 900, a: 500, esp: 15, color: 'Nogal', kind: 'tablero' }])
    await syncData(db, s.transport, B)
    const vieja = { ...alla(s), offcuts: [de('b', 'otra'), x], offcutsGone: undefined, updatedAt: '2026-12-23T12:00:00.000Z' }
    await removeOffcut(B, x.id)
    await syncData(db, s.transport, B)
    s.put('business', vieja)
    await syncData(db, s.transport, B)
    for (const b of [await aqui(), alla(s)]) expect(listOffcuts(b).map((o) => o.id).sort()).toEqual(['a', 'b'])
    expect(await db.outbox.count()).toBe(0)
  })
})
