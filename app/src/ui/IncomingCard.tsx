import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatDay } from '../data/dates'
import { db } from '../data/db'
import { loadIncoming, setPayDate, type IncomingItem } from '../data/incoming'
import { formatMoney } from '../data/money'
import type { Business } from '../data/types'
import DateInput from './DateInput'

const KIND: Record<IncomingItem['kind'], string> = { obra: 'Saldo de obra', fiado: 'Fiado', aceptada: 'Aceptada, falta el anticipo' }
const WHY: Record<IncomingItem['why'], string> = { entrega: 'el día de la entrega', acordado: 'día acordado', limite: 'fecha límite', '': '' }
const linkOf = (i: IncomingItem) => i.kind === 'obra' ? `/obras?abrir=${i.id}` : i.kind === 'aceptada' ? `/cotizaciones/${i.id}` : i.contactId ? `/deudas/${i.contactId}` : '/deudas'

/** Cuánto dinero viene: lo que te deben los clientes, acomodado por la semana en que debería entrar. */
export default function IncomingCard({ business, today }: { business: Business; today: string }) {
  const data = useLiveQuery(async () => {
    const r = await loadIncoming(business.id, today)
    const ids = [...new Set(r.groups.flatMap((g) => g.items.map((i) => i.contactId)).filter((x): x is string => !!x))]
    const names = new Map((await db.contact.bulkGet(ids)).filter((c) => !!c).map((c) => [c!.id, c!.name]))
    return { r, names }
  }, [business.id, today])
  const [open, setOpen] = useState<string>()
  const [editing, setEditing] = useState<string>()
  const [error, setError] = useState('')
  if (!data || data.r.totalCents === 0) return null
  const { r, names } = data
  const money = (c: number) => formatMoney(c, business.currency)
  const groups = r.groups.filter((g) => g.items.length)
  const label = (g: (typeof groups)[number]) => g.label || `Del ${formatDay(g.from!)} al ${formatDay(g.to!)}`
  const save = async (i: IncomingItem, date: string) => {
    setError('')
    try { await setPayDate(i, date); setEditing(undefined) } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }
  return (
    <section className="card incoming" aria-labelledby="incoming-h">
      <h2 id="incoming-h">Cuánto dinero viene</h2>
      <div className="incoming-total">
        <span>Te deben en total</span>
        <strong className="pos">{money(r.totalCents)}</strong>
      </div>
      <p className="muted">
        En las próximas 4 semanas: <strong>{money(r.next4Cents)}</strong>
        {r.lateCents > 0 && <> · <span className="neg">ya debió entrar {money(r.lateCents)}</span></>}
        {r.undatedCents > 0 && <> · sin fecha {money(r.undatedCents)}</>}
      </p>
      <ul className="incoming-weeks">
        {groups.map((g) => (
          <li key={g.key} className={g.key === 'tarde' ? 'late' : ''}>
            <button type="button" className="incoming-week" aria-expanded={open === g.key} onClick={() => setOpen(open === g.key ? undefined : g.key)}>
              <span>{label(g)} <small className="muted">· {g.items.length} {g.items.length === 1 ? 'cliente' : 'clientes'}</small></span>
              <strong className={g.key === 'tarde' ? 'neg' : 'pos'}>{money(g.cents)}</strong>
            </button>
            {open === g.key && (
              <ul className="incoming-items">
                {g.items.map((i) => (
                  <li key={i.id}>
                    <div className="row-between">
                      <Link to={linkOf(i)} className="grow">
                        <strong>{names.get(i.contactId ?? '') ?? 'Cliente'}</strong>
                        <small className="muted"> · {i.title}</small>
                      </Link>
                      <strong>{money(i.cents)}</strong>
                    </div>
                    <small className="muted">
                      {KIND[i.kind]}{i.date ? ` · ${formatDay(i.date)} (${WHY[i.why]})` : ''}
                      {' · '}<button type="button" className="link" onClick={() => setEditing(editing === i.id ? undefined : i.id)}>{i.date ? 'Cambiar fecha' : '¿Cuándo te paga?'}</button>
                    </small>
                    {editing === i.id && (
                      <div className="incoming-edit">
                        <label>{i.kind === 'fiado' ? 'Fecha límite de pago' : 'Día en que te va a pagar'}
                          <DateInput value={i.date} onChange={(e) => void save(i, e.target.value)} />
                        </label>
                        {(i.why === 'acordado' || i.why === 'limite') && <button type="button" className="btn ghost small" onClick={() => void save(i, '')}>Quitar fecha</button>}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {error && <p className="note-box bad">{error}</p>}
      <small className="muted">Las obras cuentan el saldo el día de la entrega, o el día que pongas. Toca una semana para ver quién.</small>
    </section>
  )
}
