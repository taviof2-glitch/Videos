// Cotizador, segunda pasada de la revisión: datos que faltan, entrega, artículo del anuncio y precios en el negocio.
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_ANUNCIO, anuncioSummary } from './anuncio'
import { createBusiness, getCurrentBusiness } from './business'
import { DEFAULT_SPECS } from './cutlist'
import { db } from './db'
import { getQuote as readQuote, getQuoteItems, listQuotes } from './quotes'
import { quoteHours } from './capacity'
import { startJob } from './jobs'
import { checkQuote } from './quoteCheck'
import { ANUNCIO_KEY, DEFAULT_CONFIG, DEFAULT_FORM, DEFAULT_TABLAS, DEFAULT_TYPES, DESK_KEY, PICNIC_KEY, TABLAS_KEY, TAPIZ_KEY, TARIMA_KEY, calcQuote, entregaDe, lineOf, pricesOnly, pricesTouched, quoteMessage, quoterSettings, refreshQuoteDelivery, saveOffDays, saveQuoterExtras, saveQuoterQuote, saveQuoterSettings, type QuoterForm } from './quoter'
import { DEFAULT_PICNIC } from './picnic'
import { DEFAULT_TAPIZ, tapizOf } from './tapiz'
import { DEFAULT_TARIMA } from './tarima'
import { loadQuoterDraft, pick, saveQuoterDraft } from '../ui/quoterDraft'
import type { Business } from './types'

let biz: Business
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  biz = await createBusiness({ name: 'House Lite' })
})
const base = { q: 1, km: 0, suave: true, pint: false, cub: false, xmat: 0, xhrs: 0 }
const x = { customer: 'Olga', description: '', delivery: 'del 4 al 6 de enero', iva: false, ivaRate: 16, phone: '' }
const calc = (f: QuoterForm) => calcQuote(DEFAULT_CONFIG, DEFAULT_TYPES, f)
const anuncio = (texto: string, extra = {}): QuoterForm => ({ ...base, type: ANUNCIO_KEY, anuncio: { ...DEFAULT_ANUNCIO, texto, ...extra } })

describe('no se cotiza con datos que faltan', () => {
  it('dice qué falta en lugar de dar un precio de puro flete', () => {
    expect(calc(DEFAULT_FORM).error).toBeUndefined()
    expect(calc(anuncio('')).error).toBe('Escribe el texto del anuncio o marca que lleva logo.')
    expect(calc(anuncio('CAFE LUNA')).error).toBeUndefined()
    expect(calc({ ...DEFAULT_FORM, q: 0 }).error).toBe('Pon la cantidad.')
    expect(calc({ ...base, type: 'cocina_inf', cub: true, med: { ...DEFAULT_SPECS.bajo, largo: 0 } }).error).toBe('Falta una medida: pon el largo.')
    expect(calc({ ...base, type: DESK_KEY, desk: { largo: 120, fondo: 0, alto: 75, cajones: 1 } }).error).toBe('Falta una medida: pon el fondo.')
    expect(calc({ ...base, type: 'otro' }).error).toBe('Pon el material y las horas del trabajo.')
    expect(calc({ ...base, type: 'otro', xmat: 500 }).error).toBeUndefined()
    expect(calc({ ...base, type: TABLAS_KEY, tablas: { tablas: [{ n: 'Tabla', largo: 0, ancho: 30, q: 1, e: '----' }] } }).error).toBe('Pon el largo, el ancho y cuántas tablas son.')
    expect(calc({ ...base, type: TAPIZ_KEY, tapiz: { ...DEFAULT_TAPIZ, ancho: 5 } }).error).toMatch(/ancho/)
    expect(calc({ ...base, type: PICNIC_KEY, picnic: { ...DEFAULT_PICNIC, personas: 40 } }).error).toMatch(/personas/)
  })
  it('un número exagerado solo se avisa', () => {
    const r = calc({ ...base, type: 'cocina_inf', cub: true, med: { ...DEFAULT_SPECS.bajo, largo: 2000 } })
    expect(r.error).toBeUndefined()
    expect(r.warn).toBe('Revisa el largo: 2000 cm son 20 m.')
    expect(calc({ ...DEFAULT_FORM, q: 1500 }).warn).toMatch(/son 1500 metros/)
    expect(calc(DEFAULT_FORM).warn).toBeUndefined()
  })
  it('guardar rechaza el anuncio sin texto y nada se crea', async () => {
    await expect(saveQuoterQuote(biz, anuncio(''), x)).rejects.toThrow('Escribe el texto del anuncio')
    expect(await listQuotes(biz.id)).toHaveLength(0)
  })
})

