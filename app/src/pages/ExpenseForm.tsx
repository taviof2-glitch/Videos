import MoneyInput from '../ui/MoneyInput'
import { useLiveQuery } from 'dexie-react-hooks'
import { celebrate } from '../ui/celebrate'
import DateInput from '../ui/DateInput'
import { useEffect, useState } from 'react'
import { clearFormDraft, loadFormDraft, pick, saveFormDraft } from '../ui/formDraft'
import { Link, useNavigate, useParams, useLocation } from 'react-router-dom'
import { useBack } from '../ui/from'
import { isFutureDay } from '../data/dates'
import { ensureCategory, listCategories } from '../data/categories'
import { recentRepeats } from '../data/quick'
import { formatMoney } from '../data/money'
import { parseMoney } from '../data/money'
import { createExpense, getTransaction, updateExpense } from '../data/transactions'
import type { Business, PaymentMethod, Transaction } from '../data/types'
import ContactSelect from '../ui/ContactSelect'
import CreditFields from '../ui/CreditFields'
import JobSelect from '../ui/JobSelect'
import { METHODS, NEW_OPTION, endOfToday, fromLocalInput, resolveContactId, toLocalInput } from '../ui/forms'
import { ChevronLeft } from 'lucide-react'
import { REGISTRAR_GASTO } from '../ui/words'

/** S06: nuevo gasto (`/gasto/nuevo`) o edición (`/gasto/:id/editar`). */
export default function ExpenseForm({ business }: { business: Business }) {
  const { id } = useParams()
  // undefined = cargando, null = no existe
  const expense = useLiveQuery(async () => {
    if (!id) return undefined as Transaction | undefined
    const t = await getTransaction(id)
    return t && t.type === 'expense' ? t : null
  }, [id])
  const loading = id ? expense === undefined : false

  if (loading) return <p className="loading">Cargando…</p>
  if (id && !expense) {
    return (
      <section className="card">
        <h1>Gasto no encontrado</h1>
        <Link to="/balance" className="btn primary">Volver a movimientos</Link>
      </section>
    )
  }
  if (expense?.purchaseId) {
    return (
      <section className="card">
        <h1>Este gasto viene de una compra</h1>
        <p className="muted">Para cambiarlo, anula la compra y vuelve a registrarla.</p>
        <Link to={`/compras/${expense.purchaseId}`} className="btn primary">Ver la compra</Link>
      </section>
    )
  }
  return <Editor key={id ?? 'nuevo'} business={business} expense={expense ?? undefined} />
}

