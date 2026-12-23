import ToCutsButton from './ToCuts'
import { conTabla, edgeText } from '../data/bases'
import Sketch from './Sketch'
import { DEFAULT_NIDO, hasIndividual, nido, nidoSketch, nidoSummary, NIDO_SIZES, type NidoSpec } from '../data/nido'
import type { QuoterConfig } from '../data/quoter'
import LiveNum from './LiveNum'
import { Medida } from './MedFields'


/** Campos de la base de cama dentro del Cotizador: la base sencilla y, en secciones aparte, los cajones y la cama extra que se saca. */
export default function NidoFields({ spec: s, onChange, cfg }: { spec: NidoSpec; onChange: (s: NidoSpec) => void; cfg: QuoterConfig }) {
  const r = nido(s, cfg)
  const ind = hasIndividual(s)
  // Con la cama extra los cajones van del otro lado y lleva al menos 2; sola puede ir sin cajones.
  const drawerOpts = ind ? [2, 3, 4] : [0, 2, 3, 4]
  const field = (k: keyof NidoSpec, label: string) => <label>{label}<LiveNum value={Number(s[k] ?? 0)} onChange={(n) => onChange({ ...s, [k]: n })} /></label>
  const cm = (k: 'colchonA' | 'colchonL' | 'indA' | 'indL' | 'alto' | 'altoCabecera', label: string, de: [number, number]) => <Medida label={label} de={de} siempre={DEFAULT_NIDO[k]} v={s[k]} on={(n) => onChange({ ...s, [k]: n })} />
  return (
    <fieldset className="grupo">
      <legend>Base de cama <small className="muted">(medida del colchón)</small></legend>
      <div className="chips scroll-x" role="group" aria-label="Tamaño de la cama">{NIDO_SIZES.map(([n, a, l]) => <button key={n} type="button" className={`chip ${s.colchonA === a && s.colchonL === l ? 'on' : ''}`} aria-pressed={s.colchonA === a && s.colchonL === l} onClick={() => onChange({ ...s, colchonA: a, colchonL: l })}>{n} ({a}×{l})</button>)}</div>
      <div className="three cm-tres">{cm('colchonA', 'Ancho', [80, 210])}{cm('colchonL', 'Largo', [120, 220])}{cm('alto', 'Alto', [15, 70])}</div>
      <label className="check"><input type="checkbox" checked={s.cabecera} onChange={(e) => onChange({ ...s, cabecera: e.target.checked })} /><span>Con cabecera</span></label>
      {s.cabecera && cm('altoCabecera', 'Alto de la cabecera', [50, 200])}
      <div className="chips scroll-x" role="group" aria-label="Cajones">{drawerOpts.map((n) => <button key={n} type="button" className={`chip ${s.cajones === n ? 'on' : ''}`} aria-pressed={s.cajones === n} onClick={() => onChange({ ...s, cajones: n })}>{n ? `${n} cajones` : 'Sin cajones'}</button>)}</div>
      {!ind && s.cajones > 0 && <div className="chips wrap" role="group" aria-label="Lados con cajones">{([1, 2] as const).map((l) => <button key={l} type="button" className={`chip ${(s.cajonesLados ?? 1) === l ? 'on' : ''}`} aria-pressed={(s.cajonesLados ?? 1) === l} onClick={() => onChange({ ...s, cajonesLados: l })}>{l === 1 ? 'Por un lado' : `Por los dos lados (${s.cajones * 2} en total)`}</button>)}</div>}
      <label className="check"><input type="checkbox" checked={ind} onChange={(e) => onChange(e.target.checked ? { ...s, individual: true, cajones: Math.max(2, s.cajones), alto: Math.max(40, s.alto) } : { ...s, individual: false })} /><span>Cama extra individual con ruedas, que sale por un lado</span></label>
      {ind && <div className="two">{cm('indA', 'Extra: ancho', [70, 140])}{cm('indL', 'Extra: largo', [120, 200])}</div>}
      {'error' in r ? <p className="note-box bad">{r.error}</p> : (<>
        <p className="note-box">{Math.round(r.baseL / 10)} × {Math.round(r.baseA / 10)} cm · {r.hojas} hojas · {r.horas} h</p>
        <div className="nido-dibujo"><Sketch drawing={{ title: `Base de cama · ${nidoSummary(s)}`, sketch: nidoSketch(s) }} share={false} /></div>
        <details className="mini-fold"><summary>Despiece, notas y boceto ({r.piezas.reduce((t, p) => t + p.q, 0)} piezas)</summary>
          <ul className="notes-list">{r.notas.map((n) => <li key={n}>{n}</li>)}</ul>
          <table className="cut-table"><thead><tr><th>Pieza</th><th>Cant.</th><th>Medida (mm)</th><th>Cantos</th></tr></thead><tbody>
            {r.piezas.map((p) => <tr key={p.n}><td>{p.n}{r.solidas.includes(p) ? ' (madera sólida)' : ''}</td><td>{p.q}</td><td>{p.l} × {p.a}</td><td>{edgeText(p.e)}</td></tr>)}
          </tbody></table>
          <Sketch drawing={{ title: `Base de cama · ${nidoSummary(s)}`, sketch: nidoSketch(s) }} />
          {/* Las hojas de la base se cuentan girando las piezas: así llegan también a la lista. */}
          <ToCutsButton veta={false} pieces={conTabla(r.piezas.filter((p) => !r.solidas.includes(p)), s.material === 'madera' ? 'triplay' : s.material ?? 'melamina', cfg.esp || 15)} title={`Base de cama · ${nidoSummary(s)}`} className="btn ghost small" />
        </details>
      </>)}
      {(s.material === 'madera' || s.material === 'triplay') && field('precioPt', 'Pie tablar del triplay y la madera ($)')}
    </fieldset>
  )
}
