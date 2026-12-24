// Búsqueda fina del acomodo de las hojas: parte de lo que da `cutOptimizer` y trata de usar menos hojas o dejar un
// retazo más grande. La usa `sheetPlan.ts` (en segundo plano); las pantallas no la llaman directo. Medidas en mm.
// Pasos, cada uno desde lo mejor que ya hay:
// 1) Quitar y volver a poner («ruin and recreate», `cutRuin.ts`): menos hojas y, con las menos posibles, encoger la última para
//    que sobre un solo retazo grande y limpio.
// 2) Si la cuenta fina (`cutBound.ts`) no prueba que ya son las menos, una hoja menos con otras dos búsquedas: por bloques que
//    embonan (`cutBlocks.ts`) y en árbol (`cutBeam.ts`). Si casi cabe, se rehacen de a dos hojas.
// 3) Con esas hojas: llenar más los retazos y dejar el sobrante más grande.
// Todo por cortes de lado a lado. Idea general del paso 1: Gardeyn y Wauters, arXiv 2508.19306 (la meta de encoger la última
// hoja y los topes son nuestros). El tope es por trabajo contado y la «suerte» sale de una semilla fija: el mismo despiece da
// el mismo acomodo en cualquier teléfono. Si se corta antes (`yield` recibe `true`), regresa lo mejor hasta ahí.
//
// Truco del disco: a cada pieza y a la hoja se les suma el grueso del disco; así el corte ya no se cuenta aparte.
import type { BPiece, PlacedPiece, SheetSpec } from './bases'
import { beamSteps, type BeamOut } from './cutBeam'
import { blockSteps } from './cutBlocks'
import { fineBound, MALLAS } from './cutBound'
import { makeRuin } from './cutRuin'
import { countIn, freshBin, INNER, join, leaf, LEFT, sumOf, usedIn, type Bin, type Node, type Size } from './cutTree'
import { fitsIn, optimizeSteps, stockList, type Cut, type OptLayout, type OptOpts, type Turn } from './cutOptimizer'

/**
 * Topes de trabajo contado (avances revisados), no de tiempo: `hojas` por guía del árbol, `bloques` por ancho, `parche` y
 * `pasa` por cada dos hojas, `ultima`, `angosta` y `retazo` por intento.
 */
const WORK = { hojas: 4e6, bloques: 1.5e6, parche: 4e5, pasa: 3e5, ultima: 1.5e6, retazo: 1e6 }, PATCHES = 12, MOVES = 8
/** Guías del árbol: cuánto pesa el desperdicio y qué pieza va primero (ver `cutBeam.ts`). */
const WAYS = [[0.1, 2], [0.02, 1], [0.02, -1]]
/** El sobrante que se puede guardar (como `MIN_SHORT` y `MIN_LONG` de offcuts.ts, en décimas) vale su área; el que no, casi nada. */
const useful = (w: number, h: number) => (Math.min(w, h) >= 1500 && Math.max(w, h) >= 3000 ? w * h : Math.max(0, w * h) / 1000) / 100
type Kind = Size & { ids: number[] }

