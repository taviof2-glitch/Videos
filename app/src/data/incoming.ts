// Cuánto dinero viene: lo que te deben los clientes y en qué semana debería entrar. Junta los saldos de las obras (se
// cobran el día de la entrega o el día que pongas), los fiados (su fecha límite) y las cotizaciones aceptadas que aún no
// dan anticipo. Solo lee y acomoda; nunca le manda nada al cliente.
import { addDays, dayKey, formatDay, isValidDayKey } from './dates'
import { db } from './db'
import { addPayment } from './debts'
import { formatMoney } from './money'
import { balanceReminder, isDelivered, jobOwes, listJobs, pendingJobs, salesForJobs, updateJob, type JobItem } from './jobs'
import { convertQuote } from './quotes'
import { reminderMessage, softTitle } from './reminder'
import { settleJob } from './settle'
import type { PaymentMethod, Quote } from './types'

export type IncomingKind = 'obra' | 'fiado' | 'aceptada'
export type IncomingItem = {
  id: string; kind: IncomingKind; title: string; contactId?: string; cents: number
  /** Día en que se espera cobrar ('' = sin fecha). */
  date: string
  /** De dónde salió la fecha, para explicarla. */
  why: 'entrega' | 'acordado' | 'limite' | ''
  /** Venta fiada a la que se abona (fiado u obra que ya es venta). */
  saleId?: string
  /** La obra ya se entregó o instaló. */
  delivered?: boolean
}
export type IncomingGroup = { key: string; label: string; from?: string; to?: string; cents: number; items: IncomingItem[] }
export type Incoming = { totalCents: number; groups: IncomingGroup[]; lateCents: number; next4Cents: number; undatedCents: number }

/** Acomoda lo que te deben en: ya pasó la fecha, 4 semanas desde hoy, más adelante y sin fecha. */
export function groupIncoming(items: IncomingItem[], today: string, weeks = 4): Incoming {
  const live = items.filter((i) => i.cents > 0)
  const sum = (l: IncomingItem[]) => l.reduce((t, i) => t + i.cents, 0)
  const byDate = (a: IncomingItem, b: IncomingItem) => a.date.localeCompare(b.date) || b.cents - a.cents
  const groups: IncomingGroup[] = []
  const add = (key: string, label: string, l: IncomingItem[], from?: string, to?: string) => groups.push({ key, label, cents: sum(l), items: l.sort(byDate), ...(from && { from, to }) })
  add('tarde', 'Ya debió entrar', live.filter((i) => i.date && i.date < today))
  for (let w = 0; w < weeks; w++) {
    const from = addDays(today, w * 7), to = addDays(from, 6)
    add(`s${w}`, w === 0 ? 'Esta semana' : w === 1 ? 'La próxima semana' : '', live.filter((i) => i.date && i.date >= from && i.date <= to), from, to)
  }
  const end = addDays(today, weeks * 7 - 1)
  add('despues', 'Más adelante', live.filter((i) => i.date > end))
  add('sinfecha', 'Sin fecha', live.filter((i) => !i.date).sort((a, b) => b.cents - a.cents))
  const g = (k: string) => groups.find((x) => x.key === k)!.cents
  return {
    totalCents: sum(live), groups, lateCents: g('tarde'),
    next4Cents: groups.filter((x) => /^s\d/.test(x.key)).reduce((t, x) => t + x.cents, 0), undatedCents: g('sinfecha'),
  }
}

/** `known`: cotizaciones y obras ya leídas por quien llama (Inicio las lee una sola vez para todo). */
export async function incomingItems(businessId: string, today: string, known?: { quotes: Quote[]; jobs: JobItem[] }): Promise<IncomingItem[]> {
  const [jobs, fiados, pending] = await Promise.all([known?.jobs ?? listJobs(businessId), salesForJobs(businessId, false, today, known?.quotes), pendingJobs(businessId, today, known?.quotes)])
  const out: IncomingItem[] = []
  for (const j of jobs) {
    if (!jobOwes(j)) continue
    const date = j.job.payDate || j.job.deliveryDate || ''
    out.push({ id: j.id, kind: 'obra', title: j.title, contactId: j.contactId, cents: j.balanceCents, date, why: j.job.payDate ? 'acordado' : date ? 'entrega' : '', ...(j.sale?.status === 'credit' && { saleId: j.sale.id }), delivered: isDelivered(j.job) })
  }
  for (const { sale, balanceCents } of fiados) {
    out.push({ id: sale.id, kind: 'fiado', title: sale.concept || 'Venta fiada', contactId: sale.contactId, cents: balanceCents, date: sale.dueDate ?? '', why: sale.dueDate ? 'limite' : '', saleId: sale.id })
  }
  const quotes = pending.filter((p) => p.kind === 'quote')
  const qs = new Map((await db.quote.bulkGet(quotes.map((p) => p.id))).filter((q) => !!q).map((q) => [q!.id, q!]))
  for (const p of quotes) {
    const date = qs.get(p.id)?.payDate ?? ''
    out.push({ id: p.id, kind: 'aceptada', title: p.title, contactId: p.contactId, cents: p.balanceCents, date, why: date ? 'acordado' : '' })
  }
  return out
}

export async function loadIncoming(businessId: string, today: string, known?: { quotes: Quote[]; jobs: JobItem[] }): Promise<Incoming> {
  return groupIncoming(await incomingItems(businessId, today, known), today)
}

