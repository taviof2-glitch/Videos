// Búsqueda fina del acomodo de las hojas: parte de lo que da `cutOptimizer` y trata de usar menos hojas o dejar un
// retazo más grande. La usa `sheetPlan.ts` (en segundo plano); las pantallas no la llaman directo. Medidas en mm.
// Quitar y volver a poner («ruin and recreate») con meta: se fija cuántas hojas se permiten y, ya con las menos posibles,
// se va encogiendo la última hoja para que sobre un solo retazo grande y limpio. Todo por cortes de lado a lado.
// Idea general: Gardeyn y Wauters, arXiv 2508.19306 (la meta de encoger la última hoja y los topes son nuestros).
// El tope es por vueltas y la «suerte» sale de una semilla fija: el mismo despiece da el mismo acomodo en cualquier teléfono.
//
// Truco del disco: a cada pieza y a la hoja se les suma el grueso del disco; así el corte ya no se cuenta aparte.
import type { BPiece, PlacedPiece, SheetSpec } from './bases'
import { fitsIn, optimizeSteps, stockList, type Cut, type OptLayout, type OptOpts, type Turn } from './cutOptimizer'

const LEFT = -1, INNER = -2
/** Pedazo de la hoja: una pieza (`t` >= 0), un sobrante (`t` = -1) o un pedazo ya partido (`t` = -2, `v`: hijos lado a lado). */
type Node = { w: number; h: number; t: number; v: boolean; ch: Node[]; p: Node | null; val: number }
type Bin = { root: Node; W: number; H: number; own: number }
type Kind = { w: number; h: number; keep: boolean; turn: boolean; area: number; ids: number[] }
type State = { bins: Bin[]; out: number[]; outArea: number; val: number }

export type SearchOpts = OptOpts & {
  /** Vueltas máximas (el resultado no depende de qué tan rápido sea el teléfono). */ rounds?: number
  /** Corta si pasa de estos ms (solo por seguridad). */ maxMs?: number
  seed?: number
}

/** Lo que vale un sobrante: uno grande vale más que varios chicos que sumen lo mismo. */
const value = (w: number, h: number) => { const a = (w * h) / 1e8; return a * Math.sqrt(a) }
const leaf = (w: number, h: number, t: number, p: Node | null): Node => ({ w, h, t, v: false, ch: [], p, val: t === LEFT ? value(w, h) : 0 })
const cloneNode = (n: Node, p: Node | null): Node => { const c: Node = { w: n.w, h: n.h, t: n.t, v: n.v, ch: [], p, val: n.val }; if (n.t === INNER) for (const x of n.ch) c.ch.push(cloneNode(x, c)); return c }
const freshBin = (W: number, H: number, own: number): Bin => ({ root: leaf(W, H, LEFT, null), W, H, own })

/**
 * Cota de hojas nuevas (con menos de estas no se puede): por área con el disco incluido y por piezas que no pueden compartir hoja.
 * `W` y `H` ya traen el disco sumado, igual que las medidas. `basta`: en cuanto llega a ese número ya no sigue buscando.
 */