describe('lo que dice la cotización', () => {
  it('el artículo del anuncio lleva su texto y sus medidas, igual que el mensaje', async () => {
    const q = await saveQuoterQuote(biz, anuncio('CAFE LUNA'), x)
    const [item] = await getQuoteItems(q.id)
    expect(item.name).toContain('«CAFE LUNA»')
    expect(item.name).toContain('120 × 80 cm')
    expect(item.name).toContain('instalado')
  })
  it('un anuncio de puro logo no habla de letras', () => {
    const s = anuncioSummary({ ...DEFAULT_ANUNCIO, texto: '', logo: true })
    expect(s).not.toContain('letras de')
    expect(s).toContain('con logo')
    expect(anuncioSummary({ ...DEFAULT_ANUNCIO, texto: 'HOLA' })).toContain('letras de')
  })
  it('solo dice «instalación» cuando el trabajo va instalado', async () => {
    const tablas: QuoterForm = { ...base, type: TABLAS_KEY, tablas: DEFAULT_TABLAS }
    expect(entregaDe(DEFAULT_TYPES, DEFAULT_FORM)).toBe('instalado')
    expect(entregaDe(DEFAULT_TYPES, tablas)).toBe('entregado')
    expect(entregaDe(DEFAULT_TYPES, { ...base, type: 'rest' })).toBe('entregado')
    expect(entregaDe(DEFAULT_TYPES, anuncio('A'))).toBe('instalado')
    expect(entregaDe(DEFAULT_TYPES, anuncio('A', { instalar: false }))).toBe('entregado')
    // Con varios productos, basta que uno vaya instalado.
    const line = { name: 'Cocina', detail: '', q: 3, u: 'metros lineales', priceCents: 100, costCents: 0, hours: 1, form: DEFAULT_FORM }
    expect(entregaDe(DEFAULT_TYPES, tablas, { lines: [line] })).toBe('instalado')
    const msg = (f: QuoterForm) => quoteMessage(biz, DEFAULT_CONFIG, DEFAULT_TYPES, f, calc(f), x)
    expect(msg(tablas)).toContain('Incluye material y fabricación.')
    expect(msg(tablas)).toContain('el resto al entregar.')
    expect(msg(tablas)).not.toContain('instal')
    expect(msg(DEFAULT_FORM)).toContain('Incluye material, fabricación e instalación.')
    expect(msg(DEFAULT_FORM)).toContain('el resto al instalar.')
    // La cotización guardada lo dice igual, así la revisión no avisa «No dice si incluye la instalación».
    const q = await saveQuoterQuote(biz, DEFAULT_FORM, x)
    expect(q.notes).toBe('Entrega aprox.: del 4 al 6 de enero\nIncluye material, fabricación e instalación.')
    const w = checkQuote({ quote: q, items: await getQuoteItems(q.id), business: biz, all: [q], today: '2026-12-22', hasPhone: true, fmt: String })
    expect(w.map((i) => i.text).join(' ')).not.toContain('instalación')
    expect((await saveQuoterQuote(biz, tablas, { ...x, customer: 'Ana' })).notes).toContain('Incluye material y fabricación.')
  })
})

