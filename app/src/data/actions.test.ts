import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prepareAction, type AppAction } from './actions'
import { balanceForRange } from './balance'
import { createBusiness } from './business'
import { createContact, deleteContact } from './contacts'
import { addDays, dayKey } from './dates'
import { db } from './db'
import { contactBalance } from './debts'
import { saveFixed } from './fixed'
import { listJobs } from './jobs'
import { createProduct } from './products'
import { createQuote, listQuotes } from './quotes'
import { createEmployee, login, setOwnerPin, SOLO_OWNER, type Actor } from './team'
import { createSale } from './transactions'
import type { Business } from './types'

let biz: Business
const fresh = async () => (await db.business.get(biz.id))!
const run = async (a: AppAction) => (await prepareAction(await fresh(), a)).run()

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' })
})

describe('acciones del asistente', () => {
  it('gasto con categoría y proveedor nuevos', async () => {
    const prep = await prepareAction(biz, { type: 'gasto', concepto: 'Hojas de melamina', monto: 2200, categoria: 'Material', proveedor: 'Maderería López', proveedor_id: '', pago: 'contado', metodo: 'efectivo' })
    expect(prep.lines.join(' ')).toContain('Proveedor nuevo: Maderería López')
    await prep.run()
    const t = (await db.txn.toArray())[0]
    expect(t).toMatchObject({ type: 'expense', amountCents: 220000, concept: 'Hojas de melamina' })
  })
  it('abono de un cliente que debe', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana Ruiz' })
    await createSale(biz.id, { amountCents: 500000, credit: true, contactId: ana.id })
    await run({ type: 'abono', nombre: 'ana ruiz', contacto_id: '', de: 'cliente', monto: 2000, metodo: 'transferencia' })
    expect(await contactBalance(ana.id)).toBe(300000)
  })
  it('cotización con cliente nuevo, y luego pasarla a obra', async () => {
    await run({ type: 'cotizacion', cliente: 'Luis', cliente_id: '', telefono: '3312345678', titulo: 'Cocina', lineas: [{ nombre: 'Cocina integral', producto_id: '', cantidad: 1, precio: 25000 }], anticipo: 12500, iva: false, vigencia_dias: 15 })
    const [q] = await listQuotes(biz.id)
    expect(q).toMatchObject({ title: 'Cocina', totalCents: 2500000, advanceCents: 1250000 })
    await run({ type: 'estado_cotizacion', numero: q.number, estado: 'obra' })
    expect((await listJobs(biz.id)).length).toBe(1)
  })
  it('mover una obra de etapa, poner fecha y marcarla liquidada', async () => {
    const c = await createContact(biz.id, 'customer', { name: 'Marta' })
    const q = await createQuote(biz.id, { contactId: c.id, validUntil: '2027-01-01', title: 'Closet', items: [{ name: 'Closet', quantity: 1, unitPriceCents: 900000 }] })
    await run({ type: 'estado_cotizacion', numero: q.number, estado: 'obra' })
    await run({ type: 'obra', referencia: 'marta', etapa: 'armado', fecha_entrega: '2026-12-15', nota: 'color nogal', liquidado: 'si' })
    const [j] = await listJobs(biz.id)
    expect(j.job).toMatchObject({ stage: 'armado', deliveryDate: '2026-12-15', note: expect.stringMatching(/^\d+ \S+ \d{4}: color nogal$/) })
    // Al pasar a obra quedó su venta por cobrar; liquidarla anota ahí el dinero.
    expect(j.sale).toMatchObject({ status: 'credit', amountCents: 900000 })
    expect((await balanceForRange(biz.id, {})).incomeCents).toBe(900000)
    expect(await contactBalance(c.id)).toBe(0)
    expect(j.balanceCents).toBe(0)
  })
  it('pago habitual del taller', async () => {
    await saveFixed(biz.id, { name: 'Renta', amountCents: 500000, freq: 'mensual', day: 1 })
    await run({ type: 'pago_taller', nombre: 'renta', monto: 0, metodo: 'transferencia' })
    expect((await db.txn.toArray())[0]).toMatchObject({ type: 'expense', amountCents: 500000 })
  })
  it('crear y cambiar productos', async () => {
    await run({ type: 'producto', nombre: 'Repisa flotante', producto_id: '', precio: 350, costo: 120, existencias: 5, sobre_pedido: '', descripcion: '80 × 25 cm' })
    const p = (await db.product.toArray())[0]
    expect(p).toMatchObject({ name: 'Repisa flotante', priceCents: 35000, stock: 5, description: '80 × 25 cm' })
    await run({ type: 'producto', nombre: 'Repisa flotante', producto_id: '', precio: 400, costo: -1, existencias: -1, sobre_pedido: 'si', descripcion: '' })
    expect(await db.product.get(p.id)).toMatchObject({ priceCents: 40000, costCents: 12000, madeToOrder: true })
  })
  it('crear un proveedor y cambiarle el teléfono', async () => {
    await run({ type: 'contacto', nombre: 'Herrajes Tepa', contacto_id: '', tipo: 'proveedor', telefono: '' })
    await run({ type: 'contacto', nombre: 'Herrajes Tepa', contacto_id: '', tipo: 'proveedor', telefono: '378 111 2233' })
    const [c] = await db.contact.toArray()
    expect(c).toMatchObject({ type: 'supplier', name: 'Herrajes Tepa', phone: '3781112233' })
  })

  it('cambiar el teléfono de un cliente no le borra dirección, cumpleaños ni quién lo recomendó', async () => {
    const c = await createContact(biz.id, 'customer', { name: 'Ana Ruiz', phone: '378 100 0000', address: 'Hidalgo 12, Centro', birthday: '05-10', referredBy: 'Doña Lupe', notes: 'Paga puntual' })
    await run({ type: 'contacto', nombre: 'Ana Ruiz', contacto_id: c.id, tipo: 'cliente', telefono: '378 222 3344' })
    expect(await db.contact.get(c.id)).toMatchObject({ phone: '3782223344', address: 'Hidalgo 12, Centro', birthday: '05-10', referredBy: 'Doña Lupe', notes: 'Paga puntual' })
  })
  it('avisa cuando no encuentra lo que se pide', async () => {
    await expect(prepareAction(biz, { type: 'abono', nombre: 'Nadie', contacto_id: '', de: 'cliente', monto: 100, metodo: 'efectivo' })).rejects.toThrow(/No encontré/)
    await expect(prepareAction(biz, { type: 'estado_cotizacion', numero: 99, estado: 'aceptada' })).rejects.toThrow(/#99/)
    await createProduct(biz.id, { name: 'Mesa', priceCents: 100 })
  })
  it('cita en la agenda y marcarla hecha', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana Ruiz' })
    const cita: AppAction = { type: 'cita', tipo: 'instalar', fecha: '2026-12-01', hora: '10:00', cliente: 'Ana Ruiz', cliente_id: '', titulo: 'Closet', direccion: 'Hidalgo 10', nota: '' }
    // La tarjeta por confirmar dice el día como se lee, no «2026-12-01».
    expect((await prepareAction(await fresh(), cita)).lines[0]).toMatch(/^Instalar · martes 1 de diciembre( de 2026)?, 10:00 a\. m\.$/)
    await run(cita)
    const [a] = await db.appointment.toArray()
    expect(a).toMatchObject({ kind: 'instalar', contactId: ana.id, address: 'Hidalgo 10', time: '10:00' })
    await run({ type: 'estado_cita', cita_id: a.id.slice(0, 8), hecha: true })
    expect((await db.appointment.get(a.id))!.done).toBe(true)
  })
  it('material, retazo, meta y precio del cotizador en línea', async () => {
    await run({ type: 'material', nombre: 'Bisagras', cambio: 0, existencia: 20, minimo: 10, unidad: 'piezas' })
    await run({ type: 'material', nombre: 'bisagras', cambio: -4, existencia: -1, minimo: -1, unidad: '' })
    expect((await fresh()).materials?.[0]).toMatchObject({ name: 'Bisagras', stock: 16, min: 10 })
    await run({ type: 'retazo', largo_mm: 400, ancho_mm: 900, grosor_mm: 16, color: 'Blanco', tipo: 'tablero' })
    expect((await fresh()).offcuts?.[0]).toMatchObject({ l: 900, a: 400, esp: 16 })
    await run({ type: 'meta_mes', monto: 80000 })
    expect((await fresh()).monthGoalCents).toBe(8000000)
    await run({ type: 'precio_linea', tipo: 'closet', precio_por_metro: 7000 })
    expect((await fresh()).leadPrices?.closet).toBe(700000)
  })
  it('mensaje y pantalla dan un botón en vez de guardar', async () => {
    await createContact(biz.id, 'customer', { name: 'Luis Pérez', phone: '3781234567' })
    const m = await prepareAction(await fresh(), { type: 'mensaje', nombre: 'Luis Pérez', contacto_id: '', telefono: '', texto: 'Hola Luis' })
    expect(m.open?.href).toContain('wa.me')
    const p = await prepareAction(await fresh(), { type: 'abrir_pantalla', pantalla: 'campanas', motivo: 'x' })
    expect(p.open).toMatchObject({ href: '/campanas', external: false })
  })
  it('obra con horas y material reales', async () => {
    await run({ type: 'cotizacion', cliente: 'Luis', cliente_id: '', telefono: '', titulo: 'Closet', lineas: [{ nombre: 'Closet', producto_id: '', cantidad: 1, precio: 10000 }], anticipo: 0, iva: false, vigencia_dias: 15 })
    const [q] = await listQuotes(biz.id)
    await run({ type: 'estado_cotizacion', numero: q.number, estado: 'obra' })
    await run({ type: 'obra', referencia: 'Closet', etapa: '', fecha_entrega: '', nota: '', liquidado: '', horas_reales: 12, material_real: 3500 })
    const [j] = await listJobs(biz.id)
    expect(j.job).toMatchObject({ realHours: 12, realMaterialCents: 350000 })
  })
  it('una cotización en $0 no se puede confirmar', async () => {
    await expect(prepareAction(await fresh(), { type: 'cotizacion', cliente: 'Luis', cliente_id: '', telefono: '', titulo: 'Clóset', lineas: [{ nombre: 'Clóset', producto_id: '', cantidad: 1, precio: 0 }], anticipo: 0, iva: false, vigencia_dias: 15 })).rejects.toThrow(/\$0/)
    expect(await listQuotes(biz.id)).toHaveLength(0)
  })
  it('algo que esta versión no conoce pide actualizar la app', async () => {
    await expect(prepareAction(await fresh(), { type: 'cosa_nueva' } as unknown as AppAction)).rejects.toThrow(/Actualiza la app/)
  })
})

