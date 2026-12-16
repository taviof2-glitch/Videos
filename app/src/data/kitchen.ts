// Asistente de cocinas: reparte cada pared en módulos de medidas estándar (máximo 1 m) respetando fregadero, estufa y refri,
// y avisa de los errores de diseño más comunes. Medidas en mm.
import type { BaseOpts, BaseState } from './bases'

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
  /** La lista editada a mano; si falta, se reparte sola. */
  modules?: KModule[]
}

export type KKind = 'bajo' | 'cajonera' | 'fregadero' | 'estufa' | 'refri' | 'esquinero' | 'ajuste' | 'alacena' | 'torre'
export type KModule = { id: string; pared: Pared; kind: KKind; ancho: number; /** Puertas (0 = abierto); si falta, 2 desde 60 cm. */ puertas?: number; /** Cajones de la cajonera (3 si falta). */ cajones?: number; /** Alto de la alacena o de la torre (mm). */ alto?: number; /** Medida puesta a mano: al repartir no se mueve. */ fijo?: boolean; /** Alacena que va encima del refri (en el 3D se pone sobre él). */ sobre?: 'refri' }

/** Puertas, cajones y alto que de verdad lleva un módulo (con lo normal cuando no se ha cambiado). */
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
  const best: (number[] | undefined)[] = new Array(n + 1)
  best[0] = []
  for (let i = 1; i <= n; i++) {
    for (const w of STD) {
      const prev = best[i - w / u]
      if (i - w / u < 0 || !prev) continue
      const cand = [...prev, w]
      if (!best[i] || cand.length < best[i]!.length) best[i] = cand
    }
  }
  // El sobrante más chico posible (hasta 100 mm), y con eso, los menos módulos.
  for (let rest = 0; rest <= 100; rest += u) {
    const i = n - rest / u
    if (i >= 0 && best[i]) return { mods: [...best[i]!].sort((a, b) => b - a), rest: len - i * u }
  }
  // No se pudo dejar ≤ 100: se usa el mejor posible.
  for (let i = n; i >= 0; i--) if (best[i]) return { mods: [...best[i]!].sort((a, b) => b - a), rest: len - i * u }
  return { mods: [], rest: len }
}

let seq = 0
const id = () => `m${++seq}`

/** Lo que ocupa cada pared: esquineros en las esquinas y los aparatos en su lugar; lo demás se reparte. */
export function planKitchen(k: KitchenState): KModule[] {
  // Los ids salen iguales cada vez que se reparte la misma cocina: así lo que se toca en el 3D es lo mismo que está en la lista.
  seq = 0
  const out: KModule[] = []
  for (const pared of walls(k)) {
    const len = Math.max(0, k.paredes[pared] || 0)
    // Tramos ocupados: [inicio, fin, módulo].
    const fixed: [number, number, KModule][] = []
    const cornerAtEnd = (k.forma === 'L' && pared === 'A') || (k.forma === 'U' && pared === 'B')
    const cornerAtStart = k.forma === 'U' && pared === 'B'
    const blockedStart = (k.forma === 'L' && pared === 'B') || (k.forma === 'U' && pared === 'C') ? CORNER : 0
    const blockedEnd = k.forma === 'U' && pared === 'A' ? CORNER : 0
    if (cornerAtStart) fixed.push([0, CORNER, { id: id(), pared, kind: 'esquinero', ancho: CORNER }])
    if (cornerAtEnd) fixed.push([len - CORNER, len, { id: id(), pared, kind: 'esquinero', ancho: CORNER }])
    if (blockedStart) fixed.push([0, blockedStart, { id: id(), pared, kind: 'ajuste', ancho: 0 }])
    if (blockedEnd) fixed.push([len - blockedEnd, len, { id: id(), pared, kind: 'ajuste', ancho: 0 }])
    for (const [kind, s] of [['fregadero', k.fregadero], ['estufa', k.estufa], ['refri', k.refri]] as const) {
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

/** Cómo se arma cada módulo en Bases (con las opciones de la cocina). */
export function moduleState(m: KModule, opts: BaseOpts): BaseState | undefined {
  const o = { ...opts, iguales: 1, cubierta: false }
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

/** Centro de un aparato en el plano (mm). A va en X; en L, B sube desde el final de A; en U, A y C suben y B va al fondo. */
function point(k: KitchenState, s: Spot): [number, number] {
  const c = s.pos + s.ancho / 2
  const { A, B } = k.paredes
  if (k.forma === 'lineal') return [c, 0]
  if (k.forma === 'paralela') return s.pared === 'A' ? [c, 0] : [c, PASILLO + 2 * 550]
  if (k.forma === 'L') return s.pared === 'A' ? [c, 0] : [A, c]
  if (s.pared === 'B') return [c, A]
  if (s.pared === 'A') return [0, A - c]
  return [B, A - c]
}

/** Avisos de diseño: triángulo de trabajo, aparatos entre módulos, huecos y alacenas. */
export function kitchenWarnings(k: KitchenState): string[] {
  const out: string[] = []
  const ws = walls(k)
  const spots = [['fregadero', k.fregadero], ['estufa', k.estufa], ['refri', k.refri]] as const
  for (const [n, s] of spots) if (!ws.includes(s.pared)) out.push(`El ${n} está en una pared que esta forma no tiene.`)
  if (out.length) return out
  const p = Object.fromEntries(spots.map(([n, s]) => [n, point(k, s)])) as Record<string, [number, number]>
  const d = (a: string, b: string) => Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]) / 1000
  const sides: [string, number][] = [['fregadero–estufa', d('fregadero', 'estufa')], ['estufa–refri', d('estufa', 'refri')], ['refri–fregadero', d('refri', 'fregadero')]]
  for (const [n, m] of sides) {
    if (m < 1.2) out.push(`Triángulo de trabajo: ${n} queda a ${m.toFixed(2)} m (lo cómodo es de 1.2 a 2.7 m).`)
    else if (m > 2.7) out.push(`Triángulo de trabajo: ${n} queda a ${m.toFixed(2)} m (más de 2.7 m cansa).`)
  }
  const sameWall = (a: Spot, b: Spot) => a.pared === b.pared && a.pos < b.pos + b.ancho && b.pos < a.pos + a.ancho
  if (sameWall(k.fregadero, k.estufa)) out.push('El fregadero y la estufa se enciman: muévelos.')
  if (sameWall(k.fregadero, k.refri) || sameWall(k.estufa, k.refri)) out.push('El refri se encima con otro aparato: muévelo.')
  if (k.refri.ancho < 750) out.push('Para un refri de 70 cm deja un hueco de 75.')
  return out
}

export function kitchenTitle(k: KitchenState): string {
  const ws = walls(k)
  const forma = k.forma === 'lineal' ? 'lineal' : k.forma === 'paralela' ? 'paralela' : `en ${k.forma}`
  return `Cocina ${forma} ${ws.map((w) => k.paredes[w]).join(' + ')} mm`
}
