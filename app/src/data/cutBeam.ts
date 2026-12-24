// Búsqueda en árbol del acomodo («beam search» iterativo, al estilo de Fontan y Libralesso, arXiv 2004.02603): va metiendo
// pieza por pieza en tiras → renglones → columnas → pilas (cortes de lado a lado de 4 pasos) y en cada paso se queda con los
// avances que menos desperdician. Cada vuelta guarda el doble de avances. Sin suerte ni reloj: el tope es por trabajo contado.
import { countIn, freshBin, join, leaf, type Bin, type Node, type Size } from './cutTree'

/** `bins`: las hojas ya partidas. `left`: lo que no cupo, por medida. `agotado`: revisó todo lo que hay en 4 pasos (con otra guía saldría lo mismo). `corto`: se le pidió terminar antes. */
export type BeamOut = { full: boolean; bins: Bin[]; left: number[]; corto: boolean; agotado: boolean; work: number }
export type BeamOpts = {
  /** Tope de trabajo: avances revisados. */ budget: number
  /** Sentidos del primer corte que se valen (`true` = vertical). */ dirs: boolean[]
  /** Cuánto pesa el desperdicio contra lo ya puesto. */ guide: number
  /** Qué pieza va primero: 0 área, 1 lado mayor, 2 lado menor, 3 suma; -1 en cualquier orden. */ order?: number
  /** Cuántas de las primeras hojas son retazos (esos se pueden saltar). */ stock?: number
  /** Área total que debe mejorar. */ limit?: number
  /** Se conforma con que quepan, sin buscar que la última hoja quede más vacía. */ first?: boolean
}

/** Primer y último número de avances que se guardan por paso. */
const WIDTH = 16, MAX_WIDTH = 8192
/**
 * Un avance son F números: hoja, sentido, dónde empieza y acaba la tira, dónde empieza y acaba el renglón, dónde empieza y
 * acaba la columna, hasta dónde va la pila, y con qué pieza empezó cada nivel.
 */
const F = 13
/** Avances de un paso: `S` los números de arriba, `R` piezas que faltan, `A` área puesta, `Q` suma de áreas al cuadrado, `Z` cuáles piezas lleva, `H` lugar en la historia. */
type Step = { S: Int32Array; R: Uint16Array; A: Float64Array; Q: Float64Array; Z: Float64Array; H: Int32Array }
/** Lo que no cambia en toda la búsqueda. `ways[v]`: de tres en tres, medida, ancho y alto de cada giro. `slack[v]`: ver `lostOf`. */
type Job = { K: number; ways: Int32Array[]; area: Float64Array; /** Un número revuelto por medida: su suma dice qué piezas lleva puestas cada avance. */ key: Float64Array; bw: Int32Array; bh: Int32Array; pre: Float64Array; slack: Int32Array[][]; dirs: Uint8Array; skip: number; guide: number; free: boolean }
/** Candidatos del siguiente paso: `ck` calificación y lugar en un solo número (para ordenar de volada), `cp` de cuál avance sale, `cw` qué pieza y `cd` en qué nivel. */
type Pick = { m: number; worst: number; cut: boolean; work: number; M: number; ck: Float64Array; cp: Int32Array; cw: Int32Array; cd: Int8Array }
const PACK = 4194304
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer)
/** El hueco abierto: hoja, sentido, tira (a, c), renglón (e, f), columna (p, r), pila (t), largo y ancho de la hoja. */
const G = new Int32Array(11)

/** Deja en `G` de dónde sale la pieza nueva según el nivel `d`: 0 encima en la columna, 1 columna, 2 renglón, 3 tira, 4 o más hoja nueva. */
function open(S: Int32Array, s: number, d: number, bw: Int32Array, bh: Int32Array) {
  let b = S[s], v = S[s + 1], a = S[s + 2], c = S[s + 3], e = S[s + 4], f = S[s + 5], p = S[s + 6], r = S[s + 7], t = S[s + 8]
  if (d) { t = e; p = r; r = 0 }
  if (d >= 2) { t = e = f; p = a; f = 0 }
  if (d >= 3) { p = a = c; t = e = c = 0 }
  if (d >= 4) { b += (d >> 1) - 1; v = d & 1; p = a = 0 }
  G[0] = b; G[1] = v; G[2] = a; G[3] = c; G[4] = e; G[5] = f; G[6] = p; G[7] = r; G[8] = t
  G[9] = v ? bw[b] : bh[b]; G[10] = v ? bh[b] : bw[b]
}

