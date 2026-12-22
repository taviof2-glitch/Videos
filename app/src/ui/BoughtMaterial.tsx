import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Camera, Pencil, ShoppingBag } from 'lucide-react'
import { listContacts } from '../data/contacts'
import { formatMoney, parseMoney } from '../data/money'
import { applyTicket } from '../data/ticket'
import type { Business, PaymentMethod } from '../data/types'
import { explicar, METHODS } from './forms'
import TicketReader from './TicketReader'

type Done = { text: string; expenseId?: string }

/**
 * «Compré material» de una obra: el único camino para anotar lo que costó su material. Con la foto del ticket
 * (suma al taller y anota el gasto) o solo con el total a mano; las dos dejan un gasto de «Material» cargado a la obra.
 * Con `ask` sale abierto y con «Luego» (la pregunta al pasar a «Material comprado»).
 */
export default function BoughtMaterial({ business, jobId, ask = false, onClose }: { business: Business; jobId: string; ask?: boolean; onClose?: () => void }) {
  const from = `/obras?abrir=${jobId}`
  const canRead = import.meta.env.VITE_SYNC !== 'off'
  const [mode, setMode] = useState<'menu' | 'ticket' | 'total' | undefined>(ask ? 'menu' : undefined)
  const [done, setDone] = useState<Done>()
  const close = () => { setMode(undefined); onClose?.() }
  const finish = (d: Done) => { setDone(d); setMode(undefined) }

  if (done) {
    return (
      <p className="notice ok" role="status">
        {done.text} {done.expenseId && <Link to={`/gasto/${done.expenseId}`} state={{ from }} className="link">Ver el gasto</Link>}
        {ask && <> <button type="button" className="link" onClick={onClose}>Cerrar</button></>}
      </p>
    )
  }
  if (!mode) return <button type="button" className="btn ghost" onClick={() => setMode('menu')}><ShoppingBag aria-hidden /> Compré material</button>
  if (mode === 'ticket') return <TicketReader business={business} forJob={jobId} onClose={() => setMode('menu')} onDone={(text, expenseId) => finish({ text, expenseId })} />
  if (mode === 'total') return <TotalForm business={business} jobId={jobId} onCancel={() => setMode('menu')} onDone={finish} />
  return (
    <div className="bought-mat">
      <strong>{ask ? '¿Cuánto gastaste de material?' : 'Compré material para esta obra'}</strong>
      <div className={canRead ? 'bought-options' : 'bought-options one'}>
        {canRead && <button type="button" className="btn ghost" onClick={() => setMode('ticket')}><Camera aria-hidden /> Tomar foto del ticket</button>}
        <button type="button" className="btn ghost" onClick={() => setMode('total')}><Pencil aria-hidden /> Anotar el total a mano</button>
      </div>
      <small className="muted">Queda como gasto de Material de esta obra y entra en su ganancia.</small>
      <button type="button" className="link" onClick={close}>{ask ? 'Luego' : 'Cerrar'}</button>
    </div>
  )
}

function TotalForm({ business, jobId, onCancel, onDone }: { business: Business; jobId: string; onCancel: () => void; onDone: (d: Done) => void }) {
  const suppliers = useLiveQuery(() => listContacts(business.id, 'supplier'), [business.id]) ?? []
  const [amount, setAmount] = useState('')
  const [supplier, setSupplier] = useState('')
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const cents = parseMoney(amount)
    if (!cents || cents <= 0) return setError('Escribe cuánto gastaste')
    setError('')
    setBusy(true)
    try {
      const r = await applyTicket(business.id, { supplier, label: 'Material', lines: [], expense: { amountCents: cents, method, jobId } })
      onDone({ text: `Gasto de ${formatMoney(cents, business.currency)} anotado para esta obra.`, expenseId: r.expense?.id })
    } catch (err) {
      setError(explicar(err, 'guardar la compra'))
      setBusy(false)
    }
  }

  return (
    <form className="bought-mat form" onSubmit={(e) => void save(e)} noValidate>
      <strong>Material comprado para esta obra</strong>
      <label>Total que pagaste ($)<input autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0.00" /></label>
      <div className="two">
        <label>Dónde lo compraste<input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Ej. Maderas Tepa" list="bought-suppliers" /><small className="hint">Opcional</small></label>
        <label>Cómo pagaste<select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>{METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></label>
      </div>
      <datalist id="bought-suppliers">{suppliers.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      {error && <p className="notice bad" role="alert">{error}</p>}
      <div className="quick">
        <button type="button" className="btn ghost" disabled={busy} onClick={onCancel}>Atrás</button>
        <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar gasto'}</button>
      </div>
    </form>
  )
}
