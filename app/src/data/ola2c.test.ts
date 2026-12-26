// Tercera vuelta de Cotizaciones: los demás muebles del proyecto cambiados a mano, la alacena suelta por los tres caminos,
// el clóset sin decir puertas, el ancho que promete el buscador y los «muebles de siempre».
import { beforeEach, describe, expect, it } from 'vitest'
import { nuevo } from './carpentry'
import { calcBase, defaultOpts, defaultValues, templateOf } from './bases'
import { createBusiness, getCurrentBusiness } from './business'
import { DEFAULT_SPECS } from './cutlist'
import { db } from './db'
import { resolverFicha, type FichaDato } from './ficha'
import { packageLines, PACKAGES } from './packages'
import { getQuoteItems, updateQuote, type QuoteItemInput } from './quotes'
import { abrirGuardada, calcQuote, DEFAULT_CONFIG, DEFAULT_FORM, DEFAULT_TYPES as types, quoterSettings, savedPrice, saveQuoterQuote, type QuoterConfig, type QuoterForm, type SaveExtras } from './quoter'
import { mueblesQueCotizar } from './search'
import type { Business, Quote } from './types'
import { ponerPlantilla } from '../ui/quoterDraft'

const DUENO: QuoterConfig = { ...DEFAULT_CONFIG, m2Precio: 700, hoja: 500, fondo: 172.73, sueldo: 20000, gastos: 3000, dias: 24, hDia: 10, corr: 50, jal: 12, bisN: 17, bisS: 32, cubML: 950, rielML: 500, tuboML: 150, margen: 30, m2Min: 200, tcD: 5, tcG: 18 }
let biz: Business
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  const b = await createBusiness({ name: 'Taller' })
  await db.business.update(b.id, { quoter: { cfg: DUENO } as Business['quoter'] })
  biz = (await getCurrentBusiness())!
})
const flat: QuoterForm = { ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, cub: false }
const pesos = (cfg: QuoterConfig, f: QuoterForm) => calcQuote(cfg, types, f).priceCents / 100

describe('los demás muebles del proyecto cambiados a mano', () => {
  const x: SaveExtras = { customer: 'Nora', description: '', delivery: '2 semanas', iva: false, ivaRate: 16, phone: '' }
  const proyecto = () => saveQuoterQuote(biz, nuevo({ ...flat, type: 'cocina_inf', cub: true, med: DEFAULT_SPECS.bajo }), { ...x, cutPrefs: { grosor: 15, girar: true, more: [{ ...DEFAULT_SPECS.alacena, tv: 3 }, { ...DEFAULT_SPECS.alacena, largo: 60, tv: 3 }] } })
  const entrada = async (q: Quote): Promise<QuoteItemInput[]> => (await getQuoteItems(q.id)).map((i) => ({ name: i.name, unit: i.unit, quantity: i.quantity, unitPriceCents: i.unitPriceCents }))
  const aMano = (q: Quote, items: QuoteItemInput[]) => updateQuote(q.id, { title: q.title, contactId: q.contactId, validUntil: q.validUntil, taxRate: q.taxRate, advanceCents: Math.min(q.advanceCents ?? 0, items.reduce((a, i) => a + i.unitPriceCents * i.quantity, 0)), notes: q.notes, items })
  const ve = async (q: Quote) => (await getQuoteItems(q.id)).map((i) => `${i.name} ${i.unitPriceCents}`).sort()
  /** Abrirla en el Cotizador y «Actualizar» sin tocar nada, igual que la pantalla. */
  const otraVez = async (q: Quote) => {
    const g = abrirGuardada(biz, q, await getQuoteItems(q.id)), s = q.quoter!, was = g.sinPantalla ? undefined : savedPrice(biz, q, g.lines, g.more)
    return saveQuoterQuote(biz, s as QuoterForm, { ...x, quoteId: q.id, lines: g.lines, soloLineas: g.sinPantalla, sumMore: s.sumMore, ...(s.cut && { cutPrefs: { grosor: s.cut.spec.grosor, girar: s.cut.girar, more: g.more } }), heldCents: was?.mainCents })
  }
  const casos: [string, (i: QuoteItemInput[]) => QuoteItemInput[]][] = [
    ['sin tocar', (i) => i],
    ['quitar uno', (i) => [i[0], i[2]]],
    ['quitar los dos', (i) => [i[0]]],
    ['otro precio', (i) => [i[0], { ...i[1], unitPriceCents: 99900 }, i[2]]],
    ['otro nombre', (i) => [i[0], i[1], { ...i[2], name: 'Alacena del refri' }]],
    ['quitar el principal', (i) => [i[1], i[2]]],
    ['otro precio al principal y uno menos', (i) => [{ ...i[0], unitPriceCents: 500000 }, i[2]]],
  ]
  it.each(casos)('%s: abrir y actualizar deja los mismos renglones', async (_, cambio) => {
    const q = await proyecto(), items = await entrada(q)
    expect(items).toHaveLength(3)
    const m = await aMano(q, cambio(items)), antes = await ve(m)
    const una = await otraVez(m)
    expect(await ve(una)).toEqual(antes)
    expect(una.totalCents).toBe(m.totalCents)
    const dos = await otraVez(una)
    expect(await ve(dos)).toEqual(antes)
  })
})

