import { useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check } from 'lucide-react'
import { afterSaleMessage } from '../data/aftersale'
import { getContact } from '../data/contacts'
import { formatDay } from '../data/dates'
import { contactDebts } from '../data/debts'
import { updateJob, warrantyUntil, type JobItem } from '../data/jobs'
import { buildReceipt, receiptImageName, receiptText } from '../data/receipt'
import { whatsappLink } from '../data/reminder'
import { getItems } from '../data/transactions'
import type { Business, Transaction } from '../data/types'
import { QcList, Signature } from './JobClose'
import { receiptImage } from './documents'
import { WhatsAppImage } from './ShareFiles'

const STEPS = ['Revisión', 'Firma', 'Cobro', 'Recibo', 'Reseña'] as const

/**
 * «Entregar y cobrar»: revisión, firma, cobro, recibo y reseña, uno tras otro. Cada paso se puede brincar y nada se le
 * manda al cliente sin tocar su botón. `partial` es el panel para anotar solo una parte del pago.
 */
export default function JobDeliver({ business, item, customer, phone, today, money, step, onStep, onPay, partial, onClose, onFinish }: {
  business: Business; item: JobItem; customer: string; phone: string; today: string; money: (c: number) => string
  step: number; onStep: (step: number) => void; onPay: () => void; partial?: ReactNode; onClose: () => void; onFinish: () => void
}) {
  const { job } = item
  const owes = item.balanceCents > 0
  const [sent, setSent] = useState(false)
  const done = [!!job.qc?.length, !!job.signature, !owes, sent, !!job.reviewAsked]
  const last = step === STEPS.length - 1
  return (
    <section className="deliver" aria-label="Entregar y cobrar">
      <div className="row-between">
        <h3>Entregar y cobrar</h3>
        <button type="button" className="link" onClick={onClose}>Cerrar</button>
      </div>
      <ol className="deliver-steps">
        {STEPS.map((name, k) => (
          <li key={name}>
            <button type="button" className={k === step ? 'on' : done[k] ? 'done' : ''} aria-current={k === step ? 'step' : undefined} onClick={() => onStep(k)}>
              <span aria-hidden>{done[k] ? <Check /> : k + 1}</span>{name}
            </button>
          </li>
        ))}
      </ol>

      {step === 0 && <QcList item={item} />}
      {step === 1 && <Signature item={item} />}
      {step === 2 && (owes ? (
        <div className="stack">
          <p>Falta cobrar <strong className="money">{money(item.balanceCents)}</strong>.</p>
          <button type="button" className="btn sale" onClick={onPay}>Cobrar {money(item.balanceCents)}</button>
          {partial && (
            <details className="more-fold">
              <summary>Solo me dio una parte</summary>
              <div className="more-fold-body">{partial}</div>
            </details>
          )}
        </div>
      ) : <p className="notice ok">✓ Ya está pagado completo.</p>)}
      {step === 3 && (item.sale
        ? <ReceiptStep business={business} item={item} sale={item.sale} phone={phone} onSent={() => setSent(true)} />
        : <p className="notice">El recibo sale cuando anotes el cobro (paso 3).</p>)}
      {step === 4 && (
        <div className="stack">
          <p className="muted">{job.reviewAsked ? `Ya se la pediste el ${formatDay(job.reviewAsked)}.` : 'Si prefieres esperar a que lo use, brinca este paso: en 2 días te lo recordamos abajo de tus obras.'}</p>
          <a className="btn sale" href={whatsappLink(afterSaleMessage('review', { customer, title: item.title, business: business.name, reviewUrl: business.reviewUrl }), phone, business.country)} target="_blank" rel="noopener noreferrer" onClick={() => void updateJob(item.id, { reviewAsked: today })}>Pedirle una reseña por WhatsApp</a>
        </div>
      )}

      {last && owes && <p className="notice warn">Falta cobrar {money(item.balanceCents)}: la obra se queda en «Instalado» hasta que lo anotes.</p>}
      <div className="quick">
        <button type="button" className="btn ghost" disabled={step === 0} onClick={() => onStep(step - 1)}>← Atrás</button>
        {last
          ? <button type="button" className="btn primary" onClick={onFinish}>{!owes && job.stage === 'instalado' ? 'Terminar y liquidar' : 'Terminar'}</button>
          : <button type="button" className={`btn ${done[step] ? 'primary' : 'ghost'}`} onClick={() => onStep(step + 1)}>{done[step] ? 'Siguiente →' : 'Brincar →'}</button>}
      </div>
    </section>
  )
}

/** El comprobante con lo ya pagado y hasta cuándo cubre la garantía. */
function ReceiptStep({ business, item, sale, phone, onSent }: { business: Business; item: JobItem; sale: Transaction; phone: string; onSent: () => void }) {
  const { job } = item
  const [error, setError] = useState('')
  const data = useLiveQuery(async () => ({
    items: await getItems(sale.id),
    contact: sale.contactId ? await getContact(sale.contactId) : undefined,
    paidCents: sale.status === 'credit' && sale.contactId ? ((await contactDebts(sale.contactId)).find((d) => d.txn.id === sale.id)?.paidCents ?? 0) : 0,
  }), [sale.id, sale.status, sale.contactId])
  if (!data) return <p className="loading">Cargando…</p>
  const until = warrantyUntil(job)
  const receipt = buildReceipt({ business, sale, ...data, quote: item.quote, warrantyUntil: until })
  const text = receiptText(receipt)
  return (
    <div className="stack form">
      <label>Garantía en meses
        <input key={job.warrantyMonths ?? 0} defaultValue={job.warrantyMonths ?? ''} inputMode="numeric" placeholder="Ej. 12" onBlur={(e) => {
          const warrantyMonths = parseInt(e.target.value) || undefined
          if (warrantyMonths !== job.warrantyMonths) void updateJob(item.id, { warrantyMonths }).then(() => setError(''), (err) => setError(err instanceof Error ? err.message : 'No se pudo guardar'))
        }} />
        <small className="hint">{until ? `En el recibo sale que cubre hasta el ${formatDay(until)}.` : 'Si la pones, sale en el recibo hasta qué día cubre.'}</small>
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="stack" onClick={(e) => { if ((e.target as HTMLElement).closest('a, button')) onSent() }}>
        <WhatsAppImage title={`Comprobante ${receipt.folio}`} text={text} waLink={whatsappLink(text, phone, business.country)} image={async () => ({ blob: await receiptImage(receipt, business.logo), filename: receiptImageName(receipt) })} />
      </div>
    </div>
  )
}
