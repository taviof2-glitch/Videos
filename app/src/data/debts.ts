import { db } from './db'
import { actorId } from './team'
import type { Contact, Payment, PaymentMethod, Transaction } from './types'

/** Por cobrar = clientes que deben (ventas fiadas). Por pagar = proveedores a quienes se debe (gastos a crédito). */
export type DebtKind = 'receivable' | 'payable'

export const debtTxnType = (kind: DebtKind): Transaction['type'] => (kind === 'receivable' ? 'sale' : 'expense')

export type DebtItem = {
  txn: Transaction
  payments: Payment[]
  paidCents: number
  remainingCents: number
}

export const isOverdue = (item: Pick<DebtItem, 'remainingCents' | 'txn'>, today: string) =>
  item.remainingCents > 0 && !!item.txn.dueDate && item.txn.dueDate < today

function toItems(txns: Transaction[], payments: Payment[]): DebtItem[] {
  const byTxn = new Map<string, Payment[]>()
  for (const p of payments) if (!p.deletedAt) byTxn.set(p.transactionId, [...(byTxn.get(p.transactionId) ?? []), p])
  return txns.map((txn) => {
    const mine = byTxn.get(txn.id) ?? []
    const paidCents = mine.reduce((sum, p) => sum + p.amountCents, 0)
    return { txn, payments: mine, paidCents, remainingCents: txn.amountCents - paidCents }
  })
}

/** Ventas o gastos a crédito de un contacto (vivos), de la más antigua a la más reciente. */
export async function contactDebts(contactId: string): Promise<DebtItem[]> {
  const txns = await db.txn.where('contactId').equals(contactId).filter((t) => !t.deletedAt && t.status === 'credit').toArray()
  const payments = await db.payment.where('contactId').equals(contactId).toArray()
  return toItems(txns, payments).sort((a, b) => a.txn.date.localeCompare(b.txn.date) || a.txn.createdAt.localeCompare(b.txn.createdAt))
}

/** Lo que falta. Lo pagado de más en una venta no se resta de lo que se debe en otra: se aclara en esa venta. */
export const sumRemaining = (items: DebtItem[]) => items.reduce((sum, i) => sum + Math.max(0, i.remainingCents), 0)

/** Saldo pendiente de un contacto (lo que debe o se le debe). */
export async function contactBalance(contactId: string): Promise<number> {
  return sumRemaining(await contactDebts(contactId))
}

export type DebtorSummary = {
  contact: Contact
  balanceCents: number
  overdueCents: number
  /** Fecha límite más próxima entre sus deudas abiertas. */
  nextDue?: string
  openCount: number
}

export type DebtSummary = { totalCents: number; overdueCents: number; debtors: DebtorSummary[] }

/** Quién debe (o a quién se le debe) y cuánto. `today` es una clave de día en la zona del negocio. Vencidos primero, luego mayor saldo. */
export async function debtSummary(businessId: string, kind: DebtKind, today: string): Promise<DebtSummary> {
  const type = debtTxnType(kind)
  const txns = await db.txn
    .where('[businessId+type]')
    .equals([businessId, type])
    .filter((t) => !t.deletedAt && t.status === 'credit' && !!t.contactId)
    .toArray()
  const payments = txns.length ? await db.payment.where('transactionId').anyOf(txns.map((t) => t.id)).toArray() : []
  const open = toItems(txns, payments).filter((i) => i.remainingCents > 0)
  const byContact = new Map<string, DebtItem[]>()
  for (const i of open) byContact.set(i.txn.contactId!, [...(byContact.get(i.txn.contactId!) ?? []), i])
  const ids = [...byContact.keys()]
  const contacts = await db.contact.bulkGet(ids)
  const debtors: DebtorSummary[] = []
  contacts.forEach((contact, idx) => {
    if (!contact) return
    const items = byContact.get(ids[idx])!
    const dues = items.map((i) => i.txn.dueDate).filter((d): d is string => !!d).sort()
    debtors.push({
      contact,
      balanceCents: sumRemaining(items),
      overdueCents: sumRemaining(items.filter((i) => isOverdue(i, today))),
      nextDue: dues[0],
      openCount: items.length,
    })
  })
  debtors.sort((a, b) => Number(b.overdueCents > 0) - Number(a.overdueCents > 0) || b.balanceCents - a.balanceCents || a.contact.name.localeCompare(b.contact.name, 'es'))
  return {
    totalCents: debtors.reduce((sum, d) => sum + d.balanceCents, 0),
    overdueCents: debtors.reduce((sum, d) => sum + d.overdueCents, 0),
    debtors,
  }
}

