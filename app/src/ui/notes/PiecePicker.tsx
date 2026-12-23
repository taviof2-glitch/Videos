import { VISIT_TEMPLATES } from '../../data/visitSheet'
import TypeGlyph from '../TypeGlyph'

/** «¿Qué vas a medir?»: un toque y ya se está escribiendo. `short`: solo los nombres, para que quepan todos encima del teclado. */
export default function PiecePicker({ onPick, label, short }: { onPick: (kind: string) => void; label: string; short?: boolean }) {
  if (short) return <div className="chips wrap nota-que-corto" role="group" aria-label={label}>{VISIT_TEMPLATES.map((t) => <button key={t.key} type="button" className="chip" onClick={() => onPick(t.key)}>{t.key === 'general' ? 'Otro' : t.corto}</button>)}</div>
  return (
    <div className="nota-que" role="group" aria-label={label}>
      {VISIT_TEMPLATES.map((t) => <button key={t.key} type="button" className="nota-tipo" onClick={() => onPick(t.key)}><TypeGlyph kind={t.glyph} /><span>{t.name}</span></button>)}
    </div>
  )
}
