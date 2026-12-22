import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { db } from './db'
import { awaitingAdvance, collectMessage, groupIncoming, loadIncoming, recordIncomingPayment, setPayDate, type IncomingItem } from './incoming'
import { startJob, updateJob } from './jobs'
import type { Business, Transaction } from './types'

const T = '2026-12-03'
const it_ = (id: string, cents: number, date: string): IncomingItem => ({ id, kind: 'fiado', title: id, cents, date, why: date ? 'limite' : '' })

describe('acomodo por semana', () => {
  it('separa lo atrasado, cada semana, más adelante y sin fecha', () => {
    const r = groupIncoming([it_('viejo', 100, '2026-11-20'), it_('hoy', 200, T), it_('sem2', 300, '2026-12-11'), it_('lejos', 400, '2027-02-01'), it_('nada', 500, ''), it_('cero', 0, T)], T)
    const g = Object.fromEntries(r.groups.map((x) => [x.key, x.items.map((i) => i.id)]))
    expect(g).toEqual({ tarde: ['viejo'], s0: ['hoy'], s1: ['sem2'], s2: [], s3: [], despues: ['lejos'], sinfecha: ['nada'] })
    expect(r.totalCents).toBe(1500)
    expect(r.lateCents).toBe(100)
    expect(r.next4Cents).toBe(500)
    expect(r.undatedCents).toBe(500)
  })
})

describe('lo que te deben', () => {
  let biz: Business
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
    biz = await createBusiness({ name: 'House Lite' })
  })
  const sale = async (id: string, extra: Partial<Transaction> = {}) => {
    const d = new Date().toISOString()
    await db.txn.put({ id, businessId: biz.id, type: 'sale', amountCents: 500000, concept: `Closet ${id}`, date: d, paymentMethod: 'cash', status: 'credit', createdAt: d, updatedAt: d, ...extra } as Transaction)
  }

  it('fiados con su fecha límite y obras con su entrega o el día acordado', async () => {
    await sale('f', { dueDate: '2026-12-05' })
    await sale('o')
    await startJob('o', { deliveryDate: '2026-12-15' })
    let r = await loadIncoming(biz.id, T)
    expect(r.totalCents).toBe(1000000)
    expect(r.groups.find((g) => g.key === 's0')!.items.map((i) => i.id)).toEqual(['f'])
    expect(r.groups.find((g) => g.key === 's1')!.items[0]).toMatchObject({ id: 'o', kind: 'obra', why: 'entrega' })

    await setPayDate({ id: 'o', kind: 'obra' }, '2026-12-04')
    r = await loadIncoming(biz.id, T)
    expect(r.groups.find((g) => g.key === 's0')!.items.map((i) => i.id).sort()).toEqual(['f', 'o'])
    await setPayDate({ id: 'f', kind: 'fiado' }, '')
    r = await loadIncoming(biz.id, T)
    expect(r.undatedCents).toBe(500000)
    expect((await db.txn.get('f'))!.dueDate).toBeUndefined()
  })

  it('las obras liquidadas o marcadas como pagadas no salen', async () => {
    await sale('o')
    await startJob('o')
    await updateJob('o', { payDate: '2026-12-04' })
    const j = (await db.txn.get('o'))!
    await db.txn.put({ ...j, job: { ...j.job!, paid: true } })
    expect((await loadIncoming(biz.id, T)).totalCents).toBe(0)
  })

  it('«Ya me pagó» abona a un fiado y liquida una obra', async () => {
    await db.contact.put({ id: 'c', businessId: biz.id, type: 'customer', name: 'Laura Gómez', createdAt: T, updatedAt: T } as never)
    await sale('f', { contactId: 'c', dueDate: '2026-12-05' })
    await sale('o', { contactId: 'c', amountCents: 300000 })
    await startJob('o')
    let items = (await loadIncoming(biz.id, T)).groups.flatMap((g) => g.items)
    const f = items.find((i) => i.id === 'f')!
    await recordIncomingPayment(biz.id, f, 200000)
    const o = items.find((i) => i.id === 'o')!
    expect(await recordIncomingPayment(biz.id, o, 300000)).toEqual({ settled: true })
    items = (await loadIncoming(biz.id, T)).groups.flatMap((g) => g.items)
    expect(items.map((i) => [i.id, i.cents])).toEqual([['f', 300000]])
    await expect(recordIncomingPayment(biz.id, items[0], 999999)).rejects.toThrow('más de lo que te debe')
  })
})

describe('mensaje para cobrar', () => {
  const o = { customer: 'Laura Gómez', businessName: 'House Lite', currency: 'MXN', today: T }
  it('cambia según sea fiado, obra entregada, obra en proceso o falta anticipo', () => {
    expect(collectMessage({ kind: 'fiado', title: 'Closet', cents: 150000, date: '2026-11-30', why: 'limite' }, o)).toMatch(/Hola Laura.*vencido/)
    expect(collectMessage({ kind: 'obra', title: 'Closet', cents: 150000, date: '', why: '', delivered: true }, o)).toMatch(/ya quedó instalado tu closet/)
    expect(collectMessage({ kind: 'aceptada', title: 'Closet', cents: 150000, date: '', why: '' }, o)).toMatch(/anticipo/)
  })
  it('de una obra en proceso: no confunde la entrega con el día de pago ni dice «ese día» sin fecha', () => {
    const obra = { kind: 'obra' as const, title: 'Cocina integral', cents: 1850000 }
    expect(collectMessage({ ...obra, date: '2026-12-31', why: 'entrega' }, o)).toBe('Hola Laura, te saluda House Lite. Vamos avanzando con tu cocina integral; la entrega está para el 31 dic 2026. Te recuerdo que ese día queda un saldo de $18,500.00. Cualquier duda, aquí estoy.')
    expect(collectMessage({ ...obra, date: '2026-12-31', why: 'acordado' }, o)).toBe('Hola Laura, te saluda House Lite. Vamos avanzando con tu cocina integral. Quedamos en que el 31 dic 2026 se cubre el saldo de $18,500.00. Cualquier duda, aquí estoy.')
    expect(collectMessage({ ...obra, date: '', why: '' }, o)).toBe('Hola Laura, te saluda House Lite. Vamos avanzando con tu cocina integral. Te recuerdo que queda un saldo de $18,500.00. ¿Cuándo te queda bien cubrirlo?')
    expect(collectMessage({ ...obra, title: 'Clóset Sra. Lupita', date: '', why: '' }, o)).toContain('tu clóset Sra. Lupita')
  })
})

describe('aviso de anticipo', () => {
  it('avisa las aceptadas hace 3 días o más que siguen sin venta, pidan anticipo o no', () => {
    const q = (id: string, at: string, extra = {}) => ({ id, status: 'accepted', acceptedAt: at, createdAt: at, updatedAt: at, ...extra }) as never
    const r = awaitingAdvance([q('vieja', '2026-11-29T10:00:00Z'), q('nueva', '2026-12-02T10:00:00Z'), q('con', '2026-11-20T10:00:00Z', { advanceCents: 100 }), q('venta', '2026-11-20T10:00:00Z', { transactionId: 't' }), q('pagada', '2026-11-20T10:00:00Z', { job: { paid: true } })], T, 'America/Mexico_City')
    expect(r.map((x: { id: string }) => x.id)).toEqual(['vieja', 'con'])
    // Aceptada el 29 a las 9 pm de México (día 30 en UTC): el día 2 ya son 3 días.
    expect(awaitingAdvance([q('noche', '2026-11-30T03:00:00Z')], '2026-12-02', 'America/Mexico_City')).toHaveLength(1)
  })
})
