import { dayKey, formatDay } from '../data/dates'
import { whatsappLink } from '../data/reminder'
import { statementText, type StatementRow } from '../data/statement'
import type { Business, Contact } from '../data/types'
import { escHtml, openPrint } from './printHtml'

/** Estado de cuenta del cliente: por WhatsApp (texto) o para imprimir / guardar en PDF. Solo sale al tocar el botón. */
export default function StatementButtons({ business, contact, rows, money }: { business: Business; contact: Contact; rows: StatementRow[]; money: (c: number) => string }) {
  if (!rows.length) return null
  const day = (d: string) => formatDay(dayKey(d, business.timezone))
  const table = rows.map((r) => `<tr><td>${day(r.date)}</td><td>${escHtml(r.text)}</td><td>${r.chargeCents ? money(r.chargeCents) : ''}</td><td>${r.paidCents ? money(r.paidCents) : ''}</td><td>${money(r.balanceCents)}</td></tr>`).join('')
  const html = `<h1>Estado de cuenta</h1><p>${escHtml(contact.name)} · ${escHtml(business.name)}</p><table><thead><tr><th>Fecha</th><th>Concepto</th><th>Cargo</th><th>Pago</th><th>Saldo</th></tr></thead><tbody>${table}</tbody></table>`
  return (
    <div className="quick">
      <a className="btn ghost small" href={whatsappLink(statementText(contact.name.split(' ')[0], business.name, rows, money, day), contact.phone, business.country)} target="_blank" rel="noreferrer">Mandar estado de cuenta</a>
      <button type="button" className="btn ghost small" onClick={() => void openPrint(`Estado de cuenta ${contact.name}`, html)}>Imprimir o PDF</button>
    </div>
  )
}
