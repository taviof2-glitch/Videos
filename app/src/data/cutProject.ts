// Despiece libre al estilo de las plataformas de corte de los proveedores: lista de piezas con su material, cantos por
// lado, veta, perforaciones y ranura; optimiza por material, cotiza tableros + cubrecanto + servicio (corte, canteado,
// perforado) y exporta el archivo para subirlo al proveedor (formato JSON de Cortecloud), CSV y etiquetas. Medidas en mm.
import { db } from './db'
import { removeDoc, saveDoc } from './docs'
import { writeSct, type BPiece } from './bases'
import { optimize, usefulOffcuts, type OptLayout } from './cutOptimizer'
import { lectorPlan } from './cutlist'
import type { QuoterConfig } from './quoter'
import type { SavedPlan } from './sheetPlan'

export type Edge = '' | 'D' | 'G'
export type CutMaterial = { id: string; name: string; /** De qué es, como lo dicen las piezas de la obra (madera, mdf…). */ tabla?: string; esp: number; l: number; a: number; /** Precio de la hoja ($). */ price: number; /** Con veta: las piezas no se giran. */ veta: boolean; /** El mueble trae otro igual, liso (ver `Tabla.aparte`). */ aparte?: boolean; /** Retazos u hojas que ya tienes de este material (mm): se usan primero y no se cobran. */ stock?: StockSheet[] }
/** `duda`: viene de la retacera y no se sabe por dónde corre su veta. `de`: cuál es en la retacera. */
export type StockSheet = { l: number; a: number; q: number; duda?: true; de?: string }
/** Los retazos que ya se pueden usar: con veta, solo los que se sabe por dónde les corre. */
export const stockDe = (m: CutMaterial) => (m.veta ? m.stock?.filter((s) => !s.duda) : m.stock)
export type Unit = 'mm' | 'cm' | 'in'
export type CutPiece = {
  id: string; name: string; materialId: string; l: number; a: number; qty: number
  /** Cantos: largo 1, largo 2, ancho 1, ancho 2 (como c1, c2, l1, l2). */
  c1: Edge; c2: Edge; l1: Edge; l2: Edge
  /** Perforaciones de 35 mm (bisagra) y de 5 mm (repisas, jaladeras). */
  drills35: number; drills5: number
  /** Ranura para fondo a lo largo. */
  groove: boolean
  note: string
  /** No girar esta pieza al acomodarla (aunque el material no tenga veta). */
  fijo?: boolean
  /** Cómo va en la hoja: como caiga, a lo largo (sin girar) o atravesada. Si falta: según la veta del material. */
  giro?: import('./cutOptimizer').Turn
  /** El largo y el ancho van como se escribieron (largo = sentido de la veta), aunque el ancho sea mayor. */
  fiel?: true
}
export type CutPrices = { /** Corte por metro de sierra ($), además o en vez del corte por hoja. */ corteM?: number; corteHoja: number; canteadoD: number; canteadoG: number; perforacion: number; ranuraM: number; cantoD: number; cantoG: number }
export type CutProject = { id: string; name: string; customer: string; materials: CutMaterial[]; pieces: CutPiece[]; updatedAt: string; /** Grueso del disco y refilado de orillas (mm) de este despiece; si faltan, los de «Mis costos». */ sierra?: number; refile?: number
  /** Sentido de los cortes y qué se busca primero. */
  dir?: 'auto' | 'largo' | 'ancho'; goal?: 'hojas' | 'cortes'
  /** Descontar el grueso del canto de la medida de corte (la pieza queda de su medida ya con canto). */
  descCanto?: boolean; cantoDmm?: number; cantoGmm?: number
  /** En qué unidad se capturan y se leen las medidas (por dentro siempre son mm). */
  unit?: Unit
  /** El acomodo que ya se vio (en el Cotizador, la obra o aquí): se usa si las piezas y las opciones siguen iguales. */
  sheetPlan?: SavedPlan
}

export const UNIT_MM: Record<Unit, number> = { mm: 1, cm: 10, in: 25.4 }
export const UNIT_LABEL: Record<Unit, string> = { mm: 'mm', cm: 'cm', in: 'pulg' }
/** Milímetros a la unidad elegida, sin ceros de más. */
export const fmtLen = (mm: number, u: Unit = 'mm') => String(u === 'mm' ? Math.round(mm * 10) / 10 : u === 'cm' ? Math.round(mm) / 10 : Math.round((mm / 25.4) * 100) / 100)
/** Lo que se teclea en la unidad elegida, a milímetros. */
export const toMm = (v: number, u: Unit = 'mm') => Math.round(v * UNIT_MM[u] * 10) / 10

