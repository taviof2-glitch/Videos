import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppAction } from './actions'
import { setAppointmentDone } from './agenda'
import type { SaleAction } from './assistant'
import { agregar, agregarOCambiar, cambiar, confirmables, confirmar, corregir, deshacer, dichoDePaso, enMarcha, nombreDePaso, nuevoLote, paraLeer, quitar, repasar, type Lote } from './assistantBatch'
import { saveWorker } from './attendance'
import { createBusiness } from './business'
import { createContact, updateContact } from './contacts'
import { dayKey } from './dates'
import { db } from './db'
import { addPayment, contactBalance } from './debts'
import { listJobs } from './jobs'
import { createProduct, updateProduct } from './products'
import { createEmployee, login, setOwnerPin, SOLO_OWNER, type Actor } from './team'
import { createExpense, createSale, voidTransaction } from './transactions'
import type { Business } from './types'

let biz: Business
let lote: Lote
const nada = () => undefined
const hoy = () => dayKey(Date.now(), biz.timezone)
const espera = () => new Promise((r) => setTimeout(r, 3))

const gasto = (x: object = {}) => ({ type: 'gasto', concepto: 'Clavos', monto: 200, categoria: '', proveedor: '', proveedor_id: '', pago: 'contado', metodo: 'efectivo', ...x }) as AppAction
const cita = (x: object = {}) => ({ type: 'cita', tipo: 'medir', fecha: '2099-01-05', hora: '10:00', cliente: '', cliente_id: '', titulo: 'Medir', direccion: '', nota: '', ...x }) as AppAction
const contacto = (x: object = {}) => ({ type: 'contacto', nombre: 'Juan', contacto_id: '', tipo: 'cliente', telefono: '', ...x }) as AppAction
const abono = (x: object = {}) => ({ type: 'abono', nombre: 'Ana', contacto_id: '', de: 'cliente', monto: 100, metodo: 'efectivo', ...x }) as AppAction
const venta = (x: object = {}) => ({ type: 'venta', cliente: '', cliente_id: '', telefono: '', productos: [{ nombre: 'Mesa', producto_id: '', cantidad: 1, precio: 1000, medidas: '' }], pago: 'contado', metodo: 'efectivo', anticipo: 0, encargo: false, ...x }) as SaleAction

const pon = async (...as: unknown[]) => { for (const a of as) lote = (await agregar(lote, a, biz, SOLO_OWNER)).lote }
const confirma = async (ids = confirmables(lote)) => (lote = await confirmar(lote, ids, biz, SOLO_OWNER, nada))
const estados = () => lote.pasos.map((p) => p.estado)
const vivos = async () => (await db.txn.toArray()).filter((t) => !t.deletedAt)

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' })
  lote = nuevoLote(biz.id)
})

describe('armar el lote', () => {
  it('proponer no guarda nada; es JSON puro y va numerado', async () => {
    const r = await agregar(lote, gasto(), biz, SOLO_OWNER)
    expect(r.paso).toMatchObject({ id: 'a1', estado: 'pendiente', titulo: 'Gasto por confirmar' })
    expect(r.prep.lines[0]).toContain('$200')
    lote = r.lote
    await pon(cita())
    expect(lote.pasos.map((p) => p.id)).toEqual(['a1', 'a2'])
    expect(JSON.parse(JSON.stringify(lote))).toEqual(lote)
    expect(await db.txn.count()).toBe(0)
    expect(nuevoLote(biz.id, lote).desde).toBe(3)
  })
  it('completa lo que falta y rechaza lo que no entiende', async () => {
    await pon({ type: 'gasto', concepto: 'Lija', monto: 50 })
    expect(lote.pasos[0].lineas).toContain('De contado (efectivo)')
    await expect(agregar(lote, gasto({ metodo: 'cripto' }), biz, SOLO_OWNER)).rejects.toThrow(/metodo/)
    await expect(agregar(lote, gasto({ monto: 'mucho' }), biz, SOLO_OWNER)).rejects.toThrow(/monto/)
    await expect(agregar(lote, { type: 'borrar_todo' }, biz, SOLO_OWNER)).rejects.toThrow(/todavía no/)
    await expect(agregar(lote, null, biz, SOLO_OWNER)).rejects.toThrow(/todavía no/)
    await expect(agregar(lote, venta({ fecha: '2099-01-01' }), biz, SOLO_OWNER)).rejects.toThrow(/futura/)
    expect(lote.pasos).toHaveLength(1)
  })
  it('un empleado sin permiso no propone, ni confirma lo que propuso el dueño', async () => {
    const beto: Actor = { id: 'x', name: 'Beto', role: 'employee', permissions: [] }
    await expect(agregar(lote, gasto(), biz, beto)).rejects.toThrow(/No tienes permiso/)
    await pon(gasto())
    lote = await confirmar(lote, ['a1'], biz, beto, nada)
    expect(lote.pasos[0]).toMatchObject({ estado: 'fallo', error: expect.stringMatching(/No tienes permiso/) })
    expect(await db.txn.count()).toBe(0)
  })
  it('si nadie ha entrado con su PIN no se guarda ni la venta', async () => {
    await pon(venta())
    await setOwnerPin(biz.id, '1234')
    await db.meta.clear()
    await confirma()
    expect(lote.pasos[0].error).toMatch(/PIN/)
    expect(await db.txn.count()).toBe(0)
  })
})

