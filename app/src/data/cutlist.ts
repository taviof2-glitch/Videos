// Despiece: de las medidas de un mueble a la lista de piezas por cortar y su acomodo en las hojas del taller.
// Todo en centímetros. Es una guía de taller: las fórmulas son las de un mueble de melamina armado «costados por fuera».

import { altoCaja, CAJON } from './design'
import { piezasDeHoy } from './piezasDeHoy'
import { tablaKey, type BPiece, type SheetSpec } from './bases'
import { aLaHoja, conTope, corredizaConFijo, FIJO, fijoSiempre, HOJA_ALTO, MALETERO_MM, puertaYFijo, tirasFijo } from './altos'
import type { OptLayout } from './cutOptimizer'
import { hojaCorrediza, type ReglaCorrediza } from './corredizas'
import { PIEZA } from './pieceNames'
import { improvePlan, mejorPlan, planSheets, planSig, sawSteps, slotsPara, type PlanOpts, type PlanSlot, type SavedPlan, type SheetPlan } from './sheetPlan'

export const SHEET = { largo: 244, ancho: 122 }
/** La hoja si no se dicen los costos del taller (mm): sin refilar y con disco de 2 mm. */
export const HOJA: SheetSpec = { l: 2440, a: 1220, sierra: 2, refile: 0 }

export type FurnitureKind = 'bajo' | 'alacena' | 'closet' | 'tv' | 'escritorio' | 'librero' | 'bano' | 'barra'
export const KIND_LABEL: Record<FurnitureKind, string> = {
  bajo: 'Cocina – mueble bajo',
  alacena: 'Cocina – alacena',
  closet: 'Closet',
  tv: 'Mueble de TV',
  escritorio: 'Escritorio',
  librero: 'Librero',
  bano: 'Mueble de baño',
  barra: 'Barra / mostrador',
}

export type CutSpec = {
  kind: FurnitureKind
  largo: number
  alto: number
  fondo: number
  puertas: number
  cajones: number
  entrepanos: number
  divisiones: number
  /** Grosor de la melamina en mm. */
  grosor: number
  /** Escritorio en L: largo del retorno (cm), medido desde la esquina. 0 o vacío = recto. */
  retorno?: number
  /** Cocina: cómo se reparte el largo en módulos de 1 m como máximo. */
  reparto?: Reparto
  /** Cocina: ancho puesto a mano de cada módulo (cm, por lugar); los que no tienen se reparten en partes iguales. */
  fijos?: (number | null)[]
  /** Cocina: cuántos módulos en total (vacío o 0 = los que salgan solos). */
  nMod?: number
  /** Cocina: cuántos módulos son de cajones (los demás son de puertas). Si hay cajones y no se indica, uno. */
  modCajones?: number
  /** Bajos de cocina: ya hay banco de material; los módulos con puertas llevan solo su marco y sus puertas. */
  banco?: true
  /** Closet: puertas abatibles (con bisagras) o corredizas (con riel). */
  puertaTipo?: PuertaTipo
  /** Closet: cuántos tubos para colgar. */
  tubos?: number
  /** Closet: lleva maletero (entrepaño corrido arriba de las torres). Si no se indica, sí. */
  maletero?: boolean
  /** Closet: costados exteriores de piso a techo. 0 = empotrado entre muros. */
  costados?: number
  /** No lleva fondo trasero (los fondos de cajón sí van). */
  sinFondo?: boolean
  /** Lo que ya se cobró por este mueble de un proyecto (centavos), mientras siga igual (`de`: su huella, ver `projectExtras`). */
  cobrado?: { cents: number; de: string }
  /** 2 = arma las piezas corregidas (ver carpentry.ts). Sin esto, el despiece de siempre. */
  tv?: 2 | 3 | 4 | 5
  /** Closet: el maletero va aparte, con sus propias puertas. */
  aparte?: true
  /** Closet de más de 2.44 m: sin fijo arriba, mientras sus puertas quepan en la hoja. */
  sinFijo?: true
  /** Closet con costados que da más trabajo: se cobra al precio por metro más alto. */
  dificil?: true
  /** Closet: cómo se cobra, si él lo escogió; sin esto, por metro. */
  cobro?: 'metro' | 'material'
  /** Closet corredizo: la regla de las hojas del taller, si no es la de fábrica (mm). */
  corr?: ReglaCorrediza
}

export type PuertaTipo = 'abatible' | 'corrediza'
export const PUERTA_LABEL: Record<PuertaTipo, string> = { abatible: 'Abatibles (con bisagras)', corrediza: 'Corredizas (con riel)' }

export const DEFAULT_SPECS: Record<FurnitureKind, CutSpec> = {
  bajo: { kind: 'bajo', largo: 100, alto: 90, fondo: 58, puertas: 2, cajones: 0, entrepanos: 1, divisiones: 0, grosor: 15 },
  alacena: { kind: 'alacena', largo: 100, alto: 70, fondo: 30, puertas: 2, cajones: 0, entrepanos: 1, divisiones: 0, grosor: 15 },
  closet: { kind: 'closet', largo: 240, alto: 240, fondo: 60, puertas: 0, cajones: 2, entrepanos: 3, divisiones: 1, grosor: 15, tubos: 2, puertaTipo: 'abatible', maletero: true, costados: 0 },
  tv: { kind: 'tv', largo: 180, alto: 45, fondo: 40, puertas: 2, cajones: 0, entrepanos: 1, divisiones: 2, grosor: 15 },
  escritorio: { kind: 'escritorio', largo: 120, alto: 75, fondo: 60, puertas: 0, cajones: 2, entrepanos: 0, divisiones: 0, grosor: 15 },
  librero: { kind: 'librero', largo: 90, alto: 180, fondo: 30, puertas: 0, cajones: 0, entrepanos: 4, divisiones: 0, grosor: 15 },
  bano: { kind: 'bano', largo: 80, alto: 60, fondo: 45, puertas: 2, cajones: 0, entrepanos: 1, divisiones: 0, grosor: 15 },
  barra: { kind: 'barra', largo: 150, alto: 105, fondo: 45, puertas: 0, cajones: 0, entrepanos: 1, divisiones: 1, grosor: 15 },
}
/** El mueble de fábrica con que se hizo un trabajo: antes (sin `tv: 3`) la alacena era de 32 de fondo; así lo guardado no cambia de precio ni de piezas. */
export const deFabrica = (kind: FurnitureKind, tv: 2 | 3 | 4 | 5 = 2): CutSpec => (kind === 'alacena' && tv < 3 ? { ...DEFAULT_SPECS.alacena, fondo: 32 } : DEFAULT_SPECS[kind])

