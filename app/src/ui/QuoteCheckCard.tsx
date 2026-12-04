import { useLiveQuery } from 'dexie-react-hooks'
import { ShieldCheck } from 'lucide-react'
import { formatMoney } from '../data/money'
import { removeMeasurePhoto } from '../data/measurePhotos'
import { checkQuote } from '../data/quoteCheck'
import { listQuotes } from '../data/quotes'
import { repriceToday } from '../data/reprice'
import { saveVisit, visitText } from '../data/visitSheet'
import type { Business, Contact, Quote, QuoteItem } from '../data/types'

/** Revisión antes de enviar: errores, olvidos y si el precio se sale de lo que sí has vendido. Y las fotos con medidas. */
export default function QuoteCheckCard({ business, quote, items, contact, today }: { business: Business; quote: Quote; items: QuoteItem[]; contact?: Contact; today: string }) {
  const all = useLiveQuery(() => listQuotes(business.id), [business.id])
  const warns = all ? checkQuote({ quote, items, business, all, today, hasPhone: !!contact?.phone, fmt: (c) => formatMoney(c, business.currency) }) : []
  const open = quote.status === 'pending' || quote.status === 'accepted'
  const rp = open && !quote.job ? repriceToday(quote, business) : undefined
  const money = (c: number) => formatMoney(c, business.currency)
  return (
    <>
      {open && all && (
        <section className="card">
          <h2><ShieldCheck className="i-inline" aria-hidden /> Revisión antes de enviar</h2>
          {warns.length === 0 ? <p className="note-box">✓ Todo en orden: no encontré nada raro.</p> : <ul className="warn-list">{warns.map((w, i) => <li key={i} className={w.level}>{w.level === 'error' ? '⛔ ' : w.level === 'aviso' ? '⚠️ ' : ''}{w.text}</li>)}</ul>}
        </section>
      )}
      {rp && Math.abs(rp.pct) >= 3 && (
        <section className="card">
          <h2>Con los precios de hoy</h2>
          <p className={`note-box ${rp.diffCents > 0 ? 'bad' : ''}`}>
            Cuando la hiciste este trabajo te costaba {money(rp.costThenCents)}; hoy te cuesta <strong>{money(rp.costNowCents)}</strong> ({rp.pct > 0 ? '+' : ''}{rp.pct} %).{' '}
            {rp.diffCents > 0 ? <>Si respetas el precio, ganas {money(rp.diffCents)} menos. Hoy la cotizarías en {money(rp.priceNowCents)} sin IVA.</> : <>Te sale {money(-rp.diffCents)} más barato que entonces.</>}
          </p>
          {rp.diffCents > 0 && <small className="muted">Para subirla, ábrela en «Editar» o vuelve a cotizarla en el Cotizador.</small>}
        </section>
      )}
      {quote.visit && (
        <section className="card">
          <h2>Hoja de visita</h2>
          <p style={{ whiteSpace: 'pre-wrap' }}>{visitText(quote.visit).replace(/\*/g, '')}</p>
          <button type="button" className="link danger-link" onClick={() => void saveVisit(quote.id, undefined)}>Quitar</button>
        </section>
      )}
      {(quote.measurePhotos?.length ?? 0) > 0 && (
        <section className="card">
          <h2>Fotos con medidas</h2>
          <div className="job-photos">
            {quote.measurePhotos!.map((src, i) => (
              <figure key={i}><a href={src} target="_blank" rel="noopener noreferrer"><img src={src} alt={`Foto con medidas ${i + 1}`} /></a><button type="button" className="btn small ghost" onClick={() => void removeMeasurePhoto(quote.id, i)}>Quitar</button></figure>
            ))}
          </div>
        </section>
      )}
    </>
  )
}
