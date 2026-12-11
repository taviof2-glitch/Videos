// Estado de cuenta de un cliente: lo que se le ha cobrado, lo que ha pagado y lo que debe, en orden de fecha.
import type { Payment, Transaction } from './types'

export type StatementRow = { date: string; text: string; chargeCents: number; paidCents: number; balanceCents: number }

export function statementRows(sales: Pick<Transaction, 'date' | 'concept' | 'amountCents' | 'status' | 'deletedAt'>[], payments: Pick<Payment, 'date' | 'amountCents' | 'direction' | 'deletedAt'>[]): StatementRow[] {
  const ev: { date: string; text: string; charge: number; paid: number; ord: number }[] = []
  for (const s of sales) {
    if (s.deletedAt) continue
    ev.push({ date: s.date, text: s.concept || 'Venta', charge: s.amountCents, paid: s.status === 'paid' ? s.amountCents : 0, ord: 0 })
  }
  for (const p of payments) if (!p.deletedAt && p.direction === 'in') ev.push({ date: p.date, text: 'Abono', charge: 0, paid: p.amountCents, ord: 1 })
  ev.sort((a, b) => a.date.localeCompare(b.date) || a.ord - b.ord)
  let bal = 0
  return ev.map((e) => { bal += e.charge - e.paid; return { date: e.date, text: e.text, chargeCents: e.charge, paidCents: e.paid, balanceCents: bal } })
}

/** El mismo estado de cuenta en texto corto, para mandarlo por WhatsApp. */
export function statementText(name: string, business: string, rows: StatementRow[], money: (c: number) => string, day: (iso: string) => string): string {
  const last = rows.slice(-12)
  const bal = rows.length ? rows[rows.length - 1].balanceCents : 0
  const line = (r: StatementRow) => `${day(r.date)} · ${r.text}: ${[r.chargeCents ? `cargo ${money(r.chargeCents)}` : '', r.paidCents ? `pago ${money(r.paidCents)}` : ''].filter(Boolean).join(', ')}`
  return [`Estado de cuenta de ${name} · ${business}`, ...last.map(line), bal > 0 ? `Saldo pendiente: ${money(bal)}` : 'Sin saldo pendiente. ¡Gracias!'].join('\n')
}
