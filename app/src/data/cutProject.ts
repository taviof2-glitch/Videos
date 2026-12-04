// Despiece libre al estilo de las plataformas de corte de los proveedores: lista de piezas con su material, cantos por
// lado, veta, perforaciones y ranura; optimiza por material, cotiza tableros + cubrecanto + servicio (corte, canteado,
// perforado) y exporta el archivo para subirlo al proveedor (formato JSON de Cortecloud), CSV y etiquetas. Medidas en mm.
import { db } from './db'
import { removeDoc, saveDoc } from './docs'
import type { BPiece } from './bases'
import { optimize, usefulOffcuts, type OptLayout } from './cutOptimizer'
import type { QuoterConfig } from './quoter'

export type Edge = '' | 'D' | 'G'
export type CutMaterial = { id: string; name: string; esp: number; l: number; a: number; /** Precio de la hoja ($). */ price: number; /** Con veta: las piezas no se giran. */ veta: boolean }
export type CutPiece = {
  id: string; name: string; materialId: string; l: number; a: number; qty: number
  /** Cantos: largo 1, largo 2, ancho 1, ancho 2 (como c1, c2, l1, l2). */
  c1: Edge; c2: Edge; l1: Edge; l2: Edge
  /** Perforaciones de 35 mm (bisagra) y de 5 mm (repisas, jaladeras). */
  drills35: number; drills5: number
  /** Ranura para fondo a lo largo. */
  groove: boolean
  note: string
}
export type CutPrices = { corteHoja: number; canteadoD: number; canteadoG: number; perforacion: number; ranuraM: number; cantoD: number; cantoG: number }
export type CutProject = { id: string; name: string; customer: string; materials: CutMaterial[]; pieces: CutPiece[]; updatedAt: string; /** Grueso del disco y refilado de orillas (mm) de este despiece; si faltan, los de «Mis costos». */ sierra?: number; refile?: number }

export const DEFAULT_PRICES: CutPrices = { corteHoja: 120, canteadoD: 8, canteadoG: 14, perforacion: 6, ranuraM: 12, cantoD: 6, cantoG: 18 }
export const pricesOf = (b: { cutPrices?: CutPrices }, cfg?: Pick<QuoterConfig, 'tcD' | 'tcG'>): CutPrices => ({ ...DEFAULT_PRICES, ...(cfg && { cantoD: cfg.tcD, cantoG: cfg.tcG }), ...b.cutPrices })

const uid = () => Math.random().toString(36).slice(2, 10)
export const newMaterial = (cfg: Pick<QuoterConfig, 'esp' | 'hojaL' | 'hojaA' | 'hoja'>, name = 'Melamina blanca'): CutMaterial => ({ id: uid(), name, esp: cfg.esp, l: cfg.hojaL, a: cfg.hojaA, price: cfg.hoja, veta: false })
export const newPiece = (materialId: string, p: Partial<CutPiece> = {}): CutPiece => ({ id: uid(), name: '', materialId, l: 0, a: 0, qty: 1, c1: '', c2: '', l1: '', l2: '', drills35: 0, drills5: 0, groove: false, note: '', ...p })
export const newProject = (cfg: Pick<QuoterConfig, 'esp' | 'hojaL' | 'hojaA' | 'hoja'>): CutProject => { const m = newMaterial(cfg); return { id: uid(), name: '', customer: '', materials: [m], pieces: [newPiece(m.id)], updatedAt: new Date().toISOString() } }

/** Cantos de Bases ('D---' = largo 1, largo 2, ancho 1, ancho 2) a los cuatro lados. */
export const edgesOf = (e: string): Pick<CutPiece, 'c1' | 'c2' | 'l1' | 'l2'> => {
  const x = (c: string): Edge => (c === 'D' || c === 'G' ? c : '')
  const s = e.padEnd(4, '-')
  return { c1: x(s[0]), c2: x(s[1]), l1: x(s[2]), l2: x(s[3]) }
}
const edgeStr = (p: CutPiece) => `${p.c1 || '-'}${p.c2 || '-'}${p.l1 || '-'}${p.l2 || '-'}`

