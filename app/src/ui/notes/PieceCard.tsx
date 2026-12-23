import { useRef, useState } from 'react'
import { ChevronDown, Copy, Plus, Trash2, X } from 'lucide-react'
import { cmTexto } from '../../data/medida'
import { changeKind, leftovers, pieceName, pieceShort, pieceWarnings, type Note, type NotePiece } from '../../data/notes'
import { MM_POR_METRO, mmPerMeter, VISIT_TEMPLATES, visitTemplate, type VisitField } from '../../data/visitSheet'
import { CampoCm } from '../MedFields'
import TypeGlyph from '../TypeGlyph'
import { useTilt } from '../useTilt'
import { useTeclado } from './teclado'

type Props = { note: Note; piece: NotePiece; open: boolean; onOpen: () => void; onChange: (fn: (p: NotePiece) => NotePiece) => void; onDuplicate: () => void; onRemove: () => void }

const NO_MEASURE = 'No la entendí como medida. Se queda escrita así.'

/** Una pieza que se está midiendo. Cerrada es un renglón; abierta, sus medidas de siempre primero y lo demás escondido. */
export default function PieceCard({ note, piece: p, open, onOpen, onChange, onDuplicate, onRemove }: Props) {
  const t = visitTemplate(p.kind), title = pieceName(note, p)
  const box = useRef<HTMLDivElement>(null), last = useRef<HTMLInputElement | null>(null)
  const [focus, setFocus] = useState(''), [writing, setWriting] = useState(false)
  const keyboard = useTeclado(open && writing)
  if (!open) return (
    <button type="button" className="card nota-cerrada" onClick={onOpen} aria-expanded={false}>
      <TypeGlyph kind={t.glyph} /><span className="grow"><strong>{title}</strong><small className="muted">{pieceShort(p)}</small></span><ChevronDown aria-hidden />
    </button>
  )
  const warns = pieceWarnings(p)
  const shown = t.fields.filter((f) => !f.viejo), main = [...shown.filter((f) => !f.mas), ...leftovers(p)], more = shown.filter((f) => f.mas)
  const setMm = (k: string, mm: number) => onChange((x) => { const next = { ...x.mm }, texts = { ...x.texts }; delete texts[k]; if (mm > 0) next[k] = mm; else delete next[k]; return { ...x, mm: next, texts } })
  const setText = (k: string, v: string) => onChange((x) => { const next = { ...x.texts }; if (v) next[k] = v; else delete next[k]; return { ...x, texts: next } })
  const own = (id: string, ch: { name?: string; mm?: number; raw?: string }) => onChange((x) => ({ ...x, own: x.own.map((o) => (o.id === id ? { ...o, ...ch } : o)) }))
  /** Pasa al campo que sigue; en el último, baja el teclado. Tocar el botón no le quita el cursor al campo. */
  const next = () => {
    const all = [...(box.current?.querySelectorAll<HTMLInputElement>('input:not([type=checkbox])') ?? [])]
    const from = document.activeElement instanceof HTMLInputElement && all.includes(document.activeElement) ? document.activeElement : last.current
    const to = all[from ? all.indexOf(from) + 1 : 0]
    if (to) to.focus(); else from?.blur()
  }
  const field = (f: VisitField) => {
    const w = warns.find((x) => x.k === f.k && focus !== f.k)
    if (f.opciones) {
      const v = p.texts[f.k] ?? ''
      return (
        <div key={f.k} className="wide nota-abre" role="group" aria-label={f.label}><span>{f.label}</span>
          <div className="chips wrap">{[...f.opciones, ...(v && !f.opciones.includes(v) ? [v] : [])].map((o) => <button key={o} type="button" className={`chip${v === o ? ' on' : ''}`} aria-pressed={v === o} onClick={() => setText(f.k, v === o ? '' : o)}>{o}</button>)}</div>
        </div>
      )
    }
    if (f.unit === 'cm') return (
      <div key={f.k} className={w?.fix.length ? 'nota-duda' : undefined} onFocus={() => setFocus(f.k)} onBlur={() => setFocus('')}>
        <CampoCm label={f.label} mm={p.mm[f.k] ?? 0} rango={f.rango} normal={f.normal} aviso={w?.text ?? (p.texts[f.k] && focus !== f.k ? NO_MEASURE : undefined)} crudo={p.texts[f.k]} onChange={(mm) => setMm(f.k, mm)} onTexto={(t) => { if (t) setText(f.k, t) }} />
        {w?.fix.map((mm) => <button key={mm} type="button" className="chip" onClick={() => setMm(f.k, mm)}>Sí, {cmTexto(mm)} cm</button>)}
      </div>
    )
    if (f.unit === MM_POR_METRO) return <Sensor key={f.k} f={f} value={p.texts[f.k] ?? ''} onChange={(v) => setText(f.k, v)} />
    return <label key={f.k} className="wide">{f.label}<input value={p.texts[f.k] ?? ''} inputMode={f.unit ? 'decimal' : 'text'} autoComplete="off" onChange={(e) => setText(f.k, e.target.value)} /></label>
  }
  const missing = t.checks.filter((c) => !p.checks.includes(c)).length
  return (
    <section className="card form nota-pieza" aria-label={title}>
      <div className="nota-cab">
        <TypeGlyph kind={t.glyph} />
        <h2 className="grow">{title}</h2>
        <button type="button" className="icon-btn" aria-label={`Duplicar ${title}`} onClick={onDuplicate}><Copy aria-hidden /></button>
        <button type="button" className="icon-btn" aria-label={`Quitar ${title}`} onClick={onRemove}><Trash2 aria-hidden /></button>
      </div>
      <div ref={box} onFocus={(e) => { if (e.target instanceof HTMLInputElement) { last.current = e.target; setWriting(true) } }} onBlur={() => setWriting(false)}
        onKeyDown={(e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); next() } }}>
        <div className="nota-campos">
          {main.map(field)}
          {p.own.map((o) => (
            <div key={o.id} className="wide nota-propia">
              <label>Qué mediste<input value={o.name} autoComplete="off" placeholder="Ej. nicho" onChange={(e) => own(o.id, { name: e.target.value })} data-own={o.id} /></label>
              <CampoCm label="Medida" mm={o.mm} rango={[50, 20000]} crudo={o.raw} aviso={o.raw ? NO_MEASURE : undefined} onChange={(mm) => own(o.id, { mm })} onTexto={(t) => own(o.id, { raw: t || undefined })} />
              <button type="button" className="icon-btn" aria-label={`Quitar ${o.name || 'esta medida'}`} onClick={() => onChange((x) => ({ ...x, own: x.own.filter((y) => y.id !== o.id) }))}><X aria-hidden /></button>
            </div>
          ))}
        </div>
        {warns.filter((w) => !w.k || w.k === 'muro' && !w.fix.length).map((w) => <p key={w.text} className="note-box warn" role="note">{w.text}</p>)}
        {keyboard > 0 && <button type="button" className="btn small nota-flota" style={{ bottom: keyboard + 8 }} onMouseDown={(e) => e.preventDefault()} onClick={next}>Siguiente</button>}
        <div className="nota-sigue">
          <button type="button" className="btn" onMouseDown={(e) => e.preventDefault()} onClick={next}>Siguiente medida</button>
          <button type="button" className="btn ghost" onClick={() => { const id = crypto.randomUUID(); onChange((x) => ({ ...x, own: [...x.own, { id, name: '', mm: 0 }] })); requestAnimationFrame(() => box.current?.querySelector<HTMLInputElement>(`[data-own="${id}"]`)?.focus()) }}><Plus aria-hidden /> Otra medida</button>
        </div>
      </div>
      <details className="nota-mas">
        <summary>Más datos y qué revisar <small className="muted">{missing === 0 ? 'todo revisado' : `faltan ${missing}`}</small></summary>
        <div className="form">
          <div className="two">
            <label>Qué es<select value={t.key} onChange={(e) => { const k = e.target.value; onChange((x) => changeKind(x, k)) }}>{VISIT_TEMPLATES.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}</select></label>
            <label>De dónde es<input value={p.name ?? ''} autoComplete="off" placeholder="Ej. recámara" onChange={(e) => onChange((x) => ({ ...x, name: e.target.value || undefined }))} /></label>
          </div>
          <div className="nota-campos">{more.map(field)}</div>
          <div>{t.checks.map((c) => <label key={c} className="check"><input type="checkbox" checked={p.checks.includes(c)} onChange={() => onChange((x) => ({ ...x, checks: x.checks.includes(c) ? x.checks.filter((y) => y !== c) : [...x.checks, c] }))} /><span>{c}</span></label>)}</div>
        </div>
      </details>
    </section>
  )
}

/** Desplome y desnivel: se escribe o se toma con el sensor del teléfono. */
function Sensor({ f, value, onChange }: { f: VisitField; value: string; onChange: (v: string) => void }) {
  const tilt = useTilt(), wall = f.k === 'desplome'
  const now = mmPerMeter(tilt.a.flat ? tilt.a.slope : wall ? 90 - tilt.a.edge : tilt.a.edge)
  return (
    <div className="wide nota-sensor">
      <label>{f.label} (mm por metro)<input value={value} inputMode="decimal" autoComplete="off" onChange={(e) => onChange(e.target.value)} /></label>
      {tilt.on ? <button type="button" className="btn small" onClick={() => onChange(String(now))}>Tomar ({now})</button> : <button type="button" className="btn ghost small" onClick={() => void tilt.start()}>Medir con el teléfono</button>}
      {tilt.on && <small className="muted">{wall ? 'Apoya el lado largo del teléfono parado contra el muro y toca «Tomar».' : 'Acuesta el teléfono en el piso y toca «Tomar».'}</small>}
      {tilt.err && <p className="error" role="alert">{tilt.err}</p>}
    </div>
  )
}
