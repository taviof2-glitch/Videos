// Taller de la obra: las piezas del despiece una por una (con su número de etiqueta), su avance (cortada, enchapada,
// armada), el orden de corte hoja por hoja, el plano de perforaciones y la hoja de armado. Todo en mm.
import { calcBase, defaultOpts, defaultValues, hingesFor, MDF_SHEET, sheetOf, TEMPLATES, writeSct, type BaseState, type BPiece, type Layout, type Hardware, type Sheet, type SheetSpec } from './bases'
import { sellarBase, sellarSpec } from './carpentry'
import { mutateJob } from './jobs'
import { expandLabels, fromCutPieces, type Label } from './labels'
import { cutList, deFabrica, hojaDe, lectorPlan, type LectorPlan } from './cutlist'
import { optimize, usefulOffcuts, type Cut, type OptLayout } from './cutOptimizer'
import { nido } from './nido'
import { BOTTOM_RE, SHELF_RE, SIDE_RE } from './pieceNames'
import { pieceCodes } from './standards'
import { conRegla, cutSpecOf, formCut, tablasPieces, DESK_KEY, MEASURED_KIND, NIDO_KEY, quoterSettings, RECEPTION_KEY, receptionState, SIMPLE_KEY, type QuoterConfig, type QuoterForm } from './quoter'
import { planSheets, sawSteps, type PlanOpts, type SawStep, type SheetPlan } from './sheetPlan'
import type { Business, Quote, QuoteJob, QuoterSnapshot } from './types'

/** Los muebles de Bases que trae una cotización (suelto, barra de recepción y partidas). */
export function quoteBases(q: Quote, cfg: QuoterConfig): BaseState[] {
  const s = q.quoter
  if (!s) return []
  const out: BaseState[] = []
  if (s.base) out.push(s.base)
  if (s.type === RECEPTION_KEY && s.recep) out.push(receptionState(s.recep, cfg, s.q, s.suave, s.tv))
  for (const p of s.parts ?? []) if (p.base) out.push(p.base)
  // Los otros productos de la misma cotización.
  for (const l of s.lines ?? []) {
    if (l.form.base) out.push(l.form.base)
    if (l.form.type === RECEPTION_KEY && l.form.recep) out.push(receptionState(l.form.recep, cfg, l.form.q, l.form.suave, l.form.tv))
    for (const p of l.form.parts ?? []) if (p.base) out.push(p.base)
  }
  return out
}

const sets = (ps: BPiece[], n: number) => ps.map((p) => ({ ...p, q: p.q * Math.max(1, Math.round(n || 1)) }))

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
    if (l.form.tablas) out.push(...sets(tablasPieces(l.form.tablas), l.form.q))
  }
  // Tablas de melamina: la cantidad del cotizador son juegos iguales.
  if (s.tablas) out.push(...sets(tablasPieces(s.tablas), s.q))
  return out
}

/** Los demás productos con medidas propias que no van en `extraPieces`: escritorio a la medida y clóset sencillo. */
function lineasSueltas(q: Quote, business: Business): BPiece[] {
  const { cfg, types } = quoterSettings(business)
  return (q.quoter?.lines ?? []).flatMap((l) => {
    const spec = l.form.type === DESK_KEY ? cutSpecOf(types, l.form, cfg.esp) : undefined
    if (spec) return sets(fromCutPieces(cutList(spec)), l.form.q)
    const s = l.form.type === SIMPLE_KEY && !types[SIMPLE_KEY] ? l.form.simple : undefined
    const st = s && tplState('closet_sencillo', cfg, { ancho: s.ancho * 10, alto: s.alto * 10, fondo: s.fondo * 10, tubos: s.tubos, repisas: s.repisas }, l.form.q)
    return st ? calcBase(l.form.tv ? sellarBase(st) : st, cfg).built.pieces : []
  })
}

/**
 * Las hojas nuevas que hay que comprar para una cotización u obra, del mismo acomodo con que se corta: todos sus productos
 * juntos, con el acomodo guardado y sin contar los retazos escogidos. Vacío si no hay despiece con medidas.
 */
