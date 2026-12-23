// Optimizador del despiece: el mismo acomodo de guillotina de Bases (cortes de lado a lado, como salen en la
// escuadradora), pero probado con muchas combinaciones de orden, ajuste y sentido del corte; se queda con la que usa
// menos hojas y deja el retazo más grande. También cuenta los cortes y los metros de sierra. Medidas en mm.
import type { BPiece, Layout, PlacedPiece, SheetSpec } from './bases'

export type Cut = { x1: number; y1: number; x2: number; y2: number }
export type OptLayout = Layout & {
  /** Cortes de sierra por hoja (para dibujarlos y contarlos). */ cuts: Cut[][]
  /** Metros de corte y número de cortes en total. */ cutM: number; cutCount: number
  /** Cuántas combinaciones se probaron. */ tried: number
}

/** Cómo va la pieza en la hoja: como caiga mejor, con su largo a lo largo de la hoja, o atravesada. */
export type Turn = 'libre' | 'largo' | 'cruz'
type Item = { i: number; w: number; h: number; m?: Turn; /** No cabe en la hoja normal: solo puede ir en un retazo. */ s?: boolean }
/** Opciones del acomodo. */
export type OptOpts = {
  /** Por pieza (mismo índice que `pieces`): no girarla aunque el material no tenga veta. */
  lock?: boolean[]
  /** Por pieza: manda sobre la veta del material y sobre `lock`. */
  turn?: (Turn | undefined)[]
  /** Sentido de los cortes de lado a lado: tiras a lo largo de la hoja, a lo ancho, o lo que más convenga. */
  dir?: 'auto' | 'largo' | 'ancho'
  /** Qué se busca primero después de usar menos hojas: el retazo más grande o menos metros de sierra. */
  goal?: 'hojas' | 'cortes'
  /** Retazos u hojas que ya se tienen (mm): se llenan antes de abrir hojas nuevas. */
  stock?: { l: number; a: number; q: number }[]
  /** Refilado de los retazos (mm); si no se dice, el mismo de la hoja. */
  stockRefile?: number
  /** Solo el motor nuevo (`sheetPlan.ts`), para no mover lo ya guardado: los retazos van con el largo y ancho tal como se escribieron (su veta) y las piezas que no caben en la hoja pueden ir en un retazo más grande. */
  exacto?: boolean
}
/** Los retazos del trabajo, uno por uno y de chico a grande. */
export const stockList = (o: OptOpts, sr: number): { l: number; a: number }[] => (o.stock ?? []).filter((s) => s.l > 2 * sr && s.a > 2 * sr && s.q > 0).flatMap((s) => Array.from({ length: Math.min(50, Math.round(s.q)) }, () => (o.exacto ? { l: s.l, a: s.a } : { l: Math.max(s.l, s.a), a: Math.min(s.l, s.a) }))).sort((a, b) => a.l * a.a - b.l * b.a)
/** ¿Cabe la pieza en un espacio de `W` x `H`, girándola solo si se vale? */
export const fitsIn = (p: { l: number; a: number }, m: Turn, W: number, H: number) => (m !== 'cruz' && p.l <= W && p.a <= H) || (m !== 'largo' && p.a <= W && p.l <= H)
/** `r`: refilado de esta hoja (los retazos pueden ir sin refilar). */
type Open = { free: Free[]; placed: PlacedPiece[]; cuts: Cut[]; size?: { l: number; a: number }; r: number }
type Stock = { l: number; a: number; r: number }
type Free = { x: number; y: number; w: number; h: number }
type Sort = 'lado' | 'area' | 'ancho' | 'alto' | 'perim'
type Fit = 'corto' | 'largo' | 'area'
type Split = 'area' | 'cortoEje' | 'largoEje' | 'horizontal' | 'vertical'

