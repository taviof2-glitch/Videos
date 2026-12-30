// Asistente de cocinas: reparte cada pared en módulos de medidas estándar (máximo 1 m) respetando fregadero, estufa y refri,
// y avisa de los errores de diseño más comunes. Medidas en mm.
import type { BaseOpts, BaseState } from './bases'
import type { TonosCocina, TonosModulo } from './kitchenTonos'
import { avisoTarja } from './accesorios'
import { cmTexto } from './medida'

export type Forma = 'lineal' | 'L' | 'U' | 'paralela'
export type Pared = 'A' | 'B' | 'C'
export type Spot = { pared: Pared; /** Distancia desde el inicio de la pared hasta la orilla del aparato (mm). */ pos: number; ancho: number }

export type KitchenState = {
  forma: Forma
  /** Largo de cada pared en mm (B solo en L y U; C solo en U). */
  paredes: Record<Pared, number>
  fregadero: Spot
  estufa: Spot
  refri: Spot
  alacenas: boolean
  torre: boolean
  /** Mueble (alacena corta) arriba del refri. */
  sobreRefri?: boolean
  /** Ya hay banco de material: los de abajo con puertas llevan solo su marco y sus puertas; las cajoneras, completas. */
  banco?: true
  /** La lista editada a mano; si falta, se reparte sola. */
  modules?: KModule[]
  /** Lo que va de otro color que la cocina, por grupo (ver kitchenTonos.ts). */
  tonos?: TonosCocina
  /** 2 = los aparatos nunca se enciman con el esquinero ni la fila rebasa la pared (ver carpentry.ts). Sin esto, el reparto de siempre. */
  tv?: 2 | 3 | 4 | 5
}

export type KKind = 'bajo' | 'cajonera' | 'fregadero' | 'estufa' | 'refri' | 'esquinero' | 'ajuste' | 'alacena' | 'torre'
export type KModule = { id: string; pared: Pared; kind: KKind; ancho: number; /** Sus propios colores. */ tonos?: TonosModulo; /** Este sí (o este no) va en banco de material, distinto que la cocina. */ banco?: boolean; /** Puertas (0 = abierto); si falta, 2 desde 60 cm. */ puertas?: number; /** Cajones de la cajonera (3 si falta). */ cajones?: number; /** Alto de la alacena o de la torre (mm). */ alto?: number; /** Medida puesta a mano: al repartir no se mueve. */ fijo?: boolean; /** Alacena que va encima del refri (en el 3D se pone sobre él). */ sobre?: 'refri' }

/** Puertas, cajones y alto que de verdad lleva un módulo (con lo normal cuando no se ha cambiado). */
/** Desde la orilla (mm). Puede ir en 0, pero «1.20» son metros. */
export const ORILLA: [number, number] = [50, 9000]
/** Lo normal de cada módulo (mm) y su medida de siempre. */
export const anchoNormal = (kind: KKind): { rango: [number, number]; normal: number } => (kind === 'ajuste' ? { rango: [20, 300], normal: 50 } : kind === 'refri' ? { rango: [500, 1200], normal: 900 } : { rango: [150, 1200], normal: 600 })
export const modDoors = (m: KModule) => (m.kind === 'cajonera' || m.kind === 'refri' || m.kind === 'ajuste' ? 0 : m.kind === 'esquinero' ? 1 : m.kind === 'estufa' || m.kind === 'torre' ? 2 : Math.max(0, Math.min(2, Math.round(m.puertas ?? (m.ancho >= 600 ? 2 : 1)))))
export const modDrawers = (m: KModule) => (m.kind === 'cajonera' ? Math.max(1, Math.min(6, Math.round(m.cajones ?? 3))) : 0)
export const modHeight = (m: KModule) => (m.kind === 'alacena' ? Math.max(250, Math.min(1000, m.alto ?? 700)) : m.kind === 'torre' ? Math.max(1500, Math.min(2400, m.alto ?? 2100)) : 780)

