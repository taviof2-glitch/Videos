import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { TriangleAlert } from 'lucide-react'
import { acceptQuote, passToJob, type Accepted } from '../data/accept'
import { autoDeliveryDate } from '../data/jobs'
import { formatMoney, parseMoney } from '../data/money'
import type { Business, PaymentMethod, Quote } from '../data/types'
import { useActor } from './actor'
import { halfOf, toInput } from './advance'
import { AdvanceField } from './AdvanceField'
import DateInput from './DateInput'
import { METHODS } from './forms'
import { notifyNewJob, notifySale } from './jobNotify'

/**
 * «Me la aceptaron»: cuánto dio el cliente, cómo pagó y cuándo se entrega. Al confirmar queda la venta, el anticipo
 * anotado y la obra en el taller, todo de una vez. «Sin anticipo»: la venta queda completa por cobrar. No manda nada al cliente: el recibo sale solo si se toca su botón.
 */
export default function AcceptPanel({ business, quote, today, lowStock = [], stock = false, onCancel, onDone }: {
  business: Business
  quote: Quote
  today: string
  /** Avisos de productos que no alcanzan en el inventario. */
  lowStock?: string[]
  /** Algún artículo sale del inventario. */
  stock?: boolean
  onCancel: () => void
  onDone: (r: Accepted) => void
}) {
  const actor = useActor()
  const total = quote.totalCents
  const navigate = useNavigate()
  const [paid, setPaid] = useState<'part' | 'full' | 'none'>('part')
  const full = paid === 'full', none = paid === 'none'
  // Lo que la cotización pedía de anticipo; si no pedía, la mitad.
  const [advance, setAdvance] = useState(toInput(quote.advanceCents || halfOf(total)))
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [due, setDue] = useState(quote.payBy ?? '')
  const [typed, setTyped] = useState<string>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const money = (c: number) => formatMoney(c, business.currency)
  // La misma fecha con que nacería la obra: la que da el taller hoy o la que ya se le prometió. Se puede cambiar.
  const suggested = useLiveQuery(() => autoDeliveryDate(quote), [business, quote])
  const delivery = typed ?? quote.job?.deliveryDate ?? suggested ?? ''

  async function confirm(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (none) {
      setBusy(true)
      try {
        const { sale } = await passToJob(quote.id, { deliveryDate: delivery || undefined })
        if (sale) void notifySale(business, sale.id, actor)
        void notifyNewJob(business.id, quote.id, actor)
        navigate(`/obras?abrir=${quote.id}`)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo guardar')
        setBusy(false)
      }
      return
    }
    const paidCents = full ? total : parseMoney(advance)
    if (!paidCents) return setError(quote.job ? 'Escribe cuánto dio.' : 'Escribe cuánto dio. Si todavía no da nada, toca «Sin anticipo».')
    if (paidCents > total) return setError(`No puede dar más que el total (${money(total)})`)
    setBusy(true)
    try {
      const r = await acceptQuote(quote.id, { paidCents, method, deliveryDate: delivery || undefined, dueDate: due || undefined })
      void notifySale(business, r.sale.id, actor)
      if (!quote.job) void notifyNewJob(business.id, quote.id, actor)
      onDone(r)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar')
      setBusy(false)
    }
  }

  return (
    <form onSubmit={confirm} className="card form" aria-label="Cobro de la cotización">
      <h2>Cobro de la cotización · <span className="money">{money(total)}</span></h2>
      <div className={quote.job ? 'seg' : 'seg three'} role="tablist" aria-label="Cuánto pagó">
        <button type="button" role="tab" aria-selected={paid === 'part'} onClick={() => setPaid('part')}>Dejó anticipo</button>
        <button type="button" role="tab" aria-selected={full} onClick={() => setPaid('full')}>Pagó todo</button>
        {!quote.job && <button type="button" role="tab" aria-selected={none} onClick={() => { setPaid('none'); setError('') }}>Sin anticipo</button>}
      </div>
      {paid === 'part' && <AdvanceField label="Anticipo que dio" totalCents={total} value={advance} onChange={setAdvance} currency={business.currency} />}
      {!none && (
        <label>
          Cómo pagó
          <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </label>
      )}
      <label>
        Fecha de entrega
        <DateInput value={delivery} min={today} onChange={(e) => setTyped(e.target.value)} />
        {typed === undefined && !quote.job?.deliveryDate && suggested && <small className="hint">La que da el taller con el trabajo que ya tiene. Cámbiala si quedaron en otra.</small>}
      </label>
      {paid === 'part' && (
        <label>
          Fecha para pagar el resto (opcional)
          <DateInput value={due} onChange={(e) => setDue(e.target.value)} />
        </label>
      )}
      {lowStock.map((w) => <p key={w} className="notice warn"><TriangleAlert className="i-inline" aria-hidden /> {w}. Puedes seguir: el inventario quedará en negativo.</p>)}
      <p className="muted">{none ? <>Pasa a Obras y se anota la venta por cobrar: {money(total)}{stock ? '. Se descuenta el inventario' : ''}. Cuando te dé dinero, lo anotas en la obra</> : <>Se anota la venta{stock ? ', se descuenta el inventario' : ''}{quote.job ? '' : ' y pasa a Obras'}</>}. Al cliente no se le manda nada.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="quick">
        <button type="button" className="btn ghost" onClick={onCancel}>Cancelar</button>
        <button type="submit" className="btn sale" disabled={busy}>{busy ? 'Guardando…' : quote.job ? 'Guardar cobro' : 'Listo, ya es obra'}</button>
      </div>
    </form>
  )
}
