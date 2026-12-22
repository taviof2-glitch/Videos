// Obras viejas guardadas en la venta de una cotización: pasan a la cotización sin pisar lo del otro teléfono,
// sin salir dos veces y sin soltar sus gastos ni sus citas. Y recuperar algo borrado no anota dinero de más.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SyncBackend } from '../sync/backend'
import { syncData, type Change, type PullRow } from '../sync/engine'
import { initSync, stopSyncForTests, syncNow } from '../sync/runner'
import { cursorKey, linkKey } from '../sync/tables'
import { createAppointment } from './agenda'
import { balanceForRange } from './balance'
import { createBusiness } from './business'
import { createContact, deleteContact, listContacts } from './contacts'
import { db } from './db'
import { contactBalance, debtSummary, listPayments, voidPayment } from './debts'
import { loadForecast } from './forecast'
import { incomingItems } from './incoming'
import { addJobPhoto, findJob, listJobs, relinkLocalJobs, relinkSaleJobs, removeJob, setJobStage, startJob, updateJob } from './jobs'
import { convertQuote, createQuote, deleteQuote, getQuote, reopenQuote } from './quotes'
import { settleJob } from './settle'
import { setQuoteColor } from './swatches'
import { createExpense, createSale, getTransaction, listTransactions, restoreTransaction, voidTransaction } from './transactions'
import { restoreTrash } from './trash'
import type { QuoteJob } from './types'

const session = { userId: 'u1', email: 'duena@example.com' }
const HOY = '2026-12-22'
let B: string
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  B = (await createBusiness({ name: 'Taller' })).id
})
afterEach(() => stopSyncForTests())

const JOB: QuoteJob = { stage: 'corte', startedAt: '2026-12-01T10:00:00.000Z', stageAt: '2026-12-02' }
async function cotizacion(cents = 1000000) {
  const c = await createContact(B, 'customer', { name: 'Olga', phone: '33 1234 5678' })
  const q = await createQuote(B, { title: 'Clóset', contactId: c.id, validUntil: '2027-01-31', items: [{ name: 'Clóset', quantity: 1, unitPriceCents: cents }] })
  return { c, q }
}
/** Como se guardaba antes: la obra en la venta. */
async function obraVieja() {
  const { c, q } = await cotizacion()
  const { sale } = await convertQuote(q.id, { credit: true, advanceCents: 400000 })
  await db.txn.update(sale.id, { job: JOB })
  return { c, q, sale }
}

/** Servidor de mentiras: gana el último que sube, como el de verdad. */
function server() {
  const rows = new Map<string, PullRow>()
  let rev = 0
  let down = false
  const put = (tbl: string, data: Record<string, unknown>) => rows.set(`${tbl}:${String(data.id)}`, { tbl, id: String(data.id), parent_id: null, data: structuredClone(data), deleted_at: null, rev: ++rev })
  const backend: SyncBackend = {
    getSession: async () => session, onSessionChange: () => undefined, signIn: async () => session, resendConfirmation: async () => undefined, signOut: async () => undefined,
    businessStatus: async () => 'member' as const, claimBusiness: async () => undefined, myBusinesses: async () => [], getCatalogPage: async () => null, setCatalogPage: async () => ({ slug: 'x', enabled: true }),
    push: async (_b: string, changes: Change[]) => { if (down) throw new TypeError('Failed to fetch'); for (const c of changes) if ('row' in c) put(c.tbl, c.row); return [] },
    pull: async (_b: string, after: number) => {
      if (down) throw new TypeError('Failed to fetch')
      return [...rows.values()].filter((r) => Number(r.rev) > after).sort((a, b) => Number(a.rev) - Number(b.rev))
    },
  }
  const job = (tbl: string, id: string) => (rows.get(`${tbl}:${id}`)?.data as { job?: QuoteJob } | undefined)?.job
  return { backend, job, put, rows, setDown: (v: boolean) => { down = v } }
}
type Copy = Record<string, unknown[]>
const saveDevice = async (): Promise<Copy> => Object.fromEntries(await Promise.all(db.tables.map(async (t) => [t.name, await t.toArray()] as const)))
const loadDevice = async (c: Copy) => { for (const t of db.tables) { await t.clear(); await t.bulkPut(c[t.name]) } await db.outbox.clear(); await db.outbox.bulkPut(c.outbox as never[]) }
const connect = () => db.syncState.put({ key: linkKey(B), value: { businessId: B, ...session } })

