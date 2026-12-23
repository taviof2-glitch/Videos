// Sexta vuelta: la primera marca no quita piezas de la obra, y una casa guardada se actualiza sin mover lo cobrado.
import { beforeEach, describe, expect, it } from 'vitest'
import { createBusiness, getCurrentBusiness } from './business'
import { nuevo } from './carpentry'
import { db } from './db'
import { abrirCasa, casaDeHoy, casaSubtotal, faltaPrecio, houseText, houseTotal, linePrice, newHouseLine, saveHouseQuote, trabajosTexto } from './house'
import { multiHouse, saveHouseTemplate } from './house2'
import { getQuote, getQuoteItems, updateQuote, type QuoteItemInput } from './quotes'
import { calcQuote, DEFAULT_CONFIG, DEFAULT_FORM, DEFAULT_SIMPLE, DEFAULT_TYPES, DESK_KEY, saveQuoterQuote, SIMPLE_KEY, type QLine, type QuoterConfig, type QuoterForm } from './quoter'
import { defaultOpts, defaultValues, templateOf } from './bases'
import type { Business, HouseLine, Quote, QuoteJob } from './types'
import { cutPlan, newSheets, saveJobPieces, setPieceState, shopData, toggleAssemblyStep } from './workshop'

const DUENO: QuoterConfig = { ...DEFAULT_CONFIG, m2Precio: 700, hoja: 500, fondo: 172.73, sueldo: 20000, gastos: 3000, dias: 24, hDia: 10, corr: 50, jal: 12, bisN: 17, bisS: 32, cubML: 950, rielML: 500, tuboML: 150, margen: 30, m2Min: 200, tcD: 5, tcG: 18 }
const CAROS: QuoterConfig = { ...DUENO, hoja: 640, corr: 70, bisS: 40, sueldo: 26000, m2Precio: 850, km: DUENO.km * 2, closetMl: 7500, cocinaMl: 8000 }
let biz: Business
const costos = async (cfg: QuoterConfig) => { await db.business.update(biz.id, { quoter: { cfg } as Business['quoter'] }); biz = (await getCurrentBusiness())! }
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  await createBusiness({ name: 'Taller' })
  biz = (await getCurrentBusiness())!
  await costos(DUENO)
})

describe('la primera marca de la obra no cambia sus piezas', () => {
  const flat: QuoterForm = { ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, cub: false }
  const obra = async (otro: QuoterForm) => {
    const t = templateOf('ropero')!, f = nuevo({ ...flat, base: { key: 'ropero', values: { ...defaultValues(t), ancho: 1200 }, opts: defaultOpts(DUENO, t) } })
    const form = nuevo(otro), r = calcQuote(DUENO, DEFAULT_TYPES, form)
    const line: QLine = { id: 'l1', name: 'Otro', detail: '', q: 1, u: 'pieza', priceCents: r.priceCents, costCents: r.costCents, materialCents: r.materialCents, hours: r.hours, form }
    const q = await saveQuoterQuote(biz, f, { customer: 'Nora', description: '', delivery: '2 semanas', iva: false, ivaRate: 16, phone: '', lines: [line] })
    await db.quote.update(q.id, { job: { stage: 'cutting', startedAt: q.createdAt } as unknown as QuoteJob })
    return q.id
  }
  const ve = async (id: string) => { const q = (await getQuote(id))!, p = cutPlan(q, biz); return { piezas: shopData(q, biz).pieces, hojas: newSheets(q, biz), cortes: p.sheets.map((s) => s.steps.map((x) => [x.no, x.x, x.y])) } }
  const OTROS: [string, QuoterForm][] = [['clóset sencillo', { ...flat, type: SIMPLE_KEY, simple: DEFAULT_SIMPLE }], ['escritorio', { ...flat, type: DESK_KEY, desk: { largo: 120, fondo: 60, alto: 75, cajones: 2 } }]]
  const cuantas = (d: { piezas: { q: number }[] }) => d.piezas.reduce((s, p) => s + p.q, 0)
  it.each(OTROS)('%s como otro producto: mismas piezas, hojas y acomodo al marcar una pieza o un paso', async (_, f) => {
    for (const marca of ['pieza', 'paso', 'pieza sin despiece a la vista']) {
      const id = await obra(f), antes = await ve(id), q = (await getQuote(id))!, d = shopData(q, biz)
      const sin = shopData({ ...q, quoter: { ...q.quoter!, lines: [] } } as Quote, biz).pieces.reduce((s, p) => s + p.q, 0)
      expect(cuantas(antes)).toBeGreaterThan(sin)
      if (marca === 'paso') await toggleAssemblyStep(id, 0, d)
      else await setPieceState(id, 1, 1, marca === 'pieza' ? d : undefined)
      const uno = await ve(id)
      expect([uno.piezas, uno.hojas]).toEqual([antes.piezas, antes.hojas])
      if (marca !== 'pieza sin despiece a la vista') expect(uno.cortes).toEqual(antes.cortes)
      // La última pieza es del otro producto: también se marca, y al desmarcar todo no se va nada.
      await setPieceState(id, cuantas(antes), 1, shopData((await getQuote(id))!, biz))
      expect((await ve(id)).piezas).toEqual(antes.piezas)
    }
  })
  it('una obra empezada antes sigue con las piezas que tenía, aunque se marque otra', async () => {
    const id = await obra(OTROS[0][1]), todas = cuantas(await ve(id))
    await db.quote.update(id, { job: { stage: 'cutting', startedAt: '2026-01-01', pieceState: { 1: 1 } } as unknown as QuoteJob })
    const antes = await ve(id)
    expect(cuantas(antes)).toBeLessThan(todas)
    await setPieceState(id, 2, 1, shopData((await getQuote(id))!, biz))
    expect(await ve(id)).toEqual(antes)
    await saveJobPieces(id, undefined)
    expect(cuantas(await ve(id))).toBe(todas)
  })
})

