import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { DEFAULT_SPECS } from './cutlist'
import { db } from './db'
import { addJobPhoto, awaitingPayment, balanceDue, balanceReminder, removeJobPhoto, dueThisWeek, isLate, jobSummary, listJobs, parseHours, relinkSaleJobs, removeJob, setJobStage, startJob, updateJob, warrantyUntil } from './jobs'
import { jobLosing, jobProfit, jobsProfitBetween, shoppingList, shoppingText } from './jobProfit'
import { DEFAULT_CONFIG, saveQuoterQuote } from './quoter'
import { getQuote, setQuoteStatus } from './quotes'
import type { Business } from './types'

let biz: Business
const x = { customer: 'Ana', description: '', delivery: '2 semanas', iva: false, ivaRate: 16, phone: '' }
const tv = { type: 'tv', q: 1, km: 0, suave: true, pint: false, cub: false, xmat: 0, xhrs: 0, med: DEFAULT_SPECS.tv }
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'Taller' })
})

describe('horas escritas a mano', () => {
  it('acepta coma o punto decimal; lo que no es una cantidad no se guarda', () => {
    expect(['2,5', ' 2.5 ', '2.5 h', '0', '', 'abc', '-3'].map(parseHours)).toEqual([2.5, 2.5, 2.5, 0, undefined, undefined, undefined])
  })
})

describe('ganancia de una obra que no salió del cotizador', () => {
  it('anotar horas sin material no infla la ganancia supuesta', () => {
    const item = { incomeCents: 1280000, job: { stage: 'corte' as const, startedAt: '' } }
    const before = jobProfit({}, item)
    const after = jobProfit({}, { ...item, job: { ...item.job, realHours: 2.5 } })
    expect(after.profitCents).toBe(before.profitCents)
    expect(after.laborCents).toBeGreaterThan(0)
    expect(after.materialCents + after.laborCents).toBe(before.realCostCents)
  })
})

