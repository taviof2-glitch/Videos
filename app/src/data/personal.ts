// Mi dinero: separa del dinero que cobra el negocio la parte que es tu sueldo (por cada obra o venta cobrada) y lleva
// tus gastos personales muy aparte. Nada de aquí entra al balance del negocio, ni sus gastos a los tuyos.
import { summarizeTransactions } from './balance'
import { db } from './db'
import { listPayments } from './debts'
import { listDocs, removeDoc, saveDoc } from './docs'
import { calcQuote, quoterSettings, type QuoterForm } from './quoter'
import { actorId } from './team'
import { createExpense, listTransactions, voidLinkedTransaction } from './transactions'
import { ensureCategory } from './categories'
import type { Business, Payment, PaymentMethod, Quote, Transaction } from './types'

export type PersonalCfg = {
  /** 'cotizador': en obras del cotizador tu sueldo es su mano de obra y en lo demás `pct`; 'fijo': siempre `pct`. */
  mode: 'cotizador' | 'fijo'
  /** % de cada cobro que es tu sueldo cuando no se sabe de la cotización. */
  pct: number
  /** Desde qué día se cuenta lo que te debe el negocio (YYYY-MM-DD). */
  desde: string
}
export const defaultCfg = (today: string): PersonalCfg => ({ mode: 'cotizador', pct: 30, desde: `${today.slice(0, 8)}01` })
export const cfgOf = (b: Business, today: string): PersonalCfg => ({ ...defaultCfg(today), ...(b.personal ?? {}) })

export type PKind = 'gasto' | 'ingreso' | 'retiro'
/** Un movimiento de tu dinero: gasto personal, otro ingreso tuyo o lo que te pagaste del negocio. */
export type PMove = { id: string; date: string; kind: PKind; amountCents: number; concept: string; category: string; /** Retiro: el gasto de nómina que se anotó en el negocio. */ expenseId?: string; /** Retiro: cómo salió del negocio (si falta, efectivo). */ method?: PaymentMethod }

export const PERSONAL_CATS = ['Casa', 'Comida', 'Gasolina', 'Servicios', 'Salud', 'Escuela', 'Ropa', 'Diversión', 'Deudas', 'Ahorro', 'Familia', 'Otro'] as const

// ---------- Tu sueldo en cada cobro ----------

export type SalaryRow = { date: string; label: string; cobroCents: number; sueldoCents: number; pct: number; from: 'cotizador' | 'porcentaje' }

/** Qué parte (0–1) de una cotización del cotizador es tu mano de obra. */
export function quoteLaborShare(business: Business, q: Quote | undefined): number | undefined {
  if (!q?.quoter) return undefined
  try {
    const { cfg, types, mats, over } = quoterSettings(business)
    const r = calcQuote(cfg, types, q.quoter as unknown as QuoterForm, mats, over)
    if (!(r.priceCents > 0) || !(r.laborCents > 0)) return undefined
    return Math.min(0.95, r.laborCents / r.priceCents)
  } catch { return undefined }
}

/** Cada dinero que entró al negocio en el periodo (ventas de contado y abonos) con la parte que es tu sueldo. */
export function salaryRows(business: Business, cfg: PersonalCfg, txns: Transaction[], payments: Payment[], quotes: Quote[], saleById: Map<string, Transaction>): SalaryRow[] {
  const quoteOfSale = new Map<string, Quote>()
  for (const q of quotes) if (q.transactionId) quoteOfSale.set(q.transactionId, q)
  const share = (saleId: string) => {
    if (cfg.mode === 'cotizador') {
      const s = quoteLaborShare(business, quoteOfSale.get(saleId))
      if (s !== undefined) return { pct: s, from: 'cotizador' as const }
    }
    return { pct: Math.max(0, Math.min(100, cfg.pct)) / 100, from: 'porcentaje' as const }
  }
  const rows: SalaryRow[] = []
  for (const t of txns) {
    if (t.deletedAt || t.type !== 'sale' || t.status !== 'paid' || !(t.amountCents > 0)) continue
    const s = share(t.id)
    rows.push({ date: t.date, label: t.concept || 'Venta', cobroCents: t.amountCents, sueldoCents: Math.round(t.amountCents * s.pct), pct: s.pct, from: s.from })
  }
  for (const p of payments) {
    if (p.deletedAt || p.direction !== 'in' || !(p.amountCents > 0)) continue
    const sale = saleById.get(p.transactionId)
    const s = share(p.transactionId)
    rows.push({ date: p.date, label: `Abono · ${sale?.concept || 'venta'}`, cobroCents: p.amountCents, sueldoCents: Math.round(p.amountCents * s.pct), pct: s.pct, from: s.from })
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date))
}

export type BusinessSplit = { cobradoCents: number; gastosCents: number; pagadoCents: number; sueldoCents: number; negocioCents: number; rows: SalaryRow[] }

