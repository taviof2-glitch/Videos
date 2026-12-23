import { APOYO_LABEL, CUBIERTA_LABEL, conTablero, cubPrice, TABLERO_LABEL, templateOf, type Apoyo, type BaseState, type CubiertaTipo, type Tablero } from '../../data/bases'
import StylePicker from '../StylePicker'
import type { Cot } from './useCotizador'

/** Cómo se arma el mueble con despiece: tablero, fondo, jaladeras, apoyo y cubierta. Cada cambio mueve el precio, las piezas y las hojas. */
export default function MuebleOpciones({ c }: { c: Cot }) {
  const { cfg, money } = c, st = c.form.base
  if (!st) return null
  const t = templateOf(st.key), o = st.opts
  const opt = (p: Partial<BaseState['opts']>) => c.ponerMueble({ ...st, opts: { ...o, ...p } })
  const lleva = [`${TABLERO_LABEL[o.tablero ?? 'melamina'].split(' ')[0]} de ${o.esp} mm`, o.veta && 'con veta', o.fondo === 'ninguno' && 'sin fondo', o.gola ? 'gola' : o.pushOpen ? 'push-open' : '', o.frente === 'shaker' && 'shaker', o.suave && 'cierre suave', t.cubierta && (o.cubierta ? 'con cubierta' : 'sin cubierta')].filter(Boolean).join(', ')
  return (
    <details className="mini-fold cot-opciones">
      <summary>Opciones del mueble <small className="muted">{lleva}</small></summary>
      <div className="two">
        <label className="wide">
          Material del tablero
          <select value={o.tablero ?? 'melamina'} onChange={(e) => opt(conTablero(o, e.target.value as Tablero))}>
            {(Object.keys(TABLERO_LABEL) as Tablero[]).map((k) => <option key={k} value={k}>{TABLERO_LABEL[k]}</option>)}
          </select>
        </label>
        <label>
          Espesor del tablero
          <select value={o.esp} onChange={(e) => opt({ esp: Number(e.target.value) })}>
            {[...new Set([9, 12, 15, 18, 19, 25, cfg.esp, o.esp])].sort((a, b) => a - b).map((x) => <option key={x} value={x}>{x} mm</option>)}
          </select>
        </label>
        <label className="wide">
          Fondo
          <select value={o.fondo} onChange={(e) => opt({ fondo: e.target.value as BaseState['opts']['fondo'] })}>
            <option value="embutido">Embutido en ranura</option>
            <option value="sobrepuesto">Sobrepuesto por detrás</option>
            <option value="ninguno">Sin fondo</option>
          </select>
        </label>
        {t.estilo && (
          <label className="wide">
            Estructura
            <select value={o.estilo} onChange={(e) => opt({ estilo: e.target.value as BaseState['opts']['estilo'] })}>
              <option value="A">A · laterales completos</option>
              <option value="B">B · techo encima</option>
            </select>
          </label>
        )}
        <label className="wide">
          Apoyo en el piso
          <select value={o.apoyo ?? 'normal'} onChange={(e) => opt({ apoyo: e.target.value as Apoyo })}>
            {(Object.keys(APOYO_LABEL) as Apoyo[]).map((k) => <option key={k} value={k}>{APOYO_LABEL[k]}</option>)}
          </select>
        </label>
      </div>
      <label className="check"><input type="checkbox" checked={o.veta} onChange={(e) => opt({ veta: e.target.checked })} /><span>Color con veta (no girar piezas)</span></label>
      <label className="check"><input type="checkbox" checked={o.suave} onChange={(e) => opt({ suave: e.target.checked })} /><span>Herrajes de cierre suave</span></label>
      <StylePicker state={st} onChange={c.ponerMueble} />
      {t.cubierta && <label className="check"><input type="checkbox" checked={o.cubierta} onChange={(e) => opt({ cubierta: e.target.checked })} /><span>Incluir cubierta ({money(Math.round(cubPrice(cfg, o.cubiertaTipo) * 100))} por metro)</span></label>}
      {t.cubierta && o.cubierta && (
        <label>
          Tipo de cubierta
          <select value={o.cubiertaTipo ?? 'post'} onChange={(e) => opt({ cubiertaTipo: e.target.value as CubiertaTipo })}>
            {(Object.keys(CUBIERTA_LABEL) as CubiertaTipo[]).map((k) => <option key={k} value={k}>{CUBIERTA_LABEL[k]}</option>)}
          </select>
        </label>
      )}
      {t.tips.length > 0 && <small className="muted">{t.tips.join(' ')}</small>}
    </details>
  )
}