describe('obras viejas con dos teléfonos', () => {
  it('el segundo teléfono que abre la versión nueva no borra el avance del primero', async () => {
    const { q, sale } = await obraVieja()
    await connect()
    const s = server()
    for (const t of ['business', 'contact', 'quote', 'txn', 'payment']) for (const r of await db.table(t).toArray()) s.put(t, r)
    await db.outbox.clear()
    await db.syncState.put({ key: cursorKey(B), value: s.rows.size })
    const segundo = await saveDevice()

    // El dueño abre la versión nueva, sincroniza y avanza la obra.
    expect(await relinkLocalJobs(B)).toBe(0)
    await initSync(s.backend)
    await syncNow()
    expect((await getQuote(q.id))?.job?.stage).toBe('corte')
    expect((await getTransaction(sale.id))?.job).toBeUndefined()
    await setJobStage(q.id, 'listo', HOY)
    await updateJob(q.id, { note: 'Nota del dueño' })
    await addJobPhoto(q.id, 'data:image/jpeg;base64,AAAA')
    await syncNow()
    expect(s.job('quote', q.id)).toMatchObject({ stage: 'listo', note: 'Nota del dueño' })
    stopSyncForTests()

    // El otro teléfono, con los datos de antes, abre la versión nueva: sin señal no mueve nada; al bajar, tampoco pisa.
    s.setDown(true)
    await syncNow()
    await loadDevice(segundo)
    expect(await relinkLocalJobs(B)).toBe(0)
    await initSync(s.backend)
    await syncNow()
    expect((await getTransaction(sale.id))?.job?.stage).toBe('corte')
    expect(await db.outbox.count()).toBe(0)
    s.setDown(false)
    await syncNow()
    await syncNow()
    expect(s.job('quote', q.id)).toMatchObject({ stage: 'listo', stageAt: HOY, note: 'Nota del dueño', photos: ['data:image/jpeg;base64,AAAA'] })
    expect(s.job('txn', sale.id)).toBeUndefined()
    expect(await listJobs(B)).toHaveLength(1)
  })

  /** Una vuelta de sincronización como la del runner. */
  const vuelta = (s: ReturnType<typeof server>) => syncData(db, s.backend, B, undefined, () => relinkSaleJobs(B))

  /** Los dos teléfonos con la obra vieja en la venta; el primero ya la pasó a la cotización y la avanzó. Queda puesto el segundo, sin señal. */
  async function segundoAtrasado(primero?: (q: string) => Promise<unknown>) {
    const { q, sale } = await obraVieja()
    await connect()
    const s = server()
    for (const t of ['business', 'contact', 'quote', 'txn', 'payment']) for (const r of await db.table(t).toArray()) s.put(t, r)
    await db.outbox.clear()
    await db.syncState.put({ key: cursorKey(B), value: s.rows.size })
    const segundo = await saveDevice()
    await vuelta(s)
    await (primero ?? (async (id) => {
      await setJobStage(id, 'listo', HOY)
      await updateJob(id, { note: 'Nota del dueño' })
      await addJobPhoto(id, 'data:image/jpeg;base64,AAAA')
    }))(q.id)
    await vuelta(s)
    await loadDevice(segundo)
    const conecta = async () => { await vuelta(s); await vuelta(s) }
    return { q, sale, s, conecta }
  }
  const AVANCE = { stage: 'listo', note: 'Nota del dueño', photos: ['data:image/jpeg;base64,AAAA'] }

  it('un cambio sin subir en la cotización del segundo teléfono no borra la obra', async () => {
    const { q, sale, s, conecta } = await segundoAtrasado()
    await setQuoteColor(q.id, 'Nogal')
    await conecta()
    expect(s.job('quote', q.id)).toMatchObject(AVANCE)
    expect(s.job('txn', sale.id)).toBeUndefined()
    expect(await getQuote(q.id)).toMatchObject({ color: 'Nogal', job: AVANCE })
    expect(await listJobs(B)).toHaveLength(1)
  })

  it('una obra nueva del primero tampoco se pierde con un cambio sin subir del segundo', async () => {
    const { q } = await cotizacion()
    await connect()
    const s = server()
    for (const t of ['business', 'contact', 'quote']) for (const r of await db.table(t).toArray()) s.put(t, r)
    await db.outbox.clear()
    await db.syncState.put({ key: cursorKey(B), value: s.rows.size })
    s.put('quote', { ...(await getQuote(q.id)), status: 'accepted', job: JOB, updatedAt: '2026-12-22T10:00:00.000Z' })
    await setQuoteColor(q.id, 'Nogal')
    await vuelta(s)
    expect(s.job('quote', q.id)).toMatchObject(JOB)
  })

  it('borrar la venta sin señal en el segundo no borra la obra ni su avance', async () => {
    const { q, sale, s, conecta } = await segundoAtrasado()
    for (const p of await listPayments(B)) await voidPayment(p.batchId)
    await voidTransaction(sale.id)
    expect((await listJobs(B)).map((j) => j.id)).toEqual([q.id]) // también antes de tener señal
    await conecta()
    expect(s.job('quote', q.id)).toMatchObject(AVANCE)
    expect((await listJobs(B)).map((j) => [j.id, j.balanceCents])).toEqual([[q.id, 1000000]])
  })

  it('y si el primero ya la había liquidado, regresa a por cobrar', async () => {
    const { q, sale, conecta } = await segundoAtrasado((id) => setJobStage(id, 'liquidado', HOY))
    for (const p of await listPayments(B)) await voidPayment(p.batchId)
    await voidTransaction(sale.id)
    await conecta()
    expect((await getQuote(q.id))?.job?.stage).toBe('instalado')
    expect((await incomingItems(B, HOY)).map((i) => i.cents)).toEqual([1000000])
  })

  it('borrar la venta sin señal conserva la firma, la entrega y el costo anotados en el segundo', async () => {
    const { q, sale, s, conecta } = await segundoAtrasado()
    const suyo = { deliveryDate: '2027-01-15', signature: 'data:image/png;base64,AAAA', realMaterialCents: 123400 }
    await updateJob(sale.id, suyo)
    for (const p of await listPayments(B)) await voidPayment(p.batchId)
    await voidTransaction(sale.id)
    await conecta()
    expect(s.job('quote', q.id)).toMatchObject({ ...AVANCE, ...suyo })
  })

  it('borrar la venta y volver a cobrar sin señal deja la obra liquidada', async () => {
    const { q, sale, s, conecta } = await segundoAtrasado()
    await vuelta(s)
    await db.quote.toCollection().modify((x) => { s.put('quote', { ...x, color: 'Nogal' }) })
    for (const p of await listPayments(B)) await voidPayment(p.batchId)
    await voidTransaction(sale.id)
    await setJobStage(q.id, 'liquidado', HOY)
    await conecta()
    expect(s.job('quote', q.id)?.stage).toBe('liquidado')
  })

  it('una obra que el segundo quitó a propósito no revive con el avance del primero', async () => {
    const { q, sale, s, conecta } = await segundoAtrasado()
    await removeJob(sale.id)
    await conecta()
    expect(s.job('quote', q.id)).toBeUndefined()
    expect(s.job('txn', sale.id)).toBeUndefined()
    expect(await listJobs(B)).toHaveLength(0)
    await startJob(q.id) // volver a hacerla obra sí se puede
    await vuelta(s)
    expect(s.job('quote', q.id)?.stage).toBe('anticipo')
  })

  it('una obra que el primero quitó a propósito no revive con un cambio sin subir del segundo', async () => {
    const { q, sale, s, conecta } = await segundoAtrasado((id) => removeJob(id))
    await setQuoteColor(q.id, 'Nogal')
    await db.txn.update(sale.id, { concept: 'Clóset grande', updatedAt: new Date().toISOString() })
    await conecta()
    expect(s.job('quote', q.id)).toBeUndefined()
    expect(s.job('txn', sale.id)).toBeUndefined()
    expect(await listJobs(B)).toHaveLength(0)
  })

  it('con la sesión cerrada tampoco se mueve: los datos pueden estar atrasados', async () => {
    const { sale } = await obraVieja()
    await db.syncState.put({ key: cursorKey(B), value: 9 })
    expect(await relinkLocalJobs(B)).toBe(0)
    expect((await getTransaction(sale.id))?.job).toBeTruthy()
    await db.syncState.delete(cursorKey(B))
    expect(await relinkLocalJobs(B)).toBe(1) // sin cuenta nunca conectada: al abrir, como antes
  })
})

