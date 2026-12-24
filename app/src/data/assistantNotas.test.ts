// Notas y «Por comprar» con el asistente: la tarjeta dice todo, las dudas piden el dedo y nada se guarda sin confirmar.
import { beforeEach, describe, expect, it } from 'vitest'
import { toolsV2 } from '../../api/_toolsV2'
import { createAppointment } from './agenda'
import { addNote, addShoppingLines } from './apuntes'
import { agregar, cambiar, confirmables, confirmar, corregir, deshacer, nuevoLote, paraLeer, repasar, type Lote } from './assistantBatch'
import { ESTADOS, leer, TIPOS } from './assistantRead'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { dayKey } from './dates'
import { db } from './db'
import { listJobs, setJobStage, startJob } from './jobs'
import { attachNote, getNote, listNotes, removeNote, saveNote, type NoteRow } from './notes'
import { createQuote } from './quotes'
import { changeShop, listShop, removeShop } from './shoppingNotes'
import { SOLO_OWNER, type Actor } from './team'
import type { Business } from './types'

let biz: Business, lote: Lote
const beto: Actor = { id: 'x', name: 'Beto', role: 'employee', permissions: [] }
const pon = async (type: string, x: object, actor: Actor = SOLO_OWNER) => { const r = await agregar(lote, { type, ...x }, biz, actor); lote = r.lote; return r.paso }
const confirma = async () => (lote = await confirmar(lote, confirmables(lote), biz, SOLO_OWNER, () => undefined))
const conSi = async () => { const r = await repasar(lote, biz, SOLO_OWNER); lote = r.lote; return paraLeer(r.lote, r.preps, biz) }
const deshaz = async () => { const r = await deshacer(lote, biz, SOLO_OWNER); lote = r.lote; return r }
const nota = async (id: string) => (await getNote(biz.id, id)) as NoteRow
const textos = async () => (await listShop(biz.id)).map((l) => l.text)
const lee = (name: string, input: object, actor = SOLO_OWNER) => leer(biz, actor, name, input)
const espera = () => new Promise((r) => setTimeout(r, 3))

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' }); lote = nuevoLote(biz.id)
})