describe('un paso que usa lo de otro', () => {
  it('@a1 apunta al cliente que dio de alta a1', async () => {
    await pon(contacto(), cita({ cliente_id: '@a1' }))
    expect(lote.pasos[1].lineas).toContain('Cliente: Juan (nuevo, el del paso 1)')
    await confirma()
    expect(estados()).toEqual(['hecho', 'hecho'])
    const [juan] = await db.contact.toArray()
    expect(await db.contact.count()).toBe(1)
    expect((await db.appointment.toArray())[0].contactId).toBe(juan.id)
  })
  it('el mismo nombre nuevo en dos pasos es la misma persona, aunque no se diga @a1', async () => {
    await pon(venta({ cliente: 'Juan', pago: 'fiado' }), cita({ cliente: 'juan' }))
    await confirma()
    expect(estados()).toEqual(['hecho', 'hecho'])
    expect(await db.contact.count()).toBe(1)
  })
  it('dos «es nuevo» con el mismo nombre no lo dan de alta dos veces', async () => {
    await createContact(biz.id, 'customer', { name: 'Lupita Gómez' })
    await createContact(biz.id, 'customer', { name: 'Lupita Ruiz' })
    await pon(cita({ cliente: 'Lupita' }), cita({ cliente: 'Lupita', fecha: '2099-01-06' }))
    expect(lote.pasos[0].escoger?.campo).toBe('cliente_id')
    expect(confirmables(lote)).toEqual([])
    for (const id of ['a2', 'a1']) lote = cambiar(lote, id, [{ campo: 'cliente_id', valor: 'nuevo' }])
    lote = (await repasar(lote, biz, SOLO_OWNER)).lote
    await confirma()
    expect(estados()).toEqual(['hecho', 'hecho'])
    expect(await db.contact.count()).toBe(3)
  })
  it('proveedor y categoría nuevos repetidos: los dos gastos quedan', async () => {
    const g = { proveedor: 'Ferretería Sol', categoria: 'Herrajes raros' }
    await pon(gasto(g), gasto({ ...g, monto: 300 }))
    await confirma()
    expect(estados()).toEqual(['hecho', 'hecho'])
    expect(await db.contact.count()).toBe(1)
  })
  it('producto nuevo de un paso, vendido en el que sigue', async () => {
    await pon({ type: 'producto', nombre: 'Repisa', precio: 350, existencias: 5 }, venta({ productos: [{ nombre: '', producto_id: '@a1', cantidad: 2, precio: 350, medidas: '' }] }))
    await confirma()
    expect(estados()).toEqual(['hecho', 'hecho'])
    const [p, ...mas] = await db.product.toArray()
    expect(mas).toEqual([])
    expect(p.stock).toBe(3)
  })
  it('si a1 se quitó o falló, el que lo usa falla y lo dice', async () => {
    await pon(contacto(), cita({ cliente_id: '@a1' }))
    lote = quitar(lote, ['a1'])
    await confirma(['a2'])
    expect(lote.pasos[1]).toMatchObject({ estado: 'fallo', error: expect.stringMatching(/paso 1 no se guardó/) })
    expect(await db.appointment.count()).toBe(0)
    await expect(agregar(lote, cita({ cliente_id: '@a9' }), biz, SOLO_OWNER)).rejects.toThrow(/paso 9/)
  })
  it('confirmar solo el segundo pide primero el otro', async () => {
    await pon(contacto(), cita({ cliente_id: '@a1' }))
    await confirma(['a2'])
    expect(lote.pasos[1]).toMatchObject({ estado: 'pendiente', error: expect.stringMatching(/Primero confirma el paso 1/) })
    await confirma()
    expect(estados()).toEqual(['hecho', 'hecho'])
  })
})

describe('confirmar', () => {
  it('para en el primer fallo: lo hecho queda y lo que sigue no se toca', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
    const s = await createSale(biz.id, { amountCents: 50_000, credit: true, contactId: ana.id })
    await pon(gasto(), abono(), gasto({ concepto: 'Lija' }))
    await addPayment(ana.id, 50_000, { transactionId: s.id })
    const guardados: string[][] = []
    lote = await confirmar(lote, confirmables(lote), biz, SOLO_OWNER, (l) => { guardados.push(l.pasos.map((p) => p.estado)) })
    expect(estados()).toEqual(['hecho', 'fallo', 'pendiente'])
    expect(lote.pasos[1].error).toMatch(/no tiene deudas/)
    expect(guardados.slice(0, 2)).toEqual([['haciendo', 'pendiente', 'pendiente'], ['hecho', 'pendiente', 'pendiente']])
    expect((await vivos()).filter((t) => t.type === 'expense')).toHaveLength(1)
  })
  it('doble toque es una sola venta, también con la copia vieja del lote', async () => {
    await pon(venta())
    const vieja = lote
    const [a, b] = await Promise.all([confirmar(vieja, ['a1'], biz, SOLO_OWNER, nada), confirmar(vieja, ['a1'], biz, SOLO_OWNER, nada)])
    expect(a).toBe(b)
    expect((await confirmar(vieja, ['a1'], biz, SOLO_OWNER, nada)).pasos[0].estado).toBe('hecho')
    expect(await db.txn.count()).toBe(1)
  })
  it('lo que se propone mientras se guarda no se pierde ni regresa lo ya hecho', async () => {
    await pon(venta())
    const vieja = lote
    const c = confirmar(vieja, ['a1'], biz, SOLO_OWNER, nada)
    const r = await agregar(vieja, gasto(), biz, SOLO_OWNER)
    await c
    expect(quitar(r.lote, []).pasos.map((p) => [p.id, p.estado])).toEqual([['a1', 'hecho'], ['a2', 'pendiente']])
  })
  it('se cerró a medias: no se repite solo', async () => {
    await pon(gasto())
    let aMedias: Lote | undefined
    await confirmar(lote, ['a1'], biz, SOLO_OWNER, (l) => { aMedias ??= { ...structuredClone(l), id: 'otra-vez' } })
    expect(aMedias!.pasos[0].estado).toBe('haciendo')
    expect(enMarcha(aMedias!)).toBe(false)
    expect(confirmables(aMedias!)).toEqual([])
    const l = await confirmar(aMedias!, ['a1'], biz, SOLO_OWNER, nada)
    expect(l.pasos[0].estado).toBe('haciendo')
    expect(await db.txn.count()).toBe(1)
    expect(quitar(l, ['a1']).pasos[0].estado).toBe('quitado')
  })
  it('sin espacio para apuntar que empezó, no guarda', async () => {
    await pon(gasto())
    lote = await confirmar(lote, ['a1'], biz, SOLO_OWNER, () => { throw new Error('lleno') })
    expect(lote.pasos[0]).toMatchObject({ estado: 'pendiente', error: expect.stringMatching(/espacio/) })
    expect(await db.txn.count()).toBe(0)
  })
  it('si cambió el precio, el cliente o el saldo no corre: enseña la tarjeta de nuevo', async () => {
    const p = await createProduct(biz.id, { name: 'Repisa', priceCents: 10_000 })
    await pon({ type: 'producto', nombre: 'Repisa', precio: 200 })
    await updateProduct(p.id, { priceCents: 15_000 })
    await confirma()
    expect(lote.pasos[0]).toMatchObject({ estado: 'pendiente', error: expect.stringMatching(/Cambió/), lineas: [expect.stringContaining('$150')] })
    expect((await db.product.get(p.id))!.priceCents).toBe(15_000)
    await confirma(['a1'])
    expect((await db.product.get(p.id))!.priceCents).toBe(20_000)
  })
  it('un cliente que ya no es el mismo tampoco corre', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
    await pon(venta({ cliente: 'Ana' }))
    await updateContact(ana.id, { ...ana, name: 'Berta' })
    await confirma()
    expect(lote.pasos[0]).toMatchObject({ estado: 'pendiente', lineas: expect.arrayContaining(['Cliente nuevo: Ana']) })
    expect(await db.txn.count()).toBe(0)
  })
  it('WhatsApp y abrir pantalla no entran', async () => {
    await pon({ type: 'mensaje', nombre: 'Ana', telefono: '3781112233', texto: 'Hola' }, { type: 'abrir_pantalla', pantalla: 'agenda', motivo: '' }, gasto())
    expect(lote.pasos[0].open?.external).toBe(true)
    expect(confirmables(lote)).toEqual(['a3'])
    await confirma(['a1', 'a2', 'a3'])
    expect(estados()).toEqual(['pendiente', 'pendiente', 'hecho'])
  })
  it('avisa de cada uno que quedó guardado', async () => {
    const aviso = vi.fn()
    await pon(venta({ cliente: 'Juan', pago: 'fiado', anticipo: 100 }), cita())
    lote = await confirmar(lote, confirmables(lote), biz, SOLO_OWNER, nada, aviso)
    expect(aviso.mock.calls.map(([p, r]) => [p.id, r.creado.tipo])).toEqual([['a1', 'venta'], ['a2', 'cita']])
    expect(lote.pasos[0].link).toBe(`/venta/${lote.pasos[0].creado!.id}`)
  })
  it('otro negocio no lo puede confirmar', async () => {
    const otro = await createBusiness({ name: 'Otro' })
    await pon(gasto())
    await expect(confirmar(lote, ['a1'], otro, SOLO_OWNER, nada)).rejects.toThrow(/negocio/)
  })
})

