import { golaFits, type BaseState } from '../data/bases'
import { restyle } from '../data/library'

type Opt<T> = [T, string]
function Row<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: Opt<T>[]; onPick: (v: T) => void }) {
  return (
    <div className="chips wrap" role="group" aria-label={label}>
      <small className="muted">{label}</small>
      {options.map(([v, n]) => <button key={v} type="button" className={`chip ${value === v ? 'on' : ''}`} aria-pressed={value === v} onClick={() => onPick(v)}>{n}</button>)}
    </div>
  )
}

/** El diseño con la jaladera de siempre en lugar de gola. */
const sinGola = (s: BaseState): BaseState => { const { jala: _j, ...design } = s.design!; return { ...s, design } }

/** Estilo del mueble: cómo abre (jaladera, gola o push), frente liso o shaker y tipo de corredera. Lo mismo en Biblioteca, Bases y los diseñadores 3D. */
export default function StylePicker({ state, onChange, drawers = true, onGola }: { state: BaseState; onChange: (s: BaseState) => void; /** El mueble lleva cajones (si no, no se pregunta la corredera). */ drawers?: boolean; /** Pone gola en un mueble que no es de cocina (ahí va como la jaladera de su diseño). Sin esto no se ofrece. */ onGola?: () => void }) {
  const o = state.opts
  const sin = !!state.design?.sinJaladeras, propia = state.design?.jala?.k === 'gola' && !o.pushOpen, abre = propia || (o.gola && golaFits(state.key)) ? 'gola' : o.pushOpen ? 'push' : sin && !o.jaladera ? 'sin' : 'jaladera'
  return (
    <>
      <Row label="Cómo abre" value={abre} options={golaFits(state.key) ? [['jaladera', 'Jaladera'], ['gola', 'Gola'], ['push', 'Push-open']] : [...(sin ? [['sin', 'Sin jaladera'] as Opt<'sin'>] : []), ['jaladera', 'Jaladera'], ...(onGola ? [['gola', 'Gola'] as Opt<'gola'>] : []), ['push', 'Push-open']]} onPick={(v) => v === 'gola' && onGola && !golaFits(state.key) ? onGola() : onChange(restyle(propia ? sinGola(state) : state, { gola: v === 'gola', pushOpen: v === 'push', ...(sin && { jaladera: v === 'jaladera' ? o.jaladera ?? 'barra' : undefined }) }))} />
      <Row label="Frente" value={o.frente === 'shaker' ? 'shaker' : 'liso'} options={[['liso', 'Liso'], ['shaker', 'Shaker']]} onPick={(v) => onChange(restyle(state, { frente: v }))} />
      {drawers && <Row label="Corredera" value={o.corredera === 'oculta' ? 'oculta' : 'tele'} options={[['tele', 'Telescópica'], ['oculta', 'Oculta']]} onPick={(v) => onChange(restyle(state, { corredera: v }))} />}
    </>
  )
}
