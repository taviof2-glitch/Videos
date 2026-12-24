// Una hoja partida por cortes de lado a lado, como árbol. Es lo que se pasan entre sí las búsquedas del acomodo
// (`cutSearch.ts`, `cutRuin.ts`, `cutBeam.ts`, `cutBlocks.ts` y `cutBound.ts`). Medidas enteras y con el grueso del disco ya sumado.

export const LEFT = -1, INNER = -2
/** Pedazo de la hoja: una pieza (`t` >= 0: su medida), un sobrante (`t` = -1) o un pedazo ya partido (`t` = -2, `v`: hijos lado a lado). */
export type Node = { w: number; h: number; t: number; v: boolean; ch: Node[] }
/** `own`: qué retazo es; -1 = hoja nueva. */
export type Bin = { root: Node; W: number; H: number; own: number }
/** Una medida del despiece: `keep` / `turn`: se vale derecha / girada. `n`: cuántas van. */
export type Size = { w: number; h: number; keep: boolean; turn: boolean; n: number }

export const leaf = (w: number, h: number, t = LEFT): Node => ({ w, h, t, v: false, ch: [] })
export const freshBin = (W: number, H: number, own: number): Bin => ({ root: leaf(W, H), W, H, own })
/** Junta pedazos lado a lado (`v`) o uno sobre otro dentro de `w` × `h`; los sobrantes quedan en uno solo, al final. */
export function join(w: number, h: number, v: boolean, parts: Node[]): Node {
  const ch = parts.flatMap((c) => (c.t === INNER && c.v === v ? c.ch : [c])).filter((c) => c.t !== LEFT)
  const rest = ch.reduce((a, c) => a - (v ? c.w : c.h), v ? w : h)
  if (!ch.length) return leaf(w, h)
  if (ch.length === 1 && !rest) return ch[0]
  if (rest) ch.push(v ? leaf(rest, h) : leaf(w, rest))
  return { w, h, t: INNER, v, ch }
}
/** Suma `f` de cada pedazo que ya no se parte. */
export const sumOf = (n: Node, f: (n: Node) => number): number => (n.t === INNER ? n.ch.reduce((a, c) => a + sumOf(c, f), 0) : f(n))
/** Área ocupada por piezas. */
export const usedIn = (n: Node) => sumOf(n, (x) => (x.t >= 0 ? x.w * x.h : 0))
/** El sobrante más grande. */
export const freeIn = (n: Node): number => (n.t === LEFT ? n.w * n.h : n.ch.reduce((a, c) => Math.max(a, freeIn(c)), 0))
/** Cuántas piezas de cada medida hay en esas hojas, sumadas a `n`. */
export const countIn = (bins: Bin[], n: number[]) => { const go = (x: Node) => { if (x.t >= 0) n[x.t]++; else x.ch.forEach(go) }; for (const b of bins) go(b.root); return n }
