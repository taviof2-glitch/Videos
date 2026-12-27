// Borrador del Cotizador: lo que llevas se guarda en este teléfono para que no se pierda
// al cambiar de pestaña, cerrar la app o que el teléfono la saque de memoria.
import { calcBase, defaultOpts, defaultValues, fieldIssues, initialBase, faltaPatas, patasDe, planesDe, precioRef, sheetOf, tablaKey, tablerosDe, TEMPLATES, type BaseState, type BPiece, type GrupoTablero } from '../data/bases'
import { CON_MODULOS, descDe, huella3D } from '../data/resumenMueble'
import { nuevo as nuevoForm, sellar, sellarBase, sinTvBase } from '../data/carpentry'
import { CLOSET_CASA, DEFAULT_SPECS, lectorPlan, planGuardado, type CutSpec, type LectorPlan } from '../data/cutlist'
import { aplicarCambios, formDeBase, type FichaAviso, type FichaCambio, type Pregunta } from '../data/ficha'
import {
  abrirGuardada, ANUNCIO_KEY, BOARD_KEY, BUILTIN_MEASURED, calcQuote, clavePartido, partidoDe, costsFor, DEFAULT_BOARD, DEFAULT_DESK, DEFAULT_FORM, DEFAULT_RECEPTION, DEFAULT_SIMPLE, DEFAULT_TABLAS, DESK_KEY, displayName, DOOR_KEY, conId, doorFijo, kmSiguiente, pricesTouched, projectLines, fillSpecs, formCut, heldKeyOf, itemKey, jobOf, lineOf, linesWithKm, MEASURED_KIND, NIDO_KEY, PICNIC_KEY, projectExtras, quoterSettings, RECEPTION_KEY, savedPrice, SIMPLE_KEY, sinCobrado, sinNombrePropio, suggestAdvance, sumaCostos, TABLAS_KEY, TAPIZ_KEY, TARIMA_KEY, todayBase, todayParts, withMyPrice,
  type BoardSpec, type JobType, type Mat, type Partido, type QLine, type QuoterConfig, type QuoterExtras, type QuoterForm, type ReceptionSpec, type TablasSpec,
} from '../data/quoter'
import { DEFAULT_ANUNCIO, type AnuncioSpec } from '../data/anuncio'
import { formatMoney } from '../data/money'
import { DESIGN_KEY } from '../data/design'
import { DEFAULT_KITCHEN } from '../data/kitchen'
import { DEFAULT_BASE, type NidoSpec } from '../data/nido'
import { DEFAULT_PICNIC, type PicnicSpec } from '../data/picnic'
import { learnKey, type Suggestion } from '../data/priceLearning'
import { DEFAULT_TAPIZ, type TapizSpec } from '../data/tapiz'
import { DEFAULT_TARIMA, type TarimaSpec } from '../data/tarima'
import type { PlanSlot, SavedPlan, SheetPlan } from '../data/sheetPlan'
import { stableKey } from '../data/stableKey'
import { formPieces, quoteBases, vaJunta, type ShopData } from '../data/workshop'
import { esOtroCliente, llano, type QuoteInbox, type Sobre } from '../data/quoteInbox'
import { readNumber } from '../data/number'
import { calcService, isOn, serviceDefaults, serviceTitle, SERVICES, type Part, type ServConfig, type ServState } from '../data/services'
import type { Business, Contact, Product, Quote, QuoteItem } from '../data/types'
import type { Paredes } from '../data/precioMetro'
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

export const num = (s: string) => Math.max(0, readNumber(s) ?? (parseFloat(s) || 0))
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
  const f = { ...(d.f as QuoterF), km: form.base && precioRef(form.base) ? '0' : km, ...(form.base && hoy && conExtras(hoy, extrasDe({ xmat: String(form.xmat), xhrs: String(form.xhrs) }, s.propio ?? { mat: form.xmat, hrs: form.xhrs }))) }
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
  f: QuoterF; sinFondo: boolean; /** Clóset por metro: 0 empotrado, 1 con paredes, 2 con paredes y más trabajo. */ paredes?: Paredes; mat: string; byMed: boolean; med: MedForm; simple: typeof SIMPLE_0; desk: typeof DESK_0; door: typeof DOOR_0; baseSnap?: BaseState; servSnap?: ServState; partsSnap?: Part[]; partido?: Partido; /** 2 = piezas corregidas. Un borrador o una guardada de antes no lo trae y se arma como siempre; 3 = además con el precio por metro. */ tv?: 2 | 3 | 4 | 5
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
    ...(p.sinFondo && { sinFondo: true }), ...(p.paredes && k === 'closet' && !isMed && { paredes: p.paredes }), ...(own(BOARD_KEY) && { board: p.board }), ...(own(TABLAS_KEY) && { tablas: p.tablas }), ...(own(RECEPTION_KEY) && { recep: p.recep }), ...(own(PICNIC_KEY) && { picnic: p.picnic }), ...(own(NIDO_KEY) && { nido: p.nido }),
    ...(own(TAPIZ_KEY) && { tapiz: p.tapiz }), ...(own(TARIMA_KEY) && { tarima: p.tarima }), ...(own(ANUNCIO_KEY) && { anuncio: p.anuncio }),
    type: known ? k : Object.keys(types)[0], q: wholeQty(k in types ? types[k].u : 'piezas', num(f.q)), km: num(f.km), suave: f.suave, pint: f.pint, cub: f.cub, xmat: num(f.xmat), xhrs: num(f.xhrs), ...(p.mat && mats.some((m) => m.n === p.mat) && { mat: p.mat }),
    ...(own(DESK_KEY) && { desk: { largo: num(p.desk.largo), fondo: num(p.desk.fondo), alto: num(p.desk.alto), cajones: Math.round(num(p.desk.cajones)), ...(p.desk.enL && num(p.desk.retorno) > 0 && { retorno: num(p.desk.retorno) }) } }),
    ...(door && { door }),
    ...(own(SIMPLE_KEY) && { simple: { ancho: num(p.simple.ancho), alto: num(p.simple.alto), fondo: num(p.simple.fondo), tubos: Math.round(num(p.simple.tubos)), repisas: Math.round(num(p.simple.repisas)) } }),
    ...(isMed && { med }), ...(k === 'otro' && p.baseSnap && { base: p.baseSnap }), ...(k === 'otro' && p.servSnap && { serv: p.servSnap }), ...(k === 'otro' && p.partsSnap && { parts: p.partsSnap }),
  }
  // Un cuerpo de un mueble partido en dos lo sigue siendo mientras sea ese mismo mueble.
  if (p.partido?.clave === clavePartido(form) && (form.base || form.med)) form.partido = p.partido
  return p.tv ? sellar(form, p.tv) : form
}

