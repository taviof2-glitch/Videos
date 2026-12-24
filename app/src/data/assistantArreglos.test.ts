// Los 20 problemas que se encontraron al probar la etapa 3 del asistente: cada uno con su caso, para que no regresen.
import { beforeEach, describe, expect, it } from 'vitest'
import { createAppointment, getAppointment, updateAppointment } from './agenda'
import { agregar, confirmables, confirmar, corregir, deshacer, nuevoLote, paraLeer, repasar, type Lote } from './assistantBatch'
import { listShifts, saveShift, saveWorker } from './attendance'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { addDays, dayKey } from './dates'
import { db } from './db'
import { addPayment, contactBalance } from './debts'
import { addNote, addShoppingLines, planAppend } from './apuntes'
import { getNote, listNotes, newNote, applyPhrase, saveNote, type NoteRow } from './notes'
import { changeShop, listShop } from './shoppingNotes'
import { createProduct } from './products'
import { createQuote, getQuote } from './quotes'
import { SOLO_OWNER, type Actor } from './team'
import { createExpense, createSale } from './transactions'
import { restoreTrash } from './trash'
import type { Business, Transaction } from './types'

let biz: Business, lote: Lote, hoy: string
const pon = async (type: string, x: object, actor: Actor = SOLO_OWNER) => { const r = await agregar(lote, { type, ...x }, biz, actor); lote = r.lote; return r.paso }
const confirma = async () => (lote = await confirmar(lote, confirmables(lote), biz, SOLO_OWNER, () => undefined))
const conSi = async () => { const r = await repasar(lote, biz, SOLO_OWNER); lote = r.lote; return paraLeer(r.lote, r.preps, biz) }
const deshaz = async () => { const r = await deshacer(lote, biz, SOLO_OWNER); lote = r.lote; return r }
const nuevo = () => { lote = nuevoLote(biz.id) }
const ultimo = () => lote.pasos.at(-1)!
const txn = async (id: string) => (await db.txn.get(id)) as Transaction

const CITA = { cita: '', cita_id: '', tipo: '', fecha: '', hora: '', cliente: '', cliente_id: '', titulo: '', direccion: '', nota: '' }
const VENTA = { venta: '', venta_id: '', monto: -1, concepto: '', fecha: '', metodo: '', cliente: '', cliente_id: '', pago: '', vence: '' }
const GASTO = { gasto: '', gasto_id: '', monto: -1, concepto: '', fecha: '', metodo: '', categoria: '', proveedor: '', proveedor_id: '', obra: '', pago: '', vence: '' }
const ABONO = { abono: '', abono_id: '', monto: -1, fecha: '', metodo: '' }
const COTI = { cotizacion: '', cotizacion_id: '', titulo: '', cliente: '', cliente_id: '', vence: '', anticipo: -1, notas: '' }
const HORAS = { trabajador: 'Chuy', trabajador_id: '', dia: '', hora: '', hora_salida: '', comida_min: -1, turno_id: '' }
const borra = (que: string, cual: string, id = '') => pon('borrar', { que, cual, id })
const espera = () => new Promise((r) => setTimeout(r, 3))
const cliente = (name: string) => createContact(biz.id, 'customer', { name })
const cotiza = (contactId: string, title = 'Clóset') => createQuote(biz.id, { contactId, title, validUntil: addDays(hoy, 15), taxRate: 0, advanceCents: 100_000, notes: 'Entrega en 3 semanas', items: [{ name: 'Clóset', unit: 'pieza', quantity: 1, unitPriceCents: 400_000 }] })

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' }); hoy = dayKey(new Date(), biz.timezone); nuevo()
})

