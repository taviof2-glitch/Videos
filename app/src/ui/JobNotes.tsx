import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Mic, Square } from 'lucide-react'
import { listContacts } from '../data/contacts'
import { dayKey, formatDay } from '../data/dates'
import { updateJob, type JobItem } from '../data/jobs'
import { repeatQuote } from '../data/repeatJob'
import type { Business, FinishRecipe } from '../data/types'
import { canDictate, useDictation } from './dictation'

const FIELDS: [keyof FinishRecipe, string, string][] = [['tinta', 'Tinta o color', 'Ej. nogal 2 partes + 1 de thinner'], ['sellador', 'Sellador', 'Ej. nitro 2 manos'], ['acabado', 'Acabado final', 'Ej. poliuretano mate'], ['manos', 'Manos', 'Ej. 3'], ['marca', 'Marca y tienda', 'Ej. Sayer, Pinturas del Centro'], ['nota', 'Notas', 'Ej. lija 320 entre manos']]

/** Receta del acabado, bitácora de la obra (escrita o dictada) y repetir la obra para otro cliente. */
export default function JobNotes({ business, item }: { business: Business; item: JobItem }) {
  const navigate = useNavigate()
  const [fin, setFin] = useState<FinishRecipe>(item.job.finish ?? {})
  const [text, setText] = useState('')
  const [msg, setMsg] = useState('')
  const [repeat, setRepeat] = useState(false)
  const [contactId, setContactId] = useState(item.contactId ?? '')
  const customers = useLiveQuery(() => (repeat ? listContacts(business.id, 'customer') : Promise.resolve([])), [business.id, repeat])
  const log = item.job.log ?? []
  const add = (t: string) => {
    if (!t.trim()) return
    void updateJob(item.id, { log: [...log, { at: new Date().toISOString(), text: t.trim().slice(0, 500) }] }).then(() => { setText(''); setMsg('Anotado en la bitácora.') }, (e) => setMsg(e instanceof Error ? e.message : 'No se pudo'))
  }
  const voice = useDictation(setText, add)
  const saveFinish = () => {
    const clean = Object.fromEntries(Object.entries(fin).filter(([, v]) => v?.trim())) as FinishRecipe
    void updateJob(item.id, { finish: Object.keys(clean).length ? clean : undefined }).then(() => setMsg('Receta guardada.'), (e) => setMsg(e instanceof Error ? e.message : 'No se pudo'))
  }
  return (
    <div className="form">
      <h3>Bitácora de la obra</h3>
      {log.length > 0 && <ul className="moves">{[...log].reverse().slice(0, 12).map((l, i) => <li key={i}><span>{l.text}<br /><small className="muted">{formatDay(dayKey(l.at, business.timezone))}</small></span><button type="button" className="link danger-link" onClick={() => void updateJob(item.id, { log: log.filter((x) => x !== l).length ? log.filter((x) => x !== l) : undefined })}>Quitar</button></li>)}</ul>}
      <div className="fav-row">
        <input value={text} onChange={(e) => setText(e.target.value)} readOnly={voice.listening} placeholder={voice.listening ? 'Te escucho… toca ■ al terminar' : 'Qué se hizo hoy'} aria-label="Nota de la bitácora" onKeyDown={(e) => { if (e.key === 'Enter') add(text) }} />
        {canDictate() && <button type="button" className={`btn small ${voice.listening ? 'expense' : 'ghost'}`} aria-label={voice.listening ? 'Terminar' : 'Dictar'} onClick={() => voice.toggle(text)}>{voice.listening ? <Square size={16} aria-hidden /> : <Mic size={16} aria-hidden />}</button>}
        <button type="button" className="btn primary small" disabled={!text.trim() || voice.listening} onClick={() => add(text)}>Anotar</button>
      </div>
      {voice.error && <p className="error" role="alert">{voice.error}</p>}

      <details>
        <summary><strong>Receta del acabado</strong>{item.job.finish ? <small className="muted"> · guardada</small> : null}</summary>
        <p className="muted">Para igualar el color si te piden otro mueble después.</p>
        {FIELDS.map(([k, label, ph]) => <label key={k}>{label}<input value={fin[k] ?? ''} onChange={(e) => setFin({ ...fin, [k]: e.target.value })} placeholder={ph} /></label>)}
        <button type="button" className="btn primary small" onClick={saveFinish}>Guardar receta</button>
      </details>

      {item.kind === 'quote' && (repeat ? (
        <div className="fav-row">
          <select aria-label="Cliente" value={contactId} onChange={(e) => setContactId(e.target.value)}><option value="">Elige el cliente…</option>{(customers ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <button type="button" className="btn primary small" disabled={!contactId} onClick={() => void repeatQuote(item.id, contactId, dayKey(Date.now(), business.timezone)).then((q) => navigate(`/cotizaciones/${q.id}`, { state: { nueva: true } }), (e) => setMsg(e instanceof Error ? e.message : 'No se pudo'))}>Crear cotización igual</button>
        </div>
      ) : <button type="button" className="btn ghost small" onClick={() => setRepeat(true)}>Repetir esta obra para otro cliente</button>)}
      {msg && <p className="success" role="status">{msg}</p>}
    </div>
  )
}
