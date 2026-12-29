import { RefPhotoField, useRefs } from '../ui/RefPhoto'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { listContacts } from '../data/contacts'
import { dayKey, formatDay, weekdayShort } from '../data/dates'
import { isDelivered, isLate, listJobs, STAGE_LABEL, STAGES, type JobItem } from '../data/jobs'
import { nextState, PIECE_STATES, pieceProgress, setPieceState, shopData, shopUnits, obraAvisos, stateOf, assemblySteps } from '../data/workshop'
import { avanceTaller } from '../data/pasoTaller'
import type { Business } from '../data/types'
import { useActor } from '../ui/actor'
import { celebrate } from '../ui/celebrate'
import { advanceJob } from '../ui/jobNotify'
import type { CutNote } from '../data/materialUse'
import { useWakeLock } from '../ui/useTilt'
import WorkCuts from '../ui/WorkCuts'
import PiecesEditor, { PiecesSource } from '../ui/PiecesEditor'
import TallerFacil from '../ui/TallerFacil'
import { JobTimerCard } from '../ui/JobTimer'
import { explicar } from '../ui/forms'

/** El despiece de la obra; se vuelve a sacar solo si cambió algo de ella. */
let ultimo: { item: JobItem; business: Business; data: ReturnType<typeof shopData> } | undefined
function datos(item: JobItem, business: Business) {
  if (ultimo?.item !== item || ultimo.business !== business) ultimo = { item, business, data: shopData(item.quote, business, item.job, item.hint ?? item.title) }
  return ultimo.data
}