const vende = (contactId: string | undefined, cents: number, concept = '', credit = false, dia = 0) => createSale(biz.id, { items: [], amountCents: cents, concept, credit, contactId, paymentMethod: 'cash', date: `${addDays(hoy, dia)}T12:00:00.000Z` })
const gasta = (contactId: string | undefined, cents: number, concept = '') => createExpense(biz.id, { amountCents: cents, concept, contactId, paymentMethod: 'cash' })
const opciones = () => ultimo().escoger?.opciones ?? []
const escoge = async (id: string) => { lote = (await corregir(lote, ultimo().id, [{ campo: ultimo().escoger!.campo, valor: id }], biz, SOLO_OWNER)).lote }
const vivas = async () => (await db.txn.toArray()).filter((t) => !t.deletedAt)
const reparto = async () => Object.fromEntries((await db.payment.toArray()).filter((p) => !p.deletedAt).map((p) => [p.transactionId, p.amountCents]))
const nota = async (id: string) => (await getNote(biz.id, id)) as NoteRow

describe('un nombre que es de varios siempre pregunta (1, 9)', () => {
  it('ventas: «Lupita» con una sin concepto y otra con él; «Lupita repisa» ya dice cuál', async () => {
    const c = await cliente('Lupita'), a = await vende(c.id, 50_000), b = await vende(c.id, 90_000, 'Repisa')
    for (const f of [() => pon('corregir_venta', { ...VENTA, venta: 'Lupita', concepto: 'Mesa' }), () => borra('venta', 'Lupita')]) {
      await f(); expect(opciones().map((o) => o.id).sort()).toEqual([a.id, b.id].sort()); expect(confirmables(lote)).toEqual([]); nuevo()
    }
    expect((await pon('corregir_venta', { ...VENTA, venta: 'Lupita repisa', monto: 950 })).lineas.join()).toContain('Repisa')
  })
  it('«900» es el nombre de una y el monto de otra', async () => {
    const a = await vende(undefined, 70_000, 'Mesa 900'), b = await vende(undefined, 90_000, 'Repisa')
    await pon('corregir_venta', { ...VENTA, venta: '900', concepto: 'Otra cosa' })
    expect(opciones().map((o) => o.id).sort()).toEqual([a.id, b.id].sort())
  })
  it('gastos: «Gasolina» y «Gasolina camioneta»; los de un proveedor, uno sin concepto', async () => {
    await gasta(undefined, 30_000, 'Gasolina'); await gasta(undefined, 40_000, 'Gasolina camioneta')
    await pon('corregir_gasto', { ...GASTO, gasto: 'Gasolina', monto: 350 }); expect(opciones()).toHaveLength(2); nuevo()
    const m = await createContact(biz.id, 'supplier', { name: 'Maderas' }); await gasta(m.id, 10_000); await gasta(m.id, 20_000, 'MDF')
    await borra('gasto', 'Maderas'); expect(opciones()).toHaveLength(2)
  })
  it('cotizaciones: una con título y otra sin él', async () => {
    const c = await cliente('Lupita'); await cotiza(c.id, ''); await cotiza(c.id, 'Clóset')
    await pon('cambiar_cotizacion', { ...COTI, cotizacion: 'Lupita', titulo: 'Cocina' }); expect(opciones()).toHaveLength(2); nuevo()
    await borra('cotizacion', 'Lupita'); expect(opciones()).toHaveLength(2)
  })
  it('notas: la libre y la de medidas de Lupita, al agregar y al borrar', async () => {
    const c = await cliente('Lupita Gómez'), a = await addNote(biz.id, 'quiere jaladera negra', { customer: 'Lupita Gómez', contactId: c.id, kind: 'libre' }), b = await addNote(biz.id, 'puerta 80 por 2.10', { customer: 'Lupita Gómez', contactId: c.id })
    await pon('agregar_nota', { nota: 'Lupita Gómez', nota_id: '', texto: 'muro 15' }); expect(opciones().map((o) => o.id).sort()).toEqual([a.id, b.id].sort()); nuevo()
    await borra('nota', 'Lupita'); expect(opciones().map((o) => o.id).sort()).toEqual([a.id, b.id].sort())
  })
})