/** Lo que mide la cubierta del retorno de un escritorio en L (lo que sobresale del fondo del principal); 0 si es recto. */
export const deskReturn = (s: { retorno?: number; fondo: number }) => { const r = Math.max(0, s.retorno ?? 0) - Math.max(0, s.fondo); return r >= 30 ? r : 0 }

/** «tubo» no es de hoja: se corta a lo largo (su ancho es 0) y no entra en el acomodo. */
export type Material = 'melamina' | 'fondo' | 'tubo'
export type Piece = { name: string; qty: number; largo: number; ancho: number; material: Material; /** El largo y el ancho van como se escribieron (largo = sentido de la veta), aunque el ancho sea mayor. */ fiel?: true; /** Sus cantos, si ya se saben. */ e?: string; /** Puerta por dentro, al ras. */ dentro?: true }

const r1 = (n: number) => Math.round(n * 10) / 10
const int = (n: number) => Math.max(0, Math.round(n || 0))

/** Alto del zoclo de los muebles bajos, ancho de los amarres, alto de la caja y del frente de un cajón, y ancho de la cajonera del escritorio. */
const ZOCLO = 10
const AMARRE = 10
const CAJA_CAJON = 12
const FRENTE_CAJON = 18
const CAJONERA = 40
/** El marco de los que van en banco de material, igual que el del clóset empotrado (cm). */
const MARCO = 7
/** Lo que se enciman dos puertas corredizas y lo que se les quita de alto por el riel. */
const TRASLAPE = 3
const RIEL = 4
/** Cuántos módulos de cocina llevan cajones. */
export const drawerModules = (s: Pick<CutSpec, 'kind' | 'largo' | 'reparto' | 'cajones' | 'modCajones' | 'fijos' | 'nMod'>) =>
  isKitchen(s.kind) && int(s.cajones) > 0 ? Math.min(modules(s).length, int(s.modCajones ?? 1)) : 0
/** Bajos por medidas en banco de material (solo cuenta si llevan puertas). */
export const enBancoMed = (s: Pick<CutSpec, 'kind' | 'banco' | 'puertas'>) => s.kind === 'bajo' && !!s.banco && int(s.puertas) > 0
/** Las torres que se pidieron para un closet (se guardan como divisiones + 1). */
export const towers = (s: Pick<CutSpec, 'divisiones'>) => int(s.divisiones) + 1
/** Ancho y fondo de cada torre de closet: siempre 60 cm, para dejar espacio libre a los lados. */
export const TORRE = 60
/** De ancho, la torre con cajones de lo nuevo (`tv: 4`) es de 50 cm. */
export const anchoTorre = (s: { tv?: number }) => (conTope(s.tv) ? 50 : TORRE)
/** Alto del maletero de un closet (cm): lo normal son 50; lo guardado antes de `tv: 4` conserva sus 40. */
export const altoMaletero = (s: { tv?: number }) => (conTope(s.tv) ? MALETERO_MM / 10 : 40)
export const hasMaletero = (s: Pick<CutSpec, 'maletero'>) => s.maletero !== false
/** Costados exteriores de un closet: 0 (empotrado), 1 o 2. */
export const outerSides = (s: Pick<CutSpec, 'costados'>) => Math.min(2, int(s.costados ?? 0))

/** El closet con que se empieza: cajonera de 50 con su puerta y 3 cajones, dos puertas grandes, dos tubos y el fijo arriba. */
export const CLOSET_CASA: CutSpec = { ...DEFAULT_SPECS.closet, largo: 160, alto: 260, puertas: 3, cajones: 3, entrepanos: 2, divisiones: 0 }
/** Lo más ancho y lo más angosto de una puerta de closet (cm). */
export const PUERTA_CLOSET = { max: 60, min: 25 }
/**
 * El closet de la casa (`tv: 4`): cada torre lleva una puerta corta y abajo sus cajones a la vista; las demás puertas van completas en lo que
 * queda. Dice cuántas van en cada tramo, cuánto miden de ancho y el alto de los cajones; nada si sus puertas no alcanzan o no salen de buen ancho.
 */
export function comoCasa(s: CutSpec): { n: number; tramos: number[]; anchos: number[]; cajones: number } | undefined {
  const k = int(s.puertas), c = int(s.cajones), { n, ancho } = closetLayout(s), t = n === 1 ? 1 : n - 1
  if (s.kind !== 'closet' || !conTope(s.tv) || s.puertaTipo === 'corrediza' || !c || k < n + t) return undefined
  const tramos = Array.from({ length: t }, (_, i) => Math.floor((k - n) / t) + (i < (k - n) % t ? 1 : 0)), libre = (s.largo - ancho * n) / t, anchos = tramos.map((q) => libre / q), cajones = 30 * Math.min(3, c)
  const alto = s.alto - (s.aparte && hasMaletero(s) ? altoMaletero(s) : 0)
  return anchos.some((a) => a > PUERTA_CLOSET.max + 0.1 || a < PUERTA_CLOSET.min) || alto - cajones < 100 ? undefined : { n, tramos, anchos, cajones }
}

/** Con cuántas puertas de buen ancho queda como el de la casa a ese largo; nada si no se puede. */
export function puertasCasa(s: CutSpec): number | undefined {
  const { n, ancho } = closetLayout(s), t = n === 1 ? 1 : n - 1, puertas = n + t * Math.max(1, Math.ceil((s.largo - ancho * n) / t / PUERTA_CLOSET.max - 1e-9))
  return comoCasa({ ...s, puertas }) && puertas
}