/** Grueso del canto delgado y grueso (mm) para descontarlo. */
export const edgeMm = (p: Pick<CutProject, 'cantoDmm' | 'cantoGmm'>, e: Edge) => (e === 'D' ? p.cantoDmm ?? 0.5 : e === 'G' ? p.cantoGmm ?? 2 : 0)
/** Largo y ancho de la pieza: como se escribieron si es `fiel`; si no, el largo es el lado mayor. */
export const ladosDe = (x: Pick<CutPiece, 'l' | 'a' | 'fiel'>): { L: number; A: number } => (x.fiel ? { L: x.l, A: x.a } : { L: Math.max(x.l, x.a), A: Math.min(x.l, x.a) })
/** Medida a la que se corta la pieza: la final menos el canto de cada lado, si así se pidió. */
export function cutSize(p: Pick<CutProject, 'descCanto' | 'cantoDmm' | 'cantoGmm'>, x: Pick<CutPiece, 'l' | 'a' | 'c1' | 'c2' | 'l1' | 'l2' | 'fiel'>): { l: number; a: number } {
  const { L, A } = ladosDe(x)
  if (!p.descCanto) return { l: L, a: A }
  const r = (n: number) => Math.round(n * 10) / 10
  return { l: r(L - edgeMm(p, x.l1) - edgeMm(p, x.l2)), a: r(A - edgeMm(p, x.c1) - edgeMm(p, x.c2)) }
}

export const DEFAULT_PRICES: CutPrices = { corteHoja: 120, canteadoD: 8, canteadoG: 14, perforacion: 6, ranuraM: 12, cantoD: 6, cantoG: 18 }
export const pricesOf = (b: { cutPrices?: CutPrices }, cfg?: Pick<QuoterConfig, 'tcD' | 'tcG'>): CutPrices => ({ ...DEFAULT_PRICES, ...(cfg && { cantoD: cfg.tcD, cantoG: cfg.tcG }), ...b.cutPrices })

/** Para materiales y piezas, que van dentro del despiece. El despiece es una fila de la nube y lleva UUID (ver claves.ts). */
const uid = () => Math.random().toString(36).slice(2, 10)
export const newMaterial = (cfg: Pick<QuoterConfig, 'esp' | 'hojaL' | 'hojaA' | 'hoja'>, name = 'Melamina blanca'): CutMaterial => ({ id: uid(), name, esp: cfg.esp, l: cfg.hojaL, a: cfg.hojaA, price: cfg.hoja, veta: false })
export const newPiece = (materialId: string, p: Partial<CutPiece> = {}): CutPiece => ({ id: uid(), name: '', materialId, l: 0, a: 0, qty: 1, c1: '', c2: '', l1: '', l2: '', drills35: 0, drills5: 0, groove: false, note: '', ...p })
export const newProject = (cfg: Pick<QuoterConfig, 'esp' | 'hojaL' | 'hojaA' | 'hoja'>): CutProject => { const m = newMaterial(cfg); return { id: crypto.randomUUID(), name: '', customer: '', materials: [m], pieces: [newPiece(m.id)], updatedAt: new Date().toISOString() } }

/** Cantos de Bases ('D---' = largo 1, largo 2, ancho 1, ancho 2) a los cuatro lados. */
export const edgesOf = (e: string): Pick<CutPiece, 'c1' | 'c2' | 'l1' | 'l2'> => {
  const x = (c: string): Edge => (c === 'D' || c === 'G' ? c : '')
  const s = e.padEnd(4, '-')
  return { c1: x(s[0]), c2: x(s[1]), l1: x(s[2]), l2: x(s[3]) }
}
const edgeStr = (p: CutPiece) => `${p.c1 || '-'}${p.c2 || '-'}${p.l1 || '-'}${p.l2 || '-'}`

const bisagras = (alto: number) => (alto <= 900 ? 2 : alto <= 1500 ? 3 : alto <= 2000 ? 4 : 5)
/** Piezas de Bases (las de un mueble u obra) a piezas del despiece; los fondos de 3 mm van en su propio material. */
export function fromBases(pieces: BPiece[], board: CutMaterial, back: CutMaterial): CutPiece[] {
  return pieces.filter((p) => p.q > 0).map((p) => newPiece(p.mdf ? back.id : board.id, { name: p.n, l: p.l, a: p.a, qty: p.q, ...(p.fiel && { fiel: true as const }), ...(p.giro && { giro: p.giro }), ...edgesOf(p.mdf ? '----' : p.e), groove: !!p.ranura, drills35: /^Puerta/i.test(p.n) ? bisagras(Math.max(p.l, p.a)) : 0 }))
}