describe('deshacer no duplica ni inventa', () => {
  it('lo borrado que ya se recuperó en la Papelera no se recupera otra vez (2)', async () => {
    const c = await cliente('Lupita Gómez'), q = await cotiza(c.id), a = await createAppointment(biz.id, { kind: 'medir', date: addDays(hoy, 3), title: '', address: '', note: '', contactId: c.id }), d = await cliente('Pedro Ruiz')
    for (const [que, tipo, id, tabla] of [['cotizacion', 'quote', q.id, 'quote'], ['cita', 'appointment', a.id, 'appointment'], ['cliente', 'contact', d.id, 'contact']] as const) {
      nuevo(); await borra(que, '', id); await confirma(); expect(ultimo().estado).toBe('hecho')
      await restoreTrash(biz.id, tipo, id)
      const antes = (await db.table(tabla).toArray()).length
      const r = await deshaz()
      expect(r.hechos).toHaveLength(0)
      expect(await db.table(tabla).toArray()).toHaveLength(antes)
      await expect(restoreTrash(biz.id, tipo, id)).rejects.toThrow('ya se recuperó')
    }
  })
  it('hecho y borrado en la misma plática: deshacer no deja nada (3)', async () => {
    const p = await createProduct(biz.id, { name: 'Jaladera', priceCents: 10_000, costCents: 5_000, stock: 10, minStock: 0 })
    await pon('gasto', { concepto: 'Lija', monto: 200, categoria: '', proveedor: '', proveedor_id: '', pago: 'contado', metodo: 'efectivo' }); await confirma()
    await borra('gasto', 'Lija'); await confirma()
    expect(lote.pasos.map((x) => x.estado)).toEqual(['hecho', 'hecho'])
    expect((await deshaz()).hechos).toHaveLength(2); expect(await vivas()).toEqual([])
    nuevo()
    await pon('venta', { cliente: '', cliente_id: '', telefono: '', productos: [{ nombre: 'Jaladera', cantidad: 2, precio: 100 }], pago: 'contado', metodo: 'efectivo', anticipo: 0, encargo: false }); await confirma()
    expect(ultimo().estado).toBe('hecho'); expect((await db.product.get(p.id))!.stock).toBe(8)
    await borra('venta', '', ultimo().creado!.id); await confirma()
    expect((await deshaz()).hechos).toHaveLength(2)
    expect(await vivas()).toEqual([]); expect((await db.product.get(p.id))!.stock).toBe(10)
  })
  it('guardado y corregido, dos correcciones o dos cambios de una cita: regresa hasta el principio (5)', async () => {
    const t = await vende(undefined, 50_000, 'Mesa')
    await pon('corregir_venta', { ...VENTA, venta_id: t.id, monto: 600 }); await confirma(); await espera()
    await pon('corregir_venta', { ...VENTA, venta_id: t.id, monto: 700 }); await confirma(); await espera()
    expect((await txn(t.id)).amountCents).toBe(70_000)
    expect((await deshaz()).hechos).toHaveLength(2); expect((await txn(t.id)).amountCents).toBe(50_000)
    nuevo()
    const a = await createAppointment(biz.id, { kind: 'medir', date: addDays(hoy, 3), time: '10:00', title: 'Medir', address: '', note: '' })
    for (const hora of ['11:00', '12:00']) { await pon('cambiar_cita', { ...CITA, cita_id: a.id, hora }); await confirma(); await espera() }
    await deshaz(); expect((await getAppointment(a.id))!.time).toBe('10:00')
    nuevo()
    await pon('gasto', { concepto: 'Lija', monto: 200, categoria: '', proveedor: '', proveedor_id: '', pago: 'contado', metodo: 'efectivo' }); await confirma(); await espera()
    await pon('corregir_gasto', { ...GASTO, gasto: 'Lija', monto: 250 }); await confirma()
    expect((await deshaz()).hechos).toHaveLength(2); expect((await vivas()).map((x) => x.concept)).toEqual(['Mesa'])
  })
  it('si alguien la cambió entre una corrección y otra, eso no se pisa', async () => {
    const a = await createAppointment(biz.id, { kind: 'medir', date: addDays(hoy, 3), time: '10:00', title: 'Medir', address: '', note: '' })
    await pon('cambiar_cita', { ...CITA, cita_id: a.id, hora: '11:00' }); await confirma(); await espera()
    const c = (await getAppointment(a.id))!; await updateAppointment(a.id, { ...c, note: 'De otro' }); await espera()
    await pon('cambiar_cita', { ...CITA, cita_id: a.id, hora: '12:00' }); await confirma()
    const r = await deshaz(); expect(r.hechos).toHaveLength(1)
    expect(await getAppointment(a.id)).toMatchObject({ time: '11:00', note: 'De otro' })
  })
  it('la venta de una cotización se sigue igualando con ella (6)', async () => {
    const c = await cliente('Lupita Gómez'), q = await cotiza(c.id), v = await createSale(biz.id, { items: [], amountCents: 400_000, concept: 'Clóset', credit: true, contactId: c.id, paymentMethod: 'cash', fromQuote: q.id })
    await db.txn.update(v.id, { saleApart: undefined })
    const antes = await txn(v.id)
    await pon('corregir_venta', { ...VENTA, venta_id: v.id, concepto: 'Otro nombre' }); await confirma(); expect(ultimo().estado).toBe('hecho')
    await deshaz()
    expect(await txn(v.id)).toMatchObject({ concept: 'Clóset', fromQuote: antes.fromQuote }); expect((await txn(v.id)).saleApart).toBeFalsy()
  })
})

