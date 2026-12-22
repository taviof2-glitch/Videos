// Horas del equipo: quién trabaja en el taller, a qué hora entra y sale cada día, y cuánto le toca por hora.
// Cada persona y cada turno es su propia fila (tabla `doc`), así dos teléfonos no se pisan.
import { ensureCategory } from './categories'
import { addDays, formatDay } from './dates'
import { db } from './db'
import { listDocs, removeDoc, saveDoc } from './docs'
import { actorId } from './team'
import { createExpense, voidLinkedTransaction } from './transactions'
import type { PaymentMethod, Transaction } from './types'

/** Lo que se paga la hora si no se pone otra cosa: $50. */
export const DEFAULT_RATE_CENTS = 5000

export interface Worker { id: string; name: string; rateCents: number; phone?: string; active: boolean }
/** Un turno: día (AAAA-MM-DD), hora de entrada y de salida ('HH:MM'); sin salida = sigue trabajando. */
export interface Shift { id: string; workerId: string; day: string; in: string; out?: string; breakMin?: number; note?: string; paidAt?: string; /** El gasto de «Nómina» que lo pagó (para poder deshacer el pago). */ payExpenseId?: string }

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))

/** Minutos trabajados en un turno (sin la comida). Si la salida es menor que la entrada, salió pasada la medianoche. */
export function shiftMinutes(s: Pick<Shift, 'in' | 'out' | 'breakMin'>): number {
  if (!s.out) return 0
  let m = mins(s.out) - mins(s.in)
  if (m < 0) m += 1440
  return Math.max(0, m - (s.breakMin ?? 0))
}

