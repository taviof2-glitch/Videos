// Lo que salió en la segunda revisión de la etapa 3 del asistente: cada problema con su caso, para que no regrese.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppointment, getAppointment, updateAppointment } from './agenda'
import { agregar, confirmables, confirmar, corregir, deshacer, nuevoLote, paraLeer, repasar, type Lote } from './assistantBatch'
import { listShifts, saveShift, saveWorker } from './attendance'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { addDays, dayKey } from './dates'
import { db } from './db'
import { addNote, planAppend } from './apuntes'
import { applyPhrase, getNote, listNotes, newNote, noteOfAppointment, type NoteRow } from './notes'
import { createProduct } from './products'
import { SOLO_OWNER } from './team'
import { createExpense, createSale, getItems } from './transactions'
import { voidPayment } from './debts'
import type { Business } from './types'

let biz: Business, lote: Lote, hoy: string
const pon = async (type: string, x: object) => { const r = await agregar(lote, { type, ...x }, biz, SOLO_OWNER); lote = r.lote; return r.paso }
/** Que el siguiente cambio lleve otra hora: el reloj falso avanza a saltos. */
const espera = () => { vi.setSystemTime(Date.now() + 1000) }
const confirma = async () => { lote = await confirmar(lote, confirmables(lote), biz, SOLO_OWNER, () => undefined); expect(lote.pasos.at(-1)).toMatchObject({ estado: 'hecho' }); espera() }
const haz = async (type: string, x: object) => { const p = await pon(type, x); await confirma(); return p }
const conSi = async () => { const r = await repasar(lote, biz, SOLO_OWNER); lote = r.lote; return paraLeer(r.lote, r.preps, biz) }
const deshaz = async () => { const r = await deshacer(lote, biz, SOLO_OWNER); lote = r.lote; return r }
const nuevo = () => { lote = nuevoLote(biz.id) }
const ultimo = () => lote.pasos.at(-1)!
const vivas = async () => (await db.txn.toArray()).filter((t) => !t.deletedAt)

const CITA = { cita: '', cita_id: '', tipo: '', fecha: '', hora: '', cliente: '', cliente_id: '', titulo: '', direccion: '', nota: '' }
const VENTA = { venta: '', venta_id: '', monto: -1, concepto: '', fecha: '', metodo: '', cliente: '', cliente_id: '', pago: '', vence: '' }
const GASTO = { gasto: '', gasto_id: '', monto: -1, concepto: '', fecha: '', metodo: '', categoria: '', proveedor: '', proveedor_id: '', obra: '', pago: '', vence: '' }
const HORAS = { trabajador: 'Chuy', trabajador_id: '', dia: '', hora: '', hora_salida: '', comida_min: -1, turno_id: '' }
const LIJA = { concepto: 'Lija', monto: 100, categoria: '', proveedor: '', proveedor_id: '', pago: 'contado', metodo: 'efectivo' }
const cliente = (name: string) => createContact(biz.id, 'customer', { name })
const cita = (x: object = {}) => createAppointment(biz.id, { kind: 'medir', date: addDays(hoy, 3), time: '10:00', title: 'contactId' in x ? '' : 'Visita', address: '', note: '', ...x })

afterEach(() => { vi.useRealTimers() })
beforeEach(async () => {
  // Al mediodía: así «ahora» nunca cae junto a la medianoche.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T18:00:00Z'), shouldAdvanceTime: true })
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' }); hoy = dayKey(new Date(), biz.timezone); nuevo()
})

