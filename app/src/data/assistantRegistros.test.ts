// Lo ya guardado con el asistente: cambiar, corregir, borrar, recuperar, horas y pago de la semana. Mismos candados que las pantallas.
import { beforeEach, describe, expect, it } from 'vitest'
import { createAppointment, getAppointment, updateAppointment } from './agenda'
import { agregar, confirmables, confirmar, corregir, deshacer, dichoDePaso, nuevoLote, paraLeer, repasar, type Lote } from './assistantBatch'
import { listShifts, saveShift, saveWorker, type Worker } from './attendance'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { addDays, dayKey, weekStart } from './dates'
import { db } from './db'
import { addPayment, contactBalance, groupPayments, listPayments } from './debts'
import { setJobStage, startJob } from './jobs'
import { createProduct } from './products'
import { createQuote, getQuoteItems } from './quotes'
import { SOLO_OWNER, type Actor } from './team'
import { createExpense, createSale, getItems } from './transactions'
import { listTrash } from './trash'
import type { Business, Transaction } from './types'

let biz: Business, lote: Lote, hoy: string
const emp = (...permissions: Actor['permissions']): Actor => ({ id: 'x', name: 'Beto', role: 'employee', permissions })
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

describe('cambiar una cita', () => {
  const cita = async (contactId?: string, date = addDays(hoy, 3)) => createAppointment(biz.id, { kind: 'medir', date, time: '10:00', title: 'Clóset', contactId, address: 'Hidalgo 12', note: 'Tocar fuerte', alarms: [60] })
  it('dice antes y después, conserva lo demás, se guarda con «sí» y se deshace', async () => {
    const c = await cliente('Lupita Gómez'), a = await cita(c.id)
    const p = await pon('cambiar_cita', { ...CITA, cita: 'Lupita', fecha: addDays(hoy, 5), hora: '16:00' })
    expect(p.lineas).toEqual([expect.stringContaining('Lupita Gómez'), expect.stringMatching(/^Día: de .* a /), expect.stringMatching(/^Hora: de 10:00.* a 4:00/), expect.stringContaining('Avisos')])
    expect((await getAppointment(a.id))!.time).toBe('10:00')
    expect((await conSi())?.ids).toEqual(['a1'])
    await confirma()
    expect(await getAppointment(a.id)).toMatchObject({ date: addDays(hoy, 5), time: '16:00', title: 'Clóset', address: 'Hidalgo 12', note: 'Tocar fuerte', alarms: [60], contactId: c.id })
    expect(dichoDePaso(ultimo())).toMatch(/^Cita cambiada: Día: de/)
    expect((await deshaz()).hechos).toHaveLength(1)
    expect(await getAppointment(a.id)).toMatchObject({ date: addDays(hoy, 3), time: '10:00' })
  })
  it('dos de Lupita: pregunta cuál, y al escoger dice el cambio', async () => {
    const c = await cliente('Lupita Gómez'), a = await cita(c.id), b = await cita(c.id, addDays(hoy, 9))
    const p = await pon('cambiar_cita', { ...CITA, cita: 'Lupita', hora: '16:00' })
    expect(p.escoger).toMatchObject({ campo: 'cita_id' })
    expect(p.escoger!.opciones.map((o) => o.id).sort()).toEqual([a.id, b.id].sort())
    expect(confirmables(lote)).toEqual([]); expect(await conSi()).toBeUndefined()
    lote = (await corregir(lote, 'a1', [{ campo: 'cita_id', valor: p.escoger!.opciones.find((o) => o.id === b.id)!.id }], biz, SOLO_OWNER)).lote
    await confirma()
    expect([(await getAppointment(a.id))!.time, (await getAppointment(b.id))!.time]).toEqual(['10:00', '16:00'])
  })
  it('entre una que viene y una que ya pasó, es la que viene', async () => {
    const c = await cliente('Lupita Gómez'); await cita(c.id, addDays(hoy, -20)); const b = await cita(c.id)
    await pon('cambiar_cita', { ...CITA, cita: 'la cita de Lupita', hora: '16:00' }); await confirma()
    expect((await getAppointment(b.id))!.time).toBe('16:00')
  })
  it('si cambió después de ver la tarjeta, aunque no se note en ella, no se guarda', async () => {
    const a = await cita(); await pon('cambiar_cita', { ...CITA, cita_id: a.id, hora: '16:00' })
    await espera(); await updateAppointment(a.id, { ...a, note: 'Otra nota' })
    await confirma()
    expect(ultimo()).toMatchObject({ estado: 'pendiente', error: expect.any(String) })
    expect(await getAppointment(a.id)).toMatchObject({ time: '10:00', note: 'Otra nota' })
    expect(confirmables(lote)).toEqual([]); await conSi(); lote = { ...lote, pasos: lote.pasos.map((x) => ({ ...x, error: undefined })) }; await confirma()
    expect(await getAppointment(a.id)).toMatchObject({ time: '16:00', note: 'Otra nota' })
  })
  it('un guion quita; nada que cambiar o un día que no existe, error; al pasado, con el dedo', async () => {
    const a = await cita()
    expect((await pon('cambiar_cita', { ...CITA, cita_id: a.id, nota: '-' })).lineas.join()).toContain('Nota: de «Tocar fuerte» a nada')
    await confirma(); expect((await getAppointment(a.id))!.note).toBe('')
    for (const [x, e] of [[{}, 'No dijiste qué cambiar'], [{ hora: '10:00' }, 'ya está así'], [{ fecha: '2026-02-31' }, 'No entendí el día'], [{ hora: '25:00' }, 'No entendí la hora']] as const) await expect(pon('cambiar_cita', { ...CITA, cita_id: a.id, ...x })).rejects.toThrow(e)
    await expect(pon('cambiar_cita', { ...CITA, cita: 'Pedro', hora: '11:00' })).rejects.toThrow('No encontré')
    nuevo(); expect((await pon('cambiar_cita', { ...CITA, cita_id: a.id, fecha: addDays(hoy, -2) })).soloDedo).toBe(true)
  })
})

