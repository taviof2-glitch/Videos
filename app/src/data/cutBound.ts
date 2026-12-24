// Cota fina: con cuántas hojas nuevas de plano no se puede. La usa `cutSearch.ts` (en segundo plano) para dejar de buscar
// menos hojas cuando ya no las hay. Todas las medidas ya traen sumado el grueso del disco, igual que ahí.
//
// La idea: a cada pieza se le pone un «precio» y se calcula lo más que puede valer una hoja llena. Si todas las piezas juntas
// valen más que n hojas llenas (y que los retazos llenos), con n no alcanza. Con CUALQUIER precio la cuenta es válida: los
// precios solo la hacen más o menos fina. Por qué nunca se pasa de la verdad:
//  · Hoja llena: se prueban todos los cortes de lado a lado, con y sin girar, y se permite repetir piezas de más. Todo acomodo
//    que de verdad se puede cortar está incluido, así que lo que sale vale igual o más que cualquier hoja real.
//  · Disco: n piezas en fila ocupan la suma + (n − 1) discos <= largo, o sea la suma de (pieza + disco) <= largo + disco.
//  · Malla: las medidas se redondean hacia ABAJO; si la suma cabía en la hoja, la suma redondeada cabe en la hoja redondeada.
//  · `engorda`: si junto a una pieza no hay combinación que llene lo que queda, ese hueco siempre se pierde y se le carga a ella.
// Es la relajación de Gilmore y Gomory (1965) con generación de columnas; la cota de cada vuelta es la de Farley (1990).

import type { Size } from './cutTree'

/** Hoja o retazo en la malla: `X` y `Y` son las medidas a las que se puede llegar juntando piezas; `V`, lo más que vale cada pedazo. */
type Bin = { q: number; dims: { p: number; at: number }[]; /** Piezas más angostas que un cuadro de la malla: ahí no medirían nada. */ thin: number[]; X: Int32Array; Y: Int32Array; px: Int32Array; py: Int32Array; V: Float64Array }

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
/** Lugar del 1 más alto. */
const top = (n: bigint) => { const s = n.toString(16); return s.length * 4 - 4 + 31 - Math.clz32(parseInt(s[0], 16)) }
/** Agrega hasta `q` piezas que pueden entrar con cualquiera de estas medidas a las sumas que ya hay (cada suma es un bit). */
const sums = (b: bigint, sides: number[], q: number) => { for (; q > 0; q--) { let z = b; for (const s of sides) z |= b << BigInt(s); if (z === b) break; b = z } return b }

/** Sube cada medida hasta donde ya no cambia qué cabe junto a ella en `D`. Con varias copias, tiene que valer para 1, 2… copias en fila. */
function engorda(kinds: Size[], d: number[][], s: number, D: number) {
  const g = d.reduce((a, e) => gcd(a, e[s]), D), G = D / g
  const sides = kinds.map((_, p) => d.filter((e) => e[0] === p))
  for (const p of kinds.map((_, i) => i).sort((a, b) => Math.max(0, ...sides[b].map((e) => e[s])) - Math.max(0, ...sides[a].map((e) => e[s])) || a - b)) {
    if (!sides[p].length) continue
    let rest = 1n
    const mask = (1n << BigInt(G + 1)) - 1n
    kinds.forEach((k, z) => { if (z !== p) rest = sums(rest, sides[z].map((e) => e[s] / g), k.n) & mask })
    for (const e of sides[p]) {
      const w = e[s] / g, other = sides[p].filter((f) => f !== e).map((f) => f[s] / g)
      let up = G
      for (let j = 1; j <= kinds[p].n && j * w <= G; j++) { const r = G - j * w; up = Math.min(up, Math.floor((G - top(sums(rest, other, other.length ? kinds[p].n - j : 0) & ((1n << BigInt(r + 1)) - 1n))) / j)) }
      e[s] = up * g
    }
  }
}

/** Pone la hoja en una malla de `g` o más fina si sale exacta; entre las parecidas, la que menos pierde al redondear. */
function grid(kinds: Size[], W: number, H: number, q: number, g: number): Bin {
  const d: number[][] = []
  kinds.forEach((k, p) => { if (k.keep && k.w <= W && k.h <= H) d.push([p, k.w, k.h]); if (k.turn && k.h <= W && k.w <= H) d.push([p, k.h, k.w]) })
  if (kinds.length * kinds.reduce((a, k) => a + k.n, 0) <= 8000) { engorda(kinds, d, 1, W); engorda(kinds, d, 2, H) }
  const axis = (s: number, D: number) => {
    const exact = D / d.reduce((a, e) => gcd(a, e[s]), D), n0 = Math.max(1, Math.round(D / g))
    let n = Math.min(exact, n0), bv = -1
    if (exact > n0) for (let t = Math.ceil(n0 * 0.6); t <= n0; t++) { let v = 0; for (const e of d) v += (kinds[e[0]].n * e[3 - s] * Math.floor((e[s] * t) / D)) / t; if (v > bv) { bv = v; n = t } }
    const m = d.map((e) => Math.floor((e[s] * n) / D))
    let on = 1n
    kinds.forEach((k, p) => { on = sums(on, m.filter((_, i) => d[i][0] === p), k.n) & ((1n << BigInt(n + 1)) - 1n) })
    const bits = on.toString(2), pts: number[] = [], pred = new Int32Array(n + 1)
    for (let x = 0; x <= n; x++) { if (x === n || bits[bits.length - 1 - x] === '1') pts.push(x); pred[x] = pts.length - 1 }
    return { m, pts: Int32Array.from(pts), pred }
  }
  const x = axis(1, W), y = axis(2, H), NY = y.pts.length
  return { q, thin: d.flatMap(([p], i) => (x.m[i] && y.m[i] ? [] : [p])), dims: d.map(([p], i) => ({ p, at: x.pred[x.m[i]] * NY + y.pred[y.m[i]] })), X: x.pts, Y: y.pts, px: x.pred, py: y.pred, V: new Float64Array(x.pts.length * NY) }
}

