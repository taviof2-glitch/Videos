import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { deskSummary, displayQty, jobOf, medSummary, qtyText } from '../../data/quoter'
import QuoteBadge from '../QuoteBadge'
import type { Cot } from './useCotizador'

/** Las cotizaciones hechas aquí: un toque las abre para cambiarlas. */
export default function Guardadas({ c }: { c: Cot }) {
  const { cfg, types, money, today } = c
  const saved = useMemo(() => (c.allQuotes ?? []).filter((q) => q.quoter), [c.allQuotes])
  const names = useMemo(() => new Map(c.customers.map((x) => [x.id, x.name])), [c.customers])
  return (
    <section className="card">
      <h2>Cotizaciones del cotizador</h2>
      {saved.length === 0 ? (
        <p className="empty-line">Todavía no guardas ninguna. Cuando cotices, toca «Guardar cotización»: también aparece en Cotizaciones.</p>
      ) : (
        <ul className="quoter-saved">
          {saved.map((q) => (
            <li key={q.id}>
              <div className="row-between">
                <strong>{names.get(q.contactId) ?? 'Cliente'}</strong>
                <strong>{money(q.totalCents)}</strong>
              </div>
              <small className="muted">{q.title} · {q.quoter!.soloLineas ? `${q.quoter!.lines?.length ?? 0} productos` : q.quoter!.desk ? deskSummary(q.quoter!.desk) : q.quoter!.med ? medSummary(q.quoter!.med) : qtyText(displayQty(q.quoter!), jobOf(types, q.quoter!, cfg)?.u ?? 'piezas')}</small>
              <div className="row-between">
                <QuoteBadge quote={q} today={today} />
                <span className="quick">
                  <button type="button" className="btn small ghost" onClick={() => c.setParams({ q: q.id }, { replace: true })}>Abrir</button>
                  <Link to={`/cotizaciones/${q.id}`} className="btn small ghost">Ver</Link>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
