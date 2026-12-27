// Etiquetas para las piezas del despiece: una por pieza, con la obra, número, medidas y cantos. PDF tamaño carta
// a dos columnas, con líneas para recortar.
import { edgeText, type BPiece } from './bases'
import { cmEdges } from './bases'
import { cutSizeOf } from './carpentry'
import { buildPdf, LETTER_PAPER, toLatin1, type PdfLine } from './pdf'
import { pieceCodes } from './sheetPlan'

/** Cuánto se le quita a cada pieza por su canto. En el taller no se descuenta: la medida final es la del corte. */
export type Canto = { d: number; g: number; descontar: boolean }
const SIN_DESCUENTO: Canto = { d: 0, g: 0, descontar: false }

/** `code`: la letra de la pieza, la misma en la lista, el dibujo, la etiqueta y el taller. `corte`: la medida a la que se corta. */
export type Label = { no: number; total: number; code: string; name: string; l: number; a: number; corte: { l: number; a: number }; edges: string; mdf: boolean }

export function expandLabels(pieces: BPiece[], canto: Canto = SIN_DESCUENTO): Label[] {
  const total = pieces.reduce((s, p) => s + p.q, 0)
  const codes = pieceCodes(pieces)
  const out: Label[] = []
  pieces.forEach((p, k) => { for (let i = 0; i < p.q; i++) out.push({ no: out.length + 1, total, code: codes[k], name: p.q > 1 ? `${p.n} (${i + 1} de ${p.q})` : p.n, l: p.l, a: p.a, corte: cutSizeOf(p, canto), edges: p.mdf ? 'Fondo 3 mm' : edgeText(p.e) || 'Sin canto', mdf: !!p.mdf }) })
  return out
}

const COLS = 80
const HALF = 39

/** `hojas`: en qué hoja va cada pieza, por su número. */
export type LabelOpts = { canto?: Canto; hojas?: Map<number, string> }

function block(l: Label, title: string, hoja?: string): string[] {
  const cut = (s: string) => toLatin1(s).slice(0, HALF - 1)
  return [cut(`${l.code}   #${l.no}/${l.total}${hoja ? `   ${hoja}` : ''}`), cut(l.name), cut(`Final ${l.l} x ${l.a} mm`), cut(`Corte ${l.corte.l} x ${l.corte.a} mm`), cut(`Cantos: ${l.edges}`), cut(title), '']
}

export function labelsPdf(pieces: BPiece[], title: string, o: LabelOpts = {}): Uint8Array {
  const labels = expandLabels(pieces, o.canto)
  const lines: PdfLine[] = []
  // Un renglón menos por el «Página 1 de 2». Una etiqueta nunca queda partida entre dos hojas.
  const { page, margin, leading } = LETTER_PAPER
  const room = Math.floor(((page?.height ?? 792) - 2 * margin) / leading) - 1
  for (let i = 0; i < labels.length; i += 2) {
    const a = block(labels[i], title, o.hojas?.get(labels[i].no))
    const b = labels[i + 1] ? block(labels[i + 1], title, o.hojas?.get(labels[i + 1].no)) : a.map(() => '')
    const sobra = room - (lines.length % room)
    if (sobra < a.length + 1) for (let k = 0; k < sobra; k++) lines.push({ text: '' })
    a.forEach((t, k) => lines.push({ text: `${t.padEnd(HALF)}| ${b[k]}`, bold: k === 0 }))
    lines.push({ text: '-'.repeat(COLS) })
  }
  return buildPdf(lines, COLS, LETTER_PAPER)
}

/** Piezas del despiece del cotizador (en cm) como piezas de Bases (mm) para las etiquetas. */
export const fromCutPieces = (pieces: { name: string; qty: number; largo: number; ancho: number; material: string; fiel?: true; e?: string; dentro?: true }[]): BPiece[] =>
  pieces.filter((p) => p.material !== 'tubo').map((p) => ({ n: p.name, l: Math.round((p.fiel ? p.largo : Math.max(p.largo, p.ancho)) * 10), a: Math.round((p.fiel ? p.ancho : Math.min(p.largo, p.ancho)) * 10), q: p.qty, e: p.e ?? cmEdges(p.name, p.material), mdf: p.material === 'fondo', ...(p.dentro && { dentro: true as const }), ...(p.fiel && { fiel: true as const }) }))
