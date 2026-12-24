// Corte de caja y meta del mes: cuánto entró y salió por cada forma de pago (lo que de verdad se movió: ventas de
// contado, abonos, gastos pagados y pagos a proveedores) y cómo va la venta del mes contra la meta.
import { addDays, dayRange, daysBetween, monthStart, periodRange, weekStart } from './dates'
import { claveNube } from './claves'
import { db } from './db'
import { listPayments } from './debts'
import { listDocs, saveDoc } from './docs'
import { METHOD_LABEL, METHODS } from './methods'
import { listTransactions } from './transactions'
import type { PaymentMethod } from './types'

export type CutRow = { method: PaymentMethod; label: string; inCents: number; outCents: number; netCents: number }
export type CashCut = { from: string; to: string; rows: CutRow[]; inCents: number; outCents: number; netCents: number; cashCents: number; salesCount: number }

export async function cashCut(businessId: string, period: 'day' | 'week', anchor: string, timeZone: string): Promise<CashCut> {
  const start = period === 'day' ? anchor : weekStart(anchor)
  const end = period === 'day' ? anchor : addDays(start, 6)
  const range = periodRange(period === 'day' ? 'day' : 'week', anchor, timeZone)
  const [rows, payments] = await Promise.all([listTransactions(businessId, range), listPayments(businessId, range)])
  const inn = new Map<PaymentMethod, number>()
  const out = new Map<PaymentMethod, number>()
  const add = (m: Map<PaymentMethod, number>, k: PaymentMethod, c: number) => m.set(k, (m.get(k) ?? 0) + c)
  let salesCount = 0
  for (const t of rows) {
    if (t.status !== 'paid') continue
    if (t.type === 'sale') { add(inn, t.paymentMethod, t.amountCents); salesCount++ } else add(out, t.paymentMethod, t.amountCents)
  }
  for (const p of payments) add(p.direction === 'in' ? inn : out, p.method, p.amountCents)
  const list = METHODS.map((m) => ({ method: m.value, label: METHOD_LABEL[m.value], inCents: inn.get(m.value) ?? 0, outCents: out.get(m.value) ?? 0 }))
    .filter((r) => r.inCents || r.outCents)
    .map((r) => ({ ...r, netCents: r.inCents - r.outCents }))
  const sum = (k: 'inCents' | 'outCents') => list.reduce((s, r) => s + r[k], 0)
  return { from: start, to: end, rows: list, inCents: sum('inCents'), outCents: sum('outCents'), netCents: sum('inCents') - sum('outCents'), cashCents: list.find((r) => r.method === 'cash')?.netCents ?? 0, salesCount }
}

export type GoalProgress = { goalCents: number; soldCents: number; pct: number; /** Lo que se esperaría a esta altura del mes. */ expectedCents: number; daysLeft: number; perDayCents: number }

/** Venta del mes (lo vendido, de contado o fiado) contra la meta. */
export async function monthGoal(businessId: string, goalCents: number, today: string, timeZone: string): Promise<GoalProgress> {
  const rows = await listTransactions(businessId, periodRange('month', today, timeZone))
  const soldCents = rows.filter((t) => t.type === 'sale').reduce((s, t) => s + t.amountCents, 0)
  const first = monthStart(today)
  const next = monthStart(addDays(first, 32))
  const total = daysBetween(first, next)
  const passed = daysBetween(first, today) + 1
  const daysLeft = Math.max(0, total - passed)
  return {
    goalCents, soldCents, pct: goalCents ? Math.min(100, Math.round((soldCents / goalCents) * 100)) : 0,
    expectedCents: Math.round((goalCents * passed) / total), daysLeft,
    perDayCents: daysLeft ? Math.max(0, Math.round((goalCents - soldCents) / daysLeft)) : Math.max(0, goalCents - soldCents),
  }
}

