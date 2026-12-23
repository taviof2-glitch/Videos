import { useLiveQuery } from 'dexie-react-hooks'
import { useActor } from '../ui/actor'
import { notifySale } from '../ui/jobNotify'
import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useHere } from '../ui/from'
import { docNumber } from '../data/folio'
import { datosDeNota, resolverFicha, usadosDe } from '../data/ficha'
import { leerPedidoEnLinea } from '../data/leadTypes'
import { formatMoney, parseMoney } from '../data/money'
import { cancelOrder, getOrder, getOrderItems, payOrder, reopenOrder, setOrderStatus, shortOf, webCustomer } from '../data/orders'
import { listProducts } from '../data/products'
import { putQuoteInbox } from '../data/quoteInbox'
import { whatsappLink } from '../data/reminder'
import { formatQuantity } from '../data/quantity'
import { lineTotal } from '../data/transactions'
import type { Business, OrderItem, PaymentMethod } from '../data/types'
import { AdvanceField } from '../ui/AdvanceField'
import { toInput } from '../ui/advance'
import ContactSelect from '../ui/ContactSelect'
import { METHODS, NEW_OPTION, formatDateTime, resolveContactId } from '../ui/forms'
import OrderBadge from '../ui/OrderBadge'
import { ChevronLeft, TriangleAlert } from 'lucide-react'