describe('la entrega que se puso sola', () => {
  const win = { from: '2027-01-04', to: '2027-01-06' }
  it('se guarda con su rango solo si salió de la carga del taller', async () => {
    const auto = await saveQuoterQuote(biz, DEFAULT_FORM, { ...x, deliveryWin: win })
    expect(auto.quoter).toMatchObject({ delivery: 'del 4 al 6 de enero', deliveryFrom: '2027-01-04', deliveryTo: '2027-01-06', deliveryAuto: true })
    const mano = await saveQuoterQuote(biz, DEFAULT_FORM, { ...x, customer: 'Ana', delivery: 'el 15 de febrero, ya quedamos' })
    expect(mano.quoter?.deliveryAuto).toBeUndefined()
    expect(mano.quoter?.deliveryTo).toBeUndefined()
  })
  it('la obra nace con fecha de entrega: la de hoy o la prometida si es más tarde', async () => {
    const a = await saveQuoterQuote(biz, DEFAULT_FORM, x)
    await startJob(a.id)
    const dateA = (await readQuote(a.id))!.job!.deliveryDate
    expect(dateA).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const b = await saveQuoterQuote(biz, DEFAULT_FORM, { ...x, customer: 'Ana', deliveryWin: { from: '2099-01-04', to: '2099-01-06' } })
    await startJob(b.id)
    expect((await readQuote(b.id))!.job!.deliveryDate).toBe('2099-01-06')
    // La fecha escrita al pasarla a obra manda.
    const c = await saveQuoterQuote(biz, DEFAULT_FORM, { ...x, customer: 'Luz' })
    await startJob(c.id, { deliveryDate: '2027-03-01' })
    expect((await readQuote(c.id))!.job!.deliveryDate).toBe('2027-03-01')
  })
  it('cuenta las horas de todos los productos de la cotización, no solo del último', async () => {
    const { cfg, types } = quoterSettings(biz)
    const otra = lineOf(cfg, types, { ...DEFAULT_FORM, q: 4 })
    const una = await saveQuoterQuote(biz, DEFAULT_FORM, x)
    const dos = await saveQuoterQuote(biz, DEFAULT_FORM, { ...x, lines: [otra] })
    expect(quoteHours(biz, dos)).toBeCloseTo(quoteHours(biz, una) + otra.hours, 5)
    const solo = await saveQuoterQuote(biz, DEFAULT_FORM, { ...x, lines: [otra], soloLineas: true })
    expect(quoteHours(biz, solo)).toBeCloseTo(otra.hours, 5)
  })
  it('la revisión avisa cuando ya no sale y «Actualizar» la pone al día', async () => {
    const q = await saveQuoterQuote(biz, DEFAULT_FORM, { ...x, deliveryWin: win })
    const check = async (deliveryNow?: { from: string; to: string; text: string }) => { const cur = (await readQuote(q.id))!; return checkQuote({ quote: cur, items: await getQuoteItems(q.id), business: biz, all: [cur], today: '2026-12-22', hasPhone: true, fmt: String, deliveryNow }) }
    // Todavía sale dentro de lo prometido: no avisa.
    expect((await check({ from: '2027-01-05', to: '2027-01-08', text: 'del 5 al 8 de enero de 2027' })).some((w) => w.fix)).toBe(false)
    const now = { from: '2027-01-11', to: '2027-01-14', text: 'del 11 al 14 de enero de 2027' }
    const warn = (await check(now)).find((w) => w.fix === 'entrega')
    expect(warn?.text).toBe('La entrega que dice (del 4 al 6 de enero) ya no sale con tu carga de hoy: sería del 11 al 14 de enero de 2027.')
    await refreshQuoteDelivery(q.id, now)
    const after = (await readQuote(q.id))!
    expect(after.quoter).toMatchObject({ delivery: now.text, deliveryFrom: now.from, deliveryTo: now.to, deliveryAuto: true })
    expect(after.notes).toBe('Entrega aprox.: del 11 al 14 de enero de 2027\nIncluye material, fabricación e instalación.')
    expect((await check(now)).some((w) => w.fix)).toBe(false)
  })
})

