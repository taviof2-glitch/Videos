// Borrador del Cotizador: lo que llevas se guarda en este teléfono para que no se pierda
// al cambiar de pestaña, cerrar la app o que el teléfono la saque de memoria.
import { calcBase, templateOf, type BaseState } from '../data/bases'
import { nuevo as nuevoForm, sellar } from '../data/carpentry'
import { DEFAULT_SPECS, type CutSpec } from '../data/cutlist'
import { aplicarCambios, type FichaAviso, type FichaCambio, type Pregunta } from '../data/ficha'
import {
  ANUNCIO_KEY, BOARD_KEY, BUILTIN_MEASURED, DEFAULT_DESK, DEFAULT_FORM, DEFAULT_SIMPLE, DESK_KEY, DOOR_KEY, conId, fillSpecs, itemKey, lineOf, MEASURED_KIND, NIDO_KEY, PICNIC_KEY, quoterSettings, RECEPTION_KEY, SIMPLE_KEY, TABLAS_KEY, TAPIZ_KEY, TARIMA_KEY,
  type JobType, type Mat, type QLine, type QuoterConfig, type QuoterForm,
} from '../data/quoter'
import { formatMoney } from '../data/money'
import { esOtroCliente, llano, type QuoteInbox, type Sobre } from '../data/quoteInbox'
import { readNumber } from '../data/number'
import { calcService, type Part, type ServConfig, type ServState } from '../data/services'
import type { Business, Product } from '../data/types'
import { medForm, medSpec, type MedForm } from './MedFields'

const KEY = (businessId: string) => `houselite-cotizador-${businessId}`
const VERSION = 1

/** Lo guardado es JSON suelto: cada campo se revisa al usarlo y, si no viene, se usa el valor de siempre. */
export type QuoterDraft = Record<string, unknown>

export function loadQuoterDraft(businessId: string): QuoterDraft {
  try {
    const d = JSON.parse(localStorage.getItem(KEY(businessId)) ?? 'null') as (QuoterDraft & { v?: number }) | null
    return d && typeof d === 'object' && d.v === VERSION ? d : {}
  } catch { return {} }
}

/** `false` si no hubo espacio (se queda solo en memoria). */
export function saveQuoterDraft(businessId: string, draft: QuoterDraft): boolean {
  try { localStorage.setItem(KEY(businessId), JSON.stringify({ ...draft, v: VERSION })); return true } catch { return false }
}

/** Valor del borrador si es del mismo tipo que el de siempre; si no, el de siempre. */
export function pick<T>(draft: QuoterDraft, key: string, fallback: T): T {
  const v = draft[key]
  if (v === undefined || v === null) return fallback
  if (Array.isArray(fallback) !== Array.isArray(v)) return fallback
  if (fallback !== undefined && fallback !== null && typeof v !== typeof fallback) return fallback
  if (typeof fallback === 'object' && fallback !== null && !Array.isArray(fallback)) return { ...fallback, ...(v as object) }
  return v as T
}

/**
 * Medidas y precios con que abre un trabajo de cotizador propio (picnic, tapizado, tarima, anuncio). Lo que se está armando
 * toma los precios de hoy del negocio; en una cotización ya guardada mandan los precios con que se hizo.
 */
export function startSpec<T extends object>(draft: QuoterDraft, key: string, factory: T, prices: Partial<T> | undefined): T {
  const mine = pick<Partial<T>>(draft, key, {})
  return draft.quoteId ? { ...factory, ...prices, ...mine } : { ...factory, ...mine, ...prices }
}

/** Opciones del producto como recién abierto. La distancia (`km`) es de la obra, no del mueble: no va aquí. */
export const F0 = { q: '1', suave: true, pint: false, cub: true, xmat: '0', xhrs: '0' }
export type QuoterF = typeof F0 & { type: string; km: string }

/** Al cambiar de mueble todo vuelve a como recién abierto: cubierta, pintado, extras y cantidad del anterior no se arrastran. */
export const nextF = (prev: QuoterF, type: string): QuoterF => ({ ...F0, type, km: prev.km })

/** Piezas y juegos se cuentan enteros: lo que se ve es lo que se cobra. */
export const wholeQty = (unit: string, q: number): number => (/^(piezas?|juegos?)$/.test(unit) && q > 0 ? Math.max(1, Math.round(q)) : q)

