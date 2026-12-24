// El despiece nuevo se guardaba con una clave corta que la nube rechaza («invalid input syntax for type uuid»).
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { push, type Change } from '../sync/engine'
import { leeBorrador } from '../ui/cortes/useGuardado'
import { exportBackup, importBackup } from './backup'
import { createBusiness, getCurrentBusiness } from './business'
import { closeCut, listCloses } from './cashcut'
import { arreglaClaves, claveNube, esClave } from './claves'
import { newPiece, newProject } from './cutProject'
import { AppDB, db } from './db'
import { guardaDespiece, type Despiece } from './despieces'
import { listDocs, migrateDocs, saveDoc, type Doc } from './docs'
import { newHousePlan } from './houseplan'
import { DEFAULT_CONFIG } from './quoter'
import { newRoom } from './room'
import type { Business, Offcut } from './types'

const caja = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => caja.get(k) ?? null, setItem: (k: string, v: string) => void caja.set(k, v) })
afterAll(() => vi.unstubAllGlobals())

let biz: Business
const T = '2026-12-24T18:29:00.000Z'
/** Como la nube: no recibe nada con clave que no sea UUID. */
const nube = () => {
  const filas = new Map<string, Record<string, unknown>>()
  return { filas, push: async (_b: string, ch: Change[]) => { for (const c of ch) { const id = 'row' in c ? String(c.row.id) : c.parentId; if (!esClave(id)) throw new Error(`invalid input syntax for type uuid: "${id}"`); if ('row' in c) filas.set(id, c.row) } return [] }, pull: async () => [] }
}
const despiece = (id: string, name = 'Clóset'): Despiece => { const p = newProject(DEFAULT_CONFIG); return { ...p, id, name, updatedAt: T, pieces: [newPiece(p.materials[0].id, { name: 'Costado', l: 800, a: 500, qty: 2 })] } }
/** Como lo dejaba la versión con el error. */
const corto = (id: string, x: Partial<Doc> = {}, data: Partial<Despiece> = {}) => db.doc.put({ id, businessId: biz.id, kind: 'cutProject', data: { ...despiece(id), ...data }, createdAt: T, updatedAt: T, ...x })

beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); caja.clear(); biz = await createBusiness({ name: 'Taller' }) })

