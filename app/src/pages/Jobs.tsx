import QuickReplies from '../ui/QuickReplies'
import JobClose from '../ui/JobClose'
import { canRecordVideo, progressVideo } from '../ui/progressVideo'
import { useLiveQuery } from 'dexie-react-hooks'
import DateInput from '../ui/DateInput'
import { QuickPayment } from '../ui/AdvanceField'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { getContact, listContacts } from '../data/contacts'
import { weekdayShort, addDays, addMonths, dayKey, dayNumber, formatDay, monthStart, periodLabel, weekStart } from '../data/dates'
import { docNumber } from '../data/folio'
import { addJobPhoto, awaitingPayment, balanceReminder, dueThisWeek, isDelivered, isLate, jobProfit, listJobs, profitVerdict, MAX_JOB_PHOTOS, newTrackToken, removeJob, removeJobPhoto, salesForJobs, pendingJobs, setNoJob, trackUrl, setJobPaid, setJobStage, STAGE_LABEL, STAGES, startJob, updateJob, warrantyUntil, type JobItem } from '../data/jobs'
import { formatMoney, parseMoney } from '../data/money'
import { listQuotes } from '../data/quotes'
import { quoterSettings } from '../data/quoter'
import { whatsappLink } from '../data/reminder'
import type { Business, JobStage } from '../data/types'
import { useActor, useCan } from '../ui/actor'
import { jobNotice, notifyTeam } from '../sync/push'
import PushToggle from '../ui/PushToggle'
import AfterSaleCard from '../ui/AfterSaleCard'
import { RefPhotoField, RefThumb, useRefs } from '../ui/RefPhoto'
import type { Ref } from '../data/refPhoto'
import { capacity, deliveryLoad, hoursAssumed, jobHours } from '../data/capacity'
import { beforeAfterImage } from '../ui/beforeAfter'
import { afterSaleMessage } from '../data/aftersale'
import { notifyNewJob } from '../ui/jobNotify'
import MaterialUseCard from '../ui/MaterialUseCard'
import { JobCostList, JobTimerCard } from '../ui/JobTimer'
import JobMaterial from '../ui/JobMaterial'
import JobBoard from '../ui/JobBoard'
import Hint from '../ui/Hint'
import { canShareFiles, shareFiles } from '../ui/share'
import JobChanges from '../ui/JobChanges'
import JobNotes from '../ui/JobNotes'
import { settleJob } from '../data/settle'
import { qrSvg } from '../data/qr'
import { escHtml, openPrint } from '../ui/printHtml'
import { autoUseOnCut, materialShortage } from '../data/materialUse'
import { fromCutPieces, labelsPdf } from '../data/labels'
import { downloadBlob } from '../ui/share'
import { preparePhoto } from '../ui/logo'
import { ChevronLeft, ChevronRight, Hammer } from 'lucide-react'

/** Obras del taller: en qué etapa va cada trabajo, cuándo se entrega y cuánto dejó. */
type View = 'lista' | 'tablero' | 'fechas'