describe('venta en el lote', () => {
  it('descuenta existencias, deja el anticipo y entra a Obras', async () => {
    const p = await createProduct(biz.id, { name: 'Mesa', priceCents: 100_000, stock: 4 })
    const { prep } = await agregar(lote, venta({ cliente: 'Juan', pago: 'fiado', anticipo: 300, encargo: true }), biz, SOLO_OWNER)
    expect(prep.venta).toMatchObject({ newContact: 'Juan', credit: true, advanceCents: 30_000 })
    lote = (await repasar({ ...lote }, biz, SOLO_OWNER)).lote
    await confirma()
    expect((await db.product.get(p.id))!.stock).toBe(3)
    const [j] = await listJobs(biz.id)
    expect(j.balanceCents).toBe(70_000)
  })
  it('con dos clientes posibles se escoge', async () => {
    const a = await createContact(biz.id, 'customer', { name: 'Lupita Gómez' })
    await createContact(biz.id, 'customer', { name: 'Lupita Ruiz' })
    await pon(venta({ cliente: 'Lupita' }))
    expect(lote.pasos[0].escoger?.opciones).toHaveLength(3)
    lote = cambiar(lote, 'a1', [{ campo: 'cliente_id', valor: a.id }])
    lote = (await repasar(lote, biz, SOLO_OWNER)).lote
    await confirma()
    expect((await vivos())[0].contactId).toBe(a.id)
  })
  it('si algo falla a media venta no queda nada a medias', async () => {
    const p = await createProduct(biz.id, { name: 'Silla', priceCents: 1000 })
    await pon(venta({ cliente: 'Juan', productos: [{ nombre: 'Banco', producto_id: '', cantidad: 1, precio: 10, medidas: '' }, { nombre: 'Silla', producto_id: '', cantidad: 1, precio: 10, medidas: '' }] }))
    await db.product.update(p.id, { hasVariants: true })
    await confirma()
    expect(lote.pasos[0]).toMatchObject({ estado: 'fallo', error: expect.stringMatching(/variante/) })
    expect([await db.contact.count(), await db.product.count(), await db.txn.count()]).toEqual([0, 1, 0])
  })
})