describe('la misma obra en la venta y en la cotización', () => {
  it('sale una sola vez, con un solo saldo, y se escribe en la cotización', async () => {
    const { q, sale } = await obraVieja()
    await db.quote.update(q.id, { job: { ...JOB, stage: 'armado', stageAt: '2026-12-10' } })
    await createExpense(B, { amountCents: 1000, concept: 'Pijas', jobId: sale.id })
    const jobs = await listJobs(B)
    expect(jobs.map((j) => [j.id, j.job.stage, j.balanceCents, j.spentCents])).toEqual([[q.id, 'armado', 600000, 1000]])
    expect(findJob(jobs, sale.id)?.id).toBe(q.id)
    expect((await incomingItems(B, HOY)).reduce((n, i) => n + i.cents, 0)).toBe(600000)
    await setJobStage(sale.id, 'listo', HOY) // desde una pantalla abierta con el id viejo
    expect((await getQuote(q.id))?.job?.stage).toBe('listo')
    await removeJob(q.id)
    expect(await listJobs(B)).toHaveLength(0)
  })

  it('al juntarlas no se pierde lo que solo estaba en la venta ni se marca pagada', async () => {
    const { q, sale } = await obraVieja()
    await db.quote.update(q.id, { job: { ...JOB, stage: 'listo', stageAt: '2026-12-20', note: 'Nogal', photos: ['a'], photoStages: ['corte'] } })
    await db.txn.update(sale.id, { job: { ...JOB, note: 'Llamar antes', paid: true, photos: ['a', 'b'], photoStages: ['corte', 'armado'] } })
    expect(await relinkSaleJobs(B)).toBe(1)
    expect((await getTransaction(sale.id))?.job).toBeUndefined()
    const job = (await getQuote(q.id))!.job!
    expect(job).toMatchObject({ stage: 'listo', note: 'Nogal\nLlamar antes', photos: ['a', 'b'], photoStages: ['corte', 'armado'] })
    expect(job.paid).toBeUndefined()
    expect((await listJobs(B))[0].balanceCents).toBe(600000)
  })

  it('las citas de Agenda siguen a la obra', async () => {
    const { q, sale } = await obraVieja()
    const cita = await createAppointment(B, { kind: 'instalar', date: '2026-12-24', title: 'Instalar', address: '', note: '', linkId: sale.id })
    await relinkSaleJobs(B)
    expect((await db.appointment.get(cita.id))?.linkId).toBe(q.id)
  })
})

