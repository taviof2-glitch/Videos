// Motor de acomodo único: aquí se decide qué hojas se dibujan, se cortan y se imprimen en toda la app.
// `planSheets` contesta al instante; `improvePlan` busca uno mejor en segundo plano; `mejorPlan` escoge cuál se usa.
// No lo importes desde app/api/: usa cosas del navegador. Medidas en mm.
import type { BPiece, Layout, Sheet, SheetSpec } from './bases'
import { candidateSteps, sheetBound, type Candidate, type SearchJob } from './cutSearch'
import { optimize, type Cut, type OptLayout, type OptOpts, type Turn } from './cutOptimizer'

export type PlanMode = 'auto' | 'largo' | 'ancho' | 'mixto'
export type PlanOpts = {
  /** Sentido de los cortes; en «auto» se prueban los tres y se queda el mejor. */ mode?: PlanMode
  goal?: 'hojas' | 'cortes'
  /** El material tiene veta: las piezas no se giran. */ veta?: boolean
  lock?: boolean[]
  /** Por pieza; manda sobre la veta y sobre `lock`. */ turn?: (Turn | undefined)[]
  /** Todos los retazos que hay. Los que ya estén en `fijas` se descuentan aquí solos. */ stock?: OptOpts['stock']
  stockRefile?: number
  /** Hojas que no se mueven (ya cortadas o acomodadas a mano): salen primero y sus piezas ya no se vuelven a acomodar. */ fijas?: Sheet[]
  /** Desempate propio (la obra: retazo aprovechado y luego cambios de guía). Menor es mejor, después de «no cupo» y hojas nuevas. */
  puntaje?: (l: OptLayout) => number[]
}
/**
 * `bound`: con menos hojas nuevas que esas no se puede. `optimo`: ya llegó a ese número. `ajustes`: veces que se mueve la
 * guía. `refilados`: cortes de refilado. `terminado`: ya no hay nada mejor que buscar. Los retazos no cuentan como hojas nuevas.
 */
export type SheetPlan = OptLayout & { mode: Exclude<PlanMode, 'auto'>; bound: number; optimo: boolean; ajustes: number; refilados: number; motor: 2; terminado: boolean; aMano?: boolean }

/** Piezas a décimas de milímetro (lo que se marca en el taller): las pulgadas sin redondear no estorban al comparar. */
const tenths = (pieces: BPiece[]): BPiece[] => { const t = (n: number) => Math.round(n * 10) / 10; return pieces.every((p) => p.l === t(p.l) && p.a === t(p.a)) ? pieces : pieces.map((p) => ({ ...p, l: t(p.l), a: t(p.a) })) }
/** Tolerancia al comparar medidas: menos de una décima de milímetro. */
const E = 0.05
const near = (a: number, b: number) => Math.abs(a - b) <= E

// ── Pasos de la sierra ──

/**
 * Pasos para la sierra. El 0 es el refilado; `guia` se mide desde la orilla ya refilada.
 * `sentido`: por dónde corre el corte (a lo largo o a lo ancho de la hoja). `piezas`: lugares en `sheet.placed` de las
 * piezas que quedan entre la guía y el disco (siempre hay una por lo menos). `ajuste`: solo rebaja la orilla, menos que el disco.
 */
export type SawStep = { n: number; tipo: 'refila' | 'tira' | 'corte' | 'ajuste'; sentido: 'largo' | 'ancho'; guia: number; piezas: number[]; texto: string }

type Rect = { x: number; y: number; w: number; h: number }
type Box = Rect & { /** Lugar en `placed`; -1 = sobrante. */ j: number }
type Step = Omit<SawStep, 'n' | 'texto'> & { cut: Cut; /** El pedazo ya es la pieza terminada. */ fin: boolean }
type Tree = { ok: boolean; steps: Step[] }