function Editor({ business, expense }: { business: Business; expense?: Transaction }) {
  const navigate = useNavigate()
  const back = useBack('/balance')
  const categories = useLiveQuery(() => listCategories(business.id, 'expense'), [business.id]) ?? []
  const repeats = useLiveQuery(() => recentRepeats(business.id, 'expense'), [business.id]) ?? []
  // Gasto nuevo a medias: si saliste sin guardar, sigue lo que llevabas.
  const [d0] = useState(() => (expense ? {} : loadFormDraft('gasto', business.id)))
  const [restored, setRestored] = useState(() => !expense && (pick(d0, 'amount', '') !== '' || pick(d0, 'concept', '') !== ''))
  const [amount, setAmount] = useState(expense ? (expense.amountCents / 100).toFixed(2) : pick(d0, 'amount', ''))
  const [concept, setConcept] = useState(expense?.concept ?? pick(d0, 'concept', ''))
  const [categoryId, setCategoryId] = useState(expense?.categoryId ?? pick(d0, 'categoryId', ''))
  const [newCategory, setNewCategory] = useState(pick(d0, 'newCategory', ''))
  const [method, setMethod] = useState<PaymentMethod>(expense?.paymentMethod ?? pick<PaymentMethod>(d0, 'method', 'cash'))
  const [contactId, setContactId] = useState(expense?.contactId ?? pick(d0, 'contactId', ''))
  const [newContact, setNewContact] = useState(pick(d0, 'newContact', ''))
  const [credit, setCredit] = useState(expense ? expense.status === 'credit' : pick(d0, 'credit', false))
  const [due, setDue] = useState(expense?.dueDate ?? pick(d0, 'due', ''))
  // Desde Obras («Registrar gasto para esta obra») llega con la obra elegida.
  const fromJob = (useLocation().state as { obra?: string } | null)?.obra
  const [jobId, setJobId] = useState(expense?.jobId ?? fromJob ?? pick(d0, 'jobId', ''))
  const [date, setDate] = useState(() => toLocalInput(expense?.date ?? new Date().toISOString()))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (expense || saving) return
    if (!amount.trim() && !concept.trim()) clearFormDraft('gasto', business.id)
    else saveFormDraft('gasto', business.id, { amount, concept, categoryId, newCategory, method, contactId, newContact, credit, due, jobId })
  }, [expense, saving, business.id, amount, concept, categoryId, newCategory, method, contactId, newContact, credit, due, jobId])
  function startOver() {
    clearFormDraft('gasto', business.id)
    setAmount(''); setConcept(''); setCategoryId(''); setNewCategory(''); setMethod('cash'); setContactId(''); setNewContact(''); setCredit(false); setDue(''); setJobId(fromJob ?? ''); setRestored(false); setError('')
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    const cents = parseMoney(amount)
    if (!cents) return setError('Escribe el monto del gasto')
    const when = fromLocalInput(date)
    if (!when) return setError('La fecha no es válida')
    if (isFutureDay(when, business.timezone)) return setError('La fecha no puede ser después de hoy')
    setSaving(true)
    try {
      let catId = categoryId
      if (categoryId === NEW_OPTION) catId = newCategory.trim() ? (await ensureCategory(business.id, 'expense', newCategory)).id : ''
      const supplier = await resolveContactId(business.id, 'supplier', contactId, newContact, setContactId)
      const input = { amountCents: cents, concept, categoryId: catId, paymentMethod: method, date: when, contactId: supplier, credit, dueDate: credit ? due : undefined, jobId }
      const saved = expense ? await updateExpense(expense.id, input) : await createExpense(business.id, input)
      celebrate(expense ? 'Cambios guardados' : 'Gasto registrado')
      if (!expense) clearFormDraft('gasto', business.id)
      navigate(`/gasto/${saved.id}`, { replace: true, state: back.state })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar')
      setSaving(false)
    }
  }

  return (
    <>
      <section className="row-between">
        <Link to={expense ? `/gasto/${expense.id}` : back.to} state={expense ? back.state : undefined} className="back" aria-label="Volver"><ChevronLeft size={24} strokeWidth={2} aria-hidden /></Link>
        <h1 className="grow">{expense ? 'Editar gasto' : REGISTRAR_GASTO}</h1>
      </section>
      {restored && <p className="draft-note" role="status">Sigues donde te quedaste. <button type="button" className="link" onClick={startOver}>Empezar de cero</button></p>}
      <form onSubmit={submit} className="card form" noValidate>
        {!expense && repeats.length > 0 && (
          <div className="repeat-row" role="group" aria-label="Repetir un gasto de siempre">
            <small className="muted">Repetir:</small>
            {repeats.map((r) => <button key={r.concept} type="button" className="chip" onClick={() => { setAmount((r.amountCents / 100).toFixed(2)); setConcept(r.concept); if (r.categoryId) setCategoryId(r.categoryId); if (r.paymentMethod) setMethod(r.paymentMethod) }}>{r.concept} · {formatMoney(r.amountCents, business.currency)}</button>)}
          </div>
        )}
        <label>
          Monto *
          <MoneyInput className="amount" value={amount} onChange={setAmount} placeholder="0.00" autoFocus={!expense} />
        </label>
        <label>
          Concepto
          <input value={concept} onChange={(e) => setConcept(e.target.value)} placeholder="Ej. Madera de pino" />
        </label>
        <label>
          Categoría
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Sin categoría</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
            <option value={NEW_OPTION}>+ Nueva categoría…</option>
          </select>
        </label>
        {categoryId === NEW_OPTION && (
          <label>
            Nombre de la nueva categoría
            <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="Ej. Materiales" autoFocus />
          </label>
        )}
        <CreditFields credit={credit} onCredit={setCredit} due={due} onDue={setDue} creditLabel="A crédito" contactWord="un proveedor" />
        {!credit && (
          <label>
            Método de pago
            <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              {METHODS.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
          </label>
        )}
        <ContactSelect businessId={business.id} type="supplier" value={contactId} onChange={setContactId} newName={newContact} onNewName={setNewContact} />
        <JobSelect businessId={business.id} value={jobId} onChange={setJobId} />
        <label>
          Fecha y hora
          <DateInput time max={endOfToday()} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn expense sticky-save" type="submit" disabled={saving}>
          {saving ? 'Guardando…' : expense ? 'Guardar cambios' : credit ? 'Registrar a crédito' : REGISTRAR_GASTO}
        </button>
      </form>
    </>
  )
}
