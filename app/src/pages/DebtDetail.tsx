import { useLiveQuery } from 'dexie-react-hooks'
import DateInput from '../ui/DateInput'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useHere } from '../ui/from'
import { getContact } from '../data/contacts'
import { dayKey, formatDay } from '../data/dates'
import { contactDebts, contactPayments, editPayment, groupPayments, isOverdue, ofDeleted, sumRemaining, voidPayment } from '../data/debts'
import { formatMoney } from '../data/money'
import { reminderMessage, whatsappLink, whatsappNumber } from '../data/reminder'
import type { Business } from '../data/types'
import { METHOD_LABEL, METHODS, formatDateTime, fromLocalInput, movementTitle, toLocalInput } from '../ui/forms'
import type { PaymentMethod } from '../data/types'
import { ChevronLeft, TriangleAlert } from 'lucide-react'

/** S09: saldo de un cliente o proveedor, sus fiados y abonos, con registrar abono y recordatorio. */
export default function DebtDetail({ business }: { business: Business }) {
  const here = useHere()
  const { contactId = '' } = useParams()
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
  const [confirmBatch, setConfirmBatch] = useState<string>()
  const [editing, setEditing] = useState<{ batchId: string; date: string; method: PaymentMethod; /** Tope del calendario: la hora en que se abrió el editor. */ max: string }>()
  const [error, setError] = useState('')
  // undefined = cargando, null = no existe
  const contact = useLiveQuery(async () => (await getContact(contactId)) ?? null, [contactId])
  const items = useLiveQuery(() => contactDebts(contactId), [contactId])

  const payments = useLiveQuery(() => contactPayments(contactId), [contactId])
  const orphans = useLiveQuery(async () => ofDeleted(await contactPayments(contactId)), [contactId])

  if (contact === undefined || !items || !payments) return <p className="loading">Cargando…</p>
  if (contact === null) {
    return (
      <section className="card">
        <h1>No encontrado</h1>
        <Link to="/deudas" className="btn primary">Volver a deudas</Link>
      </section>
    )
  }

  const receivable = contact.type === 'customer'
  const money = (c: number) => formatMoney(c, business.currency)
  const balance = sumRemaining(items)
  const open = items.filter((i) => i.remainingCents > 0)
  const overdueCents = sumRemaining(open.filter((i) => isOverdue(i, today)))
  const overdue = overdueCents > 0
  const nextDue = open.map((i) => i.txn.dueDate).filter((d): d is string => !!d).sort()[0]
  const batches = groupPayments(payments)
  const reminder =
    receivable && balance > 0
      ? whatsappLink(reminderMessage({ name: contact.name, businessName: business.name, balanceCents: balance, currency: business.currency, dueDate: nextDue, overdue, overdueCents }), contact.phone, business.country)
      : undefined
  const hasPhone = !!whatsappNumber(contact.phone, business.country)

  async function undo(batchId: string) {
    try {
      await voidPayment(batchId)
      setConfirmBatch(undefined)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo anular')
    }
  }

  return (
    <>
      <section className="row-between">
        <Link to={receivable ? '/deudas' : '/deudas?t=pagar'} className="back" aria-label="Volver a deudas"><ChevronLeft size={24} strokeWidth={2} aria-hidden /></Link>
        <h1 className="grow">{contact.name}</h1>
      </section>

      <section className="card detail">
        <p className="muted">{receivable ? 'Te debe' : 'Le debes'}</p>
        <p className={`total ${balance === 0 ? '' : receivable ? 'pos' : 'neg'}`}>{money(balance)}</p>
        {overdue && <p className="warn"><TriangleAlert className="i-inline" aria-hidden /> Tiene deuda vencida</p>}
        {balance === 0 && <p className="muted">Sin saldo pendiente.</p>}
      </section>

      {balance > 0 && (
        <Link to={`/deudas/${contact.id}/abono`} className="btn sale">{receivable ? 'Registrar abono' : 'Registrar pago'}</Link>
      )}
      {reminder && (
        <>
          <a href={reminder} target="_blank" rel="noopener noreferrer" className="btn ghost">Enviar recordatorio por WhatsApp</a>
          {!hasPhone && <p className="muted">Este cliente no tiene teléfono: en WhatsApp elegirás a quién enviarlo. <Link to={`/clientes/${contact.id}`}>Agregar teléfono</Link></p>}
        </>
      )}

      <section className="card">
        <h2>{receivable ? 'Fiados' : 'Compras a crédito'}</h2>
        {items.length === 0 ? (
          <p className="empty-line">Todavía no tiene {receivable ? 'ventas fiadas' : 'gastos a crédito'}.</p>
        ) : (
          <ul className="moves">
            {[...items].reverse().map((i) => (
              <li key={i.txn.id} className="debt-row">
                <Link to={`/${receivable ? 'venta' : 'gasto'}/${i.txn.id}`} state={here} className="plain debt-title">{movementTitle(i.txn)}</Link>
                <small className="muted">{formatDay(dayKey(i.txn.date, business.timezone))}{i.txn.dueDate ? ` · límite ${formatDay(i.txn.dueDate)}` : ''}</small>
                <span className="stock">
                  <strong className="money">{money(i.txn.amountCents)}</strong>
                  {i.remainingCents === 0 ? <span className="badge ok">Pagada</span> : i.remainingCents < 0 ? <span className="badge low">{receivable ? 'Pagó' : 'Pagaste'} {money(-i.remainingCents)} de más</span> : isOverdue(i, today) ? <span className="badge out">Vencida · {receivable ? 'debe' : 'debes'} {money(i.remainingCents)}</span> : <span className="badge low">{receivable ? 'Debe' : 'Debes'} {money(i.remainingCents)}</span>}
                </span>
                {receivable && <Link to={`/venta/${i.txn.id}/comprobante`} state={here} className="small-link debt-receipt">Reenviar comprobante</Link>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {batches.length > 0 && (
        <section className="card">
          <h2>{receivable ? 'Abonos' : 'Pagos'}</h2>
          {error && <p className="error" role="alert">{error}</p>}
          <ul className="moves">
            {batches.map((b) => {
              const loose = orphans?.filter((o) => o.payment.batchId === b.batchId) ?? []
              const looseCents = loose.reduce((sum, o) => sum + o.payment.amountCents, 0)
              return (
              <li key={b.batchId} className="pay-row">
                <span>
                  {formatDateTime(b.date)}
                  <small className="muted"> · {METHOD_LABEL[b.method]}</small>
                  {looseCents > 0 && <><br /><small className="warn">{looseCents < b.amountCents ? `${money(looseCents)} son de` : 'Es de'} {loose[0].type === 'sale' ? 'una venta' : 'un gasto'} que se borró</small></>}
                </span>
                <strong className="money">{money(b.amountCents)}</strong>
                {confirmBatch === b.batchId ? (
                  <div className="pay-confirm">
                    <span>¿Anular este {receivable ? 'abono' : 'pago'}?</span>
                    <span className="inline-actions">
                      <button type="button" className="chip" onClick={() => setConfirmBatch(undefined)}>No</button>
                      <button type="button" className="chip del" onClick={() => void undo(b.batchId)}>Sí, anular</button>
                    </span>
                  </div>
                ) : editing?.batchId === b.batchId ? null : (
                  <div className="pay-actions">
                    <button type="button" className="chip" aria-label={`Editar ${receivable ? 'abono' : 'pago'} de ${money(b.amountCents)}`} onClick={() => setEditing({ batchId: b.batchId, date: toLocalInput(b.date), method: b.method, max: toLocalInput(new Date().toISOString()) })}>Editar</button>
                    <button type="button" className="chip" aria-label={`Anular ${receivable ? 'abono' : 'pago'} de ${money(b.amountCents)}`} onClick={() => { setEditing(undefined); setConfirmBatch(b.batchId) }}>Anular</button>
                  </div>
                )}
                {editing?.batchId === b.batchId && (
                  <div className="form payment-edit">
                    <label>Fecha y hora<DateInput time value={editing.date} max={editing.max} onChange={(e) => setEditing({ ...editing, date: e.target.value })} /></label>
                    <label>Forma de pago<select value={editing.method} onChange={(e) => setEditing({ ...editing, method: e.target.value as PaymentMethod })}>{METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></label>
                    <div className="quick">
                      <button type="button" className="btn ghost small" onClick={() => setEditing(undefined)}>Cancelar</button>
                      <button type="button" className="btn primary small" onClick={() => {
                        const when = fromLocalInput(editing.date)
                        if (!when) return setError('La fecha no es válida')
                        void editPayment(b.batchId, { date: when, method: editing.method }).then(() => { setEditing(undefined); setError('') }, (e) => setError(e instanceof Error ? e.message : 'No se pudo guardar'))
                      }}>Guardar</button>
                    </div>
                  </div>
                )}
              </li>
              )
            })}
          </ul>
        </section>
      )}
    </>
  )
}
