// Mover piezas a mano en un acomodo ya hecho: a otro lugar, girada o a otra hoja.
// Solo se acepta lo que se pueda cortar de lado a lado (`checkPlan`). Medidas en mm.
import type { BPiece, Sheet, SheetSpec } from './bases'
import { checkPlan, planSheets, type PlanOpts, type SheetPlan } from './sheetPlan'

/**
 * `de`: hoja donde está. `pieza`: su lugar en `placed`. `a`: hoja a donde va; el número que sigue de la última abre una nueva.
 * `x`, `y`: su esquina, medida desde la orilla de la hoja (con el refilado). `girar`: darle media vuelta respecto a como está.
 */
export type SheetMove = { de: number; pieza: number; a: number; x: number; y: number; girar: boolean }

type Rect = { x: number; y: number; w: number; h: number }
/** Menos de una décima de milímetro no cuenta (la misma tolerancia de `sheetPlan`). */
const E = 0.05
const start = (b: Rect, v: boolean) => (v ? b.x : b.y), size = (b: Rect, v: boolean) => (v ? b.w : b.h), end = (b: Rect, v: boolean) => start(b, v) + size(b, v)
const cut = (r: Rect, v: boolean, a: number, b: number): Rect => (v ? { ...r, x: a, w: b - a } : { ...r, y: a, h: b - a })
const areaOf = (l: Rect[]) => l.reduce((s, b) => s + b.w * b.h, 0)
const apart = (a: Rect, b: Rect, k: number) => end(a, true) + k <= b.x + E || end(b, true) + k <= a.x + E || end(a, false) + k <= b.y + E || end(b, false) + k <= a.y + E

/** Grupos que un corte de lado a lado sí puede separar (entre uno y otro cabe el disco). */
function groups<T extends Rect>(list: T[], v: boolean, k: number): T[][] {
  const out: T[][] = []
  let hi = -Infinity
  for (const b of [...list].sort((p, q) => start(p, v) - start(q, v))) {
    if (start(b, v) >= hi + k - E) out.push([b])
    else out[out.length - 1].push(b)
    hi = Math.max(hi, end(b, v))
  }
  return out
}
/** ¿Salen todas con cortes de lado a lado? */
function salen(list: Rect[], k: number): boolean {
  if (list.length < 2) return true
  for (const v of [true, false]) { const g = groups(list, v, k); if (g.length > 1) return g.every((x) => salen(x, k)) }
  return false
}

/** Los sobrantes de una hoja, dejando el pedazo más grande que se pueda sin estorbar los cortes. */
function sobras(list: Rect[], r: Rect, k: number, level = 0): Rect[] {
  if (r.w <= E || r.h <= E) return []
  if (!list.length) return [r]
  const out: Rect[] = []
  // Primero se quitan las orillas vacías, de la más grande a la más chica.
  for (;;) {
    let best: { free?: Rect; rest: Rect; s: number } | undefined
    for (const v of [true, false]) {
      const lo = Math.min(...list.map((b) => start(b, v))), hi = Math.max(...list.map((b) => end(b, v)))
      const sides: [boolean, Rect, Rect][] = [
        [end(r, v) - hi > E, cut(r, v, hi + k, end(r, v)), cut(r, v, start(r, v), hi)],
        [lo - start(r, v) > E, cut(r, v, start(r, v), lo - k), cut(r, v, lo, end(r, v))],
      ]
      for (const [has, free, rest] of sides) if (has) {
        const ok = size(free, v) > E, s = ok ? free.w * free.h : 0
        if (!best || s > best.s) best = { rest, s, ...(ok && { free }) }
      }
    }
    if (!best) break
    if (best.free) out.push(best.free)
    r = best.rest
  }
  if (list.length === 1) return out
  // Luego se parte entre piezas; al principio se prueban los dos sentidos y se queda el que deja el pedazo más grande.
  const tries: Rect[][] = []
  for (const v of [true, false]) {
    const g = groups(list, v, k)
    if (g.length < 2) continue
    const at = g.map((x) => Math.min(...x.map((b) => start(b, v))))
    tries.push(g.flatMap((x, i) => sobras(x, cut(r, v, at[i], i + 1 < g.length ? at[i + 1] - k : end(r, v)), k, level + 1)))
    if (level > 2) break
  }
  const big = (l: Rect[]) => Math.max(0, ...l.map((b) => b.w * b.h))
  return [...out, ...(tries.sort((p, q) => big(q) - big(p))[0] ?? [])]
}

