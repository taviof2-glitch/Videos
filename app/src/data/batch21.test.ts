import { beforeEach, describe, expect, it } from 'vitest'
import { initialBase, templateOf, defaultValues, defaultOpts, doorWidth, drawers, type BPiece } from './bases'
import { createBusiness } from './business'
import { addChange, applyChanges, changesTotal, setChangeStatus } from './changes'
import { createContact } from './contacts'
import { db } from './db'
import { listJobs, startJob } from './jobs'
import { qrSvg } from './qr'
import { checkQuote } from './quoteCheck'
import { quoterSettings } from './quoter'
import { createQuote, getQuote, getQuoteItems, listQuotes } from './quotes'
import { calcDoor, calcDrawer, calcSpaces, DOOR_GAPS } from './shopCalc'
import type { Business } from './types'
import { assemblySteps, cutPlan, drillPlans, hingePositions, nextState, pieceProgress, setPieceState, shopData, shopUnits } from './workshop'
import { worth } from './worth'

let biz: Business
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' })
})

async function baseJob() {
  const ana = await createContact(biz.id, 'customer', { name: 'Ana', phone: '3781112233' })
  const { cfg } = quoterSettings(biz)
  const t = templateOf('comoda')
  const base = { ...initialBase(cfg), key: t.key, values: defaultValues(t), opts: defaultOpts(cfg, t) }
  const q = await createQuote(biz.id, { title: 'Cajonera', contactId: ana.id, validUntil: '2026-12-30', items: [{ name: 'Cajonera', quantity: 1, unitPriceCents: 500000 }], quoter: { type: 'otro', q: 1, suave: true, pint: false, cub: false, km: 0, xmat: 0, xhrs: 0, desc: '', delivery: '', iva: false, costCents: 300000, base } })
  await startJob(q.id)
  return (await listJobs(biz.id))[0]
}

describe('taller de la obra', () => {
  it('piezas, corte, avance, perforaciones y armado', async () => {
    let job = await baseJob()
    const units = shopUnits(job.quote, biz)
    expect(units.length).toBeGreaterThan(4)
    expect(units[0].no).toBe(1)
    const plan = cutPlan(job.quote, biz)
    const placed = plan.sheets.reduce((s, x) => s + x.steps.length, 0)
    expect(placed + plan.tooBig.length).toBe(units.length)
    expect(new Set(plan.sheets.flatMap((s) => s.steps.map((x) => x.no))).size).toBe(placed)
    await setPieceState(job.id, 1, 1)
    job = (await listJobs(biz.id))[0]
    await setPieceState(job.id, 2, 3)
    job = (await listJobs(biz.id))[0]
    const p = pieceProgress(job.job, units)
    expect(p.cut).toBe(2)
    expect(p.built).toBe(1)
    await setPieceState(job.id, 1, 0)
    expect((await listJobs(biz.id))[0].job.pieceState).toEqual({ '2': 3 })
    expect(nextState(1, true)).toBe(3)
    expect(nextState(1, false)).toBe(2)
    const data = shopData(job.quote, biz)
    expect(assemblySteps(data).length).toBeGreaterThan(3)
    expect(drillPlans(data.pieces).length).toBeGreaterThan(0)
  })
  it('bisagras: a 100 mm de cada extremo', () => {
    expect(hingePositions(700)).toEqual([100, 600])
    expect(hingePositions(1200)).toEqual([100, 600, 1100])
    // La que sube: sus bisagras van arriba. No se marcan en el costado ni se le ponen bases al lateral.
    const sube = drillPlans([{ n: 'Puerta abatible hacia arriba', l: 700, a: 497, q: 1, e: 'GGGG' }, { n: 'Lateral', l: 720, a: 560, q: 2, e: 'D---' }])
    expect(sube.map((x) => x.holes)).toEqual([[], []])
    expect(sube[0].notes[0]).toMatch(/canto de ARRIBA/)
    const cajon = [{ n: 'Tapa de cajón', l: 400, a: 200, q: 3, e: 'GGGG' }]
    expect(drillPlans(cajon)[0].holes).toHaveLength(2)
    expect(drillPlans(cajon, true)[0]).toMatchObject({ holes: [], notes: [expect.stringMatching(/^Sin jaladera/), expect.anything()] })
    const d = drillPlans([{ n: 'Puerta', l: 700, a: 397, q: 2, e: 'GGGG' }, { n: 'Lateral', l: 720, a: 560, q: 2, e: 'D---' }])
    expect(d[0].holes).toHaveLength(2)
    expect(d[1].holes.map((h) => h.x)).toEqual([110, 610])
  })
  it('QR en SVG', () => {
    expect(qrSvg('https://conta-app-pi.vercel.app/taller/abc?p=3')).toMatch(/^<svg[^>]+viewBox/)
  })
})

describe('calculadora', () => {
  it('espacios iguales', () => {
    expect(calcSpaces({ total: 1800, espacios: 5, esp: 15, exterior: true })).toEqual({ each: 342, divisiones: 4, marks: [357, 714, 1071, 1428], sobra: 0 })
    expect(calcSpaces({ total: 1000, espacios: 3, esp: 15, exterior: false }).each).toBe(323.3)
  })
  it('puertas sobrepuestas, medias e interiores', () => {
    const base = { ancho: 770, alto: 690, esp: 15, puertas: 2, luz: 3, junta: 10 }
    expect(calcDoor({ ...base, kind: 'completa' })).toMatchObject({ w: 392, h: 714, hinges: 2 })
    expect(calcDoor({ ...base, kind: 'interior', junta: 3 })).toMatchObject({ w: 380, h: 684 })
    expect(calcDoor({ ...base, kind: 'media', puertas: 1 }).w).toBe(782)
  })
  it('puertas sobrepuestas: mismo ancho que el estándar de Bases y la nota dice las holguras reales', () => {
    // Hueco de 800 × 700 con tablero de 15 = mueble de 830 por fuera.
    const r = calcDoor({ ancho: 800, alto: 700, esp: 15, puertas: 2, kind: 'completa', ...DOOR_GAPS })
    expect(r).toMatchObject({ w: doorWidth(830, 2), h: 724 })
    expect(r.w).toBe(407)
    expect(r.notes[0]).toBe('Quedan 3 mm en cada orilla y 10 mm entre puertas.')
    expect(calcDoor({ ancho: 400, alto: 700, esp: 15, puertas: 1, kind: 'completa', ...DOOR_GAPS }).notes[0]).toBe('Quedan 3 mm en cada orilla.')
  })
  it('cajón con corredera telescópica', () => {
    const r = calcDrawer({ ancho: 450, fondo: 520, altoFrente: 180, esp: 15, holgura: 12.7, atras: 20 })
    expect(r.slide).toBe(500)
    expect(r.pieces[0]).toMatchObject({ l: 500, a: 140, q: 2 })
    expect(r.pieces[1].l).toBe(424 - 30)
    // El fondo entra 4 mm en cada ranura: 8 mm más que el interior, igual que en Bases.
    expect(r.pieces[2]).toMatchObject({ l: 478, a: 402 })
    const enBases: BPiece[] = []
    drawers(1, { wh: 450, dint: 520, tapaW: 477, tapaH: 180, e: 15, hw: { bis: 0, corr: {}, jal: 0, pata: 0, sop: 0, tubo: 0, riel: 0, piston: 0 }, out: enBases })
    expect(enBases.find((p) => p.n === 'Fondo de cajón')).toMatchObject({ l: r.pieces[2].l, a: 402 })
  })
})