describe('cambiar y quitar', () => {
  it('cambia el monto, vacío no cambia y «-» vacía; hay que volver a verlo', async () => {
    await pon(gasto({ categoria: 'Clavos' }))
    lote = cambiar(lote, 'a1', [{ campo: 'monto', valor: '1,250.50' }, { campo: 'concepto', valor: '' }, { campo: 'categoria', valor: '-' }])
    expect(lote.pasos[0].action).toMatchObject({ monto: 1250.5, concepto: 'Clavos', categoria: '' })
    await confirma(['a1'])
    expect(await db.txn.count()).toBe(0)
    expect(lote.pasos[0].lineas[0]).toContain('$1,250.50')
    await confirma(['a1'])
    expect((await vivos())[0].amountCents).toBe(125_050)
  })
  it('otro nombre suelta al cliente que ya estaba escogido', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' }), beto = await createContact(biz.id, 'customer', { name: 'Beto' })
    await pon(cita({ cliente: 'Ana', cliente_id: ana.id }))
    lote = cambiar(lote, 'a1', [{ campo: 'cliente', valor: 'Beto' }])
    lote = (await repasar(lote, biz, SOLO_OWNER)).lote
    await confirma()
    expect((await db.appointment.toArray())[0].contactId).toBe(beto.id)
  })
  it('un renglón de la venta y los avisos de la cita', async () => {
    await pon(venta(), cita())
    lote = cambiar(lote, 'a1', [{ campo: 'productos.0.precio', valor: '$900' }])
    lote = cambiar(lote, 'a2', [{ campo: 'avisos_minutos', valor: '60, 1440' }])
    expect(lote.pasos.map((p) => p.action)).toMatchObject([{ productos: [{ nombre: 'Mesa', precio: 900 }] }, { avisos_minutos: [60, 1440] }])
    expect(() => cambiar(lote, 'a1', [{ campo: '__proto__', valor: 'x' }])).toThrow(/campo/)
    expect(() => cambiar(lote, 'a1', [{ campo: 'type', valor: 'gasto' }])).toThrow(/campo/)
    expect(() => cambiar(lote, 'a1', [{ campo: 'productos.7.precio', valor: '1' }])).toThrow(/renglón/)
  })
  it('lo guardado ya no se cambia ni se quita', async () => {
    await pon(gasto())
    await confirma()
    expect(() => cambiar(lote, 'a1', [{ campo: 'monto', valor: '1' }])).toThrow(/ya se guardó/)
    expect(quitar(lote, ['a1']).pasos[0].estado).toBe('hecho')
  })
})

describe('deshacer', () => {
  const quita = async (ahora?: number, quien: Actor = SOLO_OWNER) => { const r = await deshacer(lote, biz, quien, ahora); lote = r.lote; return r }
  it('va del último al primero y regresa el inventario', async () => {
    const p = await createProduct(biz.id, { name: 'Mesa', priceCents: 100_000, stock: 4 })
    await pon(contacto(), cita({ cliente_id: '@a1' }), venta({ cliente_id: '@a1', pago: 'fiado', anticipo: 200 }))
    await confirma()
    const r = await quita()
    expect(r.no).toEqual([])
    expect(r.hechos.map((t) => t.split(':')[0])).toEqual(['Venta', 'Cita', 'Cliente nuevo'])
    expect((await db.product.get(p.id))!.stock).toBe(4)
    expect(await vivos()).toEqual([])
    expect((await db.payment.toArray()).every((x) => x.deletedAt)).toBe(true)
    expect((await db.contact.toArray()).every((c) => c.deletedAt)).toBe(true)
    // Otra vez no hace nada.
    expect(await quita()).toMatchObject({ hechos: [], no: [] })
  })
  it('lo que alguien cambió después se queda, y también el cliente que lo usa', async () => {
    await pon(contacto(), cita({ cliente_id: '@a1' }), gasto())
    await confirma()
    await espera()
    await setAppointmentDone(lote.pasos[1].creado!.id, true)
    const r = await quita()
    expect(r.hechos).toHaveLength(1)
    expect(r.no).toEqual([expect.stringMatching(/cambi/), expect.stringMatching(/Juan/)])
    expect((await db.appointment.toArray())[0].deletedAt).toBeUndefined()
    expect((await db.contact.toArray())[0].deletedAt).toBeUndefined()
  })
  it('abono: vuelve a deber; una venta con otro abono no se borra', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
    await createSale(biz.id, { amountCents: 50_000, credit: true, contactId: ana.id })
    await pon(abono())
    await confirma()
    await quita()
    expect(await contactBalance(ana.id)).toBe(50_000)
    lote = nuevoLote(biz.id, lote)
    await pon(venta({ cliente: 'Ana', pago: 'fiado', anticipo: 100 }))
    await confirma()
    await addPayment(ana.id, 5_000, { transactionId: lote.pasos[0].creado!.id })
    expect((await quita()).no[0]).toMatch(/abono/)
    expect((await db.payment.toArray()).filter((p) => !p.deletedAt)).toHaveLength(2)
  })
  it('lo que no tiene vuelta se dice; después de 24 horas tampoco', async () => {
    await pon({ type: 'retazo', largo_mm: 500, ancho_mm: 300, grosor_mm: 16, color: 'Blanco', tipo: 'tablero' }, gasto())
    await confirma()
    const r = await quita(Date.now() + 25 * 3_600_000)
    expect(r.hechos).toEqual([])
    expect(r.no).toEqual([expect.stringMatching(/24 horas/), expect.stringMatching(/Retazo/)])
    expect(await vivos()).toHaveLength(1)
  })
  it('dinero solo quien puede borrar movimientos', async () => {
    await pon(gasto(), cita())
    await confirma()
    const beto: Actor = { id: 'x', name: 'Beto', role: 'employee', permissions: ['expenses'] }
    const r = await quita(undefined, beto)
    expect(r.hechos).toHaveLength(1)
    expect(r.no[0]).toMatch(/permiso/)
    // También cuenta quien está usando la app en ese momento.
    await setOwnerPin(biz.id, '1234')
    const e = await createEmployee(biz.id, { name: 'Beto', pin: '5678', permissions: ['expenses'] })
    await login(biz.id, e.id, '5678')
    expect((await quita()).no[0]).toMatch(/permiso/)
    expect(await vivos()).toHaveLength(1)
  })
  it('el día de hoy en un gasto no estorba', async () => {
    await pon(gasto({ fecha: hoy() }))
    await confirma()
    expect((await quita()).hechos).toHaveLength(1)
  })
})

