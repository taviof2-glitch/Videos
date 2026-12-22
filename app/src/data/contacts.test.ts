import { beforeEach, describe, expect, it } from 'vitest'
import { createContact, deleteContact, findSimilarContact, getContact, listContacts, mergeContacts, updateContact } from './contacts'
import { db } from './db'
import { addPayment } from './debts'
import { createQuote, setQuoteStatus } from './quotes'

const B = 'negocio-1'

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('contactos', () => {
  it('crea un cliente con los datos limpios', async () => {
    const c = await createContact(B, 'customer', { name: '  Olga Acevedo ', phone: ' 33 1234 5678 ', notes: 'Cocina integral' })
    expect(c).toMatchObject({ name: 'Olga Acevedo', phone: '33 1234 5678', type: 'customer', documentId: '', notes: 'Cocina integral' })
  })

  it('exige nombre y un teléfono razonable', async () => {
    await expect(createContact(B, 'customer', { name: ' ' })).rejects.toThrow(/nombre/)
    await expect(createContact(B, 'customer', { name: 'X', phone: 'abc' })).rejects.toThrow(/teléfono/)
    await expect(createContact(B, 'customer', { name: 'X', phone: '123' })).rejects.toThrow(/teléfono/)
    await expect(createContact(B, 'customer', { name: 'X', phone: '+52 (33) 1234-5678' })).resolves.toBeTruthy()
    await expect(createContact(B, 'customer', { name: 'Y' })).resolves.toBeTruthy()
  })

  it('separa clientes, proveedores y negocios', async () => {
    await createContact(B, 'customer', { name: 'Ana' })
    await createContact(B, 'supplier', { name: 'Maderería Sur' })
    await createContact('otro', 'customer', { name: 'Ajeno' })
    expect((await listContacts(B, 'customer')).map((c) => c.name)).toEqual(['Ana'])
    expect((await listContacts(B, 'supplier')).map((c) => c.name)).toEqual(['Maderería Sur'])
  })

  it('busca por nombre sin acentos y por teléfono', async () => {
    await createContact(B, 'customer', { name: 'José Pérez', phone: '33 1111 2222' })
    await createContact(B, 'customer', { name: 'Ana', phone: '(55) 9999-0000' })
    expect((await listContacts(B, 'customer', 'JOSE')).map((c) => c.name)).toEqual(['José Pérez'])
    expect((await listContacts(B, 'customer', '9999')).map((c) => c.name)).toEqual(['Ana'])
    expect((await listContacts(B, 'customer', '55 99')).map((c) => c.name)).toEqual(['Ana'])
    expect(await listContacts(B, 'customer', 'zzz')).toHaveLength(0)
    expect((await listContacts(B, 'customer')).map((c) => c.name)).toEqual(['Ana', 'José Pérez'])
  })

  it('edita sin cambiar el tipo y valida igual que al crear', async () => {
    const c = await createContact(B, 'supplier', { name: 'Ferretería' })
    const u = await updateContact(c.id, { name: 'Ferretería Centro', phone: '3312345678' })
    expect(u).toMatchObject({ type: 'supplier', name: 'Ferretería Centro', createdAt: c.createdAt })
    await expect(updateContact(c.id, { name: '' })).rejects.toThrow(/nombre/)
  })

  it('borrar lo oculta pero conserva la fila', async () => {
    const c = await createContact(B, 'customer', { name: 'Ana' })
    await deleteContact(c.id)
    expect(await getContact(c.id)).toBeUndefined()
    expect(await listContacts(B, 'customer')).toHaveLength(0)
    expect((await db.contact.get(c.id))?.deletedAt).toBeTruthy()
    await expect(updateContact(c.id, { name: 'Otra' })).rejects.toThrow(/no existe/)
  })

  it('no deja borrar a un cliente con cotización aceptada sin cobrar; rechazada sí', async () => {
    const c = await createContact(B, 'customer', { name: 'Rosa' })
    const q = await createQuote(B, { title: 'Cocina', contactId: c.id, validUntil: '2030-01-01', items: [{ name: 'Cocina integral', quantity: 1, unitPriceCents: 4200000 }] })
    await deleteContact(c.id).then(() => db.contact.update(c.id, { deletedAt: undefined })) // pendiente: sí deja
    await setQuoteStatus(q.id, 'accepted')
    await expect(deleteContact(c.id)).rejects.toThrow(/cotización aceptada/)
    expect(await getContact(c.id)).toBeTruthy()
    await setQuoteStatus(q.id, 'rejected')
    await deleteContact(c.id)
    expect(await getContact(c.id)).toBeUndefined()
  })

  it('abonar a un cliente borrado dice cómo recuperarlo', async () => {
    const c = await createContact(B, 'customer', { name: 'Ana' })
    await deleteContact(c.id)
    await expect(addPayment(c.id, 1000)).rejects.toThrow(/Papelera/)
  })
})