/** Lo más que puede valer cada pedazo con estos precios: una pieza, o partido en dos de lado a lado. */
function* fill({ dims, X, Y, px, py, V }: Bin, price: Float64Array): Generator<void, void, boolean> {
  const NX = X.length, NY = Y.length
  V.fill(0)
  for (const { p, at } of dims) if (price[p] > V[at]) V[at] = price[p]
  for (let i = 1; i < NX; i++) {
    if ((i & 15) === 0) yield
    const o = i * NY, x = X[i]
    for (let j = 1; j < NY; j++) { const v = V[o - NY + j]; if (v > V[o + j]) V[o + j] = v }
    for (let c = 1; 2 * X[c] <= x; c++) { const a = c * NY, b = px[x - X[c]] * NY; for (let j = 1; j < NY; j++) { const v = V[a + j] + V[b + j]; if (v > V[o + j]) V[o + j] = v } }
    for (let j = 1; j < NY; j++) {
      const y = Y[j]
      let m = Math.max(V[o + j], V[o + j - 1])
      for (let c = 1; 2 * Y[c] <= y; c++) { const v = V[o + c] + V[o + py[y - Y[c]]]; if (v > m) m = v }
      V[o + j] = m
    }
  }
}
/** Qué piezas lleva ese pedazo tan valioso. */
function trace(b: Bin, i: number, j: number, price: Float64Array, col: Float64Array) {
  const { X, Y, px, py, V } = b, NY = Y.length
  for (;;) {
    const at = i * NY + j, v = V[at]
    if (!i || !j || v <= 0) return
    if (V[at - NY] === v) { i--; continue }
    if (V[at - 1] === v) { j--; continue }
    const one = b.dims.find((d) => d.at === at && price[d.p] === v)
    if (one) { col[one.p]++; return }
    let c = 1
    while (2 * X[c] <= X[i] && V[c * NY + j] + V[px[X[i] - X[c]] * NY + j] !== v) c++
    if (2 * X[c] <= X[i]) { trace(b, c, j, price, col); i = px[X[i] - X[c]]; continue }
    c = 1
    while (2 * Y[c] < Y[j] && V[i * NY + c] + V[i * NY + py[Y[j] - Y[c]]] !== v) c++
    trace(b, i, c, price, col); j = py[Y[j] - Y[c]]
  }
}

/** Tope de trabajo por malla (sumas): no depende del reloj, así sale lo mismo en cualquier teléfono. */
export const MALLAS = [{ g: 300, tope: 3e7 }, { g: 120, tope: 4e7 }]
/** Cuánto trabajo seguido hace el simplex antes de una pausa (unos pocos ms), y lo que se le mueve a cada renglón. */
const PAUSA = 1e6, PIZCA = 1e-6
const up = (n: number) => Math.max(0, Math.ceil(n - 1e-6))
/**
 * Sube la cota `have` hasta donde se pueda probar; se detiene al llegar a `goal` (las hojas del acomodo que ya hay).
 * `stock`: los retazos. `seen`: cuántas piezas de cada medida lleva cada hoja nueva de ese acomodo (solo para arrancar mejor).
 */