/** Piezas de Bases (las de un mueble u obra) a piezas del despiece; los fondos de 3 mm van en su propio material. */
export function fromBases(pieces: BPiece[], board: CutMaterial, back: CutMaterial): CutPiece[] {
  return pieces.filter((p) => p.q > 0).map((p) => newPiece(p.mdf ? back.id : board.id, { name: p.n, l: p.l, a: p.a, qty: p.q, ...edgesOf(p.mdf ? '----' : p.e), groove: !!p.ranura, drills35: /^Puerta/i.test(p.n) ? (p.l <= 900 ? 2 : p.l <= 1500 ? 3 : p.l <= 2000 ? 4 : 5) : 0 }))
}

/** Pega texto de Excel o CSV: largo, ancho, cantidad, nombre (en ese orden; separado por tabulador, coma o punto y coma). */
export function parsePieces(text: string, materialId: string): CutPiece[] {
  const out: CutPiece[] = []
  for (const raw of text.split(/\r?\n/)) {
    const cols = raw.split(/\t|;|,(?=\s*\D)|,(?=\s*\d+\s*(?:[,;\t]|$))/).map((c) => c.trim())
    const nums = cols.map((c) => parseFloat(c.replace(',', '.')))
    if (!(nums[0] > 0 && nums[1] > 0)) continue
    out.push(newPiece(materialId, { l: Math.round(Math.max(nums[0], nums[1])), a: Math.round(Math.min(nums[0], nums[1])), qty: nums[2] > 0 ? Math.round(nums[2]) : 1, name: cols.slice(3).join(' ').trim() || `Pieza ${out.length + 1}` }))
  }
  return out
}

export type MaterialPlan = { material: CutMaterial; pieces: BPiece[]; /** id de la pieza del despiece de cada renglón de `pieces`. */ ids: string[]; layout: OptLayout; sheets: number; usedPct: number; /** m² que sobran en las hojas usadas. */ wasteM2: number; /** Retazos aprovechables (mm). */ offcuts: { w: number; h: number }[] }
export type CutQuote = { plans: MaterialPlan[]; /** Metros de sierra y cortes de todo el despiece. */ cutM: number; cutCount: number; boardsCents: number; edgeD: number; edgeG: number; edgeCents: number; corteCents: number; canteadoCents: number; perforCents: number; ranuraCents: number; totalCents: number; drills: number; grooveM: number; pieceCount: number }

const r1 = (x: number) => Math.round(x * 10) / 10

