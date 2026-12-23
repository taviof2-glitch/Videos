import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { Camera, PackagePlus, Pencil } from 'lucide-react'
import { listContacts } from '../data/contacts'
import { listMaterials } from '../data/materials'
import { formatMoney, parseMoney } from '../data/money'
import type { BuyLine } from '../data/purchaseList'
import { sameUnit } from '../data/quantity'
import { alike, changeShop, readShop, type ShopLine } from '../data/shoppingNotes'
import { applyTicket } from '../data/ticket'
import type { Business, PaymentMethod } from '../data/types'
import { useCan } from './actor'
import { explicar, METHODS } from './forms'
import JobSelect from './JobSelect'
import MaterialArrival from './MaterialArrival'
import TicketReader from './TicketReader'
import { useAtras } from './useAtras'

/** Todos dicen lo mismo → eso; si no, vacío. */
const shared = (list: (string | undefined)[]) => (new Set(list).size === 1 && list[0]) || ''

/** Lo apuntado como renglones de «Ya llegó». Si en el taller hay uno solo que es el mismo, se suma a ese (se ve su nombre y se puede quitar). */
function toRows(lines: ShopLine[], business: Business): BuyLine[] {
  const materials = listMaterials(business)
  return lines.map((l) => {
    const r = readShop(l.text)
    const unit = r.unit ?? 'piezas'
    const same = alike(l.text, materials)
    const m = same.length === 1 && (!r.unit || sameUnit(same[0].unit, unit)) ? same[0] : undefined
    const name = r.unit === 'hojas' && !/^(hoja|tablero)/i.test(r.name) ? `Hoja ${r.name}` : r.name
    return { key: l.id, name: m?.name ?? name.charAt(0).toUpperCase() + name.slice(1), unit: m?.unit ?? unit, need: 0, have: m?.stock ?? 0, buy: r.qty ?? 1, materialId: m?.id ?? '', supplier: l.supplier ?? '', priceCents: 0, jobs: [] }
  })
}

/** «Ya lo compré»: anotar el gasto de lo palomeado por los caminos de siempre (foto del ticket, el total, o con cantidades y al taller). */
export default function ShoppingBought({ business, lines, onClose, onDone }: { business: Business; lines: ShopLine[]; onClose: () => void; onDone: (text: string, expenseId?: string) => void }) {
  const can = useCan()
  const [mode, setMode] = useState<'menu' | 'ticket' | 'total' | 'rows'>('menu')
  const canRead = import.meta.env.VITE_SYNC !== 'off'
  // Lo que se estaba anotando al abrir: si mientras tanto se palomea otra cosa, no entra en este gasto.
  const [mine] = useState(lines)
  const jobId = shared(mine.map((l) => l.jobId)), supplier = shared(mine.map((l) => l.supplier))
  useAtras(true, onClose)
  const finish = (text: string, expenseId?: string) => {
    void changeShop(mine.map((l) => l.id), expenseId ? { expenseId } : { noExpense: true }).then(() => onDone(text, expenseId), () => onDone(text, expenseId))
  }
  if (mode === 'rows') return <MaterialArrival business={business} supplier={supplier} lines={toRows(mine, business)} jobId={jobId} onClose={() => setMode('menu')} onDone={(d) => finish(d.text, d.expenseId)} />
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Anotar el gasto" onClick={(e) => { if (e.target === e.currentTarget && mode === 'menu') onClose() }} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <div className="sheet shop-sheet">
        <h2>Anotar el gasto</h2>
        <p className="muted shop-what">{mine.map((l) => l.text).join(' · ')}</p>
        {mode === 'menu' && (
          <>
            <button type="button" className="btn primary" onClick={() => setMode('total')}><Pencil aria-hidden /> Solo el total</button>
            {canRead && <button type="button" className="btn ghost" onClick={() => setMode('ticket')}><Camera aria-hidden /> Foto del ticket</button>}
            {can('inventory') && <button type="button" className="btn ghost" onClick={() => setMode('rows')}><PackagePlus aria-hidden /> Con cantidades, y sumarlo al taller</button>}
            <button type="button" className="btn ghost" onClick={onClose}>Luego</button>
          </>
        )}
        {mode === 'ticket' && <TicketReader business={business} forJob={jobId} onClose={() => setMode('menu')} onDone={finish} />}
        {mode === 'total' && <Total business={business} lines={mine} job={jobId} place={supplier} onBack={() => setMode('menu')} onDone={finish} />}
      </div>
    </div>
  )
}

function Total({ business, lines, job: job0, place, onBack, onDone }: { business: Business; lines: ShopLine[]; job: string; place: string; onBack: () => void; onDone: (text: string, expenseId?: string) => void }) {
  const suppliers = useLiveQuery(() => listContacts(business.id, 'supplier'), [business.id]) ?? []
  const [amount, setAmount] = useState('')
  const [supplier, setSupplier] = useState(place)
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [job, setJob] = useState(job0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const first = useRef<HTMLInputElement>(null)
  useEffect(() => first.current?.focus(), [])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const cents = parseMoney(amount)
    if (!cents || cents <= 0) return setError('Escribe cuánto gastaste')
    setError('')
    setBusy(true)
    try {
      const what = lines.map((l) => l.text).join(', ')
      const r = await applyTicket(business.id, { supplier, label: `Material (${what.length > 80 ? `${what.slice(0, 79)}…` : what})`, lines: [], expense: { amountCents: cents, method, jobId: job || undefined } })
      onDone(`Gasto de ${formatMoney(cents, business.currency)} anotado${job ? ' y cargado a la obra' : ''}.`, r.expense?.id)
    } catch (err) {
      setError(explicar(err, 'guardar el gasto'))
      setBusy(false)
    }
  }

  return (
    <form className="form" onSubmit={(e) => void save(e)} noValidate>
      <label>Total que pagaste ($)<input ref={first} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0.00" /></label>
      <div className="two">
        <label>Dónde lo compraste<input value={supplier} onChange={(e) => setSupplier(e.target.value)} list="shop-places" /><small className="hint">Opcional</small></label>
        <label>Cómo pagaste<select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>{METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></label>
      </div>
      <datalist id="shop-places">{suppliers.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      <JobSelect businessId={business.id} value={job} onChange={setJob} />
      {error && <p className="notice bad" role="alert">{error}</p>}
      <div className="quick">
        <button type="button" className="btn ghost" disabled={busy} onClick={onBack}>Atrás</button>
        <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar gasto'}</button>
      </div>
    </form>
  )
}