describe('hacer una nota', () => {
  it('con medidas: la tarjeta dice qué entendió, se guarda al confirmar y se deshace', async () => {
    const c = await createContact(biz.id, 'customer', { name: 'Lupita Gómez', address: 'Hidalgo 12' })
    const p = await pon('nota', { texto: 'puerta 80 por 2.10, muro 15', cliente: 'Lupita' })
    expect(p.titulo).toBe('Nota por confirmar')
    expect(p.lineas).toEqual([expect.stringMatching(/^Puerta: ancho.* 80 cm, .*210 cm, .*15 cm/), 'Escrito: «puerta 80 por 2.10, muro 15»', 'Cliente: Lupita Gómez (dijiste «Lupita»)', 'Dirección: Hidalgo 12'])
    expect(await listNotes(biz.id)).toHaveLength(0)
    expect(p.soloDedo).toBe(true); expect(await conSi()).toBeUndefined()
    await confirma()
    const [n] = await listNotes(biz.id)
    expect(n).toMatchObject({ type: 'medidas', contactId: c.id, customer: 'Lupita Gómez', address: 'Hidalgo 12' })
    expect(n.pieces[0].mm).toEqual({ ancho: 800, alto: 2100, grueso: 150 })
    expect(lote.pasos[0]).toMatchObject({ estado: 'hecho', link: `/notas/${n.id}`, creado: { tipo: 'nota', id: n.id } })
    expect((await deshaz()).hechos).toHaveLength(1)
    expect(await listNotes(biz.id)).toHaveLength(0)
  })
  it('con dudas las enseña; al corregirla se quitan, y sigue pidiendo el dedo', async () => {
    const p = await pon('nota', { texto: 'puerta 80 por dos ocho' })
    expect(p.lineas).toContain('Revisa: Alto: ¿208 cm o 280 cm?')
    expect(p.soloDedo).toBe(true)
    expect(await conSi()).toBeUndefined()
    lote = (await corregir(lote, 'a1', [{ campo: 'texto', valor: 'puerta 80 por 2.08' }], biz, SOLO_OWNER)).lote
    expect(lote.pasos[0].lineas.join()).toContain('208 cm'); expect(lote.pasos[0].lineas.join()).not.toContain('Revisa')
    expect(lote.pasos[0].soloDedo).toBe(true)
  })
  it('libre, sin cliente dado de alta y sin darlo de alta', async () => {
    const p = await pon('nota', { texto: 'Puerta 80 por 2.10 en nogal', libre: true, cliente: 'Don Beto' })
    expect(p.lineas).toEqual(['«Puerta 80 por 2.10 en nogal»', 'Cliente: Don Beto (sin darlo de alta)'])
    await confirma()
    expect((await listNotes(biz.id))[0]).toMatchObject({ type: 'libre', customer: 'Don Beto', pieces: [] })
    expect(await db.contact.count()).toBe(0)
    await expect(pon('nota', { texto: '  ' })).rejects.toThrow('vacía')
  })
  it('dos Lupitas: se escoge; si la cita es de una, es ella', async () => {
    const a = await createContact(biz.id, 'customer', { name: 'Lupita Gómez' }), b = await createContact(biz.id, 'customer', { name: 'Lupita Ruiz' })
    const p = await pon('nota', { texto: 'Quiere nogal', cliente: 'Lupita' })
    expect(p.escoger?.opciones.map((o) => o.id)).toEqual([a.id, b.id, 'nuevo'])
    expect(await conSi()).toBeUndefined()
    const cita = await createAppointment(biz.id, { kind: 'medir', date: '2099-01-05', title: 'Clóset', contactId: b.id, address: '', note: '' })
    expect((await pon('nota', { texto: '2.40 por 2.60', cliente: 'Lupita', cita_id: cita.id.slice(0, 8) })).lineas).toEqual(expect.arrayContaining([expect.stringContaining('Lupita Ruiz'), expect.stringMatching(/^Cita: .*5 de enero/)]))
    await expect(pon('nota', { texto: 'x', cliente: 'Pedro', cita_id: cita.id })).rejects.toThrow('Esa cita es de Lupita Ruiz')
    await expect(pon('nota', { texto: 'x', cita_id: 'aaaaaaaa' })).rejects.toThrow('No encontré esa cita')
  })
  it('una cita tiene una sola nota: la segunda vez se le agrega', async () => {
    const cita = await createAppointment(biz.id, { kind: 'medir', date: '2099-01-05', title: 'Don Beto', address: 'Reforma 10', note: '' })
    await pon('nota', { texto: 'puerta 80 por 2.10', cita_id: cita.id }); await confirma()
    expect((await listNotes(biz.id))[0]).toMatchObject({ citaId: cita.id, customer: 'Don Beto', address: 'Reforma 10' })
    lote = nuevoLote(biz.id, lote)
    expect((await pon('nota', { texto: 'muro 15', cita_id: cita.id })).titulo).toBe('Agregar a una nota')
    await confirma()
    const todas = await listNotes(biz.id)
    expect(todas).toHaveLength(1)
    expect(todas[0].pieces[0].mm).toEqual({ ancho: 800, alto: 2100, grueso: 150 })
  })
  it('el cliente que se da de alta en la misma respuesta queda ligado', async () => {
    await pon('contacto', { nombre: 'Rosa Díaz', tipo: 'cliente' })
    expect((await pon('nota', { texto: 'Quiere nogal', cliente: 'Rosa Díaz', cliente_id: '@a1' })).lineas).toContain('Cliente: Rosa Díaz (nuevo, el del paso 1)')
    await confirma()
    expect(lote.pasos.map((p) => p.estado)).toEqual(['hecho', 'hecho'])
    expect((await listNotes(biz.id))[0].contactId).toBe((await db.contact.toArray())[0].id)
  })
})

