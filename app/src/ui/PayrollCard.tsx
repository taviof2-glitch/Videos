import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { addDays, formatDay, weekStart } from '../data/dates'
import { listJobs } from '../data/jobs'
import { formatMoney, parseMoney } from '../data/money'
import { payWeek, savePayRate, weekPay, type PayRow } from '../data/payroll'
import type { Business } from '../data/types'
import { celebrate } from './celebrate'
import MoneyInput from './MoneyInput'

/** Raya de la semana: horas que cronometró cada quien en las obras, lo que gana por hora y el botón para pagarle. */
export default function PayrollCard({ business, today }: { business: Business; today: string }) {
  const [monday, setMonday] = useState(() => weekStart(today))
  const jobs = useLiveQuery(() => listJobs(business.id), [business.id])
  const [rates, setRates] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const money = (c: number) => formatMoney(c, business.currency)
  if (!jobs) return null
  const rows = weekPay(jobs.map((j) => ({ title: j.title, timer: j.job.timer })), monday, business)
  const total = rows.reduce((s, r) => s + r.payCents, 0)
  const rateOf = (r: PayRow) => rates[r.who] ?? (r.rateCents ? (r.rateCents / 100).toFixed(2) : '')
  const saveRate = async (r: PayRow) => {
    if (rates[r.who] === undefined) return
    setError('')
    try { await savePayRate(business.id, r.who, rates[r.who].trim() ? parseMoney(rates[r.who]) ?? -1 : 0) } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar') }
  }
  const pay = async (r: PayRow) => {
    setError('')
    setBusy(r.who)
    try {
      await payWeek(business.id, r, monday, r.payCents)
      celebrate('Raya pagada')
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo anotar') } finally { setBusy('') }
  }
  return (
    <section className="card form payroll" aria-labelledby="payroll-h">
      <h2 id="payroll-h">Raya de la semana</h2>
      <div className="period-nav">
        <button type="button" className="icon-btn" aria-label="Semana anterior" onClick={() => setMonday(addDays(monday, -7))}><ChevronLeft aria-hidden /></button>
        <strong className="grow">Del {formatDay(monday)} al {formatDay(addDays(monday, 6))}</strong>
        <button type="button" className="icon-btn" aria-label="Semana siguiente" disabled={monday >= weekStart(today)} onClick={() => setMonday(addDays(monday, 7))}><ChevronRight aria-hidden /></button>
      </div>
      {rows.length === 0 && <p className="muted">Esta semana nadie usó el cronómetro. Las horas se cuentan solas cuando cada quien le da «Empezar» y «Pausar» al reloj de la obra con su nombre.</p>}
      <ul className="payroll-rows">
        {rows.map((r) => (
          <li key={r.who}>
            <div className="row-between">
              <strong>{r.who}</strong>
              <strong>{r.hours} h</strong>
            </div>
            <small className="muted">{r.jobs.map((j) => `${j.title} ${Math.round(j.ms / 360_000) / 10} h`).join(' · ')}</small>
            <div className="payroll-pay">
              <label>Gana por hora<MoneyInput value={rateOf(r)} onChange={(v) => setRates({ ...rates, [r.who]: v })} onBlur={() => void saveRate(r)} placeholder="0.00" aria-label={`Lo que gana por hora ${r.who}`} /></label>
              {r.paid
                ? <span className="badge ok">Pagada</span>
                : <button type="button" className="btn expense small" disabled={!r.payCents || busy === r.who} onClick={() => void pay(r)}>{busy === r.who ? 'Guardando…' : r.payCents ? `Pagar ${money(r.payCents)}` : 'Pon su tarifa'}</button>}
            </div>
          </li>
        ))}
      </ul>
      {rows.length > 1 && total > 0 && <p className="total-line"><span>Raya de todos</span><strong>{money(total)}</strong></p>}
      {error && <p className="error" role="alert">{error}</p>}
      <small className="muted">Pagar anota el gasto en «Nómina» en efectivo. Si corriges minutos a mano en una obra, eso no cambia estas horas.</small>
    </section>
  )
}
