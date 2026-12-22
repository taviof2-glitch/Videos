// Más cálculos de taller (medidas en mm salvo que diga otra cosa). Todo son cuentas sencillas, sin internet.

const r1 = (x: number) => Math.round(x * 10) / 10

/** Tapas de cajón repartidas en una torre. `extraAbajo`: mm de más para el cajón de abajo. */
export function drawerStack(i: { alto: number; cajones: number; luz: number; extraAbajo: number }): { each: number; bottom: number; tops: number[] } | undefined {
  const n = Math.max(1, Math.round(i.cajones))
  const each = Math.floor(((i.alto - i.luz * (n + 1) - Math.max(0, i.extraAbajo)) / n) * 10) / 10
  if (!(each > 30)) return undefined
  const bottom = r1(each + Math.max(0, i.extraAbajo))
  // Dónde empieza cada tapa, medido desde arriba del hueco.
  const tops = Array.from({ length: n }, (_, k) => r1(i.luz + k * (each + i.luz)))
  return { each, bottom, tops }
}

/** Hojas corredizas: ancho de cada hoja con su traslape y lo que se le quita al alto por el riel. */
export function slidingDoors(i: { ancho: number; alto: number; hojas: number; traslape: number; descAlto: number }): { w: number; h: number; riel: number } | undefined {
  const n = Math.max(2, Math.round(i.hojas))
  const w = Math.ceil((i.ancho + i.traslape * (n - 1)) / n)
  const h = Math.floor(i.alto - i.descAlto)
  if (!(w > 0 && h > 0)) return undefined
  return { w, h, riel: i.ancho }
}

/** Diagonal que debe medir un rectángulo para estar a escuadra. */
export const diagonal = (a: number, b: number) => r1(Math.hypot(a, b))

export type ShelfLoad = 'ropa' | 'trastes' | 'libros'
export const SHELF_LOAD: Record<ShelfLoad, { label: string; kgM2: number }> = {
  ropa: { label: 'Ropa doblada o adornos', kgM2: 25 },
  trastes: { label: 'Trastes o despensa', kgM2: 50 },
  libros: { label: 'Libros o cosas pesadas', kgM2: 80 },
}
export type ShelfBoard = 'melamina' | 'mdf' | 'pino'
/** Rigidez aproximada de cada tablero (MPa). */
export const SHELF_BOARD: Record<ShelfBoard, { label: string; e: number }> = { melamina: { label: 'Melamina (aglomerado)', e: 2500 }, mdf: { label: 'MDF', e: 3000 }, pino: { label: 'Madera de pino', e: 8500 } }

/**
 * Pandeo de una repisa apoyada en sus dos extremos con la carga repartida. Aproximado: con el tiempo el tablero
 * cede más (se multiplica por 1.5) y se da por buena si la flecha no pasa de largo ÷ 150.
 */
export function shelfSag(i: { largo: number; fondo: number; esp: number; load: ShelfLoad; board: ShelfBoard }): { sag: number; limit: number; ok: boolean; maxLargo: number; kg: number } {
  const w = (SHELF_LOAD[i.load].kgM2 * 9.81 * (i.fondo / 1000)) / 1000 // N por mm de largo
  const I = (i.fondo * i.esp ** 3) / 12
  const E = SHELF_BOARD[i.board].e
  const sag = ((5 * w * i.largo ** 4) / (384 * E * I)) * 1.5
  const limit = i.largo / 150
  const maxLargo = Math.floor(Math.cbrt((384 * E * I) / (5 * w * 1.5 * 150)) / 10) * 10
  return { sag: r1(sag), limit: r1(limit), ok: sag <= limit, maxLargo, kg: Math.round(SHELF_LOAD[i.load].kgM2 * (i.fondo / 1000) * (i.largo / 1000)) }
}

export type EdgeRow = { largo: number; ancho: number; cant: number; largos: number; cortos: number }
/** Metros de cubrecanto de una lista de piezas, con 10 % de desperdicio. */
export function edgeBanding(rows: EdgeRow[]): { net: number; total: number } {
  const mm = rows.reduce((s, r) => s + Math.max(0, r.cant) * (Math.min(2, Math.max(0, r.largos)) * r.largo + Math.min(2, Math.max(0, r.cortos)) * r.ancho), 0)
  return { net: r1(mm / 1000), total: Math.ceil((mm / 1000) * 1.1 * 10) / 10 }
}

