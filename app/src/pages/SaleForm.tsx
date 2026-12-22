import MoneyInput from '../ui/MoneyInput'
import { useLiveQuery } from 'dexie-react-hooks'
import { celebrate } from '../ui/celebrate'
import { recentRepeats } from '../data/quick'
import DateInput from '../ui/DateInput'
import { useActor } from '../ui/actor'
import { notifyNewJob, notifySale } from '../ui/jobNotify'
import { useEffect, useState } from 'react'
import { clearFormDraft, loadFormDraft, pick, saveFormDraft } from '../ui/formDraft'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useBack } from '../ui/from'
import { isFutureDay } from '../data/dates'
import { formatMoney, parseMoney } from '../data/money'
import { findByCode, listProducts } from '../data/products'
import { optionKey, productOptions, toOption, type ProductOption } from '../ui/productOptions'
import { formatQuantity, parseQuantity } from '../data/quantity'
import { startJob } from '../data/jobs'
import { autoConcept, createSale, getItems, getTransaction, lineNet, updateSale, type ItemInput } from '../data/transactions'
import type { Business, PaymentMethod, Transaction, TransactionItem } from '../data/types'
import ContactSelect from '../ui/ContactSelect'
import CreditFields from '../ui/CreditFields'
import { AdvanceField, QuickPayment } from '../ui/AdvanceField'
import { contactDebts } from '../data/debts'
import { METHODS, endOfToday, fromLocalInput, resolveContactId, toLocalInput } from '../ui/forms'
import { ChevronLeft, Mic, TriangleAlert } from 'lucide-react'
import { REGISTRAR_VENTA } from '../ui/words'
import VoiceSale from '../ui/VoiceSale'

type Line = { key: string; productId?: string; variantId?: string; name: string; qty: string; price: string; unitCostCents?: number; discountCents?: number }

const centsToInput = (c: number) => (c ? (c / 100).toFixed(2) : '')

/** S04: nueva venta (`/venta/nueva`) o edición (`/venta/:id/editar`). */
export default function SaleForm({ business }: { business: Business }) {
  const { id } = useParams()
  // undefined = cargando, null = no existe
  const data = useLiveQuery(async () => {
    if (!id) return { sale: undefined, items: [] as TransactionItem[] }
    const sale = await getTransaction(id)
    return sale && sale.type === 'sale' ? { sale, items: await getItems(id) } : null
  }, [id])

  if (data === undefined) return <p className="loading">Cargando…</p>
  if (data === null) {
    return (
      <section className="card">
        <h1>Venta no encontrada</h1>
        <Link to="/balance" className="btn primary">Volver a movimientos</Link>
      </section>
    )
  }
  if (data.sale?.orderId) {
    return (
      <section className="card">
        <h1>Esta venta viene de un pedido</h1>
        <p className="muted">Para cambiarla, edita o cancela el pedido desde Pedidos.</p>
        <Link to={`/pedidos/${data.sale.orderId}`} className="btn primary">Ver el pedido</Link>
      </section>
    )
  }
  return <Editor key={id ?? 'nueva'} business={business} sale={data.sale} oldItems={data.items} />
}