export function lowerBound(kinds: { w: number; h: number; keep: boolean; turn: boolean; q: number }[], W: number, H: number, stockArea = 0, basta = Infinity): number {
  const E = 1e-9
  type F = (x: number) => number
  const up = (n: number) => Math.max(0, Math.ceil(n - 1e-7))
  let best = kinds.reduce((a, k) => a + k.w * k.h * k.q, 0) / (W * H) - stockArea / (W * H)
  // Con retazos solo vale la cuenta por área.
  if (stockArea || up(best) >= basta) return up(best)
  const fs: F[] = [(x) => x]
  for (let k = 1; k <= 6; k++) fs.push((x) => { const y = (k + 1) * x; return Math.abs(y - Math.round(y)) < E ? x : Math.floor(y + E) / k })
  const mk = (D: number, dims: number[]) => [...fs, ...[...new Set(dims.map((d) => d / D).filter((d) => d <= 0.5 + E))].slice(0, 40).map((e): F => (x) => (x > 1 - e + E ? 1 : x < e - E ? 0 : x))]
  const dims = kinds.flatMap((k) => [k.w, k.h])
  // Cada función se calcula una vez por medida; luego solo se multiplican.
  const table = (D: number, side: 'w' | 'h') => mk(D, dims).map((f) => kinds.map((k) => (k[side] <= D ? f(k[side] / D) : Infinity)))
  const wW = table(W, 'w'), hH = table(H, 'h'), hW = table(W, 'h'), wH = table(H, 'w')
  for (let i = 0; i < wW.length; i++) for (let j = 0; j < hH.length; j++) {
    let s = 0
    for (let n = 0; n < kinds.length; n++) {
      const k = kinds[n]
      let m = Infinity
      if (k.keep && k.w <= W && k.h <= H) m = wW[i][n] * hH[j][n]
      if (k.turn && k.h <= W && k.w <= H) m = Math.min(m, hW[i][n] * wH[j][n])
      s += m * k.q
    }
    if (s > best) { best = s; if (up(best) >= basta) return up(best) }
  }
  return up(best)
}

type Task = { k: number; r: number; sr: number; W: number; H: number; stock: { l: number; a: number }[]; kinds: Kind[]; tooBig: number[]; stockArea: number }
const t10 = (n: number) => Math.round(n * 10)
/** Lo que hay que cortar, en décimas de mm enteras (para que no haya errores de redondeo) y con las piezas iguales juntas. */
function setup(pieces: BPiece[], idx: number[], sheet: SheetSpec, fixed: boolean, o: OptOpts, out: number[] = []): Task {
  const k = t10(sheet.sierra), r = t10(sheet.refile), sr = Math.max(0, t10(o.stockRefile ?? sheet.refile))
  const W = t10(sheet.l) - 2 * r + k, H = t10(sheet.a) - 2 * r + k
  const stock = stockList({ exacto: o.exacto, stock: o.stock?.map((s) => ({ l: t10(s.l), a: t10(s.a), q: s.q })) }, sr)
  const tooBig: number[] = [], byKey = new Map<string, Kind>()
  for (const i of idx) {
    const p = pieces[i]
    const m: Turn = o.turn?.[i] ?? (o.lock?.[i] || fixed ? 'largo' : 'libre')
    const w = t10(p.l) + k, h = t10(p.a) + k
    // `out`: las que ya se sabe que no alcanzan lugar. La que no cabe en la hoja puede ir en un retazo más grande.
    const p2 = { l: w, a: h }, ok = fitsIn(p2, w === h ? 'libre' : m, W, H) || (o.exacto && stock.some((s) => fitsIn(p2, w === h ? 'libre' : m, s.l - 2 * sr + k, s.a - 2 * sr + k)))
    if (!ok || out.includes(i)) { tooBig.push(i); continue }
    const key = `${w}|${h}|${m}`
    const kd = byKey.get(key) ?? { w, h, keep: m !== 'cruz' || w === h, turn: m !== 'largo' && w !== h, area: (w * h) / 1e8, ids: [] }
    for (let c = 0; c < p.q; c++) kd.ids.push(i)
    if (kd.ids.length) byKey.set(key, kd)
  }
  return { k, r, sr, W, H, stock, kinds: [...byKey.values()], tooBig, stockArea: stock.reduce((a, s) => a + (s.l - 2 * sr + k) * (s.a - 2 * sr + k), 0) }
}
const boundOf = (t: Task, basta?: number) => lowerBound(t.kinds.map((x) => ({ ...x, q: x.ids.length })), t.W, t.H, t.stockArea, basta)
/** Con menos hojas nuevas que estas no se puede. */
export const sheetBound = (pieces: BPiece[], idx: number[], sheet: SheetSpec, fixed: boolean, o: OptOpts = {}, basta?: number): number => boundOf(setup(pieces, idx, sheet, fixed, o), basta)