/** Lo más que se puede pedir de una misma pieza en un renglón. */
export const MAX_QTY = 500

/**
 * Pega texto de Excel o CSV: largo, ancho, cantidad, nombre (en ese orden; separado por tabulador, coma o punto y coma).
 * `fiel`: el largo y el ancho se quedan como vienen escritos; si no, el largo es el lado mayor.
 */
export function parsePieces(text: string, materialId: string, fiel = false): CutPiece[] {
  const out: CutPiece[] = []
  for (const raw of text.split(/\r?\n/)) {
    const cols = raw.split(/\t|;|,(?=\s*\D)|,(?=\s*\d+\s*(?:[,;\t]|$))/).map((c) => c.trim())
    const nums = cols.map((c) => parseFloat(c.replace(',', '.')))
    if (!(nums[0] > 0 && nums[1] > 0)) continue
    out.push(newPiece(materialId, { l: Math.round(fiel ? nums[0] : Math.max(nums[0], nums[1])), a: Math.round(fiel ? nums[1] : Math.min(nums[0], nums[1])), ...(fiel && { fiel: true as const }), qty: nums[2] > 0 ? Math.min(MAX_QTY, Math.round(nums[2])) : 1, name: cols.slice(3).join(' ').trim() || `Pieza ${out.length + 1}` }))
  }
  return out
}

export type MaterialPlan = { material: CutMaterial; pieces: BPiece[]; /** id de la pieza del despiece de cada renglón de `pieces`. */ ids: string[]; layout: OptLayout; /** Hojas nuevas que hay que comprar. */ sheets: number; /** Retazos u hojas propias que se usaron. */ stockUsed: number; usedPct: number; /** m² que sobran en las hojas usadas. */ wasteM2: number; /** Retazos aprovechables (mm). */ offcuts: { w: number; h: number }[] }
export type CutQuote = { plans: MaterialPlan[]; /** Metros de sierra y cortes de todo el despiece. */ cutM: number; cutCount: number; boardsCents: number; edgeD: number; edgeG: number; edgeCents: number; corteCents: number; canteadoCents: number; perforCents: number; ranuraCents: number; totalCents: number; drills: number; grooveM: number; pieceCount: number; /** Piezas que no caben en la hoja: no se dibujan ni entran en el total. */ tooBigCount: number }

const r1 = (x: number) => Math.round(x * 10) / 10

/**
 * Las hojas de un material para SketchCut: un archivo con las hojas nuevas y uno por cada retazo, con su medida. El
 * archivo solo sabe de un tamaño de hoja: con los retazos adentro, SketchCut los contaría como hojas enteras.
 */
export function planSct(pl: Pick<MaterialPlan, 'material' | 'pieces' | 'layout'>, refile: number, base: string): { name: string; text: string }[] {
  const idx = pl.pieces.map((_, i) => i), { sheets } = pl.layout, de = (hojas: typeof sheets, size: { l: number; a: number }) => writeSct(pl.pieces, { sheets: hojas, tooBig: [] }, idx, size, refile, pl.material.veta)
  const nuevas = sheets.filter((s) => !s.size), retazos = sheets.filter((s) => s.size)
  return [
    ...(nuevas.length ? [{ name: `${base}.sct`, text: de(nuevas, { l: pl.material.l, a: pl.material.a }) }] : []),
    ...retazos.map((s, n) => ({ name: `${base}-retazo-${n + 1}-${Math.round(s.size!.l) / 10}x${Math.round(s.size!.a) / 10}cm.sct`, text: de([s], s.size!) })),
  ]
}

