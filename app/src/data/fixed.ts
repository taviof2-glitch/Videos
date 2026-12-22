// Pagos habituales del taller (renta, luz, agua, sueldos…): qué toca pagar cada mes y qué ya se pagó.
// La lista vive en el negocio (viaja con él entre aparatos). Cada pago hecho es un gasto normal enlazado por `fixedId`,
// así sale en el balance y las estadísticas sin contarse dos veces.
import { ensureCategory } from './categories'
import { dayKey, periodRange } from './dates'
import { db } from './db'
import { createExpense, listTransactions } from './transactions'
import type { Business, FixedFreq, FixedPayment, PaymentMethod, Transaction } from './types'

export const FREQ_LABEL: Record<FixedFreq, string> = { semanal: 'Cada semana', quincenal: 'Cada quincena', mensual: 'Cada mes', bimestral: 'Cada dos meses', anual: 'Una vez al año' }
export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** Para empezar rápido. */
export const SUGGESTED = ['Renta', 'Luz', 'Agua', 'Internet', 'Teléfono', 'Gas', 'Sueldos', 'Contador', 'Mantenimiento']

/** La categoría de gasto que le toca a cada pago por su nombre. «Gas» no está: no hay una categoría clara para él. */
const FIXED_CATEGORY: Record<string, string> = {
  renta: 'Renta', luz: 'Luz', agua: 'Agua', internet: 'Internet y teléfono', teléfono: 'Internet y teléfono', telefono: 'Internet y teléfono',
  sueldos: 'Nómina', sueldo: 'Nómina', nómina: 'Nómina', nomina: 'Nómina', contador: 'Gastos administrativos', mantenimiento: 'Mantenimiento y reparaciones',
}

/** Nombre de la categoría que va con un pago («Renta del local» → «Renta»), o undefined si no hay una clara. */
export function fixedCategoryName(name: string): string | undefined {
  return FIXED_CATEGORY[name.trim().toLowerCase().split(/\s+/)[0]]
}

export const listFixed = (business: Pick<Business, 'fixedPayments'>): FixedPayment[] => business.fixedPayments ?? []

/** `categoryId`: undefined = la que va con el nombre; '' = sin categoría. */
export type FixedInput = { id?: string; name: string; amountCents: number; freq: FixedFreq; day?: number; month?: number; categoryId?: string }

/** Agrega un pago habitual o cambia el que ya existe (por `id`). Uno nuevo cuenta desde el mes de `today`. */
export async function saveFixed(businessId: string, input: FixedInput, today?: string): Promise<FixedPayment> {
  const name = input.name.trim()
  if (!name) throw new Error('Escribe el nombre del pago')
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) throw new Error('El monto debe ser mayor que cero')
  const needsDay = input.freq === 'mensual' || input.freq === 'bimestral' || input.freq === 'anual'
  const day = needsDay && input.day ? Math.min(31, Math.max(1, Math.round(input.day))) : undefined
  const month = input.freq === 'bimestral' || input.freq === 'anual' ? Math.min(12, Math.max(1, Math.round(input.month || 1))) : undefined
  const business = await db.business.get(businessId)
  if (!business) throw new Error('Negocio no encontrado')
  const list = listFixed(business)
  if (list.some((p) => p.id !== input.id && p.name.localeCompare(name, 'es', { sensitivity: 'base' }) === 0)) throw new Error('Ya tienes un pago con ese nombre')
  const since = list.find((p) => p.id === input.id)?.since ?? (today ?? dayKey(Date.now(), business.timezone)).slice(0, 7)
  const payment: FixedPayment = { id: input.id ?? crypto.randomUUID(), name, amountCents: input.amountCents, freq: input.freq, ...(day && { day }), ...(month && { month }), ...(input.categoryId !== undefined && { categoryId: input.categoryId }), since }
  const next = list.some((p) => p.id === payment.id) ? list.map((p) => (p.id === payment.id ? payment : p)) : [...list, payment]
  await db.business.update(businessId, { fixedPayments: next, updatedAt: new Date().toISOString() })
  return payment
}

/** Quita un pago habitual de la lista. Los gastos ya registrados se quedan. */
export async function deleteFixed(businessId: string, id: string): Promise<void> {
  const business = await db.business.get(businessId)
  if (!business) return
  await db.business.update(businessId, { fixedPayments: listFixed(business).filter((p) => p.id !== id), updatedAt: new Date().toISOString() })
}

/** Cuántas veces toca pagarlo en ese mes ('YYYY-MM-DD' de cualquier día del mes). */
export function expectedInMonth(p: FixedPayment, monthKey: string): number {
  const m = Number(monthKey.slice(5, 7))
  switch (p.freq) {
    case 'semanal': return 4
    case 'quincenal': return 2
    case 'mensual': return 1
    case 'bimestral': return (m - (p.month ?? 1) + 12) % 2 === 0 ? 1 : 0
    case 'anual': return m === (p.month ?? 1) ? 1 : 0
  }
}

/** Lo que representa al mes, en promedio (para saber cuánto hay que juntar). */
export function monthlyAverageCents(p: FixedPayment): number {
  const perMonth = { semanal: 52 / 12, quincenal: 2, mensual: 1, bimestral: 0.5, anual: 1 / 12 }[p.freq]
  return Math.round(p.amountCents * perMonth)
}