const start = (b: Rect, v: boolean) => (v ? b.x : b.y), end = (b: Rect, v: boolean) => (v ? b.x + b.w : b.y + b.h)
/** Junta lo que no se puede separar con un corte de lado a lado en ese sentido (entre grupo y grupo cabe el disco). */
function groupsOf(list: Box[], v: boolean, k: number): { list: Box[]; a: number; b: number; waste: boolean }[] {
  const out: { list: Box[]; a: number; b: number; waste: boolean }[] = []
  for (const b of [...list].sort((p, q) => start(p, v) - start(q, v))) {
    const g = out[out.length - 1]
    if (!g || start(b, v) >= g.b + k - E) out.push({ list: [b], a: start(b, v), b: end(b, v), waste: b.j < 0 })
    else { g.list.push(b); g.b = Math.max(g.b, end(b, v)); g.waste &&= b.j < 0 }
  }
  return out
}

/** Corta el pedazo `r` hasta dejar cada pieza a su medida. `first`: sentido del primer corte. */
function cutTree(boxes: Box[], r: Rect, k: number, first: boolean): Tree {
  const steps: Step[] = []
  const rec = (list: Box[], r: Rect, v: boolean, level: number, stuck: boolean): boolean => {
    const real = list.filter((b) => b.j >= 0)
    if (!real.length) return true
    if (list.length === 1 && near(real[0].w, r.w) && near(real[0].h, r.h)) return true
    const lo = start(r, v), hi = end(r, v), gs = groupsOf(list, v, k)
    const line = (at: number): Cut => (v ? { x1: at, y1: r.y, x2: at, y2: r.y + r.h } : { x1: r.x, y1: at, x2: r.x + r.w, y2: at })
    const ids = (l: Box[]) => l.filter((b) => b.j >= 0).map((b) => b.j)
    const sentido = v ? 'ancho' as const : 'largo' as const
    const cross = (b: Rect) => (v ? b.h : b.w), whole = v ? r.h : r.w
    const fin = (l: Box[], size: number) => l.length === 1 && l[0].j >= 0 && near(v ? l[0].w : l[0].h, size) && near(cross(l[0]), whole)
    let at = lo, did = false
    for (const [n, g] of gs.entries()) {
      const rest = gs.slice(n)
      if (rest.every((x) => x.waste)) break
      if (g.waste) continue
      if (g.a - at > E) {
        // Sobrante antes de la pieza: contra la guía queda lo que sigue y se quita la orilla.
        const all = rest.flatMap((x) => x.list)
        steps.push({ tipo: g.a - at <= k + E ? 'ajuste' : level ? 'corte' : 'tira', sentido, guia: hi - g.a, piezas: ids(all), cut: line(Math.max(at, g.a - k)), fin: fin(all, hi - g.a) })
        did = true
      }
      if (hi - g.b > E) {
        steps.push({ tipo: hi - g.b <= k + E ? 'ajuste' : level ? 'corte' : 'tira', sentido, guia: g.b - g.a, piezas: ids(g.list), cut: line(g.b), fin: fin(g.list, g.b - g.a) })
        did = true
      }
      at = g.b + k
    }
    if (!did && stuck) return false
    let ok = true
    for (const g of gs) if (!g.waste) ok = rec(g.list, v ? { x: g.a, y: r.y, w: g.b - g.a, h: r.h } : { x: r.x, y: g.a, w: r.w, h: g.b - g.a }, !v, level + (did ? 1 : 0), !did) && ok
    return ok
  }
  return { ok: rec(boxes, r, first, 0, false), steps }
}

/** Veces que se mueve la guía siguiendo los pasos en orden. */
const fenceMoves = (steps: { guia: number }[]) => steps.reduce((n, s, i) => n + (i && near(steps[i - 1].guia, s.guia) ? 0 : 1), 0)
const cutLength = (c: Cut) => Math.abs(c.x2 - c.x1) + Math.abs(c.y2 - c.y1)
/** El refilado de esta hoja: los retazos pueden traer otro, y se nota en dónde empieza lo acomodado. */
const refileOf = (s: Sheet, sheet: SheetSpec) => (s.size ? Math.max(0, Math.min(Infinity, ...[...s.placed, ...s.free].flatMap((b) => [b.x, b.y]))) : sheet.refile)