/** Optimiza por material y saca el costo de todo: tableros, cubrecanto y servicios. */
export function quoteProject(p: CutProject, prices: CutPrices, sierra: number, refile: number): CutQuote {
  const plans: MaterialPlan[] = []
  let edgeD = 0, edgeG = 0, drills = 0, grooveM = 0, count = 0
  for (const m of p.materials) {
    const list = p.pieces.filter((x) => x.materialId === m.id && x.l > 0 && x.a > 0 && x.qty > 0)
    if (!list.length) continue
    const pieces: BPiece[] = list.map((x) => ({ n: x.name || 'Pieza', ...cutSize(p, x), q: x.qty, e: edgeStr(x), ...(x.fiel && { fiel: true as const }) }))
    const idx = pieces.map((_, i) => i), hoja = { l: m.l, a: m.a, sierra: p.sierra ?? sierra, refile: m.esp <= 6 ? 0 : (p.refile ?? refile) }
    const o = { lock: list.map((x) => !!x.fijo), turn: list.map((x) => x.giro), goal: p.goal, stock: stockDe(m) }
    const lector = lectorPlan(pieces, idx, hoja, { ...o, mode: p.dir, veta: m.veta })
    // El que ya se vio en el Cotizador o la obra; si no hay, el completo de siempre, que se queda para las demás pantallas.
    const layout: OptLayout = lector.visto(p.sheetPlan) ?? lector.recuerda(optimize(pieces, idx, hoja, m.veta, false, { ...o, dir: p.dir, ...(m.veta && o.stock?.some((s) => s.l < s.a) && { exacto: true }) }))
    const stockUsed = layout.sheets.filter((sh) => sh.size).length
    // Hojas a comprar = las que sí se dibujan. Lo que no cabe en la hoja no se cobra como hoja: se avisa aparte.
    const sheets = layout.sheets.length - stockUsed
    const usedMm2 = layout.sheets.reduce((s, sh) => s + sh.placed.reduce((a, q) => a + q.w * q.h, 0), 0)
    const totalMm2 = layout.sheets.reduce((s, sh) => s + (sh.size ? sh.size.l * sh.size.a : m.l * m.a), 0)
    plans.push({ material: m, pieces, ids: list.map((x) => x.id), layout, sheets, stockUsed, usedPct: totalMm2 ? Math.round((usedMm2 / totalMm2) * 100) : 0, wasteM2: Math.round((totalMm2 - usedMm2) / 10000) / 100, offcuts: usefulOffcuts(layout.sheets.flatMap((sh) => sh.free), undefined, undefined, m.veta) })
    for (const x of list) {
      const { L, A } = ladosDe(x)
      for (const [side, len] of [[x.c1, L], [x.c2, L], [x.l1, A], [x.l2, A]] as const) { if (side === 'D') edgeD += (len * x.qty) / 1000; if (side === 'G') edgeG += (len * x.qty) / 1000 }
      drills += (x.drills35 + x.drills5) * x.qty
      if (x.groove) grooveM += (L * x.qty) / 1000
      count += x.qty
    }
  }
  const c = (pesos: number) => Math.round(pesos * 100)
  // Cubrecanto con 10 % de desperdicio.
  const edgeCents = c(edgeD * 1.1 * prices.cantoD + edgeG * 1.1 * prices.cantoG)
  const boardsCents = c(plans.reduce((s, x) => s + x.sheets * x.material.price, 0))
  const cutM = Math.round(plans.reduce((s, x) => s + x.layout.cutM, 0) * 10) / 10
  const corteCents = c(plans.reduce((s, x) => s + x.sheets + x.stockUsed, 0) * prices.corteHoja + cutM * (prices.corteM ?? 0))
  const canteadoCents = c(edgeD * prices.canteadoD + edgeG * prices.canteadoG)
  const perforCents = c(drills * prices.perforacion)
  const ranuraCents = c(grooveM * prices.ranuraM)
  return { plans, cutM, cutCount: plans.reduce((s, x) => s + x.layout.cutCount, 0), boardsCents, edgeD: r1(edgeD), edgeG: r1(edgeG), edgeCents, corteCents, canteadoCents, perforCents, ranuraCents, totalCents: boardsCents + edgeCents + corteCents + canteadoCents + perforCents + ranuraCents, drills, grooveM: r1(grooveM), pieceCount: count, tooBigCount: plans.reduce((s, x) => s + x.layout.tooBig.reduce((a, i) => a + x.pieces[i].q, 0), 0) }
}

/** Nombre del cubrecanto como lo piden las plataformas: color, grosor y ancho. */
export const edgeName = (m: CutMaterial, e: Edge) => (e ? `${m.name} ${e === 'G' ? '2 x' : '0.4 x'} ${m.esp <= 16 ? 19 : 22} mm` : null)

/**
 * Archivo para subir a la plataforma del proveedor (JSON de Cortecloud: {"parts": [...]}, c = largo y l = ancho en mm,
 * cantos c1, c2, l1, l2 con el nombre del cubrecanto o null, perforaciones y ranuras en «machining»).
 */
