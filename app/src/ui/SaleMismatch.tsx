import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatMoney } from '../data/money'
import { matchSale, saleMismatch } from '../data/salePair'
import type { Business, Quote, Transaction } from '../data/types'
import { invoiceLocked } from '../data/transactions'
import { useCan } from './actor'

/** La cotización dice un total y su venta otro (se cambió aparte, o en otro teléfono cuando ya había un abono): se aclara y se puede igualar. */
export default function SaleMismatch({ business, quote, sale }: { business: Business; quote?: Quote; sale?: Transaction }) {
  const can = useCan()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const m = saleMismatch(quote, sale)
  if (!m || !quote) return null
  const money = (c: number) => formatMoney(c, business.currency)
  const match = () => { setBusy(true); setError(''); void matchSale(quote.id).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo cambiar la venta')).finally(() => setBusy(false)) }
  return (
    <div className="note-box warn">
      La cotización dice {money(m.quoteCents)} y su venta {money(m.saleCents)}.{!m.can && (invoiceLocked(sale!) ? ' La venta tiene factura: para cambiarla, primero cancela la factura.' : sale!.orderId ? ' La venta ya no se puede cambiar desde aquí.' : !can('void') && ' Avísale al dueño.')}
      {!m.can && !invoiceLocked(sale!) && !sale!.orderId && can('void') && <> <Link to={`/venta/${sale!.id}/editar`} className="link">Corregir la venta</Link></>}
      {m.can && can('void') && <> <button type="button" className="link" disabled={busy} onClick={match}>Dejar la venta en {money(m.quoteCents)}</button></>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
