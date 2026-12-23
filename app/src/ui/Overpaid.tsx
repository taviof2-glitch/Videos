import { useState } from 'react'
import { Link } from 'react-router-dom'
import { dropRepeatedPayments } from '../data/debts'
import { formatMoney } from '../data/money'
import { saleMismatch } from '../data/salePair'
import type { Business, Quote, Transaction } from '../data/types'
import { useCan } from './actor'

/** Hay abonos de más: bajó el total después de un abono, los dos teléfonos anotaron el mismo pago, o uno anotó un abono y el otro que ya había pagado todo. */
export default function Overpaid({ business, sale, overCents, quote }: { business: Business; sale?: Transaction; overCents?: number; quote?: Quote }) {
  const can = useCan()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!sale || !overCents) return null
  const money = formatMoney(overCents, business.currency)
  const link = sale.contactId && <Link to={`/deudas/${sale.contactId}`} className="link">Ver sus {sale.type === 'sale' ? 'abonos' : 'pagos'}</Link>
  if (sale.status !== 'paid') return <p className="note-box warn">Hay {money} de más en abonos. Revisa si el mismo pago se anotó dos veces o si bajó el total. {link}</p>
  const twice = sale.type === 'sale' ? `Pagó ${money} de más: está anotado que pagó todo y además un abono.` : `Pagaste ${money} de más: está anotado que pagaste todo y además un abono.`
  // Con totales distintos no se sabe si sobra el abono o si falta en la venta: primero se aclara el total.
  if (saleMismatch(quote, sale)) return <p className="note-box warn">{twice} Antes de quitarlo, revisa cuál total es el correcto: la cotización y la venta no dicen lo mismo. {link}</p>
  const drop = () => { setBusy(true); setError(''); void dropRepeatedPayments(sale.id).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo quitar')).finally(() => setBusy(false)) }
  return (
    <div className="note-box warn">
      {twice} ¿Es el mismo dinero anotado dos veces?
      {!can('void') ? ' Avísale al dueño.' : asking
        ? <> <button type="button" className="link" disabled={busy} onClick={drop}>Sí, quitar el abono de {money}</button> <button type="button" className="link" onClick={() => setAsking(false)}>Cancelar</button></>
        : <> <button type="button" className="link" onClick={() => setAsking(true)}>Es el mismo dinero</button></>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