export type SearchOpts = OptOpts & {
  /** Vueltas máximas (el resultado no depende de qué tan rápido sea el teléfono). */ rounds?: number
  /** Corta si pasa de estos ms (solo por seguridad). */ maxMs?: number
  seed?: number
}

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
    const kd = byKey.get(key) ?? { w, h, keep: m !== 'cruz' || w === h, turn: m !== 'largo' && w !== h, n: 0, ids: [] }
    for (let c = 0; c < p.q; c++) { kd.ids.push(i); kd.n++ }
    if (kd.ids.length) byKey.set(key, kd)
  }
  return { k, r, sr, W, H, stock, kinds: [...byKey.values()], tooBig, stockArea: stock.reduce((a, s) => a + (s.l - 2 * sr + k) * (s.a - 2 * sr + k), 0) }
}
const boundOf = (t: Task, basta?: number) => lowerBound(t.kinds.map((x) => ({ ...x, q: x.n })), t.W, t.H, t.stockArea, basta)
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
  const total = kinds.reduce((a, x) => a + x.n, 0), everything = kinds.map((x) => x.n)
  let bound = boundOf(task)
  const cap = o.rounds ?? 20000
  const rootV = o.dir === 'ancho' ? true : o.dir === 'largo' ? false : null
  const dirs = rootV === null ? [true, false] : [rootV]
  const cop = o.goal === 'cortes'

  // ── Comparar acomodos ──
  const stockBins = () => stock.map((s, i) => freshBin(s.l - 2 * sr + k, s.a - 2 * sr + k, i))
  const news = (n: number) => Array.from({ length: n }, () => freshBin(W, H, -1))
  const isNew = (b: Bin) => b.own < 0 && b.root.t !== LEFT
  const areaOf = (n: number[]) => n.reduce((a, c, q) => a + c * kinds[q].w * kinds[q].h, 0)
  /** El sobrante más grande que sí sirve para otra cosa. */
  const restOf = (n: Node): number => (n.t === LEFT ? useful(n.w - k, n.h - k) : n.ch.reduce((a, c) => Math.max(a, restOf(c)), 0))
  const cutsOf = (n: Node): number => n.ch.reduce((a, c) => a + 1 + cutsOf(c), n.ch.length ? -1 : 0)
  /** Menor es mejor: hojas nuevas, retazo aprovechado, el sobrante más grande y cortes. */
  const rank = (l: Bin[]) => {
    const n = l.filter(isNew), from = n.length ? n : l
    return [n.length, -l.reduce((a, b) => a + (b.own < 0 ? 0 : sumOf(b.root, (x) => (x.t >= 0 ? (x.w - k) * (x.h - k) : 0))), 0), -Math.max(0, ...from.map((b) => restOf(b.root))), l.reduce((a, b) => a + cutsOf(b.root), 0)]
  }
  const best = { bins: null as Bin[] | null, rank: [Infinity] }
  const N = () => best.rank[0]
  /** Se queda con el acomodo si es mejor. Regresa si había acomodo. */
  const offer = (l: Bin[] | null): boolean => {
    if (!l) return false
    const r = rank(l), i = r.findIndex((v, n) => v !== best.rank[n])
    if (i >= 0 && r[i] < best.rank[i]) { best.bins = l; best.rank = r }
    return true
  }
  const from = start && fromLayout(start)
  offer(from)
  const N0 = N()

  // ── Búsquedas ──
  let stop = false
  const zero = () => kinds.map(() => 0)
  const maxBins = stock.length + Math.min(total, start ? start.sheets.length : total) + 1
  /** `hoy`: la de siempre, con su misma suerte. `mas`: la de los pasos nuevos. */
  const hoy = makeRuin(kinds, maxBins, rootV, cap, o.seed ?? 20260101)
  const mas = makeRuin(kinds, maxBins, rootV, Infinity, 7)
  let sd = 99
  const rnd = () => { sd = (Math.imul(sd, 1103515245) + 12345) & 0x7fffffff; return sd / 0x7fffffff }
  type Half = { bins: Bin[]; left: number[] }
  function* tree(bins: Bin[], n: number[], budget: number, first: boolean, guide: number, order: number, limit?: number): Generator<void, BeamOut, boolean> {
    const r = yield* beamSteps(kinds, n, bins, { budget, first, guide, order, limit, stock: bins.filter((b) => b.own >= 0).length, dirs })
    if (r.corto) stop = true
    return r
  }
  let per = 1
  function* blocks(bins: Bin[], n: number[], width: number, big: number, work: number): Generator<void, Half & { full: boolean }, boolean> {
    const wide = Math.max(10, Math.min(width, Math.round(work / per)))
    const r = yield* blockSteps(kinds, n, bins, { width: wide, big, dirs })
    if (r.corto) stop = true
    per = Math.max(per, r.work / wide)
    return r
  }
  function* ruin(bins: Bin[], n: number[], budget: number): Generator<void, Bin[] | null, boolean> {
    const r = yield* mas.solve(bins, n, { budget, loose: true })
    if (mas.stop) stop = true
    return r
  }
  const swap = (l: Bin[], use: number[], two: Bin[]) => l.map((b, i) => (use.includes(i) ? two[use.indexOf(i)] : b))
  /** Rehace de a dos hojas junto con lo que no cupo (casi siempre las menos llenas) y luego quita y vuelve a poner. */
  function* finishUp(h: Half): Generator<void, Bin[] | null, boolean> {
    let { bins, left } = h, area = areaOf(left)
    for (let t = 0; t < (bins.length > 2 ? PATCHES : 4) && !stop && area; t++) {
      const byUse = bins.map((b, i) => ({ i, f: usedIn(b.root) / (b.W * b.H) + (t ? rnd() : 0) })).sort((a, b) => a.f - b.f)
      const use = byUse.slice(0, 2).map((x) => x.i).sort((a, b) => a - b), two = use.map((i) => bins[i])
      // Se vale dejar piezas fuera, pero no más que antes.
      const r = yield* tree(two, countIn(two, [...left]), WORK.parche, true, t ? rnd() * 0.1 : 0.02, t ? Math.floor(rnd() * 5) - 1 : 0, two.reduce((a, b) => a + b.W * b.H, 0) + area + 1)
      if (areaOf(r.left) <= area) { left = r.left; area = areaOf(left); bins = swap(bins, use, r.bins) }
    }
    if (!area) return bins
    return stop ? null : yield* ruin(bins, countIn(bins, [...left]), total <= 40 ? 10000 : total <= 100 ? 5000 : 3000)
  }
  const less = (a: Half | null, b: Half) => (!a || areaOf(b.left) < areaOf(a.left) ? b : a)
  /** Prueba meter todo en `n` hojas nuevas, de lo más barato a lo más tardado. */
  function* fit(n: number): Generator<void, Bin[] | null, boolean> {
    const bins = [...stockBins(), ...news(n)]
    let half: Half | null = null
    for (const width of [30, 100]) {
      const r = yield* blocks(bins, everything, width, 2, WORK.bloques)
      if (r.full) return r.bins
      if (stop) return null
      half = less(half, r)
    }
    const a = yield* finishUp(half!)
    if (a || stop) return a
    bound = yield* deep(n + 1)
    if (bound > n) return null
    half = null
    for (const [guide, order] of total > 100 ? WAYS.slice(0, 1) : WAYS) {
      const r = yield* tree(bins, everything, WORK.hojas, true, guide, order)
      if (r.full) return r.bins
      if (r.agotado || stop) return null
      half = less(half, r)
    }
    return yield* finishUp(half!)
  }
  /** Afina la cota: primero la cuenta rápida y, si no alcanza, la tardada (cada una se hace una vez). */
  let mallas = MALLAS
  function* deep(goal: number): Generator<void, number, boolean> {
    if (bound >= goal || !mallas.length) return bound
    const esta = mallas.slice(0, 1)
    mallas = mallas.slice(1)
    return yield* fineBound(kinds, W, H, stockBins().map((b) => ({ w: b.W, h: b.H, n: 1 })), bound, goal, (best.bins ?? []).filter(isNew).map((b) => countIn([b], zero())), esta)
  }

  // ── 1) La de siempre, completa ──
  // Va primero y con sus mismas vueltas; lo de abajo solo le puede ganar.
  let n0 = N0
  if (!start) for (let n = Math.max(bound, 1); n <= total && !hoy.stop; n++) if (offer(yield* hoy.solve([...stockBins(), ...news(n)], everything, { budget: n === bound ? 400 : 200 }))) { n0 = n; break }
  while (total && !hoy.stop && n0 > bound && hoy.rounds < cap * 0.8) {
    const a = yield* hoy.solve([...stockBins(), ...news(n0 - 1)], everything, { budget: Math.max(200, Math.round(cap * 0.8) - hoy.rounds) })
    if (!a) break
    offer(a)
    n0 = a.filter(isNew).length
  }
  // Con las mismas hojas, encoge la última para que sobre un retazo limpio y grande.
  if (n0 > 0 && total && (!cop || n0 < N0)) {
    const left0 = cap - hoy.rounds, need = areaOf(everything) - sa
    let goal = n0 < N0 ? 0 : (start?.sheets ?? []).filter((s) => !s.size).flatMap((s) => s.free).reduce((a, f) => (t10(f.w) >= W - k - 10 || t10(f.h) >= H - k - 10 ? Math.max(a, (t10(f.w) + k) * (t10(f.h) + k)) : a), 0)
    for (const [i, v] of dirs.entries()) {
      const D = v ? W : H, O = v ? H : W, until = hoy.rounds + Math.round(left0 * (dirs.length === 1 ? 1 : i ? 0.45 : 0.55))
      let step = 0.08
      while (!hoy.stop && hoy.rounds < until) {
        // Se pide un retazo más grande que el que ya hay; si no sale, se pide un poquito menos ambicioso.
        const len = Math.round(D - goal / O - Math.max(120, D * step))
        const a = len * O < Math.max(0, need - (n0 - 1) * W * H) || len < 400 ? null : yield* hoy.solve([...stockBins(), ...news(n0 - 1), v ? freshBin(len, H, -1) : freshBin(W, len, -1)], everything, { budget: Math.min(until - hoy.rounds, Math.max(150, Math.round(left0 * 0.12))) })
        if (!a) { if (step <= 0.005) break; step /= 2; continue }
        const last = grow(a[a.length - 1], v), z = last.root.t === LEFT ? last.root : last.root.ch[last.root.ch.length - 1]
        offer([...a.slice(0, -1), last])
        goal = z.w * z.h
        if (last.root.t === LEFT) { n0--; break }
      }
    }
  }
  stop = hoy.stop

  // ── 2) Menos hojas ──
  if (total && !stop) bound = yield* deep(N())
  while (!stop && N() > Math.max(bound, 1)) if (!offer(yield* fit(N() - 1))) break

  // ── 3) Con las mismas hojas: retazos más llenos y un sobrante más grande ──
  if (N() > 0 && total && (!cop || N() < N0)) {
    const n = N(), area = W * H
    // Retazos: se llenan lo más que se pueda; si lo demás cabe en las mismas hojas, ya no se mueven.
    if (stock.length) for (let t = 0; t < 3 && !stop; t++) {
      const f = yield* tree(stockBins(), everything, WORK.retazo, false, [0.02, 0, 0.1][t], t, sa + areaOf(everything) + 1)
      if (rank(f.bins)[1] >= best.rank[1]) continue
      const r = yield* tree(news(n), f.left, WORK.retazo, true, 0.02, 0)
      const a = r.full ? r.bins : yield* finishUp(r)
      if (a) offer([...f.bins, ...a])
    }
    const set = (best.bins ?? stockBins()).filter((b) => b.own >= 0), rest = everything.map((x, q) => x - countIn(set, zero())[q])
    const big = () => -best.rank[2] * 100
    // Lo que ya se logró dejar libre (aunque sea una tira tan angosta que no cuente).
    let goal = 0
    const goalNow = () => (goal = Math.max(goal, big()))
    for (const [guide, order] of WAYS.slice(0, 2)) {
      if (stop || N() < n) break
      const r = yield* tree(news(n), rest, WORK.ultima, false, guide, order, n * area - big())
      if (r.full) offer([...set, ...r.bins])
      if (r.agotado) break
    }
    // Pasa piezas de la hoja del sobrante a otra, rehaciendo las dos juntas.
    if (n > 1) for (let t = 0; t < MOVES && !stop && N() === n && best.bins; t++) {
      const l = best.bins.filter(isNew), clean = l.map((b) => restOf(b.root)), last = clean.indexOf(Math.max(...clean)), other = (last + 1 + Math.floor(rnd() * (n - 1))) % n
      const r = yield* tree([l[other], l[last]], countIn([l[other], l[last]], zero()), WORK.pasa, false, rnd() * 0.1, Math.floor(rnd() * 5) - 1, 2 * area - clean[last] * 100)
      if (r.full) offer([...set, ...swap(l, [other, last], r.bins)])
    }
    // Quitar y volver a poner con la hoja del sobrante encogida, desde lo que ya hay.
    const lanes = dirs.map((v) => ({ v, step: 0.08 })), end = mas.rounds + (total <= 40 ? 20000 : total <= 100 ? 8000 : 4000)
    const tries = Math.round((end - mas.rounds) * 0.1)
    for (let i = 0; !stop && mas.rounds < end && N() === n && best.bins && lanes.some((l) => l.step > 0.005);) {
      const l = lanes[i], { v } = l, D = v ? W : H, O = v ? H : W
      if (l.step <= 0.005) { i = (i + 1) % lanes.length; continue }
      const now = best.bins.filter(isNew), clean = now.map((b) => restOf(b.root)), m = clean.indexOf(Math.max(...clean))
      const g = Math.ceil(goalNow() / O + Math.max(120, D * l.step)), len = D - g
      if (len >= 400 && (n * D - g) * O >= areaOf(rest)) {
        // Lo que ya estaba en ese sentido se queda mientras quepa.
        const last = v ? freshBin(len, H, -1) : freshBin(W, len, -1), old = now[m].root
        let room = len
        if (old.t === INNER && old.v === v) last.root = join(last.W, last.H, v, [...old.ch].sort((a, b) => (v ? b.w - a.w : b.h - a.h)).filter((c) => { const d = v ? c.w : c.h; if (c.t === LEFT || d > room) return false; room -= d; return true }))
        const a = yield* ruin([...now.filter((_, j) => j !== m), last], rest, tries)
        if (a) { offer([...set, ...a.slice(0, -1), grow(a[n - 1], v)]); goal = Math.max(goal, g * O); continue }
      }
      l.step /= 2
      i = (i + 1) % lanes.length
    }
  }
  if (!best.bins) return { ...(start ?? { sheets: [], tooBig, cuts: [], tried: 0, cutM: 0, cutCount: 0 }), bound, rounds: hoy.rounds }
  return { ...toLayout(best.bins.filter((b) => b.root.t !== LEFT)), bound, rounds: hoy.rounds }

  /** La hoja encogida vuelve a su tamaño: lo recortado es el sobrante. */
  function grow(b: Bin, v: boolean): Bin { return { root: join(W, H, v, [b.root]), W, H, own: -1 } }

  // ── Del dibujo al árbol ──
  function fromLayout(l: OptLayout): Bin[] {
    const of = new Map<number, number>(), taken = new Set<number>()
    kinds.forEach((x, q) => x.ids.forEach((i) => of.set(i, q)))
    type P = { q: number; x: number; y: number; w: number; h: number }
    const cut = (ps: P[], w: number, h: number, v: boolean, stuck = false): Node => {
      if (!ps.length) return leaf(w, h)
      if (ps.length === 1 && ps[0].w === w && ps[0].h === h) return leaf(w, h, ps[0].q)
      // Grupos que se pueden separar con un corte en este sentido.
      const L = v ? 'x' : 'y', D = v ? 'w' : 'h', gs: { g: P[]; a: number; b: number }[] = []
      for (const p of [...ps].sort((a, b) => a[L] - b[L])) { const z = gs[gs.length - 1]; if (z && p[L] < z.b) { z.g.push(p); z.b = Math.max(z.b, p[L] + p[D]) } else gs.push({ g: [p], a: p[L], b: p[L] + p[D] }) }
      if (gs.length === 1 && gs[0].b - gs[0].a === (v ? w : h)) return stuck ? leaf(w, h) : cut(ps, w, h, !v, true)
      return join(w, h, v, gs.map((z) => (v ? cut(z.g, z.b - z.a, h, false) : cut(z.g, w, z.b - z.a, true))))
    }
    return l.sheets.map((s): Bin => {
      const R = s.size ? sr : r, own = s.size ? stock.findIndex((z, i) => !taken.has(i) && z.l === t10(s.size!.l) && z.a === t10(s.size!.a)) : -1
      if (own >= 0) taken.add(own)
      const bw = s.size ? t10(s.size.l) - 2 * sr + k : W, bh = s.size ? t10(s.size.a) - 2 * sr + k : H
      return { root: cut(s.placed.map((p) => ({ q: of.get(p.i)!, x: t10(p.x) - R, y: t10(p.y) - R, w: t10(p.w) + k, h: t10(p.h) + k })), bw, bh, rootV ?? true), W: bw, H: bh, own }
    })
  }

  // ── Del árbol a coordenadas, cortes y sobrantes ──
  function toLayout(bins: Bin[]): OptLayout {
    const mm = (n: number) => n / 10
    const pool = kinds.map((x) => [...x.ids])
    const cuts: Cut[][] = []
    const sheets = bins.map((b) => {
      const q = b.own >= 0 ? stock[b.own] : null, rr = q ? sr : r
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
      walk(b.root, 0, 0)
      cuts.push(cs)
      const A = q ? mm(q.l) * mm(q.a) : sheet.l * sheet.a
      return { ...(q && { size: { l: mm(q.l), a: mm(q.a) } }), placed, usedPct: Math.round((placed.reduce((a, p) => a + p.w * p.h, 0) / A) * 100), free: fr }
    })
    const flat = cuts.flat()
    return { sheets, tooBig, cuts, tried: hoy.rounds, cutM: Math.round(flat.reduce((a, c) => a + Math.abs(c.x2 - c.x1) + Math.abs(c.y2 - c.y1), 0) / 100) / 10, cutCount: flat.length }
  }
}

/** Un acomodo posible y en qué sentido van sus cortes. */
export type Candidate = { mode: 'largo' | 'ancho' | 'mixto'; layout: OptLayout; /** Cota de hojas nuevas ya afinada, contando solo lo que sí cupo en este acomodo. */ bound?: number }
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
  const { bound, rounds: _r, ...layout } = yield* searchSteps(j.pieces, j.idx, j.sheet, j.fixed, from, { ...j.o, dir: only === 'mixto' ? 'auto' : only, rounds: j.rounds })
  out.push({ mode: only, layout, bound })
  return out
}