describe('revisión de cotización y ¿me conviene?', () => {
  it('avisa precio bajo costo, sin anticipo y cocina sin cubierta', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
    const q = await createQuote(biz.id, { title: 'Cocina integral', contactId: ana.id, validUntil: '2026-12-30', items: [{ name: 'Cocina', quantity: 1, unitPriceCents: 1000000 }], quoter: { type: 'cocina_inf', q: 3, suave: true, pint: false, cub: false, km: 0, xmat: 0, xhrs: 0, desc: '', delivery: '', iva: false, costCents: 1200000 } })
    const w = checkQuote({ quote: q, items: await getQuoteItems(q.id), business: biz, all: await listQuotes(biz.id), today: '2026-11-30', hasPhone: false, fmt: (c) => `$${c / 100}` })
    expect(w.some((x) => x.level === 'error' && /menos de lo que te cuesta/.test(x.text))).toBe(true)
    expect(w.some((x) => /anticipo/.test(x.text))).toBe(true)
    expect(w.some((x) => /cubierta/.test(x.text))).toBe(true)
    expect(w.some((x) => /teléfono/.test(x.text))).toBe(true)
  })
  it('¿me conviene?: mínimo, ideal y veredicto', () => {
    const base = { materialCents: 600000, hours: 20, withTax: false }
    const good = worth(biz, [], '2026-11-30', { ...base, offeredCents: 2500000 })
    expect(good.verdict).toBe('bien')
    expect(good.perHourCents).toBeGreaterThan(good.wageHourCents)
    const bad = worth(biz, [], '2026-11-30', { ...base, offeredCents: 700000 })
    expect(bad.verdict).toBe('mal')
    expect(bad.minCents).toBeGreaterThan(700000)
    expect(bad.idealCents).toBeGreaterThan(bad.minCents)
    expect(bad.delivery > '2026-11-30').toBe(true)
  })
})

describe('cambios a media obra', () => {
  it('aceptado se suma a la cotización una sola vez', async () => {
    let job = await baseJob()
    await addChange(job, 'Dos cajones más', 150000)
    job = (await listJobs(biz.id))[0]
    expect(job.job.changes).toHaveLength(1)
    expect(changesTotal(job.job)).toBe(0)
    await setChangeStatus(job, job.job.changes![0].id, 'aceptado')
    job = (await listJobs(biz.id))[0]
    expect(await applyChanges(job)).toEqual({ applied: 1, manual: false })
    const q = await getQuote(job.id)
    expect(q!.totalCents).toBe(650000)
    expect(q!.job!.changes![0].applied).toBe(true)
    expect((await getQuoteItems(job.id)).some((i) => i.name === 'Cambio: Dos cajones más')).toBe(true)
    job = (await listJobs(biz.id))[0]
    expect((await applyChanges(job)).applied).toBe(0)
    expect((await getQuote(job.id))!.totalCents).toBe(650000)
  })
})