/** Catálogo de módulos ya hechos para agregar con un toque (medidas en mm). */
export type Preset = { name: string; kind: KKind; ancho: number; puertas?: number; cajones?: number; alto?: number; sobre?: 'refri' }
export const CATALOG: { group: string; items: Preset[] }[] = [
  { group: 'Bajos', items: [
    { name: 'Bajo 1 puerta', kind: 'bajo', ancho: 450, puertas: 1 },
    { name: 'Bajo 2 puertas', kind: 'bajo', ancho: 800, puertas: 2 },
    { name: 'Botellero', kind: 'bajo', ancho: 150, puertas: 0 },
    { name: 'Cajonera 2', kind: 'cajonera', ancho: 600, cajones: 2 },
    { name: 'Cajonera 3', kind: 'cajonera', ancho: 600, cajones: 3 },
    { name: 'Cajonera 4', kind: 'cajonera', ancho: 450, cajones: 4 },
    { name: 'Fregadero', kind: 'fregadero', ancho: 900, puertas: 2 },
    { name: 'Estufa', kind: 'estufa', ancho: 760 },
    { name: 'Ajuste', kind: 'ajuste', ancho: 50 },
  ] },
  { group: 'Altos', items: [
    { name: 'Alacena 1 puerta', kind: 'alacena', ancho: 450, puertas: 1, alto: 700 },
    { name: 'Alacena 2 puertas', kind: 'alacena', ancho: 800, puertas: 2, alto: 700 },
    { name: 'Alacena abierta', kind: 'alacena', ancho: 600, puertas: 0, alto: 700 },
    { name: 'Sobre campana', kind: 'alacena', ancho: 760, puertas: 2, alto: 400 },
    { name: 'Sobre refri', kind: 'alacena', ancho: 900, puertas: 2, alto: 400, sobre: 'refri' },
  ] },
  { group: 'Columnas', items: [
    { name: 'Torre despensa', kind: 'torre', ancho: 600, alto: 2100 },
    { name: 'Torre angosta', kind: 'torre', ancho: 450, alto: 2100 },
    { name: 'Refri', kind: 'refri', ancho: 900 },
  ] },
]

export const KIND_NAME: Record<KKind, string> = {
  bajo: 'Puertas', cajonera: 'Cajonera', fregadero: 'Fregadero', estufa: 'Estufa', refri: 'Refri', esquinero: 'Esquinero', ajuste: 'Ajuste', alacena: 'Alacena', torre: 'Torre',
}

/** Anchos estándar de módulo (mm), de costado a costado por fuera. Nunca más de 1 m. */
export const STD = [1000, 900, 800, 750, 600, 500, 450, 400, 300]
const CORNER = 900
const TOWER = 600

export const DEFAULT_KITCHEN: KitchenState = {
  forma: 'L', paredes: { A: 3000, B: 2400, C: 2000 },
  fregadero: { pared: 'A', pos: 1200, ancho: 900 }, estufa: { pared: 'B', pos: 300, ancho: 600 }, refri: { pared: 'A', pos: 0, ancho: 750 },
  alacenas: true, torre: false, sobreRefri: true,
}

/** Lo más corta y lo más larga que puede ser una pared (mm). */
export const MIN_WALL = 300, MAX_WALL = 12000
/** Largo de una pared, siempre dentro de lo que se puede dibujar (un dato viejo o mal tecleado no debe trabar la app). */
export const wallLen = (k: Pick<KitchenState, 'paredes'>, pared: Pared) => Math.min(MAX_WALL, Math.max(0, k.paredes[pared] || 0))
/** La cocina con sus paredes ya dentro de los topes (para abrir un borrador guardado). */
export const safeKitchen = (k: KitchenState): KitchenState => ({ ...k, paredes: { A: Math.max(MIN_WALL, wallLen(k, 'A')), B: Math.max(MIN_WALL, wallLen(k, 'B')), C: Math.max(MIN_WALL, wallLen(k, 'C')) } })

export const walls = (k: Pick<KitchenState, 'forma'>): Pared[] => (k.forma === 'lineal' ? ['A'] : k.forma === 'L' || k.forma === 'paralela' ? ['A', 'B'] : ['A', 'B', 'C'])

/** Pasillo entre las dos filas de una cocina paralela (mm, de frente a frente) más los fondos de 550. */
const PASILLO = 1200

/**
 * Llena un tramo con anchos estándar: deja de 0 a 100 mm de sobrante (para el panel de ajuste) y usa los menos módulos posibles.
 * Devuelve los anchos y el sobrante.
 */