/** Los cortes de una hoja, sacados del dibujo mismo. Se respetan los sobrantes: un retazo grande no se parte de más. */
function treeOf(s: Sheet, sheet: SheetSpec, r = refileOf(s, sheet), withFree = true): Tree {
  if (s.dir && withFree) { const t = dirTree(s, sheet, r); if (t) return t }
  const L = s.size?.l ?? sheet.l, A = s.size?.a ?? sheet.a
  const boxes: Box[] = s.placed.map((p, j) => ({ x: p.x, y: p.y, w: p.w, h: p.h, j }))
  if (!boxes.length) return { ok: true, steps: [] }
  if (withFree) for (const f of s.free) if (f.w > E && f.h > E) boxes.push({ x: f.x, y: f.y, w: f.w, h: f.h, j: -1 })
  const area = { x: r, y: r, w: L - 2 * r, h: A - 2 * r }
  // Primero a lo largo o primero a lo ancho: el que se pueda, con menos cortes, menos cambios de guía y menos metros.
  const rank = (t: Tree) => [t.ok ? 0 : 1, t.steps.length, fenceMoves(t.steps), t.steps.reduce((a, x) => a + cutLength(x.cut), 0)]
  const a = cutTree(boxes, area, sheet.sierra, false), b = cutTree(boxes, area, sheet.sierra, true)
  const best = less(rank(b), rank(a)) ? b : a
  return best.ok || !withFree || !s.free.length ? best : treeOf(s, sheet, r, false)
}

/** Con sentido pedido: los cortes que empiezan por ahí, si se puede. */
function dirTree(s: Sheet, sheet: SheetSpec, r: number): Tree | undefined {
  const box = (b: Rect, j: number): Box => ({ x: b.x, y: b.y, w: b.w, h: b.h, j })
  const real = s.placed.map(box), area = { x: r, y: r, w: (s.size?.l ?? sheet.l) - 2 * r, h: (s.size?.a ?? sheet.a) - 2 * r }
  const free = s.free.filter((f) => f.w > E && f.h > E).map((f) => box(f, -1))
  // Primero sin partir los sobrantes.
  for (const boxes of free.length ? [[...real, ...free], real] : [real]) {
    const t = cutTree(boxes, area, sheet.sierra, s.dir === 'ancho')
    if (t.ok && (!t.steps.length || t.steps[0].sentido === s.dir)) return t
  }
  return undefined
}

const cm = (mm: number) => `${Math.round(mm * 10) / 100}`
const count = (n: number) => (n === 1 ? 'va 1 pieza' : `van ${n} piezas`)
export function sawSteps(s: Sheet, sheet: SheetSpec): SawStep[] {
  const r = refileOf(s, sheet), L = s.size?.l ?? sheet.l, A = s.size?.a ?? sheet.a
  const what = s.size ? 'El retazo' : 'La hoja'
  const out: SawStep[] = [{ n: 0, tipo: 'refila', sentido: 'largo', guia: r, piezas: s.placed.map((_, j) => j), texto: r > E ? `Refila las 4 orillas, ${cm(r)} cm de cada una. ${what} queda de ${cm(L - 2 * r)} × ${cm(A - 2 * r)} cm.` : `Sin refilar. ${what} se usa como viene, de ${cm(L)} × ${cm(A)} cm.` }]
  for (const { tipo, sentido, guia, piezas, fin } of treeOf(s, sheet, r).steps) {
    const how = sentido === 'largo' ? 'a lo largo' : 'a lo ancho'
    const g = Math.round(guia * 10) / 10
    const texto = `Guía a ${cm(g)} cm. ` + (tipo === 'ajuste' ? `Rebaja la orilla ${how}${fin ? ' y sale la pieza' : ''}.` : fin ? `Corta ${how} y sale la pieza.` : `Corta ${tipo === 'tira' && guia < (sentido === 'largo' ? A : L) / 2 ? 'una tira ' : ''}${how}; ahí ${count(piezas.length)}.`)
    out.push({ n: out.length, tipo, sentido, guia: g, piezas, texto })
  }
  return out
}

