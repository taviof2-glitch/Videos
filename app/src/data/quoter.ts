// Cotizador rápido: del costo real del trabajo (material, horas, sueldo, gastos del taller) al precio que conviene cobrar.
// Viene del «Cotizador Houselite» que se hizo como página en claude.ai; aquí cada cotización se guarda como una Cotización de Conta.
import { stamped } from './edits'
import { DEFAULT_PICNIC, PICNIC_PRICES, picnic, picnicSummary, type PicnicSpec } from './picnic'
import { DEFAULT_NIDO, nido, nidoSummary } from './nido'
import { DEFAULT_TAPIZ, TAPIZ_PRICES, tapiz, tapizName, tapizSummary, type TapizSpec } from './tapiz'
import { DEFAULT_TARIMA, TARIMA_PRICES, tarima, tarimaName, tarimaSummary, type TarimaSpec } from './tarima'
import { ANUNCIO_PRICES, DEFAULT_ANUNCIO, anuncio, anuncioName, anuncioSummary, type AnuncioSpec } from './anuncio'
import { PRECIO_NUEVO, sellarBase, sellarSpec, sinTv, sinTvSpec, usableSheet } from './carpentry'
import { createContact, findContactByPhone, getContact, listContacts, updateContact } from './contacts'
import { closetLayout, cutList, deskReturn, edgeMeters, enBancoMed, drawerModules, hasMaletero, outerSides, isKitchen, KIND_LABEL, modules, modulesSummary, projectPieces, type CutSpec, deFabrica, DEFAULT_SPECS, type FurnitureKind } from './cutlist'
import { cualConviene, dosPrecios, type DosPrecios, alacenaPorMetro, bajoPorMetro, baseTitle, baseTitleMm, nombreBase, calcBase, calcBaseOnce, defaultOpts, defaultValues, MDF_SHEET, medidas, precioAlacena, precioRef, sheetOf, templateOf, type BaseState, type BPiece } from './bases'
import { reglaDe, RIEL_DOBLE_J } from './corredizas'
import { closetPorMl, precioCloset, type Closet, type Paredes } from './precioMetro'
import { conTope } from './altos'
import { serviceTitle } from './services'
import { isVanity } from './vanity-sketch'
import { addDays, dayKey, isValidDayKey } from './dates'
import { db } from './db'
import { formatMoney } from './money'
import { stableKey } from './stableKey'
import { cantidad, unitOne } from './quantity'
import { createQuote, DEFAULT_VALIDITY_DAYS, getQuoteItems, quoteLineNet, updateQuote, type QuoteInput, type QuoteItemInput } from './quotes'
import { ACC_PRECIOS, type AccPrecio } from './accesorios'
import type { Business, Contact, Quote, QuoteItem, QuoterSnapshot } from './types'
import './medidoHoy'

/** Lo que cuesta producir y lo que se quiere ganar. Las cantidades en pesos son pesos, no centavos. */
export type QuoterConfig = {
  hoja: number
  fondo: number
  bisS: number
  bisN: number
  corr: number
  jal: number
  pintM2: number
  hPint: number
  cubML: number
  desp: number
  sueldo: number
  gastos: number
  dias: number
  hDia: number
  /** Días de trabajo que tarda en llegar el material antes de empezar una obra. */
  diasSurtir: number
  margen: number
  anticipo: number
  km: number
  /** Escritorio a la medida */
  deskHBase: number
  deskHCajon: number
  deskFaldon: number
  deskCajonM2: number
  deskExtra: number
  deskLista: number
  /** Muebles por medidas (cocina, closet, TV) */
  medHBase: number
  medHM2: number
  medHPuerta: number
  /** Cocina por módulos */
  medHModulo: number
  medModuloExtra: number
  /** Closet */
  tuboML: number
  rielML: number
  cantoML: number
  /** Lo que se cobra por metro: clóset y ropero completos, y cocina con bajos, alacenas y cubierta (0 = por m² y herrajes, como lo demás). */
  closetMl: number
  /** Lo mismo, con sus paredes de melamina, y con paredes y más trabajo. */
  closetPar: number
  closetDif: number
  /** Cajones por metro que lleva el clóset completo. */
  closetCaj: number
  cocinaMl: number
  /** Puertas corredizas (mm): lo que la hoja es más baja que el hueco, lo que pasa de la mitad y lo que el riel es más corto. */
  corrAlto: number
  corrAncho: number
  corrRiel: number
  /** Bases: despiece en mm */
  esp: number
  hojaL: number
  hojaA: number
  sierra: number
  refile: number
  tcD: number
  tcG: number
  pata: number
  sop: number
  tor: number
  piston: number
  hPieza: number
  hCajon: number
  hPuerta: number
  hInst: number
  holgCajon: number
  tapa: number
  clavo: number
  deslz: number
  cubPiedra: number
  cubSolido: number
  tor30: number
  tor17: number
  angulo: number
  push: number
  pataMadera: number
  rueda: number
  /** Estándar del taller: precio de venta por m² de tablero en piezas (0 = cobrar por costo + ganancia). */
  m2Precio: number
  /** Herrajes que ya van incluidos en ese precio, en % del precio; lo que pase se cobra aparte. */
  m2Herr: number
  /** Precio mínimo de un mueble con despiece. */
  m2Min: number
  /** Bases: hoja de MDF crudo para pintar (2.44 × 1.22). */
  hojaMdf: number
  /** Bases: tablero de madera (pino o similar, 2.44 × 1.22 o equivalente). */
  hojaMadera: number
  /** Bases: barniz o tinta para madera, por m². */
  barnizM2: number
  /** Bases: horas de lijado y barniz por m² de madera. */
  hBarniz: number
  /** Tablas de picar: precio por cm² (ancho × largo) según la madera. */
  tablaPino: number
  tablaParota: number
  tablaCedro: number
  /** Tablas de picar redondas: % que se suma. */
  tablaRedonda: number
  /** Mayoreo de tablas: desde cuántas piezas y qué % de descuento (3 escalones). */
  may1Q: number
  may1Pct: number
  may2Q: number
  may2Pct: number
  may3Q: number
  may3Pct: number
  /** Recepciones: tira LED con perfil de aluminio y difusor, por metro. */
  ledML: number
  /** Fuente (transformador) para la tira LED, c/u (una por cada 5 m). */
  ledFuente: number
  /** Horas por metro de LED (ranurar, pegar, cablear). */
  hLed: number
  /** Lambrín (tablillas) para el frente, por m². */
  lambrinM2: number
  /** Horas por m² de lambrín. */
  hLambrin: number
  /** Vidrio de 6 mm con cantos pulidos, por m² (lo surte el vidriero). */
  vidrioM2: number
  /** Espejo de 3 mm, por m². */
  espejoM2: number
  /** Perfil gola de aluminio por metro ($), horas por metro y par de correderas ocultas ($). */
  golaML: number
  hGola: number
  corrOculta: number
  /** Medidas del estilo (mm): luz del frente bajo el perfil L, lo que quita un perfil C, lo que baja la puerta de alacena y el ancho del marco shaker. */
  golaLuz: number
  golaC: number
  golaUnero: number
  shakerMarco: number
  /** Horas que lleva poner un accesorio (cada uno cuenta más o menos según `AccItem.hrs`). */
  hAcc: number
} & Record<AccPrecio, number>

const deAcc = <T,>(fn: (p: { label: string; precio: number }) => T) => Object.fromEntries(Object.entries(ACC_PRECIOS).map(([k, p]) => [k, fn(p)])) as Record<AccPrecio, T>

export const DEFAULT_CONFIG: QuoterConfig = {
  ...deAcc((p) => p.precio), hAcc: 0.5,
  hoja: 1100, fondo: 380, bisS: 32, bisN: 12, corr: 220, jal: 40, pintM2: 220, hPint: 0.8, cubML: 950, desp: 15,
  sueldo: 20000, gastos: 8000, dias: 24, hDia: 9, diasSurtir: 3, margen: 30, anticipo: 50, km: 3.5,
  deskHBase: 4, deskHCajon: 1.5, deskFaldon: 35, deskCajonM2: 0.45, deskExtra: 0, deskLista: 0,
  medHBase: 2, medHM2: 1.2, medHPuerta: 0.5, medHModulo: 0.5, medModuloExtra: 0, tuboML: 120, rielML: 350, cantoML: 8,
  m2Precio: 1000, m2Herr: 20, m2Min: 400,
  closetMl: 6250, closetPar: 7000, closetDif: 7500, closetCaj: 2, cocinaMl: 6750, corrAlto: 50, corrAncho: 50, corrRiel: 5,
  esp: 15, hojaL: 2440, hojaA: 1220, sierra: 2, refile: 0, tcD: 6, tcG: 18, pata: 15, sop: 25, tor: 0.6, piston: 180, hPieza: 0.15, hCajon: 0.6, hPuerta: 0.3, hInst: 1.5, holgCajon: 20, tapa: 0.4, clavo: 0.15, deslz: 4, cubPiedra: 2800, cubSolido: 3500, tor30: 0.4, tor17: 0.25, angulo: 1.5, push: 45, pataMadera: 60, rueda: 35, hojaMdf: 750, hojaMadera: 2400, barnizM2: 160, hBarniz: 0.6, tablaPino: 0.16, tablaParota: 0.2, tablaCedro: 0.2, tablaRedonda: 10, may1Q: 15, may1Pct: 5, may2Q: 50, may2Pct: 10, may3Q: 100, may3Pct: 15, ledML: 180, ledFuente: 350, hLed: 0.4, lambrinM2: 650, hLambrin: 1, vidrioM2: 950, espejoM2: 700, golaML: 280, hGola: 0.5, corrOculta: 520, golaLuz: 24, golaC: 26, golaUnero: 20, shakerMarco: 70,
}

export const CONFIG_LABELS: Record<keyof QuoterConfig, string> = {
  ...deAcc((p) => `${p.label} ($)`), hAcc: 'Horas por accesorio',
  hoja: 'Hoja de melamina ($)', fondo: 'Hoja de fondo 3 mm ($)', bisS: 'Bisagra de cierre suave, c/u ($)', bisN: 'Bisagra normal, c/u ($)',
  corr: 'Par de correderas ($)', jal: 'Jaladera, c/u ($)', pintM2: 'Pintura y sellador por m² ($)', hPint: 'Horas de pintura por m²',
  cubML: 'Cubierta postformada por metro ($)', desp: 'Desperdicio de material (%)', sueldo: 'Sueldo que quieres ganar al mes ($)',
  gastos: 'Gastos fijos del taller al mes ($)', dias: 'Días que trabajas al mes', hDia: 'Horas por día', diasSurtir: 'Días para surtir material (antes de empezar)', margen: 'Ganancia del negocio (%)',
  anticipo: 'Anticipo (%)', km: 'Gasolina por km ($)',
  deskHBase: 'Horas base del escritorio (sin cajones)', deskHCajon: 'Horas por cada cajón (en cualquier mueble)', deskFaldon: 'Alto del faldón trasero (cm)',
  deskCajonM2: 'Melamina por cajón (m²)', deskExtra: 'Material extra por escritorio ($): tornillos, canto, etc.', deskLista: 'Tu precio de lista por escritorio ($, 0 si no tienes)',
  closetMl: 'Clóset empotrado completo, por metro ($; 0 = cobrar por m²)', closetPar: 'Clóset con paredes, por metro ($)', closetDif: 'Clóset con paredes y más difícil, por metro ($)', closetCaj: 'Cajones por metro que ya incluye ese clóset', cocinaMl: 'Cocina por metro ($): bajos, alacenas y cubierta (0 = cobrar por m²)',
  corrAlto: 'Corredizas: la hoja mide menos que el alto del hueco (mm)', corrAncho: 'Corredizas: lo que cada hoja pasa de la mitad del ancho (mm)', corrRiel: 'Corredizas: el riel mide menos que el ancho del hueco (mm)',
  medHBase: 'Horas base por mueble (trazar, armar, instalar)', medHM2: 'Horas por cada m² de melamina', medHPuerta: 'Horas por cada puerta',
  medHModulo: 'Cocina: horas por cada módulo (armar y unir)', medModuloExtra: 'Cocina: material extra por módulo ($): patas, tornillos, uniones',
  tuboML: 'Closet: tubo para colgar, por metro ($, con soportes)', rielML: 'Closet: riel de puertas corredizas, por metro ($)', cantoML: 'Cubrecanto, por metro ($)',
  esp: 'Espesor del tablero (mm)', hojaL: 'Largo de la hoja (mm)', hojaA: 'Ancho de la hoja (mm)', sierra: 'Corte de sierra (mm)', refile: 'Orilla que se refila (mm)',
  tcD: 'Canto delgado, por metro ($)', tcG: 'Canto grueso 2 mm, por metro ($)', pata: 'Pata niveladora, c/u ($)', sop: 'Soporte oculto o colgador, c/u ($)', tor: 'Tornillo 4×50 (estructura), c/u ($)', piston: 'Pistón, c/u ($)',
  hPieza: 'Horas por pieza (cortar, cantear, barrenar)', hCajon: 'Horas por cajón (armar y ajustar)', hPuerta: 'Horas por puerta (bisagras y ajuste)', hInst: 'Horas de instalación por mueble', holgCajon: 'Holgura atrás del cajón (mm)',
  tapa: 'Tapa tornillo, c/u ($)', clavo: 'Clavo de 1" para fondos, c/u ($)', deslz: 'Deslizador 3/4", c/u ($)', cubPiedra: 'Cubierta de piedra por metro ($)', cubSolido: 'Cubierta de superficie sólida por metro ($)',
  m2Precio: 'Tu precio por m² de tablero ($; 0 = cobrar por costo + ganancia)', m2Herr: 'Herrajes, cajones y puertas incluidos en ese precio (% del precio)', m2Min: 'Precio mínimo por mueble ($)',
  tor30: 'Tornillo 4×30 (correderas y jaladeras), c/u ($)', tor17: 'Tornillo 3.5×17 (bisagras y fondos de cajón), c/u ($)', angulo: 'Ángulo de plástico 40×20, c/u ($)', push: 'Push-open, c/u ($)', pataMadera: 'Pata de madera, c/u ($)', rueda: 'Rueda, c/u ($)', hojaMdf: 'Hoja de MDF para pintar ($)', hojaMadera: 'Tablero de madera ($ por hoja de 2.44 × 1.22)', barnizM2: 'Barniz o tinta para madera, por m² ($)', hBarniz: 'Horas de lijado y barniz por m² de madera', tablaPino: 'Tabla de picar de pino, por cm² ($)', tablaParota: 'Tabla de picar de parota, por cm² ($)', tablaCedro: 'Tabla de picar de cedro, por cm² ($)', tablaRedonda: 'Tabla de picar redonda: % que se suma', may1Q: 'Mayoreo 1: desde cuántas piezas', may1Pct: 'Mayoreo 1: % de descuento', may2Q: 'Mayoreo 2: desde cuántas piezas', may2Pct: 'Mayoreo 2: % de descuento', may3Q: 'Mayoreo 3: desde cuántas piezas', may3Pct: 'Mayoreo 3: % de descuento', ledML: 'Tira LED con perfil y difusor, por metro ($)', ledFuente: 'Fuente para tira LED, c/u ($)', hLed: 'Horas por metro de LED', lambrinM2: 'Lambrín (tablillas) por m² ($)', hLambrin: 'Horas por m² de lambrín', vidrioM2: 'Vidrio de 6 mm pulido, por m² ($)', espejoM2: 'Espejo de 3 mm, por m² ($)', golaML: 'Perfil gola de aluminio, por metro ($)', hGola: 'Horas por metro de perfil gola (saque y colocar)', corrOculta: 'Par de correderas ocultas ($)', golaLuz: 'Gola: cuánto se acorta el frente de arriba (mm)', golaC: 'Gola: cuánto quita cada perfil C entre cajones (mm)', golaUnero: 'Gola: cuánto baja la puerta de la alacena (mm)', shakerMarco: 'Shaker: ancho de las tiras del marco (mm)',
}

/** Los accesorios y jaladeras que se le agregan a un mueble en el 3D: empiezan con un precio de referencia. */
export const ACC_COST_KEYS = [...(Object.keys(ACC_PRECIOS) as AccPrecio[]), 'hAcc'] as const satisfies readonly (keyof QuoterConfig)[]

/** Los costos de los muebles que se cotizan por medidas. */
export const MEASURED_COST_KEYS = ['closetMl', 'closetPar', 'closetDif', 'closetCaj', 'cocinaMl', 'corrAlto', 'corrAncho', 'corrRiel', 'medHBase', 'medHM2', 'medHPuerta', 'medHModulo', 'medModuloExtra', 'tuboML', 'rielML', 'cantoML'] as const satisfies readonly (keyof QuoterConfig)[]

/** Los costos de la pestaña Bases (despiece en milímetros). */
export const BASE_COST_KEYS = ['m2Precio', 'm2Herr', 'm2Min', 'esp', 'hojaL', 'hojaA', 'sierra', 'refile', 'tcD', 'tcG', 'pata', 'sop', 'tor', 'piston', 'hPieza', 'hCajon', 'hPuerta', 'hInst', 'holgCajon', 'tapa', 'clavo', 'deslz', 'cubPiedra', 'cubSolido', 'tor30', 'tor17', 'angulo', 'push', 'pataMadera', 'rueda', 'hojaMdf', 'hojaMadera', 'barnizM2', 'hBarniz', 'ledML', 'ledFuente', 'hLed', 'lambrinM2', 'hLambrin', 'vidrioM2', 'espejoM2', 'golaML', 'hGola', 'corrOculta', 'golaLuz', 'golaC', 'golaUnero', 'shakerMarco'] as const satisfies readonly (keyof QuoterConfig)[]

/** Los costos que son del escritorio (van en su propia sección de «Mis costos»). */
export const DESK_COST_KEYS = ['deskHBase', 'deskHCajon', 'deskFaldon', 'deskCajonM2', 'deskExtra', 'deskLista'] as const satisfies readonly (keyof QuoterConfig)[]

/** Costos propios de un trabajo: lo que se pone aquí reemplaza al general solo para ese trabajo. */
export type JobOverrides = Record<string, Partial<QuoterConfig>>

/** Los costos con que se calcula un trabajo: los generales con los propios de ese trabajo encima. */
export const costsFor = (cfg: QuoterConfig, over: JobOverrides | undefined, type: string): QuoterConfig => (over?.[type] && Object.keys(over[type]).length ? { ...cfg, ...over[type] } : cfg)

