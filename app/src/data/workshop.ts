// Taller de la obra: las piezas del despiece una por una (con su número de etiqueta), su avance (cortada, enchapada,
// armada), el orden de corte hoja por hoja, el plano de perforaciones y la hoja de armado. Todo en mm.
import { calcBase, defaultOpts, defaultValues, hingesFor, MDF_SHEET, sheetOf, TEMPLATES, writeSct, type BaseState, type BPiece, type Layout, type Hardware } from './bases'
import { updateJob } from './jobs'
import { expandLabels, fromCutPieces, type Label } from './labels'
import { cutList, DEFAULT_SPECS } from './cutlist'
import { optimize, type Cut } from './cutOptimizer'
import { nido } from './nido'
import { DESK_KEY, MEASURED_KIND, NIDO_KEY, quoterSettings, RECEPTION_KEY, receptionState, SIMPLE_KEY, type QuoterConfig, type QuoterForm } from './quoter'
import type { Business, Quote, QuoteJob } from './types'

/** Los muebles de Bases que trae una cotización (suelto, barra de recepción y partidas). */
export function quoteBases(q: Quote, cfg: QuoterConfig): BaseState[] {
  const s = q.quoter
  if (!s) return []
  const out: BaseState[] = []
  if (s.base) out.push(s.base)
  if (s.type === RECEPTION_KEY && s.recep) out.push(receptionState(s.recep, cfg, s.q, s.suave))
  for (const p of s.parts ?? []) if (p.base) out.push(p.base)
  // Los otros productos de la misma cotización.
  for (const l of s.lines ?? []) {
    if (l.form.base) out.push(l.form.base)
    if (l.form.type === RECEPTION_KEY && l.form.recep) out.push(receptionState(l.form.recep, cfg, l.form.q, l.form.suave))
    for (const p of l.form.parts ?? []) if (p.base) out.push(p.base)
  }
  return out
}

/** Piezas de tablero de las bases de cama y de los productos por medidas que van como «otro producto» de la cotización. */
function extraPieces(q: Quote, cfg: QuoterConfig): BPiece[] {
  const s = q.quoter
  if (!s) return []
  const out: BPiece[] = []
  const bed = (spec: Parameters<typeof nido>[0], n: number) => { const r = nido(spec, cfg); if ('piezas' in r) out.push(...r.piezas.filter((p) => !r.solidas.includes(p)).map((p) => ({ ...p, q: p.q * Math.max(1, Math.round(n || 1)) }))) }
  if (s.type === NIDO_KEY && s.nido) bed(s.nido, s.q)
  for (const l of s.lines ?? []) {
    if (l.form.type === NIDO_KEY && l.form.nido) bed(l.form.nido, l.form.q)
    if (l.form.med) out.push(...fromCutPieces(cutList(l.form.med)))
  }
  return out
}

/**
 * De dónde sale el despiece: `guardado` lo corrigió y guardó el dueño; `medidas` sale de las medidas de la cotización;
 * `propuesto` es uno estándar (por el tipo de mueble o por su nombre) para revisar y guardar; `vacio` no hay de dónde.
 */
export type ShopSource = 'guardado' | 'medidas' | 'propuesto' | 'vacio'
export type ShopData = { pieces: BPiece[]; hw: Hardware; puertas: number; cajones: number; notes: string[]; source: ShopSource; /** Qué mueble se tomó para proponerlo. */ from?: string }

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
/** Palabra del nombre → mueble de Bases con el que se propone el despiece (el primero que coincide). */
const GUESS: [RegExp, string][] = [
  [/alacena/, 'alacena'], [/fregadero|tarja/, 'coc_fregadero'], [/despensa|torre/, 'torre'], [/cocina|gabinete/, 'cocina'],
  [/closet sencillo/, 'closet_sencillo'], [/closet|vestidor/, 'closet'], [/ropero|armario/, 'ropero'], [/buro|mesa de noche/, 'buro'],
  [/comoda|cajonera/, 'comoda'], [/litera/, 'litera'], [/cabecera/, 'cabecera_buros'], [/cama/, 'cama'], [/librero|estante/, 'librero'],
  [/zapatera/, 'zapatera'], [/tocador/, 'tocador'], [/escritorio/, 'escritorio'], [/panel/, 'panel_tv'], [/centro de entretenimiento/, 'centro_tv'],
  [/tv|tele|pantalla/, 'tv'], [/recepcion/, 'recepcion'], [/mostrador/, 'mostrador'], [/barra|desayunador/, 'barra'], [/mesa de centro/, 'mesa_centro'],
  [/consola|recibidor/, 'consola'], [/carrito/, 'carrito'], [/microondas/, 'portamicro'], [/lavabo|bano/, 'lavabo'], [/planchador/, 'planchador'],
  [/esquinero/, 'esquinero_repisas'], [/repisa/, 'repisa'], [/cubo/, 'cubo'], [/multiusos/, 'multiusos8'], [/puerta/, 'puerta_mueble'],
]
const tplState = (key: string, cfg: QuoterConfig, v: Record<string, number> = {}, n = 1): BaseState | undefined => {
  const t = TEMPLATES.find((x) => x.key === key)
  if (!t) return undefined
  const opts = defaultOpts(cfg, t)
  return { key, values: { ...defaultValues(t), ...v }, opts: { ...opts, iguales: Math.max(1, Math.round(n || 1)) } }
}