/** Donde antes se guardaban, solo en este teléfono, los precios de picnic, tapizados, tarima y anuncios. */
const LOCAL_PRICES = { picnic: 'houselite-picnic', tapiz: 'houselite-tapiz2', tarima: 'houselite-tarima', anuncio: 'houselite-anuncio' } as const

/** Los precios que quedaron en este teléfono (para subirlos una vez al negocio); `undefined` si no hay. */
export function localPrices(): Partial<Record<keyof typeof LOCAL_PRICES, object>> | undefined {
  const out: Partial<Record<keyof typeof LOCAL_PRICES, object>> = {}
  for (const k of Object.keys(LOCAL_PRICES) as (keyof typeof LOCAL_PRICES)[]) {
    try { const v: unknown = JSON.parse(localStorage.getItem(LOCAL_PRICES[k]) ?? 'null'); if (v && typeof v === 'object' && !Array.isArray(v)) out[k] = v } catch { /* guardado dañado: se ignora */ }
  }
  return Object.keys(out).length ? out : undefined
}

export function clearLocalPrices(): void {
  try { for (const k of Object.values(LOCAL_PRICES)) localStorage.removeItem(k) } catch { /* sin acceso al almacenamiento */ }
}

// ---------------------------------------------------------------------------------------------------------------------
// Del borrador (lo escrito en pantalla) al trabajo que se cotiza, y de un trabajo ya armado a la pantalla.

const num = (s: string) => Math.max(0, readNumber(s) ?? (parseFloat(s) || 0))
type Textos<T> = Record<keyof T, string>
export const SIMPLE_0 = Object.fromEntries(Object.entries(DEFAULT_SIMPLE).map(([k, v]) => [k, String(v)])) as Textos<typeof DEFAULT_SIMPLE>
export const deskForm = (d: { largo: number; fondo: number; alto: number; cajones: number; retorno?: number }) => ({ largo: String(d.largo), fondo: String(d.fondo), alto: String(d.alto), cajones: String(d.cajones), enL: !!d.retorno, retorno: String(d.retorno || 120) })
export const DESK_0 = deskForm(DEFAULT_DESK)
export const DOOR_0 = { ancho: '', alto: '' }
export const MED_0 = () => medForm(DEFAULT_SPECS[MEASURED_KIND[DEFAULT_FORM.type] ?? 'bajo'])

/** Material ($) y horas del puro mueble, servicio o partidas que ya van dentro de `xmat`/`xhrs`: lo que pase de ahí son los extras del dueño. */
export type Propio = { mat: number; hrs: number }
const r2 = (n: number) => Math.round(n * 100) / 100
/** Los extras que puso el dueño, como se ven en pantalla: empiezan en 0. */
export const extrasDe = (f: Pick<QuoterF, 'xmat' | 'xhrs'>, propio: Propio | undefined): Propio => ({ mat: r2(Math.max(0, num(f.xmat) - (propio?.mat ?? 0))), hrs: r2(Math.max(0, num(f.xhrs) - (propio?.hrs ?? 0))) })
/** Lo del mueble más los extras, como se guarda. */
export const conExtras = (propio: Propio | undefined, x: Propio): Pick<QuoterF, 'xmat' | 'xhrs'> => ({ xmat: String((propio?.mat ?? 0) + x.mat), xhrs: String((propio?.hrs ?? 0) + x.hrs) })
/** El material y las horas del puro mueble de un trabajo ya armado, al costo de hoy. */
export function propioDe(form: Pick<QuoterForm, 'type' | 'base' | 'parts' | 'serv' | 'xmat' | 'xhrs'>, cfg: QuoterConfig, conf?: ServConfig): Propio | undefined {
  if (form.type !== 'otro') return undefined
  if (form.base) { const b = calcBase(form.base, cfg); return { mat: b.material, hrs: b.hours } }
  if (form.parts?.length) return { mat: form.parts.reduce((a, p) => a + p.material, 0), hrs: form.parts.reduce((a, p) => a + p.hours, 0) }
  if (!form.serv) return undefined
  // Lo que pase de lo que hoy cuesta el puro servicio es extra: el precio no se mueve.
  const r = calcService(form.serv, cfg, conf)
  return { mat: Math.min(form.xmat, r.material), hrs: Math.min(form.xhrs, r.hours) }
}