const gasto = (x: object = {}) => ({ type: 'gasto', concepto: 'Lija', monto: 100, categoria: '', proveedor: '', proveedor_id: '', pago: 'contado', metodo: 'efectivo', ...x }) as AppAction
const obra = (x: object) => ({ type: 'obra', referencia: '', etapa: '', fecha_entrega: '', nota: '', liquidado: '', ...x }) as AppAction
const abono = (x: object) => ({ type: 'abono', nombre: '', contacto_id: '', de: 'cliente', monto: 100, metodo: 'efectivo', ...x }) as AppAction
const prepara = async (a: AppAction, actor?: Actor) => prepareAction(await fresh(), a, actor)
const empleado = (...permissions: Actor['permissions']): Actor => ({ id: 'e1', name: 'Beto', role: 'employee', permissions })
async function nuevaObra(cliente: string, title: string, pesos = 1000) {
  const c = await createContact(biz.id, 'customer', { name: cliente })
  const q = await createQuote(biz.id, { contactId: c.id, validUntil: '2027-01-01', title, items: [{ name: title, quantity: 1, unitPriceCents: pesos * 100 }] })
  await run({ type: 'estado_cotizacion', numero: q.number, estado: 'obra' })
  return { c, q }
}
const laObra = async (id: string) => (await listJobs(biz.id)).find((j) => j.id === id)!

