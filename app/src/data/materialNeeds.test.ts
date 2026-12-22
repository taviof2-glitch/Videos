import { beforeEach, describe, expect, it } from 'vitest'
import { defaultValues, templateOf, type BaseState } from './bases'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { db } from './db'
import { listJobs, setJobStage, startJob, updateJob } from './jobs'
import { baseItems, materialDue, materialNeeds } from './materialNeeds'
import { saveMaterial } from './materials'
import { createQuote } from './quotes'
import { DEFAULT_CONFIG } from './quoter'
import type { Business } from './types'

let biz: Business
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' })
})

const closet = (): BaseState => {
  const t = templateOf('closet')
  return { key: 'closet', values: defaultValues(t), opts: { esp: 16, veta: false, suave: true, cubierta: false, iguales: 1, fondo: 'embutido', estilo: 'A' } }
}

async function jobFromBase(title: string, due: string, base = closet()) {
  const ana = await createContact(biz.id, 'customer', { name: `Cliente ${title}` })
  const q = await createQuote(biz.id, { title, contactId: ana.id, validUntil: '2026-12-30', items: [{ name: title, quantity: 1, unitPriceCents: 100000 }] })
  await db.quote.update(q.id, { quoter: { type: 'otro', q: 1, suave: true, pint: false, cub: false, km: 0, xmat: 0, xhrs: 0, desc: '', delivery: '', iva: false, costCents: 0, base } })
  await startJob(q.id, { deliveryDate: due })
  return q.id
}

describe('material necesario', () => {
  it('los muebles de Bases dicen qué llevan', () => {
    const items = baseItems(closet(), DEFAULT_CONFIG)
    expect(items.find((i) => i.name === 'Hoja de melamina de 16 mm')?.qty).toBeGreaterThan(0)
    expect(items.some((i) => i.name === 'Bisagras')).toBe(true)
  })
  it('compara contra el taller, reparte por fecha y dice qué comprar', async () => {
    const first = await jobFromBase('Closet A', '2026-12-01')
    await jobFromBase('Closet B', '2026-12-10')
    const sheets = baseItems(closet(), DEFAULT_CONFIG).find((i) => i.name.startsWith('Hoja de melamina'))!.qty
    await saveMaterial(biz.id, { name: 'Hoja de melamina 16 mm blanca', unit: 'hojas', stock: sheets, prices: [{ supplier: 'Maximaderas', priceCents: 110000 }] })
    const n = await materialNeeds((await db.business.get(biz.id))!)
    const mel = n.lines.find((l) => l.materialId)!
    expect(mel.need).toBe(sheets * 2)
    expect(mel.have).toBe(sheets)
    expect(mel.short).toBe(sheets)
    expect(mel.supplier).toBe('Maximaderas')
    // La de entrega más cercana se queda con las hojas que hay.
    const a = n.jobs.find((j) => j.id === first)!
    expect(a.items.find((i) => i.name.startsWith('Hoja de melamina'))!.missing).toBe(0)
    expect(n.jobs[1].items.find((i) => i.name.startsWith('Hoja de melamina'))!.missing).toBe(sheets)
    expect(n.unknown.some((l) => l.name === 'Bisagras')).toBe(true)
    expect(n.buyCents).toBe(sheets * 110000)
  })
})

describe('obras sin medidas y material a mano', () => {
  it('estima por metro y suma lo agregado a mano; muestra las obras sin nada', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
    const q = await createQuote(biz.id, { title: 'Closet 2 m', contactId: ana.id, validUntil: '2026-12-30', items: [{ name: 'Closet', quantity: 1, unitPriceCents: 100000 }] })
    await db.quote.update(q.id, { quoter: { type: 'closet', q: 2, suave: true, pint: false, cub: false, km: 0, xmat: 0, xhrs: 0, desc: '', delivery: '', iva: false, costCents: 0 } })
    await startJob(q.id)
    const q2 = await createQuote(biz.id, { title: 'A mano', contactId: ana.id, validUntil: '2026-12-30', items: [{ name: 'Mueble', quantity: 1, unitPriceCents: 100000 }] })
    await startJob(q2.id)
    let n = await materialNeeds((await db.business.get(biz.id))!)
    const est = n.jobs.find((j) => j.id === q.id)!
    expect(est.items.find((i) => i.name === 'Bisagras')).toMatchObject({ qty: 12, est: true }) // 6 por metro × 2 m
    expect(n.jobs.find((j) => j.id === q2.id)!.items).toHaveLength(0)
    const { updateJob } = await import('./jobs')
    await updateJob(q2.id, { extraMaterial: [{ name: 'Jaladeras', qty: 4, unit: 'piezas' }] })
    n = await materialNeeds((await db.business.get(biz.id))!)
    expect(n.jobs.find((j) => j.id === q2.id)!.items).toMatchObject([{ name: 'Jaladeras', qty: 4 }])
  })
})