describe('deshacer tres pasos o más sobre lo mismo regresa hasta el principio', () => {
  it('gasto: creado, corregido y borrado; y creado y corregido tres veces', async () => {
    await haz('gasto', LIJA); await haz('corregir_gasto', { ...GASTO, gasto: 'Lija', monto: 150 }); await haz('borrar', { que: 'gasto', cual: 'Lija', id: '' })
    expect(await deshaz()).toMatchObject({ no: [] }); expect(await vivas()).toEqual([])
    nuevo()
    await haz('gasto', LIJA)
    for (const x of [{ monto: 150 }, { metodo: 'tarjeta' }, { concepto: 'Lija fina' }]) await haz('corregir_gasto', { ...GASTO, gasto: 'Lija', ...x })
    const r = await deshaz(); expect(r.no).toEqual([]); expect(r.hechos).toHaveLength(4); expect(await vivas()).toEqual([])
  })
  it('venta nueva, corregida dos veces y borrada: no queda viva y el inventario cuadra', async () => {
    const p = await createProduct(biz.id, { name: 'Repisa', priceCents: 50_000, costCents: 10_000, stock: 10, minStock: 0 })
    await haz('venta', { cliente: '', cliente_id: '', telefono: '', productos: [{ nombre: 'Repisa', cantidad: 2, precio: 500 }], pago: 'contado', metodo: 'efectivo', anticipo: 0, encargo: false })
    const id = ultimo().creado!.id
    await haz('corregir_venta', { ...VENTA, venta_id: id, monto: 900 }); await haz('corregir_venta', { ...VENTA, venta_id: id, metodo: 'tarjeta' }); await haz('borrar', { que: 'venta', cual: '', id })
    expect((await db.product.get(p.id))!.stock).toBe(10)
    expect((await deshaz()).no).toEqual([]); expect(await vivas()).toEqual([]); expect((await db.product.get(p.id))!.stock).toBe(10)
  })
  it('venta que ya existía: tres correcciones; y corregida, a contado y borrada, con su descuento', async () => {
    const t = await createSale(biz.id, { items: [], amountCents: 90_000, concept: 'Mesa', paymentMethod: 'cash' })
    for (const x of [{ monto: 800 }, { monto: 700 }, { metodo: 'tarjeta' }]) await haz('corregir_venta', { ...VENTA, venta_id: t.id, ...x })
    expect((await deshaz()).no).toEqual([]); expect(await db.txn.get(t.id)).toMatchObject({ amountCents: 90_000, paymentMethod: 'cash' })
    await db.txn.clear(); nuevo()
    const c = await cliente('Ana'), v = await createSale(biz.id, { items: [{ name: 'Repisa', quantity: 1, unitPriceCents: 20_000, unitCostCents: 0, discountCents: 1_000 }], credit: true, contactId: c.id, paymentMethod: 'cash' })
    await haz('corregir_venta', { ...VENTA, venta_id: v.id, monto: 300 }); await haz('corregir_venta', { ...VENTA, venta_id: v.id, pago: 'contado', fecha: addDays(hoy, -2) }); await haz('borrar', { que: 'venta', cual: '', id: v.id })
    expect((await deshaz()).no).toEqual([])
    const [x, ...mas] = await vivas(); expect(mas).toEqual([]); expect(x).toMatchObject({ amountCents: 19_000, status: 'credit' }); expect((await getItems(x.id))[0].discountCents).toBe(1_000)
  })
  it('cita movida tres veces, y nueva, movida y borrada', async () => {
    const a = await cita()
    for (const hora of ['11:00', '12:00', '13:00']) await haz('cambiar_cita', { ...CITA, cita_id: a.id, hora })
    expect((await deshaz()).no).toEqual([]); expect((await getAppointment(a.id))!.time).toBe('10:00')
    nuevo(); await db.appointment.clear()
    await haz('cita', { tipo: 'medir', fecha: addDays(hoy, 3), hora: '10:00', cliente: '', cliente_id: '', titulo: 'Clóset', direccion: '', nota: '' }); const { id } = ultimo().creado!
    await haz('cambiar_cita', { ...CITA, cita_id: id, hora: '11:00' }); await haz('borrar', { que: 'cita', cual: '', id })
    expect((await deshaz()).no).toEqual([]); expect((await db.appointment.toArray()).filter((x) => !x.deletedAt)).toEqual([])
  })
  it('horas nuevas, corregidas y pagadas', async () => {
    await saveWorker(biz.id, { name: 'Chuy', rateCents: 6_000, active: true })
    const dia = addDays(hoy, -1)
    await haz('asistencia', { ...HORAS, que: 'turno', dia, hora: '08:00', hora_salida: '13:00' }); await haz('asistencia', { ...HORAS, que: 'turno', dia, hora_salida: '14:00' }); await haz('pago_semana', { trabajador: 'Chuy', trabajador_id: '', semana: dia, metodo: 'efectivo' })
    expect((await deshaz()).no).toEqual([]); expect(await listShifts(biz.id)).toEqual([]); expect(await vivas()).toEqual([])
  })
  it('nota nueva con tres agregados, y nueva, con un agregado y borrada', async () => {
    const NOTA = { texto: 'puerta 80 por 210', cliente: 'Lupita', cliente_id: '', direccion: '', cita_id: '', libre: false }
    await haz('nota', NOTA)
    for (const texto of ['muro 15', 'jaladera negra', 'abre a la derecha']) await haz('agregar_nota', { nota: 'Lupita', nota_id: '', texto })
    expect((await deshaz()).no).toEqual([]); expect(await listNotes(biz.id)).toEqual([])
    nuevo(); await haz('nota', NOTA); await haz('agregar_nota', { nota: 'Lupita', nota_id: '', texto: 'muro 15' }); await haz('borrar', { que: 'nota', cual: 'Lupita', id: '' })
    expect((await deshaz()).no).toEqual([]); expect(await listNotes(biz.id)).toEqual([])
  })
  it('un renglón por comprar apuntado con otro y marcados cada uno por su lado', async () => {
    await haz('compras', { renglones: ['Pijas', 'Resistol'], obra: '', proveedor: '', proveedor_id: '' })
    for (const x of ['Pijas', 'Resistol']) await haz('marcar_compras', { que: 'comprado', cuales: [x], gasto_aparte: false })
    expect((await deshaz()).no).toEqual([]); expect((await db.doc.filter((x) => x.kind === 'compra').toArray()).filter((x) => !x.deletedAt)).toEqual([])
  })
  it('un abono nuevo, corregido dos veces y luego anulado en su pantalla sí dice que ya no está', async () => {
    const c = await cliente('Pedro'); await createSale(biz.id, { items: [], amountCents: 200_000, concept: 'Mesa', credit: true, contactId: c.id, paymentMethod: 'cash' })
    await haz('abono', { nombre: 'Pedro', contacto_id: '', de: 'cliente', monto: 100, metodo: 'efectivo' })
    for (const monto of [200, 300]) await haz('corregir_abono', { abono: 'Pedro', abono_id: '', monto, fecha: '', metodo: '' })
    const copia = lote; expect((await deshaz()).no).toEqual([]); expect((await db.payment.toArray()).filter((p) => !p.deletedAt)).toEqual([])
    expect(copia.pasos).toHaveLength(3); nuevo()
    await haz('abono', { nombre: 'Pedro', contacto_id: '', de: 'cliente', monto: 100, metodo: 'efectivo' }); await voidPayment(ultimo().creado?.id ?? (await db.payment.toArray()).find((p) => !p.deletedAt)!.batchId)
    expect((await deshaz()).no.join()).toContain('ya no está')
  })
  it('lo que otro cambió entre un paso y otro no se pisa, y lo de antes se queda', async () => {
    await haz('cita', { tipo: 'medir', fecha: addDays(hoy, 3), hora: '10:00', cliente: '', cliente_id: '', titulo: 'Clóset', direccion: '', nota: '' }); const { id } = ultimo().creado!
    await haz('cambiar_cita', { ...CITA, cita_id: id, hora: '11:00' })
    await updateAppointment(id, { ...(await getAppointment(id))!, note: 'De otro' }); espera()
    for (const hora of ['12:00', '13:00']) await haz('cambiar_cita', { ...CITA, cita_id: id, hora })
    const r = await deshaz(); expect(r.hechos).toHaveLength(2); expect(r.no).toHaveLength(2); expect(r.no.join()).toContain('alguien lo cambió después')
    expect(await getAppointment(id)).toMatchObject({ time: '11:00', note: 'De otro' })
  })
  it('creado, borrado y recuperado: dice que sigue guardado, no que ya no está', async () => {
    await haz('gasto', LIJA); await haz('borrar', { que: 'gasto', cual: 'Lija', id: '' }); await haz('recuperar', { cual: 'Lija', id: '' })
    const r = await deshaz(); expect(r.hechos).toEqual([]); expect(r.no.join()).not.toContain('ya no está'); expect(r.no.at(-1)).toContain('sigue guardado'); expect(await vivas()).toHaveLength(1)
  })
})

