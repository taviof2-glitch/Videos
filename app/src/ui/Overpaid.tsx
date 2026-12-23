import { useState } from 'react'
import { dropRepeatedPayments } from '../data/debts'
import { formatMoney } from '../data/money'
import type { Business, Transaction } from '../data/types'
import { useCan } from './actor'

/** Pagó de más: bajó el total después de un abono, o un teléfono anotó un abono y el otro que ya había pagado todo. */
export default function Overpaid({ business, sale, overCents }: { business: Business; sale?: Transaction; overCents?: number }) {
  const can = useCan()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!overCents) return null
  const money = formatMoney(overCents, business.currency)
  if (sale?.status !== 'paid') return <p className="note-box warn">Pagó {money} de más: el total bajó después de su abono. Acuerda con el cliente si se lo regresas.</p>
  const drop = () => { setBusy(true); setError(''); void dropRepeatedPayments(sale.id).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo quitar')).finally(() => setBusy(false)) }
  return (
    <div className="note-box warn">
      Pagó {money} de más: está anotado que pagó todo y además un abono. ¿Es el mismo dinero anotado dos veces?
      {!can('void') ? ' Avísale al dueño.' : asking
        ? <> <button type="button" className="link" disabled={busy} onClick={drop}>Sí, quitar el abono de {money}</button> <button type="button" className="link" onClick={() => setAsking(false)}>Cancelar</button></>
        : <> <button type="button" className="link" onClick={() => setAsking(true)}>Es el mismo dinero</button></>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