describe.each([['dueño', DUENO], ['fábrica', DEFAULT_CONFIG]] as [string, QuoterConfig][])('alacena suelta (%s)', (_, cfg) => {
  const despiece = (cm: number) => { const t = templateOf('alacena'), f = nuevo({ ...flat, base: { key: 'alacena', values: { ...defaultValues(t), ancho: cm * 10 }, opts: defaultOpts(cfg, t) } }), r = calcBase(f.base!, cfg); return pesos(cfg, { ...f, xmat: r.material, xhrs: r.hours }) }
  const medidas = (cm: number) => pesos(cfg, nuevo({ ...flat, type: 'cocina_sup', med: { ...DEFAULT_SPECS.alacena, largo: cm } }))
  const metro = (cm: number) => pesos(cfg, nuevo({ ...flat, type: 'cocina_sup', q: cm / 100 }))
  it('de 40 a 300 cm vale lo mismo por los tres caminos y no brinca', () => {
    let antes = 0
    for (let cm = 40; cm <= 300; cm++) {
      const p = despiece(cm)
      expect([medidas(cm), metro(cm)], `${cm} cm`).toEqual([p, p])
      if (antes) { expect(p, `${cm} cm`).toBeGreaterThanOrEqual(antes); expect(p - antes, `${cm} cm`).toBeLessThanOrEqual(250) }
      antes = p
    }
  }, 60_000)
  it('la cocina completa de paquete sigue a su precio por metro', () => {
    const p = PACKAGES.find((k) => k.key === 'cocina')!, l = packageLines(cfg, types, p, [], {})
    expect(l.reduce((a, i) => a + pesos(cfg, { ...i.form, km: 0 }), 0)).toBe(20250)
  })
  it('lo que ya se cobra por metro no trae el precio de lista de antes', () => {
    for (const type of ['cocina_inf', 'cocina_sup', 'closet']) for (const med of [undefined, type === 'closet' ? DEFAULT_SPECS.closet : type === 'cocina_inf' ? DEFAULT_SPECS.bajo : DEFAULT_SPECS.alacena]) expect(calcQuote(cfg, types, nuevo({ ...flat, type, ...(med && { med }) })).list, type).toBeUndefined()
  })
})

