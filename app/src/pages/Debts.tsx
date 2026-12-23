import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { dayKey, formatDay } from '../data/dates'
import { debtSummary, debtTxnType, type DebtKind, orphanPayments } from '../data/debts'
import { loadIncoming } from '../data/incoming'
import { formatMoney } from '../data/money'
import type { Business } from '../data/types'
import { useCan } from '../ui/actor'
import { ReceiptText, TriangleAlert } from 'lucide-react'
import IncomingCard from '../ui/IncomingCard'
import SwipeRow from '../ui/SwipeRow'
import Hint from '../ui/Hint'
import { reminderMessage, whatsappLink } from '../data/reminder'

const KINDS: Record<DebtKind, { tab: string; total: string; empty: string; hint: string; cta: string; to: string }> = {
  receivable: {
    tab: 'Por cobrar', total: 'Por cliente', empty: 'Nadie te debe por ahora',
    hint: 'Cuando vendas fiado, aquí verás quién te debe y cuánto.', cta: 'Registrar una venta fiada', to: '/venta/nueva',
  },
  payable: {
    tab: 'Por pagar', total: 'Debes', empty: 'No debes nada por ahora',
    hint: 'Cuando registres un gasto a crédito con un proveedor, aparecerá aquí.', cta: 'Registrar un gasto a crédito', to: '/gasto/nuevo',
  },
}

/** S08: cuentas por cobrar (clientes) y por pagar (proveedores). */
export default function Debts({ business }: { business: Business }) {
  const [params, setParams] = useSearchParams()
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
  const kind: DebtKind = params.get('t') === 'pagar' ? 'payable' : 'receivable'
  const text = KINDS[kind]
  const summary = useLiveQuery(() => debtSummary(business.id, kind, today), [business.id, kind, today])
  // «Cuánto dinero viene» también cuenta obras y cotizaciones aceptadas: si hay algo ahí, no se dice «Nadie te debe».
  const incoming = useLiveQuery(() => loadIncoming(business.id, today), [business.id, today])
  const coming = kind === 'receivable' ? incoming?.totalCents : 0
  const can = useCan()
  const orphans = useLiveQuery(() => orphanPayments(business.id), [business.id])?.filter((o) => o.type === debtTxnType(kind)) ?? []
  const money = (c: number) => formatMoney(c, business.currency)

  return (
    <>
      <h1>Deudas <Hint title="Deudas">Aquí ves quién te debe y a quién le debes. Toca un nombre para ver sus cuentas, o desliza la fila a la izquierda para cobrar o mandarle mensaje.</Hint></h1>
      <div className="tabs" role="tablist">
        {(['receivable', 'payable'] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} className={`tab-btn ${kind === k ? 'on' : ''}`} onClick={() => setParams(k === 'payable' ? { t: 'pagar' } : {}, { replace: true })}>
            {KINDS[k].tab}
          </button>
        ))}
      </div>

      {kind === 'receivable' && <IncomingCard business={business} today={today} />}

      {can('void') && orphans.map((o) => (
        <p key={o.contactId} className="note-box warn">Hay {money(o.cents)} {o.type === 'sale' ? `en abonos de ${o.name || 'un cliente'} de una venta` : `en pagos a ${o.name || 'un proveedor'} de un gasto`} que se borró. Si ese dinero no se movió, anúlalo. {o.gone ? 'Para verlo, primero recupera el contacto en Más → Papelera.' : <Link to={`/deudas/${o.contactId}`} className="link">Ver sus {o.type === 'sale' ? 'abonos' : 'pagos'}</Link>}</p>
      ))}

      {!summary || coming === undefined ? (
        <p className="loading">Cargando…</p>
      ) : summary.debtors.length === 0 ? coming > 0 ? null : (
        <section className="card empty-state">
          <ReceiptText aria-hidden strokeWidth={1.75} />
          <h2>{text.empty}</h2>
          <p className="muted">{text.hint}</p>
          <Link to={text.to} className="btn primary">{text.cta}</Link>
        </section>
      ) : (
        <>
          {kind === 'receivable' ? (
            // La cifra grande de esta pestaña ya está arriba, en «Cuánto dinero viene»: aquí solo va el título de la lista.
            <div className="debt-head">
              <h2>{text.total}</h2>
              {summary.overdueCents > 0 && <p className="neg"><TriangleAlert className="i-inline" aria-hidden /> {money(summary.overdueCents)} ya venció</p>}
            </div>
          ) : (
            <section className="card balance" aria-label="Total">
              <div className="balance-total">
                <span>{text.total}</span>
                <strong className="neg">{money(summary.totalCents)}</strong>
              </div>
              {summary.overdueCents > 0 && <p className="warn"><TriangleAlert className="i-inline" aria-hidden /> {money(summary.overdueCents)} ya venció</p>}
            </section>
          )}
          <section className="card list">
            {summary.debtors.map((d) => (
              <SwipeRow key={d.contact.id} width={kind === 'receivable' ? 152 : 76} actions={<>
                <Link to={`/deudas/${d.contact.id}/abono`} className="swipe-act pay">{kind === 'receivable' ? 'Cobrar' : 'Pagar'}</Link>
                {kind === 'receivable' && <a className="swipe-act msg" href={whatsappLink(reminderMessage({ name: d.contact.name, businessName: business.name, balanceCents: d.balanceCents, currency: business.currency, dueDate: d.nextDue, overdue: d.overdueCents > 0, overdueCents: d.overdueCents }), d.contact.phone ?? '', business.country)} target="_blank" rel="noopener noreferrer">Mensaje</a>}
              </>}>
              <Link to={`/deudas/${d.contact.id}`} className="product-row">
                <div className="avatar-sm" aria-hidden>{d.contact.name.slice(0, 1).toUpperCase()}</div>
                <div className="grow">
                  <strong>{d.contact.name}</strong>
                  <small className="muted">
                    {d.overdueCents > 0 ? <span className="badge out">Vencida</span> : d.nextDue ? `Vence ${formatDay(d.nextDue)}` : `${d.openCount} ${d.openCount === 1 ? 'cuenta' : 'cuentas'}`}
                  </small>
                </div>
                <strong className={kind === 'receivable' ? 'pos' : 'neg'}>{money(d.balanceCents)}</strong>
              </Link>
              </SwipeRow>
            ))}
          </section>
        </>
      )}
    </>
  )
}
