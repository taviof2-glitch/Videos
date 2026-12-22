import { beforeEach, describe, expect, it } from 'vitest'
import { createAppointment } from './agenda'
import { createBusiness } from './business'
import { createContact } from './contacts'
import { db } from './db'
import { listJobs, startJob } from './jobs'
import { createQuote } from './quotes'
import { matches, searchAll } from './search'
import type { Business } from './types'
import { autoPlan, planByDay, planHorizon, planStart, planWeekDays, savePlan, togglePlanDay } from './weekPlan'
import { jobLeftHours } from './capacity'

let biz: Business
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' })
})

describe('buscador', () => {
  it('sin acentos, por palabras y por teléfono con espacios', () => {
    expect(matches('jose closet', 'José Pérez', 'Closet de recámara')).toBe(true)
    expect(matches('3781234', '378 123 4567')).toBe(true)
    expect(matches('cocina', 'Closet')).toBe(false)
  })
  it('encuentra cliente, cotización por folio y obra', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana Ruiz', phone: '378 111 2233' })
    const q = await createQuote(biz.id, { title: 'Cocina integral', contactId: ana.id, validUntil: '2026-12-30', items: [{ name: 'Cocina', quantity: 1, unitPriceCents: 2000000 }] })
    expect((await searchAll(biz, 'ana')).map((h) => h.kind)).toContain('cliente')
    expect((await searchAll(biz, '3781112')).some((h) => h.title === 'Ana Ruiz')).toBe(true)
    expect((await searchAll(biz, `#${q.number}`)).some((h) => h.kind === 'cotización')).toBe(true)
    await startJob(q.id)
    expect((await searchAll(biz, 'cocina')).some((h) => h.kind === 'obra')).toBe(true)
    expect(await searchAll(biz, 'a')).toEqual([])
  })
  it('una obra y una cita llevan directo a ellas, no a la lista', async () => {
    const carla = await createContact(biz.id, 'customer', { name: 'Carla Soto' })
    const q = await createQuote(biz.id, { title: 'Mueble de TV', contactId: carla.id, validUntil: '2026-12-30', items: [{ name: 'Mueble', quantity: 1, unitPriceCents: 900000 }] })
    await startJob(q.id)
    const job = (await listJobs(biz.id))[0]
    const cita = await createAppointment(biz.id, { kind: 'medir', date: '2027-01-21', time: '10:00', title: 'Mueble TV Carla', address: '', note: '' })
    expect((await searchAll(biz, 'mueble')).find((h) => h.kind === 'obra')?.to).toBe(`/obras?abrir=${job.id}`)
    expect((await searchAll(biz, 'carla')).find((h) => h.kind === 'cita')?.to).toBe(`/agenda?dia=${cita.date}`)
  })
  it('las fechas se leen como en un calendario y el estado del pedido va en español', async () => {
    await createAppointment(biz.id, { kind: 'medir', date: '2027-01-21', time: '17:00', title: 'Medir cocina', address: 'Morelos 8', note: '' })
    expect((await searchAll(biz, 'medir cocina'))[0].detail).toBe('jueves 21 de enero de 2027, 5:00 p. m. · Morelos 8')
    // Obra de un cliente borrado: el título no deja un punto colgando.
    const beto = await createContact(biz.id, 'customer', { name: 'Beto Díaz' })
    const q = await createQuote(biz.id, { title: 'Librero de pino', contactId: beto.id, validUntil: '2026-12-30', items: [{ name: 'Librero', quantity: 1, unitPriceCents: 500000 }] })
    await startJob(q.id)
    await db.contact.update(beto.id, { deletedAt: new Date().toISOString() })
    await db.quote.update(q.id, { 'job.deliveryDate': '2027-02-03' })
    const obra = (await searchAll(biz, 'librero')).find((h) => h.kind === 'obra')!
    expect(obra.title).toBe('Librero de pino')
    expect(obra.detail).toContain('entrega 3 feb 2027')
    const now = new Date().toISOString()
    await db.order.add({ id: 'o1', businessId: biz.id, number: 7, customerName: 'Pedro Lara', items: [], status: 'processing', totalCents: 0, source: 'manual', createdAt: now, updatedAt: now } as never)
    expect((await searchAll(biz, 'pedro'))[0].detail).toBe('en proceso')
    const ana = await createContact(biz.id, 'customer', { name: 'Ana Ruiz' })
    await db.txn.add({ id: 't1', businessId: biz.id, type: 'sale', status: 'paid', date: '2026-12-22T18:00:00.000Z', amountCents: 650000, concept: 'Buró de nogal', contactId: ana.id, createdAt: now, updatedAt: now } as never)
    expect((await searchAll(biz, 'buró'))[0].detail).toBe('Ana Ruiz · $6,500.00 · 22 dic 2026')
  })
})

