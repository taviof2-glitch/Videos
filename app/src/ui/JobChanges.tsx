import { useEffect, useState } from 'react'
import { addChange, applyChanges, changesTotal, pendingApply, removeChange, setChangeStatus } from '../data/changes'
import { formatDay } from '../data/dates'
import type { JobItem } from '../data/jobs'
import { formatMoney, parseMoney } from '../data/money'
import type { Business } from '../data/types'
import { explicar } from './forms'

/** Cambios que pide el cliente a media obra, con su precio. Los acepta él en su enlace o tú aquí; aceptados se suman a la cotización. */
export default function JobChanges({ business, item }: { business: Business; item: JobItem }) {
  const [text, setText] = useState('')
  const [price, setPrice] = useState('')
  const [msg, setMsg] = useState('')
  const money = (c: number) => formatMoney(c, business.currency)
  const list = item.job.changes ?? []
  const waiting = pendingApply(item.job).length

  // Lo que el cliente aceptó desde su enlace se suma solo a la cotización al abrir la obra.
  useEffect(() => {
    if (!waiting) return
    void applyChanges(item).then((r) => { if (r.applied) setMsg(r.manual ? 'Cambio aceptado. Esta obra ya es una venta: anota el cobro extra como venta o abono aparte.' : `Cambio aceptado: ya se sumó a la cotización (${r.applied}).`) }, () => undefined)
  }, [waiting]) // eslint-disable-line react-hooks/exhaustive-deps

  const run = (p: Promise<unknown>, ok = '') => void p.then(() => setMsg(ok), (e) => setMsg(explicar(e, 'guardar el cambio')))
  return (
    <div className="form">
      {list.length > 0 && (
        <ul className="moves">
          {list.map((c) => (
            <li key={c.id}>
              <span>{c.text}<br /><small className="muted">{formatDay(c.at.slice(0, 10))} · {c.cents ? `+${money(c.cents)}` : 'sin costo'}{c.online ? ' · lo aceptó el cliente en su enlace' : ''}</small></span>
              <span style={{ display: 'grid', gap: '.3rem', justifyItems: 'end' }}>
                <span className={`badge ${c.status === 'aceptado' ? 'ok' : c.status === 'rechazado' ? 'out' : 'low'}`}>{c.status === 'aceptado' ? 'Aceptado' : c.status === 'rechazado' ? 'No lo quiso' : 'Por aceptar'}</span>
                {c.status === 'pendiente' && <span><button type="button" className="link" onClick={() => run(setChangeStatus(item, c.id, 'aceptado'))}>Aceptó</button> · <button type="button" className="link" onClick={() => run(setChangeStatus(item, c.id, 'rechazado'))}>No</button></span>}
                {!c.applied && <button type="button" className="link danger-link" onClick={() => run(removeChange(item, c.id))}>Quitar</button>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {changesTotal(item.job) > 0 && <small className="muted">Cambios aceptados: +{money(changesTotal(item.job))}.</small>}
      <label>Qué cambio pidió<input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Ej. dos cajones más en la torre izquierda" /></label>
      <div className="fav-row">
        <input aria-label="Precio del cambio" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="Cuánto se cobra de más ($)" />
        <button type="button" className="btn primary small" disabled={!text.trim()} onClick={() => run(addChange(item, text, parseMoney(price) ?? 0).then(() => { setText(''); setPrice('') }), 'Cambio anotado. El cliente lo ve y lo acepta en su enlace de seguimiento, o márcalo tú.')}>Anotar</button>
      </div>
      {msg && <p className="success" role="status">{msg}</p>}
    </div>
  )
}