import { angleCut, boardFeet, closetHeights, diagonal, drawerStack, edgeBanding, finishLiters, inchToMm, ledPower, levelAngles, mmToInch, piecesPerSheet, shelfSag, slats, slidingDoors } from './shopCalc2'
describe('más cálculos de taller', () => {
  it('alturas de closet: no sugiere nada más arriba que el closet', () => {
    const bajo = closetHeights(1200)
    expect(bajo.every((h) => h.mm <= 1200)).toBe(true)
    expect(bajo.map((h) => h.label)).not.toContain('Tubo para pantalón doblado')
    expect(bajo.map((h) => h.label)).toContain('Cajones: hasta esta altura para verlos por dentro')
    expect(closetHeights(2400).map((h) => h.label)).toContain('Tubo para pantalón doblado')
  })
  it('pie tablar: grueso × ancho × largo ÷ 12', () => {
    expect(boardFeet({ gruesoIn: 1, anchoIn: 8, largoFt: 8, piezas: 1, precioPt: 35 })).toEqual({ each: 5.33, total: 5.33, costEach: 186.67, cost: 186.67 })
    expect(boardFeet({ gruesoIn: 2, anchoIn: 6, largoFt: 10, piezas: 3, precioPt: 40 })).toMatchObject({ each: 10, total: 30, cost: 1200 })
  })
  it('cajones, corredizas, escuadra y tablillas', () => {
    expect(drawerStack({ alto: 720, cajones: 4, luz: 3, extraAbajo: 0 })).toMatchObject({ each: 176.2, tops: [3, 182.2, 361.4, 540.6] })
    expect(drawerStack({ alto: 720, cajones: 3, luz: 3, extraAbajo: 60 })).toMatchObject({ each: 216, bottom: 276 })
    expect(slidingDoors({ ancho: 2400, alto: 2400, hojas: 3, traslape: 50, descAlto: 40 })).toEqual({ w: 834, h: 2360, riel: 2400 })
    expect(diagonal(300, 400)).toBe(500)
    expect(slats({ muro: 2400, tablilla: 40, separacion: 20 })).toEqual({ n: 40, gap: 20.5 })
    // Muro donde no caben dos tablillas (pasa al ir tecleando la medida): antes se ciclaba sin fin.
    expect(slats({ muro: 60, tablilla: 40, separacion: 20 })).toEqual({ n: 1, gap: 0 })
    expect(slats({ muro: 100, tablilla: 60, separacion: 20 })).toEqual({ n: 1, gap: 0 })
    expect(slats({ muro: 100, tablilla: 40, separacion: 0 })).toEqual({ n: 2, gap: 20 })
    expect(slats({ muro: 30, tablilla: 40, separacion: 20 })).toBeUndefined()
    expect(angleCut(400, 400)).toEqual({ largo: 565.7, ang: 45, comp: 45 })
  })
  it('repisa, hoja, canto, LED, barniz y pulgadas', () => {
    expect(shelfSag({ largo: 600, fondo: 400, esp: 15, load: 'libros', board: 'melamina' }).ok).toBe(true)
    expect(shelfSag({ largo: 900, fondo: 400, esp: 15, load: 'libros', board: 'melamina' }).ok).toBe(false)
    expect(piecesPerSheet({ largo: 600, ancho: 400, hojaL: 2440, hojaA: 1220, sierra: 4, refile: 0, girar: true }).n).toBe(12)
    expect(edgeBanding([{ largo: 1000, ancho: 500, cant: 2, largos: 2, cortos: 1 }])).toEqual({ net: 5, total: 5.5 })
    expect(ledPower({ metros: 6, wattsM: 14.4, volts: 12 })).toMatchObject({ watts: 86.4, fuente: 150, tramos: 2 })
    expect(finishLiters({ m2: 10, manos: 3, rinde: 10 })).toBe(3.3)
    expect(mmToInch(19.05)).toBe('3/4"')
    expect(mmToInch(38.1)).toBe('1 1/2"')
    expect(inchToMm('1 1/2')).toBe(38.1)
    expect(inchToMm('5/8"')).toBe(15.9)
    expect(inchToMm('abc')).toBeUndefined()
  })
  it('nivel: acostado y de canto', () => {
    expect(levelAngles(0, 0, 9.8)).toMatchObject({ flat: true, x: 0, y: 0 })
    expect(levelAngles(0.171, 0, 9.8).x).toBeCloseTo(1, 0)
    expect(levelAngles(0, 9.8, 0)).toMatchObject({ flat: false, roll: 0 })
    expect(levelAngles(9.8, 0.2, 0).roll).toBeCloseTo(-1.2, 0)
    // Acostado de lado (sobre el lado largo): edge casi 0 y side según el lado.
    expect(levelAngles(9.8, 0.2, 0)).toMatchObject({ flat: false, side: 1 })
    expect(levelAngles(9.8, 0.2, 0).edge).toBeLessThan(5)
    expect(levelAngles(-9.8, 0.2, 0).side).toBe(-1)
    expect(levelAngles(0, 9.8, 0).edge).toBe(90)
  })
})

import { addPayment } from './debts'
import { convertQuote } from './quotes'
import { settleJob } from './settle'
describe('liquidar una obra anota el dinero', () => {
  it('cotización sin venta: se vuelve venta pagada', async () => {
    const job = await baseJob()
    expect(job.balanceCents).toBe(500000)
    // La forma de pago que se elige es la que queda en la venta (antes todo caía en Efectivo).
    const done = await settleJob(biz.id, job.id, 'transfer')
    const after = (await listJobs(biz.id))[0]
    expect(done).toEqual({ cents: 500000, how: 'venta', saleId: after.sale!.id })
    expect(after.sale?.paymentMethod).toBe('transfer')
    expect(after.balanceCents).toBe(0)
    expect(after.sale?.status).toBe('paid')
    expect(after.sale?.amountCents).toBe(500000)
    expect(await settleJob(biz.id, job.id)).toEqual({ cents: 0, how: 'nada' })
  })
  it('venta fiada con anticipo: abona lo que falta', async () => {
    const job = await baseJob()
    await convertQuote(job.id, { credit: true, advanceCents: 200000 })
    expect((await listJobs(biz.id))[0].balanceCents).toBe(300000)
    const saleId = (await listJobs(biz.id))[0].sale!.id
    expect(await settleJob(biz.id, job.id, 'card')).toEqual({ cents: 300000, how: 'abono', saleId })
    expect((await listJobs(biz.id))[0].balanceCents).toBe(0)
    expect((await db.payment.where({ transactionId: saleId }).toArray()).map((p) => [p.amountCents, p.method])).toContainEqual([300000, 'card'])
    void addPayment
  })
})

