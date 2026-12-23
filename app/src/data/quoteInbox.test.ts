import { nuevo } from './carpentry'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearQuoteInbox, peekQuoteInbox, putQuoteInbox, type EntradaItem, type QuoteInbox } from './quoteInbox'
import { aplicarCambios, formDeBase, formDeServicio, resolverFicha, type Ficha } from './ficha'
import { DEFAULT_KITCHEN } from './kitchen'
import { defaultOpts, defaultValues, initialBase, templateOf, type BaseState } from './bases'
import { calcQuote, DEFAULT_CONFIG, itemKey, lineOf, quoterSettings, type QuoterForm } from './quoter'
import { serviceDefaults, SERVICES } from './services'
import { apartadasDe, conApartadas, soloApartadas, DESK_0, DOOR_0, draftDeForm, entrar, formDeBorrador, juntarConAnterior, MED_0, pick, SIMPLE_0, type Hoy, type Pantalla, type QuoterDraft } from '../ui/quoterDraft'
import { DEFAULT_ANUNCIO } from './anuncio'
import type { Business, Product } from './types'

const mem = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v) }, removeItem: (k: string) => { mem.delete(k) } })
beforeEach(() => { mem.clear(); vi.useRealTimers() })

const b = { id: 'b1', name: 'Taller', currency: 'MXN', timezone: 'America/Mexico_City', country: 'MX' } as unknown as Business
const { cfg, types, mats, over } = quoterSettings(b)
const precio = (f: QuoterForm) => calcQuote(cfg, types, f, mats, over).priceCents
const de = (clave: string, km?: number): QuoterForm => {
  const f: Ficha = { accion: 'nuevo', muebles: [{ clave, cantidad: 1, datos: [], color: '', material: '', detalles: [] }], cambios: [], falta: [], cliente: { ...(km !== undefined && { km }) } }
  const i = resolverFicha(f, b, []).items[0]
  if (i?.kind !== 'form') throw new Error(clave)
  return i.form
}
/** Como lo lee la pantalla al abrir un borrador. */
const pantalla = (d: QuoterDraft): Pantalla => ({ ...(d as object), f: d.f as Pantalla['f'], sinFondo: !!d.sinFondo, mat: pick(d, 'mat', ''), byMed: pick(d, 'byMed', true), med: (d.med as Pantalla['med']) ?? MED_0(), simple: pick(d, 'simple', SIMPLE_0), desk: pick(d, 'desk', DESK_0), door: pick(d, 'door', DOOR_0) })
const item = (form: QuoterForm): EntradaItem => ({ kind: 'form', form, label: 'x' })
const buzon = (x: Partial<QuoteInbox>): QuoteInbox => ({ v: 1, id: 'i', at: new Date().toISOString(), accion: 'auto', origen: 'asistente', items: [], ...x })
const base = (key: string, x: Partial<BaseState> = {}): BaseState => ({ ...initialBase(DEFAULT_CONFIG), key, values: defaultValues(templateOf(key)), opts: defaultOpts(DEFAULT_CONFIG, templateOf(key)), ...x })

describe('el buzón', () => {
  it('se lee sin borrarse, y solo se borra si sigue siendo el mismo', () => {
    expect(putQuoteInbox('b1', { accion: 'auto', origen: 'asistente', items: [item(de('buro'))] })).toBe(true)
    const x = peekQuoteInbox('b1')!
    expect(peekQuoteInbox('b1')).toEqual(x)
    putQuoteInbox('b1', { accion: 'auto', origen: 'foto', items: [item(de('comoda'))] })
    clearQuoteInbox('b1', x.id)
    expect(peekQuoteInbox('b1')?.origen).toBe('foto')
    clearQuoteInbox('b1', peekQuoteInbox('b1')!.id)
    expect(peekQuoteInbox('b1')).toBeNull()
    expect(peekQuoteInbox('otro')).toBeNull()
  })
  it('dañado, vacío o de más de 12 horas no cuenta', () => {
    for (const x of ['{', 'null', '3', '{"v":2}', JSON.stringify(buzon({ items: [] })), JSON.stringify(buzon({ items: [{ kind: 'form' }] as never })), JSON.stringify(buzon({ items: [item(de('buro'))], at: new Date(Date.now() - 13 * 3600e3).toISOString() }))]) {
      mem.set('houselite-cotizador-buzon-b1', x)
      expect(peekQuoteInbox('b1')).toBeNull()
    }
  })
  it('sin espacio en el teléfono lo dice', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw new Error('lleno') })
    expect(putQuoteInbox('b1', { accion: 'auto', origen: 'foto', items: [item(de('buro'))] })).toBe(false)
  })
})