describe('corregir una venta', () => {
  it('monto y fecha, con antes y después; lo demás se queda y se deshace', async () => {
    const c = await cliente('Lupita Gómez'), v = await createSale(biz.id, { amountCents: 90_000, concept: 'Repisa', paymentMethod: 'cash', contactId: c.id })
    const p = await pon('corregir_venta', { ...VENTA, venta: 'Lupita', monto: 850, metodo: 'transferencia' })
    expect(p.lineas).toEqual([expect.stringContaining('Repisa'), 'Total: de $900.00 a $850.00', 'Forma de pago: de efectivo a transferencia'])
    expect((await conSi())?.ids).toEqual(['a1'])
    await confirma()
    expect(await txn(v.id)).toMatchObject({ amountCents: 85_000, paymentMethod: 'transfer', concept: 'Repisa', contactId: c.id, status: 'paid' })
    await deshaz()
    expect(await txn(v.id)).toMatchObject({ amountCents: 90_000, paymentMethod: 'cash' })
  })
  it('un producto: cambia su precio y no toca el inventario; con varios, se hace en la pantalla', async () => {
    const x = await createProduct(biz.id, { name: 'Repisa', priceCents: 50_000, costCents: 20_000, stock: 10 } as never), item = { productId: x.id, name: 'Repisa', quantity: 2, unitPriceCents: 50_000, unitCostCents: 20_000 }
    const v = await createSale(biz.id, { items: [item], paymentMethod: 'cash' }), stock = (await db.product.get(x.id))!.stock
    expect((await pon('corregir_venta', { ...VENTA, venta_id: v.id, monto: 900 })).lineas).toContain('Cada pieza queda en $450.00')
    await confirma()
    expect((await getItems(v.id))[0]).toMatchObject({ quantity: 2, unitPriceCents: 45_000, unitCostCents: 20_000 })
    expect((await db.product.get(x.id))!.stock).toBe(stock)
    const w = await createSale(biz.id, { items: [item, { name: 'Flete', quantity: 1, unitPriceCents: 10_000, unitCostCents: 0 }], paymentMethod: 'cash' })
    const p = await pon('corregir_venta', { ...VENTA, venta_id: w.id, monto: 900 })
    expect(p.open?.href).toBe(`/venta/${w.id}/editar`); expect(p.lineas.join()).toContain('varios productos')
    expect(confirmables(lote)).toEqual([])
  })
  it('más de $5,000,.00 otro cliente o pasarla a fiada: siempre con el dedo', async () => {
    const c = await cliente('Pedro Ruiz'), v = await createSale(biz.id, { amountCents: 90_000, concept: 'Repisa', paymentMethod: 'cash', contactId: c.id })
    for (const x of [{ monto: 5001 }, { cliente: 'Nuevo Señor' }, { pago: 'fiado' }]) {
      nuevo(); expect((await pon('corregir_venta', { ...VENTA, venta_id: v.id, ...x })).soloDedo).toBe(true)
      expect(await conSi()).toBeUndefined()
    }
    const g = await createSale(biz.id, { amountCents: 900_000, concept: 'Cocina', paymentMethod: 'cash' })
    nuevo(); expect((await pon('corregir_venta', { ...VENTA, venta_id: g.id, monto: 100 })).soloDedo).toBe(true)
  })
  it('con factura o con abonos de más no se guarda: lleva a la pantalla o dice por qué', async () => {
    const c = await cliente('Lupita'), v = await createSale(biz.id, { amountCents: 90_000, concept: 'Repisa', paymentMethod: 'cash', contactId: c.id, credit: true })
    await addPayment(c.id, 50_000, { method: 'cash' })
    await expect(pon('corregir_venta', { ...VENTA, venta_id: v.id, monto: 400 })).rejects.toThrow()
    await db.txn.update(v.id, { invoice: { id: 'f', uuid: 'u' } } as never)
    for (const p of [await pon('corregir_venta', { ...VENTA, venta_id: v.id, monto: 1000 }), await borra('venta', '', v.id)]) { expect(p.open?.href).toBe(`/venta/${v.id}`); expect(p.lineas.join()).toMatch(/factura/i) }
  })
  it('sin permiso de corregir dinero no se puede; por monto dicho sí la encuentra', async () => {
    const v = await createSale(biz.id, { amountCents: 90_000, concept: 'Repisa', paymentMethod: 'cash' })
    for (const [t, x] of [['corregir_venta', { ...VENTA, venta_id: v.id, monto: 5 }], ['borrar', { que: 'venta', cual: '', id: v.id }], ['corregir_abono', ABONO]] as const) await expect(pon(t, x, emp('expenses'))).rejects.toThrow('No tienes permiso')
    expect((await pon('corregir_venta', { ...VENTA, venta: '900 pesos', monto: 800 }, emp('void'))).lineas[1]).toBe('Total: de $900.00 a $800.00')
  })
})

