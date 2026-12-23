import { RefPhotoField, useRefs } from '../ui/RefPhoto'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { STAGE_LABEL, startJob } from '../data/jobs'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { listCategories } from '../data/categories'
import { getContact } from '../data/contacts'
import { contactDebts, isOverdue, overpaidCents } from '../data/debts'
import { formatDay } from '../data/dates'
import { formatMoney } from '../data/money'
import { formatQuantity } from '../data/quantity'
import { docNumber } from '../data/folio'
import { getItems, getTransaction, invoiceLocked, lineNet, payrollHome, quoteOfSale, saleProfit, voidTransaction } from '../data/transactions'
import type { Business, Transaction } from '../data/types'
import { db } from '../data/db'
import { useActor, useCan } from '../ui/actor'
import { notifyNewJob } from '../ui/jobNotify'
import { METHOD_LABEL, formatDateTime, movementTitle } from '../ui/forms'
import { Hammer, Inbox, Pencil, ReceiptText, ShoppingCart, Wallet } from 'lucide-react'
import BackLink from '../ui/BackLink'
import { useBack } from '../ui/from'
import { useToday } from '../ui/useToday'
import { QuickPayment } from '../ui/AdvanceField'
import Overpaid from '../ui/Overpaid'
import SaleMismatch from '../ui/SaleMismatch'

// La confirmación de borrar sale al final de la pantalla: al abrirla se lleva al centro para que no quede escondida.
const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'center' })