/** Cuántas piezas iguales salen de una hoja (con el grueso del disco y el refilado). */
export function piecesPerSheet(i: { largo: number; ancho: number; hojaL: number; hojaA: number; sierra: number; refile: number; girar: boolean }): { n: number; cols: number; rows: number; extra: number; rotated: boolean; usedPct: number } {
  const W = i.hojaL - 2 * i.refile, H = i.hojaA - 2 * i.refile, k = i.sierra
  const grid = (l: number, a: number, w: number, h: number) => (l > 0 && a > 0 && w > 0 && h > 0 ? [Math.floor((w + k) / (l + k)), Math.floor((h + k) / (a + k))] : [0, 0])
  const tryIt = (l: number, a: number) => {
    const [cols, rows] = grid(l, a, W, H)
    // En la tira que sobra a lo largo o a lo ancho caben más, giradas.
    const restW = W - cols * (l + k), restH = H - rows * (a + k)
    const [c1, r1_] = i.girar ? grid(a, l, restW, H) : [0, 0]
    const [c2, r2] = i.girar ? grid(a, l, cols * (l + k) - k, restH) : [0, 0]
    return { cols, rows, extra: Math.max(c1 * r1_, 0) + Math.max(c2 * r2, 0) }
  }
  const a = tryIt(i.largo, i.ancho)
  const b = i.girar ? tryIt(i.ancho, i.largo) : { cols: 0, rows: 0, extra: 0 }
  const na = a.cols * a.rows + a.extra, nb = b.cols * b.rows + b.extra
  const best = nb > na ? { ...b, rotated: true, n: nb } : { ...a, rotated: false, n: na }
  return { ...best, usedPct: Math.round(((best.n * i.largo * i.ancho) / (i.hojaL * i.hojaA)) * 100) }
}

/** Corte en ángulo: con lo que avanza y lo que sube, el largo del corte y sus dos ángulos. */
export function angleCut(a: number, b: number): { largo: number; ang: number; comp: number } {
  const ang = (Math.atan2(b, a) * 180) / Math.PI
  return { largo: r1(Math.hypot(a, b)), ang: r1(ang), comp: r1(90 - ang) }
}

/** Alturas sugeridas en un closet (desde el piso), según su alto. Las que quedarían arriba del closet no salen. */
export function closetHeights(alto: number): { label: string; mm: number }[] {
  const out: { label: string; mm: number }[] = []
  const fits = (label: string, mm: number) => { if (mm <= alto) out.push({ label, mm }) }
  const maletero = alto >= 2250
  const top = maletero ? Math.min(2050, alto - 350) : alto
  if (maletero) out.push({ label: 'Repisa del maletero', mm: top })
  const tuboAlto = Math.min(top - 60, 2000)
  out.push({ label: 'Tubo de arriba (camisas y sacos)', mm: tuboAlto })
  if (tuboAlto >= 1900) out.push({ label: 'Tubo de abajo (doble colgado)', mm: tuboAlto - 1000 })
  out.push({ label: 'Tubo para vestidos y abrigos largos', mm: Math.min(tuboAlto, 1700) })
  fits('Tubo para pantalón doblado', 1250)
  out.push({ label: 'Entrepaños de ropa doblada: uno cada', mm: 320 })
  fits('Cajones: hasta esta altura para verlos por dentro', 1100)
  out.push({ label: 'Zapatera: entrepaño cada', mm: 180 })
  return out
}

/** Tablillas de lambrín: cuántas van y la separación exacta para que cierre parejo (tablilla en las dos orillas). */
export function slats(i: { muro: number; tablilla: number; separacion: number }): { n: number; gap: number } | undefined {
  if (!(i.tablilla > 0) || !(i.muro >= i.tablilla)) return undefined
  if (i.muro < 2 * i.tablilla) return { n: 1, gap: 0 }
  const sep = Math.max(0, i.separacion || 0)
  let n = Math.max(2, Math.round((i.muro + sep) / (i.tablilla + sep)))
  while (n > 2 && n * i.tablilla > i.muro) n--
  return { n, gap: r1((i.muro - n * i.tablilla) / (n - 1)) }
}