/** La búsqueda de corrido, sin pausas. */
export function searchCuts(pieces: BPiece[], idx: number[], sheet: SheetSpec, fixed: boolean, start: OptLayout | null, o: SearchOpts = {}): OptLayout & { bound: number; rounds: number } {
  return drain(searchSteps(pieces, idx, sheet, fixed, start, o), o.maxMs).value
}

/** Corre de corrido algo que se detiene seguido; si pasa de `maxMs` le pide que termine con lo que lleve. */
export function drain<T>(g: Generator<void, T, boolean>, maxMs = Infinity): { value: T; corto: boolean } {
  const t0 = performance.now()
  let corto = false
  for (;;) { const r = g.next(corto); if (r.done) return { value: r.value, corto }; if (!corto && performance.now() - t0 > maxMs) corto = true }
}

/** La búsqueda, con pausas: cada `yield` recibe `true` si ya hay que terminar con lo que se lleve. */
export function* searchSteps(pieces: BPiece[], idx: number[], sheet: SheetSpec, fixed: boolean, start: OptLayout | null, o: SearchOpts = {}): Generator<void, OptLayout & { bound: number; rounds: number }, boolean> {
  const task = setup(pieces, idx, sheet, fixed, o, start?.tooBig)
  const { k, r, sr, W, H, stock, kinds, tooBig, stockArea: sa } = task
  const K = kinds.length
  const total = kinds.reduce((a, x) => a + x.ids.length, 0)
  const bound = boundOf(task)

  let seed = (o.seed ?? 20260101) >>> 0
  const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  let rounds = 0, stop = false
  const cap = o.rounds ?? 20000
  const rootV = o.dir === 'ancho' ? true : o.dir === 'largo' ? false : null

  // ── Quitar ──
  const nodesOf = (n: Node, acc: Node[]) => { if (n.t === LEFT) return; acc.push(n); if (n.t === INNER) for (const c of n.ch) nodesOf(c, acc) }
  const takeOut = (n: Node, out: number[]): number => { if (n.t >= 0) { out[n.t]++; return kinds[n.t].area } let a = 0; for (const c of n.ch) a += takeOut(c, out); return a }
  const free = (n: Node) => {
    n.t = LEFT; n.ch = []; n.val = value(n.w, n.h)
    const p = n.p
    if (!p) return
    // Junta el hueco con los otros sobrantes del mismo pedazo; si ya todo es sobrante, sube.
    let len = 0, rest = 0
    for (const c of p.ch) if (c.t === LEFT) len += p.v ? c.w : c.h; else rest++
    if (!rest) { free(p); return }
    p.ch = p.ch.filter((c) => c.t !== LEFT || c === n)
    if (p.v) n.w = len; else n.h = len
    n.val = value(n.w, n.h)
  }

  // ── Volver a poner ──
  const recreate = (s: State, owned: boolean[]) => {
    const { bins, out } = s
    const spots: { n: Node; b: number }[] = []
    const count = new Int32Array(K)
    const live: number[] = []
    for (let q = 0; q < K; q++) if (out[q]) live.push(q)
    const fit = (n: Node, q: number) => { const x = kinds[q]; return (x.keep && x.w <= n.w && x.h <= n.h ? 1 : 0) + (x.turn && x.h <= n.w && x.w <= n.h ? 1 : 0) }
    const add = (n: Node, b: number) => { spots.push({ n, b }); for (const q of live) count[q] += fit(n, q) }
    const walk = (n: Node, b: number) => { if (n.t === LEFT) add(n, b); else if (n.t === INNER) for (const c of n.ch) walk(c, b) }
    bins.forEach((b, i) => walk(b.root, i))
    const left = new Int32Array(K)
    for (const q of live) left[q] = out[q]
    while (live.length) {
      // La medida con menos lugares donde cabe va primero (empate: al azar).
      let q = -1, bc = Infinity, ties = 0, at = 0
      for (let i = live.length - 1; i >= 0; i--) {
        const c = count[live[i]]
        if (!c) { live[i] = live[live.length - 1]; live.pop(); continue }
        if (c < bc) { bc = c; q = live[i]; ties = 1 } else if (c === bc && rnd() * ++ties < 1) q = live[i]
      }
      if (q < 0) break
      at = live.indexOf(q)
      const x = kinds[q]
      let best = Infinity, bs = -1, bw = 0, bh = 0, bv = false
      for (let si = 0; si < spots.length; si++) {
        const n = spots[si].n
        for (let tn = 0; tn < 2; tn++) {
          if (tn ? !x.turn : !x.keep) continue
          const w = tn ? x.h : x.w, h = tn ? x.w : x.h
          if (w > n.w || h > n.h) continue
          const rw = n.w - w, rh = n.h - h
          for (let v = 0; v < 2; v++) {
            if (n.p === null && rootV !== null && rw && rh && (v === 1) !== rootV) continue
            const cost = n.val - (v ? value(rw, n.h) + value(w, rh) : value(n.w, rh) + value(rw, h))
            // De vez en cuando se salta la mejor opción, para no caer siempre en lo mismo.
            if (cost < best && rnd() >= 0.05) { best = cost; bs = si; bw = w; bh = h; bv = v === 1 }
          }
        }
      }
      if (--left[q] <= 0) { live[at] = live[live.length - 1]; live.pop() }
      if (bs < 0) continue
      let { n } = spots[bs]
      const { b } = spots[bs]
      spots[bs] = spots[spots.length - 1]; spots.pop()
      for (const y of live) count[y] -= fit(n, y)
      if (!owned[b]) {
        // La hoja es compartida con la solución guardada: se copia antes de tocarla.
        const path: number[] = []
        for (let c = n; c.p; c = c.p) path.push(c.p.ch.indexOf(c))
        const was = bins[b]; bins[b] = { ...was, root: cloneNode(was.root, null) }; owned[b] = true
        const map = new Map<Node, Node>()
        const pair = (a: Node, c: Node) => { map.set(a, c); a.ch.forEach((z, i) => pair(z, c.ch[i])) }
        pair(was.root, bins[b].root)
        for (const sp of spots) if (sp.b === b) sp.n = map.get(sp.n)!
        n = map.get(n)!
      }
      insert(n, q, bw, bh, bv, (m) => add(m, b))
      out[q]--
      s.outArea -= x.area
    }
    let val = 0
    for (const sp of spots) val += sp.n.val
    s.val = val
  }
  /** Parte el hueco `n` para poner la pieza: `v` = primero el corte vertical. */
  const insert = (n: Node, q: number, w: number, h: number, v: boolean, fresh: (m: Node) => void) => {
    const rw = n.w - w, rh = n.h - h
    if (!rw && !rh) { n.t = q; n.val = 0; return }
    if (!rw) v = false
    if (!rh) v = true
    // Pedazo donde va la pieza (puede llevar otro corte) y lo que sobra del primer corte.
    let host = n
    const main = v ? leaf(w, n.h, LEFT, null) : leaf(n.w, h, LEFT, null)
    const rest = v ? leaf(rw, n.h, LEFT, null) : leaf(n.w, rh, LEFT, null)
    if (n.p && n.p.v === v) { host = n.p; host.ch.splice(host.ch.indexOf(n), 1, main, rest) } else { n.t = INNER; n.v = v; n.val = 0; n.ch = [main, rest] }
    main.p = host; rest.p = host
    if (v ? !rh : !rw) { main.t = q; main.val = 0 } else {
      main.t = INNER; main.v = !v; main.val = 0
      const it = leaf(w, h, q, main), lo = v ? leaf(w, rh, LEFT, main) : leaf(rw, h, LEFT, main)
      main.ch = [it, lo]
      fresh(lo)
    }
    fresh(rest)
  }

  /** Busca meter todo en estas hojas. Regresa el acomodo completo o nada si no salió en `budget` vueltas. */
  function* solve(bins: Bin[], out: number[], budget: number): Generator<void, State | null, boolean> {
    let cur: State = { bins: [...bins], out: [...out], outArea: 0, val: 0 }
    kinds.forEach((x, q) => { cur.outArea += x.area * cur.out[q] })
    recreate(cur, bins.map(() => false))
    const none = (s: State) => s.outArea < 1e-9 || s.out.every((n) => !n)
    if (none(cur)) return cur
    const LH = Math.max(40, Math.min(total <= 100 ? 200 : 100, Math.round(budget / 8)))
    const hA = new Float64Array(LH).fill(cur.outArea), hV = new Float64Array(LH).fill(cur.val)
    const mu = Math.max(2, Math.min(total <= 300 ? 6 : 4, Math.round(total / 5)))
    const nodes: Node[] = []
    for (let it = 0; it < budget; it++) {
      if ((rounds & 7) === 0 && (yield)) stop = true
      if (rounds >= cap || stop) break
      rounds++
      const s: State = { bins: [...cur.bins], out: [...cur.out], outArea: cur.outArea, val: 0 }
      const owned = s.bins.map(() => false)
      for (let i = 1 + Math.floor(rnd() * (2 * mu - 1)); i > 0; i--) {
        const b = Math.floor(rnd() * s.bins.length)
        if (s.bins[b].root.t === LEFT) continue
        if (!owned[b]) { s.bins[b] = { ...s.bins[b], root: cloneNode(s.bins[b].root, null) }; owned[b] = true }
        nodes.length = 0
        nodesOf(s.bins[b].root, nodes)
        const n = nodes[Math.floor(rnd() * nodes.length)]
        s.outArea += takeOut(n, s.out)
        free(n)
      }
      recreate(s, owned)
      if (none(s)) return s
      const v = it % LH
      const le = (a: number, av: number, b: number, bv: number) => a < b - 1e-9 || (a < b + 1e-9 && av >= bv - 1e-9)
      if (le(s.outArea, s.val, hA[v], hV[v]) || le(s.outArea, s.val, cur.outArea, cur.val)) cur = s
      if (le(cur.outArea, cur.val, hA[v], hV[v])) { hA[v] = cur.outArea; hV[v] = cur.val }
    }
    return null
  }

  // ── Metas ──
  const stockBins = () => stock.map((s, i) => freshBin(s.l - 2 * sr + k, s.a - 2 * sr + k, i))
  const everything = kinds.map((x) => x.ids.length)
  const grab = (s: State): State => ({ bins: s.bins.filter((b) => b.root.t !== LEFT), out: s.out, outArea: 0, val: s.val })
  let best: State | null = null
  let N = start ? start.sheets.filter((s) => !s.size).length : Infinity
  // 1) Menos hojas.
  if (!start) { for (let n = Math.max(bound, 1); n <= total && !stop; n++) { const a = yield* solve([...stockBins(), ...Array.from({ length: n }, () => freshBin(W, H, -1))], everything, n === bound ? 400 : 200); if (a) { best = a; N = n; break } } }
  while (!stop && N > bound && total && rounds < cap * 0.8) {
    const n = N - 1
    const bins = [...stockBins(), ...Array.from({ length: n }, () => freshBin(W, H, -1))]
    const a = yield* solve(bins, everything, Math.max(200, Math.round(cap * 0.8) - rounds))
    if (!a) break
    best = a; N = a.bins.filter((b) => b.own < 0 && b.root.t !== LEFT).length
  }
  // 2) Con las mismas hojas, encoge la última para que sobre un retazo limpio y grande.
  const strip = (l: OptLayout | null) => { let m = 0; if (l) for (const s of l.sheets) if (!s.size) for (const f of s.free) if (t10(f.w) >= W - k - 10 || t10(f.h) >= H - k - 10) m = Math.max(m, (t10(f.w) + k) * (t10(f.h) + k)); return m }
  if (N > 0 && total && (best || o.goal !== 'cortes')) {
    const need = Math.max(0, kinds.reduce((a, x) => a + x.area * 1e8 * x.ids.length, 0) - (N - 1) * W * H - sa)
    let goal = best ? 0 : strip(start)
    const lanes: { v: boolean; keep: State | null; clean: number }[] = [{ v: true, keep: null, clean: goal }, { v: false, keep: null, clean: goal }]
    // Con sentido pedido, la hoja solo se encoge en ese sentido: así su primer corte también va por ahí.
    if (rootV !== null) lanes.splice(rootV ? 1 : 0, 1)
    const left0 = cap - rounds
    for (const [li, lane] of lanes.entries()) {
      const D = lane.v ? W : H, O = lane.v ? H : W
      let clean = Math.max(goal, lane.clean)
      const until = rounds + Math.round(left0 * (lanes.length === 1 ? 1 : li ? 0.45 : 0.55))
      let step = 0.08
      while (!stop && rounds < until) {
        // Se pide un retazo más grande que el que ya hay; si no sale, se pide un poquito menos ambicioso.
        const len = Math.round(D - clean / O - Math.max(120, D * step))
        if (len * O < need || len < 400) { if (step <= 0.005) break; step /= 2; continue }
        const bins = [...stockBins(), ...Array.from({ length: N - 1 }, () => freshBin(W, H, -1)), lane.v ? freshBin(len, H, -2) : freshBin(W, len, -2)]
        const a = yield* solve(bins, everything, Math.min(until - rounds, Math.max(150, Math.round(left0 * 0.12))))
        if (a) {
          const lastBin = a.bins[a.bins.length - 1]
          // Lo que de verdad se usó (puede ser menos de lo pedido).
          let used = len
          if (lastBin.root.t === LEFT) used = 0
          else if (lastBin.root.t === INNER && lastBin.root.v === lane.v) { const z = lastBin.root.ch.find((c) => c.t === LEFT); if (z) used -= lane.v ? z.w : z.h }
          clean = (D - used) * O; goal = clean; best = a
          if (!used) { N--; break }
        } else { if (step <= 0.005) break; step /= 2 }
      }
    }
  }
  if (!best) return { ...(start ?? { sheets: [], tooBig, cuts: [], tried: 0, cutM: 0, cutCount: 0 }), bound, rounds }
  const made = toLayout(grab(best))
  // Nunca peor que el de siempre: con las mismas hojas y el mismo aprovechamiento de retazos, gana el sobrante más grande.
  if (start) {
    const rank = (l: OptLayout) => [l.sheets.filter((s) => !s.size).length, -Math.round(l.sheets.filter((s) => s.size).reduce((a, s) => a + s.placed.reduce((b, q) => b + q.w * q.h, 0), 0)), -Math.max(0, ...l.sheets.filter((s) => !s.size || !l.sheets.some((z) => !z.size)).flatMap((s) => s.free.map((f) => f.w * f.h)))]
    const a = rank(made), b = rank(start), i = a.findIndex((v, n) => v !== b[n])
    if (i >= 0 && a[i] > b[i]) return { ...start, bound, rounds }
  }
  return { ...made, bound, rounds }

  // ── Del árbol a coordenadas, cortes y sobrantes ──
  function toLayout(s: State): OptLayout {
    const mm = (n: number) => n / 10
    const pool = kinds.map((x) => [...x.ids])
    const cuts: Cut[][] = []
    const sheets = s.bins.map((b) => {
      const q = b.own >= 0 ? stock[b.own] : null, rr = q ? sr : r
      let root = cloneNode(b.root, null)
      if (b.own === -2) {
        // La hoja encogida vuelve a su tamaño: lo recortado es el retazo.
        const v = b.H === H
        const extra = v ? W - b.W : H - b.H
        if (root.t === INNER && root.v === v) { const z = root.ch.find((c) => c.t === LEFT); if (z) { if (v) z.w += extra; else z.h += extra } else root.ch.push(v ? leaf(extra, H, LEFT, root) : leaf(W, extra, LEFT, root)); root.w = W; root.h = H }
        else { const top: Node = { w: W, h: H, t: INNER, v, ch: [], p: null, val: 0 }; root.p = top; top.ch = [root, v ? leaf(extra, H, LEFT, top) : leaf(W, extra, LEFT, top)]; root = top }
      }
      const placed: PlacedPiece[] = [], fr: { x: number; y: number; w: number; h: number }[] = [], cs: Cut[] = []
      const walk = (n: Node, x: number, y: number) => {
        if (n.t >= 0) {
          const list = pool[n.t], kd = kinds[n.t]
          placed.push({ i: list.shift()!, x: mm(x + rr), y: mm(y + rr), w: mm(n.w - k), h: mm(n.h - k), rot: !(kd.keep && n.w === kd.w && n.h === kd.h) })
          return
        }
        if (n.t === LEFT) { if (n.w > k && n.h > k) fr.push({ x: mm(x + rr), y: mm(y + rr), w: mm(n.w - k), h: mm(n.h - k) }); return }
        // De mayor a menor y el sobrante al final: iguales juntas, menos cambios de guía.
        const ch = [...n.ch].sort((a, c) => (a.t === LEFT ? 1 : 0) - (c.t === LEFT ? 1 : 0) || (n.v ? c.w - a.w || c.h - a.h : c.h - a.h || c.w - a.w))
        let at = 0
        const pos = ch.map((c) => { const z = at; at += n.v ? c.w : c.h; return z })
        for (let i = 0; i < ch.length - 1; i++) { const e = pos[i + 1] - k + rr; cs.push(n.v ? { x1: mm(x + e), y1: mm(y + rr), x2: mm(x + e), y2: mm(y + rr + n.h - k) } : { x1: mm(x + rr), y1: mm(y + e), x2: mm(x + rr + n.w - k), y2: mm(y + e) }) }
        ch.forEach((c, i) => (n.v ? walk(c, x + pos[i], y) : walk(c, x, y + pos[i])))
      }
      walk(root, 0, 0)
      cuts.push(cs)
      const A = q ? mm(q.l) * mm(q.a) : sheet.l * sheet.a
      return { ...(q && { size: { l: mm(q.l), a: mm(q.a) } }), placed, usedPct: Math.round((placed.reduce((a, p) => a + p.w * p.h, 0) / A) * 100), free: fr }
    })
    const all = cuts.flat()
    return { sheets, tooBig, cuts, tried: rounds, cutM: Math.round(all.reduce((a, c) => a + Math.abs(c.x2 - c.x1) + Math.abs(c.y2 - c.y1), 0) / 100) / 10, cutCount: all.length }
  }
}