/** Qué costos se pueden ajustar por trabajo (los de todo el negocio, como sueldo y días, se quedan generales). */
export const PER_JOB_KEYS = ['margen', 'desp', 'hoja', 'fondo', 'bisS', 'bisN', 'corr', 'jal', 'cubML', 'pintM2', 'hPint'] as const satisfies readonly (keyof QuoterConfig)[]

/** Lo que lleva cada trabajo por unidad (metro, pieza o m²). */
export type JobType = {
  n: string
  u: string
  /** hojas de melamina */ h: number
  /** hojas de fondo */ f: number
  /** bisagras */ b: number
  /** pares de correderas */ c: number
  /** jaladeras */ j: number
  /** material directo ($) */ m: number
  /** horas de trabajo */ hr: number
  /** m² de frente (para la pintura) */ fr: number
  /** 1 si lleva cubierta */ cub: number
  /** tu precio de lista por unidad ($), 0 si no tienes */ lista: number
  /** 1 si el trabajo ya es de pintura */ pint?: number
  /** metros de cubierta por unidad (1 si no se indica) */ cubM?: number
  /** Precio por el estándar del taller (m² de tablero), por unidad; sin él, costo + ganancia. */ precio?: number
}

export const JOB_FIELDS: Record<Exclude<keyof JobType, 'n' | 'u' | 'cub' | 'pint' | 'cubM' | 'precio'>, string> = {
  h: 'Hojas melamina', f: 'Hojas fondo', b: 'Bisagras', c: 'Pares correderas', j: 'Jaladeras', m: 'Material directo $', hr: 'Horas', fr: 'm² de frente', lista: 'Tu precio lista $',
}

export const DEFAULT_TYPES: Record<string, JobType> = {
  cocina_inf: { n: 'Cocina – muebles bajos', u: 'metros lineales', h: 1.3, f: 0.4, b: 4, c: 1, j: 2, m: 0, hr: 8, fr: 0.75, cub: 1, lista: 6000 },
  cocina_sup: { n: 'Cocina – alacenas', u: 'metros lineales', h: 0.9, f: 0.4, b: 4, c: 0, j: 2, m: 0, hr: 6, fr: 0.6, cub: 0, lista: 6000 },
  closet: { n: 'Closet', u: 'metros lineales', h: 1.7, f: 1, b: 6, c: 1, j: 2, m: 0, hr: 9, fr: 2.2, cub: 0, lista: 6000 },
  tv: { n: 'Mueble de TV', u: 'metros lineales', h: 0.8, f: 0.3, b: 2, c: 1, j: 2, m: 0, hr: 6, fr: 0.5, cub: 0, lista: 0 },
  barra: { n: 'Barra / mostrador', u: 'metros lineales', h: 1.1, f: 0.3, b: 2, c: 0, j: 0, m: 0, hr: 6, fr: 1, cub: 1, lista: 0 },
  puerta: { n: 'Puerta', u: 'piezas', h: 0, f: 0, b: 0, c: 0, j: 0, m: 2200, hr: 10, fr: 4, cub: 0, lista: 4800 },
  rest: { n: 'Pintura / restauración', u: 'm²', h: 0, f: 0, b: 0, c: 0, j: 0, m: 60, hr: 1.5, fr: 1, cub: 0, lista: 0, pint: 1 },
  otro: { n: 'Otro a la medida', u: 'piezas', h: 0, f: 0, b: 0, c: 0, j: 0, m: 0, hr: 0, fr: 0, cub: 0, lista: 0 },
}

/** Los costos del negocio con los valores iniciales de lo que no se ha cambiado. */
/** Materiales que vienen de fábrica en Servicios (se cambian o quitan en Costos). */
export const DEFAULT_MATS: Mat[] = [{ n: 'MDF para pintar', hoja: 750 }, { n: 'Madera (tablero)', hoja: 2400 }]

/** Un material con su precio por hoja (melamina de color, MDF…). El de siempre es la «hoja de melamina» de los costos. */
export type Mat = { n: string; hoja: number }

export function quoterSettings(business: Pick<Business, 'quoter'>): { cfg: QuoterConfig; types: Record<string, JobType>; mats: Mat[]; serv: import('./services').ServConfig; over: JobOverrides } {
  const saved = business.quoter
  const types = saved?.types && Object.keys(saved.types).length ? saved.types : structuredClone(DEFAULT_TYPES)
  // «Otro a la medida» siempre existe: ahí llegan los muebles de Bases (material y horas ya calculados).
  return { cfg: { ...DEFAULT_CONFIG, ...saved?.cfg, ...(saved?.cfg?.esp === 16 && { esp: 15 }) }, types: 'otro' in types ? types : { ...types, otro: DEFAULT_TYPES.otro }, mats: saved?.mats ?? DEFAULT_MATS, serv: saved?.serv ?? {}, over: saved?.over ?? {} }
}

export { PRICES_STALE_DAYS, pricesAgeDays } from './quoterPrices'

/** Anticipo sugerido: el porcentaje del negocio, pero nunca menos que el material (para no poner de tu bolsa). */
export function suggestAdvance(totalCents: number, pct: number, materialCents = 0): { cents: number; coversMaterial: boolean } {
  const byPct = Math.round((totalCents * pct) / 100)
  const mat = Math.min(totalCents, Math.ceil(materialCents / 10000) * 10000)
  return materialCents > byPct ? { cents: mat, coversMaterial: true } : { cents: byPct, coversMaterial: false }
}

/** Costos que no pueden quedar en 0: con ellos se divide o se saca el precio (hoja, sueldo, tiempo del mes, medida de la hoja). */
export const REQUIRED_COSTS = ['hoja', 'sueldo', 'dias', 'hDia', 'hojaL', 'hojaA', 'esp'] as const satisfies readonly (keyof QuoterConfig)[]

/** Los costos que no se pueden guardar así: lo que no es un número, lo negativo y los obligatorios en 0. */
export function badCosts(cfg: QuoterConfig): (keyof QuoterConfig)[] {
  const required: readonly string[] = REQUIRED_COSTS
  const keys = [...new Set([...(Object.keys(cfg) as (keyof QuoterConfig)[]), ...REQUIRED_COSTS])]
  return keys.filter((k) => {
    const v = cfg[k] as number | undefined
    if (required.includes(k)) return !(typeof v === 'number' && Number.isFinite(v) && v > 0)
    return v !== undefined && (!Number.isFinite(v) || v < 0)
  })
}

export async function saveQuoterSettings(businessId: string, cfg: QuoterConfig, types: Record<string, JobType>, mats?: Mat[], serv?: import('./services').ServConfig, over?: JobOverrides): Promise<void> {
  const bad = badCosts(cfg)
  if (bad.length) throw new Error(`Revisa este número: ${bad.map((k) => CONFIG_LABELS[k] ?? k).join(', ')}.`)
  const old = (await db.business.get(businessId))?.quoter
  const list = (mats ?? old?.mats ?? []).filter((m) => m.n.trim() && m.hoja > 0).map((m) => ({ n: m.n.trim(), hoja: m.hoja }))
  const services = serv ?? old?.serv
  const own = Object.fromEntries(Object.entries(over ?? old?.over ?? {}).filter(([, v]) => v && Object.keys(v).length))
  await db.business.update(businessId, { quoter: { ...(old?.extras && { extras: old.extras }), ...(old?.diasNo?.length && { diasNo: old.diasNo }), pricedAt: new Date().toISOString(), cfg, types, ...(list.length && { mats: list }), ...(services && { serv: services }), ...(Object.keys(own).length && { over: own }) }, updatedAt: new Date().toISOString() })
}

/**
 * Precios de los trabajos con cotizador propio (mesa de picnic, tapizados, tarima y anuncios): viven en el negocio para
 * que el mismo mueble salga al mismo precio en los dos teléfonos y entren al respaldo. Solo precios: las medidas no.
 */
export type QuoterExtras = { picnic?: Partial<PicnicSpec>; tapiz?: Partial<TapizSpec>; tarima?: Partial<TarimaSpec>; anuncio?: Partial<AnuncioSpec> }
const EXTRA_KEYS = { picnic: PICNIC_PRICES, tapiz: TAPIZ_PRICES, tarima: TARIMA_PRICES, anuncio: ANUNCIO_PRICES } as const satisfies Record<keyof QuoterExtras, object>

/** Solo las llaves de precio de cada trabajo (lo demás, como medidas o texto, se descarta). */
export function pricesOnly(x: { [K in keyof QuoterExtras]?: object }): QuoterExtras {
  const out: Record<string, object> = {}
  for (const k of Object.keys(EXTRA_KEYS) as (keyof QuoterExtras)[]) {
    const v = x[k]
    if (!v || typeof v !== 'object') continue
    const kept = Object.fromEntries(Object.entries(v).filter(([kk, vv]) => kk in EXTRA_KEYS[k] && vv !== undefined && vv !== null))
    if (Object.keys(kept).length) out[k] = kept
  }
  return out as QuoterExtras
}

/** Solo los precios que cambiaron entre dos versiones del mismo trabajo (cambiar una medida no guarda ningún precio). */
export function pricesTouched<K extends keyof QuoterExtras>(k: K, prev: object, next: object): QuoterExtras {
  const old = prev as Record<string, unknown>
  return pricesOnly({ [k]: Object.fromEntries(Object.entries(next).filter(([kk, v]) => old[kk] !== v)) })
}

/** Guarda en el negocio los precios de esos trabajos (se suman a los que ya hay). */
export async function saveQuoterExtras(businessId: string, x: { [K in keyof QuoterExtras]?: object }): Promise<void> {
  const patch = pricesOnly(x)
  if (!Object.keys(patch).length) return
  await db.transaction('rw', db.business, async () => {
    const old = (await db.business.get(businessId))?.quoter
    const extras: QuoterExtras = { ...old?.extras }
    for (const k of Object.keys(patch) as (keyof QuoterExtras)[]) (extras as Record<string, object>)[k] = { ...old?.extras?.[k], ...patch[k] }
    await db.business.update(businessId, { quoter: { ...old, extras }, updatedAt: new Date().toISOString() })
  })
}

const EXTRA_FACTORY: Record<keyof QuoterExtras, Record<string, unknown>> = EXTRA_KEYS

/**
 * Los precios que quedaron solo en un teléfono y sí hay que subir, precio por precio: los distintos a los de fábrica que el
 * negocio no tenga (o tenga como de fábrica). Lo que el negocio ya tiene propio manda.
 */
export function localToUpload(saved: QuoterExtras | undefined, local: { [K in keyof QuoterExtras]?: object }): QuoterExtras {
  const out: Record<string, object> = {}
  for (const [k, prices] of Object.entries(pricesOnly(local)) as [keyof QuoterExtras, object][]) {
    const has = (saved?.[k] ?? {}) as Record<string, unknown>
    const factory = EXTRA_FACTORY[k]
    const own = Object.fromEntries(Object.entries(prices).filter(([kk, v]) => v !== factory[kk] && (has[kk] === undefined || has[kk] === factory[kk])))
    if (Object.keys(own).length) out[k] = own
  }
  return out as QuoterExtras
}

/** Sube al negocio los precios que solo estaban en este teléfono, comparando con lo que hay guardado en ese momento. */
export async function mergeLocalExtras(businessId: string, local: { [K in keyof QuoterExtras]?: object }): Promise<void> {
  await db.transaction('rw', db.business, async () => {
    await saveQuoterExtras(businessId, localToUpload((await db.business.get(businessId))?.quoter?.extras, local))
  })
}

/** «MM-DD» (cada año) o «AAAA-MM-DD» (un solo día). */
export const isOffDay = (s: string) => /^\d{2}-\d{2}$/.test(s) ? isValidDayKey(`2024-${s}`) : isValidDayKey(s)

/** Guarda los días que no se trabaja (vacaciones, fiestas del pueblo): la fecha de entrega los brinca. */
export async function saveOffDays(businessId: string, days: string[]): Promise<void> {
  const list = [...new Set(days.map((d) => d.trim()).filter(isOffDay))].sort()
  await db.transaction('rw', db.business, async () => {
    const { diasNo: _old, ...rest } = (await db.business.get(businessId))?.quoter ?? {}
    await db.business.update(businessId, { quoter: { ...rest, ...(list.length && { diasNo: list }) }, updatedAt: new Date().toISOString() })
  })
}

/** Closet sencillo abierto con tubos (medidas en cm); el material y las horas salen del despiece de Bases. */
export type SimpleCloset = { ancho: number; alto: number; fondo: number; tubos: number; repisas: number }
export const SIMPLE_KEY = 'closet_sencillo'
export const DEFAULT_SIMPLE: SimpleCloset = { ancho: 90, alto: 210, fondo: 50, tubos: 2, repisas: 0 }
export const simpleSummary = (s: SimpleCloset) => `${s.ancho} × ${s.alto} × ${s.fondo} cm, ${s.tubos === 1 ? '1 tubo' : `${s.tubos} tubos`}${s.repisas ? `, ${s.repisas === 1 ? '1 repisa' : `${s.repisas} repisas`}` : ''}`

/** El closet sencillo como mueble de Bases (mm). */
export function simpleState(s: SimpleCloset, cfg: QuoterConfig = DEFAULT_CONFIG): BaseState {
  const t = templateOf(SIMPLE_KEY)
  return { key: SIMPLE_KEY, values: { ...defaultValues(t), ancho: s.ancho * 10, alto: s.alto * 10, fondo: s.fondo * 10, tubos: s.tubos, repisas: s.repisas }, opts: defaultOpts(cfg, t) }
}
export function simpleJob(s: SimpleCloset, cfg: QuoterConfig = DEFAULT_CONFIG): JobType {
  const r = calcBase(simpleState(s, cfg), cfg)
  return { n: 'Closet sencillo abierto', u: 'piezas', h: 0, f: 0, b: 0, c: 0, j: 0, m: r.material, hr: r.hours, fr: 0, cub: 0, lista: 0, ...(r.precio != null && { precio: r.precio }) }
}

/** Escritorio a la medida (medidas en cm). */
export type DeskSpec = { largo: number; fondo: number; alto: number; cajones: number; /** En L: largo del retorno (cm) desde la esquina; 0 o vacío = recto. */ retorno?: number }
export const DESK_KEY = 'escritorio'

/** Puerta: se cobra por pieza sin medida; con la medida del vano se ve si lleva fijo. */
export const DOOR_KEY = 'puerta'
/** Lo que cubre una hoja de puerta normal (cm). Lo que pase de aquí se tapa con un fijo. */
export const DOOR_STD = { ancho: 100, alto: 240 }
/** Medida del vano (cm). Un 0 = esa medida no se dio (se toma como normal). */
export type DoorSpec = { ancho: number; alto: number }
export type DoorFijo = { /** cm que se pasa de ancho (fijo lateral). */ lado: number; /** cm que se pasa de alto (fijo de arriba). */ arriba: number; /** Medidas de cada fijo en cm, [ancho, alto]. */ lateral?: [number, number]; superior?: [number, number]; /** m² de fijo por puerta. */ m2: number }
/** Qué fijos lleva un vano: lateral si pasa de 1.00 m de ancho y de arriba (a todo lo ancho) si pasa de 2.40 m de alto. */
export function doorFijo(d: DoorSpec): DoorFijo {
  const ancho = d.ancho > 0 ? d.ancho : DOOR_STD.ancho
  const alto = d.alto > 0 ? d.alto : DOOR_STD.alto
  const lado = Math.max(0, Math.round((ancho - DOOR_STD.ancho) * 10) / 10)
  const arriba = Math.max(0, Math.round((alto - DOOR_STD.alto) * 10) / 10)
  const lateral: [number, number] | undefined = lado > 0 ? [lado, Math.min(alto, DOOR_STD.alto)] : undefined
  const superior: [number, number] | undefined = arriba > 0 ? [ancho, arriba] : undefined
  return { lado, arriba, ...(lateral && { lateral }), ...(superior && { superior }), m2: ((lateral ? lateral[0] * lateral[1] : 0) + (superior ? superior[0] * superior[1] : 0)) / 1e4 }
}
export function doorSummary(d: DoorSpec): string {
  const fj = doorFijo(d)
  const parts = [fj.lateral && `fijo lateral de ${fj.lateral[0]} × ${fj.lateral[1]} cm`, fj.superior && `fijo de arriba de ${fj.superior[0]} × ${fj.superior[1]} cm`].filter(Boolean)
  const vano = d.ancho > 0 && d.alto > 0 ? `vano de ${d.ancho} × ${d.alto} cm` : d.ancho > 0 ? `vano de ${d.ancho} cm de ancho` : d.alto > 0 ? `vano de ${d.alto} cm de alto` : ''
  return [vano, parts.length ? `con ${parts.join(' y ')}` : ''].filter(Boolean).join(' ')
}
/** Suma el fijo al precio de la puerta: se cobra por m² igual que la puerta (su precio entre los 2.4 m² de una hoja normal). */
function withDoorFijo(r: QuoterResult, d: DoorSpec): QuoterResult {
  const k = doorFijo(d).m2 / ((DOOR_STD.ancho * DOOR_STD.alto) / 1e4)
  if (!(k > 0) || !(r.priceCents > 0)) return r
  const add = Math.ceil((r.priceCents * k) / 5000) * 5000
  const up = (c: number) => Math.round(c * (1 + add / r.priceCents))
  const priceCents = r.priceCents + add
  const costCents = up(r.costCents)
  return { ...r, priceCents, costCents, materialCents: up(r.materialCents), laborCents: up(r.laborCents), shopCents: up(r.shopCents), profitCents: priceCents - costCents, hours: r.hours * (1 + add / r.priceCents), perUnitCents: r.perUnitCents ? Math.round(r.perUnitCents * (priceCents / r.priceCents)) : 0, advanceCents: up(r.advanceCents), fijoCents: add }
}

