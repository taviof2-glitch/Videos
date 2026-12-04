import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { listContacts } from '../data/contacts'
import { dayKey, formatDay, weekdayShort } from '../data/dates'
import { isDelivered, isLate, listJobs, setJobStage, STAGE_LABEL, STAGES } from '../data/jobs'
import { autoUseOnCut } from '../data/materialUse'
import { nextState, PIECE_STATES, pieceProgress, setPieceState, shopData, shopUnits, stateOf } from '../data/workshop'
import type { Business } from '../data/types'
import { celebrate } from '../ui/celebrate'

/** Modo taller: pantalla grande y sencilla con la obra que toca, sus piezas y un botón gigante para pasarla de etapa. */
export default function WorkMode({ business }: { business: Business }) {
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
  const [at, setAt] = useState(0)
  const [error, setError] = useState('')
  const jobs = useLiveQuery(async () => (await listJobs(business.id)).filter((j) => !isDelivered(j.job) && j.job.stage !== 'liquidado')
    .sort((a, b) => (a.job.deliveryDate ?? '9').localeCompare(b.job.deliveryDate ?? '9')), [business.id])
  const names = useLiveQuery(async () => new Map((await listContacts(business.id, 'customer')).map((c) => [c.id, c.name])), [business.id])
  if (!jobs) return <p className="loading">Cargando…</p>
  if (!jobs.length) return (
    <section className="empty-state">
      <h2>No hay obras en el taller</h2>
      <p className="muted">Cuando aceptes una cotización y la pases a obra, aquí sale la que toca hacer.</p>
      <Link to="/obras" className="btn primary">Ver obras</Link>
    </section>
  )
  const i = Math.min(at, jobs.length - 1)
  const item = jobs[i]
  const { job } = item
  const s = STAGES.indexOf(job.stage)
  const next = STAGES[s + 1]
  const data = shopData(item.quote, business)
  const units = data.pieces.length ? shopUnits(item.quote, business) : []
  const prog = units.length ? pieceProgress(job, units) : undefined
  const advance = () => void setJobStage(item.id, next, today).then(async () => {
    if (next === 'corte') await autoUseOnCut(business.id, item.id).catch(() => undefined)
    celebrate(STAGE_LABEL[next])
    setError('')
  }, (e) => setError(e instanceof Error ? e.message : 'No se pudo guardar'))
  return (
    <div className="workmode">
      <div className="wm-nav">
        <button type="button" className="icon-btn" aria-label="Obra anterior" disabled={i === 0} onClick={() => setAt(i - 1)}><ChevronLeft aria-hidden /></button>
        <span>Obra {i + 1} de {jobs.length}</span>
        <button type="button" className="icon-btn" aria-label="Obra siguiente" disabled={i === jobs.length - 1} onClick={() => setAt(i + 1)}><ChevronRight aria-hidden /></button>
      </div>
      <section className="card wm-card">
        <small className="muted">{names?.get(item.contactId ?? '') ?? 'Cliente'}</small>
        <h1>{item.title}</h1>
        <p className={`wm-due ${isLate(job, today) ? 'late' : ''}`}>{job.deliveryDate ? `${isLate(job, today) ? 'Atrasada · era el' : 'Se entrega el'} ${weekdayShort(job.deliveryDate)} ${formatDay(job.deliveryDate)}` : 'Sin fecha de entrega'}</p>
        <div className="wm-stages" aria-label="Etapa">
          {STAGES.slice(0, -1).map((st, k) => <span key={st} className={k < s ? 'done' : k === s ? 'on' : ''}>{STAGE_LABEL[st]}</span>)}
        </div>
        {job.note && <p className="note-box">{job.note}</p>}
      </section>
      {prog && (
        <section className="card">
          <div className="row-between"><strong>Piezas</strong><strong>{prog.built} de {prog.total} armadas</strong></div>
          <div className="wm-bar" aria-hidden><i style={{ width: `${prog.pct}%` }} /></div>
          <small className="muted">Toca una pieza para marcarla: cortada, enchapada, armada.</small>
          <ul className="wm-pieces">
            {units.map((u) => { const st = stateOf(job, u.no); return (
              <li key={u.no}><button type="button" className={`s${st}`} onClick={() => void setPieceState(item.id, job, u.no, st >= 3 ? 0 : nextState(st, u.mdf)).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo guardar'))}>
                <b>#{u.no}</b><span>{u.name}<small>{u.l} × {u.a} mm</small></span><i>{PIECE_STATES[st]}</i>
              </button></li>
            ) })}
          </ul>
          <Link to={`/taller/${item.id}`} className="btn ghost">Corte, perforaciones y armado paso a paso</Link>
        </section>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {next && next !== 'liquidado' && <button type="button" className="wm-next" onClick={advance}><small>Siguiente etapa</small>{STAGE_LABEL[next]} →</button>}
      <Link to={`/obras?abrir=${item.id}`} className="btn ghost">Abrir la obra completa</Link>
    </div>
  )
}
