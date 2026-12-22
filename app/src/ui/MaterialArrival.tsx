import { useEffect, useRef, useState } from 'react'
import { formatMoney, parseMoney } from '../data/money'
import type { BuyLine } from '../data/purchaseList'
import { parseQuantity } from '../data/quantity'
import { applyTicket } from '../data/ticket'
import type { Business, PaymentMethod } from '../data/types'
import { explicar, METHODS } from './forms'
import JobSelect from './JobSelect'

type Row = { key: string; materialId: string; name: string; unit: string; on: boolean; qty: string; price: string }
export type ArrivalDone = { text: string; expenseId?: string }

const toInput = (c: number) => (c > 0 ? (c / 100).toFixed(2) : '')

/**
 * «Ya llegó» un pedido: se revisa lo que de verdad llegó (cantidad y precio pagado), se suma al taller, se guarda el
 * precio de ese proveedor y, si se quiere, se anota el gasto cargado a una obra. Todo en un solo guardado.
 */
export default function MaterialArrival({ business, supplier, lines, jobId = '', onClose, onDone }: {
  business: Business
  supplier: string
  lines: BuyLine[]
  /** La obra para la que es el pedido, si es de una sola. */
  jobId?: string
  onClose: () => void
  onDone: (d: ArrivalDone) => void
}) {
  const [rows, setRows] = useState<Row[]>(() => lines.map((l) => ({ key: l.key, materialId: l.materialId, name: l.name, unit: l.unit, on: true, qty: String(l.buy), price: toInput(l.priceCents) })))
  const [withExpense, setWithExpense] = useState(true)
  const [total, setTotal] = useState('')
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [job, setJob] = useState(jobId)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const sheet = useRef<HTMLFormElement>(null)
  useEffect(() => { sheet.current?.querySelector<HTMLElement>('input[inputmode]')?.focus() }, [])
  const money = (c: number) => formatMoney(c, business.currency)
  const set = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  const chosen = rows.filter((r) => r.on).map((r) => ({ ...r, q: parseQuantity(r.qty), c: r.price.trim() ? parseMoney(r.price) : 0 }))
  const sum = chosen.reduce((s, r) => s + Math.round((r.q ?? 0) * (r.c ?? 0)), 0)
  // Sin escribir otro total, el gasto es la suma de los renglones.
  const amount = total.trim() ? parseMoney(total) : sum

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (!chosen.length) return setError('Marca al menos una cosa que haya llegado')
    const bad = chosen.find((r) => !r.q || r.c === null)
    if (bad) return setError(`Revisa la cantidad y el precio de «${bad.name}»`)
    if (withExpense && !amount) return setError('Escribe cuánto pagaste, o quita la palomita del gasto')
    setBusy(true)
    try {
      const r = await applyTicket(business.id, {
        supplier, label: 'Material', checkUnits: true,
        lines: chosen.map((x) => ({ materialId: x.materialId, name: x.name, unit: x.unit, quantity: x.q ?? 0, unitCents: x.c ?? 0 })),
        ...(withExpense && amount && { expense: { amountCents: amount, method, jobId: job || undefined } }),
      })
      const n = r.updated + r.created
      const skipped = r.skipped.length ? ` No se ${r.skipped.length === 1 ? 'sumó' : 'sumaron'}: ${r.skipped.join(', ')} (el taller lo cuenta en otra unidad).` : ''
      const fresh = r.created ? ` ${r.created === 1 ? '1 era nuevo y quedó dado' : `${r.created} eran nuevos y quedaron dados`} de alta.` : ''
      const spent = r.expense ? ` Gasto de ${money(r.expense.amountCents)} anotado${job ? ' y cargado a la obra' : ''}.` : ''
      onDone({ text: n ? `Listo: ${n === 1 ? 'se sumó 1 material' : `se sumaron ${n} materiales`}${supplier ? ` de ${supplier}` : ''} al taller.${fresh}${skipped}${spent}` : `No se sumó nada al taller.${skipped}${spent}`, expenseId: r.expense?.id })
    } catch (err) {
      setError(explicar(err, 'guardar lo que llegó'))
      setBusy(false)
    }
  }

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Llegó el pedido" onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose() }} onKeyDown={(e) => { if (e.key === 'Escape' && !busy) onClose() }}>
      <form ref={sheet} className="sheet form arrival-sheet" onSubmit={(e) => void save(e)} noValidate>
        <h2>Llegó el pedido{supplier ? ` de ${supplier}` : ''}</h2>
        <p className="muted">Revisa lo que llegó y a cómo lo pagaste. Se suma a Material del taller y queda guardado el precio.</p>
        <ul className="ticket-lines">
          {rows.map((r) => (
            <li key={r.key} className={r.on ? '' : 'off'}>
              <label className="check"><input type="checkbox" checked={r.on} onChange={(e) => set(r.key, { on: e.target.checked })} /><span>{r.name}</span></label>
              {r.on && (
                <div className="two">
                  <label>Llegaron ({r.unit})<input value={r.qty} onChange={(e) => set(r.key, { qty: e.target.value })} inputMode="decimal" aria-label={`Cantidad de ${r.name}`} /></label>
                  <label>Precio c/u ($)<input value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} inputMode="decimal" placeholder="0.00" aria-label={`Precio de ${r.name}`} /></label>
                </div>
              )}
            </li>
          ))}
        </ul>
        <label className="check"><input type="checkbox" checked={withExpense} onChange={(e) => setWithExpense(e.target.checked)} /><span>Anotar el gasto{amount ? <> de <strong className="money">{money(amount)}</strong></> : ''}</span></label>
        {withExpense && (
          <>
            <div className="two">
              <label>Total que pagaste ($)<input value={total} onChange={(e) => setTotal(e.target.value)} inputMode="decimal" placeholder={sum ? (sum / 100).toFixed(2) : '0.00'} /></label>
              <label>Cómo pagaste<select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>{METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></label>
            </div>
            <JobSelect businessId={business.id} value={job} onChange={setJob} />
          </>
        )}
        {error && <p className="notice bad" role="alert">{error}</p>}
        <div className="quick">
          <button type="button" className="btn ghost" disabled={busy} onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Sumar al taller'}</button>
        </div>
      </form>
    </div>
  )
}