describe('contactos repetidos', () => {
  it('encuentra al que ya existe por nombre (sin acentos ni mayúsculas) o por teléfono', async () => {
    const ana = await createContact(B, 'customer', { name: 'Ana Torres', phone: '378 123 4567' })
    expect((await findSimilarContact(B, 'customer', { name: '  ana   tórres ' }))?.id).toBe(ana.id)
    expect((await findSimilarContact(B, 'customer', { name: 'Anita', phone: '+52 378 123 45 67' }))?.id).toBe(ana.id)
    expect(await findSimilarContact(B, 'customer', { name: 'Ana Torres Ruiz' })).toBeUndefined()
    expect(await findSimilarContact(B, 'supplier', { name: 'Ana Torres' })).toBeUndefined() // otro tipo de contacto
    expect(await findSimilarContact(B, 'customer', { name: 'Ana Torres' }, ana.id)).toBeUndefined() // ella misma no cuenta
    await deleteContact(ana.id)
    expect(await findSimilarContact(B, 'customer', { name: 'Ana Torres' })).toBeUndefined()
  })

  it('«+ Nuevo cliente…» reutiliza al que ya existe en vez de crear otro igual', async () => {
    const { resolveContactId, NEW_OPTION } = await import('../ui/forms')
    const ana = await createContact(B, 'customer', { name: 'Ana Torres', phone: '378 123 4567' })
    expect(await resolveContactId(B, 'customer', NEW_OPTION, 'ana torres')).toBe(ana.id)
    // Mismo nombre con otro teléfono es otra persona.
    const otra = await resolveContactId(B, 'customer', NEW_OPTION, 'Ana Torres', undefined, { phone: '33 9999 0000' })
    expect(otra).not.toBe(ana.id)
    expect(await listContacts(B, 'customer')).toHaveLength(2)
  })

  it('juntar pasa ventas, abonos, cotizaciones y citas al otro y borra el repetido', async () => {
    const { createSale } = await import('./transactions')
    const { contactBalance, contactDebts } = await import('./debts')
    const ana = await createContact(B, 'customer', { name: 'Ana Torres', notes: 'Paga los viernes' })
    const rep = await createContact(B, 'customer', { name: 'ana torres', phone: '378 123 4567', address: 'Hidalgo 12' })
    const sale = await createSale(B, { amountCents: 100000, credit: true, contactId: rep.id })
    await addPayment(rep.id, 40000)
    const quote = await createQuote(B, { title: 'Clóset', contactId: rep.id, validUntil: '2027-01-31', items: [{ name: 'Clóset', quantity: 1, unitPriceCents: 500000 }] })
    await db.appointment.add({ id: 'cita', businessId: B, contactId: rep.id, date: '2026-12-30', createdAt: '', updatedAt: '' } as never)
    await createSale(B, { amountCents: 5000, credit: true, contactId: ana.id })

    const kept = await mergeContacts(rep.id, ana.id)
    expect(kept).toMatchObject({ id: ana.id, name: 'Ana Torres', phone: '378 123 4567', address: 'Hidalgo 12', notes: 'Paga los viernes' })
    expect(await getContact(rep.id)).toBeUndefined()
    expect(await contactBalance(ana.id)).toBe(65000)
    expect(await contactBalance(rep.id)).toBe(0)
    const debt = (await contactDebts(ana.id)).find((d) => d.txn.id === sale.id)!
    expect(debt).toMatchObject({ paidCents: 40000, remainingCents: 60000 })
    // El abono no cambia de dueño (el libro solo crece): el viejo queda anulado y hay uno igual a nombre de Ana.
    const pays = await db.payment.toArray()
    expect(pays.filter((p) => !p.deletedAt)).toMatchObject([{ contactId: ana.id, amountCents: 40000, transactionId: sale.id }])
    expect(pays.filter((p) => p.deletedAt)).toMatchObject([{ contactId: rep.id, amountCents: 40000 }])
    expect((await db.quote.get(quote.id))!.contactId).toBe(ana.id)
    expect((await db.appointment.get('cita'))!.contactId).toBe(ana.id)
  })

  it('no junta un cliente con un proveedor ni consigo mismo', async () => {
    const ana = await createContact(B, 'customer', { name: 'Ana' })
    const sur = await createContact(B, 'supplier', { name: 'Maderería Sur' })
    await expect(mergeContacts(ana.id, ana.id)).rejects.toThrow(/otro contacto/)
    await expect(mergeContacts(ana.id, sur.id)).rejects.toThrow(/dos clientes o dos proveedores/)
    expect(await getContact(ana.id)).toBeTruthy()
  })
})
