import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Calculator, ClipboardList } from 'lucide-react'
import { useCan } from '../ui/actor'

/** Lo más que se lee de un chat: si es más largo, lo último, que es donde quedaron. */
const LARGO = 6000
/** El código que pone el catálogo en el mensaje de WhatsApp (ver data/orderCode.ts). */
const ORDER_CODE = /CP\d?\.[A-Za-z0-9_-]{6,}/

/**
 * Llega aquí lo que se comparte a Houselite desde otra app (WhatsApp → Compartir → Houselite), por el
 * `share_target` del manifiesto. Con código de catálogo arma el pedido solo; si es un mensaje escrito a mano, se
 * escoge: cotizarlo (lo lee el asistente y queda armado en el Cotizador) o abrir un pedido con el mensaje en las notas.
 */
export default function ShareIn() {
  const navigate = useNavigate()
  const { search } = useLocation()
  const conAsistente = useCan()('balance')
  const p = new URLSearchParams(search)
  const text = [p.get('title'), p.get('text'), p.get('url')].filter((s) => s && s.trim()).join('\n').trim()
  const directo = !text || ORDER_CODE.test(text) || !conAsistente
  useEffect(() => {
    if (!directo) return
    if (!text) navigate('/pedidos', { replace: true })
    else if (ORDER_CODE.test(text)) navigate('/pedidos/pegar', { replace: true, state: { text } })
    else navigate('/pedidos/nuevo', { replace: true, state: { sharedText: text } })
  }, [directo, text, navigate])
  if (directo) return <p className="loading">Abriendo el pedido…</p>
  return (
    <>
      <div className="page-head"><h1>Mensaje compartido</h1></div>
      <section className="card form">
        <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{text.length > 600 ? `${text.slice(0, 600)}…` : text}</p>
        <button type="button" className="btn primary" onClick={() => navigate('/asistente', { replace: true, state: { chat: text.slice(-LARGO), ...(text.length > LARGO && { recortado: true }) } })}><Calculator aria-hidden /> Cotizar este chat</button>
        <button type="button" className="btn ghost" onClick={() => navigate('/pedidos/nuevo', { replace: true, state: { sharedText: text } })}><ClipboardList aria-hidden /> Es un pedido</button>
        <small className="muted">Para cotizarlo, el asistente lee el mensaje, arma el mueble y lo pone en el Cotizador con su precio.{text.length > LARGO ? ' Es largo: solo se lee lo último del chat.' : ''}</small>
      </section>
    </>
  )
}
