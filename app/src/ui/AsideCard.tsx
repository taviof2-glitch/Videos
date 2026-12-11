import { useLiveQuery } from 'dexie-react-hooks'
import { formatMoney } from '../data/money'
import { quoterSettings } from '../data/quoter'
import { setAside } from '../data/setAside'
import { monthMoney, taxOf } from '../data/taxes'
import type { Business } from '../data/types'

/** Apartados: de lo que ya entró este mes, cuánto separar y qué queda libre. */
export default function AsideCard({ business, today }: { business: Business; today: string }) {
  const m = useLiveQuery(() => monthMoney(business.id, today, business.timezone), [business.id, today, business.timezone])
  if (!m || m.incomeCents <= 0) return null
  const { cfg } = quoterSettings(business)
  const plan = setAside(m.incomeCents, m.expenseCents, taxOf(business), cfg.sueldo, cfg.gastos)
  const money = (c: number) => formatMoney(c, business.currency)
  return (
    <section className="card">
      <h2>Apartados del mes</h2>
      <small className="muted">De los {money(m.incomeCents)} que ya entraron (y {money(m.expenseCents)} que ya salieron), separa:</small>
      <ul className="moves">{plan.rows.map((r) => <li key={r.name} className="row-between"><span>{r.name}<br /><small className="muted">{r.hint}</small></span><strong>{money(r.cents)}</strong></li>)}</ul>
      {plan.shortCents > 0
        ? <p className="note-box bad">Todavía faltan <strong>{money(plan.shortCents)}</strong> para cubrir todo este mes.</p>
        : <p className="note-box">Te quedan libres <strong>{money(plan.freeCents)}</strong> para ahorrar o invertir en el taller.</p>}
    </section>
  )
}