describe('un abono corregido no se cambia de deuda (4)', () => {
  it('sube: dice a dónde se va lo demás, y deshacer lo deja como estaba', async () => {
    const c = await cliente('Pedro'), vieja = await vende(c.id, 100_000, 'Vieja', true, -9), mesa = await vende(c.id, 100_000, 'Mesa', true, -1)
    await addPayment(c.id, 50_000, { transactionId: mesa.id })
    const p = await pon('corregir_abono', { ...ABONO, abono: 'Pedro', monto: 1500 })
    expect(p.lineas.join('|')).toMatch(/Mesa.*500.*1,000/); expect(p.lineas.join('|')).toMatch(/Vieja.*0.*500/)
    await confirma(); expect(await reparto()).toEqual({ [mesa.id]: 100_000, [vieja.id]: 50_000 })
    expect((await deshaz()).hechos).toHaveLength(1); expect(await reparto()).toEqual({ [mesa.id]: 50_000 })
  })
  it('baja con una deuda más vieja apuntada después: esa no se toca', async () => {
    const c = await cliente('Pedro'), a = await vende(c.id, 100_000, 'A', true, -5), b = await vende(c.id, 100_000, 'B', true, -4)
    await addPayment(c.id, 150_000)
    const vieja = await vende(c.id, 100_000, 'Olvidada', true, -20)
    await pon('corregir_abono', { ...ABONO, abono: 'Pedro', monto: 1400 }); await confirma()
    expect(await reparto()).toEqual({ [a.id]: 100_000, [b.id]: 40_000 }); expect(await reparto()).not.toHaveProperty(vieja.id)
    await deshaz(); expect(await reparto()).toEqual({ [a.id]: 100_000, [b.id]: 50_000 })
  })
  it('dos correcciones del mismo abono se deshacen las dos', async () => {
    const c = await cliente('Pedro'); await vende(c.id, 200_000, 'Mesa', true, -1)
    await addPayment(c.id, 50_000)
    for (const monto of [600, 700]) { await pon('corregir_abono', { ...ABONO, abono: 'Pedro', monto }); await confirma(); await espera() }
    expect((await deshaz()).hechos).toHaveLength(2); expect(Object.values(await reparto())).toEqual([50_000]); expect(await contactBalance(c.id)).toBe(150_000)
  })
})