/** El refilado de esta hoja: un retazo puede traer otro, y se nota en dónde empieza lo acomodado. */
const refileOf = (s: Sheet | undefined, sheet: SheetSpec) => { const at = s?.size ? [...s.placed, ...s.free].flatMap((b) => [b.x, b.y]) : []; return at.length ? Math.max(0, Math.min(...at)) : sheet.refile }
const areaUtil = (s: Sheet | undefined, sheet: SheetSpec, r: number): Rect => ({ x: r, y: r, w: (s?.size?.l ?? sheet.l) - 2 * r, h: (s?.size?.a ?? sheet.a) - 2 * r })
const inside = (b: Rect, r: Rect) => b.x >= r.x - E && b.y >= r.y - E && end(b, true) <= end(r, true) + E && end(b, false) <= end(r, false) + E
const same = (a: Sheet, b: Sheet) => { const key = (s: Sheet) => JSON.stringify([s.size ? [s.size.l, s.size.a] : 0, s.placed.map((p) => [p.i, p.x, p.y, p.w, p.h].map((n) => Math.round(n * 10)).join()).sort()]); return a === b || key(a) === key(b) }

/**
 * Mueve una pieza. Regresa el acomodo nuevo, ya con sus sobrantes, cortes y cuentas, o por qué no se puede.
 * El plan sale con `aMano` y `terminado`: ya no hay que mandarlo a mejorar, porque la mejora lo cambiaría.
 * Si la hoja de donde salió queda vacía, se quita. No cambia el plan que recibe.
 */