import { applyHours, hoursLearning, wasteByJob, whatIf } from './insights'
import { updateJob } from './jobs'
import { repeatQuote } from './repeatJob'
import { leftText } from './timers'
import { lendTool, listTools, saveTool, warrantyEnd } from './toolsInv'
import { mmPerMeter, saveVisit, visitText } from './visitSheet'
import { furnitureWeight } from './workshop'
const getBusiness = (id: string) => db.business.get(id)
describe('lote 22: visita, herramientas, aprender', () => {
  it('hoja de visita y desplome', async () => {
    expect(mmPerMeter(1)).toBe(17)
    const job = await baseJob()
    await saveVisit(job.id, { kind: 'closet', values: { ancho: '240', desplome: '8' }, checks: ['Fotos del hueco'], note: 'blanco', at: '2026-12-01T00:00:00Z' })
    const q = await getQuote(job.id)
    const t = visitText(q!.visit!, 'Ana')
    expect(t).toContain('Desplome del muro: 8 mm por metro')
    expect(t).toContain('Falta revisar')
  })
  it('herramientas: garantía y préstamo', async () => {
    await saveTool(biz.id, { name: 'Router', bought: '2026-06-15', warrantyMonths: 12, priceCents: 350000 })
    let b = (await getBusiness(biz.id))!
    const [t] = listTools(b)
    expect(warrantyEnd(t)).toBe('2027-06-15')
    await lendTool(biz.id, t.id, 'Chuy', '2026-12-01')
    b = (await getBusiness(biz.id))!
    expect(listTools(b)[0]).toMatchObject({ lentTo: 'Chuy', lentAt: '2026-12-01' })
    // Corregir sus datos no borra a quién está prestada ni la duplica.
    await saveTool(biz.id, { id: t.id, name: 'Router 2 HP', brand: 'Makita', priceCents: 450000 })
    b = (await getBusiness(biz.id))!
    expect(listTools(b)).toHaveLength(1)
    expect(listTools(b)[0]).toMatchObject({ name: 'Router 2 HP', brand: 'Makita', priceCents: 450000, lentTo: 'Chuy', lentAt: '2026-12-01' })
    expect(listTools(b)[0].warrantyMonths).toBeUndefined()
    await lendTool(biz.id, t.id, '', '2026-12-02')
    expect(listTools((await getBusiness(biz.id))!)[0].lentTo).toBeUndefined()
  })
  it('horas reales contra cotizadas y ajuste del cotizador', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
    for (const h of [30, 36]) {
      const q = await createQuote(biz.id, { title: 'Closet', contactId: ana.id, validUntil: '2026-12-30', items: [{ name: 'Closet', quantity: 1, unitPriceCents: 1800000 }], quoter: { type: 'closet', q: 3, suave: true, pint: false, cub: false, km: 0, xmat: 0, xhrs: 0, desc: '', delivery: '', iva: false, costCents: 900000 } })
      await startJob(q.id)
      await updateJob(q.id, { realHours: h })
    }
    const rows = hoursLearning(biz, await listJobs(biz.id))
    expect(rows[0]).toMatchObject({ type: 'closet', jobs: 2, quoted: 54, real: 66, canFix: true, hrNow: 9, hrNew: 11 })
    await applyHours(biz, rows[0])
    expect(quoterSettings((await getBusiness(biz.id))!).types.closet.hr).toBe(11)
  })
  it('desperdicio, ¿qué pasa si?, peso, repetir obra y relojes', async () => {
    const job = await baseJob()
    const w = wasteByJob(biz, await listJobs(biz.id))
    expect(w, JSON.stringify(w)).toMatchObject({ sheets: expect.any(Number) })
    expect(w.sheets).toBeGreaterThan(0)
    expect(w.wasteCents).toBeGreaterThan(0)
    await createQuote(biz.id, { title: 'Closet', contactId: job.contactId!, validUntil: '2026-12-30', items: [{ name: 'Closet', quantity: 1, unitPriceCents: 1800000 }], quoter: { type: 'closet', q: 3, suave: true, pint: false, cub: false, km: 0, xmat: 0, xhrs: 0, desc: '', delivery: '', iva: false, costCents: 900000 } })
    const quotes = await listQuotes(biz.id)
    const same = whatIf(biz, quotes, {})
    expect(same.newCents).toBe(same.nowCents)
    const more = whatIf(biz, quotes, { margen: quoterSettings(biz).cfg.margen + 20 })
    expect(more.newCents).toBeGreaterThan(more.nowCents)
    expect(furnitureWeight([{ n: 'Lateral', l: 1000, a: 1000, q: 1, e: '----' }], 15)).toEqual({ kg: 11, people: 1 })
    const ben = await createContact(biz.id, 'customer', { name: 'Beto' })
    const copy = await repeatQuote(job.id, ben.id, '2026-12-01')
    expect(copy).toMatchObject({ contactId: ben.id, totalCents: 500000, status: 'pending' })
    expect(copy.quoter?.base).toBeDefined()
    expect(copy.job).toBeUndefined()
    expect(leftText(90 * 60000)).toBe('1 h 30 min')
    expect(leftText(0)).toBe('Listo')
  })
})