export function newSheets(q: Quote, business: Business): { name: string; qty: number; unit: string }[] {
  const s = q.quoter
  if (!s) return []
  const d = shopData(q, business)
  if (!d.pieces.length || d.source === 'propuesto') return []
  const { cfg } = quoterSettings(business)
  const { sheets, tooBig, hoja, veta } = cutPlan(q, business, q.job)
  const out: { name: string; qty: number; unit: string }[] = []
  const add = (name: string, qty: number) => { if (qty > 0) out.push({ name, qty, unit: 'hojas' }) }
  const medida = (l: number, a: number) => `${(l / 1000).toFixed(2)} × ${(a / 1000).toFixed(2)} m`
  // Un grupo por tablero distinto: la melamina no se corta de la misma hoja que el MDF.
  const grupos = new Map<string, { name: string; pieces: BPiece[] }>()
  const junta = (tablero: string, esp: number, name: string, pieces: BPiece[]) => {
    const k = `${tablero}|${esp}`, g = grupos.get(k)
    if (g) g.pieces.push(...pieces); else grupos.set(k, { name, pieces: [...pieces] })
  }
  if (s.cut) junta('melamina', s.cut.spec.grosor, `Hoja de melamina de ${s.cut.spec.grosor} mm (${medida(hoja.l, hoja.a)})`, fromCutPieces(s.cut.pieces))
  for (const b of quoteBases(q, cfg)) {
    const t = b.opts.tablero ?? 'melamina', esp = b.opts.esp
    junta(t, esp, t === 'mdf' ? `Hoja de MDF de ${esp} mm` : t === 'madera' ? `Tablero de madera de ${esp} mm` : `Hoja de melamina de ${esp} mm`, calcBase(b, cfg).built.pieces)
  }
  const resto = d.source === 'medidas' ? [...extraPieces(q, cfg), ...(llevaSueltas(q.job) ? lineasSueltas(q, business) : [])] : []
  const camas = [s, ...(s.lines ?? []).map((l) => l.form)].filter((f) => f.type === NIDO_KEY && f.nido)
  if (resto.length) {
    const m = camas.length ? camas[0].nido!.material ?? 'melamina' : 'melamina'
    junta(m, cfg.esp, m === 'mdf' ? `Hoja de MDF de ${cfg.esp} mm` : m === 'melamina' ? `Hoja de melamina de ${cfg.esp} mm` : `Hoja de triplay de ${cfg.esp} mm`, resto)
  }
  const nuevas = (k: CutSheet['kind']) => sheets.filter((x) => x.kind === k && !x.offcut).length
  const list = [...grupos.values()].filter((g) => g.pieces.some((p) => !p.mdf))
  if (list.length <= 1 || d.source === 'guardado') add(list[0]?.name ?? `Hoja de melamina de ${cfg.esp} mm`, nuevas('Tablero') + tooBig.filter((u) => !u.mdf).length)
  else for (const g of list) { const p = lectorPlan(g.pieces, g.pieces.flatMap((x, i) => (x.mdf ? [] : [i])), hoja, { veta })(); add(g.name, p.sheets.length + p.tooBig.length) }
  add(s.cut ? `Hoja de fondo de 3 mm (${medida(MDF_SHEET.l, MDF_SHEET.a)})` : 'Hoja de fondo de 3 mm', nuevas('Fondo 3 mm'))
  return out
}

/**
 * De dónde sale el despiece: `guardado` lo corrigió y guardó el dueño; `medidas` sale de las medidas de la cotización;
 * `propuesto` es uno estándar (por el tipo de mueble o por su nombre) para revisar y guardar; `vacio` no hay de dónde.
 */