describe('horas', () => {
  const dia = () => addDays(hoy, -1)
  let w: { id: string }
  beforeEach(async () => { w = await saveWorker(biz.id, { name: 'Chuy', rateCents: 6_000, active: true }) })
  it('corregir un turno para que se encime con otro del mismo día no se deja', async () => {
    await saveShift(biz.id, { workerId: w.id, day: dia(), in: '08:00', out: '13:00' }); const tarde = await saveShift(biz.id, { workerId: w.id, day: dia(), in: '15:00', out: '19:00' })
    await expect(pon('asistencia', { ...HORAS, que: 'turno', dia: dia(), hora: '12:00', hora_salida: '19:00', turno_id: tarde.id })).rejects.toThrow(/se enciman.*8:00.*1:00/)
    expect((await pon('asistencia', { ...HORAS, que: 'turno', dia: dia(), hora: '13:00', hora_salida: '19:00', turno_id: tarde.id })).lineas.join()).toContain('Queda: 1:00')
  })
  it('una entrada dentro de un turno que ya tiene no se anota; una salida que se encima lo dice y pide el dedo', async () => {
    const t = await saveShift(biz.id, { workerId: w.id, day: hoy, in: '00:00', out: '23:59' })
    await expect(pon('asistencia', { ...HORAS, que: 'entrada', hora: '00:00' })).rejects.toThrow('ya tiene anotado')
    await expect(pon('asistencia', { ...HORAS, que: 'entrada' })).rejects.toThrow('ya tiene anotado')
    await db.doc.delete(t.id)
    await saveShift(biz.id, { workerId: w.id, day: dia(), in: '08:00', out: '13:00' }); await saveShift(biz.id, { workerId: w.id, day: dia(), in: '07:00' })
    const p = await pon('asistencia', { ...HORAS, que: 'salida', dia: dia(), hora: '14:00' }); expect(p.lineas.join('|')).toMatch(/Ojo: se encima.*8:00/); expect(p.soloDedo).toBe(true)
  })
  it('la comida dicha en la salida se descuenta, se ve y pide el dedo; en la entrada se rechaza', async () => {
    await saveShift(biz.id, { workerId: w.id, day: dia(), in: '08:00' })
    const p = await pon('asistencia', { ...HORAS, que: 'salida', dia: dia(), hora: '18:00', comida_min: 30 })
    expect(p.lineas.join('|')).toMatch(/30 min de comida.*9 h 30/); expect(p.soloDedo).toBe(true)
    await confirma(); expect(await listShifts(biz.id)).toMatchObject([{ out: '18:00', breakMin: 30 }]); await deshaz(); expect((await listShifts(biz.id))[0].out).toBeUndefined()
    await db.doc.clear(); nuevo(); w = await saveWorker(biz.id, { name: 'Chuy', rateCents: 6_000, active: true }); await saveShift(biz.id, { workerId: w.id, day: hoy, in: '00:00' })
    const q = await pon('asistencia', { ...HORAS, que: 'salida', comida_min: 30 }); expect(q.lineas.join('|')).toContain('30 min'); expect(await conSi()).toBeUndefined()
    await confirma(); const [s] = await listShifts(biz.id); expect(s.breakMin).toBe(30); expect(s.out).toBeTruthy()
    await deshaz(); expect((await listShifts(biz.id))[0]).not.toHaveProperty('out', expect.anything()); nuevo()
    await pon('asistencia', { ...HORAS, que: 'salida' }); expect(await conSi()).toBeDefined()
    await db.doc.filter((x) => x.kind === 'shift').delete(); await expect(pon('asistencia', { ...HORAS, que: 'entrada', comida_min: 30 })).rejects.toThrow('comida')
  })
  it('sin tarifa, el pago de la semana dice que falta la tarifa', async () => {
    const b = await saveWorker(biz.id, { name: 'Beto', rateCents: 0, active: true }); await saveShift(biz.id, { workerId: b.id, day: dia(), in: '08:00', out: '13:00' })
    await expect(pon('pago_semana', { trabajador: 'Beto', trabajador_id: '', semana: dia(), metodo: 'efectivo' })).rejects.toThrow(/tarifa/)
  })
})