describe('venta fiada con anticipo', () => {
  it('con una hora de hoy que aún no llega, guarda la venta y el anticipo', async () => {
    const { c } = await cotizacion()
    const date = new Date(Date.now() + 3 * 3_600_000).toISOString()
    const sale = await createSale(B, { amountCents: 600000, concept: 'Mesa', contactId: c.id, credit: true, advanceCents: 300000, date })
    expect(sale.date).toBe(date)
    const [abono] = await listPayments(B)
    expect(abono).toMatchObject({ amountCents: 300000, transactionId: sale.id })
    expect(Date.parse(abono.date)).toBeLessThanOrEqual(Date.now())
    expect((await debtSummary(B, 'receivable', HOY)).totalCents).toBe(300000)
  })

  it('si el anticipo no se puede anotar, tampoco queda la venta', async () => {
    const { c } = await cotizacion()
    await db.contact.update(c.id, { deletedAt: new Date().toISOString() })
    await expect(createSale(B, { amountCents: 600000, concept: 'Mesa', contactId: c.id, credit: true, advanceCents: 300000 })).rejects.toThrow('se borró')
    await expect(createSale(B, { amountCents: 600000, concept: 'Mesa', contactId: c.id, credit: true, advanceCents: 700000 })).rejects.toThrow('anticipo')
    expect(await listTransactions(B)).toHaveLength(0)
  })
})