/** Letra de cada pieza (A, B, C… AA), para la lista, el dibujo y la etiqueta. Sin I ni O, que se confunden con 1 y 0. Las piezas iguales en todo llevan la misma, vengan juntas o una por una. */
export function pieceCodes(pieces: BPiece[]): string[] {
  const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ', seen = new Map<string, string>()
  const code = (n: number): string => (n < ABC.length ? ABC[n] : code(Math.floor(n / ABC.length) - 1) + ABC[n % ABC.length])
  return pieces.map((p) => {
    const key = [p.n.replace(/ \(\d+ de \d+\)$/, ''), p.l, p.a, p.e, p.mdf ? 1 : 0, p.ranura ? 1 : 0].join('|')
    if (!seen.has(key)) seen.set(key, code(seen.size))
    return seen.get(key)!
  })
}

// ── Escoger entre acomodos ──

const less = (a: number[], b: number[]) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? 0) - (b[i] ?? 0); if (Math.abs(d) > 1e-6) return d < 0 } return false }
const areaOf = (l: Rect[]) => l.reduce((a, p) => a + p.w * p.h, 0)
const fresh = (l: Layout) => l.sheets.filter((s) => !s.size).length
/** Menor es mejor: que quepa todo, menos hojas nuevas y luego el desempate. */
function rankOf(p: SheetPlan, o: PlanOpts): number[] {
  const head = [p.tooBig.length, fresh(p)]
  if (o.puntaje) return [...head, ...o.puntaje(p)]
  const used = -Math.round(areaOf(p.sheets.filter((s) => s.size).flatMap((s) => s.placed)))
  if (o.goal === 'cortes') return [...head, used, p.cutM, p.cutCount, p.ajustes]
  const from = fresh(p) ? p.sheets.filter((s) => !s.size) : p.sheets
  return [...head, used, -Math.round(Math.max(0, ...from.flatMap((s) => s.free.map((f) => f.w * f.h)))), p.ajustes, p.cutM]
}
const best = (list: SheetPlan[], o: PlanOpts) => { let b = list[0], rb = rankOf(b, o); for (const p of list.slice(1)) { const r = rankOf(p, o); if (less(r, rb)) { b = p; rb = r } } return b }

type Task = { pieces: BPiece[]; idx: number[]; fijas: Sheet[]; dirs: Candidate['mode'][]; o: OptOpts }
const sizeKey = (s: { l: number; a: number }) => `${Math.round(s.l * 10)}x${Math.round(s.a * 10)}`
const turnOf = (o: PlanOpts, i: number): Turn => o.turn?.[i] ?? (o.lock?.[i] || o.veta ? 'largo' : 'libre')
/** Los retazos como se van a usar: con veta (o piezas con sentido) su largo es el que se escribió; si no, el lado mayor. */
const stockOf = (idx: number[], o: PlanOpts) => { const asIs = idx.some((i) => turnOf(o, i) !== 'libre'); return o.stock?.map((s) => ({ l: asIs ? s.l : Math.max(s.l, s.a), a: asIs ? s.a : Math.min(s.l, s.a), q: s.q })) }
/** El retazo de una hoja fija; las guardadas de antes pueden traer los lados volteados. */
const sameStock = <T extends { l: number; a: number; q: number }>(list: T[] | undefined, size: { l: number; a: number }) => { const k = sizeKey(size), v = sizeKey({ l: size.a, a: size.l }), ok = list?.filter((x) => x.q > 0); return ok?.find((x) => sizeKey(x) === k) ?? ok?.find((x) => sizeKey(x) === v) }
/** Quita del trabajo lo que ya está en las hojas fijas: sus piezas y sus retazos. */
function taskOf(pieces: BPiece[], idx: number[], o: PlanOpts): Task {
  const fijas = o.fijas ?? [], mode = o.mode ?? 'auto'
  const dirs: Task['dirs'] = mode === 'auto' ? ['mixto', 'largo', 'ancho'] : [mode]
  const opt = (stock: OptOpts['stock']): OptOpts => ({ lock: o.lock, turn: o.turn, goal: o.goal, stock, stockRefile: o.stockRefile, exacto: true })
  const stock = stockOf(idx, o)
  if (!fijas.length) return { pieces, idx, fijas, dirs, o: opt(stock) }
  const done = new Map<number, number>()
  for (const s of fijas) for (const p of s.placed) done.set(p.i, (done.get(p.i) ?? 0) + 1)
  for (const f of fijas) if (f.size) { const s = sameStock(stock, f.size); if (s) s.q-- }
  const rest = pieces.map((p, i) => (done.has(i) ? { ...p, q: Math.max(0, p.q - done.get(i)!) } : p))
  return { pieces: rest, idx: idx.filter((i) => rest[i].q > 0), fijas, dirs, o: opt(stock) }
}