/** Barra de recepción en Cotizar: mismas opciones y mismo cálculo que el mueble «recepcion» de Bases (medidas en cm). */
export const RECEPTION_KEY = 'barra_recepcion'
/** Mesa de picnic de madera maciza (por personas). */
export const PICNIC_KEY = 'mesa_picnic'
/** Base de cama con individual que se saca y cajones. */
export const NIDO_KEY = 'base_nido'
/** Muebles tapizados de madera sólida (sillas, periquera, sillón, bancas, cabecera). */
export const TAPIZ_KEY = 'tapizado'
/** Muebles de madera de tarima (bancas, sillón, mesas, jardinera, cabecera). */
export const TARIMA_KEY = 'tarima'
/** Anuncios y logos con luz LED (placa con luz, letras 3D, caja de luz, neón). */
export const ANUNCIO_KEY = 'anuncio'
export type ReceptionSpec = { largo: number; alto: number; fondo: number; retorno: number; cajoneras: number; cajones: number; led: number; lambrin: boolean }
export const DEFAULT_RECEPTION: ReceptionSpec = { largo: 240, alto: 110, fondo: 60, retorno: 0, cajoneras: 1, cajones: 3, led: 1, lambrin: true }
export const LED_LABEL = ['Sin luz', 'Abajo del frente', 'Abajo del frente y bajo la cubierta alta']

/** El mueble de Bases que corresponde (mm), con «cuántos iguales» = la cantidad. */
export function receptionState(r: ReceptionSpec, cfg: QuoterConfig, q = 1, suave = true, tv?: 2 | 3 | 4 | 5): import('./bases').BaseState {
  const t = templateOf('recepcion')
  const s: BaseState = {
    key: 'recepcion',
    values: { ...defaultValues(t), ancho: r.largo * 10, alto: r.alto * 10, fondo: r.fondo * 10, retorno: r.retorno * 10, cajoneras: r.cajoneras, cajones: r.cajones, led: r.led, lambrin: r.lambrin ? 1 : 0 },
    opts: { ...defaultOpts(cfg, t), suave, iguales: Math.max(1, Math.round(q || 1)) },
  }
  return tv ? sellarBase(s, tv) : s
}

export const receptionSummary = (r: ReceptionSpec) => `${r.retorno > 0 ? `en L de ${r.largo} × ${r.retorno} cm` : `recta de ${r.largo} cm`}, ${r.alto} cm de alto, ${r.fondo} de fondo, ${r.cajoneras ? `${r.cajoneras} cajonera${r.cajoneras > 1 ? 's' : ''} de ${r.cajones} cajones` : 'sin cajonera'}${r.led ? `, luz LED ${r.led === 2 ? 'abajo y bajo la cubierta' : 'abajo del frente'}` : ''}${r.lambrin ? ', frente de lambrín' : ''}`

/** Tablas de picar: precio directo por cm² de madera (ancho × largo, con el mango si lleva), no por costo. */
export const BOARD_KEY = 'tabla_picar'
export const BOARD_COST_KEYS = ['tablaPino', 'tablaParota', 'tablaCedro', 'tablaRedonda', 'may1Q', 'may1Pct', 'may2Q', 'may2Pct', 'may3Q', 'may3Pct'] as const satisfies readonly (keyof QuoterConfig)[]
export type BoardWood = 'pino' | 'parota' | 'cedro'
export const BOARD_WOOD_LABEL: Record<BoardWood, string> = { pino: 'Pino', parota: 'Parota', cedro: 'Cedro' }
export type BoardSpec = { madera: BoardWood; ancho: number; largo: number; redonda: boolean; mango: boolean; mangoLargo: number }
export const DEFAULT_BOARD: BoardSpec = { madera: 'pino', ancho: 25, largo: 35, redonda: false, mango: false, mangoLargo: 12 }

/** Precio de una tabla (centavos): cm² × precio de la madera; redonda suma su %; con mango cuenta el largo con todo y mango. */
export function boardUnitCents(cfg: Pick<QuoterConfig, 'tablaPino' | 'tablaParota' | 'tablaCedro' | 'tablaRedonda'>, b: BoardSpec): number {
  const rate = b.madera === 'parota' ? cfg.tablaParota : b.madera === 'cedro' ? cfg.tablaCedro : cfg.tablaPino
  const largo = Math.max(0, b.largo) + (b.mango ? Math.max(0, b.mangoLargo) : 0)
  const area = Math.max(0, b.ancho) * largo
  const pesos = area * rate * (b.redonda ? 1 + cfg.tablaRedonda / 100 : 1)
  return Math.round(pesos) * 100
}

/** Descuento de mayoreo (%) según cuántas piezas: el escalón más alto que se alcanza. */
export function wholesalePct(cfg: Pick<QuoterConfig, 'may1Q' | 'may1Pct' | 'may2Q' | 'may2Pct' | 'may3Q' | 'may3Pct'>, q: number): number {
  const tiers: [number, number][] = [[cfg.may1Q, cfg.may1Pct], [cfg.may2Q, cfg.may2Pct], [cfg.may3Q, cfg.may3Pct]]
  return tiers.filter(([from, pct]) => from > 0 && pct > 0 && q >= from).reduce((best, [, pct]) => Math.max(best, pct), 0)
}

// ── Tablas de melamina sueltas (cortadas a la medida, sin ser mueble): se cobran por m² como el estándar ───────────
export const TABLAS_KEY = 'tablas_melamina'
/** Una tabla: medidas en cm y canto en el orden largo 1, largo 2, ancho 1, ancho 2 (`D` delgado, `G` grueso, `-` sin). */
export type Tabla = { n: string; largo: number; ancho: number; q: number; e: string }
export type TablasSpec = { tablas: Tabla[] }
export const DEFAULT_TABLAS: TablasSpec = { tablas: [{ n: 'Tabla', largo: 60, ancho: 30, q: 1, e: '----' }] }
const okTabla = (t: Tabla) => t.largo > 0 && t.ancho > 0 && t.q > 0
/** m² de tablero, metros de canto, material ($), horas y precio por el estándar del m². */
export function tablasCalc(spec: TablasSpec, cfg: QuoterConfig, hoja = cfg.hoja): { m2: number; piezas: number; cantoM: number; materialPesos: number; horas: number; precio?: number } {
  const ts = spec.tablas.filter(okTabla)
  const m2 = ts.reduce((a, t) => a + (t.q * t.largo * t.ancho) / 10_000, 0)
  const piezas = ts.reduce((a, t) => a + t.q, 0)
  const cantoM = ts.reduce((a, t) => a + (t.q * ((t.e[0] && t.e[0] !== '-' ? t.largo : 0) + (t.e[1] && t.e[1] !== '-' ? t.largo : 0) + (t.e[2] && t.e[2] !== '-' ? t.ancho : 0) + (t.e[3] && t.e[3] !== '-' ? t.ancho : 0))) / 100, 0)
  const sheetM2 = ((cfg.hojaL || 2440) * (cfg.hojaA || 1220)) / 1_000_000
  const materialPesos = (m2 / sheetM2) * hoja * (1 + cfg.desp / 100) + cantoM * cfg.cantoML
  const horas = piezas * cfg.hPieza
  const precio = m2 > 0 ? m2Standard(cfg, m2, 0) : undefined
  return { m2, piezas, cantoM, materialPesos, horas, ...(precio != null && { precio }) }
}
export const tablasSummary = (t: TablasSpec) => { const ts = t.tablas.filter(okTabla); const n = ts.reduce((a, x) => a + x.q, 0); return `${n} ${n === 1 ? 'tabla' : 'tablas'}: ${ts.map((x) => `${x.q > 1 ? `${x.q} × ` : ''}${x.largo} × ${x.ancho} cm`).join(', ')}` }
/** Las tablas como piezas del despiece (mm; el largo siempre el lado mayor). */
export function tablasPieces(t: TablasSpec): import('./bases').BPiece[] {
  return t.tablas.filter(okTabla).map((x) => {
    const l = Math.round(x.largo * 10), a = Math.round(x.ancho * 10)
    const e = (x.e || '----').padEnd(4, '-')
    return l >= a ? { n: x.n.trim() || 'Tabla', l, a, q: Math.round(x.q), e } : { n: x.n.trim() || 'Tabla', l: a, a: l, q: Math.round(x.q), e: e[2] + e[3] + e[0] + e[1] }
  })
}

export const boardSummary = (b: BoardSpec) => `${BOARD_WOOD_LABEL[b.madera]}, ${b.ancho} × ${b.largo} cm${b.mango ? ` + mango de ${b.mangoLargo} cm` : ''}${b.redonda ? ', redonda' : ''}`
export const DEFAULT_DESK: DeskSpec = { largo: 120, fondo: 60, alto: 75, cajones: 2 }

/** m² que rinde una hoja de 1.22 × 2.44 m. */
const SHEET_M2 = 2.98

/**
 * Lo que lleva un escritorio según sus medidas y cajones (por pieza):
 * cubierta, dos costados y faldón trasero de melamina; cada cajón suma su caja y frente, un fondo, un par de correderas y una jaladera.
 */
export function deskJob(d: DeskSpec, cfg: QuoterConfig = DEFAULT_CONFIG): JobType {
  const l = Math.max(0, d.largo) / 100
  const f = Math.max(0, d.fondo) / 100
  const a = Math.max(0, d.alto) / 100
  const n = Math.max(0, Math.round(d.cajones))
  // En L: otra cubierta, un costado más y su faldón; se lleva la mitad más de las horas base.
  const r = deskReturn(d) / 100
  const body = l * f + 2 * f * a + l * (Math.max(0, cfg.deskFaldon) / 100) + (r > 0 ? r * f + f * a + r * (Math.max(0, cfg.deskFaldon) / 100) : 0)
  const drawers = n * Math.max(0, cfg.deskCajonM2)
  const precio = cfg.deskLista > 0 ? undefined : m2Standard(cfg, body + drawers, n * (cfg.corr + cfg.jal) + Math.max(0, cfg.deskExtra) + n * Math.max(0, cfg.deskHCajon) * hourCost(cfg))
  return {
    ...(precio != null && { precio }),
    n: r > 0 ? 'Escritorio en L' : 'Escritorio', u: 'piezas',
    h: (body + drawers) / SHEET_M2, f: (n * 0.4 * f) / SHEET_M2, b: 0, c: n, j: n, m: Math.max(0, cfg.deskExtra),
    hr: Math.max(0, cfg.deskHBase) * (r > 0 ? 1.5 : 1) + Math.max(0, cfg.deskHCajon) * n, fr: l * f + 2 * f * a + n * 0.08 + (r > 0 ? r * f + f * a : 0), cub: 0, lista: Math.max(0, cfg.deskLista),
  }
}

export const deskSummary = (d: DeskSpec) => `${d.largo} × ${d.fondo} × ${d.alto} cm, ${deskReturn(d) > 0 ? `en L con retorno de ${d.retorno} cm, ` : ''}${d.cajones === 0 ? 'sin cajones' : d.cajones === 1 ? '1 cajón' : `${d.cajones} cajones`}`

/** Los trabajos de la lista que también se pueden cotizar por medidas, y qué mueble del despiece les toca. */
export const MEASURED_KIND: Record<string, FurnitureKind> = { cocina_inf: 'bajo', cocina_sup: 'alacena', closet: 'closet', tv: 'tv', barra: 'barra', librero: 'librero', bano: 'bano' }
/** Muebles por medidas que siempre están en la lista aunque el negocio no tenga un trabajo con esa clave (como el escritorio). */
export const BUILTIN_MEASURED: Record<string, string> = { librero: 'Librero a la medida', bano: 'Mueble de baño a la medida' }

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

/** «180 × 45 × 40 cm, 2 puertas, 1 entrepaño» (lo que es cero no se menciona). */
export function medSummary(s: CutSpec): string {
  const parts = [`${s.largo} × ${s.alto} × ${s.fondo} cm`]
  const mods = modulesSummary(s)
  if (mods) parts.push(mods)
  if (s.kind === 'closet') {
    // En el closet cajones y entrepaños son por torre.
    const { n, ancho, libre } = closetLayout(s)
    parts.push(`${plural(n, 'torre', 'torres')} de ${ancho} cm${libre > 0 ? ` y ${libre} cm libres` : ''}`)
    const each = n > 1 ? ' por torre' : ''
    if (s.puertas > 0) parts.push(`${plural(s.puertaTipo === 'corrediza' ? Math.max(2, s.puertas) : s.puertas, 'puerta', 'puertas')} ${s.puertaTipo === 'corrediza' ? 'corredizas' : 'abatibles'}`)
    if (s.cajones > 0) parts.push(plural(s.cajones, 'cajón', 'cajones') + each)
    if (s.entrepanos > 0) parts.push(plural(s.entrepanos, 'entrepaño', 'entrepaños') + each)
    if ((s.tubos ?? 0) > 0) parts.push(plural(s.tubos!, 'tubo', 'tubos'))
    parts.push(hasMaletero(s) ? s.aparte && conTope(s.tv) ? 'maletero aparte con sus puertas' : 'con maletero' : 'sin maletero')
    parts.push(outerSides(s) === 0 ? 'empotrado' : plural(outerSides(s), 'costado exterior', 'costados exteriores'))
    return parts.join(', ')
  }
  // En cocina por módulos las cantidades son por módulo, y los cajones van solo en algunos.
  const each = mods ? ' por módulo' : ''
  if (s.puertas > 0) parts.push(plural(s.puertas, 'puerta', 'puertas') + each)
  if (s.cajones > 0) parts.push(plural(s.cajones, 'cajón', 'cajones') + (mods ? ` en ${plural(drawerModules(s), 'módulo', 'módulos')}` : ''))
  const marco = enBancoMed(s)
  if (marco) parts.push(drawerModules(s) ? 'los de puertas solo con su marco' : 'solo marco y puertas')
  if (s.entrepanos > 0 && !marco) parts.push(plural(s.entrepanos, 'entrepaño', 'entrepaños') + each)
  if (s.divisiones > 0 && !marco) parts.push(plural(s.divisiones, 'división', 'divisiones') + each)
  return parts.join(', ')
}

/**
 * Lo que lleva un mueble según sus medidas (por pieza). El material sale del mismo despiece que se corta:
 * m² de melamina y de fondo, bisagras por puerta según su alto, una corredera por cajón y una jaladera por puerta y cajón.
 */
/**
 * El estándar del taller para un mueble de melamina: tanto por m² de tablero; herrajes y trabajo de cajones y puertas
 * van incluidos hasta el tope y lo que pase se suma a costo + ganancia. `undefined` si el estándar está apagado.
 */
export function m2Standard(cfg: QuoterConfig, m2: number, fino: number): number | undefined {
  if (!(cfg.m2Precio > 0)) return undefined
  const base = m2 * cfg.m2Precio
  return Math.max(cfg.m2Min, base + (1 + cfg.margen / 100) * Math.max(0, fino - (base * cfg.m2Herr) / 100))
}
const hourCost = (cfg: QuoterConfig) => (cfg.sueldo + cfg.gastos) / (cfg.dias * cfg.hDia || 1)

export function measuredJob(spec: CutSpec, cfg: QuoterConfig = DEFAULT_CONFIG, base?: JobType): JobType {
  // El dinero sale del despiece de siempre, aunque se corte con las piezas corregidas (hasta que el dueño acepte el precio nuevo).
  const pieces = cutList(PRECIO_NUEVO.has(`med:${spec.kind}`) ? spec : sinTvSpec(spec))
  const m2 = (pick: (name: string, material: string) => boolean) => pieces.filter((p) => pick(p.name, p.material)).reduce((a, p) => a + p.qty * p.largo * p.ancho, 0) / 10_000
  const area = m2((_, material) => material === 'melamina')
  // Se cuentan del despiece: en cocina hay puertas y cajones en cada módulo.
  const count = (prefix: string) => pieces.filter((p) => p.name.startsWith(prefix)).reduce((a, p) => a + p.qty, 0)
  const puertas = count('Puerta')
  const cajones = count('Frente de cajón')
  const door = pieces.find((p) => p.name.startsWith('Puerta'))
  // Las corredizas van en riel, sin bisagras.
  const sliding = pieces.some((p) => p.name.startsWith('Puerta corrediza'))
  const hinges = door && !sliding ? (door.largo <= 100 ? 2 : door.largo <= 160 ? 3 : 4) : 0
  const tubeMeters = pieces.filter((p) => p.material === 'tubo').reduce((a, p) => a + (p.qty * p.largo) / 100, 0)
  const fronts = m2((name) => name.startsWith('Puerta') || name.startsWith('Frente de cajón'))
  const mods = isKitchen(spec.kind) ? modules(spec).length : 0
  const metros = Math.max(0, spec.largo) / 100
  const direct = edgeMeters(pieces) * Math.max(0, cfg.cantoML) + mods * Math.max(0, cfg.medModuloExtra) + tubeMeters * Math.max(0, cfg.tuboML) + (sliding ? metros * Math.max(0, cfg.rielML) : 0)
  // Con precio de lista por metro manda la lista (se compara abajo); sin lista, el estándar por m².
  const precio = base?.lista ? undefined : m2Standard(cfg, area, puertas * hinges * cfg.bisS + cajones * cfg.corr + (puertas + cajones) * cfg.jal + direct + (cajones * Math.max(0, cfg.deskHCajon) + puertas * Math.max(0, cfg.medHPuerta)) * hourCost(cfg))
  return {
    ...(precio != null && { precio }),
    n: base?.n ?? KIND_LABEL[spec.kind], u: 'piezas',
    h: area / SHEET_M2, f: m2((_, material) => material === 'fondo') / SHEET_M2, b: puertas * hinges, c: cajones, j: puertas + cajones, m: direct,
    hr: Math.max(0, cfg.medHBase) + area * Math.max(0, cfg.medHM2) + puertas * Math.max(0, cfg.medHPuerta) + cajones * Math.max(0, cfg.deskHCajon) + mods * Math.max(0, cfg.medHModulo),
    fr: fronts || (metros * Math.max(0, spec.alto)) / 100, cub: base?.cub ?? (spec.kind === 'bajo' ? 1 : 0), cubM: metros,
    // El precio de lista de estos trabajos es por metro lineal.
    lista: (base?.lista ?? 0) * metros,
  }
}

/** Lo que cuesta por unidad lo que lleva un trabajo (melamina de siempre, herrajes y horas), sin pintura, cubierta ni extras. */
const unitCost = (t: JobType, cfg: QuoterConfig, o: { suave?: boolean; sinFondo?: boolean }) =>
  t.h * cfg.hoja * (1 + cfg.desp / 100) + (o.sinFondo ? 0 : t.f * cfg.fondo) + t.b * (o.suave ? cfg.bisS : cfg.bisN) + t.c * cfg.corr + t.j * cfg.jal + t.m + t.hr * hourCost(cfg)

/**
 * Por medidas de un trabajo con precio por metro (cocina, clóset): queda amarrado al precio por metro de la lista.
 * El mueble de fábrica sale igual por medidas que por metro, y otras medidas u opciones se mueven en proporción a su costo.
 */