describe('corregir una medida en una nota con varias piezas', () => {
  const dos = () => applyPhrase(newNote('medidas'), 'puerta recámara 80 por 210, puerta baño 70 por 210').note
  it('el nombre dicho de otra forma encuentra su pieza', () => {
    for (const t of ['a la puerta del baño ponle 75 de ancho', 'la puerta del cuarto de baño es de 75', 'la puerta de los baños es de 75', 'la puerta del baño es de 75', 'la puerta del baño ahora mide 75', 'la puerta del baño quedó de 75']) {
      const p = planAppend(dos(), t); expect(p.note.pieces.map((x) => x.mm.ancho), t).toEqual([800, 750]); expect(p.corrects, t).toBe(true)
    }
  })
  it('si no se corrige la que nombraron, sale para revisar', () => {
    for (const t of ['la puerta de la recámara y la del baño son de 75', 'la del baño es de 75', 'la puerta del baño muro 15 y la de la recámara muro 12', 'la puerta del bañito es de 75', 'la puerta del wc es de 75', 'las dos puertas son de 75', 'al baño ponle 75 de ancho', 'la del cuarto es de 75', 'puerta baño visitas muro 15', 'la otra puerta es de 75']) {
      const p = planAppend(dos(), t); expect(p.warnings, t).not.toEqual([]); expect(p.note.pieces.slice(0, 2).map((x) => x.mm.ancho), t).toEqual([800, 700])
    }
  })
  it('con una sola pieza sin nombre, corregir hablando del cuarto tampoco pasa callado', () => {
    const una = applyPhrase(newNote('medidas'), 'puerta 80 por 210').note
    for (const t of ['la recámara es de 85', 'a la recámara cámbiale el ancho a 85', 'el baño es de 75', 'la del baño es de 75']) expect(planAppend(una, t).warnings, t).not.toEqual([])
    expect(planAppend(una, 'la ventana es de 120 por 100').warnings).toEqual([])
  })
  it('la tarjeta lo dice y pide el dedo', async () => {
    const { id } = await addNote(biz.id, 'puerta recámara 80 por 210, puerta baño 70 por 210', { customer: 'Lupita' })
    for (const texto of ['a la puerta del baño ponle 75 de ancho', 'la del baño es de 75', 'la puerta de la recámara y la del baño son de 75']) { await pon('agregar_nota', { nota: '', nota_id: id, texto }); expect(ultimo().soloDedo, texto).toBe(true); expect(await conSi()).toBeUndefined(); nuevo() }
  })
  it('lo que sí es nuevo no trae avisos, salvo si ya hay una con ese nombre', async () => {
    for (const t of ['ventana recámara 120 por 100', 'otra puerta cocina 90 por 210', 'ventana 120 por 100', 'puerta 3 cocina 90 por 210']) expect(planAppend(dos(), t).warnings, t).toEqual([])
    expect(planAppend(dos(), 'otra puerta para el baño muro 15').warnings).toEqual(['ya hay «Puerta 2 · Baño» y se anota otra'])
    // La primera vez que se mide en una cita su nota ya trae la pieza vacía.
    const a = await cita({ title: 'Puerta' }), n = await noteOfAppointment(biz.id, a.id)
    expect(planAppend(n, 'puerta recámara 80 por 210, puerta baño 70 por 210').warnings).toEqual([])
  })
})

