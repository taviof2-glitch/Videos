import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { formatMoney } from '../data/money'
import { docNumber } from '../data/folio'
import { createOrder, orderDraftFromMessage, shortOf, type OrderDraft } from '../data/orders'
import { listProducts, unitPrice } from '../data/products'
import { formatQuantity } from '../data/quantity'
import { lineTotal } from '../data/transactions'
import type { Business } from '../data/types'
import { ChevronLeft, TriangleAlert } from 'lucide-react'

/** Pegar el mensaje que mandó el cliente desde el catálogo y convertirlo en pedido. */
export default function OrderPaste({ business }: { business: Business }) {
  const navigate = useNavigate()
  // Si llegó compartido desde WhatsApp, el mensaje ya viene puesto y se lee solo.
  const shared = (useLocation().state as { text?: string } | null)?.text ?? ''
  const [text, setText] = useState(shared)
  const [draft, setDraft] = useState<OrderDraft>()
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const products = useLiveQuery(() => listProducts(business.id), [business.id])
  const money = (c: number) => formatMoney(c, business.currency)

  async function read(message = text) {
    setError('')
    setDraft(undefined)
    try {
      setDraft(await orderDraftFromMessage(business.id, message))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo leer el pedido')
    }
  }

  async function create() {
    if (!draft) return
    setSaving(true)
    try {
      const o = await createOrder(business.id, draft.input)
      navigate(`/pedidos/${o.id}`, { replace: true, state: { nuevo: true } })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el pedido')
      setSaving(false)
    }
  }

  useEffect(() => {
    if (shared) void read(shared)
    // solo al abrir con un mensaje compartido
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const total = draft?.input.items.reduce((s, i) => s + lineTotal(i.quantity, i.unitPriceCents), 0) ?? 0

  return (
    <>
      <section className="row-between">
        <Link to="/pedidos" className="back" aria-label="Volver a pedidos"><ChevronLeft size={24} strokeWidth={2} aria-hidden /></Link>
        <h1 className="grow">Pedido de WhatsApp</h1>
      </section>
      <section className="card form">
        <label>
          Mensaje del cliente
          <textarea value={text} onChange={(e) => { setText(e.target.value); setDraft(undefined); setError('') }} rows={7} placeholder="Copia el mensaje completo que te mandó el cliente y pégalo aquí" />
        </label>
        <p className="muted">Debe incluir el «Código del pedido» del final. Si el cliente escribió el pedido a mano, usa <Link to="/pedidos/nuevo">Nuevo pedido</Link>.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="btn primary" disabled={!text.trim()} onClick={() => void read()}>Leer pedido</button>
      </section>

      {draft && (
        <section className="card">
          <h2>Esto pidió{draft.input.customerName ? ` ${draft.input.customerName}` : ''}</h2>
          <ul className="moves">
            {draft.input.items.map((i, k) => {
              const p = products?.find((x) => x.id === i.productId)
              const today = p ? unitPrice(p, p.variants?.find((v) => v.id === i.variantId)) : undefined
              const left = shortOf(products ?? [], i)
              return (
                <li key={k}>
                  <span>
                    {formatQuantity(i.quantity)} × {i.name}
                    <small className="muted"> · {money(i.unitPriceCents)} c/u</small>
                    {today !== undefined && today !== i.unitPriceCents && <small className="warn line-note"><TriangleAlert className="i-inline" aria-hidden /> Cambió de precio: hoy cuesta {money(today)}</small>}
                    {left !== undefined && <small className="warn line-note"><TriangleAlert className="i-inline" aria-hidden /> Solo hay {formatQuantity(left)} en inventario.</small>}
                  </span>
                  <strong>{money(lineTotal(i.quantity, i.unitPriceCents))}</strong>
                </li>
              )
            })}
          </ul>
          <p className="total-line"><span>Total</span><strong>{money(total)}</strong></p>
          {draft.input.notes && <p className="muted notes">Notas: {draft.input.notes}</p>}
          {draft.unmatched.map((u) => <p key={u} className="warn"><TriangleAlert className="i-inline" aria-hidden /> {u}</p>)}
          <p className="muted">Los precios son los que vio el cliente. Los puedes cambiar editando el pedido.</p>
          {draft.duplicateOf && (
            <p className="notice warn paste-dup" role="status">
              Este pedido ya lo capturaste: es el <Link to={`/pedidos/${draft.duplicateOf.id}`}>{docNumber(draft.duplicateOf)}</Link>. Si el cliente pidió lo mismo otra vez, créalo de todos modos.
            </p>
          )}
          <button type="button" className={draft.duplicateOf ? 'btn ghost' : 'btn sale'} disabled={saving} onClick={() => void create()}>{saving ? 'Creando…' : draft.duplicateOf ? 'Crear de todos modos' : 'Crear pedido'}</button>
        </section>
      )}
    </>
  )
}
