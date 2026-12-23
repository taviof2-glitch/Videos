import { RefPhotoField, useRefs } from '../ui/RefPhoto'
import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { listContacts } from '../data/contacts'
import { dayKey, formatDay, weekdayShort } from '../data/dates'
import { isDelivered, isLate, listJobs, STAGE_LABEL, STAGES, type JobItem } from '../data/jobs'
import { nextState, PIECE_STATES, pieceProgress, setPieceState, shopData, shopUnits, stateOf } from '../data/workshop'
import type { Business } from '../data/types'
import { useActor } from '../ui/actor'
import { celebrate } from '../ui/celebrate'
import { advanceJob } from '../ui/jobNotify'
import type { CutNote } from '../data/materialUse'
import { useWakeLock } from '../ui/useTilt'
import WorkCuts from '../ui/WorkCuts'
import PiecesEditor, { PiecesSource } from '../ui/PiecesEditor'
import { JobTimerCard } from '../ui/JobTimer'
import { explicar } from '../ui/forms'

/** El despiece de la obra; se vuelve a sacar solo si cambió algo de ella. */
let ultimo: { item: JobItem; business: Business; data: ReturnType<typeof shopData> } | undefined
function datos(item: JobItem, business: Business) {
  if (ultimo?.item !== item || ultimo.business !== business) ultimo = { item, business, data: shopData(item.quote, business, item.job, item.hint ?? item.title) }
  return ultimo.data
}

/** Modo taller: pantalla grande y sencilla con la obra que toca, sus piezas y un botón gigante para pasarla de etapa. */
export default function WorkMode({ business }: { business: Business }) {
  const refs = useRefs(business.id)
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
  const [at, setAt] = useState(0)
  const [error, setError] = useState('')
  // Lo que se descontó del taller al pasar la obra a corte.
  const [used, setUsed] = useState<CutNote & { id: string }>()
  const actor = useActor()
  // Qué lista se ve: la de cortes mientras la obra no pasa de corte; después, todas las piezas. Un toque la cambia.
  const [view, setView] = useState<{ key: string; v: 'cortes' | 'piezas' } | null>(null)
  const cutsRef = useRef<HTMLElement>(null)
  const [editing, setEditing] = useState('')
  useWakeLock() // en el taller la pantalla se queda encendida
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
  const data = datos(item, business)
  const units = data.pieces.length ? shopUnits(item.quote, business, job, item.hint ?? item.title) : []
  const prog = units.length ? pieceProgress(job, units) : undefined
  const vKey = `${item.id}|${job.stage}`
  const show = view?.key === vKey ? view.v : s <= STAGES.indexOf('corte') ? 'cortes' : 'piezas'
  const advance = () => void advanceJob(business, item, next, { today, actor, customer: names?.get(item.contactId ?? '') ?? 'Cliente' }).then(({ cut }) => {
    setUsed(cut && { id: item.id, ...cut })
    if (next === 'corte') {
      setView(null)
      setTimeout(() => cutsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300)
    }
    celebrate(STAGE_LABEL[next])
    setError('')
  }, (e) => setError(explicar(e, 'pasar de etapa')))
  return (
    <div className="workmode">
      <div className="wm-nav">
        <button type="button" className="icon-btn" aria-label="Obra anterior" disabled={i === 0} onClick={() => setAt(i - 1)}><ChevronLeft aria-hidden /></button>
        <span>Obra {i + 1} de {jobs.length}</span>
        <button type="button" className="icon-btn" aria-label="Obra siguiente" disabled={i === jobs.length - 1} onClick={() => setAt(i + 1)}><ChevronRight aria-hidden /></button>
      </div>
      <section className="card wm-card">
        <small className="muted">{names?.get(item.contactId ?? '') ?? 'Cliente'}</small>
        <h1>{item.title || item.hint?.replace(/^ · /, '') || 'Obra'}</h1>
        <RefPhotoField id={item.id} r={refs.get(item.id)} readOnly />
        <p className={`wm-due ${isLate(job, today) ? 'late' : ''}`}>{job.deliveryDate ? `${isLate(job, today) ? 'Atrasada · era el' : 'Se entrega el'} ${weekdayShort(job.deliveryDate)} ${formatDay(job.deliveryDate)}` : 'Sin fecha de entrega'}</p>
        <div className="wm-stages" aria-label="Etapa">
          {STAGES.slice(0, -1).map((st, k) => <span key={st} className={k < s ? 'done' : k === s ? 'on' : ''}>{STAGE_LABEL[st]}</span>)}
        </div>
        {job.note && <p className="note-box">{job.note}</p>}
      </section>
      <JobTimerCard key={item.id} jobId={item.id} job={job} onError={setError} />
      {editing === item.id ? <section className="card"><PiecesEditor item={item} data={data} onClose={() => setEditing('')} /></section> : !prog && <section className="card"><PiecesSource item={item} business={business} data={data} onEdit={() => setEditing(item.id)} /></section>}
      {prog && editing !== item.id && (
        <section className="card" ref={cutsRef}>
          <PiecesSource item={item} business={business} data={data} onEdit={() => setEditing(item.id)} />
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={show === 'cortes'} className={`tab-btn ${show === 'cortes' ? 'on' : ''}`} onClick={() => setView({ key: vKey, v: 'cortes' })}>Lista de cortes</button>
            <button type="button" role="tab" aria-selected={show === 'piezas'} className={`tab-btn ${show === 'piezas' ? 'on' : ''}`} onClick={() => setView({ key: vKey, v: 'piezas' })}>Todas las piezas</button>
          </div>
          {show === 'cortes' ? <WorkCuts item={item} business={business} onError={setError} /> : (
          <>
          <div className="row-between"><strong>Piezas</strong><strong>{prog.built} de {prog.total} armadas</strong></div>
          <div className="wm-bar" aria-hidden><i style={{ width: `${prog.pct}%` }} /></div>
          <small className="muted">Toca una pieza para marcarla: cortada, enchapada, armada.</small>
          <ul className="wm-pieces">
            {units.map((u) => { const st = stateOf(job, u.no); return (
              <li key={u.no}><button type="button" className={`s${st}`} onClick={() => void setPieceState(item.id, u.no, st >= 3 ? 0 : nextState(st, u.mdf), data).catch((e) => setError(explicar(e, 'marcar la pieza')))}>
                <b>#{u.no}</b><span><strong className="piece-code">{u.code}</strong> {u.name}<small>{u.l} × {u.a} mm</small></span><i>{PIECE_STATES[st]}</i>
              </button></li>
            ) })}
          </ul>
          </>
          )}
          <Link to={`/taller/${item.id}`} className="btn ghost">Corte, perforaciones y armado paso a paso</Link>
        </section>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {used?.id === item.id && <p className={`note-box ${used.ok ? 'ok' : 'warn'}`} role="status">{used.ok && '✓ '}{used.text}{used.choose && <> <Link to={`/obras?abrir=${item.id}`} className="link">Elegir el color</Link></>}</p>}
      {next && next !== 'liquidado' && <button type="button" className="wm-next" onClick={advance}><small>Siguiente etapa</small>{STAGE_LABEL[next]} →</button>}
      <Link to={`/obras?abrir=${item.id}`} className="btn ghost">Abrir la obra completa</Link>
    </div>
  )
}
