// Ola 2: lo que se cambió a mano, los extras de un servicio, el teléfono en «Cliente» y el buscador de muebles.
import { beforeEach, describe, expect, it } from 'vitest'
import { calcBaseOnce, defaultOpts, defaultValues, templateOf } from './bases'
import { createBusiness, getCurrentBusiness } from './business'
import { nuevo } from './carpentry'
import { createContact, getContact, listContacts } from './contacts'
import { db } from './db'
import { formDeServicio } from './ficha'
import { getQuoteItems, quoteLineNet, updateQuote, type QuoteItemInput } from './quotes'
import { abrirGuardada, calcQuote, DEFAULT_CONFIG as cfg, DEFAULT_TYPES as types, ponerNombre, savedPrice, saveQuoterQuote, SIN_NOMBRE, type QuoterForm, type SaveExtras } from './quoter'
import { mueblesQueCotizar } from './search'
import { serviceDefaults, serviceOf } from './services'
import { aMedias, extrasDe, propioDe } from '../ui/quoterDraft'
import type { Business, Quote } from './types'

let biz: Business
beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); biz = await createBusiness({ name: 'Taller' }) })
const x: SaveExtras = { customer: 'Olga', description: '', delivery: '2 semanas', iva: false, ivaRate: 16, phone: '' }
const mueble = (key: string): QuoterForm => { const t = templateOf(key), base = { key, values: defaultValues(t), opts: defaultOpts(cfg, t) }, r = calcBaseOnce(base, cfg); return nuevo({ type: 'otro', q: 1, km: 0, suave: true, pint: false, cub: false, xmat: r.material, xhrs: r.hours, base }) }
const entrada = async (q: Quote): Promise<QuoteItemInput[]> => (await getQuoteItems(q.id)).map((i) => ({ name: i.name, unit: i.unit, quantity: i.quantity, unitPriceCents: i.unitPriceCents, ...(i.discountType && i.discountValue && { discount: { type: i.discountType, value: i.discountValue } }) }))
const aMano = async (q: Quote, items: QuoteItemInput[], extra: object = {}) => updateQuote(q.id, { title: q.title, contactId: q.contactId, validUntil: q.validUntil, taxRate: q.taxRate, advanceCents: q.advanceCents, notes: q.notes, items, ...extra })
/** Abrirla en el Cotizador y «Actualizar» sin tocar nada, igual que la pantalla. */
async function abrirYActualizar(q: Quote, cambio: Partial<QuoterForm> = {}): Promise<Quote> {
  const b = (await getCurrentBusiness())!, g = abrirGuardada(b, q, await getQuoteItems(q.id)), s = q.quoter!
  const was = g.sinPantalla ? undefined : savedPrice(b, q, g.lines)
  return saveQuoterQuote(b, { ...(s as QuoterForm), ...cambio }, { ...x, iva: q.taxRate > 0, quoteId: q.id, lines: g.lines, soloLineas: g.sinPantalla, ...(!Object.keys(cambio).length && { heldCents: was?.mainCents }) })
}
const ve = async (q: Quote) => (await getQuoteItems(q.id)).map((i) => [i.name, i.quantity, i.unitPriceCents, i.discountType, i.discountValue])

describe('«Editar en el Cotizador» respeta lo que se cambió a mano', () => {
  it('renglón agregado, descuento, título y notas siguen igual al abrir y actualizar', async () => {
    const q = await saveQuoterQuote(biz, mueble('comoda'), x)
    const [c] = await entrada(q)
    const m = await aMano(q, [{ ...c, unitPriceCents: 420000, discount: { type: 'percent', value: 5 } }, { name: 'Instalación', unit: 'pieza', quantity: 1, unitPriceCents: 80000 }], { title: 'Recámara de Olga', advanceCents: 200000, notes: `${q.notes}\nSe paga en 3 partes` })
    expect(m.totalCents).toBe(479000)
    const u = await abrirYActualizar(m)
    expect(await ve(u)).toEqual(await ve(m))
    expect([u.totalCents, u.title, u.notes, u.advanceCents, u.validUntil]).toEqual([479000, 'Recámara de Olga', m.notes, m.advanceCents, m.validUntil])
    // Y otra vez: ya no se duplica nada.
    const w = await abrirYActualizar(u)
    expect([await ve(w), w.totalCents, w.notes]).toEqual([await ve(m), 479000, m.notes])
  })
  it('si cambia el mueble, el renglón a mano se queda y el mueble sale con su precio', async () => {
    const q = await saveQuoterQuote(biz, mueble('comoda'), x), [c] = await entrada(q)
    const m = await aMano(q, [c, { name: 'Instalación', unit: 'pieza', quantity: 1, unitPriceCents: 80000 }])
    const otro = mueble('buro'), u = await abrirYActualizar(m, otro)
    expect(u.totalCents).toBe(80000 + calcQuote(cfg, types, otro).priceCents)
    expect((await getQuoteItems(u.id)).map((i) => i.name.split(' · ')[0])).toEqual(['Instalación', templateOf('buro').name])
  })
  it('precio y nombre cambiados a mano en uno de varios productos, IVA puesto a mano y un mueble quitado', async () => {
    const l = await import('./quoter').then((k) => k.lineOf(cfg, types, mueble('buro')))
    const q = await saveQuoterQuote(biz, mueble('comoda'), { ...x, lines: [l] }), [a, b] = await entrada(q)
    const m = await aMano(q, [{ ...a, name: 'Buró de Olga', unitPriceCents: 111100 }, b], { taxRate: 16 })
    const u = await abrirYActualizar(m)
    expect([await ve(u), u.totalCents, u.taxRate]).toEqual([await ve(m), m.totalCents, 16])
    const sin = await aMano(u, [(await entrada(u))[0]], { taxRate: 0, advanceCents: 50000 })
    const v = await abrirYActualizar(sin)
    expect([await ve(v), v.totalCents]).toEqual([await ve(sin), 111100])
  })
  it('la que nadie tocó abre como siempre', async () => {
    const q = await saveQuoterQuote(biz, mueble('comoda'), x), g = abrirGuardada(biz, q, await getQuoteItems(q.id))
    expect(g).toEqual({ lines: [], sinPantalla: false, descuentoCents: 0, mano: false })
    const it = await getQuoteItems(q.id)
    expect(quoteLineNet(it[0])).toBe(q.totalCents)
  })
})