describe('quién puede', () => {
  it('sin permiso no se arma la tarjeta', async () => {
    await expect(prepara(gasto(), empleado('balance'))).rejects.toThrow(/No tienes permiso/)
    await expect(prepara({ type: 'precio_linea', tipo: 'closet', precio_por_metro: 1 }, empleado('balance', 'expenses', 'inventory', 'void'))).rejects.toThrow(/No tienes permiso/)
    await expect(prepara({ type: 'contacto', nombre: 'X', contacto_id: '', tipo: 'proveedor', telefono: '' }, empleado())).rejects.toThrow(/No tienes permiso/)
    await expect(prepara(obra({ referencia: '#1', liquidado: 'si' }), empleado('balance'))).rejects.toThrow(/No tienes permiso/)
    await expect(prepara(obra({ referencia: '#1', etapa: 'liquidado' }), empleado('balance'))).rejects.toThrow(/No tienes permiso/)
    expect((await prepara(gasto(), empleado('expenses'))).permiso).toBe('expenses')
    expect((await prepara(gasto(), SOLO_OWNER)).permiso).toBe('expenses')
  })
  it('sin decir quién, cuenta quien entró con su PIN, y se revisa otra vez al confirmar', async () => {
    await setOwnerPin(biz.id, '1234')
    const e = await createEmployee(biz.id, { name: 'Beto', pin: '5678', permissions: ['balance'] })
    const p = await prepara(gasto())
    await login(biz.id, e.id, '5678')
    await expect(p.run()).rejects.toThrow(/No tienes permiso/)
    await expect(prepara(gasto())).rejects.toThrow(/No tienes permiso/)
    await db.meta.clear()
    await expect(prepara(gasto())).rejects.toThrow(/PIN/)
    expect(await db.txn.count()).toBe(0)
  })
})

