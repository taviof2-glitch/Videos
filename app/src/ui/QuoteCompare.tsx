import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { formatDay } from '../data/dates'
import { formatMoney } from '../data/money'
import { getQuoteItems, listQuotes } from '../data/quotes'
import type { Business, Quote, QuoteItem } from '../data/types'

/** Compara esta cotización con otra del mismo cliente, lado a lado: total, anticipo, vigencia y renglones. */
export default function QuoteCompare({ business, quote, items }: { business: Business; quote: Quote; items: QuoteItem[] }) {
  const [otherId, setOtherId] = useState('')
  const others = useLiveQuery(async () => (await listQuotes(business.id)).filter((q) => q.id !== quote.id && q.contactId === quote.contactId), [business.id, quote.id, quote.contactId]) ?? []
  const otherItems = useLiveQuery(() => (otherId ? getQuoteItems(otherId) : Promise.resolve([] as QuoteItem[])), [otherId]) ?? []
  if (!others.length) return null
  const other = others.find((q) => q.id === otherId)
  const money = (c: number) => formatMoney(c, business.currency)
  const names = (list: QuoteItem[]) => list.map((i) => `${i.quantity} × ${i.name}`)
  const rows: [string, string, string][] = other ? [
    ['Total', money(quote.totalCents), money(other.totalCents)],
    ['Anticipo', money(quote.advanceCents), money(other.advanceCents)],
    ['Vigencia', quote.validUntil ? formatDay(quote.validUntil) : '—', other.validUntil ? formatDay(other.validUntil) : '—'],
    ['Renglones', String(items.length), String(otherItems.length)],
  ] : []
  const diff = other ? other.totalCents - quote.totalCents : 0
  return (
    <details className="card form fold-card">
      <summary><h2>Comparar con otra cotización</h2></summary>
      <label>Otra de este cliente
        <select value={otherId} onChange={(e) => setOtherId(e.target.value)}>
          <option value="">Elige…</option>
          {others.map((q) => <option key={q.id} value={q.id}>#{q.number} · {q.title || 'Sin título'} · {money(q.totalCents)}</option>)}
        </select>
      </label>
      {other && (
        <>
          <table className="cut-table">
            <thead><tr><th></th><th>#{quote.number}</th><th>#{other.number}</th></tr></thead>
            <tbody>{rows.map(([k, a, b]) => <tr key={k}><td>{k}</td><td>{a}</td><td>{b}</td></tr>)}</tbody>
          </table>
          <p className="note-box">{diff === 0 ? 'Cuestan lo mismo.' : `La #${other.number} cuesta ${money(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que esta.`}</p>
          <div className="two">
            <div><strong>#{quote.number}</strong><ul className="plain-list">{names(items).map((n, i) => <li key={i}><small>{n}</small></li>)}</ul></div>
            <div><strong>#{other.number}</strong><ul className="plain-list">{names(otherItems).map((n, i) => <li key={i}><small>{n}</small></li>)}</ul></div>
          </div>
        </>
      )}
    </details>
  )
}