/** Arma el plan completo: hojas fijas primero, cortes sacados del dibujo y cuentas. */
function finish(l: OptLayout, mode: SheetPlan['mode'], sheet: SheetSpec, fijas: Sheet[], bound: number, terminado: boolean, pedido?: PlanMode): SheetPlan {
  // El sentido pedido se queda en la hoja: así los pasos de la sierra empiezan por ahí.
  const made = pedido === 'largo' || pedido === 'ancho' ? l.sheets.map((s): Sheet => ({ ...s, dir: pedido })) : l.sheets
  const sheets = fijas.length ? [...fijas, ...made] : made
  const trees = sheets.map((s) => treeOf(s, sheet).steps)
  const cuts = trees.map((t) => t.map((x) => x.cut)), all = cuts.flat()
  const optimo = fresh({ sheets, tooBig: [] }) === bound
  return {
    sheets, tooBig: l.tooBig, cuts, tried: l.tried,
    cutM: Math.round(all.reduce((a, c) => a + cutLength(c), 0) / 100) / 10, cutCount: all.length,
    mode, bound, optimo, motor: 2, terminado: terminado || optimo,
    ajustes: fenceMoves(trees.flat()),
    refilados: sheets.filter((s) => refileOf(s, sheet) > E).length * 4,
  }
}

/** Al instante: el acomodo rápido en los tres sentidos. Sale con `terminado: false` salvo que ya no se pueda con menos hojas. */
export function planSheets(pieces: BPiece[], idx: number[], sheet: SheetSpec, o: PlanOpts = {}): SheetPlan {
  pieces = tenths(pieces)
  const t = taskOf(pieces, idx, o), fixed = !!o.veta
  const few = t.idx.reduce((a, i) => a + t.pieces[i].q, 0) <= 400
  // «Mixto» ya prueba por dentro los otros dos; solo hace falta correrlos aparte con retazos, desempate propio o muchísimas piezas.
  const dirs = t.dirs.length > 1 && few && !o.puntaje && !t.o.stock?.some((s) => s.q > 0) ? (['mixto'] as const) : t.dirs
  const list = dirs.map((mode) => ({ mode, l: optimize(t.pieces, t.idx, sheet, fixed, true, { ...t.o, dir: mode === 'mixto' ? 'auto' : mode }) }))
  const min = Math.min(...list.map((x) => fresh(x.l)))
  const bound = fresh({ sheets: t.fijas, tooBig: [] }) + sheetBound(t.pieces, t.idx.filter((i) => !list.some((x) => x.l.tooBig.includes(i))), sheet, fixed, t.o, min)
  return best(list.map((x) => finish(x.l, x.mode, sheet, t.fijas, bound, false, o.mode)), o)
}

// ── Buscar uno mejor ──

/**
 * Vueltas de la búsqueda según las piezas que son. Es tope por número de piezas, no por tiempo: así sale el mismo acomodo
 * en cualquier teléfono.
 */
export function vueltasPara(n: number): number {
  return n <= 40 ? 20000 : n <= 100 ? 8000 : n <= 160 ? 5000 : 3000
}

/**
 * Seguro: si un teléfono muy lento pasa de aquí, se queda con lo que lleve (`terminado: false`). La lista más pesada pide unos
 * 2.5 s en una computadora; así alcanza a terminar en un teléfono 8 veces más lento. No traba la pantalla y se puede cancelar.
 */
export const SAFE_MS = 24000
/** Lo más que se ocupa la pantalla de corrido cuando no hay trabajo de fondo. */
const SLICE_MS = 12
type Found = { value: Candidate[]; corto: boolean }
let noWorker = false