import { appointmentIcs } from './ics'
import { repriceToday } from './reprice'
import { arcRadius, baseboards, counterHeight, drumDoor, jointFor, linearCut, panelDoor, solidTop, stairs, tableSeats, tvPlacement, woodMovement } from './shopCalc3'
import { saveQuoterSettings } from './quoter'
describe('lote 23: más cálculos y precios de hoy', () => {
  it('puerta de tambor: 1.5 cm de claro, cabecera completa y marcos rebajados', () => {
    const base = { grosorMarco: 30, muro: 150, claroAncho: 15, claroAlto: 15, claroMuro: 10, bastidor: 45 }
    const v = drumDoor({ ...base, mide: 'vano', ancho: 900, alto: 2100 })!
    expect(v.luz).toEqual({ w: 840, h: 2070 })
    expect(v.puerta).toEqual({ w: 825, h: 2055 })
    expect(v.cabecera).toEqual({ largo: 900, ancho: 160 })
    expect(v.marcos).toEqual({ largo: 2070, ancho: 160, q: 2 })
    const l = drumDoor({ ...base, mide: 'luz', ancho: 840, alto: 2070 })!
    expect(l.puerta).toEqual(v.puerta)
    expect(l.cabecera.largo).toBe(900)
    expect(l.bastidor[1]).toMatchObject({ l: 735, q: 2 })
  })
  it('barras, cubierta, marco y tablero', () => {
    const r = linearCut([{ largo: 2400, cant: 2 }, { largo: 900, cant: 4 }], 2440, 4)
    expect(r.bars).toHaveLength(4)
    expect(r.bars[2].cuts).toEqual([900, 900])
    expect(solidTop({ largoCm: 180, anchoCm: 90, gruesoIn: 2, tablaIn: 8, precioPt: 35 })).toMatchObject({ tablas: 5, largoTablaFt: 6.5, pt: 43.33 })
    expect(panelDoor({ ancho: 450, alto: 700, larguero: 70, ranura: 10 })![1]).toMatchObject({ l: 330, q: 2 })
  })
  it('madera, unión, escalera, zoclo, mesa y medidas', () => {
    expect(woodMovement({ ancho: 900, madera: 'parota', cambio: 4 })).toBe(5.4)
    expect(jointFor({ atraviesa: 15, recibe: 15, tipo: 'canto', largoUnion: 560 })).toMatchObject({ tornillo: 45, tornillos: 4, tarugo: 8, marks: [50, 203, 357, 510] })
    expect(jointFor({ atraviesa: 15, recibe: 15, tipo: 'cara', largoUnion: 300 }).tornillo).toBe(25)
    expect(stairs({ altura: 2700, fondo: 0 })).toMatchObject({ escalones: 15, peralte: 180, huella: 270, ok: true })
    expect(stairs({ altura: 2700, fondo: 2000 })!.ok).toBe(false)
    expect(baseboards({ muros: [3.2, 4, 3.2, 4], puertas: [0.9], barra: 2.44 })).toEqual({ metros: 13.5, piezas: 7, esquinas: 4 })
    expect(tableSeats({ largo: 180, ancho: 90, redonda: false }).personas).toBe(8)
    expect(tableSeats({ largo: 120, ancho: 0, redonda: true }).personas).toBe(6)
    expect(arcRadius(900, 120)).toBe(903.8)
    expect(counterHeight(160)).toBe(89)
    expect(tvPlacement({ pulgadas: 55, ojosCm: 105 })).toMatchObject({ centro: 105, abajo: 71 })
  })
  it('cita al calendario', () => {
    const ics = appointmentIcs({ id: 'a1', date: '2026-12-05', time: '16:30', title: 'Ana', address: 'Calle 1, Tepa' }, 'Ir a medir: Ana', 'America/Mexico_City', new Date('2026-12-01T00:00:00Z'))
    expect(ics).toContain('DTSTART:20261205T223000Z')
    expect(ics).toContain('DTEND:20261206T000000Z')
    expect(ics).toContain('LOCATION:Calle 1\\, Tepa')
    expect(appointmentIcs({ id: 'a2', date: '2026-12-31', title: 'x' }, 'x', 'America/Mexico_City')).toContain('DTEND;VALUE=DATE:20270101')
  })
  it('con los precios de hoy: si sube la hoja, avisa cuánto', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
    const { cfg, types, mats, serv, over } = quoterSettings(biz)
    const { calcQuote } = await import('./quoter')
    const form = { type: 'closet', q: 3, suave: true, pint: false, cub: false, km: 0, xmat: 0, xhrs: 0 }
    const then = calcQuote(cfg, types, form, mats, over)
    const q = await createQuote(biz.id, { title: 'Closet', contactId: ana.id, validUntil: '2026-12-30', items: [{ name: 'Closet', quantity: 1, unitPriceCents: then.priceCents }], quoter: { ...form, desc: '', delivery: '', iva: false, costCents: then.costCents } })
    expect(repriceToday(q, biz)?.pct).toBe(0)
    await saveQuoterSettings(biz.id, { ...cfg, hoja: cfg.hoja * 1.3 }, types, mats, serv, over)
    const r = repriceToday(q, (await db.business.get(biz.id))!)!
    expect(r.diffCents).toBeGreaterThan(0)
    expect(r.pct).toBeGreaterThan(3)
    expect(r.priceNowCents).toBeGreaterThan(then.priceCents)
  })
  it('con varios productos compara todos, no solo el que estaba en pantalla', async () => {
    const { cfg, types, mats, serv, over } = quoterSettings(biz), { lineOf, saveQuoterQuote, DEFAULT_FORM } = await import('./quoter')
    const form = { ...DEFAULT_FORM, type: 'closet', q: 2, km: 0 }, x = { customer: 'Ana', phone: '', description: '', delivery: '', iva: false, ivaRate: 16, lines: [lineOf(cfg, types, { ...form, q: 6 }, mats, over), lineOf(cfg, types, { ...DEFAULT_FORM, type: 'librero', q: 1, km: 0 }, mats, over)] }
    const varias = await saveQuoterQuote(biz, form, x), solas = await saveQuoterQuote(biz, { ...DEFAULT_FORM, type: 'otro', q: 1, km: 0 }, { ...x, soloLineas: true } as never)
    for (const q of [varias, solas]) expect([repriceToday(q, biz)?.pct, repriceToday(q, biz)?.diffCents]).toEqual([0, 0])
    await saveQuoterSettings(biz.id, { ...cfg, hoja: cfg.hoja * 1.3 }, types, mats, serv, over)
    const luego = (await db.business.get(biz.id))!
    for (const q of [varias, solas]) expect(repriceToday(q, luego)!.pct).toBeGreaterThan(3)
  })
})

import { doorCut, houseTemplate, houseTotal, linePrice, lineQty, saveHouseQuote } from './house'
describe('cotizar una casa', () => {
  it('plantilla, precios por metro y por pieza, y una sola cotización', async () => {
    const lines = houseTemplate()
    expect(lines.filter((l) => l.on).length).toBeGreaterThan(6)
    const closet = lines.find((l) => l.type === 'closet')!
    expect(lineQty(biz, closet)).toEqual({ q: 2.4, unit: 'm lineales' })
    const door = lines.find((l) => l.type === 'puerta')!
    expect(lineQty(biz, door).unit).toBe('pieza')
    expect(linePrice(biz, door).cents).toBeGreaterThan(0)
    expect(doorCut({ ...door, ancho: 0.9, alto: 2.1 })).toBe('Puerta 825 × 2055 mm · cabecera 900 mm · marcos 2070 mm')
    const bath = lines.find((l) => l.name === 'Mueble de baño' && l.on)!
    expect(linePrice(biz, bath)).toEqual({ cents: 0, auto: false })
    await expect(saveHouseQuote(biz, { customer: 'Ana', phone: '', lines, iva: false, ivaRate: 16, km: 0 })).rejects.toThrow(/no tiene precio/)
    bath.manualCents = 450000
    const sub = houseTotal(biz, lines)
    const q = await saveHouseQuote(biz, { customer: 'Ana', phone: '3781112233', lines, iva: true, ivaRate: 16, km: 10 })
    const km = Math.round(10 * 2 * quoterSettings(biz).cfg.km * 100)
    expect(q.subtotalCents).toBe(sub + km)
    expect(q.totalCents).toBe(Math.round((sub + km) * 1.16))
    expect(q.house).toHaveLength(lines.length)
    expect((await getQuoteItems(q.id)).length).toBe(lines.filter((l) => l.on).length + 1)
    const again = await saveHouseQuote(biz, { customer: 'Ana', phone: '', lines: lines.map((l) => (l.id === closet.id ? { ...l, on: false } : l)), iva: false, ivaRate: 16, km: 0, quoteId: q.id })
    expect(again.id).toBe(q.id)
    expect(again.totalCents).toBe(sub - linePrice(biz, closet).cents)
  })
})