/** Lo que por fuerza se pierde de un hueco de cada largo: ninguna suma de estas medidas lo llena. */
function lostOf(way: Int32Array, side: number, kinds: { q: number }[], N: number): Int32Array {
  const at = new Uint8Array(N + 1), used = new Uint16Array(N + 1), out = new Int32Array(N + 1)
  at[0] = 1
  for (let j = 0; j < way.length; j += 3) {
    const d = way[j + side], c = kinds[way[j]].q
    if (c === 1) { for (let x = N; x >= d; x--) if (at[x - d]) at[x] = 1; continue }
    used.fill(0)
    for (let x = d; x <= N; x++) if (!at[x] && at[x - d] && used[x - d] < c) { at[x] = 1; used[x] = used[x - d] + 1 }
  }
  for (let x = 1; x <= N; x++) out[x] = at[x] ? 0 : out[x - 1] + 1
  return out
}

/** Se queda con los `M` mejores candidatos. */
function trim(o: Pick) {
  const { ck, cp, cw, cd, M } = o, tp = new Int32Array(M), tw = new Int32Array(M), td = new Int8Array(M)
  ck.sort()
  o.m = M; o.cut = true; o.worst = Math.floor(ck[M - 1] / PACK)
  for (let y = 0; y < M; y++) { const x = ck[y] % PACK; tp[y] = cp[x]; tw[y] = cw[x]; td[y] = cd[x]; ck[y] += y - x }
  cp.set(tp); cw.set(tw); cd.set(td)
}

/** Todas las formas de poner una pieza más en el avance `i`. `room`: lo más que se puede desperdiciar. */
function expand(g: Job, z: Step, i: number, room: number, o: Pick) {
  const { K, area, bw, bh, pre, skip, guide, free } = g, { S, R } = z, B = bw.length
  const s = i * F, rem = i * K, Ai = z.A[i], Qi = z.Q[i], { ck, cp, cw, cd } = o, CAP = ck.length
  let first = 0, m = o.m, worst = o.worst, work = 0
  while (!R[rem + first]) first++
  for (let d = S[s] < 0 ? 4 : 0; d < 6 + 2 * skip; d++) {
    if (d >= 4 && (!g.dirs[d & 1] || S[s] + (d >> 1) - 1 >= B)) continue
    // Saltarse hojas solo se vale con los retazos.
    if (d >= 6 && S[s] + (d >> 1) - 2 >= skip) break
    open(S, s, d, bw, bh)
    const b = G[0], v = G[1], a = G[2], c0 = G[3], e = G[4], f0 = G[5], p = G[6], r0 = G[7], t0 = G[8], L = G[9], T = G[10]
    // De grande a chica: la hoja, la tira, el renglón y la columna empiezan con su pieza más grande (así no se revisa el mismo acomodo en otro orden).
    const min = free ? 0 : d < 4 ? S[s + 9 + d] : b < skip ? 0 : first, max = !free && d >= 4 && b >= skip ? first : K
    const W = g.ways[v], sx = g.slack[v][0], sy = g.slack[v][1], pb = pre[b] + a * T
    for (let j = 0; j < W.length; j += 3) {
      const q = W[j]
      if (q < min || !R[rem + q]) continue
      if (q > max) break
      work++
      let r = p + W[j + 1]
      const t = t0 + W[j + 2]
      if (r > L || t > T) continue
      if (r < r0) r = r0
      const c = r > c0 ? r : c0, f = t > f0 ? t : f0
      // Área que ya no se puede usar, contando lo que por fuerza se pierde arriba y a la derecha.
      const front = pb + (c - a) * (e + sy[T - f]) + (p - a) * (f - e) + (r - p) * (t - e + sy[f - t]) + sx[L - c] * T + (f - e) * sx[c - r]
      const it = Ai + area[q], waste = front - it
      if (waste >= room) continue
      f32[0] = (waste / front + guide) / (Qi + area[q] * area[q]) * it
      const k = u32[0]
      if (k >= worst) continue
      ck[m] = k * PACK + m; cp[m] = i; cw[m] = j; cd[m] = d
      if (++m === CAP) { trim(o); m = o.m; worst = o.worst }
    }
  }
  o.m = m; o.work += work
}

