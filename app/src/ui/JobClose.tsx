import { useEffect, useRef, useState } from 'react'
import { addCost, costsBase, costsPatch } from '../data/jobTimer'
import { updateJob, type JobItem } from '../data/jobs'
import { formatDay } from '../data/dates'
import { formatMoney } from '../data/money'
import { quoterSettings } from '../data/quoter'
import { whatsappLink } from '../data/reminder'
import type { Business } from '../data/types'

export const QC_POINTS = ['Puertas alineadas y con la misma separación', 'Cajones corren suave y cierran parejo', 'Cantos bien pegados, sin rebabas', 'Sin rayones ni golpes a la vista', 'Jaladeras derechas y apretadas', 'Nivelado y fijo al muro', 'Limpio por dentro y por fuera', 'Área de trabajo recogida']

/** Cierre de la obra: revisión de calidad, firma de recibido, encuesta corta y gasolina de la instalación. */
export default function JobClose({ business, item, phone, customer }: { business: Business; item: JobItem; phone?: string; customer?: string }) {
  const job = item.job
  const [msg, setMsg] = useState('')
  const [km, setKm] = useState('')
  const [note, setNote] = useState(job.survey?.note ?? '')
  const save = (patch: Parameters<typeof updateJob>[1], ok = '') => void updateJob(item.id, patch).then(() => setMsg(ok), (e) => setMsg(e instanceof Error ? e.message : 'No se pudo guardar'))
  const { cfg } = quoterSettings(business)
  const kmN = Number(km.replace(',', '.')) || 0
  const gasCents = Math.round(kmN * 2 * cfg.km * 100)
  const first = (customer ?? '').split(' ')[0]
  const ask = `Hola${first ? ` ${first}` : ''}, gracias por confiar en ${business.name}. ¿Me ayudas con 2 preguntas? 1) Del 1 al 5, ¿qué tal quedó tu mueble? 2) ¿Nos recomendarías?`
  return (
    <div className="form">
      <QcList item={item} />
      <Signature item={item} />

      <h3>Encuesta de 2 preguntas</h3>
      <a className="btn ghost" href={whatsappLink(ask, phone ?? '', business.country)} target="_blank" rel="noreferrer">Preguntarle por WhatsApp</a>
      <div className="chips wrap" role="group" aria-label="Calificación">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" className={`chip ${job.survey?.score === n ? 'on' : ''}`} aria-pressed={job.survey?.score === n} onClick={() => save({ survey: { ...job.survey, score: n } })}>{n} ★</button>)}</div>
      {job.survey && (
        <>
          <label className="check"><input type="checkbox" checked={!!job.survey.recommend} onChange={(e) => save({ survey: { ...job.survey!, recommend: e.target.checked } })} /><span>Sí nos recomendaría</span></label>
          <label>Lo que dijo<input value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== (job.survey?.note ?? '') && save({ survey: { ...job.survey!, note: note.trim() || undefined } })} placeholder="Opcional" /></label>
        </>
      )}

      <h3>Gasolina de la instalación</h3>
      <div className="two">
        <label>Km de ida<input value={km} onChange={(e) => setKm(e.target.value)} inputMode="decimal" placeholder="Ej. 12" /></label>
        <button type="button" className="btn ghost" disabled={gasCents <= 0} onClick={() => { save(costsPatch(addCost(costsBase(job.costs, job.realMaterialCents), `Gasolina (${kmN} km ida y vuelta)`, gasCents)), 'Gasolina sumada al costo real de la obra.'); setKm('') }}>{gasCents > 0 ? `Sumar ${formatMoney(gasCents, business.currency)}` : 'Sumar al costo'}</button>
      </div>
      <small className="muted">Usa tu costo por km de «Mis costos» ({formatMoney(Math.round(cfg.km * 100), business.currency)}), ida y vuelta.</small>
      {msg && <p className="success" role="status">{msg}</p>}
    </div>
  )
}

/** Lista de lo que se revisa antes de entregar. */
export function QcList({ item }: { item: JobItem }) {
  const done = new Set(item.job.qc ?? [])
  const [error, setError] = useState('')
  const toggle = (p: string) => { const next = new Set(done); if (next.has(p)) next.delete(p); else next.add(p); void updateJob(item.id, { qc: [...next] }).then(() => setError(''), (e) => setError(e instanceof Error ? e.message : 'No se pudo guardar')) }
  return (
    <div className="form">
      <h3>Revisión antes de entregar <small className="muted">{done.size} de {QC_POINTS.length}</small></h3>
      {QC_POINTS.map((p) => <label key={p} className="check"><input type="checkbox" checked={done.has(p)} onChange={() => toggle(p)} /><span>{p}</span></label>)}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

/** Firma de recibido del cliente: firmar, ver la que ya está o quitarla. */
export function Signature({ item }: { item: JobItem }) {
  const { job } = item
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const save = (patch: Parameters<typeof updateJob>[1], ok: string) => void updateJob(item.id, patch).then(() => setMsg({ ok: true, text: ok }), (e) => setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo guardar' }))
  return (
    <div className="form">
      <h3>Firma de recibido</h3>
      {job.signature ? (
        <>
          <img src={job.signature} alt="Firma del cliente" className="sign-img" />
          <small className="muted">{job.signedAt && `Firmó el ${formatDay(job.signedAt.slice(0, 10))}. `}<button type="button" className="link danger-link" onClick={() => save({ signature: undefined, signedAt: undefined }, 'Firma quitada.')}>Quitar</button></small>
        </>
      ) : <SignPad onSave={(png) => save({ signature: png, signedAt: new Date().toISOString() }, 'Firma guardada.')} />}
      {msg && <p className={msg.ok ? 'success' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
    </div>
  )
}

/** Cuadro para firmar con el dedo. Guarda un PNG chico. */
function SignPad({ onSave }: { onSave: (png: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [dirty, setDirty] = useState(false)
  useEffect(() => {
    const c = ref.current
    const g = c?.getContext('2d')
    if (!c || !g) return
    g.lineWidth = 2.5; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#1b1b1b'
    let on = false
    const at = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height] as const }
    const down = (e: PointerEvent) => { on = true; c.setPointerCapture(e.pointerId); const [x, y] = at(e); g.beginPath(); g.moveTo(x, y); e.preventDefault() }
    const move = (e: PointerEvent) => { if (!on) return; const [x, y] = at(e); g.lineTo(x, y); g.stroke(); setDirty(true) }
    const up = () => { on = false }
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up)
    return () => { c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up) }
  }, [])
  const clear = () => { const c = ref.current; c?.getContext('2d')?.clearRect(0, 0, c.width, c.height); setDirty(false) }
  return (
    <>
      <canvas ref={ref} width={600} height={220} className="sign-pad" aria-label="Firma aquí con el dedo" />
      <div className="quick">
        <button type="button" className="btn ghost" onClick={clear} disabled={!dirty}>Borrar</button>
        <button type="button" className="btn primary" disabled={!dirty} onClick={() => ref.current && onSave(ref.current.toDataURL('image/png'))}>Guardar firma</button>
      </div>
    </>
  )
}