describe('corregir un gasto', () => {
  it('monto, categoría y obra; conserva lo demás y se deshace', async () => {
    const c = await cliente('Lupita Gómez'), q = await cotiza(c.id); await startJob(q.id)
    const g = await createExpense(biz.id, { amountCents: 60_000, concept: 'Pijas', paymentMethod: 'cash' })
    const p = await pon('corregir_gasto', { ...GASTO, gasto: 'pijas', monto: 500, categoria: 'Tornillería rara', obra: 'Lupita' })
    expect(p.lineas).toEqual(expect.arrayContaining(['Monto: de $600.00 a $500.00', 'Categoría: de ninguna a Tornillería rara (nueva)', expect.stringMatching(/^Obra: de ninguna a .*Lupita/)]))
    await confirma()
    expect(await txn(g.id)).toMatchObject({ amountCents: 50_000, concept: 'Pijas', jobId: q.id, categoryId: expect.any(String) })
    await deshaz()
    expect(await txn(g.id)).toMatchObject({ amountCents: 60_000, concept: 'Pijas' })
    expect((await txn(g.id)).jobId).toBeUndefined()
  })
  it('sin permiso de gastos, ni corregir ni borrar', async () => {
    const g = await createExpense(biz.id, { amountCents: 60_000, concept: 'Pijas', paymentMethod: 'cash' })
    await expect(pon('corregir_gasto', { ...GASTO, gasto_id: g.id, monto: 1 }, emp('void'))).rejects.toThrow('No tienes permiso')
    await expect(pon('borrar', { que: 'gasto', cual: '', id: g.id }, emp('void'))).rejects.toThrow('No tienes permiso')
  })
})