describe('obras del taller', () => {
  it('pasar a obra una cotización rechazada la reabre como aceptada', async () => {
    const q = await saveQuoterQuote(biz, tv, x)
    await setQuoteStatus(q.id, 'rejected')
    await startJob(q.id)
    expect(await getQuote(q.id)).toMatchObject({ status: 'accepted', job: { stage: 'anticipo' } })
  })

  it('una cotización pasa a obra y avanza por etapas; al instalar se anota la entrega', async () => {
    const q = await saveQuoterQuote(biz, tv, x)
    await startJob(q.id, { deliveryDate: '2026-12-05' })
    expect((await getQuote(q.id))!.job).toMatchObject({ stage: 'anticipo', deliveryDate: '2026-12-05' })
    await expect(startJob(q.id)).rejects.toThrow('ya es una obra')
    await setJobStage(q.id, 'corte')
    expect((await getQuote(q.id))!.job!.deliveredAt).toBeUndefined()
    await setJobStage(q.id, 'instalado', '2026-12-04')
    expect((await getQuote(q.id))!.job).toMatchObject({ stage: 'instalado', deliveredAt: '2026-12-04' })
    // Si se regresa de etapa, deja de contar como entregada.
    await setJobStage(q.id, 'armado')
    expect((await getQuote(q.id))!.job!.deliveredAt).toBeUndefined()
    expect((await listJobs(biz.id)).length).toBe(1)
    await removeJob(q.id)
    expect((await getQuote(q.id))!.job).toBeUndefined()
    expect((await getQuote(q.id))!.quoter).toBeTruthy()
  })

  it('atrasadas y entregas de la semana', async () => {
    const job = (deliveryDate: string, stage: 'corte' | 'instalado' = 'corte') => ({ stage, startedAt: '', deliveryDate })
    // 2026-11-25 es miércoles: la semana acaba el domingo 29.
    expect(isLate(job('2026-11-20'), '2026-11-25')).toBe(true)
    expect(isLate(job('2026-11-20', 'instalado'), '2026-11-25')).toBe(false)
    expect(isLate(job('2026-11-25'), '2026-11-25')).toBe(false)
    expect(dueThisWeek(job('2026-11-28'), '2026-11-25')).toBe(true)
    expect(dueThisWeek(job('2026-12-02'), '2026-11-25')).toBe(false)
    const a = await saveQuoterQuote(biz, tv, x)
    const b = await saveQuoterQuote(biz, tv, { ...x, customer: 'Luis' })
    await startJob(a.id, { deliveryDate: '2026-11-20' })
    await startJob(b.id, { deliveryDate: '2026-11-27' })
    expect(await jobSummary(biz, '2026-11-25')).toEqual({ active: 2, late: 1, thisWeek: 1, unpaid: 0 })
  })

  it('ganancia real: lo cobrado menos material y horas reales, contra lo estimado', async () => {
    const q = await saveQuoterQuote(biz, tv, x)
    await startJob(q.id)
    // Sin anotar nada, se calcula solo con el cotizador: material y horas de la cotización.
    const auto = jobProfit(biz, (await listJobs(biz.id))[0])
    expect(auto).toMatchObject({ auto: true, materialFrom: 'cotizador', hoursFrom: 'cotizador' })
    expect(auto.materialCents).toBeGreaterThan(0)
    expect(auto.profitCents).toBeGreaterThan(0)
    await updateJob(q.id, { realMaterialCents: 150000, realHours: 10 })
    const quote = (await getQuote(q.id))!
    const p = jobProfit(biz, (await listJobs(biz.id))[0])
    expect(p).toMatchObject({ auto: false, materialFrom: 'real', hoursFrom: 'real' })
    // Hora de taller: (20,000 + 8,000) / (24 × 9) = $129.63
    expect(p.realCostCents).toBe(150000 + 129630)
    expect(p.profitCents).toBe(quote.subtotalCents - p.realCostCents)
    expect(p.overCents).toBe(p.realCostCents - quote.quoter!.costCents)
    // Obra que no salió del cotizador: sin decir qué mueble es se supone el margen; diciéndolo, se calcula.
    const item = (await listJobs(biz.id))[0]
    const bare = { ...item, quote: { ...item.quote!, quoter: undefined }, job: { ...item.job, realMaterialCents: undefined, realHours: undefined } }
    expect(jobProfit(biz, bare).materialFrom).toBe('margen')
    expect(jobProfit(biz, { ...bare, job: { ...bare.job, est: { type: 'tv', q: 1 } } })).toMatchObject({ materialFrom: 'cotizador', hoursFrom: 'cotizador' })
    // Aviso de obra que pierde: solo con gasto real y pasándose de lo cotizado.
    expect(jobLosing(auto)).toBe(false)
    await updateJob(q.id, { realMaterialCents: 99999900 })
    expect(jobLosing(jobProfit(biz, (await listJobs(biz.id))[0]))).toBe(true)
    await updateJob(q.id, { realMaterialCents: 150000 })
    await updateJob(q.id, { realHours: undefined, note: 'color nogal', warrantyMonths: 12 })
    expect((await getQuote(q.id))!.job).toMatchObject({ realMaterialCents: 150000, note: 'color nogal', warrantyMonths: 12 })
    expect((await getQuote(q.id))!.job!.realHours).toBeUndefined()
  })

  it('el cronómetro a medias no infla la ganancia: cuenta lo planeado hasta que la obra queda lista', async () => {
    const q = await saveQuoterQuote(biz, tv, x)
    await startJob(q.id)
    const item = (await listJobs(biz.id))[0]
    const antes = jobProfit(biz, item)
    // Tres segundos de corte: no hay horas reales todavía.
    const corto = { ...item, job: { ...item.job, timer: { ms: { corte: 3000 } } } }
    expect(jobProfit(biz, corto)).toMatchObject({ hoursFrom: 'cotizador', profitCents: antes.profitCents })
    // Media hora trabajada de una obra en corte: sigue contando lo planeado.
    const medias = { ...item, job: { ...item.job, stage: 'corte' as const, timer: { ms: { corte: 1_800_000 } }, realHours: 0.5 } }
    expect(jobProfit(biz, medias)).toMatchObject({ hoursFrom: 'cotizador', hours: antes.hours, profitCents: antes.profitCents })
    // Ya lista: las horas del cronómetro son las reales.
    expect(jobProfit(biz, { ...medias, job: { ...medias.job, stage: 'listo' as const } })).toMatchObject({ hoursFrom: 'real', hours: 0.5 })
    // Si ya se pasó de lo planeado, cuenta lo trabajado aunque no esté lista.
    expect(jobProfit(biz, { ...medias, job: { ...medias.job, realHours: antes.hours + 5 } })).toMatchObject({ hoursFrom: 'real' })
    // Horas escritas a mano (sin cronómetro): siempre son reales.
    expect(jobProfit(biz, { ...item, job: { ...item.job, realHours: 0.5 } })).toMatchObject({ hoursFrom: 'real', hours: 0.5 })
  })

  it('garantía: corre desde la entrega', () => {
    expect(warrantyUntil({ stage: 'instalado', startedAt: '', deliveredAt: '2026-12-04', warrantyMonths: 12 })).toBe('2027-12-04')
    expect(warrantyUntil({ stage: 'corte', startedAt: '', warrantyMonths: 12 })).toBeUndefined()
  })

  it('lista de compras: hojas según el acomodo, herrajes, tubos y riel', async () => {
    const q = await saveQuoterQuote(biz, tv, x)
    const list = shoppingList((await getQuote(q.id))!, DEFAULT_CONFIG)
    expect(list.find((i) => i.name.startsWith('Hoja de melamina'))).toMatchObject({ qty: 2, unit: 'hojas' })
    expect(list.find((i) => i.name === 'Bisagras')).toMatchObject({ qty: 4 })
    expect(list.find((i) => i.name === 'Jaladeras')).toMatchObject({ qty: 2 })
    const c = await saveQuoterQuote(biz, { ...tv, type: 'closet', med: { ...DEFAULT_SPECS.closet, puertas: 2, puertaTipo: 'corrediza' } }, { ...x, customer: 'Luis' })
    const closet = shoppingList((await getQuote(c.id))!, DEFAULT_CONFIG)
    expect(closet.find((i) => i.name.startsWith('Riel'))).toMatchObject({ qty: 2.4, unit: 'metros' })
    expect(closet.find((i) => i.name === 'Tubo para colgar')).toMatchObject({ qty: 2.4 })
    expect(closet.find((i) => i.name === 'Soportes de tubo')).toMatchObject({ qty: 4 })
    expect(closet.find((i) => i.name === 'Bisagras')).toBeUndefined()
    expect(shoppingText((await getQuote(c.id))!, DEFAULT_CONFIG, 'Luis')).toContain('*Lista de compras: Closet (Luis)*')
  })
})