describe('ida y vuelta: mismo precio en centavos', () => {
  const espejo = SERVICES.find((s) => s.key === 'espejo')!
  const casos: Record<string, QuoterForm> = {
    'por medidas': { ...de('cot_closet'), q: 2, mat: mats[0]?.n, pint: true }, 'cocina por medidas': de('cot_cocina_inf'), 'alacena por medidas': de('cot_cocina_sup'), librero: { ...de('cot_bano'), sinFondo: true },
    'por metro': { type: 'cocina_inf', q: 2.4, km: 12, suave: false, pint: false, cub: true, xmat: 150, xhrs: 2 }, puerta: { ...de('cot_puerta'), door: { ancho: 120, alto: 240 } },
    escritorio: { type: 'escritorio', q: 1, km: 5, suave: true, pint: false, cub: true, xmat: 0, xhrs: 0, desk: { largo: 160, fondo: 60, alto: 75, cajones: 3, retorno: 120 } },
    'clóset sencillo': de('cot_closet_sencillo'), recepción: de('recepcion'), 'tabla de picar': { ...de('tabla_picar'), q: 20 }, 'tablas sueltas': { ...de('tablas_melamina'), tablas: { tablas: [{ n: 'A', largo: 60, ancho: 35, q: 4, e: 'DD--' }] } },
    picnic: de('cot_mesa_picnic'), nido: de('cot_base_nido'), tapizado: de('cot_tapizado'), tarima: de('cot_tarima'), anuncio: { ...de('buro'), type: 'anuncio', base: undefined, xmat: 0, xhrs: 0, anuncio: { ...DEFAULT_ANUNCIO, texto: 'CAFE' } },
    'mueble de despiece': { ...de('buro', 30) }, 'varios iguales': formDeBase(base('comoda', { opts: { ...base('comoda').opts, iguales: 3, tablero: 'mdf' } }), b), 'con precio de referencia': de('cama_alta'),
    cocina: formDeBase(base('cocina', { kitchen: structuredClone(DEFAULT_KITCHEN) }), b), servicio: formDeServicio({ key: espejo.key, values: serviceDefaults(espejo) }, b),
    partidas: { type: 'otro', q: 1, km: 10, suave: true, pint: false, cub: false, xmat: 900, xhrs: 5, parts: [{ id: 'p', name: 'Instalar', material: 900, hours: 5 }] }, otro: { type: 'otro', q: 1, km: 0, suave: true, pint: false, cub: false, xmat: 500, xhrs: 3 },
  }
  for (const [n, f0] of Object.entries(casos)) it(n, () => {
    // Quien manda algo al Cotizador dice el precio de hoy: el mueble ya va marcado como nuevo.
    const f = nuevo(f0)
    putQuoteInbox('b1', { accion: 'auto', origen: 'asistente', items: [item(f)] })
    const x = peekQuoteInbox('b1')!
    const hoy: Hoy = { draft: {}, form: de('buro'), todo: [], vacio: true, solo: false }
    const d = JSON.parse(JSON.stringify(entrar(x, hoy, b, []).draft)) as QuoterDraft
    const g = formDeBorrador(pantalla(d), types, mats)
    expect(precio(f)).toBeGreaterThan(0)
    expect(precio(g)).toBe(precio(f))
    expect(itemKey(formDeBorrador(pantalla(draftDeForm(g)), types, mats))).toBe(itemKey(g))
  })
})

