// Revisor aparte del de la app (no usa nada de `sheetPlan.ts`): cuentas, medidas, veta, orillas, disco y cortes de lado a lado.
import type { Caso } from './casos'
type P = { i: number; x: number; y: number; w: number; h: number; rot?: boolean }
export type Hojas = { sheets: { placed: P[]; size?: { l: number; a: number }; free: { x: number; y: number; w: number; h: number }[] }[]; tooBig: number[] }
const E = 0.06
export function revisa(c: Caso, lay: Hojas): string[] {
  const errs: string[] = [], n = new Map<number, number>(), k = c.sheet.sierra, quedan = (c.stock ?? []).map((s) => ({ ...s }))
  for (const [si, s] of lay.sheets.entries()) {
    const L = s.size?.l ?? c.sheet.l, A = s.size?.a ?? c.sheet.a, r = c.sheet.refile
    if (s.size) { const x = quedan.find((q) => q.q > 0 && ((q.l === L && q.a === A) || (!c.veta && q.l === A && q.a === L))); if (x) x.q--; else errs.push(`retazo inventado ${si}`) }
    for (const p of s.placed) {
      const q = c.pieces[p.i]; n.set(p.i, (n.get(p.i) ?? 0) + 1)
      const eq = (a: number, b: number) => Math.abs(a - b) < E, der = eq(p.w, q.l) && eq(p.h, q.a), gir = eq(p.w, q.a) && eq(p.h, q.l)
      if (!der && !(gir && !c.veta)) errs.push(`medida o veta ${si}:${p.i}`)
      if (p.x < r - E || p.y < r - E || p.x + p.w > L - r + E || p.y + p.h > A - r + E) errs.push(`fuera ${si}:${p.i}`)
    }
    const rec = (ps: P[]): boolean => {
      if (ps.length < 2) return true
      for (const v of [true, false]) {
        const o = [...ps].sort((a, b) => (v ? a.x - b.x : a.y - b.y)); let end = -Infinity
        for (let i = 0; i < o.length; i++) { const a = v ? o[i].x : o[i].y; if (i && a >= end + k - E) return rec(o.slice(0, i)) && rec(o.slice(i)); end = Math.max(end, a + (v ? o[i].w : o[i].h)) }
      }
      return false
    }
    if (!rec(s.placed)) errs.push(`encimadas o no sale de lado a lado ${si}`)
  }
  for (const i of c.idx) if (!lay.tooBig.includes(i) && (n.get(i) ?? 0) !== c.pieces[i].q) errs.push(`faltan ${i}`)
  for (const i of n.keys()) if (!c.idx.includes(i)) errs.push(`sobra ${i}`)
  for (const i of lay.tooBig) { const p = c.pieces[i], cabe = (L: number, A: number) => (p.l <= L && p.a <= A) || (!c.veta && p.a <= L && p.l <= A); if (cabe(c.sheet.l - 2 * c.sheet.refile, c.sheet.a - 2 * c.sheet.refile)) errs.push(`dice que no cabe y sí ${i}`) }
  return errs
}