export function anchoredJob(spec: CutSpec, cfg: QuoterConfig, base: JobType | undefined, o: { suave?: boolean; sinFondo?: boolean; conBajos?: true } = {}): JobType {
  // Un clóset que él quiso cobrar por material: sus m² con su ganancia, sin la lista por metro.
  if (spec.kind === 'closet' && spec.cobro === 'material' && conTope(spec.tv)) return porMaterial(spec, cfg, base)
  const t = measuredJob(spec, cfg, base)
  const nuevo = (spec.tv ?? 0) >= 3 ? precioMedidas(spec, cfg, o) : undefined
  // Ya se cobra con el precio por metro de «Mis costos»: el de la lista de antes no viene al caso.
  if (nuevo != null) return { ...t, precio: nuevo, lista: 0 }
  if (t.precio != null || !base?.lista || base.u !== 'metros lineales') return t
  const std = spec.tv ? sellarSpec(deFabrica(spec.kind, spec.tv)) : deFabrica(spec.kind)
  const ref = unitCost(measuredJob(std, cfg, base), cfg, o)
  if (!(ref > 0)) return t
  const k = (unitCost(base, cfg, o) * std.largo) / 100 / ref
  return { ...t, precio: unitCost(t, cfg, o) * k * (1 + cfg.margen / 100) }
}

export type DosDeForm = DosPrecios & { /** Cotizado solo por metro: lo de material es un aproximado y para cobrarlo así se piden sus medidas. */ aprox?: true }
/** El clóset de pantalla cobrado de las dos formas, para enseñárselas al dueño; nada si no es un clóset. */
export function dosPreciosDe(f: QuoterForm, cfg: QuoterConfig): DosDeForm | undefined {
  if (f.type === 'otro') return f.base && dosPrecios(f.base, cfg)
  if (f.type !== 'closet' || !conTope(f.tv) || !(closetPorMl(cfg) > 0)) return undefined
  const o = { suave: f.suave, sinFondo: f.sinFondo }
  const de = (s: CutSpec, va: 'metro' | 'material'): DosPrecios | undefined => {
    const metro = precioMedidas(s, cfg, o), material = porMaterial(s, cfg).precio, paredes = closetDeMedidas(s).paredes ?? 0
    return metro && material ? { metro: a50(metro), material: a50(material), va, mejor: cualConviene(metro, material), paredes } : undefined
  }
  if (f.med) return de({ ...f.med, tv: f.tv, ...(f.sinFondo && { sinFondo: true }) }, f.med.cobro ?? 'metro')
  // Solo se saben sus metros: el clóset completo de ese largo, de 2.40 de alto.
  const largo = Math.round(f.q * 1000) / 10, torres = Math.max(1, Math.round(largo / 120))
  if (!(largo >= 40)) return undefined
  const x = de({ ...DEFAULT_SPECS.closet, tv: f.tv, largo, alto: 240, divisiones: torres - 1, puertas: Math.max(1, Math.round(largo / 60)), cajones: Math.max(1, Math.round((cfg.closetCaj * largo) / 100 / torres)), costados: f.paredes ? 2 : 0, ...(f.paredes === 2 && { dificil: true }), ...(f.sinFondo && { sinFondo: true }) }, 'metro')
  const metro = a50(closetPorMl(cfg, f.paredes ?? 0) * f.q)
  return x && { ...x, metro, mejor: cualConviene(metro, x.material), aprox: true }
}
const porMaterial = (spec: CutSpec, cfg: QuoterConfig, base?: JobType): JobType => measuredJob(spec, cfg, base && { ...base, lista: 0 })
/** Un closet por medidas como lo ve la cuenta por metro (en el despiece, cajones y entrepaños van por torre). */
export function closetDeMedidas(s: CutSpec): Closet {
  const { n } = closetLayout(s)
  return { ancho: s.largo * 10, alto: s.alto * 10, fondo: s.fondo * 10, puertas: Math.max(0, Math.round(s.puertas || 0)), corrediza: s.puertaTipo === 'corrediza', cajones: n * Math.max(0, Math.round(s.cajones || 0)), repisas: n * Math.max(0, Math.round(s.entrepanos || 0)), tubos: s.tubos ?? 0, sinFondo: s.sinFondo, ...(conTope(s.tv) && { paredes: outerSides(s) ? (s.dificil ? 2 : 1) : 0 }) }
}

const a50 = (x: number) => Math.ceil(x / 50 - 1e-9) * 50
/** Una alacena suelta de ese largo (cm), de una pieza y con su despiece: el mismo precio por medidas, por metro y con despiece exacto. */
function alacenaSuelta(cfg: QuoterConfig, s: Pick<CutSpec, 'largo' | 'alto' | 'fondo' | 'puertas' | 'entrepanos'>): number {
  return precioAlacena(cfg, { ancho: s.largo * 10, alto: s.alto * 10, fondo: s.fondo * 10, puertas: s.puertas, repisas: s.entrepanos })
}

/** Precio de lo nuevo por medidas que se cobra por metro (clóset, bajos y alacenas de cocina); nada si va como siempre. */
function precioMedidas(spec: CutSpec, cfg: QuoterConfig, o: { suave?: boolean; sinFondo?: boolean; conBajos?: true }): number | undefined {
  if (spec.kind === 'closet') return precioCloset({ ...closetDeMedidas(spec), ...(o.sinFondo && { sinFondo: true }) }, cfg)
  if (!isKitchen(spec.kind) || !(cfg.cocinaMl > 0) || !(spec.largo > 0) || !(spec.alto > 0) || !(spec.fondo > 0)) return undefined
  const costo = (s: CutSpec, cubierta = 0) => unitCost(measuredJob(s, cfg, { ...DEFAULT_TYPES.cocina_inf, cub: cubierta, lista: 0 }), cfg, o)
  if (spec.kind === 'alacena') {
    // Los módulos con cajones cuestan más que los de puertas: se suma esa diferencia, con su ganancia.
    const cajones = drawerModules(spec) ? (1 + cfg.margen / 100) * Math.max(0, costo(spec) - costo({ ...spec, cajones: 0 })) : 0
    // En una cocina con sus bajos se cobra módulo por módulo, para que la cocina completa valga su precio por metro.
    if (o.conBajos) return modules(spec).reduce((a, w) => a + a50(alacenaSuelta(cfg, { ...spec, largo: w })), 0) + cajones
    // Suelta: su despiece. Si se pidió partirla en más módulos de los que hacen falta, lo que cuesten de más.
    const n = modules(spec).length, normal = modules({ kind: spec.kind, largo: spec.largo }).length
    const en = (k: number) => k * alacenaSuelta(cfg, { ...spec, largo: spec.largo / k })
    return alacenaSuelta(cfg, spec) + (n > normal ? en(n) - en(normal) : 0) + cajones
  }
  const metro = bajoPorMetro(cfg)!
  // El de siempre en ese mismo largo vale su precio por metro; con otras medidas, cajones o repisas, en proporción a su costo.
  const ref = costo({ ...DEFAULT_SPECS.bajo, largo: spec.largo, tv: spec.tv })
  return ref > 0 ? (metro * spec.largo * costo(spec)) / ref / 100 : undefined
}

/** El trabajo que se cotiza: uno de la lista (por metro o por medidas) o el escritorio a la medida. */
export function jobOf(types: Record<string, JobType>, f: Pick<QuoterForm, 'type' | 'desk' | 'med' | 'simple' | 'tapiz' | 'tarima' | 'anuncio'> & Partial<Pick<QuoterForm, 'q' | 'suave' | 'sinFondo' | 'tv' | 'conBajos' | 'paredes'>>, cfg: QuoterConfig = DEFAULT_CONFIG): JobType | undefined {
  if (f.type === RECEPTION_KEY && !types[RECEPTION_KEY]) return { n: 'Barra de recepción', u: 'piezas', h: 0, f: 0, b: 0, c: 0, j: 0, m: 0, hr: 0, fr: 0, cub: 0, lista: 0, pint: 1 }
  if (f.type === TAPIZ_KEY && !types[TAPIZ_KEY]) return { n: tapizName(f.tapiz ?? DEFAULT_TAPIZ), u: 'piezas', h: 0, f: 0, b: 0, c: 0, j: 0, m: 0, hr: 0, fr: 0, cub: 0, lista: 0, pint: 1 }
  if (f.type === ANUNCIO_KEY && !types[ANUNCIO_KEY]) return { n: anuncioName(f.anuncio ?? DEFAULT_ANUNCIO), u: 'piezas', h: 0, f: 0, b: 0, c: 0, j: 0, m: 0, hr: 0, fr: 0, cub: 0, lista: 0, pint: 1 }
  if (f.type === TARIMA_KEY && !types[TARIMA_KEY]) return { n: tarimaName(f.tarima ?? DEFAULT_TARIMA), u: 'piezas', h: 0, f: 0, b: 0, c: 0, j: 0, m: 0, hr: 0, fr: 0, cub: 0, lista: 0, pint: 1 }
  if (f.type === NIDO_KEY && !types[NIDO_KEY]) return { n: 'Base de cama', u: 'piezas', h: 0, f: 0, b: 0, c: 0, j: 0, m: 0, hr: 0, fr: 0, cub: 0, lista: 0, pint: 1 }
  if (f.type === PICNIC_KEY && !types[PICNIC_KEY]) return { n: 'Mesa de picnic', u: 'piezas', h: 0, f: 0, b: 0, c: 0, j: 0, m: 0, hr: 0, fr: 0, cub: 0, lista: 0, pint: 1 }
  if (f.type === TABLAS_KEY && !types[TABLAS_KEY]) return { n: 'Tablas de melamina', u: 'juegos', h: 0, f: 0, b: 0, c: 0, j: 0, m: 0, hr: 0, fr: 0, cub: 0, lista: 0, pint: 1 }
  if (f.type === BOARD_KEY && !types[BOARD_KEY]) return { n: 'Tabla de picar', u: 'piezas', h: 0, f: 0, b: 0, c: 0, j: 0, m: 0, hr: 0, fr: 0, cub: 0, lista: 0, pint: 1 }
  if (f.type === DESK_KEY && !types[DESK_KEY]) return deskJob(f.desk ?? DEFAULT_DESK, cfg)
  if (f.type === SIMPLE_KEY && !types[SIMPLE_KEY]) return simpleJob(f.simple ?? DEFAULT_SIMPLE, cfg)
  if (isMeasured(types, f)) return anchoredJob(f.med!, cfg, types[f.type], f)
  const metro = (f.tv ?? 0) >= 3 ? precioPorMetro(f.type, cfg, f.conBajos ? undefined : f.q, conTope(f.tv) ? f.paredes : undefined) : undefined
  if (metro != null && types[f.type]?.u === 'metros lineales') return { ...types[f.type], precio: metro, lista: 0 }
  return perMetre(types, f.type, cfg) ?? types[f.type]
}

/** «Por metro» de lo nuevo: clóset completo, muebles de abajo de cocina (la cubierta se suma aparte) y alacenas. `metros`: los de una alacena suelta, que vale su despiece. */
function precioPorMetro(key: string, cfg: QuoterConfig, metros?: number, paredes?: Paredes): number | undefined {
  if (key === 'closet') return closetPorMl(cfg, paredes) || undefined
  if (!(cfg.cocinaMl > 0)) return undefined
  return key === 'cocina_inf' ? bajoPorMetro(cfg) : key !== 'cocina_sup' ? undefined : metros && metros > 0 ? alacenaSuelta(cfg, { ...DEFAULT_SPECS.alacena, largo: Math.round(metros * 1000) / 10 }) / metros : alacenaPorMetro(cfg)
}

/**
 * Por metro (rápido) de un mueble sin precio de lista que también se cotiza por medidas (TV, barra): vale lo mismo que su
 * mueble de fábrica por medidas (estándar por m²), repartido por metro, para que los dos caminos den el mismo precio.
 * Los que tienen lista (cocina, closet) siguen a costo + ganancia, como el Cotizador Houselite original.
 */
function perMetre(types: Record<string, JobType>, key: string, cfg: QuoterConfig): JobType | undefined {
  const t = types[key]
  const kind = MEASURED_KIND[key]
  if (!t || !kind || t.lista || t.u !== 'metros lineales' || !(cfg.m2Precio > 0)) return undefined
  const spec = deFabrica(kind)
  const full = measuredJob(spec, cfg, t)
  const metros = spec.largo / 100
  if (full.precio == null || !(metros > 0)) return undefined
  return { ...t, precio: full.precio / metros }
}

/** Si ese trabajo se está cotizando por medidas. */
export const isMeasured = (types: Record<string, JobType>, f: Pick<QuoterForm, 'type' | 'med'>) => !!f.med && f.type in MEASURED_KIND && (f.type in types || f.type in BUILTIN_MEASURED)

export type QuoterForm = {
  /** El mueble no lleva fondo trasero. */
  sinFondo?: boolean
  /** 2 = piezas corregidas (`sellar`, en carpentry.ts); 3 = mueble nuevo, además con el precio por metro (`nuevo`). Sin esto, lo de siempre. */
  tv?: 2 | 3 | 4 | 5
  /** Alacenas de una cocina que lleva sus bajos (paquete, casa, proyecto): por metro, para que la cocina completa valga su precio. Suelta, vale su despiece. */
  conBajos?: true
  /** Clóset por metro: con sus paredes (1), o con paredes y más trabajo (2). Sin esto, empotrado. */
  paredes?: 1 | 2
  /** Material elegido (nombre en la lista de materiales). */
  mat?: string
  /** Tabla de picar (cm). */
  board?: BoardSpec
  /** Tablas de melamina sueltas (cm). */
  tablas?: TablasSpec
  /** Barra de recepción (cm). */
  recep?: ReceptionSpec
  desk?: DeskSpec
  /** Puerta: medida del vano, por si lleva fijo. */
  door?: DoorSpec
  /** Mesa de picnic: personas, tablas y precios de la madera. */
  picnic?: import('./picnic').PicnicSpec
  /** Base con individual que se saca y cajones. */
  nido?: import('./nido').NidoSpec
  /** Mueble tapizado: tipo, medidas y precios de tela, espuma y madera. */
  tapiz?: import('./tapiz').TapizSpec
  /** Mueble de madera de tarima. */
  tarima?: import('./tarima').TarimaSpec
  /** Anuncio o logo con LED. */
  anuncio?: import('./anuncio').AnuncioSpec
  /** Medidas del mueble, si se cotiza por medidas. */
  med?: CutSpec
  /** Mueble de la pestaña Bases que se pasó al cotizador. */
  base?: import('./bases').BaseState
  /** Es la mitad de un mueble más grande que la hoja: el precio sigue saliendo del mueble entero. */
  partido?: Partido
  /** Closet sencillo abierto (cm). */
  simple?: SimpleCloset
  serv?: import('./services').ServState
  parts?: import('./services').Part[]
  type: string
  q: number
  km: number
  suave: boolean
  pint: boolean
  cub: boolean
  xmat: number
  xhrs: number
}

/**
 * Un mueble partido en dos cuerpos para que quepa en la hoja. Regla única: mientras los dos estén, suman lo que el mueble entero.
 * El de abajo (o cada mitad, si se partió a lo ancho) sabe armar el entero: cada medida es la suya por `veces`, más `suma`.
 * El de arriba va como producto aparte con su parte del precio ya fija (`cents`). Los pone de acuerdo `cuadrarCuerpos` (ui/cotizador/cuerpos.ts).
 */
export type Partido = {
  /** De qué mueble es (el de Bases o el tipo por medidas): si se cambia por otro, ya no cuenta. */
  clave: string
  /** 2 = dos iguales, uno junto al otro; 1 = uno encima del otro. */
  veces: 1 | 2
  suma: Record<string, number>
  /** Lo que llevaba el mueble entero de lo que se cuenta (puertas, cajones…): con menos por mitad nunca se cobran más de las que lleva. */
  van?: Record<string, number>
  /** Lo que ya cobra el cuerpo de arriba, sin flete. */
  menosCents: number
  /** Une a los dos cuerpos, aunque uno esté en pantalla y otro en la lista. A lo ancho no lleva: las dos mitades son un solo producto. */
  par?: string; cuerpo?: 'abajo' | 'arriba'
  /** En el de arriba: cómo lo lee el cliente («Ropero: cuerpo de arriba»). */
  nombre?: string
  /** En el de arriba: su parte del precio del entero. */
  cents?: number
  /** Qué tanto del precio le toca al de arriba (0 a 1). */
  parte?: number
  /** Material y horas de más que se le pusieron al de arriba (cajones, extras): también son del mueble entero. */
  mas?: { mat: number; hrs: number }
  /** Los extras escritos a mano en el de arriba (van dentro de `mas`). */
  extra?: { mat: number; hrs: number }
  /** Cómo estaban los dos la última vez que se pusieron de acuerdo. */
  con?: string
}
export const clavePartido = (f: Pick<QuoterForm, 'type' | 'base'>): string => (f.base ? `base:${f.base.key}` : f.type)
/** Lo de partido que sí cuenta: si el mueble ya es otro, no. */
export const partidoDe = (f: QuoterForm): Partido | undefined => (f.partido?.clave === clavePartido(f) ? f.partido : undefined)
/** Cuántos iguales son. */
const cuantos = (f: QuoterForm): number => Math.max(1, Math.round((f.base ? f.base.opts.iguales : f.q) || 1))
/** El mueble entero de uno partido en dos, con `n` enteros. */
function enteroDe(f: QuoterForm, p: Partido, n: number, cfg: QuoterConfig): QuoterForm | undefined {
  const junta = <T extends object>(v: T): T => ({ ...v, ...Object.fromEntries(Object.entries(p.suma).map(([k, mas]) => {
    const x = (v as Record<string, number>)[k] || 0
    return [k, Math.max(0, x * p.veces + mas, p.van?.[k] === undefined ? 0 : Math.min(x * p.veces, p.van[k]))]
  })) }), mas = p.mas ?? { mat: 0, hrs: 0 }
  if (f.base) {
    const { base } = f, todo = { ...base, values: junta(base.values), opts: { ...base.opts, iguales: n } }, a = calcBaseOnce(base, cfg), b = calcBaseOnce(todo, cfg)
    return { ...f, partido: undefined, base: todo, xmat: b.material + Math.max(0, f.xmat - a.material) + mas.mat, xhrs: b.hours + Math.max(0, f.xhrs - a.hours) + mas.hrs }
  }
  // Los que van por medidas las llevan en centímetros.
  return f.med && { ...f, partido: undefined, med: junta(f.med), q: n, xmat: f.xmat + mas.mat, xhrs: f.xhrs + mas.hrs }
}
/** Lo que cuesta el mueble entero de uno partido (sin restar lo que cobra el cuerpo de arriba). A lo ancho, la mitad que sobra va como mueble normal. */
export function precioEntero(cfg0: QuoterConfig, types: Record<string, JobType>, f: QuoterForm, mats: Mat[] = [], over?: JobOverrides): number | undefined {
  const p = partidoDe(f), hay = cuantos(f), n = p ? Math.floor(hay / p.veces) : 0
  if (!p || p.cuerpo === 'arriba' || n < 1) return undefined
  const cfg = costsFor(cfg0, over, 'otro'), todo = enteroDe(f, p, n, cfg)
  if (!todo) return undefined
  let sobra = 0
  if (hay % p.veces) {
    const base = f.base && { ...f.base, opts: { ...f.base.opts, iguales: 1 } }, uno = base && calcBaseOnce(base, cfg)
    sobra = calcRaw(cfg0, types, { ...f, partido: undefined, km: 0, q: 1, ...(base && uno ? { base, xmat: uno.material, xhrs: uno.hours } : { xmat: 0, xhrs: 0 }) }, mats, over).priceCents
  }
  return calcRaw(cfg0, types, todo, mats, over).priceCents + sobra
}

