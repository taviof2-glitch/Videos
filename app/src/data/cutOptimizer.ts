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

type Item = { i: number; w: number; h: number; fix?: boolean }
/** Opciones del acomodo. */
export type OptOpts = {
  /** Por pieza (mismo índice que `pieces`): no girarla aunque el material no tenga veta. */
  lock?: boolean[]
  /** Sentido de los cortes de lado a lado: tiras a lo largo de la hoja, a lo ancho, o lo que más convenga. */
  dir?: 'auto' | 'largo' | 'ancho'
  /** Qué se busca primero después de usar menos hojas: el retazo más grande o menos metros de sierra. */
  goal?: 'hojas' | 'cortes'
  /** Retazos u hojas que ya se tienen (mm): se llenan antes de abrir hojas nuevas. */
  stock?: { l: number; a: number; q: number }[]
}
type Open = { free: Free[]; placed: PlacedPiece[]; cuts: Cut[]; size?: { l: number; a: number } }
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

function run(items: Item[], sheet: SheetSpec, fixed: boolean, sort: Sort | null, fit: Fit, split: Split, first = false, stock: { l: number; a: number }[] = []): Open[] {
  const W = sheet.l - 2 * sheet.refile, H = sheet.a - 2 * sheet.refile, k = sheet.sierra
  // Los retazos van abiertos desde el principio (los que queden vacíos se quitan al final).
  const sheets: Open[] = stock.map((s) => ({ free: [{ x: 0, y: 0, w: s.l - 2 * sheet.refile, h: s.a - 2 * sheet.refile }], placed: [], cuts: [], size: s }))
  for (const it of sort ? [...items].sort(SORTS[sort]) : items) {
    const opts: [number, number, boolean][] = [[it.w, it.h, false]]
    if (!fixed && !it.fix && it.w !== it.h) opts.push([it.h, it.w, true])
    let best: { s: number; f: number; w: number; h: number; rot: boolean; score: number } | undefined
    const tryIn = (s: number) => sheets[s].free.forEach((fr, fi) => {
      for (const [w, h, rot] of opts) {
        if (w > fr.w || h > fr.h) continue
        const score = FITS[fit](fr.w, fr.h, w, h)
        if (!best || score < best.score) best = { s, f: fi, w, h, rot, score }
      }
    })
    // `first`: llena primero las hojas ya abiertas (la primera donde quepa); si no, busca el mejor hueco de todas.
    for (let s = 0; s < sheets.length && !(first && best); s++) tryIn(s)
    if (!best) { sheets.push({ free: [{ x: 0, y: 0, w: W, h: H }], placed: [], cuts: [] }); tryIn(sheets.length - 1) }
    if (!best) continue
    const sh = sheets[best.s]
    const fr = sh.free.splice(best.f, 1)[0]
    const r = sheet.refile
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
  }
  return sheets.filter((s) => s.placed.length)
}

/** Qué tan bueno es un acomodo: menos hojas; luego, la última hoja lo más vacía posible; luego, el retazo más grande. */
function score(all: Open[], goal: 'hojas' | 'cortes' = 'hojas'): [number, number, number] {
  // Las hojas nuevas son las que cuestan; los retazos ya estaban.
  const sheets = all.filter((s) => !s.size)
  if (goal === 'cortes') return [sheets.length, all.reduce((a, s) => a + s.cuts.reduce((b, c) => b + Math.abs(c.x2 - c.x1) + Math.abs(c.y2 - c.y1), 0), 0), 0]
  if (!sheets.length) return [0, 0, -Math.max(0, ...all.flatMap((s) => s.free.map((f) => f.w * f.h)))]
  const used = (s: { placed: PlacedPiece[] }) => s.placed.reduce((a, p) => a + p.w * p.h, 0)
  const least = Math.min(...sheets.map(used))
  const bigFree = Math.max(0, ...sheets.flatMap((s) => s.free.map((f) => f.w * f.h)))
  return [sheets.length, least, -bigFree]
}