/** Pasa los `D` mejores candidatos al siguiente paso, sin repetir los que no van adelante en nada. Regresa cuántos quedaron. */
function advance(g: Job, z: Step, y: Step, o: Pick, D: number, head: Int32Array, link: Int32Array, hist: { p: Int32Array; c: Int32Array; n: number }): number {
  const { K, area, bw, bh } = g, { S, R } = z, { S: S2, R: R2, Z: Z2 } = y
  const ord = o.ck.subarray(0, o.m).sort()
  let k = 0, work = 0
  head.fill(-1)
  for (let n = 0; n < ord.length; n++) {
    if (k === D) { o.cut = true; break }
    const c = ord[n] % PACK, i = o.cp[c], d = o.cd[c], j = o.cw[c], at = k * F
    open(S, i * F, d, bw, bh)
    const v = G[1], W = g.ways[v], q = W[j], r = Math.max(G[7], G[6] + W[j + 1]), t = G[8] + W[j + 2]
    S2[at] = G[0]; S2[at + 1] = v; S2[at + 2] = G[2]; S2[at + 3] = Math.max(G[3], r); S2[at + 4] = G[4]; S2[at + 5] = Math.max(G[5], t); S2[at + 6] = G[6]; S2[at + 7] = r; S2[at + 8] = t
    for (let f = 0; f < 4; f++) S2[at + 9 + f] = g.free ? 0 : f <= d ? q : S[i * F + 9 + f]
    // Con las mismas piezas ya puestas: fuera el que no va adelante en nada.
    const h = z.Z[i] + g.key[q], slot = h % head.length
    let x = head[slot]
    // Cada avance y cada comparación también cuestan: si no, con pocas medidas se iría el tiempo aquí.
    work += 8
    for (; x >= 0; x = link[x]) {
      work++
      if (Z2[x] !== h || S2[x * F + 1] !== v) continue
      let f = 0
      while (f < F && S2[x * F + f] <= S2[at + f]) f++
      if (f === F) break
    }
    if (x >= 0) continue
    link[k] = head[slot]; head[slot] = k
    for (let u = 0, a = i * K, b = k * K; u < K; u++) R2[b + u] = R[a + u]
    R2[k * K + q]--
    y.A[k] = z.A[i] + area[q]; y.Q[k] = z.Q[i] + area[q] * area[q]; Z2[k] = h
    if (hist.n === hist.p.length) { const p = new Int32Array(2 * hist.n), c = new Int32Array(2 * hist.n); p.set(hist.p); c.set(hist.c); hist.p = p; hist.c = c }
    hist.p[hist.n] = z.H[i]; hist.c[hist.n] = (j * 2 + v) * 256 + d
    y.H[k++] = hist.n++
  }
  o.work += work
  return k
}
const mix = (x: number) => { x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); return (x ^ (x >>> 16)) >>> 0 }
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/** Acomoda `n` piezas de cada medida en esas hojas. Regresa el mejor acomodo completo, o el que más área metió si no cupo todo. */
export function* beamSteps(sizes: Size[], n: number[], full: Bin[], o: BeamOpts): Generator<void, BeamOut, boolean> {
  const key = (k: Size) => (o.order === 1 ? Math.max(k.w, k.h) : o.order === 2 ? Math.min(k.w, k.h) : o.order === 3 ? k.w + k.h : k.w * k.h)
  const ks = sizes.map((_, q) => q).filter((q) => n[q]).sort((a, b) => key(sizes[b]) - key(sizes[a]) || a - b)
  // La unidad más grande en que todo sale entero (casi siempre 1 mm): las tablas salen más chicas.
  const U = [...ks.map((q) => sizes[q]), ...full.map((b) => ({ w: b.W, h: b.H }))].reduce((a, x) => gcd(gcd(a, x.w), x.h), 0) || 1
  const kinds = ks.map((i) => ({ keep: sizes[i].keep, turn: sizes[i].turn, q: n[i], w: sizes[i].w / U, h: sizes[i].h / U }))
  const K = kinds.length, B = full.length, total = kinds.reduce((a, k) => a + k.q, 0), all = kinds.reduce((a, k) => a + k.q * k.w * k.h, 0)
  const bw = Int32Array.from(full, (b) => b.W / U), bh = Int32Array.from(full, (b) => b.H / U), pre = new Float64Array(B + 1), long = Math.max(...bw, ...bh)
  for (let i = 0; i < B; i++) pre[i + 1] = pre[i] + bw[i] * bh[i]
  const ways = [false, true].map((v) => Int32Array.from(kinds.flatMap((k, q) => [...(k.keep ? [q, v ? k.w : k.h, v ? k.h : k.w] : []), ...(k.turn ? [q, v ? k.h : k.w, v ? k.w : k.h] : [])])))
  const job: Job = { K, ways, area: Float64Array.from(kinds, (k) => k.w * k.h), key: Float64Array.from(kinds, (_, q) => mix(q + 1) * 512 + (mix(q + 7919) & 511)), bw, bh, pre, slack: ways.map((w) => [1, 2].map((s) => lostOf(w, s, kinds, long))), dirs: Uint8Array.from([o.dirs.includes(false) ? 1 : 0, o.dirs.includes(true) ? 1 : 0]), skip: o.stock ?? 0, guide: o.guide, free: o.order === -1 }
  // Historia: de qué avance viene cada uno y qué se le metió (medida, giro y nivel en un solo número).
  const hist = { p: new Int32Array(1 << 14), c: new Int32Array(1 << 14), n: 1 }
  let best = -1, bestV = o.limit ? o.limit / U / U : pre[B] + 1, part = 0, partA = 0, work = 0, pause = 0, stop = false, agotado = false
  for (let D = WIDTH; total && D <= MAX_WIDTH && work < o.budget && !stop;) {
    const w0 = work, M = 3 * D, CAP = 4 * M
    const step = (): Step => ({ S: new Int32Array(D * F), R: new Uint16Array(D * K), A: new Float64Array(D), Q: new Float64Array(D), Z: new Float64Array(D), H: new Int32Array(D) })
    const pick: Pick = { m: 0, worst: Infinity, cut: false, work: 0, M, ck: new Float64Array(CAP), cp: new Int32Array(CAP), cw: new Int32Array(CAP), cd: new Int8Array(CAP) }
    const head = new Int32Array(2 ** Math.ceil(Math.log2(2 * D)) - 1), link = new Int32Array(D)
    let now = step(), next = step(), count = 1, far = 0
    kinds.forEach((k, i) => { now.R[i] = k.q })
    now.S[0] = -1
    for (let lv = 1; lv <= total && count; lv++) {
      pick.m = 0; pick.worst = Infinity
      for (let i = 0; i < count && !stop; i++) {
        if (work + pick.work > pause) { pause = work + pick.work + 1e5; if (yield) stop = true }
        expand(job, now, i, bestV - all, pick)
      }
      if (stop) break
      count = advance(job, now, next, pick, D, head, link, hist)
      const z = now; now = next; next = z
      for (let i = 0; i < count; i++) if (now.A[i] > partA) { partA = now.A[i]; part = now.H[i] }
      if (lv === total) for (let i = 0; i < count; i++) {
        const s = i * F, v = now.S[s + 1], b = now.S[s]
        const u = pre[b] + Math.min(now.S[s + 3] * (v ? bh[b] : bw[b]), now.S[s + 2] ? Infinity : now.S[s + 5] * (v ? bw[b] : bh[b]))
        if (u < bestV) { bestV = u; best = now.H[i] }
      }
      far = lv
    }
    work += pick.work
    agotado = !pick.cut && !stop
    if ((best >= 0 && o.first) || !pick.cut) break
    // El doble, o lo que alcance con el trabajo que queda.
    const per = ((work - w0) / D) * Math.min(4, total / Math.max(1, far)), fit = Math.floor((o.budget - work) / per)
    if (fit < D * 1.2) break
    D = fit < D * 4 ? fit : D * 2
  }

  // De la historia al árbol: tiras → renglones → columnas → piezas.
  const path: number[] = [], bins = full.map((b) => freshBin(b.W, b.H, b.own))
  for (let h = best >= 0 ? best : part; h > 0; h = hist.p[h]) path.push(h)
  type Tira = { d: number; rows: { d: number; cols: { d: number; items: { q: number; x: number; y: number }[] }[] }[] }
  let at = -1, v = false, strips: Tira[] = []
  const close = () => {
    if (at < 0) return
    const { W, H } = full[at], T = v ? H : W
    // `x` va a lo largo del primer corte: en tiras acostadas se cambian ancho y alto.
    const box = (x: number, y: number, dir: boolean, parts: Node[]) => (v ? join(x, y, dir, parts) : join(y, x, !dir, parts))
    bins[at].root = box(v ? W : H, T, true, strips.map((t) => box(t.d, T, false, t.rows.map((r) => box(t.d, r.d, true, r.cols.map((c) => box(c.d, r.d, false, c.items.map((p) => box(c.d, p.y, true, [v ? leaf(p.x, p.y, p.q) : leaf(p.y, p.x, p.q)])))))))))
  }
  for (const h of path.reverse()) {
    const d = hist.c[h] & 255, y = hist.c[h] >> 8, W = ways[y & 1], j = y >> 1, it = { q: ks[W[j]], x: W[j + 1] * U, y: W[j + 2] * U }
    if (d >= 4) { close(); at += (d >> 1) - 1; v = (d & 1) === 1; strips = [] }
    if (d >= 3) strips.push({ d: 0, rows: [] })
    const st = strips[strips.length - 1]
    if (d >= 2) st.rows.push({ d: 0, cols: [] })
    const r = st.rows[st.rows.length - 1]
    if (d >= 1) r.cols.push({ d: 0, items: [] })
    const c = r.cols[r.cols.length - 1]
    c.items.push(it); c.d = Math.max(c.d, it.x)
    r.d = Math.max(r.d, c.items.reduce((a, x) => a + x.y, 0)); st.d = Math.max(st.d, r.cols.reduce((a, x) => a + x.d, 0))
  }
  close()
  const used = countIn(bins, sizes.map(() => 0))
  return { full: best >= 0 || !total, bins, left: n.map((x, q) => x - used[q]), work, corto: stop, agotado }
}