/**
 * Cómo queda un closet: `n` torres de 60 cm (las que quepan) y el resto del largo libre para colgar.
 * Con una torre el espacio libre queda a un lado; con varias, las torres van a los extremos y repartidas, con un espacio entre cada dos.
 */
export function closetLayout(s: Pick<CutSpec, 'largo' | 'divisiones' | 'tv'>): { n: number; ancho: number; libre: number; espacios: number; espacio: number } {
  const L = Math.max(0, s.largo)
  const T = anchoTorre(s), ancho = Math.min(T, L)
  const n = Math.max(1, Math.min(towers(s), Math.floor(L / T + 1e-9) || 1))
  const libre = r1(Math.max(0, L - n * ancho))
  const espacios = libre > 0 ? (n === 1 ? 1 : n - 1) : 0
  return { n, ancho, libre, espacios, espacio: espacios ? r1(libre / espacios) : 0 }
}

/** Holgura de puertas y frentes, y lo que ocupa cada corredera. */
const LUZ = 0.3
const CORREDERA = 1.3

export type Reparto = 'auto' | 'metro' | 'iguales'
export const REPARTO_LABEL: Record<Reparto, string> = { auto: 'Automático', metro: 'De 1 m y el resto', iguales: 'Partes iguales' }
/** Largo máximo de un módulo de cocina (cm). */
export const MODULO_MAX = 100
export const isKitchen = (kind: FurnitureKind) => kind === 'bajo' || kind === 'alacena'

/**
 * Los módulos de un mueble de cocina: nunca de más de 1 m. Hasta 1 m es un solo módulo.
 * «metro»: partes de 1 m y la última con lo que sobra. «iguales»: todas del mismo largo.
 * «auto»: en 2 iguales si pasa de 1 m sin llegar a más de 2 m; si es más largo, de 1 m y el resto
 * (salvo que el resto quede de menos de 30 cm: entonces partes iguales). Los demás muebles van en una pieza.
 */
export function modules(s: Pick<CutSpec, 'kind' | 'largo' | 'reparto' | 'fijos' | 'nMod'>): number[] {
  const L = Math.max(0, s.largo)
  if (!isKitchen(s.kind)) return [L]
  // Cuántos módulos pidió (nunca menos de los que hacen falta para no pasar de 1 m).
  const want = int(s.nMod ?? 0)
  const lock = want > 0
  const n0 = lock ? Math.max(want, minModules(L)) : autoModules(s).length
  const fijos = (s.fijos ?? []).slice(0, lock ? n0 : undefined)
  if (fijos.some((x) => (x ?? 0) > 0)) return withFixed(L, n0, fijos, lock)
  return lock ? equalSplit(L, n0) : autoModules(s)
}

/** Los módulos que hacen falta como mínimo para que ninguno pase de 1 m. */
export const minModules = (largo: number) => Math.max(1, Math.ceil(Math.max(0, largo) / MODULO_MAX - 1e-9))

/** `n` partes iguales (el último se lleva el redondeo para que todo sume el largo). */
function equalSplit(L: number, n: number): number[] {
  const each = r1(L / n)
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? r1(L - each * (n - 1)) : each))
}

/**
 * Módulos con medida a mano: esos se quedan y lo que sobra del largo se reparte en partes iguales entre los demás.
 * Sin número de módulos pedido (`lock`): si a cada uno le tocaría más de 1 m se agrega otro; si menos de 30 cm, se
 * quita uno; si todos tienen medida y sobra largo, lo que sobra va en módulos nuevos al final. Con número pedido se
 * respeta (solo se agrega uno si alguno pasaría de 1 m).
 */
function withFixed(L: number, n0: number, fijos: (number | null)[], lock = false): number[] {
  const fx = (i: number) => { const v = fijos[i]; return v != null && v > 0 ? v : 0 }
  let slots = Math.max(n0, fijos.length)
  // Los lugares libres que pasan del último fijo se pueden agregar o quitar.
  const lastFixed = fijos.reduce<number>((a, v, i) => (v != null && v > 0 ? i : a), -1)
  const fixedSum = Array.from({ length: slots }, (_, i) => fx(i)).reduce((a, b) => a + b, 0)
  const free = L - fixedSum
  const freeCount = () => Array.from({ length: slots }, (_, i) => i).filter((i) => !fx(i)).length
  if (free > 0.05) {
    if (!freeCount() && !lock) slots += Math.ceil(free / MODULO_MAX - 1e-9)
    while (freeCount() && free / freeCount() > MODULO_MAX + 1e-9) slots++
    while (!lock && slots - 1 > lastFixed && freeCount() > 1 && free / freeCount() < 30) slots--
  } else if (!lock) {
    // Ya no sobra: quedan solo los que tienen medida (y los libres de en medio en 0 se quitan).
    slots = lastFixed + 1
  }
  const k = freeCount()
  const each = k ? r1(free / k) : 0
  const out: number[] = []
  let used = 0, seen = 0
  for (let i = 0; i < slots; i++) {
    if (fx(i)) { out.push(fx(i)); continue }
    if (free <= 0.05) continue
    seen++
    // El último libre se lleva el redondeo para que todo sume el largo.
    const w = seen === k ? r1(free - used) : each
    used += w
    out.push(w)
  }
  return out
}

function autoModules(s: Pick<CutSpec, 'kind' | 'largo' | 'reparto'>): number[] {
  const L = Math.max(0, s.largo)
  if (!isKitchen(s.kind) || L <= MODULO_MAX) return [L]
  const n = Math.ceil(L / MODULO_MAX - 1e-9)
  const rest = L - (n - 1) * MODULO_MAX
  const mode = s.reparto ?? 'auto'
  const equal = mode === 'iguales' || (mode === 'auto' && (n === 2 || rest < 30))
  return equal ? Array.from({ length: n }, () => r1(L / n)) : [...Array.from({ length: n - 1 }, () => MODULO_MAX), r1(rest)]
}

