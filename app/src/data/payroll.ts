// Raya semanal: con lo que cada quien cronometró en las obras (job.timer.log) sale cuántas horas trabajó en la semana
// y, con lo que gana por hora, cuánto le toca. Pagarla anota un gasto en «Nómina».
import { ensureCategory } from './categories'
import { addDays, dayKey, formatDay } from './dates'
import { db } from './db'
import { actorId } from './team'
import { createExpense, voidLinkedTransaction } from './transactions'
import type { Business, JobTimer, PaymentMethod, Transaction } from './types'

export type PayJob = { title: string; ms: number }
export type PayRow = { who: string; ms: number; hours: number; jobs: PayJob[]; rateCents: number; payCents: number; paid: boolean }

const hoursOf = (ms: number) => Math.round(ms / 36_000) / 100
export const payKey = (who: string, monday: string) => `${who}|${monday}`

/** Horas por persona en la semana que empieza el lunes `monday` (AAAA-MM-DD), con lo que le toca a su tarifa. */
export function weekPay(jobs: { title: string; timer?: JobTimer }[], monday: string, business: Pick<Business, 'payRates' | 'payPaid'>): PayRow[] {
  const end = addDays(monday, 6)
  const by = new Map<string, Map<string, number>>()
  for (const j of jobs) {
    for (const l of j.timer?.log ?? []) {
      if (l.day < monday || l.day > end || l.ms <= 0) continue
      const m = by.get(l.who) ?? new Map<string, number>()
      m.set(j.title, (m.get(j.title) ?? 0) + l.ms)
      by.set(l.who, m)
    }
  }
  return [...by].map(([who, m]) => {
    const list = [...m].map(([title, ms]) => ({ title, ms })).sort((a, b) => b.ms - a.ms)
    const ms = list.reduce((s, x) => s + x.ms, 0)
    const hours = hoursOf(ms)
    const rateCents = business.payRates?.[who] ?? 0
    return { who, ms, hours, jobs: list, rateCents, payCents: Math.round(hours * rateCents), paid: (business.payPaid ?? []).includes(payKey(who, monday)) }
  }).sort((a, b) => b.ms - a.ms)
}

const nameParts = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

/**
 * ¿Es la misma persona, aunque en un lado diga «Beto» y en el otro «Beto Ruiz»? Compara nombre por nombre sin acentos
 * ni mayúsculas; «Juan Pérez» y «Juan López» son dos personas, «Juan P.» y «Juan Pérez» son una.
 */
export function samePerson(a: string, b: string): boolean {
  const x = nameParts(a), y = nameParts(b)
  if (!x.length || !y.length || x[0] !== y[0]) return false
  return x.slice(1, y.length).every((w, i) => w.startsWith(y[i + 1]) || y[i + 1].startsWith(w))
}

export type PaidTo = { expenseId: string; who: string; cents: number }

/**
 * Lo que ya se pagó de «Nómina» por la semana que empieza en `monday`, venga de la raya, de Horas del equipo o de un
 * gasto escrito a mano («Pago de Beto»). Sirve para no pagarle dos veces la misma semana a nadie.
 */
export async function weekPayroll(business: Pick<Business, 'id' | 'timezone'>, monday: string): Promise<PaidTo[]> {
  const cats = new Set((await db.category.where({ businessId: business.id }).toArray()).filter((c) => c.kind === 'expense' && c.name.trim().toLowerCase() === 'nómina').map((c) => c.id))
  const expenses = await db.txn.where('[businessId+type]').equals([business.id, 'expense']).filter((t) => !t.deletedAt && (!!t.payroll || cats.has(t.categoryId ?? ''))).toArray()
  const week = formatDay(monday), end = addDays(monday, 6)
  return expenses.flatMap((t) => {
    const m = /^(?:raya|pago) (?:de|a) (.+)$/i.exec(t.concept.trim())
    if (!m) return []
    const [who, rest] = m[1].split(' · semana del ')
    // Los pagos de la app dicen de qué semana son; en los escritos a mano cuenta el día en que se anotaron.
    const day = dayKey(t.date, business.timezone)
    if (rest ? !rest.startsWith(`${week} (`) : day < monday || day > end) return []
    return [{ expenseId: t.id, who: who.trim(), cents: t.amountCents }]
  })
}