export const DEFAULT_FORM: QuoterForm = { type: 'cocina_inf', q: 3, km: 5, suave: true, pint: false, cub: true, xmat: 0, xhrs: 0 }

const cents = (pesos: number) => Math.round(pesos * 100)

export type QuoterResult = {
  priceCents: number
  costCents: number
  materialCents: number
  /** Tu sueldo por las horas del trabajo. */
  laborCents: number
  /** Gastos fijos del taller por esas horas, más la gasolina. */
  shopCents: number
  profitCents: number
  hours: number
  perUnitCents: number
  advanceCents: number
  withPaint: boolean
  withTop: boolean
  /** Tablas: % de mayoreo aplicado y el precio por pieza sin descuento. */
  wholesalePct?: number
  listUnitCents?: number
  /** Puerta: lo que suma el fijo (ya va dentro del precio). */
  fijoCents?: number
  /** Contra tu precio de lista: lo que cobrarías y lo que te quedaría (negativo = pérdida). */
  list?: { totalCents: number; diffCents: number }
  /** Falta un dato (texto del anuncio, una medida, la cantidad): el precio no vale y no se puede guardar ni mandar. */
  error?: string
  /** Un número se ve raro (20 metros de largo): solo se avisa. */
  warn?: string
}

/** El precio sale de lo que cuesta (material + sueldo + taller + gasolina) más el margen, redondeado hacia arriba a $50. */
export function calcQuote(cfg0: QuoterConfig, types: Record<string, JobType>, f: QuoterForm, mats: Mat[] = [], over?: JobOverrides): QuoterResult {
  const p = partidoDe(f), entero = precioEntero(cfg0, types, f, mats, over), suelto = calcRaw(cfg0, types, f, mats, over)
  const r = withMyPrice(suelto, f.q, p?.cuerpo === 'arriba' ? p.cents : entero === undefined ? undefined : Math.max(5000, entero - p!.menosCents))
  const error = formError(costsFor(cfg0, over, f.type), types, f)
  const warn = error ? undefined : formWarn(types, f) ?? (p?.veces === 2 && cuantos(f) % 2 ? 'Estaba partido en dos y falta una mitad: la que queda sola se cobra como mueble normal.' : undefined)
  return { ...r, ...(error && { error }), ...(warn && { warn }) }
}

/** Las medidas en cm que escribió el dueño para lo que cotiza, con su nombre (para decir cuál falta o cuál se ve rara). */
function formDims(types: Record<string, JobType>, f: QuoterForm): [string, number][] {
  if (f.type === DESK_KEY && !types[DESK_KEY] && f.desk) return [['largo', f.desk.largo], ['fondo', f.desk.fondo], ['alto', f.desk.alto]]
  if (f.type === SIMPLE_KEY && !types[SIMPLE_KEY] && f.simple) return [['ancho', f.simple.ancho], ['alto', f.simple.alto], ['fondo', f.simple.fondo]]
  if (f.type === RECEPTION_KEY && !types[RECEPTION_KEY] && f.recep) return [['largo', f.recep.largo], ['alto', f.recep.alto], ['fondo', f.recep.fondo]]
  if (f.type === BOARD_KEY && !types[BOARD_KEY]) { const b = f.board ?? DEFAULT_BOARD; return [['ancho', b.ancho], ['largo', b.largo]] }
  if (isMeasured(types, f)) return [['largo', f.med!.largo], ['alto', f.med!.alto], ['fondo', f.med!.fondo]]
  return []
}

/** Lo que falta para que el precio valga; sin nada que falte, `undefined`. */
function formError(cfg: QuoterConfig, types: Record<string, JobType>, f: QuoterForm): string | undefined {
  const own = (k: string) => f.type === k && !types[k]
  if (own(ANUNCIO_KEY)) { const b = anuncio(f.anuncio ?? DEFAULT_ANUNCIO); if ('error' in b) return b.error }
  if (own(TAPIZ_KEY)) { const b = tapiz(f.tapiz ?? DEFAULT_TAPIZ, cfg); if ('error' in b) return b.error }
  if (own(TARIMA_KEY)) { const b = tarima(f.tarima ?? DEFAULT_TARIMA, cfg); if ('error' in b) return b.error }
  if (own(NIDO_KEY)) { const b = nido(f.nido ?? DEFAULT_NIDO, cfg); if ('error' in b) return b.error }
  if (own(PICNIC_KEY) && !picnic(f.picnic ?? DEFAULT_PICNIC)) return 'Pon para cuántas personas es la mesa (de 2 a 16).'
  if (own(TABLAS_KEY) && !(f.tablas ?? DEFAULT_TABLAS).tablas.some(okTabla)) return 'Pon el largo, el ancho y cuántas tablas son.'
  if (!(f.q > 0)) return 'Pon la cantidad.'
  const falta = formDims(types, f).find(([, v]) => !(v > 0))
  if (falta) return `Falta una medida: pon el ${falta[0]}.`
  if (f.type === 'otro' && f.base) {
    // Solo los muebles de Bases que tienen medida propia (la cocina del asistente y el diseño libre no).
    const t = templateOf(f.base.key)
    const [w0, h0] = t.dims(defaultValues(t))
    const [w, h] = t.dims({ ...defaultValues(t), ...f.base.values })
    if (w0 > 0 && h0 > 0 && (!(w > 0) || !(h > 0))) return 'Falta una medida: revisa el ancho y el alto.'
  }
  if (f.type === 'otro' && !f.base && !f.serv && !f.parts?.length && !(f.xmat > 0) && !(f.xhrs > 0)) return 'Pon el material y las horas del trabajo.'
  return undefined
}

/** Un número que casi seguro es un dedazo: se avisa sin estorbar. */
function formWarn(types: Record<string, JobType>, f: QuoterForm): string | undefined {
  const big = formDims(types, f).find(([, v]) => v > 1200)
  if (big) return `Revisa el ${big[0]}: ${big[1]} cm son ${Math.round(big[1]) / 100} m.`
  if (f.q > 15 && !f.med && unitName(types[f.type]?.u ?? '') === 'metro') return `Revisa el largo: son ${f.q} metros.`
  if (f.q > 999) return `Revisa la cantidad: ${f.q} es mucho.`
  return undefined
}

function calcRaw(cfg0: QuoterConfig, types: Record<string, JobType>, f: QuoterForm, mats: Mat[] = [], over?: JobOverrides): QuoterResult {
  const cfg = costsFor(cfg0, over, f.type)
  if (f.type === RECEPTION_KEY && !types[RECEPTION_KEY]) {
    // Igual que en Bases: material y horas del despiece (con «cuántos iguales» = cantidad) y el precio de costo + margen.
    const b = calcBase(receptionState(f.recep ?? DEFAULT_RECEPTION, cfg, f.q, f.suave), cfg)
    const r = calcJob(cfg, DEFAULT_TYPES.otro, { type: 'otro', q: 1, km: f.km, suave: f.suave, pint: false, cub: false, xmat: b.material + Math.max(0, f.xmat || 0), xhrs: b.hours + Math.max(0, f.xhrs || 0) }, [], baseStd(b))
    const q = Math.max(1, Math.round(f.q || 1))
    return { ...r, perUnitCents: Math.round(r.priceCents / q) }
  }
  if (f.type === TAPIZ_KEY && !types[TAPIZ_KEY]) {
    // Madera, tela, espuma, triplay, botones, barniz y horas de cada pieza, por la cantidad.
    const b = tapiz(f.tapiz ?? DEFAULT_TAPIZ, cfg)
    const ok = 'horas' in b
    const q = Math.max(1, Math.round(f.q || 1))
    const r = calcJob(cfg, DEFAULT_TYPES.otro, { type: 'otro', q: 1, km: f.km, suave: false, pint: false, cub: false, xmat: (ok ? b.materialPesos : 0) * q + Math.max(0, f.xmat || 0), xhrs: (ok ? b.horas : 0) * q + Math.max(0, f.xhrs || 0) }, [])
    return { ...r, perUnitCents: Math.round(r.priceCents / q) }
  }
  if (f.type === ANUNCIO_KEY && !types[ANUNCIO_KEY]) {
    // Acrílico, PVC, corte, LED, fuentes y horas de cada anuncio, por la cantidad.
    const b = anuncio(f.anuncio ?? DEFAULT_ANUNCIO)
    const ok = 'horas' in b
    const q = Math.max(1, Math.round(f.q || 1))
    const r = calcJob(cfg, DEFAULT_TYPES.otro, { type: 'otro', q: 1, km: f.km, suave: false, pint: false, cub: false, xmat: (ok ? b.materialPesos : 0) * q + Math.max(0, f.xmat || 0), xhrs: (ok ? b.horas : 0) * q + Math.max(0, f.xhrs || 0) }, [])
    return { ...r, perUnitCents: Math.round(r.priceCents / q) }
  }
  if (f.type === TARIMA_KEY && !types[TARIMA_KEY]) {
    // Tarimas, tornillos, lijas, barniz y horas de cada mueble, por la cantidad.
    const b = tarima(f.tarima ?? DEFAULT_TARIMA, cfg)
    const ok = 'horas' in b
    const q = Math.max(1, Math.round(f.q || 1))
    const r = calcJob(cfg, DEFAULT_TYPES.otro, { type: 'otro', q: 1, km: f.km, suave: false, pint: false, cub: false, xmat: (ok ? b.materialPesos : 0) * q + Math.max(0, f.xmat || 0), xhrs: (ok ? b.horas : 0) * q + Math.max(0, f.xhrs || 0) }, [])
    return { ...r, perUnitCents: Math.round(r.priceCents / q) }
  }
  if (f.type === NIDO_KEY && !types[NIDO_KEY]) {
    // Melamina, canto, correderas, ruedas y horas de cada base, por la cantidad de bases.
    const b = nido(f.nido ?? DEFAULT_NIDO, cfg)
    const ok = 'hojas' in b
    const q = Math.max(1, Math.round(f.q || 1))
    const r = calcJob(cfg, DEFAULT_TYPES.otro, { type: 'otro', q: 1, km: f.km, suave: f.suave, pint: false, cub: false, xmat: (ok ? b.materialPesos : 0) * q + Math.max(0, f.xmat || 0), xhrs: (ok ? b.horas : 0) * q + Math.max(0, f.xhrs || 0) }, [], ok && b.precio != null ? { precio: b.precio * q, mat: b.materialPesos * q, hrs: b.horas * q } : undefined)
    return { ...r, perUnitCents: Math.round(r.priceCents / q) }
  }
  if (f.type === PICNIC_KEY && !types[PICNIC_KEY]) {
    // Madera por pie tablar, tornillería, barniz y horas de cada mesa, por la cantidad de mesas.
    const p = picnic(f.picnic ?? DEFAULT_PICNIC)
    const q = Math.max(1, Math.round(f.q || 1))
    const r = calcJob(cfg, DEFAULT_TYPES.otro, { type: 'otro', q: 1, km: f.km, suave: false, pint: false, cub: false, xmat: (p?.materialPesos ?? 0) * q + Math.max(0, f.xmat || 0), xhrs: (p?.horas ?? 0) * q + Math.max(0, f.xhrs || 0) }, [])
    return { ...r, perUnitCents: Math.round(r.priceCents / q) }
  }
  if (f.type === TABLAS_KEY && !types[TABLAS_KEY]) {
    // Tablero por m² usado (más desperdicio) y canto; el precio es el estándar del m² (con su mínimo). Cantidad = juegos iguales.
    const b = tablasCalc(f.tablas ?? DEFAULT_TABLAS, cfg, mats.find((m) => m.n === f.mat)?.hoja ?? cfg.hoja)
    const q = Math.max(1, Math.round(f.q || 1))
    const std = b.precio != null ? { precio: (m2Standard(cfg, b.m2 * q, 0) ?? b.precio * q), mat: b.materialPesos * q, hrs: b.horas * q } : undefined
    const r = calcJob(cfg, DEFAULT_TYPES.otro, { type: 'otro', q: 1, km: f.km, suave: false, pint: false, cub: false, xmat: b.materialPesos * q + Math.max(0, f.xmat || 0), xhrs: b.horas * q + Math.max(0, f.xhrs || 0) }, [], std)
    return { ...r, perUnitCents: Math.round(r.priceCents / q) }
  }
  if (f.type === BOARD_KEY && !types[BOARD_KEY]) {
    const list = boardUnitCents(cfg, f.board ?? DEFAULT_BOARD)
    const q = Math.max(0, Math.round(f.q || 0))
    const pct = wholesalePct(cfg, q)
    const unit = pct ? Math.round((list * (1 - pct / 100)) / 100) * 100 : list
    const priceCents = unit * q
    return { priceCents, costCents: 0, materialCents: 0, laborCents: 0, shopCents: 0, profitCents: 0, hours: 0, perUnitCents: unit, advanceCents: Math.round((priceCents * cfg.anticipo) / 100), withPaint: false, withTop: false, ...(pct && { wholesalePct: pct, listUnitCents: list }) }
  }
  // Un mueble de Bases o un servicio ya trae su material y sus horas: no se le suma lo que «Otro a la medida» tenga puesto en Mis costos.
  const own = f.type === 'otro' && (f.base || f.serv || f.parts?.length)
  const out = calcJob(cfg, own ? DEFAULT_TYPES.otro : (jobOf(types, f, cfg) ?? Object.values(types)[0]), f, mats, f.type === 'otro' ? standardOf(cfg, f) : undefined)
  return f.type === DOOR_KEY && f.door ? withDoorFijo(out, f.door) : out
}

/** El precio de un trabajo del que ya se sabe el material y las horas: igual que «Otro a la medida» en Cotizar. */
export function priceFromCost(cfg: QuoterConfig, materialPesos: number, hours: number, km = 0, suave = true, std?: Std): QuoterResult {
  return calcJob(cfg, DEFAULT_TYPES.otro, { type: 'otro', q: 1, km, suave, pint: false, cub: false, xmat: materialPesos, xhrs: hours }, [], std)
}

/**
 * Precio por el estándar del taller (m² de tablero): `precio` es lo que se cobra por los muebles con despiece y
 * `mat`/`hrs` su costo; lo que se agregue encima (material u horas extra, servicios) se cobra a costo + ganancia.
 */
export type Std = { precio: number; mat: number; hrs: number; /** Es el mueble de referencia tal cual: sin nada extra se cobra en su precio, sin redondear. */ exacto?: boolean }
export function baseStd(r: { precio?: number; material: number; hours: number; exacto?: boolean }): Std | undefined {
  return r.precio == null ? undefined : { precio: r.precio, mat: r.material, hrs: r.hours, ...(r.exacto && { exacto: true }) }
}
/** El estándar de una cotización: su mueble de Bases o las partes que son muebles de Bases. */
export function standardOf(cfg: QuoterConfig, f: Pick<QuoterForm, 'base' | 'parts'>): Std | undefined {
  const bases = f.base ? [f.base] : (f.parts ?? []).flatMap((p) => (p.base ? [p.base] : []))
  if (!bases.length) return undefined
  const out: Std = { precio: 0, mat: 0, hrs: 0 }
  for (const b of bases) {
    const r = calcBaseOnce(b, cfg)
    if (r.precio == null) return undefined
    out.precio += r.precio; out.mat += r.material; out.hrs += r.hours
    if (r.exacto && bases.length === 1) out.exacto = true
  }
  return out
}

/** Material y horas de un mueble de Bases guardado, como se calculan hoy, más los extras que traía. */
export function todayBase(cfg0: QuoterConfig, s: { base: import('./bases').BaseState; xmat: number; xhrs: number; std?: { mat: number; hrs: number } }, over?: JobOverrides): { xmat: number; xhrs: number } {
  const b = calcBaseOnce(s.base, costsFor(cfg0, over, 'otro'))
  // Las de antes no guardaban el costo del puro mueble: lo que pase del de hoy se toma como extra.
  const was = s.std ?? { mat: b.material, hrs: b.hours }
  return { xmat: b.material + Math.max(0, s.xmat - was.mat), xhrs: b.hours + Math.max(0, s.xhrs - was.hrs) }
}

/** Las partidas guardadas con sus muebles de Bases al costo de hoy, y el material y horas de toda la cotización. */
export function todayParts(cfg0: QuoterConfig, s: { parts: import('./services').Part[]; xmat: number; xhrs: number }, over?: JobOverrides) {
  const cfg = costsFor(cfg0, over, 'otro')
  let { xmat, xhrs } = s
  const parts = s.parts.map((p) => {
    if (!p.base) return p
    const b = calcBaseOnce(p.base, cfg)
    xmat += b.material - p.material
    xhrs += b.hours - p.hours
    return { ...p, material: b.material, hours: b.hours }
  })
  return { parts, xmat, xhrs }
}

/**
 * Lo que ya se le cotizó al cliente, sin IVA y sin los productos de `lines`: `cents` es el mueble con los demás de su
 * proyecto (`quedan`: los que siguen en ella) y `mainCents` solo el mueble. Al reabrir se respeta mientras no se cambie nada de lo cotizado.
 */