/** «3 módulos: 100 + 100 + 50 cm» (vacío si el mueble va en una pieza). */
export function modulesSummary(s: Pick<CutSpec, 'kind' | 'largo' | 'reparto' | 'fijos' | 'nMod'>): string {
  const m = modules(s)
  return m.length > 1 ? `${m.length} módulos: ${m.map((x) => String(r1(x))).join(' + ')} cm` : ''
}

/** Cuántas puertas lleva el maletero cuando va aparte: las mismas de abajo; con corredizas, de unos 60 cm. */
export const puertasMaletero = (s: Pick<CutSpec, 'largo' | 'puertas' | 'puertaTipo'>) => (s.puertaTipo === 'corrediza' ? Math.max(1, Math.round(s.largo / 60)) : int(s.puertas))
/** Lo que no cabe en la hoja, en partes (las puertas ya van con su fijo). */
const partidas = (ps: Piece[]): Piece[] => ps.flatMap((p) => (p.material === 'tubo' || Math.max(p.largo, p.ancho) <= SHEET.largo && Math.min(p.largo, p.ancho) <= SHEET.ancho ? [p] : aLaHoja([{ n: p.name, l: p.largo * 10, a: p.ancho * 10, q: p.qty, e: '----', ...(p.material === 'fondo' && { mdf: true }) }]).pieces.map((x): Piece => ({ ...p, name: x.n, qty: x.q, largo: r1(x.l / 10), ancho: r1(x.a / 10) }))))

/**
 * Las piezas de un mueble. Se omiten las que salen sin medida.
 * - Cocina: se arma por módulos (ver `modules`). Hay módulos con puertas (con sus entrepaños) y módulos con cajones
 *   (`modCajones`; solo cajones, con los frentes repartidos en todo el alto). Puertas y cajones son por módulo.
 * - Closet: torres sueltas de 60 × 60 cm con espacio libre entre ellas; cajones y entrepaños son por torre;
 *   las puertas (abatibles o corredizas) cubren todo el largo; los tubos van en los espacios libres. Puede llevar
 *   maletero (entrepaño corrido arriba) y 0, 1 o 2 costados exteriores (0 = empotrado entre muros).
 */
