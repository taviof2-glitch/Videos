import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, TriangleAlert, Wand2 } from 'lucide-react'
import { hoursAssumed, jobLeftHours } from '../data/capacity'
import { listContacts } from '../data/contacts'
import { addDays, dayKey, formatDay, weekdayShort, weekStart } from '../data/dates'
import { isLate, listJobs, STAGE_LABEL } from '../data/jobs'
import type { Business } from '../data/types'
import { addWait, listWait, removeWait } from '../data/crm'
import { whatsappLink } from '../data/reminder'
import { autoPlan, hoursPerDay, isPlannable, planByDay, planHorizon, planStart, planWeekDays, savePlan, togglePlanDay } from '../data/weekPlan'

/** Plan de la semana en el taller: qué obra se trabaja cada día, con aviso si un día queda sobrecargado. */
export default function WeekPlan({ business }: { business: Business }) {
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
  const [start] = useState(() => planStart(today))
  const [anchor, setAnchor] = useState(start)
  const [msg, setMsg] = useState('')
  const days = planWeekDays(anchor)
  const data = useLiveQuery(async () => {
    const [jobs, customers] = await Promise.all([listJobs(business.id), listContacts(business.id, 'customer')])
    return { jobs: jobs.filter(isPlannable).sort((a, b) => (a.job.deliveryDate ?? '9999').localeCompare(b.job.deliveryDate ?? '9999')), names: new Map(customers.map((c) => [c.id, c.name])) }
  }, [business.id])
  if (!data) return <p className="loading">Cargando…</p>
  const { jobs, names } = data
  const plan = planByDay(business, jobs, days, today)
  const cap = hoursPerDay(business)
  const name = (j: (typeof jobs)[number]) => [names.get(j.contactId ?? ''), j.title].filter(Boolean).join(' · ')
  const unplanned = jobs.filter((j) => !(j.job.planDays ?? []).some((d) => d >= today))
  const week = weekStart(anchor)
  const title = week === weekStart(today) ? 'Esta semana' : week === addDays(weekStart(today), 7) ? 'Semana que viene' : `${formatDay(days[0])} – ${formatDay(days[5])}`
  const seen = week === weekStart(today) ? 'esta semana' : 'esa semana'

  async function auto() {
    // Desde esta semana hacia adelante: lo que no cabe se pasa a las semanas siguientes, sin repetir obras.
    const all = planHorizon(anchor)
    const next = autoPlan(business, jobs, all, today)
    await savePlan(jobs, all, next)
    const last = [...next.values()].flat().sort().pop()
    setMsg(!last ? `No queda nada por acomodar desde ${seen}: todo ya está planeado antes.`
      : last > days[5] ? `Listo: acomodé las obras por fecha de entrega. No todo cabe en ${seen}: el trabajo sigue hasta el ${formatDay(last)}. Pasa a la semana siguiente para verlo.`
      : `Listo: acomodé las obras por fecha de entrega y todo cabe en ${seen}. Ajusta los días que quieras.`)
  }

  return (
    <>
      <h1>Plan de la semana</h1>
      <p className="muted">Qué obra se trabaja cada día en el taller. Las horas que le faltan a cada obra se reparten entre sus días; el taller trabaja {cap} h al día (se cambia en <Link to="/cotizador?costos=1">Mis costos</Link>).</p>
      <div className="row-between period-nav">
        <button type="button" className="btn ghost small" aria-label="Semana anterior" onClick={() => setAnchor(addDays(anchor, -7))}><ChevronLeft aria-hidden /></button>
        <strong className="grow">{title}</strong>
        {week !== weekStart(start) && <button type="button" className="link" onClick={() => setAnchor(start)}>Hoy</button>}
        <button type="button" className="btn ghost small" aria-label="Semana siguiente" onClick={() => setAnchor(addDays(anchor, 7))}><ChevronRight aria-hidden /></button>
      </div>
      {jobs.length > 0 && days[5] >= today && <button type="button" className="btn primary" onClick={() => void auto()}><Wand2 aria-hidden /> Acomodar solo desde {seen}</button>}
      {msg && <p className="success" role="status">{msg}</p>}
      {plan.some((d) => d.over) && <p className="note-box bad"><TriangleAlert className="i-inline" aria-hidden /> {plan.filter((d) => d.over).map((d) => `${weekdayShort(d.day)} ${formatDay(d.day)}`).join(', ')}: más trabajo del que cabe en {cap} h. Mueve alguna obra a otro día o avisa al cliente.</p>}

      {plan.some((d) => d.day < today) && plan.some((d) => d.day >= today) && <small className="muted">Los días que ya pasaron no se muestran.</small>}
      {days[5] >= today && days[4] < today && <button type="button" className="btn ghost small" onClick={() => setAnchor(addDays(anchor, 7))}>Planear la próxima semana →</button>}
      {plan.filter((d) => d.day >= today || days[5] < today).map((d) => (
        <section key={d.day} className={`card plan-day ${d.over ? 'over' : ''} ${d.day === today ? 'today' : ''}`}>
          <div className="row-between">
            <h2>{d.day === today ? 'Hoy' : `${weekdayShort(d.day)} ${formatDay(d.day)}`}</h2>
            <small className={d.over ? 'neg' : 'muted'}>{d.hours} de {cap} h</small>
          </div>
          <div className="plan-bar" aria-hidden><span style={{ width: `${Math.min(100, (d.hours / cap) * 100)}%` }} /></div>
          {d.entries.length ? d.entries.map((e) => (
            <div key={e.job.id} className="plan-job">
              <span>{name(e.job)}<small className="muted"> · {STAGE_LABEL[e.job.job.stage]} · {e.hours > 0 ? `${e.hours} h` : 'ya se termina antes'}</small></span>
              {d.day >= today && <button type="button" className="link danger-link" aria-label={`Quitar ${e.job.title} de este día`} onClick={() => void togglePlanDay(e.job, d.day)}>×</button>}
            </div>
          )) : <p className="muted">{d.day < today ? 'Ya pasó.' : 'Libre.'}</p>}
        </section>
      ))}

      <WaitList business={business} />

      <section className="card">
        <h2>Obras en el taller</h2>
        {jobs.length === 0 ? <p className="empty-line">No hay obras activas. Pasa una cotización a obra para planearla.</p> : (
          <ul className="moves">
            {jobs.map((j) => (
              <li key={j.id} style={{ display: 'grid', gap: 6 }}>
                <span>
                  <strong>{name(j)}</strong>
                  <small className="muted"> · {STAGE_LABEL[j.job.stage]} · faltan ~{Math.round(jobLeftHours(business, j))} h{hoursAssumed(business, j) ? ' (supuesto: pon sus horas en la obra)' : ''}{j.job.deliveryDate ? ` · entrega ${formatDay(j.job.deliveryDate)}` : ' · sin fecha'}{isLate(j.job, today) ? ' · ATRASADA' : ''}</small>
                </span>
                <div className="day-chips" role="group" aria-label={`Días para ${j.title}`}>
                  {(days.some((d) => d >= today) ? days.filter((d) => d >= today) : days).map((d) => {
                    const on = (j.job.planDays ?? []).includes(d)
                    return <button key={d} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} disabled={d < today} onClick={() => void togglePlanDay(j, d)}>{weekdayShort(d)} {formatDay(d).split(' ')[0]}</button>
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
        {unplanned.length > 0 && <p className="muted">{unplanned.length === 1 ? '1 obra sin días planeados' : `${unplanned.length} obras sin días planeados`}. Toca los días o usa «Acomodar solo».</p>}
        <Link to="/obras" className="btn ghost small">Ver obras</Link>
      </section>
    </>
  )
}

/** Lista de espera: quién quiere un trabajo cuando haya lugar. Tú decides cuándo escribirle. */
function WaitList({ business }: { business: Business }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [what, setWhat] = useState('')
  const [err, setErr] = useState('')
  const list = listWait(business)
  return (
    <details className="card form fold-card" open={list.length > 0}>
      <summary><h2>Lista de espera{list.length ? ` (${list.length})` : ''}</h2></summary>
      <small className="muted">Cuando el taller esté lleno, anota aquí a quien quiere un trabajo y avísale cuando se desocupe.</small>
      {list.length > 0 && (
        <ul className="moves">
          {list.map((w) => (
            <li key={w.id} className="row-between">
              <span><strong>{w.name}</strong>{w.what && <small className="muted"> · {w.what}</small>}<br /><small className="muted">desde el {formatDay(w.at.slice(0, 10))}</small></span>
              <span className="row-gap">
                {w.phone && <a className="link" href={whatsappLink(`Hola ${w.name.split(' ')[0]}, ya tenemos lugar en el taller para ${w.what || 'tu trabajo'}. ¿Seguimos?`, w.phone, business.country)} target="_blank" rel="noreferrer">Avisar</a>}
                <button type="button" className="link danger-link" onClick={() => void removeWait(business, w.id)}>Quitar</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="two">
        <label>Nombre<input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Teléfono<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></label>
      </div>
      <label>¿Qué quiere?<input value={what} onChange={(e) => setWhat(e.target.value)} placeholder="Ej. closet de 2 m" /></label>
      {err && <p className="error" role="alert">{err}</p>}
      <button type="button" className="btn ghost" onClick={() => void addWait(business, { name, phone, what }).then(() => { setName(''); setPhone(''); setWhat(''); setErr('') }, (e) => setErr(e instanceof Error ? e.message : 'No se pudo anotar'))}>Anotar en la lista</button>
    </details>
  )
}