describe('agregar a una nota', () => {
  it('enseña cómo estaba y cómo queda, y deshacer la regresa igual', async () => {
    const { id } = await addNote(biz.id, 'puerta 80 por 2.10', { customer: 'Lupita' }), antes = await nota(id)
    const p = await pon('agregar_nota', { nota: 'Lupita', texto: 'muro 15' })
    expect(p.lineas).toEqual(['Nota: Lupita · Puerta', 'Ahora dice: 80 × 210 cm', expect.stringMatching(/^Queda: Puerta: .*15 cm$/), 'Se escribe al final: «muro 15»'])
    expect(p.soloDedo).toBe(true); expect(await conSi()).toBeUndefined()
    await espera(); await confirma()
    expect((await nota(id))).toMatchObject({ text: 'puerta 80 por 2.10\nmuro 15', customer: 'Lupita' })
    expect((await nota(id)).pieces[0].mm).toEqual({ ancho: 800, alto: 2100, grueso: 150 })
    expect((await deshaz()).no).toEqual([])
    expect(await nota(id)).toMatchObject({ text: antes.text, pieces: antes.pieces })
  })
  it('corregir una medida dice de cuánto a cuánto y pide el dedo', async () => {
    await addNote(biz.id, 'puerta 80 por 2.10', { customer: 'Lupita' })
    const p = await pon('agregar_nota', { nota: 'Lupita', texto: 'ancho 90' })
    expect(p.lineas.join('\n')).toContain('de 80 cm a 90 cm')
    expect(p.soloDedo).toBe(true)
  })
  it('dos notas del mismo cliente: se escoge, y por lo que dice adentro', async () => {
    const a = await addNote(biz.id, 'puerta 80 por 2.10', { customer: 'Lupita' }), b = await addNote(biz.id, 'Quiere jaladera negra', { customer: 'Lupita', address: 'Morelos 5' })
    await expect(pon('agregar_nota', { nota: '', texto: 'x' })).rejects.toThrow('cuál nota')
    await expect(pon('agregar_nota', { nota: 'Zapopan', texto: 'x' })).rejects.toThrow('No encontré')
    expect((await pon('agregar_nota', { nota: 'jaladera', texto: 'mate' })).lineas[0]).toBe('Nota: Quiere jaladera negra')
    await addNote(biz.id, 'clóset 2.40 por 2.60', { customer: 'Lupita' })
    const p = await pon('agregar_nota', { nota: 'Lupita', texto: 'muro 15' })
    expect(p.escoger?.opciones.map((o) => o.id)).toContain(a.id)
    lote = (await corregir(lote, p.id, [{ campo: 'nota_id', valor: a.id }], biz, SOLO_OWNER)).lote
    expect(lote.pasos.at(-1)!.lineas[0]).toBe('Nota: Lupita · Puerta')
    expect(b.id).not.toBe(a.id)
  })
  it('si la cambiaron o la borraron después de verla, no se guarda', async () => {
    const { id } = await addNote(biz.id, 'puerta 80 por 2.10', { customer: 'Lupita' })
    await pon('agregar_nota', { nota: 'Lupita', texto: 'muro 15' })
    const n = await nota(id)
    await saveNote(biz.id, { ...n, pieces: [{ ...n.pieces[0], mm: { ancho: 700, alto: 2100 } }] })
    await confirma()
    expect(lote.pasos[0]).toMatchObject({ estado: 'pendiente', error: expect.stringContaining('Cambió') })
    expect((await nota(id)).text).toBe('puerta 80 por 2.10')
    await removeNote(biz.id, id)
    lote = await confirmar(lote, ['a1'], biz, SOLO_OWNER, () => undefined)
    expect(lote.pasos[0].estado).toBe('fallo')
  })
  it('lo que alguien le puso después de guardar no se borra al deshacer', async () => {
    const { id } = await addNote(biz.id, 'Uno', { customer: 'Lupita' })
    await pon('agregar_nota', { nota: 'Uno', texto: 'Dos' }); await confirma(); await espera()
    const n = await nota(id)
    await saveNote(biz.id, { ...n, text: `${n.text}\nTres` }, n)
    expect((await deshaz()).no[0]).toContain('alguien lo cambió')
    expect((await nota(id)).text).toBe('Uno\nDos\nTres')
  })
  it('la hoja de su cotización se pone al día, y al deshacer también', async () => {
    const c = await createContact(biz.id, 'customer', { name: 'Ana' }), q = await createQuote(biz.id, { title: 'Puerta', contactId: c.id, validUntil: '2099-01-01', items: [{ name: 'Puerta', quantity: 1, unitPriceCents: 100_00 }] })
    const { id } = await addNote(biz.id, 'puerta 80 por 2.10', { customer: 'Ana' })
    await saveNote(biz.id, { ...(await nota(id)), quoteId: q.id }); await attachNote(await nota(id), q.id)
    await pon('agregar_nota', { nota: 'Ana', texto: 'muro 17' }); await confirma()
    const hoja = async () => JSON.stringify((await db.quote.get(q.id))!.visit)
    expect(await hoja()).toContain('17')
    await deshaz()
    expect(await hoja()).not.toContain('muro 17')
  })
  it('lo que se estaba escribiendo en la pantalla se conserva', async () => {
    const { id } = await addNote(biz.id, 'puerta 80 por 2.10', { customer: 'Ana' })
    await saveNote(biz.id, { ...(await nota(id)), quick: 'muro qu' })
    await pon('agregar_nota', { nota: 'Ana', texto: 'muro 15' }); await confirma()
    expect((await nota(id)).quick).toBe('muro qu')
  })
})