/** Pone (o quita, con '') el día en que se espera cobrar. En un fiado es su fecha límite. */
export async function setPayDate(item: Pick<IncomingItem, 'id' | 'kind'>, date: string): Promise<void> {
  const d = date.trim()
  if (d && !isValidDayKey(d)) throw new Error('La fecha no es válida')
  const updatedAt = new Date().toISOString()
  if (item.kind === 'obra') return updateJob(item.id, { payDate: d })
  if (item.kind === 'fiado') {
    const t = await db.txn.get(item.id)
    if (!t || t.deletedAt) throw new Error('No se encontró la venta')
    const { dueDate: _d, ...rest } = t
    return void (await db.txn.put({ ...rest, ...(d && { dueDate: d }), updatedAt }))
  }
  const q = await db.quote.get(item.id)
  if (!q || q.deletedAt) throw new Error('No se encontró la cotización')
  const { payDate: _p, ...rest } = q
  await db.quote.put({ ...rest, ...(d && { payDate: d }), updatedAt })
}

/**
 * «Ya me pagó»: anota lo que pagó el cliente donde corresponde. Fiado u obra que ya es venta: abono a esa venta.
 * Obra o cotización aceptada que aún no es venta: se vuelve venta (pagada si cubre todo, fiada con este anticipo si no).
 * Una obra que queda en cero se liquida.
 */
export async function recordIncomingPayment(businessId: string, item: Pick<IncomingItem, 'id' | 'kind' | 'contactId' | 'cents' | 'saleId'>, cents: number, method: PaymentMethod = 'cash'): Promise<{ settled: boolean }> {
  if (!Number.isInteger(cents) || cents <= 0) throw new Error('Pon cuánto te pagó')
  if (cents > item.cents) throw new Error('Es más de lo que te debe')
  const all = cents === item.cents
  if (item.kind === 'obra' && all) { await settleJob(businessId, item.id, method); return { settled: true } }
  if (item.saleId) {
    if (!item.contactId) throw new Error('La venta no tiene cliente')
    await addPayment(item.contactId, cents, { method, transactionId: item.saleId })
    return { settled: false }
  }
  const q = await db.quote.get(item.id)
  if (!q || q.deletedAt) throw new Error('No se encontró la cotización')
  const advance = Math.min(q.totalCents, cents)
  if (advance >= q.totalCents) await convertQuote(item.id, { method })
  else await convertQuote(item.id, { method, credit: true, advanceCents: advance })
  return { settled: false }
}

/** Mensaje amable para cobrar (se manda solo si el dueño toca el botón). */
export function collectMessage(item: Pick<IncomingItem, 'kind' | 'title' | 'cents' | 'date' | 'why' | 'delivered'>, o: { customer: string; businessName: string; currency: string; today: string }): string {
  const first = o.customer.trim().split(/\s+/)[0]
  const money = formatMoney(item.cents, o.currency)
  if (item.kind === 'fiado') return reminderMessage({ name: o.customer, businessName: o.businessName, balanceCents: item.cents, currency: o.currency, dueDate: item.date || undefined, overdue: !!item.date && item.date < o.today })
  if (item.kind === 'obra' && item.delivered) return balanceReminder({ customer: o.customer, businessName: o.businessName, title: item.title, balanceCents: item.cents, currency: o.currency })
  const hello = `Hola${first ? ` ${first}` : ''}, te saluda ${o.businessName}.`
  if (item.kind === 'obra') {
    const going = `${hello} Vamos avanzando con tu ${softTitle(item.title)}`
    // La fecha puede ser la entrega o el día de pago que se acordó: no son lo mismo y el mensaje no debe confundirlos.
    if (item.date && item.why === 'entrega') return `${going}; la entrega está para el ${formatDay(item.date)}. Te recuerdo que ese día queda un saldo de ${money}. Cualquier duda, aquí estoy.`
    if (item.date) return `${going}. Quedamos en que el ${formatDay(item.date)} se cubre el saldo de ${money}. Cualquier duda, aquí estoy.`
    return `${going}. Te recuerdo que queda un saldo de ${money}. ¿Cuándo te queda bien cubrirlo?`
  }
  return `${hello} Gracias por aceptar la cotización de tu ${softTitle(item.title)}. Para apartar tu lugar en el taller y comprar el material, ¿cuándo te queda bien dar el anticipo? Por pagar quedan ${money}.`
}

/**
 * Cotizaciones aceptadas hace `days` días o más que siguen sin venta, o sea, sin anticipo recibido. Solo para avisarte a ti.
 * `advanceCents` es el anticipo que se pide, no lo recibido. `unpaid`: las que ya son venta por cobrar sin ningún abono
 * (pasaron a obra sin anticipo, ver `editableSales`).
 */
export function awaitingAdvance(quotes: Quote[], today: string, timeZone: string, days = 3, unpaid: Set<string> = new Set()): Quote[] {
  const limit = addDays(today, -days)
  return quotes.filter((q) => !q.deletedAt && ((q.status === 'accepted' && !q.transactionId) || (unpaid.has(q.id) && !!q.job && q.totalCents > 0)) && !q.job?.paid && dayKey(q.acceptedAt ?? q.updatedAt ?? q.createdAt, timeZone) <= limit)
}