import { boxLabels, BUILTIN_TEMPLATES, byRoom, duplicateLine, installPlan, listHouseTemplates, moveLine, multiHouse, pricePerM2, saveHouseTemplate, volumeDiscount } from './house2'
import { fitOne, planTrips } from './truck'
import { parseForecast, weatherWarn } from './weather'
describe('casa: plantillas, cuartos, varias casas, plan, etiquetas, camioneta y clima', () => {
  it('cocina en L descuenta la esquina', () => {
    const k = { id: 'k', on: true, type: 'cocina_inf', name: 'Cocina', place: 'Cocina', ancho: 5, alto: 0.9, qty: 1, note: '', corners: 1 }
    expect(lineQty(biz, k).q).toBe(4.4)
    expect(lineQty(biz, { ...k, type: 'cocina_sup', corners: 2 }).q).toBe(4.3)
  })
  it('plantillas, cuartos, duplicar y mover', async () => {
    for (const t of BUILTIN_TEMPLATES) expect(t.make().length).toBeGreaterThan(5)
    const lines = BUILTIN_TEMPLATES[1].make()
    await saveHouseTemplate(biz.id, 'Los Pinos', lines)
    const own = listHouseTemplates((await db.business.get(biz.id))!)
    expect(own[0]).toMatchObject({ name: 'Los Pinos' })
    expect(own[0].lines).toHaveLength(lines.length)
    const rooms = byRoom(biz, lines)
    expect(rooms[0].room).toBe('Entrada')
    expect(rooms.find((r) => r.room === 'Cocina')!.lines).toHaveLength(2)
    const d = duplicateLine(lines, lines[0].id)
    expect(d).toHaveLength(lines.length + 1)
    expect(d[1].name).toBe(lines[0].name)
    expect(d[1].id).not.toBe(lines[0].id)
    expect(moveLine(lines, lines[1].id, -1)[0].id).toBe(lines[1].id)
  })
  it('varias casas, precio por m², plan de instalación y etiquetas', async () => {
    const lines = BUILTIN_TEMPLATES[1].make().filter((l) => l.type !== 'otro')
    expect(volumeDiscount(10)).toBe(10)
    const one = houseTotal(biz, lines)
    const m = multiHouse(biz, lines, 10, 10)
    expect(m.totalCents).toBe(Math.round(one * 10 * 0.9))
    expect(m.savedCents).toBe(one * 10 - m.totalCents)
    expect(m.hours).toBeGreaterThan(0)
    const q = await saveHouseQuote(biz, { customer: 'Constructora', phone: '', lines, iva: false, ivaRate: 16, km: 0, m2: 60, casas: 10, descPct: 10 })
    expect(q.subtotalCents).toBe(m.totalCents)
    expect(q.houseInfo).toEqual({ m2: 60, casas: 10, descPct: 10 })
    // El anticipo sale del total ya con el descuento.
    expect(q.advanceCents).toBe(Math.round((q.totalCents * quoterSettings(biz).cfg.anticipo) / 100))
    expect(pricePerM2([q]).avgCents).toBe(Math.round(m.totalCents / 600))
    const plan = installPlan(biz, lines, '2026-12-05', 8, 25)
    expect(plan[0].date).toBe('2026-12-05')
    expect(plan.every((d) => new Date(`${d.date}T12:00:00Z`).getUTCDay() !== 0)).toBe(true)
    expect(plan.flatMap((d) => d.lines)).toHaveLength(lines.length)
    const labels = boxLabels([{ ...lines[0], cajas: 2, qty: 1 }, { ...lines[1], qty: 2 }], 'Ana')
    expect(labels).toHaveLength(4)
    expect(labels[1]).toMatchObject({ n: 2, of: 2, customer: 'Ana' })
  })
  it('camioneta: acomoda, sobresale o no cabe', () => {
    const t = { l: 2400, a: 1500, h: 1200, kg: 1000 }
    // Un closet de 2.40 no cabe parado en una caja de 1.20: va acostado.
    expect(fitOne(t, { id: '1', name: 'Closet', l: 900, a: 600, h: 2400, kg: 80 })).toMatchObject({ ok: true, dims: [2400, 600, 900] })
    expect(fitOne({ ...t, l: 2000 }, { id: '1', name: 'Closet', l: 900, a: 600, h: 2400, kg: 80 }).why).toMatch(/Sobresale 40 cm/)
    expect(fitOne(t, { id: '2', name: 'Barra', l: 3500, a: 600, h: 1100, kg: 90 }).ok).toBe(false)
    const r = planTrips(t, Array.from({ length: 6 }, (_, i) => ({ id: String(i), name: 'Bajo', l: 1000, a: 600, h: 900, kg: 40 })))
    expect(r.trips.length).toBe(2)
    expect(planTrips({ ...t, kg: 100 }, [{ id: 'a', name: 'x', l: 500, a: 500, h: 500, kg: 80 }, { id: 'b', name: 'y', l: 500, a: 500, h: 500, kg: 80 }]).trips).toHaveLength(2)
  })
  it('clima: lee el pronóstico y avisa', () => {
    const w = parseForecast({ daily: { time: ['2026-12-05', '2026-12-06'], precipitation_probability_max: [70, 5], precipitation_sum: [8, 0], relative_humidity_2m_max: [60, 90], temperature_2m_max: [24, 22], temperature_2m_min: [10, 12] } })
    expect(w[0]).toMatchObject({ date: '2026-12-05', rainPct: 70, rainMm: 8 })
    expect(weatherWarn(w[0])).toMatchObject({ rain: true, finish: false })
    expect(weatherWarn(w[1])).toMatchObject({ rain: false, finish: true })
    expect(weatherWarn({ ...w[1], humidity: 50 })).toBeUndefined()
    expect(parseForecast(null)).toEqual([])
  })
})