export function cutList(s: CutSpec): Piece[] {
  const hoy = (s.tv ?? 0) >= 5 ? piezasDeHoy.arma?.(s) : undefined
  if (hoy) return hoy
  const t = Math.max(0.3, (s.grosor || 15) / 10)
  const L = Math.max(0, s.largo)
  const H = Math.max(0, s.alto)
  const F = Math.max(0, s.fondo)
  const cajones = int(s.cajones)
  const entrepanos = int(s.entrepanos)
  const divisiones = int(s.divisiones)
  const raw: (Piece & { modulo: number })[] = []
  let modulo = 0
  const add = (name: string, qty: number, largo: number, ancho: number, material: Material = 'melamina') => {
    if (s.sinFondo && material === 'fondo' && !name.startsWith('Fondo de cajón')) return
    if (qty > 0 && largo > 0 && ancho > 0) raw.push({ name, qty, largo: r1(Math.max(largo, ancho)), ancho: r1(Math.min(largo, ancho)), material, modulo })
  }

  /** Las piezas de `n` cajones para un hueco de ese ancho (`frente`: ancho del frente si no es el de siempre). */
  const drawers = (n: number, hueco: number, frenteAlto: number, frente = hueco + t - LUZ, cajaAlto = CAJA_CAJON) => {
    if ((s.tv ?? 0) >= 5) {
      const cara = frenteAlto - LUZ, alto = altoCaja(cara * 10) / 10, largo = Math.min(CAJON.maxLargo, F * 10 - CAJON.menosFondo) / 10, ancho = hueco - CAJON.menosClaro / 10
      add('Frente de cajón', n, hueco - 2 * LUZ, cara)
      add('Lateral de cajón', n * 2, largo, alto)
      add('Frente y trasera de caja', n * 2, ancho - 2 * t, alto)
      add('Fondo de cajón', n, ancho - 2 * t + 0.8, largo - 2 * t + 0.8, 'fondo')
      return
    }
    const caja = hueco - 2 * CORREDERA
    add('Frente de cajón', n, frente, frenteAlto - LUZ)
    add('Lateral de cajón', n * 2, F - 5, cajaAlto)
    add('Frente y trasera de caja', n * 2, caja - 2 * t, cajaAlto)
    add('Fondo de cajón', n, caja - 0.2, F - 5, 'fondo')
  }

  if (s.kind === 'escritorio') {
    add('Cubierta', 1, L, F)
    add('Costado', 2, H - t, F)
    add('Faldón trasero', 1, L - 2 * t, 35)
    // En L: el retorno es otra cubierta que sale de la esquina, con su costado y su faldón.
    const R = deskReturn(s)
    if (R > 0) {
      add('Cubierta del retorno', 1, R, F)
      add('Costado del retorno', 1, H - t, F)
      add('Faldón del retorno', 1, R - t, 35)
    }
    if (cajones) {
      add('División de cajonera', 1, H - t, F - 2)
      add(`${PIEZA.base} de cajonera`, 1, CAJONERA, F - 2)
      drawers(cajones, CAJONERA, Math.min(FRENTE_CAJON, (H - t - 5) / cajones))
    }
    return raw.map(({ modulo: _m, ...p }) => p)
  }

  if (s.kind === 'closet') {
    const { n, ancho, espacio } = closetLayout(s)
    const D = TORRE
    const interior = ancho - 2 * t
    const fijo = (l: number, a: number) => { const x = tirasFijo(l * 10, a * 10); add(FIJO, x.q, x.l / 10, x.a / 10) }
    // Con maletero las torres llegan hasta su piso; sin él, de piso a techo.
    const alto = conTope(s.tv), MALETERO = altoMaletero(s), aparte = alto && !!s.aparte && hasMaletero(s)
    const HT = hasMaletero(s) ? H - MALETERO - t : H
    // Las puertas de abajo tapan media tabla del maletero y las de arriba, la otra media.
    const HP = aparte ? HT + t / 2 : H
    add(`${PIEZA.lateral} de torre`, 2 * n, HT, D)
    add(`${PIEZA.base} de torre`, n, interior, D)
    add(`${PIEZA.techo} de torre`, n, interior, D)
    add(PIEZA.repisa, entrepanos * n, interior - 0.2, D - 2)
    const puertas = int(s.puertas), casa = comoCasa(s)
    if (s.puertaTipo === 'corrediza' && puertas) {
      const k = Math.max(2, puertas)
      if (s.tv) {
        const hoja = alto ? corredizaConFijo(L * 10, (aparte ? HT : H) * 10, k, s.corr, fijoSiempre(s.tv) && !s.sinFijo && !aparte && H * 10 > HOJA_ALTO) : { ...hojaCorrediza(L * 10, H * 10, k, s.corr), fijo: 0 }
        add('Puerta corrediza', k, hoja.h / 10, hoja.w / 10)
        if (hoja.fijo) fijo(L, hoja.fijo / 10)
      }
      else add('Puerta corrediza', k, H - RIEL, (L + TRASLAPE * (k - 1)) / k)
    } else if (puertas) {
      const x = alto ? puertaYFijo((HP - LUZ) * 10, fijoSiempre(s.tv) && !s.sinFijo && !aparte && H * 10 > HOJA_ALTO) : { puerta: (H - LUZ) * 10, fijo: 0 }
      if (casa) {
        casa.tramos.forEach((q, i) => add('Puerta', q, x.puerta / 10, casa.anchos[i] - LUZ))
        add('Puerta sobre los cajones', n, x.puerta / 10 - casa.cajones, ancho - LUZ)
      } else add('Puerta', puertas, x.puerta / 10, L / puertas - LUZ)
      if (x.fijo) fijo(L - LUZ, x.fijo / 10)
    }
    if (aparte && casa) { add('Puerta de maletero', n, MALETERO + t / 2 - LUZ, ancho - LUZ); casa.tramos.forEach((q, i) => add('Puerta de maletero', q, MALETERO + t / 2 - LUZ, casa.anchos[i] - LUZ)) }
    else if (aparte && puertas) { const n = puertasMaletero(s); add('Puerta de maletero', n, MALETERO + t / 2 - LUZ, L / n - LUZ) }
    if (cajones) {
      // A la vista, el frente tapa la torre completa y la caja es más alta.
      const caja = interior - 2 * CORREDERA, frente = casa ? casa.cajones / cajones - LUZ : FRENTE_CAJON - LUZ, ca = casa ? Math.max(8, Math.min(25, frente - 4)) : CAJA_CAJON
      add('Frente de cajón', cajones * n, casa ? ancho - LUZ : interior - LUZ, frente)
      add('Lateral de cajón', cajones * n * 2, D - 5, ca)
      add('Frente y trasera de caja', cajones * n * 2, caja - 2 * t, ca)
      add('Fondo de cajón', cajones * n, caja - 0.2, D - 5, 'fondo')
    }
    add('Fondo de torre', n, HT - 0.4, ancho - 0.4, 'fondo')
    if (hasMaletero(s)) {
      // El piso del maletero corre todo el largo; si no cabe en una hoja se parte en tramos iguales.
      const tramos = Math.max(1, Math.ceil(L / SHEET.largo - 1e-9))
      add(PIEZA.maletero, tramos, L / tramos, D)
    }
    add(`${PIEZA.lateral} exterior`, outerSides(s), H, D)
    const tubos = int(s.tubos ?? 0)
    if (tubos && espacio > 1) raw.push({ name: 'Tubo para colgar', qty: tubos, largo: r1(espacio - 0.5), ancho: 0, material: 'tubo', modulo })
    const todas = raw.map(({ modulo: _m, ...p }) => p)
    return alto ? partidas(todas) : todas
  }

  const bajo = s.kind === 'bajo'
  const kitchen = isKitchen(s.kind)
  const cuerpo = bajo ? H - ZOCLO : H
  // Cada largo de módulo distinto se despieza una vez y se multiplica por cuántos hay de ese largo.
  const widths = modules(s), marco = enBancoMed(s)
  // Los cajones van en los primeros módulos (los más largos).
  const conCajones = drawerModules(s)
  for (const w of [...new Set(widths)]) {
    modulo = w
    const veces = widths.filter((x) => x === w).length
    const nCaj = kitchen ? widths.slice(0, conCajones).filter((x) => x === w).length : 0
    const interior = w - 2 * t
    const hueco = (interior - divisiones * t) / (divisiones + 1)
    // Los de puertas en banco de material no llevan caja; los de cajones, completa.
    const cajas = marco ? nCaj : veces
    if (marco) {
      add('Marco de lado', 2 * (veces - nCaj), cuerpo, MARCO)
      add('Marco de arriba', veces - nCaj, interior, MARCO)
    }
    add(PIEZA.lateral, 2 * cajas, cuerpo, F)
    add(PIEZA.base, cajas, interior, F)
    if (bajo) {
      add('Amarre superior', 2 * cajas, interior, AMARRE)
      add('Zoclo', cajas, w, ZOCLO)
    } else add(PIEZA.techo, cajas, interior, F)
    add('División vertical', divisiones * cajas, cuerpo - (bajo ? t : 2 * t), F - 2)
    add('Fondo trasero', cajas, cuerpo - 0.4, w - 0.4, 'fondo')

    if (kitchen) {
      // Un módulo angosto lleva una sola puerta.
      const puertas = Math.min(int(s.puertas), widths.length > 1 && w <= 60 ? 1 : Infinity)
      // Módulos con puertas: sus puertas y entrepaños.
      add(PIEZA.repisa, marco ? 0 : entrepanos * (veces - nCaj), hueco - 0.2, F - 2)
      if (puertas) add('Puerta', puertas * (veces - nCaj), cuerpo - LUZ, w / puertas - LUZ)
      // Módulos con cajones: solo cajones, con los frentes repartidos en todo el alto.
      if (nCaj) drawers(cajones * nCaj, interior, cuerpo / cajones, s.tv ? w - LUZ : undefined)
      continue
    }

    add(PIEZA.repisa, entrepanos, hueco - 0.2, F - 2)
    const puertas = int(s.puertas)
    if (s.tv && puertas && cajones) {
      // Puertas y cajones no pueden ir uno sobre otro: con divisiones, los cajones van apilados en el primer hueco y las
      // puertas tapan lo demás; sin divisiones, los cajones van arriba a todo el ancho y las puertas abajo.
      if (divisiones) {
        const frente = hueco + 1.5 * t
        const alto = cuerpo / cajones <= 30 ? cuerpo / cajones : FRENTE_CAJON
        drawers(cajones, hueco, alto, frente - LUZ, Math.min(CAJA_CAJON, alto - 4))
        add('Puerta', puertas, cuerpo - LUZ, (w - frente) / puertas - LUZ)
      } else {
        const alto = Math.min(FRENTE_CAJON, cuerpo / 2 / cajones)
        drawers(cajones, hueco, alto, w - LUZ, Math.min(CAJA_CAJON, alto - 4))
        add('Puerta', puertas, cuerpo - cajones * alto - LUZ, w / puertas - LUZ)
      }
      continue
    }
    if (puertas) add('Puerta', puertas, cuerpo - LUZ, w / puertas - LUZ)
    if (cajones) drawers(cajones, hueco, FRENTE_CAJON)
  }
  // Piezas iguales de módulos distintos se juntan; si una misma pieza cambia de medida según el módulo, se dice de cuál es.
  const merged: (Piece & { modulo: number })[] = []
  for (const p of raw) {
    const same = merged.find((m) => m.name === p.name && m.largo === p.largo && m.ancho === p.ancho && m.material === p.material)
    if (same) same.qty += p.qty
    else merged.push({ ...p })
  }
  return merged.map(({ modulo: m, ...p }) => (merged.filter((x) => x.name === p.name).length > 1 ? { ...p, name: `${p.name} (módulo de ${r1(m)})` } : p))
}