export function savedPrice(business: Pick<Business, 'quoter'>, q: Pick<Quote, 'quoter' | 'subtotalCents'>, lines: QLine[] = q.quoter?.lines ?? [], quedan: CutSpec[] = q.quoter?.cut?.more ?? []): { cents: number; mainCents: number; projectCents: number } | undefined {
  const s = q.quoter
  if (!s || s.soloLineas) return undefined
  const { cfg, types, mats, over } = quoterSettings(business)
  const form = s as QuoterForm
  const more = s.sumMore !== false && cutSpecOf(types, form) ? quedan : []
  const projectCents = projectExtras(cfg, types, form, more, mats, over).reduce((a, e) => a + e.result.priceCents, 0)
  const cents = q.subtotalCents - lines.reduce((a, l) => a + l.priceCents, 0)
  return cents - projectCents > 0 ? { cents, mainCents: cents - projectCents, projectCents } : undefined
}

/** El precio de un trabajo ya resuelto (lo que lleva por unidad). */
function calcJob(cfg0: QuoterConfig, t: JobType, f: QuoterForm, mats: Mat[], std?: Std): QuoterResult {
  // Con otro material cambia el precio de la hoja.
  const hoja = (f.mat && mats.find((m) => m.n === f.mat)?.hoja) || cfg0.hoja
  const cfg = hoja === cfg0.hoja ? cfg0 : { ...cfg0, hoja }
  const q = Math.max(0, f.q || 0)
  const withPaint = !!t.pint || f.pint
  const withTop = !!t.cub && f.cub
  const hMes = cfg.dias * cfg.hDia || 1
  let mat = q * (t.h * cfg.hoja * (1 + cfg.desp / 100) + (f.sinFondo ? 0 : t.f * cfg.fondo) + t.b * (f.suave ? cfg.bisS : cfg.bisN) + t.c * cfg.corr + t.j * cfg.jal + t.m)
  if (withPaint) mat += q * t.fr * cfg.pintM2
  if (withTop) mat += q * cfg.cubML * (t.cubM ?? 1)
  mat += Math.max(0, f.xmat || 0)
  const hours = q * t.hr + (withPaint ? q * t.fr * cfg.hPint : 0) + Math.max(0, f.xhrs || 0)
  const labor = (hours * cfg.sueldo) / hMes
  const shop = (hours * cfg.gastos) / hMes + Math.max(0, f.km || 0) * 2 * cfg.km
  const cost = mat + labor + shop
  const gain = 1 + cfg.margen / 100
  // Trabajo con precio por m² propio (por medidas, escritorio, closet sencillo): su costo base es el de melamina de siempre,
  // así pintura, cubierta, un tablero más caro, extras y flete se suman encima a costo + ganancia.
  const own = !!std
  if (!std && t.precio != null) std = { precio: q * t.precio, mat: q * (t.h * cfg0.hoja * (1 + cfg.desp / 100) + (f.sinFondo ? 0 : t.f * cfg.fondo) + t.b * (f.suave ? cfg.bisS : cfg.bisN) + t.c * cfg.corr + t.j * cfg.jal + t.m), hrs: q * t.hr }
  // Con estándar por m²: el mueble vale su precio; lo que se le sume encima (extras, flete) va a costo + ganancia.
  // En un mueble de Bases los extras nunca restan: si lo guardado es menor que el mueble de hoy, es que cambió su costo.
  const dMat = std ? (own ? Math.max(0, mat - std.mat) : mat - std.mat) : 0
  const dHrs = std ? (own ? Math.max(0, hours - std.hrs) : hours - std.hrs) : 0
  const encima = std ? gain * (dMat + (dHrs * (cfg.sueldo + cfg.gastos)) / hMes + Math.max(0, f.km || 0) * 2 * cfg.km) : 0
  const price = std?.exacto && Math.abs(encima) < 0.005 ? Math.round(std.precio * 100) / 100 : std
    ? Math.ceil(Math.max(0, std.precio + encima) / 50 - 1e-9) * 50
    : Math.ceil((cost * gain) / 50) * 50
  const out: QuoterResult = {
    priceCents: cents(price), costCents: cents(cost), materialCents: cents(mat), laborCents: cents(labor), shopCents: cents(shop), profitCents: cents(price - cost),
    hours, perUnitCents: q ? Math.round(cents(price) / q) : 0, advanceCents: suggestAdvance(cents(price), cfg.anticipo, cents(mat)).cents, withPaint, withTop,
  }
  if (t.lista && q) out.list = { totalCents: cents(t.lista * q), diffCents: cents(t.lista * q - cost) }
  return out
}

/** A qué trabajo de la lista corresponde cada mueble del despiece (para su nombre, precio de lista y cubierta). */
const KIND_TYPE: Record<string, string> = { bajo: 'cocina_inf', alacena: 'cocina_sup', closet: 'closet', tv: 'tv', barra: 'barra' }

export type ProjectExtra = { spec: CutSpec; name: string; summary: string; result: QuoterResult }

/** Lo que decide el precio de un mueble del proyecto: sus medidas y las opciones del principal que también lleva. */
const huellaDe = (s: CutSpec, f: Pick<QuoterForm, 'type' | 'suave' | 'pint' | 'cub' | 'mat' | 'sinFondo'>): string => stableKey([s.kind, s.largo, s.alto, s.fondo, s.puertas, drawerModules(s) || !isKitchen(s.kind) ? s.cajones : 0, s.entrepanos, s.divisiones, modules(s), drawerModules(s), s.puertaTipo ?? 'abatible', s.tubos ?? 0, hasMaletero(s), outerSides(s), ...(s.aparte || s.dificil || s.cobro ? [!!s.aparte, !!s.dificil, s.cobro ?? ''] : []), ...(s.sinFijo ? ['sinFijo'] : []), ...(s.banco ? ['banco'] : []), s.retorno ?? 0, f.type === 'cocina_inf', !!f.suave, !!f.pint, !!f.cub, f.mat ?? '', !!f.sinFondo])
/** El mueble del proyecto con lo que ya se cobró por él: se respeta mientras no se le cambie nada. */
const conCobrado = (s: CutSpec, f: QuoterForm, cents: number): CutSpec => ({ ...s, cobrado: { cents, de: huellaDe(s, f) } })
/** Al regresar del despiece los muebles vuelven sin su precio cobrado: se le devuelve al que sigue igual. */
export function regresarCobrado(nuevos: CutSpec[], antes: CutSpec[] = [], f: QuoterForm): CutSpec[] {
  const libres = antes.filter((s) => s.cobrado)
  return nuevos.map((s) => {
    const i = s.cobrado ? -1 : libres.findIndex((a) => a.cobrado!.de === huellaDe(s, f))
    return i < 0 ? s : { ...s, cobrado: libres.splice(i, 1)[0].cobrado }
  })
}
/** Los muebles del proyecto al precio de hoy. */
export const sinCobrado = (more: CutSpec[]): CutSpec[] => more.map(({ cobrado: _c, ...s }) => s)

/**
 * Los demás muebles del proyecto (los que se agregan en el despiece), cada uno con su precio:
 * mismas opciones que el principal (herrajes, pintura, cubierta, material) y sin gasolina, que ya va en el principal.
 */
export function projectExtras(cfg0: QuoterConfig, types: Record<string, JobType>, f: QuoterForm, more: CutSpec[] = [], mats: Mat[] = [], over?: JobOverrides): ProjectExtra[] {
  return more.map((spec0) => {
    const spec: CutSpec = { ...spec0, ...(f.sinFondo && { sinFondo: true }), ...(f.tv && !spec0.tv && { tv: f.tv }) }
    const desk = spec.kind === 'escritorio'
    const cfg = costsFor(cfg0, over, desk ? DESK_KEY : (KIND_TYPE[spec.kind] ?? spec.kind))
    const deskSpec = { largo: spec.largo, fondo: spec.fondo, alto: spec.alto, cajones: spec.cajones, ...(spec.retorno && { retorno: spec.retorno }) }
    const t = desk ? deskJob(deskSpec, cfg) : anchoredJob(spec, cfg, types[KIND_TYPE[spec.kind]], { suave: f.suave, sinFondo: f.sinFondo, ...(f.type === 'cocina_inf' && { conBajos: true }) })
    const result = withMyPrice(calcJob(cfg, t, { type: '', q: 1, km: 0, suave: f.suave, pint: f.pint, cub: f.cub, xmat: 0, xhrs: 0, mat: f.mat }, mats), 1, spec.cobrado?.de === huellaDe(spec, f) ? spec.cobrado.cents : undefined)
    return { spec, name: t.n, summary: desk ? deskSummary(deskSpec) : medSummary(spec), result }
  })
}

export const unitName = unitOne
/** La cantidad con su unidad en singular o plural: «1 pieza», «2 juegos», «3 metros lineales». */
export const qtyText = cantidad

export type MessageExtras = { customer: string; description: string; delivery: string; iva: boolean; ivaRate: number; /** Los demás muebles del proyecto, si se suman al precio. */ project?: ProjectExtra[]; /** Otros productos ya armados en la misma cotización. */ lines?: QLine[]; /** La cotización lleva solo los productos de `lines`: lo que está en el formulario no se cobra ni se menciona. */ soloLineas?: boolean }

/** Medidas de un mueble de Bases como las lee el cliente: ancho × alto × fondo en cm (los mm se quedan en el despiece). */
export function baseCm(b: BaseState): string {
  const { W, total, D } = medidas(b)
  const dims = [W, total, D].filter((x) => x > 0).map((x) => Math.round(x) / 10)
  if (!dims.length) return ''
  return `${dims.join(' × ')} cm${b.opts.tablero === 'mdf' ? ', en MDF' : b.opts.tablero === 'madera' ? ', en madera' : ''}`
}

/** El nombre con que el cliente ve el producto: un mueble de Bases o un servicio llevan el suyo, no «Otro a la medida». */
export function displayName(types: Record<string, JobType>, f: QuoterForm, cfg: QuoterConfig): string {
  // La caja de encima de un mueble partido se llama como su mueble, no «Mueble a la medida (caja libre)».
  if (f.partido?.nombre && partidoDe(f)?.cuerpo === 'arriba') return f.partido.nombre
  if (f.type === 'otro' && f.base) return nombreBase(f.base).replace(' (asistente)', '')
  if (f.type === 'otro' && f.serv) return serviceTitle(f.serv)
  return (jobOf(types, f, cfg) ?? Object.values(types)[0]).n
}

/** La cantidad que se le enseña al cliente: en un mueble de Bases son los «iguales» (su precio ya viene multiplicado). */
export const displayQty = (f: QuoterForm): number => (f.type === 'otro' && f.base ? Math.max(1, Math.round(f.base.opts.iguales || 1)) : f.q)

/** Las medidas y opciones de lo que se cotiza, en palabras (para el mensaje y la cotización). */
export function jobSummary(types: Record<string, JobType>, f: QuoterForm): string {
  return f.type === 'otro' && f.base ? (baseCm(f.base) && `medidas ${baseCm(f.base)}`) : f.type === ANUNCIO_KEY && f.anuncio ? anuncioSummary(f.anuncio) : f.type === TARIMA_KEY && f.tarima ? tarimaSummary(f.tarima) : f.type === TAPIZ_KEY && f.tapiz ? tapizSummary(f.tapiz) : f.type === NIDO_KEY && f.nido ? nidoSummary(f.nido) : f.type === PICNIC_KEY && f.picnic ? picnicSummary(f.picnic) : f.type === RECEPTION_KEY && f.recep ? receptionSummary(f.recep) : f.type === BOARD_KEY && f.board ? boardSummary(f.board) : f.type === TABLAS_KEY && f.tablas ? tablasSummary(f.tablas) : f.type === DOOR_KEY && f.door ? doorSummary(f.door) : f.type === DESK_KEY && f.desk ? `medidas ${deskSummary(f.desk)}` : f.type === SIMPLE_KEY && f.simple ? `medidas ${simpleSummary(f.simple)}` : isMeasured(types, f) ? `medidas ${medSummary(f.med!)}` : ''
}

/** ¿El trabajo va instalado en el lugar o solo se entrega? Tablas, mesas, tapizados, tarima, bases de cama y pintura se entregan. */
export function entregaDe(types: Record<string, JobType>, f: QuoterForm, x: { lines?: QLine[]; soloLineas?: boolean } = {}): 'instalado' | 'entregado' {
  const one = (g: QuoterForm): boolean => {
    if (g.type === ANUNCIO_KEY && !types[ANUNCIO_KEY]) return (g.anuncio ?? DEFAULT_ANUNCIO).instalar
    if ([BOARD_KEY, TABLAS_KEY, PICNIC_KEY, TAPIZ_KEY, TARIMA_KEY, NIDO_KEY].some((k) => g.type === k && !types[k])) return false
    return types[g.type]?.u !== 'm²'
  }
  const lines = x.lines ?? []
  const forms = [...lines.map((l) => l.form), ...(x.soloLineas && lines.length ? [] : [f])]
  return forms.some(one) ? 'instalado' : 'entregado'
}
/** La frase de qué incluye, igual en el mensaje y en las notas de la cotización. */
export const incluyeText = (e: 'instalado' | 'entregado') => (e === 'instalado' ? 'Incluye material, fabricación e instalación.' : 'Incluye material y fabricación.')

/** Otro producto de la misma cotización: lo que se armó en el cotizador, con su precio ya calculado. */
export type QLine = {
  /** Para reconocerlo en la lista (los guardados antes no lo traen). */
  id?: string
  name: string; detail: string; q: number; u: string; priceCents: number; costCents: number
  /** Su material: cuenta para el anticipo. Los guardados antes no lo traen y su anticipo se queda como estaba. */
  materialCents?: number
  hours: number; form: QuoterForm
  /** El `id` del producto con el que entró (los demás muebles de su proyecto). */
  grupo?: string
  /** El artículo tal como quedó al editar la cotización a mano: así se vuelve a guardar mientras no cambie su precio. */
  mano?: QuoteItemInput
}
/** El producto con su `id`, para entrar a la lista. */
export const conId = (l: QLine, grupo?: string): QLine => ({ ...l, id: l.id ?? crypto.randomUUID(), ...(grupo && { grupo }) })

/** Lo que cuesta y el material de TODA la cotización: el mueble de pantalla, los demás de su proyecto y cada producto de la lista. */
export function sumaCostos(r: Pick<QuoterResult, 'costCents' | 'materialCents'>, x: { project?: ProjectExtra[]; lines?: QLine[]; soloLineas?: boolean }): { costCents: number; materialCents: number } {
  const lines = x.lines ?? []
  const suyos = x.soloLineas && lines.length ? [] : [r, ...(x.project ?? []).map((e) => e.result)]
  return {
    costCents: [...suyos, ...lines].reduce((a, i) => a + i.costCents, 0),
    materialCents: [...suyos, ...lines].reduce((a, i) => a + (i.materialCents ?? 0), 0),
  }
}

/**
 * Qué opciones de la pantalla de verdad cambian lo que cuesta este trabajo: se prueba cada una y se ve si algo se mueve.
 * La que no cuenta no se enseña ni se le menciona al cliente (en un mueble con despiece van en el propio mueble).
 */
export function opcionesQueCuentan(cfg0: QuoterConfig, types: Record<string, JobType>, f: QuoterForm): { mat: boolean; pint: boolean; suave: boolean; fondo: boolean } {
  if (f.type === 'otro' && (f.base || f.serv || f.parts?.length)) return { mat: false, pint: false, suave: false, fondo: false }
  // Aunque la bisagra de cierre suave le cueste igual que la normal, si lleva bisagras la opción existe.
  const cfg = cfg0.bisS === cfg0.bisN ? { ...cfg0, bisS: cfg0.bisN + 10 } : cfg0
  const g: QuoterForm = { ...f, q: f.q > 0 ? f.q : 1, mat: undefined }
  const otra: Mat = { n: 'otra', hoja: cfg.hoja + 1000 }
  const cost = (x: Partial<QuoterForm>) => calcQuote(cfg, types, { ...g, ...x }, [otra]).costCents
  const now = cost({})
  return { mat: cost({ mat: otra.n }) !== now, pint: cost({ pint: !g.pint }) !== now, suave: cost({ suave: !g.suave }) !== now, fondo: cost(g.med ? { sinFondo: !g.sinFondo, med: { ...g.med, sinFondo: !g.sinFondo } } : { sinFondo: !g.sinFondo }) !== now }
}
/** Las opciones que se cobraron, en palabras del cliente. */
function opcionesText(cfg: QuoterConfig, types: Record<string, JobType>, f: QuoterForm, withTop: boolean, suave = false): string[] {
  const c = opcionesQueCuentan(cfg, types, f)
  return [f.mat && c.mat ? f.mat : '', f.pint && c.pint ? 'acabado pintado' : '', withTop ? 'con cubierta' : '', suave && f.suave && c.suave ? 'herrajes de cierre suave' : '']
}

/** Piezas que no caben en la hoja ni acostadas (con veta no se pueden girar). */
export function noCaben(cfg: QuoterConfig, pieces: Pick<BPiece, 'n' | 'l' | 'a' | 'mdf'>[], veta = false): string[] {
  const hoja = usableSheet(sheetOf(cfg))
  return [...new Set(pieces.filter((p) => {
    const h = p.mdf ? MDF_SHEET : hoja
    return !(p.l <= h.l && p.a <= h.a) && !((p.mdf || !veta) && p.a <= h.l && p.l <= h.a)
  }).map((p) => `${p.n} (${Math.round(p.l) / 10} × ${Math.round(p.a) / 10} cm)`))]
}

/** Convierte lo que está armado en el cotizador en un producto más de la cotización. */
export function lineOf(cfg0: QuoterConfig, types: Record<string, JobType>, f: QuoterForm, mats: Mat[] = [], over?: JobOverrides): QLine {
  const cfg = costsFor(cfg0, over, f.type)
  const t = jobOf(types, f, cfg) ?? Object.values(types)[0]
  const r = calcQuote(cfg0, types, f, mats, over)
  const detail = [jobSummary(types, f), ...opcionesText(cfg, types, f, r.withTop)].filter(Boolean).join(', ')
  return { name: displayName(types, f, cfg), detail, q: displayQty(f), u: t.u, priceCents: r.priceCents, costCents: r.costCents, materialCents: r.materialCents, hours: r.hours, form: f }
}

