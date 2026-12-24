// Llenado de hojas por bloques: arma el trabajo hoja por hoja con bloques de piezas que embonan exacto, guardando a la vez los
// mejores acomodos a medias. Encuentra las hojas casi llenas que a las otras búsquedas se les van.
// Idea general: Fontan y Libralesso, «PackingSolver», arXiv 2004.02603 (los bloques son nuestros). Sin suerte ni reloj.
import { countIn, freshBin, join, leaf, type Bin, type Node, type Size } from './cutTree'

/** Una pieza (`q` >= 0, medida del despiece) o varias que embonan sin que sobre nada: `v` = lado a lado; si no, una sobre otra. */
type Block = { w: number; h: number; q: number; v: boolean; ch: Block[] }
/** `use`: de dos en dos, medida y cuántas lleva. `key`: número revuelto de esas piezas. */
type Part = { b: Block; w: number; h: number; use: number[]; n: number; area: number; key: number }
/** Acomodo a medias. En la hoja `b`: franja x0–x1, renglón y0–y1, lleno hasta x2. `done`: área de las hojas cerradas. `live`: los bloques que todavía alcanzan con las piezas que faltan. */
type Mid = { up: Mid | null; part: Part | null; step: number; b: number; v: boolean; x0: number; x1: number; y0: number; y1: number; x2: number; done: number; area: number; n: number; rank: number; key: number; left: Uint16Array | null; live: Part[] }
/** Los que llevan las mismas `n` piezas puestas: la lista, la calificación que hay que mejorar y el mejor de cada juego de piezas. */
type Level = { list: Mid[]; bar: number; tops: Map<number, Mid> }
type Job = { bins: Bin[]; levels: Level[]; wide: number; /** Lo más que se puede desperdiciar. */ slack: number; /** Lo más angosto que hay. */ small: number; /** 1 o 2: qué tanto se prefiere poner primero las piezas grandes. */ big: number; work: number }

export type BlockOut = { full: boolean; bins: Bin[]; left: number[]; /** Se le pidió terminar antes. */ corto: boolean; work: number }

const BLOCKS = 1000, JOIN = 8, NONE: Part[] = []
/** Las piezas en sus giros y los bloques de hasta `JOIN` piezas que embonan exacto. Las piezas grandes van primero. */
function partsOf(kinds: Size[], W: number, H: number): Part[] {
  const out: Part[] = [], seen = new Set<string>()
  const add = (b: Block, from: Part[]) => {
    if (b.w > W || b.h > H) return
    const n = new Map<number, number>()
    if (b.q >= 0) n.set(b.q, 1)
    for (const p of from) for (let i = 0; i < p.use.length; i += 2) n.set(p.use[i], (n.get(p.use[i]) ?? 0) + p.use[i + 1])
    const use = [...n].sort((a, c) => a[0] - c[0])
    if (use.some(([q, c]) => c > kinds[q].n)) return
    const id = `${b.w}|${b.h}|${use}`
    if (seen.has(id)) return
    seen.add(id)
    out.push({ b, w: b.w, h: b.h, use: use.flat(), n: use.reduce((a, u) => a + u[1], 0), area: b.w * b.h, key: use.reduce((a, [q, c]) => (a + Math.imul(c, Math.imul(q + 1, 0x9e3779b1) ^ 0x5bd1e995)) | 0, 0) })
  }
  const order = kinds.map((k, q) => ({ k, q })).filter((x) => x.k.n).sort((a, b) => b.k.w * b.k.h - a.k.w * a.k.h)
  for (const { k, q } of order) { if (k.keep) add({ w: k.w, h: k.h, q, v: false, ch: [] }, NONE); if (k.turn) add({ w: k.h, h: k.w, q, v: false, ch: [] }, NONE) }
  const max = out.length + BLOCKS
  for (let i = 0; i < out.length && out.length < max; i++) for (let j = 0; j <= i && out.length < max; j++) {
    const a = out[i], c = out[j]
    if (a.n + c.n > JOIN) continue
    if (a.w === c.w) add({ w: a.w, h: a.h + c.h, q: -1, v: false, ch: [a.b, c.b] }, [a, c])
    if (a.h === c.h) add({ w: a.w + c.w, h: a.h, q: -1, v: true, ch: [a.b, c.b] }, [a, c])
  }
  return out
}