import { DEFAULT_DESIGN, DESIGN_PRESETS, divide, layoutDesign, leaf, setFill, setSize, split, unsplit } from './design'
import { calcBase as calcBase2 } from './bases'
describe('diseñador 3D por módulos', () => {
  it('reparte espacios y saca piezas, herrajes y cajas 3D', () => {
    const d = { zoclo: 0, fondo: true, root: split('col', [leaf('tubo'), leaf('cajones', 3)]) }
    const L = layoutDesign(d, 1215, 2400, 600, 15)
    expect(L.ok).toBe(true)
    expect(L.regions.map((r) => Math.round(r.w))).toEqual([585, 585])
    expect(L.pieces.find((p) => p.n === 'División vertical')).toMatchObject({ l: 2370, a: 600, q: 1 })
    expect(L.hw.tubo).toBeCloseTo(0.585, 3)
    expect(L.cajones).toBe(3)
    expect(L.hw.corr[550]).toBe(3)
    expect(L.boxes.filter((b) => b.drawer)).toHaveLength(3)
    // La tapa del cajón de la orilla tapa el lateral entero y la mitad de la división.
    expect(L.boxes.find((b) => b.drawer)!.w).toBeCloseTo(585 + 13.5 + 6, 1)
  })
  it('editar: dividir, rellenar, medida fija y juntar', () => {
    let d: import('./design').Design = { ...DEFAULT_DESIGN, root: leaf('abierto') }
    d = divide(d, d.root.id, 'row', 2)
    const [top, bottom] = (d.root as import('./design').Split).parts
    d = setFill(d, bottom.id, 'puertas')
    d = setSize(d, top.id, 400)
    const L = layoutDesign(d, 1000, 2000, 500, 15)
    expect(Math.round(L.regions[0].h)).toBe(400)
    expect(L.puertas).toBe(2)
    expect(L.hw.bis).toBe(8)
    d = unsplit(d, top.id)
    expect(d.root.kind).toBe('leaf')
  })
  it('precio con el cálculo de Bases y todas las plantillas armadas', () => {
    for (const p of DESIGN_PRESETS) {
      const st = { key: 'disenador', values: p.v, opts: { esp: 15, veta: false, suave: true, cubierta: false, iguales: 1, fondo: 'sobrepuesto' as const, estilo: 'A' as const }, design: p.make() }
      const r = calcBase2(st, quoterSettings(biz).cfg)
      expect(layoutDesign(st.design, p.v.ancho, p.v.alto, p.v.fondo, 15).ok, p.name).toBe(true)
      expect(r.material, p.name).toBeGreaterThan(0)
      expect(r.hours, p.name).toBeGreaterThan(0)
    }
  })
  it('se guarda como cotización con su diseño y da piezas al taller', async () => {
    const { saveQuoterQuote } = await import('./quoter')
    const st = { key: 'disenador', values: { ancho: 1800, alto: 2400, fondo: 600 }, opts: { esp: 15, veta: false, suave: true, cubierta: false, iguales: 1, fondo: 'sobrepuesto' as const, estilo: 'A' as const }, design: DEFAULT_DESIGN }
    const r = calcBase2(st, quoterSettings(biz).cfg)
    const q = await saveQuoterQuote(biz, { type: 'otro', q: 1, km: 0, suave: true, pint: false, cub: false, xmat: r.material, xhrs: r.hours, base: st }, { customer: 'Ana', phone: '', description: 'Diseño', delivery: '', iva: false, ivaRate: 16 })
    expect(q.quoter?.base?.design).toBeDefined()
    expect(shopUnits(q, biz).length).toBe(r.built.pieces.reduce((s, p) => s + p.q, 0))
  })
})

import { DEFAULT_KITCHEN, planKitchen } from './kitchen'
import { frames, layoutKitchen, moveModule, newModule, wallFit } from './kitchen3d'
describe('cocina en 3D', () => {
  it('acomoda los módulos en sus paredes con cubierta, alacenas y aparatos', () => {
    const L = layoutKitchen(DEFAULT_KITCHEN)
    expect(L.boxes.some((b) => b.role === 'cubierta')).toBe(true)
    expect(L.boxes.some((b) => b.role === 'aparato')).toBe(true)
    expect(L.boxes.some((b) => b.role === 'tarja')).toBe(true)
    expect(L.boxes.some((b) => b.role === 'parrilla')).toBe(true)
    expect(L.boxes.filter((b) => b.name === 'Alacena').length).toBeGreaterThan(0)
    // En L la pared B ve hacia la izquierda (-x) y empieza después del esquinero.
    expect(frames(DEFAULT_KITCHEN).B).toMatchObject({ nx: -1, start: 900 })
    expect(L.boxes.filter((b) => b.role === 'frente' && b.face === '-x').length).toBeGreaterThan(0)
    for (const f of ['lineal', 'U', 'paralela'] as const) expect(layoutKitchen({ ...DEFAULT_KITCHEN, forma: f }).boxes.length).toBeGreaterThan(5)
  })
  it('editar módulos: mover, agregar y lo que cierra en la pared', () => {
    const mods = planKitchen(DEFAULT_KITCHEN)
    const a = mods.filter((m) => m.pared === 'A' && m.kind !== 'alacena')
    const moved = moveModule(mods, a[0].id, 1)
    expect(moved.filter((m) => m.pared === 'A' && m.kind !== 'alacena')[1].id).toBe(a[0].id)
    const fit = wallFit(DEFAULT_KITCHEN, 'A')
    expect(Math.abs(fit.diff)).toBeLessThanOrEqual(100)
    const more = { ...DEFAULT_KITCHEN, modules: [...mods, newModule('A', 'bajo', 600)] }
    expect(wallFit(more, 'A').diff).toBe(fit.diff - 600)
  })
  it('precio y cotización con la cocina editada', async () => {
    const { saveQuoterQuote } = await import('./quoter')
    const mods = planKitchen(DEFAULT_KITCHEN)
    const st = { key: 'cocina', values: {}, opts: { esp: 15, veta: false, suave: true, cubierta: true, iguales: 1, fondo: 'embutido' as const, estilo: 'A' as const }, kitchen: { ...DEFAULT_KITCHEN, modules: mods } }
    const r = calcBase2(st, quoterSettings(biz).cfg)
    expect(r.material).toBeGreaterThan(0)
    const q = await saveQuoterQuote(biz, { type: 'otro', q: 1, km: 0, suave: true, pint: false, cub: false, xmat: r.material, xhrs: r.hours, base: st }, { customer: 'Ana', phone: '', description: 'Cocina', delivery: '', iva: false, ivaRate: 16 })
    expect(q.quoter?.base?.kitchen?.modules).toHaveLength(mods.length)
  })
})