describe('lo tapado con [oculto] no se guarda en ningún campo', () => {
  const T = 'algo clave [oculto] y más'
  it('ni al proponer ni al corregir la tarjeta', async () => {
    const a = await cita({ address: 'Olivos 12, clave de la reja 4821, portón negro' })
    for (const campo of ['direccion', 'titulo', 'nota_agregar']) await expect(pon('cambiar_cita', { ...CITA, cita_id: a.id, [campo]: T }), campo).rejects.toThrow('[oculto]')
    const g = await createExpense(biz.id, { amountCents: 10_000, concept: 'Pago tarjeta 4152 3138 1234 5678 lijas', paymentMethod: 'cash' })
    await expect(pon('corregir_gasto', { ...GASTO, gasto_id: g.id, concepto: T })).rejects.toThrow('[oculto]')
    await expect(pon('compras', { renglones: [T], obra: '', proveedor: '', proveedor_id: '' })).rejects.toThrow('[oculto]')
    await expect(pon('nota', { texto: T, cliente: '', cliente_id: '', direccion: '', cita_id: '', libre: true })).rejects.toThrow('[oculto]')
    await pon('cambiar_cita', { ...CITA, cita_id: a.id, hora: '11:00' })
    await expect(corregir(lote, ultimo().id, [{ campo: 'direccion', valor: T }], biz, SOLO_OWNER)).rejects.toThrow('[oculto]')
    // Para buscar sí se puede.
    expect((await pon('borrar', { que: 'gasto', cual: 'Pago tarjeta [oculto] lijas', id: g.id })).titulo).toBe('Borrar gasto')
  })
  it('quitar algo privado que estaba escrito pide el dedo', async () => {
    const a = await cita({ address: 'Olivos 12, clave de la reja 4821, portón negro' })
    expect((await pon('cambiar_cita', { ...CITA, cita_id: a.id, direccion: 'Olivos 12, casa azul' })).soloDedo).toBe(true); nuevo()
    const b = await cita({ address: 'Olivos 12' }); expect((await pon('cambiar_cita', { ...CITA, cita_id: b.id, direccion: 'Olivos 14' })).soloDedo).toBeUndefined()
  })
})

