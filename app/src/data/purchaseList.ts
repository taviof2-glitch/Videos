// Pedido de material: parte de «Qué comprar» (lo que piden las obras por cortar contra lo que hay en el taller), le suma
// la reserva del mínimo y lo que está bajo el mínimo, y lo reparte por el proveedor que lo da más barato.
import { db } from './db'
import { isLow, bestPrice, listMaterials } from './materials'
import { materialNeeds, WHOLE, type Needs } from './materialNeeds'
import { pedido } from './quantity'
import { colorStem, listOffcuts } from './offcuts'
import { type Mat } from './quoter'
import { alikeCalc, sameSupplier, type ShopLine } from './shoppingNotes'
import type { Business } from './types'

export type BuyLine = {
  key: string
  name: string
  unit: string
  /** Lo que piden las obras (0 si solo es por existencia mínima). */
  need: number
  have: number
  buy: number
  materialId: string
  supplier: string
  priceCents: number
  /** Para qué obras es. */
  jobs: string[]
}

/** Lo que hay que comprar, a partir de las mismas cuentas de «Qué comprar»: así la pantalla y el pedido dicen lo mismo. */
export function buyLines(needs: Needs, business: Pick<Business, 'materials'>): BuyLine[] {
  const materials = listMaterials(business)
  const out: BuyLine[] = []
  const add = (l: Omit<BuyLine, 'buy'>, reserve: number) => {
    // Lo que falta para las obras y para volver a tener el mínimo.
    const raw = Math.max(0, Math.round((l.need + reserve - l.have) * 10) / 10)
    const buy = WHOLE.includes(l.unit) ? Math.ceil(raw) : raw
    if (buy > 0) out.push({ ...l, buy })
  }
  // Lo que el taller cuenta en otra unidad o no tiene color elegido no entra: no se puede saber cuánto falta.
  for (const l of needs.lines) if (!l.clash && !l.choose) add({ key: l.key, name: l.name, unit: l.unit, need: l.need, have: l.have, materialId: l.materialId, supplier: l.supplier, priceCents: l.priceCents, jobs: l.jobs }, materials.find((m) => m.id === l.materialId)?.min ?? 0)
  // Lo que está por debajo del mínimo, aunque ninguna obra lo pida.
  for (const m of materials.filter(isLow)) {
    if (needs.lines.some((l) => l.materialId === m.id)) continue
    const best = bestPrice(m)
    add({ key: m.id, name: m.name, unit: m.unit, need: 0, have: m.stock, materialId: m.id, supplier: best?.supplier ?? '', priceCents: best?.priceCents ?? 0, jobs: [] }, m.min ?? 0)
  }
  return out.sort((a, b) => a.supplier.localeCompare(b.supplier, 'es') || a.name.localeCompare(b.name, 'es'))
}

export const purchaseList = async (business: Business, includeAccepted = false): Promise<BuyLine[]> => buyLines(await materialNeeds(business, includeAccepted), business)

export const buyTotalCents = (lines: BuyLine[]) => lines.reduce((s, l) => s + Math.round(l.buy * l.priceCents), 0)

export function bySupplier(lines: BuyLine[]): { supplier: string; lines: BuyLine[]; totalCents: number }[] {
  const map = new Map<string, BuyLine[]>()
  for (const l of lines) map.set(l.supplier, [...(map.get(l.supplier) ?? []), l])
  return [...map]
    .map(([supplier, ls]) => ({ supplier, lines: ls, totalCents: buyTotalCents(ls) }))
    .sort((a, b) => (a.supplier ? 0 : 1) - (b.supplier ? 0 : 1) || a.supplier.localeCompare(b.supplier, 'es'))
}

/** Cuántos retazos hay del mismo tablero (tipo, grosor si lo dice y color) que una hoja por comprar. Sin color no se adivina. */
export function matchingOffcuts(name: string, business: Pick<Business, 'offcuts'>): number {
  const n = norm(name)
  if (!/\b(hoja|tablero|melamina|mdf|fondo)\b/.test(n)) return 0
  const kind = n.includes('fondo') ? 'fondo' : 'tablero'
  const esp = Number(/(\d+(?:\.\d+)?) ?mm/.exec(n)?.[1]) || undefined
  const stem = colorStem(name)
  return listOffcuts(business).filter((o) => {
    const color = colorStem(o.color.trim())
    return o.kind === kind && (!esp || o.esp === esp) && color.length > 2 && color !== colorStem('Sin color') && ` ${stem} `.includes(` ${color} `)
  }).length
}

