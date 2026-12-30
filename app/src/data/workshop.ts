// Taller de la obra: las piezas del despiece una por una (con su número de etiqueta), su avance (cortada, enchapada,
// armada), el orden de corte hoja por hoja, el plano de perforaciones y la hoja de armado. Todo en mm.
import { esJala, jalaDe, nombreJala, notaDe } from './accesorios'
import { LUZ_FRENTE, type JalaPuesta } from './design'
import { PATA_NORMAL, altosDe, apartaVeta, calcBase, comprados, conTabla as de, cubiertaDe, cubiertaNombre, defaultOpts, defaultValues, faltaPatas, hingesFor, MDF_SHEET, mezclaVeta, sheetOf, tablaBase, tablaKey, tablaNombre, TEMPLATES, tablerosDe, writeSct, type BaseResult, type BaseState, type BPiece, type Built, type CubiertaObra, type Layout, type PlacedPiece, type Hardware, type Sheet, type SheetSpec, type Tabla } from './bases'
import { fixNotes, sellar, sellarBase, sellarSpec } from './carpentry'
import { lleva3D, llevaAcc, mutateJob, STAGES } from './jobs'
import { cmTexto } from './medida'
import type { SobraAviso } from './avisoSobrantes'
import { conSobrantes, type DeLista } from './sobrantes'
import { expandLabels, fromCutPieces, type Label } from './labels'
import { cutList, deFabrica, projectPieces, hojaDe, lectorPlan, type LectorPlan } from './cutlist'
import { optimize, usefulOffcuts, type Cut, type OptLayout } from './cutOptimizer'
import { nido } from './nido'
import { listOffcuts, sabeVeta } from './offcuts'
import { BOTTOM_RE, SHELF_RE, SIDE_RE } from './pieceNames'
import { conRegla, cutSpecOf, formCut, tablasPieces, DESK_KEY, DOOR_KEY, MEASURED_KIND, NIDO_KEY, quoterSettings, RECEPTION_KEY, receptionState, SIMPLE_KEY, type QuoterConfig, type QuoterForm } from './quoter'
import { pieceCodes, planSheets, planSig, sawSteps, slotsDe, type PlanOpts, type PlanSlot, type SawStep, type SheetPlan } from './sheetPlan'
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

/** Sobre qué va lo de la obra cuando algún mueble no va como siempre: sus patas de madera y ruedas, y cuántas niveladoras quedan en los demás. */
export type ApoyoObra = { niveladoras: number; otros: BaseResult['apoyo'][] }
/** «Patas de madera de 35 cm» o «Ruedas». Sin su alto dicho, las patas son las de siempre. */
export const apoyoNombre = (a: BaseResult['apoyo']) => (a.tipo === 'ruedas' ? 'Ruedas' : `Patas de madera de ${cmTexto(a.alto ?? PATA_NORMAL)} cm`)
/** Junta el apoyo de cada mueble; las iguales se suman. Nada si todos van con lo normal. */
function sumaApoyo(rs: BaseResult[]): ApoyoObra | undefined {
  const otros: ApoyoObra['otros'] = []
  let niveladoras = 0
  for (const { apoyo, built } of rs) {
    if (!apoyo.n) { niveladoras += built.hw.pata; continue }
    const ya = otros.find((o) => o.tipo === apoyo.tipo && o.alto === apoyo.alto)
    if (ya) ya.n += apoyo.n; else otros.push({ ...apoyo })
  }
  return otros.length ? { niveladoras, otros } : undefined
}

/** Las cubiertas compradas de los muebles editados en 3D; las del mismo material se suman. */
function sumaCubiertas(bs: BaseState[]): CubiertaObra[] {
  const out: CubiertaObra[] = []
  for (const c of bs.map(cubiertaDe)) {
    const ya = c && out.find((o) => o.tipo === c.tipo)
    if (ya) ya.m = Math.round((ya.m + c!.m) * 100) / 100; else if (c) out.push(c)
  }
  return out
}
/** Los accesorios y jaladeras especiales de los muebles; los del mismo nombre se suman. */
export function sumaAccesorios(bs: Pick<Built, 'extras'>[]): Comprado[] {
  const m = new Map<string, Comprado>()
  for (const x of bs.flatMap(comprados)) if (x.acc) { const ya = m.get(x.name); if (ya) ya.qty = Math.round((ya.qty + x.qty) * 100) / 100; else m.set(x.name, { name: x.name, qty: x.qty, unit: x.unit }) }
  return [...m.values()]
}
/** «Bote de basura: 2» o «Tira LED con perfil y difusor: 1.2 m». */
export const compradoTexto = (c: Comprado) => `${c.name}: ${c.qty}${c.unit === 'metros' ? ' m' : c.unit === 'm²' ? ' m²' : ''}`
/** «Cubierta de piedra: 1.3 m». */
export const cubiertaTexto = (c: CubiertaObra) => `${cubiertaNombre(c.tipo)}: ${c.m} m`

const sets = (ps: BPiece[], n: number) => ps.map((p) => ({ ...p, q: p.q * Math.max(1, Math.round(n || 1)) }))

/** Piezas de tablero de las bases de cama y de los productos por medidas que van como «otro producto» de la cotización. */
function extraPieces(q: Quote, cfg: QuoterConfig): BPiece[] {
  const s = q.quoter
  if (!s) return []
  const out: BPiece[] = []
  const bed = (spec: Parameters<typeof nido>[0], n: number) => { const r = nido(spec, cfg); if ('piezas' in r) out.push(...de(sets(r.piezas.filter((p) => !r.solidas.includes(p)), n), spec.material ?? 'melamina', cfg.esp)) }
  if (s.type === NIDO_KEY && s.nido) bed(s.nido, s.q)
  for (const l of s.lines ?? []) {
    if (l.form.type === NIDO_KEY && l.form.nido) bed(l.form.nido, l.form.q)
    if (l.form.med) out.push(...de(fromCutPieces(cutList(l.form.med)), 'melamina', l.form.med.grosor))
    if (l.form.tablas) out.push(...de(sets(tablasPieces(l.form.tablas), l.form.q), 'melamina', cfg.esp))
  }
  // Tablas de melamina: la cantidad del cotizador son juegos iguales.
  if (s.tablas) out.push(...de(sets(tablasPieces(s.tablas), s.q), 'melamina', cfg.esp))
  return out
}

/** Los demás productos con medidas propias que no van en `extraPieces`: escritorio a la medida y clóset sencillo. */
function lineasSueltas(q: Quote, business: Business): BPiece[] {
  const { cfg, types } = quoterSettings(business)
  return (q.quoter?.lines ?? []).flatMap((l) => {
    const spec = l.form.type === DESK_KEY ? cutSpecOf(types, l.form, cfg.esp) : undefined
    if (spec) return de(sets(fromCutPieces(cutList(spec)), l.form.q), 'melamina', spec.grosor)
    const s = l.form.type === SIMPLE_KEY && !types[SIMPLE_KEY] ? l.form.simple : undefined
    const st = s && tplState('closet_sencillo', cfg, { ancho: s.ancho * 10, alto: s.alto * 10, fondo: s.fondo * 10, tubos: s.tubos, repisas: s.repisas }, l.form.q)
    return st ? de(calcBase(l.form.tv ? sellarBase(st) : st, cfg).built.pieces, 'melamina', st.opts.esp) : []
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
  const list = [...grupos.values()].filter((g) => g.pieces.some((p) => !p.mdf)), tabs = tablerosDe(d.pieces)
  const comoSeCompra = (m: Tabla) => (m.t === 'mdf' ? `Hoja de MDF de ${m.esp} mm` : m.t === 'madera' ? `Tablero de madera de ${m.esp} mm` : `Hoja de ${m.t} de ${m.esp} mm`) + (m.aparte ? ' con veta' : '')
  // Con varios tableros, las hojas de cada uno son las mismas que se cortan.
  if (tabs.length > 1) for (const t of tabs) add(grupos.get(t.key)?.name ?? comoSeCompra(t.mat!), sheets.filter((x) => tablaKey(x.mat) === t.key && !x.offcut).length + tooBig.filter((u) => tablaKey(u.mat) === t.key).length)
  else if (list.length <= 1 || d.source === 'guardado') add(list[0]?.name ?? `Hoja de melamina de ${cfg.esp} mm`, nuevas('Tablero') + tooBig.filter((u) => !u.mdf).length)
  else for (const g of list) { const p = lectorPlan(g.pieces, g.pieces.flatMap((x, i) => (x.mdf ? [] : [i])), hoja, { veta })(); add(g.name, p.sheets.length + p.tooBig.length) }
  add(s.cut ? `Hoja de fondo de 3 mm (${medida(MDF_SHEET.l, MDF_SHEET.a)})` : 'Hoja de fondo de 3 mm', nuevas('Fondo 3 mm'))
  return out
}

/**
 * De dónde sale el despiece: `guardado` lo corrigió y guardó el dueño; `medidas` sale de las medidas de la cotización;
 * `propuesto` es uno estándar (por el tipo de mueble o por su nombre) para revisar y guardar; `vacio` no hay de dónde.
 */
export type ShopSource = 'guardado' | 'medidas' | 'propuesto' | 'vacio'
/** Un accesorio o una jaladera especial que se compra para la obra. */
export type Comprado = { name: string; qty: number; unit: string }
export type ShopData = { pieces: BPiece[]; hw: Hardware; puertas: number; cajones: number; notes: string[]; source: ShopSource; /** Las patas de madera o ruedas, si algún mueble las lleva (ver `sumaApoyo`). */ apoyo?: ApoyoObra; /** Las cubiertas compradas (no salen del tablero) de los muebles editados en 3D. */ cubiertas?: CubiertaObra[]; /** Los accesorios y jaladeras especiales de los muebles editados en 3D. */ accesorios?: Comprado[]; /** Qué jaladera va en cada puerta y cajón, si algún mueble trae especiales. */ jalas?: JalaPuesta[]; /** Qué mueble se tomó para proponerlo. */ from?: string; /** El acomodo que se está viendo, para guardarlo con la primera marca. */ acomodo?: () => QuoteJob['sheetPlan']; /** Las hojas que se están viendo, con las piezas por su lugar en las etiquetas. */ hojas?: () => { hoja: SheetSpec; grupos: { kind: CutSheet['kind']; sheets: Hoja[]; /** Su hoja y su disco, si no son los de «Mis costos». */ hoja?: SheetSpec }[] }; /** El despiece que da hoy la cotización, sin lo que la obra tiene guardado. */ calculado?: () => ShopData; /** De qué cotización salieron las piezas (ver `piezasDe`). */ de?: string; /** Cuándo se guardó el acomodo que se está viendo. */ acomodoDe?: string; /** Lleva un mueble editado en 3D. */ de3D?: boolean; /** Una obra con un mueble en 3D y sin sus piezas guardadas: la empezó un teléfono sin actualizar, que ahí ve otras. Hay que revisarlas antes de marcar. */ porRevisar?: boolean }

/** Una pieza en su hoja; `u` fija qué etiqueta es (su lugar, desde 0) en las hojas que ya se empezaron a cortar. */
type Puesta = PlacedPiece & { u?: number }
/** `fija`: ya se cortó algo de ella aunque no quede ninguna pieza marcada. `lugar`: qué número de hoja era. */
type Hoja = Omit<Sheet, 'placed'> & { placed: Puesta[]; fija?: boolean; lugar?: number; /** El número con que se ve («Tablero 2»): ya no cambia aunque se agreguen o quiten otras. */ num?: number }

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
/** Las puertas de cuarto (la del vano) de una cotización: se cotizan por pieza y la app no saca su despiece. */
const esPuerta = (f?: Pick<QuoterForm, 'type' | 'base' | 'med'>) => f?.type === DOOR_KEY && !f.base && !f.med
/** Lo que hay que decir cuando una puerta de cuarto no trae piezas; vacío si no lleva ninguna. */
export function avisoPuertas(s?: { type?: string; q?: number; base?: unknown; med?: unknown; lines?: { form: Pick<QuoterForm, 'type' | 'q' | 'base' | 'med'> }[] }): string {
  const n = [s as QuoterForm | undefined, ...(s?.lines ?? []).map((l) => l.form)].reduce((t, f) => t + (esPuerta(f as QuoterForm) ? Math.max(1, f?.q || 1) : 0), 0)
  return n ? (n > 1 ? 'Las puertas no traen piezas; agrégalas a mano.' : 'La puerta no trae piezas; agrégalas a mano.') : ''
}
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
export function proposePieces(q: Quote | undefined, title: string, cfg: QuoterConfig, nuevas = true): { pieces: BPiece[]; from: string; hw: Hardware; puertas: number; cajones: number; notes: string[]; apoyo?: ApoyoObra } | undefined {
  const pieces: BPiece[] = []
  const from: string[] = []
  const hechos: BaseResult[] = []
  // Los herrajes, puertas, cajones y notas del mueble propuesto también cuentan (para la lista de material y el armado).
  const more = { hw: { bis: 0, corr: {} as Record<number, number>, jal: 0, pata: 0, sop: 0, tubo: 0, riel: 0, piston: 0 }, puertas: 0, cajones: 0, notes: [] as string[] }
  const base = (st: BaseState | undefined, name: string) => {
    if (!st) return
    try {
      const r = calcBase(nuevas ? sellarBase(st) : st, cfg), b = r.built
      hechos.push(r)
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
    else if (kind) { const d = deFabrica(kind, f.tv); const largo = Math.max(30, Math.round((f.q || 1) * 100)); const spec = { ...d, largo }; pieces.push(...fromCutPieces(cutList(nuevas ? sellarSpec(spec, f.tv === 5 ? 5 : undefined) : spec))); from.push(`${largo / 100} m de ${kind === 'bajo' ? 'cocina (bajos)' : kind}`) }
  }
  const s = q?.quoter
  if (s) { form(s); for (const l of s.lines ?? []) form(l.form) }
  // Una puerta de cuarto no son puertas de mueble. Una obra que ya tiene marcas sigue con las piezas que le tocaron.
  const formas = s ? [s as unknown as QuoterForm, ...(s.lines ?? []).map((l) => l.form)] : [], puertas = nuevas && formas.some(esPuerta)
  if (!pieces.length && !(puertas && formas.every(esPuerta))) {
    const names = [title, q?.title ?? '', s?.desc ?? ''].filter(Boolean)
    const seen = new Set<string>()
    for (const n of names) {
      const hit = GUESS.find(([re]) => re.test(plain(n)))
      if (!hit || seen.has(hit[1]) || (puertas && hit[1] === 'puerta_mueble')) continue
      seen.add(hit[1])
      base(tplState(hit[1], cfg), TEMPLATES.find((t) => t.key === hit[1])?.name ?? hit[1])
    }
  }
  const apoyo = sumaApoyo(hechos)
  return pieces.length ? { pieces, from: from.join(' + '), ...more, ...(apoyo && { apoyo }) } : undefined
}

/** Si la obra ya tiene avance guardado por número de pieza o por paso del armado. */
export const hasMarks = (job?: QuoteJob) => !!job && (Object.keys(job.pieceState ?? {}).length > 0 || !!job.assemblyDone?.length)

/** Una obra empezada antes de que contaran las piezas de `lineasSueltas` sigue sin ellas; las demás las llevan, con marcas o sin ellas. */
const llevaSueltas = (job?: QuoteJob) => !hasMarks(job) || !!job?.conSueltas
/** Una obra empezada antes de separar los tableros: con marcas, sin sus piezas guardadas (hoy la primera marca las guarda) y con un acomodo que no dice de qué tablero es cada hoja. */
const tablerosJuntos = (job?: QuoteJob) => hasMarks(job) && !job?.pieces?.length && (!job?.conSueltas || (!!job.sheetPlan && !slotsDe(job.sheetPlan).some((s) => s?.mat)))

/** Todas las piezas y herrajes de la cotización (Bases y despiece de Cotizar). */
export function shopData(q: Quote | undefined, business: Business, job: QuoteJob | undefined = q?.job, title = q?.title ?? ''): ShopData {
  const d = shopPieces(q, business, job, title)
  // Todo esto se calcula solo si hace falta.
  return Object.defineProperties(d, {
    acomodo: { value: () => planToKeep(q, business, job, d.pieces) },
    acomodoDe: { value: job?.sheetPlan?.at },
    calculado: { value: () => shopPieces(q, business, sinAvance(job), title) },
    de: { get: () => huellaDe(q, business) },
    de3D: { get: () => lleva3D(q) },
    porRevisar: { get: () => !!job && !job.pieces?.length && d.source === 'medidas' && d.pieces.length > 0 && lleva3D(q) },
    hojas: { value: () => { const { corridas, copies, hoja } = jobPlans(q, business, job, d.pieces); return { hoja, grupos: corridas.map((c) => ({ kind: c.kind, ...(c.hojaSuya && { hoja: c.hojaSuya }), sheets: (c.units ? c.plan : toUnits(c.plan, copies)).sheets })) } } },
  })
}

/** La obra como si nadie la hubiera tocado: sin piezas guardadas ni marcas. */
const sinAvance = (job?: QuoteJob): QuoteJob | undefined => {
  if (!job) return job
  const { pieces: _p, piecesAuto: _a, pieceState: _s, assemblyDone: _d, sheetPlan: _h, conSueltas: _c, piezasDe: _z, herrajes: _y, ...rest } = job
  return rest
}
/** Huella corta de un texto. */
function hash(s: string): string {
  let a = 0x811c9dc5, b = 0x9e3779b1
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519) ^ (b >>> 15) }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36)
}
export const huellaPiezas = (ps: BPiece[]) => hash(ps.map((p) => [p.n, p.l, p.a, p.q, p.e, p.mdf ? 1 : 0].join('|')).join(';'))
/** Los herrajes y patas que se guardan junto con esas piezas, para que la obra no mezcle piezas de antes con patas nuevas. */
const herrajesDe = (d: Pick<ShopData, 'hw' | 'puertas' | 'cajones' | 'apoyo' | 'cubiertas' | 'accesorios' | 'jalas'>, pieces: BPiece[]): QuoteJob['herrajes'] => ({ de: huellaPiezas(pieces), hw: d.hw, puertas: d.puertas, cajones: d.cajones, ...(d.apoyo && { apoyo: d.apoyo }), ...(d.cubiertas && { cubiertas: d.cubiertas }), ...(d.accesorios && { accesorios: d.accesorios }), ...(d.jalas && { jalas: d.jalas }), con3D: true, conAcc: true })
/** Los guardados con las piezas de la obra. Un teléfono sin actualizar puede cambiar las piezas y dejar estos: entonces no cuentan. */
export const herrajesFijos = (job?: QuoteJob) => (job?.pieces?.length && job.herrajes?.de === huellaPiezas(job.pieces) ? job.herrajes : undefined)
/**
 * De qué salieron las piezas: lo que se pidió en la cotización y las piezas que dio. Se avisa solo si cambian las dos cosas:
 * mover el precio, el cliente o los kilómetros no cuenta, y una mejora de la app tampoco.
 */