describe('borrar y recuperar', () => {
  it('borrar la venta de una obra «Liquidada» la regresa a por cobrar; recuperarla la deja liquidada', async () => {
    const { c, q } = await cotizacion()
    await startJob(q.id)
    await setJobStage(q.id, 'instalado', '2026-12-18')
    const { saleId } = await settleJob(B, q.id)
    await setJobStage(q.id, 'liquidado', HOY)
    await voidTransaction(saleId!)
    expect((await getQuote(q.id))?.job).toMatchObject({ stage: 'instalado', deliveredAt: '2026-12-18' })
    expect((await incomingItems(B, HOY)).map((i) => i.cents)).toEqual([1000000])
    await expect(deleteContact(c.id)).rejects.toThrow('sin cobrar')
    await restoreTransaction(saleId!)
    expect((await getQuote(q.id))?.job).toMatchObject({ stage: 'liquidado', stageAt: HOY, deliveredAt: '2026-12-18' })
    expect(await incomingItems(B, HOY)).toEqual([])
  })

  it('una venta borrada con la versión anterior se vuelve a ligar a su cotización al recuperarla', async () => {
    const { q } = await cotizacion()
    await startJob(q.id)
    const { sale } = await convertQuote(q.id)
    await db.txn.update(sale.id, { deletedAt: new Date().toISOString() }) // la cotización quedó «convertida» apuntando a la borrada
    const back = await restoreTransaction(sale.id)
    expect(await getQuote(q.id)).toMatchObject({ status: 'converted', transactionId: back.id })
    expect((await listJobs(B))[0].balanceCents).toBe(0)
    await settleJob(B, q.id)
    expect((await balanceForRange(B, {})).incomeCents).toBe(1000000)
  })

  it('«Dejarla como aceptada» regresa a por cobrar una obra liquidada cuya venta se borró con la versión anterior', async () => {
    const { q } = await cotizacion()
    await startJob(q.id)
    await setJobStage(q.id, 'instalado', '2026-12-18')
    const { saleId } = await settleJob(B, q.id)
    await setJobStage(q.id, 'liquidado', HOY)
    await db.txn.update(saleId!, { deletedAt: new Date().toISOString() })
    expect(await incomingItems(B, HOY)).toEqual([])
    await reopenQuote(q.id)
    expect((await getQuote(q.id))?.job).toMatchObject({ stage: 'instalado', stageAt: '2026-12-18' })
    expect((await incomingItems(B, HOY)).map((i) => i.cents)).toEqual([1000000])
  })

  it('anular el último abono de una obra liquidada la regresa al dinero por cobrar, igual que en Deudas', async () => {
    const { q } = await cotizacion()
    await startJob(q.id)
    await convertQuote(q.id, { credit: true, advanceCents: 400000 })
    const antes = new Set((await listPayments(B)).map((p) => p.batchId))
    await settleJob(B, q.id)
    await setJobStage(q.id, 'liquidado', HOY)
    expect(await incomingItems(B, HOY)).toEqual([])
    await voidPayment((await listPayments(B)).find((p) => !antes.has(p.batchId))!.batchId)
    expect((await debtSummary(B, 'receivable', HOY)).totalCents).toBe(600000)
    expect((await incomingItems(B, HOY)).map((i) => i.cents)).toEqual([600000])
    const f = await loadForecast((await db.business.get(B))!, HOY)
    expect(f.undatedInCents + f.weeks.reduce((n, w) => n + w.inCents, 0)).toBe(600000)
  })

  it('recuperar de la Papelera una cotización que es obra trae sus gastos y sus citas', async () => {
    const { q } = await cotizacion()
    await startJob(q.id)
    const gasto = await createExpense(B, { amountCents: 35000, concept: 'Bisagras', jobId: q.id })
    const cita = await createAppointment(B, { kind: 'instalar', date: '2026-12-24', title: 'Instalar', address: '', note: '', linkId: q.id })
    await deleteQuote(q.id)
    await restoreTrash(B, 'quote', q.id)
    const [obra] = await listJobs(B)
    expect(obra.id).not.toBe(q.id)
    expect(obra.spentCents).toBe(35000)
    expect((await getTransaction(gasto.id))?.jobId).toBe(obra.id)
    expect((await db.appointment.get(cita.id))?.linkId).toBe(obra.id)
  })

  it('recuperar una venta que es obra, o una cita suelta, no deja la cita sin su obra', async () => {
    const sale = await createSale(B, { amountCents: 500000, concept: 'Mesa' })
    await startJob(sale.id)
    const cita = { id: crypto.randomUUID(), businessId: B, date: HOY, title: 'Instalar', linkId: sale.id, createdAt: HOY, updatedAt: HOY } as never
    const otra = { ...(cita as object), id: crypto.randomUUID(), title: 'Medir', deletedAt: new Date().toISOString() } as never
    await db.appointment.bulkPut([cita, otra])
    await voidTransaction(sale.id)
    const back = await restoreTransaction(sale.id)
    await restoreTrash(B, 'appointment', (otra as { id: string }).id)
    const vivas = (await db.appointment.where({ businessId: B }).toArray()).filter((a) => !a.deletedAt)
    expect(vivas.map((a) => a.linkId)).toEqual([back.id, back.id])
  })

  it('no recupera la venta de una cotización que ya se cobró otra vez', async () => {
    const { q } = await cotizacion()
    const { sale } = await convertQuote(q.id)
    await voidTransaction(sale.id)
    const otra = await convertQuote(q.id)
    await expect(restoreTransaction(sale.id)).rejects.toThrow('ya se cobró otra vez')
    expect((await balanceForRange(B, {})).incomeCents).toBe(1000000)
    await voidTransaction(otra.sale.id)
    await restoreTransaction(sale.id) // borrada la segunda, sí
    expect((await balanceForRange(B, {})).incomeCents).toBe(1000000)
  })

  it('recuperar al cliente permite cobrarle: lo suyo pasa al registro nuevo', async () => {
    const { c, q } = await cotizacion()
    const deuda = await createSale(B, { amountCents: 50000, concept: 'Repisa', contactId: c.id, credit: true, advanceCents: 20000 })
    await db.contact.update(c.id, { deletedAt: new Date().toISOString() })
    await expect(convertQuote(q.id, { credit: true, advanceCents: 100000 })).rejects.toThrow('Papelera')
    await restoreTrash(B, 'contact', c.id)
    const [nuevo] = await listContacts(B, 'customer')
    await convertQuote(q.id, { credit: true, advanceCents: 100000 })
    expect((await getTransaction(deuda.id))?.contactId).toBe(nuevo.id)
    expect(await contactBalance(nuevo.id)).toBe(30000 + 900000)
    expect((await listPayments(B)).reduce((n, p) => n + p.amountCents, 0)).toBe(120000)
  })

  it('un gasto recuperado sigue a su obra, o queda sin obra si ya no existe', async () => {
    const venta = await createSale(B, { amountCents: 800000, concept: 'Cocina' })
    await startJob(venta.id)
    const gasto = await createExpense(B, { amountCents: 120000, concept: 'Melamina', jobId: venta.id })
    const otro = await createExpense(B, { amountCents: 5000, concept: 'Pijas', jobId: venta.id })
    await voidTransaction(gasto.id)
    await voidTransaction(otro.id)
    await voidTransaction(venta.id)
    const g = await restoreTransaction(gasto.id)
    expect((await getTransaction(g.id))?.jobId).toBeUndefined()
    const back = await restoreTransaction(venta.id)
    expect((await getTransaction(g.id))?.jobId).toBe(back.id) // volvió su obra: vuelve con ella
    expect((await restoreTransaction(otro.id)).jobId).toBe(back.id) // y al revés también
    expect((await listJobs(B))[0].spentCents).toBe(125000)
  })

  it('un gasto borrado antes de mover la obra a la cotización vuelve a la obra', async () => {
    const { q, sale } = await obraVieja()
    const gasto = await createExpense(B, { amountCents: 1000, concept: 'Pijas', jobId: sale.id })
    await voidTransaction(gasto.id)
    await relinkSaleJobs(B)
    expect((await restoreTransaction(gasto.id)).jobId).toBe(q.id)
  })
})