/** En un trabajo de fondo. `null` = aquí no se puede (o no arrancó). */
async function inWorker(job: SearchJob, signal?: AbortSignal): Promise<Found | null> {
  if (noWorker || typeof Worker === 'undefined') return null
  try {
    const { default: Make } = await import('./sheetPlan.worker?worker&inline')
    if (signal?.aborted) return null
    const w = new Make()
    return await new Promise<Found | null>((ok) => {
      const close = (x: Found | null) => { clearTimeout(timer); signal?.removeEventListener('abort', stop); w.terminate(); ok(x) }
      const stop = () => close(null)
      const fail = () => { noWorker = true; close(null) }
      // Hay páginas que no dejan arrancar trabajos de fondo y no avisan.
      let timer = setTimeout(fail, 3000)
      signal?.addEventListener('abort', stop)
      w.onerror = (e: ErrorEvent) => { e.preventDefault(); fail() }
      w.onmessage = (e: MessageEvent<Found | 'listo'>) => {
        if (e.data !== 'listo') { close(e.data); return }
        clearTimeout(timer)
        timer = setTimeout(stop, SAFE_MS * 1.5)
      }
      w.postMessage({ job, maxMs: SAFE_MS })
    })
  } catch { noWorker = true; return null }
}

/** Por pedacitos en la misma pantalla. Solo cuenta el tiempo trabajado, no el que estuvo esperando. */
async function inSlices(job: SearchJob, signal?: AbortSignal): Promise<Found | null> {
  const g = candidateSteps(job)
  let spent = 0, corto = false
  while (!signal?.aborted) {
    const t0 = performance.now()
    for (;;) {
      const r = g.next(corto)
      if (r.done) return { value: r.value, corto }
      const ms = performance.now() - t0
      if (spent + ms > SAFE_MS) corto = true
      else if (ms >= SLICE_MS) { spent += ms; break }
    }
    await new Promise((ok) => setTimeout(ok, 0))
  }
  return null
}

/** Lo ya mejorado desde que se abrió la app, por huella. */
const session = new Map<string, SheetPlan>()
const remember = (sig: string, p: SheetPlan) => { session.delete(sig); session.set(sig, p); if (session.size > 60) session.delete(session.keys().next().value!) }

/**
 * Busca un acomodo mejor que `start` en segundo plano. Nunca regresa uno peor. Si se cancela con `signal`, regresa `start`.
 * Mismas piezas y opciones = mismo acomodo, en cualquier teléfono.
 */
export async function improvePlan(pieces: BPiece[], idx: number[], sheet: SheetSpec, start: SheetPlan, o: PlanOpts = {}, signal?: AbortSignal): Promise<SheetPlan> {
  if (signal?.aborted) return start
  pieces = tenths(pieces)
  const t = taskOf(pieces, idx, o), fixed = !!o.veta
  const n = t.idx.reduce((a, i) => a + t.pieces[i].q, 0)
  const job: SearchJob = { pieces: t.pieces, idx: t.idx, sheet, fixed, dirs: t.dirs, rounds: vueltasPara(n), o: t.o }
  const found = n ? (await inWorker(job, signal)) ?? (signal?.aborted ? null : await inSlices(job, signal)) : { value: [], corto: false }
  if (!found || signal?.aborted) return start
  const fuera = new Set(found.value.flatMap((c) => c.layout.tooBig))
  // La búsqueda puede probar una cota más fina; solo cuenta si dejó fuera las mismas piezas.
  const fina = found.value.reduce((a, c) => (c.layout.tooBig.length === fuera.size ? Math.max(a, c.bound ?? 0) : a), 0)
  const bound = fresh({ sheets: t.fijas, tooBig: [] }) + Math.max(fina, sheetBound(t.pieces, t.idx.filter((i) => !fuera.has(i)), sheet, fixed, t.o))
  const done = !found.corto
  const good = (p: SheetPlan) => !checkPlan(p, pieces, idx, sheet, o).length
  const list = found.value.map((c) => finish(c.layout, c.mode, sheet, t.fijas, bound, done, o.mode)).filter(good)
  // El de antes va al final: con todo igual gana el nuevo, y si trae piezas de otro despiece no cuenta.
  if (good(start)) list.push({ ...start, bound, optimo: fresh(start) === bound, terminado: done || fresh(start) === bound })
  const win = list.length ? best(list, o) : planSheets(pieces, idx, sheet, o)
  // Lo movido a mano es solo de esa lista: no pasa a otra con las mismas piezas.
  if (!(win as SheetPlan).aMano) remember(planSig(pieces, idx, sheet, o), win)
  return win
}

