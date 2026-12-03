// Cuánto dinero viene: lo que te deben los clientes y en qué semana debería entrar. Junta los saldos de las obras (se
// cobran el día de la entrega o el día que pongas), los fiados (su fecha límite) y las cotizaciones aceptadas que aún no
// dan anticipo. Solo lee y acomoda; nunca le manda nada al cliente.
import { addDays, isValidDayKey } from './dates'
import { db } from './db'
import { listJobs, pendingJobs, salesForJobs, updateJob } from './jobs'

export type IncomingKind = 'obra' | 'fiado' | 'aceptada'
export type IncomingItem = {
  id: string; kind: IncomingKind; title: string; contactId?: string; cents: number
  /** Día en que se espera cobrar ('' = sin fecha). */
  date: string
  /** De dónde salió la fecha, para explicarla. */
  why: 'entrega' | 'acordado' | 'limite' | ''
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

export async function incomingItems(businessId: string, today: string): Promise<IncomingItem[]> {
  const [jobs, fiados, pending] = await Promise.all([listJobs(businessId), salesForJobs(businessId, false, today), pendingJobs(businessId, today)])
  const out: IncomingItem[] = []
  for (const j of jobs) {
    if (j.job.paid || j.job.stage === 'liquidado' || j.balanceCents <= 0) continue
    const date = j.job.payDate || j.job.deliveryDate || ''
    out.push({ id: j.id, kind: 'obra', title: j.title, contactId: j.contactId, cents: j.balanceCents, date, why: j.job.payDate ? 'acordado' : date ? 'entrega' : '' })
  }
  for (const { sale, balanceCents } of fiados) {
    out.push({ id: sale.id, kind: 'fiado', title: sale.concept || 'Venta fiada', contactId: sale.contactId, cents: balanceCents, date: sale.dueDate ?? '', why: sale.dueDate ? 'limite' : '' })
  }
  const quotes = pending.filter((p) => p.kind === 'quote')
  const qs = new Map((await db.quote.bulkGet(quotes.map((p) => p.id))).filter((q) => !!q).map((q) => [q!.id, q!]))
  for (const p of quotes) {
    const date = qs.get(p.id)?.payDate ?? ''
    out.push({ id: p.id, kind: 'aceptada', title: p.title, contactId: p.contactId, cents: p.balanceCents, date, why: date ? 'acordado' : '' })
  }
  return out
}

export async function loadIncoming(businessId: string, today: string): Promise<Incoming> {
  return groupIncoming(await incomingItems(businessId, today), today)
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