function huellaDe(q: Quote | undefined, business: Business): string | undefined {
  const s = q?.quoter
  if (!s) return undefined
  const de = (f: Partial<QuoterForm>) => [f.type, f.q, f.tv, f.base, f.med, f.parts?.map((p) => p.base), f.tablas, f.nido, f.simple, f.recep]
  const pieces = shopPieces(q, business, undefined, '').pieces
  return `${hash(JSON.stringify([de(s as unknown as QuoterForm), s.cut?.spec, s.cut?.more, s.lines?.map((l) => de(l.form))]))}-${huellaPiezas(pieces)}`
}

function shopPieces(q: Quote | undefined, business: Business, job: QuoteJob | undefined, title: string): ShopData {
  const d = piezasObra(q, business, job, title), fijo = herrajesFijos(job)
  if (!fijo) return d
  const { apoyo: _a, cubiertas: _c, accesorios: _x, jalas: _j, ...resto } = d
  return { ...resto, hw: fijo.hw, puertas: fijo.puertas, cajones: fijo.cajones, ...(fijo.apoyo && { apoyo: fijo.apoyo }), ...(fijo.cubiertas && { cubiertas: fijo.cubiertas }), ...(fijo.accesorios && { accesorios: fijo.accesorios }), ...(fijo.jalas && { jalas: fijo.jalas }) }
}
function piezasObra(q: Quote | undefined, business: Business, job: QuoteJob | undefined, title: string): ShopData {
  let out = computedShop(q, business)
  // Los escritorios y clósets sencillos que van como «otro producto» también se cortan. Una obra con marcas no cambia de piezas.
  if (q && out.pieces.length && llevaSueltas(job)) out.pieces.push(...lineasSueltas(q, business))
  // Las cotizaciones de antes con un mueble con veta y otro liso siguen con sus hojas juntas.
  if (q?.quoter?.vetaAparte) out.pieces = apartaVeta(out.pieces)
  // Una obra empezada antes de separar los tableros sigue con sus hojas de siempre.
  if (tablerosJuntos(job)) out = { ...out, pieces: out.pieces.map(({ mat: _m, ...p }) => p) }
  if (job?.pieces?.length && !job.piecesAuto) return { ...out, pieces: job.pieces, source: 'guardado' }
  if (out.pieces.length) return { ...out, ...(job?.pieces?.length && { pieces: job.pieces }), source: 'medidas' }
  // Una obra de antes con piezas ya marcadas sigue con las de siempre: las marcas van por número de pieza.
  const guess = proposePieces(q, title, quoterSettings(business).cfg, !!job?.piecesAuto || !hasMarks(job))
  if (!guess && job?.pieces?.length) return { ...out, pieces: job.pieces, source: 'guardado' }
  return guess ? { ...out, pieces: job?.pieces?.length ? job.pieces : guess.pieces, hw: guess.hw, puertas: guess.puertas, cajones: guess.cajones, notes: guess.notes, ...(guess.apoyo && { apoyo: guess.apoyo }), source: 'propuesto', from: guess.from } : out
}

