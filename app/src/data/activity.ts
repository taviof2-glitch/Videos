// Últimos cambios: qué se anotó, cambió o borró, cuándo y (si hay empleados con PIN) quién lo registró.
import { formatDayLong } from './dates'
import { db } from './db'
import { formatMoney } from './money'

export type Change = { id: string; what: string; action: 'nuevo' | 'cambio' | 'borrado'; at: string; by: string }

type Stamp = { id: string; createdAt: string; updatedAt: string; deletedAt?: string; createdBy?: string }

const actionOf = (r: Stamp): Change['action'] => (r.deletedAt ? 'borrado' : r.updatedAt > r.createdAt ? 'cambio' : 'nuevo')

/** Lo último que se movió en el negocio, lo más reciente primero. */
export async function recentChanges(businessId: string, currency: string, days = 14, limit = 60, now = Date.now()): Promise<Change[]> {
  const since = new Date(now - days * 86_400_000).toISOString()
  const [txns, quotes, contacts, appts, staff] = await Promise.all([
    db.txn.where('[businessId+date]').between([businessId, ''], [businessId, '￿']).toArray(),
    db.quote.where('[businessId+number]').between([businessId, 0], [businessId, Number.MAX_SAFE_INTEGER]).toArray(),
    db.contact.where('[businessId+type]').between([businessId, ''], [businessId, '￿']).toArray(),
    db.appointment.where({ businessId }).toArray(),
    db.employee.where({ businessId }).toArray(),
  ])
  const who = new Map(staff.map((e) => [e.id, e.name]))
  const row = (r: Stamp, what: string): Change => ({ id: r.id, what, action: actionOf(r), at: r.deletedAt ?? r.updatedAt, by: (r.createdBy && who.get(r.createdBy)) || '' })
  const out = [
    ...txns.map((t) => row(t, `${t.type === 'sale' ? 'Venta' : 'Gasto'} de ${formatMoney(t.amountCents, currency)}${t.concept ? ` · ${t.concept}` : ''}`)),
    ...quotes.map((q) => row(q, `Cotización #${q.number}${q.title ? ` · ${q.title}` : ''}`)),
    ...contacts.map((c) => row(c, `${c.type === 'supplier' ? 'Proveedor' : 'Cliente'} ${c.name}`)),
    ...appts.map((a) => row(a, `Cita del ${formatDayLong(a.date)}${a.title ? ` · ${a.title}` : ''}`)),
  ]
  return out.filter((c) => c.at >= since).sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit)
}
