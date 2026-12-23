import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { Check, OctagonAlert, ShieldCheck, TriangleAlert } from 'lucide-react'
import { formatMoney } from '../data/money'
import { removeMeasurePhoto } from '../data/measurePhotos'
import { checkQuote } from '../data/quoteCheck'
import { deliveryWindow, quoteHours } from '../data/capacity'
import { listJobs } from '../data/jobs'
import { refreshQuoteDelivery } from '../data/quoter'
import { listQuotes } from '../data/quotes'
import { repriceToday } from '../data/reprice'
import { getNote } from '../data/notes'
import { saveVisit, visitText } from '../data/visitSheet'
import type { Business, Contact, Quote, QuoteItem } from '../data/types'

/** Revisión antes de enviar: errores, olvidos y si el precio se sale de lo que sí has vendido. Y las fotos con medidas. */
export default function QuoteCheckCard({ business, quote, items, contact, today }: { business: Business; quote: Quote; items: QuoteItem[]; contact?: Contact; today: string }) {
  const all = useLiveQuery(() => listQuotes(business.id), [business.id])
  // Solo hace falta la carga del taller si la entrega de esta cotización se puso sola.
  const auto = !!quote.quoter?.deliveryAuto
  const jobs = useLiveQuery(async () => (auto ? listJobs(business.id) : undefined), [business.id, auto])
  const deliveryNow = auto && all && jobs ? deliveryWindow(business, jobs, today, quoteHours(business, quote), all, quote.id) : undefined
  // Las medidas salieron de una nota que sigue viva: se abre para corregirlas o ver sus otras piezas.
  const note = useLiveQuery(async () => { const n = quote.visit?.noteId ? await getNote(business.id, quote.visit.noteId) : undefined; return n === 'borrada' ? undefined : n }, [business.id, quote.visit?.noteId])
  const warns = all ? checkQuote({ quote, items, business, all, today, hasPhone: !!contact?.phone, fmt: (c) => formatMoney(c, business.currency), deliveryNow }) : []
  const open = quote.status === 'pending' || quote.status === 'accepted'
  const rp = open && !quote.job ? repriceToday(quote, business) : undefined
  const money = (c: number) => formatMoney(c, business.currency)
  return (
    <>
      {open && all && (
        <section className="card">
          <h2><ShieldCheck className="i-inline" aria-hidden /> Revisión antes de enviar</h2>
          {warns.length === 0 ? <p className="note-box ok"><Check className="i-inline" aria-hidden /> Todo en orden: no encontré nada raro.</p> : <ul className="warn-list">{warns.map((w, i) => <li key={i} className={w.level}>{w.level === 'error' ? <><OctagonAlert className="i-inline" aria-hidden /> </> : w.level === 'aviso' ? <><TriangleAlert className="i-inline" aria-hidden /> </> : null}{w.text}{w.fix === 'entrega' && deliveryNow && <> <button type="button" className="link" onClick={() => void refreshQuoteDelivery(quote.id, deliveryNow)}>Actualizar la entrega</button></>}</li>)}</ul>}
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
          <div className="tool-acts">
          {note && <Link className="btn ghost small" to={`/notas/${note.id}`} state={{ from: `/cotizaciones/${quote.id}` }}>Abrir la nota de medidas</Link>}
          <button type="button" className="link danger-link" onClick={() => void saveVisit(quote.id, undefined)}>Quitar</button>
          </div>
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
