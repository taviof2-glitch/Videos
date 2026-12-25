import QuickReplies from '../ui/QuickReplies'
import JobClose from '../ui/JobClose'
import JobDeliver from '../ui/JobDeliver'
import { canRecordVideo, progressVideo } from '../ui/progressVideo'
import { useLiveQuery } from 'dexie-react-hooks'
import DateInput from '../ui/DateInput'
import { QuickPayment } from '../ui/AdvanceField'
import Overpaid from '../ui/Overpaid'
import SaleMismatch from '../ui/SaleMismatch'
import AcceptPanel from '../ui/AcceptPanel'
import PonleNombre from '../ui/PonleNombre'
import { sinNombrePropio } from '../data/quoter'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { getContact, listContacts } from '../data/contacts'
import { weekdayShort, addDays, addMonths, dayKey, dayNumber, formatDay, monthStart, periodLabel, weekStart } from '../data/dates'
import { docNumber } from '../data/folio'
import { deliverStep, parseHours, addJobPhoto, awaitingPayment, balanceReminder, dueThisWeek, findJob, isDelivered, isLate, listJobs, MAX_JOB_PHOTOS, newTrackToken, removeJob, removeJobPhoto, salesForJobs, pendingJobs, setNoJob, trackUrl, setJobPaid, STAGE_LABEL, STAGES, updateJob, warrantyUntil, type JobItem } from '../data/jobs'
import { dismissJobSales, jobsWithoutSale, passToJob, registerJobSale, removeJobAndSale } from '../data/accept'
import { jobProfit, profitVerdict } from '../data/jobProfit'
import { formatMoney, formatMoneyTiny, parseMoney } from '../data/money'
import { fillReply } from '../data/quickReplies'
import { listQuotes } from '../data/quotes'
import { invoiceLocked } from '../data/transactions'
import { cantidad } from '../data/quantity'
import { quoterSettings } from '../data/quoter'
import { whatsappLink } from '../data/reminder'
import type { Business, JobStage, PaymentMethod } from '../data/types'
import { useActor, useCan } from '../ui/actor'
import Editar3D from '../ui/Editar3D'
import PushToggle from '../ui/PushToggle'
import AfterSaleCard from '../ui/AfterSaleCard'
import { RefPhotoField, RefThumb, useRefs } from '../ui/RefPhoto'
import type { Ref } from '../data/refPhoto'
import { capacity, deliveryLoad, hoursAssumed, jobHours } from '../data/capacity'
import { beforeAfterImage } from '../ui/beforeAfter'
import { afterSaleMessage } from '../data/aftersale'
import ShareLink from '../ui/ShareLink'
import { advanceJob, notifyNewJob, notifySale } from '../ui/jobNotify'
import { celebrate } from '../ui/celebrate'
import MaterialUseCard from '../ui/MaterialUseCard'
import { JobCostList, JobTimerCard } from '../ui/JobTimer'
import JobMaterial from '../ui/JobMaterial'
import BoughtMaterial from '../ui/BoughtMaterial'
import JobBoard from '../ui/JobBoard'
import Hint from '../ui/Hint'
import { canShareFiles, shareFiles } from '../ui/share'
import JobChanges from '../ui/JobChanges'
import JobNotes from '../ui/JobNotes'
import { settleJob } from '../data/settle'
import { METHODS, METHOD_LABEL } from '../data/methods'
import { qrSvg } from '../data/qr'
import { escHtml, openPrint } from '../ui/printHtml'
import { timerHasHours } from '../data/jobTimer'
import { materialShortage, type CutNote } from '../data/materialUse'
import { fromCutPieces, labelsPdf } from '../data/labels'
import { downloadBlob } from '../ui/share'
import { preparePhoto } from '../ui/logo'
import { CalendarClock, ChevronLeft, ChevronRight, Hammer, Palette, TriangleAlert } from 'lucide-react'
import { explicar } from '../ui/forms'

/** Obras del taller: en qué etapa va cada una, cuándo se entrega y cuánto dejó. */
type View = 'lista' | 'tablero' | 'fechas'