/** Un «mueble de siempre» como borrador: con el material de hoy, sus extras y las piezas corregidas. Solo trae el mueble. */
export function draftDePlantilla(state: unknown, cfg: QuoterConfig, km: string, conf?: ServConfig): QuoterDraft {
  const s = state as { form: QuoterForm; byMed?: boolean; propio?: Propio }
  const form = nuevoForm(s.form), hoy = propioDe(form, cfg, conf)
  const d = draftDeForm(form)
  const f = { ...(d.f as QuoterF), km: form.base && templateOf(form.base.key).ref ? '0' : km, ...(form.base && hoy && conExtras(hoy, extrasDe({ xmat: String(form.xmat), xhrs: String(form.xhrs) }, s.propio ?? { mat: form.xmat, hrs: form.xhrs }))) }
  return { ...d, f, propio: hoy, byMed: s.byMed ?? d.byMed }
}

/**
 * Poner un «mueble de siempre» sobre lo que hay. Con productos en la lista es uno más: lo de pantalla pasa a la lista (`todo`), guardada o no.
 * Si no, empieza una nueva: la guardada que estuviera abierta no se cambia ni presta su cliente, y si tenía cambios sin guardar se `aparta`.
 */
export function ponerPlantilla(ahora: QuoterDraft, todo: QLine[], plantilla: QuoterDraft, texto?: string): { draft: QuoterDraft; suma: boolean; aparta?: QuoterDraft } {
  const suma = pick<QLine[]>(ahora, 'lines', []).length > 0, guardada = !!ahora.quoteId && !suma
  const draft = { ...ahora, ...(guardada && { customer: '', phone: '', iva: false }), ...(suma && { lines: todo }), ...plantilla, desc: texto || (suma ? pick(ahora, 'desc', '') : ''), mine: undefined, kmAntes: undefined, ...(!suma && { quoteId: undefined }) }
  return { draft, suma, ...(guardada && aMedias(ahora) && { aparta: ahora }) }
}

/** Lo que hay en pantalla y decide qué se cotiza (mismos nombres que en el borrador guardado). */
export type Pantalla = Pick<QuoterForm, 'board' | 'tablas' | 'recep' | 'picnic' | 'nido' | 'tapiz' | 'tarima' | 'anuncio'> & {
  f: QuoterF; sinFondo: boolean; mat: string; byMed: boolean; med: MedForm; simple: typeof SIMPLE_0; desk: typeof DESK_0; door: typeof DOOR_0; baseSnap?: BaseState; servSnap?: ServState; partsSnap?: Part[]; /** 2 = piezas corregidas. Un borrador o una guardada de antes no lo trae y se arma como siempre; 3 = además con el precio por metro. */ tv?: 2 | 3
}

/** El trabajo que se cotiza con lo que hay en pantalla. */
export function formDeBorrador(p: Pantalla, types: Record<string, JobType>, mats: Mat[]): QuoterForm {
  const { f } = p, k = f.type
  const own = (key: string) => k === key && !(key in types)
  const builtin = k in BUILTIN_MEASURED && !(k in types)
  const kind = k in types || builtin ? MEASURED_KIND[k] : undefined
  const isMed = !!kind && (p.byMed || builtin)
  const med: CutSpec | undefined = kind && { ...medSpec(kind, p.med), ...(p.sinFondo && { sinFondo: true }) }
  const door = k === DOOR_KEY && (num(p.door.ancho) > 0 || num(p.door.alto) > 0) ? { ancho: num(p.door.ancho), alto: num(p.door.alto) } : undefined
  const known = k in types || builtin || [DESK_KEY, SIMPLE_KEY, BOARD_KEY, TABLAS_KEY, RECEPTION_KEY, PICNIC_KEY, NIDO_KEY, TAPIZ_KEY, TARIMA_KEY, ANUNCIO_KEY].includes(k)
  const form: QuoterForm = {
    ...(p.sinFondo && { sinFondo: true }), ...(own(BOARD_KEY) && { board: p.board }), ...(own(TABLAS_KEY) && { tablas: p.tablas }), ...(own(RECEPTION_KEY) && { recep: p.recep }), ...(own(PICNIC_KEY) && { picnic: p.picnic }), ...(own(NIDO_KEY) && { nido: p.nido }),
    ...(own(TAPIZ_KEY) && { tapiz: p.tapiz }), ...(own(TARIMA_KEY) && { tarima: p.tarima }), ...(own(ANUNCIO_KEY) && { anuncio: p.anuncio }),
    type: known ? k : Object.keys(types)[0], q: wholeQty(k in types ? types[k].u : 'piezas', num(f.q)), km: num(f.km), suave: f.suave, pint: f.pint, cub: f.cub, xmat: num(f.xmat), xhrs: num(f.xhrs), ...(p.mat && mats.some((m) => m.n === p.mat) && { mat: p.mat }),
    ...(own(DESK_KEY) && { desk: { largo: num(p.desk.largo), fondo: num(p.desk.fondo), alto: num(p.desk.alto), cajones: Math.round(num(p.desk.cajones)), ...(p.desk.enL && num(p.desk.retorno) > 0 && { retorno: num(p.desk.retorno) }) } }),
    ...(door && { door }),
    ...(own(SIMPLE_KEY) && { simple: { ancho: num(p.simple.ancho), alto: num(p.simple.alto), fondo: num(p.simple.fondo), tubos: Math.round(num(p.simple.tubos)), repisas: Math.round(num(p.simple.repisas)) } }),
    ...(isMed && { med }), ...(k === 'otro' && p.baseSnap && { base: p.baseSnap }), ...(k === 'otro' && p.servSnap && { serv: p.servSnap }), ...(k === 'otro' && p.partsSnap && { parts: p.partsSnap }),
  }
  return p.tv ? sellar(form, p.tv) : form
}

