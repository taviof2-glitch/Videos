// Taller de la obra: las piezas del despiece una por una (con su número de etiqueta), su avance (cortada, enchapada,
// armada), el orden de corte hoja por hoja, el plano de perforaciones y la hoja de armado. Todo en mm.
import { calcBase, hingesFor, MDF_SHEET, packSheets, sheetOf, type BaseState, type BPiece, type Hardware } from './bases'
import { updateJob } from './jobs'
import { expandLabels, fromCutPieces, type Label } from './labels'
import { cutList } from './cutlist'
import { nido } from './nido'
import { NIDO_KEY, quoterSettings, RECEPTION_KEY, receptionState, type QuoterConfig } from './quoter'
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

export type ShopData = { pieces: BPiece[]; hw: Hardware; puertas: number; cajones: number; notes: string[] }

/** Todas las piezas y herrajes de la cotización (Bases y despiece de Cotizar). */
export function shopData(q: Quote | undefined, business: Business): ShopData {
  const out: ShopData = { pieces: [], hw: { bis: 0, corr: {}, jal: 0, pata: 0, sop: 0, tubo: 0, riel: 0, piston: 0 }, puertas: 0, cajones: 0, notes: [] }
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
export const shopUnits = (q: Quote | undefined, business: Business): Label[] => expandLabels(shopData(q, business).pieces)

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
export type CutSheet = { kind: 'Tablero' | 'Fondo 3 mm'; index: number; l: number; a: number; usedPct: number; steps: CutStep[] }

/** Hojas en orden, y en cada una sus piezas de mayor a menor (primero los cortes largos). */
export function cutPlan(q: Quote | undefined, business: Business): { sheets: CutSheet[]; tooBig: Label[] } {
  const units = shopUnits(q, business)
  const { cfg } = quoterSettings(business)
  const one: BPiece[] = units.map((u) => ({ n: u.name, l: u.l, a: u.a, q: 1, e: '----', mdf: u.mdf }))
  const sheets: CutSheet[] = []
  const tooBig: Label[] = []
  const run = (kind: CutSheet['kind'], idx: number[], spec: { l: number; a: number; sierra: number; refile: number }) => {
    if (!idx.length) return
    const lay = packSheets(one, idx, spec, !!q?.quoter?.base?.opts.veta)
    lay.sheets.forEach((s, i) => sheets.push({
      kind, index: i + 1, l: spec.l, a: spec.a, usedPct: s.usedPct,
      steps: [...s.placed].sort((a, b) => b.w * b.h - a.w * a.h).map((p) => ({ no: units[p.i].no, name: units[p.i].name, l: units[p.i].l, a: units[p.i].a, edges: units[p.i].edges, x: p.x, y: p.y, w: p.w, h: p.h })),
    }))
    for (const i of lay.tooBig) tooBig.push(units[i])
  }
  run('Tablero', one.flatMap((p, i) => (p.mdf ? [] : [i])), sheetOf(cfg))
  run('Fondo 3 mm', one.flatMap((p, i) => (p.mdf ? [i] : [])), { l: MDF_SHEET.l, a: MDF_SHEET.a, sierra: cfg.sierra, refile: 0 })
  return { sheets, tooBig }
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
