import { RefPhotoField, useRefs } from '../ui/RefPhoto'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { STAGE_LABEL, startJob } from '../data/jobs'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { listCategories } from '../data/categories'
import { getContact } from '../data/contacts'
import { contactDebts, isOverdue } from '../data/debts'
import { dayKey, formatDay } from '../data/dates'
import { formatMoney } from '../data/money'
import { formatQuantity } from '../data/quantity'
import { getItems, getTransaction, lineNet, saleProfit, voidTransaction } from '../data/transactions'
import type { Business, Transaction } from '../data/types'
import { db } from '../data/db'
import { useActor, useCan } from '../ui/actor'
import { notifyNewJob } from '../ui/jobNotify'
import { METHOD_LABEL, formatDateTime, movementTitle } from '../ui/forms'
import { ChevronLeft } from 'lucide-react'
import { QuickPayment } from '../ui/AdvanceField'

/** S07: detalle de una venta o gasto, con editar y borrar. */
export default function MovementDetail({ business, type }: { business: Business; type: Transaction['type'] }) {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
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

  if (t === undefined) return <p className="loading">Cargando…</p>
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

  async function remove() {
    try {
      await voidTransaction(id)
      navigate('/balance', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo borrar')
    }
  }

  return (
    <>
      <section className="row-between">
        <Link to="/balance" className="back" aria-label="Volver a movimientos"><ChevronLeft size={24} strokeWidth={2} aria-hidden /></Link>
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
          {isSale && items.length > 0 && can('balance') && (<><dt>Ganancia</dt><dd>{money(saleProfit(items))}</dd></>)}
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
        <QuickPayment business={business} contactId={t.contactId} transactionId={t.id} totalCents={t.amountCents} paidCents={debt.paidCents} remainingCents={debt.remainingCents} currency={business.currency} />
      )}
      {isSale && <Link to={`/venta/${t.id}/comprobante`} className="btn sale">{t.status === 'credit' ? 'Reenviar comprobante (con anticipo y saldo)' : 'Reenviar comprobante'}</Link>}
      {isSale && (t.job ? (
        <Link to="/obras" className="alert">Obra en el taller: {STAGE_LABEL[t.job.stage]}{t.job.deliveryDate ? ` · entrega ${formatDay(t.job.deliveryDate)}` : ''}<span>Ver</span></Link>
      ) : (
        <button type="button" className="btn ghost" onClick={() => void startJob(t.id).then(() => { void notifyNewJob(business.id, t.id, actor); navigate('/obras') }, (e) => setError(e instanceof Error ? e.message : 'No se pudo guardar'))}>Pasar a obra ({t.status === 'credit' ? 'es un encargo' : 'ya pagado, falta entregar'})</button>
      ))}
      {t.status === 'credit' && t.contactId && (
        <Link to={`/deudas/${t.contactId}`} className="btn primary">Ver deuda de {contact?.name ?? (isSale ? 'cliente' : 'proveedor')}</Link>
      )}
      {t.purchaseId && <Link to={`/compras/${t.purchaseId}`} className="btn ghost">Ver la compra</Link>}
      {t.orderId && <Link to={`/pedidos/${t.orderId}`} className="btn ghost">Ver el pedido</Link>}
      {can('void') && !t.purchaseId && !t.orderId && <Link to={`/${isSale ? 'venta' : 'gasto'}/${t.id}/editar`} className="btn ghost">Editar</Link>}
      {error && <p className="error" role="alert">{error}</p>}
      {t.purchaseId || t.orderId ? (
        <p className="muted">{t.orderId ? 'Esta venta viene de un pedido: se cancela o se cambia desde Pedidos.' : 'Este gasto viene de una compra: se edita o se anula desde Compras.'}</p>
      ) : confirm ? (
        <section className="card confirm">
          <p>
            ¿Borrar {isSale ? 'esta venta' : 'este gasto'}?
            {productCount > 0 && ' Los productos vuelven al inventario.'}
          </p>
          <div className="quick">
            <button type="button" className="btn ghost" onClick={() => setConfirm(false)}>Cancelar</button>
            <button type="button" className="btn expense" onClick={() => void remove()}>Sí, borrar</button>
          </div>
        </section>
      ) : !can('void') ? null : (
        <button type="button" className="btn danger-text" onClick={() => setConfirm(true)}>Borrar {isSale ? 'venta' : 'gasto'}</button>
      )}
    </>
  )
}