export default function Jobs({ business }: { business: Business }) {
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
  const [params] = useSearchParams()
  const [open, setOpen] = useState<string | undefined>(() => params.get('abrir') ?? undefined)
  const [adding, setAdding] = useState(false)
  // Lista o tablero: se recuerda en este teléfono.
  const [view, setViewRaw] = useState<View>(() => { try { const v = localStorage.getItem('houselite-obras-vista'); return v === 'tablero' || v === 'fechas' ? v : 'lista' } catch { return 'lista' } })
  const setView = (v: View) => { setViewRaw(v); try { localStorage.setItem('houselite-obras-vista', v) } catch { /* sin espacio */ } }
  const [boardError, setBoardError] = useState('')
  const jobs = useLiveQuery(() => listJobs(business.id), [business.id])
  const contacts = useLiveQuery(async () => new Map((await listContacts(business.id, 'customer')).map((c) => [c.id, c])), [business.id])
  const refs = useRefs(business.id)
  const names = useMemo(() => new Map([...(contacts ?? [])].map(([id, c]) => [id, c.name])), [contacts])
  const target = params.get('abrir')
  useEffect(() => { if (target && jobs) document.getElementById(`obra-${target}`)?.scrollIntoView({ block: 'start' }) }, [target, !!jobs])
  const [month, setMonth] = useState(() => monthStart(today))
  const [day, setDay] = useState<string>()
  const money = (c: number) => formatMoney(c, business.currency)
  // Desde Tablero o Fechas: abre la obra en la lista y la deja a la vista.
  const go = (id: string) => { setView('lista'); setOpen(id); setTimeout(() => document.getElementById(`obra-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80) }
  if (!jobs) return <p className="loading">Cargando…</p>

  const late = jobs.filter((q) => isLate(q.job, today))
  const week = jobs.filter((q) => dueThisWeek(q.job, today))
  const active = jobs.filter((q) => q.job.stage !== 'liquidado')
  const upcoming = jobs.filter((q) => q.job.deliveryDate && !isDelivered(q.job)).sort((a, b) => a.job!.deliveryDate!.localeCompare(b.job!.deliveryDate!))

  return (
    <>
      <section className="row-between">
        <h1>Obras <Hint title="Obras">Cada trabajo aceptado avanza por etapas hasta entregarlo y cobrarlo. En «Tablero» las ves por columnas y las pasas de etapa arrastrando; en «Fechas» ves el calendario de entregas. La franja verde de cada obra te dice cuánto te deja.</Hint></h1>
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
          <div><strong>{money(active.reduce((t, q) => t + Math.max(0, q.balanceCents), 0)).replace(/\.00$/, '')}</strong><small>Por cobrar</small></div>
          <div><strong>{week.length}</strong><small>Esta semana</small></div>
          <div><strong className={late.length ? 'neg' : ''}>{late.length}</strong><small>Atrasadas</small></div>
        </section>
      )}
      {jobs.length === 0 && <p className="muted">Los trabajos que ya te aceptaron (cotizaciones o ventas fiadas): en qué etapa van, cuándo se entregan y cuánto falta cobrar.</p>}
      <PendingJobs business={business} names={names} today={today} onOpen={setOpen} />

      {jobs.length > 0 && active.length === 0 && !adding && <p className="muted">No hay obras en curso. Las terminadas están abajo.</p>}
      {jobs.length === 0 && !adding && (
        <section className="card empty-state">
          <Hammer aria-hidden strokeWidth={1.75} />
          <h2>Aún no tienes obras</h2>
          <p className="muted">Cuando un cliente acepte una cotización o te deje un encargo fiado, pásalo a obra para seguirlo hasta entregarlo y cobrarlo.</p>
        </section>
      )}

      {jobs.length > 0 && (
        <div className="seg three" role="tablist" aria-label="Cómo ver las obras">
          {(['lista', 'tablero', 'fechas'] as const).map((v) => <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{v === 'lista' ? 'Lista' : v === 'tablero' ? 'Tablero' : 'Fechas'}</button>)}
        </div>
      )}
      {view === 'tablero' && active.length > 0 && (
        <>
          <JobBoard business={business} jobs={active} names={names} refs={refs} today={today} money={money} onError={setBoardError} onOpen={go} />
          {boardError && <p className="note-box bad">{boardError}</p>}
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
        return <p className="note-box">🗓️ Tienes unas <strong>{cap.backlogHours} h</strong> de trabajo en el taller (≈ {cap.backlogDays} días de {cap.hoursPerDay} h). Una obra nueva de 2 días podría entregarse el <strong>{formatDay(cap.nextDelivery)}</strong>.</p>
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
              {here.map((q) => (
                <JobCard key={q.id} business={business} item={q} refp={refs.get(q.id)} phone={contacts?.get(q.contactId ?? '')?.phone ?? ''} customer={names.get(q.contactId ?? '') ?? 'Cliente'} today={today} open={open === q.id} details={target === q.id} onToggle={() => setOpen(open === q.id ? undefined : q.id)} money={money} />
              ))}
            </ul>
          </section>
        )
      })}

      {(() => {
        // Las terminadas (instaladas y liquidadas) ya no estorban en la lista: quedan aquí guardadas por si se ocupan.
        const done = jobs.filter((q) => q.job.stage === 'liquidado').sort((a, b) => (b.job.deliveredAt ?? b.job.startedAt ?? '').localeCompare(a.job.deliveredAt ?? a.job.startedAt ?? ''))
        if (!done.length) return null
        return (
          <details className="card job-done">
            <summary><strong>Terminadas</strong> <small className="muted">({done.length}) · ya entregadas y pagadas</small></summary>
            <ul className="fixed-list job-rows">
              {done.map((q) => (
                <JobCard key={q.id} business={business} item={q} refp={refs.get(q.id)} phone={contacts?.get(q.contactId ?? '')?.phone ?? ''} customer={names.get(q.contactId ?? '') ?? 'Cliente'} today={today} open={open === q.id} details={target === q.id} onToggle={() => setOpen(open === q.id ? undefined : q.id)} money={money} />
              ))}
            </ul>
          </details>
        )
      })()}

      {view === 'lista' && <AfterSaleCard business={business} today={today} />}
      {adding ? <AddJob business={business} names={names} onDone={() => setAdding(false)} /> : <button type="button" className="btn primary" onClick={() => setAdding(true)}>Agregar obra</button>}
      <PushToggle business={business} />
    </>
  )
}

function JobCard({ business, item, customer, phone, today, open, details, onToggle, money, refp }: { business: Business; item: JobItem; refp?: Ref; customer: string; phone: string; today: string; open: boolean; details?: boolean; onToggle: () => void; money: (c: number) => string }) {
  const { job } = item
  const can = useCan()
  const i = STAGES.indexOf(job.stage)
  const [error, setError] = useState('')
  const run = (p: Promise<unknown>) => void p.catch((e) => setError(e instanceof Error ? e.message : 'No se pudo guardar'))
  const actor = useActor()
  // Cada paso avisa a los demás teléfonos del equipo que tengan los avisos activados.
  const [cutMsg, setCutMsg] = useState('')
  const [paidMsg, setPaidMsg] = useState('')
  // Al pasar a «Material comprado» se pregunta ahí mismo cuánto se gastó.
  const [askMat, setAskMat] = useState<string>()
  // Tres vistas: renglón chico, vistazo (lo más importante) y la obra completa (`open`), con sus detalles aparte.
  const [peek, setPeek] = useState(false)
  const [det, setDet] = useState(!!details)
  // Liquidar anota el dinero: la cotización se vuelve venta pagada o se abona lo que faltaba de la venta fiada.
  const settle = async () => {
    const r = await settleJob(business.id, item.id)
    if (r.cents > 0) setPaidMsg(r.how === 'venta' ? `Se registró la venta pagada por ${money(r.cents)}.` : `Se registró el abono de ${money(r.cents)}.`)
  }
  const go = (stage: JobStage) => run((stage === 'liquidado' && item.balanceCents > 0 ? settle() : Promise.resolve()).then(() => setJobStage(item.id, stage, today)).then(async () => {
    notifyTeam(business.id, jobNotice({ customer, title: item.title, stageLabel: STAGE_LABEL[stage], by: actor.name }), actor.id)
    if (stage === 'material' && can('balance') && !item.spentCents && job.realMaterialCents === undefined) setAskMat('')
    if (stage === 'corte') {
      const use = await autoUseOnCut(business.id, item.id).catch(() => undefined)
      if (use?.lines.length) setCutMsg(`Se descontó del taller: ${use.lines.map((l) => `${l.qty} ${l.unit} ${l.name}`).join(', ')}.`)
    }
  }))
  const short = !job.materialUse && i < STAGES.indexOf('corte') && item.quote ? materialShortage(business, item.quote) : []
  const late = isLate(job, today)
  const when = isDelivered(job) && job.deliveredAt ? job.deliveredAt : job.deliveryDate
  const badge = job.deliveryDate && when && <span className={`badge ${late ? 'out' : isDelivered(job) ? 'ok' : 'muted'}`}>{late ? 'Atrasada · ' : isDelivered(job) ? 'Entregada · ' : 'Entrega '}{weekdayShort(when)} {formatDay(when)}</span>
  if (!open) return (
    <li className={`job-row ${peek ? 'peek' : ''}`} id={`obra-${item.id}`}>
      <button type="button" className="job-row-head" aria-expanded={peek} onClick={() => setPeek(!peek)}>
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
          <small className={item.balanceCents > 0 ? 'muted' : 'pos'}>{item.balanceCents > 0 ? `Falta cobrar ${money(item.balanceCents)}` : '✓ Ya está liquidado'}{item.quote?.color ? ` · 🎨 ${item.quote.color}` : ''}</small>
          {short.length > 0 && <small className="neg">⚠️ No alcanza el material para cortar</small>}
          {cutMsg && <p className="success" role="status">✓ {cutMsg}</p>}
          {paidMsg && <p className="success" role="status">✓ {paidMsg}</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="quick">
            <button type="button" className="btn ghost" onClick={onToggle}>Abrir obra</button>
            {i < STAGES.length - 1 && <button type="button" className="btn primary" onClick={() => go(STAGES[i + 1])}>{STAGE_LABEL[STAGES[i + 1]]} →</button>}
          </div>
        </div>
      )}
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
        <small className="muted">{item.title} · {item.folio}{item.quote?.color ? ` · 🎨 ${item.quote.color}` : ''}</small>
        {badge}
      </div>
      {can('balance') && (() => { const p = jobProfit(business, item); return (
        <button type="button" className={`job-gain ${p.profitCents < 0 ? 'bad' : ''}`} onClick={() => setDet(!det)}>
          <span>{p.profitCents >= 0 ? 'Ganancia' : 'Pérdida'}{p.auto ? ' calculada' : ' real'}</span>
          <strong>{p.auto ? '≈ ' : ''}{money(Math.abs(p.profitCents))} <small>({Math.round((p.profitCents / Math.max(1, p.incomeCents)) * 100)} %)</small></strong>
        </button>
      ) })()}
      <div className="job-steps" aria-hidden>{STAGES.map((st, k) => <span key={st} className={k < i ? 'done' : k === i ? 'now' : ''} />)}</div>
      <small className="steps-label">{STAGE_LABEL[job.stage]} · paso {i + 1} de {STAGES.length}</small>
      {job.stage !== 'liquidado' && <JobTimerCard jobId={item.id} job={job} onError={setError} />}
      {short.length > 0 && <p className="note-box bad">⚠️ No alcanza para cortar: {short.map((x) => x.missing ? `${x.name} (no está en Material del taller)` : `${x.name}: faltan ${Math.round((x.need - x.have) * 10) / 10} ${x.unit}`).join('; ')}.</p>}
      {cutMsg && <p className="success" role="status">✓ {cutMsg}</p>}
      {i >= STAGES.indexOf('corte') && !isDelivered(job) && !job.materialUse && !!item.quote?.quoter?.cut && !det && (
        <button type="button" className="link" onClick={() => setDet(true)}>¿Ya cortaste? Descuenta el material del taller →</button>
      )}
      <div className="quick">
        {i > 0 && <button type="button" className="btn ghost" onClick={() => go(STAGES[i - 1])}>← Regresar</button>}
        {i < STAGES.length - 1 && <button type="button" className="btn primary" onClick={() => go(STAGES[i + 1])}>{STAGE_LABEL[STAGES[i + 1]]} →</button>}
      </div>
      {item.balanceCents > 0 ? <small className="muted">Falta cobrar {money(item.balanceCents)}</small> : (
        <p className="note-box">✓ Ya está <strong>liquidado</strong>{isDelivered(job) ? '.' : ': solo falta entregarlo.'}</p>
      )}
      {awaitingPayment(job) && item.balanceCents > 0 && (
        <a className="btn sale" href={whatsappLink(balanceReminder({ customer, businessName: business.name, title: item.title, balanceCents: item.balanceCents, currency: business.currency }), phone, business.country)} target="_blank" rel="noopener noreferrer">Recordar saldo de {money(item.balanceCents)} por WhatsApp</a>
      )}
      <QuickReplies business={business} phone={phone} context={{ customer, title: item.title, balanceCents: item.balanceCents, date: job.deliveryDate }} />
      {item.sale?.status === 'credit' && item.sale.contactId && item.balanceCents > 0 && (
        <QuickPayment business={business} contactId={item.sale.contactId} transactionId={item.sale.id} totalCents={item.sale.amountCents} paidCents={item.sale.amountCents - item.balanceCents} remainingCents={item.balanceCents} currency={business.currency} />
      )}
      {/* Cotización que aún no es venta: el anticipo se registra al convertirla en venta fiada. */}
      {item.quote && !item.sale && item.quote.status !== 'converted' && item.balanceCents > 0 && (
        <Link to={`/cotizaciones/${item.quote.id}`} state={{ convertir: true }} className="btn sale">Se recibió el anticipo</Link>
      )}
      {/* Sin venta fiada con abonos: se marca a mano que ya pagó todo, aunque no se haya entregado. */}
      {!(item.sale?.status === 'credit') && job.stage !== 'liquidado' && (
        job.paid
          ? <button type="button" className="btn ghost" onClick={() => run(setJobPaid(item.id, false))}>Quitar «liquidado»</button>
          : item.balanceCents > 0 && <button type="button" className="btn ghost" onClick={() => run(settle())}>Ya lo liquidaron (falta entregar)</button>
      )}
      {paidMsg && <p className="success" role="status">✓ {paidMsg}</p>}
      {item.job.stage === 'liquidado' && <FinalProfit business={business} item={item} money={money} customer={customer} phone={phone} />}
      <button type="button" className="btn ghost" aria-expanded={det} onClick={() => setDet(!det)}>{det ? 'Ocultar detalles' : 'Detalles'}</button>
      {error && <p className="error" role="alert">{error}</p>}
      {askMat !== undefined && (
        <form className="ask-mat" onSubmit={(e) => { e.preventDefault(); const c = parseMoney(askMat); if (c !== null && c !== undefined && c > 0) run(updateJob(item.id, { realMaterialCents: c }).then(() => setAskMat(undefined))); else setAskMat(undefined) }}>
          <label>¿Cuánto gastaste de material?<input autoFocus value={askMat} onChange={(e) => setAskMat(e.target.value)} inputMode="decimal" placeholder="0.00" /></label>
          <button type="submit" className="btn primary small">Guardar</button>
          <button type="button" className="btn ghost small" onClick={() => setAskMat(undefined)}>Luego</button>
        </form>
      )}
      {det && <JobDetails business={business} item={item} customer={customer} phone={phone} money={money} showCosts={can('balance')} onError={setError} />}
    </li>
  )
}

const MAT_FROM = { real: 'tickets y lo anotado', taller: 'lo descontado del taller', cotizador: 'calculado por el cotizador', margen: 'supuesto' } as const

function JobDetails({ business, item, customer, phone, money, showCosts, onError }: { business: Business; item: JobItem; customer: string; phone: string; money: (c: number) => string; showCosts: boolean; onError: (m: string) => void }) {
  const { job, quote } = item
  const [material, setMaterial] = useState(job.realMaterialCents !== undefined ? (job.realMaterialCents / 100).toFixed(2) : '')
  const [hours, setHours] = useState(job.realHours !== undefined ? String(job.realHours) : '')
  const [plan, setPlan] = useState(job.planHours ? String(job.planHours) : '')
  const calcHours = Math.round(jobHours(business, item, true) * 10) / 10
  const [note, setNote] = useState(job.note ?? '')
  const [warranty, setWarranty] = useState(job.warrantyMonths ? String(job.warrantyMonths) : '')
  const [confirm, setConfirm] = useState(false)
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
        <input value={plan} onChange={(e) => setPlan(e.target.value)} onBlur={() => { const n = parseFloat(plan.replace(',', '.')); save({ planHours: plan.trim() && n > 0 ? n : undefined }) }} inputMode="decimal" placeholder={`${calcHours}`} />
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
                {est && <label>Cuánto <small className="muted">({types[est.type]?.u ?? 'piezas'})</small><input key={est.type} defaultValue={String(est.q)} onBlur={(e) => save({ est: { type: est.type, q: parseFloat(e.target.value.replace(',', '.')) || 1 } })} inputMode="decimal" /></label>}
              </div>
            )
          })()}
          {item.spentCents ? <p className="muted">Gastos y compras registrados para esta obra: <strong>{money(item.spentCents)}</strong> (ya se suman).</p> : <p className="muted">Al registrar un gasto o una compra, elige «Para la obra» y se suma aquí solo.</p>}
          <JobCostList jobId={item.id} job={job} money={money} spentCents={item.spentCents} onError={onError} />
          <div className="two">
            {!job.costs?.length && <label>{item.spentCents ? 'Otro material' : 'Material gastado'} <small className="muted">($, sin ticket)</small><input value={material} onChange={(e) => setMaterial(e.target.value)} onBlur={() => save({ realMaterialCents: material.trim() ? (parseMoney(material) ?? undefined) : undefined })} inputMode="decimal" placeholder="0.00" /></label>}
            {job.timer && Object.keys(job.timer.ms).length > 0 ? <p className="muted">Horas trabajadas: <strong>{job.realHours ?? 0} h</strong> (del cronómetro)</p> : <label>Horas trabajadas<input value={hours} onChange={(e) => setHours(e.target.value)} onBlur={() => save({ realHours: hours.trim() ? Math.max(0, parseFloat(hours) || 0) : undefined })} inputMode="decimal" placeholder="0" /></label>}
          </div>
          <dl className="cost-rows">
            <div><dt>Cobras <small className="muted">(sin IVA)</small></dt><dd>{money(profit.incomeCents)}</dd></div>
            <div><dt>{profit.materialFrom === 'margen' ? 'Costo' : 'Material'} <small className="muted">· {MAT_FROM[profit.materialFrom]}</small></dt><dd>− {money(profit.materialCents)}</dd></div>
            {profit.hoursFrom !== 'margen' && <div><dt>Mano de obra y taller <small className="muted">· {profit.hours} h {profit.hoursFrom === 'real' ? 'anotadas' : profit.hoursFrom === 'plan' ? 'que pusiste' : 'calculadas'}</small></dt><dd>− {money(profit.laborCents)}</dd></div>}
            <div className={`total ${profit.profitCents < 0 ? 'bad' : ''}`}><dt>{profit.profitCents >= 0 ? 'Te queda' : 'Pierdes'}{profit.auto ? ' (aprox.)' : ''}</dt><dd>{money(Math.abs(profit.profitCents))}</dd></div>
          </dl>
          <p className="muted">
            {profit.materialFrom === 'margen' ? 'Esta obra no salió del cotizador y no tiene gastos anotados: se supone tu ganancia de siempre. Registra sus compras «para la obra» y se vuelve real.'
              : profit.auto ? 'Lo que no has anotado lo calcula solo el cotizador. En cuanto registres compras «para la obra» o anotes horas, se usa lo real.'
              : 'Todo sale de lo que anotaste: es tu ganancia real.'}
            {!profit.auto && profit.overCents !== undefined && (profit.overCents > 0 ? ` Costó ${money(profit.overCents)} más de lo que calculó el cotizador.` : profit.overCents < 0 ? ` Costó ${money(-profit.overCents)} menos de lo que calculó el cotizador.` : '')}
          </p>
          {showCosts && (
            <Link to="/gasto/nuevo" state={{ obra: item.id }} className="btn ghost small">Registrar gasto para esta obra</Link>
          )}
        </>
      )}

      {item.quote?.quoter?.cut && (
        <button type="button" className="btn ghost small" onClick={() => void downloadBlob(new Blob([labelsPdf(fromCutPieces(item.quote!.quoter!.cut!.pieces), `${item.title} · ${customer}`) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), `etiquetas-${item.folio.replace(/\W+/g, '')}.pdf`).then((ok) => ok && setMsg('Etiquetas descargadas: imprímelas y pégalas en cada pieza.'))}>Etiquetas para las piezas (PDF)</button>
      )}

      <h3>Material de la obra</h3>
      <MaterialUseCard business={business} item={item} />

      <details className="more-fold">
        <summary>Fotos: antes, después y avance <small className="muted">({(job.photos?.length ?? 0) + (job.before ? 1 : 0)})</small></summary>
        <div className="more-fold-body">
      <h3>Antes y después</h3>
      <div className="before-after">
        <figure>
          {job.before ? <img src={job.before} alt="Antes" /> : <label className="btn ghost photo-add" style={{ aspectRatio: '4/3', display: 'grid', placeItems: 'center' }}>Foto de antes<input type="file" accept="image/*" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void preparePhoto(file).then((uri) => updateJob(item.id, { before: uri })).then(() => setMsg('Foto de antes guardada.'), (err) => onError(err instanceof Error ? err.message : 'No se pudo guardar la foto')) }} /></label>}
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
              <a href={src} target="_blank" rel="noopener noreferrer"><img src={src} alt={`Foto ${i + 1} de la obra`} /></a>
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
          <input type="file" accept="image/*" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void preparePhoto(file).then((uri) => addJobPhoto(item.id, uri)).then(() => setMsg('Foto guardada.'), (err) => onError(err instanceof Error ? err.message : 'No se pudo guardar la foto')) }} />
        </label>
      )}

        </div>
      </details>

      <h3>Lo que lleva la obra</h3>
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
          <Link to={`/venta/${item.sale.id}/comprobante`} className="btn sale">Reenviar comprobante</Link>
          <Link to={`/venta/${item.sale.id}`} className="btn ghost">Ver la venta</Link>
        </div>
      )}
      {confirm ? (
        <div className="card confirm">
          <p>¿Quitar esta obra del tablero? {quote ? 'La cotización' : 'La venta'} se queda.</p>
          <div className="quick">
            <button type="button" className="btn ghost" onClick={() => setConfirm(false)}>Cancelar</button>
            <button type="button" className="btn expense" onClick={() => void removeJob(item.id)}>Sí, quitar</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn danger-text" onClick={() => setConfirm(true)}>Quitar del tablero</button>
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
            <select value={id} onChange={(e) => setId(e.target.value)}>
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
      <div className="quick">
        <button type="button" className="btn ghost" onClick={onDone}>Cancelar</button>
        {!empty && <button type="button" className="btn primary" disabled={!id} onClick={() => void startJob(id, { deliveryDate: date || undefined }).then(() => { void notifyNewJob(business.id, id, actor); onDone() }, (e) => setError(e instanceof Error ? e.message : 'No se pudo guardar'))}>Pasar a obra</button>}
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
  const money = (c: number) => formatMoney(c, business.currency)
  if (!list?.length) return null
  return (
    <section className="card" id="sin-obra">
      <h2>Ventas sin pasar a obra ({list.length})</h2>
      <p className="muted">Lo que ya vendiste o te aceptaron y todavía no está en Obras. Si es una venta de mostrador que no lleva trabajo, toca «No es obra» y deja de salir.</p>
      <ul className="moves">
        {list.map((p) => (
          <li key={p.id} className="pending-job">
            <span>{names.get(p.contactId ?? '') ?? 'Cliente'} · {p.title}<br /><small className="muted">{p.folio} · {formatDay(p.date)} · {money(p.totalCents)}{p.balanceCents > 0 ? ` · debe ${money(p.balanceCents)}` : ' · pagado'}</small></span>
            <span className="row-end">
              <button type="button" className="btn primary small" onClick={() => { setErr(''); void startJob(p.id).then(() => { void notifyNewJob(business.id, p.id, actor); setDone(`«${p.title}» ya está en Obras.`); onOpen(p.id) }, (e) => setErr(e instanceof Error ? e.message : 'No se pudo pasar a obra')) }}>Pasar a obra</button>
              <button type="button" className="btn ghost small" onClick={() => void setNoJob(p.id, true).then(() => setDone(`«${p.title}» no es obra; ya no sale aquí.`))}>No es obra</button>
            </span>
          </li>
        ))}
      </ul>
      {done && <p className="success" role="status">{done}</p>}
      {err && <p className="error" role="alert">{err}</p>}
    </section>
  )
}

/** Enlace de seguimiento para el cliente: solo se crea y se manda cuando tú lo decides (p. ej. si el cliente lo pide). */
function TrackShare({ business, item, customer }: { business: Business; item: JobItem; customer: string }) {
  const [open, setOpen] = useState(false)
  const [msg, setMsg] = useState('')
  const phone = useLiveQuery(async () => (item.contactId ? ((await getContact(item.contactId))?.phone ?? '') : ''), [item.contactId]) ?? ''
  const token = item.job.trackToken
  if (!open) return <button type="button" className="link" onClick={() => setOpen(true)}>Enlace de seguimiento para el cliente…</button>
  const url = token ? trackUrl(token) : ''
  const text = `Hola ${customer.split(' ')[0]}, aquí puedes ver cómo va tu pedido (${item.title}) de ${business.name}: ${url}`
  return (
    <section className="card form">
      <h3>Enlace de seguimiento</h3>
      <p className="muted">Una página donde el cliente ve la etapa, la fecha de entrega, las fotos y su saldo. No se manda sola: solo cuando tú la compartes.</p>
      {!token ? (
        <button type="button" className="btn primary" onClick={() => void updateJob(item.id, { trackToken: newTrackToken() }).catch((e) => setMsg(e instanceof Error ? e.message : 'No se pudo'))}>Crear enlace</button>
      ) : (
        <>
          <p className="track-url">{url}</p>
          <div className="quick">
            <a className="btn sale" href={whatsappLink(text, phone, business.country)} target="_blank" rel="noopener noreferrer">Mandar por WhatsApp</a>
            <button type="button" className="btn ghost" onClick={() => void navigator.clipboard.writeText(url).then(() => setMsg('Enlace copiado.'), () => setMsg('No se pudo copiar.'))}>Copiar</button>
          </div>
          <button type="button" className="btn ghost" onClick={() => void openPrint(`Etiqueta · ${item.title}`, `<div class="row"><div class="big">${qrSvg(url, 190)}<b>${escHtml(business.name)}</b><span>Escanea para ver tu garantía, cómo cuidar tu mueble y pedir servicio.</span><small>${escHtml(item.title)}</small></div></div>`)}>Imprimir QR para pegar dentro del mueble</button>
          <p className="muted">Se ve una vez que este teléfono suba los cambios a la nube (con la sesión iniciada).</p>
          <button type="button" className="link danger-link" onClick={() => void updateJob(item.id, { trackToken: undefined }).then(() => setMsg('Enlace desactivado: el anterior ya no funciona.'))}>Desactivar enlace</button>
        </>
      )}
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
    <div className={`note-box final-profit ${v.tone === 'bad' ? 'bad' : ''}`}>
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
