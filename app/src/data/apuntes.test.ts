import { beforeEach, expect, it } from 'vitest'
import { createAppointment } from './agenda'
import { addNote, addShoppingLines, findNotes } from './apuntes'
import { exportBackup, importBackup } from './backup'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { db } from './db'
import { getNote, noteOfAppointment, visitsToMeasure } from './notes'
import { searchAll } from './search'
import { listShop, removeShop, tickShop } from './shoppingNotes'
import { listTrash, restoreTrash } from './trash'
import type { Business } from './types'

let b: Business
beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); b = await createBusiness({ name: 'House Lite' }) })

it('addNote: con medidas las pone en sus campos; sin medidas es nota libre', async () => {
  const a = await addNote(b.id, 'puerta 80 por 2.10, muro 15', { customer: 'Lupita' })
  expect(a.title).toBe('Lupita · Puerta')
  const n = await getNote(b.id, a.id)
  expect(n).toMatchObject({ type: 'medidas', customer: 'Lupita', text: 'puerta 80 por 2.10, muro 15' })
  expect(typeof n === 'object' && n.pieces[0].mm).toEqual({ ancho: 800, alto: 2100, grueso: 150 })
  const l = await addNote(b.id, 'Preguntar por el color')
  expect(await getNote(b.id, l.id)).toMatchObject({ type: 'libre', text: 'Preguntar por el color' })
  expect(await getNote(b.id, (await addNote(b.id, 'puerta 80 por 2.10', { kind: 'libre' })).id)).toMatchObject({ type: 'libre', pieces: [] })
  await expect(addNote(b.id, '  ')).rejects.toThrow('vacía')
  expect((await findNotes(b.id, 'lupita')).map((x) => x.id)).toEqual([a.id])
  expect(await findNotes(b.id)).toHaveLength(3)
})

it('addNote dice lo que quedó en duda', async () => {
  expect((await addNote(b.id, 'puerta 80 por dos ocho')).warnings).toEqual(['Alto: ¿208 cm o 280 cm?'])
  expect((await addNote(b.id, 'puerta 8 por 210')).warnings.join()).toContain('«8» no se anotó')
  expect((await addNote(b.id, 'puerta 2.40 ancho del muro 2.80')).warnings.join()).toContain('¿«2.40» es')
  expect((await addNote(b.id, 'dos puertas de 80 por 2.10 y una de 70 por 2.10')).warnings).toEqual(['Dijiste 2 y luego 1. ¿Son 3 o 2 en total?'])
  expect((await addNote(b.id, 'escritorio 1 metro 45 de fondo')).warnings.join()).toContain('una sola medida o son dos')
  expect((await addNote(b.id, 'puerta 80 por 2.10, muro 15')).warnings).toEqual([])
})

it('addShoppingLines: un texto dictado o un arreglo', async () => {
  await addShoppingLines(b.id, 'diez pijas y dos hojas blanco 15', { supplier: 'Tableros' })
  await addShoppingLines(b.id, ['Resistol, del bueno'])
  expect((await listShop(b.id)).map((l) => l.text)).toEqual(['Resistol, del bueno', 'diez pijas', 'dos hojas blanco 15'])
})

it('el buscador encuentra notas y lo apuntado', async () => {
  const a = await addNote(b.id, 'puerta 80 por 2.10', { customer: 'Lupita' })
  await addShoppingLines(b.id, ['Resistol'])
  expect((await searchAll(b, 'lupita'))[0]).toMatchObject({ kind: 'nota', to: `/notas/${a.id}` })
  expect((await searchAll(b, 'resistol'))[0]).toMatchObject({ kind: 'por comprar', title: 'Resistol' })
})

it('la Papelera trae lo que se quitó sin comprar, no lo ya comprado', async () => {
  const [x, y] = await addShoppingLines(b.id, ['Pijas', 'Resistol'])
  await tickShop([y], true)
  await removeShop([x, y])
  const t = await listTrash(b.id)
  expect(t.map((i) => [i.title, i.detail])).toEqual([['Pijas', 'Por comprar']])
  await restoreTrash(b.id, t[0].kind, t[0].id)
  expect((await listShop(b.id)).map((l) => l.text)).toEqual(['Pijas'])
})

it('la copia de seguridad las lleva y las regresa', async () => {
  const a = await addNote(b.id, 'puerta 80 por 2.10')
  await addShoppingLines(b.id, ['Pijas'])
  const file = JSON.stringify(await exportBackup())
  await db.doc.clear()
  await importBackup(file)
  expect(await getNote(b.id, a.id)).toMatchObject({ text: 'puerta 80 por 2.10' })
  expect(await listShop(b.id)).toHaveLength(1)
})

it('ofrece las visitas de hoy para medir que siguen pendientes', async () => {
  const c = await createContact(b.id, 'customer', { name: 'Ana', phone: '' })
  const base = { date: '2026-12-24', address: '', note: '' }
  await createAppointment(b.id, { ...base, kind: 'medir', title: '', contactId: c.id, time: '16:00' })
  await createAppointment(b.id, { ...base, kind: 'medir', title: 'Don Beto', time: '10:00' })
  await createAppointment(b.id, { ...base, kind: 'entregar', title: 'Otra cosa' })
  expect((await visitsToMeasure(b.id, '2026-12-24')).map((v) => [v.who, v.time])).toEqual([['Don Beto', '10:00'], ['Ana', '16:00']])
  expect(await visitsToMeasure(b.id, '2026-12-25')).toEqual([])
})

it('la cita dice qué se va a medir o a quién se visita', async () => {
  const base = { kind: 'medir' as const, date: '2026-12-24', address: 'Reforma 10', note: 'Trae perro' }
  const a = await createAppointment(b.id, { ...base, title: 'Clóset de recámara' }), z = await createAppointment(b.id, { ...base, title: 'Don Beto' })
  const n = await noteOfAppointment(b.id, a.id)
  expect(n.pieces.map((p) => p.kind)).toEqual(['closet'])
  expect(n.customer).toBeUndefined()
  expect(n.text).toBe('Clóset de recámara\nTrae perro')
  expect(await noteOfAppointment(b.id, z.id)).toMatchObject({ customer: 'Don Beto', pieces: [], text: 'Trae perro', address: 'Reforma 10' })
})