/** Un abono no puede tener fecha futura; 5 minutos de margen por si el reloj del teléfono va adelantado. */
function checkNotFuture(iso: string) {
  if (Date.parse(iso) > Date.now() + 5 * 60_000) throw new Error('La fecha no puede ser futura')
}

/** El anticipo de una venta lleva la fecha de la venta, pero nunca una que aún no llega (venta de hoy con una hora más tarde). */
export const advanceDate = (saleDate: string, now = new Date().toISOString()) => (saleDate > now ? now : saleDate)

export type PaymentInput = {
  /** Interno: quién lo registró cuando lo llama otra operación que ya lo averiguó. */
  createdBy?: string
  method?: PaymentMethod
  date?: string
  /** Aplicar el abono solo a esta deuda (p. ej. el anticipo de una venta) en vez de repartirlo entre las más antiguas. */
  transactionId?: string
}

/**
 * Registra un abono (cliente) o pago (proveedor). Se reparte entre las deudas abiertas del
 * contacto, de la más antigua a la más reciente. No puede superar el saldo pendiente.
 * Con `transactionId` se aplica solo a esa deuda. Devuelve el `batchId` que agrupa las filas creadas.
 */
export async function addPayment(contactId: string, amountCents: number, input: PaymentInput = {}): Promise<string> {
  const by = 'createdBy' in input ? input.createdBy : await actorId((await db.contact.get(contactId))?.businessId ?? '')
  return db.transaction('rw', [db.txn, db.payment, db.contact], async () => {
    const contact = await db.contact.get(contactId)
    if (!contact) throw new Error('El contacto no existe')
    if (contact.deletedAt) throw new Error(`Este ${contact.type === 'customer' ? 'cliente' : 'proveedor'} se borró. Recupéralo en Más → Papelera para anotar su pago`)
    if (!Number.isInteger(amountCents) || amountCents <= 0) throw new Error('El abono debe ser mayor que cero')
    if (input.date !== undefined && Number.isNaN(Date.parse(input.date))) throw new Error('La fecha no es válida')
    const date = input.date === undefined ? new Date().toISOString() : new Date(input.date).toISOString()
    checkNotFuture(date)
    const kind: DebtKind = contact.type === 'customer' ? 'receivable' : 'payable'
    const open = (await contactDebts(contactId)).filter(
      (i) => i.txn.type === debtTxnType(kind) && i.remainingCents > 0 && (!input.transactionId || i.txn.id === input.transactionId),
    )
    if (open.length === 0) throw new Error('No tiene deudas pendientes')
    if (amountCents > sumRemaining(open)) throw new Error('El abono no puede superar el saldo pendiente')

    const batchId = crypto.randomUUID()
    const now = new Date().toISOString()
    let left = amountCents
    const rows: Payment[] = []
    for (const item of open) {
      if (left === 0) break
      const part = Math.min(left, item.remainingCents)
      left -= part
      rows.push({
        id: crypto.randomUUID(), businessId: contact.businessId, transactionId: item.txn.id, contactId, batchId,
        direction: kind === 'receivable' ? 'in' : 'out', amountCents: part, method: input.method ?? 'cash', date,
        ...(by && { createdBy: by }), createdAt: now, updatedAt: now,
      })
    }
    await db.payment.bulkAdd(rows)
    return batchId
  })
}

/** Anula un abono completo (todas las filas de su `batchId`); el saldo de las deudas vuelve a subir. */
export async function voidPayment(batchId: string): Promise<void> {
  const now = new Date().toISOString()
  const n = await db.payment.where('batchId').equals(batchId).filter((p) => !p.deletedAt).modify({ deletedAt: now, updatedAt: now })
  if (n === 0) throw new Error('El abono no existe')
}

/** Cuánto hay de más en los abonos de una venta o gasto. Si ya está pagado completo cuenta por sí solo: cualquier abono es de más. */
export const overpaidBy = (t: Pick<Transaction, 'status' | 'amountCents'>, paidCents: number) => Math.max(0, paidCents - (t.status === 'paid' ? 0 : t.amountCents))

/** Lo mismo, con los abonos vivos que tiene hoy. */
export async function overpaidCents(t: Transaction): Promise<number> {
  const rows = await db.payment.where({ transactionId: t.id }).filter((p) => !p.deletedAt).toArray()
  return overpaidBy(t, rows.reduce((sum, p) => sum + p.amountCents, 0))
}

/** Abonos vivos de un contacto, también los de una venta ya pagada (repetidos): por aquí se ven y se anulan. */
export async function contactPayments(contactId: string): Promise<Payment[]> {
  return db.payment.where('contactId').equals(contactId).filter((p) => !p.deletedAt).toArray()
}

