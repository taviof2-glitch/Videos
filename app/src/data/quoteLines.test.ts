import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness } from './business'
import { db } from './db'
import { baseTitle, calcBase, defaultOpts, defaultValues, initialBase, templateOf } from './bases'
import { packageLines, PACKAGES } from './packages'
import { calcQuote, conId, sumaCostos, DEFAULT_CONFIG, DEFAULT_TYPES, displayName, lineOf, qtyText, quoteMessage, saveQuoterQuote, TAPIZ_KEY, type QuoterForm } from './quoter'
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
  it('solo lo agregado: el producto del formulario no se cobra, no sale en el mensaje ni se guarda', async () => {
    const l = lineOf(DEFAULT_CONFIG, DEFAULT_TYPES, sillas)
    const r = calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, sillas)
    const m = quoteMessage({ name: 'House Lite', currency: 'MXN' }, DEFAULT_CONFIG, DEFAULT_TYPES, sillas, r, { ...x, lines: [l], soloLineas: true })
    expect(m.match(/Silla con brazos/g)).toHaveLength(1)
    expect(m).toContain(`Precio: *$${(l.priceCents / 100).toLocaleString('es-MX', { minimumFractionDigits: 2 })}*`)
    const q = await saveQuoterQuote(biz, sillas, { ...x, lines: [l], soloLineas: true })
    expect(await getQuoteItems(q.id)).toHaveLength(1)
    expect(q.totalCents).toBe(l.priceCents)
    expect(q.quoter?.soloLineas).toBe(true)
    expect(q.quoter?.costCents).toBe(l.costCents)
  })
  it('un paquete en una cotización nueva se guarda solo con sus muebles (sin el mueble de fábrica de la pantalla)', async () => {
    const pack = packageLines(DEFAULT_CONFIG, DEFAULT_TYPES, PACKAGES[0])
    const fabrica = { type: 'cocina_inf', q: 1, km: 5, suave: true, pint: false, cub: true, xmat: 0, xhrs: 0 }
    const q = await saveQuoterQuote(biz, fabrica, { ...x, lines: pack, soloLineas: true })
    expect(await getQuoteItems(q.id)).toHaveLength(pack.length)
    expect(q.totalCents).toBe(pack.reduce((a, l) => a + l.priceCents, 0))
  })
})

describe('muebles de Bases en la cotización del cliente', () => {
  const t = templateOf('buro')
  const base = { ...initialBase(DEFAULT_CONFIG), key: 'buro', values: defaultValues(t), opts: { ...defaultOpts(DEFAULT_CONFIG, t), iguales: 2 } }
  const br = calcBase(base, DEFAULT_CONFIG)
  const buro: QuoterForm = { type: 'otro', q: 1, km: 5, suave: base.opts.suave, pint: false, cub: false, xmat: br.material, xhrs: br.hours, base }

  it('llevan su nombre, las piezas que son y las medidas en cm', async () => {
    expect(displayName(DEFAULT_TYPES, buro, DEFAULT_CONFIG)).toBe('Buró / mesa de noche')
    const r = calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, buro)
    const m = quoteMessage({ name: 'House Lite', currency: 'MXN' }, DEFAULT_CONFIG, DEFAULT_TYPES, buro, r, x)
    expect(m).toContain('*Buró / mesa de noche*: 2 piezas (medidas 45 × 50 × 40 cm')
    expect(m).not.toContain('Otro a la medida')
    expect(m).not.toContain(' mm')
    const l = lineOf(DEFAULT_CONFIG, DEFAULT_TYPES, buro)
    expect([l.name, l.q, l.detail.split(',')[0]]).toEqual(['Buró / mesa de noche', 2, 'medidas 45 × 50 × 40 cm'])
    const q = await saveQuoterQuote(biz, buro, x)
    const [item] = await getQuoteItems(q.id)
    expect(item).toMatchObject({ name: 'Buró / mesa de noche · 45 × 50 × 40 cm', quantity: 2, unit: 'pieza' })
    expect(item.quantity * item.unitPriceCents).toBe(r.priceCents)
    expect(q.totalCents).toBe(r.priceCents)
  })

  it('una cotización de antes, con el nombre y las medidas copiados en la descripción, no los repite', async () => {
    const old = { ...x, description: baseTitle(base) }
    const q = await saveQuoterQuote(biz, buro, old)
    expect((await getQuoteItems(q.id))[0].name).toBe('Buró / mesa de noche · 45 × 50 × 40 cm')
    const m = quoteMessage({ name: 'House Lite', currency: 'MXN' }, DEFAULT_CONFIG, DEFAULT_TYPES, buro, calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, buro), old)
    expect(m).not.toContain(baseTitle(base))
    const own = await saveQuoterQuote(biz, buro, { ...x, description: 'color nogal' })
    expect((await getQuoteItems(own.id))[0].name).toBe('Buró / mesa de noche · 45 × 50 × 40 cm · color nogal')
  })

  it('si el precio no se parte exacto entre las piezas, la cantidad se queda en el nombre y el total no cambia', async () => {
    const line = { ...lineOf(DEFAULT_CONFIG, DEFAULT_TYPES, buro), name: 'Entrepaño', q: 3, detail: '', priceCents: 10000 }
    const q = await saveQuoterQuote(biz, buro, { ...x, lines: [line], soloLineas: true })
    expect((await getQuoteItems(q.id))[0]).toMatchObject({ name: 'Entrepaño · 3 piezas', quantity: 1, unitPriceCents: 10000 })
    expect(q.totalCents).toBe(10000)
  })
})