function Editor({ business, sale, oldItems }: { business: Business; sale?: Transaction; oldItems: TransactionItem[] }) {
  const navigate = useNavigate()
  const back = useBack('/balance')
  const actor = useActor()
  const repeats = useLiveQuery(() => recentRepeats(business.id, 'sale'), [business.id]) ?? []
  // Venta nueva a medias: si saliste sin guardar, sigue lo que llevabas.
  const [d0] = useState(() => (sale ? {} : loadFormDraft('venta', business.id)))
  const [restored, setRestored] = useState(() => !sale && (pick(d0, 'amount', '') !== '' || pick(d0, 'concept', '') !== '' || pick<Line[]>(d0, 'lines', []).length > 0))
  const [mode, setMode] = useState<'quick' | 'cart' | 'voice'>(oldItems.length > 0 ? 'cart' : pick<string>(d0, 'mode', 'quick') === 'cart' ? 'cart' : 'quick')
  const [amount, setAmount] = useState(sale && oldItems.length === 0 ? centsToInput(sale.amountCents) : pick(d0, 'amount', ''))
  // En ventas con productos solo se rellena si el concepto lo escribió el usuario (no el automático),
  // para que el automático siga a los productos al editar.
  const [concept, setConcept] = useState(sale && sale.concept !== autoConcept(oldItems) ? sale.concept : pick(d0, 'concept', ''))
  const [lines, setLines] = useState<Line[]>(
    !sale ? pick<Line[]>(d0, 'lines', []).filter((l) => l && typeof l.key === 'string' && typeof l.name === 'string' && typeof l.qty === 'string' && typeof l.price === 'string') : oldItems.map((i) => ({
      key: i.id,
      productId: i.productId,
      variantId: i.variantId,
      name: i.name,
      qty: String(i.quantity),
      price: centsToInput(i.unitPriceCents),
      unitCostCents: i.unitCostCents,
      discountCents: i.discountCents,
    })),
  )
  const [search, setSearch] = useState('')
  const [method, setMethod] = useState<PaymentMethod>(sale?.paymentMethod ?? pick<PaymentMethod>(d0, 'method', 'cash'))
  const [contactId, setContactId] = useState(sale?.contactId ?? pick(d0, 'contactId', ''))
  const [newContact, setNewContact] = useState(pick(d0, 'newContact', ''))
  const [credit, setCredit] = useState(sale ? sale.status === 'credit' : pick(d0, 'credit', false))
  const [due, setDue] = useState(sale?.dueDate ?? pick(d0, 'due', ''))
  // Anticipo al registrar un fiado nuevo (se guarda como abono de esta venta).
  const [advance, setAdvance] = useState(pick(d0, 'advance', ''))
  const debt = useLiveQuery(async () => (sale?.status === 'credit' && sale.contactId ? ((await contactDebts(sale.contactId)).find((i) => i.txn.id === sale.id) ?? null) : null), [sale?.id, sale?.status, sale?.contactId])
  // Casi todo lo fiado es un encargo que aún no se entrega: por defecto se sigue en Obras.
  // Fiado: por defecto sí; de contado (ya pagado pero sin entregar), solo si se marca.
  const [asJobPick, setAsJob] = useState<boolean>()
  const asJob = asJobPick ?? credit
  const [date, setDate] = useState(() => toLocalInput(sale?.date ?? new Date().toISOString()))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (sale || saving) return
    if (!amount.trim() && !concept.trim() && lines.length === 0) clearFormDraft('venta', business.id)
    else saveFormDraft('venta', business.id, { mode, amount, concept, lines, method, contactId, newContact, credit, due, advance })
  }, [sale, saving, business.id, mode, amount, concept, lines, method, contactId, newContact, credit, due, advance])
  function startOver() {
    clearFormDraft('venta', business.id)
    setMode('quick'); setAmount(''); setConcept(''); setLines([]); setMethod('cash'); setContactId(''); setNewContact(''); setCredit(false); setDue(''); setAdvance(''); setRestored(false); setError('')
  }

  const products = useLiveQuery(() => listProducts(business.id), [business.id]) ?? []
  const matches = useLiveQuery(() => listProducts(business.id, { search }), [business.id, search]) ?? []
  const money = (c: number) => formatMoney(c, business.currency)

  // Al editar, lo que ya se había descontado de cada producto vuelve a estar disponible.
  const returned = new Map<string, number>()
  for (const i of oldItems) if (i.productId) returned.set(optionKey(i.productId, i.variantId), (returned.get(optionKey(i.productId, i.variantId)) ?? 0) + i.quantity)
  const options = productOptions(products)
  const stockOf = (l: Line) => {
    if (!l.productId) return undefined
    const o = options.find((x) => x.key === optionKey(l.productId!, l.variantId))
    return o && !o.madeToOrder ? o.stock + (returned.get(o.key) ?? 0) : undefined
  }

  function addProduct(o: ProductOption) {
    setLines((prev) => {
      const same = prev.find((l) => l.productId && optionKey(l.productId, l.variantId) === o.key)
      if (same) return prev.map((l) => (l === same ? { ...l, qty: String((parseQuantity(l.qty) ?? 0) + 1) } : l))
      return [...prev, { key: crypto.randomUUID(), productId: o.productId, variantId: o.variantId, name: o.name, qty: '1', price: centsToInput(o.priceCents) }]
    })
    setSearch('')
  }

  // Enter en el buscador: un lector de código de barras "teclea" el código y pulsa Enter.
  async function onSearchEnter(e: React.KeyboardEvent) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const code = await findByCode(business.id, search)
    // un producto con variantes leído por su código general: se muestran sus variantes para elegir
    if (code && (!code.product.hasVariants || code.variant)) return addProduct(toOption(code.product, code.variant))
    if (code) return setSearch(code.product.name)
    const found = productOptions(matches, search)
    if (found.length === 1) addProduct(found[0])
  }

  const parsed = lines.map((l) => ({ qty: parseQuantity(l.qty), price: l.price.trim() ? parseMoney(l.price) : 0 }))
  const total = lines.reduce((sum, _l, i) => {
    const { qty, price } = parsed[i]
    return qty && price !== null ? sum + lineNet({ quantity: qty, unitPriceCents: price, discountCents: lines[i].discountCents }) : sum
  }, 0)

  const saleTotal = mode === 'quick' ? (parseMoney(amount) ?? 0) : total

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    let input
    if (mode === 'quick') {
      const cents = parseMoney(amount)
      if (!cents) return setError('Escribe el monto de la venta')
      input = { amountCents: cents, concept }
    } else {
      if (lines.length === 0) return setError('Agrega al menos un producto')
      const items: ItemInput[] = []
      for (let i = 0; i < lines.length; i++) {
        const { qty, price } = parsed[i]
        if (!qty) return setError(`La cantidad de "${lines[i].name}" debe ser mayor que cero`)
        if (price === null) return setError(`El precio de "${lines[i].name}" no es válido`)
        items.push({ productId: lines[i].productId, variantId: lines[i].variantId, name: lines[i].name, quantity: qty, unitPriceCents: price, unitCostCents: lines[i].unitCostCents, discountCents: lines[i].discountCents })
      }
      input = { items, concept }
    }
    const when = fromLocalInput(date)
    if (!when) return setError('La fecha no es válida')
    if (isFutureDay(when, business.timezone)) return setError('La fecha no puede ser después de hoy')
    const advanceCents = !sale && credit && advance.trim() ? parseMoney(advance) : 0
    if (advanceCents === null || advanceCents < 0) return setError('El anticipo no es válido')
    if (advanceCents > saleTotal) return setError(`El anticipo no puede pasar del total (${money(saleTotal)})`)

    setSaving(true)
    try {
      const customer = await resolveContactId(business.id, 'customer', contactId, newContact, setContactId)
      const full = { ...input, paymentMethod: method, date: when, contactId: customer, credit, dueDate: credit ? due : undefined }
      const saved = sale ? await updateSale(sale.id, full) : await createSale(business.id, { ...full, advanceCents })
      if (!sale) clearFormDraft('venta', business.id)
      if (!sale) void notifySale(business, saved.id, actor)
      if (!sale && asJob) {
        // La venta ya quedó guardada: si no se pudo pasar a obra, no se regresa al formulario (al reintentar se duplicaría). Sale en Obras como pendiente.
        await startJob(saved.id).then((jobId) => { void notifyNewJob(business.id, jobId, actor) }, () => undefined)
      }
      // Una venta nueva abre el comprobante (S05); al editar se vuelve al detalle.
      if (sale) { celebrate('Cambios guardados'); navigate(`/venta/${saved.id}`, { replace: true, state: back.state }) }
      else { celebrate('Venta registrada'); navigate(`/venta/${saved.id}/comprobante`, { replace: true, state: { nueva: true, ...back.state } }) }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar')
      setSaving(false)
    }
  }

  return (
    <>
      <section className="row-between">
        <Link to={sale ? `/venta/${sale.id}` : back.to} state={sale ? back.state : undefined} className="back" aria-label="Volver"><ChevronLeft size={24} strokeWidth={2} aria-hidden /></Link>
        <h1 className="grow">{sale ? 'Editar venta' : REGISTRAR_VENTA}</h1>
      </section>

      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'quick'} className={`tab-btn ${mode === 'quick' ? 'on' : ''}`} onClick={() => setMode('quick')}>
          Venta rápida
        </button>
        <button type="button" role="tab" aria-selected={mode === 'cart'} className={`tab-btn ${mode === 'cart' ? 'on' : ''}`} onClick={() => setMode('cart')}>
          Con productos
        </button>
        {!sale && import.meta.env.VITE_SYNC !== 'off' && (
          <button type="button" role="tab" aria-selected={mode === 'voice'} className={`tab-btn ${mode === 'voice' ? 'on' : ''}`} onClick={() => setMode('voice')}>
            <Mic className="i-inline" aria-hidden /> Dictar
          </button>
        )}
      </div>

      {restored && mode !== 'voice' && <p className="draft-note" role="status">Sigues donde te quedaste. <button type="button" className="link" onClick={startOver}>Empezar de cero</button></p>}
      {mode === 'voice' ? <VoiceSale business={business} /> : (
      <form onSubmit={submit} className="card form" noValidate>
        {mode === 'quick' ? (
          <>
            {!sale && repeats.length > 0 && (
              <div className="repeat-row" role="group" aria-label="Repetir una venta de siempre">
                <small className="muted">Repetir:</small>
                {repeats.map((r) => <button key={r.concept} type="button" className="chip" onClick={() => { setAmount((r.amountCents / 100).toFixed(2)); setConcept(r.concept) }}>{r.concept} · {money(r.amountCents)}</button>)}
              </div>
            )}
            <label>
              Monto *
              <MoneyInput className="amount" value={amount} onChange={setAmount} placeholder="0.00" autoFocus={!sale} />
            </label>
            <label>
              Concepto
              <input value={concept} onChange={(e) => setConcept(e.target.value)} placeholder="Ej. Reparación de puerta" />
            </label>
          </>
        ) : (
          <>
            <label>
              Agregar producto
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => void onSearchEnter(e)}
                placeholder="Buscar por nombre o código"
                autoFocus={!sale}
              />
            </label>
            {products.length === 0 && (
              <p className="muted">Aún no tienes productos. <Link to="/inventario/nuevo">Crea uno</Link> o usa la venta rápida.</p>
            )}
            {search.trim() && (
              <ul className="picker">
                {matches.length === 0 && <li className="muted">Ningún producto coincide.</li>}
                {productOptions(matches, search).slice(0, 8).map((o) => (
                  <li key={o.key}>
                    <button type="button" onClick={() => addProduct(o)}>
                      <span>{o.label}</span>
                      <small className="muted">{money(o.priceCents)} · {o.madeToOrder ? 'sobre pedido' : `${formatQuantity(o.stock)} disp.`}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {lines.length > 0 && (
              <ul className="cart">
                {lines.map((l, i) => {
                  const available = stockOf(l)
                  const qty = parsed[i].qty
                  return (
                    <li key={l.key}>
                      <div className="row-between">
                        <strong>{l.name}</strong>
                        <button type="button" className="photo-remove static" aria-label={`Quitar ${l.name}`} onClick={() => setLines(lines.filter((x) => x !== l))}>×</button>
                      </div>
                      <div className="two">
                        <label>
                          Cantidad
                          <input value={l.qty} onChange={(e) => setLines(lines.map((x) => (x === l ? { ...x, qty: e.target.value } : x)))} inputMode="decimal" aria-label={`Cantidad de ${l.name}`} />
                        </label>
                        <label>
                          Precio
                          <input value={l.price} onChange={(e) => setLines(lines.map((x) => (x === l ? { ...x, price: e.target.value } : x)))} inputMode="decimal" aria-label={`Precio de ${l.name}`} />
                        </label>
                      </div>
                      {l.discountCents ? (
                        <p className="warn">
                          Descuento de {money(l.discountCents)} (venía de una cotización).{' '}
                          <button type="button" className="link" onClick={() => setLines(lines.map((x) => (x === l ? { ...x, discountCents: undefined } : x)))}>Quitar</button>
                        </p>
                      ) : null}
                      {available !== undefined && qty !== null && qty > available && (
                        <p className="warn"><TriangleAlert className="i-inline" aria-hidden /> Solo hay {formatQuantity(Math.max(available, 0))} en inventario. Puedes guardar igual.</p>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            <label>
              Concepto (opcional)
              <input value={concept} onChange={(e) => setConcept(e.target.value)} placeholder="Si lo dejas vacío se usan los productos" />
            </label>
            <p className="total-line">Total <strong>{money(total)}</strong></p>
          </>
        )}

        <CreditFields credit={credit} onCredit={setCredit} due={due} onDue={setDue} creditLabel="Fiado" contactWord="un cliente" />
        {!sale && <label className="check"><input type="checkbox" checked={asJob} onChange={(e) => setAsJob(e.target.checked)} /><span>{credit ? 'Es un encargo: seguirlo en Obras hasta entregarlo' : 'Ya pagado pero falta entregarlo: seguirlo en Obras'}</span></label>}
        {!sale && credit && saleTotal > 0 && (
          <AdvanceField label="Anticipo recibido ahora" totalCents={saleTotal} value={advance} onChange={setAdvance} currency={business.currency} allowNone />
        )}
        {(!credit || (!sale && advance.trim() !== '' && parseMoney(advance))) && (
          <label>
            {credit ? 'Método del anticipo' : 'Método de pago'}
            <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              {METHODS.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
          </label>
        )}
        <ContactSelect businessId={business.id} type="customer" value={contactId} onChange={setContactId} newName={newContact} onNewName={setNewContact} />
        <label>
          Fecha y hora
          <DateInput time max={endOfToday()} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>

        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn sale sticky-save" type="submit" disabled={saving}>
          {saving ? 'Guardando…' : sale ? 'Guardar cambios' : credit ? 'Registrar fiado' : mode === 'cart' ? `Cobrar ${money(total)}` : REGISTRAR_VENTA}
        </button>
      </form>
      )}
      {sale?.status === 'credit' && sale.contactId && debt && (
        <QuickPayment business={business} contactId={sale.contactId} transactionId={sale.id} totalCents={sale.amountCents} paidCents={debt.paidCents} remainingCents={debt.remainingCents} currency={business.currency} />
      )}
    </>
  )
}