/** Los demás muebles del proyecto como productos de la cotización, cada uno con el precio que ya se estaba cobrando. */
export function projectLines(cfg: QuoterConfig, types: Record<string, JobType>, f: QuoterForm, project: ProjectExtra[], mats: Mat[] = [], over?: JobOverrides): QLine[] {
  return project.map((e) => {
    const [s] = sinCobrado([e.spec])
    const desk = s.kind === 'escritorio'
    const form: QuoterForm = {
      type: desk ? DESK_KEY : (KIND_TYPE[s.kind] ?? s.kind), q: 1, km: 0, ...(s.tv && { tv: s.tv }), suave: f.suave, pint: f.pint, cub: f.cub, xmat: 0, xhrs: 0, ...(f.mat && { mat: f.mat }), ...(f.sinFondo && { sinFondo: true }), ...(s.kind === 'alacena' && f.type === 'cocina_inf' && { conBajos: true }),
      ...(desk ? { desk: { largo: s.largo, fondo: s.fondo, alto: s.alto, cajones: s.cajones, ...(s.retorno && { retorno: s.retorno }) } } : { med: s }),
    }
    return { ...lineOf(cfg, types, form, mats, over), name: e.name, q: 1, u: 'piezas', priceCents: e.result.priceCents, costCents: e.result.costCents, materialCents: e.result.materialCents, hours: e.result.hours }
  })
}

/**
 * La huella de un producto: si no cambia, sigue siendo el mismo mueble. La distancia es de la obra, no del mueble: no cuenta.
 * Tampoco los precios del negocio (tela, tablas, acrílico...), que pueden llegar cambiados del otro teléfono, ni si usa las
 * piezas corregidas: es el mismo mueble al mismo precio.
 */
export function itemKey(f: QuoterForm): string {
  const out: Record<string, unknown> = { ...sinTv(f), km: 0 }
  for (const [k, prices] of Object.entries(EXTRA_KEYS)) {
    const v = f[k as keyof QuoterExtras]
    if (v) out[k] = Object.fromEntries(Object.entries(v).filter(([kk]) => !(kk in prices)))
  }
  return stableKey(out)
}

/** La huella de todo lo cotizado (el mueble y los demás de su proyecto): mientras no cambie, se respeta el precio guardado. */
export const heldKeyOf = (f: QuoterForm, sumMore: boolean, more: CutSpec[]): string => stableKey([sinTv(f), sumMore, more.map(sinTvSpec)])

/** Medidas guardadas hace tiempo, con lo que hoy llevan de más puesto como de fábrica: al recargar el borrador salen idénticas. */
export function fillSpecs<T extends Partial<Pick<QuoterForm, 'board' | 'tablas' | 'recep' | 'picnic' | 'nido' | 'tapiz' | 'tarima' | 'anuncio'>>>(m: T): T {
  return {
    ...m,
    ...(m.board && { board: { ...DEFAULT_BOARD, ...m.board } }), ...(m.tablas && { tablas: { ...DEFAULT_TABLAS, ...m.tablas } }), ...(m.recep && { recep: { ...DEFAULT_RECEPTION, ...m.recep } }),
    ...(m.picnic && { picnic: { ...DEFAULT_PICNIC, ...m.picnic } }), ...(m.tapiz && { tapiz: { ...DEFAULT_TAPIZ, ...m.tapiz } }), ...(m.tarima && { tarima: { ...DEFAULT_TARIMA, ...m.tarima } }), ...(m.anuncio && { anuncio: { ...DEFAULT_ANUNCIO, ...m.anuncio } }),
    // Las bases de cama de antes siempre llevaban la individual, aunque no lo digan.
    ...(m.nido && { nido: { ...DEFAULT_NIDO, individual: true, ...m.nido } }),
  }
}

/** Cambiar la distancia con los productos ya agregados: se mueve el flete de los que lo llevan (si ninguno lo lleva, el del primero que pueda). */
export function linesWithKm(cfg: QuoterConfig, types: Record<string, JobType>, lines: QLine[], km: number, mats: Mat[] = [], over?: JobOverrides): QLine[] {
  const move = (l: QLine): QLine => {
    const form = { ...l.form, km }
    const [a, b] = [calcQuote(cfg, types, l.form, mats, over), calcQuote(cfg, types, form, mats, over)]
    return { ...l, form, priceCents: l.priceCents + b.priceCents - a.priceCents, costCents: l.costCents + b.costCents - a.costCents }
  }
  if (lines.some((l) => l.form.km > 0)) return lines.map((l) => (l.form.km > 0 ? move(l) : l))
  // El cuerpo de arriba de un mueble partido no cobra flete: lo lleva el de abajo, si está.
  const lleva = (arriba: boolean) => lines.findIndex((l) => (partidoDe(l.form)?.cuerpo === 'arriba') === arriba && move(l).costCents !== l.costCents), abajo = lleva(false), first = abajo < 0 ? lleva(true) : abajo
  return lines.map((l, i) => (i === first ? move(l) : l))
}

const lineText = (l: QLine, money: (c: number) => string) => `*${l.name}*: ${qtyText(l.q, l.u)}${l.detail ? ` (${l.detail})` : ''} — ${money(l.priceCents)}`

/** La descripción que escribió el dueño. Las cotizaciones de antes traían ahí el nombre y las medidas del mueble de Bases, que ya salen solos: esa no se repite. */
function ownText(f: QuoterForm, description: string): string {
  const d = description.trim()
  return f.type === 'otro' && f.base && baseCm(f.base) && [baseTitle(f.base), baseTitleMm(f.base)].includes(d) ? '' : d
}

/**
 * El artículo de un producto. Lo que se cuenta por pieza o por juego va con su cantidad y su precio por pieza (si la división
 * sale exacta); lo que va por metro, o no divide exacto, queda como un solo artículo con la cantidad en el nombre.
 */
function itemOf(name: string, q: number, u: string, priceCents: number, details: string[]) {
  const unit = unitName(u)
  const counted = (unit === 'pieza' || unit === 'juego') && Number.isInteger(q) && q > 0
  const own = counted && priceCents % q === 0
  return { name: [name, !own && qtyText(q, u), ...details].filter(Boolean).join(' · '), unit: own ? unit : counted && unit === 'pieza' ? 'juego' : 'trabajo', quantity: own ? q : 1, unitPriceCents: own ? priceCents / q : priceCents }
}

/** El texto de la cotización para mandar por WhatsApp. */
export function quoteMessage(business: Pick<Business, 'name' | 'currency'>, cfg: QuoterConfig, types: Record<string, JobType>, f: QuoterForm, r: QuoterResult, x: MessageExtras): string {
  const t = jobOf(types, f, cfg) ?? Object.values(types)[0]
  const desk = jobSummary(types, f)
  const money = (c: number) => formatMoney(c, business.currency)
  const extras = [desk, ...opcionesText(cfg, types, f, r.withTop, true)].filter(Boolean).join(', ')
  const project = x.project ?? []
  const lines = x.lines ?? []
  const solo = !!x.soloLineas && lines.length > 0
  const price = (solo ? 0 : r.priceCents + project.reduce((a, e) => a + e.result.priceCents, 0)) + lines.reduce((a, l) => a + l.priceCents, 0)
  const total = x.iva ? Math.round(price * (1 + x.ivaRate / 100)) : price
  const advance = suggestAdvance(total, cfg.anticipo, sumaCostos(r, x).materialCents).cents
  const boards = !solo && f.type === BOARD_KEY
  const own = ownText(f, x.description)
  const entrega = entregaDe(types, f, x)
  return [
    `Hola${x.customer.trim() && !sinNombrePropio(x.customer) ? ` ${x.customer}` : ''}, te comparto la cotización de ${business.name}:`,
    '',
    ...lines.map((l) => lineText(l, money)),
    ...(solo
      ? (x.description ? [x.description] : [])
      : [
          `*${displayName(types, f, cfg)}*: ${qtyText(displayQty(f), t.u)}${extras ? ` (${extras})` : ''}${project.length || lines.length ? ` — ${money(r.priceCents)}` : ''}${own ? `\n${own}` : ''}`,
          ...project.map((e) => `*${e.name}*: 1 pieza (medidas ${e.summary}) — ${money(e.result.priceCents)}`),
        ]),
    '',
    x.iva ? `Precio: ${money(price)} + IVA ${x.ivaRate} %\nTotal: *${money(total)}*` : `Precio: *${money(total)}*`,
    boards ? `${money(r.perUnitCents)} cada una${r.wholesalePct ? ` (precio de mayoreo: ${r.wholesalePct} % de descuento, antes ${money(r.listUnitCents ?? 0)})` : ''}. Madera natural, lijada y curada.` : incluyeText(entrega),
    `Anticipo para iniciar: ${money(advance)}, el resto al ${entrega === 'instalado' ? 'instalar' : 'entregar'}.`,
    `Entrega aprox.: ${x.delivery.trim() || 'por confirmar'}`,
    `Vigencia de la cotización: ${DEFAULT_VALIDITY_DAYS} días.`,
    '',
    `Cualquier duda aquí estoy. ${business.name}`,
  ].join('\n')
}

/** El resultado con el precio que puso el dueño (la ganancia se recalcula con ese precio). */
export function withMyPrice(r: QuoterResult, q: number, mine?: number): QuoterResult {
  if (!mine || !(mine > 0) || mine === r.priceCents) return r
  return { ...r, priceCents: mine, perUnitCents: Math.round(mine / Math.max(1, q)), profitCents: r.profitCents + (mine - r.priceCents) }
}

export type SaveExtras = MessageExtras & { phone: string; /** Material y horas del puro servicio, sin los extras del dueño. */ propio?: { mat: number; hrs: number }; quoteId?: string; /** Grosor y veta elegidos en el despiece. */ cutPrefs?: { grosor: number; girar: boolean; more?: CutSpec[] }; /** Incluir el boceto en la cotización del cliente. */ sketch?: boolean; /** Precio del dueño para el producto que se arma (sin IVA); reemplaza al sugerido. */ myPriceCents?: number; /** Lo que eligió agregar de las sugerencias. */ myExtras?: { t: string; cents: number }[]; /** Precio con que ya estaba guardado el producto (sin IVA) y que se respeta porque no se cambió nada. */ heldCents?: number; /** false = los demás muebles del proyecto no se suman al precio. */ sumMore?: boolean; /** La distancia de la obra que quitó un mueble de precio fijo (km). */ kmAntes?: number; /** La entrega se puso sola por la carga del taller: su rango (AAAA-MM-DD). */ deliveryWin?: { from: string; to: string }; /** Se guarda aunque no tenga nombre del cliente (ver `clienteDe`). */ sinNombre?: boolean; /** El acomodo en hojas que se vio al cotizar. */ sheetPlan?: QuoterSnapshot['sheetPlan']; /** Una de antes con el mueble con veta y el liso en las mismas hojas: así se queda. */ juntas?: boolean }

/** Las medidas para el despiece de lo que se cotiza (solo muebles cotizados por medidas). */
export function cutSpecOf(types: Record<string, JobType>, f: QuoterForm, grosor = 15): CutSpec | undefined {
  if (f.type === DESK_KEY && !types[DESK_KEY] && f.desk) return { kind: 'escritorio', largo: f.desk.largo, alto: f.desk.alto, fondo: f.desk.fondo, cajones: f.desk.cajones, puertas: 0, entrepanos: 0, divisiones: 0, grosor, ...(f.desk.retorno && { retorno: f.desk.retorno }), ...(f.tv && { tv: f.tv }) }
  if (isMeasured(types, f)) return { ...f.med!, grosor, ...(f.tv && { tv: f.tv }) }
  return undefined
}

/** Las medidas con la regla de corredizas del taller, si no es la de fábrica (el despiece no conoce «Mis costos»). */
export function conRegla(s: CutSpec, cfg: QuoterConfig): CutSpec {
  if (s.kind !== 'closet' || s.puertaTipo !== 'corrediza' || !s.tv || s.corr) return s
  const corr = reglaDe(cfg)
  return corr.alto === RIEL_DOBLE_J.alto && corr.ancho === RIEL_DOBLE_J.ancho && corr.riel === RIEL_DOBLE_J.riel ? s : { ...s, corr }
}

/** Los demás muebles del proyecto se arman igual que el principal: con las piezas corregidas o como siempre. */
const moreOf = (f: QuoterForm, more: CutSpec[] = []) => (f.tv ? more.map((s) => sellarSpec(s, s.tv ?? f.tv)) : more)
const buildCut = (specs: CutSpec[], girar: boolean): NonNullable<QuoterSnapshot['cut']> => ({ spec: specs[0], ...(specs.length > 1 && { more: specs.slice(1) }), girar, pieces: projectPieces(specs) })
/** El despiece por medidas (escritorio, cocina, closet…) de lo que está en el cotizador, igual que al guardarlo. */
export function formCut(types: Record<string, JobType>, f: QuoterForm, cutPrefs?: SaveExtras['cutPrefs']): QuoterSnapshot['cut'] {
  const spec = cutSpecOf(types, f, cutPrefs?.grosor)
  return spec ? buildCut([spec, ...moreOf(f, cutPrefs?.more)], cutPrefs?.girar ?? true) : undefined
}

/** Pone o quita el boceto en la cotización que recibe el cliente. */
export async function setQuoteSketch(quoteId: string, on: boolean): Promise<void> {
  const q = await db.quote.get(quoteId)
  if (!q?.quoter || (!q.quoter.cut && !isVanity(q.quoter.base?.key))) throw new Error('Esa cotización no tiene medidas para dibujar el boceto')
  const { sketch: _old, ...rest } = q.quoter
  await db.quote.update(quoteId, { quoter: { ...rest, ...(on && { sketch: true }) }, updatedAt: new Date().toISOString() })
}

/** Guarda (o cambia) el despiece de una cotización del cotizador. */
export async function saveQuoteCut(quoteId: string, specs: CutSpec | CutSpec[], girar: boolean): Promise<void> {
  const q = await db.quote.get(quoteId)
  if (!q?.quoter) throw new Error('Esa cotización no salió del cotizador rápido')
  const business = q.job && (await db.business.get(q.businessId))
  if (business) await (await import('./workshop')).fijaPiezas(q, business)
  await db.quote.update(quoteId, { quoter: { ...q.quoter, cut: buildCut(Array.isArray(specs) ? specs : [specs], girar) }, updatedAt: new Date().toISOString() })
  if (business) await (await import('./workshop')).sigue3D(q, (await db.quote.get(quoteId))!, business)
}

/** Le pone a una cotización recién guardada el acomodo que se terminó de buscar después. Una obra que ya tiene el suyo no se toca. */
export async function guardarAcomodo(quoteId: string, sheetPlan: NonNullable<QuoterSnapshot['sheetPlan']>): Promise<void> {
  await db.transaction('rw', db.quote, async () => {
    const q = await db.quote.get(quoteId)
    if (!q?.quoter || q.deletedAt || q.job) return
    await db.quote.update(quoteId, { quoter: { ...q.quoter, sheetPlan }, updatedAt: new Date().toISOString() })
  })
}

/** Así empieza el renglón de la entrega en las notas de una cotización. */
export const DELIVERY_NOTE = 'Entrega aprox.:'

/** Pone en una cotización la entrega que sale hoy con la carga del taller (texto, rango y la línea de las notas). */
export async function refreshQuoteDelivery(quoteId: string, win: { from: string; to: string; text: string }): Promise<void> {
  const q = await db.quote.get(quoteId)
  if (!q?.quoter) throw new Error('Esa cotización no salió del cotizador')
  const line = `${DELIVERY_NOTE} ${win.text}`
  const rows = (q.notes ?? '').split('\n')
  const at = rows.findIndex((l) => l.startsWith(DELIVERY_NOTE))
  const notes = (at >= 0 ? rows.map((l, i) => (i === at ? line : l)) : [line, ...rows]).filter(Boolean).join('\n')
  await db.quote.update(quoteId, { notes, quoter: { ...q.quoter, delivery: win.text, deliveryFrom: win.from, deliveryTo: win.to, deliveryAuto: true }, updatedAt: new Date().toISOString() })
}

/** El contacto donde caen las cotizaciones que se mandan sin nombre ni teléfono: uno solo, que se vuelve a usar. */
export const SIN_NOMBRE = 'Cliente sin nombre'
/** ¿Ese «nombre» no es de nadie? El contacto de las que van sin nombre, o un teléfono puesto como nombre. */
export const sinNombrePropio = (name: string): boolean => name.trim() === SIN_NOMBRE || (/\d/.test(name) && !/\p{L}/u.test(name))

/** El cliente de la cotización: el que se llama así, el del teléfono si no hay nombre, o «Cliente sin nombre». Nunca se repite. */
async function clienteDe(business: Business, x: Pick<SaveExtras, 'customer' | 'phone' | 'quoteId'>): Promise<Contact> {
  const name = x.customer.trim()
  // En «Cliente» se escribió un teléfono: es el teléfono de alguien, no se pierde.
  const soloNumero = !!name && name !== SIN_NOMBRE && sinNombrePropio(name) && !x.phone.trim()
  const phone = soloNumero && name.replace(/\D/g, '').length >= 10 ? name : x.phone.trim()
  const old = x.quoteId ? await db.quote.get(x.quoteId) : undefined
  const antes = old && !old.deletedAt ? await getContact(old.contactId) : undefined
  const porNombre = async (n: string) => (await listContacts(business.id, 'customer')).find((c) => c.name.localeCompare(n, 'es', { sensitivity: 'base' }) === 0)
  const digitos = (t: string) => t.replace(/\D/g, '').slice(-10)
  if (name && !sinNombrePropio(name)) {
    const ya = await porNombre(name)
    if (ya) return ya
    // Se había guardado con el puro teléfono: ahora que ya tiene nombre, es el mismo cliente.
    const tel = phone ? await findContactByPhone(business.id, 'customer', phone) : antes
    if (tel && sinNombrePropio(tel.name) && tel.name !== SIN_NOMBRE) return updateContact(tel.id, { ...tel, name })
    return createContact(business.id, 'customer', { name, phone })
  }
  // Al actualizar una que ya tiene cliente, se queda con el suyo (salvo que apenas se le ponga el teléfono).
  if (antes && !(soloNumero && !phone && sinNombrePropio(antes.name)) && !(phone && sinNombrePropio(antes.name) && digitos(phone) !== digitos(antes.phone))) return antes
  if (phone) return (await findContactByPhone(business.id, 'customer', phone)) ?? (await porNombre(phone)) ?? (await createContact(business.id, 'customer', { name: phone, phone }))
  if (soloNumero) return (await porNombre(name)) ?? (await createContact(business.id, 'customer', { name, phone: name }))
  return (await porNombre(SIN_NOMBRE)) ?? (await createContact(business.id, 'customer', { name: SIN_NOMBRE }))
}