describe('cantidades con su unidad', () => {
  it('en singular o plural, venga como venga guardada la unidad', () => {
    expect([qtyText(1, 'juegos'), qtyText(2, 'juego'), qtyText(2, 'juegos'), qtyText(1, 'piezas'), qtyText(3, 'metros lineales')]).toEqual(['1 juego', '2 juegos', '2 juegos', '1 pieza', '3 metros lineales'])
  })
})

describe('piso y anticipo con varios productos', () => {
  const cfg = DEFAULT_CONFIG, l1 = conId(lineOf(cfg, DEFAULT_TYPES, sillas)), l2 = conId(lineOf(cfg, DEFAULT_TYPES, { ...banca, km: 0 }))
  it('suman los 3 renglones, también cuando la cotización lleva solo la lista', () => {
    const r = calcQuote(cfg, DEFAULT_TYPES, banca)
    expect(l1.id).toBeTruthy()
    expect(l1.materialCents).toBe(calcQuote(cfg, DEFAULT_TYPES, sillas).materialCents)
    expect(sumaCostos(r, { lines: [l1, l2] })).toEqual({ costCents: r.costCents + l1.costCents + l2.costCents, materialCents: r.materialCents + l1.materialCents! + l2.materialCents! })
    expect(sumaCostos(r, { lines: [l1, l2], soloLineas: true })).toEqual({ costCents: l1.costCents + l2.costCents, materialCents: l1.materialCents! + l2.materialCents! })
  })
  it('el anticipo guardado y el del mensaje cubren el material de los 3', async () => {
    // Material caro contra un precio bajo: el 50 % no alcanza y manda el material de todos.
    const caro = { ...l1, priceCents: 300000, materialCents: 280000 }, otro = { ...l2, priceCents: 200000, materialCents: 190000 }
    const r = calcQuote(cfg, DEFAULT_TYPES, banca), mat = r.materialCents + 470000
    const q = await saveQuoterQuote(biz, banca, { ...x, lines: [caro, otro] })
    expect(mat).toBeGreaterThan(q.totalCents / 2)
    expect(q.advanceCents).toBe(Math.ceil(mat / 10000) * 10000)
    expect(quoteMessage(biz, cfg, DEFAULT_TYPES, banca, r, { ...x, lines: [caro, otro] })).toContain(`Anticipo para iniciar: $${(q.advanceCents! / 100).toLocaleString('es-MX', { minimumFractionDigits: 2 })}`)
    const solo = await saveQuoterQuote(biz, banca, { ...x, lines: [caro, otro], soloLineas: true })
    expect(solo.advanceCents).toBe(470000)
  })
  it('los renglones guardados antes (sin su material) dejan el anticipo como estaba', async () => {
    const { materialCents: _m, id: _i, ...viejo } = l1
    const q = await saveQuoterQuote(biz, banca, { ...x, lines: [viejo], soloLineas: true })
    expect(q.advanceCents).toBe(Math.round((q.totalCents * cfg.anticipo) / 100))
  })
})
