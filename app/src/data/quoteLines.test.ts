import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { db } from './db'
import { calcQuote, DEFAULT_CONFIG, DEFAULT_TYPES, lineOf, quoteMessage, saveQuoterQuote, TAPIZ_KEY } from './quoter'
import { getQuoteItems } from './quotes'
import { tapizOf } from './tapiz'
import type { Business } from './types'

let biz: Business
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' })
})

const sillas = { type: TAPIZ_KEY, q: 6, km: 5, suave: false, pint: false, cub: false, xmat: 0, xhrs: 0, tapiz: tapizOf('silla_brazos') }
const banca = { ...sillas, q: 1, tapiz: tapizOf('banca') }
const x = { customer: 'Olga', phone: '', description: '', delivery: '2 semanas', iva: false, ivaRate: 16 }

describe('varios productos en una cotización', () => {
  it('el mensaje lista cada producto con su precio y suma todo', () => {
    const l = lineOf(DEFAULT_CONFIG, DEFAULT_TYPES, sillas)
    const r = calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, banca)
    const m = quoteMessage({ name: 'House Lite', currency: 'MXN' }, DEFAULT_CONFIG, DEFAULT_TYPES, banca, r, { ...x, lines: [l] })
    expect(m).toContain('*Silla con brazos tapizada*: 6 piezas')
    expect(m).toContain('*Banca capitonada*: 1 pieza')
    const total = (l.priceCents + r.priceCents) / 100
    expect(m).toContain(total.toLocaleString('es-MX', { minimumFractionDigits: 2 }))
  })
  it('se guarda con una partida por producto y se puede volver a abrir', async () => {
    const l = lineOf(DEFAULT_CONFIG, DEFAULT_TYPES, sillas)
    const q = await saveQuoterQuote(biz, banca, { ...x, lines: [l] })
    const items = await getQuoteItems(q.id)
    expect(items).toHaveLength(2)
    expect(items[0].name).toContain('Silla con brazos')
    expect(items[1].name).toContain('Banca capitonada')
    expect(q.title).toContain('Silla con brazos')
    expect(q.quoter?.lines).toHaveLength(1)
    expect(q.quoter?.lines?.[0].form.q).toBe(6)
  })
})