describe('plan de la semana', () => {
  it('acomoda por fecha de entrega, reparte horas y avisa sobrecarga', async () => {
    const ana = await createContact(biz.id, 'customer', { name: 'Ana' })
    for (const [title, date] of [['Closet', '2026-12-05'], ['Cocina', '2026-12-02']] as const) {
      const q = await createQuote(biz.id, { title, contactId: ana.id, validUntil: '2026-12-30', items: [{ name: title, quantity: 1, unitPriceCents: 100000 }] })
      await startJob(q.id, { deliveryDate: date })
    }
    const today = '2026-11-30' // lunes
    const days = planWeekDays(today)
    expect(days[0]).toBe('2026-11-30')
    expect(days).toHaveLength(6)
    let jobs = await listJobs(biz.id)
    const plan = autoPlan(biz, jobs, days, today)
    const cocina = jobs.find((j) => j.title === 'Cocina')!
    expect(plan.get(cocina.id)?.[0]).toBe('2026-11-30') // la de entrega más cercana va primero
    await savePlan(jobs, days, plan)
    jobs = await listJobs(biz.id)
    const byDay = planByDay(biz, jobs, days, today)
    expect(byDay.every((d) => !d.over)).toBe(true)
    expect(byDay[0].hours).toBeGreaterThan(0)
    // Poner las dos obras el mismo día lo sobrecarga.
    const closet = jobs.find((j) => j.title === 'Closet')!
    await savePlan(jobs, days, new Map([[cocina.id, ['2026-12-01']], [closet.id, ['2026-12-01']]]))
    jobs = await listJobs(biz.id)
    expect(planByDay(biz, jobs, days, today)[1].over).toBe(true)
    // Varias semanas: cada obra gasta sus horas una sola vez; la semana siguiente no repite lo ya planeado.
    const two = planHorizon(today, 2)
    await savePlan(jobs, two, autoPlan(biz, jobs, two, today))
    jobs = await listJobs(biz.id)
    const total = jobs.reduce((s, j) => s + jobLeftHours(biz, j), 0)
    expect(total).toBeGreaterThan(0)
    // Con jornada de 2 h el trabajo no cabe en una semana: se parte entre las dos sin repetirse.
    const slow = { ...biz, quoter: { ...(biz as { quoter?: object }).quoter, cfg: { hDia: 2 } } } as typeof biz
    const sp = autoPlan(slow, jobs, two, today)
    const spDays = [...sp.values()].flat()
    expect(new Set(spDays).size).toBe(spDays.length) // con 2 h al día, ningún día lleva dos obras
    expect(spDays.length).toBe(Math.min(12, Math.ceil(total / 2 - 0.02)))
    const planned = planByDay(biz, jobs, two, today).reduce((s, d) => s + d.hours, 0)
    expect(Math.abs(planned - total)).toBeLessThan(0.5)
    const week2 = planWeekDays('2026-12-07')
    // Con la primera semana ya planeada, acomodar solo la segunda no vuelve a poner las mismas horas.
    const again = autoPlan(biz, jobs, week2, today)
    await savePlan(jobs, week2, again)
    jobs = await listJobs(biz.id)
    expect(Math.abs(planByDay(biz, jobs, two, today).reduce((s, d) => s + d.hours, 0) - total)).toBeLessThan(0.5)
    await savePlan(jobs, two, new Map([[cocina.id, ['2026-12-01']], [closet.id, ['2026-12-01']]]))
    jobs = await listJobs(biz.id)
    await togglePlanDay(jobs.find((j) => j.title === 'Closet')!, '2026-12-01')
    jobs = await listJobs(biz.id)
    expect(jobs.find((j) => j.title === 'Closet')!.job.planDays).toBeUndefined()
  })
})

import { formatDayLong } from './dates'
describe('día de la semana en las fechas', () => {
  it('dice el día completo', () => {
    expect(formatDayLong('2026-12-05', 2026)).toBe('sábado 5 de diciembre')
    expect(formatDayLong('2027-01-04T10:30', 2026)).toBe('lunes 4 de enero de 2027')
    expect(formatDayLong('')).toBe('')
  })
})

describe('con qué semana abre el plan', () => {
  it('el domingo abre en el lunes que viene; de lunes a sábado, en hoy', () => {
    expect(planStart('2026-12-27')).toBe('2026-12-28')
    expect(planWeekDays(planStart('2026-12-27'))[0]).toBe('2026-12-28')
    expect(planStart('2026-12-26')).toBe('2026-12-26')
    expect(planStart('2026-12-21')).toBe('2026-12-21')
  })
})