export function fill(len: number): { mods: number[]; rest: number } {
  if (len < 300) return { mods: [], rest: Math.max(0, len) }
  const u = 10
  const n = Math.floor(len / u)
  // Por cada largo (de 10 en 10 mm): cuántos módulos lleva la mejor forma de llenarlo (-1 = no se puede) y cuál fue el
  // último que se puso. Con eso basta para armar la lista al final, sin copiar listas en cada paso.
  const count = new Int32Array(n + 1).fill(-1)
  const last = new Int32Array(n + 1)
  count[0] = 0
  for (let i = 1; i <= n; i++) {
    for (const w of STD) {
      const j = i - w / u
      if (j < 0 || count[j] < 0) continue
      if (count[i] < 0 || count[j] + 1 < count[i]) { count[i] = count[j] + 1; last[i] = w }
    }
  }
  const build = (i: number) => { const mods: number[] = []; for (let at = i; at > 0; at -= last[at] / u) mods.push(last[at]); return mods.sort((a, b) => b - a) }
  // El sobrante más chico posible (hasta 100 mm), y con eso, los menos módulos.
  for (let rest = 0; rest <= 100; rest += u) {
    const i = n - rest / u
    if (i >= 0 && count[i] >= 0) return { mods: build(i), rest: len - i * u }
  }
  // No se pudo dejar ≤ 100: se usa el mejor posible.
  for (let i = n; i >= 0; i--) if (count[i] >= 0) return { mods: build(i), rest: len - i * u }
  return { mods: [], rest: len }
}

/** Dónde empieza la fila de abajo de una pared (mm): en L y en U, la pared que sale de un esquinero empieza después de él. */
export const rowStart = (k: Pick<KitchenState, 'forma'>, pared: Pared) => ((k.forma === 'L' && pared === 'B') || (k.forma === 'U' && pared === 'C') ? CORNER : 0)
/** Lo que ocupa al final de una pared el esquinero propio o el de la pared que sigue (mm). */
export const rowEnd = (k: Pick<KitchenState, 'forma'>, pared: Pared) => ((k.forma === 'L' && pared === 'A') || (k.forma === 'U' && pared !== 'C') ? CORNER : 0)
/** El lugar de un aparato ya sin encimarse en los esquineros (solo con `tv`): entre el del principio y el del final. */
function fitSpot(k: KitchenState, s: Spot): Spot {
  if (!k.tv) return s
  const from = k.forma === 'U' && s.pared === 'B' ? CORNER : rowStart(k, s.pared)
  const to = wallLen(k, s.pared) - rowEnd(k, s.pared) - s.ancho
  return { ...s, pos: Math.max(from, Math.min(to, s.pos)) }
}
/** Los módulos que van colgados arriba; los demás forman la fila de abajo. */
export const UPPER: KKind[] = ['alacena']
export const isUpper = (m: KModule) => UPPER.includes(m.kind)

let seq = 0
const id = () => `m${++seq}`

/** Lo que ocupa cada pared: esquineros en las esquinas y los aparatos en su lugar; lo demás se reparte. */
export function planKitchen(k: KitchenState): KModule[] {
  // Los ids salen iguales cada vez que se reparte la misma cocina: así lo que se toca en el 3D es lo mismo que está en la lista.
  seq = 0
  const out: KModule[] = []
  for (const pared of walls(k)) {
    const len = wallLen(k, pared)
    // Tramos ocupados: [inicio, fin, módulo].
    const fixed: [number, number, KModule][] = []
    const cornerAtEnd = (k.forma === 'L' && pared === 'A') || (k.forma === 'U' && pared === 'B')
    const cornerAtStart = k.forma === 'U' && pared === 'B'
    const blockedStart = rowStart(k, pared)
    const blockedEnd = k.forma === 'U' && pared === 'A' ? CORNER : 0
    if (cornerAtStart) fixed.push([0, CORNER, { id: id(), pared, kind: 'esquinero', ancho: CORNER }])
    if (cornerAtEnd) fixed.push([len - CORNER, len, { id: id(), pared, kind: 'esquinero', ancho: CORNER }])
    if (blockedStart) fixed.push([0, blockedStart, { id: id(), pared, kind: 'ajuste', ancho: 0 }])
    if (blockedEnd) fixed.push([len - blockedEnd, len, { id: id(), pared, kind: 'ajuste', ancho: 0 }])
    for (const [kind, s0] of [['fregadero', k.fregadero], ['estufa', k.estufa], ['refri', k.refri]] as const) {
      const s = fitSpot(k, s0)
      if (s.pared !== pared || !walls(k).includes(s.pared)) continue
      const start = Math.max(blockedStart, Math.min(len - s.ancho, s.pos))
      fixed.push([start, start + s.ancho, { id: id(), pared, kind, ancho: s.ancho }])
    }
    if (k.torre && pared === 'A') {
      // Al principio de la pared, después de lo que ya esté ahí (por ejemplo el refri).
      let start = 0
      for (const [a, b] of [...fixed].sort((x, y) => x[0] - y[0])) if (a < start + TOWER && b > start) start = b
      if (start + TOWER <= len) fixed.push([start, start + TOWER, { id: id(), pared, kind: 'torre', ancho: TOWER }])
    }
    fixed.sort((a, b) => a[0] - b[0])
    let at = 0
    const free = (end: number) => {
      const gap = end - at
      if (gap <= 0) return
      const { mods, rest } = fill(gap)
      for (const w of mods) out.push({ id: id(), pared, kind: 'bajo', ancho: w })
      if (rest >= 20) out.push({ id: id(), pared, kind: 'ajuste', ancho: Math.round(rest) })
    }
    for (const [a, b, m] of fixed) {
      free(a)
      if (m.ancho > 0) out.push(m)
      at = Math.max(at, b)
    }
    free(len)
  }
  if (k.alacenas) {
    // Alacenas arriba de los bajos (no sobre la estufa ni el refri, ni en las esquinas).
    for (const m of [...out]) {
      if (m.kind === 'bajo' || m.kind === 'cajonera' || m.kind === 'fregadero') out.push({ id: id(), pared: m.pared, kind: 'alacena', ancho: m.ancho })
      if (m.kind === 'refri' && k.sobreRefri) out.push(overFridge(m))
    }
  } else if (k.sobreRefri) {
    for (const m of [...out]) if (m.kind === 'refri') out.push(overFridge(m))
  }
  return out
}