describe('ventas de otro día y corregir', () => {
  it('guarda la venta con su día y su fecha para pagar', async () => {
    const ayer = dayKey(Date.now() - 86_400_000, biz.timezone)
    await createContact(biz.id, 'customer', { name: 'Ana' })
    await pon(venta({ cliente: 'Ana', pago: 'fiado', fecha: ayer, vence: '2099-01-05' }))
    expect(lote.pasos[0].lineas.join('\n')).toMatch(/Fecha: .*\n.*Para pagar a más tardar: /)
    await confirma()
    const [v] = await vivos()
    expect(dayKey(v.date, biz.timezone)).toBe(ayer)
    expect(v.dueDate).toContain('2099-01-05')
    expect(JSON.stringify(lote)).toContain('hecho')
  })
  it('una de contado no lleva fecha para pagar, ni una fiada puede vencer antes de venderse', async () => {
    await createContact(biz.id, 'customer', { name: 'Ana' })
    await expect(agregar(lote, venta({ vence: '2099-01-05' }), biz, SOLO_OWNER)).rejects.toThrow(/fiada/)
    await expect(agregar(lote, venta({ cliente: 'Ana', pago: 'fiado', vence: '2020-01-05' }), biz, SOLO_OWNER)).rejects.toThrow(/antes de la venta/)
  })
  it('corregir cambia la tarjeta; si lo nuevo no se puede, se queda como estaba y dice por qué', async () => {
    await pon(gasto())
    const r = await corregir(lote, 'a1', [{ campo: 'monto', valor: '600' }], biz, SOLO_OWNER)
    expect(r.paso.lineas[0]).toContain('$600')
    lote = r.lote
    await expect(corregir(lote, 'a1', [{ campo: 'fecha', valor: '2099-01-01' }], biz, SOLO_OWNER)).rejects.toThrow(/futura/)
    expect(lote.pasos[0]).toMatchObject({ estado: 'pendiente', action: { monto: 600 } })
    await expect(corregir(lote, 'a9', [], biz, SOLO_OWNER)).rejects.toThrow()
    expect(await vivos()).toHaveLength(0)
  })
})

describe('se guarda solo lo que la persona vio, y una vez', () => {
  it('si lo corrigen antes de que la pantalla lo pinte, el toque no guarda el monto nuevo', async () => {
    await pon(gasto(), gasto({ concepto: 'Lija', monto: 80 }))
    const vista = structuredClone(lote)
    lote = (await corregir(lote, 'a1', [{ campo: 'monto', valor: '2000' }], biz, SOLO_OWNER)).lote
    lote = await confirmar(vista, ['a1', 'a2'], biz, SOLO_OWNER, nada)
    expect(lote.pasos[0]).toMatchObject({ estado: 'pendiente', error: expect.stringMatching(/Cambió/), lineas: expect.arrayContaining([expect.stringContaining('$2,000')]) })
    expect(await db.txn.count()).toBe(0)
    // Ya con lo nuevo a la vista, sí.
    await confirma(['a1'])
    expect((await vivos()).map((t) => t.amountCents)).toEqual([200_000])
  })
  it('lo que cambió no entra en «Confirmar todo» hasta que se confirma ese paso', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
    await pon(cita({ cliente: 'Ana', cliente_id: ana.id }), gasto())
    await updateContact(ana.id, { ...ana, name: 'Berta' })
    await confirma()
    expect(lote.pasos[0].error).toMatch(/Cambió/)
    lote = (await repasar(lote, biz, SOLO_OWNER)).lote
    expect(confirmables(lote)).toEqual(['a2'])
    await confirma(['a1'])
    expect(estados()).toEqual(['hecho', 'pendiente'])
  })
  it('dos ventanas con el mismo lote guardan una sola vez, y la otra se entera', async () => {
    await pon(gasto())
    const copia = structuredClone(lote)
    vi.resetModules()
    const otra = await import('./assistantBatch'), { db: db2 } = await import('./db')
    const suya = (await otra.repasar(structuredClone(copia), biz, SOLO_OWNER)).lote
    const [a, b] = await Promise.all([confirma(['a1']), otra.confirmar(suya, ['a1'], biz, SOLO_OWNER, nada)])
    expect(await db.txn.count()).toBe(1)
    expect([a.pasos[0].estado, b.pasos[0].estado]).toEqual(['hecho', 'hecho'])
    expect(b.pasos[0].creado).toEqual(a.pasos[0].creado)
    // Se deshace en una: en la otra tampoco se puede volver a guardar ni sale como guardado.
    await deshacer(lote, biz, SOLO_OWNER)
    vi.resetModules()
    const tercera = await import('./assistantBatch'), { db: db3 } = await import('./db')
    expect((await tercera.repasar(structuredClone(copia), biz, SOLO_OWNER)).lote.pasos[0].estado).toBe('quitado')
    db2.close(); db3.close()
  })
  it('si no se pudo guardar, se puede volver a intentar', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
    const p = await createProduct(biz.id, { name: 'Silla', priceCents: 1000 })
    await pon(venta({ cliente: 'Ana', cliente_id: ana.id, productos: [{ nombre: 'Silla', producto_id: '', cantidad: 1, precio: 10, medidas: '' }] }))
    await db.product.update(p.id, { hasVariants: true })
    await confirma()
    expect(estados()).toEqual(['fallo'])
    await db.product.update(p.id, { hasVariants: false })
    await confirma(['a1'])
    expect(estados()).toEqual(['hecho'])
  })
})

