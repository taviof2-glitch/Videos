import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { listWorkers } from '../data/attendance'
import { addDays, formatDay, weekStart } from '../data/dates'
import { listJobs } from '../data/jobs'
import { formatMoney, parseMoney } from '../data/money'
import { paidTo, payWeek, samePerson, savePayRate, undoPayWeek, weekPay, weekPayroll, type PayRow } from '../data/payroll'
import type { Business } from '../data/types'
import { celebrate } from './celebrate'
import { explicar } from './forms'
import MoneyInput from './MoneyInput'

/** Raya de la semana: horas que cronometró cada quien en las obras, lo que gana por hora y el botón para pagarle. */
export default function PayrollCard({ business, today }: { business: Business; today: string }) {
  const [monday, setMonday] = useState(() => weekStart(today))
  const jobs = useLiveQuery(() => listJobs(business.id), [business.id])
  const workers = useLiveQuery(() => listWorkers(business.id), [business.id])
  const already = useLiveQuery(() => weekPayroll(business, monday), [business.id, business.timezone, monday])
  // Ya se le pagó algo esa semana por otro lado: se avisa y se paga hasta el segundo toque.
  const [sure, setSure] = useState('')
  const [rates, setRates] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const money = (c: number) => formatMoney(c, business.currency)
  if (!jobs || !workers || !already) return null
  const rows = weekPay(jobs.map((j) => ({ title: j.title, timer: j.job.timer })), monday, business)
  // A quien marca entrada y salida se le paga en Horas del equipo; aquí solo se ven sus horas por obra.
  const inHours = (r: PayRow) => !r.paid && workers.some((w) => w.active && samePerson(w.name, r.who))
  const here = rows.filter((r) => !inHours(r))
  const total = here.reduce((s, r) => s + r.payCents, 0)
  const rateOf = (r: PayRow) => rates[r.who] ?? (r.rateCents ? (r.rateCents / 100).toFixed(2) : '')
  const saveRate = async (r: PayRow) => {
    if (rates[r.who] === undefined) return
    setError('')
    try { await savePayRate(business.id, r.who, rates[r.who].trim() ? parseMoney(rates[r.who]) ?? -1 : 0) } catch (e) { setError(explicar(e, 'guardar la tarifa')) }
  }
  const pay = async (r: PayRow) => {
    setError('')
    if (paidTo(already, r.who) > 0 && sure !== r.who) { setSure(r.who); return }
    setSure('')
    setBusy(r.who)
    try {
      await payWeek(business.id, r, monday, r.payCents)
      celebrate('Raya pagada')
    } catch (e) { setError(explicar(e, 'anotar el pago')) } finally { setBusy('') }
  }
  const undo = async (r: PayRow) => {
    setError('')
    setBusy(r.who)
    try { await undoPayWeek(business.id, r.who, monday) } catch (e) { setError(explicar(e, 'deshacer el pago')) } finally { setBusy('') }
  }
  return (
    <section className="card form" aria-labelledby="payroll-h">
      <h2 id="payroll-h">Raya de la semana</h2>
      <div className="period-nav">
        <button type="button" className="icon-btn" aria-label="Semana anterior" onClick={() => { setMonday(addDays(monday, -7)); setSure('') }}><ChevronLeft aria-hidden /></button>
        <strong className="grow">Del {formatDay(monday)} al {formatDay(addDays(monday, 6))}</strong>
        <button type="button" className="icon-btn" aria-label="Semana siguiente" disabled={monday >= weekStart(today)} onClick={() => { setMonday(addDays(monday, 7)); setSure('') }}><ChevronRight aria-hidden /></button>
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
            {inHours(r) ? <Link to="/horas" className="btn ghost small">Se paga en Horas del equipo →</Link> : <>
            {sure === r.who && <p className="notice warn" role="alert">Ojo: a {r.who} ya se le pagaron {money(paidTo(already, r.who))} esta semana. Si de verdad falta este pago, toca otra vez.</p>}
            <div className="payroll-pay">
              <label>Gana por hora<MoneyInput value={rateOf(r)} onChange={(v) => setRates({ ...rates, [r.who]: v })} onBlur={() => void saveRate(r)} placeholder="0.00" aria-label={`Lo que gana por hora ${r.who}`} /></label>
              {r.paid
                ? <span className="row-end"><span className="badge ok">Pagada</span><button type="button" className="link" disabled={busy === r.who} onClick={() => void undo(r)}>Deshacer pago</button></span>
                : <button type="button" className="btn expense small" disabled={!r.payCents || busy === r.who} onClick={() => void pay(r)}>{busy === r.who ? 'Guardando…' : r.payCents ? `${sure === r.who ? 'Sí, pagar' : 'Pagar'} ${money(r.payCents)}` : 'Pon su tarifa'}</button>}
            </div>
            </>}
          </li>
        ))}
      </ul>
      {here.length > 1 && total > 0 && <p className="total-line"><span>Raya de todos</span><strong>{money(total)}</strong></p>}
      {error && <p className="error" role="alert">{error}</p>}
      <small className="muted">Pagar anota el gasto en «Nómina» en efectivo; «Deshacer pago» lo borra y la semana queda otra vez por pagar. Si corriges minutos a mano en una obra, eso no cambia estas horas.</small>
    </section>
  )
}
