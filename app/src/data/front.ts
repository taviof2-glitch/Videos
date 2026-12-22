// Frente del mueble para el dibujo (plano y vista 3D de la cotización): qué se ve de frente y dónde.
// Medidas en mm desde la esquina de arriba a la izquierda.
import type { BPiece, FrontPart } from './bases'
import { SHELF_RE } from './pieceNames'

const GAP = 3

/** Puertas lado a lado. */
export function fDoors(x: number, y: number, w: number, h: number, n: number, liso = false): FrontPart[] {
  if (n <= 0 || w <= 0 || h <= 0) return []
  return Array.from({ length: n }, (_, i): FrontPart => ({ x: x + (i * w) / n, y, w: w / n - (i < n - 1 ? GAP : 0), h, kind: 'door', ...(liso && { liso }) }))
}

/** Cajones uno sobre otro. */
export function fDrawers(x: number, y: number, w: number, h: number, n: number): FrontPart[] {
  if (n <= 0 || w <= 0 || h <= 0) return []
  return Array.from({ length: n }, (_, i): FrontPart => ({ x, y: y + (i * h) / n, w, h: h / n - (i < n - 1 ? GAP : 0), kind: 'drawer' }))
}

/** Hueco abierto, con sus repisas a la vista. */
export function fOpen(x: number, y: number, w: number, h: number, shelves = 0): FrontPart[] {
  if (w <= 0 || h <= 0) return []
  return [{ x, y, w, h, kind: 'open', ...(shelves > 0 && { shelves }) }]
}

/** Varias columnas abiertas separadas por una división de grosor `e`. */
export function fOpenCols(x: number, y: number, w: number, h: number, cols: number, shelves: number, e: number): FrontPart[] {
  const n = Math.max(1, cols), cw = (w - (n - 1) * e) / n
  return Array.from({ length: n }, (_, i) => fOpen(x + i * (cw + e), y, cw, h, shelves)).flat()
}

const count = (pieces: BPiece[], re: RegExp) => pieces.reduce((a, p) => a + (re.test(p.n) ? p.q : 0), 0)

/** Alto del zoclo si el mueble lo lleva (para dibujarlo remetido). */
export function toeOf(pieces: BPiece[]): number {
  const z = pieces.find((p) => /^Zoclo/.test(p.n))
  return z ? Math.min(150, Math.min(z.l, z.a)) : 0
}

/**
 * Frente armado solo con lo que se sabe del mueble (cuántas puertas, cajones, divisiones y repisas) cuando la plantilla
 * no trae su frente dibujado: cajones en la primera columna, puertas en lo demás y, sin frentes, huecos con repisas.
 */
export function autoFront(b: { pieces: BPiece[]; puertas: number; cajones: number }, W: number, H: number, e = 15): FrontPart[] {
  if (!(W > 0 && H > 0)) return []
  const toe = toeOf(b.pieces)
  const h = H - toe
  const cols = Math.min(6, 1 + count(b.pieces, /^(División|Vertical)/))
  const shelves = count(b.pieces, SHELF_RE)
  const nd = Math.min(8, b.puertas), nc = Math.min(12, b.cajones)
  if (!nd && !nc) return fOpenCols(e, e, W - 2 * e, h - 2 * e, cols, Math.min(8, Math.round(shelves / cols)), e)
  if (nc && !nd) {
    const two = nc > 6
    return two ? [...fDrawers(0, 0, W / 2 - GAP, h, Math.ceil(nc / 2)), ...fDrawers(W / 2, 0, W / 2, h, Math.floor(nc / 2))] : fDrawers(0, 0, W, h, nc)
  }
  if (nd && !nc) return fDoors(0, 0, W, h, nd)
  const dw = cols > 1 ? W / cols : W / 3
  return [...fDrawers(0, 0, dw - GAP, h, nc), ...fDoors(dw, 0, W - dw, h, nd)]
}
