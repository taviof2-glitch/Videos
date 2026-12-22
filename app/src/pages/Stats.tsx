import { lostSummary, referrals, surveySummary } from '../data/crm'
import { listQuotes } from '../data/quotes'
import { useLiveQuery } from 'dexie-react-hooks'
import { hourProfitByType } from '../data/hourProfit'
import { formatDuration, phaseShares } from '../data/jobTimer'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { dayKey, formatDay } from '../data/dates'
import { formatMoney, formatMoneyShort } from '../data/money'
import { formatQuantity } from '../data/quantity'
import { reportFileName, reportPdf, reportXlsx } from '../data/reports'
import { computeStats, shiftStatsAnchor, statsBuckets, statsLabel, type StatsPeriod } from '../data/stats'
import type { PersonTotal } from '../data/stats'
import type { Business, Contact, Quote } from '../data/types'
import BarChart from '../ui/BarChart'
import CountUp from '../ui/CountUp'
import DonutChart from '../ui/DonutChart'
import { downloadBlob } from '../ui/share'
import { ChartLine, ChevronLeft, ChevronRight } from 'lucide-react'
import { useToday } from '../ui/useToday'
import { COBRADO, GANANCIA, GASTADO } from '../ui/words'
import { listContacts } from '../data/contacts'
import { listJobs, type JobItem } from '../data/jobs'
import { jobProfit, jobsProfitBetween } from '../data/jobProfit'

const PERIODS: { value: StatsPeriod; param: string; label: string }[] = [
  { value: 'day', param: 'dia', label: 'Día' },
  { value: 'week', param: 'semana', label: 'Semana' },
  { value: 'month', param: 'mes', label: 'Mes' },
  { value: 'year', param: 'anio', label: 'Año' },
]
const isDayKey = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s)
const compact = new Intl.NumberFormat('es-MX', { notation: 'compact', maximumFractionDigits: 1 })