/** Un trabajo ya armado como borrador: solo lo del mueble (ni cliente, ni productos, ni descripción). */
export function draftDeForm(form: QuoterForm): QuoterDraft {
  const m = fillSpecs(form)
  return {
    f: { type: m.type, q: String(m.q), km: String(m.km), suave: m.suave, pint: m.pint, cub: m.cub, xmat: String(m.xmat), xhrs: String(m.xhrs) }, sinFondo: !!m.sinFondo, mat: m.mat ?? '',
    byMed: !!m.med || !(m.type in MEASURED_KIND), ...(m.med && { med: medForm(m.med) }), ...(m.simple && { simple: Object.fromEntries(Object.entries(m.simple).map(([k, v]) => [k, String(v)])) }), ...(m.desk && { desk: deskForm(m.desk) }),
    door: m.door ? { ancho: m.door.ancho ? String(m.door.ancho) : '', alto: m.door.alto ? String(m.door.alto) : '' } : DOOR_0,
    ...(m.board && { board: m.board }), ...(m.tablas && { tablas: m.tablas }), ...(m.recep && { recep: m.recep }), ...(m.picnic && { picnic: m.picnic }), ...(m.nido && { nido: m.nido }), ...(m.tapiz && { tapiz: m.tapiz }), ...(m.tarima && { tarima: m.tarima }), ...(m.anuncio && { anuncio: m.anuncio }),
    tv: m.tv, propio: undefined,
    baseSnap: m.base, ...(m.base && { base: m.base }), servSnap: m.serv, ...(m.serv && { serv: m.serv }), partsSnap: m.parts, ...(m.parts && { parts: m.parts }),
    // Es otro mueble: ni el precio guardado, ni la lista de cortes, ni «Mi precio» del anterior.
    soloKey: null, soloMoved: undefined, held: undefined, cutPrefs: undefined, withSketch: false,
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Lo que llega del buzón: dónde se pone sin encimarle nada a lo que ya había

export type Modo = 'puesto' | 'nueva' | 'agregado' | 'cambiado'
/** La tira de arriba: qué se entendió, qué falta y cómo regresar a lo de antes. Se queda aunque se recargue. */
export type Tira = {
  modo: Modo; origen: QuoteInbox['origen']; entendi?: string; cambio?: string[]; avisos?: FichaAviso[]; preguntas?: Pregunta[]; nota?: string
  /** Lo que el cliente vio en línea por el primer mueble (centavos). */
  vioEnLinea?: { lo: number; hi: number }
  /** Dónde quedó cada mueble que llegó («*» = en pantalla; si no, el id de su renglón; vacío = ya no está): a cuál va la respuesta de una pregunta. */
  lugares: string[]
  /** Lo que había antes, tal cual (con su pestaña, si era una guardada sin cambios y si no había nada). Con «Deshacer» se regresa a esto. */
  antes: QuoterDraft
  /** Las demás cotizaciones a medias que se han quitado de la pantalla: siguen aquí hasta que se recuperen o se borren. */
  apartadas?: QuoterDraft[]
  /** Lo de justo antes de contestar una pregunta o de «Agregar a la anterior»: «Deshacer» regresa solo ese paso. */
  previa?: { draft: QuoterDraft; tira: Tira; movida: boolean }
}

/** El mueble de pantalla pasó a la lista (con ese id) o se cambió por otro (sin id): sus preguntas lo siguen o se quitan. */
export const mudarPantalla = (t: Tira, id = ''): Tira => ({ ...t, lugares: t.lugares.map((k) => (k === '*' ? id : k)) })
/**
 * La tira como se enseña ahora. De un mueble que ya no está no se dice nada: si no queda ninguno de los que llegaron, solo
 * siguen las cotizaciones apartadas. Lo que vio el cliente en línea se compara con el precio que hoy lleva su mueble.
 * `pantalla`: el precio del mueble en pantalla (sin esto, solo cuentan los de la lista).
 */
export function tiraDeAhora(t: Tira, lines: QLine[], pantalla: number | undefined, currency: string): Tira {
  if (!t.lugares.length) return t
  const precios = t.lugares.map((k) => (k === '*' ? pantalla : k ? lines.find((l) => l.id === k)?.priceCents : undefined))
  if (precios.every((p) => p === undefined)) return { ...t, entendi: undefined, cambio: undefined, avisos: undefined, nota: undefined }
  const money = (c: number) => formatMoney(c, currency), v = t.vioEnLinea, p = precios[0]
  const enLinea: FichaAviso[] = v && p !== undefined ? [{ mueble: 0, nivel: p < v.lo || p > v.hi ? 'revisar' : 'info', texto: `En línea el cliente vio de ${money(v.lo)} a ${money(v.hi)}; aquí sale en ${money(p)}.` }] : []
  const avisos = [...enLinea, ...(t.avisos ?? []).filter((a) => a.mueble >= precios.length || precios[a.mueble] !== undefined)]
  return { ...t, avisos: avisos.length ? avisos : undefined }
}
/** Las preguntas cuyo mueble sigue ahí, con su lugar en la lista de preguntas y, si llegaron varios muebles, de cuál es. */
export function preguntasVivas(t: Tira, lines: QLine[], pantalla?: string): { p: Pregunta; i: number; de?: string }[] {
  return (t.preguntas ?? []).flatMap((p, i) => {
    const m = p.botones[0]?.cambios[0]?.mueble
    if (m === undefined) return [{ p, i }]
    const k = t.lugares[m], at = k ? lines.findIndex((l) => l.id === k) : -1
    if (k === '*' ? pantalla === undefined : at < 0) return []
    return [{ p, i, ...(t.lugares.length > 1 && { de: k === '*' ? `${pantalla} (el que estás armando)` : `${lines[at].name} (el ${at + 1} de tu lista)` }) }]
  })
}
/** Contesta la pregunta `i`: qué cambia en el borrador. `undefined` si su mueble ya no está o el cambio no se pudo. */
export function contestar(t: Tira, i: number, cambios: FichaCambio[], ahora: QuoterDraft, form: QuoterForm | undefined, movida: boolean, business: Business): { tira: Tira; form?: QuoterForm; lines?: QLine[] } | undefined {
  const { cfg, types, mats, over } = quoterSettings(business), lines = pick<QLine[]>(ahora, 'lines', [])
  const k = t.lugares[cambios[0]?.mueble ?? 0], at = k && k !== '*' ? lines.findIndex((l) => l.id === k) : -1
  const antes = k === '*' ? form : lines[at]?.form
  if (!antes) return undefined
  const c = aplicarCambios(antes, cambios, business)
  const tira: Tira = { ...t, preguntas: t.preguntas?.filter((_, j) => j !== i), cambio: [...(t.cambio ?? []), ...c.antesDespues], previa: { draft: ahora, tira: t, movida } }
  return k === '*' ? { tira, form: c.form } : { tira, lines: lines.map((l, j) => (j === at ? { ...lineOf(cfg, types, c.form, mats, over), id: l.id, ...(l.grupo && { grupo: l.grupo }) } : l)) }
}
/** ¿Ya se le había movido algo antes de contestar sus preguntas? */
export const tocada = (t: Tira): boolean => !!t.previa && (t.previa.movida || tocada(t.previa.tira))
/** A dónde regresa «Deshacer»: un solo paso atrás si se contestó algo, o a lo que había antes de que llegara. */
export const pasoAtras = (t: Tira): { draft: QuoterDraft; tira?: Tira; movida: boolean } => t.previa ?? { draft: t.antes, movida: true, tira: soloApartadas(t.apartadas ?? [], t.origen) }

/** Muebles que se ponen con un toque: si nadie los movió no se apartan, se vuelven a poner igual de fácil. */
export const DE_UN_TOQUE: Tira['origen'][] = ['buscador', 'pedido', 'disenador', 'cocina3d', 'biblioteca']
/** A medias: hay algo puesto, no es una guardada sin cambios (esa ya está en Cotizaciones) ni un mueble de un toque sin mover. */
export const aMedias = (d: QuoterDraft): boolean => !d.vacio && !d.clean && !d.intacta
/** Todas las apartadas, la más reciente primero. */
export const apartadasDe = (t: Tira | undefined): QuoterDraft[] => (t ? [...(t.modo === 'nueva' && aMedias(t.antes) ? [t.antes] : []), ...(t.apartadas ?? [])] : [])
/** La tira cuando ya se pasó a otra cosa: solo la forma de recuperar lo que sigue a medias. */
export const soloApartadas = (list: QuoterDraft[], origen: Tira['origen'] = 'asistente'): Tira | undefined => (list.length ? { modo: 'nueva', origen, lugares: [], antes: list[0], ...(list.length > 1 && { apartadas: list.slice(1) }) } : undefined)
/** Lo que llegó, sin perder las que ya estaban apartadas. */
export const conApartadas = (nueva: Tira, antes: Tira | undefined): Tira => { const l = apartadasDe(antes); return l.length ? { ...nueva, apartadas: l } : nueva }
/** Lo que hay ahora en el Cotizador. `todo`: los productos que suma el precio, con el de pantalla al final. */
export type Hoy = { draft: QuoterDraft; form: QuoterForm; todo: QLine[]; vacio: boolean; solo: boolean; /** El mueble en pantalla lo puso la Biblioteca y nadie lo ha tocado. */ recienPuesto?: boolean }

const junta = (a: unknown, b: string | undefined) => { const x = typeof a === 'string' ? a.trim() : ''; return !b || llano(x).includes(llano(b)) ? x : [x, b].filter(Boolean).join(' · ') }
/** «2026-12-24» → «jueves 24 de diciembre». */
const fechaTexto = (d: string) => new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)).replace(',', '')