/** Nombre corto de cada mueble en la lista de un proyecto («Mueble de TV», «Closet 2»…). */
export function furnitureLabels(specs: CutSpec[]): string[] {
  const total: Partial<Record<FurnitureKind, number>> = {}
  for (const s of specs) total[s.kind] = (total[s.kind] ?? 0) + 1
  const seen: Partial<Record<FurnitureKind, number>> = {}
  return specs.map((s) => {
    seen[s.kind] = (seen[s.kind] ?? 0) + 1
    return (total[s.kind] ?? 0) > 1 ? `${KIND_LABEL[s.kind]} ${seen[s.kind]}` : KIND_LABEL[s.kind]
  })
}

/**
 * Las piezas de todo un proyecto. Con un solo mueble salen igual que en `cutList`; con varios, cada pieza lleva
 * el nombre de su mueble por delante y todas se acomodan juntas en las mismas hojas.
 */
export function projectPieces(specs: CutSpec[]): Piece[] {
  if (specs.length === 1) return cutList(specs[0])
  const labels = furnitureLabels(specs)
  return specs.flatMap((s, i) => cutList(s).map((p) => ({ ...p, name: `${labels[i]} · ${p.name}` })))
}

/**
 * Metros de cubrecanto: puertas, frentes de cajón y cubiertas llevan canto en sus cuatro lados; las demás piezas
 * de melamina, solo en el lado largo que queda a la vista (el frente). Las piezas ocultas del cajón no llevan.
 */
export function edgeMeters(pieces: Piece[]): number {
  let cm = 0
  for (const p of pieces) {
    if (p.material !== 'melamina') continue
    const name = p.name.includes(' · ') ? p.name.slice(p.name.lastIndexOf(' · ') + 3) : p.name
    if (/^(Lateral de cajón|Frente y trasera de caja|Amarre|Zoclo)/.test(name)) continue
    cm += p.qty * (/^(Puerta|Frente de cajón|Cubierta)/.test(name) ? 2 * (p.largo + p.ancho) : p.largo)
  }
  return Math.round(cm / 10) / 10
}

// ——— El acomodo que se ve en todas las pantallas ———

/** Acomodos completos hechos en la Lista de cortes desde que se abrió la app: los usan también las demás pantallas. */
const completos = new Map<string, SheetPlan>()
/** Los rápidos ya hechos, para no repetirlos en cada pantalla. */
const rapidos = new Map<string, SheetPlan>()
const guarda = (m: Map<string, SheetPlan>, sig: string, p: SheetPlan) => { m.delete(sig); m.set(sig, p); if (m.size > 60) m.delete(m.keys().next().value!); return p }

/**
 * El acomodo de una lista de piezas, el mismo en el Cotizador, el proyecto, la Lista de cortes, lo guardado y la obra.
 * La huella se saca solo con las piezas de ese material, en su orden: así no importa si la lista trae también fondos.
 */
export type LectorPlan = {
  /** El que se dibuja: el guardado, el ya mejorado, el de la Lista de cortes o el rápido. */
  (guardado?: SavedPlan): SheetPlan
  /** Solo el guardado (si es de estas mismas piezas y opciones). */
  guardado(g?: SavedPlan): SheetPlan | undefined
  /** El guardado, el ya mejorado o el de la Lista de cortes, sin calcular nada. */
  visto(g?: SavedPlan): SheetPlan | undefined
  /** Busca uno mejor en segundo plano; desde ahí lo enseñan todas las pantallas. */
  mejora(start?: SheetPlan, signal?: AbortSignal): Promise<SheetPlan>
  /** La huella de estas piezas y opciones. */
  huella(): string
  /** Un acomodo con el índice de guardado, pasado al de estas piezas. */
  deGuardado(p: SheetPlan): SheetPlan
  /** Cómo se guarda en `SavedPlan.tablero` o `SavedPlan.fondo`. */
  paraGuardar(p?: SheetPlan): { sig: string; plan: SheetPlan }
  /** Un acomodo completo hecho aparte: se queda para todas las pantallas. */
  recuerda(l: OptLayout): SheetPlan
}