const byRank = (a: Mid, b: Mid) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0)
/** Las piezas que faltan después de `m` y los bloques que todavía alcanzan. */
function settle(m: Mid) {
  const l = m.up!.left!.slice(), u = m.part!.use, from = m.up!.live, live: Part[] = []
  for (let i = 0; i < u.length; i += 2) l[u[i]] -= u[i + 1]
  for (let j = 0; j < from.length; j++) {
    const a = from[j].use
    let i = 0
    while (i < a.length && l[a[i]] >= a[i + 1]) i += 2
    if (i >= a.length) live.push(from[j])
  }
  m.left = l; m.live = live
}
/** Todas las formas de poner algo más en la hoja abierta de `m`. Regresa si hubo alguna. */
function grow(g: Job, m: Mid): boolean {
  const { v, x0: a0, x1: a1, y0: b0, y1: b1, live } = m, D = v ? g.bins[m.b].W : g.bins[m.b].H, O = v ? g.bins[m.b].H : g.bins[m.b].W, { small, slack, wide } = g
  let work = 0
  for (let i = 0; i < live.length; i++) {
    const p = live[i], a = v ? p.w : p.h, b = v ? p.h : p.w
    if (a > D || b > O) continue
    // 3 = en el mismo renglón, 2 = renglón nuevo, 1 = franja nueva.
    for (let step = a1 ? 3 : 1; step; step--) {
      const x0 = step === 1 ? a1 : a0, y0 = step === 3 ? b0 : step === 2 ? b1 : 0, x2 = (step === 3 ? m.x2 : x0) + a, y1 = step === 3 ? Math.max(b1, y0 + b) : y0 + b
      if (x2 > D || y1 > O) continue
      const x1 = step === 1 ? x2 : Math.max(a1, x2), area = m.area + p.area, n = m.n + p.n
      // Lo que ya quedó encerrado, contando las orillas donde no cabe ni la pieza más chica.
      const x = D - x1 < small ? D : x1, r = D - x2 < small ? D : x2
      const lost = m.done + x0 * O + (x - x0) * (O - y1 < small ? O - y1 + y0 : y0) + (r - x0) * (y1 - y0) - area
      if (lost > slack) continue
      work++
      const few = n / area, rank = (lost / (lost + area)) * (g.big === 2 ? few * few : few), to = g.levels[n]
      if (rank < to.bar) {
        // De los que llevan las mismas piezas solo sigue el mejor: así caben más distintos.
        const key = (m.key + p.key) | 0, twin = to.tops.get(key)
        if (!twin || rank < twin.rank) {
          if (twin) twin.rank = Infinity
          const t: Mid = { up: m, part: p, step, b: m.b, v, x0, x1, y0, y1, x2, done: m.done, area, n, rank, key, left: null, live: NONE }
          to.tops.set(key, t)
          to.list.push(t)
          if (to.list.length >= 3 * wide) { to.list.sort(byRank); to.list.length = wide; to.bar = to.list[wide - 1].rank }
        }
      }
      // Entra justo en el renglón: abrir otro con ella solo desperdicia.
      if (step === 3 && x1 === a1 && b === b1 - b0) break
    }
  }
  g.work += work
  return work > 0
}