/** Un producto del inventario como renglón de la cotización, con su precio de venta. */
export const lineaDeProducto = (p: Product, q: number): QLine => ({
  name: p.name, detail: '', q, u: 'piezas', priceCents: p.priceCents * q, costCents: (p.costCents || 0) * q, materialCents: (p.costCents || 0) * q, hours: 0, form: { type: 'otro', q, km: 0, suave: false, pint: false, cub: false, xmat: 0, xhrs: 0 },
})

/** ¿Sigue en pantalla la cotización con la que se hizo la cuenta? */
const sigueAhi = (s: Sobre, d: QuoterDraft) => llano(s.cliente) === llano(d.customer) && (!s.quoteId || s.quoteId === d.quoteId)

/** Pone lo del buzón: lo suma, lo cambia o empieza una cotización nueva, y dice cómo quedó. */
export function entrar(x: QuoteInbox, hoy: Hoy, business: Business, products: Product[]): { draft: QuoterDraft; tira: Tira } {
  const { cfg, types, mats, over } = quoterSettings(business)
  const d = hoy.draft
  // Todo mueble que entra es nuevo y lleva las piezas corregidas; si es el de antes cambiado, sigue como estaba (ver `como`).
  const forms = x.items.flatMap((i) => (i.kind === 'form' ? [i.form] : []))
  const sellada = (l: QLine): QLine => conId({ ...l, form: nuevoForm(l.form) })
  const mismo = (a: QuoterForm, b: QuoterForm) => a.type === b.type && a.base?.key === b.base?.key && a.serv?.key === b.serv?.key
  const como = (nuevo: QuoterForm, antes: QuoterForm) => (!mismo(nuevo, antes) ? nuevoForm(nuevo) : antes.tv ? sellar(nuevo, antes.tv) : nuevo)
  const prodDe = new Map<unknown, string>()
  const prods = x.items.flatMap((i) => { const p = i.kind === 'product' ? products.find((y) => y.id === i.productId) : undefined; if (!p || i.kind !== 'product') return []; const l = conId(lineaDeProducto(p, i.q)); prodDe.set(i, l.id!); return [l] })
  const first = forms[0] as QuoterForm | undefined
  const otros = forms.slice(1).map((g) => sellada(lineOf(cfg, types, { ...g, km: 0 }, mats, over)))
  const mas = [...otros, ...prods, ...(x.lines ?? []).map(sellada)]
  const otroCliente = esOtroCliente(d.customer, x.client?.nombre)
  const lista = Array.isArray(d.lines) ? (d.lines as QLine[]) : []
  const renglon = x.accion === 'cambiar' && x.renglon ? lista.findIndex((l) => itemKey(l.form) === x.renglon) : -1
  // La cuenta se hizo con otra cotización (una tarjeta vieja): no se cambia ni se le suma a la que hay ahora.
  const vieja = (!!x.sobre && !sigueAhi(x.sobre, d)) || (x.accion === 'cambiar' && (x.renglon ? renglon < 0 : !!x.sobre && x.sobre.key !== itemKey(hoy.form)))
  const accion = (x.accion === 'cambiar' || x.accion === 'agregar') && !hoy.vacio && (vieja || otroCliente) ? 'nueva' : x.accion
  const guardada = typeof d.quoteId === 'string'
  let nota: string | undefined
  let modo: Modo
  if (accion === 'cambiar' && !hoy.vacio && first) modo = 'cambiado'
  else if (accion === 'agregar' && !hoy.vacio) modo = 'agregado'
  // La Biblioteca nunca quita productos: el módulo se suma a lo que ya se llevaba.
  else if (x.origen === 'biblioteca' && !hoy.vacio && !guardada && !otroCliente) modo = hoy.recienPuesto ? 'puesto' : 'agregado'
  else modo = !hoy.vacio || guardada || otroCliente ? 'nueva' : 'puesto'
  if (x.accion === 'agregar' && hoy.vacio) nota = 'No había nada a qué agregarlo: empecé una cotización.'

  const f0 = (d.f ?? {}) as Partial<QuoterF>
  const km = x.km ?? x.client?.km
  const pieza = (form: QuoterForm, deLaPantalla: boolean, sinFlete = false): QuoterDraft => {
    const p = draftDeForm(modo === 'cambiado' ? como(form, hoy.form) : nuevoForm(form))
    const suyo = form.km === DEFAULT_FORM.km && deLaPantalla && f0.km ? f0.km : String(form.km)
    return { ...p, f: { ...(p.f as QuoterF), km: sinFlete ? '0' : km !== undefined && form.km > 0 ? String(km) : suyo } }
  }
  let draft: QuoterDraft
  const lines = lista, suId = renglon >= 0 ? (lista[renglon].id ?? crypto.randomUUID()) : '*'
  const avisos = [...(x.avisos ?? [])]
  if (modo === 'cambiado' && renglon >= 0) {
    // Es uno de los otros productos: se cambia ahí mismo, con su flete como estaba, y lo de pantalla no se toca.
    const old = lines[renglon], hazla = (g: QuoterForm) => lineOf(cfg, types, { ...g, km: old.form.km }, mats, over)
    if (hazla(old.form).priceCents !== old.priceCents) avisos.push({ mueble: 0, nivel: 'revisar', texto: `«${old.name}» estaba en ${formatMoney(old.priceCents, business.currency)}; con el cambio lleva el precio de hoy, revísalo.` })
    draft = { ...d, lines: lines.map((l, i) => (i === renglon ? { ...hazla(como(first!, old.form)), id: suId, ...(l.grupo && { grupo: l.grupo }) } : l)) }
  } else if (modo === 'cambiado') {
    // Si lo de pantalla ya estaba en la lista, se saca de ahí: se está cambiando ese, no agregando otro.
    const k = itemKey(hoy.form), at = hoy.solo ? lines.map((l) => itemKey(l.form)).lastIndexOf(k) : -1
    draft = { ...d, ...pieza(first!, false), ...(first!.med && { cutPrefs: d.cutPrefs }), withSketch: d.withSketch, held: d.held, lines: [...lines.filter((_, i) => i !== at), ...mas] }
  } else if (modo === 'agregado') {
    // «Mi precio» era del que pasa a la lista (ahí ya va cobrado): el nuevo entra con el suyo.
    draft = first ? { ...d, ...pieza(first, false, hoy.todo.some((l) => l.form.km > 0)), mine: undefined, lines: [...hoy.todo, ...mas] } : { ...d, lines: [...lines, ...mas] }
  } else {
    // En una cotización aparte, el mueble copiado que iba sin flete (lo traía otro producto) lleva el de su obra.
    const aparte = x.accion === 'cambiar' && km === undefined && !mas.some((l) => l.form.km > 0) ? x.sobre?.km : undefined
    const base: QuoterDraft = modo === 'puesto' ? { ...d, mine: undefined } : otroCliente ? {} : { iva: d.iva }
    draft = { ...base, ...(first ? pieza(aparte && first.km === 0 ? { ...first, km: aparte } : first, modo === 'puesto') : { soloKey: '*' }), lines: [...(modo === 'puesto' ? lines : []), ...mas], quoteId: undefined }
  }
  // Los datos del cliente solo llenan lo que está vacío.
  const c = x.client
  if (c?.nombre && !llano(draft.customer)) draft.customer = c.nombre
  if (c?.telefono && !llano(draft.phone) && (!c.nombre || llano(draft.customer) === llano(c.nombre))) draft.phone = c.telefono
  if (c?.fecha && draft.autoDel !== false) { draft.delivery = fechaTexto(c.fecha); draft.autoDel = false }
  draft.desc = junta(junta(modo === 'nueva' ? '' : draft.desc, x.desc), c?.cuando && !c.fecha ? `Lo quiere: ${c.cuando}` : undefined)
  draft.tab = 'cotizar'
  return {
    draft,
    tira: { modo, origen: x.origen, entendi: x.entendi ?? (modo === 'cambiado' ? undefined : x.items[0]?.label), cambio: x.cambio, ...(avisos.length && { avisos }), ...(x.vioEnLinea && { vioEnLinea: x.vioEnLinea }), preguntas: x.preguntas, ...(nota && { nota }), lugares: x.items.map((i) => { if (i.kind === 'product') return prodDe.get(i) ?? ''; const n = x.items.filter((y) => y.kind === 'form').indexOf(i); return n > 0 ? otros[n - 1].id! : modo === 'cambiado' ? suId : '*' }), antes: d },
  }
}