export function lectorPlan(pieces: BPiece[], idx: number[], sheet: SheetSpec, o: PlanOpts = {}): LectorPlan {
  const at = new Map(idx.map((i, n) => [i, n]))
  const igual = idx.every((i, n) => i === n)
  const mueve = <T extends { sheets: OptLayout['sheets']; tooBig: number[] }>(p: T, to: (i: number) => number): T => (igual ? p : { ...p, sheets: p.sheets.map((s) => ({ ...s, placed: s.placed.map((q) => ({ ...q, i: to(q.i) })) })), tooBig: p.tooBig.map(to) })
  const junta = (i: number) => at.get(i) ?? -1, suelta = (n: number) => idx[n] ?? -1
  let c: { list: BPiece[]; seq: number[]; o: PlanOpts } | undefined
  const compacto = () => (c ??= igual && pieces.length === idx.length ? { list: pieces, seq: idx, o } : {
    list: idx.map((i) => pieces[i]), seq: idx.map((_, n) => n),
    o: { ...o, ...(o.turn && { turn: idx.map((i) => o.turn![i]) }), ...(o.lock && { lock: idx.map((i) => o.lock![i]) }), ...(o.fijas && { fijas: mueve({ sheets: o.fijas, tooBig: [] }, junta).sheets }) },
  })
  let sigs: { suya: string; toda: string } | undefined
  const huellas = () => (sigs ??= (() => { const k = compacto(), suya = planSig(k.list, k.seq, sheet, k.o); return { suya, toda: igual ? suya : planSig(pieces, idx, sheet, o) } })())
  // Las pantallas leen el acomodo muchas veces: que sea siempre el mismo objeto mientras no haya uno mejor.
  let ya: { de: SheetPlan; es: SheetPlan } | undefined
  const suelto = (p: SheetPlan) => (igual ? p : ya?.de === p ? ya.es : (ya = { de: p, es: mueve(p, suelta) }).es)
  // Con desempate propio (la obra) no se comparte: la huella no lo distingue.
  const alInstante = () => { const { suya } = huellas(), k = compacto(); return suelto((!o.puntaje && rapidos.get(suya)) || guarda(o.puntaje ? new Map() : rapidos, suya, planSheets(k.list, k.seq, sheet, k.o))) }
  let rapido: SheetPlan | undefined
  // De quién son: el fondo, o el tablero que dicen sus piezas (las que no dicen van con el primero, como en `tablerosDe`).
  const dueno = { fondo: idx.length > 0 && idx.every((i) => pieces[i]?.mdf), mat: tablaKey(pieces[idx[0]]?.mat ?? pieces.find((p) => !p.mdf && p.mat)?.mat), otro: pieces.findIndex((p) => !p.mdf) !== idx[0] }
  const guardado = (g?: SavedPlan) => {
    if (!g) return undefined
    const { suya, toda } = huellas()
    for (const s of slotsPara(g, dueno)) { if (s.sig === suya) return suelto(s.plan); if (s.sig === toda) return s.plan }
    return undefined
  }
  const visto = (g?: SavedPlan) => {
    const { suya, toda } = huellas()
    const busca = (sig: string) => { let no = false; const p = mejorPlan(sig, undefined, () => { no = true; return undefined as unknown as SheetPlan }); return no ? undefined : p }
    const s = guardado(g)
    if (s) return s
    const p = busca(suya)
    if (p) return suelto(p)
    const t = igual ? undefined : busca(toda), f = completos.get(suya)
    return t ?? (f && suelto(f))
  }
  const leer = ((g?: SavedPlan) => visto(g) ?? (rapido ??= alInstante())) as LectorPlan
  return Object.assign(leer, {
    guardado, visto, huella: () => huellas().suya, deGuardado: suelto,
    mejora: async (start?: SheetPlan, signal?: AbortSignal) => { const k = compacto(); return suelto(await improvePlan(k.list, k.seq, sheet, mueve(start ?? leer(), junta), k.o, signal)) },
    paraGuardar: (p?: SheetPlan) => ({ sig: huellas().suya, plan: mueve(p ?? leer(), junta) }),
    recuerda: (l: OptLayout) => {
      const { suya } = huellas(), q = (rapido ??= alInstante())
      const guias = l.sheets.flatMap((s) => sawSteps(s, sheet).slice(1).map((x) => x.guia))
      const nuevas = l.sheets.filter((s) => !s.size).length
      const p: SheetPlan = { ...l, mode: o.mode === 'largo' || o.mode === 'ancho' ? o.mode : 'mixto', bound: q.bound, optimo: nuevas === q.bound, ajustes: guias.filter((g, i) => g !== guias[i - 1]).length, refilados: l.sheets.filter((s) => !s.size && sheet.refile > 0).length * 4, motor: 2, terminado: nuevas === q.bound }
      guarda(completos, suya, mueve(p, junta))
      return p
    },
  })
}

/** El acomodo del tablero y del fondo como se guarda con la cotización, la obra o la lista de cortes. */
export function planGuardado(p: { board?: LectorPlan; mdf?: LectorPlan; /** Los tableros, cuando son más de uno (en lugar de `board`). */ tableros?: { key: string; lector: LectorPlan }[] }, antes?: SavedPlan): SavedPlan {
  const uno = (l?: LectorPlan) => { const x = l?.paraGuardar(l(antes)); return x && (x.plan.sheets.length || x.plan.tooBig.length) ? x : undefined }
  const varios = (p.tableros?.length ?? 0) > 1 ? p.tableros!.flatMap((t) => { const x = uno(t.lector); return x ? [{ ...x, mat: t.key }] : [] }) : undefined
  const [tablero, ...otros] = varios ?? [uno(p.board)], fondo = uno(p.mdf)
  return { at: new Date().toISOString(), ...(tablero && { tablero }), ...(fondo && { fondo }), ...(varios && otros.length && { otros: otros as PlanSlot[] }) }
}

