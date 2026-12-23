import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Mic, Square } from 'lucide-react'
import { listContacts } from '../data/contacts'
import { dayKey, formatDay } from '../data/dates'
import { updateJob, type JobItem } from '../data/jobs'
import { repeatQuote } from '../data/repeatJob'
import type { Business, FinishRecipe } from '../data/types'
import { canDictate, useDictation, useVerLoUltimo } from './dictation'
import { warrantyUntil } from '../data/jobs'
import { escHtml, openPrint } from './printHtml'
import { explicar } from './forms'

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
    void updateJob(item.id, { log: [...log, { at: new Date().toISOString(), text: t.trim().slice(0, 500) }] }).then(() => { setText(''); setMsg('Anotado en la bitácora.') }, (e) => setMsg(explicar(e, 'anotar en la bitácora')))
  }
  const voice = useDictation(setText, add)
  const caja = useRef<HTMLInputElement>(null)
  useVerLoUltimo(caja, text, voice.listening)
  // Dictando, Enter termina el dictado (y eso lo anota): si anotara aquí, al callarse se anotaría otra vez.
  const anota = () => { if (voice.listening) voice.toggle(); else { voice.clearError(); add(text) } }
  const saveFinish = () => {
    const clean = Object.fromEntries(Object.entries(fin).filter(([, v]) => v?.trim())) as FinishRecipe
    void updateJob(item.id, { finish: Object.keys(clean).length ? clean : undefined }).then(() => setMsg('Receta guardada.'), (e) => setMsg(explicar(e, 'guardar la receta')))
  }
  return (
    <div className="form">
      <h3>Bitácora de la obra</h3>
      {log.length > 0 && <ul className="moves">{[...log].reverse().slice(0, 12).map((l, i) => <li key={i}><span>{l.text}<br /><small className="muted">{formatDay(dayKey(l.at, business.timezone))}</small></span><button type="button" className="link danger-link" onClick={() => void updateJob(item.id, { log: log.filter((x) => x !== l).length ? log.filter((x) => x !== l) : undefined })}>Quitar</button></li>)}</ul>}
      <div className="fav-row">
        <input ref={caja} value={text} onChange={(e) => { setText(e.target.value); voice.clearError() }} readOnly={voice.listening} placeholder={voice.listening ? 'Te escucho… toca ■ al terminar' : 'Qué se hizo hoy'} aria-label="Nota de la bitácora" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); anota() } }} />
        {canDictate() && <button type="button" className={`btn small ${voice.listening ? 'expense' : 'ghost'}`} aria-label={voice.listening ? 'Terminar' : 'Dictar'} onClick={() => voice.toggle(text)}>{voice.listening ? <Square size={16} aria-hidden /> : <Mic size={16} aria-hidden />}</button>}
        {voice.listening
          ? <button key="cancelar" type="button" className="btn ghost small" onClick={voice.cancel}>Cancelar</button>
          : <button key="anotar" type="button" className="btn primary small" disabled={!text.trim()} onClick={anota}>Anotar</button>}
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
          <button type="button" className="btn primary small" disabled={!contactId} onClick={() => void repeatQuote(item.id, contactId, dayKey(Date.now(), business.timezone)).then((q) => navigate(`/cotizaciones/${q.id}`, { state: { nueva: true } }), (e) => setMsg(explicar(e, 'crear la cotización')))}>Crear cotización igual</button>
        </div>
      ) : <button type="button" className="btn ghost small" onClick={() => setRepeat(true)}>Repetir esta obra para otro cliente</button>)}
      <button type="button" className="btn ghost small" onClick={() => {
        const until = warrantyUntil(item.job)
        const months = item.job.warrantyMonths ?? 12
        void openPrint(`Póliza de garantía · ${item.title}`, `<div style="border:2px solid #222;border-radius:4mm;padding:8mm;max-width:170mm;font-size:13px;line-height:1.5">
<div style="display:flex;gap:5mm;align-items:center">${business.logo ? `<img src="${business.logo}" style="width:22mm;height:22mm;object-fit:contain">` : ''}<div><b style="font-size:18px">${escHtml(business.name)}</b><br>${escHtml([business.phone, business.address].filter(Boolean).join(' · '))}</div></div>
<h2 style="margin:6mm 0 3mm">Póliza de garantía</h2>
<p><b>Mueble:</b> ${escHtml(item.title)} (${escHtml(item.folio)})<br>${item.job.deliveredAt ? `<b>Entregado:</b> ${escHtml(formatDay(item.job.deliveredAt))}<br>` : ''}<b>Garantía:</b> ${months} meses${until ? `, hasta el ${escHtml(formatDay(until))}` : ' a partir de la entrega'}.</p>
<p><b>Cubre:</b> defectos de fabricación y de instalación; ajuste de puertas, cajones y herrajes; cantos que se despeguen.</p>
<p><b>No cubre:</b> daños por agua, humedad o golpes; mal uso o sobrecarga; cambios hechos por terceros; desgaste normal del acabado.</p>
<p><b>Cuidados:</b> limpiar con trapo húmedo y jabón neutro (sin cloro ni fibras), secar el agua de inmediato y no colgarse de puertas ni cajones.</p>
<p>Para hacerla válida, escríbenos con una foto del detalle.</p>
<p style="margin-top:14mm">_______________________________<br>${escHtml(business.name)}</p></div>`)
      }}>Imprimir póliza de garantía</button>
      {msg && <p className="success" role="status">{msg}</p>}
    </div>
  )
}