describe('horas (7, 18)', () => {
  const dia = () => addDays(hoy, -1), turno = (x: object) => pon('asistencia', { ...HORAS, que: 'turno', dia: dia(), ...x })
  beforeEach(async () => { const w = await saveWorker(biz.id, { name: 'Chuy Pérez', rateCents: 6_000, active: true }); await saveShift(biz.id, { workerId: w.id, day: dia(), in: '08:00', out: '13:00' }) })
  it('otro turno el mismo día no reemplaza al primero sin preguntar', async () => {
    await turno({ hora: '15:00', hora_salida: '19:00' })
    expect(opciones()).toHaveLength(2); expect(confirmables(lote)).toEqual([])
    await escoge(opciones().at(-1)!.id); expect(ultimo().lineas.join('|')).toContain('Ese día ya tiene: 8:00')
    await confirma(); expect((await listShifts(biz.id)).map((s) => s.in).sort()).toEqual(['08:00', '15:00'])
    await deshaz(); expect((await listShifts(biz.id)).map((s) => s.in)).toEqual(['08:00'])
  })
  it('también se puede corregir el que ya está; si se enciman, es corrección', async () => {
    await turno({ hora: '15:00', hora_salida: '19:00' }); await escoge(opciones()[0].id)
    expect(ultimo().lineas).toEqual(expect.arrayContaining([expect.stringMatching(/^Antes: 8:00.* a 1:00/), expect.stringMatching(/^Queda: 3:00.* a 7:00/)])); nuevo()
    await turno({ hora: '09:00', hora_salida: '07:00' }); expect(ultimo().escoger).toBeUndefined(); expect(ultimo().lineas.join()).toContain('Queda: 9:00')
  })
})

describe('lo que no se puede, se dice antes (8, 12, 14, 20)', () => {
  it('una venta con abonos no pasa a un cliente nuevo, ni lo deja dado de alta', async () => {
    const c = await cliente('Pedro'), t = await vende(c.id, 100_000, 'Mesa', true); await addPayment(c.id, 50_000)
    await expect(pon('corregir_venta', { ...VENTA, venta_id: t.id, cliente: 'Ramiro Nuevo', cliente_id: 'nuevo' })).rejects.toThrow('abonos')
    const m = await createContact(biz.id, 'supplier', { name: 'Maderas' }), g = await createExpense(biz.id, { amountCents: 100_000, concept: 'MDF', contactId: m.id, credit: true, paymentMethod: 'cash' })
    await addPayment(m.id, 50_000)
    await expect(pon('corregir_gasto', { ...GASTO, gasto_id: g.id, proveedor: 'Otra Maderería', proveedor_id: 'nuevo' })).rejects.toThrow('abonos')
    expect((await db.contact.toArray()).map((x) => x.name).sort()).toEqual(['Maderas', 'Pedro'])
  })
  it('sin decir qué, no se supone', async () => {
    await cliente('Lupita')
    await expect(pon('borrar', { cual: 'Lupita', id: '' })).rejects.toThrow('Falta decir «que»')
    await expect(pon('asistencia', { ...HORAS })).rejects.toThrow('Falta decir «que»')
    await expect(pon('marcar_compras', { cuales: ['pijas'], gasto_aparte: false })).rejects.toThrow('Falta decir «que»')
  })
  it('una pantalla que esta versión no tiene pide actualizar', async () => {
    await expect(pon('abrir_pantalla', { pantalla: 'del_futuro', motivo: '' })).rejects.toThrow('Actualiza la app')
    expect((await pon('abrir_pantalla', { pantalla: 'papelera', motivo: '' })).estado).not.toBe('quitado')
  })
  it('los textos dicen lo que es', async () => {
    await createContact(biz.id, 'supplier', { name: 'Maderas' })
    expect((await borra('proveedor', 'Maderas')).peligro!.arrastra.join()).toContain('Sus compras y gastos se conservan'); nuevo()
    await expect(pon('cambiar_cita', { ...CITA, hora: '10:00' })).rejects.toThrow('Dime cuál es la cita: de quién es, de qué o de qué día.')
    await expect(pon('recuperar', { cual: '', id: '' })).rejects.toThrow('Dime qué quieres recuperar de la Papelera.')
  })
})