/** S15 y S16: cómo va el negocio en el periodo, y su reporte en Excel o PDF. */
export default function Stats({ business }: { business: Business }) {
  const [params, setParams] = useSearchParams()
  const today = useToday(business.timezone)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const [busy, setBusy] = useState(false)
  const section: 'ventas' | 'gastos' = params.get('s') === 'gastos' ? 'gastos' : 'ventas'
  const period = PERIODS.find((p) => p.param === params.get('p'))?.value ?? 'month'
  const d = params.get('d')
  const anchor = isDayKey(d) && d <= today ? d : today
  const stats = useLiveQuery(() => computeStats(business.id, period, anchor, business.timezone), [business.id, period, anchor, business.timezone])
  // Mismo mes (o año) del año pasado, para saber si vas mejor o peor.
  const yearAgo = `${Number(anchor.slice(0, 4)) - 1}${anchor.slice(4)}`
  const before = useLiveQuery(async () => (period === 'month' || period === 'year' ? computeStats(business.id, period, yearAgo, business.timezone, 1) : null), [business.id, period, yearAgo, business.timezone])
  const money = (c: number) => formatMoney(c, business.currency)
  const short = (c: number) => formatMoneyShort(c, business.currency)
  // Cotizaciones, obras y clientes se leen una sola vez para las cuatro tarjetas de abajo (antes cada una leía todo otra vez).
  const shop = useLiveQuery(async () => {
    const quotes = await listQuotes(business.id)
    const [jobs, customers] = await Promise.all([listJobs(business.id, quotes), listContacts(business.id, 'customer')])
    return { quotes, jobs, customers }
  }, [business.id])
  // Lo que dejan las obras que se empezaron en el periodo (los muebles a la medida no salen en «Ganancia de productos»).
  const jobsGain = useMemo(() => {
    const b = statsBuckets(period, anchor)
    return shop && jobsProfitBetween(business, shop.jobs, b[0].start, b[b.length - 1].end)
  }, [shop, business, period, anchor])
  const next = shiftStatsAnchor(period, anchor, 1)
  const canGoForward = statsBuckets(period, next)[0].start <= today

  function go(p: StatsPeriod, a: string) {
    const q: Record<string, string> = {}
    if (p !== 'month') q.p = PERIODS.find((x) => x.value === p)!.param
    if (a !== today) q.d = a
    if (section === 'gastos') q.s = 'gastos'
    setParams(q, { replace: true })
    setMessage(undefined)
  }

  function pickSection(next: 'ventas' | 'gastos') {
    const q = new URLSearchParams(params)
    if (next === 'gastos') q.set('s', 'gastos')
    else q.delete('s')
    setParams(q, { replace: true })
  }

  /** Datos de la gráfica de barras: por hora en «Día», por día en semana y mes, por mes en el año. */
  const chartData = (pick: (b: NonNullable<typeof stats>['buckets'][number]) => number) =>
    (stats?.buckets ?? []).map((b) => ({
      key: b.key,
      label: period === 'day' ? `${b.key}:00 – ${b.key}:59` : period === 'year' ? `${b.label} ${b.start.slice(0, 4)}` : period === 'week' ? `${b.label} ${formatDay(b.start)}` : formatDay(b.start),
      short: b.label,
      value: pick(b),
    }))
  const unit = period === 'year' ? 'mes' : period === 'day' ? 'hora' : 'día'
  const labelEvery = period === 'month' ? 5 : period === 'day' ? 3 : 1

  const people = (list: PersonTotal[], noun: string) => {
    const max = Math.max(1, ...list.map((p) => p.totalCents))
    return (
      <ul className="ranking medals">
        {list.map((p) => (
          <li key={p.contactId ?? 'sin'}>
            <div className="row-between">
              <span>
                {p.name}
                <span className={`badge ${p.registered ? 'yes' : 'no'}`}>{p.registered ? 'Registrado' : 'Sin registrar'}</span>
              </span>
              <strong>{money(p.totalCents)}</strong>
            </div>
            <div className="meter" aria-hidden><span style={{ width: `${(p.totalCents / max) * 100}%` }} /></div>
            <small className="muted">{p.count === 1 ? `1 ${noun}` : `${p.count} ${noun}s`} · {Math.round(p.share * 100)} % del total</small>
          </li>
        ))}
      </ul>
    )
  }

  async function download(kind: 'xlsx' | 'pdf') {
    if (!stats) return
    setBusy(true)
    setMessage(undefined)
    try {
      const bytes = kind === 'xlsx' ? await reportXlsx(business, period, anchor, stats) : reportPdf(business, period, anchor, stats)
      const type = kind === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf'
      const name = reportFileName(business, period, anchor, kind)
      if (await downloadBlob(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }), name)) setMessage({ ok: true, text: `Se guardó ${name}.` })
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'No se pudo crear el reporte' })
    }
    setBusy(false)
  }

  const empty = stats && stats.salesCount === 0 && stats.expenses.length === 0 && stats.cash.incomeCents === 0 && stats.cash.expenseCents === 0
  const maxProduct = Math.max(1, ...(stats?.topProducts.map((p) => p.revenueCents) ?? []))
  const maxMethod = Math.max(1, ...(stats?.incomeByMethod.map((m) => m.totalCents) ?? []))

  return (
    <>
      <section className="row-between">
        <h1>Estadísticas</h1>
        <Link to="/balance" className="btn ghost small">Balance</Link>
      </section>
      <div className="tabs" role="tablist" aria-label="Periodo">
        {PERIODS.map((p) => (
          <button key={p.value} type="button" role="tab" aria-selected={period === p.value} className={`tab-btn ${period === p.value ? 'on' : ''}`} onClick={() => go(p.value, anchor)}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="period-nav">
        <button type="button" className="icon-btn" aria-label="Periodo anterior" onClick={() => go(period, shiftStatsAnchor(period, anchor, -1))}><ChevronLeft aria-hidden /></button>
        <strong className="grow">{statsLabel(period, anchor)}</strong>
        <button type="button" className="icon-btn" aria-label="Periodo siguiente" disabled={!canGoForward} onClick={() => go(period, next)}><ChevronRight aria-hidden /></button>
      </div>

      {!stats ? (
        <p className="loading">Calculando…</p>
      ) : (
        <>
          <section className="kpis" aria-label="Resumen del periodo">
            <div className="card kpi wide">
              <small>Ventas registradas</small>
              <strong><CountUp cents={stats.salesCents} format={money} /></strong>
              <span className="muted">{stats.salesCount === 1 ? '1 venta' : `${stats.salesCount} ventas`}{stats.salesCount > 0 && ` · ticket promedio ${money(stats.avgTicketCents)}`}</span>
            </div>
            <div className="card kpi in"><small>{COBRADO}</small><strong>{short(stats.cash.incomeCents)}</strong></div>
            <div className="card kpi out"><small>{GASTADO}</small><strong>{short(stats.cash.expenseCents)}</strong></div>
            <div className="card kpi net"><small>{GANANCIA}</small><strong className={stats.cash.profitCents < 0 ? 'neg' : ''}>{short(stats.cash.profitCents)}</strong></div>
            {jobsGain && (
              <button type="button" className="card kpi gain" onClick={() => document.getElementById('ganancia-obras')?.scrollIntoView({ block: 'start' })}>
                <small>Ganancia de obras</small>
                <strong className={jobsGain.profitCents < 0 ? 'neg' : ''}>{jobsGain.auto ? '≈ ' : ''}{short(jobsGain.profitCents)}</strong>
                <span className="muted">{jobsGain.count === 1 ? '1 obra empezada' : `${jobsGain.count} obras empezadas`}</span>
              </button>
            )}
            {stats.productProfitCents !== undefined && <div className="card kpi gain"><small>Ganancia de productos</small><strong>{short(stats.productProfitCents)}</strong></div>}
          </section>
          {before && (before.salesCents > 0 || before.cash.incomeCents > 0) && (() => {
            const pct = (now: number, then: number) => (then > 0 ? Math.round(((now - then) / then) * 100) : undefined)
            const tag = (p: number | undefined) => (p === undefined ? '' : p >= 0 ? ` (▲ ${p} %)` : ` (▼ ${-p} %)`)
            // El periodo de hoy va a medias: contra uno completo el porcentaje siempre saldría muy abajo.
            if (!canGoForward) return <p className="note-box" role="note">{period === 'month' ? 'El mismo mes del año pasado, completo' : 'El año pasado completo'}: vendiste {money(before.salesCents)} y cobraste {money(before.cash.incomeCents)}.</p>
            return <p className="note-box" role="note">{period === 'month' ? 'El mismo mes del año pasado' : 'El año pasado'}: vendiste {money(before.salesCents)}{tag(pct(stats.salesCents, before.salesCents))} y cobraste {money(before.cash.incomeCents)}{tag(pct(stats.cash.incomeCents, before.cash.incomeCents))}.</p>
          })()}
          <p className="muted note">«Ventas registradas» incluye lo vendido fiado; «Cobrado» y «Gastado» son el dinero que entró y salió, como en el Balance.</p>

          <div className="seg" role="tablist" aria-label="Qué ver">
            <button type="button" role="tab" className="sale" aria-selected={section === 'ventas'} onClick={() => pickSection('ventas')}>Ventas</button>
            <button type="button" role="tab" className="expense" aria-selected={section === 'gastos'} onClick={() => pickSection('gastos')}>Gastos</button>
          </div>

          {empty ? (
            <section className="card empty-state">
              <ChartLine aria-hidden strokeWidth={1.75} />
              <h2>Sin movimientos en este periodo</h2>
              <p className="muted">Cambia de periodo con las flechas o registra ventas y gastos para ver tus estadísticas.</p>
            </section>
          ) : section === 'ventas' ? (
            <>
              <section className="card">
                <h2>Ventas por {unit}</h2>
                <BarChart
                  title={`Ventas registradas por ${unit}, ${statsLabel(period, anchor)}`}
                  data={chartData((b) => b.salesCents)}
                  format={money}
                  formatTick={(v) => `$${compact.format(v / 100)}`}
                  labelEvery={labelEvery}
                />
              </section>

              <section className="card">
                <h2>Más vendidos</h2>
                {stats.topProducts.length === 0 ? (
                  <p className="empty-line">Aún no hay ventas de productos del inventario en este periodo.</p>
                ) : (
                  <ul className="ranking medals">
                    {stats.topProducts.map((p) => (
                      <li key={p.productId}>
                        <div className="row-between"><span>{p.name}</span><strong>{money(p.revenueCents)}</strong></div>
                        <div className="meter" aria-hidden><span style={{ width: `${(p.revenueCents / maxProduct) * 100}%` }} /></div>
                        <small className="muted">{formatQuantity(p.quantity)} {p.quantity === 1 ? 'vendido' : 'vendidos'} · ganancia {money(p.profitCents)}</small>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="card">
                <h2>Quién compró más</h2>
                {stats.topCustomers.length === 0 ? <p className="empty-line">Sin ventas en este periodo.</p> : people(stats.topCustomers, 'compra')}
                <p className="muted note">«Registrado» es un cliente que ya tienes en Clientes. Las ventas sin cliente se juntan en una sola fila.</p>
              </section>

              {stats.sellers.length > 0 && (
                <section className="card">
                  <h2>Quién vendió más</h2>
                  <ul className="ranking medals">
                    {stats.sellers.map((s) => (
                      <li key={s.employeeId ?? 'sin'}>
                        <div className="row-between">
                          <span>{s.name}{s.role === 'owner' && <span className="badge yes">Dueño</span>}</span>
                          <strong>{money(s.totalCents)}</strong>
                        </div>
                        <div className="meter" aria-hidden><span style={{ width: `${(s.totalCents / Math.max(1, stats.sellers[0].totalCents)) * 100}%` }} /></div>
                        <small className="muted">{s.count === 1 ? '1 venta' : `${s.count} ventas`} · {Math.round(s.share * 100)} % del total</small>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="card">
                <h2>Cobrado por método</h2>
                {stats.incomeByMethod.length === 0 ? (
                  <p className="empty-line">Sin cobros en este periodo.</p>
                ) : (
                  <ul className="ranking">
                    {stats.incomeByMethod.map((m) => (
                      <li key={m.method}>
                        <div className="row-between"><span>{m.label}</span><strong>{money(m.totalCents)}</strong></div>
                        <div className="meter" aria-hidden><span style={{ width: `${(m.totalCents / maxMethod) * 100}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : (
            <>
              <section className="card kpi wide">
                <small>Gastos registrados</small>
                <strong className="neg">{money(stats.expensesCents)}</strong>
                <span className="muted">
                  {stats.expenses.length === 1 ? '1 gasto' : `${stats.expenses.length} gastos`}
                  {stats.expenses.length > 0 && ` · promedio ${money(Math.round(stats.expensesCents / stats.expenses.length))}`}
                </span>
              </section>

              <section className="card">
                <h2>Gastos por {unit}</h2>
                <BarChart
                  tone="expense"
                  title={`Gastos registrados por ${unit}, ${statsLabel(period, anchor)}`}
                  data={chartData((b) => b.expenseCents)}
                  format={money}
                  formatTick={(v) => `$${compact.format(v / 100)}`}
                  labelEvery={labelEvery}
                />
              </section>

              <section className="card">
                <h2>En qué se gastó</h2>
                {stats.expensesByCategory.length === 0 ? (
                  <p className="empty-line">Sin gastos registrados en este periodo.</p>
                ) : (
                  <DonutChart
                    title={`Gastos por categoría, ${statsLabel(period, anchor)}`}
                    totalLabel="Total gastado"
                    format={money}
                    data={stats.expensesByCategory.map((c) => ({ key: c.categoryId ?? 'sin', label: c.name, value: c.totalCents }))}
                  />
                )}
              </section>

              <section className="card">
                <h2>A quién se le pagó más</h2>
                {stats.topSuppliers.length === 0 ? <p className="empty-line">Sin gastos en este periodo.</p> : people(stats.topSuppliers, 'gasto')}
              </section>
            </>
          )}

          {shop && (
            <>
              <JobsProfit business={business} jobs={shop.jobs} customers={shop.customers} />
              <ClientInsights business={business} quotes={shop.quotes} jobs={shop.jobs} customers={shop.customers} />
              <HourProfit business={business} jobs={shop.jobs} />
              <PhaseTime jobs={shop.jobs} />
            </>
          )}

          <section className="card">
            <h2>Descargar reporte</h2>
            <p className="muted">Excel con hojas de resumen, ventas, productos vendidos, gastos, cobros y pagos e inventario; o un resumen en PDF.</p>
            <div className="quick">
              <button type="button" className="btn ghost" disabled={busy} onClick={() => void download('xlsx')}>Excel</button>
              <button type="button" className="btn ghost" disabled={busy} onClick={() => void download('pdf')}>PDF</button>
            </div>
            {message && <p className={message.ok ? 'muted' : 'error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
          </section>
        </>
      )}
    </>
  )
}

/** Rentabilidad por obra: lo cobrado contra lo que costó de verdad (gastos y compras de la obra, material y horas). */
function JobsProfit({ business, jobs, customers }: { business: Business; jobs: JobItem[]; customers: Contact[] }) {
  const rows = useMemo(() => {
    const names = new Map(customers.map((c) => [c.id, c.name]))
    return jobs
      .map((j) => ({ j, p: jobProfit(business, j), who: names.get(j.contactId ?? '') ?? '' }))
      .sort((a, b) => (b.j.job.startedAt ?? '').localeCompare(a.j.job.startedAt ?? ''))
  }, [business, jobs, customers])
  const money = (c: number) => formatMoney(c, business.currency)
  const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)} %` : '—')
  const total = rows.reduce((s, x) => ({ income: s.income + x.p.incomeCents, cost: s.cost + x.p.realCostCents }), { income: 0, cost: 0 })
  return (
    <section className="card jobs-gain" id="ganancia-obras">
      <h2>Ganancia por obra</h2>
      {rows.length === 0 ? (
        <p className="muted">Cuando tengas obras, aquí verás cuánto deja cada una. Se calcula solo; con tus compras «para la obra» se vuelve exacto.</p>
      ) : (
        <>
          <p className="muted">{rows.length === 1 ? '1 obra' : `${rows.length} obras`}: valen {money(total.income)}, costaron {money(total.cost)} → ganancia <strong>{money(total.income - total.cost)}</strong> ({pct(total.income - total.cost, total.income)}).</p>
          <ul className="moves">
            {rows.map(({ j, p, who }) => (
              <li key={j.id}>
                <span>{[who, j.title].filter(Boolean).join(' · ')}<small className="muted"> · precio {money(p.incomeCents)} · costó {money(p.realCostCents)}{p.auto ? ' (calculado)' : ''}{!p.auto && p.estimatedCostCents !== undefined ? ` (cotizado ${money(p.estimatedCostCents)})` : ''}</small></span>
                <strong className={p.profitCents < 0 ? 'neg' : 'pos'}>{p.auto ? '≈ ' : ''}{money(p.profitCents)} <small>({pct(p.profitCents, p.incomeCents)})</small></strong>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

/** En qué fase del trabajo se va el tiempo (de las obras que cronometraste). */
function PhaseTime({ jobs }: { jobs: JobItem[] }) {
  const [now] = useState(() => Date.now())
  const data = useMemo(() => phaseShares(jobs.map((j) => j.job.timer), now), [jobs, now])
  if (!data.rows.length) return null
  return (
    <section className="card">
      <h2>En qué se te va el tiempo</h2>
      <p className="muted">De {data.jobs} {data.jobs === 1 ? 'obra cronometrada' : 'obras cronometradas'}: {formatDuration(data.totalMs)} de trabajo en total.</p>
      <ul className="moves">
        {data.rows.map((r) => (
          <li key={r.phase} style={{ display: 'grid', gap: 4 }}>
            <div className="row-between"><span>{r.label}<small className="muted"> · {formatDuration(r.ms)}</small></span><strong>{r.pct}%</strong></div>
            <div className="goal-bar" aria-hidden><span style={{ width: `${Math.max(2, r.pct)}%` }} /></div>
          </li>
        ))}
      </ul>
      <small className="muted">Sale del cronómetro de cada obra. Entre más obras cronometres, más exacto.</small>
    </section>
  )
}

/** Qué tipo de mueble deja más por cada hora de trabajo. */
function HourProfit({ business, jobs }: { business: Business; jobs: JobItem[] }) {
  const [onlyMonth, setOnlyMonth] = useState(false)
  const [month] = useState(() => `${dayKey(Date.now(), business.timezone).slice(0, 7)}-01`)
  const rows = useMemo(() => hourProfitByType(business, jobs, onlyMonth ? month : undefined), [business, jobs, onlyMonth, month])
  if (!rows.length && !onlyMonth) return null
  const money = (c: number) => formatMoney(c, business.currency)
  const top = Math.max(...rows.map((r) => r.perHourCents), 1)
  return (
    <section className="card">
      <h2>Qué mueble te deja más</h2>
      <div className="seg" role="tablist">{[false, true].map((m) => <button key={String(m)} type="button" role="tab" aria-selected={onlyMonth === m} className={onlyMonth === m ? 'on' : ''} onClick={() => setOnlyMonth(m)}>{m ? 'Este mes' : 'Todo'}</button>)}</div>
      {!rows.length && <p className="muted">Este mes todavía no empiezas ninguna obra.</p>}
      <p className="muted">Lo cobrado (sin IVA) menos material y gastos de la obra, entre las horas de trabajo. Así ves qué muebles conviene más vender.</p>
      <ul className="moves">
        {rows.map((r) => (
          <li key={r.key} style={{ display: 'grid', gap: 4 }}>
            <div className="row-between"><span>{r.label}<small className="muted"> · {r.jobs} {r.jobs === 1 ? 'obra' : 'obras'} · {r.hours} h{r.estimated ? ' (algunas estimadas)' : ''}</small></span><strong className={r.perHourCents < 0 ? 'neg' : 'pos'}>{money(r.perHourCents)}/h</strong></div>
            <div className="goal-bar" aria-hidden><span style={{ width: `${Math.max(2, (Math.max(0, r.perHourCents) / top) * 100)}%` }} /></div>
          </li>
        ))}
      </ul>
      <small className="muted">Donde no anotaste gastos ni horas se usa lo que calcula el cotizador. Anótalos en Obras para que sea más exacto.</small>
    </section>
  )
}

/** Por qué se pierden cotizaciones, qué dicen al entregar y quién recomienda más. */
function ClientInsights({ business, quotes, jobs, customers }: { business: Business; quotes: Quote[]; jobs: JobItem[]; customers: Contact[] }) {
  const d = useMemo(() => ({ lost: lostSummary(quotes), survey: surveySummary(jobs), refs: referrals(customers).slice(0, 5) }), [quotes, jobs, customers])
  if (!d.lost.length && !d.survey && !d.refs.length) return null
  const money = (c: number) => formatMoney(c, business.currency)
  return (
    <section className="card">
      <h2>Tus clientes</h2>
      {d.lost.length > 0 && <><h3>Por qué no se hicieron</h3><ul className="moves">{d.lost.map((r) => <li key={r.reason} className="row-between"><span>{r.reason}</span><span className="muted">{r.count} · {money(r.cents)} · {Math.round(r.share * 100)} %</span></li>)}</ul></>}
      {d.survey && <p className="note-box">Al entregar te califican con <strong>{d.survey.avg} de 5</strong> ({d.survey.count} {d.survey.count === 1 ? 'respuesta' : 'respuestas'}); {d.survey.recommend} te recomendarían.</p>}
      {d.refs.length > 0 && <><h3>Quién te manda clientes</h3><ul className="moves">{d.refs.map((r) => <li key={r.name} className="row-between"><span>{r.name}</span><span className="muted">{r.sent.length} · {r.sent.slice(0, 3).join(', ')}</span></li>)}</ul></>}
    </section>
  )
}