/** Le pone nombre al cliente de una cotización que se guardó sin él (el del puro teléfono se renombra; «Cliente sin nombre» no se toca). */
export async function ponerNombre(business: Business, quoteId: string, name: string): Promise<void> {
  if (!name.trim() || sinNombrePropio(name)) throw new Error('Escribe el nombre del cliente')
  const c = await clienteDe(business, { customer: name, phone: '', quoteId })
  const q = await db.quote.get(quoteId)
  if (q && q.contactId !== c.id) await db.quote.update(quoteId, { contactId: c.id, edits: stamped(q.edits), updatedAt: new Date().toISOString() })
}

/**
 * Guarda el trabajo como una Cotización de Conta (con el cliente: si no existe se crea). Con `quoteId` actualiza esa cotización.
 * La cotización conserva los datos del cotizador para poder abrirla y cambiarla después.
 */
export async function saveQuoterQuote(business: Business, f0: QuoterForm, x: SaveExtras): Promise<Quote> {
  if (!x.sinNombre && !x.customer.trim()) throw new Error('Escribe el nombre del cliente para guardar la cotización')
  const old = x.quoteId ? await db.quote.get(x.quoteId) : undefined
  const nuevo = armar(business, f0, { ...x, juntas: !!old && (await import('./workshop')).vaJunta(old, business) })
  const input = old && !old.deletedAt ? conLoDeMano(business, old, await getQuoteItems(old.id), nuevo) : nuevo
  const contactId = (await clienteDe(business, x)).id
  if (old?.job) await (await import('./workshop')).fijaPiezas(old, business)
  if (!x.quoteId) return createQuote(business.id, { ...input, contactId })
  const q = await updateQuote(x.quoteId, { ...input, contactId })
  if (!old?.job) return q
  await (await import('./workshop')).sigue3D(old, q, business)
  return (await db.quote.get(q.id)) ?? q
}

type Armada = Omit<QuoteInput, 'contactId'>
/** Lo que se guarda de un producto de la lista. */
const lineItem = (l: QLine): QuoteItemInput => (l.mano && netoDe(l.mano) === l.priceCents ? l.mano : itemOf(l.name, l.q, l.u, l.priceCents, [l.detail.replace(/^medidas /, '')]))
const netoDe = (i: QuoteItemInput) => quoteLineNet({ ...i, discountType: i.discount?.type, discountValue: i.discount?.value })
export const aEntrada = (i: QuoteItem): QuoteItemInput => ({ ...(i.productId && { productId: i.productId }), ...(i.variantId && { variantId: i.variantId }), name: i.name, unit: i.unit, quantity: i.quantity, unitPriceCents: i.unitPriceCents, ...(i.discountType && i.discountValue && { discount: { type: i.discountType, value: i.discountValue } }), ...(i.width && i.height && { width: i.width, height: i.height }) })
const mismoItem = (i: QuoteItemInput) => JSON.stringify([i.name, i.unit, i.quantity, i.unitPriceCents, i.discount?.value ?? 0, i.discount?.value ? i.discount.type : ''])

/** Cómo la habría guardado el Cotizador y qué artículo guardado le toca a cada uno (`-1`: se quitó a mano). */
function comoSalio(business: Pick<Business, 'quoter' | 'timezone'>, q: Quote, items: QuoteItem[]): { armada: Armada; de: number[] } | undefined {
  const s = q.quoter
  if (!s) return undefined
  let armada: Armada
  try {
    const main = savedPrice(business, q)?.mainCents
    armada = armar(business, s as QuoterForm, { customer: '', phone: '', description: s.desc, delivery: s.delivery, iva: q.taxRate > 0, ivaRate: q.taxRate, lines: s.lines, soloLineas: s.soloLineas, sumMore: s.sumMore, myPriceCents: main, ...(s.cut && { cutPrefs: { grosor: s.cut.spec.grosor, girar: s.cut.girar, more: s.cut.more } }) })
  } catch { return undefined }
  const libres = new Set(items.map((_, i) => i)), de = armada.items.map(() => -1)
  const clave = (n = '') => n.split(' · ')[0].trim()
  const casa = (ok: (e: QuoteItemInput, o: QuoteItem, j: number, i: number) => boolean) => armada.items.forEach((e, j) => {
    if (de[j] >= 0) return
    const i = items.findIndex((o, k) => libres.has(k) && ok(e, o, j, k))
    if (i >= 0) { de[j] = i; libres.delete(i) }
  })
  casa((e, o) => o.name === e.name)
  casa((e, o) => clave(o.name) === clave(e.name))
  // Le cambiaron el nombre: es el que está en su mismo lugar.
  casa((_e, o, j, i) => i === j && !o.productId)
  return { armada, de }
}

/** Una cotización guardada para abrirla en el Cotizador, con lo que se le cambió a mano: artículos agregados o quitados, precios y descuentos. */
export function abrirGuardada(business: Pick<Business, 'quoter' | 'timezone'>, q: Quote, items: QuoteItem[]): { lines: QLine[]; /** El mueble de pantalla se quitó a mano: solo cuentan los productos. */ sinPantalla: boolean; /** Lo que se le descontó al mueble de pantalla. */ descuentoCents: number; /** Se le cambiaron artículos a mano. */ mano: boolean; /** Los demás muebles de su proyecto que siguen igual: el que se quitó a mano ya no va y el que cambió de precio o nombre pasó a `lines`. */ more?: CutSpec[] } {
  const s = q.quoter, lines = s?.lines ?? [], r = comoSalio(business, q, items)
  if (!s || !r) return { lines, sinPantalla: !!s?.soloLineas, descuentoCents: 0, mano: false }
  const usados = new Set(r.de)
  const suyas = lines.flatMap((l, j) => {
    const o = items[r.de[j]]
    if (!o) return []
    const it = aEntrada(o), priceCents = quoteLineNet(o)
    return [priceCents === l.priceCents && mismoItem(it) === mismoItem(r.armada.items[j]) ? l : { ...l, priceCents, mano: it }]
  })
  const aMano = items.flatMap((o, i): QLine[] => (usados.has(i) ? [] : [{ id: o.id, name: o.name, detail: '', q: o.quantity, u: 'piezas', priceCents: quoteLineNet(o), costCents: 0, materialCents: 0, hours: 0, mano: aEntrada(o), form: { type: 'otro', q: o.quantity, km: 0, suave: false, pint: false, cub: false, xmat: 0, xhrs: 0 } }]))
  const main = s.soloLineas ? undefined : items[r.de[lines.length]]
  // Los demás muebles de su proyecto van después del de pantalla, en su orden.
  const { cfg, types, mats, over } = quoterSettings(business), f = s as QuoterForm, juntos = s.cut?.more
  const cobrados = !s.soloLineas && s.sumMore !== false && r.armada.items.length > lines.length + 1
  const delProyecto: QLine[] = [], more = !cobrados ? juntos : juntos?.flatMap((spec, k): CutSpec[] => {
    const j = lines.length + 1 + k, o = items[r.de[j]]
    if (!o) return []
    // Se queda en su proyecto con lo que ya se cobró: en el taller sus piezas siguen con su mueble, y las marcas y los pasos del armado, en su lugar.
    // Aunque hoy salga en lo mismo: los costos pueden cambiar con la cotización abierta.
    if (main) return [conCobrado(spec, f, quoteLineNet(o))]
    const [l] = projectLines(cfg, types, f, projectExtras(cfg, types, f, [spec], mats, over), mats, over)
    delProyecto.push({ ...l, id: o.id, priceCents: quoteLineNet(o), mano: aEntrada(o) })
    return []
  })
  const movidos = (juntos?.length ?? 0) - (more?.length ?? 0) > 0
  const all = [...suyas, ...delProyecto, ...aMano]
  return { lines: all, sinPantalla: !main && all.length > 0, descuentoCents: main ? quoteLineNet({ ...main, discountType: undefined }) - quoteLineNet(main) : 0, ...(juntos && { more }), mano: movidos || aMano.length > 0 || suyas.length < lines.length || suyas.some((l) => l.mano && !lines.includes(l)) || (!s.soloLineas && !main) }
}

/** La distancia para el siguiente mueble que se elija cuando lo que hay es de precio fijo (va sin flete): la que se tenía o la normal. */
export function kmSiguiente(s: { km: number; kmAntes?: number; base?: BaseState; soloLineas?: boolean }, lines: QLine[]): number | undefined {
  if (s.km > 0) return undefined
  if (s.kmAntes !== undefined) return s.kmAntes
  const fijo = (b?: BaseState) => !!b && !!precioRef(b)
  if (lines.some((l) => l.form.km > 0)) return undefined
  return (s.soloLineas ? lines.length > 0 && lines.every((l) => fijo(l.form.base)) : fijo(s.base)) ? DEFAULT_FORM.km : undefined
}

/** Al actualizar, lo que se escribió a mano y no cambió en el Cotizador se queda igual: nombres, descuentos, título, notas y anticipo. */
function conLoDeMano(business: Business, old: Quote, items: QuoteItem[], nuevo: Armada): Armada {
  const r = comoSalio(business, old, items)
  if (!r) return nuevo
  const libres = new Set(items.map((_, i) => i))
  const con = nuevo.items.map((n) => {
    const i = items.findIndex((o, k) => { const j = r.de.indexOf(k); return libres.has(k) && quoteLineNet(o) === netoDe(n) && (o.name === n.name || (j >= 0 && r.armada.items[j].name === n.name)) })
    if (i >= 0) libres.delete(i)
    return i >= 0 ? { i, it: aEntrada(items[i]) } : { i: Infinity, it: n }
  })
  const seQueda = con.some((c) => c.i < Infinity), igual = !libres.size && con.every((c) => c.i < Infinity)
  const total = (l: QuoteItemInput[], tax = 0) => Math.round(l.reduce((a, i) => a + netoDe(i), 0) * (1 + tax / 100))
  const fijas = [incluyeText('instalado'), incluyeText('entregado')]
  const notas = (old.notes ?? '').split('\n').filter((n) => n.trim() && !n.startsWith(DELIVERY_NOTE) && !fijas.includes(n))
  return {
    ...nuevo,
    items: igual ? [...con].sort((a, b) => a.i - b.i).map((c) => c.it) : con.map((c) => c.it),
    title: igual || (seQueda && old.title !== r.armada.title) ? old.title : nuevo.title,
    notes: [nuevo.notes, ...notas].filter(Boolean).join('\n'),
    validUntil: old.validUntil > nuevo.validUntil ? old.validUntil : nuevo.validUntil,
    ...(old.payBy && { payBy: old.payBy }),
    ...(old.advanceCents !== undefined && total(nuevo.items, nuevo.taxRate) === old.totalCents && { advanceCents: old.advanceCents }),
  }
}

/** La cotización como la arma el Cotizador, todavía sin cliente. */
function armar(business: Pick<Business, 'quoter' | 'timezone'>, f0: QuoterForm, x: SaveExtras): Armada {
  const { cfg: cfg0, types, mats, over } = quoterSettings(business)
  const f = f0.med ? { ...f0, med: conRegla(f0.med, cfg0) } : f0
  const cfg = costsFor(cfg0, over, f.type)
  const validUntil = addDays(dayKey(Date.now(), business.timezone), DEFAULT_VALIDITY_DAYS)
  const notes = [x.delivery.trim() && `${DELIVERY_NOTE} ${x.delivery.trim()}`, incluyeText(entregaDe(types, f, x))].filter(Boolean).join('\n')
  const auto = x.deliveryWin && x.delivery.trim() ? { deliveryFrom: x.deliveryWin.from, deliveryTo: x.deliveryWin.to, deliveryAuto: true } : {}
  const taxRate = x.iva ? x.ivaRate : 0

  // Solo los productos ya agregados: lo que está en el formulario no se guarda (queda un «otro» vacío para que obras y taller no lo cuenten).
  if (x.soloLineas && x.lines?.length) {
    const ls = x.lines
    const total = Math.round(ls.reduce((a, l) => a + l.priceCents, 0) * (1 + taxRate / 100))
    const snapshot: QuoterSnapshot = { type: 'otro', q: 1, suave: false, pint: false, cub: false, km: 0, xmat: 0, xhrs: 0, desc: x.description.trim(), delivery: x.delivery.trim(), ...auto, iva: x.iva, costCents: ls.reduce((a, l) => a + l.costCents, 0), lines: ls, soloLineas: true, ...(x.kmAntes !== undefined && !ls.some((l) => l.form.km > 0) && { kmAntes: x.kmAntes }), ...(ls.every((l) => l.form.tv) && { tv: 2 }), ...(x.sheetPlan && { sheetPlan: x.sheetPlan }), ...(!x.juntas && { vetaAparte: true }) }
    const input = {
      title: ls.length === 1 ? ls[0].name : `${ls[0].name} y ${ls.length === 2 ? ls[1].name.toLowerCase() : `${ls.length - 1} productos más`}`,
      validUntil, taxRate, advanceCents: suggestAdvance(total, cfg.anticipo, sumaCostos({ costCents: 0, materialCents: 0 }, x).materialCents).cents, notes,
      items: ls.map(lineItem), quoter: snapshot,
    }
    return input
  }

  const t = jobOf(types, f, cfg)
  if (!t) throw new Error('Ese tipo de trabajo ya no existe')
  if (!(f.q > 0)) throw new Error('La cantidad debe ser mayor que cero')
  const r0 = withMyPrice(calcQuote(cfg0, types, f, mats, over), f.q, x.heldCents)
  if (r0.error) throw new Error(r0.error)
  if (r0.priceCents <= 0) throw new Error('El precio es cero: revisa los costos del trabajo')
  const r = withMyPrice(r0, f.q, x.myPriceCents)

  const std = f.type === 'otro' && f.base ? calcBaseOnce(f.base, cfg) : undefined
  const cutSpec = cutSpecOf(types, f, x.cutPrefs?.grosor)
  // Los demás muebles del proyecto se cobran en su propia línea (salvo que se pida no sumarlos).
  const extras = cutSpec && x.sumMore !== false ? projectExtras(cfg0, types, f, x.cutPrefs?.more, mats, over) : []
  const lines = x.lines ?? []
  const price = r.priceCents + extras.reduce((a, e) => a + e.result.priceCents, 0) + lines.reduce((a, l) => a + l.priceCents, 0)
  const total = Math.round(price * (1 + taxRate / 100))
  const snapshot: QuoterSnapshot = { ...(r !== r0 && { mine: { cents: r.priceCents, sugCents: r0.priceCents, ...(x.myExtras?.length && { extras: x.myExtras }) } }), type: f.type, q: f.q, suave: f.suave, pint: f.pint, cub: f.cub, km: f.km, ...(!(f.km > 0) && x.kmAntes !== undefined && { kmAntes: x.kmAntes }), xmat: f.xmat, xhrs: f.xhrs, desc: x.description.trim(), delivery: x.delivery.trim(), ...auto, iva: x.iva, costCents: r.costCents + extras.reduce((a, e) => a + e.result.costCents, 0) + lines.reduce((a, l) => a + l.costCents, 0), ...(lines.length && { lines }), ...(f.mat && { mat: f.mat }), ...(f.sinFondo && { sinFondo: true }), ...(f.paredes && { paredes: f.paredes }), ...(f.tv && { tv: f.tv }), ...(f.base && { base: f.base }), ...(f.partido && { partido: f.partido }), ...(std ? { std: { mat: std.material, hrs: std.hours } } : f.serv && x.propio && { std: x.propio }), ...(f.serv && { serv: f.serv }), ...(f.parts?.length && { parts: f.parts }), ...(x.sumMore === false && { sumMore: false }), ...(f.type === DESK_KEY && f.desk && { desk: f.desk }), ...(f.type === DOOR_KEY && f.door && { door: f.door }), ...(f.type === BOARD_KEY && f.board && { board: f.board }), ...(f.type === TABLAS_KEY && f.tablas && { tablas: f.tablas }), ...(f.type === RECEPTION_KEY && f.recep && { recep: f.recep }), ...(f.type === PICNIC_KEY && f.picnic && { picnic: f.picnic }), ...(f.type === NIDO_KEY && f.nido && { nido: f.nido }), ...(f.type === TAPIZ_KEY && f.tapiz && { tapiz: f.tapiz }), ...(f.type === TARIMA_KEY && f.tarima && { tarima: f.tarima }), ...(f.type === ANUNCIO_KEY && f.anuncio && { anuncio: f.anuncio }), ...(f.type === SIMPLE_KEY && f.simple && { simple: f.simple }), ...(isMeasured(types, f) && { med: f.med }), ...((cutSpec || (f.type === SIMPLE_KEY && f.simple) || isVanity(f.base?.key)) && x.sketch && { sketch: true }), ...(cutSpec && { cut: buildCut([cutSpec, ...moreOf(f, x.cutPrefs?.more)], x.cutPrefs?.girar ?? true) }), ...(x.sheetPlan && { sheetPlan: x.sheetPlan }), ...(!x.juntas && { vetaAparte: true }) }
  // Un mueble de Bases se llama como el mueble (Buró, Cómoda…), no «Otro a la medida».
  // El artículo lleva las mismas medidas y opciones que el mensaje (sale de la misma función).
  const sum = jobSummary(types, f).replace(/^medidas /, '')
  const tn = displayName(types, f, cfg)
  const input = {
    title: lines.length ? `${lines[0].name} y ${lines.length + extras.length === 1 ? tn.toLowerCase() : `${lines.length + extras.length} productos más`}` : extras.length ? `${tn} y ${extras.length === 1 ? extras[0].name.toLowerCase() : `${extras.length} muebles más`}` : tn,
    validUntil,
    taxRate,
    advanceCents: suggestAdvance(total, cfg.anticipo, sumaCostos(r, { project: extras, lines }).materialCents).cents,
    notes,
    items: [...lines.map(lineItem), itemOf(tn, displayQty(f), t.u, r.priceCents, [sum, r.wholesalePct ? `mayoreo −${r.wholesalePct} %` : '', f.mat && opcionesQueCuentan(cfg, types, f).mat ? f.mat : '', ownText(f, x.description)]), ...extras.map((e) => itemOf(e.name, 1, 'piezas', e.result.priceCents, [e.summary, f.mat ?? '']))],
    quoter: snapshot,
  }
  return input
}