describe('las notas de una cita y de una cotización no se pierden (10)', () => {
  const cita = () => createAppointment(biz.id, { kind: 'medir', date: addDays(hoy, 3), time: '10:00', title: 'Clóset', address: '', note: 'Tocar fuerte\nPerro bravo' })
  it('sumarle algo conserva todo y sirve con «sí»', async () => {
    const a = await cita(); await pon('cambiar_cita', { ...CITA, cita_id: a.id, nota_agregar: 'Trae llave' })
    expect((await conSi())?.ids).toHaveLength(1); await confirma()
    expect((await getAppointment(a.id))!.note).toBe('Tocar fuerte\nPerro bravo\nTrae llave')
    await deshaz(); expect((await getAppointment(a.id))!.note).toBe('Tocar fuerte\nPerro bravo'); nuevo()
    const q = await cotiza((await cliente('Lupita')).id); await pon('cambiar_cotizacion', { ...COTI, cotizacion_id: q.id, notas_agregar: 'Sin flete' }); await confirma()
    expect((await getQuote(q.id))!.notes).toBe('Entrega en 3 semanas\nSin flete')
  })
  it('lo que leyó el asistente, recortado o tapado, no se guarda; reemplazar pide el dedo', async () => {
    const a = await cita(), q = await cotiza((await cliente('Lupita')).id)
    for (const nota of ['…bravo / trae llave', 'Clave [oculto]']) {
      await expect(pon('cambiar_cita', { ...CITA, cita_id: a.id, nota })).rejects.toThrow('nota_agregar')
      await expect(pon('cambiar_cotizacion', { ...COTI, cotizacion_id: q.id, notas: nota })).rejects.toThrow('notas_agregar')
    }
    expect((await pon('cambiar_cita', { ...CITA, cita_id: a.id, nota: 'Trae llave' })).soloDedo).toBe(true); nuevo()
    expect((await pon('cambiar_cotizacion', { ...COTI, cotizacion_id: q.id, notas: '-' })).soloDedo).toBe(true); nuevo()
    await pon('cambiar_cita', { ...CITA, cita_id: a.id, nota: 'Tocar fuerte / Perro bravo / Trae llave' })
    expect(ultimo().soloDedo).toBeUndefined(); await confirma(); expect((await getAppointment(a.id))!.note).toBe('Tocar fuerte\nPerro bravo / Trae llave')
  })
})

describe('si cambió después de leerla, se vuelve a leer (11)', () => {
  it('lo que no se ve en la tarjeta también cuenta para el «sí»', async () => {
    const a = await createAppointment(biz.id, { kind: 'medir', date: addDays(hoy, 3), time: '10:00', title: 'Clóset', address: '', note: '' })
    await pon('cambiar_cita', { ...CITA, cita_id: a.id, hora: '11:00' })
    const uno = await conSi(); await espera()
    await updateAppointment(a.id, { ...(await getAppointment(a.id))!, note: 'De otro teléfono' })
    expect((await conSi())!.huella).not.toBe(uno!.huella)
  })
  it('una nota y un renglón por comprar', async () => {
    const { id } = await addNote(biz.id, 'puerta 80 por 2.10'); await pon('agregar_nota', { nota: '', nota_id: id, texto: 'jaladera negra' })
    const uno = await conSi(), n = await nota(id); await saveNote(biz.id, { ...n, address: 'Hidalgo 12' }, n)
    expect((await conSi())!.huella).not.toBe(uno!.huella)
    nuevo(); const [l] = await addShoppingLines(biz.id, ['Pijas']); await pon('marcar_compras', { que: 'comprado', cuales: [l], gasto_aparte: false })
    const v = ultimo().visto; await changeShop([l], { supplier: 'Truper' }); await conSi()
    expect(v).toBeTruthy(); expect(ultimo().visto).not.toBe(v); expect(await listShop(biz.id)).toHaveLength(1)
  })
})