/**
 * Despiece estándar para una obra que no trae medidas: por metro lineal sale del tipo de mueble con sus metros;
 * si no, del nombre («closet», «buró»…) con las medidas normales de ese mueble. Es para revisarlo y guardarlo.
 */
export function proposePieces(q: Quote | undefined, title: string, cfg: QuoterConfig): { pieces: BPiece[]; from: string } | undefined {
  const pieces: BPiece[] = []
  const from: string[] = []
  const base = (st: BaseState | undefined, name: string) => { if (!st) return; try { pieces.push(...calcBase(st, cfg).built.pieces); from.push(name) } catch { /* medidas fuera de rango: sin propuesta */ } }
  const form = (f: Pick<QuoterForm, 'type' | 'q' | 'med' | 'simple' | 'base'>) => {
    if (f.base || f.med) return
    const kind = MEASURED_KIND[f.type]
    if (f.type === SIMPLE_KEY) { const s = f.simple; base(tplState('closet_sencillo', cfg, s ? { ancho: s.ancho * 10, alto: s.alto * 10, fondo: s.fondo * 10, tubos: s.tubos, repisas: s.repisas } : {}, f.q), 'Closet sencillo') }
    else if (f.type === DESK_KEY) base(tplState('escritorio', cfg, {}, f.q), 'Escritorio')
    else if (kind) { const d = DEFAULT_SPECS[kind]; const largo = Math.max(30, Math.round((f.q || 1) * 100)); pieces.push(...fromCutPieces(cutList({ ...d, largo }))); from.push(`${largo / 100} m de ${kind === 'bajo' ? 'cocina (bajos)' : kind}`) }
  }
  const s = q?.quoter
  if (s) { form(s); for (const l of s.lines ?? []) form(l.form) }
  if (!pieces.length) {
    const names = [title, q?.title ?? '', s?.desc ?? ''].filter(Boolean)
    const seen = new Set<string>()
    for (const n of names) {
      const hit = GUESS.find(([re]) => re.test(plain(n)))
      if (!hit || seen.has(hit[1])) continue
      seen.add(hit[1])
      base(tplState(hit[1], cfg), TEMPLATES.find((t) => t.key === hit[1])?.name ?? hit[1])
    }
  }
  return pieces.length ? { pieces, from: from.join(' + ') } : undefined
}

/** Todas las piezas y herrajes de la cotización (Bases y despiece de Cotizar). */
export function shopData(q: Quote | undefined, business: Business, job: QuoteJob | undefined = q?.job, title = q?.title ?? ''): ShopData {
  const out = computedShop(q, business)
  if (job?.pieces?.length) return { ...out, pieces: job.pieces, source: 'guardado' }
  if (out.pieces.length) return { ...out, source: 'medidas' }
  const guess = proposePieces(q, title, quoterSettings(business).cfg)
  return guess ? { ...out, pieces: guess.pieces, source: 'propuesto', from: guess.from } : out
}