describe('a quién y a cuál', () => {
  it('«#1» mueve la #1 y no la #12; vacío no mueve ninguna', async () => {
    const ids: string[] = []
    for (let i = 1; i <= 12; i++) ids.push((await nuevaObra(`Persona${String.fromCharCode(64 + i)}`, 'Closet')).q.id)
    await run(obra({ referencia: '#1', etapa: 'material' }))
    expect((await listJobs(biz.id)).filter((j) => j.job.stage === 'material').map((j) => j.id)).toEqual([ids[0]])
    await expect(prepara(obra({ referencia: '', etapa: 'material' }))).rejects.toThrow(/de qué obra/)
    await expect(prepara(obra({ referencia: '#13', etapa: 'material' }))).rejects.toThrow(/No encontré/)
  })
  it('dos Lupitas: pregunta cuál, no guarda, y con la escogida sí', async () => {
    const a = await createContact(biz.id, 'customer', { name: 'Lupita Gómez', phone: '3781112222' })
    const b = await createContact(biz.id, 'customer', { name: 'Lupita Ruiz' })
    for (const c of [a, b]) await createSale(biz.id, { amountCents: 50000, credit: true, contactId: c.id })
    const p = await prepara(abono({ nombre: 'Lupita' }))
    expect(p.escoger).toEqual({ campo: 'contacto_id', opciones: [{ id: a.id, label: 'Lupita Gómez · 3781112222' }, { id: b.id, label: 'Lupita Ruiz · sin teléfono' }] })
    await expect(p.run()).rejects.toThrow(/más de uno/)
    await run(abono({ nombre: 'Lupita', contacto_id: b.id }))
    expect([await contactBalance(a.id), await contactBalance(b.id)]).toEqual([50000, 40000])
  })
  it('al agendar también puede ser alguien nuevo', async () => {
    await createContact(biz.id, 'customer', { name: 'Lupita Gómez' })
    await createContact(biz.id, 'customer', { name: 'Lupita Ruiz' })
    const cita = { type: 'cita', tipo: 'medir', fecha: '2035-01-05', hora: '', cliente: 'Lupita', cliente_id: '', titulo: '', direccion: '', nota: '' } as AppAction
    expect((await prepara(cita)).escoger?.opciones.at(-1)).toEqual({ id: 'nuevo', label: 'Es nuevo: Lupita' })
    const p = await prepara({ ...cita, cliente_id: 'nuevo' } as AppAction)
    expect(p.lines).toContain('Cliente nuevo: Lupita')
    const r = await p.run()
    expect(await db.contact.count()).toBe(3)
    const [c] = await db.appointment.toArray()
    expect(r).toMatchObject({ creado: { tipo: 'cita', id: c.id }, deshacer: { como: 'borrar', tipo: 'cita', id: c.id }, calendario: { citaId: c.id } })
  })
  it('mal escrito encuentra al cliente y enseña lo que se dijo', async () => {
    const h = await createContact(biz.id, 'customer', { name: 'Juan Hernández' })
    await createSale(biz.id, { amountCents: 50000, credit: true, contactId: h.id })
    expect((await prepara(abono({ nombre: 'Ernandez' }))).lines[0]).toContain('Juan Hernández (dijiste «Ernandez»)')
  })
  it('un contacto o producto que solo se parece no se cambia sin preguntar', async () => {
    const c = await createContact(biz.id, 'customer', { name: 'Lupita Gómez', phone: '3781112222' })
    const p = await prepara({ type: 'contacto', nombre: 'Lupita', contacto_id: '', tipo: 'cliente', telefono: '3789998888' })
    expect(p.escoger?.opciones.map((o) => o.id)).toEqual([c.id, 'nuevo'])
    const mesa = await createProduct(biz.id, { name: 'Mesa de centro', priceCents: 100 })
    const q = await prepara({ type: 'producto', nombre: 'mesa', producto_id: '', precio: 5, costo: -1, existencias: -1, sobre_pedido: '', descripcion: '' })
    expect(q.escoger).toMatchObject({ campo: 'producto_id', opciones: [{ id: mesa.id }, { id: 'nuevo' }] })
  })
  it('material: varios que contienen la palabra se preguntan; restar a uno que no existe no crea nada', async () => {
    const mat = (nombre: string, x: object = {}) => ({ type: 'material', nombre, cambio: 0, existencia: -1, minimo: -1, unidad: '', ...x }) as AppAction
    for (const n of ['Melamina 15 mm', 'Melamina 16 mm']) await run(mat(n, { existencia: 10, unidad: 'hojas' }))
    const p = await prepara(mat('melamina', { cambio: -2 }))
    expect(p.escoger?.opciones).toHaveLength(2)
    await run(mat(p.escoger!.opciones[1].id, { cambio: -2 }))
    expect((await fresh()).materials?.map((m) => [m.name, m.stock])).toEqual([['Melamina 15 mm', 10], ['Melamina 16 mm', 8]])
    await expect(prepara(mat('Triplay', { cambio: -2 }))).rejects.toThrow(/No encontré el material/)
    await expect(prepara(mat('', { cambio: 2 }))).rejects.toThrow(/qué material/)
  })
})