/** Mete `n` piezas de cada medida en esas hojas, en ese orden, guardando `width` acomodos por paso. Regresa el que menos ocupa de la última hoja o, si no caben, el que más metió. */
export function* blockSteps(sizes: Size[], n0: number[], bins: Bin[], o: { width: number; big: number; dirs: boolean[] }): Generator<void, BlockOut, boolean> {
  const kinds = sizes.map((k, q) => ({ ...k, n: n0[q] })), total = n0.reduce((a, x) => a + x, 0), last = bins.length - 1
  const parts = partsOf(kinds, Math.max(...bins.map((b) => b.W)), Math.max(...bins.map((b) => b.H)))
  const levels = Array.from({ length: total + 1 }, (): Level => ({ list: [], bar: Infinity, tops: new Map() }))
  const g: Job = { bins, levels, wide: o.width, slack: bins.reduce((a, b) => a + b.W * b.H, 0) - kinds.reduce((a, k) => a + k.n * k.w * k.h, 0), small: Math.min(...parts.map((p) => Math.min(p.w, p.h))), big: o.big, work: 0 }
  let best: Mid = { up: null, part: null, step: 0, b: -1, v: true, x0: 0, x1: 0, y0: 0, y1: 0, x2: 0, done: 0, area: 0, n: 0, rank: 0, key: 0, left: Uint16Array.from(kinds, (k) => k.n), live: parts }
  let stop = false, ticks = 0
  levels[0].list.push(best)
  for (let n = 0; n < total && !stop; n++) {
    const used: Mid[] = [], opened: Mid[] = []
    for (const m of levels[n].list.sort(byRank)) {
      if (used.length >= o.width || m.rank === Infinity) break
      used.push(m)
      if ((++ticks & 7) === 0 && (yield)) { stop = true; break }
      if (m.part) settle(m)
      if (m.area > best.area) best = m
      if (m.b >= 0 && grow(g, m)) continue
      let made = false, done = m.done
      for (let b = m.b + 1; b <= last && !made; b++) {
        if (b) done += bins[b - 1].W * bins[b - 1].H
        for (const v of o.dirs) { const s: Mid = { up: m, part: null, step: 0, b, v, x0: 0, x1: 0, y0: 0, y1: 0, x2: 0, done, area: m.area, n: m.n, rank: m.rank, key: m.key, left: m.left, live: m.live }; opened.push(s); made = grow(g, s) || made }
      }
    }
    // Ya nadie baja de los de hace `JOIN` pasos: se suelta la memoria.
    levels[n].list = used.concat(opened)
    levels[n].tops.clear()
    if (n >= JOIN) { for (const m of levels[n - JOIN].list) { m.left = null; m.live = NONE } levels[n - JOIN].list = [] }
  }
  const area = (m: Mid) => (m.b < last ? 0 : m.x1 * (m.v ? bins[last].H : bins[last].W))
  for (const m of levels[total].list) if (best.n < total || area(m) < area(best)) best = m

  // De la historia al árbol: franjas → renglones → bloques.
  const path: Mid[] = [], out = bins.map((b) => freshBin(b.W, b.H, b.own)), strips: Block[][][][] = bins.map(() => []), dir = bins.map(() => true)
  for (let m: Mid | null = best; m; m = m.up) if (m.part) path.unshift(m)
  for (const { b, v, step, part } of path) {
    dir[b] = v
    if (step === 1) strips[b].push([[]]); else if (step === 2) strips[b].at(-1)!.push([])
    strips[b].at(-1)!.at(-1)!.push(part!.b)
  }
  const nodeOf = (b: Block): Node => (b.q >= 0 ? leaf(b.w, b.h, b.q) : join(b.w, b.h, b.v, b.ch.map(nodeOf)))
  for (const [i, { W, H }] of bins.entries()) if (strips[i].length) {
    // `long` va a lo largo del primer corte: en franjas acostadas se cambian ancho y alto.
    const v = dir[i], long = (b: Block) => (v ? b.w : b.h), wide = (b: Block) => (v ? b.h : b.w), T = v ? H : W
    const box = (l: number, w: number, d: boolean, ch: Node[]) => (v ? join(l, w, d, ch) : join(w, l, !d, ch))
    out[i].root = box(v ? W : H, T, true, strips[i].map((rows) => { const l = Math.max(...rows.map((r) => r.reduce((a, b) => a + long(b), 0))); return box(l, T, false, rows.map((r) => { const w = Math.max(...r.map(wide)); return box(l, w, true, r.map((b) => box(long(b), w, false, [nodeOf(b)]))) })) }))
  }
  const used = countIn(out, kinds.map(() => 0))
  return { full: best.n === total, bins: out, left: n0.map((x, q) => x - used[q]), corto: stop, work: g.work }
}