export type ShopSource = 'guardado' | 'medidas' | 'propuesto' | 'vacio'
export type ShopData = { pieces: BPiece[]; hw: Hardware; puertas: number; cajones: number; notes: string[]; source: ShopSource; /** Qué mueble se tomó para proponerlo. */ from?: string; /** El acomodo que se está viendo, para guardarlo con la primera marca. */ acomodo?: () => QuoteJob['sheetPlan'] }

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
/** Palabra del nombre → mueble de Bases con el que se propone el despiece (el primero que coincide). */
const GUESS: [RegExp, string][] = [
  [/alacena/, 'alacena'], [/fregadero|tarja/, 'coc_fregadero'], [/despensa|torre/, 'torre'], [/cocina|gabinete/, 'cocina'],
  [/closet sencillo/, 'closet_sencillo'], [/closet|vestidor/, 'closet'], [/ropero|armario/, 'ropero'], [/buro|mesa de noche/, 'buro'],
  [/comoda|cajonera/, 'comoda'], [/litera/, 'litera'], [/cabecera/, 'cabecera_buros'], [/cama/, 'cama'], [/librero|estante/, 'librero'],
  [/zapatera/, 'zapatera'], [/tocador/, 'tocador'], [/escritorio/, 'escritorio'], [/panel/, 'panel_tv'], [/centro de entretenimiento/, 'centro_tv'],
  [/tv|tele|pantalla/, 'tv'], [/recepcion/, 'recepcion'], [/mostrador/, 'mostrador'], [/barra|desayunador/, 'barra'], [/mesa de centro/, 'mesa_centro'],
  [/consola|recibidor/, 'consola'], [/carrito/, 'carrito'], [/microondas/, 'portamicro'], [/vanity.*maquillaje|maquillaje/, 'vanity_maquillaje'], [/(vanity|lavabo|bano).*flotad/, 'vanity_flotado'], [/vanity|lavabo|bano/, 'vanity'], [/planchador/, 'planchador'],
  [/cafetera|coffee/, 'coffee_bar'], [/gamer/, 'escritorio_gamer'], [/cambiador/, 'cambiador'], [/manicure|unas/, 'mesa_manicure'], [/barber|estetica/, 'estacion_barberia'], [/cava|botellero/, 'cava'], [/basura/, 'bote_basura'],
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
 * `nuevas`: con las piezas corregidas. Una obra que ya tiene marcas pide las de siempre, para que cada marca siga en su pieza.
 */
export function proposePieces(q: Quote | undefined, title: string, cfg: QuoterConfig, nuevas = true): { pieces: BPiece[]; from: string; hw: Hardware; puertas: number; cajones: number; notes: string[] } | undefined {
  const pieces: BPiece[] = []
  const from: string[] = []
  // Los herrajes, puertas, cajones y notas del mueble propuesto también cuentan (para la lista de material y el armado).
  const more = { hw: { bis: 0, corr: {} as Record<number, number>, jal: 0, pata: 0, sop: 0, tubo: 0, riel: 0, piston: 0 }, puertas: 0, cajones: 0, notes: [] as string[] }
  const base = (st: BaseState | undefined, name: string) => {
    if (!st) return
    try {
      const b = calcBase(nuevas ? sellarBase(st) : st, cfg).built
      pieces.push(...b.pieces); from.push(name)
      more.puertas += b.puertas; more.cajones += b.cajones; more.notes.push(...b.notes)
      for (const k of ['bis', 'jal', 'pata', 'sop', 'tubo', 'riel', 'piston'] as const) more.hw[k] += b.hw[k]
      for (const [l, n] of Object.entries(b.hw.corr)) more.hw.corr[+l] = (more.hw.corr[+l] ?? 0) + n
    } catch { /* medidas fuera de rango: sin propuesta */ }
  }
  const form = (f: Pick<QuoterForm, 'type' | 'q' | 'med' | 'simple' | 'base' | 'tv'>) => {
    if (f.base || f.med) return
    const kind = MEASURED_KIND[f.type]
    if (f.type === SIMPLE_KEY) { const s = f.simple; base(tplState('closet_sencillo', cfg, s ? { ancho: s.ancho * 10, alto: s.alto * 10, fondo: s.fondo * 10, tubos: s.tubos, repisas: s.repisas } : {}, f.q), 'Closet sencillo') }
    else if (f.type === DESK_KEY) base(tplState('escritorio', cfg, {}, f.q), 'Escritorio')
    else if (kind) { const d = deFabrica(kind, f.tv); const largo = Math.max(30, Math.round((f.q || 1) * 100)); const spec = { ...d, largo }; pieces.push(...fromCutPieces(cutList(nuevas ? sellarSpec(spec) : spec))); from.push(`${largo / 100} m de ${kind === 'bajo' ? 'cocina (bajos)' : kind}`) }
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
  return pieces.length ? { pieces, from: from.join(' + '), ...more } : undefined
}

/** Si la obra ya tiene avance guardado por número de pieza o por paso del armado. */
export const hasMarks = (job?: QuoteJob) => !!job && (Object.keys(job.pieceState ?? {}).length > 0 || !!job.assemblyDone?.length)

/** Una obra empezada antes de que contaran las piezas de `lineasSueltas` sigue sin ellas; las demás las llevan, con marcas o sin ellas. */
const llevaSueltas = (job?: QuoteJob) => !hasMarks(job) || !!job?.conSueltas

/** Todas las piezas y herrajes de la cotización (Bases y despiece de Cotizar). */
export function shopData(q: Quote | undefined, business: Business, job: QuoteJob | undefined = q?.job, title = q?.title ?? ''): ShopData {
  const d = shopPieces(q, business, job, title)
  // Se calcula solo si hace falta guardarlo.
  return Object.defineProperty(d, 'acomodo', { value: () => planToKeep(q, business, job, d.pieces), enumerable: false })
}

function shopPieces(q: Quote | undefined, business: Business, job: QuoteJob | undefined, title: string): ShopData {
  const out = computedShop(q, business)
  // Los escritorios y clósets sencillos que van como «otro producto» también se cortan. Una obra con marcas no cambia de piezas.
  if (q && out.pieces.length && llevaSueltas(job)) out.pieces.push(...lineasSueltas(q, business))
  if (job?.pieces?.length && !job.piecesAuto) return { ...out, pieces: job.pieces, source: 'guardado' }
  if (out.pieces.length) return { ...out, ...(job?.pieces?.length && { pieces: job.pieces }), source: 'medidas' }
  // Una obra de antes con piezas ya marcadas sigue con las de siempre: las marcas van por número de pieza.
  const guess = proposePieces(q, title, quoterSettings(business).cfg, !!job?.piecesAuto || !hasMarks(job))
  if (!guess && job?.pieces?.length) return { ...out, pieces: job.pieces, source: 'guardado' }
  return guess ? { ...out, pieces: job?.pieces?.length ? job.pieces : guess.pieces, hw: guess.hw, puertas: guess.puertas, cajones: guess.cajones, notes: guess.notes, source: 'propuesto', from: guess.from } : out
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

/** Las piezas de lo que está en el cotizador ahora mismo (sin guardar), para mandarlas al despiece. */
export function formPieces(business: Business, f0: QuoterForm, lines: QuoterSnapshot['lines'], cutPrefs: Parameters<typeof formCut>[2], title: string): ShopData {
  const { types, cfg } = quoterSettings(business)
  // Igual que al guardarla: con la regla de corredizas del taller.
  const f = f0.med ? { ...f0, med: conRegla({ ...f0.med, ...(f0.tv && { tv: f0.tv }) }, cfg) } : f0
  const cut = formCut(types, f, cutPrefs)
  const quoter = { ...f, ...(lines?.length && { lines }), ...(cut && { cut }) } as unknown as QuoterSnapshot
  return shopData({ title, quoter } as Quote, business, undefined, title)
}

/** Una etiqueta por pieza (1 de N), igual que las que se imprimen. */
export const shopUnits = (q: Quote | undefined, business: Business, job?: QuoteJob, title?: string): Label[] => expandLabels(shopData(q, business, job ?? q?.job, title ?? q?.title ?? '').pieces)

/** Guarda el despiece corregido de la obra (o lo quita, para volver al calculado). El avance por pieza empieza de cero: cambian los números. */
export async function saveJobPieces(jobId: string, pieces: BPiece[] | undefined): Promise<void> {
  const clean = (pieces ?? []).map((p) => ({ ...p, n: p.n.trim(), l: Math.round(p.fiel ? p.l : Math.max(p.l, p.a)), a: Math.round(p.fiel ? p.a : Math.min(p.l, p.a)), q: Math.round(p.q) })).filter((p) => p.n && p.l > 0 && p.a > 0 && p.q > 0)
  await mutateJob(jobId, (job) => {
    const { pieces: _p, piecesAuto: _a, pieceState: _s, assemblyDone: _d, sheetPlan: _h, conSueltas: _c, ...rest } = job
    return { ...rest, ...(clean.length && { pieces: clean }) }
  })
}

// ── Avance por pieza ────────────────────────────────────────────────────────────────────────────────────────────────
export const PIECE_STATES = ['Por cortar', 'Cortada', 'Enchapada', 'Armada'] as const
export const stateOf = (job: QuoteJob, no: number) => Math.min(3, Math.max(0, job.pieceState?.[String(no)] ?? 0))

/**
 * La primera marca de un despiece propuesto guarda sus piezas en la obra: así los números ya no se mueven aunque después
 * cambie la plantilla. Con marcas de antes no se guarda nada: esa obra sigue con la plantilla de siempre.
 */
function keepPieces(job: QuoteJob, data?: ShopData): QuoteJob {
  if (data?.source !== 'propuesto' || !data.pieces.length || job.pieces?.length || hasMarks(job)) return job
  return { ...job, pieces: data.pieces, piecesAuto: true }
}

/** La primera marca también guarda el acomodo que se está viendo y con qué piezas se empezó: desde ahí la obra ya no se mueve sola. */
function keepPlan(job: QuoteJob, data?: ShopData): QuoteJob {
  if (hasMarks(job)) return job
  const sheetPlan = data?.acomodo?.()
  return { ...job, conSueltas: true, ...(sheetPlan && { sheetPlan }) }
}

/**
 * Marca el avance de una pieza sobre lo guardado en ese momento: dos toques seguidos en piezas distintas no se pisan.
 * `data` es el despiece que se está viendo (`shopData`): si es propuesto, se queda guardado con la primera marca.
 */
export async function setPieceState(jobId: string, no: number, state: number, data?: ShopData): Promise<void> {
  await mutateJob(jobId, (job0) => {
    const { pieceState, ...rest } = keepPlan(keepPieces(job0, data), data)
    const next = { ...(pieceState ?? {}) }
    if (state <= 0) delete next[String(no)]
    else next[String(no)] = Math.min(3, state)
    return { ...rest, ...(Object.keys(next).length && { pieceState: next }) }
  })
}

/** Palomea o despalomea un paso del armado sobre lo guardado en ese momento, para que no se pierda al cambiar de pestaña. */
export async function toggleAssemblyStep(jobId: string, step: number, data?: ShopData): Promise<void> {
  await mutateJob(jobId, (job0) => {
    const { assemblyDone, ...rest } = keepPlan(keepPieces(job0, data), data)
    const cur = assemblyDone ?? []
    const next = cur.includes(step) ? cur.filter((x) => x !== step) : [...cur, step].sort((a, b) => a - b)
    return { ...rest, ...(next.length && { assemblyDone: next }) }
  })
}

/**
 * Lo que se entendió en manos libres. Solo palabras completas: «ya» suelto no cuenta, porque «raya», «vaya» o
 * «ya casi» marcaban la pieza como cortada. (No se usa \b: en JavaScript no entiende letras con acento.)
 */
export function voiceCommand(heard: string): 'listo' | 'atras' | undefined {
  const t = ` ${heard.toLowerCase().replace(/[.,;:!¡?¿]/g, ' ').replace(/\s+/g, ' ').trim()} `
  if (/ (listo|lista|siguiente|cortada|ya qued[oó]|ya est[aá]) /.test(t)) return 'listo'
  if (/ (atr[aá]s|anterior|regresa) /.test(t)) return 'atras'
  return undefined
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
export type OrderCut = Cut & { stage: 1 | 2; sec?: string; /** De dónde se mide la guía: la orilla ya refilada (mm). */ orilla?: number }
/** Pedazo de hoja que sale al seccionar (A, B, C…), medido desde la orilla izquierda y de arriba de la hoja. */
export type CutSection = { label: string; x: number; y: number; w: number; h: number; nos: number[] }
export type CutSheet = { kind: 'Tablero' | 'Fondo 3 mm'; index: number; l: number; a: number; usedPct: number; steps: CutStep[]; /** Retazos que sobran de esta hoja y vale la pena guardar (mm, de mayor a menor). */ rest?: { l: number; a: number }[]; /** Es un retazo de la obra (no una hoja entera). */ offcut?: boolean; /** Cortes de sierra en orden, cada uno de lado a lado del pedazo que se corta: primero los de seccionar y luego sección por sección. */ cuts: OrderCut[]; /** Secciones de la hoja (vacío si es chica y va directo a la sierra de mesa). */ sections: CutSection[]; /** Árbol de cortes de cada sección (falta si no salió en guillotina). */ roots?: CutRoot[]; /** Los cortes uno por uno, con la guía medida desde la orilla ya refilada. `nos`: las piezas que van en ese corte. */ saw?: (SawStep & { nos: number[] })[] }
/** Arriba de este largo (mm) la hoja no cabe completa en la sierra de mesa: primero se secciona con la circular. */
export const SECTION_OVER = 1500

/** Un corte dicho con palabras: «a lo largo, a 500 mm de la orilla de arriba (corta 1200 mm)». Con `o`, medido desde la esquina de esa sección; si no, desde la orilla ya refilada. */
export function cutText(c: Cut & { orilla?: number }, o: { x: number; y: number } = { x: c.orilla ?? 0, y: c.orilla ?? 0 }): string {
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
/** Un pedazo de tablero ya cortado en tiras paralelas (`cs`); cada tira se vuelve a cortar al revés (`node`) o ya es pieza. */
export type CutNode = { r: Reg; vert: boolean; cs: number[]; kids: { r: Reg; ps: Box[]; node: CutNode | null }[] }
/** Cada pedazo con el que empieza la sierra de mesa: una sección o la hoja/retazo completo. */
export type CutRoot = { label: string; node: CutNode | null; ps: Box[] }
/** Árbol de guillotina de una región: todos los cortes paralelos de una vez, luego cada tira con cortes al revés. */
function build(r: Reg, ps: Box[], vert: boolean, k: number): CutNode | null | false {
  if (!ps.length) return null
  let cs = splits(r, ps, vert)
  if (!cs.length) { vert = !vert; cs = splits(r, ps, vert) }
  if (!cs.length) return ps.length === 1 ? null : false
  const kids: CutNode['kids'] = []
  for (const s of strips(r, ps, vert, cs, k)) {
    const node = build(s.r, s.ps, !vert, k)
    if (node === false) return false
    kids.push({ r: s.r, ps: s.ps, node })
  }
  return { r, vert, cs, kids }
}
function flat(n: CutNode | null, out: Cut[]) {
  if (!n) return
  for (const c of n.cs) out.push(lineAt(n.r, n.vert, c))
  for (const kid of n.kids) flat(kid.node, out)
}

/**
 * Orden de corte como en el taller: si la hoja es grande, primero se secciona con la sierra circular (cortes atravesados,
 * de orilla a orilla, p. ej. a 1800 mm para un multiusos) y luego cada sección se corta en la sierra de mesa con su orden.
 * Si las piezas no salen con cortes de guillotina, se quedan los cortes del acomodo tal cual.
 */
export function sectionCuts(l: number, a: number, steps: Pick<CutStep, 'no' | 'x' | 'y' | 'w' | 'h'>[], k: number, fallback: Cut[] = [], orilla = 0): { cuts: OrderCut[]; sections: CutSection[]; roots?: CutRoot[] } {
  const ps: Box[] = steps.map(({ no, x, y, w, h }) => ({ no, x, y, w, h }))
  // Lo que se corta es la hoja ya refilada.
  const root: Reg = { x0: orilla, y0: orilla, x1: l - orilla, y1: a - orilla }, de = orilla > 0 ? { orilla } : {}
  if (Math.max(l, a) > SECTION_OVER) {
    let vert = l >= a
    let cs = splits(root, ps, vert)
    if (!cs.length) { vert = !vert; cs = splits(root, ps, vert) }
    if (cs.length) {
      const cuts: OrderCut[] = cs.map((c) => ({ ...lineAt(root, vert, c), stage: 1, ...de }))
      const sections: CutSection[] = []
      const roots: CutRoot[] = []
      let ok = true
      for (const s of strips(root, ps, vert, cs, k)) {
        if (!s.ps.length) continue
        const label = String.fromCharCode(65 + sections.length)
        sections.push({ label, x: s.r.x0, y: s.r.y0, w: s.r.x1 - s.r.x0, h: s.r.y1 - s.r.y0, nos: s.ps.map((p) => p.no).sort((m, n) => m - n) })
        const node = build(s.r, s.ps, !vert, k)
        if (node === false) { ok = false; break }
        roots.push({ label, node, ps: s.ps })
        const out: Cut[] = []
        flat(node, out)
        cuts.push(...out.map((c) => ({ ...c, stage: 2 as const, sec: label, ...de })))
      }
      if (ok) return { cuts, sections, roots }
    }
  }
  const first = fallback[0]
  const node = build(root, ps, first ? Math.abs(first.x1 - first.x2) < 1 : l < a, k)
  if (node !== false) { const out: Cut[] = []; flat(node, out); return { cuts: out.map((c) => ({ ...c, stage: 2, ...de })), sections: [], roots: [{ label: '', node, ps }] } }
  return { cuts: fallback.map((c) => ({ ...c, stage: 2, ...de })), sections: [] }
}

/** Un renglón del plan por medida: de qué pedazo se corta y qué sale (con cuántas veces se repite). */
export type MeasureItem = { text: string; count: number; nos: number[] }
/** Todo lo que se corta con la guía puesta en `m` mm. */
export type MeasureGroup = { m: number; items: MeasureItem[]; cuts: number }
export type MeasurePlan = { kind: CutSheet['kind']; sectioning: { title: string; cuts: OrderCut[] }[]; groups: MeasureGroup[]; missing: string[] }

/**
 * Plan de la sierra de mesa por medida, para no mover la guía a cada rato: se pone la guía en una medida y se corta todo lo
 * que la lleve en todas las hojas y secciones; luego la siguiente medida. En cada pedazo las tiras se pueden sacar en
 * cualquier orden; la que queda al final (el sobrante, o la de la medida más rara) no necesita corte.
 */
export function measurePlan(sheets: CutSheet[], kind: CutSheet['kind']): MeasurePlan {
  const list = sheets.filter((s) => s.kind === kind && s.steps.length)
  const many = list.length > 1
  const name = new Map(list.flatMap((s) => s.steps.map((st) => [st.no, st] as const)))
  const title = (s: CutSheet) => (s.offcut ? `Retazo ${s.index}` : `Hoja ${s.index}`)
  const mm = (n: number) => Math.round(n)
  const width = (kid: CutNode['kids'][number], vert: boolean) => mm(Math.max(...kid.ps.map((p) => (vert ? p.x + p.w : p.y + p.h))) - Math.min(...kid.ps.map((p) => (vert ? p.x : p.y))))
  // Cuántas veces sale cada medida en todo el trabajo (para dejar sin corte la más rara).
  const freq = new Map<number, number>()
  const count = (n: CutNode | null) => { if (!n) return; for (const kid of n.kids) { if (kid.ps.length) freq.set(width(kid, n.vert), (freq.get(width(kid, n.vert)) ?? 0) + 1); count(kid.node) } }
  const roots: { label: string; node: CutNode | null }[] = []
  const missing: string[] = []
  for (const s of list) {
    if (!s.roots) { missing.push(title(s)); continue }
    for (const r of s.roots) { roots.push({ label: r.label ? `${many ? title(s) + ', ' : ''}sección ${r.label}` : title(s), node: r.node }); count(r.node) }
  }
  type Op = { m: number; from: string; node: CutNode; kid: CutNode['kids'][number] }
  let avail: Op[] = []
  const left = new Map<CutNode, { n: number; rest: CutNode['kids'][number] | undefined; label: string }>()
  const kidLabel = (kid: CutNode['kids'][number], vert: boolean) => {
    const only = kid.ps.length === 1 && !kid.node ? name.get(kid.ps[0].no) : undefined
    if (only) return `${only.name.replace(/ \(\d+ de \d+\)$/, '')} ${only.l} × ${only.a} mm`
    // Ancho = la medida de la guía; largo = lo que mide la tira de orilla a orilla.
    return `tira de ${mm(vert ? kid.r.y1 - kid.r.y0 : kid.r.x1 - kid.r.x0)} × ${width(kid, vert)} mm`
  }
  const restOf = (node: CutNode) => node.kids.find((kid) => !kid.ps.length) ?? [...node.kids].sort((a, b) => (freq.get(width(a, node.vert)) ?? 0) - (freq.get(width(b, node.vert)) ?? 0))[0]
  // Cuántos cortes faltan de cada medida en todo el trabajo (los que ya se pueden hacer y los que vienen después).
  const todo = new Map<number, number>()
  const plan = (n: CutNode | null) => { if (!n) return; const rest = restOf(n); for (const kid of n.kids) { if (kid.ps.length && kid !== rest) todo.set(width(kid, n.vert), (todo.get(width(kid, n.vert)) ?? 0) + 1); plan(kid.node) } }
  for (const r of roots) plan(r.node)
  const open = (node: CutNode | null, label: string) => {
    if (!node) return
    const full = node.kids.filter((kid) => kid.ps.length)
    const rest = restOf(node)
    const cut = full.filter((kid) => kid !== rest)
    left.set(node, { n: cut.length, rest, label })
    avail.push(...cut.map((kid) => ({ m: width(kid, node.vert), from: label, node, kid })))
    if (!cut.length && rest) open(rest.node, kidLabel(rest, node.vert))
  }
  const groups: MeasureGroup[] = []
  const run = (op: Op, g: MeasureGroup) => {
    const text = `De ${op.from}: ${op.kid.node ? 'sale una ' : 'sale '}${kidLabel(op.kid, op.node.vert)}`
    const it = g.items.find((x) => x.text === text)
    if (it) { it.count++; it.nos.push(...op.kid.ps.map((p) => p.no)) } else g.items.push({ text, count: 1, nos: op.kid.ps.map((p) => p.no) })
    g.cuts++
    todo.set(op.m, (todo.get(op.m) ?? 1) - 1)
    open(op.kid.node, kidLabel(op.kid, op.node.vert))
    const st = left.get(op.node)!
    if (--st.n === 0 && st.rest) open(st.rest.node, `lo que queda, ${kidLabel(st.rest, op.node.vert)}`)
  }
  for (const r of roots) open(r.node, r.label)
  let cur: MeasureGroup | undefined
  while (avail.length) {
    const now = cur ? avail.filter((o) => o.m === cur!.m) : []
    if (!now.length) {
      const tally = new Map<number, number>()
      for (const o of avail) tally.set(o.m, (tally.get(o.m) ?? 0) + 1)
      // Primero una medida que se acabe de una vez (no le falta nada atrás de otro corte); luego la que tenga más cortes.
      const whole = (m: number, n: number) => (todo.get(m) === n ? 1 : 0)
      const m = [...tally].sort((a, b) => whole(b[0], b[1]) - whole(a[0], a[1]) || b[1] - a[1] || b[0] - a[0])[0][0]
      cur = groups.find((g) => g.m === m && g === groups[groups.length - 1]) ?? { m, items: [], cuts: 0 }
      if (cur !== groups[groups.length - 1]) groups.push(cur)
      continue
    }
    avail = avail.filter((o) => !now.includes(o))
    for (const o of now) run(o, cur!)
  }
  return { kind, sectioning: list.filter((s) => s.cuts.some((c) => c.stage === 1)).map((s) => ({ title: title(s), cuts: s.cuts.filter((c) => c.stage === 1) })), groups, missing }
}
export type JobOffcut = NonNullable<QuoteJob['useOffcuts']>[number]

type Renglones = { rows: BPiece[]; /** Etiqueta (lugar en `expandLabels`) de cada copia de cada renglón. */ copies: number[][] }
/** Junta los renglones iguales, como el despiece de la cotización, y anota qué etiqueta es cada copia. */
function rowsOf(pieces: BPiece[]): Renglones {
  const rows: BPiece[] = [], copies: number[][] = [], at = new Map<string, number>()
  let no = 0
  for (const p of pieces) {
    const k = [p.n, p.l, p.a, p.e, p.mdf ? 1 : 0, p.ranura ? 1 : 0].join('|')
    let i = at.get(k)
    if (i === undefined) { i = rows.length; at.set(k, i); rows.push({ ...p }); copies.push([]) } else rows[i].q += p.q
    for (let c = 0; c < p.q; c++) copies[i].push(no++)
  }
  return { rows, copies }
}
/** Pasa el acomodo de renglones y copias a las etiquetas de la obra. */
function toUnits<T extends OptLayout>(l: T, copies: number[][]): T {
  const n = copies.map(() => 0)
  return { ...l, sheets: l.sheets.map((s) => ({ ...s, placed: s.placed.map((p) => ({ ...p, i: copies[p.i][n[p.i]++] })) })), tooBig: l.tooBig.flatMap((i) => copies[i]) }
}

function toSheets(lay: OptLayout, units: Label[], kind: CutSheet['kind'], spec: SheetSpec, orilla: number): CutSheet[] {
  let whole = 0, off = 0
  return lay.sheets.map((s: Sheet, i) => {
    const l = s.size?.l ?? spec.l, a = s.size?.a ?? spec.a
    const steps = [...s.placed].sort((m, n) => n.w * n.h - m.w * m.h).map((p) => ({ no: units[p.i].no, name: units[p.i].name, l: units[p.i].l, a: units[p.i].a, edges: units[p.i].edges, x: p.x, y: p.y, w: p.w, h: p.h }))
    return { kind, index: s.size ? ++off : ++whole, l, a, usedPct: s.usedPct, ...(s.size && { offcut: true }), steps, rest: usefulOffcuts(s.free).map((f) => ({ l: f.w, a: f.h })), ...sectionCuts(l, a, steps, spec.sierra, lay.cuts[i] ?? [], s.size ? 0 : orilla) }
  })
}
/** Desempate del taller: más retazo aprovechado y luego menos cambios de guía. */
const shopScore = (out: CutSheet[], kind: CutSheet['kind']) => [-out.filter((s) => s.offcut).reduce((t, s) => t + s.steps.reduce((u, p) => u + p.w * p.h, 0), 0), measurePlan(out, kind).groups.length]

const KINDS = ['Tablero', 'Fondo 3 mm'] as const
type Corrida = { kind: CutSheet['kind']; spec: SheetSpec; plan: OptLayout; /** Con las piezas en etiquetas. */ units: boolean; lector?: LectorPlan }
/** Los acomodos con el desempate del taller ya hechos (la pantalla de la obra los pide varias veces). */
const delTaller = new Map<string, SheetPlan>()

/**
 * El acomodo de la obra: el que se guardó al empezar a cortar o al cotizar; si no hay, el mismo de las demás pantallas con
 * el desempate del taller. Una obra con marcas de antes, sin acomodo guardado, sigue con el de siempre: nunca se mueve sola.
 */
function jobPlans(q: Quote | undefined, business: Business, j: QuoteJob | undefined, pieces: BPiece[]): { corridas: Corrida[]; units: Label[]; copies: number[][]; hoja: SheetSpec; veta: boolean } {
  const { cfg } = quoterSettings(business)
  const units = expandLabels(pieces), { rows, copies } = rowsOf(pieces)
  const marks = hasMarks(j), viejo = marks && !j?.sheetPlan
  const hoja: SheetSpec = (marks && j?.sheetPlan?.hoja) || sheetOf(cfg)
  const dir = j?.cutDir ?? 'auto', chosen = j?.useOffcuts ?? []
  const vetaBase = !!q?.quoter?.base?.opts.veta
  const conVeta = vetaBase || (q ? quoteBases(q, cfg).some((b) => b.opts.veta) : false) || q?.quoter?.cut?.girar === false
  const veta = j?.rotate != null ? !j.rotate : viejo ? vetaBase : conVeta
  const corridas = KINDS.flatMap((kind): Corrida[] => {
    const fondo = kind === 'Fondo 3 mm'
    const idx = rows.flatMap((p, i) => (!!p.mdf === fondo ? [i] : []))
    if (!idx.length) return []
    const spec = fondo ? hojaDe('fondo', hoja) : hoja
    // Primero se llenan los retazos escogidos y lo demás va en hojas enteras.
    const stock = chosen.filter((o) => (o.kind === 'fondo') === fondo).map((o) => ({ l: o.l, a: o.a, q: 1 }))
    const score = (l: OptLayout) => shopScore(toSheets(l, units, kind, spec, viejo ? 0 : spec.refile), kind)
    if (viejo) {
      const one: BPiece[] = units.map((u) => ({ n: u.name, l: u.l, a: u.a, q: 1, e: '----', mdf: u.mdf }))
      const uidx = one.flatMap((p, i) => (!!p.mdf === fondo ? [i] : []))
      let best: { plan: OptLayout; score: number[] } | undefined
      for (const d of dir === 'auto' ? (['auto', 'largo', 'ancho'] as const) : [dir]) {
        const plan = optimize(one, uidx, spec, veta, true, { dir: d, stock, stockRefile: 0 })
        const sc = [plan.tooBig.length, plan.sheets.filter((s) => !s.size).length, ...score(plan)]
        if (!best || sc.some((v, n) => sc.slice(0, n).every((x, m) => x === best!.score[m]) && v < best!.score[n])) best = { plan, score: sc }
      }
      return [{ kind, spec, plan: best!.plan, units: true }]
    }
    // El fondo de 3 mm no tiene veta.
    const o: PlanOpts = { veta: fondo ? false : veta, ...(dir !== 'auto' && { mode: dir }), ...(stock.length && { stock, stockRefile: 0 }) }
    const lector = lectorPlan(rows, idx, spec, o)
    const visto = lector.guardado(j?.sheetPlan) ?? lector.visto(q?.quoter?.sheetPlan)
    if (visto) return [{ kind, spec, plan: visto, units: false, lector }]
    const sig = lector.huella()
    const pide = () => planSheets(rows, idx, spec, { ...o, puntaje: (l) => score(toUnits(l, copies)) })
    const guardado = delTaller.get(sig)
    const taller = guardado ? lector.deGuardado(guardado) : pide()
    if (!guardado) { delTaller.set(sig, lector.paraGuardar(taller).plan); if (delTaller.size > 40) delTaller.delete(delTaller.keys().next().value!) }
    const plan = stock.length || dir !== 'auto' ? taller : mismoTotal(taller, lector())
    return [{ kind, spec, plan, units: false, lector }]
  })
  return { corridas, units, copies, hoja, veta }
}
/** El del taller, siempre que gaste las mismas hojas que dicen las demás pantallas. */
const mismoTotal = (taller: SheetPlan, comun: SheetPlan) => (taller.sheets.length === comun.sheets.length && taller.tooBig.length === comun.tooBig.length ? taller : comun)

function planToKeep(q: Quote | undefined, business: Business, j: QuoteJob | undefined, pieces: BPiece[]): QuoteJob['sheetPlan'] {
  const { corridas, hoja } = jobPlans(q, business, j, pieces)
  const de = (kind: CutSheet['kind']) => { const c = corridas.find((x) => x.kind === kind); return c?.lector?.paraGuardar(c.plan as SheetPlan) }
  const tablero = de('Tablero'), fondo = de('Fondo 3 mm')
  return tablero || fondo ? { at: new Date().toISOString(), hoja, ...(tablero && { tablero }), ...(fondo && { fondo }) } : undefined
}

/** Hojas en orden, y en cada una sus piezas de mayor a menor (primero los cortes largos). `hoja`: la hoja entera y el disco con que se acomodó; `veta`: las piezas no se giran. */
export function cutPlan(q: Quote | undefined, business: Business, job?: QuoteJob, title?: string): { sheets: CutSheet[]; tooBig: Label[]; hoja: SheetSpec; veta: boolean } {
  const j = job ?? q?.job
  const { corridas, units, copies, hoja, veta } = jobPlans(q, business, j, shopData(q, business, j, title ?? q?.title ?? '').pieces)
  const sheets: CutSheet[] = [], tooBig: Label[] = []
  const viejo = hasMarks(j) && !j?.sheetPlan
  for (const c of corridas) {
    const lay = c.units ? c.plan : toUnits(c.plan, copies)
    sheets.push(...toSheets(lay, units, c.kind, c.spec, viejo ? 0 : c.spec.refile).map((s, i) => {
      const de = lay.sheets[i]
      const saw = sawSteps(de, c.spec).filter((x) => x.tipo !== 'refila' || x.guia > 0).map((x) => ({ ...x, nos: x.piezas.map((p) => units[de.placed[p].i].no) }))
      return { ...s, saw }
    }))
    for (const i of lay.tooBig) tooBig.push(units[i])
  }
  return { sheets, tooBig, hoja, veta }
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
  const kind: CutSheet['kind'] = fondo ? 'Fondo 3 mm' : 'Tablero'
  const { hoja, sheets: todas, veta: conVeta } = cutPlan(q, business, j, title)
  const sheets = todas.filter((s) => s.kind === kind && s.steps.length)
  const veta = !fondo && conVeta
  const whole = sheets.filter((s) => !s.offcut)
  const out: { name: string; text: string }[] = []
  const tag = fondo ? '-fondos' : ''
  if (whole.length) out.push({ name: `${base}${tag}.sct`, text: sheetsToSct(whole, fondo ? MDF_SHEET : hoja, fondo ? 0 : hoja.refile, veta, fondo) })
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

export function drillPlans(todas: BPiece[]): DrillPlan[] {
  const out: DrillPlan[] = []
  // Los barrenos se miden sobre el lado largo, aunque la pieza se haya escrito ancho × alto.
  const pieces = todas.map((p) => (p.a > p.l ? { ...p, l: p.a, a: p.l } : p))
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
    } else if (SIDE_RE.test(n) || /^Vertical|^Divisi[oó]n/i.test(n)) {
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
    } else if (SHELF_RE.test(n)) {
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
  // Cada pieza con su letra y su medida, para que no se confundan dos del mismo nombre.
  const code = pieceCodes(d.pieces)
  const group = (re: RegExp) => {
    const m = new Map<string, { q: number; t: string }>()
    for (const p of d.pieces) if (re.test(p.n)) { const k = `${p.n}|${p.l}|${p.a}`; const cur = m.get(k); if (cur) cur.q += p.q; else m.set(k, { q: p.q, t: `${p.n} de ${p.l} × ${p.a}` }) }
    return [...m.entries()].map(([k, x]) => { const [n, l, a] = k.split('|'); return `${code(n, +l, +a)} · ${x.q} × ${x.t}` })
  }
  const steps: AssemblyStep[] = []
  const add = (title: string, text: string, pieces: string[] = [], hardware: string[] = [], always = false) => { if (always || pieces.length || hardware.length) steps.push({ title, text, pieces, hardware }) }
  const pares = Object.entries(d.hw.corr)
  const box = [...group(SIDE_RE), ...group(BOTTOM_RE), ...group(/^(Techo|Amarre|Travesa[ñn]o|Cubierta|Tablero)/i)]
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
