import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { DEFAULT_SPECS } from './cutlist'
import { db } from './db'
import { createContact } from './contacts'
import { startJob, updateJob } from './jobs'
import { materialNeeds } from './materialNeeds'
import { createQuote } from './quotes'
import { saveMaterial } from './materials'
import { bySupplier, matchingOffcuts, orderMessage, orderRows, purchaseList, syncQuoterPrices } from './purchaseList'
import { quoterSettings, saveQuoterQuote } from './quoter'

let bizId: string
const fresh = async () => (await db.business.get(bizId))!
const tv = { type: 'tv', q: 1, km: 0, suave: true, pint: false, cub: false, xmat: 0, xhrs: 0, med: DEFAULT_SPECS.tv }
const x = { customer: 'Ana', description: '', delivery: '2 semanas', iva: false, ivaRate: 16, phone: '' }

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  bizId = (await createBusiness({ name: 'Taller' })).id
})

describe('pedido de material', () => {
  it('junta las obras por arrancar, resta lo que hay y reparte por el proveedor más barato', async () => {
    await saveMaterial(bizId, { name: 'Hoja de melamina 15 mm', unit: 'hojas', stock: 1, prices: [{ supplier: 'Erlo', priceCents: 95000 }, { supplier: 'Maximaderas', priceCents: 89000 }] })
    await saveMaterial(bizId, { name: 'Tornillos', unit: 'cajas', stock: 0, min: 2, prices: [] })
    const a = await saveQuoterQuote(await fresh(), tv, x)
    const b = await saveQuoterQuote(await fresh(), tv, { ...x, customer: 'Luis' })
    await startJob(a.id)
    await startJob(b.id)
    const list = await purchaseList(await fresh())
    const sheets = list.find((l) => l.name === 'Hoja de melamina 15 mm')!
    expect(sheets).toMatchObject({ need: 4, have: 1, buy: 3, supplier: 'Maximaderas', priceCents: 89000 })
    expect(list.find((l) => l.name === 'Tornillos')).toMatchObject({ need: 0, buy: 2 })
    const groups = bySupplier(list)
    expect(groups[0].supplier).toBe('Maximaderas')
    expect(orderMessage('House Lite', groups[0].lines)).toContain('• 3 hojas de melamina 15 mm')
  })
  it('dice lo mismo que «Qué comprar»: también cuenta las obras con material puesto a mano', async () => {
    const q = await createQuote(bizId, { title: 'Repisa', contactId: (await createContact(bizId, 'customer', { name: 'Eva' })).id, validUntil: '2027-01-01', items: [{ name: 'Repisa', quantity: 1, unitPriceCents: 100000 }] })
    await startJob(q.id)
    await updateJob(q.id, { materialList: [{ name: 'Hoja de melamina nogal 15 mm', qty: 2, unit: 'hojas' }, { name: 'Jaladeras', qty: 1, unit: 'piezas' }] })
    const needs = await materialNeeds(await fresh())
    const list = await purchaseList(await fresh())
    expect(needs.lines.filter((l) => l.short > 0).map((l) => [l.name, l.short])).toEqual(list.map((l) => [l.name, l.buy]))
    expect(list).toHaveLength(2)
    expect(orderMessage('House Lite', list)).toContain('• 2 hojas de melamina nogal 15 mm\n• 1 pieza de jaladeras')
  })
  it('el ticket deja al día los precios del cotizador', async () => {
    await db.business.update(bizId, { quoter: { mats: [{ n: 'Nogal Tzalam', hoja: 900 }] } })
    const changes = await syncQuoterPrices(bizId, [
      { name: 'Hoja de MDF 15 mm con melamina nogal Tzalam', unit: 'hojas', unitCents: 48934 },
      { name: 'Hoja de MDF 15 mm con melamina negro Titanium', unit: 'hojas', unitCents: 48934 },
      { name: 'Hoja de fondo 3 mm', unit: 'hojas', unitCents: 32000 },
      { name: 'Bisagras', unit: 'piezas', unitCents: 3000 },
    ])
    expect(changes).toHaveLength(3)
    const { mats, cfg } = quoterSettings(await fresh())
    expect(mats.find((m) => m.n === 'Nogal Tzalam')?.hoja).toBe(489.34)
    expect(mats.some((m) => /negro Titanium/.test(m.n))).toBe(true)
    expect(cfg.fondo).toBe(320)
  })

  it('avisa los retazos del mismo color antes de pedir hojas', () => {
    const o = (id: string, color: string, esp = 15, kind: 'tablero' | 'fondo' = 'tablero') => ({ id, l: 800, a: 400, esp, color, kind, at: '' })
    const b = { offcuts: [o('1', 'Blanco'), o('2', 'blanco'), o('3', 'Nogal Tzalam'), o('4', 'Blanco', 18), o('5', 'Blanco', 3, 'fondo'), o('6', 'Sin color')] }
    expect(matchingOffcuts('Hoja de melamina blanca 15 mm', b)).toBe(2)
    expect(matchingOffcuts('Hoja de fondo blanco 3 mm', b)).toBe(1)
    expect(matchingOffcuts('Hoja de melamina Nogal Tzalam 15 mm', b)).toBe(1)
    // Sin color en el nombre no se adivina, y los herrajes no llevan retazos.
    expect(matchingOffcuts('Hoja de melamina 15 mm', b)).toBe(0)
    expect(matchingOffcuts('Jaladera blanca', b)).toBe(0)
  })
})

describe('pedido con lo apuntado a mano', () => {
  const calc = [
    { key: 'h', name: 'Hoja de melamina de 15 mm, color Blanco', unit: 'hojas', need: 3, have: 0, buy: 3, materialId: '', supplier: 'Maderas Tepa', priceCents: 0, jobs: [] },
    { key: 'b', name: 'Bisagras', unit: 'piezas', need: 8, have: 0, buy: 8, materialId: '', supplier: '', priceCents: 0, jobs: [] },
  ]
  const mine = [{ id: '1', text: '2 hojas blanco 15', order: 4 }, { id: '2', text: 'resistol', order: 3 }, { id: '3', text: 'lija 100', order: 2, supplier: 'Ferretería' }, { id: '4', text: 'cinta', order: 1, done: '2026-12-20' }]

  it('junta lo del proveedor y no marca lo que parece repetido', () => {
    expect(orderRows('maderas tepa', calc, mine).map((r) => [r.text, r.from, r.on, r.alike?.key])).toEqual([
      ['3 hojas de melamina de 15 mm, color Blanco', 'obras', true, undefined], ['8 bisagras', 'obras', false, undefined],
      ['2 hojas blanco 15', 'lista', false, 'h'], ['resistol', 'lista', true, undefined],
    ])
    expect(orderRows('Ferretería', calc, mine).map((r) => r.text)).toEqual(['8 bisagras', '2 hojas blanco 15', 'resistol', 'lija 100'])
    expect(orderRows('Maderas Tepa', calc, [{ ...mine[0], apart: true }])[2]).toMatchObject({ on: true })
  })

  it('en el mensaje lo apuntado va como se escribió', () => {
    expect(orderMessage('House Lite', [calc[1]], ['2 hojas blanco 15']).split('\n').slice(1, 3)).toEqual(['• 8 bisagras', '• 2 hojas blanco 15'])
  })
})