function computedShop(q: Quote | undefined, business: Business): ShopData {
  const out: ShopData = { pieces: [], hw: { bis: 0, corr: {}, jal: 0, pata: 0, sop: 0, tubo: 0, riel: 0, piston: 0 }, puertas: 0, cajones: 0, notes: [], source: 'vacio' }
  if (!q?.quoter) return out
  const { cfg } = quoterSettings(business)
  for (const b of quoteBases(q, cfg)) {
    const built = calcBase(b, cfg).built
    out.pieces.push(...built.pieces)
    out.puertas += built.puertas
    out.cajones += built.cajones
    out.notes.push(...built.notes)
    for (const k of ['bis', 'jal', 'pata', 'sop', 'tubo', 'riel', 'piston'] as const) out.hw[k] += built.hw[k]
    for (const [l, n] of Object.entries(built.hw.corr)) out.hw.corr[+l] = (out.hw.corr[+l] ?? 0) + n
  }
  out.pieces.push(...extraPieces(q, cfg))
  const cut = q.quoter.cut
  if (cut) {
    const ps = fromCutPieces(cut.pieces)
    out.pieces.push(...ps)
    const count = (re: RegExp) => ps.filter((p) => re.test(p.n)).reduce((a, p) => a + p.q, 0)
    const doors = count(/^Puerta/i), drawerFronts = count(/^(Tapa|Frente) de caj[oó]n/i)
    out.puertas += doors
    out.cajones += drawerFronts
    out.hw.bis += ps.filter((p) => /^Puerta/i.test(p.n) && !/corrediza/i.test(p.n)).reduce((a, p) => a + p.q * hingesFor(p.l), 0)
    out.hw.jal += doors + drawerFronts
    if (drawerFronts) out.hw.corr[450] = (out.hw.corr[450] ?? 0) + drawerFronts
  }
  return out
}

/** Una etiqueta por pieza (1 de N), igual que las que se imprimen. */
export const shopUnits = (q: Quote | undefined, business: Business, job?: QuoteJob, title?: string): Label[] => expandLabels(shopData(q, business, job ?? q?.job, title ?? q?.title ?? '').pieces)

/** Guarda el despiece corregido de la obra (o lo quita, para volver al calculado). El avance por pieza empieza de cero: cambian los números. */
export async function saveJobPieces(jobId: string, pieces: BPiece[] | undefined): Promise<void> {
  const clean = (pieces ?? []).map((p) => ({ ...p, n: p.n.trim(), l: Math.round(Math.max(p.l, p.a)), a: Math.round(Math.min(p.l, p.a)), q: Math.round(p.q) })).filter((p) => p.n && p.l > 0 && p.a > 0 && p.q > 0)
  await updateJob(jobId, { pieces: clean.length ? clean : undefined, pieceState: undefined })
}

// ── Avance por pieza ────────────────────────────────────────────────────────────────────────────────────────────────
export const PIECE_STATES = ['Por cortar', 'Cortada', 'Enchapada', 'Armada'] as const
export const stateOf = (job: QuoteJob, no: number) => Math.min(3, Math.max(0, job.pieceState?.[String(no)] ?? 0))

export async function setPieceState(jobId: string, job: QuoteJob, no: number, state: number): Promise<void> {
  const next = { ...(job.pieceState ?? {}) }
  if (state <= 0) delete next[String(no)]
  else next[String(no)] = Math.min(3, state)
  await updateJob(jobId, { pieceState: Object.keys(next).length ? next : undefined })
}

/** Avanza una pieza un paso (los fondos de 3 mm no se enchapan: de cortada pasan a armada). */
export const nextState = (cur: number, mdf: boolean) => (cur >= 3 ? 3 : mdf && cur === 1 ? 3 : cur + 1)

export function pieceProgress(job: QuoteJob, units: Label[]): { total: number; cut: number; edged: number; built: number; pct: number } {
  let cut = 0, edged = 0, built = 0
  for (const u of units) {
    const s = stateOf(job, u.no)
    if (s >= 1) cut++
    if (s >= 2) edged++
    if (s >= 3) built++
  }
  const total = units.length
  return { total, cut, edged, built, pct: total ? Math.round(((cut + edged + built) / (total * 3)) * 100) : 0 }
}