describe('corregir y borrar un abono', () => {
  const debe = async () => { const c = await cliente('Lupita Gómez'); const v = await createSale(biz.id, { amountCents: 300_000, concept: 'Clóset', paymentMethod: 'cash', contactId: c.id, credit: true }); await addPayment(c.id, 100_000, { method: 'cash' }); return { c, v } }
  const abonos = async () => groupPayments(await listPayments(biz.id))
  it('el monto, con el dedo: dice el saldo, no pasa de lo que debe y se deshace', async () => {
    const { c } = await debe()
    const p = await pon('corregir_abono', { ...ABONO, abono: 'Lupita', monto: 1500 })
    expect(p.lineas).toEqual([expect.stringContaining('Abono de Lupita'), 'Monto: de $1,000.00 a $1,500.00', 'El saldo queda en $1,500.00'])
    expect(p.soloDedo).toBe(true); expect(await conSi()).toBeUndefined()
    await confirma()
    expect(await contactBalance(c.id)).toBe(150_000); expect((await abonos()).map((b) => b.amountCents)).toEqual([150_000])
    expect((await deshaz()).hechos).toHaveLength(1)
    expect(await contactBalance(c.id)).toBe(200_000); expect((await abonos()).map((b) => b.amountCents)).toEqual([100_000])
    await expect(pon('corregir_abono', { ...ABONO, abono: 'Lupita', monto: 3001 })).rejects.toThrow('$3,000.00')
  })
  it('borrarlo avisa que no se recupera y cuánto sube el saldo', async () => {
    const { c, v } = await debe()
    const p = await borra('abono', 'Lupita')
    expect(p.peligro).toEqual({ recuperable: false, arrastra: ['El saldo de Lupita Gómez sube de $2,000.00 a $3,000.00.'] })
    expect((await borra('venta', '', v.id)).lineas.join()).toContain('primero hay que anularlos')
    await confirma()
    expect(await contactBalance(c.id)).toBe(300_000)
  })
  it('un pago a proveedor solo lo encuentra quien ve gastos', async () => {
    const s = await createContact(biz.id, 'supplier', { name: 'Maderas Ruiz' }); await createExpense(biz.id, { amountCents: 50_000, concept: 'MDF', paymentMethod: 'cash', contactId: s.id, credit: true }); await addPayment(s.id, 10_000, { method: 'cash' })
    await expect(pon('corregir_abono', { ...ABONO, abono: 'Maderas', metodo: 'tarjeta' }, emp('void'))).rejects.toThrow('No encontré')
    expect((await pon('corregir_abono', { ...ABONO, abono: 'Maderas', metodo: 'tarjeta' }, emp('void', 'expenses'))).lineas[1]).toBe('Forma de pago: de efectivo a tarjeta')
  })
})