describe('precios de picnic, tapizados, tarima y anuncios en el negocio', () => {
  it('se guardan solo los precios, se suman a los que hay y sobreviven a guardar Mis costos', async () => {
    expect(pricesOnly({ tapiz: { ...DEFAULT_TAPIZ, telaM: 250 } }).tapiz).not.toHaveProperty('ancho')
    // Cambiar una medida de una cotización con precios viejos no guarda esos precios; tocar uno guarda solo ese.
    const vieja = { ...DEFAULT_TAPIZ, telaM: 120 }
    expect(pricesTouched('tapiz', vieja, { ...vieja, ancho: 70 })).toEqual({})
    expect(pricesTouched('tapiz', vieja, { ...vieja, espuma: 44 })).toEqual({ tapiz: { espuma: 44 } })
    await saveQuoterExtras(biz.id, { tapiz: { ...DEFAULT_TAPIZ, telaM: 250, ancho: 999 } })
    await saveQuoterExtras(biz.id, { anuncio: { ...DEFAULT_ANUNCIO, texto: 'HOLA', ledML: 95 }, picnic: { ...DEFAULT_PICNIC, personas: 10, precioPt: 41 } })
    await saveOffDays(biz.id, ['12-24', 'no es fecha', '2027-02-30', '2027-01-02', '12-24'])
    let cur = (await getCurrentBusiness())!
    expect(cur.quoter?.extras?.tapiz).toMatchObject({ telaM: 250 })
    expect(cur.quoter?.extras?.tapiz).not.toHaveProperty('ancho')
    expect(cur.quoter?.extras?.anuncio).toMatchObject({ ledML: 95 })
    expect(cur.quoter?.extras?.anuncio).not.toHaveProperty('texto')
    expect(cur.quoter?.extras?.picnic).toMatchObject({ precioPt: 41 })
    expect(cur.quoter?.extras?.picnic).not.toHaveProperty('personas')
    expect(cur.quoter?.diasNo).toEqual(['12-24', '2027-01-02'])
    const { cfg, types, mats } = quoterSettings(cur)
    await saveQuoterSettings(biz.id, { ...cfg, hoja: 1234 }, types, mats)
    cur = (await getCurrentBusiness())!
    expect(cur.quoter?.cfg?.hoja).toBe(1234)
    expect(cur.quoter?.extras?.tapiz).toMatchObject({ telaM: 250 })
    expect(cur.quoter?.diasNo).toEqual(['12-24', '2027-01-02'])
  })
})

describe('el borrador del Cotizador guarda el mueble elegido', () => {
  it('tapizado, tarima y picnic vuelven igual después de recargar', () => {
    const forms: [string, QuoterForm][] = [
      ['tapiz', { ...base, type: TAPIZ_KEY, tapiz: tapizOf('loveseat') }],
      ['tarima', { ...base, type: TARIMA_KEY, tarima: { ...DEFAULT_TARIMA, kind: 'jardinera', ancho: 100, alto: 60, fondo: 40 } }],
      ['picnic', { ...base, type: PICNIC_KEY, picnic: { ...DEFAULT_PICNIC, personas: 10, tablaCubierta: 6 } }],
    ]
    const mem = new Map<string, string>()
    globalThis.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) } as Storage
    saveQuoterDraft('b1', Object.fromEntries(forms.map(([k, f]) => [k, f[k as 'tapiz']])))
    const d = loadQuoterDraft('b1')
    const fresh = { tapiz: DEFAULT_TAPIZ, tarima: DEFAULT_TARIMA, picnic: DEFAULT_PICNIC }
    for (const [k, f] of forms) {
      const back = { ...f, [k]: { ...fresh[k as keyof typeof fresh], ...pick<object>(d, k, {}) } } as QuoterForm
      expect(calc(back).priceCents, k).toBe(calc(f).priceCents)
      expect(calc(back).priceCents, k).not.toBe(calc({ ...f, [k]: fresh[k as keyof typeof fresh] } as QuoterForm).priceCents)
    }
  })
})

describe('anticipo contra material', () => {
  it('la revisión avisa si el anticipo no cubre el material y calla si lo cubre', async () => {
    const q = await saveQuoterQuote(biz, DEFAULT_FORM, x)
    const { cfg, types, mats, over } = quoterSettings(biz)
    const material = calcQuote(cfg, types, DEFAULT_FORM, mats, over).materialCents
    const warns = async (advanceCents: number) => checkQuote({ quote: { ...q, advanceCents }, items: await getQuoteItems(q.id), business: biz, all: [q], today: '2026-12-22', hasPhone: true, fmt: String }).filter((w) => w.text.includes('no alcanza para el material'))
    expect((await warns(material - 1))[0]?.text).toContain(`El anticipo (${material - 1}) no alcanza para el material (${material})`)
    expect(await warns(material)).toEqual([])
  })
})