describe('por comprar', () => {
  it('apunta varias, avisa si ya estaba y se deshace', async () => {
    await addShoppingLines(biz.id, ['2 hojas blanco 15'])
    const p = await pon('compras', { renglones: ['10 pijas de 2 pulgadas', '3 hojas blanco 15'], proveedor: 'Tableros' })
    expect(p.lineas).toEqual(['10 pijas de 2 pulgadas', '3 hojas blanco 15', 'Proveedor: Tableros', 'Ojo: ya tienes apuntado «2 hojas blanco 15»'])
    expect(await conSi()).toBeDefined()
    await confirma()
    expect(await textos()).toEqual(['10 pijas de 2 pulgadas', '3 hojas blanco 15', '2 hojas blanco 15'])
    expect((await listShop(biz.id))[0].supplier).toBe('Tableros')
    await deshaz()
    expect(await textos()).toEqual(['2 hojas blanco 15'])
    await expect(pon('compras', { renglones: [' '] })).rejects.toThrow('qué hay que comprar')
  })
  it('se corrige un renglón, se quita otro o se dicta toda la lista', async () => {
    await pon('compras', { renglones: ['pijas', 'resistol', 'lija'] })
    lote = cambiar(lote, 'a1', [{ campo: 'renglones.0', valor: '20 pijas' }, { campo: 'renglones.1', valor: '-' }])
    expect(lote.pasos[0].action).toMatchObject({ renglones: ['20 pijas', 'lija'] })
    lote = cambiar(lote, 'a1', [{ campo: 'renglones', valor: 'thinner; estopa' }])
    expect(lote.pasos[0].action).toMatchObject({ renglones: ['thinner', 'estopa'] })
    expect(() => cambiar(lote, 'a1', [{ campo: 'renglones.9', valor: 'x' }])).toThrow('No hay un renglón')
  })
  it('para una obra: ya liquidada no', async () => {
    const c = await createContact(biz.id, 'customer', { name: 'Ana' }), q = await createQuote(biz.id, { title: 'Cocina', contactId: c.id, validUntil: '2099-01-01', items: [{ name: 'Cocina', quantity: 1, unitPriceCents: 100_00 }] })
    await startJob(q.id)
    const [j] = await listJobs(biz.id)
    expect((await pon('compras', { renglones: ['Bisagras'], obra: 'Ana' })).lineas[1]).toContain('Para la obra: Ana · Cocina')
    await confirma()
    expect((await listShop(biz.id))[0].jobId).toBe(j.id)
    await setJobStage(j.id, 'liquidado', dayKey(Date.now(), biz.timezone))
    await expect(pon('compras', { renglones: ['Bisagras'], obra: 'Ana' })).rejects.toThrow('ya está liquidada')
  })
  it('un empleado apunta, y no se le enseñan los proveedores', async () => {
    await createContact(biz.id, 'supplier', { name: 'Maderas del Norte' })
    expect((await pon('compras', { renglones: ['Pijas'], proveedor: 'Maderas' }, beto)).lineas).toEqual(['Pijas', 'Proveedor: Maderas'])
    expect((await pon('compras', { renglones: ['Pijas'], proveedor: 'Maderas' })).lineas[1]).toContain('Maderas del Norte')
  })
  it('marca comprado y regresa; dos que se parecen se preguntan', async () => {
    await addShoppingLines(biz.id, ['10 pijas de 2 pulgadas', '20 pijas de 1 pulgada', 'Resistol'])
    const p = await pon('marcar_compras', { que: 'comprado', cuales: ['resistol', 'pijas'] })
    expect(p.escoger).toMatchObject({ campo: 'cuales.1', opciones: [expect.anything(), expect.anything()] })
    const cual = p.escoger!.opciones.find((o) => o.label.startsWith('10'))!
    lote = (await corregir(lote, 'a1', [{ campo: 'cuales.1', valor: cual.id }], biz, SOLO_OWNER)).lote
    expect(lote.pasos[0].lineas).toEqual(['Resistol: de por comprar a comprado', '10 pijas de 2 pulgadas: de por comprar a comprado', 'No anota ningún gasto.'])
    expect(await conSi()).toBeDefined()
    await confirma()
    const hechos = async () => (await listShop(biz.id)).filter((l) => l.done).map((l) => l.text)
    expect(await hechos()).toEqual(['10 pijas de 2 pulgadas', 'Resistol'])
    await expect(pon('marcar_compras', { que: 'comprado', cuales: [(await listShop(biz.id)).find((l) => l.text === 'Resistol')!.id] })).rejects.toThrow('ya está marcado')
    await deshaz()
    expect(await hechos()).toEqual([])
    expect(await db.txn.count()).toBe(0)
  })
  it('regresar a lo que falta se deshace con su fecha; con el gasto aparte ya no se pregunta', async () => {
    const [id] = await addShoppingLines(biz.id, ['Resistol'])
    await changeShop([id], { done: '2026-01-02T10:00:00.000Z', noExpense: true })
    await pon('marcar_compras', { que: 'falta', cuales: ['resistol'] }); await confirma()
    expect((await listShop(biz.id))[0].done).toBeUndefined()
    await deshaz()
    expect((await listShop(biz.id))[0]).toMatchObject({ done: '2026-01-02T10:00:00.000Z', noExpense: true })
    await addShoppingLines(biz.id, ['Lija'])
    lote = nuevoLote(biz.id, lote)
    await pon('marcar_compras', { que: 'comprado', cuales: ['lija'], gasto_aparte: true }); await confirma()
    expect((await listShop(biz.id)).find((l) => l.text === 'Lija')).toMatchObject({ noExpense: true, done: expect.any(String) })
  })
  it('quitar va en rojo, solo con el dedo, y se puede deshacer', async () => {
    await addShoppingLines(biz.id, ['Resistol', 'Lija'])
    const p = await pon('marcar_compras', { que: 'quitar', cuales: ['lija'] })
    expect(p).toMatchObject({ titulo: 'Borrar de Por comprar', lineas: ['Lija'], soloDedo: true, peligro: { recuperable: true } })
    expect(await conSi()).toBeUndefined()
    await confirma()
    expect(await textos()).toEqual(['Resistol'])
    await deshaz()
    expect((await textos()).sort()).toEqual(['Lija', 'Resistol'])
    await expect(pon('marcar_compras', { que: 'quitar', cuales: ['clavos'] })).rejects.toThrow('No encontré «clavos»')
    await expect(pon('marcar_compras', { que: 'quitar', cuales: [] })).rejects.toThrow('cuáles')
  })
  it('si en otro teléfono lo cambiaron o lo quitaron, no se toca', async () => {
    const [id] = await addShoppingLines(biz.id, ['Resistol'])
    await pon('marcar_compras', { que: 'quitar', cuales: [id] })
    await changeShop([id], { text: 'Resistol 5 litros' })
    await confirma()
    expect(lote.pasos[0]).toMatchObject({ estado: 'pendiente', error: expect.stringContaining('Cambió') })
    expect(await textos()).toEqual(['Resistol 5 litros'])
    await removeShop([id])
    expect((await confirmar(lote, ['a1'], biz, SOLO_OWNER, () => undefined)).pasos[0].estado).toBe('fallo')
  })
})

