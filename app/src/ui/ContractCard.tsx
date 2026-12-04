import { useEffect, useRef, useState } from 'react'
import { contractDoc, contractHtml, contractText, newContract, setContract, signedDay } from '../data/contract'
import { docNumber } from '../data/folio'
import { whatsappLink } from '../data/reminder'
import type { Business, Contact, Quote, QuoteContract, QuoteItem } from '../data/types'
import { openPrint } from './printHtml'

/** Recuadro para firmar con el dedo. Devuelve un PNG chico. */
function SignPad({ onDone, onCancel }: { onDone: (png: string) => void; onCancel: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [dirty, setDirty] = useState(false)
  const last = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height)
    ctx.strokeStyle = '#111'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  }, [])
  const at = (e: React.PointerEvent<HTMLCanvasElement>) => { const cv = e.currentTarget, r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * cv.width, y: ((e.clientY - r.top) / r.height) * cv.height } }
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!last.current) return
    const ctx = e.currentTarget.getContext('2d'), p = at(e)
    if (!ctx) return
    ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke()
    last.current = p
    setDirty(true)
  }
  const clear = () => { const cv = ref.current, ctx = cv?.getContext('2d'); if (cv && ctx) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height) } setDirty(false) }
  return (
    <div className="sign-pad">
      <canvas ref={ref} width={600} height={220} aria-label="Firma aquí con el dedo"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); last.current = at(e) }}
        onPointerMove={move} onPointerUp={() => { last.current = null }} onPointerCancel={() => { last.current = null }} />
      <small className="muted">Firma dentro del recuadro, con el dedo.</small>
      <div className="quick">
        <button type="button" className="btn ghost" onClick={clear}>Borrar</button>
        <button type="button" className="btn ghost" onClick={onCancel}>Cancelar</button>
        <button type="button" className="btn primary" disabled={!dirty} onClick={() => ref.current && onDone(ref.current.toDataURL('image/png'))}>Guardar firma</button>
      </div>
    </div>
  )
}

/** Contrato de la obra (opcional): el dueño lo activa solo en las que quiere; el cliente firma en el teléfono. */
export default function ContractCard({ business, quote, items, contact, today }: { business: Business; quote: Quote; items: QuoteItem[]; contact?: Contact; today: string }) {
  const c = quote.contract
  const [signing, setSigning] = useState(false)
  const [signer, setSigner] = useState(contact?.name ?? '')
  const [confirmDel, setConfirmDel] = useState(false)
  if (!c) {
    return (
      <section className="card form">
        <h2>Contrato</h2>
        <small className="muted">Solo para obras grandes o cuando tú quieras: junta precio, anticipo, entrega, cambios y garantía, y el cliente lo firma aquí con el dedo.</small>
        <button type="button" className="btn ghost" onClick={() => void setContract(quote.id, newContract(business, quote, today))}>Hacer contrato de esta cotización</button>
      </section>
    )
  }
  const folio = docNumber(quote)
  const doc = contractDoc(business, quote, items, contact, c, folio)
  const signed = !!c.signature
  // Cambiar cualquier dato quita la firma: lo firmado ya no sería lo mismo.
  const patch = (p: Partial<QuoteContract>) => { const { signer: _s, signedAt: _a, signature: _g, ...rest } = c; void setContract(quote.id, { ...rest, ...p }) }
  const field = (k: 'place' | 'date' | 'deliveryDate', label: string, type = 'text') => <label>{label}<input key={`${k}${c[k]}`} type={type} defaultValue={c[k]} disabled={signed} onBlur={(e) => e.target.value !== c[k] && patch({ [k]: e.target.value })} /></label>
  return (
    <section className="card form">
      <h2>Contrato {signed ? <span className="badge ok">Firmado</span> : <span className="badge">Sin firmar</span>}</h2>
      {signed && <p className="note-box">Lo firmó {c.signer || 'el cliente'} el {signedDay(c.signedAt ?? '')}. Para cambiar algo, quita la firma y que vuelva a firmar.</p>}
      <div className="two">
        {field('place', 'Lugar')}
        {field('date', 'Fecha del contrato', 'date')}
        {field('deliveryDate', 'Fecha de entrega', 'date')}
        <label>Garantía (meses)<input key={`w${c.warrantyMonths}`} defaultValue={String(c.warrantyMonths)} inputMode="numeric" disabled={signed} onBlur={(e) => { const n = Math.max(0, Math.round(Number(e.target.value) || 0)); if (n !== c.warrantyMonths) patch({ warrantyMonths: n }) }} /></label>
      </div>
      <label>Acuerdos especiales (opcional)<textarea key={`x${c.extra}`} defaultValue={c.extra} rows={2} disabled={signed} placeholder="Ej. El cliente pone la cubierta de granito." onBlur={(e) => e.target.value !== c.extra && patch({ extra: e.target.value })} /></label>
      <details className="mini-fold"><summary>Leer el contrato completo</summary>
        <div className="contract-text">
          <p>{doc.intro}</p>
          <ol>{doc.clauses.map((x) => <li key={x.title}><strong>{x.title}.</strong> {x.text}</li>)}</ol>
          <p>{doc.closing}</p>
          {c.signature && <img src={c.signature} alt={`Firma de ${c.signer || 'el cliente'}`} className="sign-img" />}
        </div>
      </details>
      {signing ? (
        <>
          <label>Nombre de quien firma<input value={signer} onChange={(e) => setSigner(e.target.value)} /></label>
          <SignPad onCancel={() => setSigning(false)} onDone={(png) => { void setContract(quote.id, { ...c, signer: signer.trim() || contact?.name || '', signedAt: new Date().toISOString(), signature: png }); setSigning(false) }} />
        </>
      ) : (
        <>
          {!signed && <button type="button" className="btn primary" onClick={() => setSigning(true)}>Que firme el cliente aquí</button>}
          <div className="quick">
            <button type="button" className="btn ghost" onClick={() => void openPrint(`Contrato ${folio}`, contractHtml(doc, c, business.name, contact?.name ?? 'El cliente'))}>Imprimir o guardar PDF</button>
            <a className="btn sale" href={whatsappLink(contractText(doc), contact?.phone ?? '', business.country)} target="_blank" rel="noopener noreferrer">Mandar texto por WhatsApp</a>
          </div>
          {signed && <button type="button" className="btn ghost" onClick={() => patch({})}>Quitar la firma para cambiar algo</button>}
          {confirmDel
            ? <div className="quick"><button type="button" className="btn ghost" onClick={() => setConfirmDel(false)}>No, dejarlo</button><button type="button" className="btn expense" onClick={() => { void setContract(quote.id, undefined); setConfirmDel(false) }}>Sí, quitar contrato</button></div>
            : <button type="button" className="btn danger-text" onClick={() => setConfirmDel(true)}>Quitar el contrato</button>}
        </>
      )}
    </section>
  )
}