import { cutList, DEFAULT_SPECS } from './cutlist'
import { calcQuote as calcQ } from './quoter'
describe('sin fondo', () => {
  it('Bases: «sin fondo» quita el fondo trasero pero deja los de cajón', () => {
    const { cfg } = quoterSettings(biz)
    const t = templateOf('comoda')
    const with_ = { key: t.key, values: defaultValues(t), opts: { ...defaultOpts(cfg, t) } }
    const without = { ...with_, opts: { ...with_.opts, fondo: 'ninguno' as const } }
    const a = calcBase2(with_, cfg), b = calcBase2(without, cfg)
    expect(a.built.pieces.some((p) => p.mdf && !p.n.startsWith('Fondo de cajón'))).toBe(true)
    expect(b.built.pieces.some((p) => p.mdf && !p.n.startsWith('Fondo de cajón'))).toBe(false)
    expect(b.built.pieces.some((p) => p.n.startsWith('Fondo de cajón'))).toBe(true)
    expect(b.material).toBeLessThan(a.material)
  })
  it('Cotizar: por metro y por medidas', () => {
    const { cfg, types, mats, over } = quoterSettings(biz)
    const f = { type: 'closet', q: 2, km: 0, suave: true, pint: false, cub: false, xmat: 0, xhrs: 0 }
    expect(calcQ(cfg, types, { ...f, sinFondo: true }, mats, over).materialCents).toBeLessThan(calcQ(cfg, types, f, mats, over).materialCents)
    const spec = DEFAULT_SPECS.closet
    expect(cutList(spec).some((p) => p.material === 'fondo')).toBe(true)
    expect(cutList({ ...spec, sinFondo: true }).some((p) => p.material === 'fondo' && !p.name.startsWith('Fondo de cajón'))).toBe(false)
  })
})

import { cortecloudJson, edgesOf, fromBases, newMaterial as newCutMat, newPiece as newCutPiece, newProject, orderText, parsePieces, projectCsv, quoteProject, DEFAULT_PRICES } from './cutProject'
describe('despiece y corte estilo Cortecloud', () => {
  it('pegar de Excel, cantos y cotización', () => {
    const cfg = quoterSettings(biz).cfg
    const p = newProject(cfg)
    const m = p.materials[0]
    p.pieces = parsePieces('720\t560\t2\tLateral\n868;560;2;Base y techo\n\nbasura', m.id)
    expect(p.pieces.map((x) => [x.l, x.a, x.qty, x.name])).toEqual([[720, 560, 2, 'Lateral'], [868, 560, 2, 'Base y techo']])
    p.pieces[0] = { ...p.pieces[0], c1: 'D', drills5: 4 }
    p.pieces[1] = { ...p.pieces[1], c1: 'G', l1: 'D', groove: true }
    const q = quoteProject(p, DEFAULT_PRICES, 4, 10)
    expect(q.plans[0].sheets).toBe(1)
    expect(q.edgeD).toBe(Math.round((0.72 * 2 + 0.56 * 2) * 10) / 10)
    expect(q.edgeG).toBe(Math.round(0.868 * 2 * 10) / 10)
    expect(q.drills).toBe(8)
    expect(q.totalCents).toBe(q.boardsCents + q.edgeCents + q.corteCents + q.canteadoCents + q.perforCents + q.ranuraCents)
    expect(projectCsv(p).split('\n')).toHaveLength(3)
    expect(orderText(p, q, 'House Lite')).toContain('1 hoja')
  })
  it('archivo para Cortecloud: parts con c, l, cantos y machining', () => {
    const cfg = quoterSettings(biz).cfg
    const p = newProject(cfg)
    p.name = 'Closet'
    p.pieces = [newCutPiece(p.materials[0].id, { name: 'Puerta', l: 700, a: 400, qty: 2, c1: 'G', c2: 'G', l1: 'G', l2: 'G', drills35: 2 }), newCutPiece(p.materials[0].id, { name: 'Lateral', l: 560, a: 720, qty: 1, c1: 'D', groove: true })]
    const j = JSON.parse(cortecloudJson(p))
    expect(j.parts).toHaveLength(2)
    expect(j.parts[0]).toMatchObject({ quantity: 2, c: 700, l: 400, function: 'Puerta', complement: 'Closet' })
    expect(j.parts[0].c1).toMatch(/2 x 19 mm/)
    expect(j.parts[0].machining.verticalDrills.map((d: { y: number }) => d.y)).toEqual([100, 600])
    expect(j.parts[1]).toMatchObject({ c: 720, l: 560, l1: null })
    expect(j.parts[1].machining.furrowMachining).toMatchObject({ depth: 8, width: 4 })
    expect(j.parts[1].material).toBe(`Melamina blanca ${cfg.esp} mm (${cfg.hojaL}x${cfg.hojaA})`)
  })
  it('piezas de Bases con sus cantos', () => {
    expect(edgesOf('DG-D')).toEqual({ c1: 'D', c2: 'G', l1: '', l2: 'D' })
    const cfg = quoterSettings(biz).cfg
    const b = newCutMat(cfg), f = { ...newCutMat(cfg, 'Fondo'), esp: 3 }
    const got = fromBases([{ n: 'Puerta', l: 700, a: 400, q: 2, e: 'GGGG' }, { n: 'Fondo', l: 700, a: 800, q: 1, e: '----', mdf: true }], b, f)
    expect(got[0]).toMatchObject({ materialId: b.id, drills35: 2, c1: 'G' })
    expect(got[1]).toMatchObject({ materialId: f.id, c1: '' })
  })
})