describe('dónde se pone sin encimar', () => {
  const A = de('comoda'), B = de('buro')
  const enPantalla = (x: QuoterDraft = {}, h: Partial<Hoy> = {}): Hoy => ({ draft: { ...draftDeForm(A), customer: 'Ana', phone: '1', desc: 'nogal', lines: [], iva: false, ...x }, form: A, todo: [lineOf(cfg, types, A, mats, over)], vacio: false, solo: false, ...h })
  const clave = (d: QuoterDraft) => (d.baseSnap as BaseState | undefined)?.key

  it('con la pantalla vacía se pone directo y llena solo lo del cliente que falta', () => {
    const r = entrar(buzon({ items: [item(B)], client: { nombre: 'Luz', telefono: '33', cuando: 'en 15 días' }, desc: 'Color: blanco' }), { draft: { iva: true }, form: A, todo: [], vacio: true, solo: false }, b, [])
    expect(r.tira.modo).toBe('puesto')
    expect(r.draft).toMatchObject({ customer: 'Luz', phone: '33', desc: 'Color: blanco · Lo quiere: en 15 días', iva: true, tab: 'cotizar' })
    const f = entrar(buzon({ items: [item(B)], client: { fecha: '2026-12-24', cuando: 'navidad' } }), { draft: { customer: 'Eva', phone: '9' }, form: A, todo: [], vacio: true, solo: false }, b, [])
    expect(f.draft).toMatchObject({ customer: 'Eva', phone: '9', delivery: 'jueves 24 de diciembre', autoDel: false, desc: '' })
  })
  it('un mueble a medias, otro cliente o una guardada: empieza una nueva y aparta la anterior tal cual', () => {
    for (const hoy of [enPantalla(), enPantalla({ quoteId: 'q1', clean: true }), { ...enPantalla(), vacio: true, todo: [] }]) {
      const antes = structuredClone(hoy.draft)
      const r = entrar(buzon({ items: [item(B)], client: { nombre: 'Beto' } }), hoy, b, [])
      expect(r.tira.modo).toBe('nueva')
      expect(r.tira.antes).toEqual(antes)
      expect(hoy.draft).toEqual(antes)
      expect(r.draft).toMatchObject({ customer: 'Beto', desc: '', lines: [] })
      expect(r.draft.quoteId).toBeUndefined()
      expect(clave(r.draft)).toBe('buro')
    }
  })
  it('«también»: suma a la de pantalla, con un solo flete', () => {
    const r = entrar(buzon({ accion: 'agregar', items: [item(B), item(A)] }), enPantalla({ quoteId: 'q1' }), b, [])
    expect(r.tira.modo).toBe('agregado')
    expect(r.draft).toMatchObject({ quoteId: 'q1', customer: 'Ana' })
    expect((r.draft.lines as { form: QuoterForm }[]).map((l) => l.form.base?.key)).toEqual(['comoda', 'comoda'])
    expect((r.draft.f as { km: string }).km).toBe('0')
  })
  it('«agrega» sin nada en pantalla lo pone y lo dice', () => {
    expect(entrar(buzon({ accion: 'agregar', items: [item(B)] }), { draft: {}, form: A, todo: [], vacio: true, solo: false }, b, []).tira).toMatchObject({ modo: 'puesto', nota: expect.stringContaining('No había nada') })
  })
  it('«el mismo pero…»: cambia ese, sin duplicarlo si ya estaba en la lista', () => {
    const r = entrar(buzon({ accion: 'cambiar', items: [item(B)] }), enPantalla({ quoteId: 'q1', lines: [lineOf(cfg, types, A, mats, over)] }, { solo: true }), b, [])
    expect(r.tira.modo).toBe('cambiado')
    expect(r.draft).toMatchObject({ quoteId: 'q1', customer: 'Ana', desc: 'nogal', lines: [] })
  })
  it('«el mismo pero de 80 para Beto»: no le cambia nada a Ana, ni guardada ni a medias', () => {
    for (const x of [{ quoteId: 'q1', clean: true, iva: true }, { iva: true }]) for (const accion of ['cambiar', 'agregar'] as const) {
      const hoy = enPantalla({ ...x, mine: { key: 'k', cents: 5 } }), antes = structuredClone(hoy.draft)
      const r = entrar(buzon({ accion, items: [item(B)], cambio: ['Ancho: 50 → 80'], client: { nombre: 'Beto' }, sobre: { key: itemKey(A), cliente: 'Ana', ...(x.quoteId && { quoteId: x.quoteId }) } }), hoy, b, [])
      expect(r.tira.modo).toBe('nueva')
      expect(r.tira.antes).toEqual(antes)
      expect(r.draft).toMatchObject({ customer: 'Beto', lines: [] })
      expect(r.draft.quoteId).toBeUndefined(); expect(r.draft.mine).toBeUndefined()
      expect(r.draft.iva ?? false).toBe(false)
      expect(clave(r.draft)).toBe('buro')
    }
    // El mismo cliente dicho más corto no es otro.
    expect(entrar(buzon({ accion: 'cambiar', items: [item(B)], client: { nombre: 'ana' } }), enPantalla({ customer: 'Ana López' }), b, []).tira.modo).toBe('cambiado')
  })
  it('una tarjeta vieja no se le encima a otra cotización', () => {
    const sobre = { key: itemKey(A), cliente: 'Ana' }
    for (const hoy of [enPantalla({ customer: 'Beto', quoteId: 'q2' }), { ...enPantalla(), form: de('zapatera') }]) expect(entrar(buzon({ accion: 'cambiar', items: [item(B)], sobre }), hoy, b, []).tira.modo).toBe('nueva')
    expect(entrar(buzon({ accion: 'agregar', items: [item(B)], sobre }), enPantalla({ customer: 'Beto' }), b, []).tira.modo).toBe('nueva')
    // Si sigue la misma (aunque ya se haya guardado), sí la cambia.
    expect(entrar(buzon({ accion: 'cambiar', items: [item(B)], sobre }), enPantalla({ quoteId: 'q1' }), b, []).tira.modo).toBe('cambiado')
  })
  it('una tarjeta vieja de un mueble sin flete entra con el flete de su obra', () => {
    const x = { accion: 'cambiar' as const, items: [item({ ...B, km: 0 })] }, otra = enPantalla({ customer: 'Beto', quoteId: 'q2' })
    const km = (r: ReturnType<typeof entrar>) => (r.draft.f as { km: string }).km
    const r = entrar(buzon({ ...x, sobre: { key: itemKey(A), cliente: 'Ana', km: 40 } }), otra, b, [])
    expect(km(r)).toBe('40'); expect(r.tira.lugares).toEqual(['*'])
    // Sin flete en toda la obra, se queda sin flete.
    expect(km(entrar(buzon({ ...x, sobre: { key: itemKey(A), cliente: 'Ana' } }), otra, b, []))).toBe('0')
  })
  it('cambiar otro producto de la lista no toca el de pantalla', () => {
    const l = { ...lineOf(cfg, types, { ...B, km: 0 }, mats, over) }, z = lineOf(cfg, types, { ...de('zapatera'), km: 0 }, mats, over)
    const grande = aplicarCambios(B, [{ mueble: 0, campo: 'ancho', op: 'poner', valor: 60, unidad: 'cm' }], b).form
    const hoy = enPantalla({ lines: [l, z], mine: { key: 'k', cents: 5 } })
    const r = entrar(buzon({ accion: 'cambiar', items: [item(grande)], renglon: itemKey(B), sobre: { key: itemKey(A), cliente: 'Ana' } }), hoy, b, [])
    const lines = r.draft.lines as { form: QuoterForm; priceCents: number }[]
    expect(r.tira).toMatchObject({ modo: 'cambiado', lugares: [(r.draft.lines as { id: string }[]).find((l) => itemKey((l as unknown as { form: QuoterForm }).form) === itemKey(grande))!.id] })
    expect(clave(r.draft)).toBe('comoda'); expect(r.draft.mine).toEqual({ key: 'k', cents: 5 })
    expect(lines).toHaveLength(2)
    expect(lines[0].form).toMatchObject({ km: 0, base: { values: { ancho: 600 } } })
    expect(lines[0].priceCents).toBe(precio({ ...grande, km: 0 }))
    expect(lines[1]).toEqual(z)
    expect(r.tira.avisos).toBeUndefined()
    // Si ese producto llevaba otro precio, se dice.
    expect(entrar(buzon({ accion: 'cambiar', items: [item(grande)], renglon: itemKey(B) }), enPantalla({ lines: [{ ...l, priceCents: 900000 }] }), b, []).tira.avisos?.[0].texto).toContain('9,000')
    // Y si ya no está en la lista, no se cambia el de pantalla.
    expect(entrar(buzon({ accion: 'cambiar', items: [item(grande)], renglon: itemKey(B) }), enPantalla(), b, []).tira.modo).toBe('nueva')
  })
  it('agregar otro del mismo tipo no le pone el «Mi precio» del anterior', () => {
    const c = de('cot_closet'), chico = aplicarCambios(c, [{ mueble: 0, campo: 'ancho', op: 'poner', valor: 1.2, unidad: 'm' }], b).form
    const mio = { ...lineOf(cfg, types, c, mats, over), priceCents: 900000 }
    const r = entrar(buzon({ accion: 'agregar', items: [item(chico)] }), { draft: { ...draftDeForm(c), customer: 'Ana', mine: { key: 'closet', cents: 900000 }, lines: [] }, form: c, todo: [mio], vacio: false, solo: false }, b, [])
    expect(r.draft.mine).toBeUndefined()
    expect((r.draft.lines as { priceCents: number }[])[0].priceCents).toBe(900000)
  })
  it('las cotizaciones a medias no se pierden al llegar otra ni al cambiar la de pantalla', () => {
    const ana = enPantalla().draft
    const t1 = conApartadas(entrar(buzon({ items: [item(B)], client: { nombre: 'Beto' } }), enPantalla(), b, []).tira, undefined)
    const beto = { ...draftDeForm(B), customer: 'Beto', lines: [] }, hoyB: Hoy = { draft: beto, form: B, todo: [lineOf(cfg, types, B, mats, over)], vacio: false, solo: false }
    // 1) «el mismo pero de 60», 2) «también una zapatera», 3) otra para Carla con Beto ya guardado y 4) sin guardar.
    for (const accion of ['cambiar', 'agregar'] as const) expect(apartadasDe(conApartadas(entrar(buzon({ accion, items: [item(A)] }), hoyB, b, []).tira, t1))).toEqual([ana])
    const carla = (d: QuoterDraft) => apartadasDe(conApartadas(entrar(buzon({ items: [item(A)], client: { nombre: 'Carla' } }), { ...hoyB, draft: d }, b, []).tira, t1))
    expect(carla({ ...beto, quoteId: 'q2', clean: true })).toEqual([ana])
    expect(carla(beto)).toEqual([beto, ana])
    expect(apartadasDe(soloApartadas([beto, ana]))).toEqual([beto, ana])
    expect(soloApartadas([])).toBeUndefined()
  })
  it('un producto del inventario entra como renglón con su precio', () => {
    const p = { id: 'p1', name: 'Bisagra', priceCents: 4500, costCents: 2000 } as Product
    const r = entrar(buzon({ items: [{ kind: 'product', productId: 'p1', q: 3, label: 'Bisagra' }] }), { draft: {}, form: A, todo: [], vacio: true, solo: false }, b, [p])
    expect(r.draft).toMatchObject({ soloKey: '*', lines: [{ name: 'Bisagra', q: 3, priceCents: 13500, costCents: 6000 }] })
  })
  it('la Biblioteca suma sin quitar productos', () => {
    const l = lineOf(cfg, types, B, mats, over)
    const r = entrar(buzon({ origen: 'biblioteca', items: [item(B)], lines: [l] }), enPantalla({ lines: [l] }, { todo: [l, lineOf(cfg, types, A, mats, over)] }), b, [])
    expect(r.tira.modo).toBe('agregado')
    expect(r.draft.lines).toHaveLength(3)
  })
  it('«Agregar a la anterior» junta las dos sin cobrar dos fletes', () => {
    const d = juntarConAnterior({ customer: 'Ana', lines: [] }, [lineOf(cfg, types, B, mats, over)], b)
    expect(d.customer).toBe('Ana')
    expect((d.lines as { form: QuoterForm; priceCents: number }[])[0]).toMatchObject({ form: { km: 0 }, priceCents: precio({ ...B, km: 0 }) })
  })
})