/** Un acomodo posible y en qué sentido van sus cortes. */
export type Candidate = { mode: 'largo' | 'ancho' | 'mixto'; layout: OptLayout }
/** Lo que se le manda al trabajo de fondo (todo se puede copiar a un Worker). Ya sin las piezas de las hojas fijas. */
export type SearchJob = { pieces: BPiece[]; idx: number[]; sheet: SheetSpec; fixed: boolean; dirs: Candidate['mode'][]; rounds: number; o: OptOpts }
const newSheets = (l: OptLayout) => l.sheets.filter((s) => !s.size).length

/** El acomodo completo en cada sentido y, desde el que menos hojas use, la búsqueda. Regresa todos para que quien llama escoja. */
export function* candidateSteps(j: SearchJob): Generator<void, Candidate[], boolean> {
  const out: Candidate[] = []
  let stop = false
  for (const mode of j.dirs) {
    const g = optimizeSteps(j.pieces, j.idx, j.sheet, j.fixed, false, { ...j.o, dir: mode === 'mixto' ? 'auto' : mode })
    let r = g.next()
    while (!r.done && !stop) { stop = yield; r = g.next() }
    if (!r.done) return out
    out.push({ mode, layout: r.value })
  }
  let from: OptLayout | null = null
  for (const c of out) if (!from || newSheets(c.layout) < newSheets(from)) from = c.layout
  const only = j.dirs.length === 1 ? j.dirs[0] : 'mixto'
  const { bound: _b, rounds: _r, ...layout } = yield* searchSteps(j.pieces, j.idx, j.sheet, j.fixed, from, { ...j.o, dir: only === 'mixto' ? 'auto' : only, rounds: j.rounds })
  out.push({ mode: only, layout })
  return out
}
