import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Truck, Users } from 'lucide-react'
import { listContacts } from '../data/contacts'
import { dayKey } from '../data/dates'
import { debtSummary } from '../data/debts'
import { formatMoney } from '../data/money'
import type { Business, ContactType } from '../data/types'
import { KINDS } from './contactKinds'

const PAGE = 40

/** S13 / S14: agenda de clientes o proveedores, con lo que debe cada quien. */
export default function Contacts({ business, type }: { business: Business; type: ContactType }) {
  const kind = KINDS[type]
  const [search, setSearch] = useState('')
  const [owing, setOwing] = useState(false)
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
  const all = useLiveQuery(() => listContacts(business.id, type), [business.id, type])
  const found = useLiveQuery(() => listContacts(business.id, type, search), [business.id, type, search])
  // Una sola consulta para todos los saldos: contacto → lo que debe (cliente) o lo que se le debe (proveedor).
  const balances = useLiveQuery(
    async () => new Map((await debtSummary(business.id, type === 'customer' ? 'receivable' : 'payable', today)).debtors.map((d) => [d.contact.id, d.balanceCents])),
    [business.id, type, today],
  )
  // El tope vuelve al principio cuando cambia la búsqueda o el filtro.
  const listKey = `${search}|${owing}`
  const [page, setPage] = useState({ key: listKey, limit: PAGE })
  const limit = page.key === listKey ? page.limit : PAGE

  if (!all || !found || !balances) return <p className="loading">Cargando…</p>
  const onlyOwing = owing && balances.size > 0
  const shown = onlyOwing ? found.filter((c) => balances.has(c.id)) : found

  return (
    <>
      <section className="row-between">
        <h1>{kind.title}</h1>
        <Link to={`${kind.base}/nuevo`} className="btn primary small">{kind.newLabel}</Link>
      </section>

      {all.length === 0 ? (
        <section className="card empty-state">
          {type === 'supplier' ? <Truck aria-hidden strokeWidth={1.75} /> : <Users aria-hidden strokeWidth={1.75} />}
          <h2>Aún no tienes {kind.title.toLowerCase()}</h2>
          <p className="muted">{kind.empty}</p>
          <Link to={`${kind.base}/nuevo`} className="btn primary">Agregar mi primer {kind.one}</Link>
        </section>
      ) : (
        <>
          <input
            type="search"
            placeholder="Buscar por nombre o teléfono"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={`Buscar ${kind.one}`}
          />
          {balances.size > 0 && (
            <div className="chips">
              <button type="button" className={`chip ${onlyOwing ? '' : 'on'}`} aria-pressed={!onlyOwing} onClick={() => setOwing(false)}>Todos</button>
              <button type="button" className={`chip ${onlyOwing ? 'on' : ''}`} aria-pressed={onlyOwing} onClick={() => setOwing(true)}>Con saldo ({balances.size})</button>
            </div>
          )}
          <section className="card list">
            {shown.length === 0 ? (
              <p className="empty-line">{search.trim() ? `Ningún ${kind.one} coincide con la búsqueda.` : `Ningún ${kind.one} con saldo.`}</p>
            ) : (
              shown.slice(0, limit).map((c) => {
                const owes = balances.get(c.id)
                return (
                  <Link key={c.id} to={`${kind.base}/${c.id}`} className="product-row">
                    <div className="avatar-sm" aria-hidden>{c.name.slice(0, 1).toUpperCase()}</div>
                    <div className="grow">
                      <strong>{c.name}</strong>
                      <small className="muted">{c.phone || 'Sin teléfono'}</small>
                    </div>
                    {owes !== undefined && (
                      <span className="contact-owes">
                        <small className="muted">{type === 'customer' ? 'Debe' : 'Debes'}</small>
                        <strong className={`money ${type === 'customer' ? 'pos' : 'neg'}`}>{formatMoney(owes, business.currency)}</strong>
                      </span>
                    )}
                  </Link>
                )
              })
            )}
          </section>
          {shown.length > limit && <button type="button" className="btn ghost" onClick={() => setPage({ key: listKey, limit: limit + PAGE })}>Ver más ({shown.length - limit})</button>}
        </>
      )}
    </>
  )
}