export type Placed = { name: string; x: number; y: number; w: number; h: number }
/** `rest`: el sobrante rectangular más grande de la hoja (un retazo aprovechable), en cm. */
export type SheetLayout = { pieces: Placed[]; usedPct: number; rest: { w: number; h: number }; /** Todos los huecos libres de la hoja (cm). */ free: { w: number; h: number }[] }
export type Packing = { sheets: SheetLayout[]; tooBig: Piece[] }

/** La hoja y el disco del taller («Mis costos») y el acomodo guardado con la cotización o la obra. */
export type PackOpts = { hoja?: SheetSpec; guardado?: SavedPlan }
/** La hoja de cada material: el fondo de 3 mm viene de 2.44 × 1.22 y no se refila. */
export const hojaDe = (material: Material, hoja: SheetSpec = HOJA): SheetSpec => (material === 'fondo' ? { ...HOJA, sierra: hoja.sierra } : hoja)

/** Las piezas de un material (cm) en milímetros, como las usan el taller y el .sct, y su acomodo. */
export function planCm(pieces: Piece[], material: Material, girar = true, { hoja, guardado }: PackOpts = {}): { list: BPiece[]; de: Piece[]; sheet: SheetSpec; plan: SheetPlan; lector: LectorPlan } {
  const de = pieces.filter((p) => p.material === material && p.qty > 0)
  const list = de.map((p): BPiece => {
    const l = Math.round(p.largo * 10), a = Math.round(p.ancho * 10)
    return { n: p.name, l: p.fiel ? l : Math.max(l, a), a: p.fiel ? a : Math.min(l, a), q: p.qty, e: '----', ...(p.fiel && { fiel: true as const }), ...(material === 'fondo' && { mdf: true }) }
  })
  const sheet = hojaDe(material, hoja)
  // El fondo no tiene veta: siempre se puede girar, igual que en los muebles de Bases.
  const lector = lectorPlan(list, list.map((_, i) => i), sheet, { veta: material === 'fondo' ? false : !girar })
  return { list, de, sheet, plan: lector(guardado), lector }
}

/**
 * Acomoda las piezas de un material en hojas, con el mismo acomodo que se ve en el Cotizador, la obra y el .sct: todo sale
 * con cortes de lado a lado (como en la escuadradora). Con `girar` las piezas pueden ir atravesadas; sin él conservan el
 * sentido de la veta (su largo a lo largo de la hoja).
 */
export function pack(pieces: Piece[], material: Material, girar = true, o: PackOpts = {}): Packing {
  const { list, de, plan } = planCm(pieces, material, girar, o)
  const cm = (mm: number) => Math.round(mm) / 10
  return {
    sheets: plan.sheets.map((s) => ({
      pieces: s.placed.map((p) => ({ name: list[p.i].n, x: cm(p.x), y: cm(p.y), w: cm(p.w), h: cm(p.h) })), usedPct: s.usedPct,
      rest: s.free.reduce((m, f) => (f.w * f.h > m.w * m.h * 100 ? { w: cm(Math.max(f.w, f.h)), h: cm(Math.min(f.w, f.h)) } : m), { w: 0, h: 0 }),
      free: s.free.map((f) => ({ w: cm(f.w), h: cm(f.h) })),
    })),
    tooBig: plan.tooBig.map((i) => de[i]),
  }
}

const num = (n: number) => String(r1(n))
export const specTitle = (s: CutSpec) => `${KIND_LABEL[s.kind]} de ${num(s.largo)} × ${num(s.alto)} × ${num(s.fondo)} cm${modulesSummary(s) ? ` (${modulesSummary(s)})` : ''}`
export const projectTitle = (specs: CutSpec[]) => (specs.length === 1 ? specTitle(specs[0]) : `Proyecto de ${specs.length} muebles`)

/** La lista para copiar o mandar por WhatsApp. */
export function cutListText(input: CutSpec | CutSpec[], girar = true, saved?: Piece[], o: PackOpts = {}): string {
  const specs = Array.isArray(input) ? input : [input]
  const s = specs[0]
  const pieces = saved ?? projectPieces(specs)
  const out = [`*Despiece: ${projectTitle(specs)}*`]
  if (specs.length > 1) furnitureLabels(specs).forEach((label, i) => out.push(`${label}: ${num(specs[i].largo)} × ${num(specs[i].alto)} × ${num(specs[i].fondo)} cm`))
  for (const [material, label] of [['melamina', `Melamina de ${s.grosor} mm`], ['fondo', 'Fondo de 3 mm']] as const) {
    const mine = pieces.filter((p) => p.material === material)
    if (!mine.length) continue
    const { sheets, tooBig } = pack(pieces, material, girar, o), hoja = hojaDe(material, o.hoja)
    out.push('', `*${label}* — ${sheets.length} ${sheets.length === 1 ? 'hoja' : 'hojas'} de ${num(hoja.l / 10)} × ${num(hoja.a / 10)} cm`)
    for (const p of mine) out.push(`${p.qty} × ${p.name}: ${num(p.largo)} × ${num(p.ancho)} cm`)
    for (const p of tooBig) out.push(`⚠ ${p.name} (${num(p.largo)} × ${num(p.ancho)} cm) no cabe en una hoja: hay que unir dos piezas.`)
  }
  const canto = edgeMeters(pieces)
  if (canto > 0) out.push('', `*Canto*: ${canto} m`)
  const tubes = pieces.filter((p) => p.material === 'tubo')
  if (tubes.length) {
    out.push('', '*Tubos*')
    for (const p of tubes) out.push(`${p.qty} × ${p.name}: ${num(p.largo)} cm`)
  }
  return out.join('\n')
}