describe('material extra de un servicio guardado', () => {
  const sv = serviceOf('espejo')
  it('al reabrir se sabe cuánto era extra: pasarlo otra vez da el mismo total', async () => {
    const f = formDeServicio({ key: sv.key, values: serviceDefaults(sv) }, biz, 0), con = { ...f, xmat: f.xmat + 300 }
    const puro = { mat: f.xmat, hrs: f.xhrs }
    const q = await saveQuoterQuote(biz, con, { ...x, propio: puro })
    expect(q.quoter!.std).toEqual(puro)
    const e = extrasDe({ xmat: String(q.quoter!.xmat), xhrs: String(q.quoter!.xhrs) }, q.quoter!.std)
    expect(e).toEqual({ mat: 300, hrs: 0 })
    expect(calcQuote(cfg, types, { ...f, xmat: f.xmat + e.mat, xhrs: f.xhrs + e.hrs }).priceCents).toBe(q.totalCents)
    // Las guardadas antes no lo traen: sale de lo que hoy cuesta el puro servicio.
    expect(propioDe(con, cfg)).toEqual(puro)
  })
})

describe('el cliente', () => {
  it('un teléfono escrito en «Cliente» no se pierde', async () => {
    const q = await saveQuoterQuote(biz, mueble('buro'), { ...x, customer: '378 123 4567', sinNombre: true })
    expect(await getContact(q.contactId)).toMatchObject({ name: '378 123 4567', phone: '378 123 4567' })
    const olga = await createContact(biz.id, 'customer', { name: 'Olga', phone: '3331112222' })
    expect((await saveQuoterQuote(biz, mueble('buro'), { ...x, customer: '333 111 2222', sinNombre: true })).contactId).toBe(olga.id)
    const corto = await saveQuoterQuote(biz, mueble('buro'), { ...x, customer: '1234567', sinNombre: true })
    expect((await getContact(corto.contactId))!.name).toBe('1234567')
    expect((await listContacts(biz.id, 'customer')).some((c) => c.name === SIN_NOMBRE)).toBe(false)
  })
  it('ponerle nombre antes de pasarla a obra', async () => {
    const q = await saveQuoterQuote(biz, mueble('buro'), { ...x, customer: '', sinNombre: true })
    await ponerNombre(biz, q.id, 'María López')
    const c = await getContact((await db.quote.get(q.id))!.contactId)
    expect(c!.name).toBe('María López')
    expect((await listContacts(biz.id, 'customer')).map((k) => k.name).sort()).toEqual([SIN_NOMBRE, 'María López'])
    await expect(ponerNombre(biz, q.id, '378 123 4567')).rejects.toThrow('nombre')
  })
  it('una cotización con un mueble de un toque sin mover no se aparta; con algo escrito sí', () => {
    expect([aMedias({ intacta: true }), aMedias({ vacio: true }), aMedias({ clean: true }), aMedias({ customer: 'Olga' })]).toEqual([false, false, false, true])
  })
})

describe('buscar un mueble como se dice', () => {
  it('con medida, en plural y con «para»', async () => {
    for (const t of ['closet de 2.40', 'clóset 2.40', 'cocina de 3 metros', 'closets', 'cocinas', 'libreros', 'mueble para baño', 'burós', 'tocadores']) expect((await mueblesQueCotizar(biz, t)).length, t).toBeGreaterThan(0)
    const [n] = await mueblesQueCotizar(biz, 'closet'), [h] = await mueblesQueCotizar(biz, 'closet de 2.40')
    expect(h.detail).toContain('2.4 m de ancho')
    expect(n.detail).toContain('medidas normales')
    expect(await mueblesQueCotizar(biz, '378 123 4567')).toEqual([])
  })
})