export function movePiece(p: SheetPlan, m: SheetMove, pieces: BPiece[], sheet: SheetSpec, o: PlanOpts = {}): { plan: SheetPlan } | { error: string } {
  const from = p.sheets[m.de], q = from?.placed[m.pieza], b = q && pieces[q.i], k = sheet.sierra
  if (!from || !q || !b) return { error: 'Esa pieza ya no está ahí.' }
  if (!Number.isInteger(m.a) || m.a < 0 || m.a > p.sheets.length || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return { error: 'Ese lugar no existe.' }
  const to: Sheet | undefined = p.sheets[m.a]
  // Las hojas fijas ya están cortadas o apartadas: ni sacarles ni meterles. Con dos iguales basta que quede una por cada fija.
  const fija = (s: Sheet | undefined) => !!s && !!o.fijas?.some((f) => same(f, s)) && p.sheets.filter((x) => same(x, s)).length <= o.fijas.filter((f) => same(f, s)).length
  if (fija(from)) return { error: 'Esa hoja está fija: sus piezas no se mueven.' }
  if (fija(to)) return { error: 'Esa hoja está fija: ya no se le meten piezas.' }

  const turn = o.turn?.[q.i] ?? (o.lock?.[q.i] || o.veta ? 'largo' : 'libre'), square = Math.abs(q.w - q.h) <= E
  const rot = m.girar && !square ? !q.rot : q.rot
  if (m.girar && !square && ((turn === 'largo' && rot) || (turn === 'cruz' && !rot))) return { error: `«${b.n}» no se puede girar: lleva la veta en ese sentido.` }

  const r = to?.size ? Math.max(0, o.stockRefile ?? sheet.refile) : sheet.refile, area = areaUtil(to, sheet, r)
  // Si queda más cerca de la orilla que lo que se come el disco, va pegada a la orilla.
  const stick = (n: number) => (n > r && n < r + k ? r : n)
  const moved = { ...q, x: stick(m.x), y: stick(m.y), rot, ...(rot !== q.rot && { w: q.h, h: q.w }) }
  if (!inside(moved, area)) return { error: `«${b.n}» se sale de la hoja.` }
  const others = to ? to.placed.filter((_, j) => m.a !== m.de || j !== m.pieza) : []
  const hit = others.find((x) => !apart(x, moved, k))
  if (hit) return { error: apart(hit, moved, 0) ? `Entre «${b.n}» y «${pieces[hit.i]?.n}» no cabe el disco (${k} mm).` : `«${b.n}» queda encima de «${pieces[hit.i]?.n}».` }
  if (!salen([...others, moved], k)) return { error: 'Ahí no sale con cortes de lado a lado.' }

  const build = (s: Sheet | undefined, placed: Sheet['placed'], rr: number): Sheet => {
    const L = s?.size?.l ?? sheet.l, A = s?.size?.a ?? sheet.a
    return { ...s, placed, usedPct: Math.round((areaOf(placed) / (L * A)) * 100), free: sobras(placed, areaUtil(s, sheet, rr), k) }
  }
  const sheets = [...p.sheets]
  if (m.a === m.de) sheets[m.a] = build(from, from.placed.map((x, j) => (j === m.pieza ? moved : x)), r)
  else {
    sheets[m.de] = build(from, from.placed.filter((_, j) => j !== m.pieza), from.size ? Math.max(0, o.stockRefile ?? sheet.refile) : sheet.refile)
    sheets[m.a] = build(to, [...others, moved], r)
  }
  const left = sheets.filter((s) => s.placed.length)

  const count = new Map<number, number>()
  for (const s of left) for (const x of s.placed) count.set(x.i, (count.get(x.i) ?? 0) + 1)
  const idx = [...new Set([...count.keys(), ...p.tooBig])]
  const errs = checkPlan({ sheets: left, tooBig: p.tooBig }, pieces, idx, sheet, o)
  if (errs.length) return { error: errs[0] }
  // Todas fijas y nada por acomodar: el motor solo saca los cortes del dibujo y hace las cuentas.
  const done = planSheets(pieces.map((x, i) => ({ ...x, q: count.get(i) ?? 0 })), [...count.keys()], sheet, { ...o, fijas: left })
  return { plan: { ...done, tooBig: p.tooBig, tried: p.tried, mode: p.mode, bound: p.bound, optimo: left.filter((s) => !s.size).length === p.bound, terminado: true, aMano: true } }
}

/**
 * Lugares donde cabe una pieza de `w` x `h` (como se vería puesta) y sí se puede cortar, pegada a la orilla o a sus vecinas.
 * Primero los más arropados. `hoja` = la que sigue de la última: una hoja nueva. `sin`: lugar en `placed` de la pieza que se
 * está moviendo, para que no se estorbe a sí misma.
 */
export function snapSpots(p: SheetPlan, hoja: number, w: number, h: number, sheet: SheetSpec, sin?: number): { x: number; y: number }[] {
  const s: Sheet | undefined = p.sheets[hoja]
  if (!(w > 0 && h > 0) || (!s && hoja !== p.sheets.length)) return []
  const k = sheet.sierra, r = areaUtil(s, sheet, refileOf(s, sheet)), list = s ? s.placed.filter((_, j) => j !== sin) : []
  const at = (v: boolean) => {
    const me = v ? w : h, all = [start(r, v), end(r, v) - me, ...list.flatMap((b) => [start(b, v), end(b, v) - me, end(b, v) + k, start(b, v) - k - me])]
    return [...new Set(all.map((n) => Math.round(n * 100) / 100))]
  }
  /** Milímetros de orilla que quedan pegados a la hoja o a otra pieza, por sentido. */
  const touch = (b: Rect, v: boolean) => {
    const len = (c: Rect) => Math.max(0, Math.min(end(b, !v), end(c, !v)) - Math.max(start(b, !v), start(c, !v)))
    let t = 0
    if (Math.abs(start(b, v) - start(r, v)) <= E) t += size(b, !v)
    if (Math.abs(end(b, v) - end(r, v)) <= E) t += size(b, !v)
    for (const c of list) if (Math.abs(start(b, v) - end(c, v) - k) <= E || Math.abs(start(c, v) - end(b, v) - k) <= E) t += len(c)
    return t
  }
  const ys = at(false), out: { x: number; y: number; s: number }[] = []
  for (const x of at(true)) for (const y of ys) {
    const b = { x, y, w, h }
    if (!inside(b, r) || list.some((c) => !apart(b, c, k))) continue
    const tx = touch(b, true), ty = touch(b, false)
    if (tx > E && ty > E && salen([...list, b], k)) out.push({ x, y, s: tx + ty })
  }
  return out.sort((a, b) => b.s - a.s || a.y - b.y || a.x - b.x).map(({ x, y }) => ({ x, y }))
}