describe('cambiar una cotización', () => {
  it('cambia sus datos, no sus renglones, y se deshace', async () => {
    const c = await cliente('Lupita Gómez'), q = await cotiza(c.id)
    const p = await pon('cambiar_cotizacion', { ...COTI, cotizacion: 'Lupita', titulo: 'Clóset grande', anticipo: 2000 })
    expect(p.lineas.slice(1)).toEqual(['Título: de «Clóset» a «Clóset grande»', 'Anticipo: de $1,000.00 a $2,000.00'])
    await confirma()
    expect(await db.quote.get(q.id)).toMatchObject({ title: 'Clóset grande', advanceCents: 200_000, notes: 'Entrega en 3 semanas', totalCents: 400_000 })
    expect(await getQuoteItems(q.id)).toHaveLength(1)
    await deshaz()
    expect(await db.quote.get(q.id)).toMatchObject({ title: 'Clóset', advanceCents: 100_000 })
    await expect(pon('cambiar_cotizacion', { ...COTI, cotizacion_id: q.id, anticipo: 9000 })).rejects.toThrow('no puede superar')
  })
  it('con la obra ya en corte: ni cambiarla ni borrarla desde aquí', async () => {
    const c = await cliente('Lupita Gómez'), q = await cotiza(c.id); await startJob(q.id); await setJobStage(q.id, 'corte')
    for (const p of [await pon('cambiar_cotizacion', { ...COTI, cotizacion_id: q.id, titulo: 'X' }), await borra('cotizacion', '', q.id)]) { expect(p.open?.href).toBe(`/cotizaciones/${q.id}`); expect(p.lineas.join()).toContain('ya se empezó') }
    expect(confirmables(lote)).toEqual([])
  })
})

describe('borrar y recuperar', () => {
  it('nunca por voz; va a la Papelera, se deshace o se recupera', async () => {
    const x = await createProduct(biz.id, { name: 'Repisa', priceCents: 50_000, costCents: 0, stock: 10 } as never)
    const v = await createSale(biz.id, { items: [{ productId: x.id, name: 'Repisa', quantity: 2, unitPriceCents: 50_000, unitCostCents: 0 }], paymentMethod: 'cash' }), stock = async () => (await db.product.get(x.id))!.stock
    const vivas = async () => (await db.txn.toArray()).filter((t) => !t.deletedAt)
    const p = await borra('venta', 'repisa')
    expect(p.peligro).toEqual({ recuperable: true, arrastra: ['Los productos vuelven al inventario.'] })
    expect(await conSi()).toBeUndefined()
    await confirma(); expect((await txn(v.id)).deletedAt).toBeTruthy(); expect(await stock()).toBe(10)
    await deshaz(); const [otra] = await vivas(); expect(otra.amountCents).toBe(100_000); expect(await stock()).toBe(8)
    nuevo(); await borra('venta', '', otra.id); await confirma()
    nuevo(); const r = await pon('recuperar', { cual: 'repisa', id: '' })
    expect(r).toMatchObject({ soloDedo: true, boton: 'Sí, recuperar', titulo: 'Recuperar de la Papelera: venta' })
    expect(await conSi()).toBeUndefined()
    await confirma(); expect(await vivas()).toHaveLength(1); expect(await listTrash(biz.id)).toHaveLength(0)
  })
  it('cada cosa se borra con su permiso, y a un cliente que debe no', async () => {
    const c = await cliente('Lupita Gómez'), q = await cotiza(c.id), a = await createAppointment(biz.id, { kind: 'medir', date: hoy, title: 'x', address: '', note: '', contactId: c.id })
    await expect(pon('borrar', { que: 'producto', cual: 'x', id: '' }, emp())).rejects.toThrow('No tienes permiso')
    await expect(pon('borrar', { que: 'proveedor', cual: 'x', id: '' }, emp())).rejects.toThrow('No tienes permiso')
    await expect(pon('recuperar', { cual: 'x', id: '' }, emp('void', 'expenses', 'inventory', 'balance'))).rejects.toThrow('abrir la Papelera')
    await pon('borrar', { que: 'cotizacion', cual: 'Lupita', id: '' }, emp()); await pon('borrar', { que: 'cita', cual: 'Lupita', id: '' }, emp()); await pon('borrar', { que: 'cliente', cual: 'Lupita', id: '' }, emp())
    await confirma()
    expect([(await db.quote.get(q.id))!.deletedAt, (await getAppointment(a.id))?.deletedAt ?? 'x', (await db.contact.get(c.id))!.deletedAt].every(Boolean)).toBe(true)
    const d = await cliente('Pedro Ruiz'); await createSale(biz.id, { amountCents: 100, concept: 'x', paymentMethod: 'cash', contactId: d.id, credit: true })
    const p = await borra('cliente', 'Pedro')
    expect(p.lineas.join()).toContain('saldo pendiente'); expect(p.open?.href).toBe(`/clientes/${d.id}`)
  })
  it('si alguien la corrigió después de verla, no se borra', async () => {
    const v = await createSale(biz.id, { amountCents: 90_000, concept: 'Repisa', paymentMethod: 'cash' }); await borra('venta', '', v.id)
    await espera(); await db.txn.update(v.id, { updatedAt: new Date().toISOString() })
    await confirma(); expect((await txn(v.id)).deletedAt).toBeFalsy(); expect(ultimo().estado).toBe('pendiente')
  })
  it('corregir la tarjeta a otro nombre suelta el registro de antes', async () => {
    const a = await createSale(biz.id, { amountCents: 100, concept: 'Repisa', paymentMethod: 'cash' }), b = await createSale(biz.id, { amountCents: 200, concept: 'Buró', paymentMethod: 'cash' })
    await borra('venta', 'Repisa', a.id)
    lote = (await corregir(lote, 'a1', [{ campo: 'cual', valor: 'Buró' }], biz, SOLO_OWNER)).lote
    await confirma()
    expect([!!(await txn(a.id)).deletedAt, !!(await txn(b.id)).deletedAt]).toEqual([false, true])
  })
})