export function cortecloudJson(p: CutProject): string {
  const parts = p.pieces.filter((x) => x.l > 0 && x.a > 0 && x.qty > 0).map((x) => {
    const m = p.materials.find((y) => y.id === x.materialId) ?? p.materials[0]
    const { L, A } = ladosDe(x)
    // Las bisagras van sobre el lado largo, aunque la puerta se haya escrito ancho × alto.
    const alto = Math.max(L, A), en = (borde: number, y: number) => (A > L ? { x: y, y: borde } : { x: borde, y })
    const vertical = [
      ...hingeHoles(alto, x.drills35).map((y) => ({ corner: 0, bolthole: false, ...en(22, y), depth: 13, diameter: 35, face: 'i' })),
      ...Array.from({ length: x.drills5 }, (_, i) => ({ corner: 0, bolthole: false, ...en(37, Math.round(((i + 1) * alto) / (x.drills5 + 1))), depth: 12, diameter: 5, face: 'i' })),
    ]
    const machining = vertical.length || x.groove ? { x: L, y: A, z: m.esp, startSide: 0, horizontalDrills: [], verticalDrills: vertical, furrowMachining: x.groove ? { face: 'i', depth: 8, width: 4, distance: 18 } : null, furrowMachiningPair: null } : undefined
    return { quantity: x.qty, c: L, l: A, function: x.name || 'Pieza', complement: [p.name, p.customer].filter(Boolean).join(' · ') || null, c1: edgeName(m, x.c1), c2: edgeName(m, x.c2), l1: edgeName(m, x.l1), l2: edgeName(m, x.l2), material: `${m.name} ${m.esp} mm (${m.l}x${m.a})`, ...(machining && { machining }) }
  })
  return JSON.stringify({ parts }, null, 2)
}

/** Cazoletas a 100 mm de cada orilla y las demás repartidas. */
function hingeHoles(L: number, n: number): number[] {
  if (n <= 0) return []
  if (n === 1) return [100]
  return Array.from({ length: n }, (_, i) => Math.round(100 + (i * (L - 200)) / (n - 1)))
}

export function projectCsv(p: CutProject): string {
  const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`
  const rows = [['Pieza', 'Material', 'Largo', 'Ancho', 'Cantidad', 'Canto L1', 'Canto L2', 'Canto A1', 'Canto A2', 'Perf 35', 'Perf 5', 'Ranura', 'Nota'].map(q).join(',')]
  for (const x of p.pieces) {
    const m = p.materials.find((y) => y.id === x.materialId), { L, A } = ladosDe(x)
    rows.push([x.name, m ? `${m.name} ${m.esp} mm` : '', L, A, x.qty, x.c1, x.c2, x.l1, x.l2, x.drills35, x.drills5, x.groove ? 'Sí' : '', x.note].map(q).join(','))
  }
  return rows.join('\n')
}

/** Texto para mandar el pedido por WhatsApp al proveedor. */
export function orderText(p: CutProject, quote: CutQuote, business: string): string {
  const lines = [`Hola, buen día. Les escribo de ${business}. Quiero cotizar corte${quote.edgeD + quote.edgeG > 0 ? ' y canteado' : ''}${quote.drills ? ' y perforado' : ''}${p.name ? ` (${p.name})` : ''}:`]
  for (const pl of quote.plans) lines.push(`• ${pl.material.name} ${pl.material.esp} mm: ${pl.sheets} ${pl.sheets === 1 ? 'hoja' : 'hojas'}${pl.stockUsed ? ` (más ${pl.stockUsed} ${pl.stockUsed === 1 ? 'retazo mío' : 'retazos míos'})` : ''}, ${pl.pieces.reduce((s, x) => s + x.q, 0)} piezas`)
  if (quote.edgeD) lines.push(`• Canto delgado: ${quote.edgeD} m`)
  if (quote.edgeG) lines.push(`• Canto grueso: ${quote.edgeG} m`)
  if (quote.drills) lines.push(`• Perforaciones: ${quote.drills}`)
  lines.push('Les mando la lista de piezas en archivo. ¿Me confirman precio y tiempo de entrega? Gracias.')
  return lines.join('\n')
}

/**
 * El acomodo como SVG en milímetros para LightBurn (láser) u otro programa: cada color es una capa.
 * Rojo = corte de las piezas, azul = número y medida (grabado), negro = orilla de la hoja (para ubicar; se apaga la capa).
 * `only` deja una sola hoja (índice de plan y de hoja), por si la cama del láser es chica.
 */
export function planLightburn(quote: CutQuote, numOf: (planIdx: number, pieceIdx: number) => string | number, only?: { plan: number; sheet: number }): string {
  const out: string[] = []
  let ox = 0, maxH = 0
  quote.plans.forEach((pl, pi) => pl.layout.sheets.forEach((s, si) => {
    if (only && (only.plan !== pi || only.sheet !== si)) return
    const W = s.size?.l ?? pl.material.l, H = s.size?.a ?? pl.material.a
    out.push(`<rect x="${ox}" y="0" width="${W}" height="${H}" fill="none" stroke="#000000" stroke-width="0.2"/>`)
    for (const q of s.placed) {
      out.push(`<rect x="${ox + q.x}" y="${q.y}" width="${q.w}" height="${q.h}" fill="none" stroke="#FF0000" stroke-width="0.2"/>`)
      const fs = Math.max(4, Math.min(30, q.h / 3, q.w / 7))
      out.push(`<text x="${ox + q.x + q.w / 2}" y="${q.y + q.h / 2 + fs / 3}" font-size="${+fs.toFixed(1)}" text-anchor="middle" font-family="Arial, sans-serif" fill="#0000FF">${numOf(pi, q.i)} · ${q.w}×${q.h}</text>`)
    }
    ox += W + 50
    maxH = Math.max(maxH, H)
  }))
  const W = Math.max(1, ox - 50)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${maxH}mm" viewBox="0 0 ${W} ${maxH}">\n${out.join('\n')}\n</svg>\n`
}