/** Un trabajo ya armado como borrador: solo lo del mueble (ni cliente, ni productos, ni descripción). */
export function draftDeForm(form: QuoterForm): QuoterDraft {
  const m = fillSpecs(form)
  return {
    f: { type: m.type, q: String(m.q), km: String(m.km), suave: m.suave, pint: m.pint, cub: m.cub, xmat: String(m.xmat), xhrs: String(m.xhrs) }, sinFondo: !!m.sinFondo, paredes: m.paredes ?? 0, mat: m.mat ?? '',
    byMed: !!m.med || !(m.type in MEASURED_KIND), ...(m.med && { med: medForm(m.med) }), ...(m.simple && { simple: Object.fromEntries(Object.entries(m.simple).map(([k, v]) => [k, String(v)])) }), ...(m.desk && { desk: deskForm(m.desk) }),
    door: m.door ? { ancho: m.door.ancho ? String(m.door.ancho) : '', alto: m.door.alto ? String(m.door.alto) : '' } : DOOR_0,
    ...(m.board && { board: m.board }), ...(m.tablas && { tablas: m.tablas }), ...(m.recep && { recep: m.recep }), ...(m.picnic && { picnic: m.picnic }), ...(m.nido && { nido: m.nido }), ...(m.tapiz && { tapiz: m.tapiz }), ...(m.tarima && { tarima: m.tarima }), ...(m.anuncio && { anuncio: m.anuncio }),
    tv: m.tv, propio: undefined, partido: m.partido,
    // `base` y `parts` siempre iguales a lo que se cotiza: si se quedaran los del mueble anterior, se ofrecerían como «sin pasar».
    baseSnap: m.base, base: m.base, servSnap: m.serv, ...(m.serv && { serv: m.serv }), partsSnap: m.parts, parts: m.parts ?? [],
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
/** «Nueva cotización» con algo a medias: se aparta igual que cuando llega otra, con su «Deshacer». */
export function tiraDeNueva(ahora: QuoterDraft, tira: Tira | undefined): Tira | undefined {
  const otras = apartadasDe(tira)
  return ahora.vacio || ahora.clean ? soloApartadas(otras, tira?.origen) : { modo: 'nueva', origen: 'asistente', lugares: [], antes: ahora, ...(otras.length && { apartadas: otras }) }
}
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
  const notas = [...(modo === 'agregado' || modo === 'cambiado' ? (d.notas as string[] | undefined) ?? [] : []), ...(x.nota ? [x.nota] : [])]
  draft.notas = notas.length ? [...new Set(notas)] : undefined
  // Los datos del cliente solo llenan lo que está vacío.
  const c = x.client
  if (c?.nombre && !llano(draft.customer)) draft.customer = c.nombre
  if (c?.telefono && !llano(draft.phone) && (!c.nombre || llano(draft.customer) === llano(c.nombre))) draft.phone = c.telefono
  if (c?.fecha && draft.autoDel !== false) { draft.delivery = fechaTexto(c.fecha); draft.autoDel = false }
  // El resumen de la cocina o del diseño 3D dice siempre lo que lleva ahora; lo que escribió el dueño se queda.
  const b0 = hoy.form.base, b1 = first?.base, suResumen = modo === 'cambiado' && renglon < 0 && !!b1 && CON_MODULOS.includes(b1.key)
  const de3D = suResumen && (x.origen === 'disenador' || x.origen === 'cocina3d')
  if (suResumen) draft.desc = descDe(b0, b1, typeof draft.desc === 'string' ? draft.desc : '', de3D ? x.desc : undefined)
  draft.desc = junta(junta(modo === 'nueva' ? '' : draft.desc, de3D ? undefined : x.desc), c?.cuando && !c.fecha ? `Lo quiere: ${c.cuando}` : undefined)
  draft.tab = 'cotizar'
  return {
    draft,
    tira: { modo, origen: x.origen, entendi: x.entendi ?? (modo === 'cambiado' ? undefined : x.items[0]?.label), cambio: x.cambio, ...(avisos.length && { avisos }), ...(x.vioEnLinea && { vioEnLinea: x.vioEnLinea }), preguntas: x.preguntas, ...(nota && { nota }), lugares: x.items.map((i) => { if (i.kind === 'product') return prodDe.get(i) ?? ''; const n = x.items.filter((y) => y.kind === 'form').indexOf(i); return n > 0 ? otros[n - 1].id! : modo === 'cambiado' ? suId : '*' }), antes: d },
  }
}

/** «Agregar a la anterior»: lo que llegó se suma a lo que se había apartado. `todo` son los productos de la que está en pantalla. */
export function juntarConAnterior(antes: QuoterDraft, todo: QLine[], business: Business): QuoterDraft {
  const { cfg, types, mats, over } = quoterSettings(business)
  const conFlete = todo.map((l) => (l.form.km > 0 && !(l.form.base && precioRef(l.form.base)) ? { ...lineOf(cfg, types, { ...l.form, km: 0 }, mats, over), id: l.id, ...(l.grupo && { grupo: l.grupo }) } : l))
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

// ---------------------------------------------------------------------------------------------------------------------
// El estado del Cotizador: todo lo que hay en pantalla en un solo objeto, y sus cuentas

export const IVA_RATE = 16
// Los que se arman con módulos no llevan los campos de una plantilla.
export { CON_MODULOS, descDe }
export type CutPrefs = { grosor: number; girar: boolean; more?: CutSpec[] }
/** Lo que un borrador de antes traía armado en Bases o en Servicios sin haberlo pasado a la cotización: se ofrece, no se cobra solo. */
export type SinPasar = { base?: BaseState; parts?: Part[] }
export type Estado = {
  f: QuoterF; simple: typeof SIMPLE_0; desk: typeof DESK_0; door: typeof DOOR_0
  /** Cocina, clóset y mueble de TV se cotizan por medidas (o por metro lineal, como antes). */
  byMed: boolean; med: MedForm
  /** Grosor y veta del despiece guardado con la cotización, y los demás muebles del proyecto. */
  cutPrefs?: CutPrefs; withSketch: boolean
  /** Material elegido ('' = el de siempre) y si los demás muebles del proyecto se suman al precio. */
  mat: string; sumMore: boolean
  /** Otros productos ya armados en esta misma cotización (el que se está armando es uno más). */
  lines: QLine[]
  /** La cotización lleva solo lo ya agregado mientras el formulario siga igual que cuando se agregó (su huella); '*' = tomar la huella al pintar. */
  soloKey: string | null
  /** Mover un precio después de «Agregar otro producto» es armar otro mueble; si se regresa como estaba, vuelve a ser el mismo. */
  soloMoved?: { k: keyof QuoterExtras; from: object }
  /** Precio con que está guardada la cotización abierta: se respeta mientras no cambie nada de lo cotizado (su huella). */
  held?: { key: string; cents: number }
  customer: string; phone: string; desc: string; delivery: string
  /** La entrega se pone sola según el trabajo del taller hasta que el dueño la escribe a mano. */
  autoDel: boolean; iva: boolean; quoteId?: string
  board: BoardSpec; tablas: TablasSpec; recep: ReceptionSpec; picnic: PicnicSpec; nido: NidoSpec; tapiz: TapizSpec; tarima: TarimaSpec; anuncio: AnuncioSpec
  /** El mueble con despiece que se cotiza: uno solo. */
  baseSnap?: BaseState
  /** El último servicio que se calculó y el que se cotiza. */
  serv: ServState; servSnap?: ServState
  /** Partidas con un solo total, como se guardaban antes. */
  partsSnap?: Part[]
  sinPasar?: SinPasar
  /** Es un cuerpo de un mueble partido en dos: el precio sale del entero. */
  partido?: Partido
  /** «Mi precio»: lo que el dueño cobraría, y el sugerido de ese momento para avisar si cambia. */
  mine?: { key: string; cents: number; extras: Suggestion[]; sugCents?: number }
  sinFondo: boolean
  paredes: Paredes
  /** Piezas corregidas (2 o 3) o como siempre; y el material y horas que ya son del mueble, para enseñar aparte lo extra. */
  tv?: 2 | 3 | 4 | 5; propio?: Propio
  /** La distancia de la obra antes de un mueble de precio fijo (sin flete). */
  kmAntes?: string
  /** Se fue a editar a su diseñador 3D: lo que regrese es este mismo mueble. Dice cuál (ver `id3D`); los borradores de antes solo `true`. */
  en3D?: boolean | string
  /** El acomodo en hojas que se ve en pantalla. No cuenta como cambio de la cotización. */
  plan?: SavedPlan
  /** Una guardada de antes: su mueble con veta y el liso siguen en las mismas hojas. */
  juntas?: boolean
  /** Las notas de medidas de donde salió: al guardar quedan ligadas a la cotización. */
  notas?: string[]
}
export type Conf = ReturnType<typeof quoterSettings>

/** ¿Lo que trae el borrador usa las piezas corregidas? Lo de antes no lo dice y se queda como estaba; recién abierto, sí. */
const tvDe = (d: QuoterDraft): 2 | 3 | 4 | 5 | undefined => (!d.f ? 5 : d.tv === 2 || d.tv === 3 || d.tv === 4 || d.tv === 5 ? d.tv : undefined)

/** Antes el mueble de Bases y el cotizado eran dos. Si no eran el mismo, manda el cotizado y el otro se ofrece. */
function sinPasarDe(d: QuoterDraft, cfg: QuoterConfig): SinPasar | undefined {
  const ya = pick<SinPasar | undefined>(d, 'sinPasar', undefined)
  if (ya) return ya
  const base = d.base as BaseState | undefined, snap = d.baseSnap as BaseState | undefined, parts = pick<Part[]>(d, 'parts', [])
  const clave = (b?: BaseState) => (b ? stableKey(sinTvBase(b)) : '')
  const otra = !!base?.key && !!base.values && !!base.opts && clave(base) !== clave(snap) && clave(base) !== clave(initialBase(cfg))
  const sueltas = parts.length > 0 && stableKey(parts) !== stableKey((d.partsSnap as Part[] | undefined) ?? [])
  return otra || sueltas ? { ...(otra && { base }), ...(sueltas && { parts }) } : undefined
}

/** Un borrador (de hoy o de antes) como estado: lo que no trae queda como recién abierto. `px`: los precios de hoy del negocio. */
export function leerBorrador(d: QuoterDraft, k: Conf, px: QuoterExtras = {}, servAhora?: ServState): Estado {
  const f = pick<QuoterF>(d, 'f', { ...F0, type: DEFAULT_FORM.type, km: String(DEFAULT_FORM.km) })
  const uno = SERVICES.find((x) => isOn(x.key, k.serv)) ?? SERVICES[0], sv = pick<ServState | undefined>(d, 'serv', servAhora)
  const solo = pick<string | null>(d, 'soloKey', null)
  const e: Estado = {
    f, simple: pick(d, 'simple', SIMPLE_0), desk: pick(d, 'desk', DESK_0), door: pick(d, 'door', DOOR_0), byMed: pick(d, 'byMed', true), med: d.med ? (d.med as MedForm) : MED_0(),
    cutPrefs: pick<CutPrefs | undefined>(d, 'cutPrefs', undefined), withSketch: pick(d, 'withSketch', false), mat: pick(d, 'mat', ''), sumMore: pick(d, 'sumMore', true), lines: pick<QLine[]>(d, 'lines', []),
    soloKey: (() => { try { return solo?.startsWith('{') ? itemKey(JSON.parse(solo) as QuoterForm) : solo } catch { return null } })(), soloMoved: pick<Estado['soloMoved']>(d, 'soloMoved', undefined), held: pick<Estado['held']>(d, 'held', undefined),
    customer: pick(d, 'customer', ''), phone: pick(d, 'phone', ''), desc: pick(d, 'desc', ''), delivery: pick(d, 'delivery', '2 a 3 semanas'), autoDel: pick(d, 'autoDel', true), iva: pick(d, 'iva', false), quoteId: pick<string | undefined>(d, 'quoteId', undefined),
    board: pick(d, 'board', DEFAULT_BOARD), tablas: pick(d, 'tablas', DEFAULT_TABLAS), recep: pick(d, 'recep', DEFAULT_RECEPTION), nido: pick(d, 'nido', DEFAULT_BASE),
    picnic: startSpec(d, 'picnic', DEFAULT_PICNIC, px.picnic), tapiz: startSpec(d, 'tapiz', DEFAULT_TAPIZ, px.tapiz), tarima: startSpec(d, 'tarima', DEFAULT_TARIMA, px.tarima), anuncio: startSpec(d, 'anuncio', DEFAULT_ANUNCIO, px.anuncio),
    baseSnap: pick<BaseState | undefined>(d, 'baseSnap', undefined), serv: sv && SERVICES.some((x) => x.key === sv.key) ? sv : { key: uno.key, values: serviceDefaults(uno) }, servSnap: pick<ServState | undefined>(d, 'servSnap', undefined), partsSnap: pick<Part[] | undefined>(d, 'partsSnap', undefined),
    sinPasar: sinPasarDe(d, k.cfg), partido: pick<Partido | undefined>(d, 'partido', undefined), mine: pick<Estado['mine']>(d, 'mine', undefined), sinFondo: pick(d, 'sinFondo', false), paredes: pick<Paredes>(d, 'paredes', 0), tv: tvDe(d), propio: pick<Propio | undefined>(d, 'propio', undefined), kmAntes: pick<string | undefined>(d, 'kmAntes', undefined), plan: pick<SavedPlan | undefined>(d, 'plan', undefined), en3D: pick<Estado['en3D']>(d, 'en3D', undefined), ...(d.juntas === true && d.quoteId ? { juntas: true } : {}), ...(Array.isArray(d.notas) && { notas: d.notas as string[] }),
  }
  // Los de antes no guardaban el material del puro mueble: se saca de sus piezas.
  if (!e.propio && d.f) e.propio = propioDe({ type: f.type, xmat: num(f.xmat), xhrs: num(f.xhrs), base: e.baseSnap, serv: e.servSnap, parts: e.partsSnap }, k.cfg, k.serv)
  return e
}
/** El estado como se guarda, con los mismos nombres de siempre. `base` y `parts` van iguales a lo que se cotiza. */
export const borradorDe = (e: Estado): QuoterDraft => ({ ...e, base: e.baseSnap, parts: e.partsSnap ?? [] })
/** Lo que cuenta como cambio de la cotización: la entrega que se pone sola y el acomodo en hojas se mueven sin que nadie los toque. */
export const huellaDe = (e: Estado): string => stableKey({ ...borradorDe(e), plan: undefined, en3D: undefined, ...(e.autoDel && { delivery: '' }) })

/** Una cotización guardada como borrador, con lo que se le cambió a mano. `descuentoCents`: lo que ya trae descontado. */
export function draftDeGuardada(business: Business, q: Quote, items: QuoteItem[], c?: Pick<Contact, 'name' | 'phone'>): { draft: QuoterDraft; descuentoCents: number } | undefined {
  const s = q.quoter
  if (!s) return undefined
  const { cfg, over, serv } = quoterSettings(business), g = abrirGuardada(business, q, items)
  // Material y horas del mueble como salen hoy (más sus extras); el precio guardado se respeta aparte (`held`).
  const now = s.base ? { ...todayBase(cfg, { ...s, base: s.base }, over), parts: undefined } : s.parts?.length ? todayParts(cfg, { ...s, parts: s.parts }, over) : { xmat: s.xmat, xhrs: s.xhrs, parts: undefined }
  const was = g.sinPantalla ? undefined : savedPrice(business, q, g.lines, g.more)
  // La de puras líneas trae el flete en sus productos: se enseña la distancia con que se hicieron.
  const km = g.sinPantalla ? Math.max(s.km, ...g.lines.map((l) => l.form.km || 0)) : s.km
  const draft: QuoterDraft = {
    ...draftDeForm({ ...(s as QuoterForm), km, xmat: now.xmat, xhrs: now.xhrs, parts: now.parts }),
    kmAntes: s.kmAntes === undefined ? undefined : String(s.kmAntes),
    propio: s.serv && s.std ? s.std : propioDe({ type: s.type, base: s.base, serv: s.serv, parts: now.parts, xmat: now.xmat, xhrs: now.xhrs }, costsFor(cfg, over, 'otro'), serv),
    mine: s.mine ? { key: learnKey(s), cents: was?.mainCents ?? s.mine.cents, extras: s.mine.extras ?? [], sugCents: s.mine.sugCents } : undefined,
    withSketch: !!s.sketch, sumMore: s.sumMore !== false, lines: g.lines, cutPrefs: s.cut ? { grosor: s.cut.spec.grosor, girar: s.cut.girar, more: g.more } : undefined,
    customer: c && !sinNombrePropio(c.name) ? c.name : '', phone: c?.phone ?? '', desc: s.desc, delivery: s.delivery,
    // Si la entrega se puso sola, sigue al día con la carga del taller; si la escribió el dueño, se respeta.
    autoDel: !!s.deliveryAuto, iva: q.taxRate > 0, quoteId: q.id, soloKey: g.sinPantalla ? '*' : null,
    // Con «Mi precio» el total ya es el del dueño: lo que se respeta es el sugerido de entonces.
    held: !was ? undefined : !s.mine ? { key: '*', cents: was.cents } : s.mine.sugCents ? { key: '*', cents: s.mine.sugCents + was.projectCents } : undefined,
    plan: s.sheetPlan, ...(vaJunta(q, business) && { juntas: true }),
  }
  return { draft, descuentoCents: g.descuentoCents }
}

const suma = (l: ReturnType<typeof projectExtras>) => l.reduce((a, e) => a + e.result.priceCents, 0)
/** Todas las cuentas de lo que hay en pantalla. No guarda nada: el mismo estado da siempre lo mismo. */
export function calcular(e: Estado, k: Conf) {
  const { cfg, types, mats, over } = k, { f, tv, lines, cutPrefs, sumMore, quoteId } = e
  const own = (key: string) => f.type === key && !(key in types)
  // Librero y mueble de baño siempre están (por medidas); los demás, si el negocio tiene ese trabajo.
  const builtin = f.type in BUILTIN_MEASURED && !(f.type in types), medKind = f.type in types || builtin ? MEASURED_KIND[f.type] : undefined, isMed = !!medKind && (e.byMed || builtin)
  const form = formDeBorrador(e, types, mats), d = form.desk, isDesk = own(DESK_KEY)
  const cutSpec: CutSpec | undefined = isDesk && d ? { kind: 'escritorio', largo: d.largo, alto: d.alto, fondo: d.fondo, cajones: d.cajones, puertas: 0, entrepanos: 0, divisiones: 0, grosor: 15, ...(d.retorno && { retorno: d.retorno }), ...(e.sinFondo && { sinFondo: true }), ...(tv && { tv }) }
    : isMed && medKind ? { ...medSpec(medKind, e.med), ...(e.sinFondo && { sinFondo: true }), ...(tv && { tv }) } : undefined
  const type = jobOf(types, form, cfg) ?? Object.values(types)[0]
  const rToday = calcQuote(cfg, types, form, mats, over)
  // Los demás muebles del proyecto (se agregan en «Ajustar el despiece») se cobran aparte, salvo que se pida no sumarlos.
  const moreSpecs = cutSpec ? (cutPrefs?.more ?? []) : [], project = sumMore ? projectExtras(cfg, types, form, moreSpecs, mats, over) : []
  // Una cotización guardada conserva su precio aunque hayan cambiado los costos, hasta que se cambie el mueble o se pida el de hoy.
  const heldKey = heldKeyOf(form, sumMore, moreSpecs)
  const heldCents = quoteId && e.held && (e.held.key === '*' || e.held.key === heldKey) ? e.held.cents - suma(project) : undefined
  const r0 = withMyPrice(rToday, form.q, heldCents), myKey = learnKey(form), my = e.mine?.key === myKey ? e.mine : undefined, r = withMyPrice(r0, form.q, my?.cents)
  const soloNow = itemKey(form), solo = lines.length > 0 && !e.soloMoved && (e.soloKey === '*' || e.soloKey === soloNow)
  // Falta un dato de lo que se está armando: el precio no vale, y no se guarda ni se manda hasta ponerlo.
  // En los muebles con despiece, una medida vacía o mucho más chica de lo normal tampoco se cotiza (la cocina y el diseño 3D llevan las suyas, salvo que el diseño tenga patas de madera).
  const issues = form.base && (!CON_MODULOS.includes(form.base.key) || patasDe(form.base) > 0) ? fieldIssues(form.base, {}, cfg) : {}
  // Lleva patas de madera y no ha dicho si su alto ya las incluye: se cortaría otro mueble. Una guardada que no se ha tocado sigue como estaba.
  const pidePatas = !solo && !!form.base && faltaPatas(form.base) && !(quoteId && (!e.held || heldCents !== undefined))
  const miss = solo ? undefined : Object.values(issues).find((x) => x.level === 'error')?.text ?? r0.error ?? (pidePatas ? 'Contesta si el alto ya incluye las patas' : undefined)
  // El formulario sigue como recién abierto: nadie pidió ese mueble (un paquete agregado así va solo).
  const pristine = !quoteId && !my && f.type === DEFAULT_FORM.type && e.byMed && !e.sinFondo && !e.paredes && !e.mat && !cutPrefs?.more?.length && (Object.keys(F0) as (keyof typeof F0)[]).every((x) => f[x] === F0[x]) && stableKey(e.med) === stableKey(MED_0())
  // Lo respetado contra lo de hoy, con los demás muebles del proyecto: ellos también conservan lo que ya se cobró.
  const precioDado = r0.priceCents + suma(project)
  const precioHoy = rToday.priceCents + (moreSpecs.some((s) => s.cobrado) && sumMore ? suma(projectExtras(cfg, types, form, sinCobrado(moreSpecs), mats, over)) : suma(project))
  const price = (solo ? 0 : r.priceCents + suma(project)) + lines.reduce((a, l) => a + l.priceCents, 0), total = e.iva ? Math.round(price * (1 + IVA_RATE / 100)) : price
  const costos = sumaCostos(r, { project, lines, soloLineas: solo })
  // «Mi precio» se puso para otra cantidad o medidas: se avisa junto al precio (ajustado en proporción, a $50 cerrados).
  const drift = !solo && !!my?.sugCents && my.sugCents !== r0.priceCents
  return {
    form, type, builtin, medKind, isMed, isDesk, cutSpec, moreSpecs, project, heldKey, heldCents, r0, r, myKey, my, soloNow, solo, issues, pidePatas, miss, pristine, precioDado, precioHoy, price, total, costos, drift,
    fijo: form.door ? doorFijo(form.door) : undefined, extra: extrasDe(f, e.propio), shownName: displayName(types, form, cfg),
    driftCents: my?.sugCents ? Math.max(5000, Math.round((my.cents * r0.priceCents) / my.sugCents / 5000) * 5000) : 0,
    hours: (solo ? 0 : r.hours + project.reduce((a, x) => a + x.result.hours, 0)) + lines.reduce((a, l) => a + l.hours, 0),
    varios: solo || lines.length > 0 || project.length > 0, adv: suggestAdvance(total, cfg.anticipo, costos.materialCents),
  }
}
export type Cuentas = ReturnType<typeof calcular>

/** Las piezas de toda la cotización con sus hojas: los mismos renglones, la misma veta y la misma hoja con que las acomoda la obra. */
export type Acomodo = { shop: ShopData; rows: BPiece[]; veta: boolean; planes: ReturnType<typeof planesDe>; /** Un acomodo por tablero distinto: la melamina de 15 no sale de la misma hoja que la madera de 18. */ tableros: (GrupoTablero & { lector: LectorPlan })[] }
export function acomodoDe(business: Business, e: Pick<Estado, 'lines' | 'cutPrefs' | 'juntas'>, form: QuoterForm, solo: boolean, title: string): Acomodo {
  const { cfg, types } = quoterSettings(business), prefs = solo ? undefined : e.cutPrefs
  const f: QuoterForm = solo ? { ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, cub: false } : form
  const shop = formPieces(business, f, e.lines, prefs, solo ? e.lines[0].name : title, e.juntas)
  const at = new Map<string, BPiece>()
  for (const p of shop.pieces) { const x = [p.n, p.l, p.a, p.e, p.mdf ? 1 : 0, p.ranura ? 1 : 0, tablaKey(p.mat)].join('|'), y = at.get(x); if (y) y.q += p.q; else at.set(x, { ...p }) }
  const veta = quoteBases({ quoter: { ...f, lines: e.lines } } as unknown as Quote, cfg).some((b) => b.opts.veta) || formCut(types, f, prefs)?.girar === false
  const rows = [...at.values()], planes = planesDe(rows, cfg, veta), tabs = tablerosDe(rows)
  return { shop, rows, veta, planes, tableros: tabs.map((t) => (tabs.length > 1 ? { ...t, lector: lectorPlan(rows, t.idx, sheetOf(cfg), { veta: t.veta }) } : { ...t, veta, lector: planes.board })) }
}
export type HojasTablero = GrupoTablero & { plan: SheetPlan }
/** Lo que se dibuja con el acomodo guardado, y si ya no hace falta buscar otro mejor. `board`: las hojas de todos los tableros seguidas. */
export function hojasDe(a: Acomodo, plan?: SavedPlan): { board: SheetPlan; mdf: SheetPlan; tableros: HojasTablero[]; listo: boolean } {
  const mdf = a.planes.mdf(plan), ok = (p: SheetPlan) => !p.sheets.length || p.optimo || p.terminado
  const tableros = a.tableros.map(({ lector, ...t }) => ({ ...t, plan: lector(plan) })), [uno] = tableros
  const board = tableros.length > 1 ? { ...uno.plan, sheets: tableros.flatMap((t) => t.plan.sheets), cuts: tableros.flatMap((t) => t.plan.cuts), tooBig: tableros.flatMap((t) => t.plan.tooBig) } : uno?.plan ?? a.planes.board(plan)
  return { board, mdf, tableros, listo: tableros.every((t) => ok(t.plan)) && ok(mdf) }
}
/** Busca un acomodo mejor en segundo plano y lo devuelve como se guarda. Lo que se movió a mano no se toca. */
export async function mejorAcomodo(a: Acomodo, plan?: SavedPlan, signal?: AbortSignal): Promise<SavedPlan | undefined> {
  const h = hojasDe(a, plan), varios = a.tableros.length > 1, slots: PlanSlot[] = []
  for (const [i, t] of a.tableros.entries()) { const ya = h.tableros[i].plan, p = ya.aMano ? ya : await t.lector.mejora(ya, signal); if (p.sheets.length) slots.push({ ...t.lector.paraGuardar(p), ...(varios && { mat: t.key }) }) }
  const mdf = h.mdf.aMano ? h.mdf : await a.planes.mdf.mejora(h.mdf, signal)
  if (signal?.aborted) return undefined
  const [tablero, ...otros] = slots
  return { at: new Date().toISOString(), ...(tablero && { tablero }), ...(mdf.sheets.length && { fondo: a.planes.mdf.paraGuardar(mdf) }), ...(otros.length && { otros }) }
}
/**
 * El mismo acomodo con las piezas en otro orden (se cambió cuál producto está en pantalla): lo que se movió a mano sigue en su
 * lugar. Nada si no hay que cambiarlo o si ya no son las mismas piezas.
 */
export function planEnOtroOrden(antes: Acomodo, ahora: Acomodo, plan?: SavedPlan): SavedPlan | undefined {
  if (!plan) return undefined
  const llave = (p: BPiece) => [p.n, p.l, p.a, p.q, p.e, p.mdf ? 1 : 0, p.ranura ? 1 : 0, tablaKey(p.mat)].join('|'), lugar = new Map(ahora.rows.map((p, i) => [llave(p), i]))
  const pasa = (de: LectorPlan | undefined, a: LectorPlan | undefined) => {
    const p = de?.guardado(plan)
    if (!p || !a) return undefined
    const va = (i: number) => (antes.rows[i] ? lugar.get(llave(antes.rows[i])) : undefined) ?? -1
    const q = { ...p, sheets: p.sheets.map((s) => ({ ...s, placed: s.placed.map((x) => ({ ...x, i: va(x.i) })) })), tooBig: p.tooBig.map(va) }
    return q.tooBig.includes(-1) || q.sheets.some((s) => s.placed.some((x) => x.i < 0)) ? undefined : a.paraGuardar(q)
  }
  if (antes.rows.length !== ahora.rows.length || !antes.rows.every((p) => lugar.has(llave(p)))) return undefined
  const varios = ahora.tableros.length > 1, slots = ahora.tableros.flatMap((t): PlanSlot[] => { const x = pasa(antes.tableros.find((y) => y.key === t.key)?.lector, t.lector); return x ? [{ ...x, ...(varios && { mat: t.key }) }] : [] })
  const [tablero, ...otros] = slots, fondo = pasa(antes.planes.mdf, ahora.planes.mdf)
  return tablero || fondo ? { at: plan.at, ...(tablero && { tablero }), ...(fondo && { fondo }), ...(otros.length && { otros }) } : undefined
}
/** El acomodo que se está viendo, para guardarlo con la cotización. */
export const planDe = (a: Acomodo, plan?: SavedPlan): SavedPlan | undefined => { const p = planGuardado({ ...a.planes, tableros: a.tableros }, plan); return p.tablero || p.fondo ? p : undefined }

/** Una partida que se quedó sin pasar, como trabajo suelto. */
export const formDeParte = (p: Part, km: number, suave = true): QuoterForm => ({ type: 'otro', q: 1, km, suave: p.base?.opts.suave ?? suave, pint: false, cub: false, xmat: p.material, xhrs: p.hours, ...(p.base && { base: p.base }), ...(!p.base && p.serv && { serv: p.serv }) })

// ---------------------------------------------------------------------------------------------------------------------
// Lo que se hace en pantalla: cada acción da solo lo que cambia del estado (y su aviso)

export type Cambio = { pon: Partial<Estado>; msg?: string }
/** Un trabajo suelto para la lista; `nombre` si no trae mueble ni servicio que lo diga. */
export type Trabajo = { form: QuoterForm; nombre?: string }
const NUEVO = { sinFondo: false, paredes: 0, soloKey: null, soloMoved: undefined } as const

/** Lo de pantalla como productos: el mueble con su precio y, en su mismo grupo, los demás de su proyecto. */
export function enPantalla(c: Cuentas, { cfg, types, mats, over }: Conf): QLine[] {
  const main = conId({ ...lineOf(cfg, types, c.form, mats, over), priceCents: c.r.priceCents })
  return [main, ...projectLines(cfg, types, c.form, c.project, mats, over).map((l) => conId(l, main.id))]
}
/** Los productos que suma el precio de ahora, con el que está en pantalla al final. */
export const todoDe = (e: Estado, c: Cuentas, k: Conf): QLine[] => (c.solo || (c.pristine && !e.lines.length) ? e.lines : [...e.lines, ...enPantalla(c, k)])
/** La distancia de la obra: si un mueble de precio fijo la quitó y nadie la movió, vuelve la que estaba. */
export function kmObra(e: Estado, c: Cuentas): string {
  const x = kmSiguiente({ km: num(e.f.km), kmAntes: e.kmAntes === undefined ? undefined : num(e.kmAntes), base: c.solo ? undefined : e.baseSnap, soloLineas: c.solo }, e.lines)
  return x === undefined ? e.f.km : String(x)
}
/** Desde dónde se movió un precio después de «Agregar otro producto» (vacío si quedó como estaba). */
export function movidoDe(e: Estado, que: keyof QuoterExtras, prev: object, next: object): Estado['soloMoved'] {
  if (!e.soloKey || !Object.keys(pricesTouched(que, prev, next)).length) return e.soloMoved
  const from = e.soloMoved?.k === que ? e.soloMoved.from : prev
  return Object.keys(pricesTouched(que, from, next)).length ? { k: que, from } : undefined
}

/** Pone o cambia el mueble con despiece que se cotiza. Uno nuevo lleva las piezas corregidas y empieza sin extras; al que ya estaba se le respetan los dos. */
export function conMueble(e: Estado, c: Cuentas, { cfg }: Conf, st0: BaseState, nuevo = false): Partial<Estado> {
  const st = nuevo ? sellarBase(st0, 5) : e.tv ? sellarBase(st0, e.tv) : sinTvBase(st0)
  const br = calcBase(st, cfg), suyo = { mat: br.material, hrs: br.hours }
  return {
    ...NUEVO, ...(nuevo && { tv: 5 as const, mat: '', partido: undefined, en3D: undefined }), propio: suyo, baseSnap: st, servSnap: undefined, partsSnap: undefined, desc: nuevo ? '' : descDe(e.baseSnap, st, e.desc),
    f: { ...e.f, type: 'otro', q: '1', ...conExtras(suyo, nuevo ? { mat: 0, hrs: 0 } : c.extra), pint: false, cub: false, suave: st.opts.suave },
  }
}
/** Pone un servicio como el trabajo que se cotiza. El mismo servicio conserva lo extra. */
export const conServicio = (e: Estado, c: Cuentas, s: ServState, mat: number, hrs: number): Cambio => ({
  pon: { ...NUEVO, tv: 5, propio: { mat, hrs }, mat: '', desc: '', servSnap: s, baseSnap: undefined, partsSnap: undefined, f: { ...e.f, type: 'otro', q: '1', ...conExtras({ mat, hrs }, e.f.type === 'otro' && e.servSnap?.key === s.key ? c.extra : { mat: 0, hrs: 0 }), pint: false, cub: false } },
  msg: `Listo: ${serviceTitle(s)} en el cotizador. Escribe el cliente y guárdala.`,
})
/** Lo que se eligió en el buscador, recién abierto: nada del anterior (cubierta, pintado, fondo, extras, cantidad) se arrastra. */
export function conElegido(e: Estado, c: Cuentas, k: Conf, v: string): Cambio | undefined {
  const km = kmObra(e, c)
  // La barra / desayunador se cotiza con su despiece (cubierta de 60, base a elegir y repisero).
  const t = TEMPLATES.find((x) => x.key === (v === 'barra' ? v : v.startsWith('base:') ? v.slice(5) : ''))
  if (t) {
    const modulos = CON_MODULOS.includes(t.key), sinFlete = !modulos && !!t.ref
    const pon = conMueble(e, c, k, { ...initialBase(k.cfg), key: t.key, values: defaultValues(t), opts: { ...defaultOpts(k.cfg, t), ...(modulos && { cubierta: t.key === 'cocina' }) }, ...(t.key === 'cocina' && { kitchen: structuredClone(DEFAULT_KITCHEN) }) }, true)
    return {
      pon: { ...pon, f: { ...pon.f!, km: sinFlete ? '0' : km }, kmAntes: !sinFlete ? undefined : num(e.f.km) > 0 ? e.f.km : e.kmAntes },
      msg: modulos ? `Listo: «${t.name}» ya tiene precio con las medidas normales. Cambia ahí mismo sus paredes y sus módulos.` : t.ref ? `Listo: «${t.name}» con tu precio de referencia ($${t.ref.pesos.toLocaleString('es-MX')}), sin flete. Cambia medidas o cajones y el precio se ajusta en proporción.` : `Listo: «${t.name}» ya tiene precio. Cambia las medidas si hace falta, escribe el cliente y guárdala.`,
    }
  }
  if (v.startsWith('base:')) return undefined
  const kind = MEASURED_KIND[v], habia = e.baseSnap || e.servSnap || e.partsSnap
  return { pon: { ...NUEVO, partido: undefined, f: nextF({ ...e.f, km }, v), kmAntes: undefined, tv: 5, propio: undefined, mat: '', ...(habia && { baseSnap: undefined, servSnap: undefined, partsSnap: undefined, desc: '' }), ...(kind && { med: medForm(kind === 'closet' ? CLOSET_CASA : DEFAULT_SPECS[kind]) }) } }
}
/** Lo guardado de antes se arma como siempre hasta que el dueño pide las piezas corregidas. El precio no se mueve. */
export function conCorregidas(e: Estado, c: Cuentas): Cambio {
  const g = sellar(c.form)
  return { pon: { tv: 2, ...(g.base && { baseSnap: g.base }), ...(g.parts && { partsSnap: g.parts }), lines: e.lines.map((l) => ({ ...l, form: sellar(l.form) })) }, msg: 'Listo: ya usa las piezas corregidas. El precio es el mismo; guárdala para que se queden.' }
}
/** Trabajos sueltos (servicios, partidas de antes) como productos, cada uno con su precio. El flete se cobra una sola vez. */
export function lineasDe(e: Estado, c: Cuentas, { cfg, types, mats, over }: Conf, forms: Trabajo[]): QLine[] {
  const ya = e.lines.some((l) => l.form.km > 0) || (!c.solo && !(c.pristine && !e.lines.length) && c.form.km > 0), km = num(kmObra(e, c))
  return forms.map(({ form, nombre }, i) => { const l = lineOf(cfg, types, sellar({ ...form, km: ya || i ? 0 : km }, 5), mats, over); return conId(nombre ? { ...l, name: nombre } : l) })
}
/** El trabajo sin la marca de que es un cuerpo de otro. */
export function sinPartido(f: QuoterForm): QuoterForm { const { partido: _p, ...resto } = f; return resto }
/** Un renglón con su trabajo cambiado. Si su precio lo puso el dueño, se mueve en la misma proporción. */
export function conPrecioDe(l: QLine, form: QuoterForm, { cfg, types, mats, over }: Omit<Conf, 'serv'>): QLine {
  const antes = lineOf(cfg, types, l.form, mats, over).priceCents, otra = lineOf(cfg, types, form, mats, over)
  return { ...l, ...otra, name: l.name, priceCents: enProporcion(l.priceCents, antes, otra.priceCents) }
}
/** Un precio dado contra lo sugerido de antes, llevado a lo sugerido de ahora ($50 cerrados). */
export const enProporcion = (cents: number, antes: number, ahora: number): number => (cents === antes ? ahora : cents <= 0 || antes === ahora ? cents : Math.max(5000, Math.round((cents * ahora) / Math.max(1, antes) / 5000) * 5000))
/** Otro igual a uno de la lista, sin volver a cobrar el flete. */
export function copiaDe(l: QLine, { cfg, types, mats, over }: Conf): QLine {
  // Uno solo de los dos cuerpos de un mueble partido ya no es ese mueble: la copia se cobra como mueble normal.
  if (l.form.partido?.par) l = conPrecioDe(l, sinPartido({ ...l.form, km: 0 }), { cfg, types, mats, over })
  const { mano: _m, grupo: _g, ...otra } = l, precio = (km: number) => lineOf(cfg, types, { ...l.form, km }, mats, over)
  // Solo se le quita el flete si su precio es el de hoy: uno puesto a mano se copia tal cual.
  const sin = l.form.km > 0 && precio(l.form.km).priceCents === l.priceCents ? precio(0) : undefined
  return { ...otra, ...(sin && { priceCents: sin.priceCents, costCents: sin.costCents, materialCents: sin.materialCents, hours: sin.hours, form: sin.form }), id: crypto.randomUUID() }
}
/** Un mueble de precio fijo (el carrito) va sin flete. */
const esFijo = (b?: BaseState) => !!b && !!precioRef(b)
/** Quita un producto. Si era el que llevaba el flete, el flete pasa a lo que queda: la obra sigue igual de lejos. A uno de precio fijo no se le carga: la distancia espera al siguiente. */
export function sinLinea(e: Estado, c: Cuentas, { cfg, types, mats, over }: Conf, i: number): Partial<Estado> {
  const lines = e.lines.filter((_, j) => j !== i), km = e.lines[i].form.km
  if (!(km > 0) || lines.some((l) => l.form.km > 0)) return { lines }
  if (c.solo) {
    const con = linesWithKm(cfg, types, lines.filter((l) => !esFijo(l.form.base)), km, mats, over)
    return con.some((l) => l.form.km > 0) ? { lines: lines.map((l) => (esFijo(l.form.base) ? l : con.shift()!)) } : { lines, ...(lines.length > 0 && { kmAntes: String(km) }) }
  }
  if (c.form.km > 0) return { lines }
  if (esFijo(c.form.base)) return { lines, kmAntes: String(km) }
  // Con un precio ya dado o puesto a mano, lo de pantalla no se mueve.
  return e.held || e.mine ? { lines } : { lines, f: { ...e.f, km: String(km) } }
}
/** Quitar un producto y avisarlo; si su flete pasó a otro, se dice a cuál. */
export function quitarDe(e: Estado, c: Cuentas, k: Conf, i: number): Cambio {
  const pon = sinLinea(e, c, k, i), con = pon.f ? c.shownName : pon.lines!.find((l) => l.form.km > 0 && !e.lines.some((y, j) => j !== i && y.id === l.id && y.form.km > 0))?.name
  return { pon, msg: `Quitaste ${e.lines[i].name.toLowerCase()} de la cotización.${con ? ` El flete que llevaba pasó a ${con.toLowerCase()}.` : ''}` }
}
/**
 * El flete de un mueble partido lo lleva el cuerpo que está en pantalla: así la distancia que se ve es la suya y al cambiarla se
 * mueve, no se cobra otra vez. Lo que sube uno lo baja el otro, aunque su precio lo haya puesto el dueño. `i`: el que pasa a pantalla.
 */
function conFleteAqui(lines: QLine[], i: number, { cfg, types, mats, over }: Conf): QLine[] {
  const u = partidoDe(lines[i].form), o = !u?.par ? -1 : lines.findIndex((x) => { const p = partidoDe(x.form); return p?.par === u.par && p?.cuerpo !== u.cuerpo }), km = lines[o]?.form.km
  if (!(km > 0) || lines[i].form.km > 0) return lines
  const abajo = lines[u!.cuerpo === 'abajo' ? i : o].form, [con, sin] = [km, 0].map((n) => calcQuote(cfg, types, { ...abajo, km: n }, mats, over)), flete = con.priceCents - sin.priceCents
  const lleva = (l: QLine, va: number): QLine => {
    const p = l.form.partido!, mas = va > 0 ? 1 : -1, antes = p.con && (JSON.parse(p.con) as { arriba: object }), deArriba = u!.cuerpo === 'arriba' ? km : 0
    // Los dos siguen de acuerdo: solo cambió quién lleva el flete.
    const partido: Partido = { ...p, ...(p.cuerpo === 'arriba' && { cents: (p.cents ?? 0) + mas * flete }), ...(antes && { con: stableKey({ ...antes, arriba: { ...antes.arriba, km: deArriba } }) }) }
    return { ...l, form: { ...l.form, km: va, partido }, priceCents: l.priceCents + mas * flete, costCents: l.costCents + mas * (con.costCents - sin.costCents) }
  }
  return lines.map((l, j) => (j === i ? lleva(l, km) : j === o ? lleva(l, 0) : l))
}
/** Un renglón de la lista trae mueble que se pueda volver a armar (un producto del inventario, no). */
export const seEdita = (l: QLine) => !(l.form.type === 'otro' && !l.form.base && !l.form.serv && !l.form.parts?.length && !(l.form.xmat > 0) && !(l.form.xhrs > 0))
/** Regresa un producto de la lista a la pantalla para cambiarlo; el que estaba en pantalla toma su lugar y su precio no se mueve. */
export function conLineaEnPantalla(e: Estado, c: Cuentas, k: Conf, i: number): QuoterDraft {
  const aqui = c.solo || (c.pristine && !e.lines.length) ? [] : enPantalla(c, k), todas = conFleteAqui([...e.lines, ...aqui], i, k), lines = [...todas.slice(0, i), ...todas.slice(e.lines.length), ...todas.slice(i + 1, e.lines.length)]
  let l = todas[i]
  // El cuerpo de arriba de un mueble partido abre con su material de hoy y sus extras: si subió una hoja, eso no es un extra.
  const arriba = l.form.partido?.cuerpo === 'arriba' ? l.form.partido : undefined, hoy = arriba && propioDe(l.form, costsFor(k.cfg, k.over, 'otro'))
  if (hoy) l = { ...l, form: { ...l.form, xmat: hoy.mat + (arriba?.extra?.mat ?? 0), xhrs: hoy.hrs + (arriba?.extra?.hrs ?? 0) } }
  const sale = lineOf(k.cfg, k.types, l.form, k.mats, k.over).priceCents
  return { ...borradorDe(e), ...draftDeForm(l.form), lines, mine: sale !== l.priceCents ? { key: learnKey(l.form), cents: l.priceCents, extras: [], sugCents: sale } : undefined }
}
/** Lo que un borrador de antes traía sin pasar: el mismo mueble toma esos cambios; otro mueble o las partidas entran como productos. */
export function conSinPasar(e: Estado, c: Cuentas, k: Conf, business: Pick<Business, 'quoter'>): Cambio {
  const b = e.sinPasar?.base, parts = e.sinPasar?.parts ?? [], limpio = c.pristine && !e.lines.length
  const mismo = !!b && (c.form.base?.key === b.key || (limpio && !parts.length))
  const sueltos: Trabajo[] = [...(b && !mismo ? [{ form: formDeBase(sellarBase(b, 5), business, 0) }] : []), ...parts.map((p) => ({ form: formDeParte(p, 0), ...(!p.base && !p.serv && { nombre: p.name }) }))]
  return {
    pon: { ...(b && mismo && conMueble(e, c, k, b, c.form.base?.key !== b.key)), ...(sueltos.length && { lines: [...e.lines, ...lineasDe(e, c, k, sueltos)], ...((c.solo || limpio) && { soloKey: c.soloNow, soloMoved: undefined }) }), sinPasar: undefined },
    msg: sueltos.length ? `Listo: ${sueltos.length === 1 ? 'quedó como un producto' : `quedaron ${sueltos.length} productos`} en la cotización.` : 'Listo: el mueble ya lleva esos cambios.',
  }
}

/**
 * Lo que se abre al entrar. Una cotización ya guardada y sin cambios no se vuelve a abrir sola: así no se le encima otra sin
 * querer. Si viene algo en camino (asistente), sí se abre tal cual: lo que llega puede ser para cambiarla o sumarle.
 */
export function borradorInicial(businessId: string, llega: boolean, abre: boolean): QuoterDraft {
  if (llega) return loadQuoterDraft(businessId)
  const d = abre ? {} : loadQuoterDraft(businessId)
  return d.quoteId && d.clean ? {} : d
}
/** Lo apartado al entrar. Si la guardada que estaba en pantalla ya no se abrió sola, lo que decía de ella tampoco: solo queda lo que siga a medias. */
export function apartadoInicial(businessId: string, llega: boolean, abre: boolean, d0: QuoterDraft): { tira: Tira; sig?: string } | undefined {
  const a = loadApartado(businessId)
  if (abre && !llega) {
    // Se entró directo a una guardada: lo que había quedado a medias se aparta, no se encima.
    const p = loadQuoterDraft(businessId), t = soloApartadas([...(p.f && p.form && aMedias(p) ? [p] : []), ...apartadasDe(a?.tira)], a?.tira.origen)
    return t && { tira: t }
  }
  if (!a || d0.f || llega) return a
  const t = soloApartadas(apartadasDe(a.tira), a.tira.origen)
  return t && { tira: t, sig: '-' }
}

type En3D = { color?: string; state?: BaseState; enviado?: string; /** De qué cotización (`id3D`) y mueble (`marca3D`) se abrió: si se vuelve a entrar con el mismo, sigue lo que quedó a medias. */ desde?: string }
/** El `state` del enlace al editor 3D desde el Cotizador: allá se sabe que es de ese mueble y a dónde regresar. */
export const DEL_COTIZADOR = { from: '/cotizador', cotizador: true }
const clave3D = (businessId: string, state: BaseState) => `${state.key === DESIGN_KEY ? 'houselite-diseno' : 'houselite-cocina3d'}-${businessId}`
const lee3D = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null') as En3D | null
/** El mismo mueble aunque sus partes tengan otro id (cada vez que uno del catálogo se pasa a piezas salen nuevos). */
const marca3D = (b: BaseState) => stableKey({ ...sinTvBase(b), key: undefined }).replace(/"id":"[^"]*"/g, '')
const sinPasar3D = (h: En3D) => !!h.state && h.enviado !== huella3D(h.state, h.color ?? 'Blanco')

/** De qué cotización es lo que se lleva al 3D: la guardada, o el borrador desde que se abrió ahí. Una nueva no tiene. */
export const id3D = (e: Pick<Estado, 'en3D' | 'quoteId'>): string | undefined => (typeof e.en3D === 'string' ? e.en3D : e.quoteId)
const desde3D = (id: string, b: BaseState) => `${id} ${marca3D(b)}`

/** En el diseñador 3D quedaron cambios de este mismo mueble, de esta misma cotización, que no se han pasado al Cotizador. */
export function pendiente3D(businessId: string, state: BaseState, id: string | undefined): boolean {
  if (!id) return false
  try { const h = lee3D(clave3D(businessId, state)); return !!h?.desde && sinPasar3D(h) && h.desde === desde3D(id, state) } catch { return false }
}
/**
 * Deja el mueble de pantalla abierto en su diseñador 3D (con el color que ya tenía ahí). Si ahí quedaron cambios de este mismo,
 * sigue con ellos; si hay otro que no se ha pasado al Cotizador, antes pregunta.
 */
export function llevarA3D(businessId: string, state: BaseState, id: string, pregunta: () => boolean): boolean {
  const key = clave3D(businessId, state)
  try {
    if (pendiente3D(businessId, state, id)) return true
    const hay = lee3D(key), color = hay?.color ?? 'Blanco'
    if (hay?.state && sinPasar3D(hay) && marca3D(hay.state) !== marca3D(state) && !pregunta()) return false
    localStorage.setItem(key, JSON.stringify({ state, color, enviado: huella3D(state, color), ...(state.key === DESIGN_KEY && { desde: desde3D(id, state) }) } satisfies En3D))
  } catch { return false }
  return true
}
/** Lo que regresa del diseñador 3D después de «Editar en 3D» cambia ese mismo mueble: ni otra cotización ni otro flete. */
export function deVuelta(x: QuoteInbox, e: Estado, form: QuoterForm): QuoteInbox {
  const i = x.items[0]
  if (!e.en3D || !['disenador', 'cocina3d'].includes(x.origen) || i?.kind !== 'form' || i.form.base?.key !== form.base?.key) return x
  return { ...x, accion: 'cambiar', items: [{ ...i, form: { ...i.form, km: form.km } }], avisos: undefined }
}
/** Con una medida mal, las piezas de antes ya no son de este mueble: mejor no enseñar nada que se pueda cortar. */
export const medidasMal = (c: { solo: boolean; issues: Record<string, { level: string }>; miss?: unknown; form: { base?: unknown }; cutSpec?: unknown }) =>
  !c.solo && (Object.values(c.issues).some((x) => x.level === 'error') || (!!c.miss && (!!c.form.base || !!c.cutSpec)))