describe('dinero y notas', () => {
  it('liquidar anota con qué pagaron', async () => {
    const { q, c } = await nuevaObra('Marta', 'Cocina', 9000)
    const p = await prepara(obra({ referencia: 'marta', liquidado: 'si', metodo: 'transferencia' }))
    expect(p.lines.join(' ')).toContain('$9,000.00 (transferencia)')
    expect(p.soloDedo).toBe(true)
    await p.run()
    expect(await db.payment.toArray()).toMatchObject([{ contactId: c.id, amountCents: 900000, method: 'transfer' }])
    expect((await laObra(q.id)).balanceCents).toBe(0)
  })
  it('si el saldo cambió antes de confirmar, no se guarda', async () => {
    await nuevaObra('Marta', 'Cocina', 9000)
    const p = await prepara(obra({ referencia: 'marta', liquidado: 'si' }))
    await run(abono({ nombre: 'Marta', monto: 1000 }))
    await expect(p.run()).rejects.toThrow(/cambió/)
    expect(await db.payment.count()).toBe(1)
  })
  it('dos notas quedan las dos', async () => {
    const { q } = await nuevaObra('Marta', 'Cocina')
    const p = await prepara(obra({ referencia: 'marta', nota: 'color nogal' }))
    await run(obra({ referencia: 'marta', nota: 'jaladera negra' }))
    await p.run()
    const lineas = (await laObra(q.id)).job.note!.split('\n')
    expect(lineas).toHaveLength(2)
    expect(lineas[0]).toContain('jaladera negra')
    expect(lineas[1]).toContain('color nogal')
  })
  it('gasto con fecha pasada y para una obra; se puede deshacer', async () => {
    const { q } = await nuevaObra('Marta', 'Cocina')
    const hoy = dayKey(Date.now(), biz.timezone), ayer = addDays(hoy, -1)
    const r = await run(gasto({ fecha: ayer, obra: 'cocina de Marta' }))
    const t = (await db.txn.get(r.creado!.id))!
    expect(dayKey(t.date, biz.timezone)).toBe(ayer)
    expect(t.jobId).toBe(q.id)
    expect(r.deshacer).toEqual({ como: 'borrar', tipo: 'gasto', id: t.id })
    await expect(prepara(gasto({ fecha: addDays(hoy, 1) }))).rejects.toThrow(/futura/)
    await expect(prepara(gasto({ fecha: '2026-02-31' }))).rejects.toThrow(/fecha/)
  })
  it('el abono no pasa del saldo y dice cuál es; deja con qué deshacerlo', async () => {
    const { c } = await nuevaObra('Marta', 'Cocina', 1000)
    await expect(prepara(abono({ nombre: 'Marta', monto: 1500 }))).rejects.toThrow(/\$1,000\.00/)
    const r = await run(abono({ nombre: 'Marta', monto: 500 }))
    const [pago] = await db.payment.toArray()
    expect(r).toMatchObject({ payment: { contactId: c.id, cents: 50000 }, deshacer: { como: 'abono', batchId: pago.batchId } })
  })
  it('montos grandes piden el dedo', async () => {
    expect((await prepara(gasto({ monto: 5000 }))).soloDedo).toBeUndefined()
    expect((await prepara(gasto({ monto: 5000.01 }))).soloDedo).toBe(true)
  })
  it('si el cliente se borró antes de confirmar, no se guarda', async () => {
    const c = await createContact(biz.id, 'customer', { name: 'Ana Ruiz' })
    const p = await prepara({ type: 'cita', tipo: 'medir', fecha: '2035-01-05', hora: '10:00', cliente: 'Ana Ruiz', cliente_id: '', titulo: '', direccion: '', nota: '' })
    await deleteContact(c.id)
    await expect(p.run()).rejects.toThrow(/cambió/)
    expect(await db.appointment.count()).toBe(0)
  })
  const recuerda = (o: object) => ({ type: 'cita', tipo: 'recordatorio', fecha: '2035-01-05', hora: '09:00', cliente: '', cliente_id: '', titulo: 'Llevar taquetes', direccion: '', nota: '', ...o }) as AppAction
  it('recordatorio con sus avisos: la tarjeta los dice y se guardan', async () => {
    const p = await prepara(recuerda({ avisos_minutos: [0, 1440, 0] }))
    expect(p.title).toBe('Recordatorio por confirmar')
    expect(p.lines).toContain('Avisos al agregarla a tu calendario: 1 día antes; a la hora')
    const r = await p.run()
    const [c] = await db.appointment.toArray()
    expect(c).toMatchObject({ kind: 'recordatorio', title: 'Llevar taquetes', time: '09:00', alarms: [1440, 0] })
    expect(r.calendario).toEqual({ citaId: c.id })
  })
  it('sin decir avisos van los de su tipo; vacío es ninguno', async () => {
    await run(recuerda({}))
    expect((await db.appointment.toArray())[0].alarms).toBeUndefined()
    expect((await prepara(recuerda({ avisos_minutos: null }))).lines.at(-1)).toBe('Avisos al agregarla a tu calendario: a la hora')
    const p = await prepara(recuerda({ avisos_minutos: [] }))
    expect(p.lines.at(-1)).toBe('Sin avisos')
  })
  it('avisos que no se entienden o de más: no arma la tarjeta', async () => {
    await expect(prepara(recuerda({ avisos_minutos: [-5] }))).rejects.toThrow(/cuándo avisarte/)
    await expect(prepara(recuerda({ avisos_minutos: ['60'] }))).rejects.toThrow(/cuándo avisarte/)
    await expect(prepara(recuerda({ avisos_minutos: [1, 2, 3, 4, 5, 6] }))).rejects.toThrow(/máximo 5/)
  })
  it('recordar algo de alguien que no es cliente no lo da de alta', async () => {
    const p = await prepara(recuerda({ titulo: 'Hablarle por las bisagras', cliente: 'Don Chuy' }))
    expect(p.lines.join(' ')).not.toContain('Cliente nuevo')
    await p.run()
    expect(await db.contact.count()).toBe(0)
    expect((await db.appointment.toArray())[0].title).toBe('Hablarle por las bisagras · Don Chuy')
  })
})