/** S07: detalle de una venta o gasto, con editar y borrar. */
export default function MovementDetail({ business, type }: { business: Business; type: Transaction['type'] }) {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const back = useBack('/balance')
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const [cobro, setCobro] = useState<{ paidCents: number; restCents: number; first: boolean }>()
  const today = useToday(business.timezone)
  // undefined = cargando, null = no existe
  const t = useLiveQuery(async () => {
    const x = await getTransaction(id)
    return x && x.type === type ? x : null
  }, [id, type])
  const can = useCan()
  const actor = useActor()
  const who = useLiveQuery(async () => (t?.createdBy ? ((await db.employee.get(t.createdBy)) ?? null) : null), [t?.createdBy])
  const items = useLiveQuery(() => getItems(id), [id]) ?? []
  const refs = useRefs(business.id)
  const contact = useLiveQuery(async () => (t?.contactId ? ((await getContact(t.contactId)) ?? null) : null), [t?.contactId])
  const categories = useLiveQuery(() => listCategories(business.id, 'expense'), [business.id]) ?? []
  const debt = useLiveQuery(async () => {
    if (!t || t.status !== 'credit' || !t.contactId) return null
    return (await contactDebts(t.contactId)).find((i) => i.txn.id === t.id) ?? null
  }, [t?.id, t?.status, t?.contactId])

  const over = useLiveQuery(async () => (t ? overpaidCents(t) : 0), [t?.id, t?.status, t?.amountCents])
  const quote = useLiveQuery(async () => (t?.type === 'sale' ? ((await quoteOfSale(t)) ?? null) : null), [t?.id, t?.type])

  if (t === undefined) return <p className="loading">Cargando…</p>
  // La obra de una venta que salió de una cotización vive en la cotización.
  const job = quote?.job ?? t?.job
  if (t === null) {
    return (
      <section className="card">
        <h1>Movimiento no encontrado</h1>
        <p className="muted">Puede que se haya borrado.</p>
        <Link to="/balance" className="btn primary">Volver a movimientos</Link>
      </section>
    )
  }

  const isSale = t.type === 'sale'
  const category = categories.find((c) => c.id === t.categoryId)
  const productCount = items.filter((i) => i.productId).length
  const money = (c: number) => formatMoney(c, business.currency)
  const invoiced = invoiceLocked(t)
  const payroll = payrollHome(t)
  // Un solo botón principal: cobrar (o pagar) mientras se deba algo; si no, mandar el comprobante.
  const owes = !!debt && debt.remainingCents > 0
  const receiptLink = `/venta/${t.id}/comprobante`
  const toJob = () => void startJob(t.id).then((jobId) => { void notifyNewJob(business.id, jobId, actor); navigate(`/obras?abrir=${jobId}`) }, (e) => setError(e instanceof Error ? e.message : 'No se pudo guardar'))

  async function remove() {
    try {
      await voidTransaction(id)
      navigate(back.to, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo borrar')
    }
  }

  return (
    <>
      <section className="row-between">
        <BackLink />
        <h1 className="grow">{isSale ? 'Venta' : 'Gasto'}</h1>
      </section>

      <section className="card detail">
        {isSale && <RefPhotoField id={t.id} r={refs.get(t.id)} />}
        <p className="muted">{movementTitle(t, category?.name)}</p>
        <p className={`total ${isSale ? 'pos' : 'neg'}`}>{isSale ? '+' : '−'}{money(t.amountCents)}</p>
        <dl>
          <dt>Fecha</dt><dd>{formatDateTime(t.date)}</dd>
          {t.status === 'paid' && (<><dt>Método de pago</dt><dd>{METHOD_LABEL[t.paymentMethod]}</dd></>)}
          {t.status === 'credit' && (<><dt>Pago</dt><dd>{isSale ? 'Fiado' : 'A crédito'}</dd></>)}
          {debt && (
            <>
              <dt>{isSale ? 'Abonado' : 'Pagado'}</dt><dd>{money(debt.paidCents)}</dd>
              <dt>Saldo pendiente</dt><dd><strong className={debt.remainingCents > 0 ? 'neg' : 'pos'}>{debt.remainingCents > 0 ? money(debt.remainingCents) : 'Saldada'}</strong></dd>
              {t.dueDate && (<><dt>Fecha límite</dt><dd>{formatDay(t.dueDate)}{isOverdue(debt, today) && <span className="badge out"> Vencida</span>}</dd></>)}
            </>
          )}
          {contact && (<><dt>{isSale ? 'Cliente' : 'Proveedor'}</dt><dd>{contact.name}</dd></>)}
          {category && (<><dt>Categoría</dt><dd>{category.name}</dd></>)}
          {isSale && productCount > 0 && can('balance') && (<><dt>Ganancia de productos</dt><dd>{money(saleProfit(items))}</dd></>)}
          {t.createdBy && (<><dt>Registró</dt><dd>{who?.name ?? '…'}</dd></>)}
        </dl>
      </section>

      {items.length > 0 && (
        <section className="card">
          <h2>Productos</h2>
          <ul className="moves">
            {items.map((i) => (
              <li key={i.id}>
                <span>{formatQuantity(i.quantity)} × {i.name}<small className="muted"> · {money(i.unitPriceCents)}{i.discountCents ? ` · desc. −${money(i.discountCents)}` : ''}</small></span>
                <strong>{money(lineNet(i))}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      {isSale && t.status === 'credit' && t.contactId && debt && (
        <QuickPayment main business={business} contactId={t.contactId} transactionId={t.id} totalCents={t.amountCents} paidCents={debt.paidCents} remainingCents={debt.remainingCents} currency={business.currency} askedCents={quote?.advanceCents} onDone={setCobro} />
      )}
      {cobro && <p className="notice ok" role="status">✓ {cobro.restCents > 0 ? `${cobro.first ? 'Anticipo' : 'Abono'} de ${money(cobro.paidCents)} registrado · falta ${money(cobro.restCents)}` : `${money(cobro.paidCents)} cobrados: ya quedó liquidada`}. <Link to={receiptLink} state={back.state} className="link">Mandar recibo</Link></p>}
      <Overpaid business={business} sale={t} overCents={over} quote={quote ?? undefined} />
      {isSale && quote && <SaleMismatch business={business} quote={quote} sale={t} />}
      {isSale && !owes && <Link to={receiptLink} state={back.state} className="btn primary">Enviar comprobante</Link>}
      {!isSale && owes && <Link to={`/deudas/${t.contactId}`} className="btn primary">Pagar esta deuda</Link>}
      {job && <Link to={`/obras?abrir=${quote?.job ? quote.id : t.id}`} className="alert">Obra en el taller: {STAGE_LABEL[job.stage]}{job.deliveryDate ? ` · entrega ${formatDay(job.deliveryDate)}` : ''}<span>Ver</span></Link>}
      <div className="move-acts">
        {isSale && owes && <Link to={receiptLink} state={back.state} className="btn ghost"><ReceiptText aria-hidden /> Comprobante</Link>}
        {isSale && !job && <button type="button" className="btn ghost" onClick={toJob}><Hammer aria-hidden /> Pasar a obra</button>}
        {t.status === 'credit' && t.contactId && (isSale || !owes) && <Link to={`/deudas/${t.contactId}`} className="btn ghost"><Wallet aria-hidden /> {isSale ? 'Ver su deuda' : 'Ver sus pagos'}</Link>}
        {t.purchaseId && <Link to={`/compras/${t.purchaseId}`} className="btn ghost"><ShoppingCart aria-hidden /> Ver la compra</Link>}
        {t.orderId && <Link to={`/pedidos/${t.orderId}`} className="btn ghost"><Inbox aria-hidden /> Ver el pedido</Link>}
        {can('void') && !t.purchaseId && !t.orderId && !invoiced && <Link to={`/${isSale ? 'venta' : 'gasto'}/${t.id}/editar`} state={back.state} className="btn ghost"><Pencil aria-hidden /> Editar</Link>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {t.purchaseId || t.orderId ? (
        <p className="muted">{t.orderId ? 'Esta venta viene de un pedido: se cancela o se cambia desde Pedidos.' : 'Este gasto viene de una compra: se edita o se anula desde Compras.'}</p>
      ) : invoiced ? (
        <p className="muted">Esta venta tiene factura: para cambiarla o borrarla, primero cancela la factura.</p>
      ) : payroll ? (
        <p className="muted">Este gasto es un pago de nómina. Para quitarlo, deshaz el pago en <Link to={payroll.href}>{payroll.label}</Link>.</p>
      ) : confirm ? (
        <section className="card confirm" ref={intoView}>
          <p>
            ¿Borrar {isSale ? 'esta venta' : 'este gasto'}?
            {productCount > 0 && ' Los productos vuelven al inventario.'}
          </p>
          {t.job && !quote?.job && <p className="notice bad">Esta venta es una obra en el taller (etapa: {STAGE_LABEL[t.job.stage]}). Si la borras, se borra la obra con sus fotos y su avance.</p>}
          {quote && <p className="notice warn">Esta venta salió de la cotización {docNumber(quote)}. Si la borras, la cotización vuelve a quedar aceptada{quote.job ? ' y su obra sigue en el taller, por cobrar' : ''}.</p>}
          <div className="quick">
            <button type="button" className="btn ghost" onClick={() => setConfirm(false)}>Cancelar</button>
            <button type="button" className="btn expense" onClick={() => void remove()}>{t.job && !quote?.job ? 'Sí, borrar la obra' : 'Sí, borrar'}</button>
          </div>
        </section>
      ) : !can('void') ? null : (
        <button type="button" className="btn danger-text" onClick={() => setConfirm(true)}>Borrar {isSale ? 'venta' : 'gasto'}</button>
      )}
    </>
  )
}
