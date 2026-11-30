import { beforeEach, describe, expect, it } from 'vitest'
import { initialBase, templateOf, defaultValues, defaultOpts } from './bases'
import { createBusiness } from './business'
import { addChange, applyChanges, changesTotal, setChangeStatus } from './changes'
import { createContact } from './contacts'
import { db } from './db'
import { listJobs, startJob } from './jobs'
import { qrSvg } from './qr'
import { checkQuote } from './quoteCheck'
import { quoterSettings } from './quoter'
import { createQuote, getQuote, getQuoteItems, listQuotes } from './quotes'
import { calcDoor, calcDrawer, calcSpaces } from './shopCalc'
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
    await setPieceState(job.id, job.job, 1, 1)
    job = (await listJobs(biz.id))[0]
    await setPieceState(job.id, job.job, 2, 3)
    job = (await listJobs(biz.id))[0]
    const p = pieceProgress(job.job, units)
    expect(p.cut).toBe(2)
    expect(p.built).toBe(1)
    await setPieceState(job.id, job.job, 1, 0)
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
    const base = { ancho: 770, alto: 690, esp: 15, puertas: 2, luz: 3 }
    expect(calcDoor({ ...base, kind: 'completa' })).toMatchObject({ w: 397, h: 717, hinges: 2 })
    expect(calcDoor({ ...base, kind: 'interior' })).toMatchObject({ w: 380, h: 684 })
    expect(calcDoor({ ...base, kind: 'media', puertas: 1 }).w).toBe(782)
  })
  it('cajón con corredera telescópica', () => {
    const r = calcDrawer({ ancho: 450, fondo: 520, altoFrente: 180, esp: 15, holgura: 12.7, atras: 20 })
    expect(r.slide).toBe(500)
    expect(r.pieces[0]).toMatchObject({ l: 500, a: 140, q: 2 })
    expect(r.pieces[1].l).toBe(424 - 30)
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