/** Detalle de un pedido: estado, cobrar (crea la venta), editar y cancelar. */
export default function OrderDetail({ business }: { business: Business }) {
  const actor = useActor()
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const here = useHere()
  const isNew = (useLocation().state as { nuevo?: boolean } | null)?.nuevo === true
  const [paying, setPaying] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [error, setError] = useState('')
  const data = useLiveQuery(async () => {
    const order = await getOrder(id)
    return order ? { order, items: await getOrderItems(id) } : null
  }, [id])
  const money = (c: number) => formatMoney(c, business.currency)

  if (data === undefined) return <p className="loading">Cargando…</p>
  if (data === null) {
    return (
      <section className="card">
        <h1>Pedido no encontrado</h1>
        <Link to="/pedidos" className="btn primary">Volver a pedidos</Link>
      </section>
    )
  }
  const { order, items } = data
  const open = order.status === 'pending' || order.status === 'processing'
  // El cotizador en línea guarda «Nombre · teléfono» juntos: aquí se separan para poder contestarle.
  const web = order.source === 'web' ? webCustomer(order.customerName) : null
  const customerName = web?.name ?? order.customerName

  const pedido = web ? leerPedidoEnLinea(items[0]?.name ?? '') : undefined
  /** Lo que pidió en línea, armado en el Cotizador: su tipo, sus metros, sus datos y el precio que vio. */
  async function cotizar() {
    if (!pedido || !web) return
    const dato = (campo: string, valor: number) => ({ campo, valor, unidad: 'm' as const, dicho: `${valor} m`, origen: 'dicho' as const })
    const notas = (order.notes ?? '').replace(/^Desde el cotizador en línea\.\s*/, '').trim()
    const cliente = { ...(web.name && { nombre: web.name }), ...(web.phone && { telefono: web.phone }) }
    const r = resolverFicha({ accion: 'nuevo', muebles: [{ clave: pedido.clave, cantidad: 1, datos: [dato('ancho', pedido.metros), ...(pedido.altoM && pedido.clave !== 'cocina' ? [dato('alto', pedido.altoM)] : []), ...(pedido.clave === 'cocina' ? [] : datosDeNota(notas))], color: '', material: '', detalles: [] }], cambios: [], falta: [], cliente }, business, [], await usadosDe(business.id))
    if (!r.items.length) throw new Error('No pude armar ese mueble. Hazla a mano.')
    const fuera = r.precioCents < pedido.lo || r.precioCents > pedido.hi
    const ok = putQuoteInbox(business.id, {
      accion: 'auto', origen: 'pedido', items: r.items, entendi: r.entendi, preguntas: r.preguntas, client: cliente, precioVistoCents: order.totalCents,
      avisos: [{ mueble: 0, nivel: fuera ? 'revisar' : 'info', texto: `En línea el cliente vio de ${money(pedido.lo)} a ${money(pedido.hi)}; aquí sale en ${money(r.precioCents)}.` }, ...(pedido.altoM && pedido.clave === 'cocina' ? [{ mueble: 0, nivel: 'info' as const, texto: `Puso ${pedido.altoM} m de alto.` }] : []), ...(notas ? [{ mueble: 0, nivel: 'info' as const, texto: `Escribió: ${notas}` }] : []), ...r.avisos],
    })
    if (!ok) throw new Error('Tu teléfono no tiene espacio para pasar el mueble al Cotizador. Borra algo y vuelve a intentar.')
    navigate('/cotizador')
  }

  async function run(action: () => Promise<unknown>) {
    setError('')
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción')
    }
  }

  return (
    <>
      <section className="row-between">
        <Link to="/pedidos" className="back" aria-label="Volver a pedidos"><ChevronLeft size={24} strokeWidth={2} aria-hidden /></Link>
        <h1 className="grow">Pedido {docNumber(order)}</h1>
        <OrderBadge status={order.status} />
      </section>
      {isNew && <p className="success">✓ Pedido creado.</p>}

      <section className="card detail">
        <dl>
          <dt>Cliente</dt><dd>{customerName || 'Sin nombre'}</dd>
          {web?.phone && <><dt>Teléfono</dt><dd><a href={`tel:${web.phone.replace(/[^\d+]/g, '')}`}>{web.phone}</a></dd></>}
          <dt>Recibido</dt><dd>{formatDateTime(order.createdAt)}</dd>
          <dt>Origen</dt><dd>{order.source === 'catalog' ? 'Catálogo (WhatsApp)' : order.source === 'web' ? 'Cotizador en línea' : 'Capturado a mano'}</dd>
        </dl>
        {order.notes && <p className="muted notes">Notas: {order.notes}</p>}
      </section>

      <section className="card">
        <h2>Productos</h2>
        <ul className="moves">
          {items.map((i) => (
            <li key={i.id}>
              <span>{formatQuantity(i.quantity)} × {i.name}<small className="muted"> · {money(i.unitPriceCents)} c/u</small></span>
              <strong>{money(lineTotal(i.quantity, i.unitPriceCents))}</strong>
            </li>
          ))}
        </ul>
        <p className="total-line"><span>Total</span><strong>{money(order.totalCents)}</strong></p>
      </section>

      {error && <p className="error" role="alert">{error}</p>}

      {open && web && !paying && (
        <>
          <p className="notice info">Pide una cotización formal. Escríbele o hazle su cotización con estos datos.</p>
          {pedido && <button type="button" className="btn primary" onClick={() => void run(cotizar)}>Cotizar en el Cotizador</button>}
          {web.phone && <a className={pedido ? 'btn ghost' : 'btn primary'} href={whatsappLink('', web.phone, business.country)} target="_blank" rel="noreferrer">Escribirle por WhatsApp</a>}
          <button
            type="button" className={web.phone || pedido ? 'btn ghost' : 'btn primary'}
            onClick={() => navigate('/cotizaciones/nueva', { state: { lead: { name: web.name, phone: web.phone, title: items[0]?.name ?? '', notes: order.notes } } })}
          >
            {pedido ? 'Hacer cotización a mano' : 'Hacer cotización'}
          </button>
        </>
      )}
      {open && (
        <>
          {paying ? (
            <PayPanel
              business={business} total={order.totalCents} items={items} customerName={customerName} phone={web?.phone} onCancel={() => setPaying(false)}
              onConfirm={(o) => run(async () => {
                const { sale } = await payOrder(order.id, o)
                void notifySale(business, sale.id, actor)
                navigate(`/venta/${sale.id}/comprobante`, { replace: true, state: { nueva: true, ...here } })
              })}
            />
          ) : (
            <button type="button" className={web ? 'btn ghost' : 'btn sale'} onClick={() => setPaying(true)}>Cobrar y registrar venta</button>
          )}
          {order.status === 'pending' ? (
            <button type="button" className="btn ghost" onClick={() => void run(() => setOrderStatus(order.id, 'processing'))}>Marcar en proceso</button>
          ) : (
            <button type="button" className="btn ghost" onClick={() => void run(() => setOrderStatus(order.id, 'pending'))}>Volver a pendiente</button>
          )}
          <Link to={`/pedidos/${order.id}/editar`} className="btn ghost">Editar</Link>
        </>
      )}

      {order.status === 'paid' && order.transactionId && (
        <>
          <Link to={`/venta/${order.transactionId}`} state={here} className="btn primary">Ver la venta</Link>
          <Link to={`/venta/${order.transactionId}/comprobante`} state={here} className="btn ghost">Enviar comprobante</Link>
        </>
      )}
      {order.status === 'cancelled' && <button type="button" className="btn ghost" onClick={() => void run(() => reopenOrder(order.id))}>Reabrir pedido</button>}

      {order.status !== 'cancelled' &&
        (confirmCancel ? (
          <section className="card confirm">
            <p>¿Cancelar el pedido {docNumber(order)}?{order.status === 'paid' ? ' Se anula la venta: el inventario vuelve y el dinero sale del balance.' : ''}</p>
            <div className="quick">
              <button type="button" className="btn ghost" onClick={() => setConfirmCancel(false)}>No</button>
              <button type="button" className="btn expense" onClick={() => void run(async () => { await cancelOrder(order.id); setConfirmCancel(false) })}>Sí, cancelar</button>
            </div>
          </section>
        ) : (
          <button type="button" className="btn danger-text" onClick={() => setConfirmCancel(true)}>Cancelar pedido</button>
        ))}
    </>
  )
}

