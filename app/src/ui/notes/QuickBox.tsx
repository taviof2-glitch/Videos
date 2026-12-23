import { useMemo, useRef, type Ref } from 'react'
import { Mic, Square } from 'lucide-react'
import { cmTexto } from '../../data/medida'
import { readDoubts } from '../../data/notes'
import { leerNota, type PiezaLeida } from '../../data/noteReader'
import { visitTemplate } from '../../data/visitSheet'
import { canDictate, useDictation, useVerLoUltimo } from '../dictation'

const plural = (p: PiezaLeida, base: string) => `${visitTemplate(p.kind || base || 'general').corto}${p.numero ? ` ${p.numero}` : ''}${p.nombre ? ` · ${p.nombre}` : ''}${p.veces > 1 ? ` (${p.veces} iguales)` : ''}`

/** Escribir o dictar las medidas de corrido. Abajo se ve qué se entendió antes de anotarlo; la frase se queda en la nota. */
export default function QuickBox({ ref, value, base, onChange, onApply }: { ref?: Ref<HTMLTextAreaElement>; value: string; base: string; onChange: (t: string) => void; onApply: (t: string) => void }) {
  const box = useRef<HTMLTextAreaElement | null>(null)
  const read = useMemo(() => leerNota(value, base), [value, base])
  const voice = useDictation(onChange, (t) => {
    onChange(t)
    // Si se entendió sin dudas, se anota solo; si no, se queda a la vista para revisarlo.
    const r = leerNota(t, base)
    if (r.length && r.every((p) => !readDoubts(p, base).length && p.medidas.every((m) => !m.otra))) onApply(t)
  })
  useVerLoUltimo(box, value, voice.listening)
  const apply = () => { voice.clearError(); if (value.trim()) onApply(value) }
  return (
    <section className="nota-rapida">
      <div className="nota-caja">
        <textarea ref={(el) => { box.current = el; if (typeof ref === 'function') ref(el); else if (ref) ref.current = el }} rows={value.length > 38 ? 3 : 1} value={value} readOnly={voice.listening} enterKeyHint="done"
          aria-label="Escribe o dicta las medidas" placeholder={voice.listening ? 'Te escucho…' : 'puerta 80 por 2.10, muro 15'}
          onChange={(e) => { voice.clearError(); onChange(e.target.value) }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (voice.listening) voice.toggle(); else apply() } }} />
        {canDictate() && <button type="button" className={`icon-btn${voice.listening ? ' nota-oye' : ''}`} aria-label={voice.listening ? 'Terminar de dictar' : 'Dictar las medidas'} onClick={() => voice.toggle(value)}>{voice.listening ? <Square aria-hidden /> : <Mic aria-hidden />}</button>}
        {value.trim() && !voice.listening && <button type="button" className="btn small" onClick={apply}>Anotar</button>}
      </div>
      {voice.error && <p className="error" role="alert">{voice.error}</p>}
      {value.trim() && (
        <div className="nota-entendi" aria-live="polite">
          {read.length === 0 ? <small className="muted">Todavía no veo medidas. Si lo anotas, se queda como texto.</small> : read.map((p, i) => (
            <p key={i}><strong>{plural(p, base)}</strong> {[...p.medidas.map((m) => `${m.nombre.toLowerCase()} ${cmTexto(m.mm)} cm${m.otra ? ` (¿o ${cmTexto(m.otra)} cm?)` : ''}`), ...Object.values(p.textos)].join(', ') || 'sin medidas'}{readDoubts(p, base).map((a) => <small key={a} className="field-warn">{a}</small>)}</p>
          ))}
        </div>
      )}
    </section>
  )
}