describe('detalles del lote', () => {
  it('una obra con gastos ligados no se deshace', async () => {
    await pon(venta({ cliente: 'Juan', pago: 'fiado', encargo: true }))
    await confirma()
    const id = lote.pasos[0].creado!.id
    const g = await createExpense(biz.id, { amountCents: 5_000, concept: 'Hojas', jobId: id } as never)
    const r = await deshacer(lote, biz, SOLO_OWNER)
    expect(r.no[0]).toMatch(/gastos/)
    expect((await db.txn.get(id))!.deletedAt).toBeUndefined()
    await voidTransaction(g.id)
    expect((await deshacer(r.lote, biz, SOLO_OWNER)).hechos).toHaveLength(1)
  })
  it('@a1 con el nombre de otra persona no se da por bueno', async () => {
    await pon(contacto({ nombre: 'Juan Pérez' }))
    await expect(agregar(lote, cita({ cliente: 'Pedro', cliente_id: '@a1' }), biz, SOLO_OWNER)).rejects.toThrow(/Juan Pérez.*Pedro/)
    await pon(cita({ cliente: 'Juan', cliente_id: '@a1' }), cita({ cliente_id: '@a1', fecha: '2099-01-06' }))
    await confirma()
    expect(estados()).toEqual(['hecho', 'hecho', 'hecho'])
    await expect(agregar(lote, cita({ cliente: 'Pedro', cliente_id: '@a1' }), biz, SOLO_OWNER)).rejects.toThrow(/Juan Pérez.*Pedro/)
  })
  it('más de 3 decimales: la tarjeta dice lo mismo que se guarda', async () => {
    const r = [{ nombre: 'Mesa', producto_id: '', cantidad: 1.3333, precio: 1000, medidas: '' }]
    await pon(venta({ productos: r }), { type: 'cotizacion', cliente: 'Ana', titulo: 'Mesa', lineas: [{ nombre: 'Mesa', cantidad: 1.33335, precio: 1000 }] })
    expect(lote.pasos[0].lineas.join()).toContain('Total: $1,333.00')
    expect(lote.pasos[1].lineas.join()).toContain('Total: $1,333.00')
    await confirma()
    expect((await vivos())[0].amountCents).toBe(133_300)
    expect((await db.quote.toArray())[0].totalCents).toBe(133_300)
    await expect(agregar(lote, venta({ productos: [{ ...r[0], cantidad: 0.0001 }] }), biz, SOLO_OWNER)).rejects.toThrow(/productos/)
  })
  it('la tarjeta de la venta dice cómo pagaron', async () => {
    await pon(venta(), venta({ cliente: 'Juan', pago: 'fiado', anticipo: 100, metodo: 'transferencia' }), venta({ cliente: 'Juan', pago: 'fiado' }))
    expect(lote.pasos.map((p) => p.lineas.at(-1))).toEqual(['De contado (efectivo)', 'Fiado, con anticipo de $100.00 (transferencia)', 'Fiado'])
    lote = (await corregir(lote, 'a1', [{ campo: 'metodo', valor: 'tarjeta' }], biz, SOLO_OWNER)).lote
    expect(lote.pasos[0].lineas).toContain('De contado (tarjeta)')
  })
  it('cada paso se nombra con lo que lo distingue', async () => {
    await pon(venta({ cliente: 'Beto', productos: [{ nombre: 'Buró', producto_id: '', cantidad: 2, precio: 1500, medidas: '' }, { nombre: 'Mesa', producto_id: '', cantidad: 1, precio: 100, medidas: '' }] }), cita({ cliente: 'Ana' }), cita({ fecha: '2099-01-06' }))
    expect(nombreDePaso(lote.pasos[0])).toBe('Venta: Beto, 2 × Buró y 1 más, $3,100.00')
    await confirma()
    const [, a, b] = lote.pasos.map(dichoDePaso)
    expect(a).toMatch(/^Cita agendada: .*5 de enero.*Ana\.$/)
    expect(b).toMatch(/^Cita agendada: .*6 de enero/)
  })
})

describe('dos ventanas con el mismo lote', () => {
  /** Otra ventana: su propia memoria sobre la misma base. */
  const ventana = async () => { vi.resetModules(); const m = await import('./assistantBatch'), { db: suya } = await import('./db'); return { ...m, cierra: () => suya.close() } }
  const montos = async () => (await vivos()).map((t) => t.amountCents).sort((a, b) => a - b)

  it('cada una con su propio «a2»: ninguna se pierde ni sale como la otra', async () => {
    await pon(gasto())
    const b = await ventana()
    let suya = (await b.agregar(structuredClone(lote), gasto({ concepto: 'Sueldo Beto', monto: 3000 }), biz, SOLO_OWNER)).lote
    await pon(gasto({ concepto: 'Lija', monto: 50 }))
    await confirma(['a1', 'a2'])
    suya = (await b.repasar(suya, biz, SOLO_OWNER)).lote
    expect(suya.pasos.map((p) => p.estado)).toEqual(['hecho', 'pendiente'])
    expect(suya.pasos[1].lineas[0]).toContain('$3,000')
    suya = await b.confirmar(suya, ['a1', 'a2'], biz, SOLO_OWNER, nada)
    expect(suya.pasos[1].mensaje).toContain('$3,000')
    expect(await montos()).toEqual([5_000, 20_000, 300_000])
    b.cierra()
  })
  it('una corregida aquí y guardada allá no se guarda dos veces, y se dice', async () => {
    await pon(gasto())
    const b = await ventana()
    let suya = (await b.corregir(structuredClone(lote), 'a1', [{ campo: 'monto', valor: '900' }], biz, SOLO_OWNER)).lote
    await confirma(['a1'])
    suya = await b.confirmar(suya, ['a1'], biz, SOLO_OWNER, nada)
    expect(suya.pasos[0]).toMatchObject({ estado: 'hecho', lineas: expect.arrayContaining([expect.stringContaining('$200')]), mensaje: expect.stringContaining('distinto a lo que decía aquí') })
    expect(await montos()).toEqual([20_000])
    b.cierra()
  })
  it('si allá se deshizo, lo que se corrigió aquí sí se puede guardar', async () => {
    await pon(gasto())
    const b = await ventana()
    let suya = (await b.corregir(structuredClone(lote), 'a1', [{ campo: 'monto', valor: '900' }], biz, SOLO_OWNER)).lote
    await confirma(['a1']); await deshacer(lote, biz, SOLO_OWNER)
    suya = (await b.repasar(suya, biz, SOLO_OWNER)).lote
    expect(suya.pasos[0].estado).toBe('pendiente')
    await b.confirmar(suya, ['a1'], biz, SOLO_OWNER, nada)
    expect(await montos()).toEqual([90_000])
    b.cierra()
  })
  it('una ventana abierta por días tampoco guarda dos veces', async () => {
    await pon(gasto())
    const b = await ventana(), copia = structuredClone(lote), real = Date.now()
    await confirma(['a1'])
    const reloj = vi.spyOn(Date, 'now')
    try {
      for (const dias of [4, 31]) {
        reloj.mockReturnValue(real + dias * 86_400_000)
        lote = nuevoLote(biz.id); await pon(gasto({ concepto: `Otro ${dias}`, monto: 1 })); await confirma(['a1'])
        const c = await ventana(), r = await c.confirmar(structuredClone(copia), ['a1'], biz, SOLO_OWNER, nada)
        expect(r.pasos[0]).toMatchObject(dias === 4 ? { estado: 'hecho' } : { estado: 'fallo', error: expect.stringMatching(/vuelve a pedirlo/) })
        c.cierra()
      }
    } finally { reloj.mockRestore() }
    expect(await montos()).toEqual([100, 100, 20_000])
    b.cierra()
  })
  it('se cerró la app después de guardar: al abrir queda hecho y se puede deshacer', async () => {
    await pon(gasto())
    let aMedias: Lote | undefined
    await confirmar(lote, ['a1'], biz, SOLO_OWNER, (l) => { if (l.pasos[0].estado === 'haciendo') aMedias = structuredClone(l) })
    const b = await ventana(), r = await b.repasar(aMedias!, biz, SOLO_OWNER)
    expect(r.lote.pasos[0].estado).toBe('hecho')
    expect((await b.deshacer(r.lote, biz, SOLO_OWNER)).hechos).toHaveLength(1)
    expect(await montos()).toEqual([])
    b.cierra()
  })
})

