import { describe, expect, it } from 'vitest'
import { fineBound } from './cutBound'
import { optimize } from './cutOptimizer'
import { drain, lowerBound } from './cutSearch'
import type { Size } from './cutTree'

/** La verdad, a la fuerza: de cada grupo de piezas, todas las cajas en que se puede cortar de lado a lado. Solo para poquitas piezas. */
function verdad(kinds: Size[], W: number, H: number, stock: { w: number; h: number; n: number }[]): number {
  const one = kinds.flatMap((k) => Array.from({ length: k.n }, () => k)), full = (1 << one.length) - 1
  const boxes: [number, number][][] = [[]]
  for (let s = 1; s <= full; s++) {
    let l: [number, number][] = []
    if (!(s & (s - 1))) { const k = one[31 - Math.clz32(s)]; if (k.keep) l.push([k.w, k.h]); if (k.turn) l.push([k.h, k.w]) }
    for (let a = (s - 1) & s; a; a = (a - 1) & s) if (a > (s ^ a)) for (const [w, h] of boxes[a]) for (const [x, y] of boxes[s ^ a]) l.push([w + x, Math.max(h, y)], [Math.max(w, x), h + y])
    l = l.sort((a, b) => a[0] - b[0] || a[1] - b[1]).reduce<[number, number][]>((r, b) => { if (!r.length || b[1] < r[r.length - 1][1]) r.push(b); return r }, [])
    boxes.push(l)
  }
  const cabe = (s: number, w: number, h: number) => !s || boxes[s].some((b) => b[0] <= w && b[1] <= h)
  const min = [0]
  for (let s = 1; s <= full; s++) { let m = Infinity; for (let a = s; a; a = (a - 1) & s) if (min[s ^ a] + 1 < m && cabe(a, W, H)) m = min[s ^ a] + 1; min.push(m) }
  let now = min
  for (const o of stock) for (let q = o.n; q; q--) { const b = now; now = b.map((v, s) => { let m = v; for (let a = s; a; a = (a - 1) & s) if (b[s ^ a] < m && cabe(a, o.w, o.h)) m = b[s ^ a]; return m }) }
  return now[full]
}

describe('cota fina de hojas', () => {
  it('nunca pasa de la verdad, con y sin giro, copias, retazos y mallas gruesas', () => {
    let seed = Number(process.env.SEMILLA) || 7, justas = 0, mejores = 0, n = 0
    const r = (a: number, b: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return a + Math.floor((seed / 4294967296) * (b - a + 1)) }
    for (let t = 0; t < (Number(process.env.CASOS) || 200); t++) {
      const W = r(20, 60), H = r(15, 45), kinds: Size[] = []
      for (let left = r(2, 7); left > 0;) {
        const q = Math.min(left, r(1, 3)), m = r(0, 5)
        // Muchas a la medida justa de 1/2 y 1/3 de la hoja: ahí es donde una cota mal hecha se pasaría.
        const w = m === 0 ? Math.floor(W / r(1, 3)) : r(4, W), h = m === 1 ? Math.floor(H / r(1, 3)) : r(4, H)
        kinds.push({ w, h, keep: m !== 5 || w > H || h > W, turn: m > 2, n: q }); left -= q
      }
      const stock = Array.from({ length: Math.max(0, r(-2, 2)) }, () => ({ w: r(8, W + 6), h: r(8, H + 6), n: r(1, 2) }))
      const real = verdad(kinds, W, H, stock)
      if (!Number.isFinite(real)) continue
      const area = lowerBound(kinds.map((k) => ({ ...k, q: k.n })), W, H, stock.reduce((a, s) => a + s.w * s.h * s.n, 0))
      expect(area).toBeLessThanOrEqual(real)
      for (const g of [1, r(2, 9)]) {
        const b = drain(fineBound(kinds, W, H, stock, 0, Infinity, [], [{ g, tope: 3e7 }])).value
        expect(b, JSON.stringify({ W, H, kinds, stock, g })).toBeLessThanOrEqual(real)
        if (g === 1) { n++; if (Math.max(b, area) === real) justas++; if (b > area) mejores++ }
      }
    }
    if (process.env.CASOS) console.log({ n, justas, mejores })
    expect(justas / n).toBeGreaterThan(0.7)
    expect(mejores).toBeGreaterThan(10)
  }, 30000)
  it('las copias en fila no se engordan de más: dos de 4 caben en 10', () => {
    expect(drain(fineBound([{ w: 4, h: 10, keep: true, turn: false, n: 2 }], 10, 10, [], 0, Infinity, [], [{ g: 1, tope: 1e6 }])).value).toBe(1)
  })
  // Listas que atoraban el simplex: daba vueltas en el mismo lugar hasta su límite, de 10 a 17 s sin una pausa.
  const muchas = (n: number, semilla: number) => {
    let t0 = semilla * 7919 + n
    const r = () => { t0 = (t0 + 0x6d2b79f5) >>> 0; let t = Math.imul(t0 ^ (t0 >>> 15), t0 | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
    const z = (a: number, b: number) => a + Math.floor(r() * (b - a + 1))
    const p = Array.from({ length: n }, (_, i) => ({ n: `P${i}`, l: z(200, 900), a: z(60, 600), q: 1, e: '----' }))
    const rapido = optimize(p, p.map((_, i) => i), { l: 2440, a: 1220, sierra: 2, refile: 0 }, true, false, { exacto: true })
    const kinds: Size[] = p.map((x) => ({ w: x.l * 10 + 20, h: x.a * 10 + 20, keep: true, turn: false, n: 1 }))
    const seen = rapido.sheets.map((h) => { const c = kinds.map(() => 0); for (const x of h.placed) c[x.i]++; return c })
    return (tope?: number) => fineBound(kinds, 24420, 12220, [], lowerBound(kinds.map((k) => ({ ...k, q: 1 })), 24420, 12220), rapido.sheets.length, seen, [{ g: 300, tope: tope ?? 3e7 }, { g: 120, tope: 1e6 }])
  }
  it.each([[200, 51], [280, 4]])('con %i medidas distintas no se queda dando vueltas, ni sin tope', (n, semilla) => {
    // Con las vueltas de más pasaba de 20,000 pausas.
    const g = muchas(n, semilla)(2e10)
    let pausas = 0
    while (pausas < 5000 && !g.next(false).done) pausas++
    expect(pausas).toBeLessThan(5000)
  }, 30000)
  it('con muchas medidas cuenta todo su trabajo y se detiene en cuanto se le pide', () => {
    const lista = muchas(280, 4), g = lista()
    let pausas = 0
    while (!g.next(false).done) pausas++
    expect(pausas).toBeGreaterThan(10)
    expect(pausas).toBeLessThan(300)
    for (let i = 0; i <= pausas; i++) {
      const h = lista()
      for (let j = 0; j < i; j++) h.next(false)
      if (i) expect(h.next(true).done, `pausa ${i}`).toBe(true)
    }
  }, 30000)
})
