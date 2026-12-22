import { RefThumb, useRefs } from '../ui/RefPhoto'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useHere } from '../ui/from'
import { listContacts } from '../data/contacts'
import { formatMoney } from '../data/money'
import { listTransactions } from '../data/transactions'
import { REGISTRAR_VENTA } from '../ui/words'
import type { Business } from '../data/types'
import { formatDateTime, METHOD_LABEL, movementTitle } from '../ui/forms'
import { ReceiptText } from 'lucide-react'

const TABS = [
  { value: 'todas', label: 'Todas' },
  { value: 'pagadas', label: 'Pagadas' },
  { value: 'fiadas', label: 'Fiadas' },
] as const
type Tab = (typeof TABS)[number]['value']
const normalize = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const PAGE = 60

/** Todas las ventas anotadas, de la más nueva a la más vieja. */
export default function Sales({ business }: { business: Business }) {
  const here = useHere()
  const [tab, setTab] = useState<Tab>('todas')
  const refs = useRefs(business.id)
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const sales = useLiveQuery(() => listTransactions(business.id, { type: 'sale' }), [business.id])
  const customers = useLiveQuery(() => listContacts(business.id, 'customer'), [business.id])
  const money = (c: number) => formatMoney(c, business.currency)

  const shown = useMemo(() => {
    const names = new Map((customers ?? []).map((c) => [c.id, c.name]))
    const q = normalize(search.trim())
    return (sales ?? [])
      .map((t) => ({ t, title: movementTitle(t), who: t.contactId ? (names.get(t.contactId) ?? '') : '' }))
      .filter(({ t, title, who }) => {
        const fiada = t.status === 'credit'
        const inTab = tab === 'todas' || (tab === 'fiadas' ? fiada : !fiada)
        return inTab && (!q || normalize(`${title} ${who}`).includes(q))
      })
      .sort((a, b) => b.t.date.localeCompare(a.t.date))
  }, [sales, customers, tab, search])
  const total = shown.reduce((s, x) => s + x.t.amountCents, 0)

  return (
    <>
      <section className="row-between">
        <h1>Ventas</h1>
        <Link to="/venta/nueva" state={here} className="btn primary small">{REGISTRAR_VENTA}</Link>
      </section>
      {!sales ? (
        <p className="loading">Cargando…</p>
      ) : sales.length === 0 ? (
        <section className="card empty-state">
          <ReceiptText aria-hidden strokeWidth={1.75} />
          <h2>Aún no hay ventas</h2>
          <p className="muted">Aquí salen todas las ventas que anotes, también las que nacen de una cotización.</p>
          <Link to="/venta/nueva" state={here} className="btn primary">{REGISTRAR_VENTA}</Link>
        </section>
      ) : (
        <>
          <div className="tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.value} type="button" role="tab" aria-selected={tab === t.value} className={`tab-btn ${tab === t.value ? 'on' : ''}`} onClick={() => { setTab(t.value); setLimit(PAGE) }}>
                {t.label}
              </button>
            ))}
          </div>
          <input type="search" placeholder="Buscar por concepto o cliente" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar venta" />
          {shown.length === 0 ? (
            <section className="card"><p className="empty-line">No hay ventas en esta lista.</p></section>
          ) : (
            <>
              <p className="muted">{shown.length === 1 ? '1 venta' : `${shown.length} ventas`} · {money(total)}</p>
              <section className="card list">
                {shown.slice(0, limit).map(({ t, title, who }) => (
                  <Link key={t.id} to={`/venta/${t.id}`} state={here} className="quote-row">
                    <div className="with-ref">
                      <RefThumb r={refs.get(t.id)} />
                      <div className="grow">
                        <div className="row-between">
                          <strong>{title}</strong>
                          <strong>{money(t.amountCents)}</strong>
                        </div>
                        <div className="row-between">
                          <small className="muted">{who ? `${who} · ` : ''}{t.status === 'credit' ? 'Fiada' : METHOD_LABEL[t.paymentMethod]}</small>
                          <small className="muted">{formatDateTime(t.date)}</small>
                        </div>
                      </div>
                    </div>
                  </Link>
                ))}
              </section>
              {shown.length > limit && <button type="button" className="btn ghost" onClick={() => setLimit(limit + PAGE)}>Ver más</button>}
            </>
          )}
        </>
      )}
    </>
  )
}