describe('un cambio que toca a varias tarjetas', () => {
  it('se avisa en todas, no solo en la primera', async () => {
    const c = await createContact(biz.id, 'customer', { name: 'Roberto' })
    await pon(cita({ cliente: 'Roberto', cliente_id: c.id }), cita({ cliente: 'Roberto', cliente_id: c.id, fecha: '2099-01-06' }), gasto())
    await updateContact(c.id, { ...c, name: 'Berta' })
    await confirma()
    lote = (await repasar(lote, biz, SOLO_OWNER)).lote
    expect(lote.pasos.map((p) => /Cambió/.test(p.error ?? ''))).toEqual([true, true, false])
    expect(confirmables(lote)).toEqual(['a3'])
    await confirma(['a1']); await confirma(['a2'])
    expect(estados()).toEqual(['hecho', 'hecho', 'pendiente'])
  })
  it('quitar la que daba de alta al cliente no cuenta como cambio', async () => {
    await pon(contacto(), cita({ cliente: 'Juan' }))
    lote = (await repasar(quitar(lote, ['a1']), biz, SOLO_OWNER)).lote
    expect(lote.pasos[1].lineas.join()).toContain('Cliente nuevo: Juan')
    expect(confirmables(lote)).toEqual(['a2'])
  })
})

describe('lo que propone el asistente de antes con tarjetas en pantalla', () => {
  const propone = async (a: unknown) => { const r = await agregarOCambiar(lote, a, biz, SOLO_OWNER); lote = r.lote; return r }
  it('la que corrige se cambia; otra distinta se suma y se dice', async () => {
    await pon(gasto({ concepto: 'Gasolina', monto: 500 }))
    expect((await propone(gasto({ concepto: 'gasolina', monto: 600 }))).cambiada?.id).toBe('a1')
    expect(estados()).toEqual(['quitado', 'pendiente'])
    const r = await propone(gasto({ concepto: 'Clavos', monto: 20 }))
    expect([r.cambiada, r.parecida?.id]).toEqual([undefined, 'a2'])
    expect(await propone(venta())).not.toHaveProperty('parecida')
    await confirma()
    expect((await vivos()).map((t) => t.amountCents).sort((a, b) => a - b)).toEqual([2_000, 60_000, 100_000])
    expect((await propone(gasto({ concepto: 'Gasolina', monto: 700 }))).guardada?.id).toBe('a2')
  })
  it('a otra persona no la cambia', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
    await pon(venta({ cliente: 'Ana', cliente_id: ana.id }))
    expect((await propone(venta({ cliente: 'Beto' }))).parecida?.id).toBe('a1')
    expect((await propone(venta({ cliente: 'Beto', productos: [{ nombre: 'Mesa', producto_id: '', cantidad: 1, precio: 900, medidas: '' }] }))).cambiada?.id).toBe('a2')
  })
})