function computedShop(q: Quote | undefined, business: Business): ShopData {
  const out: ShopData = { pieces: [], hw: { bis: 0, corr: {}, jal: 0, pata: 0, sop: 0, tubo: 0, riel: 0, piston: 0 }, puertas: 0, cajones: 0, notes: [], source: 'vacio' }
  if (!q?.quoter) return out
  const { cfg } = quoterSettings(business)
  const hechos: BaseResult[] = []
  for (const b of quoteBases(q, cfg)) {
    const r = calcBase(b, cfg), { built } = r
    hechos.push(r)
    out.pieces.push(...de(built.pieces, b.opts.tablero ?? 'melamina', b.opts.esp, b.opts.veta))
    out.puertas += built.puertas
    out.cajones += built.cajones
    out.notes.push(...built.notes)
    for (const k of ['bis', 'jal', 'pata', 'sop', 'tubo', 'riel', 'piston'] as const) out.hw[k] += built.hw[k]
    for (const [l, n] of Object.entries(built.hw.corr)) out.hw.corr[+l] = (out.hw.corr[+l] ?? 0) + n
  }
  const apoyo = sumaApoyo(hechos)
  if (apoyo) out.apoyo = apoyo
  const cubiertas = sumaCubiertas(quoteBases(q, cfg))
  if (cubiertas.length) out.cubiertas = cubiertas
  const accesorios = sumaAccesorios(hechos.map((r) => r.built)), jalas = hechos.flatMap((r) => r.built.jalas ?? [])
  if (accesorios.length) out.accesorios = accesorios
  if (jalas.length) out.jalas = jalas
  out.pieces.push(...extraPieces(q, cfg))
  const cut = q.quoter.cut
  if (cut) {
    const ps = fromCutPieces(cut.pieces)
    out.pieces.push(...de(ps, 'melamina', cut.spec.grosor, cut.girar === false))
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

/** Una cotización de antes que lleva un mueble con veta y otro liso del mismo tablero en las mismas hojas: así se queda, aunque se actualice. */
export const vaJunta = (q: Quote, business: Business): boolean => !!q.quoter && !q.quoter.vetaAparte && mezclaVeta([...computedShop(q, business).pieces, ...lineasSueltas(q, business)])

/** Las piezas de lo que está en el cotizador ahora mismo (sin guardar), para mandarlas al despiece. */
export function formPieces(business: Business, f0: QuoterForm, lines: QuoterSnapshot['lines'], cutPrefs: Parameters<typeof formCut>[2], title: string, /** Una guardada de antes: el de veta y el liso siguen en las mismas hojas. */ juntas = false): ShopData {
  const { types, cfg } = quoterSettings(business)
  // Igual que al guardarla: con la regla de corredizas del taller.
  const f = f0.med ? { ...f0, med: conRegla({ ...f0.med, ...(f0.tv && { tv: f0.tv }) }, cfg) } : f0
  const cut = formCut(types, f, cutPrefs)
  const quoter = { ...f, ...(lines?.length && { lines }), ...(cut && { cut }), ...(!juntas && { vetaAparte: true }) } as unknown as QuoterSnapshot
  return shopData({ title, quoter } as Quote, business, undefined, title)
}

/** Una etiqueta por pieza (1 de N), igual que las que se imprimen. */
export const shopUnits = (q: Quote | undefined, business: Business, job?: QuoteJob, title?: string): Label[] => expandLabels(shopData(q, business, job ?? q?.job, title ?? q?.title ?? '').pieces)

/** Medidas a décimas de milímetro. El largo es lo que se escribió primero (`fiel`); en las de antes, el lado mayor. */
const d1 = (n: number) => Math.round(n * 10) / 10
const limpia = (p: BPiece): BPiece => ({ ...p, n: p.n.trim(), l: d1(p.fiel ? p.l : Math.max(p.l, p.a)), a: d1(p.fiel ? p.a : Math.min(p.l, p.a)), q: Math.round(p.q) })
const mismaPieza = (p: BPiece, o: BPiece) => p.n.trim() === o.n && p.l === o.l && p.a === o.a && p.e === o.e && !!p.mdf === !!o.mdf

/** `igual`: la pieza no cambió. `chica`: sin cortar y ahora más chica, cabe donde estaba. */
type Cruce = { to: number; igual: boolean; chica?: boolean }
/** Qué etiqueta es ahora cada una de las de antes. Las que cambiaron de medida no salen: hay que cortarlas otra vez. Si sobran iguales, se quedan las de más `peso`. */
function cruza(antes: BPiece[], ahora: BPiece[], peso: (u: number) => number, cortada: (u: number) => boolean): Map<number, Cruce> {
  type U = { p: BPiece; u: number }
  const lista = (ps: BPiece[]): U[] => ps.flatMap((p) => Array.from({ length: p.q }, () => p)).map((p, u) => ({ p, u }))
  const out = new Map<number, Cruce>()
  let viejas = lista(antes), nuevas = lista(ahora)
  const pasa = (key: (p: BPiece) => string, igual: (a: BPiece, b: BPiece) => boolean, chica = false) => {
    const por = new Map<string, U[]>()
    for (const n of nuevas) { const k = key(n.p); const g = por.get(k); if (g) g.push(n); else por.set(k, [n]) }
    const de = new Map<string, U[]>()
    for (const v of viejas) { const k = key(v.p); if (!por.has(k) || (chica && cortada(v.u))) continue; const g = de.get(k); if (g) g.push(v); else de.set(k, [v]) }
    const usadas = new Set<number>()
    for (const [k, vs] of de) {
      const ns = por.get(k)!
      const van = [...vs].sort((a, b) => peso(b.u) - peso(a.u) || a.u - b.u).slice(0, ns.length).sort((a, b) => a.u - b.u)
      van.forEach((v, i) => { const n = ns[i]; if (chica && (n.p.l > v.p.l || n.p.a > v.p.a)) return; out.set(v.u, { to: n.u, igual: igual(v.p, n.p), ...(chica && { chica }) }); usadas.add(n.u) })
    }
    viejas = viejas.filter((v) => !out.has(v.u)); nuevas = nuevas.filter((n) => !usadas.has(n.u))
  }
  // Una pieza ya cortada no sirve en otro tablero (si las dos listas dicen el suyo).
  // La veta cuenta solo si las dos listas la llevan aparte: una de antes la traía junta y sus marcas no se pierden.
  const aparte = [antes, ahora].every((ps) => ps.some((p) => p.mat?.aparte)), suTabla = aparte ? tablaKey : tablaBase
  const llaves = (ps: BPiece[]) => new Set(ps.filter((p) => !p.mdf).map((p) => suTabla(p.mat))), a = llaves(antes), b = llaves(ahora)
  const separa = !a.has('') && !b.has('') && [...a].some((k) => b.has(k))
  const medida = (p: BPiece) => `${d1(p.l)}|${d1(p.a)}|${p.mdf ? 1 : 0}${separa && !p.mdf ? `|${suTabla(p.mat)}` : ''}`, canto = (p: BPiece) => `${p.e}|${p.ranura ? 1 : 0}`
  if (separa && !aparte) pasa((p) => `${p.n.trim()}|${medida(p)}|${canto(p)}|${p.mat?.veta ? 1 : 0}`, () => true)
  pasa((p) => `${p.n.trim()}|${medida(p)}|${canto(p)}`, () => true)
  // Cambió el canto o el nombre: el tablero ya cortado sirve igual.
  pasa((p) => `${p.n.trim()}|${medida(p)}`, () => false)
  pasa(medida, (a, b) => canto(a) === canto(b))
  pasa((p) => `${p.n.trim()}|${p.mdf ? 1 : 0}${separa && !p.mdf ? `|${suTabla(p.mat)}` : ''}`, () => false, true)
  return out
}

/**
 * Pone otras piezas en la obra sin perder lo avanzado: cada marca sigue en su pieza, las hojas que ya se empezaron se
 * quedan como están y lo demás se acomoda en las que faltan. Sin `data` (o sin marcas) el avance empieza de cero.
 */
function conPiezas(job: QuoteJob, nuevas: BPiece[], data: ShopData | undefined, auto: boolean, /** El taller con el mueble ya cambiado: de ahí salen los herrajes y la huella, no de lo que se ve. */ otro?: ShopData): QuoteJob {
  // Las de la app traen los herrajes de hoy; las corregidas a mano siguen con los que ya estaban fijos.
  const suyos = otro ?? (auto ? data?.calculado?.() : herrajesFijos(job)), herrajes = nuevas.length && suyos ? herrajesDe(suyos, nuevas) : undefined
  const base: QuoteJob = { ...sinAvance(job)!, ...(nuevas.length && { pieces: nuevas }), ...(herrajes && { herrajes }), ...(auto && nuevas.length && { piecesAuto: true }), ...(nuevas.length && (otro ?? data)?.de && { piezasDe: (otro ?? data)!.de }) }
  if (!data || !hasMarks(job) || !nuevas.length) return base
  const antes = job.pieces?.length ? job.pieces : data.pieces
  const visto = data.hojas?.() ?? { hoja: undefined, grupos: [] }
  const cortada = (u: number) => stateOf(job, u + 1) >= 1
  const empezada = (s: Hoja) => !!s.fija || s.placed.some((p) => cortada(p.i))
  const enHoja = new Set(visto.grupos.flatMap((g) => g.sheets.filter(empezada).flatMap((s) => s.placed.map((p) => p.i))))
  const cruce = cruza(antes, nuevas, (u) => stateOf(job, u + 1) * 2 + (enHoja.has(u) ? 1 : 0), cortada)
  const pieceState: Record<string, number> = {}
  for (const [u, c] of cruce) { const st = stateOf(job, u + 1); if (st && !c.chica) pieceState[String(c.to + 1)] = c.igual ? st : Math.min(1, st) }
  // Los pasos del armado siguen por su nombre: su lugar en la lista puede cambiar.
  const pasos = assemblySteps(data).map((s) => s.title), ahora = assemblySteps({ ...data, ...(herrajes && { hw: herrajes.hw, apoyo: herrajes.apoyo, accesorios: herrajes.accesorios, jalas: herrajes.jalas }), pieces: nuevas }).map((s) => s.title)
  const assemblyDone = (job.assemblyDone ?? []).map((i) => ahora.indexOf(pasos[i])).filter((i) => i >= 0)
  const { rows, copies } = rowsOf(nuevas), fila = new Map(copies.flatMap((c, i) => c.map((u) => [u, i] as const)))
  const tabs = tablerosDe(rows), tabDe = new Map(tabs.flatMap((t) => t.idx.map((i) => [i, t] as const)))
  /** De qué tablero es ahora una hoja empezada: del que tenga más piezas en ella. */
  const suTablero = (s: Hoja) => {
    const n = new Map<(typeof tabs)[number], number>()
    for (const p of s.placed) { const c = cruce.get(p.i), t = c && tabDe.get(fila.get(c.to)!); if (t) n.set(t, (n.get(t) ?? 0) + (cortada(p.i) ? 1000 : 1)) }
    return [...n].sort((x, y) => y[1] - x[1])[0]?.[0]
  }
  const guarda = (kind: CutSheet['kind'], idx: number[], tab?: (typeof tabs)[number]): PlanSlot | undefined => {
    const lugar = new Map(idx.map((i, n) => [i, n]))
    let hojaSuya: SheetSpec | undefined
    const sheets = visto.grupos.filter((g) => g.kind === kind).flatMap((g) => { const num = numeros(g.sheets); return g.sheets.map((s, n) => ({ s, n, num: num[n], hoja: g.hoja })) }).flatMap(({ s, n, num, hoja: suya }): Hoja[] => {
      if (!empezada(s) || (tab && tabs.length > 1 && suTablero(s) !== tab)) return []
      const placed = s.placed.flatMap((p): Puesta[] => {
        const c = cruce.get(p.i), i = c && fila.get(c.to), at = i === undefined ? undefined : lugar.get(i)
        if (!c || i === undefined || at === undefined) return []
        const { l, a } = rows[i], w = p.rot ? a : l, h = p.rot ? l : a
        return p.w >= w - 0.05 && p.h >= h - 0.05 ? [{ ...p, i: at, u: c.to, ...(c.chica && { w, h }) }] : []
      })
      if (!placed.length) return []
      const usedPct = placed.length === s.placed.length ? s.usedPct : (s.usedPct * placed.reduce((t, p) => t + p.w * p.h, 0)) / s.placed.reduce((t, p) => t + p.w * p.h, 0)
      const { fija: _f, ...hoja } = s
      hojaSuya ??= suya
      return [{ ...hoja, placed, usedPct, lugar: n, num, ...(!placed.some((p) => pieceState[String(p.u! + 1)]) && { fija: true }) }]
    })
    // Solo las empezadas: las demás se acomodan al abrir la obra, y se guardan con la siguiente marca.
    return sheets.length ? { ...(tab && tabs.length > 1 && { mat: tab.key }), ...(hojaSuya && { hoja: hojaSuya }), sig: 'empezadas', plan: { sheets, tooBig: [], cuts: [], tried: 0, cutM: 0, cutCount: 0, mode: 'mixto', bound: 0, optimo: false, ajustes: 0, refilados: 0, motor: 2, terminado: false } satisfies SheetPlan } : undefined
  }
  const [tablero, ...otros] = tabs.map((t) => guarda('Tablero', t.idx, t)), fondo = guarda('Fondo 3 mm', rows.flatMap((p, i) => (p.mdf ? [i] : [])))
  return {
    ...base, conSueltas: true, sheetPlan: { at: new Date().toISOString(), ...(visto.hoja && { hoja: visto.hoja }), ...(tablero && { tablero }), ...(fondo && { fondo }), ...(otros.some(Boolean) && { otros: otros.filter((x) => !!x) }) },
    ...(Object.keys(pieceState).length && { pieceState }), ...(assemblyDone.length && { assemblyDone }),
  }
}

/**
 * Guarda el despiece corregido de la obra (o lo quita, para volver al calculado). Con `data` (lo que se está viendo) las
 * piezas que no cambiaron conservan su avance; sin él, empieza de cero.
 */
export async function saveJobPieces(jobId: string, pieces: BPiece[] | undefined, data?: ShopData): Promise<SobraAviso | undefined> {
  const clean = (pieces ?? []).map((p) => (data?.pieces.some((o) => mismaPieza(p, o)) ? { ...p, n: p.n.trim(), q: Math.round(p.q) } : limpia(p))).filter((p) => p.n && p.l > 0 && p.a > 0 && p.q > 0)
  return conSobrantes(jobId, () => mutateJob(jobId, (job) => (clean.length || !hasMarks(job) || !data ? conPiezas(job, clean, data, false) : conPiezas(job, data.calculado?.().pieces ?? [], data, true))))
}

/** Una hoja de la obra a la que ya se le cortó algo. Sus piezas (`i`) son el lugar entre las que llevan cantidad. `parte`: todavía le faltan piezas. */
export type HojaEmpezada = { n: number; sheet: Sheet; parte?: true; /** Si va a medias, cuáles de sus lugares ya se cortaron. */ hechas?: number[] }
/** Las hojas que la obra ya empezó a cortar, para que la Lista de cortes las enseñe quietas en su lugar. */
export function hojasEmpezadas(job: QuoteJob | undefined, data: ShopData): HojaEmpezada[] {
  if (!hasMarks(job)) return []
  const j = job!, de = data.pieces.filter((p) => p.q > 0).flatMap((p, i) => Array.from({ length: p.q }, () => i)), cortada = (u: number) => stateOf(j, u + 1) >= 1
  return (data.hojas?.().grupos ?? []).flatMap((g) => g.sheets.flatMap(({ num: _n, lugar: _l, fija, ...s }: Hoja, n): HojaEmpezada[] => {
    if (!s.placed.length || (!fija && !s.placed.some((p) => cortada(p.i))) || s.placed.some((p) => de[p.i] === undefined)) return []
    return [{ n, sheet: { ...s, placed: s.placed.map(({ u: _u, ...p }: Puesta) => ({ ...p, i: de[p.i] })) }, ...(!s.placed.every((p) => cortada(p.i)) && { parte: true, hechas: s.placed.flatMap((p, k) => (cortada(p.i) ? [k] : [])) }) }]
  }))
}

/** Un material de la Lista de cortes con su acomodo. `de`: qué renglón de las piezas es cada lugar del acomodo. `cortadas`: qué hojas ya se cortaron. `partes`: las que van a medias, con los lugares ya cortados (`deObra`: la obra ya la tenía empezada). */
export type HojasLista = { de: number[]; plan: SheetPlan; hoja: SheetSpec; cortadas: number[]; partes?: ParteLista[] }
type ParteLista = { si: number; hechas: number[]; deObra?: true }
/**
 * Guarda en la obra lo de la Lista de cortes: las piezas con su tablero y su giro, las hojas como se ven allá y las que ya se
 * cortaron. Si la obra ya llevaba piezas cortadas y la lista trae esas mismas hojas sin mover, también se guarda como se ve.
 * Si no las trae, esas hojas mandan y `acomodo` sale en falso; con las mismas piezas (`igual`) la obra se queda con todas las suyas.
 */
export async function guardarLista(jobId: string, pieces: BPiece[], x: { grupos: HojasLista[]; dir?: QuoteJob['cutDir']; rotate?: boolean; /** Los retazos que esa lista ya guardó en la retacera. */ retazos?: string[]; /** El despiece suelto del que vienen y sus hojas cortadas: sus sobrantes pasan a ser de la obra. */ suelto?: DeLista }, data: ShopData, q: Quote | undefined, business: Business): Promise<{ acomodo: boolean; igual?: boolean }> {
  const clean = pieces.map(limpia), { rows, copies } = rowsOf(clean), { cfg } = quoterSettings(business)
  const fila = new Map(copies.flatMap((c, i) => c.map((u) => [u, i] as const)))
  let u0 = 0
  const renglon = clean.map((p) => { const i = fila.get(u0)!; u0 += p.q; return i })
  // Los materiales que son el mismo tablero (o fondo) van juntos, y todo pasa de los renglones de la lista a los de la obra.
  const juntos: Juntos = new Map()
  for (const g of x.grupos) {
    const p = clean[g.de[0]]
    if (!p) continue
    const k = p.mdf ? 'fondo' : tablaKey(p.mat), y = juntos.get(k), n = y?.plan.sheets.length ?? 0
    const sheets = [...(y?.plan.sheets ?? []), ...g.plan.sheets.map((s) => ({ ...s, placed: s.placed.map(({ u: _u, ...m }: Puesta) => ({ ...m, i: renglon[g.de[m.i]] })) })).map(({ num: _n, lugar: _l, fija: _f, ...s }: Hoja) => s)]
    juntos.set(k, { hoja: y?.hoja ?? g.hoja, cortadas: [...(y?.cortadas ?? []), ...g.cortadas.map((i) => i + n)], partes: [...(y?.partes ?? []), ...(g.partes ?? []).map((p) => ({ ...p, si: p.si + n }))], plan: { ...g.plan, sheets, cuts: [...(y?.plan.cuts ?? []), ...g.plan.cuts], tooBig: [...new Set([...(y?.plan.tooBig ?? []), ...g.plan.tooBig.map((i) => renglon[g.de[i]])])] } })
  }
  let acomodo = false, igualita = false
  await conSobrantes(jobId, () => mutateJob(jobId, (job) => {
    igualita = false
    const { rotate: _r, cutDir: _c, ...base } = conPiezas(job, clean, data, false)
    const next: QuoteJob = { ...base, ...(x.dir && { cutDir: x.dir }), ...(x.rotate !== undefined && { rotate: x.rotate }) }
    // Las etiquetas de las hojas que se cortaron en la lista, por renglón.
    const listas = [...juntos.values()].flatMap((g) => { const t = toUnits(g.plan, copies); return hechasDe(g, t.sheets) })
    const porFila = (us: number[]) => { const m = new Map<number, number[]>(); for (const u of us) { const i = fila.get(u)!; m.set(i, [...(m.get(i) ?? []), u]) } return m }
    const suyas = porFila(listas), marcadas = porFila(Object.keys(next.pieceState ?? {}).map((n) => Number(n) - 1))
    acomodo = [...marcadas].every(([i, us]) => us.length <= (suyas.get(i)?.length ?? 0))
    const conSuyas = acomodo && ![...juntos.values()].some((g) => g.partes?.some((p) => p.deObra)) ? undefined : conEmpezadas(juntos, next, rows)
    if (conSuyas) {
      // La lista no movió lo empezado: cada marca sigue en su pieza y las demás hojas quedan como se ven allá.
      const pieceState = { ...next.pieceState }
      for (const g of conSuyas.values()) { const t = toUnits(g.plan, copies); for (const u of hechasDe(g, t.sheets)) pieceState[String(u + 1)] = Math.max(1, pieceState[String(u + 1)] ?? 1) }
      acomodo = true
      return conHojas(next, conSuyas, { pieceState, conSueltas: true })
    }
    const pieceState: Record<string, number> = { ...(!acomodo && next.pieceState) }
    for (const [i, us] of suyas) {
      const antes = (marcadas.get(i) ?? []).map((u) => stateOf(next, u + 1)).sort((a, b) => b - a)
      if (acomodo) us.forEach((u, n) => { pieceState[String(u + 1)] = Math.max(1, antes[n] ?? 1) })
      else for (const u of copies[i].filter((u) => !pieceState[String(u + 1)]).slice(0, Math.max(0, us.length - antes.length))) pieceState[String(u + 1)] = 1
    }
    const conMarcas = { ...(Object.keys(pieceState).length && { pieceState, conSueltas: true }) }
    const mismas = clean.length === data.pieces.length && clean.every((p, i) => { const o = limpia(data.pieces[i]); return mismaPieza(p, o) && p.q === o.q && !!p.ranura === !!o.ranura && p.giro === o.giro && (!p.mat || !o.mat || tablaKey(p.mat) === tablaKey(o.mat)) })
    if (!acomodo && job.sheetPlan && mismas && (!x.dir || x.dir === (job.cutDir ?? 'auto')) && (x.rotate === undefined || job.rotate == null || x.rotate === job.rotate)) {
      igualita = true
      return { ...job, ...conMarcas, sheetPlan: data.acomodo?.() ?? job.sheetPlan }
    }
    return acomodo ? conHojas(next, juntos, conMarcas) : { ...next, ...conMarcas }
  }), x.retazos, x.suelto)
  /** La obra con las hojas de la lista, y la huella que va a pedir para estas mismas piezas. */
  function conHojas(next: QuoteJob, juntos: Juntos, conMarcas: Partial<QuoteJob>): QuoteJob {
    const { pieceState: _p, sheetPlan: _s, useOffcuts: habia = [], ...sinPlan } = next, normal = sheetOf(cfg), igual = (a: SheetSpec, b: SheetSpec) => a.l === b.l && a.a === b.a && a.sierra === b.sierra && a.refile === b.refile
    const varios = tablerosDe(rows).length > 1
    // Los retazos que se usaron en la lista, y los que la obra ya había sacado de la retacera.
    const quedan = [...habia], usados: NonNullable<QuoteJob['useOffcuts']> = [...juntos].flatMap(([k, g]) => g.plan.sheets.flatMap((s) => {
      if (!s.size) return []
      const kind = k === 'fondo' ? 'fondo' as const : 'tablero' as const, n = quedan.findIndex((o) => o.kind === kind && o.l === s.size!.l && o.a === s.size!.a)
      return [{ ...(n >= 0 ? quedan.splice(n, 1)[0] : { l: s.size.l, a: s.size.a, kind, ...(kind === 'tablero' && x.rotate === false && { veta: true as const }) }), ...(varios && kind === 'tablero' && { mat: k }) }]
    })), useOffcuts = [...usados, ...quedan.filter((o) => o.taken)]
    const limpio: QuoteJob = { ...sinPlan, ...(useOffcuts.length && { useOffcuts }) }
    const huecos = [...juntos].map(([k, g]) => ({ k, g, slot: { sig: '', plan: { ...g.plan, sheets: [], tooBig: [] }, ...(varios && k !== 'fondo' && { mat: k }), ...(!igual(g.hoja, k === 'fondo' ? hojaDe('fondo', normal) : normal) && { hoja: g.hoja }) } as PlanSlot }))
    const arma = (slots: { k: string; slot: PlanSlot }[]) => { const [tablero, ...otros] = slots.filter((s) => s.k !== 'fondo').map((s) => s.slot), fondo = slots.find((s) => s.k === 'fondo')?.slot; return { at: new Date().toISOString(), hoja: normal, ...(tablero && { tablero }), ...(fondo && { fondo }), ...(otros.length && { otros }) } }
    // La huella es la que va a pedir la obra para estas mismas piezas y su hoja.
    const { corridas } = jobPlans(q, business, { ...limpio, sheetPlan: arma(huecos) }, clean)
    const slots = huecos.flatMap(({ k, g, slot }) => { const c = corridas.find((y) => (k === 'fondo' ? y.kind !== 'Tablero' : y.kind === 'Tablero' && (!varios || tablaKey(y.mat) === k))); return c?.lector ? [{ k, slot: { ...slot, ...c.lector.paraGuardar(g.plan) } }] : [] })
    return { ...limpio, ...conMarcas, sheetPlan: arma(slots) }
  }
  return { acomodo, ...((igualita as boolean) && { igual: true }) }
}
type Juntos = Map<string, { hoja: SheetSpec; plan: SheetPlan; cortadas: number[]; partes?: ParteLista[] }>
/** Las etiquetas de lo que ya se cortó en la lista: hojas completas y lo hecho de las que van a medias. */
const hechasDe = (g: { cortadas: number[]; partes?: ParteLista[] }, sheets: Sheet[]) => [...g.cortadas.flatMap((i) => sheets[i].placed.map((p) => p.i)), ...(g.partes ?? []).flatMap((x) => x.hechas.map((k) => sheets[x.si].placed[k].i))]
/** Las hojas de la lista con las etiquetas de las que la obra ya empezó. Sin nada si alguna de esas hojas no viene igual en la lista. */
function conEmpezadas(juntos: Juntos, job: QuoteJob, rows: BPiece[]): Juntos | undefined {
  const tabs = tablerosDe(rows), out: Juntos = new Map(juntos), sp = job.sheetPlan
  const slots = [...(sp?.tablero ? [sp.tablero] : []), ...(sp?.otros ?? [])].map((s) => ({ s, t: tabs.find((t) => t.key === s.mat) ?? tabs[0] })).map(({ s, t }) => ({ k: t?.key ?? '', idx: t?.idx ?? [], s }))
  if (sp?.fondo) slots.push({ k: 'fondo', idx: rows.flatMap((p, i) => (p.mdf ? [i] : [])), s: sp.fondo })
  if (!slots.length) return undefined
  const de = (s: Hoja) => `${s.size ? `${s.size.l}x${s.size.a}` : ''}:${s.placed.map((p) => [p.i, ...[p.x, p.y, p.w, p.h].map((n) => Math.round(n * 10))].join()).sort().join(';')}`
  for (const { k, idx, s } of slots) {
    const g = out.get(k)
    if (!g) return undefined
    const sheets: Hoja[] = [...g.plan.sheets], llaves = sheets.map(de), usadas = new Set<number>()
    for (const h of s.plan.sheets as Hoja[]) {
      const suya = { ...h, placed: h.placed.map((p) => ({ ...p, i: idx[p.i] })) }, k2 = de(suya), at = llaves[h.lugar ?? -1] === k2 && !usadas.has(h.lugar!) ? h.lugar! : llaves.findIndex((x, i) => x === k2 && !usadas.has(i))
      if (at < 0) return undefined
      usadas.add(at)
      const { lugar: _l, ...igual } = suya
      sheets[at] = igual
    }
    out.set(k, { ...g, plan: { ...g.plan, sheets } })
  }
  return out
}

/** La obra ya está «En corte» o más adelante: puede llevar piezas cortadas aunque nadie las haya marcado. */
const yaEnCorte = (job?: QuoteJob) => !!job && STAGES.indexOf(job.stage) >= STAGES.indexOf('corte')

/**
 * Antes de cambiar la cotización de una obra que ya se empezó sin sus piezas guardadas (con marcas de antes, o desde «En
 * corte» aunque no tenga ninguna): se le quedan las piezas que se están viendo, para que cada marca siga en la suya y no se
 * corte otra cosa sin saberlo. Si ya tenía sus piezas pero no sus herrajes, se le quedan los que se ven. Si la cotización
 * cambió, la obra avisa y ofrece las nuevas. Una con mueble en 3D trae sus piezas desde que empezó: en corte se le quedan
 * también las hojas y la veta que se ven.
 */
export async function fijaPiezas(q: Quote, business: Business): Promise<void> {
  const marcas = hasMarks(q.job)
  const sinHojas = !marcas && !!q.job?.pieces?.length && !q.job.sheetPlan && lleva3D(q)
  if (!(marcas || yaEnCorte(q.job)) || (herrajesFijos(q.job) && !sinHojas)) return
  const data = shopData(q, business)
  if (q.job!.pieces?.length && !herrajesFijos(q.job) && data.calculado?.().source === 'medidas') {
    // Sin `con3D`: esas piezas no las guardó esta versión.
    await mutateJob(q.id, (job) => (!job.pieces?.length || herrajesFijos(job) ? job : { ...job, herrajes: { ...herrajesDe(data, job.pieces)!, con3D: undefined, conAcc: undefined }, ...(!job.piezasDe && data.de && { piezasDe: data.de }) }))
  }
  if (q.job!.pieces?.length ? !sinHojas : data.source !== 'medidas') return
  // Sin marcas también se guarda el acomodo que se ve, como con la primera marca. Con un solo tablero la veta sale de la
  // cotización, así que se apunta; con varios, cada pieza ya dice la suya.
  const veta = marcas ? !!q.quoter?.base?.opts.veta : tablerosDe(data.pieces).length > 1 ? undefined : cutPlan(q, business).veta
  await mutateJob(q.id, (job) => (job.pieces?.length && (!sinHojas || hasMarks(job) || job.sheetPlan) ? job : { ...keepPieces(hasMarks(job) ? job : keepPlan(job, data), data), ...((!marcas || !job.sheetPlan) && job.rotate == null && veta !== undefined && { rotate: !veta }) }))
}

/** Pasa la obra a otras piezas de la app (las de la cotización de hoy o las corregidas), sin perder las marcas de las que no cambian. */
export async function usarPiezas(jobId: string, pieces: BPiece[], data: ShopData): Promise<SobraAviso | undefined> {
  return conSobrantes(jobId, () => mutateJob(jobId, (job) => conPiezas(job, pieces, data, true)))
}
/**
 * La obra con su mueble cambiado, para guardarla junto con su cotización (ver `cambiarMueble`). `antes`: lo que se ve hoy en
 * el taller; `despues`: lo que sale de la cotización ya cambiada. Una que todavía no se corta y no tiene piezas guardadas
 * queda igual (sus piezas salen solas de la cotización), salvo que el mueble ya sea de 3D: esas se guardan siempre, para que
 * un teléfono sin actualizar no corte otras.
 */
export function conOtroMueble(job: QuoteJob, antes: ShopData, despues: ShopData): QuoteJob {
  return (job.pieces?.length || hasMarks(job) || yaEnCorte(job) || despues.de3D) && despues.pieces.length ? conPiezas(job, despues.pieces, antes, true, despues) : job
}
/**
 * La obra nueva de una cotización con un mueble editado en 3D ya nace con sus piezas guardadas: un teléfono sin actualizar no
 * entiende el 3D y sacaría otras. Las demás se quedan igual.
 */
export function conPiezasDe3D(q: Quote, business: Business, job: QuoteJob): QuoteJob {
  if (job.pieces?.length || !lleva3D(q)) return job
  const d = shopData(q, business, job)
  return d.source === 'medidas' ? keepPieces(job, d) : job
}
/** Después de cambiar la cotización en el Cotizador: una obra con muebles en 3D que nadie ha empezado ni corregido sigue a su cotización. `antes`: la cotización como estaba. Que nadie las corrigió se sabe por la huella con que se guardaron, no por lo que saldría con los costos de hoy. */
export async function sigue3D(antes: Quote, q: Quote, business: Business): Promise<void> {
  if (!lleva3D(q) && !lleva3D(antes)) return
  await mutateJob(q.id, (job) => {
    if (hasMarks(job) || (job.pieces?.length && (yaEnCorte(job) || !job.piecesAuto || huellaPiezas(job.pieces) !== job.piezasDe?.split('-')[1]))) return job
    const { pieces: _p, piecesAuto: _a, herrajes: _h, piezasDe: _d, ...libre } = job
    return conPiezasDe3D(q, business, job.pieces?.length ? libre : job)
  })
}
/** «Ya las revisé»: guarda en la obra las piezas que se están viendo (ver `porRevisar`). */
export async function guardaPiezas(jobId: string, data: ShopData): Promise<void> {
  await mutateJob(jobId, (job) => keepPieces(job, data))
}
/** Con un mueble en 3D por revisar no se marca nada: el otro teléfono pudo estar viendo otras piezas. */
const pideRevisar = (job: QuoteJob, data?: ShopData) => { if (data?.porRevisar && !job.pieces?.length) throw new Error('Antes de marcar, revisa las piezas del mueble en 3D: toca «Ya las revisé» en el aviso de esta obra.') }

/** El taller de una cotización como si nadie hubiera tocado su obra. */
export const tallerNuevo = (q: Quote, business: Business, job: QuoteJob | undefined, title?: string): ShopData => shopData(q, business, sinAvance(job), title)

/** «Dejarla como está»: ya no se avisa por ese cambio de la cotización. */
export async function dejarPiezas(jobId: string, data: ShopData): Promise<void> {
  const de = data.de
  await mutateJob(jobId, (job) => ({ ...job, ...(de && { piezasDe: de }), ...(data.de3D && job.pieces?.length && { herrajes: { ...(herrajesFijos(job) ?? herrajesDe(data, job.pieces)!), con3D: true as const, conAcc: true as const } }) }))
}

/**
 * Qué cambia de un despiece a otro, en palabras del taller. Vacío = son las mismas piezas. `corte`: solo lo que cambia al
 * cortar, en centímetros (una pieza igual con otro nombre no se dice), como se enseña al cambiar un mueble en 3D.
 */
export function cambiosDe(antes: BPiece[], ahora: BPiece[], corte = false): string[] {
  if (corte) [antes, ahora] = sinRenombradas(antes, ahora)
  const junta = (ps: BPiece[]) => { const m = new Map<string, { n: string; t: string; q: number }>(); for (const p of ps) { const t = corte ? `${cmTexto(p.l)} × ${cmTexto(p.a)} cm` : `${Math.round(p.l)} × ${Math.round(p.a)} mm`, k = `${p.n}|${t}`; const x = m.get(k); if (x) x.q += p.q; else m.set(k, { n: p.n, t, q: p.q }) } return m }
  const a = junta(antes), b = junta(ahora), out: string[] = []
  const van = [...a].filter(([k, x]) => b.get(k)?.q !== x.q).map(([, x]) => x), vienen = [...b].filter(([k, x]) => a.get(k)?.q !== x.q).map(([, x]) => x)
  for (const n of new Set([...vienen, ...van].map((x) => x.n))) {
    const de = (l: typeof van) => l.filter((x) => x.n === n).map((x) => `${x.q} de ${x.t}`).join(' y ')
    const v = de(van), w = de(vienen)
    out.push(v && w ? `${n}: ${w} (antes ${v})` : w ? `${n}: se agrega ${w}` : `${n}: ya no lleva ${v}`)
  }
  return out
}

/** Los dos despieces sin las piezas de la misma medida que solo cambiaron de nombre. */
function sinRenombradas(antes: BPiece[], ahora: BPiece[]): [BPiece[], BPiece[]] {
  const copia = (ps: BPiece[]) => ps.map((p) => ({ p: { ...p }, libre: p.q })), a = copia(antes), b = copia(ahora), medida = (p: BPiece) => `${d1(p.l)}|${d1(p.a)}|${p.mdf ? 1 : 0}`
  for (const otra of [false, true]) for (const x of a) for (const y of b) if ((x.p.n !== y.p.n) === otra && medida(x.p) === medida(y.p)) {
    const n = Math.min(x.libre, y.libre)
    x.libre -= n; y.libre -= n
    if (otra) { x.p.q -= n; y.p.q -= n }
  }
  const quedan = (l: typeof a) => l.map((x) => x.p).filter((p) => p.q > 0)
  return [quedan(a), quedan(b)]
}

/** Qué cambia de las patas y los herrajes, en palabras del taller. */
export function cambiosHerrajes(antes: ShopData, ahora: ShopData): string[] {
  const out: string[] = [], apoyo = (d: ShopData) => [...(d.apoyo?.otros ?? []).map((a) => `${a.n} ${apoyoNombre(a).toLowerCase()}`), ...((d.apoyo?.niveladoras ?? d.hw.pata) ? [`${d.apoyo?.niveladoras ?? d.hw.pata} patas niveladoras`] : [])].join(' y ') || 'nada'
  const va = (n: string, a: string | number, b: string | number) => { if (a !== b) out.push(`${n}: ${b} (antes ${a})`) }
  va('Apoyo', apoyo(antes), apoyo(ahora))
  const corr = (d: ShopData) => Object.entries(d.hw.corr).filter(([, n]) => n > 0).map(([l, n]) => `${n} pares de ${l} mm`).join(' y ') || 'nada'
  va('Bisagras', antes.hw.bis, ahora.hw.bis); va('Correderas', corr(antes), corr(ahora)); va('Jaladeras', antes.hw.jal, ahora.hw.jal)
  const cub = (d: ShopData) => (d.cubiertas ?? []).map((c) => `${cubiertaNombre(c.tipo).slice(12)}, ${c.m} m`).join(' y ') || 'no se compra'
  va('Cubierta', cub(antes), cub(ahora))
  const cuanto = (d: ShopData, n: string) => { const c = d.accesorios?.find((x) => x.name === n); return c ? compradoTexto(c).slice(n.length + 2) : '0' }
  for (const n of new Set([...(antes.accesorios ?? []), ...(ahora.accesorios ?? [])].map((x) => x.name))) va(n, cuanto(antes, n), cuanto(ahora, n))
  if (ahora.jalas) va('Diseño de jaladeras', antes.jalas ? cualesJalas(antes.jalas) : 'la normal', cualesJalas(ahora.jalas))
  return out
}

/** La cotización con sus piezas corregidas, sin tocar la guardada. */
function sellada(q: Quote): Quote {
  const s = q.quoter!
  const specs = s.cut && [s.cut.spec, ...(s.cut.more ?? [])].map((x) => sellarSpec(x))
  return { ...q, quoter: { ...sellar(s as unknown as QuoterForm), ...(specs && { cut: { ...s.cut!, spec: specs[0], ...(specs.length > 1 && { more: specs.slice(1) }), pieces: projectPieces(specs) } }), ...(s.lines && { lines: s.lines.map((l) => ({ ...l, form: sellar(l.form) })) }) } as unknown as QuoterSnapshot }
}

/**
 * Lo que hay que saber antes de seguir cortando. `cambio`: la cotización cambió después de fijar las piezas de la obra.
 * `corrige`: el mueble es de antes y hoy sale con piezas corregidas. Nada se mueve solo: con `nuevas` o `corregidas` se pasa
 * si el dueño lo toca (las corregidas, solo si no se ha marcado nada). `otro`: la cotización es la misma, pero las piezas de su
 * mueble en 3D las guardó un teléfono sin actualizar. `revisa3D`: ver `porRevisar`. `patas`: altos (mm) de los muebles con patas de madera
 * que no dicen si ya las incluyen; hay que saberlo antes de cortar.
 */
export type ObraAvisos = { patas?: number[]; cambio?: { notas: string[]; nuevas: BPiece[]; otro?: true }; revisa3D?: true; corrige?: { notas: string[]; corregidas?: BPiece[] } }
export function obraAvisos(data: ShopData, q: Quote | undefined, business: Business, job: QuoteJob | undefined, title = q?.title ?? ''): ObraAvisos {
  const out: ObraAvisos = {}, de = job?.piezasDe
  if (!job || !q?.quoter) return out
  if (data.porRevisar) out.revisa3D = true
  if (de && data.de) {
    const a = de.split('-'), b = data.de.split('-'), hoy = data.calculado?.(), nuevas = hoy?.pieces ?? []
    // Las mismas piezas con otras patas también son otro mueble. Con `con3D`, lo distinto es por los costos o una mejora de la app: no se avisa.
    // Sin `conAcc` las guardó uno que no entiende los accesorios ni las jaladeras: faltan sus tablas o lo que se compra.
    const fijo = herrajesFijos(job), otro = a[0] === b[0] && !!data.de3D && !!job.piecesAuto && ((a[1] !== b[1] && !fijo?.con3D) || (!fijo?.conAcc && llevaAcc(q)))
    if ((a[0] !== b[0] || otro) && hoy && nuevas.length) { const notas = [...(herrajesFijos(job) ? cambiosHerrajes(data, hoy) : []), ...(a[1] !== b[1] ? cambiosDe(data.pieces, nuevas) : [])]; if (notas.length) out.cambio = { notas, nuevas, ...(otro && { otro }) } }
  }
  if (data.source === 'medidas' && !job.pieces?.length && !hasMarks(job)) { const altos = quoteBases(q, quoterSettings(business).cfg).filter(faltaPatas).map((b) => altosDe(b).total); if (altos.length) out.patas = [...new Set(altos)] }
  if (out.cambio || data.source === 'guardado') return out
  const marcas = hasMarks(job)
  if (data.source === 'propuesto') {
    const hoy = marcas && !job.pieces?.length ? proposePieces(q, title, quoterSettings(business).cfg)?.pieces : undefined, notas = hoy ? cambiosDe(data.pieces, hoy) : []
    return notas.length ? { corrige: { notas } } : out
  }
  try {
    const s = q.quoter as unknown as QuoterForm, forms = [{ ...s, med: s.med ?? q.quoter.cut?.spec }, ...(q.quoter.lines ?? []).map((l) => l.form)]
    const notas = [...new Set(forms.filter((f) => !f.tv).flatMap((f) => fixNotes(f)))]
    if (!notas.length) return out
    const corregidas = shopPieces(sellada(q), business, sinAvance(job), title).pieces
    if (cambiosDe(data.pieces, corregidas).length) out.corrige = { notas, ...(!marcas && { corregidas }) }
  } catch { /* medidas fuera de rango: sin aviso */ }
  return out
}

// ── Avance por pieza ────────────────────────────────────────────────────────────────────────────────────────────────
export const PIECE_STATES = ['Por cortar', 'Cortada', 'Enchapada', 'Armada'] as const
export const stateOf = (job: QuoteJob, no: number) => Math.min(3, Math.max(0, job.pieceState?.[String(no)] ?? 0))

/**
 * La primera marca guarda las piezas en la obra: así los números ya no se mueven aunque después cambie la cotización o la
 * plantilla. Un despiece propuesto con marcas de antes no se guarda: esa obra sigue con la plantilla de siempre.
 */
function keepPieces(job: QuoteJob, data?: ShopData): QuoteJob {
  if (!data?.pieces.length || job.pieces?.length || !(data.source === 'medidas' || (data.source === 'propuesto' && !hasMarks(job)))) return job
  return { ...job, pieces: data.pieces, piecesAuto: true, herrajes: herrajesDe(data, data.pieces), ...(data.de && { piezasDe: data.de }) }
}

/**
 * La primera marca también guarda el acomodo que se está viendo: desde ahí la obra ya no se mueve sola. Si después cambia
 * algo (piezas, retazos, sentido), la siguiente marca guarda el nuevo, que trae iguales las hojas ya empezadas.
 */
function keepPlan(job: QuoteJob, data?: ShopData): QuoteJob {
  const marcas = hasMarks(job)
  if (marcas && (!job.sheetPlan || !data || data.acomodoDe !== job.sheetPlan.at)) return job
  const sheetPlan = data?.acomodo?.()
  if (marcas) return sheetPlan && slotsDe(sheetPlan).map((s) => s?.sig).join() !== slotsDe(job.sheetPlan).map((s) => s?.sig).join() ? { ...job, sheetPlan } : job
  return { ...job, conSueltas: true, ...(sheetPlan && { sheetPlan }) }
}

/**
 * Marca el avance de una o varias piezas sobre lo guardado en ese momento: dos toques seguidos en piezas distintas no se
 * pisan. `data` es el despiece que se está viendo (`shopData`): se queda guardado con la primera marca. Si con eso se completa
 * una hoja, sus sobrantes entran solos a la retacera (y salen si se le quita la marca): regresa cuántos.
 */
export async function setPieceStates(jobId: string, nos: number[], state: number, data?: ShopData): Promise<SobraAviso | undefined> {
  if (!nos.length) return undefined
  return conSobrantes(jobId, () => mutateJob(jobId, (job0) => {
    pideRevisar(job0, data)
    // Primero el acomodo: con las piezas ya guardadas serían «de antes».
    const { pieceState, ...rest } = keepPieces(keepPlan(job0, data), hasMarks(job0) && data?.source === 'propuesto' ? undefined : data)
    const next = { ...(pieceState ?? {}) }
    for (const no of nos) if (state <= 0) delete next[String(no)]; else next[String(no)] = Math.min(3, state)
    return { ...rest, ...(Object.keys(next).length && { pieceState: next }) }
  }))
}
export const setPieceState = (jobId: string, no: number, state: number, data?: ShopData): Promise<SobraAviso | undefined> => setPieceStates(jobId, [no], state, data)

/** Palomea o despalomea un paso del armado sobre lo guardado en ese momento, para que no se pierda al cambiar de pestaña. */
export async function toggleAssemblyStep(jobId: string, step: number, data?: ShopData): Promise<void> {
  await mutateJob(jobId, (job0) => {
    pideRevisar(job0, data)
    const { assemblyDone, ...rest } = keepPieces(keepPlan(job0, data), hasMarks(job0) && data?.source === 'propuesto' ? undefined : data)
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
export type CutStep = { no: number; /** Su letra: la misma en la lista, la etiqueta y el dibujo. */ code?: string; name: string; l: number; a: number; edges: string; x: number; y: number; w: number; h: number }
/** Un corte en su turno: 1 = seccionar la hoja con la sierra circular; 2 = en la sierra de mesa, dentro de la sección `sec`. */
export type OrderCut = Cut & { stage: 1 | 2; sec?: string; /** De dónde se mide la guía: la orilla ya refilada (mm). */ orilla?: number }
/** Pedazo de hoja que sale al seccionar (A, B, C…), medido desde la orilla izquierda y de arriba de la hoja. */
export type CutSection = { label: string; x: number; y: number; w: number; h: number; nos: number[] }
export type CutSheet = { kind: 'Tablero' | 'Fondo 3 mm'; /** De qué tablero es, cuando la obra lleva más de uno. */ mat?: Tabla; /** Su refilado, si no es el de «Mis costos». */ refile?: number; index: number; l: number; a: number; usedPct: number; steps: CutStep[]; /** Retazos que sobran de esta hoja y vale la pena guardar (mm, de mayor a menor; con `veta`, el largo corre con ella). */ rest?: { l: number; a: number; veta?: true }[]; /** Es un retazo de la obra (no una hoja entera). */ offcut?: boolean; /** Cortes de sierra en orden, cada uno de lado a lado del pedazo que se corta: primero los de seccionar y luego sección por sección. */ cuts: OrderCut[]; /** Secciones de la hoja (vacío si es chica y va directo a la sierra de mesa). */ sections: CutSection[]; /** Árbol de cortes de cada sección (falta si no salió en guillotina). */ roots?: CutRoot[]; /** Los cortes uno por uno, con la guía medida desde la orilla ya refilada. */ saw?: Corte[] }
/**
 * Un corte en su turno. `nos`: las piezas que quedan entre la guía y el disco. `salen`: las que con ese corte ya quedaron a su
 * medida. `trozo`: el pedazo que se mete a la sierra, y `linea` por dónde pasa el disco. `circular`: la hoja entera no cabe en la
 * sierra de mesa. `misma`: la guía se queda donde estaba.
 */
export type Corte = SawStep & { nos: number[]; salen: number[]; trozo: { x: number; y: number; w: number; h: number }; linea?: Cut; circular?: boolean; misma?: boolean }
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
  const title = (s: CutSheet) => `${s.offcut ? 'Retazo' : 'Hoja'} ${s.index}${s.mat ? ` de ${tablaNombre(s.mat)}` : ''}`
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
    const k = [p.n, p.l, p.a, p.e, p.mdf ? 1 : 0, p.ranura ? 1 : 0, tablaKey(p.mat), p.giro].join('|')
    let i = at.get(k)
    if (i === undefined) { i = rows.length; at.set(k, i); rows.push({ ...p }); copies.push([]) } else rows[i].q += p.q
    for (let c = 0; c < p.q; c++) copies[i].push(no++)
  }
  return { rows, copies }
}
/** Pasa el acomodo de renglones y copias a las etiquetas de la obra. Las hojas ya empezadas traen dicha su etiqueta; las demás toman las que quedan. */
function toUnits<T extends OptLayout>(l: T, copies: number[][]): T {
  const dadas = new Set(l.sheets.flatMap((s) => (s.placed as Puesta[]).flatMap((p) => p.u ?? [])))
  const libres = dadas.size ? copies.map((c) => c.filter((u) => !dadas.has(u))) : copies, n = copies.map(() => 0)
  return { ...l, sheets: l.sheets.map((s) => ({ ...s, placed: (s.placed as Puesta[]).map((p) => ({ ...p, i: p.u ?? libres[p.i][n[p.i]++] })) })), tooBig: l.tooBig.flatMap((i) => libres[i]) }
}

/** «Tablero», «Fondo 3 mm» o, si la obra lleva varios, su tablero: «Madera 18». */
export const tipoDeHoja = (s: Pick<CutSheet, 'kind' | 'mat'>): string => (s.mat ? tablaNombre(s.mat).replace(/^./, (c) => c.toUpperCase()) : s.kind)
/** El número con que se ve cada hoja (los retazos se cuentan aparte). Las que ya se empezaron conservan el suyo; las demás toman los que quedan. */
function numeros(sheets: Hoja[]): number[] {
  const usados = [false, true].map((r) => new Set(sheets.flatMap((s) => (!!s.size === r && s.num ? [s.num] : [])))), n = [0, 0], dados = [new Set<number>(), new Set<number>()]
  return sheets.map((s) => {
    const r = s.size ? 1 : 0
    if (s.num && !dados[r].has(s.num)) { dados[r].add(s.num); return s.num }
    do n[r]++; while (usados[r].has(n[r]))
    return n[r]
  })
}

/** Las hojas del acomodo guardado de las que ya se cortó algo, con sus etiquetas. Vacío si el acomodo es de otras piezas. */
function empezadas(plan: SheetPlan, rows: BPiece[], idx: number[], copies: number[][], j: QuoteJob): Hoja[] {
  const cuenta = new Map<number, number>(), cerca = (m: number, n: number) => Math.abs(m - n) < 0.06
  const suelto = { ...plan, sheets: plan.sheets.map((s) => ({ ...s, placed: s.placed.map((p) => ({ ...p, i: idx[p.i] ?? -1 })) })), tooBig: [] }
  for (const p of suelto.sheets.flatMap((s) => s.placed)) {
    const row = rows[p.i], n = (cuenta.get(p.i) ?? 0) + 1
    if (!row || n > row.q || !cerca(p.w, p.rot ? row.a : row.l) || !cerca(p.h, p.rot ? row.l : row.a)) return []
    cuenta.set(p.i, n)
  }
  const u = toUnits(suelto, copies), num = numeros(plan.sheets)
  return (suelto.sheets as Hoja[]).flatMap((s, n) => (s.fija || u.sheets[n].placed.some((p) => stateOf(j, p.i + 1) >= 1) ? [{ ...s, lugar: s.lugar ?? n, num: num[n], placed: s.placed.map((p, k) => ({ ...p, u: u.sheets[n].placed[k].i })) }] : []))
}
/** `planSheets` pone primero las hojas fijas; aquí cada una regresa a su número de hoja. */
function enSuLugar(plan: SheetPlan, fijas: number): SheetPlan {
  const todas = plan.sheets.map((s, n) => ({ s: s as Hoja, c: plan.cuts[n] ?? [] }))
  const quietas = todas.slice(0, fijas).sort((a, b) => (a.s.lugar ?? 0) - (b.s.lugar ?? 0)), resto = todas.slice(fijas), out: typeof todas = []
  while (quietas.length || resto.length) out.push(quietas.length && (!resto.length || (quietas[0].s.lugar ?? 0) <= out.length) ? quietas.shift()! : resto.shift()!)
  return { ...plan, sheets: out.map(({ s: { lugar: _l, ...s } }) => s), cuts: out.map((x) => x.c) }
}

/** Los cortes de una hoja (con las piezas en etiquetas) siguiendo cada pedazo: qué se mete, por dónde pasa el disco y qué sale ya terminado. */
function cortesDe(s: Sheet, spec: SheetSpec, no: (u: number) => number): Corte[] {
  const L = s.size?.l ?? spec.l, A = s.size?.a ?? spec.a, grande = Math.max(L, A) > SECTION_OVER, E = 0.06
  // La hoja entera no cabe en la sierra de mesa: si se puede, primero se secciona atravesada con la circular.
  const pasos = sawSteps(grande && !s.dir ? { ...s, dir: L >= A ? 'ancho' : 'largo' } : s, spec), r = pasos[0].guia
  const nos = (l: number[]) => l.map((j) => no(s.placed[j].i))
  type Trozo = { x: number; y: number; w: number; h: number; js: number[] }
  const trozos: Trozo[] = [{ x: r, y: r, w: L - 2 * r, h: A - 2 * r, js: s.placed.map((_, j) => j) }]
  const ultimo = new Map<number, number>(), out: Corte[] = []
  if (r > 0) out.push({ ...pasos[0], nos: nos(pasos[0].piezas), salen: [], trozo: { x: 0, y: 0, w: L, h: A }, ...(grande && { circular: true }) })
  for (const st of pasos.slice(1)) {
    const v = st.sentido === 'ancho', t = trozos.find((x) => st.piezas.every((j) => x.js.includes(j)))
    if (!t) continue
    const { js, ...trozo } = t, antes = out[out.length - 1]
    const lo = v ? t.x : t.y, hi = lo + (v ? t.w : t.h), g = st.guia
    const a = Math.min(...st.piezas.map((j) => (v ? s.placed[j].x : s.placed[j].y)))
    // Sobrante antes de la pieza: contra la guía queda lo que sigue y se quita la orilla.
    const orilla = st.piezas.length === js.length && a > lo + E && a >= hi - g - 0.2
    const c = orilla ? hi - g : lo + g
    const mide = (x0: number, x1: number, l: number[]): Trozo => (v ? { x: x0, y: t.y, w: x1 - x0, h: t.h, js: l } : { x: t.x, y: x0, w: t.w, h: x1 - x0, js: l })
    const quedan = js.filter((j) => !st.piezas.includes(j))
    trozos.splice(trozos.indexOf(t), 1, orilla ? mide(c, hi, js) : mide(lo, c, st.piezas), ...(!orilla && quedan.length ? [mide(c + spec.sierra, hi, quedan)] : []))
    for (const j of js) ultimo.set(j, out.length)
    const circular = grande && st.tipo === 'tira'
    out.push({ ...st, nos: nos(st.piezas), salen: [], trozo, linea: v ? { x1: c, y1: t.y, x2: c, y2: t.y + t.h } : { x1: t.x, y1: c, x2: t.x + t.w, y2: c }, ...(circular && { circular }), ...(antes?.linea && antes.guia === g && !!antes.circular === circular && { misma: true }) })
  }
  // La hoja que es una sola pieza no lleva cortes.
  if (!out.length && s.placed.length) out.push({ n: 0, tipo: 'refila', sentido: 'largo', guia: 0, piezas: pasos[0].piezas, texto: 'Sale completa: no lleva cortes.', nos: nos(pasos[0].piezas), salen: [], trozo: { x: 0, y: 0, w: L, h: A } })
  s.placed.forEach((p, j) => out[ultimo.get(j) ?? 0]?.salen.push(no(p.i)))
  return out
}

function toSheets(lay: OptLayout, units: Label[], kind: CutSheet['kind'], spec: SheetSpec, orilla: number, veta = false): CutSheet[] {
  const num = numeros(lay.sheets)
  return lay.sheets.map((s: Sheet, i) => {
    const l = s.size?.l ?? spec.l, a = s.size?.a ?? spec.a
    const steps = [...s.placed].sort((m, n) => n.w * n.h - m.w * m.h).map((p) => ({ no: units[p.i].no, code: units[p.i].code, name: units[p.i].name, l: units[p.i].l, a: units[p.i].a, edges: units[p.i].edges, x: p.x, y: p.y, w: p.w, h: p.h }))
    return { kind, index: num[i], l, a, usedPct: s.usedPct, ...(s.size && { offcut: true }), steps, rest: usefulOffcuts(s.free, undefined, undefined, veta).map((f) => ({ l: f.w, a: f.h, ...(veta && { veta: true as const }) })), ...sectionCuts(l, a, steps, spec.sierra, lay.cuts[i] ?? [], s.size ? 0 : orilla) }
  })
}
/** Un material de un despiece suelto (sin obra) con su acomodo. `cods`: la letra de cada pieza. */
export type GrupoSuelto = { id: string; pieces: BPiece[]; cods: string[]; spec: SheetSpec; plan: SheetPlan; mat: Tabla; veta: boolean; fondo: boolean }
/**
 * Las hojas de un despiece suelto como las lee «Cortar paso a paso». Aquí no hay etiquetas: `no` es un número corrido y
 * `lugar` dice de qué material, qué hoja y qué lugar es cada uno.
 */
export function hojasSueltas(grupos: GrupoSuelto[]): { sheets: CutSheet[]; lugar: Map<number, { id: string; si: number; j: number }> } {
  const lugar = new Map<number, { id: string; si: number; j: number }>(), units: Label[] = []
  const sheets = grupos.flatMap((g) => {
    const lay: SheetPlan = { ...g.plan, tooBig: [], sheets: g.plan.sheets.map((s, si) => ({ ...s, placed: s.placed.map((p, j) => {
      const u = units.length
      units.push({ ...expandLabels([{ ...g.pieces[p.i], q: 1 }])[0], no: u + 1, code: g.cods[p.i] })
      lugar.set(u + 1, { id: g.id, si, j })
      return { ...p, i: u }
    }) })) }
    return toSheets(lay, units, g.fondo ? 'Fondo 3 mm' : 'Tablero', g.spec, g.spec.refile, g.veta).map((s, i) => ({ ...s, mat: g.mat, refile: g.spec.refile, saw: cortesDe(lay.sheets[i], g.spec, (u) => u + 1) }))
  })
  return { sheets, lugar }
}
/** Desempate del taller: más retazo aprovechado y luego menos cambios de guía. */
const shopScore = (out: CutSheet[], kind: CutSheet['kind']) => [-out.filter((s) => s.offcut).reduce((t, s) => t + s.steps.reduce((u, p) => u + p.w * p.h, 0), 0), measurePlan(out, kind).groups.length]

const KINDS = ['Tablero', 'Fondo 3 mm'] as const
type Corrida = { kind: CutSheet['kind']; /** El tablero, cuando la obra lleva más de uno (con la veta que se usa). */ mat?: Tabla; /** Su hoja y su disco, si no son los de «Mis costos». */ hojaSuya?: SheetSpec; spec: SheetSpec; plan: OptLayout; /** Con las piezas en etiquetas. */ units: boolean; lector?: LectorPlan }
/** Los acomodos con el desempate del taller ya hechos (la pantalla de la obra los pide varias veces). */
const delTaller = new Map<string, SheetPlan>()
/** Igual, los que llevan hojas que ya no se mueven. */
const conFijas = new Map<string, SheetPlan>()

/**
 * El acomodo de la obra: el que se guardó al empezar a cortar o al cotizar; si no hay, el mismo de las demás pantallas con
 * el desempate del taller. Una obra con marcas de antes, sin acomodo guardado, sigue con el de siempre: nunca se mueve sola.
 */
function jobPlans(q: Quote | undefined, business: Business, j: QuoteJob | undefined, pieces: BPiece[]): { corridas: Corrida[]; units: Label[]; copies: number[][]; hoja: SheetSpec; veta: boolean; dudaVeta: (o: JobOffcut) => boolean; dudaTabla: (o: JobOffcut) => Tabla[]; tablaDe: (o: JobOffcut) => string | undefined; gruesos: number[] } {
  const { cfg } = quoterSettings(business)
  const units = expandLabels(pieces), { rows, copies } = rowsOf(pieces)
  const marks = hasMarks(j), viejo = marks && !j?.sheetPlan
  const hoja: SheetSpec = (marks && j?.sheetPlan?.hoja) || sheetOf(cfg)
  const dir = j?.cutDir ?? 'auto', chosen = j?.useOffcuts ?? []
  const vetaBase = !!q?.quoter?.base?.opts.veta
  const conVeta = vetaBase || (q ? quoteBases(q, cfg).some((b) => b.opts.veta) : false) || q?.quoter?.cut?.girar === false
  const veta = j?.rotate != null ? !j.rotate : viejo ? vetaBase : conVeta
  // Un acomodo por tablero distinto: la melamina de 15 no sale de la misma hoja que la madera de 18.
  const tabs = tablerosDe(rows), varios = tabs.length > 1, idxFondo = rows.flatMap((p, i) => (p.mdf ? [i] : [])), retacera = varios ? listOffcuts(business) : []
  const slotDe = (tab: (typeof tabs)[number]) => (varios ? [j?.sheetPlan?.tablero, ...(j?.sheetPlan?.otros ?? [])].find((s) => s?.mat === tab.key) : j?.sheetPlan?.tablero)
  /** Los retazos a los que ya se les cortó algo, con el tablero de su hoja: de esos ya no se pregunta nada ni cambian de tablero. */
  const enCorte = new Map<JobOffcut, (typeof tabs)[number]>()
  if (marks && chosen.length) for (const tab of tabs) {
    const plan = slotDe(tab)?.plan
    for (const s of plan ? empezadas(plan, rows, tab.idx, copies, j!) : []) {
      if (!s.size) continue
      // También volteado: en otra obra pudo decirse que la veta le corre por el corto.
      const { l, a } = s.size, libres = chosen.filter((o) => o.kind === 'tablero' && !enCorte.has(o)), igual = libres.filter((o) => o.l === l && o.a === a), de = igual.length ? igual : libres.filter((o) => o.l === a && o.a === l)
      const o = de.find((x) => x.mat === tab.key) ?? de[0]
      if (o) enCorte.set(o, tab)
    }
  }
  /** Un retazo va con el tablero de su grueso; si no se sabe, con el primero. */
  const deTab = (o: (typeof chosen)[number]) => { const ya = enCorte.get(o); if (ya) return ya; const suyo = o.mat && tabs.find((t) => t.key === o.mat); if (suyo) return suyo; const esp = retacera.find((x) => x.id === o.id)?.esp; return tabs.find((t) => t.mat?.esp === esp) ?? tabs[0] }
  /** Los tableros de los que puede ser un retazo, si son varios y no se ha dicho cuál (dos colores del mismo grueso, o un pedazo anotado a mano). */
  const dudaTabla = (o: JobOffcut): Tabla[] => {
    if (!varios || o.kind !== 'tablero' || viejo || o.taken || enCorte.has(o) || tabs.some((t) => t.key === o.mat)) return []
    const esp = retacera.find((x) => x.id === o.id)?.esp, de = tabs.filter((t) => t.mat && (esp === undefined || t.mat.esp === esp))
    return de.length > 1 ? de.map((t) => t.mat!) : []
  }
  /** El tablero en que se está usando, para apuntarlo antes de que salga de la retacera (allá está su grueso). */
  const tablaDe = (o: JobOffcut) => (varios && o.kind === 'tablero' && !dudaTabla(o).length ? deTab(o).key : undefined)
  const vetaDe = (tab?: (typeof tabs)[number]) => (varios && j?.rotate == null ? !!tab?.veta : veta)
  /** Su tablero lleva veta y el retazo no dice por dónde le corre. Una obra empezada sin acomodo guardado no pregunta: se movería lo ya cortado. */
  const dudaVeta = (o: JobOffcut) => o.kind === 'tablero' && !viejo && !o.taken && !enCorte.has(o) && !sabeVeta(o) && !dudaTabla(o).length && vetaDe(deTab(o))
  const grupos: { kind: CutSheet['kind']; idx: number[]; tab?: (typeof tabs)[number] }[] = [...tabs.map((tab) => ({ kind: KINDS[0], idx: tab.idx, tab })), ...(idxFondo.length ? [{ kind: KINDS[1], idx: idxFondo }] : [])]
  const corridas = grupos.flatMap(({ kind, idx, tab }): Corrida[] => {
    const fondo = kind === 'Fondo 3 mm', suVeta = !fondo && vetaDe(tab)
    const slot = fondo ? j?.sheetPlan?.fondo : slotDe(tab!)
    const spec = slot?.hoja ?? (fondo ? hojaDe('fondo', hoja) : hoja)
    const suyo = { ...(varios && tab && { mat: { ...tab.mat!, veta: suVeta } }), ...(slot?.hoja && { hojaSuya: slot.hoja }) }
    // Primero se llenan los retazos escogidos y lo demás va en hojas enteras.
    const suyos = chosen.filter((o) => (o.kind === 'fondo') === fondo && (fondo || !varios || deTab(o) === tab))
    const enPlan = marks ? (slot?.plan.sheets ?? []).flatMap((s) => (s.size ? [`${s.size.l}×${s.size.a}`] : [])) : []
    const sale = (o: JobOffcut) => { const n = enPlan.indexOf(`${o.l}×${o.a}`); if (n >= 0) enPlan.splice(n, 1); return n >= 0 }
    // El retazo que no dice por dónde le corre la veta (o de cuál tablero es) espera la respuesta, salvo que ya esté en las hojas de una obra empezada.
    const listos = suyos.filter((o) => sale(o) || !(dudaVeta(o) || dudaTabla(o).length))
    const pon = (l: JobOffcut[]) => l.map((o) => ({ l: o.l, a: o.a, q: 1 }))
    const score = (l: OptLayout) => shopScore(toSheets(l, units, kind, spec, viejo ? 0 : spec.refile), kind)
    if (viejo) {
      const stock = pon(suyos)
      const one: BPiece[] = units.map((u) => ({ n: u.name, l: u.l, a: u.a, q: 1, e: '----', mdf: u.mdf }))
      const suyas = new Set(idx.flatMap((i) => copies[i])), uidx = one.flatMap((_, i) => (suyas.has(i) ? [i] : []))
      let best: { plan: OptLayout; score: number[] } | undefined
      for (const d of dir === 'auto' ? (['auto', 'largo', 'ancho'] as const) : [dir]) {
        const plan = optimize(one, uidx, spec, fondo ? veta : suVeta, true, { dir: d, stock, stockRefile: 0, ...(!fondo && suVeta && stock.some((s) => s.l < s.a) && { exacto: true }) })
        const sc = [plan.tooBig.length, plan.sheets.filter((s) => !s.size).length, ...score(plan)]
        if (!best || sc.some((v, n) => sc.slice(0, n).every((x, m) => x === best!.score[m]) && v < best!.score[n])) best = { plan, score: sc }
      }
      return [{ ...suyo, kind, spec, plan: best!.plan, units: true }]
    }
    // El fondo de 3 mm no tiene veta.
    const opciones = (stock: ReturnType<typeof pon>): PlanOpts => ({ veta: suVeta, ...(rows.some((p) => p.giro) && { turn: rows.map((p) => p.giro) }), ...(dir !== 'auto' && { mode: dir }), ...(stock.length && { stock, stockRefile: 0 }) })
    // Lo que se guardó al empezar a cortar con todos los retazos se queda como está.
    const todos = marks && listos.length < suyos.length && !!lectorPlan(rows, idx, spec, opciones(pon(suyos))).guardado(j?.sheetPlan)
    const stock = pon(todos ? suyos : listos), o = opciones(stock)
    const lector = lectorPlan(rows, idx, spec, o)
    // Lo que ya se empezó a cortar no se mueve aunque cambien las piezas, los retazos o el sentido.
    const guardada = lector.guardado(j?.sheetPlan), previo = marks && !guardada ? slot?.plan : undefined
    const fijas = previo ? empezadas(previo, rows, idx, copies, j!) : []
    if (fijas.length) {
      const con: PlanOpts = { ...o, fijas }
      const llave = `${planSig(rows, idx, spec, con)}|${JSON.stringify(fijas.map((s) => [s.lugar, s.num, s.fija, s.placed.map((p) => p.u)]))}`
      let plan = conFijas.get(llave)
      if (!plan) { conFijas.set(llave, (plan = enSuLugar(planSheets(rows, idx, spec, { ...con, puntaje: (l) => score(toUnits(l, copies)) }), fijas.length))); if (conFijas.size > 20) conFijas.delete(conFijas.keys().next().value!) }
      return [{ ...suyo, kind, spec, plan, units: false, lector }]
    }
    const visto = guardada ?? lector.visto(q?.quoter?.sheetPlan)
    if (visto) return [{ ...suyo, kind, spec, plan: visto, units: false, lector }]
    const sig = lector.huella()
    const pide = () => planSheets(rows, idx, spec, { ...o, puntaje: (l) => score(toUnits(l, copies)) })
    const guardado = delTaller.get(sig)
    const taller = guardado ? lector.deGuardado(guardado) : pide()
    if (!guardado) { delTaller.set(sig, lector.paraGuardar(taller).plan); if (delTaller.size > 40) delTaller.delete(delTaller.keys().next().value!) }
    const plan = stock.length || dir !== 'auto' ? taller : mismoTotal(taller, lector())
    return [{ ...suyo, kind, spec, plan, units: false, lector }]
  })
  return { corridas, units, copies, hoja, veta, dudaVeta, dudaTabla, tablaDe, gruesos: [...new Set(tabs.map((t) => t.mat?.esp ?? cfg.esp))] }
}
/** El del taller, siempre que gaste las mismas hojas que dicen las demás pantallas. */
const mismoTotal = (taller: SheetPlan, comun: SheetPlan) => (taller.sheets.length === comun.sheets.length && taller.tooBig.length === comun.tooBig.length ? taller : comun)

function planToKeep(q: Quote | undefined, business: Business, j: QuoteJob | undefined, pieces: BPiece[]): QuoteJob['sheetPlan'] {
  const { corridas, hoja } = jobPlans(q, business, j, pieces)
  const suyos = (kind: CutSheet['kind']) => corridas.filter((x) => x.kind === kind).flatMap((c): PlanSlot[] => (c.lector ? [{ ...c.lector.paraGuardar(c.plan as SheetPlan), ...(c.mat && { mat: tablaKey(c.mat) }), ...(c.hojaSuya && { hoja: c.hojaSuya }) }] : []))
  const [tablero, ...otros] = suyos('Tablero'), [fondo] = suyos('Fondo 3 mm')
  return tablero || fondo ? { at: new Date().toISOString(), hoja, ...(tablero && { tablero }), ...(fondo && { fondo }), ...(otros.length && { otros }) } : undefined
}

/** Hojas en orden, y en cada una sus piezas de mayor a menor (primero los cortes largos). `hoja`: la hoja entera y el disco con que se acomodó; `veta`: las piezas no se giran; `dudaVeta`: hay que preguntar por dónde le corre a ese retazo; `dudaTabla`: entre cuáles tableros hay que preguntar de cuál es; `tablaDe`: en cuál se usa; `gruesos`: los de sus tableros. */
export function cutPlan(q: Quote | undefined, business: Business, job?: QuoteJob, title?: string): { sheets: CutSheet[]; tooBig: (Label & { mat?: Tabla })[]; hoja: SheetSpec; veta: boolean; dudaVeta: (o: JobOffcut) => boolean; dudaTabla: (o: JobOffcut) => Tabla[]; tablaDe: (o: JobOffcut) => string | undefined; gruesos: number[] } {
  const j = job ?? q?.job
  const { corridas, units, copies, hoja, veta, ...dudas } = jobPlans(q, business, j, shopData(q, business, j, title ?? q?.title ?? '').pieces)
  const sheets: CutSheet[] = [], tooBig: (Label & { mat?: Tabla })[] = []
  const viejo = hasMarks(j) && !j?.sheetPlan
  for (const c of corridas) {
    const lay = c.units ? c.plan : toUnits(c.plan, copies)
    sheets.push(...toSheets(lay, units, c.kind, c.spec, viejo ? 0 : c.spec.refile, c.kind === 'Tablero' && (c.mat ? !!c.mat.veta : veta)).map((s, i) => {
      return { ...s, ...(c.mat && { mat: c.mat }), ...(c.hojaSuya && { refile: c.spec.refile }), saw: cortesDe(lay.sheets[i], c.spec, (u) => units[u].no) }
    }))
    for (const i of lay.tooBig) tooBig.push(c.mat ? { ...units[i], mat: c.mat } : units[i])
  }
  return { sheets, tooBig, hoja, veta, ...dudas }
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
  const vetaDe = (s: CutSheet) => !fondo && (s.mat ? !!s.mat.veta : conVeta)
  const out: { name: string; text: string }[] = []
  const tag = fondo ? '-fondos' : ''
  // Un archivo por tablero: SketchCut no sabe de qué material es cada pieza.
  const mats = new Map<string, CutSheet[]>()
  for (const s of sheets) if (!s.offcut) mats.set(tablaKey(s.mat), [...(mats.get(tablaKey(s.mat)) ?? []), s])
  for (const l of mats.values()) out.push({ name: `${base}${tag}${mats.size > 1 ? `-${tablaNombre(l[0].mat).replace(/\s+/g, '-').toLowerCase()}` : ''}.sct`, text: sheetsToSct(l, { l: l[0].l, a: l[0].a }, l[0].refile ?? (fondo ? 0 : hoja.refile), vetaDe(l[0]), fondo) })
  sheets.filter((s) => s.offcut).forEach((s, n) => out.push({ name: `${base}${tag}-retazo-${n + 1}-${Math.round(s.l) / 10}x${Math.round(s.a) / 10}cm.sct`, text: sheetsToSct([s], { l: s.l, a: s.a }, 0, vetaDe(s), fondo) }))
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

/** «4 Jaladera arco de 96 mm y 1 Jaladera botón». */
const cualesJalas = (js: JalaPuesta[]) => { const m = new Map<string, number>(); for (const x of js) m.set(nombreJala(x.j), (m.get(nombreJala(x.j)) ?? 0) + x.q); return [...m].map(([n, q]) => (n === 'Perfil gola' ? `${n} en ${q} ${q > 1 ? 'frentes' : 'frente'}` : `${q} ${n}`)).join(' y ') }
/** Los barrenos de la jaladera de esas piezas y qué decir. Si iguales piezas llevan distintas, no se marca nada: es mejor que marcar mal. */
function barrenoJala(p: BPiece, jalas: JalaPuesta[], puerta: boolean): { holes: Hole[]; nota: string } {
  const suyas = jalas.filter((x) => x.n === p.n && x.l === Math.round(p.l) && x.a === Math.round(p.a)), otras = p.q - suyas.reduce((q, x) => q + x.q, 0)
  const distintas = new Set(suyas.map((x) => JSON.stringify(x.j)))
  if (distintas.size > 1 || (distintas.size && otras > 0)) return { holes: [], nota: `Ojo: llevan jaladeras distintas (${cualesJalas(suyas)}${otras > 0 ? ` y ${otras} la normal` : ''}). Marca cada una antes de barrenar.` }
  const j = suyas[0]?.j, it = jalaDe(j?.k), c = j?.c ?? it.centros[0]
  if (it.id === 'ninguna') return { holes: [], nota: 'Sin jaladera: se abre por el canto, no la perfores al frente.' }
  const que = j ? nombreJala(j) : 'Jaladera', alta = !!suyas[0]?.alta
  if (it.tornillos === 2 && !puerta && suyas.some((x) => !!x.alta !== alta)) return { holes: [], nota: `${que}: unas tapas van paradas y otras acostadas. Marca cada una antes de barrenar.` }
  if (!it.tornillos) return { holes: [], nota: `${que}. ${it.nota ?? 'Sin barrenos.'}` }
  const acostada = ((j?.o ?? 'h') === 'h') !== alta, alto = j?.y ?? ''
  // La que abre hacia arriba la lleva abajo, al centro de su ancho.
  if (puerta && /abatible/i.test(p.n)) return { holes: [], nota: `${que}, ${it.tornillos === 1 ? 'un barreno' : `dos barrenos de 5 mm separados ${c} mm`}, al centro de su ancho y ${alto === 'centro' ? 'a media altura' : `a 60 mm de ${alto || 'abajo'}`}.` }
  if (puerta) return { holes: [], nota: `${que}, ${it.tornillos === 1 ? 'un barreno' : `dos barrenos de 5 mm separados ${c} mm`}, del lado contrario a la bisagra, a 38 mm de la orilla y ${alto === 'centro' ? 'a media altura' : `a 60 mm de ${alto === 'arriba' ? 'arriba' : alto === 'abajo' ? 'abajo' : 'arriba o abajo'}`}.` }
  // En un cajón siempre va al centro. La pieza se ve con su lado largo acostado: en una tapa más alta que ancha, la jaladera acostada corre por lo corto (`alta`).
  const d = (c ?? 96) / 2, at = (k: number): Hole => ({ x: p.l / 2 + (acostada ? k : 0), y: p.a / 2 + (acostada ? 0 : k), d: 5, label: '' })
  return it.tornillos === 1 ? { holes: [at(0)], nota: `${que} al centro: un barreno de 5 mm.` } : { holes: [at(-d), at(d)], nota: `${que} al centro: dos barrenos de 5 mm separados ${c ?? 96} mm.` }
}

/** `sinJaladera`: el mueble no lleva jaladeras (se abre por el canto): no se perfora para ellas. `jalas`: cuál lleva cada frente, si algún mueble trae especiales. */
export function drillPlans(todas: BPiece[], sinJaladera = false, jalas?: JalaPuesta[]): DrillPlan[] {
  const out: DrillPlan[] = []
  // Con jaladeras especiales, las piezas iguales se ven juntas: hay que saber si todas llevan la misma.
  if (jalas?.length) { const m = new Map<string, BPiece>(); for (const p of todas) { const k = [p.n, Math.max(p.l, p.a), Math.min(p.l, p.a), p.mdf ? 1 : 0].join('|'), ya = m.get(k); if (ya) ya.q += p.q; else m.set(k, { ...p }) } todas = [...m.values()] }
  // Los barrenos se miden sobre el lado largo, aunque la pieza se haya escrito ancho × alto.
  const pieces = todas.map((p) => (p.a > p.l ? { ...p, l: p.a, a: p.l } : p))
  // La que sube lleva sus bisagras en el canto de arriba, no en los costados.
  const doorHeights = [...new Set(pieces.filter((p) => /^Puerta/i.test(p.n) && !/corrediza|abatible/i.test(p.n)).map((p) => p.l))]
  /**
   * Empotrado, cuánto baja la puerta desde la punta de arriba de esa tabla: queda a 5 mm del techo; si la división va abajo de una tabla fija,
   * la puerta la tapa y empieza 6 mm más arriba. Si no llega hasta ahí no se marca: se presenta la puerta.
   */
  const empotrado = pieces.some((p) => /^Marco de lado/i.test(p.n)) && !conMarcoDeBanco(pieces), banco = conMarcoDeBanco(pieces)
  // Con fijo, maletero aparte o tablas en dos partes, la puerta no empieza donde la tabla: se presenta en su lugar.
  const apiladas = pieces.some((p) => /^(Fijo de arriba|Puerta de maletero)/i.test(p.n))
  const conTapa = pieces.some((p) => /^(Cubierta|Tapa de arriba)/i.test(p.n)) && !pieces.some((p) => /techo|^Amarre de arriba/i.test(p.n)), zoclo = pieces.find((p) => /^Zoclo/i.test(p.n))?.a ?? 0
  // Las puertas por dentro llevan sus bases más atrás: lo que mide el grueso de la puerta.
  const linea = pieces.some((p) => p.dentro) ? LINE_37 + 15 : LINE_37
  for (const p of pieces) {
    if (p.mdf) continue
    const n = p.n
    if (/^Costado contra el muro/i.test(n)) out.push({ name: n, l: p.l, a: p.a, q: p.q, holes: [], notes: ['Va atrás del marco, al ras de él por dentro: las correderas empiezan en el frente del marco y siguen en este costado. Preséntalas ya puesto y marca ahí sus tornillos.'] })
    else if (/^Puerta abatible/i.test(n)) {
      // La pieza no dice cuál de sus lados es el ancho: se explica dónde van en lugar de marcarlas en el canto equivocado.
      const jala = jalas?.length ? barrenoJala(p, jalas, true) : undefined
      out.push({ name: n, l: p.l, a: p.a, q: p.q, holes: [], notes: [`Abre hacia arriba: las cazoletas de 35 mm van en el canto de ARRIBA (el lado que queda acostado), nunca en los costados. La primera y la última a 100 mm de cada orilla, con el centro a ${CUP_CENTER} mm del canto y 12.5 mm de profundidad.`, 'Las bases de bisagra van en la tabla de arriba del mueble. Los pistones, uno por lado: presenta la puerta y sigue la plantilla del pistón antes de perforar.', jala ? jala.nota : sinJaladera ? 'Sin jaladera.' : 'Jaladera acostada, al centro de su ancho y a 60 mm de abajo.'] })
    } else if (/^Puerta/i.test(n) && !/corrediza/i.test(n)) {
      const ys = hingePositions(p.l), jala = jalas?.length ? barrenoJala(p, jalas, true) : undefined
      out.push({ name: n, l: p.l, a: p.a, q: p.q, holes: ys.map((y) => ({ x: y, y: CUP_CENTER, d: 35, label: `${y}` })), notes: [`${ys.length} cazoletas de 35 mm, a 12.5 mm de profundidad, con el centro a ${CUP_CENTER} mm del canto.`, `Desde arriba: ${ys.join(', ')} mm.`, jala ? jala.nota : sinJaladera ? 'Sin jaladera.' : 'Jaladera del lado contrario, a la altura que acostumbres (normal: a 60 mm de la orilla).'] })
    } else if (/^(Tapa de caj[oó]n|Frente de caj[oó]n)/i.test(n)) {
      const jala = jalas?.length ? barrenoJala(p, jalas, false) : undefined
      out.push({ name: n, l: p.l, a: p.a, q: p.q, holes: jala ? jala.holes : sinJaladera ? [] : [{ x: p.l / 2 - 48, y: p.a / 2, d: 5, label: '' }, { x: p.l / 2 + 48, y: p.a / 2, d: 5, label: '' }], notes: [jala ? jala.nota : sinJaladera ? 'Sin jaladera: se abre por el canto, no la perfores al frente.' : 'Jaladera al centro: dos barrenos de 5 mm separados 96 mm (o lo que mida tu jaladera).', 'La tapa se fija desde dentro del cajón con 4 tornillos de 30 mm.'] })
    } else if (/^Lateral de caj[oó]n/i.test(n)) {
      out.push({ name: n, l: p.l, a: p.a, q: p.q, holes: [35, p.l / 2, p.l - 35].map((x) => ({ x, y: p.a / 2, d: 4, label: '' })), notes: ['Corredera al centro del alto, al ras del frente del lateral.', p.ranura ? 'Ranura de 4 × 8 mm a 18 mm del borde de abajo para el fondo.' : 'Fondo clavado por abajo.'] })
    } else if (SIDE_RE.test(n) || /^Marco de lado/i.test(n) || /^Vertical|^Divisi[oó]n/i.test(n)) {
      const holes: Hole[] = []
      const notes = [linea !== LINE_37 ? `Puertas por dentro: bases de bisagra a ${linea} mm del canto del frente; las correderas empiezan 15 mm adentro, atrás de la cara del cajón.` : `Línea de herrajes a ${LINE_37} mm del canto del frente (bases de bisagra y correderas).`]
      // En el marco de un banco de material la puerta va 3 mm abajo de la tabla de arriba y 1 cm arriba del piso.
      const marco = banco && /^Marco de lado/i.test(n), h = doorHeights.find((d) => (marco ? p.l - d === 28 : Math.abs(d - p.l) <= 160))
      if (marco && !h) notes.push('Bases de bisagra: presenta la puerta en su lugar y marca donde caen sus cazoletas.')
      else if (doorHeights.length && ((apiladas && p.l > 1250) || /\((abajo|arriba)\)$/.test(n))) notes.push('Bases de bisagra: presenta cada puerta en su lugar y marca donde caen sus cazoletas.')
      else if (h && empotrado && Math.abs(p.l - h) > 20) notes.push('Bases de bisagra: presenta la puerta en su lugar y marca donde caen sus cazoletas.')
      else if (h) {
        // Con cubierta encima, la puerta y la tabla terminan juntas arriba; con zoclo, lo que sobra de la tabla queda todo abajo.
        const off = marco ? 18 : p.l - h === 2 * LUZ_FRENTE ? LUZ_FRENTE : !empotrado ? (conTapa && Math.abs(p.l - h) <= 20) || (zoclo > 0 && SIDE_RE.test(n) && Math.abs(p.l - h - zoclo) <= 12) ? 2 : Math.round((p.l - h) / 2) : /^Marco|con saque/i.test(n) ? 5 : -6
        for (const y of hingePositions(h)) holes.push({ x: y + off, y: linea, d: 5, label: `${y + off}` })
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

/** Cocina en banco de material: lleva marcos bajitos, no los de un clóset. */
const conMarcoDeBanco = (ps: BPiece[]): boolean => ps.some((p) => /^Marco de lado/i.test(p.n) && Math.max(p.l, p.a) <= 1200)

// ── Hoja de armado ──────────────────────────────────────────────────────────────────────────────────────────────────
export type AssemblyStep = { title: string; text: string; pieces: string[]; hardware: string[] }

export function assemblySteps(d: ShopData): AssemblyStep[] {
  // Cada pieza con su letra y su medida, para que no se confundan dos del mismo nombre.
  const code = pieceCodes(d.pieces)
  const group = (re: RegExp) => {
    const m = new Map<string, { q: number; t: string }>()
    d.pieces.forEach((p, i) => { if (!re.test(p.n)) return; const cur = m.get(code[i]); if (cur) cur.q += p.q; else m.set(code[i], { q: p.q, t: `${p.n} de ${p.l} × ${p.a}` }) })
    return [...m].map(([c, x]) => `${c} · ${x.q} × ${x.t}`)
  }
  const steps: AssemblyStep[] = []
  const add = (title: string, text: string, pieces: string[] = [], hardware: string[] = [], always = false) => { if (always || pieces.length || hardware.length) steps.push({ title, text, pieces, hardware }) }
  const pares = Object.entries(d.hw.corr)
  const emp = d.pieces.some((p) => /^Marco de lado/i.test(p.n)), banco = conMarcoDeBanco(d.pieces), marcos = group(/^Marco de (lado|arriba)/i)
  const box = [...(banco ? [] : marcos), ...group(SIDE_RE), ...group(BOTTOM_RE), ...group(/^(Techo|Amarre|Travesa[ñn]o|Cubierta|Tablero|Trasera|Fald[oó]n)/i)]
  const zoclo = group(/^(Zoclo|Pata)/i), otros = d.apoyo?.otros ?? [], niveladoras = d.apoyo ? d.apoyo.niveladoras : d.hw.pata
  const apoyos = otros.map((a) => `${a.n} ${apoyoNombre(a).toLowerCase()}`)
  // Las palomitas van por número de paso: un mueble de antes (sin el alto de sus patas) no gana un paso, su apoyo va con la caja.
  const suyo = zoclo.length > 0 || d.hw.pata > 0 || otros.some((a) => a.alto)
  add('Revisa y separa', 'Junta las piezas por etiqueta y revisa que no falte ninguna. Marca cuál es el frente de cada lateral.', [], [], true)
  add('Perfora antes de armar', 'Haz cazoletas, bases de bisagra, línea de correderas y barrenos de repisas con las piezas todavía sueltas (ve el plano de perforaciones).', [], d.hw.bis ? [`${d.hw.bis} bisagras`] : [], d.hw.bis > 0 || pares.length > 0)
  if (banco) add('Pon los marcos', 'En cada hueco del banco de material fija las tablas del marco con taquete y tornillo, de canto y al ras del frente. Revísalas a plomo y a nivel: si el material está chueco, calza atrás de la tabla.', marcos, ['Taquetes y tornillos para muro'])
  if (emp && !banco) add('Pon el marco', 'Fija las tablas del marco al muro y al techo con taquete y tornillo, de canto y al ras del frente. Revísalas a plomo y a nivel: si el muro está chueco, calza atrás de la tabla. Los costados contra el muro van atrás del marco, al ras de él.', box, ['Taquetes y tornillos para muro', ...(suyo ? [] : apoyos)])
  else if (!banco || box.length) add('Arma la caja', 'Une laterales con base y techo o amarres. Tornillo de 4 × 50 con barreno guía; revisa escuadra en cada esquina.' + (d.pieces.some((p) => /\(arriba\)$/.test(p.n)) ? ' Antes, junta cada tabla de abajo con la de arriba y ponles un refuerzo por atrás.' : ''), box, ['Tornillos 4 × 50', ...(suyo ? [] : apoyos)])
  add('Zoclo y apoyos', suyo && otros.length ? `Fija ${zoclo.length ? 'el zoclo y ' : ''}${otros.map((a) => (a.tipo === 'ruedas' ? 'las ruedas' : `las ${apoyoNombre(a).toLowerCase()}`)).join(' y ')} con el mueble acostado, bien firmes. Páralo entre dos: no lo arrastres sobre ${otros.some((a) => a.tipo !== 'ruedas') ? 'las patas' : 'las ruedas'}.` : 'Fija el zoclo o las patas con el mueble acostado.', zoclo, suyo ? [...(niveladoras ? [`${niveladoras} patas niveladoras`] : []), ...apoyos] : [])
  add('Divisiones y repisas fijas', 'Mide desde abajo en los dos lados para que queden a nivel.', group(/^(Divisi[oó]n|Vertical|Repisa|Entrepa[ñn]o|Maletero)/i), d.hw.sop ? [`${d.hw.sop} soportes`] : [])
  add('Fondo', 'Antes de clavar, mide las dos diagonales: si miden igual, el mueble está a escuadra. Clavo o grapa cada 12 cm.', group(/^(Fondo(?! de caj)|Respaldo|Panel trasero)/i), ['Clavos o grapas'])
  add('Cajones', 'Arma cada cajón (laterales, frente y contrafrente, fondo en su ranura) y revisa escuadra. Atornilla las correderas al mueble y al cajón, y al final la tapa con 2 mm de luz.', group(/caj[oó]n/i), pares.map(([l, n]) => `${n} pares de correderas de ${l} mm`))
  add('Puertas', 'Mete las bisagras en sus cazoletas, cuelga la puerta y ajusta: tornillo de enfrente = izquierda/derecha, el de atrás = adentro/afuera, la base = arriba/abajo. Deja 3 mm de luz pareja.' + (d.pieces.some((p) => /^Fijo de arriba/i.test(p.n)) ? ' El fijo de arriba va primero, atornillado desde adentro.' : ''), group(/^(Puerta|Hoja corrediza|Fijo de arriba)/i), [...(d.hw.bis ? [`${d.hw.bis} bisagras`] : []), ...(d.hw.riel ? [`${d.hw.riel} m de riel`] : []), ...(d.hw.piston ? [`${d.hw.piston} pistones`] : [])])
  add('Jaladeras y tubos', 'Usa una plantilla para que todas las jaladeras queden a la misma altura.', [], [...(d.jalas?.length ? [cualesJalas(d.jalas)] : d.hw.jal ? [`${d.hw.jal} jaladeras`] : []), ...(d.hw.tubo ? [`${Math.round(d.hw.tubo * 10) / 10} m de tubo`] : [])])
  const accs = (d.accesorios ?? []).filter((c) => !esJala(c.name)), ojo = [...new Set(accs.map((c) => notaDe(c.name)).filter(Boolean))]
  add('Accesorios', `Ponlos con el mueble ya armado y a nivel.${ojo.length ? ` ${ojo.join(' ')}` : ''}`, [], accs.map(compradoTexto))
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