/** Guarda la meta del mes; `undefined` la borra. Un monto que no es un entero positivo no se guarda (antes borraba la meta en silencio). */
export async function saveMonthGoal(businessId: string, goalCents: number | undefined): Promise<void> {
  if (goalCents !== undefined && !(Number.isInteger(goalCents) && goalCents > 0)) throw new Error('Escribe solo el número, ej. 80000')
  await db.business.update(businessId, { monthGoalCents: goalCents, updatedAt: new Date().toISOString() })
}

// ---------- Cierre del día: lo que había, lo que debe haber y lo que se contó ----------

/** Un corte cerrado: uno por día (el id es el día, así dos teléfonos que cierran el mismo día no lo duplican). */
export type CashClose = { id: string; day: string; openCents: number; expectedCents: number; countedCents: number; diffCents: number; closedAt: string }

/** La nube solo acepta UUID: del mismo negocio y día sale siempre el mismo. */
const closeId = (businessId: string, day: string) => claveNube(`corte:${businessId}:${day}`)

/** Cortes cerrados, el día más reciente primero. */
export async function listCloses(businessId: string): Promise<CashClose[]> {
  return (await listDocs<CashClose>(businessId, 'corte')).sort((a, b) => b.day.localeCompare(a.day))
}

/** Efectivo que entró menos el que salió entre dos días (los dos incluidos). */
async function cashNet(businessId: string, from: string, to: string, timeZone: string): Promise<number> {
  if (from > to) return 0
  const range = { from: dayRange(from, timeZone).from, to: dayRange(to, timeZone).to }
  const [rows, payments] = await Promise.all([listTransactions(businessId, range), listPayments(businessId, range)])
  let net = 0
  for (const t of rows) if (t.status === 'paid' && t.paymentMethod === 'cash') net += t.type === 'sale' ? t.amountCents : -t.amountCents
  for (const p of payments) if (p.method === 'cash') net += p.direction === 'in' ? p.amountCents : -p.amountCents
  return net
}

export type CashDrawer = {
  /** El corte ya cerrado de ese día, si lo hay. */
  closed?: CashClose
  /** Lo que había al empezar el día: lo contado en el último corte más el efectivo movido desde entonces. Sin corte anterior no se sabe. */
  openCents?: number
  /** El día del corte anterior del que se arrastra. */
  since?: string
  /** Efectivo que entró menos el que salió ese día. */
  movedCents: number
}

/** La caja de un día: de dónde viene lo que había y cuánto se movió en efectivo. */
export async function cashDrawer(businessId: string, day: string, timeZone: string): Promise<CashDrawer> {
  const closes = await listCloses(businessId)
  const prev = closes.find((c) => c.day < day)
  const [between, movedCents] = await Promise.all([
    prev ? cashNet(businessId, addDays(prev.day, 1), addDays(day, -1), timeZone) : Promise.resolve(0),
    cashNet(businessId, day, day, timeZone),
  ])
  return { closed: closes.find((c) => c.day === day), ...(prev && { openCents: prev.countedCents + between, since: prev.day }), movedCents }
}

/** Cierra (o corrige) el corte de un día con lo que había y lo que se contó. La diferencia: positiva sobra, negativa falta. */
export async function closeCut(businessId: string, day: string, timeZone: string, input: { openCents: number; countedCents: number }): Promise<CashClose> {
  for (const c of [input.openCents, input.countedCents]) if (!Number.isInteger(c) || c < 0) throw new Error('Escribe cuánto había y cuánto contaste')
  const expectedCents = input.openCents + (await cashNet(businessId, day, day, timeZone))
  const close: CashClose = { id: closeId(businessId, day), day, openCents: input.openCents, expectedCents, countedCents: input.countedCents, diffCents: input.countedCents - expectedCents, closedAt: new Date().toISOString() }
  await saveDoc(businessId, 'corte', close)
  return close
}

/** El mes anterior (AAAA-MM-01) para el reporte del contador. */
export const lastMonthAnchor = (today: string) => monthStart(addDays(monthStart(today), -1))