function PayPanel(props: { business: Business; total: number; items: OrderItem[]; customerName: string; phone?: string; onCancel: () => void; onConfirm: (o: { method: PaymentMethod; contactId?: string; advanceCents: number }) => Promise<void> }) {
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [contactId, setContactId] = useState('')
  const [newName, setNewName] = useState(props.customerName)
  const [paid, setPaid] = useState(() => toInput(props.total))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const products = useLiveQuery(() => listProducts(props.business.id), [props.business.id])
  const money = (c: number) => formatMoney(c, props.business.currency)
  // Lo que no alcanza en inventario, sumando los renglones del mismo producto.
  const asked = new Map<string, { productId?: string; variantId?: string; name: string; quantity: number }>()
  for (const i of props.items) {
    if (!i.productId) continue
    const key = `${i.productId}|${i.variantId ?? ''}`
    asked.set(key, { productId: i.productId, variantId: i.variantId, name: i.name, quantity: (asked.get(key)?.quantity ?? 0) + i.quantity })
  }
  const short = [...asked.values()].flatMap((a) => { const left = shortOf(products ?? [], a); return left === undefined ? [] : [{ name: a.name, left }] })
  const paidCents = paid.trim() ? parseMoney(paid) : null
  const rest = paidCents !== null && paidCents > 0 && paidCents < props.total ? props.total - paidCents : 0

  async function confirm(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (!paidCents || paidCents <= 0) return setError('Escribe cuánto dejó')
    if (paidCents > props.total) return setError(`No puede pasar del total (${money(props.total)})`)
    if (rest > 0 && (contactId === '' || (contactId === NEW_OPTION && !newName.trim()))) return setError('Elige al cliente para anotar lo que queda a deber')
    setBusy(true)
    try {
      const customer = await resolveContactId(props.business.id, 'customer', contactId, newName, setContactId, props.phone ? { phone: props.phone } : undefined)
      await props.onConfirm({ method, contactId: customer || undefined, advanceCents: paidCents })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cobrar')
    }
    setBusy(false)
  }

  return (
    <form onSubmit={confirm} className="card form" aria-label="Cobrar pedido" noValidate>
      <h2>Cobrar {money(props.total)}</h2>
      <p className="muted">Se crea una venta con estos productos: entra al balance y baja el inventario.</p>
      {short.map((s) => <p key={s.name} className="warn"><TriangleAlert className="i-inline" aria-hidden /> {s.name}: solo hay {formatQuantity(s.left)} en inventario. Puedes cobrar igual.</p>)}
      <AdvanceField label="¿Cuánto dejó?" totalCents={props.total} value={paid} onChange={setPaid} currency={props.business.currency} />
      {rest > 0 && <p className="notice">Quedan {money(rest)} por cobrar. Se anotan en Deudas a nombre del cliente.</p>}
      <label>
        Método de pago
        <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
          {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </label>
      <ContactSelect businessId={props.business.id} type="customer" value={contactId} onChange={setContactId} newName={newName} onNewName={setNewName} />
      {props.customerName && contactId === '' && (
        <button type="button" className="link" onClick={() => setContactId(NEW_OPTION)}>Guardar «{props.customerName}» como cliente nuevo</button>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="quick">
        <button type="button" className="btn ghost" onClick={props.onCancel}>Cancelar</button>
        <button type="submit" className="btn sale" disabled={busy}>{busy ? 'Cobrando…' : 'Cobrar'}</button>
      </div>
    </form>
  )
}