export default function Jobs({ business }: { business: Business }) {
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
  const [params] = useSearchParams()
  const [open, setOpen] = useState<string | undefined>(() => params.get('abrir') ?? undefined)
  const [adding, setAdding] = useState(false)
  // Lista, columnas o fechas: se recuerda en este teléfono.
  const [view, setViewRaw] = useState<View>(() => { try { const v = localStorage.getItem('houselite-obras-vista'); return v === 'tablero' || v === 'fechas' ? v : 'lista' } catch { return 'lista' } })
  const setView = (v: View) => { setViewRaw(v); try { localStorage.setItem('houselite-obras-vista', v) } catch { /* sin espacio */ } }
  const [boardError, setBoardError] = useState('')
  // Al cambiar de etapa la tarjeta pasa a otra lista y se vuelve a crear: lo que debe seguir a la vista (vistazo,
  // detalles, avisos, la pregunta del material y el aviso del cobro) se guarda aquí, por obra.
  const [settled, setSettled] = useState<SettledNote>()
  const [peekId, setPeekId] = useState<string>()
  const [detId, setDetId] = useState<string | undefined>(() => params.get('abrir') ?? undefined)
  const [flash, setFlash] = useState<Record<string, Flash>>({})
  const note = (id: string, patch: Flash) => setFlash((f) => ({ ...f, [id]: { ...f[id], ...patch } }))
  // Antes de anotar un cobro se pregunta cómo pagaron. 'etapa' = además pasa a «Liquidado»; 'pagado' = solo se cobra.
  const [ask, setAsk] = useState<{ id: string; how: 'etapa' | 'pagado' }>()
  // «Entregar y cobrar»: qué obra lo tiene abierto y en qué paso va.
  const [guide, setGuide] = useState<{ id: string; step: number }>()
  const [boardNote, setBoardNote] = useState<CutNote & { id: string }>()
  const actor = useActor()
  const can = useCan()
  const jobs = useLiveQuery(() => listJobs(business.id), [business.id])
  const contacts = useLiveQuery(async () => new Map((await listContacts(business.id, 'customer')).map((c) => [c.id, c])), [business.id])
  const refs = useRefs(business.id)
  const names = useMemo(() => new Map([...(contacts ?? [])].map(([id, c]) => [id, c.name])), [contacts])
  const target = params.get('abrir')
  // Un enlace viejo (o la obra abierta mientras se sincroniza) puede traer el id de la venta: es la misma obra.
  const same = (q: JobItem, id?: string) => !!id && (q.id === id || q.sale?.id === id)
  useEffect(() => { if (target && jobs) document.getElementById(`obra-${findJob(jobs, target)?.id ?? target}`)?.scrollIntoView({ block: 'start' }) }, [target, !!jobs])
  // La obra que acaba de cambiar de etapa se sigue a donde quedó (otra lista, o «Terminadas» al fondo).
  const [moved, setMoved] = useState<string>()
  const movedStage = moved && jobs?.find((j) => j.id === moved)?.job.stage
  useEffect(() => { if (moved) document.getElementById(`obra-${moved}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [moved, movedStage])
  const [month, setMonth] = useState(() => monthStart(today))
  const [day, setDay] = useState<string>()
  const money = (c: number) => formatMoney(c, business.currency)
  // Desde Columnas o Fechas: abre la obra en la lista y la deja a la vista.
  const go = (id: string) => { setView('lista'); setOpen(id); setTimeout(() => document.getElementById(`obra-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80) }
  if (!jobs) return <p className="loading">Cargando…</p>

  const fail = (id: string) => (e: unknown) => note(id, { error: e instanceof Error ? e.message : 'No se pudo guardar' })
  // Cada paso avisa a los demás teléfonos del equipo y, al entrar a corte, descuenta el material del taller.
  const advance = async (item: JobItem, stage: JobStage) => {
    const { cut } = await advanceJob(business, item, stage, { today, actor, customer: names.get(item.contactId ?? '') ?? 'Cliente' })
    // Al pasar a «Material comprado» se pregunta ahí mismo cuánto se gastó.
    note(item.id, { error: undefined, cut, askMat: stage === 'material' && can('balance') && !item.spentCents && item.job.realMaterialCents === undefined })
    setMoved(item.id)
  }
  // Pasar a «Liquidado» con saldo anota dinero: primero se confirma y se elige la forma de pago.
  const toStage = (item: JobItem, stage: JobStage) => {
    if (stage === 'liquidado' && item.balanceCents > 0) return setAsk({ id: item.id, how: 'etapa' })
    void advance(item, stage).then(() => {
      celebrate(STAGE_LABEL[stage])
      // Al instalar sigue entregar y cobrar: se abre su paso a paso.
      if (stage === 'instalado' && !isDelivered(item.job)) { setOpen(item.id); setGuide({ id: item.id, step: deliverStep(item.job, item.balanceCents) }) }
    }, fail(item.id))
  }
  const asked = ask && jobs.find((j) => j.id === ask.id)
  // Liquidar anota el dinero: la cotización se vuelve venta pagada o se abona lo que faltaba de la venta fiada.
  const pay = (item: JobItem, how: 'etapa' | 'pagado', method: PaymentMethod) => {
    setAsk(undefined)
    void (async () => {
      const r = await settleJob(business.id, item.id, method)
      if (how === 'etapa') await advance(item, 'liquidado')
      if (r.cents > 0) setSettled({ id: item.id, text: `Se anotó el cobro de ${money(r.cents)} (${METHOD_LABEL[method]}).`, saleId: r.saleId })
      setGuide((g) => (g?.id === item.id ? { ...g, step: 3 } : g))
      celebrate(r.cents > 0 ? `Cobro anotado · ${money(r.cents)}` : STAGE_LABEL.liquidado)
    })().catch(fail(item.id))
  }
  const card = (q: JobItem) => (
    <JobCard key={q.id} business={business} item={q} refp={refs.get(q.id)} phone={contacts?.get(q.contactId ?? '')?.phone ?? ''} customer={names.get(q.contactId ?? '') ?? 'Cliente'} today={today} money={money}
      open={same(q, open)} onToggle={() => setOpen(same(q, open) ? undefined : q.id)} peek={same(q, peekId)} onPeek={(on) => setPeekId(on ? q.id : undefined)} det={same(q, detId)} onDet={(on) => setDetId(on ? q.id : undefined)}
      flash={flash[q.id]} onNote={(patch) => note(q.id, patch)} settled={settled?.id === q.id ? settled : undefined} onStage={(stage) => toStage(q, stage)} onAskPay={(how) => setAsk({ id: q.id, how })}
      step={guide && same(q, guide.id) ? guide.step : undefined} onGuide={(step) => setGuide(step === undefined ? undefined : { id: q.id, step })} />
  )

  const late = jobs.filter((q) => isLate(q.job, today))
  const week = jobs.filter((q) => dueThisWeek(q.job, today))
  const active = jobs.filter((q) => q.job.stage !== 'liquidado')
  const upcoming = jobs.filter((q) => q.job.deliveryDate && !isDelivered(q.job)).sort((a, b) => a.job!.deliveryDate!.localeCompare(b.job!.deliveryDate!))

  return (
    <>
      <section className="row-between">
        <h1>Obras <Hint title="Obras">Cada obra avanza por etapas hasta entregarla y cobrarla. En «Columnas» las ves por etapa y las pasas de etapa arrastrando; en «Fechas» ves el calendario de entregas. La franja verde de cada obra te dice cuánto te deja.</Hint></h1>
      </section>
      <nav className="link-row" aria-label="Atajos de obras">
        <Link to="/modo-taller" className="chip">Modo taller</Link>
        <Link to="/plan" className="chip">Plan de la semana</Link>
        <Link to="/material-necesario" className="chip">Qué comprar</Link>
        <Link to="/agenda" className="chip">Agenda</Link>
      </nav>
      {active.length > 0 && (
        <section className="job-sum" aria-label="Resumen de obras">
          <div><strong>{active.length}</strong><small>En proceso</small></div>
          <div><strong>{formatMoneyTiny(active.reduce((t, q) => t + Math.max(0, q.balanceCents), 0), business.currency)}</strong><small>Por cobrar</small></div>
          <div><strong>{week.length}</strong><small>Esta semana</small></div>
          <div><strong className={late.length ? 'neg' : ''}>{late.length}</strong><small>Atrasadas</small></div>
        </section>
      )}
      {jobs.length === 0 && <p className="muted">Lo que ya te aceptaron (cotizaciones o ventas fiadas): en qué etapa va cada obra, cuándo se entrega y cuánto falta cobrar.</p>}
      <PendingJobs business={business} names={names} today={today} onOpen={setOpen} />
      <JobsNoSale business={business} jobs={jobs} names={names} money={money} />

      {jobs.length > 0 && active.length === 0 && !adding && <p className="muted">No hay obras en curso. Las terminadas están abajo.</p>}
      {jobs.length === 0 && !adding && (
        <section className="card empty-state">
          <Hammer aria-hidden strokeWidth={1.75} />
          <h2>Aún no tienes obras</h2>
          <p className="muted">Cuando un cliente acepte una cotización o le fíes una venta por hacer, pásala a obra para seguirla hasta entregarla y cobrarla.</p>
        </section>
      )}

      {jobs.length > 0 && (
        <div className="seg three" role="tablist" aria-label="Cómo ver las obras">
          {(['lista', 'tablero', 'fechas'] as const).map((v) => <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{v === 'lista' ? 'Lista' : v === 'tablero' ? 'Columnas' : 'Fechas'}</button>)}
        </div>
      )}
      {view === 'tablero' && active.length > 0 && (
        <>
          <JobBoard business={business} jobs={active} names={names} refs={refs} today={today} money={money} onError={setBoardError} onOpen={go} onMoved={(id, cut) => { setBoardError(''); setBoardNote(cut && { id, ...cut }); note(id, { cut }) }} />
          {boardError && <p className="note-box bad" role="alert">{boardError}</p>}
          {boardNote && <p className={`note-box ${boardNote.ok ? 'ok' : 'warn'}`} role="status">{boardNote.ok && '✓ '}{boardNote.text}{boardNote.choose && <> <button type="button" className="link" onClick={() => { setDetId(boardNote.id); go(boardNote.id) }}>Elegir el color</button></>}</p>}
          <small className="muted">Arrastra de la agarradera (⋮⋮) o usa las flechas. Para liquidar una obra, ábrela en la lista: ahí se registra el cobro.</small>
        </>
      )}

      {view === 'fechas' && jobs.length > 0 && (
        <>
      {jobs.length > 0 && upcoming.length > 0 && (
        <section className="card">
          {upcoming.length > 0 && (
            <>
              <h2>Próximas entregas</h2>
              <ul className="fixed-paid">
                {upcoming.slice(0, 6).map((q) => (
                  <li key={q.id}>
                    <button type="button" className="link" onClick={() => go(q.id)}>{formatDay(q.job.deliveryDate!)} · {names.get(q.contactId ?? '') ?? 'Cliente'} · {q.title}</button>
                    {isLate(q.job, today) && <span className="badge out">Atrasada</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {jobs.some((q) => q.job.deliveryDate) && (
        <section className="card">
          <div className="period-nav">
            <button type="button" className="icon-btn" aria-label="Mes anterior" onClick={() => { setMonth(addMonths(month, -1)); setDay(undefined) }}><ChevronLeft aria-hidden /></button>
            <strong className="grow">{periodLabel('month', month)}</strong>
            <button type="button" className="icon-btn" aria-label="Mes siguiente" onClick={() => { setMonth(addMonths(month, 1)); setDay(undefined) }}><ChevronRight aria-hidden /></button>
          </div>
          <div className="cal" role="grid" aria-label="Calendario de entregas">
            {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <span key={i} className="cal-head" aria-hidden>{d}</span>)}
            {Array.from({ length: 42 }, (_, i) => addDays(weekStart(month), i)).map((d) => {
              const here = jobs.filter((q) => q.job.deliveryDate === d)
              const inMonth = d.slice(0, 7) === month.slice(0, 7)
              const lateHere = here.some((q) => isLate(q.job, today))
              return (
                <button key={d} type="button" role="gridcell" disabled={!here.length} aria-pressed={day === d} aria-label={`${formatDay(d)}${here.length ? `: ${here.length === 1 ? '1 entrega' : `${here.length} entregas`}` : ''}`}
                  className={`cal-day${inMonth ? '' : ' out'}${d === today ? ' today' : ''}${here.length ? ' has' : ''}${lateHere ? ' late' : ''}${day === d ? ' on' : ''}`} onClick={() => setDay(day === d ? undefined : d)}>
                  {dayNumber(d)}
                  {here.length > 0 && <span className="cal-dot" aria-hidden>{here.length}</span>}
                </button>
              )
            })}
          </div>
          {day && (
            <ul className="fixed-paid">
              {jobs.filter((q) => q.job.deliveryDate === day).map((q) => (
                <li key={q.id}><button type="button" className="link" onClick={() => go(q.id)}>{names.get(q.contactId ?? '') ?? 'Cliente'} · {q.title} · {STAGE_LABEL[q.job.stage]}</button></li>
              ))}
            </ul>
          )}
        </section>
      )}

      {jobs.length > 0 && (() => {
        const cap = capacity(business, jobs, today)
        return <p className="note-box"><CalendarClock className="i-inline" aria-hidden /> Tienes unas <strong>{cap.backlogHours} h</strong> de trabajo en el taller (≈ {cap.backlogDays} días de {cap.hoursPerDay} h). Una obra nueva de 2 días podría entregarse el <strong>{formatDay(cap.nextDelivery)}</strong>.</p>
      })()}
          {!jobs.some((q) => q.job.deliveryDate) && <p className="muted">Ninguna obra tiene fecha de entrega todavía. Ábrela y ponle su fecha para verla aquí.</p>}
        </>
      )}

      {view === 'lista' && STAGES.filter((stage) => stage !== 'liquidado').map((stage) => {
        const here = jobs.filter((q) => q.job.stage === stage)
        if (!here.length) return null
        return (
          <section key={stage} className="job-stage">
            <h2><i className={`stage-dot st-${stage}`} aria-hidden />{STAGE_LABEL[stage]} <small className="muted">({here.length})</small></h2>
            <ul className="fixed-list job-rows">
              {here.map(card)}
            </ul>
          </section>
        )
      })}

      {(() => {
        // Las terminadas (instaladas y liquidadas) ya no estorban en la lista: quedan aquí guardadas por si se ocupan.
        const done = jobs.filter((q) => q.job.stage === 'liquidado').sort((a, b) => (b.job.deliveredAt ?? b.job.startedAt ?? '').localeCompare(a.job.deliveredAt ?? a.job.startedAt ?? ''))
        if (!done.length) return null
        return (
          <details className="card job-done" open={done.some((q) => same(q, open) || q.id === settled?.id) || undefined}>
            <summary><strong>Terminadas</strong> <small className="muted">({done.length}) · ya entregadas y pagadas</small></summary>
            <ul className="fixed-list job-rows">
              {done.map(card)}
            </ul>
          </details>
        )
      })()}

      {view === 'lista' && <AfterSaleCard business={business} today={today} />}
      {adding ? <AddJob business={business} names={names} onDone={() => setAdding(false)} /> : <button type="button" className={`btn ${guide ? 'ghost' : 'primary'}`} onClick={() => setAdding(true)}>Agregar obra</button>}
      <PushToggle business={business} />
      {ask && asked && <PaySheet item={asked} customer={names.get(asked.contactId ?? '') ?? 'Cliente'} settles={ask.how === 'etapa'} money={money} onCancel={() => setAsk(undefined)} onConfirm={(method) => pay(asked, ask.how, method)} />}
    </>
  )
}

/** Lo que se anotó al liquidar una obra, para avisarlo con el enlace a la venta. */
type SettledNote = { id: string; text: string; saleId?: string }
/** Anticipo o pago recién anotado con «Se recibió el anticipo», para ofrecer el recibo. */
type Cobro = { id: string; saleId: string; paidCents: number; restCents: number; abono?: boolean }
/** Avisos de una obra que deben sobrevivir al cambio de etapa: material descontado, pregunta del material y error. */
type Flash = { cut?: CutNote; askMat?: boolean; error?: string }

/** Hoja para confirmar un cobro: cuánto se va a anotar y cómo pagaron. Nada entra a Balance sin pasar por aquí. */
function PaySheet({ item, customer, settles, money, onCancel, onConfirm }: { item: JobItem; customer: string; settles: boolean; money: (c: number) => string; onCancel: () => void; onConfirm: (method: PaymentMethod) => void }) {
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const sheet = useRef<HTMLDivElement>(null)
  useEffect(() => { sheet.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus() }, [])
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Registrar cobro" onClick={(e) => { if (e.target === e.currentTarget) onCancel() }} onKeyDown={(e) => { if (e.key === 'Escape') onCancel() }}>
      <div className="sheet" ref={sheet}>
        <h2>Vas a registrar <span className="money">{money(item.balanceCents)}</span> cobrados</h2>
        <p className="muted">{customer} · {item.title}. Entra a tu Balance como dinero recibido{settles ? ' y la obra queda liquidada' : ''}.</p>
        <strong>¿Cómo te pagaron?</strong>
        <div className="proj-chips" role="group" aria-label="Forma de pago">
          {METHODS.map((m) => <button key={m.value} type="button" className={`chip ${method === m.value ? 'on' : ''}`} aria-pressed={method === m.value} onClick={() => setMethod(m.value)}>{m.label}</button>)}
        </div>
        <div className="quick">
          <button type="button" className="btn ghost" onClick={onCancel}>Cancelar</button>
          <button type="button" className="btn sale" onClick={() => onConfirm(method)}>Registrar cobro</button>
        </div>
      </div>
    </div>
  )
}

/** Tres vistas: renglón chico, vistazo (`peek`, lo más importante) y la obra completa (`open`), con sus detalles aparte (`det`). */
function JobCard({ business, item, customer, phone, today, open, onToggle, peek, onPeek, det, onDet, flash, onNote, money, refp, settled, onStage, onAskPay, step, onGuide }: {
  business: Business; item: JobItem; refp?: Ref; customer: string; phone: string; today: string; money: (c: number) => string
  open: boolean; onToggle: () => void; peek: boolean; onPeek: (on: boolean) => void; det: boolean; onDet: (on: boolean) => void
  flash?: Flash; onNote: (patch: Flash) => void; settled?: SettledNote; onStage: (stage: JobStage) => void; onAskPay: (how: 'etapa' | 'pagado') => void
  /** Paso de «Entregar y cobrar» (sin él, cerrado). */
  step?: number; onGuide: (step: number | undefined) => void
}) {
  const { job } = item
  const can = useCan()
  const i = STAGES.indexOf(job.stage)
  const setError = (error: string) => onNote({ error })
  const run = (p: Promise<unknown>) => void p.catch((e) => setError(e instanceof Error ? e.message : 'No se pudo guardar'))
  const error = flash?.error
  // Abre los detalles en «Material de la obra», donde se elige y se descuenta.
  const toPart = (part: 'material' | 'lleva') => { if (!open) onToggle(); onDet(true); setTimeout(() => document.getElementById(`${part}-${item.id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 120) }
  const cutMsg = flash?.cut && (flash.cut.ok ? <p className="success" role="status">✓ {flash.cut.text}</p> : (
    // Mientras no se elija el color el aviso sigue; al descontarlo se quita.
    !(flash.cut.choose && job.materialUse) && <p className="note-box warn" role="status">{flash.cut.text}{flash.cut.choose && <> <button type="button" className="link" onClick={() => toPart('material')}>Elegir el color</button></>}</p>
  ))
  // «Se recibió el anticipo»: el panel de cobro y su aviso (que también llega de la cotización al aceptarla ahí).
  const location = useLocation()
  const [paying, setPaying] = useState(false)
  const [cobro, setCobro] = useState<Cobro | undefined>(() => (location.state as { cobro?: Cobro } | null)?.cobro)
  const paidNote = settled && <p className="success" role="status">✓ {settled.text}{settled.saleId && <> <Link to={`/venta/${settled.saleId}`} state={{ from: `/obras?abrir=${item.id}` }}>Ver la venta</Link></>}</p>
  const askMat = flash?.askMat && <BoughtMaterial business={business} jobId={item.id} ask onClose={() => onNote({ askMat: false })} />
  const short = !job.materialUse && i < STAGES.indexOf('corte') && item.quote ? materialShortage(business, item.quote) : []
  const lack = short.filter((x) => !x.choose)
  const pick = short.filter((x) => x.choose)
  const late = isLate(job, today)
  const when = isDelivered(job) && job.deliveredAt ? job.deliveredAt : job.deliveryDate
  const badge = job.deliveryDate && when && <span className={`badge ${late ? 'out' : isDelivered(job) ? 'ok' : 'muted'}`}>{late ? 'Atrasada · ' : isDelivered(job) ? 'Entregada · ' : 'Entrega '}{weekdayShort(when)} {formatDay(when)}</span>
  if (!open) return (
    <li className={`job-row ${peek ? 'peek' : ''}`} id={`obra-${item.id}`}>
      <button type="button" className="job-row-head" aria-expanded={peek} onClick={() => onPeek(!peek)}>
        <span className="with-ref">
          <RefThumb r={refp} />
          <span className="grow">
            <span className="row-between"><strong>{customer}</strong><strong>{money(item.totalCents)}</strong></span>
            <span className="row-between"><small className="muted">{item.title}</small>{badge}</span>
          </span>
        </span>
      </button>
      {peek && (
        <div className="job-peek">
          <RefThumb r={refp} className="ref-peek" />
          <div className="job-steps" aria-hidden>{STAGES.map((st, k) => <span key={st} className={k < i ? 'done' : k === i ? 'now' : ''} />)}</div>
          <small className="steps-label">{STAGE_LABEL[job.stage]} · paso {i + 1} de {STAGES.length}</small>
          <small className={item.balanceCents > 0 ? 'muted' : 'pos'}>{item.balanceCents > 0 ? `Falta cobrar ${money(item.balanceCents)}` : '✓ Ya está liquidado'}{item.quote?.color && <> · <Palette className="i-inline" aria-label="Color" /> {item.quote.color}</>}</small>
          {lack.length > 0 ? <small className="neg"><TriangleAlert className="i-inline" aria-hidden /> No alcanza el material para cortar</small> : pick.length > 0 && <small className="muted">Falta elegir el color del material</small>}
          {cutMsg}
          {paidNote}
          {askMat}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="quick">
            <button type="button" className="btn ghost" onClick={onToggle}>Abrir obra</button>
            {i < STAGES.length - 1 && <button type="button" className="btn primary" onClick={() => onStage(STAGES[i + 1])}>{STAGE_LABEL[STAGES[i + 1]]} →</button>}
          </div>
        </div>
      )}
    </li>
  )
  // Anotar un abono o el anticipo. Cotización que aún no es venta: se registra al convertirla en venta fiada.
  const payPart = item.balanceCents <= 0 ? undefined
    : item.sale?.status === 'credit' && item.sale.contactId ? <QuickPayment business={business} contactId={item.sale.contactId} transactionId={item.sale.id} totalCents={item.sale.amountCents} paidCents={item.sale.amountCents - item.balanceCents} remainingCents={item.balanceCents} currency={business.currency} askedCents={item.quote?.advanceCents} onDone={(r) => setCobro({ id: item.id, saleId: item.sale!.id, paidCents: r.paidCents, restCents: r.restCents, abono: !r.first })} />
    : item.quote && !item.sale && item.quote.status !== 'converted' ? (paying
      ? <AcceptPanel business={business} quote={item.quote} today={today} onCancel={() => setPaying(false)} onDone={(r) => { setPaying(false); setCobro({ id: item.id, saleId: r.sale.id, paidCents: r.paidCents, restCents: r.restCents }) }} />
      : <button type="button" className="btn sale" onClick={() => setPaying(true)}>{isDelivered(job) ? 'Registrar un abono' : 'Se recibió el anticipo'}</button>)
    : undefined
  const cobroNote = cobro?.id === item.id && (
    <p className="notice ok" role="status">✓ {cobro.restCents > 0 ? `${cobro.abono ? 'Abono' : 'Anticipo'} de ${money(cobro.paidCents)} recibido · resta ${money(cobro.restCents)}` : `${money(cobro.paidCents)} cobrados: quedó liquidado`}. <Link to={`/venta/${cobro.saleId}/comprobante`} state={{ from: `/obras?abrir=${item.id}` }} className="link">Mandar recibo</Link></p>
  )
  // Mientras se entrega solo se ve el paso a paso; lo demás de la obra vuelve al cerrarlo.
  if (step !== undefined) return (
    <li className="card job-full" id={`obra-${item.id}`}>
      <div className="row-between"><strong>{customer}</strong><strong className="money">{money(item.totalCents)}</strong></div>
      <small className="muted">{item.title} · {STAGE_LABEL[job.stage]}</small>
      {paidNote}
      {cobroNote}
      {error && <p className="error" role="alert">{error}</p>}
      <JobDeliver business={business} item={item} customer={customer} phone={phone} today={today} money={money} step={step} onStep={onGuide} partial={payPart}
        onPay={() => onAskPay('etapa')} onClose={() => onGuide(undefined)} onFinish={() => { onGuide(undefined); if (job.stage === 'instalado' && item.balanceCents <= 0) onStage('liquidado') }} />
    </li>
  )
  return (
    <li className="card job-full" id={`obra-${item.id}`}>
      <button type="button" className="link job-close" onClick={onToggle}>← Cerrar obra</button>
      <RefPhotoField id={item.id} r={refp} />
      <div className="row-between">
        <strong>{customer}</strong>
        <strong>{money(item.totalCents)}</strong>
      </div>
      <div className="row-between">
        <small className="muted">{item.title} · {item.folio}{item.quote?.color && <> · <Palette className="i-inline" aria-label="Color" /> {item.quote.color}</>}</small>
        {badge}
      </div>
      {can('balance') && (() => { const p = jobProfit(business, item); return (
        <button type="button" className={`job-gain ${p.profitCents < 0 ? 'bad' : ''}`} onClick={() => onDet(!det)}>
          <span>{p.profitCents >= 0 ? 'Ganancia' : 'Pérdida'}{p.auto ? ' calculada' : ' real'}</span>
          <strong>{p.auto ? '≈ ' : ''}{money(Math.abs(p.profitCents))} <small>({Math.round((p.profitCents / Math.max(1, p.incomeCents)) * 100)} %)</small></strong>
        </button>
      ) })()}
      <div className="job-steps" aria-hidden>{STAGES.map((st, k) => <span key={st} className={k < i ? 'done' : k === i ? 'now' : ''} />)}</div>
      <small className="steps-label">{STAGE_LABEL[job.stage]} · paso {i + 1} de {STAGES.length}</small>
      {job.stage !== 'liquidado' && <JobTimerCard jobId={item.id} job={job} onError={setError} />}
      {lack.length > 0 && <p className="note-box bad"><TriangleAlert className="i-inline" aria-hidden /> No alcanza para cortar: {lack.map((x) => x.missing ? `${x.name} (no está en Material del taller)` : `${x.name}: falta ${cantidad(Math.round((x.need - x.have) * 10) / 10, x.unit)}`).join('; ')}.</p>}
      {pick.length > 0 && <p className="note-box warn">No se sabe cuál color del taller lleva esta obra. Elígelo: {pick.map((x) => `${x.name} (${cantidad(x.need, x.unit)})`).join('; ')}. <button type="button" className="link" onClick={() => toPart('lleva')}>Elegir el color</button></p>}
      {cutMsg}
      {i >= STAGES.indexOf('corte') && !isDelivered(job) && !job.materialUse && (!!item.quote?.quoter?.cut || !!job.materialList?.length) && !det && (
        <button type="button" className="link" onClick={() => onDet(true)}>¿Ya cortaste? Descuenta el material del taller →</button>
      )}
      {job.stage === 'instalado' && <button type="button" className="btn primary" onClick={() => onGuide(deliverStep(job, item.balanceCents))}>Entregar y cobrar, paso a paso</button>}
      <div className="quick">
        {i > 0 && <button type="button" className="btn ghost" onClick={() => onStage(STAGES[i - 1])}>← Etapa anterior</button>}
        {i < STAGES.length - 1 && <button type="button" className={`btn ${job.stage === 'instalado' ? 'ghost' : 'primary'}`} onClick={() => onStage(STAGES[i + 1])}>{STAGE_LABEL[STAGES[i + 1]]} →</button>}
      </div>
      {askMat}
      {item.balanceCents > 0 ? <small className="muted">Falta cobrar {money(item.balanceCents)}</small> : (
        <p className="note-box">✓ Ya está <strong>liquidado</strong>{isDelivered(job) ? '.' : ': solo falta entregarlo.'}</p>
      )}
      <Overpaid business={business} sale={item.sale} overCents={item.overCents} quote={item.quote} />
      {job.stage !== 'liquidado' && <SaleMismatch business={business} quote={item.quote} sale={item.sale} />}
      {awaitingPayment(job) && item.balanceCents > 0 && (
        <a className="btn sale" href={whatsappLink(balanceReminder({ customer, businessName: business.name, title: item.title, balanceCents: item.balanceCents, currency: business.currency }), phone, business.country)} target="_blank" rel="noopener noreferrer">Recordar saldo de {money(item.balanceCents)} por WhatsApp</a>
      )}
      <QuickReplies business={business} phone={phone} context={{ customer, title: item.title, balanceCents: item.balanceCents, date: job.deliveryDate }} />
      {payPart}
      {cobroNote}
      {/* Sin venta fiada con abonos: se marca a mano que ya pagó todo, aunque no se haya entregado. */}
      {!(item.sale?.status === 'credit') && job.stage !== 'liquidado' && (
        job.paid
          ? <button type="button" className="btn ghost" onClick={() => run(setJobPaid(item.id, false))}>Quitar «liquidado»</button>
          : !isDelivered(job) && item.balanceCents > 0 && <button type="button" className="btn ghost" onClick={() => onAskPay('pagado')}>Ya lo liquidaron (falta entregar)</button>
      )}
      {paidNote}
      {item.job.stage === 'liquidado' && <FinalProfit business={business} item={item} money={money} customer={customer} phone={phone} />}
      {!isDelivered(job) && <Editar3D business={business} quote={item.quote} from={`/obras?abrir=${item.id}`} />}
      <button type="button" className="btn ghost" aria-expanded={det} onClick={() => onDet(!det)}>{det ? 'Ocultar detalles' : 'Detalles'}</button>
      {error && <p className="error" role="alert">{error}</p>}
      {det && <JobDetails business={business} item={item} customer={customer} phone={phone} money={money} showCosts={can('balance')} onError={setError} />}
    </li>
  )
}

const MAT_FROM = { real: 'tickets y lo anotado', taller: 'lo descontado del taller', cotizador: 'calculado por el cotizador', margen: 'supuesto' } as const

function JobDetails({ business, item, customer, phone, money, showCosts, onError }: { business: Business; item: JobItem; customer: string; phone: string; money: (c: number) => string; showCosts: boolean; onError: (m: string) => void }) {
  const { job, quote } = item
  const [hours, setHours] = useState(job.realHours !== undefined ? String(job.realHours) : '')
  const [plan, setPlan] = useState(job.planHours ? String(job.planHours) : '')
  const calcHours = Math.round(jobHours(business, item, true) * 10) / 10
  const [note, setNote] = useState(job.note ?? '')
  const [warranty, setWarranty] = useState(job.warrantyMonths ? String(job.warrantyMonths) : '')
  const [confirm, setConfirm] = useState(false)
  // Su venta por cobrar puede irse con ella si nadie ha pagado nada.
  const canVoid = useCan()('void')
  const owes = item.sale?.status === 'credit' && item.balanceCents > 0
  const unpaid = canVoid && !!quote && item.sale?.status === 'credit' && !invoiceLocked(item.sale) && item.balanceCents > 0 && item.balanceCents === item.sale.amountCents
  const [msg, setMsg] = useState('')
  const profit = jobProfit(business, item)
  const until = warrantyUntil(job)
  const all = useLiveQuery(() => listJobs(business.id), [business.id])
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
  const load = job.deliveryDate && job.deliveryDate >= today && all && !isDelivered(job) ? deliveryLoad(business, all, today, job.deliveryDate) : undefined
  const save = (patch: Parameters<typeof updateJob>[1]) => void updateJob(item.id, patch).then(() => setMsg('Guardado.'), (e) => onError(e instanceof Error ? e.message : 'No se pudo guardar'))

  return (
    <div className="form fixed-form">
      <div className="two">
        <label>Fecha de entrega<DateInput value={job.deliveryDate ?? ''} onChange={(e) => save({ deliveryDate: e.target.value || undefined })} /></label>
        <label>Garantía <small className="muted">(meses)</small><input value={warranty} onChange={(e) => setWarranty(e.target.value)} onBlur={() => save({ warrantyMonths: parseInt(warranty) || undefined })} inputMode="numeric" placeholder="Ej. 12" /></label>
      </div>
      {load?.over && <p className="note-box bad">Ojo: para el {formatDay(job.deliveryDate!)} hay que sacar como {load.neededHours} h de trabajo{load.others > 0 ? ` (esta y ${load.others} ${load.others === 1 ? 'obra más' : 'obras más'})` : ''} y solo caben {load.availableHours} h. Mueve la fecha o avísale al cliente.</p>}
      {until && <p className="note-box">Entregada el {formatDay(job.deliveredAt!)}. La garantía cubre hasta el <strong>{formatDay(until)}</strong>.</p>}
      <label>Horas que lleva <small className="muted">({hoursAssumed(business, item) ? `supuesto: ${calcHours} h porque no viene del cotizador; pon las tuyas` : `calculado: ${calcHours} h; si se pasa, pon las tuyas`})</small>
        <input value={plan} onChange={(e) => setPlan(e.target.value)} onBlur={() => save({ planHours: parseHours(plan) || undefined })} inputMode="decimal" placeholder={`${calcHours}`} />
      </label>
      <label>Notas de la obra<input value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => save({ note: note.trim() || undefined })} placeholder="Ej. color nogal, instalar por la tarde" /></label>

      {showCosts && (
        <>
          <h3>Lo que costó y lo que te deja</h3>
          {!quote?.quoter && (() => {
            const types = quoterSettings(business).types
            const est = job.est
            return (
              <div className="two">
                <label>¿Qué mueble es? <small className="muted">(para calcular su material)</small>
                  <select value={est?.type ?? ''} onChange={(e) => save({ est: e.target.value ? { type: e.target.value, q: est?.q || 1 } : undefined })}>
                    <option value="">No sé / otro</option>
                    {Object.entries(types).map(([k, t]) => <option key={k} value={k}>{t.n}</option>)}
                  </select>
                </label>
                {est && <label>Cuánto <small className="muted">({types[est.type]?.u ?? 'piezas'})</small><input key={est.type} defaultValue={String(est.q)} onBlur={(e) => save({ est: { type: est.type, q: parseHours(e.target.value) || 1 } })} inputMode="decimal" /></label>}
              </div>
            )
          })()}
          <BoughtMaterial business={business} jobId={item.id} />
          {item.spentCents ? <p className="muted">Gastos y compras registrados para esta obra: <strong>{money(item.spentCents)}</strong> (ya se suman).</p> : <p className="muted">Lo que anotes con «Compré material» se suma aquí solo.</p>}
          <details className="more-fold" open={!!job.costs?.length || job.realMaterialCents !== undefined}>
            <summary>Sin ticket: anotar por partes</summary>
            <div className="more-fold-body">
              <JobCostList jobId={item.id} job={job} money={money} spentCents={item.spentCents} onError={onError} />
              {job.costs?.length
                ? <p className="muted">Material anotado: <strong>{money(job.realMaterialCents ?? 0)}</strong> (la suma de la lista de arriba)</p>
                : <label>{item.spentCents ? 'Otro material' : 'Material gastado'} <small className="muted">($, sin ticket)</small><input key={job.realMaterialCents ?? 'vacio'} defaultValue={job.realMaterialCents !== undefined ? (job.realMaterialCents / 100).toFixed(2) : ''} onBlur={(e) => save({ realMaterialCents: e.target.value.trim() ? (parseMoney(e.target.value) ?? undefined) : undefined })} inputMode="decimal" placeholder="0.00" /></label>}
            </div>
          </details>
          {timerHasHours(job.timer) ? <p className="muted">Horas trabajadas: <strong>{job.realHours ?? 0} h</strong> ({job.timer?.before ? `${job.timer.before} h que escribiste más el cronómetro` : 'del cronómetro'})</p> : <label>Horas trabajadas<input value={hours} onChange={(e) => setHours(e.target.value)} onBlur={() => save({ realHours: parseHours(hours) })} inputMode="decimal" placeholder="0" /></label>}
          <dl className="cost-rows">
            <div><dt>Cobras <small className="muted">(sin IVA)</small></dt><dd>{money(profit.incomeCents)}</dd></div>
            <div><dt>{profit.materialFrom === 'margen' ? 'Costo' : 'Material'} <small className="muted">· {MAT_FROM[profit.materialFrom]}</small></dt><dd>− {money(profit.materialCents)}</dd></div>
            {profit.hoursFrom !== 'margen' && <div><dt>Mano de obra y taller <small className="muted">· {profit.hoursFrom !== 'real' && job.timer ? `van ${job.realHours ?? 0} h de ${profit.hours}` : `${profit.hours} h ${profit.hoursFrom === 'real' ? 'anotadas' : profit.hoursFrom === 'plan' ? 'que pusiste' : 'calculadas'}`}</small></dt><dd>− {money(profit.laborCents)}</dd></div>}
            <div className={`total ${profit.profitCents < 0 ? 'bad' : ''}`}><dt>{profit.profitCents >= 0 ? 'Te queda' : 'Pierdes'}{profit.auto ? ' (aprox.)' : ''}</dt><dd>{money(Math.abs(profit.profitCents))}</dd></div>
          </dl>
          <p className="muted">
            {profit.materialFrom === 'margen' ? 'Esta obra no salió del cotizador y no tiene gastos anotados: se supone tu ganancia de siempre. Registra sus compras «para la obra» y se vuelve real.'
              : profit.auto ? 'Lo que no has anotado lo calcula solo el cotizador. En cuanto registres compras «para la obra» o anotes horas, se usa lo real.'
              : 'Todo sale de lo que anotaste: es tu ganancia real.'}
            {!profit.auto && profit.overCents !== undefined && (profit.overCents > 0 ? ` Costó ${money(profit.overCents)} más de lo que calculó el cotizador.` : profit.overCents < 0 ? ` Costó ${money(-profit.overCents)} menos de lo que calculó el cotizador.` : '')}
          </p>
          <Link to="/gasto/nuevo" state={{ obra: item.id, from: `/obras?abrir=${item.id}` }} className="link">Otro gasto de esta obra (flete, ayudante…)</Link>
        </>
      )}

      {item.quote?.quoter?.cut && (
        <button type="button" className="btn ghost small" onClick={() => void downloadBlob(new Blob([labelsPdf(fromCutPieces(item.quote!.quoter!.cut!.pieces), `${item.title} · ${customer}`) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), `etiquetas-${item.folio.replace(/\W+/g, '')}.pdf`).then((ok) => ok && setMsg('Etiquetas descargadas: imprímelas y pégalas en cada pieza.'))}>Etiquetas para las piezas (PDF)</button>
      )}

      <h3 id={`material-${item.id}`}>Material de la obra</h3>
      <MaterialUseCard business={business} item={item} />

      <details className="more-fold">
        <summary>Fotos: antes, después y avance <small className="muted">({(job.photos?.length ?? 0) + (job.before ? 1 : 0)})</small></summary>
        <div className="more-fold-body">
      <h3>Antes y después</h3>
      <div className="before-after">
        <figure>
          {job.before ? <img src={job.before} alt="Antes" /> : <label className="btn ghost photo-add" style={{ aspectRatio: '4/3', display: 'grid', placeItems: 'center' }}>Foto de antes<input type="file" accept="image/*" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void preparePhoto(file).then((uri) => updateJob(item.id, { before: uri })).then(() => setMsg('Foto de antes guardada.'), (err) => onError(explicar(err, 'guardar la foto'))) }} /></label>}
          <figcaption>Antes{job.before && <> · <button type="button" className="link" onClick={() => void updateJob(item.id, { before: undefined })}>quitar</button></>}</figcaption>
        </figure>
        <figure>
          {job.photos?.length ? <img src={job.photos[job.photos.length - 1]} alt="Después" /> : <div className="swatch-empty" style={{ aspectRatio: '4/3', borderRadius: 10, height: 'auto', width: '100%' }}>Agrega fotos abajo</div>}
          <figcaption>Después</figcaption>
        </figure>
      </div>

      {job.before && (job.photos?.length ?? 0) > 0 && (
        <button type="button" className="btn ghost" onClick={() => void beforeAfterImage(job.before!, job.photos![job.photos!.length - 1], business.name).then((f) => { void (canShareFiles() ? shareFiles([f], 'Antes y después', `${item.title} · ${business.name}`) : downloadBlob(f, f.name)) }, (e) => onError(e instanceof Error ? e.message : 'No se pudo armar la imagen'))}>Juntar antes y después en una imagen</button>
      )}
      <h3>Fotos del avance <small className="muted">({job.photos?.length ?? 0} de {MAX_JOB_PHOTOS})</small></h3>
      <p className="muted">Toma una foto en cada etapa: quedan en orden con su etapa, listas para mandárselas al cliente cuando tú quieras.</p>
      {(job.photos?.length ?? 0) > 0 && (
        <div className="job-photos">
          {job.photos!.map((src, i) => (
            <figure key={i}>
              <a href={src} target="_blank" rel="noopener noreferrer"><img src={src} alt={`Foto ${i + 1} de la obra`} loading="lazy" decoding="async" /></a>
              {job.photoStages?.[i] && <figcaption className="photo-stage">{STAGE_LABEL[job.photoStages[i]]}</figcaption>}
              <button type="button" className="btn small ghost" onClick={() => void removeJobPhoto(item.id, i).catch((e) => onError(e instanceof Error ? e.message : 'No se pudo quitar'))}>Quitar</button>
            </figure>
          ))}
        </div>
      )}
      {(job.photos?.length ?? 0) > 0 && canShareFiles() && (
        <button type="button" className="btn ghost" onClick={() => void Promise.all(job.photos!.map(async (src, i) => new File([await (await fetch(src)).blob()], `avance-${i + 1}.jpg`, { type: 'image/jpeg' }))).then((files) => shareFiles(files, `Avance: ${item.title}`, `Hola ${customer.split(' ')[0]}, así va tu ${item.title.toLowerCase()}.`)).catch((e) => onError(e instanceof Error ? e.message : 'No se pudo compartir'))}>Mandar fotos del avance</button>
      )}
      {(job.photos?.length ?? 0) > 1 && canRecordVideo() && (
        <button type="button" className="btn ghost" onClick={() => void progressVideo(job.photos!, item.title, business.name, (job.photoStages ?? []).map((st) => STAGE_LABEL[st])).then(async (f) => { if (canShareFiles()) await shareFiles([f], `Avance: ${item.title}`, `Así va tu ${item.title.toLowerCase()}.`); else await downloadBlob(f, f.name) }).catch((e) => onError(e instanceof Error ? e.message : 'No se pudo armar el video'))}>Armar video corto del avance</button>
      )}
      {(job.photos?.length ?? 0) < MAX_JOB_PHOTOS && (
        <label className="btn ghost photo-add">
          Foto de «{STAGE_LABEL[job.stage]}»
          <input type="file" accept="image/*" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void preparePhoto(file).then((uri) => addJobPhoto(item.id, uri)).then(() => setMsg('Foto guardada.'), (err) => onError(explicar(err, 'guardar la foto'))) }} />
        </label>
      )}

        </div>
      </details>

      <h3 id={`lleva-${item.id}`}>Lo que lleva la obra</h3>
      <JobMaterial business={business} item={item} customer={customer} />
      {item.quote?.quoter && <Link to={`/taller/${item.id}`} className="btn primary">Taller: corte, piezas, perforaciones y armado</Link>}

      <details className="more-fold" open={!!(job.changes?.length || job.log?.length)}>
        <summary>Cambios del cliente y bitácora</summary>
        <div className="more-fold-body">
          <h3>Cambios que pidió el cliente</h3>
          <JobChanges business={business} item={item} />
          <JobNotes business={business} item={item} />
        </div>
      </details>
      <details className="more-fold" open={!!(job.signature || job.qc?.length)}>
        <summary>Entrega: calidad, firma y encuesta</summary>
        <div className="more-fold-body"><JobClose business={business} item={item} customer={customer} phone={phone} /></div>
      </details>
      {msg && <p className="success" role="status">{msg}</p>}
      <div className="quick">
        <Link to="/agenda" state={{ cita: { kind: 'instalar', contactId: item.contactId, title: item.title, linkId: item.id, date: job.deliveryDate } }} className="btn ghost">Agendar instalación</Link>
        <Link to="/agenda" state={{ cita: { kind: 'entregar', contactId: item.contactId, title: item.title, linkId: item.id, date: job.deliveryDate } }} className="btn ghost">Agendar entrega</Link>
      </div>
      <TrackShare business={business} item={item} customer={customer} />
      {quote && <Link to={`/cotizaciones/${quote.id}`} className="btn ghost">Ver la cotización</Link>}
      {item.sale && (
        <div className="quick">
          <Link to={`/venta/${item.sale.id}/comprobante`} state={{ from: `/obras?abrir=${item.id}` }} className="btn sale">Reenviar comprobante</Link>
          <Link to={`/venta/${item.sale.id}`} state={{ from: `/obras?abrir=${item.id}` }} className="btn ghost">Ver la venta</Link>
        </div>
      )}
      {confirm ? (
        <div className="card confirm">
          <p>¿Quitar de Obras? {quote ? 'La cotización' : 'La venta'} se queda.{owes && ` ${quote ? 'Su venta sigue' : 'Sigue'} por cobrar en Ventas: ${money(item.balanceCents)}${unpaid ? '. Si ya no se va a hacer, quita las dos.' : canVoid ? '.' : '; pídele al dueño que la quite.'}`}</p>
          <div className="quick">
            <button type="button" className="btn ghost" onClick={() => setConfirm(false)}>Cancelar</button>
            <button type="button" className={`btn ${unpaid ? 'ghost' : 'expense'}`} onClick={() => void removeJob(item.id)}>{unpaid ? 'Solo la obra' : 'Sí, quitar'}</button>
          </div>
          {unpaid && <button type="button" className="btn expense" onClick={() => void removeJobAndSale(item.id).catch((e) => onError(e instanceof Error ? e.message : 'No se pudo quitar'))}>Quitar la obra y su venta</button>}
        </div>
      ) : (
        <button type="button" className="btn danger-text" onClick={() => setConfirm(true)}>Quitar de Obras</button>
      )}
    </div>
  )
}

function AddJob({ business, names, onDone }: { business: Business; names: Map<string, string>; onDone: () => void }) {
  const quotes = useLiveQuery(async () => (await listQuotes(business.id)).filter((q) => !q.job && q.status !== 'rejected'), [business.id]) ?? []
  const actor = useActor()
  const [withPaid, setWithPaid] = useState(false)
  const sales = useLiveQuery(() => salesForJobs(business.id, withPaid), [business.id, withPaid]) ?? []
  const [from, setFrom] = useState<'sale' | 'quote'>('sale')
  const [id, setId] = useState('')
  const [date, setDate] = useState('')
  const [error, setError] = useState('')
  const money = (c: number) => formatMoney(c, business.currency)
  const empty = from === 'sale' ? sales.length === 0 : quotes.length === 0
  const [nombre, setNombre] = useState(false)
  const pasar = () => void passToJob(id, { deliveryDate: date || undefined }).then(({ jobId, sale }) => { if (sale) void notifySale(business, sale.id, actor); void notifyNewJob(business.id, jobId, actor); onDone() }, (e) => setError(e instanceof Error ? e.message : 'No se pudo guardar'))
  return (
    <section className="card form">
      <h2>Agregar obra</h2>
      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={from === 'sale'} className={`tab-btn ${from === 'sale' ? 'on' : ''}`} onClick={() => { setFrom('sale'); setId('') }}>Venta fiada</button>
        <button type="button" role="tab" aria-selected={from === 'quote'} className={`tab-btn ${from === 'quote' ? 'on' : ''}`} onClick={() => { setFrom('quote'); setId('') }}>Cotización</button>
      </div>
      {from === 'sale' && <label className="check"><input type="checkbox" checked={withPaid} onChange={(e) => { setWithPaid(e.target.checked); setId('') }} /><span>Mostrar también ventas ya pagadas (que aún no entregas)</span></label>}
      {empty ? (
        <p className="muted">{from === 'sale' ? withPaid ? 'No hay ventas de los últimos 6 meses sin obra.' : 'No hay ventas fiadas con saldo pendiente. Si ya te pagaron todo, marca «Mostrar también ventas ya pagadas».' : 'No hay cotizaciones disponibles. Crea una en el Cotizador o en Cotizaciones.'}</p>
      ) : (
        <>
          <label>
            {from === 'sale' ? 'Venta fiada' : 'Cotización'}
            <select value={id} onChange={(e) => { setId(e.target.value); setNombre(false) }}>
              <option value="">Elige una…</option>
              {from === 'sale'
                ? sales.map(({ sale, balanceCents }) => <option key={sale.id} value={sale.id}>{formatDay(sale.date.slice(0, 10))} · {names.get(sale.contactId ?? '') ?? 'Cliente'} · {sale.concept || 'Venta'} · {balanceCents > 0 ? `debe ${money(balanceCents)}` : 'ya pagado'}</option>)
                : quotes.map((q) => <option key={q.id} value={q.id}>{docNumber(q)} · {names.get(q.contactId) ?? 'Cliente'} · {q.title} · {money(q.totalCents)}</option>)}
            </select>
          </label>
          <label>Fecha de entrega <small className="muted">(opcional)</small><DateInput value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {nombre && <PonleNombre business={business} quoteId={id} onCancel={() => setNombre(false)} onListo={() => { setNombre(false); pasar() }} />}
      <div className="quick">
        <button type="button" className="btn ghost" onClick={onDone}>Cancelar</button>
        {!empty && <button type="button" className="btn primary" disabled={!id || nombre} onClick={() => { const q = from === 'quote' ? quotes.find((x) => x.id === id) : undefined; if (q && sinNombrePropio(names.get(q.contactId) ?? '')) setNombre(true); else pasar() }}>Pasar a obra</button>}
      </div>
    </section>
  )
}

/** Ventas y cotizaciones aceptadas que todavía no son obra, a la vista para pasarlas con un toque. */
function PendingJobs({ business, names, today, onOpen }: { business: Business; names: Map<string, string>; today: string; onOpen: (id: string) => void }) {
  const list = useLiveQuery(() => pendingJobs(business.id, today), [business.id, today])
  const actor = useActor()
  const [err, setErr] = useState('')
  const [done, setDone] = useState('')
  const [nombre, setNombre] = useState<string>()
  const money = (c: number) => formatMoney(c, business.currency)
  const pasar = (p: { id: string; title: string }) => { setErr(''); void passToJob(p.id).then(({ jobId, sale }) => { if (sale) void notifySale(business, sale.id, actor); void notifyNewJob(business.id, jobId, actor); setDone(`«${p.title}» ya está en Obras${sale ? ' y en Ventas, por cobrar' : ''}.`); onOpen(jobId) }, (e) => setErr(e instanceof Error ? e.message : 'No se pudo pasar a obra')) }
  if (!list?.length) return null
  return (
    <section className="card" id="sin-obra">
      <h2>Aceptado, falta pasarlo a obra ({list.length})</h2>
      <p className="muted">Lo que ya vendiste o te aceptaron y todavía no está en Obras. Al pasar una cotización se anota su venta por cobrar. Si es una venta de mostrador que no lleva trabajo, toca «No es obra» y deja de salir.</p>
      <ul className="moves">
        {list.map((p) => (
          <li key={p.id} className="pending-job">
            <span>{names.get(p.contactId ?? '') ?? 'Cliente'} · {p.title}<br /><small className="muted">{p.folio} · {formatDay(p.date)} · {money(p.totalCents)}{p.balanceCents > 0 ? ` · debe ${money(p.balanceCents)}` : ' · pagado'}</small></span>
            <span className="row-end">
              <button type="button" className="btn primary small" onClick={() => (p.kind === 'quote' && sinNombrePropio(names.get(p.contactId ?? '') ?? '') ? setNombre(p.id) : pasar(p))}>Pasar a obra</button>
              <button type="button" className="btn ghost small" onClick={() => void setNoJob(p.id, true).then(() => setDone(`«${p.title}» no es obra; ya no sale aquí.`))}>No es obra</button>
            </span>
            {nombre === p.id && <PonleNombre business={business} quoteId={p.id} onCancel={() => setNombre(undefined)} onListo={() => { setNombre(undefined); pasar(p) }} />}
          </li>
        ))}
      </ul>
      {done && <p className="success" role="status">{done}</p>}
      {err && <p className="error" role="alert">{err}</p>}
    </section>
  )
}

/** Obras de cuando pasar a obra no anotaba la venta: se registran si el dueño quiere, o deja de avisar. */
function JobsNoSale({ business, jobs, names, money }: { business: Business; jobs: JobItem[]; names: Map<string, string>; money: (c: number) => string }) {
  // «No avisar» vale para todos los teléfonos: solo lo decide el dueño (o quien puede borrar).
  const can = useCan()
  const list = useLiveQuery(() => jobsWithoutSale(business.id, jobs), [business.id, jobs])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const label = (j: JobItem) => [names.get(j.contactId ?? '') ?? 'Cliente', j.title].filter(Boolean).join(' · ')
  const run = (fn: () => Promise<unknown>, ok: string) => { setBusy(true); setErr(''); setMsg(''); void fn().then(() => setMsg(ok), (e) => setErr(explicar(e, 'anotar la venta'))).finally(() => setBusy(false)) }
  const add = (l: JobItem[]) => run(async () => { for (const j of l) await registerJobSale(j.id) }, l.length === 1 ? `«${label(l[0])}» ya está en Ventas, por cobrar.` : 'Ya están en Ventas, por cobrar.')
  if (!list?.length) return msg ? <p className="success" role="status">{msg}</p> : null
  return (
    <details className="more-fold" id="sin-venta">
      <summary>{list.length === 1 ? '1 obra no está en Ventas' : `${list.length} obras no están en Ventas`}</summary>
      <div className="more-fold-body">
        <p className="muted">Estas obras no tienen venta anotada. Al registrarlas quedan por cobrar, con la fecha en que pasaron a obra.</p>
        <ul className="moves">
          {list.map((j) => (
            <li key={j.id} className="pending-job">
              <span>{label(j)}<br /><small className="muted">{j.folio} · {formatDay(dayKey(j.job.startedAt, business.timezone))} · {money(j.totalCents)}</small></span>
              <span className="row-end">
                <button type="button" className="btn primary small" disabled={busy} onClick={() => add([j])}>Registrar</button>
                {can('void') && <button type="button" className="btn ghost small" disabled={busy} onClick={() => run(() => dismissJobSales([j.id]), `«${label(j)}» ya no sale aquí.`)}>No avisar</button>}
              </span>
            </li>
          ))}
        </ul>
        {list.length > 1 && (
          <div className="quick">
            {can('void') && <button type="button" className="btn ghost" disabled={busy} onClick={() => run(() => dismissJobSales(list.map((j) => j.id)), 'Listo, ya no se avisa de esas obras.')}>No avisar de ninguna</button>}
            <button type="button" className="btn primary" disabled={busy} onClick={() => add(list)}>Registrar las {list.length}</button>
          </div>
        )}
        {msg && <p className="success" role="status">{msg}</p>}
        {err && <p className="error" role="alert">{err}</p>}
      </div>
    </details>
  )
}

/** Enlace de seguimiento para el cliente: solo se crea y se manda cuando tú lo decides (p. ej. si el cliente lo pide). */
function TrackShare({ business, item, customer }: { business: Business; item: JobItem; customer: string }) {
  const [open, setOpen] = useState(false)
  const [msg, setMsg] = useState('')
  const phone = useLiveQuery(async () => (item.contactId ? ((await getContact(item.contactId))?.phone ?? '') : ''), [item.contactId]) ?? ''
  const token = item.job.trackToken
  if (!open) return <button type="button" className="link" onClick={() => setOpen(true)}>Enlace de seguimiento para el cliente…</button>
  const text = (url: string) => `${fillReply('Hola {nombre}, aquí puedes ver cómo va tu {mueble} de {negocio}:', { customer, title: item.title, business: business.name })} ${url}`
  return (
    <section className="card form">
      <h3>Enlace de seguimiento</h3>
      <p className="muted">Una página donde el cliente ve la etapa, la fecha de entrega, las fotos y su saldo. No se manda sola: solo cuando tú la compartes.</p>
      <ShareLink rowId={item.id} token={token} create={() => updateJob(item.id, { trackToken: token ?? newTrackToken() })} urlOf={trackUrl} text={text} phone={phone} country={business.country}>
        {(url) => (
          <>
            <button type="button" className="btn ghost" onClick={() => void openPrint(`Etiqueta · ${item.title}`, `<div class="row"><div class="big">${qrSvg(url, 190)}<b>${escHtml(business.name)}</b><span>Escanea para ver tu garantía, cómo cuidar tu mueble y pedir servicio.</span><small>${escHtml(item.title)}</small></div></div>`)}>Imprimir QR para pegar dentro del mueble</button>
            <button type="button" className="link danger-link" onClick={() => void updateJob(item.id, { trackToken: undefined }).then(() => setMsg('Enlace desactivado: el anterior ya no funciona.'))}>Desactivar enlace</button>
          </>
        )}
      </ShareLink>
      {msg && <p className="success" role="status">{msg}</p>}
    </section>
  )
}

/** Al liquidar: cuánto ganaste de verdad contra lo cotizado y si conviene subir el precio de ese tipo de mueble. */
function FinalProfit({ business, item, money, customer, phone }: { business: Business; item: JobItem; money: (c: number) => string; customer: string; phone: string }) {
  const p = jobProfit(business, item)
  const v = profitVerdict(p)
  const pct = (c: number) => `${Math.round((c / Math.max(1, p.incomeCents)) * 100)} %`
  return (
    <div className={`note-box ${v.tone === 'bad' ? 'bad' : ''}`}>
      <strong>{p.profitCents >= 0 ? `Ganaste ${p.auto ? '≈ ' : ''}${money(p.profitCents)} (${pct(p.profitCents)})` : `Perdiste ${money(-p.profitCents)}`}</strong>
      {v.planned !== undefined && <span> · el cotizador planeaba {money(v.planned)} ({pct(v.planned)})</span>}
      <br />
      <small>
        {p.auto && p.materialFrom !== 'real' && p.hoursFrom !== 'real' ? 'Es lo que calcula el cotizador. Anota compras u horas en Detalles para ver si de verdad salió así.'
          : v.tone === 'good' ? 'Salió como se planeó o mejor. El precio está bien.'
          : `La próxima vez que hagas algo así, súbele como ${v.raisePct} % al precio${v.tone === 'ok' ? ' para ganar lo planeado' : ' para no perder'}, o revisa en qué se fue el material y las horas.`}
      </small>
      <div className="cost-rows final-rows">
        <div><span>Cobraste <small className="muted">(sin IVA)</small></span><b>{money(p.incomeCents)}</b></div>
        <div><span>Material</span><b>− {money(p.materialCents)}</b></div>
        <div><span>Tu trabajo y el taller <small className="muted">({Math.round(p.hours * 10) / 10} h)</small></span><b>− {money(p.laborCents)}</b></div>
        {p.hours > 0 && <div><span>Te dejó por cada hora</span><b>{money(Math.round((p.incomeCents - p.materialCents) / p.hours))}</b></div>}
      </div>
      <a className="btn ghost small" href={whatsappLink(afterSaleMessage('review', { customer, title: item.title, business: business.name, reviewUrl: business.reviewUrl }), phone, business.country)} target="_blank" rel="noopener noreferrer">Pedirle una reseña a {customer.split(/\s+/)[0]}</a>
    </div>
  )
}