describe('claves que la nube acepta', () => {
  it('despieces, cuartos y casas nuevos nacen con UUID', () => {
    for (const x of [newProject(DEFAULT_CONFIG), newRoom(), newHousePlan()]) expect(esClave(x.id)).toBe(true)
  })
  it('un despiece recién hecho sube', async () => {
    const p = { ...despiece(''), id: newProject(DEFAULT_CONFIG).id }, n = nube()
    await guardaDespiece(biz.id, p, { ver: T })
    await push(db, n, biz.id)
    expect(n.filas.has(p.id)).toBe(true)
    expect(await db.outbox.count()).toBe(0)
  })
  it('los guardados con clave corta detenían la subida; ya arreglados suben una sola vez, con todo lo suyo', async () => {
    await corto('1ob8y9va', {}, { sobras: { t1: { on: true } } as never }); await corto('1ob8y9va'); await corto('x41uy6aa', {}, { name: 'Repisas' })
    const n = nube(), antes = await db.doc.get('x41uy6aa')
    await expect(push(db, n, biz.id)).rejects.toThrow('uuid')
    expect(await arreglaClaves(db)).toBe(2)
    await push(db, n, biz.id)
    expect(await db.outbox.count()).toBe(0)
    const ds = await listDocs<Despiece>(biz.id, 'cutProject')
    expect(ds.map((d) => d.name).sort()).toEqual(['Clóset', 'Repisas'])
    const r = await db.doc.get(claveNube('x41uy6aa'))
    expect(r).toEqual({ ...antes, id: claveNube('x41uy6aa'), data: { ...(antes!.data as object), id: claveNube('x41uy6aa') } })
    expect(n.filas.get(r!.id)).toMatchObject({ kind: 'cutProject' })
    expect(await arreglaClaves(db)).toBe(0) // la segunda vez no hay nada que hacer
    expect(await db.outbox.count()).toBe(0)
  })
  it('las copias, lo borrado y sus retazos siguen apuntando al mismo', async () => {
    const otro = crypto.randomUUID(), de = (id: string, job?: string): Offcut => ({ id, l: 600, a: 300, esp: 15, color: 'Blanco', kind: 'tablero', at: T, ...(job && { job, hoja: 't1' }) }) as Offcut
    await corto('1ob8y9va', { deletedAt: T }); await corto('x41uy6aa', { restoredFrom: '1ob8y9va' }, { copiaDe: '1ob8y9va' })
    await corto(otro, {}, { copiaDe: 'x41uy6aa' })
    await db.business.update(biz.id, { offcuts: [de('a', 'x41uy6aa'), de('b', otro), de('c')], offcutsGone: ['z', 'usado|x41uy6aa|t1|600x300|'] })
    await arreglaClaves(db)
    const A = claveNube('1ob8y9va'), B = claveNube('x41uy6aa')
    expect((await db.doc.get(A))?.deletedAt).toBe(T)
    expect(await db.doc.get(B)).toMatchObject({ restoredFrom: A, data: { copiaDe: A } })
    expect(await db.doc.get(otro)).toMatchObject({ data: { copiaDe: B } })
    const b = (await getCurrentBusiness())!
    expect(b.offcuts!.map((o) => o.job)).toEqual([B, otro, undefined])
    expect(b.offcutsGone).toEqual(['z', `usado|${B}|t1|600x300|`])
  })
  it('si ya está con las dos claves, se queda el cambio más nuevo', async () => {
    await corto('1ob8y9va', {}, { name: 'Viejo' })
    await corto(claveNube('1ob8y9va'), { updatedAt: '2026-12-24T19:00:00.000Z' }, { name: 'Nuevo' })
    await arreglaClaves(db)
    expect((await listDocs<Despiece>(biz.id, 'cutProject')).map((d) => d.name)).toEqual(['Nuevo'])
  })
  it('el borrador abierto en la pantalla sigue siendo del mismo despiece: no sale otro', async () => {
    const p = despiece('1ob8y9va')
    await corto(p.id, {}, p)
    localStorage.setItem(`houselite-cortes-${biz.id}`, JSON.stringify({ ...p, base: T, sucio: true }))
    await arreglaClaves(db)
    const b = leeBorrador(biz)!
    const r = await guardaDespiece(biz.id, { ...b.p, name: 'Clóset de Ana' }, { base: b.base, ver: '2026-12-24T19:00:00.000Z' })
    expect(r).toMatchObject({ id: claveNube('1ob8y9va') })
    expect(r.copia).toBeUndefined()
    expect((await listDocs<Despiece>(biz.id, 'cutProject')).map((d) => d.name)).toEqual(['Clóset de Ana'])
  })
  it('el corte de caja también sube, y el que se cerró antes del arreglo es el mismo al corregirlo', async () => {
    const n = nube(), dia = '2026-12-23', vieja = `corte:${biz.id}:${dia}`
    await saveDoc(biz.id, 'corte', { id: vieja, day: dia, openCents: 0, expectedCents: 0, countedCents: 100, diffCents: 100, closedAt: T })
    await expect(push(db, n, biz.id)).rejects.toThrow('uuid')
    await arreglaClaves(db)
    await closeCut(biz.id, dia, 'America/Mexico_City', { openCents: 0, countedCents: 500 }); await closeCut(biz.id, '2026-12-24', 'America/Mexico_City', { openCents: 0, countedCents: 900 })
    await push(db, n, biz.id)
    expect((await listCloses(biz.id)).map((c) => [c.day, c.countedCents])).toEqual([['2026-12-24', 900], [dia, 500]])
    expect(await db.outbox.count()).toBe(0)
  })
  it('un retazo que regresa del otro teléfono con la clave corta se arregla aunque ya no quede ningún despiece así', async () => {
    await db.business.update(biz.id, { offcuts: [{ id: 'a', l: 600, a: 300, esp: 15, color: 'Blanco', kind: 'tablero', at: T, job: '1ob8y9va', hoja: 't1' }] })
    await arreglaClaves(db)
    expect((await getCurrentBusiness())!.offcuts![0].job).toBe(claveNube('1ob8y9va'))
  })
  it('los despieces que seguían dentro del negocio pasan a su fila con la clave buena', async () => {
    await db.business.update(biz.id, { cutProjects: [despiece('viejo1')] })
    await migrateDocs(biz.id)
    expect((await db.doc.toArray()).every((d) => esClave(d.id) && (d.data as { id: string }).id === d.id)).toBe(true)
    expect(await db.doc.count()).toBe(1)
  })
  it('se arregla solo al abrir la app y al restaurar una copia', async () => {
    const name = `claves-${crypto.randomUUID()}`, d1 = new AppDB(name)
    await d1.doc.put({ id: '1ob8y9va', businessId: biz.id, kind: 'cutProject', data: despiece('1ob8y9va'), createdAt: T, updatedAt: T })
    d1.close()
    const d2 = new AppDB(name)
    expect(await d2.doc.toCollection().primaryKeys()).toEqual([claveNube('1ob8y9va')])
    expect((await d2.outbox.toArray()).map((e) => e.rowId)).toEqual([claveNube('1ob8y9va')])
    await d2.delete()
    await corto('x41uy6aa')
    await importBackup(JSON.stringify(await exportBackup()))
    expect(await db.doc.toCollection().primaryKeys()).toEqual([claveNube('x41uy6aa')])
  })
})