export function* fineBound(kinds: Size[], W: number, H: number, stock: { w: number; h: number; n: number }[], have: number, goal: number, seen: number[][] = [], mallas = MALLAS): Generator<void, number, boolean> {
  const K = kinds.length, m = K + stock.length
  // La que no cabe en la hoja solo va en retazo: sin precio, no estorba.
  const inSheet = kinds.map((k) => (k.keep && k.w <= W && k.h <= H) || (k.turn && k.h <= W && k.w <= H))
  if (have >= goal || !K) return have
  let best = Float64Array.from(kinds, (k, i) => (inSheet[i] ? (k.w * k.h) / (W * H) : 0))
  for (const { g, tope } of mallas) {
    const bins = [grid(kinds, W, H, 1, g), ...stock.map((s) => grid(kinds, s.w, s.h, s.n, g))]
    // Las que no miden nada en esta malla tampoco llevan precio: es como no contarlas.
    const priced = inSheet.map((ok, i) => ok && !bins.some((b) => b.thin.includes(i)))
    const cost = bins.reduce((a, b) => a + (b.X.length ** 2 * b.Y.length + b.Y.length ** 2 * b.X.length) / 4, 0)
    // Simplex: renglón por medida (hay que cubrirla) y por retazo (los que hay). Las columnas son hojas llenas.
    const B = new Float64Array(m * m), cB = new Float64Array(m), xB = new Float64Array(m), y = new Float64Array(m), u = new Float64Array(m)
    // Con muchas medidas de una sola pieza todos los renglones empatan y el simplex daba vueltas en el mismo lugar sin acabar.
    // Una pizca distinta en cada renglón quita los empates. Solo cambia qué precios salen, y la cuenta vale con cualquiera.
    const need = Float64Array.from({ length: m }, (_, i) => (i < K ? kinds[i].n : stock[i - K].n))
    for (let i = 0; i < m; i++) { B[i * m + i] = 1; cB[i] = i < K && priced[i] ? 1 : 0; xB[i] = need[i] + PIZCA * (1 + ((i * 0.6180339887) % 1)) }
    const cols: { a: Float64Array; c: number }[] = Array.from({ length: m }, (_, i) => { const a = new Float64Array(m); a[i] = i < K ? -1 : 1; return { a, c: 0 } })
    for (const s of seen) { const a = new Float64Array(m); a.set(s); cols.push({ a, c: 1 }) }
    const reduced = (c: { a: Float64Array; c: number }) => { let r = c.c; for (let j = 0; j < m; j++) r -= y[j] * c.a[j]; return r }
    let low = 0, work = 0, stop = false
    /** Precios con las hojas que ya se conocen. Se detiene seguido y cada vuelta cuenta para el tope: `false` = no acabó. */
    function* solve(): Generator<void, boolean, boolean> {
      for (let since = 0; work < tope;) {
        y.fill(0)
        for (let i = 0; i < m; i++) if (cB[i]) for (let j = 0; j < m; j++) y[j] += cB[i] * B[i * m + j]
        let e = -1, er = -1e-9, r = -1, th = Infinity
        cols.forEach((c, i) => { const d = reduced(c); if (d < er) { er = d; e = i } })
        if (e < 0) return true
        const { a, c } = cols[e]
        for (let i = 0; i < m; i++) { let s = 0; for (let j = 0; j < m; j++) s += B[i * m + j] * a[j]; u[i] = s; if (s > 1e-9 && (xB[i] / s < th - 1e-12 || (xB[i] / s < th + 1e-12 && s > u[r]))) { th = xB[i] / s; r = i } }
        if (r < 0) return true
        const p = u[r]
        for (let j = 0; j < m; j++) B[r * m + j] /= p
        xB[r] /= p; cB[r] = c
        for (let i = 0; i < m; i++) if (i !== r && u[i]) { for (let j = 0; j < m; j++) B[i * m + j] -= u[i] * B[r * m + j]; xB[i] = Math.max(0, xB[i] - u[i] * xB[r]) }
        const did = m * (cols.length + 3 * m)
        work += did; since += did
        if (since > PAUSA) { since = 0; if ((stop = yield)) return false }
      }
      return false
    }
    const price = new Float64Array(K)
    // Precios: primero por área (o los de la malla anterior); luego los del simplex, mezclados con los mejores para no andar brincando.
    for (let mix = 1; work < tope;) {
      if (mix < 1) {
        const listo = yield* solve()
        if (stop) return have
        if (!listo) break
        let lp = 0
        for (let i = 0; i < m; i++) lp += y[i] * need[i]
        if (up(lp) <= have) break
      }
      let added = false
      for (const f of mix === 1 ? [1] : [mix, 0]) {
        for (let i = 0; i < K; i++) price[i] = priced[i] ? Math.max(0, f * best[i] + (1 - f) * y[i]) : 0
        let z = 0, full = 0
        for (let i = 0; i < K; i++) z += price[i] * kinds[i].n
        for (const [n, b] of bins.entries()) {
          for (const g = fill(b, price); !g.next().done;) if (yield) return have
          const v = b.V[b.V.length - 1], a = new Float64Array(m)
          if (n) z -= v * b.q; else full = v
          trace(b, b.X.length - 1, b.Y.length - 1, price, a)
          if (n) a[K + n - 1] = 1
          const c = { a, c: n ? 0 : 1 }
          if (mix === 1 || reduced(c) < -1e-7) { cols.push(c); added = true }
        }
        work += cost
        if (full > 0 && z / full > low) { low = z / full; best = price.map((p) => p / full); have = Math.max(have, up(low)); if (have >= goal) return have }
        if (added) break
      }
      if (!added) break
      mix = 0.6
    }
  }
  return have
}
