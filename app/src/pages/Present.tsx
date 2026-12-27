import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Box, ChevronRight, X } from 'lucide-react'
import { calcBase, medidas } from '../data/bases'
import { getContact } from '../data/contacts'
import { dayKey, formatDay } from '../data/dates'
import { docNumber } from '../data/folio'
import { formatMoney } from '../data/money'
import { formatQuantity } from '../data/quantity'
import { quoteSketches } from '../data/quote-document'
import { quoterSettings } from '../data/quoter'
import { billedQuantity, getQuote, getQuoteItems, isAreaItem, quoteLineNet, quoteState } from '../data/quotes'
import type { Business } from '../data/types'
import { colorDe, mueblesCliente } from '../ui/cliente3D'
import Furniture3D from '../ui/Furniture3D'
import Sketch from '../ui/Sketch'
import { useWakeLock } from '../ui/useTilt'
import VistaCliente from '../ui/VistaCliente'

/** Modo presentación: la cotización en limpio para enseñársela al cliente, sin costos, ganancia ni menús. */
export default function Present({ business }: { business: Business }) {
  const { id = '' } = useParams()
  useWakeLock()
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
  const data = useLiveQuery(async () => {
    const quote = await getQuote(id)
    if (!quote) return null
    return { quote, items: await getQuoteItems(id), contact: (await getContact(quote.contactId)) ?? undefined }
  }, [id])
  const suyo = data?.quote, muebles = useMemo(() => (suyo ? mueblesCliente(suyo, business) : []), [suyo, business]), [ve, setVe] = useState<number>()
  if (data === undefined) return <p className="loading">Cargando…</p>
  if (!data) return <section className="card"><h1>Cotización no encontrada</h1><Link to="/cotizaciones" className="btn primary">Volver</Link></section>
  const { quote, items, contact } = data
  const money = (c: number) => formatMoney(c, business.currency)
  const base = quote.quoter?.base
  let view: { W: number; H: number; patas: number; D: number; doors: number; drawers: number; front?: import('../data/bases').FrontPart[] } | undefined
  if (base) {
    try {
      const { W, cuerpo: H, patas, D } = medidas(base)
      const b = calcBase(base, quoterSettings(business).cfg).built
      if (W > 0 && H > 0) view = { W, H, patas, D: D || 400, doors: b.puertas, drawers: b.cajones, front: b.front }
    } catch { /* sin vista */ }
  }
  // Sin vista 3D: la foto que mandó el cliente o, si no hay, el primer boceto.
  const photo = view ? undefined : quote.refPhoto
  const drawing = view || photo || quote.noSketch ? undefined : quoteSketches(quote)[0]
  const state = quoteState(quote, today)
  return (
    <div className="present">
      <Link to={`/cotizaciones/${quote.id}`} className="present-close" aria-label="Salir de la presentación"><X size={22} aria-hidden /></Link>
      <header>
        {business.logo && <img src={business.logo} alt="" />}
        <div><h1>{business.name}</h1><p className="muted">Cotización {docNumber(quote)}{contact ? ` · ${contact.name}` : ''}</p></div>
      </header>
      <h2>{quote.title || 'Tu mueble a la medida'}</h2>
      {quote.color && <p>Color: <strong>{quote.color}</strong></p>}
      {muebles.length > 0 && (
        <section className="card">
          <h3>Ábrelo y míralo por dentro</h3>
          <ul className="moves present-3d">{muebles.map((m, i) => <li key={m.id}><button type="button" onClick={() => setVe(i)}><Box size={20} aria-hidden /><span>{m.nombre}</span><ChevronRight size={18} aria-hidden /></button></li>)}</ul>
        </section>
      )}
      {view && <Furniture3D width={view.W} height={view.H} patas={view.patas} depth={view.D} doors={view.doors} drawers={view.drawers} front={view.front} title={quote.title} business={business.name} />}
      {ve !== undefined && muebles[ve] && <VistaCliente business={business} muebles={muebles} ini={ve} look={{ ...colorDe(quote.color, business, quote.view3d?.color), nombre: quote.color }} onClose={() => setVe(undefined)} />}
      {photo && <img src={photo} alt="Foto de referencia del mueble" className="present-photo" />}
      {drawing && <Sketch drawing={drawing} share={false} />}
      {(quote.measurePhotos ?? []).map((src, i) => <img key={i} src={src} alt="Tu espacio con medidas" className="present-photo" />)}
      <section className="card">
        <ul className="moves">
          {items.map((i) => <li key={i.id}><span>{isAreaItem(i) ? `${formatQuantity(billedQuantity(i))} m²` : formatQuantity(i.quantity)} × {i.name}</span><strong>{money(quoteLineNet(i))}</strong></li>)}
        </ul>
        {quote.taxCents > 0 && <p className="total-line"><span>IVA {quote.taxRate}%</span><span>{money(quote.taxCents)}</span></p>}
        <p className="present-total"><span>Total</span><strong>{money(quote.totalCents)}</strong></p>
        {quote.advanceCents > 0 && <p className="total-line"><span>Anticipo para empezar</span><strong>{money(quote.advanceCents)}</strong></p>}
      </section>
      {(quote.options?.length ?? 0) > 0 && (
        <section className="card">
          <h3>Opciones</h3>
          <ul className="moves">{quote.options!.map((o, i) => <li key={i}><span><strong>{o.name}</strong>{quote.chosenOption === i ? ' ✓' : ''}<br /><small className="muted">{o.desc}</small></span><strong>{money(o.priceCents)}</strong></li>)}</ul>
        </section>
      )}
      {quote.notes && <p className="muted" style={{ whiteSpace: 'pre-wrap' }}>{quote.notes}</p>}
      {state === 'expired' && <p className="notice bad">Venció el {formatDay(quote.validUntil)}.</p>}
      {(state === 'pending' || state === 'expiring') && <p className="muted">Vigente hasta el {formatDay(quote.validUntil)}.</p>}
    </div>
  )
}