// ── Modo corte ──────────────────────────────────────────────────────────────────────────────────────────────────────
export type CutStep = { no: number; name: string; l: number; a: number; edges: string; x: number; y: number; w: number; h: number }
/** Un corte en su turno: 1 = seccionar la hoja con la sierra circular; 2 = en la sierra de mesa, dentro de la sección `sec`. */
export type OrderCut = Cut & { stage: 1 | 2; sec?: string }
/** Pedazo de hoja que sale al seccionar (A, B, C…), medido desde la orilla izquierda y de arriba de la hoja. */
export type CutSection = { label: string; x: number; y: number; w: number; h: number; nos: number[] }
export type CutSheet = { kind: 'Tablero' | 'Fondo 3 mm'; index: number; l: number; a: number; usedPct: number; steps: CutStep[]; /** Es un retazo de la obra (no una hoja entera). */ offcut?: boolean; /** Cortes de sierra en orden, cada uno de lado a lado del pedazo que se corta: primero los de seccionar y luego sección por sección. */ cuts: OrderCut[]; /** Secciones de la hoja (vacío si es chica y va directo a la sierra de mesa). */ sections: CutSection[] }
/** Arriba de este largo (mm) la hoja no cabe completa en la sierra de mesa: primero se secciona con la circular. */
export const SECTION_OVER = 1500

/** Un corte dicho con palabras: «a lo largo, a 500 mm de la orilla de arriba (corta 1200 mm)». Con `o`, medido desde la esquina de esa sección. */
export function cutText(c: Cut, o: { x: number; y: number } = { x: 0, y: 0 }): string {
  const vertical = Math.abs(c.x1 - c.x2) < 1
  const len = Math.round(vertical ? Math.abs(c.y2 - c.y1) : Math.abs(c.x2 - c.x1))
  return vertical ? `Atravesado, a ${Math.round(c.x1 - o.x)} mm de la orilla izquierda (corta ${len} mm)` : `A lo largo, a ${Math.round(c.y1 - o.y)} mm de la orilla de arriba (corta ${len} mm)`
}

type Reg = { x0: number; y0: number; x1: number; y1: number }
type Box = { no: number; x: number; y: number; w: number; h: number }
/** Dónde se puede pasar la sierra de orilla a orilla de la región sin partir ninguna pieza (en la orilla final de alguna). */
function splits(r: Reg, ps: Box[], vert: boolean): number[] {
  const lo = vert ? r.x0 : r.y0, hi = vert ? r.x1 : r.y1
  const st = (p: Box) => (vert ? p.x : p.y), en = (p: Box) => (vert ? p.x + p.w : p.y + p.h)
  return [...new Set(ps.map((p) => Math.round(en(p) * 2) / 2))].sort((a, b) => a - b)
    .filter((c) => c > lo + 0.5 && c < hi - 0.5 && ps.every((p) => en(p) <= c + 0.5 || st(p) >= c - 0.5))
}
const lineAt = (r: Reg, vert: boolean, c: number): Cut => (vert ? { x1: c, y1: r.y0, x2: c, y2: r.y1 } : { x1: r.x0, y1: c, x2: r.x1, y2: c })
/** Los pedazos que quedan al pasar los cortes `cs` (cada uno se come `k` mm de sierra). */
function strips(r: Reg, ps: Box[], vert: boolean, cs: number[], k: number): { r: Reg; ps: Box[] }[] {
  const out: { r: Reg; ps: Box[] }[] = []
  let s = vert ? r.x0 : r.y0
  for (const b of [...cs, vert ? r.x1 : r.y1]) {
    const a = s
    if (b > a + 0.5) out.push({ r: vert ? { ...r, x0: a, x1: b } : { ...r, y0: a, y1: b }, ps: ps.filter((p) => { const m = vert ? p.x + p.w / 2 : p.y + p.h / 2; return m >= a && m <= b }) })
    s = b + k
  }
  return out
}
/** Orden de la sierra de mesa en una región: todos los cortes paralelos de una vez, luego cada tira con cortes al revés. */
function walk(r: Reg, ps: Box[], vert: boolean, k: number, out: Cut[]): boolean {
  if (!ps.length) return true
  let cs = splits(r, ps, vert)
  if (!cs.length) { vert = !vert; cs = splits(r, ps, vert) }
  if (!cs.length) return ps.length === 1
  for (const c of cs) out.push(lineAt(r, vert, c))
  return strips(r, ps, vert, cs, k).every((s) => walk(s.r, s.ps, !vert, k, out))
}