/** De estos abonos, los que son de una venta o gasto que ya se borró. */
export async function ofDeleted(rows: Payment[]): Promise<{ payment: Payment; type: Transaction['type'] }[]> {
  const gone = new Map((await db.txn.bulkGet([...new Set(rows.map((p) => p.transactionId))])).flatMap((t) => (t?.deletedAt ? [[t.id, t.type] as const] : [])))
  return rows.flatMap((payment) => { const type = gone.get(payment.transactionId); return type ? [{ payment, type }] : [] })
}

export type OrphanPayments = { contactId: string; name: string; type: Transaction['type']; cents: number; /** El contacto también se borró. */ gone?: boolean }

/**
 * Abonos vivos de una venta (o gasto) que ya se borró: un teléfono la borró mientras el otro le anotaba el abono. Siguen
 * contando como dinero y nadie los ve en la venta; no se anulan solos porque quizá sí entraron. Uno por contacto y tipo.
 */
export async function orphanPayments(businessId: string): Promise<OrphanPayments[]> {
  const out = new Map<string, OrphanPayments>()
  for (const { payment: p, type } of await ofDeleted(await listPayments(businessId))) {
    const k = `${p.contactId}|${type}`
    const o = out.get(k)
    if (o) o.cents += p.amountCents
    else {
      const c = await db.contact.get(p.contactId)
      out.set(k, { contactId: p.contactId, name: c?.name ?? '', type, cents: p.amountCents, ...(c?.deletedAt && { gone: true }) })
    }
  }
  return [...out.values()]
}

/** Quita los abonos de una venta que ya está pagada completa: es el mismo dinero anotado dos veces. No toca abonos de otras ventas. */
export async function dropRepeatedPayments(saleId: string): Promise<void> {
  await db.transaction('rw', db.txn, db.payment, async () => {
    if ((await db.txn.get(saleId))?.status !== 'paid') throw new Error('Esta venta sigue por cobrar: su abono sí cuenta')
    const now = new Date().toISOString()
    await db.payment.where({ transactionId: saleId }).filter((p) => !p.deletedAt).modify({ deletedAt: now, updatedAt: now })
  })
}

/**
 * Cambia la fecha y la forma de pago de un abono. Los abonos son un libro que solo crece (así se sincronizan sin
 * pisarse), así que se anula el original y se anota uno igual con la fecha nueva: el saldo queda idéntico.
 */
export async function editPayment(batchId: string, changes: { date?: string; method?: PaymentMethod }): Promise<string> {
  return db.transaction('rw', db.payment, async () => {
    const rows = await db.payment.where('batchId').equals(batchId).filter((p) => !p.deletedAt).toArray()
    if (!rows.length) throw new Error('El abono no existe')
    const now = new Date().toISOString()
    if (changes.date && Number.isNaN(Date.parse(changes.date))) throw new Error('La fecha no es válida')
    const date = changes.date ? new Date(changes.date).toISOString() : rows[0].date
    if (changes.date) checkNotFuture(date)
    const newBatch = crypto.randomUUID()
    await db.payment.where('batchId').equals(batchId).filter((p) => !p.deletedAt).modify({ deletedAt: now, updatedAt: now })
    await db.payment.bulkAdd(rows.map((p) => ({ ...p, id: crypto.randomUUID(), batchId: newBatch, date, method: changes.method ?? p.method, createdAt: now, updatedAt: now })))
    return newBatch
  })
}

/** Lo que de un abono le toca a una deuda. */
export type PaymentPart = { transactionId: string; amountCents: number }

/**
 * Cómo queda repartido un abono si fue de otra cantidad. Lo suyo no se mueve de deuda: si baja, se quita de la última que
 * cubría; si sube, primero llena las que ya cubría y solo lo que sobra va a las demás, de la más antigua a la más reciente.
 */