// ── Revisar ──

const sheetKey = (s: Sheet) => `${s.size ? sizeKey(s.size) : ''}:${s.placed.map((p) => [p.i, ...[p.x, p.y, p.w, p.h].map((n) => Math.round(n * 10))].join(',')).sort().join(';')}`
/** Revisa un acomodo como lo haría el carpintero. Lista vacía = se puede cortar tal cual. */
export function checkPlan(p: Layout, pieces: BPiece[], idx: number[], sheet: SheetSpec, o: PlanOpts = {}): string[] {
  pieces = tenths(pieces)
  const errs: string[] = [], k = sheet.sierra, have = new Map<number, number>()
  const fijas = (o.fijas ?? []).map(sheetKey), keys = p.sheets.map(sheetKey), isFixed = new Set<number>()
  for (const [n, f] of fijas.entries()) { const at = keys.findIndex((x, i) => x === f && !isFixed.has(i)); if (at < 0) errs.push(`La hoja fija ${n + 1} cambió.`); else isFixed.add(at) }
  const stock = stockOf(idx, o)?.map((s) => ({ ...s, q: Math.round(s.q) }))
  for (const f of o.fijas ?? []) if (f.size) { const s = sameStock(stock, f.size); if (s) s.q-- }
  for (const [si, s] of p.sheets.entries()) {
    const no = `Hoja ${si + 1}`, L = s.size?.l ?? sheet.l, A = s.size?.a ?? sheet.a
    const r = s.size ? (isFixed.has(si) ? refileOf(s, sheet) : Math.max(0, o.stockRefile ?? sheet.refile)) : sheet.refile
    if (s.size && !isFixed.has(si)) { const has = stock?.find((x) => x.q > 0 && sizeKey(x) === sizeKey(s.size!)); if (has) has.q--; else errs.push(`${no}: ese retazo no está en la lista.`) }
    for (const q of s.placed) {
      const b = pieces[q.i]
      if (!b) { errs.push(`${no}: trae una pieza que ya no existe.`); continue }
      have.set(q.i, (have.get(q.i) ?? 0) + 1)
      const square = near(b.l, b.a), straight = near(q.w, b.l) && near(q.h, b.a), turned = near(q.w, b.a) && near(q.h, b.l)
      if (!(square ? straight : q.rot ? turned : straight)) errs.push(`${no}: «${b.n}» no trae su medida.`)
      const m = turnOf(o, q.i)
      if (!square && !isFixed.has(si) && ((m === 'largo' && q.rot) || (m === 'cruz' && !q.rot))) errs.push(`${no}: «${b.n}» quedó girada.`)
      if (q.x < r - E || q.y < r - E || q.x + q.w > L - r + E || q.y + q.h > A - r + E) errs.push(`${no}: «${b.n}» se sale de la hoja.`)
    }
    const apart = (a: Rect, b: Rect, d: number) => a.x + a.w + d <= b.x + E || b.x + b.w + d <= a.x + E || a.y + a.h + d <= b.y + E || b.y + b.h + d <= a.y + E
    for (let i = 0; i < s.placed.length; i++) for (let j = i + 1; j < s.placed.length; j++) if (!apart(s.placed[i], s.placed[j], k)) errs.push(`${no}: «${pieces[s.placed[i].i]?.n}» y «${pieces[s.placed[j].i]?.n}» se enciman o no dejan lugar al disco.`)
    for (const f of s.free) if (s.placed.some((q) => !apart(f, q, 0)) || f.x + f.w > L - r + E || f.y + f.h > A - r + E) errs.push(`${no}: un sobrante no está libre.`)
    if (!treeOf(s, sheet, r, false).ok) errs.push(`${no}: no se puede cortar de lado a lado.`)
  }
  for (const i of idx) if (!p.tooBig.includes(i) && (have.get(i) ?? 0) !== pieces[i].q) errs.push(`«${pieces[i].n}»: van ${have.get(i) ?? 0} de ${pieces[i].q}.`)
  for (const i of have.keys()) if (!idx.includes(i) && pieces[i]) errs.push(`«${pieces[i].n}» no va en este material.`)
  return errs
}