describe('corregir medidas (15, 16)', () => {
  const con = (...frases: string[]) => frases.reduce((n, f) => applyPhrase(n, f).note, newNote('medidas'))
  it('la pieza que ya está se corrige; no se hace otra', async () => {
    for (const t of ['la puerta es de 90 de ancho', 'puerta ancho 90', 'corrige la puerta, son 90 de ancho', 'puerta 90 por 210', 'la primera puerta es de 90 de ancho']) {
      const p = planAppend(con('puerta 80 por 2.10', 'clóset ancho 200'), t)
      expect(p.note.pieces, t).toHaveLength(2); expect(p.note.pieces[0].mm, t).toMatchObject({ ancho: 900, alto: 2100 }); expect(p.corrects, t).toBe(true)
    }
    const { id } = await addNote(biz.id, 'puerta 80 por 2.10'); const p = await pon('agregar_nota', { nota: '', nota_id: id, texto: 'puerta 90 por 210' })
    expect(p.soloDedo).toBe(true); expect(p.lineas.join('|')).toContain('de 80 cm a 90 cm')
    await confirma(); expect((await nota(id)).pieces).toHaveLength(1); expect(await listNotes(biz.id)).toHaveLength(1)
  })
  it('si dicen que es otra, es otra; con dos y sin decir cuál, se revisa', () => {
    for (const t of ['otra puerta de 70 por 2.10', 'agrégale una puerta de 70 por 200', 'segunda puerta 70 por 200', 'puerta nueva 70 por 200']) {
      const p = planAppend(con('puerta 80 por 2.10'), t)
      expect(p.note.pieces, t).toHaveLength(2); expect(p.note.pieces[0].mm.ancho, t).toBe(800)
    }
    const dos = con('puerta 80 por 2.10', 'puerta 70 por 2.10'); expect(dos.pieces).toHaveLength(2)
    expect(planAppend(dos, 'la puerta es de 90 de ancho').warnings.join()).toContain('no dijiste cuál')
    const s = planAppend(dos, 'la puerta 2 es de 90 de ancho'); expect(s.note.pieces.map((p) => p.mm.ancho)).toEqual([800, 900]); expect(s.corrects).toBe(true)
  })
  it('una medida sin decir de qué, con varias piezas, se revisa', () => {
    const n = con('clóset ancho 200', 'puerta 80 por 2.10')
    for (const t of ['el muro es de 15', 'el ancho es 90']) expect(planAppend(n, t).warnings.join(), t).toContain('no dijiste de cuál')
    expect(planAppend(con('puerta 80 por 2.10'), 'el muro es de 15').warnings).toEqual([])
  })
})

describe('escoger entre muchas (13, 17, 19)', () => {
  it('cambiarle el cliente a una cita pide el dedo', async () => {
    const a = await createAppointment(biz.id, { kind: 'medir', date: addDays(hoy, 3), time: '10:00', title: 'Medir', address: '', note: '' }); await cliente('Pedro Ruiz')
    expect((await pon('cambiar_cita', { ...CITA, cita_id: a.id, cliente: 'Pedro Ruiz' })).soloDedo).toBe(true)
  })
  it('con más de ocho citas salen las más cercanas', async () => {
    const c = await cliente('Lupita'), ids: string[] = []
    for (let i = 10; i >= 1; i--) ids.unshift((await createAppointment(biz.id, { kind: 'medir', date: addDays(hoy, i), time: '10:00', title: '', address: '', note: '', contactId: c.id })).id)
    await pon('cambiar_cita', { ...CITA, cita: 'Lupita', hora: '16:00' })
    expect(opciones().map((o) => o.id)).toEqual(ids.slice(0, 8)); expect(ultimo().lineas.join()).toMatch(/2 más: dime también de qué es, qué día/)
  })
  it('dos iguales no tienen el mismo botón', async () => {
    const c = await cliente('Pedro'), a = await vende(c.id, 100_000, 'Mesa', true), b = await vende(c.id, 100_000, 'Repisa', true)
    for (const t of [a, b]) await addPayment(c.id, 50_000, { transactionId: t.id })
    await borra('abono', 'Pedro'); const et = opciones().map((o) => o.label); expect(new Set(et).size).toBe(2); expect(et.join()).toMatch(/Mesa/); expect(et.join()).toMatch(/Repisa/); nuevo()
    for (let i = 0; i < 2; i++) await createAppointment(biz.id, { kind: 'medir', date: addDays(hoy, 2), title: '', address: '', note: '', contactId: c.id })
    await borra('cita', 'Pedro'); expect(new Set(opciones().map((o) => o.label)).size).toBe(2)
  })
})