describe('clóset sin decir nada de puertas', () => {
  const dato = (campo: string, valor: number, unidad: FichaDato['unidad'] = 'pieza'): FichaDato => ({ campo, valor, unidad, dicho: '', origen: 'dicho' })
  const pide = (datos: FichaDato[], detalles: string[] = [], clave = 'cot_closet') => {
    const r = resolverFicha({ accion: 'nuevo', muebles: [{ clave, cantidad: 1, datos, color: '', material: '', detalles }], cambios: [], falta: [], cliente: { km: 0 } }, biz, [])
    const it = r.items[0], form = it.kind === 'form' ? it.form : undefined!
    return { r, med: form.med!, form, precio: calcQuote(DUENO, types, { ...form, km: 0 }).priceCents / 100 }
  }
  const ancho = dato('ancho', 2.4, 'm')
  it('2.40 entra completo: 5 puertas (la de la cajonera de 50 y 4 grandes), 4 cajones y $15,000, lo dice y ofrece «Sin puertas»', () => {
    for (const clave of ['cot_closet', 'closet']) {
      const { r, med, precio } = pide([ancho], [], clave)
      expect([med.puertas, precio], clave).toEqual([5, 15000])
      expect(r.entendi).toMatch(/5 puertas/)
      expect(r.entendi).toMatch(/4 cajones/)
      const b = r.preguntas.flatMap((p) => p.botones).filter((k) => k.texto === 'Sin puertas')
      expect(b).toHaveLength(1)
      expect(b[0].cambios[0]).toMatchObject({ campo: 'puertas', op: 'poner', valor: 0 })
    }
  })
  it('«abierto», «sin puertas» o un número se respetan', () => {
    expect(pide([ancho], ['abierto']).med.puertas).toBe(0)
    expect(pide([ancho], ['sin puertas']).med.puertas).toBe(0)
    expect(pide([ancho, dato('puertas', 0)]).med.puertas).toBe(0)
    expect(pide([ancho, dato('puertas', 2)]).med.puertas).toBe(2)
    expect(pide([ancho, dato('puertas', 0)]).r.preguntas.flatMap((p) => p.botones).some((b) => b.texto === 'Sin puertas')).toBe(false)
    expect(pide([ancho, dato('cajones', 0)]).med.cajones).toBe(0)
  })
  it('el ropero y el corredizo de 2.40 también entran completos', () => {
    expect(pide([ancho], [], 'ropero').precio).toBe(16800)
    expect(pide([ancho], ['sin puertas'], 'ropero').form.base!.values.puertas).toBe(0)
    expect(pide([ancho], [], 'closet_corredizo').precio).toBe(16800)
  })
  it('en cualquier ancho da lo del clóset completo por metro', () => {
    for (const m of [1.2, 1.8, 2, 2.4, 3, 3.6]) expect(Math.abs(pide([dato('ancho', m, 'm')]).precio - Math.ceil(m * 125) * 50), `${m} m`).toBeLessThanOrEqual(700)
  })
  it('el buscador también, y entiende «sin puertas»', async () => {
    const f = async (t: string) => { const [h] = await mueblesQueCotizar(biz, t), it = h.entrada!.items[0]; return { h, form: it.kind === 'form' ? it.form : undefined! } }
    const c = await f('closet de 2.40')
    expect([c.form.med!.puertas, c.h.entrada!.entendi]).toEqual([5, expect.stringMatching(/5 puertas/)])
    for (const t of ['closet de 2.40 sin puertas', 'closet abierto de 2.40']) expect((await f(t)).form.med!.puertas, t).toBe(0)
    expect((await f('closet de 2.40 con 3 puertas')).form.med!.puertas).toBe(3)
  })
})

it('el buscador solo dice «de X m de ancho» si el mueble quedó de ese ancho', async () => {
  for (const [t, m] of [['cocina de 3 metros', 3], ['alacena de 1.20', 1.2], ['closet de 2.40', 2.4], ['buro de 3 metros', 3], ['comoda de 1.50', 1.5], ['librero 1.80', 1.8]] as [string, number][]) {
    const hits = await mueblesQueCotizar(biz, t)
    expect(hits.length, t).toBeGreaterThan(0)
    for (const h of hits) {
      const it = h.entrada!.items[0], f = it.kind === 'form' ? it.form : undefined
      const v = f?.base?.kitchen ? f.base.kitchen.paredes.A / 1000 : f?.base ? (f.base.values.ancho ?? f.base.values.largo ?? f.base.values.cama) / 1000 : f?.med ? f.med.largo / 100 : f?.desk ? f.desk.largo / 100 : f?.q
      if (/de ancho/.test(h.detail + h.entrada!.entendi)) expect(v, `${t} → ${h.title}`).toBeCloseTo(m)
    }
  }
  expect((await mueblesQueCotizar(biz, 'cocina de 3 metros'))[0].title).toContain('Cocina completa')
})

describe('«mueble de siempre» sobre lo que hay', () => {
  const linea = (id: string) => ({ id, name: id, priceCents: 1 }) as never
  it('con productos en la lista, lo de pantalla pasa a la lista aunque no esté guardada', () => {
    for (const quoteId of [undefined, 'q1']) {
      const p = ponerPlantilla({ quoteId, customer: 'Eva', desc: 'x', lines: [linea('librero')] }, [linea('librero'), linea('buro')], { f: 'comoda' })
      expect(p.suma).toBe(true)
      expect(p.draft).toMatchObject({ quoteId, customer: 'Eva', f: 'comoda', lines: [{ id: 'librero' }, { id: 'buro' }] })
      expect(p.aparta).toBeUndefined()
    }
  })
  it('una guardada de un solo mueble con cambios se aparta; sin cambios, no', () => {
    const p = ponerPlantilla({ quoteId: 'q1', customer: 'Eva Luna', lines: [] }, [linea('buro')], {})
    expect(p.draft).toMatchObject({ customer: '', quoteId: undefined })
    expect(p.aparta).toMatchObject({ quoteId: 'q1', customer: 'Eva Luna' })
    expect(ponerPlantilla({ quoteId: 'q1', clean: true, lines: [] }, [], {}).aparta).toBeUndefined()
  })
})

it('quoterSettings trae los costos del dueño en estas pruebas', () => expect(quoterSettings(biz).cfg.m2Precio).toBe(700))