describe('saldo y fotos de la obra', () => {
  it('una obra instalada sin liquidar cuenta como saldo por cobrar', async () => {
    const q = await saveQuoterQuote(biz, tv, x)
    await startJob(q.id)
    await setJobStage(q.id, 'instalado', '2026-11-25')
    const quote = (await getQuote(q.id))!
    expect(awaitingPayment(quote.job!)).toBe(true)
    expect((await jobSummary(biz, '2026-11-25')).unpaid).toBe(1)
    expect(balanceDue(quote)).toBe(quote.totalCents)
    const msg = balanceReminder({ customer: 'Ana López', businessName: 'Taller', title: quote.title, balanceCents: balanceDue(quote), currency: 'MXN' })
    expect(msg).toContain('Hola Ana,')
    expect(msg).toContain('mueble de TV')
    await setJobStage(q.id, 'liquidado')
    expect((await jobSummary(biz, '2026-11-25')).unpaid).toBe(0)
  })

  it('fotos: hasta 6 por obra, cada una con su etapa, solo JPEG reducido, y se pueden quitar', async () => {
    const q = await saveQuoterQuote(biz, tv, x)
    await startJob(q.id)
    const foto = (n: number) => `data:image/jpeg;base64,${'A'.repeat(100)}${n}`
    await expect(addJobPhoto(q.id, 'data:image/png;base64,AAAA')).rejects.toThrow('no es válida')
    await expect(addJobPhoto(q.id, `data:image/jpeg;base64,${'A'.repeat(200_000)}`)).rejects.toThrow('pesa demasiado')
    for (let i = 0; i < 3; i++) await addJobPhoto(q.id, foto(i))
    await setJobStage(q.id, 'corte')
    for (let i = 3; i < 6; i++) await addJobPhoto(q.id, foto(i))
    await expect(addJobPhoto(q.id, foto(7))).rejects.toThrow('Máximo 6')
    await removeJobPhoto(q.id, 0)
    const job = (await getQuote(q.id))!.job!
    expect(job.photos).toEqual([foto(1), foto(2), foto(3), foto(4), foto(5)])
    expect(job.photoStages).toEqual(['anticipo', 'anticipo', 'corte', 'corte', 'corte'])
  })
})