/**
 * Orden de corte como en el taller: si la hoja es grande, primero se secciona con la sierra circular (cortes atravesados,
 * de orilla a orilla, p. ej. a 1800 mm para un multiusos) y luego cada sección se corta en la sierra de mesa con su orden.
 * Si las piezas no salen con cortes de guillotina, se quedan los cortes del acomodo tal cual.
 */
export function sectionCuts(l: number, a: number, steps: Pick<CutStep, 'no' | 'x' | 'y' | 'w' | 'h'>[], k: number, fallback: Cut[] = []): { cuts: OrderCut[]; sections: CutSection[] } {
  const ps: Box[] = steps.map(({ no, x, y, w, h }) => ({ no, x, y, w, h }))
  const root: Reg = { x0: 0, y0: 0, x1: l, y1: a }
  if (Math.max(l, a) > SECTION_OVER) {
    let vert = l >= a
    let cs = splits(root, ps, vert)
    if (!cs.length) { vert = !vert; cs = splits(root, ps, vert) }
    if (cs.length) {
      const cuts: OrderCut[] = cs.map((c) => ({ ...lineAt(root, vert, c), stage: 1 }))
      const sections: CutSection[] = []
      let ok = true
      for (const s of strips(root, ps, vert, cs, k)) {
        if (!s.ps.length) continue
        const label = String.fromCharCode(65 + sections.length)
        sections.push({ label, x: s.r.x0, y: s.r.y0, w: s.r.x1 - s.r.x0, h: s.r.y1 - s.r.y0, nos: s.ps.map((p) => p.no).sort((m, n) => m - n) })
        const out: Cut[] = []
        if (!walk(s.r, s.ps, !vert, k, out)) ok = false
        cuts.push(...out.map((c) => ({ ...c, stage: 2 as const, sec: label })))
      }
      if (ok) return { cuts, sections }
    }
  }
  const out: Cut[] = []
  const first = fallback[0]
  const vert = first ? Math.abs(first.x1 - first.x2) < 1 : l < a
  if (walk(root, ps, vert, k, out)) return { cuts: out.map((c) => ({ ...c, stage: 2 })), sections: [] }
  return { cuts: fallback.map((c) => ({ ...c, stage: 2 })), sections: [] }
}
export type JobOffcut = NonNullable<QuoteJob['useOffcuts']>[number]

/** Hojas en orden, y en cada una sus piezas de mayor a menor (primero los cortes largos). */
export function cutPlan(q: Quote | undefined, business: Business, job?: QuoteJob, title?: string): { sheets: CutSheet[]; tooBig: Label[] } {
  const units = shopUnits(q, business, job, title)
  const { cfg } = quoterSettings(business)
  const one: BPiece[] = units.map((u) => ({ n: u.name, l: u.l, a: u.a, q: 1, e: '----', mdf: u.mdf }))
  const sheets: CutSheet[] = []
  const tooBig: Label[] = []
  const j = job ?? q?.job
  const veta = j?.rotate != null ? !j.rotate : !!q?.quoter?.base?.opts.veta
  const chosen = j?.useOffcuts ?? []
  const dir = j?.cutDir ?? 'auto'
  // Cortes de guillotina (de orilla a orilla, como salen en la sierra): primero se llenan los retazos escogidos y lo demás va en hojas enteras.
  const run = (kind: CutSheet['kind'], idx: number[], spec: { l: number; a: number; sierra: number; refile: number }) => {
    if (!idx.length) return
    const stock = chosen.filter((o) => (o.kind === 'fondo') === (kind === 'Fondo 3 mm')).map((o) => ({ l: o.l, a: o.a, q: 1 }))
    const lay = optimize(one, idx, spec, veta, true, { dir, stock, stockRefile: 0 })
    let whole = 0, off = 0
    lay.sheets.forEach((s, i) => {
      const l = s.size?.l ?? spec.l, a = s.size?.a ?? spec.a
      const steps = [...s.placed].sort((m, n) => n.w * n.h - m.w * m.h).map((p) => ({ no: units[p.i].no, name: units[p.i].name, l: units[p.i].l, a: units[p.i].a, edges: units[p.i].edges, x: p.x, y: p.y, w: p.w, h: p.h }))
      sheets.push({ kind, index: s.size ? ++off : ++whole, l, a, usedPct: s.usedPct, ...(s.size && { offcut: true }), steps, ...sectionCuts(l, a, steps, spec.sierra, lay.cuts[i] ?? []) })
    })
    for (const i of lay.tooBig) tooBig.push(units[i])
  }
  run('Tablero', one.flatMap((p, i) => (p.mdf ? [] : [i])), sheetOf(cfg))
  run('Fondo 3 mm', one.flatMap((p, i) => (p.mdf ? [i] : [])), { l: MDF_SHEET.l, a: MDF_SHEET.a, sierra: cfg.sierra, refile: 0 })
  return { sheets, tooBig }
}