describe('horas del equipo y pago de la semana', () => {
  let chuy: Worker
  const lunes = () => addDays(weekStart(hoy), -7)
  beforeEach(async () => { chuy = await saveWorker(biz.id, { name: 'Chuy Pérez', rateCents: 6_000 }) })
  it('ya llegó y ya se fue: con «sí»; se deshace', async () => {
    expect((await pon('asistencia', { ...HORAS, que: 'entrada' })).lineas[1]).toBe('Entrada: a la hora en que confirmes')
    expect((await conSi())?.ids).toEqual(['a1'])
    await confirma(); expect(await listShifts(biz.id)).toMatchObject([{ workerId: chuy.id, day: hoy, in: expect.stringMatching(/^\d\d:\d\d$/) }])
    await expect(pon('asistencia', { ...HORAS, que: 'entrada' })).rejects.toThrow('ya tiene su entrada')
    await deshaz(); expect(await listShifts(biz.id)).toEqual([])
    await expect(pon('asistencia', { ...HORAS, que: 'salida' })).rejects.toThrow('no tiene una entrada abierta')
  })
  it('un turno de otro día o corregirlo: dice horas y dinero, y con el dedo', async () => {
    const dia = addDays(hoy, -1)
    const p = await pon('asistencia', { ...HORAS, que: 'turno', dia, hora: '08:00', hora_salida: '18:00', comida_min: 60 })
    expect(p.lineas.join('|')).toMatch(/60 min de comida\|Son 9 h.* = \$540/); expect(p.soloDedo).toBe(true)
    await confirma(); nuevo()
    const q = await pon('asistencia', { ...HORAS, que: 'turno', dia, hora_salida: '16:00' })
    expect(q.lineas.join('|')).toMatch(/\|Antes: 8:00.* a 6:00[^|]*60 min de comida\|Queda: 8:00.* a 4:00[^|]*\|Antes eran 9 h.*\$540.*Son 7 h.*\$420/)
    await confirma(); expect(await listShifts(biz.id)).toMatchObject([{ in: '08:00', out: '16:00', breakMin: 60 }])
    await deshaz(); expect(await listShifts(biz.id)).toMatchObject([{ out: '18:00' }])
  })
  it('falta: sin horas no hay nada que anotar; con horas las borra, en rojo', async () => {
    expect((await pon('asistencia', { ...HORAS, que: 'falta' }))).toMatchObject({ open: { href: '/horas' }, lineas: expect.arrayContaining([expect.stringContaining('no se le paga')]) })
    const dia = addDays(hoy, -1); await saveShift(biz.id, { workerId: chuy.id, day: dia, in: '08:00', out: '12:00' }); nuevo()
    expect((await pon('asistencia', { ...HORAS, que: 'falta', dia })).peligro).toEqual({ recuperable: false, arrastra: [] })
    expect(await conSi()).toBeUndefined(); await confirma(); expect(await listShifts(biz.id)).toEqual([])
    await expect(pon('asistencia', { ...HORAS, que: 'falta', dia: addDays(hoy, 1) })).rejects.toThrow('todavía no llega')
  })
  it('la semana: paga lo que dicen las horas, solo con el dedo, una vez, y se deshace', async () => {
    await saveShift(biz.id, { workerId: chuy.id, day: lunes(), in: '08:00', out: '18:00' })
    const x = { trabajador: 'Chuy', trabajador_id: '', semana: addDays(lunes(), 2), metodo: 'efectivo' }
    const p = await pon('pago_semana', x)
    expect(p).toMatchObject({ soloDedo: true, boton: 'Sí, pagar $600.00' }); expect(p.lineas[0]).toContain('$600.00 (efectivo)')
    expect(await conSi()).toBeUndefined()
    await confirma()
    const pagos = async () => (await db.txn.toArray()).filter((t) => !t.deletedAt)
    expect(await pagos()).toMatchObject([{ type: 'expense', amountCents: 60_000 }]); expect((await listShifts(biz.id))[0].paidAt).toBeTruthy()
    const [g] = await pagos()
    for (const q of [await pon('corregir_gasto', { ...GASTO, gasto_id: g.id, monto: 5 }), await borra('gasto', '', g.id)]) { expect(q.open?.href).toBe('/horas'); expect(q.lineas.join()).toContain('nómina') }
    expect((await pon('asistencia', { ...HORAS, que: 'turno', dia: lunes(), hora: '09:00' })).open?.href).toBe('/horas')
    await expect(pon('pago_semana', x)).rejects.toThrow('ya se le pagó')
    expect((await deshaz()).hechos).toHaveLength(1)
    expect(await pagos()).toEqual([]); expect((await listShifts(biz.id))[0].paidAt).toBeUndefined()
  })
  it('dos Chuy: pregunta; y solo el dueño', async () => {
    await saveWorker(biz.id, { name: 'Chuy López', rateCents: 1 })
    const p = await pon('asistencia', { ...HORAS, que: 'entrada' })
    expect(p.escoger).toMatchObject({ campo: 'trabajador_id' }); expect(p.escoger!.opciones).toHaveLength(2)
    lote = (await corregir(lote, 'a1', [{ campo: 'trabajador_id', valor: p.escoger!.opciones.find((o) => o.id === chuy.id)!.id }], biz, SOLO_OWNER)).lote
    await confirma(); expect((await listShifts(biz.id))[0].workerId).toBe(chuy.id)
    for (const [t, x] of [['asistencia', { ...HORAS, que: 'entrada' }], ['pago_semana', { trabajador: 'Chuy', trabajador_id: '', semana: '', metodo: 'efectivo' }]] as const) await expect(pon(t, x, emp('void', 'expenses', 'inventory', 'balance'))).rejects.toThrow('horas y pagos del equipo')
  })
})