describe('segunda vuelta de arreglos', () => {
  const cita = (o: object) => ({ type: 'cita', tipo: 'medir', fecha: '2035-01-05', hora: '10:00', cliente: '', cliente_id: '', titulo: '', direccion: '', nota: '', ...o }) as AppAction
  const cotiza = (o: object) => ({ type: 'cotizacion', cliente: '', cliente_id: '', telefono: '', titulo: 'Closet', lineas: [{ nombre: 'Closet', producto_id: '', cantidad: 1, precio: 1000 }], anticipo: 0, iva: false, vigencia_dias: 15, ...o }) as AppAction

  it('un título con «#1» no manda la nota a la obra #1', async () => {
    const { q: uno } = await nuevaObra('Marta', 'Closet')
    const { q: dos } = await nuevaObra('Desarrollos', 'Casa #1 Lomas')
    for (const referencia of ['Casa #1 Lomas', 'Desarrollos · Casa #1 Lomas · #2']) await run(obra({ referencia, nota: 'ojo' }))
    expect((await laObra(uno.id)).job.note).toBeUndefined()
    expect((await laObra(dos.id)).job.note!.split('\n')).toHaveLength(2)
    expect((await prepara(obra({ referencia: 'Marta #2', nota: 'x' }))).escoger?.opciones).toHaveLength(2)
  })
  it('si la venta de la obra no está en este teléfono, dice que solo la marcó', async () => {
    await nuevaObra('Marta', 'Cocina', 9000)
    await db.txn.clear()
    const p = await prepara(obra({ referencia: 'marta', liquidado: 'si', metodo: 'transferencia' }))
    expect(p.lines.join(' ')).toMatch(/Solo se marca como liquidada.*no se anota el cobro de \$9,000\.00/)
    const r = await p.run()
    expect(r.message).toContain('no se anotó ningún cobro')
    expect(r.message).not.toContain('$9,000')
    expect([await db.txn.count(), await db.payment.count()]).toEqual([0, 0])
  })
  it('otro apellido se pregunta, y si es nuevo se guarda con su teléfono', async () => {
    const h = await createContact(biz.id, 'customer', { name: 'Juan Hernández', phone: '3310000000' })
    await createContact(biz.id, 'customer', { name: 'Mariana López' })
    const p = await prepara(cotiza({ cliente: 'Juan Fernández', telefono: '3399999999' }))
    expect(p.escoger?.opciones.map((o) => o.id)).toEqual([h.id, 'nuevo'])
    await expect(p.run()).rejects.toThrow()
    await run(cotiza({ cliente: 'Juan Fernández', telefono: '3399999999', cliente_id: 'nuevo' }))
    expect((await db.contact.toArray()).find((c) => c.name === 'Juan Fernández')?.phone).toBe('3399999999')
    expect((await prepara(cita({ cliente: 'Marina López' }))).escoger?.opciones).toHaveLength(2)
    expect((await prepara(cotiza({ cliente: 'Juan Hernández', telefono: '3311111111' }))).lines.join(' ')).toContain('El teléfono que dijiste (3311111111) no se guarda')
  })
  it('material de otra medida se pregunta; nuevo sí se puede', async () => {
    const mat = (o: object) => ({ type: 'material', nombre: 'Tornillo 1/2', cambio: 50, existencia: -1, minimo: -1, unidad: '', ...o }) as AppAction
    await run(mat({ nombre: 'Tornillo 1 1/2', cambio: 0, existencia: 100 }))
    const p = await prepara(mat({}))
    expect(p.escoger?.campo).toBe('material_id')
    expect(p.escoger?.opciones.map((o) => o.id)).toEqual([(await fresh()).materials![0].id, 'nuevo'])
    expect((await prepara(mat({ material_id: p.escoger!.opciones[0].id }))).title).toBe('Material: Tornillo 1 1/2 (dijiste «Tornillo 1/2»)')
    await run(mat({ material_id: 'nuevo' }))
    expect((await fresh()).materials?.map((m) => [m.name, m.stock]).sort()).toEqual([['Tornillo 1 1/2', 100], ['Tornillo 1/2', 50]])
  })
  it('el mensaje no enseña el teléfono de un proveedor a quien no puede verlos', async () => {
    await createContact(biz.id, 'supplier', { name: 'Maderas SA', phone: '3311112222' })
    const m = { type: 'mensaje', nombre: 'Maderas', contacto_id: '', telefono: '', texto: 'Hola' } as AppAction
    await expect(prepara(m, empleado('balance'))).rejects.toThrow(/No tienes permiso/)
    expect((await prepara(m, empleado('expenses'))).lines.join(' ')).toContain('3311112222')
  })
  it('una cita que ya pasó lo dice y no ofrece alarma', async () => {
    const hoy = dayKey(Date.now(), biz.timezone)
    const p = await prepara(cita({ tipo: 'recordatorio', titulo: 'Pagar', fecha: addDays(hoy, -20) }))
    expect(p.lines.join(' ')).toMatch(/Ojo: esa fecha ya pasó \(.*\d{4}/)
    expect(p.lines.join(' ')).not.toContain('Avisos al agregarla')
    expect(p.soloDedo).toBe(true)
    expect((await p.run()).calendario).toBeUndefined()
    expect((await prepara(cita({ titulo: 'x', fecha: addDays(hoy, 3), hora: '' }))).lines.join(' ')).not.toContain('Ojo')
  })
  it('no promete avisos cuya hora ya pasó', async () => {
    // 1:45 p. m. en México.
    vi.useFakeTimers({ now: new Date('2026-12-23T19:45:00Z'), toFake: ['Date'] })
    try {
      const b = { ...(await fresh()), timezone: 'America/Mexico_City' }
      const arma = (o: object) => prepareAction(b, cita({ titulo: 'x', fecha: '2026-12-23', hora: '', ...o }))
      const p = await arma({ tipo: 'recordatorio' })
      expect(p.lines.at(-1)).toBe('Ojo: no va a sonar ningún aviso, ya pasó su hora (ese día, 8:00 a. m.). Dime a qué hora avisarte.')
      expect(p.soloDedo).toBe(true)
      expect((await arma({ hora: '14:15' })).lines.at(-1)).toMatch(/^Ojo: .*1 día antes; 1 hora antes/)
      expect((await arma({ hora: '17:00' })).lines.at(-1)).toBe('Avisos al agregarla a tu calendario: 1 hora antes. Ya no alcanza a sonar: 1 día antes')
      expect((await arma({ tipo: 'recordatorio', hora: '15:00' })).lines.at(-1)).toBe('Avisos al agregarla a tu calendario: a la hora')
      expect((await arma({ tipo: 'recordatorio', fecha: '2026-12-24' })).lines.at(-1)).toContain('ese día, 8:00 a. m.')
    } finally { vi.useRealTimers() }
  })
  it('hoy a una hora que ya pasó también se avisa', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-23T18:00:00Z'), toFake: ['Date'] })
    try {
      const b = { ...(await fresh()), timezone: 'America/Mexico_City' }
      const de = async (hora: string) => (await prepareAction(b, cita({ titulo: 'x', fecha: '2026-12-23', hora }))).lines.join(' ')
      expect(await de('00:01')).toContain('esa hora ya pasó')
      expect(await de('12:30')).not.toContain('esa hora ya pasó')
    } finally { vi.useRealTimers() }
  })
})