export const hoursOf = (minutes: number) => Math.round(minutes / 0.6) / 100
export const payOf = (minutes: number, rateCents: number) => Math.round((minutes * rateCents) / 60)
/** «8 h 30 min». */
export const hoursLabel = (minutes: number) => (minutes > 0 && minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`)
/** '14:05' → '2:05 pm'. */
export function timeLabel(t: string): string {
  const h = Number(t.slice(0, 2))
  return `${h % 12 || 12}:${t.slice(3)} ${h < 12 ? 'am' : 'pm'}`
}

/** La hora de ahorita en la zona del negocio, 'HH:MM'. */
export function nowTime(timeZone: string, at: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(at)
  const get = (k: string) => parts.find((p) => p.type === k)?.value ?? '00'
  return `${get('hour') === '24' ? '00' : get('hour')}:${get('minute')}`
}

export const listWorkers = async (businessId: string) => (await listDocs<Worker>(businessId, 'worker')).sort((a, b) => a.name.localeCompare(b.name, 'es'))
export const listShifts = (businessId: string) => listDocs<Shift>(businessId, 'shift')

export type WorkerInput = { id?: string; name: string; rateCents?: number; phone?: string; active?: boolean }

/** Agrega o edita a una persona. Sin tarifa, gana $50 la hora. */
export async function saveWorker(businessId: string, input: WorkerInput): Promise<Worker> {
  const name = input.name.trim().replace(/\s+/g, ' ')
  if (!name) throw new Error('Pon el nombre')
  const rateCents = input.rateCents ?? DEFAULT_RATE_CENTS
  if (!Number.isInteger(rateCents) || rateCents < 0) throw new Error('Pon cuánto gana por hora')
  const all = await listWorkers(businessId)
  if (all.some((w) => w.id !== input.id && w.name.toLowerCase() === name.toLowerCase())) throw new Error('Ya hay alguien con ese nombre')
  const phone = input.phone?.replace(/[^\d+]/g, '')
  const w: Worker = { id: input.id ?? crypto.randomUUID(), name: name.slice(0, 60), rateCents, active: input.active ?? true, ...(phone && { phone }) }
  await saveDoc(businessId, 'worker', w)
  return w
}

/** Quita a la persona de la lista. Sus turnos ya pagados quedan como gasto; los demás se borran con ella. */
export async function removeWorker(businessId: string, id: string): Promise<void> {
  for (const s of await listShifts(businessId)) if (s.workerId === id) await removeDoc(s.id)
  await removeDoc(id)
}

function check(s: Pick<Shift, 'day' | 'in' | 'out' | 'breakMin'>): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.day)) throw new Error('Pon el día')
  if (!TIME.test(s.in)) throw new Error('Pon la hora de entrada')
  if (s.out !== undefined && !TIME.test(s.out)) throw new Error('La hora de salida no es válida')
  if (s.out !== undefined && s.out === s.in) throw new Error('La salida no puede ser a la misma hora que la entrada')
  if (s.breakMin !== undefined && (!Number.isInteger(s.breakMin) || s.breakMin < 0 || s.breakMin > 600)) throw new Error('Los minutos de comida no son válidos')
  if (s.out !== undefined && s.breakMin && shiftMinutes({ ...s, breakMin: 0 }) <= s.breakMin) throw new Error('La comida dura más que el turno')
}

/** Marca la entrada. No deja dos turnos abiertos de la misma persona. */
export async function clockIn(businessId: string, workerId: string, day: string, time: string): Promise<Shift> {
  if ((await listShifts(businessId)).some((s) => s.workerId === workerId && !s.out)) throw new Error('Ya tiene una entrada sin salida')
  const s: Shift = { id: crypto.randomUUID(), workerId, day, in: time }
  check(s)
  await saveDoc(businessId, 'shift', s)
  return s
}

/** Un turno de más de esto casi seguro trae mal la hora de salida (se pide confirmar). */
export const LONG_SHIFT_MIN = 14 * 60

/**
 * Marca la salida del turno abierto con la hora de ahorita. `today` es el día de hoy en el negocio: si la entrada es
 * de otro día, la salida se olvidó y no se sella (saldrían casi 24 horas pagadas); se pide la hora a mano.
 */
export async function clockOut(businessId: string, shiftId: string, time: string, today: string): Promise<Shift> {
  const s = (await listShifts(businessId)).find((x) => x.id === shiftId)
  if (!s) throw new Error('No se encontró la entrada')
  if (s.out) throw new Error('Ese turno ya tiene salida')
  if (s.day !== today) throw new Error('Ese turno se quedó abierto desde otro día. Pon a qué hora salió.')
  // Si marcó entrada y salida en el mismo minuto, se guarda un minuto después para no perder el turno.
  const out = time === s.in ? `${s.in.slice(0, 3)}${String((Number(s.in.slice(3)) + 1) % 60).padStart(2, '0')}` : time
  const next = { ...s, out }
  check(next)
  await saveDoc(businessId, 'shift', next)
  return next
}

/** Agrega horas a mano o corrige un turno. Uno ya pagado no se puede cambiar. */
export async function saveShift(businessId: string, input: Omit<Shift, 'id' | 'paidAt'> & { id?: string }): Promise<Shift> {
  const old = input.id ? (await listShifts(businessId)).find((x) => x.id === input.id) : undefined
  if (old?.paidAt) throw new Error('Ese turno ya está pagado')
  const s: Shift = { id: input.id ?? crypto.randomUUID(), workerId: input.workerId, day: input.day, in: input.in, ...(input.out && { out: input.out }), ...(input.breakMin ? { breakMin: input.breakMin } : {}), ...(input.note?.trim() && { note: input.note.trim().slice(0, 120) }) }
  check(s)
  await saveDoc(businessId, 'shift', s)
  return s
}

export async function removeShift(businessId: string, id: string): Promise<void> {
  if ((await listShifts(businessId)).find((x) => x.id === id)?.paidAt) throw new Error('Ese turno ya está pagado')
  await removeDoc(id)
}

export type WeekRow = { worker: Worker; shifts: Shift[]; minutes: number; hours: number; payCents: number; dueMinutes: number; dueCents: number; open?: Shift }

/** Lo de cada persona en la semana que empieza el lunes `monday`: turnos, horas, lo que le toca y lo que falta pagarle. */
export function weekRows(workers: Worker[], shifts: Shift[], monday: string): WeekRow[] {
  const end = addDays(monday, 6)
  return workers.map((worker) => {
    const mine = shifts.filter((s) => s.workerId === worker.id && s.day >= monday && s.day <= end).sort((a, b) => a.day.localeCompare(b.day) || a.in.localeCompare(b.in))
    const minutes = mine.reduce((t, s) => t + shiftMinutes(s), 0)
    const dueMinutes = mine.filter((s) => !s.paidAt).reduce((t, s) => t + shiftMinutes(s), 0)
    return { worker, shifts: mine, minutes, hours: hoursOf(minutes), payCents: payOf(minutes, worker.rateCents), dueMinutes, dueCents: payOf(dueMinutes, worker.rateCents), open: mine.find((s) => !s.out) }
  }).filter((r) => r.worker.active || r.shifts.length > 0)
}

/** Paga lo que se le debe de la semana: anota el gasto en «Nómina» y marca esos turnos como pagados. */
export async function payWorkerWeek(businessId: string, row: Pick<WeekRow, 'worker' | 'shifts' | 'dueMinutes'>, monday: string, cents: number, method: PaymentMethod = 'cash'): Promise<Transaction> {
  if (!Number.isInteger(cents) || cents <= 0) throw new Error('No hay nada que pagar')
  const ids = new Set(row.shifts.filter((s) => !s.paidAt && s.out).map((s) => s.id))
  const createdBy = await actorId(businessId)
  // Todo o nada, y los turnos se vuelven a leer aquí dentro: un segundo toque ya los encuentra pagados.
  return db.transaction('rw', [db.doc, db.category, db.txn], async () => {
    const due = (await listShifts(businessId)).filter((s) => ids.has(s.id) && !s.paidAt && s.out)
    if (!due.length) throw new Error('No hay turnos por pagar')
    const category = await ensureCategory(businessId, 'expense', 'Nómina')
    const expense = await createExpense(businessId, {
      amountCents: cents, categoryId: category.id, paymentMethod: method, createdBy, payroll: { kind: 'shifts' },
      concept: `Pago de ${row.worker.name} · semana del ${formatDay(monday)} (${hoursOf(row.dueMinutes)} h)`.slice(0, 140),
    })
    const paidAt = new Date().toISOString()
    for (const s of due) await saveDoc(businessId, 'shift', { ...s, paidAt, payExpenseId: expense.id })
    return expense
  })
}

/** Los pagos de la semana que se pueden deshacer: un gasto de «Nómina» por cada vez que se le pagó. */
export function weekPayments(shifts: Shift[]): string[] {
  return [...new Set(shifts.map((s) => s.payExpenseId).filter((x): x is string => !!x))]
}

/** Deshace un pago: borra su gasto de «Nómina» y esos turnos vuelven a quedar por pagar (y se pueden corregir). */
export async function undoWorkerPay(businessId: string, expenseId: string): Promise<void> {
  await db.transaction('rw', [db.doc, db.txn, db.txnItem, db.product, db.productVariant, db.stockMovement, db.payment, db.quote], async () => {
    const paid = (await listShifts(businessId)).filter((s) => s.payExpenseId === expenseId)
    if (!paid.length) throw new Error('Ese pago ya no existe')
    const expense = await db.txn.get(expenseId)
    if (expense && !expense.deletedAt) await voidLinkedTransaction(expenseId)
    for (const s of paid) await saveDoc(businessId, 'shift', { ...s, paidAt: undefined, payExpenseId: undefined })
  })
}

/** Resumen de la semana para mandárselo a la persona. */
export function weekText(row: WeekRow, monday: string, money: (c: number) => string, weekday: (day: string) => string): string {
  const lines = row.shifts.filter((s) => s.out).map((s) => `• ${weekday(s.day)}: ${timeLabel(s.in)} a ${timeLabel(s.out!)} = ${hoursLabel(shiftMinutes(s))}`)
  return [`Hola ${row.worker.name.split(' ')[0]}, tus horas de la semana del ${formatDay(monday)}:`, ...lines, `Total: ${hoursLabel(row.minutes)} × ${money(row.worker.rateCents)} = ${money(row.payCents)}`].join('\n')
}
