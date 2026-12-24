// Dos dispositivos (dos bases Dexie) sincronizando contra el servidor real (Postgres con la migración).
// Se salta sin SYNC_PG_URL. El dispositivo A usa las funciones de src/data/; B es otra base.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBusiness } from '../data/business'
import { docNumber } from '../data/folio'
import { createContact, deleteContact, updateContact } from '../data/contacts'
import { arreglaClaves, claveNube } from '../data/claves'
import { newPiece, newProject } from '../data/cutProject'
import { AppDB, db } from '../data/db'
import { guardaDespiece } from '../data/despieces'
import { DEFAULT_CONFIG } from '../data/quoter'
import { createOrder } from '../data/orders'
import { createProduct, updateProduct } from '../data/products'
import { createQuote } from '../data/quotes'
import { createSale, updateSale } from '../data/transactions'
import type { Product, Quote } from '../data/types'
import { type PullRow, push, type SyncTransport, syncOnce, UPLOAD_ORDER, uploadAll } from './engine'
import type { PhotoStore } from './photos'
import { LEDGER_TABLES, linkKey, ROW_TABLES } from './tables'
import { CLASH_KEY } from './clash'
import { createTestServer, PG_URL, type TestServer } from './pgTestServer'

describe.skipIf(!PG_URL)('sincronización entre dos dispositivos', () => {
  let s: TestServer
  let transport: SyncTransport
  let B: string
  const user = crypto.randomUUID()
  const b = new AppDB(`device-b-${crypto.randomUUID()}`)
  const syncA = () => syncOnce(db, transport, B)
  const syncB = () => syncOnce(b, transport, B)

  beforeAll(async () => {
    s = await createTestServer()
    transport = {
      push: (biz, changes) => s.rpc(user, 'sync_push', [biz, changes]),
      pull: (biz, after, limit) => s.rpc<PullRow[]>(user, 'sync_pull', [biz, after, limit]),
    }
  })
  afterAll(async () => {
    b.close()
    await s?.close()
  })
  beforeEach(async () => {
    await Promise.all([...db.tables, ...b.tables].map((t) => t.clear()))
    B = (await createBusiness({ name: 'Taller' })).id
    await s.rpc(user, 'sync_claim_business', [B])
  })

  it('un despiece desde cero sube, y los que se guardaron con clave corta también en cuanto se arreglan', async () => {
    const nuevo = (name: string) => { const p = newProject(DEFAULT_CONFIG); return { ...p, name, pieces: [newPiece(p.materials[0].id, { name: 'Costado', l: 800, a: 500, qty: 2 })] } }
    await guardaDespiece(B, nuevo('Clóset'), { ver: new Date().toISOString() })
    await syncA()
    const at = new Date().toISOString()
    await db.doc.put({ id: '1ob8y9va', businessId: B, kind: 'cutProject', data: { ...nuevo('Repisas'), id: '1ob8y9va' }, createdAt: at, updatedAt: at })
    await expect(syncA()).rejects.toThrow('uuid') // lo que decía el teléfono: «Error al sincronizar»
    await arreglaClaves(db)
    await syncA()
    await syncB()
    expect(await db.outbox.count()).toBe(0)
    expect((await b.doc.toArray()).map((d) => (d.data as { name: string }).name).sort()).toEqual(['Clóset', 'Repisas'])
    expect(await b.doc.get(claveNube('1ob8y9va'))).toBeTruthy()
    expect(await db.doc.count()).toBe(2)
  })

  it('subida inicial: lo que ya había en A llega completo a B y se puede cortar y seguir', async () => {
    const p = await createProduct(B, { name: 'Silla', priceCents: 85000, stock: 10, photos: [new Blob(['x'], { type: 'image/jpeg' })] })
    const c = await createContact(B, 'customer', { name: 'Ana' })
    await createSale(B, { items: [{ productId: p.id, quantity: 3, unitPriceCents: 1000 }], contactId: c.id })
    const failing: SyncTransport = { ...transport, push: async (biz, ch) => (ch.some((x) => x.tbl === 'contact') ? Promise.reject(new Error('sin red')) : transport.push(biz, ch)) }
    await expect(uploadAll(db, failing, B)).rejects.toThrow('sin red')
    const progress: number[] = []
    await uploadAll(db, transport, B, (done) => progress.push(done))
    expect(progress[0]).toBeGreaterThan(0) // siguió donde se quedó
    expect(await db.outbox.count()).toBe(0)
    await syncB()
    expect((await b.business.get(B))?.name).toBe('Taller')
    const pb = (await b.product.get(p.id)) as Product
    expect(pb.stock).toBe(7)
    expect(pb.photos).toEqual([]) // las fotos van aparte (Storage)
    expect(await b.txnItem.count()).toBe(1)
    expect(await b.stockMovement.count()).toBe(2)
  })

  it('dos dispositivos venden el mismo producto sin red: el stock baja por las dos', async () => {
    const p = await createProduct(B, { name: 'Mesa', priceCents: 100000, stock: 10 })
    await syncA()
    await syncB()
    // A vende 3 (con las funciones normales); B vende 2 escribiendo como lo haría la app en ese dispositivo.
    await createSale(B, { items: [{ productId: p.id, quantity: 3, unitPriceCents: 1000 }] })
    const now = new Date().toISOString()
    const saleB = crypto.randomUUID()
    await b.transaction('rw', [b.txn, b.txnItem, b.stockMovement, b.product], async () => {
      await b.txn.add({ id: saleB, businessId: B, type: 'sale', amountCents: 200000, concept: 'Mesa', date: now, paymentMethod: 'cash', status: 'paid', createdAt: now, updatedAt: now })
      await b.txnItem.add({ id: crypto.randomUUID(), transactionId: saleB, productId: p.id, name: 'Mesa', quantity: 2, unitPriceCents: 100000, unitCostCents: 0, position: 0 })
      await b.stockMovement.add({ id: crypto.randomUUID(), businessId: B, productId: p.id, transactionId: saleB, delta: -2, reason: 'sale', createdAt: now })
      await b.product.update(p.id, { stock: 8, updatedAt: now })
    })
    await syncB()
    await syncA()
    await syncB()
    expect((await db.product.get(p.id))?.stock).toBe(5)
    expect((await b.product.get(p.id))?.stock).toBe(5)
    expect(await db.txn.count()).toBe(2)
    expect(await db.outbox.count()).toBe(0)
    expect(await b.outbox.count()).toBe(0)
  })

  it('uno borra un cliente y el otro lo edita sin enterarse: queda borrado en los dos', async () => {
    const c = await createContact(B, 'customer', { name: 'Beto' })
    await syncA()
    await syncB()
    await deleteContact(c.id)
    await syncA()
    // B edita su copia vieja.
    await b.contact.update(c.id, { name: 'Beto Ruiz', updatedAt: new Date().toISOString() })
    await syncB()
    await syncA()
    expect((await b.contact.get(c.id))?.deletedAt).toBeTruthy()
    expect((await b.contact.get(c.id))?.name).toBe('Beto')
    expect((await db.contact.get(c.id))?.deletedAt).toBeTruthy()
  })

  it('la última edición que llega gana, con todas sus líneas', async () => {
    const p = await createProduct(B, { name: 'Banco', priceCents: 1000, stock: 20 })
    const s0 = await createSale(B, { items: [{ productId: p.id, quantity: 1, unitPriceCents: 1000 }] })
    await syncA()
    await syncB()
    await updateSale(s0.id, { items: [{ productId: p.id, quantity: 4, unitPriceCents: 1000 }] })
    await syncA()
    await syncB()
    const items = await b.txnItem.where({ transactionId: s0.id }).toArray()
    expect(items.map((i) => i.quantity)).toEqual([4])
    expect((await b.product.get(p.id))?.stock).toBe(16)
    await updateContact((await createContact(B, 'customer', { name: 'X' })).id, { name: 'Y' })
    await syncA()
    await syncB()
    expect((await b.contact.toArray()).map((c) => c.name)).toEqual(['Y'])
  })

  it('folios: dos cotizaciones creadas sin red reciben números distintos', async () => {
    const c = await createContact(B, 'customer', { name: 'Cliente' })
    const q1 = await createQuote(B, { contactId: c.id, title: 'Cocina', validUntil: '2099-12-31', items: [{ name: 'Puerta', quantity: 1, unitPriceCents: 1000 }] })
    await syncA()
    await syncB()
    // Las dos sin red: A crea la 2; B también cree que es la 2.
    const qa = await createQuote(B, { contactId: c.id, title: 'Closet', validUntil: '2099-12-31', items: [{ name: 'Puerta', quantity: 1, unitPriceCents: 1000 }] })
    await db.quote.update(qa.id, { numberPending: true })
    const qb: Quote = { ...qa, id: crypto.randomUUID(), title: 'Baño', number: 2 }
    await b.quote.add({ ...qb, numberPending: true })
    await syncA()
    await syncB()
    await syncA()
    const numbers = (await db.quote.toArray()).map((q) => [q.title, q.number]).sort()
    expect(numbers).toEqual([['Baño', 3], ['Closet', 2], ['Cocina', q1.number]])
    expect((await b.quote.get(qb.id))?.number).toBe(3)
    expect((await b.quote.get(qb.id))?.numberPending).toBeUndefined()
    expect(await db.outbox.count()).toBe(0)
    // Los pedidos van aparte.
    const p = await createProduct(B, { name: 'Repisa', priceCents: 500, stock: 1 })
    const o = await createOrder(B, { items: [{ productId: p.id, quantity: 1, unitPriceCents: 500 }] })
    await db.order.update(o.id, { numberPending: true })
    await syncA()
    expect((await db.order.get(o.id))?.number).toBe(1)
  })

  it('folios provisionales: con la cuenta conectada se crean con P-… y el servidor asigna el número al subir', async () => {
    await db.syncState.put({ key: linkKey(B), value: { businessId: B, userId: user, email: 'x@y.z' } })
    const c = await createContact(B, 'customer', { name: 'Cliente' })
    const mk = (title: string) => createQuote(B, { contactId: c.id, title, validUntil: '2099-12-31', items: [{ name: 'Puerta', quantity: 1, unitPriceCents: 1000 }] })
    const q1 = await mk('Cocina')
    const q2 = await mk('Closet')
    expect([q1.numberPending, q2.numberPending]).toEqual([true, true])
    expect(docNumber(q1)).toMatch(/^P-/)
    await syncA()
    const a1 = (await db.quote.get(q1.id))!
    const a2 = (await db.quote.get(q2.id))!
    expect([a1.numberPending, a2.numberPending]).toEqual([undefined, undefined])
    expect([a1.number, a2.number].sort()).toEqual([1, 2])
    expect(docNumber(a1)).toBe(`#${a1.number}`)
    await syncB()
    expect((await b.quote.get(q1.id))?.number).toBe(a1.number)
    const p = await createProduct(B, { name: 'Repisa', priceCents: 500, stock: 1 })
    const o = await createOrder(B, { items: [{ productId: p.id, quantity: 1, unitPriceCents: 500 }] })
    expect(o.numberPending).toBe(true)
    await syncA()
    expect(await db.outbox.count()).toBe(0)
    expect(await db.order.get(o.id)).toMatchObject({ number: 1 })
    expect((await db.order.get(o.id))?.numberPending).toBeUndefined()
  })

  it('fotos: A sube las suyas, B las descarga, y quitar una en A la quita en B', async () => {
    const files = new Map<string, Blob>()
    const store: PhotoStore = {
      upload: async (path, blob) => void files.set(path, blob),
      download: async (path) => files.get(path) ?? Promise.reject(new Error('no existe')),
      remove: async (paths) => paths.forEach((x) => files.delete(x)),
    }
    const withPhotos: SyncTransport = { ...transport, photos: store }
    const jpg = (t: string) => new Blob([t], { type: 'image/jpeg' })
    const p = await createProduct(B, { name: 'Silla', priceCents: 1000, stock: 1, photos: [jpg('uno'), jpg('dos')] })
    await syncOnce(db, withPhotos, B)
    const paths = (await db.product.get(p.id))?.photoPaths ?? []
    expect(paths).toHaveLength(2)
    expect(paths.every((x) => x.startsWith(`${B}/${p.id}/`) && x.endsWith('.jpg'))).toBe(true)
    expect(files.size).toBe(2)
    expect(await db.outbox.count()).toBe(0) // photoPaths ya subió
    await syncOnce(b, withPhotos, B)
    expect(((await b.product.get(p.id))?.photoPaths ?? []).sort()).toEqual([...paths].sort())
    expect(await Promise.all(((await b.product.get(p.id))?.photos ?? []).map((x) => x.text()))).toEqual(['uno', 'dos'])
    expect(await b.outbox.count()).toBe(0) // descargar fotos no es un cambio propio
    // A quita la primera foto.
    await updateProduct(p.id, { photos: [(await db.product.get(p.id))!.photos[1]] })
    await syncOnce(db, withPhotos, B)
    expect(files.size).toBe(1)
    await syncOnce(b, withPhotos, B)
    expect(await Promise.all(((await b.product.get(p.id))?.photos ?? []).map((x) => x.text()))).toEqual(['dos'])
    // Sin cambios, una vuelta más no sube ni descarga nada.
    await syncOnce(db, withPhotos, B)
    expect(await db.outbox.count()).toBe(0)
  })

  it('fotos: una descarga que falla deja los datos al día y avisa el error', async () => {
    const files = new Map<string, Blob>()
    const good: PhotoStore = { upload: async (x, bl) => void files.set(x, bl), download: async (x) => files.get(x)!, remove: async () => undefined }
    const p = await createProduct(B, { name: 'Mesa', priceCents: 1000, stock: 1, photos: [new Blob(['m'], { type: 'image/jpeg' })] })
    await syncOnce(db, { ...transport, photos: good }, B)
    const bad: PhotoStore = { ...good, download: () => Promise.reject(new Error('Failed to fetch')) }
    await expect(syncOnce(b, { ...transport, photos: bad }, B)).rejects.toThrow('Failed to fetch')
    expect((await b.product.get(p.id))?.name).toBe('Mesa')
    await syncOnce(b, { ...transport, photos: good }, B)
    expect((await b.product.get(p.id))?.photos).toHaveLength(1)
  })

  it('catálogo en vivo: el pedido de un cliente llega solo a Conta con su número y los precios del servidor', async () => {
    const p = await createProduct(B, { name: 'Banca', priceCents: 70000, stock: 5, visibleInCatalog: true })
    await syncA()
    await s.rpc(user, 'sync_set_catalog', [B, `taller-${B.slice(0, 8)}`, true])
    const placed = await s.rpc<{ number: number; totalCents: number }>(null, 'place_order', [`taller-${B.slice(0, 8)}`, 'Olga', '', [{ p: p.id.slice(0, 8), q: 2 }]])
    expect(placed).toEqual({ number: 1, totalCents: 140000 })
    await syncA()
    const orders = await db.order.toArray()
    expect(orders).toHaveLength(1)
    expect(orders[0]).toMatchObject({ number: 1, customerName: 'Olga', source: 'catalog', status: 'pending', totalCents: 140000 })
    expect(await db.orderItem.where({ orderId: orders[0].id }).toArray()).toMatchObject([{ productId: p.id, quantity: 2, unitPriceCents: 70000, name: 'Banca' }])
    expect(await db.outbox.count()).toBe(0)
  })

  it('empleados: el dueño con PIN, sus empleados y quién registró cada venta viajan al otro aparato', async () => {
    const { setOwnerPin, createEmployee, login } = await import('../data/team')
    const owner = await setOwnerPin(B, '9999')
    const rosa = await createEmployee(B, { name: 'Rosa', pin: '1234', permissions: ['expenses'] })
    await login(B, rosa.id, '1234')
    const venta = await createSale(B, { amountCents: 5000 })
    expect(venta.createdBy).toBe(rosa.id)
    await syncA()
    await syncB()
    expect((await b.employee.toArray()).map((e) => [e.name, e.role]).sort()).toEqual([['Dueño', 'owner'], ['Rosa', 'employee']])
    expect((await b.employee.get(rosa.id))?.permissions).toEqual(['expenses'])
    expect((await b.employee.get(owner.id))?.pinHash).toMatch(/^[0-9a-f]{64}$/)
    expect((await b.txn.get(venta.id))?.createdBy).toBe(rosa.id)
    // La sesión (quién está dentro) es de cada aparato: B no hereda la de A.
    expect(await b.meta.get(`activeUser:${B}`)).toBeUndefined()
  })

  it('si el envío falla, nada sale de la cola y el siguiente intento lo sube', async () => {
    await createContact(B, 'customer', { name: 'Dora' })
    const down: SyncTransport = { ...transport, push: () => Promise.reject(new Error('sin red')) }
    await expect(push(db, down, B)).rejects.toThrow('sin red')
    expect(await db.outbox.count()).toBeGreaterThan(0)
    await syncA()
    expect(await db.outbox.count()).toBe(0)
    await syncB()
    expect((await b.contact.toArray()).map((c) => c.name)).toEqual(['Dora'])
  })

  it('subida inicial: también suben la agenda, los empleados y los guardados (planos, despieces), y nada de su cola se pierde', async () => {
    expect([...UPLOAD_ORDER].sort()).toEqual([...ROW_TABLES, ...LEDGER_TABLES].sort())
    const { createAppointment } = await import('../data/agenda')
    const { saveDoc, removeDoc } = await import('../data/docs')
    const { createEmployee, setOwnerPin } = await import('../data/team')
    await setOwnerPin(B, '9999')
    await createAppointment(B, { kind: 'medir', date: '2026-12-24', title: 'Medir cocina', address: '', note: '' })
    await saveDoc(B, 'room', { id: crypto.randomUUID(), name: 'Sala' })
    const gone = crypto.randomUUID()
    await saveDoc(B, 'cutProject', { id: gone, name: 'Clóset' })
    await removeDoc(gone)
    await createEmployee(B, { name: 'Rosa', pin: '1234', permissions: [] })
    await uploadAll(db, transport, B)
    expect(await db.outbox.count()).toBe(0)
    await syncB()
    expect((await b.appointment.toArray()).map((a) => a.title)).toEqual(['Medir cocina'])
    expect((await b.employee.toArray()).map((e) => e.name).sort()).toEqual(['Dueño', 'Rosa'])
    expect((await b.doc.toArray()).map((d) => [d.kind, !!d.deletedAt]).sort()).toEqual([['cutProject', true], ['room', false]])
  })

  it('reparación: en un aparato conectado con la versión anterior, la agenda y los guardados que no subieron se suben una sola vez', async () => {
    const { createAppointment } = await import('../data/agenda')
    const { saveDoc } = await import('../data/docs')
    await createAppointment(B, { kind: 'instalar', date: '2026-12-24', title: 'Instalar clóset', address: '', note: '' })
    await saveDoc(B, 'design', { id: crypto.randomUUID(), name: 'Cocina 3D' })
    // Así quedaba con la versión anterior: el negocio conectado, la cola vacía y esas filas sin subir.
    await push(db, { ...transport, push: async (biz, ch) => transport.push(biz, ch.filter((c) => c.tbl === 'business')) }, B)
    expect(await db.outbox.count()).toBe(0)
    await syncA()
    await syncB()
    expect((await b.appointment.toArray()).map((a) => a.title)).toEqual(['Instalar clóset'])
    expect(await b.doc.count()).toBe(1)
    // La segunda vuelta ya no vuelve a encolar nada.
    let sentAgain = 0
    await syncOnce(db, { ...transport, push: async (biz, ch) => ((sentAgain += ch.length), transport.push(biz, ch)) }, B)
    expect(sentAgain).toBe(0)
  })

  it('lo que el cliente aceptó en su enlace no se pierde si el teléfono sube una copia que aún no lo había visto', async () => {
    const { updateQuote, getQuoteItems } = await import('../data/quotes')
    const c = await createContact(B, 'customer', { name: 'Cliente' })
    const q = await createQuote(B, { contactId: c.id, title: 'Cocina', validUntil: '2099-12-31', items: [{ name: 'Cocina', quantity: 1, unitPriceCents: 500000 }] })
    await db.quote.update(q.id, { shareToken: 'tok_aceptar_1234567890', options: [{ name: 'Básica', priceCents: 500000, desc: '' }, { name: 'Media', priceCents: 650000, desc: '' }] })
    await syncA()
    expect(await s.rpc(null, 'public_accept_quote', ['tok_aceptar_1234567890', 1])).toMatchObject({ ok: true })
    // Sin haber bajado la aceptación, el teléfono edita la misma cotización.
    const items = (await getQuoteItems(q.id)).map((i) => ({ name: i.name, quantity: i.quantity, unitPriceCents: i.unitPriceCents }))
    await updateQuote(q.id, { contactId: c.id, title: 'Cocina integral', validUntil: '2099-12-31', items })
    expect((await db.quote.get(q.id))?.status).toBe('pending')
    await syncA()
    const mine = (await db.quote.get(q.id))!
    expect(mine).toMatchObject({ title: 'Cocina integral', status: 'accepted', chosenOption: 1 })
    expect(mine.acceptedOnline).toBeTruthy()
    await syncB()
    expect(await b.quote.get(q.id)).toMatchObject({ title: 'Cocina integral', status: 'accepted', chosenOption: 1 })
    // Ya enterado, el dueño sí puede regresarla a pendiente.
    await db.quote.update(q.id, { status: 'pending', updatedAt: new Date().toISOString() })
    await syncA()
    expect((await db.quote.get(q.id))?.status).toBe('pending')
  })

  it('la opción que eligió el cliente gana a la que ya había puesto el taller, y queda el aviso de poner ese precio', async () => {
    const { chooseOption, optionsToApply } = await import('../data/quoteOptions')
    const c = await createContact(B, 'customer', { name: 'Cliente' })
    const make = async (token: string) => {
      const q = await createQuote(B, { contactId: c.id, title: 'Cocina', validUntil: '2099-12-31', items: [{ name: 'Cocina', quantity: 1, unitPriceCents: 1000000 }] })
      await db.quote.update(q.id, { shareToken: token, options: [{ name: 'Básica', priceCents: 1000000, desc: '' }, { name: 'Media', priceCents: 1150000, desc: '' }] })
      await chooseOption(q.id, 0)
      return q.id
    }
    const otra = await make('tok_gana_cliente_12345')
    const misma = await make('tok_misma_cliente_1234')
    await syncA()
    await s.rpc(null, 'public_accept_quote', ['tok_gana_cliente_12345', 1])
    await s.rpc(null, 'public_accept_quote', ['tok_misma_cliente_1234', 0])
    // Sin haber bajado la aceptación, el teléfono cambia la nota.
    for (const id of [otra, misma]) await db.quote.update(id, { notes: 'Nota nueva', updatedAt: new Date().toISOString() })
    await push(db, transport, B)
    await syncA()
    expect(await db.quote.get(otra)).toMatchObject({ notes: 'Nota nueva', status: 'accepted', chosenOption: 1, optionApplied: false })
    expect(await db.quote.get(misma)).toMatchObject({ status: 'accepted', chosenOption: 0, optionApplied: true })
    expect(optionsToApply(await db.quote.toArray()).map((x) => [x.quote.id, x.option.name])).toEqual([[otra, 'Media']])
    expect(await s.rpc(null, 'public_quote', ['tok_gana_cliente_12345'])).toMatchObject({ chosenOption: 1, optionApplied: false })
    await chooseOption(otra, 1)
    expect((await db.quote.get(otra))?.totalCents).toBe(1150000)
  })

  it('un cambio a media obra que el cliente aceptó en su enlace tampoco se pierde', async () => {
    const c = await createContact(B, 'customer', { name: 'Cliente' })
    const q = await createQuote(B, { contactId: c.id, title: 'Clóset', validUntil: '2099-12-31', items: [{ name: 'Clóset', quantity: 1, unitPriceCents: 900000 }] })
    const change = { id: crypto.randomUUID(), text: 'Agregar cajonera', cents: 150000, status: 'pendiente', at: '2026-12-01T10:00:00.000Z' }
    const job = { stage: 'corte', changes: [change] }
    await db.quote.update(q.id, { job } as never)
    await syncA()
    // Lo mismo que hace public_accept_change en el servidor.
    const accepted = { ...change, status: 'aceptado', acceptedAt: '2026-12-02T09:00:00.000Z', online: true }
    await s.admin(`update sync_row set data = jsonb_set(data, '{job,changes}', $2::jsonb) where tbl = 'quote' and id = $1`, [q.id, JSON.stringify([accepted])])
    await db.quote.update(q.id, { job: { ...job, stage: 'armado' }, updatedAt: new Date().toISOString() } as never)
    await syncA()
    const saved = (await db.quote.get(q.id)) as unknown as { job: { stage: string; changes: { status: string; online?: boolean; acceptedAt?: string }[] } }
    expect(saved.job.stage).toBe('armado')
    expect(saved.job.changes).toMatchObject([{ status: 'aceptado', online: true, acceptedAt: '2026-12-02T09:00:00.000Z' }])
  })

  it('la página sabe si el precio de la opción ya está puesto, también si el cliente elige otra distinta de la que puso el taller', async () => {
    const c = await createContact(B, 'customer', { name: 'Cliente' })
    const options = [{ name: 'Básica', priceCents: 500000, desc: '' }, { name: 'Media', priceCents: 650000, desc: '' }]
    const make = async (token: string, extra: object) => {
      const q = await createQuote(B, { contactId: c.id, title: 'Cocina', validUntil: '2099-12-31', items: [{ name: 'Cocina', quantity: 1, unitPriceCents: 500000 }] })
      await db.quote.update(q.id, { shareToken: token, options, ...extra })
    }
    await make('tok_sin_opcion_1234567', {})
    await make('tok_misma_opcion_12345', { chosenOption: 1, optionApplied: true })
    await make('tok_otra_opcion_123456', { chosenOption: 0, optionApplied: true })
    await syncA()
    const accept = async (token: string) => {
      await s.rpc(null, 'public_accept_quote', [token, 1])
      return s.rpc(null, 'public_quote', [token])
    }
    expect(await accept('tok_sin_opcion_1234567')).toMatchObject({ status: 'accepted', chosenOption: 1, optionApplied: false })
    expect(await accept('tok_misma_opcion_12345')).toMatchObject({ status: 'accepted', chosenOption: 1, optionApplied: true })
    expect(await accept('tok_otra_opcion_123456')).toMatchObject({ status: 'accepted', chosenOption: 1, optionApplied: false })
  })

  it('la página del cliente recibe las medidas y el descuento de cada artículo', async () => {
    const c = await createContact(B, 'customer', { name: 'Cliente' })
    const q = await createQuote(B, { contactId: c.id, title: 'Cubiertas', validUntil: '2099-12-31', items: [{ name: 'Cubierta', quantity: 2, unitPriceCents: 180000, width: 2.4, height: 0.6, discount: { type: 'percent', value: 10 } }, { name: 'Buró', quantity: 1, unitPriceCents: 205000 }] })
    await db.quote.update(q.id, { shareToken: 'tok_medidas_1234567890' })
    await syncA()
    const r = (await s.rpc(null, 'public_quote', ['tok_medidas_1234567890'])) as { items: object[] }
    expect(r.items).toMatchObject([{ name: 'Cubierta', quantity: 2, unitPriceCents: 180000, width: 2.4, height: 0.6, discountType: 'percent', discountValue: 10 }, { name: 'Buró', quantity: 1, unitPriceCents: 205000 }])
  })

  it('un teléfono nuevo baja todo aunque una fila pesada quede después de una página ligera', async () => {
    const light = await createContact(B, 'customer', { name: 'Ligero', notes: 'x'.repeat(300_000) })
    await syncA()
    const heavy = await createContact(B, 'customer', { name: 'Pesado', notes: 'x'.repeat(2_800_000) })
    await syncA()
    await syncB()
    expect(await b.contact.get(light.id)).toBeTruthy()
    expect(await b.contact.get(heavy.id)).toBeTruthy()
  })

  it('una cotización vencida ya no se puede aceptar desde el enlace', async () => {
    const c = await createContact(B, 'customer', { name: 'Cliente' })
    const q = await createQuote(B, { contactId: c.id, title: 'Vieja', validUntil: '2099-12-31', items: [{ name: 'Mesa', quantity: 1, unitPriceCents: 100000 }] })
    await db.quote.update(q.id, { shareToken: 'tok_vencida_1234567890', validUntil: '2020-01-31' })
    await syncA()
    expect(await s.rpc(null, 'public_accept_quote', ['tok_vencida_1234567890', null])).toEqual({ ok: false, status: 'expired' })
    expect((await s.admin(`select data->>'status' st from sync_row where tbl = 'quote' and id = $1`, [q.id]))[0].st).toBe('pending')
  })

  it('si otro teléfono cambió lo mismo mientras aquí había un cambio sin subir, se avisa (y gana este teléfono)', async () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })
    try {
      const c = await createContact(B, 'customer', { name: 'Ana' })
      await syncA()
      // El otro teléfono (aquí, directo en el servidor) le cambió el nombre.
      await s.admin(`update sync_row set data = data || '{"name":"Ana López","updatedAt":"2026-12-20T10:00:00.000Z"}' where tbl = 'contact' and id = $1`, [c.id])
      await updateContact(c.id, { name: 'Ana Pérez' })
      await syncA()
      expect((await db.contact.get(c.id))?.name).toBe('Ana Pérez')
      expect(JSON.parse(store.get(CLASH_KEY) ?? '[]')).toMatchObject([{ id: c.id, what: 'un contacto' }])
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