describe('leerlas', () => {
  it('buscar, listar y ver', async () => {
    const { id } = await addNote(biz.id, 'puerta 80 por 2.10, muro 15', { customer: 'Lupita', address: 'Hidalgo 12' })
    await addNote(biz.id, 'Comprar brocas')
    const [r, l] = await addShoppingLines(biz.id, ['Resistol', 'Lija'], { supplier: 'Tableros' })
    await changeShop([l], { done: new Date().toISOString() })
    expect((await lee('buscar', { texto: 'lupita' })).content).toContain(`[nota ${id.slice(0, 8)}] Lupita · Puerta`)
    expect((await lee('buscar', { texto: 'resistol', tipos: ['compra'] }, beto)).content).toContain(`[compra ${r.slice(0, 8)}] Resistol · Tableros · falta comprar`)
    const v = await lee('ver', { tipo: 'nota', id: id.slice(0, 8) }, beto)
    expect(v.content).toMatch(/Dirección: Hidalgo 12[\s\S]*Ancho[^,]* 80 cm[\s\S]*Escrito: «puerta 80/)
    expect((await lee('listar', { que: 'notas', estado: 'libres' })).content).toMatch(/Notas \(libres\): 1\.[\s\S]*Comprar brocas/)
    expect((await lee('listar', { que: 'por_comprar' })).content).toMatch(/: 1\.[\s\S]*Resistol/)
    expect((await lee('listar', { que: 'por_comprar', estado: 'compradas' })).content).toMatch(/: 1\.[\s\S]*Lija/)
    expect((await lee('listar', { que: 'por_comprar', estado: 'todas' })).content).toContain(': 2.')
    expect((await lee('ver', { tipo: 'nota', id: 'zzz' })).is_error).toBe(true)
  })
  it('lo que ofrece el servidor es lo que el teléfono sabe leer', () => {
    const p = (name: string) => toolsV2(['owner']).find((t) => t.name === name)!.input_schema.properties as Record<string, { enum: string[] }>
    expect(p('ver').tipo.enum).toEqual(TIPOS)
    expect(p('listar').que.enum).toEqual(Object.keys(ESTADOS))
  })
})