describe('citas y sus notas', () => {
  it('«Juan» con una cita pasada y «Juan Pérez» con una próxima: pregunta', async () => {
    const j = await cliente('Juan'), p = await cliente('Juan Pérez'), a = await cita({ contactId: j.id, date: addDays(hoy, -1) }), b = await cita({ contactId: p.id })
    await pon('cambiar_cita', { ...CITA, cita: 'Juan', fecha: addDays(hoy, 4) }); expect(ultimo().escoger!.opciones.map((o) => o.id)).toEqual([b.id, a.id]); nuevo()
    await pon('borrar', { que: 'cita', cual: 'la cita de Juan', id: '' }); expect(ultimo().escoger!.opciones).toHaveLength(2)
  })
  it('las pasadas de la misma persona, o por el tipo de cita, no estorban', async () => {
    const j = await cliente('Juan'), l = await cliente('Lupita'); await cita({ contactId: j.id, date: addDays(hoy, -9) }); await cita({ contactId: l.id, date: addDays(hoy, -8) }); const b = await cita({ contactId: j.id })
    for (const x of ['Juan', 'medir']) { await pon('cambiar_cita', { ...CITA, cita: x, hora: '16:00' }); expect(ultimo().escoger, x).toBeUndefined(); expect(ultimo().lineas[0]).toContain('Juan'); nuevo() }
    expect(b.id).toBeTruthy()
  })
  it('la dirección dictada para una cita que ya tiene nota se ve y se guarda', async () => {
    const a = await cita(), NOTA = { texto: 'puerta 80 por 210', cliente: '', cliente_id: '', direccion: '', cita_id: a.id, libre: false }
    await haz('nota', NOTA); const { id } = ultimo().creado!; nuevo()
    await pon('nota', { ...NOTA, texto: 'muro 15', direccion: 'Av. Juárez 123' }); expect(ultimo().lineas).toContain('Dirección: Av. Juárez 123'); expect(await conSi()).toBeUndefined()
    await confirma(); expect(((await getNote(biz.id, id)) as NoteRow).address).toBe('Av. Juárez 123')
    await deshaz(); expect(((await getNote(biz.id, id)) as NoteRow).address ?? '').toBe(''); nuevo()
    await haz('nota', { ...NOTA, texto: 'muro 15', direccion: 'Av. Juárez 123' }); nuevo()
    const p = await pon('nota', { ...NOTA, texto: 'jaladera negra', direccion: 'Hidalgo 5' }); expect(p.lineas).toContain('Dirección: de Av. Juárez 123 a Hidalgo 5'); expect(p.soloDedo).toBe(true)
  })
})