/** Las hojas ya acomodadas (de un solo tamaño) en un archivo .sct, con cada pieza donde la puso la app. */
function sheetsToSct(list: CutSheet[], size: { l: number; a: number }, refile: number, veta: boolean, mdf: boolean): string {
  const pieces: BPiece[] = []
  const key = new Map<string, number>()
  const lay: Layout = { tooBig: [], sheets: list.map((sh) => ({ usedPct: sh.usedPct, free: [], placed: sh.steps.map((st) => {
    const name = st.name.replace(/ \(\d+ de \d+\)$/, '')
    const k = `${name}|${st.l}|${st.a}`
    let i = key.get(k)
    if (i == null) { i = pieces.length; key.set(k, i); pieces.push({ n: name, l: st.l, a: st.a, q: 0, e: '----', ...(mdf && { mdf: true }) }) }
    pieces[i].q++
    return { i, x: st.x, y: st.y, w: st.w, h: st.h, rot: st.w !== st.l }
  }) })) }
  return writeSct(pieces, lay, pieces.map((_, i) => i), size, refile, veta)
}

/**
 * El despiece de la obra tal cual (con lo corregido a mano) para SketchCut PRO: un archivo con las hojas enteras y uno
 * por cada retazo escogido (el retazo va como «hoja» con las piezas que la app le puso), para mandarlos juntos.
 * `fondo`: solo los fondos de 3 mm. Lista vacía si no hay piezas de ese material.
 */
export function jobSketchCut(q: Quote | undefined, business: Business, job?: QuoteJob, title?: string, fondo = false, base = 'obra'): { name: string; text: string }[] {
  const j = job ?? q?.job
  const { cfg } = quoterSettings(business)
  const veta = fondo ? false : j?.rotate != null ? !j.rotate : !!q?.quoter?.base?.opts.veta
  const kind: CutSheet['kind'] = fondo ? 'Fondo 3 mm' : 'Tablero'
  const sheets = cutPlan(q, business, j, title).sheets.filter((s) => s.kind === kind && s.steps.length)
  const whole = sheets.filter((s) => !s.offcut)
  const out: { name: string; text: string }[] = []
  const tag = fondo ? '-fondos' : ''
  if (whole.length) out.push({ name: `${base}${tag}.sct`, text: sheetsToSct(whole, fondo ? MDF_SHEET : { l: cfg.hojaL, a: cfg.hojaA }, fondo ? 0 : cfg.refile, veta, fondo) })
  sheets.filter((s) => s.offcut).forEach((s, n) => out.push({ name: `${base}${tag}-retazo-${n + 1}-${Math.round(s.l) / 10}x${Math.round(s.a) / 10}cm.sct`, text: sheetsToSct([s], { l: s.l, a: s.a }, 0, veta, fondo) }))
  return out
}

// ── Plano de perforaciones ──────────────────────────────────────────────────────────────────────────────────────────
export type Hole = { x: number; y: number; d: number; label: string }
export type DrillPlan = { name: string; l: number; a: number; q: number; holes: Hole[]; notes: string[] }

/** Dónde van las cazoletas en una puerta de alto `h`: a 100 mm de cada extremo y las demás repartidas. */
export function hingePositions(h: number): number[] {
  const n = hingesFor(h)
  const first = Math.min(100, h / 4)
  return Array.from({ length: n }, (_, i) => Math.round(first + (i * (h - 2 * first)) / (n - 1)))
}

