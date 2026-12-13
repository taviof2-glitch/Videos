import { useState } from 'react'
import { MessageCircle, X } from 'lucide-react'
import { fillReply, listReplies, removeReply, replyFits, saveReply, type ReplyContext } from '../data/quickReplies'
import { whatsappLink } from '../data/reminder'
import type { Business } from '../data/types'

/**
 * Mensajes listos: toca uno y se abre WhatsApp con el texto ya puesto para ese cliente. Tú le das enviar; nada sale solo.
 * `context` trae lo que se sabe (cliente, mueble, saldo, fecha de entrega) para llenar el mensaje.
 */
export default function QuickReplies({ business, phone = '', context }: { business: Business; phone?: string; context: Omit<ReplyContext, 'business' | 'currency'> }) {
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const ctx: ReplyContext = { ...context, business: business.name, currency: business.currency }
  const list = listReplies(business).filter((r) => replyFits(r, ctx))
  const add = async () => {
    setError('')
    try { await saveReply(business.id, { title, text }); setTitle(''); setText(''); setAdding(false) } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar') }
  }
  return (
    <details className="quick-replies">
      <summary><MessageCircle className="i-inline" size={18} aria-hidden /> Mensajes listos de WhatsApp</summary>
      <ul>
        {list.map((r) => {
          const msg = fillReply(r.text, ctx)
          return (
            <li key={r.id}>
              <a href={whatsappLink(msg, phone, business.country)} target="_blank" rel="noopener noreferrer">
                <strong>{r.title}</strong>
                <small className="muted">{msg}</small>
              </a>
              {r.mine && <button type="button" className="icon-btn" aria-label={`Borrar el mensaje ${r.title}`} onClick={() => void removeReply(business.id, r.id)}><X aria-hidden /></button>}
            </li>
          )
        })}
      </ul>
      {adding ? (
        <div className="form">
          <label>Nombre corto<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ej. Cambio de fecha" maxLength={40} /></label>
          <label>Mensaje<textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="Hola {nombre}, te saluda {negocio}…" maxLength={600} /></label>
          <small className="muted">Puedes usar {'{nombre}'}, {'{negocio}'}, {'{mueble}'}, {'{saldo}'} y {'{fecha}'}: se llenan solos con cada cliente.</small>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="quick">
            <button type="button" className="btn ghost" onClick={() => { setAdding(false); setError('') }}>Cancelar</button>
            <button type="button" className="btn primary" onClick={() => void add()}>Guardar mensaje</button>
          </div>
        </div>
      ) : <button type="button" className="link" onClick={() => setAdding(true)}>+ Escribir uno mío</button>}
      <small className="muted">Se abre WhatsApp con el texto puesto{phone ? '' : ' (este cliente no tiene teléfono: eliges el chat allá)'}. Tú le das enviar.</small>
    </details>
  )
}