/** Alto de fábrica del mueble de arriba del refri (mm). */
export const SOBRE_REFRI_ALTO = 400
function overFridge(m: KModule): KModule {
  return { id: id(), pared: m.pared, kind: 'alacena', ancho: m.ancho, puertas: 2, alto: SOBRE_REFRI_ALTO, fijo: true, sobre: 'refri' }
}

export const modulesOf = (k: KitchenState) => k.modules ?? planKitchen(k)

/** Se le puede poner solo marco: los de abajo que llevan puertas. */
export const cabeBanco = (m: KModule) => ['bajo', 'fregadero', 'estufa', 'esquinero'].includes(m.kind) && modDoors(m) > 0
/** Este módulo va en banco de material: sin caja, solo su marco y sus puertas. */
export const vaEnBanco = (k: Pick<KitchenState, 'banco'>, m: KModule) => cabeBanco(m) && (m.banco ?? !!k.banco)
const sinBanco = ({ banco: _b, ...m }: KModule): KModule => m
/** Toda la cocina en banco de material o con sus cajas completas. */
export function ponBanco(k: KitchenState, si: boolean): KitchenState { const { banco: _b, ...r } = k; return { ...r, ...(si && { banco: true as const }), ...(k.modules && { modules: k.modules.map(sinBanco) }) } }
/** Un solo módulo distinto a la cocina. */
export const ponBancoModulo = (k: KitchenState, id: string, si: boolean): KitchenState => ({ ...k, modules: modulesOf(k).map((m) => (m.id !== id ? m : si === !!k.banco ? sinBanco(m) : { ...sinBanco(m), banco: si })) })

/** Cómo se arma cada módulo en Bases (con las opciones de la cocina). */
export function moduleState(m: KModule, opts: BaseOpts, k: Pick<KitchenState, 'banco'> = {}): BaseState | undefined {
  const { banco: _b, ...resto } = opts, o: BaseOpts = { ...resto, iguales: 1, cubierta: false, ...(vaEnBanco(k, m) && { banco: true as const }) }
  const base = { alto: 780, fondo: 550 }
  switch (m.kind) {
    case 'bajo': return { key: 'coc_bajo', values: { ...base, ancho: m.ancho, puertas: modDoors(m), repisas: modDoors(m) ? 1 : 3 }, opts: o }
    case 'cajonera': return { key: 'coc_caj', values: { ...base, ancho: m.ancho, cajones: modDrawers(m) }, opts: o }
    case 'fregadero': return { key: 'coc_fregadero', values: { ...base, ancho: m.ancho, puertas: modDoors(m) }, opts: o }
    case 'estufa': return { key: 'coc_bajo', values: { ...base, ancho: m.ancho, puertas: 2, repisas: 0 }, opts: o }
    case 'esquinero': return { key: 'esquinero_L', values: { ladoA: CORNER, ladoB: CORNER, alto: 780, fondo: 550 }, opts: o }
    case 'alacena': return { key: 'alacena', values: { ancho: m.ancho, alto: modHeight(m), fondo: 300, puertas: modDoors(m), repisas: modHeight(m) >= 550 ? 1 : 0 }, opts: o }
    case 'torre': return { key: 'torre', values: { ancho: m.ancho, alto: modHeight(m), fondo: 600, repisas: 4, puertas: 2 }, opts: o }
    default: return undefined
  }
}