describe('guardar diciendo «sí»', () => {
  const lee = async () => { const r = await repasar(lote, biz, SOLO_OWNER); lote = r.lote; return paraLeer(lote, r.preps, biz) }
  const solo = async (...as: unknown[]) => { lote = nuevoLote(biz.id); await pon(...as); return lee() }

  it('lo sencillo entra, y se lee completo', async () => {
    const r = await solo(gasto(), cita({ cliente: 'Ana' }))
    expect(r).toMatchObject({ titulo: 'Son 2 cosas por confirmar', ids: ['a1', 'a2'] })
    for (const l of lote.pasos.flatMap((p) => p.lineas)) expect(r!.lineas).toContain(l)
    expect((await solo(contacto({ telefono: '3781112233' })))?.lineas).toContain('Teléfono: 3781112233')
  })
  it('dice también lo que se guarda y la tarjeta no pone en sus renglones', async () => {
    const r = await solo(venta({ cliente: 'Rosa Nueva', telefono: '3789990000', productos: [{ nombre: 'Repisa', producto_id: '', cantidad: 1, precio: 500, medidas: '80 por 30' }] }))
    expect(r!.lineas).toEqual(expect.arrayContaining(['Medidas de Repisa: 80 por 30', 'Teléfono: 3789990000']))
  })
  it('hasta $5,000 sumando todas; un peso más pide el dedo', async () => {
    expect(await solo(gasto({ monto: 5000 }))).toBeTruthy()
    expect(await solo(gasto({ monto: 5001 }))).toBeUndefined()
    expect(await solo(gasto({ monto: 3000 }), venta({ productos: [{ nombre: 'Mesa', producto_id: '', cantidad: 2, precio: 1000, medidas: '' }] }))).toBeTruthy()
    expect(await solo(gasto({ monto: 3000 }), gasto({ concepto: 'Lija', monto: 2001 }))).toBeUndefined()
  })
  it('una venta en $0 o de más de $5,000 pide el dedo', async () => {
    const p = await createProduct(biz.id, { name: 'Clóset', priceCents: 900_000, madeToOrder: true })
    expect(await solo(venta({ productos: [{ nombre: 'Clóset', producto_id: p.id, cantidad: 1, precio: 0, medidas: '' }] }))).toBeUndefined()
    expect(await solo(venta({ productos: [{ nombre: 'Clóset', producto_id: p.id, cantidad: 1, precio: 9000, medidas: '' }] }))).toBeUndefined()
  })
  it('nómina siempre con el dedo, también si solo dice el nombre de alguien del equipo', async () => {
    for (const x of [{ concepto: 'Sueldo de Beto' }, { concepto: 'Raya' }, { concepto: 'Pago', categoria: 'Nómina' }]) expect(await solo(gasto(x))).toBeUndefined()
    await setOwnerPin(biz.id, '1234')
    await createEmployee(biz.id, { name: 'Beto Ruiz', pin: '5678', permissions: [] })
    expect(await solo(gasto({ concepto: 'Para Beto' }))).toBeUndefined()
    expect(await solo(gasto({ concepto: 'Betún' }))).toBeTruthy()
    expect(await solo({ type: 'pago_taller', nombre: 'Renta', monto: 100, metodo: 'efectivo' }).catch(() => undefined)).toBeUndefined()
  })
  it('nómina: también quien está en Horas del equipo, en la raya o en el cronómetro, por cualquiera de sus nombres', async () => {
    expect(await solo(gasto({ concepto: 'Comida Chuy' }))).toBeTruthy()
    await saveWorker(biz.id, { name: 'Chuy Pérez' })
    await setOwnerPin(biz.id, '1234')
    await createEmployee(biz.id, { name: 'José Luis Ruiz', pin: '5678', permissions: [] })
    biz = { ...biz, payRates: { Toño: 6000 } }
    for (const concepto of ['Pago a Chuy', 'Comida Chuy', 'Comida Chui', 'Pago de Toño', 'Pago a Luis', 'Para José', 'Lo de Pérez']) expect(await solo(gasto({ concepto })), concepto).toBeUndefined()
    expect(await solo(gasto({ concepto: 'Gasolina' }))).toBeTruthy()
  })
  it('nómina: palabras de pago a gente, y dinero para alguien que no es proveedor', async () => {
    for (const concepto of ['Pago al ayudante', 'Semana del ayudante', 'Pago de la semana', 'Pago semanal', 'Jornal', 'Mano de obra', 'Horas extra', 'Pago a Nacho', 'Adelanto para Nacho']) expect(await solo(gasto({ concepto })), concepto).toBeUndefined()
    const s = await createContact(biz.id, 'supplier', { name: 'Maderas del Norte' })
    expect(await solo(gasto({ concepto: 'Pago a Maderas del Norte', proveedor: s.name, proveedor_id: s.id }))).toBeTruthy()
    for (const concepto of ['Pago de luz', 'Comida de la semana', 'Lijas', 'Renta']) expect(await solo(gasto({ concepto })), concepto).toBeTruthy()
  })
  it('una cotización con anticipo mayor que el total pide el dedo: se guardaría otro', async () => {
    const cot = (anticipo: number, iva = false) => solo({ type: 'cotizacion', cliente: 'Eva', cliente_id: '', telefono: '', titulo: '', lineas: [{ nombre: 'Mesa', producto_id: '', cantidad: 1, precio: 1000 }], anticipo, iva, vigencia_dias: 0 })
    expect(await cot(3000)).toBeUndefined()
    expect(await cot(1160)).toBeUndefined()
    expect(await cot(1160, true)).toBeTruthy()
    expect((await cot(1000))!.lineas.join()).toMatch(/Anticipo: \$1,000/)
  })
  it('una sola que pida el dedo detiene a todas', async () => {
    await createContact(biz.id, 'customer', { name: 'Lupita Gómez' }); await createContact(biz.id, 'customer', { name: 'Lupita Ruiz' })
    for (const x of [cita({ cliente: 'Lupita' }), { type: 'meta_mes', monto: 100 }, { type: 'mensaje', nombre: 'Lupita Ruiz', contacto_id: '', telefono: '', texto: 'hola' }, cita({ fecha: '2020-01-01' }), gasto({ concepto: 'Ver https://x.com/a' })]) {
      expect(await solo(gasto(), x)).toBeUndefined()
    }
    lote = nuevoLote(biz.id); await pon(gasto())
    lote = { ...lote, pasos: lote.pasos.map((p) => ({ ...p, peligro: { recuperable: true, arrastra: [] } })) }
    expect(await paraLeer(lote, { a1: {} as never }, biz)).toBeUndefined()
  })
  it('si algo cambia ya no es lo que se leyó; lo guardado no entra', async () => {
    const a = await solo(gasto(), gasto({ concepto: 'Lija', monto: 50 }))
    lote = (await corregir(lote, 'a1', [{ campo: 'monto', valor: '600' }], biz, SOLO_OWNER)).lote
    const b = await lee()
    expect(b!.huella).not.toBe(a!.huella)
    expect((await lee())!.huella).toBe(b!.huella)
    await confirma(['a1'])
    expect((await lee())!.ids).toEqual(['a2'])
    await confirma(['a2'])
    expect(await lee()).toBeUndefined()
  })
  it('cambió el cliente después de leerlo: se nota antes de guardar', async () => {
    const c = await createContact(biz.id, 'customer', { name: 'Ana Ruiz' })
    const a = await solo(cita({ cliente: 'Ana Ruiz', cliente_id: c.id }))
    await updateContact(c.id, { ...c, name: 'Rogelio Díaz' })
    const b = await lee()
    expect(b!.huella).not.toBe(a!.huella)
    expect(b!.lineas.join()).toContain('Rogelio')
  })
})