// ── Cuál se usa ──

/** Huella corta de un texto (53 bits). */
function hash(s: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}
/** Huella de lo que cambia el acomodo: piezas, hoja, veta, giros, retazos, hojas fijas, sentido y meta. El nombre y los cantos no cuentan. */
export function planSig(pieces: BPiece[], idx: number[], sheet: SheetSpec, o: PlanOpts = {}): string {
  pieces = tenths(pieces)
  const stock = (stockOf(idx, o) ?? []).filter((s) => s.q > 0).map((s) => `${sizeKey(s)}*${s.q}`)
  return 'm2-' + hash(JSON.stringify([
    idx.map((i) => [i, pieces[i].l, pieces[i].a, pieces[i].q, turnOf(o, i)]),
    [sheet.l, sheet.a, sheet.sierra, sheet.refile], o.mode ?? 'auto', o.goal ?? 'hojas',
    stock, stock.length ? o.stockRefile ?? sheet.refile : 0, (o.fijas ?? []).map(sheetKey),
  ]))
}
/** Un acomodo guardado. `mat`: de qué tablero es, cuando hay más de uno. `hoja`: su hoja y su disco, si no son los de «Mis costos». */
export type PlanSlot = { sig: string; plan: SheetPlan; mat?: string; hoja?: SheetSpec }
/** `otros`: los demás tableros, cuando la lista lleva más de uno. */
export type SavedPlan = { at: string; tablero?: PlanSlot; fondo?: PlanSlot; otros?: PlanSlot[] }
export const slotsDe = (g?: SavedPlan): (PlanSlot | undefined)[] => [g?.tablero, g?.fondo, ...(g?.otros ?? [])]
/**
 * Los acomodos guardados en el orden en que le tocan a un tablero o al fondo: primero el suyo. Dos tableros con las mismas
 * piezas tienen la misma huella, así que el de otro solo sirve al final, y nunca si se movió a mano.
 */
export function slotsPara(g: SavedPlan | undefined, de: { fondo?: boolean; mat?: string; /** No es el primer tablero: el que no dice de cuál es no le toca. */ otro?: boolean }): PlanSlot[] {
  const hay = (l: (PlanSlot | undefined)[]) => l.filter((s): s is PlanSlot => !!s && Array.isArray(s.plan?.sheets))
  const tabs = hay([g?.tablero, ...(g?.otros ?? [])]), fondo = hay([g?.fondo])
  const suyos = de.fondo ? fondo : [...tabs.filter((s) => s.mat === de.mat), ...(de.otro ? [] : tabs.filter((s) => s.mat !== de.mat && !s.mat))]
  return [...suyos, ...[...tabs, ...fondo].filter((s) => !suyos.includes(s) && !s.plan.aMano)]
}
/** Un solo acomodo como guardado, para el material que sea. */
export const soloSlot = (s?: { sig: string; plan: SheetPlan }): SavedPlan | undefined => s && { at: '', tablero: { sig: s.sig, plan: s.plan }, fondo: { sig: s.sig, plan: s.plan } }
/** El único camino para decidir qué se dibuja: guardado con la misma huella → ya mejorado en esta sesión → rápido. */
export function mejorPlan(sig: string, guardado?: SavedPlan, rapido?: () => SheetPlan): SheetPlan {
  for (const s of slotsDe(guardado)) if (s?.sig === sig && Array.isArray(s.plan?.sheets)) return s.plan
  return session.get(sig) ?? rapido?.() ?? { sheets: [], tooBig: [], cuts: [], tried: 0, cutM: 0, cutCount: 0, mode: 'mixto', bound: 0, optimo: false, ajustes: 0, refilados: 0, motor: 2, terminado: false }
}