export const LED_SOURCES = [24, 36, 60, 100, 150, 200, 300, 400, 600]
/** Tira LED: watts, la fuente que conviene (con 20 % de margen) y en cuántos tramos alimentarla. */
export function ledPower(i: { metros: number; wattsM: number; volts: 12 | 24 }): { watts: number; fuente: number; amps: number; tramos: number; maxTramo: number } {
  const watts = Math.max(0, i.metros * i.wattsM)
  const need = watts * 1.2
  const fuente = LED_SOURCES.find((s) => s >= need) ?? Math.ceil(need / 100) * 100
  const maxTramo = i.volts === 12 ? 5 : 10
  return { watts: r1(watts), fuente, amps: r1(fuente / i.volts), tramos: Math.max(1, Math.ceil(i.metros / maxTramo - 1e-9)), maxTramo }
}

/** Litros de barniz, sellador o pintura (con 10 % de más). */
export const finishLiters = (i: { m2: number; manos: number; rinde: number }) => (i.rinde > 0 ? Math.ceil(((i.m2 * i.manos) / i.rinde) * 1.1 * 10) / 10 : 0)

/** Milímetros a pulgadas en fracción (al 1/16 más cercano). */
export function mmToInch(mm: number): string {
  const s = Math.round((mm / 25.4) * 16)
  const whole = Math.floor(s / 16)
  let num = s % 16, den = 16
  while (num && num % 2 === 0) { num /= 2; den /= 2 }
  return `${whole || !num ? whole : ''}${whole && num ? ' ' : ''}${num ? `${num}/${den}` : ''}"`
}

/** «1 1/2», «3/4», «2.5» o «5/8"» a milímetros. */
export function inchToMm(text: string): number | undefined {
  const t = text.replace(/["”″]|pulg(adas?)?|in\b/gi, '').trim().replace(',', '.')
  if (!t) return undefined
  let total = 0
  for (const part of t.split(/\s+/)) {
    const m = /^(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/.exec(part)
    if (!m) return undefined
    const v = m[2] ? +m[1] / +m[2] : +m[1]
    if (!Number.isFinite(v)) return undefined
    total += v
  }
  return r1(total * 25.4)
}

/** Pie tablar: grueso (pulg) × ancho (pulg) × largo (pies) ÷ 12. */
export function boardFeet(i: { gruesoIn: number; anchoIn: number; largoFt: number; piezas: number; precioPt: number }): { each: number; total: number; costEach: number; cost: number } {
  const each = (Math.max(0, i.gruesoIn) * Math.max(0, i.anchoIn) * Math.max(0, i.largoFt)) / 12
  const total = each * Math.max(0, i.piezas)
  return { each: Math.round(each * 100) / 100, total: Math.round(total * 100) / 100, costEach: Math.round(each * i.precioPt * 100) / 100, cost: Math.round(total * i.precioPt * 100) / 100 }
}

/** Nivel: de la gravedad que mide el teléfono a grados. Acostado: inclinación a los lados y al frente; de canto: giro. */
export function levelAngles(ax: number, ay: number, az: number): { flat: boolean; x: number; y: number; roll: number; /** Inclinación total de la cara (acostado). */ slope: number; /** Ángulo del lado largo del teléfono contra el piso, 0 a 90 (de canto). */ edge: number; /** De qué lado está acostado de canto: 1 o -1 (según la gravedad en x). */ side: 1 | -1 } {
  const g = Math.hypot(ax, ay, az) || 1
  const flat = Math.abs(az) / g > 0.75
  const deg = (v: number) => (v * 180) / Math.PI
  const x = deg(Math.atan2(ax, Math.abs(az)))
  const y = deg(Math.atan2(ay, Math.abs(az)))
  // De canto: cuánto le falta al lado apoyado para estar a nivel o a plomo (se reduce a ±45°).
  let roll = deg(Math.atan2(ax, ay))
  roll = ((((roll + 45) % 90) + 90) % 90) - 45
  const slope = deg(Math.acos(Math.min(1, Math.abs(az) / g)))
  let v = Math.abs(deg(Math.atan2(ax, ay)))
  if (v > 90) v = 180 - v
  return { flat, x: r1(x), y: r1(y), roll: r1(roll), slope: r1(slope), edge: r1(90 - v), side: ax >= 0 ? 1 : -1 }
}
