// Quitar y volver a poner («ruin and recreate»): vacía unos pedazos al azar, vuelve a meter esas piezas donde menos echen a
// perder y se queda con el cambio si no empeora. Idea general: Gardeyn y Wauters, arXiv 2508.19306.
// La «suerte» sale de una semilla fija y el tope es por vueltas: el mismo despiece da lo mismo en cualquier teléfono.
import { INNER, LEFT, type Bin, type Node, type Size } from './cutTree'

/** Pedazo que se deshace junto con el de arriba. */
const GONE = -3
/** Lo que vale un sobrante: uno grande vale más que varios chicos que sumen lo mismo. */
const value = (w: number, h: number) => { const a = (w * h) / 1e8; return a * Math.sqrt(a) }

export type RuinOpts = {
  /** Vueltas. */ budget: number
  /** Suelta: se salta más seguido la mejor opción y casi siempre rehace de a dos hojas. Sirve en hojas muy llenas. */ loose?: boolean
}

/** `cap`: vueltas máximas entre todas las llamadas. `rootV`: sentido del primer corte, si se pidió. */
export function makeRuin(kinds: Size[], maxBins: number, rootV: boolean | null, cap: number, seed: number) {
  const K = kinds.length, total = kinds.reduce((a, x) => a + x.n, 0)
  const me = { seed: seed >>> 0, rounds: 0, cap, stop: false, solve }
  const rnd = () => { const s = me.seed = (me.seed + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

  // ── El árbol en arreglos ──
  // Cada pedazo es un número. Lo que cambia en una vuelta se apunta en `log`: si no conviene, se regresa como estaba.
  const cp = 7 * total + 200 + 2 * maxBins
  const ints = () => new Int32Array(cp)
  const nw = ints(), nh = ints(), nt = ints(), nv = new Uint8Array(cp), np = ints(), nc = ints(), nx = ints(), nb = ints()
  const val = new Float64Array(cp), stamp = ints(), log = new Int32Array(cp * 9), spots = ints(), born = ints(), dead = ints(), pool = ints(), list = ints()
  let nLog = 0, nSp = 0, nBorn = 0, nDead = 0, nPool = 0, turn = 0
  const kw = Int32Array.from(kinds, (x) => x.w), kh = Int32Array.from(kinds, (x) => x.h), kk = Uint8Array.from(kinds, (x) => (x.keep ? 1 : 0)), kt = Uint8Array.from(kinds, (x) => (x.turn ? 1 : 0)), ka = Float64Array.from(kinds, (x) => x.w * x.h)
  const count = new Int32Array(K), live = new Int32Array(K), left = new Int32Array(K), out = new Int32Array(K), out0 = new Int32Array(K)
  /** `lost`: área de lo que no ha cabido. `sum`: lo que valen los sobrantes. */
  let nLive = 0, lost = 0, sum = 0
  const touch = (n: number) => {
    if (stamp[n] === turn) return
    stamp[n] = turn
    log[nLog++] = n; log[nLog++] = nw[n]; log[nLog++] = nh[n]; log[nLog++] = nt[n]; log[nLog++] = nv[n]; log[nLog++] = np[n]; log[nLog++] = nc[n]; log[nLog++] = nx[n]; log[nLog++] = nb[n]
  }
  const undo = () => {
    for (let i = 0; i < nLog; i += 9) { const n = log[i]; nw[n] = log[i + 1]; nh[n] = log[i + 2]; nt[n] = log[i + 3]; nv[n] = log[i + 4]; np[n] = log[i + 5]; nc[n] = log[i + 6]; nx[n] = log[i + 7]; nb[n] = log[i + 8]; if (nt[n] === LEFT) val[n] = value(nw[n], nh[n]) }
    while (nBorn) pool[nPool++] = born[--nBorn]
    nLog = nDead = 0
  }
  const keepIt = () => { while (nDead) pool[nPool++] = dead[--nDead]; nLog = nBorn = 0 }
  /** Pedazo nuevo dentro de `p`, junto a su hermano `a` (-1: es el primero). */
  const make = (w: number, h: number, t: number, p: number, a: number) => {
    const n = pool[--nPool]
    stamp[n] = turn; born[nBorn++] = n
    nw[n] = w; nh[n] = h; nt[n] = t; np[n] = p; nc[n] = -1; nb[n] = a; nx[n] = -1
    if (t === LEFT) val[n] = value(w, h)
    if (a >= 0) { touch(a); const z = nx[a]; nx[n] = z; nx[a] = n; if (z >= 0) { touch(z); nb[z] = n } } else if (p >= 0) nc[p] = n
    return n
  }

  // ── Quitar ──
  const empty = (n: number) => {
    if (nt[n] >= 0) { out[nt[n]]++; lost += ka[nt[n]] } else if (nt[n] === INNER) for (let c = nc[n]; c >= 0; c = nx[c]) { empty(c); dead[nDead++] = c }
  }
  const takeOut = (n: number) => {
    // Si junto solo hay sobrantes, sube: todo ese pedazo queda libre.
    for (;;) { empty(n); const p = np[n]; if (p < 0) break; let c = nc[p]; while (c >= 0 && (c === n || nt[c] === LEFT)) c = nx[c]; if (c >= 0) break; touch(n); nt[n] = GONE; n = p }
    touch(n); nt[n] = LEFT; nc[n] = -1
    const p = np[n]
    // El hueco se junta con los otros sobrantes del mismo pedazo.
    if (p >= 0) for (let c = nc[p]; c >= 0;) {
      const z = nx[c], a = nb[c]
      if (c !== n && nt[c] === LEFT) {
        if (nv[p]) nw[n] += nw[c]; else nh[n] += nh[c]
        if (a >= 0) { touch(a); nx[a] = z } else { touch(p); nc[p] = z }
        if (z >= 0) { touch(z); nb[z] = a }
        dead[nDead++] = c
      }
      c = z
    }
    val[n] = value(nw[n], nh[n])
  }

  // ── Volver a poner ──
  // Lo más chico que se puede pedir de ancho y de alto: en un hueco menor no cabe nada.
  let minW = 1e9, minH = 1e9
  for (const x of kinds) { if (x.keep) { minW = Math.min(minW, x.w); minH = Math.min(minH, x.h) } if (x.turn) { minW = Math.min(minW, x.h); minH = Math.min(minH, x.w) } }
  /** Cuenta (`d` = 1) o descuenta (-1) el hueco en las medidas pendientes que caben ahí. */
  const tally = (n: number, d: number) => { const w = nw[n], h = nh[n]; if (w < minW || h < minH) return; for (let i = 0; i < nLive; i++) { const q = live[i], a = kw[q], b = kh[q]; if (kk[q] && a <= w && b <= h) count[q] += d; if (kt[q] && b <= w && a <= h) count[q] += d } }
  const addSpot = (n: number) => { spots[nSp++] = n; tally(n, 1) }
  const walk = (n: number) => { if (nt[n] === LEFT) spots[nSp++] = n; else for (let c = nc[n]; c >= 0; c = nx[c]) walk(c) }
  /** Pone lo pendiente. Se rinde en cuanto lo que ya no cupo pasa de `most`. */
  const recreate = (roots: number[], skip: number, most: number): boolean => {
    let gone = 0
    nLive = nSp = 0
    for (let q = 0; q < K; q++) if (out[q]) { live[nLive++] = q; count[q] = 0; left[q] = out[q] }
    for (const n of roots) walk(n)
    for (let i = 0; i < nSp; i++) tally(spots[i], 1)
    while (nLive) {
      // La medida con menos lugares donde cabe va primero (empate: al azar).
      let q = -1, at = 0, bc = 1e9, ties = 0
      for (let i = nLive - 1; i >= 0; i--) {
        const z = live[i], c = count[z]
        if (!c) { gone += left[z] * ka[z]; live[i] = live[--nLive]; if (at === nLive) at = i; if (gone > most) return false; continue }
        if (c < bc) { bc = c; q = z; at = i; ties = 1 } else if (c === bc && rnd() * ++ties < 1) { q = z; at = i }
      }
      if (q < 0) break
      let best = Infinity, bs = -1, bw = 0, bh = 0, bv = false
      const a = kw[q], b = kh[q], keep = kk[q], flip = kt[q]
      for (let si = 0; si < nSp; si++) {
        const n = spots[si], W = nw[n], H = nh[n], v0 = val[n]
        if (W < minW || H < minH) continue
        for (let tn = keep ? 0 : 1; tn <= flip; tn++) {
          const w = tn ? b : a, h = tn ? a : b
          if (w > W || h > H) continue
          const rw = W - w, rh = H - h, one = rootV !== null && np[n] < 0 && rw > 0 && rh > 0
          if (!one || !rootV) { const c = v0 - (value(W, rh) + value(rw, h)); if (c < best && rnd() >= skip) { best = c; bs = si; bw = w; bh = h; bv = false } }
          if (!one || rootV) { const c = v0 - (value(rw, H) + value(w, rh)); if (c < best && rnd() >= skip) { best = c; bs = si; bw = w; bh = h; bv = true } }
        }
      }
      if (--left[q] <= 0) live[at] = live[--nLive]
      if (bs < 0) { gone += ka[q]; if (gone > most) return false; continue }
      const n = spots[bs]
      spots[bs] = spots[--nSp]
      tally(n, -1)
      insert(n, q, bw, bh, bv)
      out[q]--; lost -= ka[q]
    }
    sum = 0
    for (let i = 0; i < nSp; i++) sum += val[spots[i]]
    return true
  }
  /** Parte el hueco `n` para poner la pieza: `v` = primero el corte vertical. */
  const insert = (n: number, q: number, w: number, h: number, v: boolean) => {
    const W = nw[n], H = nh[n], rw = W - w, rh = H - h, p = np[n]
    touch(n)
    if (!rw && !rh) { nt[n] = q; return }
    if (!rw) v = false
    if (!rh) v = true
    // `main`: donde va la pieza (puede llevar otro corte); `rest`: lo que sobra del primer corte.
    let main = n
    if (p < 0 || !!nv[p] !== v) { nt[n] = INNER; nv[n] = v ? 1 : 0; main = make(w, h, LEFT, n, -1) }
    if (v) { nw[main] = w; nh[main] = H } else { nw[main] = W; nh[main] = h }
    const rest = v ? make(rw, H, LEFT, np[main], main) : make(W, rh, LEFT, np[main], main)
    if (v ? !rh : !rw) nt[main] = q
    else { nt[main] = INNER; nv[main] = v ? 0 : 1; const it = make(w, h, q, main, -1); addSpot(v ? make(w, rh, LEFT, main, it) : make(rw, h, LEFT, main, it)) }
    addSpot(rest)
  }

  const load = (x: Node, p: number, a: number): number => {
    const n = make(x.w, x.h, x.t, p, a)
    nv[n] = x.v ? 1 : 0
    if (x.t >= 0) { out[x.t]--; lost -= ka[x.t] }
    let z = -1
    for (const c of x.ch) z = load(c, n, z)
    return n
  }
  const toNode = (n: number): Node => { const c: Node = { w: nw[n], h: nh[n], t: nt[n], v: !!nv[n], ch: [] }; if (nt[n] === INNER) for (let x = nc[n]; x >= 0; x = nx[x]) c.ch.push(toNode(x)); return c }

  /**
   * Busca meter `n` piezas de cada medida (contando las que ya estén puestas) en estas hojas.
   * Regresa el acomodo completo, o nada si no salió en `budget` vueltas.
   */
  function* solve(bins: Bin[], n: number[], { budget, loose }: RuinOpts): Generator<void, Bin[] | null, boolean> {
    nPool = nLog = nSp = nBorn = nDead = 0; lost = 0; turn++
    for (let i = cp - 1; i >= 0; i--) pool[nPool++] = i
    for (let q = 0; q < K; q++) { out[q] = n[q]; lost += n[q] * ka[q] }
    const roots = bins.map((b) => load(b.root, -1, -1)), skip = loose ? (total <= 40 ? 0.3 : 0.15) : 0.05
    recreate(roots, skip, Infinity); keepIt()
    const done = () => bins.map((b, i): Bin => ({ ...b, root: toNode(roots[i]) }))
    if (!lost) return done()
    const LH = loose ? 50 : Math.max(40, Math.min(total <= 100 ? 200 : 100, Math.round(budget / 8)))
    const hA = new Float64Array(LH).fill(lost), hV = new Float64Array(LH).fill(sum)
    const mu = Math.max(2, Math.min(total <= 300 ? 6 : 4, Math.round(total / 5)))
    const le = (a: number, av: number, b: number, bv: number) => a < b || (a === b && av >= bv - 1e-9)
    for (let it = 0; it < budget; it++) {
      if ((me.rounds & 7) === 0 && (yield)) me.stop = true
      if (me.rounds >= me.cap || me.stop) break
      me.rounds++; turn++
      const v = it % LH, lost0 = lost, sum0 = sum
      out0.set(out)
      const pair = loose && rnd() < 0.5 ? [Math.floor(rnd() * roots.length), Math.floor(rnd() * roots.length)] : null
      for (let i = 1 + Math.floor(rnd() * (2 * mu - 1)); i > 0; i--) {
        const root = roots[pair ? pair[i & 1] : Math.floor(rnd() * roots.length)]
        if (nt[root] === LEFT) continue
        // Los pedazos de esa hoja, de arriba abajo, sin los sobrantes.
        let m = 0
        for (let x = root; ;) {
          if (nt[x] !== LEFT) list[m++] = x
          if (nt[x] === INNER) { x = nc[x]; continue }
          while (x !== root && nx[x] < 0) x = np[x]
          if (x === root) break
          x = nx[x]
        }
        takeOut(list[Math.floor(rnd() * m)])
      }
      const ok = recreate(roots, skip, loose ? Math.max(hA[v], lost0) : Infinity)
      if (ok && !lost) return done()
      if (ok && (le(lost, sum, hA[v], hV[v]) || le(lost, sum, lost0, sum0))) keepIt()
      else { undo(); out.set(out0); lost = lost0; sum = sum0 }
      if (le(lost, sum, hA[v], hV[v])) { hA[v] = lost; hV[v] = sum }
    }
    return null
  }
  return me
}