export async function splitPayment(batchId: string, cents: number): Promise<{ before: PaymentPart[]; after: PaymentPart[] }> {
  const rows = await db.payment.where('batchId').equals(batchId).filter((p) => !p.deletedAt).toArray()
  if (!rows.length) throw new Error('El abono no existe')
  if (!Number.isInteger(cents) || cents <= 0) throw new Error('El abono debe ser mayor que cero')
  const had = new Map<string, number>()
  for (const p of rows) had.set(p.transactionId, (had.get(p.transactionId) ?? 0) + p.amountCents)
  const type = debtTxnType(rows[0].direction === 'in' ? 'receivable' : 'payable')
  // Lo que cabe en cada deuda sin contar este abono.
  const debts = (await contactDebts(rows[0].contactId)).filter((d) => d.txn.type === type).map((d) => ({ id: d.txn.id, room: d.remainingCents + (had.get(d.txn.id) ?? 0) })).filter((d) => d.room > 0)
  const own = debts.filter((d) => had.has(d.id)), got = new Map<string, number>()
  let left = cents
  const give = (d: { id: string; room: number }, max: number) => { const part = Math.min(left, max, d.room - (got.get(d.id) ?? 0)); if (part > 0) { got.set(d.id, (got.get(d.id) ?? 0) + part); left -= part } }
  for (const d of own) give(d, had.get(d.id)!)
  for (const d of [...own, ...debts]) give(d, left)
  if (left > 0) throw new Error('El abono no puede superar el saldo pendiente')
  return { before: [...had].map(([transactionId, amountCents]) => ({ transactionId, amountCents })), after: debts.filter((d) => got.has(d.id)).map((d) => ({ transactionId: d.id, amountCents: got.get(d.id)! })) }
}

/**
 * Corrige un abono, también de cuánto fue: se anula y se anota otro, repartido como dice `splitPayment` o justo como diga
 * `reparto` (para deshacer). No puede pasar del saldo. Todo o nada. Regresa el `batchId` nuevo.
 */
export async function replacePayment(batchId: string, changes: { amountCents?: number; date?: string; method?: PaymentMethod; reparto?: PaymentPart[] }): Promise<string> {
  return db.transaction('rw', [db.txn, db.payment, db.contact], async () => {
    const rows = await db.payment.where('batchId').equals(batchId).filter((p) => !p.deletedAt).toArray()
    if (!rows.length) throw new Error('El abono no existe')
    const { contactId, direction } = rows[0], total = rows.reduce((s, p) => s + p.amountCents, 0)
    const sign = (l: PaymentPart[]) => l.map((p) => `${p.transactionId}|${p.amountCents}`).sort().join()
    if (changes.reparto ? sign(changes.reparto) === sign(rows) : changes.amountCents === undefined || changes.amountCents === total) return editPayment(batchId, { date: changes.date, method: changes.method })
    if ((await db.contact.get(contactId))?.deletedAt) throw new Error('Esa persona se borró: recupérala en Más → Papelera para corregir su abono')
    if (changes.date && Number.isNaN(Date.parse(changes.date))) throw new Error('La fecha no es válida')
    const date = changes.date ? new Date(changes.date).toISOString() : rows[0].date
    if (changes.date) checkNotFuture(date)
    const parts = changes.reparto ?? (await splitPayment(batchId, changes.amountCents!)).after
    await voidPayment(batchId)
    const open = new Map((await contactDebts(contactId)).map((d) => [d.txn.id, d.remainingCents]))
    if (!parts.length || parts.some((p) => p.amountCents <= 0 || p.amountCents > (open.get(p.transactionId) ?? 0))) throw new Error('El abono ya no cabe en lo que pagaba')
    const id = crypto.randomUUID(), now = new Date().toISOString(), { createdBy } = rows[0]
    await db.payment.bulkAdd(parts.map((p): Payment => ({
      id: crypto.randomUUID(), businessId: rows[0].businessId, transactionId: p.transactionId, contactId, batchId: id, direction, amountCents: p.amountCents,
      method: changes.method ?? rows[0].method, date, ...(createdBy && { createdBy }), createdAt: now, updatedAt: now,
    })))
    return id
  })
}

/** Abonos vivos con fecha dentro del rango (ISO inclusivos). Una fila por deuda cubierta. */
export async function listPayments(businessId: string, range: { from?: string; to?: string } = {}): Promise<Payment[]> {
  return db.payment
    .where('[businessId+date]')
    .between([businessId, range.from ?? ''], [businessId, range.to ?? '￿'], true, true)
    .filter((p) => !p.deletedAt)
    .toArray()
}

export type PaymentBatch = Pick<Payment, 'batchId' | 'contactId' | 'direction' | 'method' | 'date' | 'createdAt'> & { amountCents: number }

/** Un renglón por abono, el más reciente primero. Si dos tienen la misma fecha (el formulario va al minuto), primero el que se anotó al último. */
export function groupPayments(rows: Payment[]): PaymentBatch[] {
  const map = new Map<string, PaymentBatch>()
  for (const p of rows) {
    const b = map.get(p.batchId)
    if (b) b.amountCents += p.amountCents
    else map.set(p.batchId, { batchId: p.batchId, contactId: p.contactId, direction: p.direction, method: p.method, date: p.date, createdAt: p.createdAt, amountCents: p.amountCents })
  }
  return [...map.values()].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
}