/** `written`: renglones que apuntó el dueño; van tal como los escribió. */
export function orderMessage(businessName: string, lines: Pick<BuyLine, 'buy' | 'unit' | 'name'>[], written: string[] = []): string {
  return [`Hola, buen día. Les escribo de ${businessName}. Quiero encargar:`, ...lines.map((l) => `• ${pedido(l.buy, l.unit, l.name)}`), ...written.map((t) => `• ${t}`), '¿Me confirman precio y si lo tienen disponible? Gracias.'].join('\n')
}

export type OrderRow = {
  key: string
  text: string
  /** De las obras (calculado) o de lo que apuntó el dueño. */
  from: 'obras' | 'lista'
  /** Va marcado de entrada. */
  on: boolean
  /** Lo calculado a lo que se parece: por eso no va marcado, para no pedirlo dos veces. */
  alike?: BuyLine
  calc?: BuyLine
}

/**
 * Lo que puede ir en el pedido a un proveedor (vacío = sin proveedor): lo suyo calculado, lo suyo apuntado y lo que no
 * tiene proveedor. Lo apuntado que se parece a algo calculado sale sin marcar: el dueño decide si es aparte.
 */
export function orderRows(supplier: string, calc: BuyLine[], mine: ShopLine[]): OrderRow[] {
  const mineHere = mine.filter((l) => !l.done && (!l.supplier || sameSupplier(l.supplier, supplier)))
  return [
    ...calc.filter((l) => !l.supplier || sameSupplier(l.supplier, supplier)).map((l): OrderRow => ({ key: `obras:${l.key}`, text: pedido(l.buy, l.unit, l.name), from: 'obras', on: sameSupplier(l.supplier, supplier), calc: l })),
    ...mineHere.map((l): OrderRow => { const like = alikeCalc(l, calc); return { key: `lista:${l.id}`, text: l.text, from: 'lista', on: !like, ...(like && { alike: like }) } }),
  ]
}

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const STOP = new Set(['hoja', 'con', 'mdf', 'melamina', 'enchapado', 'enchapada', 'para', 'del', '15mm', '16mm', '18mm'])
const tokens = (s: string) => norm(s).split(/[^a-z0-9]+/).filter((t) => t.length > 2 && !STOP.has(t))

/**
 * Precios del cotizador al día: el precio por hoja de un ticket actualiza el material del cotizador que se llama
 * parecido (mismo color), el fondo de 3 mm o, si no hay ninguno, lo agrega. Regresa qué cambió.
 */
export async function syncQuoterPrices(businessId: string, lines: { name: string; unit: string; unitCents: number }[]): Promise<string[]> {
  const sheets = lines.filter((l) => l.unit === 'hojas' && l.unitCents > 0)
  if (!sheets.length) return []
  const b = await db.business.get(businessId)
  if (!b) return []
  const saved = b.quoter ?? {}
  const mats: Mat[] = [...(saved.mats ?? [])]
  const cfg = { ...saved.cfg }
  const changes: string[] = []
  for (const l of sheets) {
    const pesos = Math.round(l.unitCents) / 100
    const n = norm(l.name)
    if ((n.includes('fondo') || /\b3 ?mm\b/.test(n) || n.includes('triplay')) && !/1[5-8] ?mm/.test(n)) {
      if (cfg.fondo !== pesos) { cfg.fondo = pesos; changes.push(`Fondo de 3 mm: $${pesos}`) }
      continue
    }
    const t = tokens(l.name)
    const hit = mats.findIndex((m) => { const mt = tokens(m.n); return mt.length > 0 && mt.every((x) => t.includes(x)) })
    if (hit >= 0) {
      if (mats[hit].hoja !== pesos) { mats[hit] = { ...mats[hit], hoja: pesos }; changes.push(`${mats[hit].n}: $${pesos} la hoja`) }
    } else {
      const short = l.name.replace(/^hoja de /i, '').slice(0, 60)
      mats.push({ n: short, hoja: pesos })
      changes.push(`${short}: $${pesos} la hoja (nuevo en el cotizador)`)
    }
  }
  if (changes.length) await db.business.update(businessId, { quoter: { ...saved, cfg, mats, pricedAt: new Date().toISOString() }, updatedAt: new Date().toISOString() })
  return changes
}