describe('material editado a mano', () => {
  it('la lista editada manda: material exacto del taller, cantidad y se descuenta al cortar', async () => {
    const id = await jobFromBase('Escritorio Gilbert', '2026-12-03')
    const nogal = await saveMaterial(biz.id, { name: 'Melamina Nogal 15 mm', unit: 'hojas', stock: 5 })
    const { updateJob, setJobStage, listJobs } = await import('./jobs')
    await updateJob(id, { materialList: [{ name: 'Melamina Nogal 15 mm', qty: 3, unit: 'hojas', materialId: nogal.id }, { name: 'Jaladeras negras', qty: 4, unit: 'piezas' }] })
    const n = await materialNeeds((await db.business.get(biz.id))!)
    const job = n.jobs.find((j) => j.id === id)!
    expect(job.items.map((i) => [i.name, i.qty])).toEqual([['Melamina Nogal 15 mm', 3], ['Jaladeras negras', 4]])
    expect(job.items[0].missing).toBe(0)
    expect(n.lines.find((l) => l.materialId === nogal.id)).toMatchObject({ need: 3, have: 5, short: 0 })
    // Al cortar se descuenta lo de la lista editada.
    await setJobStage(id, 'corte')
    const { autoUseOnCut } = await import('./materialUse')
    await autoUseOnCut(biz.id, id)
    expect((await db.business.get(biz.id))!.materials!.find((m) => m.id === nogal.id)!.stock).toBe(2)
    expect((await listJobs(biz.id)).find((j) => j.id === id)!.job.materialUse?.lines[0]).toMatchObject({ materialId: nogal.id, qty: 3 })
  })
})

describe('unidades distintas', () => {
  it('8 piezas de la obra contra cajas del taller: no inventa un faltante en cajas ni lo manda al pedido', async () => {
    const id = await jobFromBase('Closet C', '2026-12-05')
    const { updateJob } = await import('./jobs')
    await updateJob(id, { materialList: [{ name: 'Bisagras', qty: 8, unit: 'piezas' }] })
    await saveMaterial(biz.id, { name: 'Bisagras', unit: 'cajas', stock: 2, prices: [{ supplier: 'Tepa', priceCents: 38000 }] })
    const b = (await db.business.get(biz.id))!
    const n = await materialNeeds(b)
    expect(n.lines).toMatchObject([{ name: 'Bisagras', unit: 'piezas', need: 8, short: 0, clash: 'cajas', materialId: '' }])
    expect(n.buyCents).toBe(0)
    expect(n.unknown).toEqual([])
    expect(n.jobs[0].items[0]).toMatchObject({ unit: 'piezas', missing: 0, clash: 'cajas' })
    const { purchaseList } = await import('./purchaseList')
    expect(await purchaseList(b)).toEqual([])
  })
})

describe('aviso de material antes de entregar', () => {
  it('avisa de las obras por empezar que se entregan en 7 días o menos y les falta material', async () => {
    const pronto = await jobFromBase('Closet pronto', '2026-12-08')
    await jobFromBase('Closet lejos', '2026-12-09')
    const tarde = await jobFromBase('Closet tarde', '2026-11-28')
    const comprado = await jobFromBase('Closet comprado', '2026-12-02')
    await setJobStage(comprado, 'material')
    const b = (await db.business.get(biz.id))!
    const due = materialDue(b, await listJobs(biz.id), '2026-12-01')
    expect(due.map((d) => d.id)).toEqual([tarde, pronto])
    expect(due[1]).toMatchObject({ title: 'Closet pronto', due: '2026-12-08' })
    expect(due[1].missing).toBeGreaterThan(0)
    // Con el material ya en el taller no avisa.
    await updateJob(pronto, { materialList: [{ name: 'Jaladeras', qty: 4, unit: 'piezas' }] })
    await updateJob(tarde, { materialList: [{ name: 'Jaladeras', qty: 2, unit: 'piezas' }] })
    await saveMaterial(biz.id, { name: 'Jaladeras', unit: 'piezas', stock: 500 })
    expect(materialDue((await db.business.get(biz.id))!, (await listJobs(biz.id)).filter((j) => j.id === pronto || j.id === tarde), '2026-12-01')).toEqual([])
  })
})