describe('obras desde ventas fiadas', () => {
  it('una venta fiada con saldo se ofrece, pasa a obra y el saldo sale de los abonos', async () => {
    const { createContact } = await import('./contacts')
    const { createSale } = await import('./transactions')
    const { addPayment } = await import('./debts')
    const { salesForJobs } = await import('./jobs')
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
    const sale = await createSale(biz.id, { amountCents: 500000, concept: 'Closet a medida', credit: true, contactId: ana.id })
    await createSale(biz.id, { amountCents: 10000, concept: 'Contado' })
    expect((await salesForJobs(biz.id)).map((x) => x.sale.id)).toEqual([sale.id])
    await startJob(sale.id, { deliveryDate: '2026-12-10' })
    expect(await salesForJobs(biz.id)).toEqual([])
    await addPayment(ana.id, 200000)
    const [job] = await listJobs(biz.id)
    expect(job).toMatchObject({ kind: 'sale', title: 'Closet a medida', totalCents: 500000, balanceCents: 300000 })
    await setJobStage(sale.id, 'instalado', '2026-12-09')
    expect((await jobSummary(biz, '2026-12-09')).unpaid).toBe(1)
    await removeJob(sale.id)
    expect(await listJobs(biz.id)).toEqual([])
    expect((await db.txn.get(sale.id))!.amountCents).toBe(500000)
  })
})

describe('liquidado pero sin entregar', () => {
  it('una obra se puede marcar como liquidada antes de entregarla y no cuenta como por cobrar', async () => {
    const q = await saveQuoterQuote(biz, tv, x)
    await startJob(q.id)
    expect((await listJobs(biz.id))[0].balanceCents).toBeGreaterThan(0)
    const { setJobPaid } = await import('./jobs')
    await setJobPaid(q.id, true)
    const [j] = await listJobs(biz.id)
    expect(j.balanceCents).toBe(0)
    expect(j.job.stage).toBe('anticipo')
    await setJobStage(q.id, 'instalado', '2026-12-01')
    expect((await jobSummary(biz, '2026-12-01')).unpaid).toBe(0)
    await setJobPaid(q.id, false)
    expect((await listJobs(biz.id))[0].balanceCents).toBeGreaterThan(0)
  })
  it('las ventas ya pagadas se pueden pasar a obra si se pide', async () => {
    const { createSale } = await import('./transactions')
    const { salesForJobs } = await import('./jobs')
    const today = '2026-11-27'
    const sale = await createSale(biz.id, { amountCents: 300000, concept: 'Closet ya pagado', date: `${today}T18:00:00.000Z` })
    expect(await salesForJobs(biz.id, false, today)).toEqual([])
    expect((await salesForJobs(biz.id, true, today)).map((s) => s.sale.id)).toEqual([sale.id])
    await startJob(sale.id)
    expect((await listJobs(biz.id)).find((j) => j.id === sale.id)!.balanceCents).toBe(0)
  })
})

describe('gastos y compras ligados a una obra', () => {
  it('se suman al costo real', async () => {
    const { createBusiness } = await import('./business')
    const { createContact } = await import('./contacts')
    const { createSale, createExpense } = await import('./transactions')
    const { listJobs, startJob } = await import('./jobs')
    const b = await createBusiness({ name: 'Taller' })
    const c = await createContact(b.id, 'customer', { name: 'Ana' })
    const sale = await createSale(b.id, { amountCents: 1000000, credit: true, contactId: c.id })
    await startJob(sale.id)
    await createExpense(b.id, { amountCents: 300000, concept: 'Melamina', jobId: sale.id })
    await createExpense(b.id, { amountCents: 50000, concept: 'Bisagras', jobId: sale.id })
    await createExpense(b.id, { amountCents: 99900, concept: 'Gasolina' })
    const [j] = await listJobs(b.id)
    expect(j.spentCents).toBe(350000)
    const fresh = (await (await import('./db')).db.business.get(b.id))!
    expect(jobProfit(fresh, j)?.realCostCents).toBe(350000)
    expect(jobProfit(fresh, j)?.profitCents).toBe(650000)
  })
})