/**
 * Plan de corte en DXF (para abrirlo en AutoCAD, en un programa de CNC o mandarlo al proveedor): las hojas una junto a
 * otra, cada pieza como rectángulo con su número. Medidas en mm; capas HOJA, PIEZA y TEXTO.
 */
export function planDxf(quote: CutQuote, numOf: (planIdx: number, pieceIdx: number) => string | number): string {
  const out: string[] = ['0', 'SECTION', '2', 'ENTITIES']
  const line = (layer: string, x1: number, y1: number, x2: number, y2: number) => out.push('0', 'LINE', '8', layer, '10', String(x1), '20', String(y1), '11', String(x2), '21', String(y2))
  const rect = (layer: string, x: number, y: number, w: number, h: number) => { line(layer, x, y, x + w, y); line(layer, x + w, y, x + w, y + h); line(layer, x + w, y + h, x, y + h); line(layer, x, y + h, x, y) }
  const text = (x: number, y: number, h: number, t: string) => out.push('0', 'TEXT', '8', 'TEXTO', '10', String(x), '20', String(y), '40', String(h), '1', t.replace(/[^\x20-\x7e]/g, '?'))
  let ox = 0
  quote.plans.forEach((pl, pi) => pl.layout.sheets.forEach((s, si) => {
    const W = s.size?.l ?? pl.material.l, H = s.size?.a ?? pl.material.a
    rect('HOJA', ox, 0, W, H)
    text(ox, H + 40, 50, `${pl.material.name} ${pl.material.esp} mm - hoja ${si + 1}${s.size ? ' (retazo)' : ''} ${W}x${H}`)
    // En DXF la «y» sube; en el acomodo baja.
    for (const q of s.placed) { rect('PIEZA', ox + q.x, H - q.y - q.h, q.w, q.h); text(ox + q.x + 15, H - q.y - q.h + 15, Math.max(12, Math.min(40, q.h / 3, q.w / 6)), `${numOf(pi, q.i)} ${q.w}x${q.h}`) }
    ox += W + 200
  }))
  out.push('0', 'ENDSEC', '0', 'EOF')
  return out.join('\n')
}

// ── Guardar ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Guarda el despiece; regresa los nombres de los guardados más viejos que se quitaron por el tope (casi siempre ninguno). */
export async function saveProject(businessId: string, p: CutProject): Promise<string[]> {
  return saveDoc(businessId, 'cutProject', { ...p, updatedAt: new Date().toISOString() })
}
export async function removeProject(_businessId: string, id: string): Promise<void> {
  await removeDoc(id)
}
export async function saveCutPrices(businessId: string, prices: CutPrices): Promise<void> {
  await db.business.update(businessId, { cutPrices: prices, updatedAt: new Date().toISOString() })
}
