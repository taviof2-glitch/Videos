import { RefPhotoField, useRefs } from '../ui/RefPhoto'
import QuoteCompare from '../ui/QuoteCompare'
import { LOST_REASONS, setLostReason } from '../data/crm'
import RenderCard from '../ui/RenderCard'
import ContractCard from '../ui/ContractCard'
import { useLiveQuery } from 'dexie-react-hooks'
import { passToJob } from '../data/accept'
import { useActor, useCan } from '../ui/actor'
import { notifyNewJob, notifySale } from '../ui/jobNotify'
import AcceptPanel from '../ui/AcceptPanel'
import QuoteExtras from '../ui/QuoteExtras'
import Editar3D from '../ui/Editar3D'
import Quote3D from '../ui/Quote3D'
import DeliveryHint from '../ui/DeliveryHint'
import QuoteColor from '../ui/QuoteColor'
import QuoteCheckCard from '../ui/QuoteCheckCard'
import { useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { docNumber } from '../data/folio'
import { getContact } from '../data/contacts'
import { overpaidCents } from '../data/debts'
import { dayKey, formatDay } from '../data/dates'
import { formatMoney } from '../data/money'
import { listProducts } from '../data/products'
import { cantidad, formatQuantity } from '../data/quantity'
import { buildQuoteDoc, quoteFileName, quoteImageName, quoteText } from '../data/quote-document'
import { billedQuantity, deleteQuote, getQuote, getQuoteItems, isAreaItem, quoteLineDiscount, quoteLineGross, quoteLineNet, setQuoteStatus, quoteLock, saleGone, reopenQuote, autoDeletable, deleteOn, keepQuote } from '../data/quotes'
import { whatsappLink } from '../data/reminder'
import type { Business } from '../data/types'
import Overpaid from '../ui/Overpaid'
import SaleMismatch from '../ui/SaleMismatch'
import { getTransaction } from '../data/transactions'
import QuoteBadge from '../ui/QuoteBadge'
import ShareFiles, { WhatsAppImage } from '../ui/ShareFiles'
import { CutListResults } from '../ui/CutListPanel'
import { projectTitle } from '../data/cutlist'
import { setQuoteSketch, sinNombrePropio } from '../data/quoter'
import PonleNombre from '../ui/PonleNombre'
import { STAGE_LABEL } from '../data/jobs'
import Sketch from '../ui/Sketch'
import DocPreview from '../ui/DocPreview'
import { quoteDesignedPdf, quoteImage } from '../ui/documents'
import { ChevronLeft } from 'lucide-react'

/** Detalle de una cotización: compartir, estado y «Me la aceptaron» (cobro y obra de una vez). */
export default function QuoteDetail({ business }: { business: Business }) {
  const { id = '' } = useParams()
  const refs = useRefs(business.id)
  const navigate = useNavigate()
  const navState = useLocation().state as { nueva?: boolean; convertir?: boolean; nombre?: boolean } | null
  const fresh = navState?.nueva === true
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
  const actor = useActor()
  const canVoid = useCan()('void')
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  // Con `convertir` llega con el panel del cobro ya abierto.
  const [accepting, setAccepting] = useState(navState?.convertir === true)
  // Sin el nombre del cliente, primero se pregunta (o se sigue así a propósito).
  const [nombre, setNombre] = useState<'obra' | 'aceptar' | undefined>(navState?.nombre ? 'obra' : undefined)
  // undefined = cargando, null = no existe
  const data = useLiveQuery(async () => {
    const quote = await getQuote(id)
    if (!quote) return null
    const sale = quote.transactionId ? await getTransaction(quote.transactionId) : undefined
    return { quote, items: await getQuoteItems(id), contact: (await getContact(quote.contactId)) ?? undefined, orphan: await saleGone(quote), lock: await quoteLock(quote), sale, overCents: sale && (await overpaidCents(sale)) }
  }, [id])
  const products = useLiveQuery(() => listProducts(business.id), [business.id])
  const [english, setEnglish] = useState(false)
  const doc = useMemo(() => (data ? buildQuoteDoc({ business, ...data, ...(english && { lang: 'en' as const }) }) : undefined), [business, data, english])

  if (data === undefined) return <p className="loading">Cargando…</p>
  if (data === null || !doc) {
    return (
      <section className="card">
        <h1>Cotización no encontrada</h1>
        <p className="muted">Puede que se haya borrado.</p>
        <Link to="/cotizaciones" className="btn primary">Volver a cotizaciones</Link>
      </section>
    )
  }

  const { quote, items, contact } = data
  const money = (c: number) => formatMoney(c, business.currency)
  const open = quote.status === 'pending' || quote.status === 'accepted'
  // Ya es obra y venta por cobrar, pero no han pagado nada: se sigue editando y su venta cambia con ella.
  const owed = quote.status === 'converted' && !data.lock
  const editable = open || owed
  const advance = quote.advanceCents ?? 0
  const text = quoteText(doc)

  async function run(action: () => Promise<unknown>) {
    setError('')
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción')
    }
  }

  const aObra = () => void run(async () => { const { sale } = await passToJob(quote.id); if (sale) void notifySale(business, sale.id, actor); void notifyNewJob(business.id, quote.id, actor); navigate(`/obras?abrir=${quote.id}`) })
  /** Sin el nombre del cliente se pregunta antes de seguir. */
  const conNombre = (que: 'obra' | 'aceptar') => { if (contact && sinNombrePropio(contact.name)) setNombre(que); else if (que === 'obra') aObra(); else setAccepting(true) }

  return (
    <>
      <section className="row-between">
        <Link to="/cotizaciones" className="back" aria-label="Volver a cotizaciones"><ChevronLeft size={24} strokeWidth={2} aria-hidden /></Link>
        <h1 className="grow">Cotización {docNumber(quote)}</h1>
      </section>
      {fresh && <p className="success">✓ Cotización creada. Ya puedes compartirla.</p>}

      <section className="card detail">
        <RefPhotoField id={quote.id} r={refs.get(quote.id)} />
        <div className="row-between">
          <strong>{quote.title || `Cotización ${docNumber(quote)}`}</strong>
          <QuoteBadge quote={quote} today={today} />
        </div>
        <dl>
          <dt>Cliente</dt><dd>{contact?.name ?? '—'}</dd>
          <dt>Vigencia hasta</dt><dd>{formatDay(quote.validUntil)}</dd>
        </dl>
      </section>

      <section className="card">
        <h2>Artículos</h2>
        <ul className="moves">
          {items.map((i) => (
            <li key={i.id}>
              <span>
                {isAreaItem(i) ? `${formatQuantity(billedQuantity(i))} m²` : cantidad(i.quantity, i.unit)} × {i.name}
                <small className="muted">
                  {isAreaItem(i) ? ` · ${formatQuantity(i.quantity)} pza de ${formatQuantity(i.width!)} × ${formatQuantity(i.height!)} m` : ''} · {money(i.unitPriceCents)} c/{isAreaItem(i) ? 'm²' : 'u'}
                  {quoteLineDiscount(i) ? ` · desc. ${i.discountType === 'percent' ? `${i.discountValue}% ` : ''}−${money(quoteLineDiscount(i))}` : ''}
                </small>
              </span>
              <strong>{money(quoteLineNet(i))}</strong>
            </li>
          ))}
        </ul>
        {!data.orphan && <Editar3D business={business} quote={quote} abierta={editable || quote.status === 'rejected'} />}
        <div className="totals">
          {(quote.discountCents ?? 0) > 0 && <p className="total-line"><span>Importe</span><span>{money(items.reduce((sum, i) => sum + quoteLineGross(i), 0))}</span></p>}
          {(quote.discountCents ?? 0) > 0 && <p className="total-line"><span>Descuentos</span><span>−{money(quote.discountCents)}</span></p>}
          {quote.taxCents > 0 && <p className="total-line"><span>Subtotal</span><span>{money(quote.subtotalCents)}</span></p>}
          {quote.taxCents > 0 && <p className="total-line"><span>IVA {quote.taxRate}%</span><span>{money(quote.taxCents)}</span></p>}
          <p className="total-line"><span>Total</span><strong>{money(quote.totalCents)}</strong></p>
          {advance > 0 && <p className="total-line"><span>Anticipo</span><span>{money(advance)}</span></p>}
          {advance > 0 && <p className="total-line"><span>Saldo</span><strong>{money(quote.totalCents - advance)}</strong></p>}
          {quote.payBy && <p className="total-line"><span>Fecha estimada de pago</span><span>{formatDay(quote.payBy)}</span></p>}
        </div>
        {quote.notes && <p className="muted notes">{quote.notes}</p>}
      </section>

      <QuoteCheckCard business={business} quote={quote} items={items} contact={contact} today={today} />
      <DeliveryHint business={business} quote={quote} />
      <QuoteCompare business={business} quote={quote} items={items} />
      <h2 className="step-h out"><b>1</b>Mándala al cliente</h2>
      <label className="check"><input type="checkbox" checked={english} onChange={(e) => setEnglish(e.target.checked)} /> Mandarla en inglés (para clientes de Estados Unidos)</label>
      {english && <p className="muted">Los letreros y las fechas salen en inglés. Lo que tú escribiste (nombre del mueble y notas) sale tal cual.</p>}
      <DocPreview render={() => quoteImage(doc, business.logo)} label="Vista previa de la cotización" deps={[doc, business.logo]} />
      <WhatsAppImage title={heading(doc)} text={text} waLink={whatsappLink(text, contact?.phone ?? '', business.country)} image={async () => ({ blob: await quoteImage(doc, business.logo), filename: quoteImageName(doc) })} />
      {contact && !contact.phone && <p className="muted">{contact.name} no tiene teléfono: en WhatsApp elegirás a quién enviarla.</p>}
      <ShareFiles
        title={heading(doc)}
        text={text}
        pdf={async () => ({ blob: new Blob([(await quoteDesignedPdf(doc, business.logo)) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), filename: quoteFileName(doc) })}
        image={async () => ({ blob: await quoteImage(doc, business.logo), filename: quoteImageName(doc) })}
      />
      <Link to={`/presentar/${quote.id}`} className="btn ghost">Enseñar al cliente (sin costos)</Link>
      {quote.house && editable && <Link to={`/casa?id=${quote.id}`} className="btn ghost">Seguir editando la casa</Link>}
      <h2 className="step-h out"><b>2</b>¿Qué sigue?</h2>
      {nombre && <PonleNombre business={business} quoteId={quote.id} onCancel={() => setNombre(undefined)} onListo={() => { setNombre(undefined); if (nombre === 'obra') aObra(); else setAccepting(true) }} />}
      {quote.status === 'converted' && quote.transactionId && !data.orphan && <Link to={`/venta/${quote.transactionId}`} state={{ from: `/cotizaciones/${quote.id}` }} className="btn primary">Ver la venta</Link>}
      {owed && <p className="muted">Todavía no te pagan nada. Si cambias la cotización, su venta por cobrar cambia igual.</p>}
      {owed && quote.job && !canVoid && <p className="muted">¿Ya no se va a hacer? Pídele al dueño que quite la obra y su venta.</p>}
      {owed && quote.job && canVoid && <p className="muted">¿Ya no se va a hacer? <Link to={`/obras?abrir=${quote.id}`} className="link">Ábrela en Obras</Link> y, hasta abajo, quita la obra y su venta.</p>}
      <Overpaid business={business} sale={data.sale} overCents={data.overCents} quote={quote} />
      {!data.orphan && <SaleMismatch business={business} quote={quote} sale={data.sale} />}
      {data.orphan && (
        <p className="notice warn">La venta de esta cotización se borró. <button type="button" className="link" onClick={() => void run(() => reopenQuote(quote.id))}>Dejarla como aceptada</button> para poder cobrarla o cambiarla.</p>
      )}

      {open && (
        <>
          {accepting ? (
            <AcceptPanel
              business={business} quote={quote} today={today} stock={items.some((i) => !!i.productId)}
              lowStock={items.flatMap((i) => {
                const p = products?.find((x) => x.id === i.productId)
                return p && !p.madeToOrder && i.quantity > p.stock ? [`${p.name}: pides ${formatQuantity(i.quantity)} y hay ${formatQuantity(Math.max(p.stock, 0))}`] : []
              })}
              onCancel={() => setAccepting(false)}
              onDone={(r) => navigate(`/obras?abrir=${quote.id}`, { state: { cobro: { id: quote.id, saleId: r.sale.id, paidCents: r.paidCents, restCents: r.restCents } } })}
            />
          ) : nombre ? null : (
            <button type="button" className="btn primary" onClick={() => conNombre('aceptar')}>{quote.job ? 'Se recibió el anticipo' : 'Me la aceptaron'}</button>
          )}
          <div className="quick">
            <button type="button" className="btn ghost" onClick={() => void run(() => setQuoteStatus(quote.id, 'rejected'))}>Rechazar</button>
            <Link to="/agenda" state={{ cita: { kind: 'medir', contactId: quote.contactId, title: quote.title || `Cotización ${docNumber(quote)}`, linkId: quote.id } }} className="btn ghost">Agendar visita para medir</Link>
          </div>
        </>
      )}
      {quote.status === 'rejected' && (
        <>
          <div className="chips wrap" role="group" aria-label="Por qué no se concretó"><small className="muted">¿Por qué no se hizo?</small>{LOST_REASONS.map((r) => <button key={r} type="button" className={`chip ${quote.lostReason === r ? 'on' : ''}`} aria-pressed={quote.lostReason === r} onClick={() => void run(() => setLostReason(quote.id, r))}>{r}</button>)}</div>
          <button type="button" className="btn ghost" onClick={() => void run(() => setQuoteStatus(quote.id, 'pending'))}>Reabrir como pendiente</button>
        </>
      )}

      {error && <p className="error" role="alert">{error}</p>}

      {autoDeletable(quote) && (
        <p className="note-box">Si no se concreta, esta cotización se borra sola el <strong>{formatDay(deleteOn(quote, business.timezone))}</strong>. <button type="button" className="link" onClick={() => void run(() => keepQuote(quote.id, today, business.timezone))}>Conservar 30 días más</button></p>
      )}
      {quote.job && (
        <Link to={`/obras?abrir=${quote.id}`} className="alert">Obra en el taller: {STAGE_LABEL[quote.job.stage]}{quote.job.deliveryDate ? ` · entrega ${formatDay(quote.job.deliveryDate)}` : ''}<span>Ver</span></Link>
      )}
      {(editable || quote.status === 'rejected') && !!quote.quoter && <Link to={`/cotizador?q=${quote.id}`} className="btn ghost">Editar en el Cotizador</Link>}
      {open ? (
        <details className="more-fold">
          <summary>Más opciones</summary>
          <div className="more-fold-body">
            {quote.status === 'pending'
              ? <button type="button" className="btn ghost" onClick={() => void run(() => setQuoteStatus(quote.id, 'accepted'))}>Aceptada, todavía sin anticipo</button>
              : <button type="button" className="btn ghost" onClick={() => void run(() => setQuoteStatus(quote.id, 'pending'))}>Volver a pendiente</button>}
            {!quote.job && <button type="button" className="btn ghost" onClick={() => conNombre('obra')}>Pasar a obra sin anticipo (queda por cobrar)</button>}
            <Link to={`/cotizaciones/${quote.id}/editar`} className="btn ghost">{quote.quoter ? 'Editar a mano' : 'Editar la cotización'}</Link>
          </div>
        </details>
      ) : quote.status === 'rejected' || owed ? (
        <Link to={`/cotizaciones/${quote.id}/editar`} className="btn ghost">{quote.quoter ? 'Editar a mano' : 'Editar la cotización'}</Link>
      ) : null}
      {!open && quote.status !== 'rejected' && !quote.job && !data.orphan && <button type="button" className="btn ghost" onClick={() => conNombre('obra')}>Pasar a obra (seguimiento en el taller)</button>}

      <details className="more-fold">
        <summary>Más: color, imagen con IA, contrato, opciones y 3D</summary>
        <div className="more-fold-body">
          <QuoteColor business={business} quote={quote} />
          <RenderCard quote={quote} />
          <ContractCard business={business} quote={quote} items={items} contact={contact} today={today} />
          <QuoteExtras business={business} quote={quote} contact={contact} open={editable} />
          <Quote3D business={business} quote={quote} contact={contact} />
        </div>
      </details>

      {quote.quoter?.cut && (
        <details className="card cut-saved">
          <summary>
            <strong>Despiece</strong> <small className="muted">{projectTitle([quote.quoter.cut.spec, ...(quote.quoter.cut.more ?? [])])} · solo para ti, no se manda al cliente</small>
          </summary>
          <label className="check"><input type="checkbox" checked={!!quote.quoter.sketch} onChange={(e) => void run(() => setQuoteSketch(quote.id, e.target.checked))} /><span>Incluir el boceto en la cotización que recibe el cliente (imagen y PDF)</span></label>
          {[quote.quoter.cut.spec, ...(quote.quoter.cut.more ?? [])].map((sp, i) => <Sketch key={i} spec={sp} />)}
          <CutListResults business={business} specs={[quote.quoter.cut.spec, ...(quote.quoter.cut.more ?? [])]} girar={quote.quoter.cut.girar} pieces={quote.quoter.cut.pieces} sheetPlan={quote.quoter.sheetPlan} quote={quote} />
        </details>
      )}

      {quote.status !== 'converted' && (
        <>
          {confirmDelete ? (
            <section className="card confirm">
              <p>¿Borrar la cotización {docNumber(quote)}?</p>
              <div className="quick">
                <button type="button" className="btn ghost" onClick={() => setConfirmDelete(false)}>Cancelar</button>
                <button type="button" className="btn expense" onClick={() => void run(async () => { await deleteQuote(quote.id); navigate('/cotizaciones', { replace: true }) })}>Sí, borrar</button>
              </div>
            </section>
          ) : (
            <button type="button" className="btn danger-text" onClick={() => setConfirmDelete(true)}>Borrar cotización</button>
          )}
        </>
      )}
    </>
  )
}

const heading = (d: { numberLabel: string; title: string }) => `Cotización ${d.numberLabel}${d.title ? ` · ${d.title}` : ''}`
