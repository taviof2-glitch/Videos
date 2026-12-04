import { useState } from 'react'
import { docNumber } from '../data/folio'
import { formatMoney, parseMoney } from '../data/money'
import { whatsappLink } from '../data/reminder'
import type { Business, Contact, Quote } from '../data/types'
import { payLink } from '../sync/cobro'

/** Liga para que el cliente pague con tarjeta (Mercado Pago). Se hace al tocar el botón; el dueño la manda si quiere. */
export default function PayLinkCard({ business, quote, contact }: { business: Business; quote: Quote; contact?: Contact }) {
  const rest = Math.max(0, quote.totalCents - quote.advanceCents)
  const [amount, setAmount] = useState(String((quote.advanceCents || quote.totalCents) / 100))
  const [busy, setBusy] = useState(false)
  const [url, setUrl] = useState('')
  const [made, setMade] = useState(0)
  const [msg, setMsg] = useState('')
  const money = (c: number) => formatMoney(c, business.currency)
  const folio = docNumber(quote)
  async function make() {
    const cents = parseMoney(amount)
    if (!cents || cents < 100) return setMsg('Escribe cuánto vas a cobrar.')
    setBusy(true); setMsg(''); setUrl('')
    try { setUrl(await payLink({ title: `${quote.title || 'Trabajo de carpintería'} · ${folio}`, amountCents: cents, reference: quote.id })); setMade(cents) } catch (e) { setMsg(e instanceof Error ? e.message : 'No se pudo hacer la liga.') }
    setBusy(false)
  }
  const text = `Hola${contact?.name ? ` ${contact.name.split(' ')[0]}` : ''}, aquí puedes pagar ${money(made)} de «${quote.title || folio}» con tarjeta: ${url}`
  return (
    <section className="card form">
      <h2>Cobrar con tarjeta</h2>
      <small className="muted">Hace una liga de Mercado Pago para que el cliente pague desde su teléfono. Mercado Pago cobra su comisión. Nada se manda solo: tú decides a quién pasarla.</small>
      <div className="chips wrap" role="group" aria-label="Cuánto cobrar">
        {quote.advanceCents > 0 && <button type="button" className="chip" onClick={() => setAmount(String(quote.advanceCents / 100))}>Anticipo {money(quote.advanceCents)}</button>}
        {quote.advanceCents > 0 && rest > 0 && <button type="button" className="chip" onClick={() => setAmount(String(rest / 100))}>Resto {money(rest)}</button>}
        <button type="button" className="chip" onClick={() => setAmount(String(quote.totalCents / 100))}>Total {money(quote.totalCents)}</button>
      </div>
      <label>Monto a cobrar ($)<input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" /></label>
      <button type="button" className="btn ghost" disabled={busy} onClick={() => void make()}>{busy ? 'Haciendo la liga…' : 'Hacer liga de cobro'}</button>
      {url && (
        <>
          <p className="note-box" style={{ overflowWrap: 'anywhere' }}>Liga por {money(made)}: {url}</p>
          <div className="quick">
            <button type="button" className="btn ghost" onClick={() => void navigator.clipboard?.writeText(url).then(() => setMsg('Liga copiada.'))}>Copiar liga</button>
            <a className="btn sale" href={whatsappLink(text, contact?.phone ?? '', business.country)} target="_blank" rel="noopener noreferrer">Mandar por WhatsApp</a>
          </div>
          <small className="muted">Cuando te paguen, anota el abono aquí como siempre: la app todavía no se entera sola del pago.</small>
        </>
      )}
      {msg && <p className="muted" role="status">{msg}</p>}
    </section>
  )
}