/** Centro de la cazoleta de 35 mm desde el canto de la puerta (deja 4 a 5 mm de borde). */
export const CUP_CENTER = 22
/** Línea de tornillos de bases de bisagra y correderas desde el frente del lateral (sistema 32). */
export const LINE_37 = 37

export function drillPlans(pieces: BPiece[]): DrillPlan[] {
  const out: DrillPlan[] = []
  const doorHeights = [...new Set(pieces.filter((p) => /^Puerta/i.test(p.n) && !/corrediza/i.test(p.n)).map((p) => p.l))]
  for (const p of pieces) {
    if (p.mdf) continue
    const n = p.n
    if (/^Puerta/i.test(n) && !/corrediza/i.test(n)) {
      const ys = hingePositions(p.l)
      out.push({ name: n, l: p.l, a: p.a, q: p.q, holes: ys.map((y) => ({ x: y, y: CUP_CENTER, d: 35, label: `${y}` })), notes: [`${ys.length} cazoletas de 35 mm, a 12.5 mm de profundidad, con el centro a ${CUP_CENTER} mm del canto.`, `Desde arriba: ${ys.join(', ')} mm.`, 'Jaladera del lado contrario, a la altura que acostumbres (normal: a 60 mm de la orilla).'] })
    } else if (/^(Tapa de caj[oó]n|Frente de caj[oó]n)/i.test(n)) {
      out.push({ name: n, l: p.l, a: p.a, q: p.q, holes: [{ x: p.l / 2 - 48, y: p.a / 2, d: 5, label: '' }, { x: p.l / 2 + 48, y: p.a / 2, d: 5, label: '' }], notes: ['Jaladera al centro: dos barrenos de 5 mm separados 96 mm (o lo que mida tu jaladera).', 'La tapa se fija desde dentro del cajón con 4 tornillos de 30 mm.'] })
    } else if (/^Lateral de caj[oó]n/i.test(n)) {
      out.push({ name: n, l: p.l, a: p.a, q: p.q, holes: [35, p.l / 2, p.l - 35].map((x) => ({ x, y: p.a / 2, d: 4, label: '' })), notes: ['Corredera al centro del alto, al ras del frente del lateral.', p.ranura ? 'Ranura de 4 × 8 mm a 18 mm del borde de abajo para el fondo.' : 'Fondo clavado por abajo.'] })
    } else if (/^Lateral|^Vertical|^Divisi[oó]n/i.test(n)) {
      const holes: Hole[] = []
      const notes = [`Línea de herrajes a ${LINE_37} mm del canto del frente (bases de bisagra y correderas).`]
      const h = doorHeights.find((d) => Math.abs(d - p.l) <= 160)
      if (h) {
        const off = Math.round((p.l - h) / 2)
        for (const y of hingePositions(h)) holes.push({ x: y + off, y: LINE_37, d: 5, label: `${y + off}` })
        notes.push(`Bases de bisagra a la misma altura que las cazoletas de la puerta (${holes.map((x) => x.label).join(', ')} mm desde arriba).`)
      }
      notes.push('Tornillos de armado de 4 × 50 a 50 mm de cada orilla y uno al centro si el fondo pasa de 400 mm; barreno guía de 3 mm.', 'Repisas movibles: barrenos de 5 mm a 50 mm del frente y de atrás, cada 32 mm.')
      out.push({ name: n, l: p.l, a: p.a, q: p.q, holes, notes })
    } else if (/^Repisa/i.test(n)) {
      out.push({ name: n, l: p.l, a: p.a, q: p.q, holes: [], notes: ['Fija: 2 tornillos de 4 × 50 por lado (o 2 ángulos por lado). Movible: 4 soportes de 5 mm.'] })
    }
  }
  // Las piezas iguales se juntan.
  const merged = new Map<string, DrillPlan>()
  for (const d of out) {
    const k = `${d.name}|${d.l}|${d.a}`
    const cur = merged.get(k)
    if (cur) cur.q += d.q
    else merged.set(k, { ...d })
  }
  return [...merged.values()]
}

// ── Hoja de armado ──────────────────────────────────────────────────────────────────────────────────────────────────
export type AssemblyStep = { title: string; text: string; pieces: string[]; hardware: string[] }