/** «Agregar a la anterior»: lo que llegó se suma a lo que se había apartado. `todo` son los productos de la que está en pantalla. */
export function juntarConAnterior(antes: QuoterDraft, todo: QLine[], business: Business): QuoterDraft {
  const { cfg, types, mats, over } = quoterSettings(business)
  const conFlete = todo.map((l) => (l.form.km > 0 && !(l.form.base && templateOf(l.form.base.key).ref) ? { ...lineOf(cfg, types, { ...l.form, km: 0 }, mats, over), id: l.id, ...(l.grupo && { grupo: l.grupo }) } : l))
  return { ...antes, lines: [...(Array.isArray(antes.lines) ? (antes.lines as QLine[]) : []), ...conFlete], tab: 'cotizar' }
}

// ---------------------------------------------------------------------------------------------------------------------
// La cotización apartada: una sola, la que se quitó de la pantalla para poner la que llegó

const APARTADO = (businessId: string) => `houselite-cotizador-apartado-${businessId}`
/** `sig`: cómo quedó la pantalla al poner lo que llegó; si ya cambió, «Deshacer» deja de ofrecerse. */
export type Apartado = { tira: Tira; sig?: string }
export function loadApartado(businessId: string): Apartado | undefined {
  try {
    const x = JSON.parse(localStorage.getItem(APARTADO(businessId)) ?? 'null') as (Apartado & { v?: number }) | null
    return x && x.v === 1 && x.tira && typeof x.tira === 'object' && x.tira.antes && Array.isArray(x.tira.lugares) ? { tira: x.tira, sig: x.sig } : undefined
  } catch { return undefined }
}
export function saveApartado(businessId: string, x: Apartado | undefined): void {
  try { if (x) localStorage.setItem(APARTADO(businessId), JSON.stringify({ ...x, v: 1 })); else localStorage.removeItem(APARTADO(businessId)) } catch { /* sin espacio: se queda en memoria */ }
}