describe('la obra de una venta que salió de una cotización', () => {
  it('pasar a obra la venta deja la obra en la cotización, con su despiece', async () => {
    const { convertQuote } = await import('./quotes')
    const q = await saveQuoterQuote(biz, tv, x)
    const { sale } = await convertQuote(q.id, { credit: true })
    expect(await startJob(sale.id)).toBe(q.id)
    const [job] = await listJobs(biz.id)
    expect(job).toMatchObject({ id: q.id, kind: 'quote' })
    expect(job.quote?.quoter?.cut).toBeDefined()
    expect(job.sale?.id).toBe(sale.id)
    expect((await db.txn.get(sale.id))!.job).toBeUndefined()
    await expect(startJob(sale.id)).rejects.toThrow('ya es una obra')
  })
  it('una obra que quedó guardada en la venta no pierde su cotización y se pasa a ella', async () => {
    const { convertQuote } = await import('./quotes')
    const { createExpense, getTransaction } = await import('./transactions')
    const q = await saveQuoterQuote(biz, tv, x)
    const { sale } = await convertQuote(q.id, { credit: true })
    // Así se guardaba antes: la obra en la venta.
    await db.txn.update(sale.id, { job: { stage: 'corte', startedAt: '2026-12-01T10:00:00.000Z', note: 'Color nogal' } })
    const gasto = await createExpense(biz.id, { amountCents: 120000, concept: 'Melamina', jobId: sale.id })
    const [antes] = await listJobs(biz.id)
    expect(antes.quote?.quoter?.cut).toBeDefined()
    expect(antes.incomeCents).toBe(q.subtotalCents)
    expect(await relinkSaleJobs(biz.id)).toBe(1)
    const [job] = await listJobs(biz.id)
    expect(job).toMatchObject({ id: q.id, kind: 'quote', spentCents: 120000 })
    expect(job.job).toMatchObject({ stage: 'corte', note: 'Color nogal' })
    expect((await db.txn.get(sale.id))!.job).toBeUndefined()
    expect((await getTransaction(gasto.id))?.jobId).toBe(q.id)
    expect(await relinkSaleJobs(biz.id)).toBe(0)
  })
})

describe('cambios seguidos en una obra', () => {
  it('nota, fecha y etapa guardadas al mismo tiempo no se pisan', async () => {
    const q = await saveQuoterQuote(biz, tv, x)
    await startJob(q.id)
    await Promise.all([updateJob(q.id, { note: 'Instalar por la tarde' }), updateJob(q.id, { deliveryDate: '2026-12-20' }), setJobStage(q.id, 'corte', '2026-12-02')])
    expect((await getQuote(q.id))!.job).toMatchObject({ note: 'Instalar por la tarde', deliveryDate: '2026-12-20', stage: 'corte' })
  })
  it('dos piezas marcadas al mismo tiempo quedan las dos, igual que dos cambios del cliente y dos días del plan', async () => {
    const { setPieceState } = await import('./workshop')
    const { addChange } = await import('./changes')
    const { togglePlanDay } = await import('./weekPlan')
    const q = await saveQuoterQuote(biz, tv, x)
    await startJob(q.id)
    const [item] = await listJobs(biz.id)
    await Promise.all([setPieceState(q.id, 1, 1), setPieceState(q.id, 2, 3)])
    await Promise.all([addChange(item, 'Un cajón más', 50000), addChange(item, 'Otro color', 0)])
    await Promise.all([togglePlanDay(item, '2026-12-03'), togglePlanDay(item, '2026-12-04')])
    const job = (await getQuote(q.id))!.job!
    expect(job.pieceState).toEqual({ '1': 1, '2': 3 })
    expect(job.changes?.map((c) => c.text).sort()).toEqual(['Otro color', 'Un cajón más'])
    expect(job.planDays).toEqual(['2026-12-03', '2026-12-04'])
  })
})

describe('ganancia de obras en un periodo', () => {
  it('suma las que se empezaron en esos días y dice si es aproximada', async () => {
    const q = await saveQuoterQuote(biz, tv, x)
    await startJob(q.id)
    const [item] = await listJobs(biz.id)
    const at = (startedAt: string, extra = {}) => ({ ...item, job: { ...item.job, startedAt, ...extra } })
    const inside = at('2026-12-01T06:00:00.000Z'), last = at('2027-01-01T05:00:00.000Z', { realMaterialCents: 150000, realHours: 10 }), before = at('2026-12-01T05:00:00.000Z')
    const one = jobProfit(biz, inside).profitCents, other = jobProfit(biz, last).profitCents
    expect(jobsProfitBetween(biz, [inside, last, before], '2026-12-01', '2026-12-31')).toEqual({ count: 2, profitCents: one + other, auto: true })
    expect(jobsProfitBetween(biz, [last], '2026-12-01', '2026-12-31')?.auto).toBe(false)
    expect(jobsProfitBetween(biz, [before], '2026-12-01', '2026-12-31')).toBeUndefined()
  })
})