/** Metros de cubierta: lo que corre sobre los bajos (sin refri, torre ni alacenas). */
export const counterMeters = (mods: KModule[]) => mods.filter((m) => ['bajo', 'cajonera', 'fregadero', 'estufa', 'esquinero', 'ajuste'].includes(m.kind)).reduce((a, m) => a + m.ancho, 0) / 1000

/** Centro de un aparato en el plano (mm). A va en X; en L, B sube desde el final de A; en U, B va al fondo: el final de A y el principio de C son los que lo tocan. */
function point(k: KitchenState, s: Spot): [number, number] {
  const c = s.pos + s.ancho / 2
  const A = wallLen(k, 'A'), B = wallLen(k, 'B')
  if (k.forma === 'lineal') return [c, 0]
  if (k.forma === 'paralela') return s.pared === 'A' ? [c, 0] : [c, PASILLO + 2 * 550]
  if (k.forma === 'L') return s.pared === 'A' ? [c, 0] : [A, c]
  if (s.pared === 'B') return [c, A]
  if (s.pared === 'A') return [0, c]
  return [B, A - c]
}

type Appliance = 'fregadero' | 'estufa' | 'refri'
const APPLIANCES: Appliance[] = ['fregadero', 'estufa', 'refri']

/**
 * Dónde quedaron de verdad fregadero, estufa y refri. Con la lista hecha a mano se leen de ahí (cada módulo de abajo
 * empieza donde acaba el anterior, igual que en el 3D); un aparato que ya se quitó no sale.
 */
export function applianceSpots(k: KitchenState): Partial<Record<Appliance, Spot>> {
  if (!k.modules) return { fregadero: fitSpot(k, k.fregadero), estufa: fitSpot(k, k.estufa), refri: fitSpot(k, k.refri) }
  const out: Partial<Record<Appliance, Spot>> = {}
  for (const pared of walls(k)) {
    let at = rowStart(k, pared)
    for (const m of k.modules) {
      if (m.pared !== pared || isUpper(m)) continue
      const kind = APPLIANCES.find((a) => a === m.kind)
      if (kind && !out[kind]) out[kind] = { pared, pos: at, ancho: m.ancho }
      at += m.ancho
    }
  }
  return out
}

/** Avisos de diseño: triángulo de trabajo, aparatos entre módulos, huecos y alacenas. */
export function kitchenWarnings(k: KitchenState): string[] {
  const out: string[] = []
  const ws = walls(k)
  const spots = applianceSpots(k)
  const here = APPLIANCES.flatMap((n) => (spots[n] ? [[n, spots[n]] as const] : []))
  for (const [n, s] of here) if (!ws.includes(s.pared)) out.push(`El ${n} está en una pared que esta forma no tiene.`)
  if (out.length) return out
  const p = new Map(here.map(([n, s]) => [n, point(k, s)]))
  for (const [a, b] of [['fregadero', 'estufa'], ['estufa', 'refri'], ['refri', 'fregadero']] as const) {
    const pa = p.get(a), pb = p.get(b)
    if (!pa || !pb) continue
    const m = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) / 1000
    if (m < 1.2) out.push(`Triángulo de trabajo: ${a}–${b} queda a ${m.toFixed(2)} m (lo cómodo es de 1.2 a 2.7 m).`)
    else if (m > 2.7) out.push(`Triángulo de trabajo: ${a}–${b} queda a ${m.toFixed(2)} m (más de 2.7 m cansa).`)
  }
  const clash = (a?: Spot, b?: Spot) => !!a && !!b && a.pared === b.pared && a.pos < b.pos + b.ancho && b.pos < a.pos + a.ancho
  if (clash(spots.fregadero, spots.estufa)) out.push('El fregadero y la estufa se enciman: muévelos.')
  if (clash(spots.fregadero, spots.refri) || clash(spots.estufa, spots.refri)) out.push('El refri se encima con otro aparato: muévelo.')
  const tarja = spots.fregadero && avisoTarja(spots.fregadero.ancho, 550)
  if (tarja) out.push(tarja)
  if (spots.refri && spots.refri.ancho < 750) out.push('Para un refri de 70 cm deja un hueco de 75.')
  return out
}

/** «Cocina en L 300 + 180 cm». En milímetros solo para reconocer lo ya guardado. */
export function kitchenTitle(k: KitchenState, u: 'cm' | 'mm' = 'cm'): string {
  const ws = walls(k)
  const forma = k.forma === 'lineal' ? 'lineal' : k.forma === 'paralela' ? 'paralela' : `en ${k.forma}`
  return `Cocina ${forma} ${ws.map((w) => (u === 'cm' ? cmTexto(k.paredes[w]) : k.paredes[w])).join(' + ')} ${u}`
}