/** Lo que cobró el negocio en el periodo, cuánto es tu sueldo y cuánto le queda al negocio después de sus gastos. */
export async function businessSplit(business: Business, cfg: PersonalCfg, range: { from?: string; to?: string }): Promise<BusinessSplit> {
  const [txns, payments, quotes] = await Promise.all([listTransactions(business.id, range), listPayments(business.id, range), db.quote.where('[businessId+status]').between([business.id, ''], [business.id, '￿']).toArray()])
  const saleIds = [...new Set(payments.filter((p) => p.direction === 'in').map((p) => p.transactionId))]
  const sales = (await db.txn.bulkGet(saleIds)).filter((t): t is Transaction => !!t)
  const rows = salaryRows(business, cfg, txns, payments, quotes.filter((q) => !q.deletedAt), new Map(sales.map((s) => [s.id, s])))
  // Lo que te pagaste es un gasto del negocio (nómina), pero aquí no se cuenta dos veces: ya va dentro de tu sueldo.
  const own = txns.filter((t) => t.type === 'expense' && t.ownerPay && t.status === 'paid')
  const bal = summarizeTransactions(txns.filter((t) => !own.includes(t)), payments)
  const sueldoCents = rows.reduce((s, r) => s + r.sueldoCents, 0)
  return { cobradoCents: bal.incomeCents, gastosCents: bal.expenseCents, pagadoCents: own.reduce((s, t) => s + t.amountCents, 0), sueldoCents, negocioCents: bal.incomeCents - bal.expenseCents - sueldoCents, rows }
}

// ---------- Tu bolsa ----------

export type Pocket = { entroCents: number; retirosCents: number; ingresosCents: number; gastosCents: number; quedaCents: number; byCat: { cat: string; cents: number }[] }

/** Tu dinero en un periodo: lo que te pagaste del negocio y otros ingresos, contra tus gastos. */
export function pocket(moves: PMove[], from: string, to: string): Pocket {
  const inRange = moves.filter((m) => m.date >= from && m.date <= to)
  const sum = (k: PKind) => inRange.filter((m) => m.kind === k).reduce((s, m) => s + m.amountCents, 0)
  const retirosCents = sum('retiro'), ingresosCents = sum('ingreso'), gastosCents = sum('gasto')
  const cats = new Map<string, number>()
  for (const m of inRange.filter((x) => x.kind === 'gasto')) cats.set(m.category || 'Otro', (cats.get(m.category || 'Otro') ?? 0) + m.amountCents)
  return { entroCents: retirosCents + ingresosCents, retirosCents, ingresosCents, gastosCents, quedaCents: retirosCents + ingresosCents - gastosCents, byCat: [...cats].map(([cat, cents]) => ({ cat, cents })).sort((a, b) => b.cents - a.cents) }
}

/** Lo que te debe el negocio: tu sueldo ganado desde `desde` menos lo que ya te pagaste desde ese día. */
export const owed = (sueldoDesdeCents: number, moves: PMove[], desde: string) => sueldoDesdeCents - moves.filter((m) => m.kind === 'retiro' && m.date >= desde).reduce((s, m) => s + m.amountCents, 0)

// ---------- Guardar ----------

export const listMoves = (businessId: string) => listDocs<PMove>(businessId, 'pmove')
/** Lo que te pagas sale de la caja del negocio: se anota como gasto de «Nómina» (y se ve en el balance). */
async function payrollExpense(businessId: string, m: Pick<PMove, 'amountCents' | 'date' | 'concept' | 'method'>, createdBy: string | undefined): Promise<string> {
  const cat = await ensureCategory(businessId, 'expense', 'Nómina')
  const e = await createExpense(businessId, { amountCents: m.amountCents, concept: `Nómina: ${m.concept || 'sueldo del dueño'}`, categoryId: cat.id, paymentMethod: m.method ?? 'cash', date: `${m.date}T18:00:00.000Z`, ownerPay: true, createdBy })
  return e.id
}

/** El retiro y su gasto de nómina se guardan juntos o no se guarda ninguno. */
const MOVE_STORES = () => [db.doc, db.category, db.txn, db.txnItem, db.product, db.productVariant, db.stockMovement, db.payment, db.quote]

export async function addMove(businessId: string, m: Omit<PMove, 'id' | 'expenseId'>): Promise<PMove> {
  if (!(m.amountCents > 0)) throw new Error('Escribe el monto')
  const move: PMove = { ...m, id: crypto.randomUUID(), concept: m.concept.trim() }
  const by = await actorId(businessId)
  await db.transaction('rw', MOVE_STORES(), async () => {
    if (move.kind === 'retiro') move.expenseId = await payrollExpense(businessId, move, by)
    await saveDoc(businessId, 'pmove', move)
  })
  return move
}
/** Borrar un movimiento; si era lo que te pagaste, también se borra su gasto de nómina en el negocio. */
export async function removeMove(m: PMove): Promise<void> {
  await db.transaction('rw', MOVE_STORES(), async () => {
    if (m.expenseId) { const e = await db.txn.get(m.expenseId); if (e && !e.deletedAt) await voidLinkedTransaction(m.expenseId) }
    await removeDoc(m.id)
  })
}
/** Los pagos que te hiciste antes de este cambio: se les anota su gasto de nómina (una sola vez). */
export async function syncOwnerPay(businessId: string): Promise<number> {
  const by = await actorId(businessId)
  return db.transaction('rw', MOVE_STORES(), async () => {
    const missing = (await listMoves(businessId)).filter((m) => m.kind === 'retiro' && !m.expenseId)
    for (const m of missing) await saveDoc(businessId, 'pmove', { ...m, expenseId: await payrollExpense(businessId, m, by) })
    return missing.length
  })
}
export async function saveCfg(businessId: string, cfg: PersonalCfg): Promise<void> {
  await db.business.update(businessId, { personal: cfg, updatedAt: new Date().toISOString() })
}