/** Optimiza por material y saca el costo de todo: tableros, cubrecanto y servicios. */
export function quoteProject(p: CutProject, prices: CutPrices, sierra: number, refile: number): CutQuote {
  const plans: MaterialPlan[] = []
  let edgeD = 0, edgeG = 0, drills = 0, grooveM = 0, count = 0
  for (const m of p.materials) {
    const list = p.pieces.filter((x) => x.materialId === m.id && x.l > 0 && x.a > 0 && x.qty > 0)
    if (!list.length) continue
    const pieces: BPiece[] = list.map((x) => ({ n: x.name || 'Pieza', l: Math.max(x.l, x.a), a: Math.min(x.l, x.a), q: x.qty, e: edgeStr(x) }))
    const layout = optimize(pieces, pieces.map((_, i) => i), { l: m.l, a: m.a, sierra: p.sierra ?? sierra, refile: m.esp <= 6 ? 0 : (p.refile ?? refile) }, m.veta)
    const sheets = layout.sheets.length + layout.tooBig.length
    const usedMm2 = layout.sheets.reduce((s, sh) => s + sh.placed.reduce((a, q) => a + q.w * q.h, 0), 0)
    const totalMm2 = layout.sheets.length * m.l * m.a
    plans.push({ material: m, pieces, ids: list.map((x) => x.id), layout, sheets, usedPct: totalMm2 ? Math.round((usedMm2 / totalMm2) * 100) : 0, wasteM2: Math.round((totalMm2 - usedMm2) / 10000) / 100, offcuts: usefulOffcuts(layout.sheets.flatMap((sh) => sh.free)) })
    for (const x of list) {
      const L = Math.max(x.l, x.a), A = Math.min(x.l, x.a)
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
  const corteCents = c(plans.reduce((s, x) => s + x.sheets, 0) * prices.corteHoja)
  const canteadoCents = c(edgeD * prices.canteadoD + edgeG * prices.canteadoG)
  const perforCents = c(drills * prices.perforacion)
  const ranuraCents = c(grooveM * prices.ranuraM)
  return { plans, cutM: Math.round(plans.reduce((s, x) => s + x.layout.cutM, 0) * 10) / 10, cutCount: plans.reduce((s, x) => s + x.layout.cutCount, 0), boardsCents, edgeD: r1(edgeD), edgeG: r1(edgeG), edgeCents, corteCents, canteadoCents, perforCents, ranuraCents, totalCents: boardsCents + edgeCents + corteCents + canteadoCents + perforCents + ranuraCents, drills, grooveM: r1(grooveM), pieceCount: count }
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
    const L = Math.max(x.l, x.a), A = Math.min(x.l, x.a)
    const vertical = [
      ...hingeHoles(L, x.drills35).map((y) => ({ corner: 0, bolthole: false, x: 22, y, depth: 13, diameter: 35, face: 'i' })),
      ...Array.from({ length: x.drills5 }, (_, i) => ({ corner: 0, bolthole: false, x: 37, y: Math.round(((i + 1) * L) / (x.drills5 + 1)), depth: 12, diameter: 5, face: 'i' })),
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
    const m = p.materials.find((y) => y.id === x.materialId)
    rows.push([x.name, m ? `${m.name} ${m.esp} mm` : '', Math.max(x.l, x.a), Math.min(x.l, x.a), x.qty, x.c1, x.c2, x.l1, x.l2, x.drills35, x.drills5, x.groove ? 'Sí' : '', x.note].map(q).join(','))
  }
  return rows.join('\n')
}

/** Texto para mandar el pedido por WhatsApp al proveedor. */
export function orderText(p: CutProject, quote: CutQuote, business: string): string {
  const lines = [`Hola, buen día. Les escribo de ${business}. Quiero cotizar corte${quote.edgeD + quote.edgeG > 0 ? ' y canteado' : ''}${quote.drills ? ' y perforado' : ''}${p.name ? ` (${p.name})` : ''}:`]
  for (const pl of quote.plans) lines.push(`• ${pl.material.name} ${pl.material.esp} mm: ${pl.sheets} ${pl.sheets === 1 ? 'hoja' : 'hojas'}, ${pl.pieces.reduce((s, x) => s + x.q, 0)} piezas`)
  if (quote.edgeD) lines.push(`• Canto delgado: ${quote.edgeD} m`)
  if (quote.edgeG) lines.push(`• Canto grueso: ${quote.edgeG} m`)
  if (quote.drills) lines.push(`• Perforaciones: ${quote.drills}`)
  lines.push('Les mando la lista de piezas en archivo. ¿Me confirman precio y tiempo de entrega? Gracias.')
  return lines.join('\n')
}

// ── Guardar ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function saveProject(businessId: string, p: CutProject): Promise<void> {
  await saveDoc(businessId, 'cutProject', { ...p, updatedAt: new Date().toISOString() })
}
export async function removeProject(_businessId: string, id: string): Promise<void> {
  await removeDoc(id)
}
export async function saveCutPrices(businessId: string, prices: CutPrices): Promise<void> {
  await db.business.update(businessId, { cutPrices: prices, updatedAt: new Date().toISOString() })
}