export function optimize(pieces: BPiece[], idx: number[], sheet: SheetSpec, fixed: boolean, fast = false, o: OptOpts = {}): OptLayout {
  const W = sheet.l - 2 * sheet.refile, H = sheet.a - 2 * sheet.refile
  // Retazos de chico a grande: primero se intenta en el más chico donde quepa.
  const stock = (o.stock ?? []).filter((s) => s.l > 2 * sheet.refile && s.a > 2 * sheet.refile && s.q > 0).flatMap((s) => Array.from({ length: Math.min(50, Math.round(s.q)) }, () => ({ l: Math.max(s.l, s.a), a: Math.min(s.l, s.a) }))).sort((a, b) => a.l * a.a - b.l * b.a)
  const items: Item[] = []
  const tooBig: number[] = []
  for (const i of idx) {
    const p = pieces[i]
    const fix = !!o.lock?.[i]
    const fits = (p.l <= W && p.a <= H) || (!fixed && !fix && p.a <= W && p.l <= H)
    if (!fits) tooBig.push(i)
    else for (let c = 0; c < p.q; c++) items.push({ i, w: p.l, h: p.a, ...(fix && { fix }) })
  }
  let best: ReturnType<typeof run> | undefined
  let bestScore: [number, number, number] | undefined
  let tried = 0
  // Con muchísimas piezas se prueban menos combinaciones para no trabar el teléfono.
  const sorts: Sort[] = items.length > 400 ? ['lado', 'area'] : ['lado', 'area', 'ancho', 'alto', 'perim']
  const splits: Split[] = o.dir === 'largo' ? ['horizontal'] : o.dir === 'ancho' ? ['vertical'] : items.length > 400 ? ['area', 'cortoEje'] : ['area', 'cortoEje', 'largoEje', 'horizontal', 'vertical']
  const keep = (r: ReturnType<typeof run>) => {
    tried++
    const sc = score(r, o.goal)
    if (!bestScore || sc[0] < bestScore[0] || (sc[0] === bestScore[0] && (sc[1] < bestScore[1] || (sc[1] === bestScore[1] && sc[2] < bestScore[2])))) { best = r; bestScore = sc }
  }
  const fits: Fit[] = ['corto', 'largo', 'area']
  for (const sort of sorts) for (const fit of fits) for (const split of splits) for (const first of [false, true]) keep(run(items, sheet, fixed, sort, fit, split, first, stock))
  // Si todavía usa más hojas que el mínimo posible, revuelve un poco el orden y vuelve a probar (siempre igual: la
  // «suerte» sale de una semilla fija, así el mismo despiece da el mismo acomodo).
  const minSheets = Math.max(0, Math.ceil((items.reduce((a, it) => a + it.w * it.h, 0) - stock.reduce((a, s) => a + s.l * s.a, 0)) / (W * H)))
  if (!fast && items.length > 2 && items.length <= 400) {
    let seed = 12345
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
    const base = [...items].sort(SORTS.lado)
    const rounds = items.length > 150 ? 60 : 400
    for (let n = 0; n < rounds && bestScore && bestScore[0] > minSheets; n++) {
      const order = [...base]
      const swaps = 1 + Math.floor(rnd() * Math.max(2, order.length / 4))
      for (let k = 0; k < swaps; k++) { const a = Math.floor(rnd() * order.length), b = Math.min(order.length - 1, a + 1 + Math.floor(rnd() * 6)); [order[a], order[b]] = [order[b], order[a]] }
      keep(run(order, sheet, fixed, null, fits[n % 3], splits[n % splits.length], n % 2 === 0, stock))
    }
  }
  const sheets = best ?? []
  const area = sheet.l * sheet.a
  const cuts = sheets.map((s) => s.cuts)
  const all = cuts.flat()
  return {
    sheets: sheets.map((s) => ({ ...(s.size && { size: s.size }), placed: s.placed, usedPct: Math.round((s.placed.reduce((a, p) => a + p.w * p.h, 0) / (s.size ? s.size.l * s.size.a : area)) * 100), free: s.free.map((f) => ({ ...f, x: f.x + sheet.refile, y: f.y + sheet.refile })) })),
    tooBig, cuts, tried,
    cutM: Math.round(all.reduce((a, c) => a + Math.abs(c.x2 - c.x1) + Math.abs(c.y2 - c.y1), 0) / 100) / 10,
    cutCount: all.length,
  }
}

/** Retazos que vale la pena guardar: al menos 30 × 10 cm. Los más grandes primero. */
export function usefulOffcuts(free: { w: number; h: number }[], minLong = 300, minShort = 100): { w: number; h: number }[] {
  return free.map((f) => ({ w: Math.round(Math.max(f.w, f.h)), h: Math.round(Math.min(f.w, f.h)) })).filter((f) => f.w >= minLong && f.h >= minShort).sort((a, b) => b.w * b.h - a.w * a.h)
}