const SORTS: Record<Sort, (a: Item, b: Item) => number> = {
  lado: (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h,
  area: (a, b) => b.w * b.h - a.w * a.h || Math.max(b.w, b.h) - Math.max(a.w, a.h),
  ancho: (a, b) => b.w - a.w || b.h - a.h,
  alto: (a, b) => b.h - a.h || b.w - a.w,
  perim: (a, b) => b.w + b.h - (a.w + a.h) || b.w * b.h - a.w * a.h,
}
const FITS: Record<Fit, (fw: number, fh: number, w: number, h: number) => number> = {
  corto: (fw, fh, w, h) => Math.min(fw - w, fh - h),
  largo: (fw, fh, w, h) => Math.max(fw - w, fh - h),
  area: (fw, fh, w, h) => fw * fh - w * h,
}

/** Pone la pieza en el mejor hueco de las hojas abiertas (desde `from`). Regresa si cupo. */
function place(sheets: Open[], it: Item, sheet: SheetSpec, fixed: boolean, fit: Fit, split: Split, first: boolean): boolean {
  const k = sheet.sierra
  const m: Turn = it.m ?? (fixed ? 'largo' : 'libre')
  const opts: [number, number, boolean][] = m === 'cruz' && it.w !== it.h ? [[it.h, it.w, true]] : [[it.w, it.h, false]]
  if (m === 'libre' && it.w !== it.h) opts.push([it.h, it.w, true])
  let best: { s: number; f: number; w: number; h: number; rot: boolean; score: number } | undefined
  // `first`: llena primero las hojas ya abiertas (la primera donde quepa); si no, busca el mejor hueco de todas.
  for (let s = 0; s < sheets.length && !(first && best); s++) {
    const free = sheets[s].free
    for (let fi = 0; fi < free.length; fi++) {
      const fr = free[fi]
      for (const [w, h, rot] of opts) {
        if (w > fr.w || h > fr.h) continue
        const score = FITS[fit](fr.w, fr.h, w, h)
        if (!best || score < best.score) best = { s, f: fi, w, h, rot, score }
      }
    }
  }
  if (!best) return false
  const sh = sheets[best.s]
  const r = sh.r
  const fr = sh.free.splice(best.f, 1)[0]
  sh.placed.push({ i: it.i, x: fr.x + r, y: fr.y + r, w: best.w, h: best.h, rot: best.rot })
  const rw = fr.w - best.w - k, bh = fr.h - best.h - k
  // ¿El corte de lado a lado va en vertical (separa la franja de la derecha) u horizontal (separa la de abajo)?
  const vertical = split === 'vertical' ? true : split === 'horizontal' ? false
    : split === 'cortoEje' ? fr.w > fr.h : split === 'largoEje' ? fr.w <= fr.h
    : rw * fr.h >= bh * fr.w
  if (vertical) {
    if (rw > 0) { sh.free.push({ x: fr.x + best.w + k, y: fr.y, w: rw, h: fr.h }); sh.cuts.push({ x1: fr.x + best.w + r, y1: fr.y + r, x2: fr.x + best.w + r, y2: fr.y + fr.h + r }) }
    if (bh > 0) { sh.free.push({ x: fr.x, y: fr.y + best.h + k, w: best.w, h: bh }); sh.cuts.push({ x1: fr.x + r, y1: fr.y + best.h + r, x2: fr.x + best.w + r, y2: fr.y + best.h + r }) }
  } else {
    if (bh > 0) { sh.free.push({ x: fr.x, y: fr.y + best.h + k, w: fr.w, h: bh }); sh.cuts.push({ x1: fr.x + r, y1: fr.y + best.h + r, x2: fr.x + fr.w + r, y2: fr.y + best.h + r }) }
    if (rw > 0) { sh.free.push({ x: fr.x + best.w + k, y: fr.y, w: rw, h: best.h }); sh.cuts.push({ x1: fr.x + best.w + r, y1: fr.y + r, x2: fr.x + best.w + r, y2: fr.y + best.h + r }) }
  }
  return true
}
const blank = (sheet: SheetSpec, size?: Stock): Open => { const r = size ? size.r : sheet.refile; return { free: [{ x: 0, y: 0, w: (size?.l ?? sheet.l) - 2 * r, h: (size?.a ?? sheet.a) - 2 * r }], placed: [], cuts: [], r, ...(size && { size: { l: size.l, a: size.a } }) } }

function run(items: Item[], sheet: SheetSpec, fixed: boolean, sort: Sort | null, fit: Fit, split: Split, first = false, stock: Stock[] = []): Open[] {
  // Los retazos van abiertos desde el principio (los que queden vacíos se quitan al final).
  const sheets: Open[] = stock.map((s) => blank(sheet, s))
  const order = sort ? [...items].sort(SORTS[sort]) : items
  // Las que solo caben en un retazo van primero; si no alcanzó el lugar, no abren hoja.
  for (const it of order.some((x) => x.s) ? [...order.filter((x) => x.s), ...order.filter((x) => !x.s)] : order) {
    if (place(sheets, it, sheet, fixed, fit, split, first) || it.s) continue
    sheets.push(blank(sheet))
    place([sheets[sheets.length - 1]], it, sheet, fixed, fit, split, first)
  }
  return sheets.filter((s) => s.placed.length)
}

/**
 * Hoja por hoja: para cada hoja prueba varios órdenes y se queda con el que más la llena; lo que no cupo pasa a la
 * siguiente. Así las primeras hojas quedan muy llenas y suele ahorrarse la última.
 */
function* sheetBySheet(items: Item[], sheet: SheetSpec, fixed: boolean, splits: Split[], stock: Stock[], tries: number, rnd: () => number): Generator<void, Open[]> {
  let left = [...items].sort(SORTS.area)
  const out: Open[] = []
  const pending = [...stock]
  const sorts = Object.keys(SORTS) as Sort[], fits = Object.keys(FITS) as Fit[]
  while (left.length) {
    const size = pending.shift()
    let best: { sh: Open; rest: Item[]; used: number } | undefined
    for (let t = 0; t < tries; t++) {
      let order: Item[]
      if (t < sorts.length) order = [...left].sort(SORTS[sorts[t]])
      else { order = [...left]; const swaps = 1 + Math.floor(rnd() * Math.max(2, order.length / 3)); for (let n = 0; n < swaps; n++) { const a = Math.floor(rnd() * order.length), b = Math.min(order.length - 1, a + 1 + Math.floor(rnd() * 8)); [order[a], order[b]] = [order[b], order[a]] } }
      const sh = blank(sheet, size)
      const rest: Item[] = []
      const fit = fits[t % fits.length], split = splits[Math.floor(t / fits.length) % splits.length]
      for (const it of order) if (!place([sh], it, sheet, fixed, fit, split, true)) rest.push(it)
      const used = sh.placed.reduce((a, p) => a + p.w * p.h, 0)
      if (!best || used > best.used) best = { sh, rest, used }
      yield
    }
    if (!best || !best.sh.placed.length) { if (size) continue; break }
    out.push(best.sh)
    left = best.rest
  }
  return out
}

/**
 * Retazos primero, uno por uno: a cada retazo le busca las piezas que más lo llenan (probando varios órdenes y las piezas
 * giradas, empezando por las que ya traen la medida del ancho del retazo); lo que sobra se acomoda después en hojas.
 */
function* fillStock(items: Item[], sheet: SheetSpec, fixed: boolean, splits: Split[], stock: Stock[], rnd: () => number): Generator<void, { opened: Open[]; rest: Item[] }> {
  let left = [...items]
  const opened: Open[] = []
  const sorts = Object.keys(SORTS) as Sort[], fits = Object.keys(FITS) as Fit[]
  const k = sheet.sierra
  for (const size of stock) {
    if (!left.length) break
    const W = size.l - 2 * size.r, H = size.a - 2 * size.r
    // Cuánto ancho de retazo se desperdicia con la pieza en su mejor giro (0 = ya trae la medida; se corta solo a lo largo).
    const waste = (it: Item) => {
      const m: Turn = it.m ?? (fixed ? 'largo' : 'libre')
      const opts = m === 'cruz' ? [[it.h, it.w]] : m === 'largo' ? [[it.w, it.h]] : [[it.w, it.h], [it.h, it.w]]
      let best = Infinity
      for (const [w, h] of opts) if (w <= W && h <= H) best = Math.min(best, Math.min((H - h) % (h + k), H - h) / H + 0.001 * (W - w) / W)
      return best
    }
    const fitting = left.filter((it) => waste(it) < Infinity)
    if (!fitting.length) continue
    const snug = [...fitting].sort((a, b) => waste(a) - waste(b) || b.w * b.h - a.w * a.h)
    let best: { sh: Open; ids: Set<Item>; used: number } | undefined
    const tries = Math.max(12, Math.min(60, Math.round(3000 / fitting.length)))
    for (let t = 0; t < tries; t++) {
      let order: Item[]
      if (t < 3) order = snug
      else if (t < 3 + sorts.length) order = [...fitting].sort(SORTS[sorts[t - 3]])
      else { order = [...snug]; const swaps = 1 + Math.floor(rnd() * Math.max(2, order.length / 3)); for (let n = 0; n < swaps; n++) { const a = Math.floor(rnd() * order.length), b = Math.min(order.length - 1, a + 1 + Math.floor(rnd() * 6)); [order[a], order[b]] = [order[b], order[a]] } }
      const sh = blank(sheet, size)
      const ids = new Set<Item>()
      const fit = fits[t % fits.length], split = splits[Math.floor(t / fits.length) % splits.length]
      for (const it of order) if (place([sh], it, sheet, fixed, fit, split, true)) ids.add(it)
      const used = sh.placed.reduce((a, p) => a + p.w * p.h, 0)
      if (!best || used > best.used) best = { sh, ids, used }
      yield
    }
    if (!best || !best.used) continue
    opened.push(best.sh)
    left = left.filter((it) => !best!.ids.has(it))
  }
  return { opened, rest: left }
}

/** Qué tan bueno es un acomodo: menos hojas; luego, la última hoja lo más vacía posible; luego, el retazo más grande. */
function score(all: Open[], goal: 'hojas' | 'cortes' = 'hojas'): [number, number, number, number] {
  // Las hojas nuevas son las que cuestan; los retazos ya estaban: entre más se aproveche de ellos, mejor.
  const sheets = all.filter((s) => !s.size)
  const used = (s: { placed: PlacedPiece[] }) => s.placed.reduce((a, p) => a + p.w * p.h, 0)
  const inStock = -all.filter((s) => s.size).reduce((a, s) => a + used(s), 0)
  if (goal === 'cortes') return [sheets.length, inStock, all.reduce((a, s) => a + s.cuts.reduce((b, c) => b + Math.abs(c.x2 - c.x1) + Math.abs(c.y2 - c.y1), 0), 0), 0]
  if (!sheets.length) return [0, inStock, 0, -Math.max(0, ...all.flatMap((s) => s.free.map((f) => f.w * f.h)))]
  const least = Math.min(...sheets.map(used))
  const bigFree = Math.max(0, ...sheets.flatMap((s) => s.free.map((f) => f.w * f.h)))
  return [sheets.length, inStock, least, -bigFree]
}

export function optimize(pieces: BPiece[], idx: number[], sheet: SheetSpec, fixed: boolean, fast = false, o: OptOpts = {}): OptLayout {
  const it = optimizeSteps(pieces, idx, sheet, fixed, fast, o)
  for (;;) { const r = it.next(); if (r.done) return r.value }
}

/** Lo mismo que `optimize`, pero se detiene seguido (`yield`) para poder hacerlo por pedacitos sin trabar la pantalla. */
export function* optimizeSteps(pieces: BPiece[], idx: number[], sheet: SheetSpec, fixed: boolean, fast = false, o: OptOpts = {}): Generator<void, OptLayout> {
  const W = sheet.l - 2 * sheet.refile, H = sheet.a - 2 * sheet.refile
  // Retazos de chico a grande: primero se intenta en el más chico donde quepa.
  const sr = Math.max(0, o.stockRefile ?? sheet.refile)
  const stock: Stock[] = stockList(o, sr).map((s) => ({ ...s, r: sr }))
  const items: Item[] = []
  const tooBig: number[] = []
  for (const i of idx) {
    const p = pieces[i]
    const m: Turn = o.turn?.[i] ?? (o.lock?.[i] || fixed ? 'largo' : 'libre')
    const s = !fitsIn(p, m, W, H)
    if (s && !(o.exacto && stock.some((x) => fitsIn(p, m, x.l - 2 * sr, x.a - 2 * sr)))) tooBig.push(i)
    else for (let c = 0; c < p.q; c++) items.push({ i, w: p.l, h: p.a, m, ...(s && { s }) })
  }
  let best: ReturnType<typeof run> | undefined
  let bestScore: number[] | undefined
  const some = items.some((x) => x.s), placedIn = (r: Open[]) => r.reduce((a, s) => a + s.placed.length, 0)
  let tried = 0
  // Con muchísimas piezas se prueban menos combinaciones para no trabar el teléfono.
  const sorts: Sort[] = items.length > 400 ? ['lado', 'area'] : ['lado', 'area', 'ancho', 'alto', 'perim']
  const splits: Split[] = o.dir === 'largo' ? ['horizontal'] : o.dir === 'ancho' ? ['vertical'] : items.length > 400 ? ['area', 'cortoEje'] : ['area', 'cortoEje', 'largoEje', 'horizontal', 'vertical']
  const keep = (r: ReturnType<typeof run>) => {
    tried++
    const sc = [some ? items.length - placedIn(r) : 0, ...score(r, o.goal)]
    const better = !bestScore || sc.some((v, n) => sc.slice(0, n).every((x, m) => x === bestScore![m]) && v < bestScore![n])
    if (better) { best = r; bestScore = sc }
  }
  const fits: Fit[] = ['corto', 'largo', 'area']
  for (const sort of sorts) for (const fit of fits) for (const split of splits) for (const first of [false, true]) { keep(run(items, sheet, fixed, sort, fit, split, first, stock)); yield }
  // Con retazos: también se prueba llenar primero cada retazo con las piezas que mejor le quedan.
  if (stock.length && items.length) {
    let seed = 4242
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
    const { opened, rest } = yield* fillStock(items, sheet, fixed, splits, stock, rnd)
    for (const sort of sorts) for (const fit of fits) for (const split of splits) { keep([...opened, ...run(rest, sheet, fixed, sort, fit, split, false)]); yield }
  }
  // Si todavía usa más hojas que el mínimo posible, revuelve un poco el orden y vuelve a probar (siempre igual: la
  // «suerte» sale de una semilla fija, así el mismo despiece da el mismo acomodo).
  const minSheets = Math.max(0, Math.ceil((items.reduce((a, it) => a + it.w * it.h, 0) - stock.reduce((a, s) => a + s.l * s.a, 0)) / (W * H)))
  if (!fast && items.length > 2 && items.length <= 400) {
    let seed = 12345
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
    const base = [...items].sort(SORTS.lado)
    const rounds = items.length > 150 ? 60 : 400
    for (let n = 0; n < rounds && bestScore && bestScore[1] > minSheets; n++) {
      const order = [...base]
      const swaps = 1 + Math.floor(rnd() * Math.max(2, order.length / 4))
      for (let k = 0; k < swaps; k++) { const a = Math.floor(rnd() * order.length), b = Math.min(order.length - 1, a + 1 + Math.floor(rnd() * 6)); [order[a], order[b]] = [order[b], order[a]] }
      keep(run(order, sheet, fixed, null, fits[n % 3], splits[n % splits.length], n % 2 === 0, stock))
      yield
    }
  }
  // Hoja por hoja, llenando cada una lo más posible (más intentos mientras menos piezas sean).
  if (!fast && items.length > 2) {
    let seed = 987654
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
    const tries = Math.max(10, Math.min(90, Math.round(6000 / items.length)))
    for (let n = 0; n < (items.length > 150 ? 1 : 3); n++) keep(yield* sheetBySheet(items, sheet, fixed, splits, stock, tries, rnd))
  }
  const sheets = best ?? []
  if (some && placedIn(sheets) < items.length) {
    // No hubo retazo para todas las piezas de esa medida: se avisa que no cabe y lo demás se acomoda sin ella.
    const left = new Map<number, number>()
    for (const x of items) if (x.s) left.set(x.i, (left.get(x.i) ?? 0) + 1)
    for (const s of sheets) for (const p of s.placed) if (left.has(p.i)) left.set(p.i, left.get(p.i)! - 1)
    const out = [...left].find(([, n]) => n > 0)?.[0]
    if (out !== undefined) {
      const l = yield* optimizeSteps(pieces, idx.filter((i) => i !== out), sheet, fixed, fast, o)
      return { ...l, tooBig: idx.filter((i) => i === out || l.tooBig.includes(i)) }
    }
  }
  const area = sheet.l * sheet.a
  const cuts = sheets.map((s) => s.cuts)
  const all = cuts.flat()
  return {
    sheets: sheets.map((s) => ({ ...(s.size && { size: s.size }), placed: s.placed, usedPct: Math.round((s.placed.reduce((a, p) => a + p.w * p.h, 0) / (s.size ? s.size.l * s.size.a : area)) * 100), free: s.free.map((f) => ({ ...f, x: f.x + s.r, y: f.y + s.r })) })),
    tooBig, cuts, tried,
    cutM: Math.round(all.reduce((a, c) => a + Math.abs(c.x2 - c.x1) + Math.abs(c.y2 - c.y1), 0) / 100) / 10,
    cutCount: all.length,
  }
}

/** Retazos que vale la pena guardar: al menos 30 × 10 cm. Los más grandes primero. `conVeta`: `w` se queda a lo largo de la hoja, que es por donde corre la veta. */
export function usefulOffcuts(free: { w: number; h: number }[], minLong = 300, minShort = 100, conVeta = false): { w: number; h: number }[] {
  return free.map((f) => (conVeta ? { w: Math.round(f.w), h: Math.round(f.h) } : { w: Math.round(Math.max(f.w, f.h)), h: Math.round(Math.min(f.w, f.h)) })).filter((f) => Math.max(f.w, f.h) >= minLong && Math.min(f.w, f.h) >= minShort).sort((a, b) => b.w * b.h - a.w * a.h)
}