describe('casa guardada', () => {
  const l = (type: string, name: string, ancho: number, x: Partial<HouseLine> = {}): HouseLine => ({ ...newHouseLine(type, name), ancho, place: name, ...x })
  const base = { customer: 'Ana', phone: '', iva: false, ivaRate: 16, km: 0 }
  const ve = async (q: Quote) => (await getQuoteItems(q.id)).map((i) => [i.name, i.quantity, i.unitPriceCents, i.discountValue ?? 0])
  const abre = async (id: string) => { const q = (await getQuote(id))!; return { q, ...abrirCasa(q, await getQuoteItems(id)) } }
  const guarda = (id: string, lines: HouseLine[], casas = 1, descPct = 0) => saveHouseQuote(biz, { ...base, lines, casas, descPct, quoteId: id })
  /** Cambia los renglones desde la cotización, como en su pantalla. */
  const aMano = async (q: Quote, f: (its: QuoteItemInput[]) => QuoteItemInput[]) => {
    const its = (await getQuoteItems(q.id)).map((i): QuoteItemInput => ({ name: i.name, unit: i.unit, quantity: i.quantity, unitPriceCents: i.unitPriceCents, ...(i.discountValue && { discount: { type: i.discountType!, value: i.discountValue } }) }))
    return updateQuote(q.id, { title: q.title, contactId: q.contactId, validUntil: q.validUntil, taxRate: 0, advanceCents: 0, notes: q.notes, items: f(its) })
  }
  const vieja = ({ tv: _t, ...x }: HouseLine): HouseLine => x

  it.each([1, 3])('una de antes (%i casas): quitar o mover los muebles bajos no cambia las alacenas', async (casas) => {
    const cocina = [l('cocina_inf', 'Bajos', 3, { place: 'Cocina', corners: 1 }), l('cocina_sup', 'Alacenas', 3, { place: 'Cocina', corners: 1 })]
    const cambios: ((ls: HouseLine[]) => HouseLine[])[] = [(ls) => [{ ...ls[0], on: false }, ls[1]], (ls) => [{ ...ls[0], place: 'Patio' }, ls[1]], (ls) => [ls[0], { ...ls[1], place: 'Patio' }]]
    await costos(DUENO)
    const q = await saveHouseQuote(biz, { ...base, lines: cocina.map(vieja), casas }), n = await saveHouseQuote(biz, { ...base, lines: cocina, casas })
    await costos(CAROS)
    const g = await abre(q.id), cobrado = linePrice(biz, g.lines[1], g.lines).cents
    expect(linePrice(biz, vieja(cocina[1]), cocina).cents).toBeGreaterThan(cobrado)
    for (const f of cambios) { const ls = f(g.lines); expect(linePrice(biz, ls[1], ls).cents).toBe(cobrado) }
    // En las nuevas, la alacena sola sí tiene su propia regla.
    const h = await abre(n.id), sola = cambios[0](h.lines)
    expect(linePrice(biz, sola[1], sola).cents).not.toBe(linePrice(biz, h.lines[1], h.lines).cents)
  })

  it('un renglón de $0 o con 100 % de descuento se puede actualizar; uno nuevo sin precio, no', async () => {
    const q = await saveHouseQuote(biz, { ...base, lines: [l('puerta', 'Puerta', 1), l('closet', 'Closet', 2)] })
    const m = await aMano(q, (its) => [{ ...its[0], discount: { type: 'percent', value: 100 } }, its[1], { name: 'Instalación de regalo', unit: 'Pieza', quantity: 1, unitPriceCents: 0 }])
    const antes = await ve(m)
    await costos(CAROS)
    for (let i = 0; i < 2; i++) {
      const g = await abre(q.id)
      expect(g.lines.some((x) => faltaPrecio(biz, x, g.lines))).toBe(false)
      const r = await guarda(q.id, g.lines)
      expect(await ve(r)).toEqual(antes)
      expect((await getQuote(q.id))!.totalCents).toBe(m.totalCents)
    }
    const g = await abre(q.id)
    await expect(guarda(q.id, [...g.lines, l('otro', 'Mueble de baño', 1)])).rejects.toThrow('no tiene precio')
    await expect(guarda(q.id, g.lines.map((x) => (x.name === 'Instalación de regalo' ? { ...x, qty: 2 } : x)))).rejects.toThrow('no tiene precio')
  })

  it.each([[1, 0], [3, 0], [3, 5], [5, 7], [4, 7.5]])('%i casas con %d %% menos: lo de pantalla es lo que se guarda, y con los mismos costos hoy sale igual', async (casas, desc) => {
    const lines = [l('puerta', 'Puerta', 0.9, { qty: 3 }), l('puerta', 'Baño', 0.8, { qty: 7 }), l('cocina_inf', 'Bajos', 3), l('cocina_sup', 'Alacenas', 2.35, { qty: 3 }), l('closet', 'Closet', 2.4, { qty: 3 }), l('otro', 'Tocador', 1, { qty: 3, manualCents: 123457 })]
    const q = await saveHouseQuote(biz, { ...base, lines, casas, descPct: desc })
    expect(casaSubtotal(biz, lines, casas, desc)).toBe(q.totalCents)
    expect(multiHouse(biz, lines, casas, desc)).toMatchObject({ totalCents: q.totalCents, aparteCents: 0, oneCents: houseTotal(biz, lines) })
    const g = await abre(q.id)
    expect(casaSubtotal(biz, g.lines, casas, desc)).toBe(q.totalCents)
    expect(casaSubtotal(biz, casaDeHoy(g.lines), casas, desc)).toBe(q.totalCents)
    // «Usar el de hoy» y volver a abrir: ya no hay diferencia.
    await costos(CAROS)
    const r = await guarda(q.id, casaDeHoy((await abre(q.id)).lines), casas, desc), h = await abre(q.id)
    expect(r.totalCents).toBeGreaterThan(q.totalCents)
    expect(casaSubtotal(biz, casaDeHoy(h.lines), casas, desc)).toBe(r.totalCents)
  })

  it.each([0, 5])('varias casas (%i %% menos) con algo agregado o contado a mano: se cuenta entero y una sola vez', async (desc) => {
    const q = await saveHouseQuote(biz, { ...base, lines: [l('puerta', 'Puerta', 0.9), l('closet', 'Closet', 2.4)], casas: 3, descPct: desc })
    const m = await aMano(q, (its) => [{ ...its[0], quantity: 4 }, its[1], { name: 'Espejo', unit: 'Pieza', quantity: 2, unitPriceCents: 45050 }]), antes = await ve(m)
    await costos(CAROS)
    for (let i = 0; i < 2; i++) {
      const g = await abre(q.id)
      expect(g.lines.map((x) => [x.qty, !!x.suelto])).toEqual([[4, true], [1, false], [2, true]])
      expect(g.lines[2].manualCents).toBe(45050)
      expect(casaSubtotal(biz, g.lines, 3, desc)).toBe(m.totalCents)
      expect(multiHouse(biz, g.lines, 3, desc).totalCents).toBe(m.totalCents)
      expect(await ve(await guarda(q.id, g.lines, 3, desc))).toEqual(antes)
    }
    // Otra casa más: solo crece lo que va por casa.
    const r = await ve(await guarda(q.id, (await abre(q.id)).lines, 4, desc))
    expect(r.map((x) => x[1])).toEqual([4, 4, 2])
    expect([r[0], r[2]]).toEqual([antes[0], antes[2]])
    expect(r[1][2]).toBe(antes[1][2])
    await saveHouseTemplate(biz.id, 'Mía', (await abre(q.id)).lines)
    expect((await getCurrentBusiness())!.houseTemplates![0].lines.some((x) => 'suelto' in x)).toBe(false)
  })

  it.each([[3, 0], [3, 5], [1, 0]])('lo agregado a mano no se multiplica: empieza en %i casas (%i %% menos), pasa a una y vuelve a 3', async (casas, desc) => {
    const q = await saveHouseQuote(biz, { ...base, lines: [l('puerta', 'Puerta', 0.9), l('closet', 'Closet', 2.4)], casas, descPct: desc })
    const m = await aMano(q, (its) => [...its, { name: 'Espejo', unit: 'Pieza', quantity: 2, unitPriceCents: 45050 }])
    for (const n of [1, 3, 1, 4, 3, casas]) {
      const g = await abre(q.id), pantalla = casaSubtotal(biz, g.lines, n, n > 1 ? desc : 0), r = await guarda(q.id, g.lines, n, n > 1 ? desc : 0)
      expect((await ve(r)).map((x) => x[1])).toEqual([n, n, 2])
      expect((await ve(r))[2]).toEqual(['Espejo', 2, 45050, 0])
      expect(r.totalCents).toBe(pantalla)
      if (n === casas) expect(r.totalCents).toBe(m.totalCents)
    }
    // Uno que se agrega en la lista de la casa sí va en cada una.
    const g = await abre(q.id), r = await guarda(q.id, [...g.lines, l('otro', 'Tocador', 1, { manualCents: 100000 })], 3, desc)
    expect((await ve(r)).map((x) => x[1])).toEqual([3, 3, 2, 3])
  })

  it('la lista, el título y la cuenta de trabajos dicen cuántas casas son y qué va una sola vez', async () => {
    const pesos = (c: number) => `$${c / 100}`, puerta = l('puerta', 'Puerta', 0.9), closet = l('closet', 'Closet', 2.4)
    const q = await saveHouseQuote(biz, { ...base, lines: [puerta, closet], casas: 3, descPct: 5 })
    expect(q.title).toBe('3 casas iguales (2 trabajos cada una)')
    const m = await aMano(q, (its) => [...its, { name: 'Espejo', unit: 'Pieza', quantity: 2, unitPriceCents: 45050 }])
    const g = await abre(q.id), t = houseText(biz, 'Ana', g.lines, pesos, 3, 5).split('\n'), una = houseTotal(biz, [puerta, closet])
    expect(t[0]).toBe('*3 casas iguales de Ana*')
    expect(t.slice(4)).toEqual([`Cada casa: ${pesos(una)}`, `3 casas con 5 % menos: ${pesos(m.totalCents - 90100)}`, 'Una sola vez, entre las 3 casas:', '• 2 × Espejo: $901', `Total: ${pesos(m.totalCents)} (sin IVA)`])
    expect(trabajosTexto(g.lines, 3)).toBe('2 trabajos × 3 casas y 1 aparte')
    expect((await guarda(q.id, g.lines, 3, 5)).title).toBe('3 casas iguales (2 trabajos cada una y 1 aparte)')
    // Una sola casa: como siempre.
    expect((await guarda(q.id, g.lines)).title).toBe('Casa completa (3 trabajos)')
    expect(trabajosTexto(g.lines)).toBe('3 trabajos')
    expect(houseText(biz, '', [puerta, closet], pesos).split('\n').filter((x) => !x.startsWith('•'))).toEqual(['*Casa*', `Total: ${pesos(una)} (sin IVA)`])
    // Con traslado: su renglón y el mismo total que la pantalla.
    expect(houseText(biz, '', [puerta, closet], pesos, 1, 0, 70000).split('\n').slice(-2)).toEqual(['Traslado: $700', `Total: ${pesos(una + 70000)} (sin IVA)`])
  })

  it('el nombre puesto a mano se queda al cambiar las casas, el descuento o el precio; si se corrige la medida, manda la nueva', async () => {
    const q = await saveHouseQuote(biz, { ...base, lines: [l('puerta', 'Puerta', 1), l('closet', 'Closet', 2.4)], casas: 3, descPct: 5 })
    await aMano(q, (its) => [{ ...its[0], name: 'Puerta de cedro' }, its[1]])
    const precio = (await ve(q))[0][2]
    expect((await ve(await guarda(q.id, (await abre(q.id)).lines, 4, 5)))[0]).toEqual(['Puerta de cedro', 4, precio, 5])
    expect((await ve(await guarda(q.id, (await abre(q.id)).lines, 4, 10)))[0]).toEqual(['Puerta de cedro', 4, precio, 10])
    await costos(CAROS)
    const hoy = (await ve(await guarda(q.id, casaDeHoy((await abre(q.id)).lines), 4, 10)))[0]
    expect(hoy[0]).toBe('Puerta de cedro')
    expect(hoy[2]).toBeGreaterThan(precio as number)
    const g = await abre(q.id)
    expect((await ve(await guarda(q.id, [{ ...g.lines[0], ancho: 1.1 }, g.lines[1]], 4, 10)))[0][0]).toContain('1.1 × 2.1 m')
  })
})
