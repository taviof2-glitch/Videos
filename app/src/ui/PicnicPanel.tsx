import { formatMoney } from '../data/money'
import { picnic, type PicnicSpec } from '../data/picnic'
import LiveNum from './LiveNum'
import { Medida } from './MedFields'


/** Campos de la mesa de picnic dentro del Cotizador: personas, tablas, piezas con pies tablares y precios de la madera. */
export default function PicnicFields({ spec: s, onChange, currency, showCosts }: { spec: PicnicSpec; onChange: (s: PicnicSpec) => void; currency: string; showCosts: boolean }) {
  const r = picnic(s)
  const money = (c: number) => formatMoney(c, currency)
  const field = (k: keyof PicnicSpec, label: string) => <label>{label}<LiveNum value={Number(s[k] ?? 0)} onChange={(n) => onChange({ ...s, [k]: n })} /></label>
  return (
    <fieldset className="grupo">
      <legend>Mesa de picnic <small className="muted">(madera maciza, patas en «A»)</small></legend>
      <div className="chips wrap" role="group" aria-label="Personas">{[4, 6, 8, 10].map((n) => <button key={n} type="button" className={`chip ${s.personas === n ? 'on' : ''}`} aria-pressed={s.personas === n} onClick={() => onChange({ ...s, personas: n })}>{n} personas</button>)}</div>
      <div className="chips wrap" role="group" aria-label="Tablas de la cubierta">{([8, 6, 4] as const).map((w) => <button key={w} type="button" className={`chip ${s.tablaCubierta === w ? 'on' : ''}`} aria-pressed={s.tablaCubierta === w} onClick={() => onChange({ ...s, tablaCubierta: w })}>{w === 4 ? 'Todo en 2×4' : `Cubierta de 2×${w}`}</button>)}</div>
      {r ? (<>
        <p className="note-box">{r.largoCm} × {r.anchoTotalCm} cm · mesa a {r.altoCm} cm · {r.pt} pies tablares{showCosts ? ` · madera ${money(r.maderaPesos * 100)}` : ''} · {r.horas} h por mesa</p>
        {r.plan && (
          <div className="note-box">
            <strong>Compra {r.plan.tablas} tablas de 2×4 de {(r.plan.largoTabla / 100).toFixed(2)} m</strong>{showCosts ? ` · ${money(r.plan.precioTabla * 100)} c/u = ${money(r.maderaPesos * 100)}` : ''}
            <ul className="moves">{r.plan.grupos.map((g, i) => <li key={i}><span>{g.veces} {g.veces === 1 ? 'tabla' : 'tablas'}: {g.cuts.map((c) => `${c}`).join(' + ')} cm</span><small className="muted">sobran {g.sobra} cm</small></li>)}</ul>
            {r.plan.uniones.map((u) => <small key={u} className="muted">{u}</small>)}
            <small className="muted">Ya cuenta 3 mm por cada corte de sierra.</small>
          </div>
        )}
        <details className="mini-fold"><summary>Piezas y madera</summary>
          <table className="cut-table"><thead><tr><th>Pieza</th><th>Cant.</th><th>Medida</th><th>Pies t.</th></tr></thead><tbody>
            {r.piezas.map((p) => <tr key={p.n}><td>{p.n}</td><td>{p.q}</td><td>{p.grueso}×{p.ancho}" × {p.largoCm} cm</td><td>{p.pt}</td></tr>)}
          </tbody></table>
          <ul className="notes-list">{r.notas.map((n) => <li key={n}>{n}</li>)}</ul>
        </details>
      </>) : <p className="note-box bad">Pon entre 2 y 16 personas.</p>}
      <details className="mini-fold"><summary>Precios de la madera y horas</summary>
        <div className="two">{field('personas', 'Personas')}{field('precioPt', 'Pie tablar ($)')}{s.tablaCubierta === 4 && <Medida label="Largo de la tabla 2×4" de={[180, 610]} siempre={220} v={s.largoTabla ?? 220} on={(largoTabla) => onChange({ ...s, largoTabla })} />}{s.tablaCubierta === 4 && field('precioTabla', 'Precio de cada 2×4 ($, 0 = por pie tablar)')}{field('desperdicio', 'Desperdicio (%)')}{field('horas6', 'Horas (mesa de 6)')}{field('tornilleria', 'Tornillería ($, mesa de 6)')}{field('barniz', 'Barniz o sellador ($, mesa de 6)')}</div>
        <small className="muted">Horas, tornillería y barniz se ajustan solos al largo. «Cantidad» abajo es cuántas mesas.</small>
      </details>
    </fieldset>
  )
}