export type FixedState = 'pagado' | 'pendiente' | 'vencido' | 'no-toca'
export type FixedRow = {
  payment: FixedPayment
  expected: number
  paid: Transaction[]
  paidCents: number
  /** Lo que falta por pagar de este mes (según el monto habitual). */
  remainingCents: number
  state: FixedState
  /** El mes es anterior a cuando se dio de alta el pago: no se debe nada. */
  beforeStart?: true
}
export type FixedMonth = { rows: FixedRow[]; expectedCents: number; paidCents: number; remainingCents: number; averageCents: number }

/** El control del mes: qué toca, qué se pagó y qué falta. `anchor` es cualquier día del mes; `today`, el día de hoy. */
export async function fixedMonth(business: Business, anchor: string, today = dayKey(Date.now(), business.timezone)): Promise<FixedMonth> {
  const range = periodRange('month', anchor, business.timezone)
  const expenses = (await listTransactions(business.id, { type: 'expense', ...range })).filter((t) => t.fixedId)
  const month = anchor.slice(0, 7)
  const thisMonth = today.slice(0, 7)
  const rows = listFixed(business).map((payment): FixedRow => {
    const paid = expenses.filter((t) => t.fixedId === payment.id)
    if (payment.since && month < payment.since && paid.length === 0) return { payment, expected: 0, paid, paidCents: 0, remainingCents: 0, state: 'no-toca', beforeStart: true }
    const expected = expectedInMonth(payment, anchor)
    const paidCents = paid.reduce((a, t) => a + t.amountCents, 0)
    const missing = Math.max(0, expected - paid.length)
    let state: FixedState = 'pendiente'
    if (expected === 0 && paid.length === 0) state = 'no-toca'
    else if (missing === 0) state = 'pagado'
    else if (month < thisMonth || (month === thisMonth && !!payment.day && Number(today.slice(8, 10)) > payment.day)) state = 'vencido'
    return { payment, expected, paid, paidCents, remainingCents: missing * payment.amountCents, state }
  })
  const order: Record<FixedState, number> = { vencido: 0, pendiente: 1, pagado: 2, 'no-toca': 3 }
  rows.sort((a, b) => order[a.state] - order[b.state] || (a.payment.day ?? 99) - (b.payment.day ?? 99) || a.payment.name.localeCompare(b.payment.name, 'es'))
  const paidCents = rows.reduce((a, r) => a + r.paidCents, 0)
  const remainingCents = rows.reduce((a, r) => a + r.remainingCents, 0)
  return { rows, paidCents, remainingCents, expectedCents: paidCents + remainingCents, averageCents: listFixed(business).reduce((a, p) => a + monthlyAverageCents(p), 0) }
}

/** La categoría con la que se guarda un pago: la que se eligió (si sigue viva) o la que va con su nombre. */
async function fixedCategoryId(businessId: string, payment: Pick<FixedPayment, 'name' | 'categoryId'>): Promise<string | undefined> {
  if (payment.categoryId === '') return undefined
  if (payment.categoryId) {
    const chosen = await db.category.get(payment.categoryId)
    if (chosen && !chosen.deletedAt) return chosen.id
  }
  const name = fixedCategoryName(payment.name)
  return name ? (await ensureCategory(businessId, 'expense', name)).id : undefined
}

/** Registra un pago: queda como un gasto normal (sale en el balance) enlazado a este pago habitual, con su categoría. */
export async function payFixed(businessId: string, payment: FixedPayment, input: { amountCents: number; paymentMethod?: PaymentMethod; date?: string }): Promise<Transaction> {
  const categoryId = await fixedCategoryId(businessId, payment)
  return createExpense(businessId, { amountCents: input.amountCents, concept: payment.name, paymentMethod: input.paymentMethod ?? 'cash', date: input.date, fixedId: payment.id, ...(categoryId && { categoryId }) })
}

/**
 * Pone al día lo que se guardó antes de que los pagos fijos llevaran categoría y mes de alta. Se puede llamar las veces
 * que sea: solo toca lo que falta. Los gastos sin categoría reciben la de su pago; los pagos sin mes de alta, el de su
 * primer gasto (o el mes actual si no tienen ninguno).
 */
export async function tidyFixed(business: Business, today = dayKey(Date.now(), business.timezone)): Promise<void> {
  const list = listFixed(business)
  if (list.length === 0) return
  const spent = await db.txn.where('[businessId+type]').equals([business.id, 'expense']).filter((t) => !!t.fixedId && !t.deletedAt).toArray()
  const now = new Date().toISOString()
  for (const t of spent) {
    if (t.categoryId) continue
    const categoryId = await fixedCategoryId(business.id, list.find((p) => p.id === t.fixedId) ?? { name: t.concept })
    if (categoryId) await db.txn.update(t.id, { categoryId, updatedAt: now })
  }
  if (list.every((p) => p.since)) return
  const first = (id: string) => spent.filter((t) => t.fixedId === id).map((t) => dayKey(t.date, business.timezone).slice(0, 7)).sort()[0]
  await db.business.update(business.id, { fixedPayments: list.map((p) => (p.since ? p : { ...p, since: first(p.id) ?? today.slice(0, 7) })), updatedAt: now })
}