/** Modo taller: la obra que toca y qué hacerle ahora, en grande. Lo demás (tiempo, lista de cortes, todas las piezas) queda plegado abajo. */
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
  const [editing, setEditing] = useState(''), [todo, setTodo] = useState(false)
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
  const av = prog && avanceTaller(job, units, assemblySteps(data)), toca = av?.ahora
  // A qué etapa pasar según lo que ya se hizo: con todo cortado no tiene caso «Material comprado».
  const corte = STAGES.indexOf('corte'), lista = STAGES.indexOf('listo')
  const meta = !av || (toca === 'cortar' && !av.cortar.hechas) ? next : toca === 'cortar' || toca === 'enchapar' ? (s < corte ? 'corte' : next) : toca === 'armar' ? (s < corte + 1 ? 'armado' : next) : s < lista ? 'listo' : next
  const con = { today, actor, customer: names?.get(item.contactId ?? '') ?? 'Cliente' }
  // Al brincarse «En corte» también se descuenta su material.
  const advance = () => void (async () => { const c = s < corte && STAGES.indexOf(meta) > corte ? (await advanceJob(business, item, 'corte', con)).cut : undefined; return { cut: (await advanceJob(business, item, meta, con)).cut ?? c } })().then(({ cut }) => {
    setUsed(cut && { id: item.id, ...cut })
    if (meta === 'corte') {
      setView(null)
    }
    celebrate(STAGE_LABEL[meta])
    setError('')
  }, (e) => setError(explicar(e, 'pasar de etapa')))
  // Con piezas propuestas, sin piezas o con algo por revisar, el aviso va antes de cortar.
  const revisa = data.source === 'propuesto' || data.source === 'vacio' || Object.values(obraAvisos(data, item.quote, business, job, item.hint ?? item.title)).some(Boolean)
  // Mientras se corta o se pega canto no estorba el botón de etapa: sigue abajo, en «Ver todo».
  const pasaYa = !toca || s < corte || (toca === 'armar' ? s === corte : toca === 'entregar'), sigue = meta && meta !== 'liquidado'
  const fuente = <PiecesSource item={item} business={business} data={data} onEdit={() => setEditing(item.id)} />, titulo = (j: JobItem) => j.title || j.hint?.replace(/^ · /, '') || 'Obra'
  const entrega = (j: JobItem) => (j.job.deliveryDate ? `${weekdayShort(j.job.deliveryDate)} ${formatDay(j.job.deliveryDate)}` : 'Sin fecha')
  const botonEtapa = <button type="button" className="wm-next" onClick={advance}><small>Pasar la obra a</small>{meta && STAGE_LABEL[meta]} →</button>
  return (
    <div className="workmode">
      <div className="wm-nav">
        <button type="button" className="icon-btn" aria-label="Obra anterior" disabled={i === 0} onClick={() => setAt(i - 1)}><ChevronLeft aria-hidden /></button>
        <span>Obra {i + 1} de {jobs.length}</span>
        <button type="button" className="icon-btn" aria-label="Obra siguiente" disabled={i === jobs.length - 1} onClick={() => setAt(i + 1)}><ChevronRight aria-hidden /></button>
      </div>
      <section className="card wm-card">
        <small className="muted">{names?.get(item.contactId ?? '') ?? 'Cliente'}</small>
        <h1>{titulo(item)}</h1>
        <RefPhotoField id={item.id} r={refs.get(item.id)} readOnly />
        <p className={`wm-due ${isLate(job, today) ? 'late' : ''}`}>{job.deliveryDate ? `${isLate(job, today) ? 'Atrasada · era el' : 'Se entrega el'} ${weekdayShort(job.deliveryDate)} ${formatDay(job.deliveryDate)}` : 'Sin fecha de entrega'}</p>
        {job.note && <p className="note-box">{job.note}</p>}
      </section>
      {editing === item.id ? <section className="card"><PiecesEditor item={item} data={data} onClose={() => setEditing('')} /></section> : revisa && <section className="card">{fuente}</section>}
      {prog && editing !== item.id && <TallerFacil key={`${item.id}${job.stage}`} item={item} business={business} data={data} units={units} onError={setError} />}
      {error && <p className="error" role="alert">{error}</p>}
      {used?.id === item.id && <p className={`note-box ${used.ok ? 'ok' : 'warn'}`} role="status">{used.ok && '✓ '}{used.text}{used.choose && <> <Link to={`/obras?abrir=${item.id}`} className="link">Elegir el color</Link></>}</p>}
      {sigue && pasaYa && botonEtapa}
      {jobs.length > 1 && (
        <section className="card">
          <h2>Las demás obras</h2>
          <ul className="facil-obras">{jobs.map((j, n) => n !== i && <li key={j.id}><button type="button" onClick={() => { setAt(n); setTodo(false); setError(''); scrollTo({ top: 0 }) }}><span><strong>{titulo(j)}</strong><small className="muted">{names?.get(j.contactId ?? '') ?? 'Cliente'} · {STAGE_LABEL[j.job.stage]}</small></span><small className={isLate(j.job, today) ? 'neg' : 'muted'}>{entrega(j)}</small></button></li>)}</ul>
        </section>
      )}
      <button type="button" className="btn ghost" aria-expanded={todo} onClick={() => setTodo(!todo)}>{todo ? 'Ver menos' : 'Ver todo: tiempo, cortes y piezas'}</button>
      {todo && <>
        <div className="wm-stages" aria-label="Etapa">
          {STAGES.slice(0, -1).map((st, k) => <span key={st} className={k < s ? 'done' : k === s ? 'on' : ''}>{STAGE_LABEL[st]}</span>)}
        </div>
      <JobTimerCard key={item.id} jobId={item.id} job={job} onError={setError} />
      {prog && editing !== item.id && (
        <section className="card">
          {!revisa && fuente}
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
          <Link to={`/taller/${item.id}`} className="btn ghost">Perforaciones, material y etiquetas</Link>
        </section>
      )}
        {sigue && !pasaYa && botonEtapa}
        <Link to={`/obras?abrir=${item.id}`} className="btn ghost">Abrir la obra completa</Link>
      </>}
    </div>
  )
}
