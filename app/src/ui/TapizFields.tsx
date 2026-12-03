import { formatMoney } from '../data/money'
import type { QuoterConfig } from '../data/quoter'
import TapizSketch from './TapizSketch'
import { CABECERA_SIZES, TAPIZ_KINDS, tapiz, tapizOf, type TapizKind, type TapizSpec } from '../data/tapiz'

const num = (s: string) => parseFloat(String(s).replace(',', '.')) || 0

/** Campos de los muebles tapizados de madera sólida dentro del Cotizador: tipo, medidas estándar editables y precios. */
export default function TapizFields({ spec: s, onChange, cfg, currency, showCosts }: { spec: TapizSpec; onChange: (s: TapizSpec) => void; cfg: QuoterConfig; currency: string; showCosts: boolean }) {
  const r = tapiz(s, cfg)
  const money = (p: number) => formatMoney(Math.round(p * 100), currency)
  const cab = s.kind === 'cabecera'
  const field = (k: keyof TapizSpec, label: string) => <label>{label}<input key={`${k}${String(s[k])}`} defaultValue={String(s[k])} onBlur={(e) => onChange({ ...s, [k]: num(e.target.value) })} inputMode="decimal" /></label>
  const std = TAPIZ_KINDS[s.kind]
  const isStd = s.ancho === std.ancho && s.fondo === std.fondo && s.alto === std.alto && s.asiento === std.asiento
  return (
    <fieldset className="desk-box">
      <legend>Mueble tapizado <small className="muted">(madera sólida)</small></legend>
      <div className="tapiz-grid" role="group" aria-label="Qué mueble">{(Object.keys(TAPIZ_KINDS) as TapizKind[]).map((k) => <button key={k} type="button" className={`tapiz-card ${s.kind === k ? 'on' : ''}`} aria-pressed={s.kind === k} onClick={() => onChange(tapizOf(k, s))}><TapizSketch spec={{ ...TAPIZ_KINDS[k], kind: k }} size={84} /><span>{TAPIZ_KINDS[k].n}</span></button>)}</div>
      <div className="tapiz-big"><TapizSketch spec={s} size={240} labels /></div>
      {cab && <div className="chips wrap" role="group" aria-label="Tamaño de la cama">{CABECERA_SIZES.map(([n, a]) => <button key={n} type="button" className={`chip ${s.ancho === a ? 'on' : ''}`} aria-pressed={s.ancho === a} onClick={() => onChange({ ...s, ancho: a })}>{n} ({a} cm)</button>)}</div>}
      <div className="two">
        {field('ancho', cab ? 'Ancho (cm)' : 'Ancho (cm)')}
        {!cab && field('fondo', 'Fondo (cm)')}
        {field('alto', cab ? 'Alto desde el piso (cm)' : 'Alto total (cm)')}
        {!cab && s.kind !== 'banca' && field('asiento', 'Alto del asiento (cm)')}
      </div>
      {!isStd && <button type="button" className="btn ghost small" onClick={() => onChange(tapizOf(s.kind, s))}>Volver a la medida estándar ({std.ancho}{cab ? '' : ` × ${std.fondo}`} × {std.alto} cm)</button>}
      <label className="check"><input type="checkbox" checked={s.capitonado} onChange={(e) => onChange({ ...s, capitonado: e.target.checked })} /><span>Capitonado (con botones)</span></label>
      {'error' in r ? <p className="note-box bad">{r.error}</p> : (<>
        <p className="note-box">{r.pt} pies tablares · {r.telaM} m de tela · {r.botones ? `${r.botones} botones · ` : ''}{r.horas} h por pieza{showCosts ? ` · material ${money(r.materialPesos)}` : ''}</p>
        <ul className="notes">{r.notas.map((n) => <li key={n}>{n}</li>)}</ul>
        <details className="mini-fold"><summary>Piezas de madera ({r.piezas.reduce((t, p) => t + p.q, 0)})</summary>
          <table className="cut-table"><thead><tr><th>Pieza</th><th>Cant.</th><th>Medida</th><th>Pies t.</th></tr></thead><tbody>
            {r.piezas.map((p) => <tr key={p.n}><td>{p.n}</td><td>{p.q}</td><td>{p.grueso}×{p.ancho}" × {Math.round(p.largoCm)} cm</td><td>{p.pt}</td></tr>)}
          </tbody></table>
        </details>
      </>)}
      <details className="mini-fold"><summary>Precios de madera, tela y espuma</summary>
        <div className="two">{field('precioPt', 'Pie tablar ($)')}{field('telaM', 'Tela, metro de 1.40 m ($)')}{field('espuma', 'Hule espuma, $ por m² por cm')}{field('triplayHoja', 'Hoja de triplay 12 mm ($)')}{field('boton', 'Botón forrado, c/u ($)')}{field('insumos', 'Grapas, pegamento, guata y tornillos ($)')}{field('desperdicio', 'Desperdicio de madera (%)')}{field('hPieza', 'Horas por pieza de madera')}{field('hTapizM2', 'Horas de tapicería por m²')}{field('hBoton', 'Horas por botón')}</div>
        <small className="muted">Estos precios se quedan guardados en este teléfono. El barniz y su tiempo salen de «Mis costos». «Cantidad» abajo es cuántas piezas iguales.</small>
      </details>
    </fieldset>
  )
}