export function assemblySteps(d: ShopData): AssemblyStep[] {
  const group = (re: RegExp) => {
    const m = new Map<string, number>()
    for (const p of d.pieces) if (re.test(p.n)) m.set(p.n, (m.get(p.n) ?? 0) + p.q)
    return [...m].map(([n, q]) => `${q} × ${n}`)
  }
  const steps: AssemblyStep[] = []
  const add = (title: string, text: string, pieces: string[] = [], hardware: string[] = [], always = false) => { if (always || pieces.length || hardware.length) steps.push({ title, text, pieces, hardware }) }
  const pares = Object.entries(d.hw.corr)
  const box = group(/^(Lateral(?! de caj)|Base|Techo|Amarre|Travesa[ñn]o|Cubierta|Tablero)/i)
  add('Revisa y separa', 'Junta las piezas por etiqueta y revisa que no falte ninguna. Marca cuál es el frente de cada lateral.', [], [], true)
  add('Perfora antes de armar', 'Haz cazoletas, bases de bisagra, línea de correderas y barrenos de repisas con las piezas todavía sueltas (ve el plano de perforaciones).', [], d.hw.bis ? [`${d.hw.bis} bisagras`] : [], d.hw.bis > 0 || pares.length > 0)
  add('Arma la caja', 'Une laterales con base y techo o amarres. Tornillo de 4 × 50 con barreno guía; revisa escuadra en cada esquina.', box, ['Tornillos 4 × 50'])
  add('Zoclo y apoyos', 'Fija el zoclo o las patas con el mueble acostado.', group(/^(Zoclo|Pata)/i), d.hw.pata ? [`${d.hw.pata} patas niveladoras`] : [])
  add('Divisiones y repisas fijas', 'Mide desde abajo en los dos lados para que queden a nivel.', group(/^(Divisi[oó]n|Vertical|Repisa|Entrepa[ñn]o|Maletero)/i), d.hw.sop ? [`${d.hw.sop} soportes`] : [])
  add('Fondo', 'Antes de clavar, mide las dos diagonales: si miden igual, el mueble está a escuadra. Clavo o grapa cada 12 cm.', group(/^(Fondo(?! de caj)|Respaldo|Panel trasero)/i), ['Clavos o grapas'])
  add('Cajones', 'Arma cada cajón (laterales, frente y contrafrente, fondo en su ranura) y revisa escuadra. Atornilla las correderas al mueble y al cajón, y al final la tapa con 2 mm de luz.', group(/caj[oó]n/i), pares.map(([l, n]) => `${n} pares de correderas de ${l} mm`))
  add('Puertas', 'Mete las bisagras en sus cazoletas, cuelga la puerta y ajusta: tornillo de enfrente = izquierda/derecha, el de atrás = adentro/afuera, la base = arriba/abajo. Deja 3 mm de luz pareja.', group(/^Puerta/i), [...(d.hw.bis ? [`${d.hw.bis} bisagras`] : []), ...(d.hw.riel ? [`${d.hw.riel} m de riel`] : []), ...(d.hw.piston ? [`${d.hw.piston} pistones`] : [])])
  add('Jaladeras y tubos', 'Usa una plantilla para que todas las jaladeras queden a la misma altura.', [], [...(d.hw.jal ? [`${d.hw.jal} jaladeras`] : []), ...(d.hw.tubo ? [`${Math.round(d.hw.tubo * 10) / 10} m de tubo`] : [])])
  add('Revisión final', 'Puertas alineadas, cajones corren suave, cantos sin rebabas, tapa tornillos puestos y mueble limpio por dentro y por fuera.', [], [], true)
  return steps
}

// ── Peso ────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Kilos por metro cúbico de cada tablero. */
export const DENSITY = { melamina: 680, mdf: 750, madera: 520 } as const

/** Peso aproximado del mueble (tablero y fondos; los herrajes suman como 5 %). */
export function furnitureWeight(pieces: BPiece[], esp: number, tablero: keyof typeof DENSITY = 'melamina'): { kg: number; people: number } {
  let kg = 0
  for (const p of pieces) kg += ((p.l * p.a * p.q) / 1e6) * (p.mdf ? 0.003 * 800 : (esp / 1000) * DENSITY[tablero])
  kg = Math.round(kg * 1.05)
  return { kg, people: kg <= 25 ? 1 : kg <= 55 ? 2 : kg <= 90 ? 3 : 4 }
}