/** Lo ya pagado a esa persona en la semana, sin contar los gastos de `except` (los que esa pantalla ya descontó). */
export const paidTo = (list: PaidTo[], who: string, except: string[] = []): number =>
  list.filter((p) => !except.includes(p.expenseId) && samePerson(p.who, who)).reduce((s, p) => s + p.cents, 0)

/** Guarda lo que gana por hora una persona (0 la quita). */
export async function savePayRate(businessId: string, who: string, cents: number): Promise<void> {
  if (!Number.isInteger(cents) || cents < 0) throw new Error('Pon cuánto gana por hora')
  const b = await db.business.get(businessId)
  if (!b) throw new Error('Negocio no encontrado')
  const rates = { ...(b.payRates ?? {}) }
  if (cents > 0) rates[who] = cents
  else delete rates[who]
  await db.business.update(businessId, { payRates: rates, updatedAt: new Date().toISOString() })
}

/** Paga la raya de una persona: anota el gasto en «Nómina» y marca la semana como pagada. */
export async function payWeek(businessId: string, row: Pick<PayRow, 'who' | 'hours'>, monday: string, cents: number, method: PaymentMethod = 'cash'): Promise<Transaction> {
  if (!Number.isInteger(cents) || cents <= 0) throw new Error('Pon cuánto le vas a pagar')
  const key = payKey(row.who, monday)
  const createdBy = await actorId(businessId)
  // Todo o nada, y la semana se vuelve a leer aquí dentro: un segundo toque ya la encuentra pagada.
  return db.transaction('rw', [db.business, db.category, db.txn], async () => {
    const b = await db.business.get(businessId)
    if (!b) throw new Error('Negocio no encontrado')
    if ((b.payPaid ?? []).includes(key)) throw new Error('Esa semana ya está pagada')
    const category = await ensureCategory(businessId, 'expense', 'Nómina')
    const expense = await createExpense(businessId, {
      amountCents: cents, categoryId: category.id, paymentMethod: method, createdBy, payroll: { kind: 'week', key },
      concept: `Raya de ${row.who} · semana del ${formatDay(monday)} (${row.hours} h)`.slice(0, 140),
    })
    await db.business.update(businessId, { payPaid: [...(b.payPaid ?? []), key].slice(-300), updatedAt: new Date().toISOString() })
    return expense
  })
}

/** Deshace el pago de una raya: borra su gasto de «Nómina» y la semana vuelve a quedar por pagar. */
export async function undoPayWeek(businessId: string, who: string, monday: string): Promise<void> {
  const key = payKey(who, monday)
  await db.transaction('rw', [db.business, db.txn, db.txnItem, db.product, db.productVariant, db.stockMovement, db.payment, db.quote], async () => {
    const b = await db.business.get(businessId)
    if (!b) throw new Error('Negocio no encontrado')
    // Las rayas pagadas antes de que el gasto guardara su semana se reconocen por el concepto que se les puso.
    const old = `Raya de ${who} · semana del ${formatDay(monday)} (`
    const expense = await db.txn.where('[businessId+type]').equals([businessId, 'expense'])
      .filter((t) => !t.deletedAt && (t.payroll?.kind === 'week' ? t.payroll.key === key : !t.payroll && t.concept.startsWith(old))).first()
    if (expense) await voidLinkedTransaction(expense.id)
    await db.business.update(businessId, { payPaid: (b.payPaid ?? []).filter((k) => k !== key), updatedAt: new Date().toISOString() })
  })
}
