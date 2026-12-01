import { useEffect, useState } from 'react'
import { formatMoney } from '../data/money'
import { DEFAULT_PICNIC, picnic, picnicTitle, type PicnicResult, type PicnicSpec } from '../data/picnic'
import { priceFromCost, type QuoterConfig } from '../data/quoter'

const KEY = 'houselite-picnic'
const num = (s: string) => parseFloat(String(s).replace(',', '.')) || 0

/** Mesa de picnic de madera maciza: personas → medidas, piezas, pies tablares y precio. «Pasar al cotizador» la deja lista para guardar. */
export default function PicnicPanel({ cfg, currency, showCosts, onPass }: { cfg: QuoterConfig; currency: string; showCosts: boolean; onPass: (title: string, r: PicnicResult) => void }) {
  const [s, setS] = useState<PicnicSpec>(() => { try { return { ...DEFAULT_PICNIC, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return DEFAULT_PICNIC } })
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* sin espacio */ } }, [s])
  const r = picnic(s)
  const price = r ? priceFromCost(cfg, r.materialPesos, r.horas, 0, false) : undefined
  const money = (c: number) => formatMoney(c, currency)
  const field = (k: keyof PicnicSpec, label: string) => <label>{label}<input key={`${k}${s[k]}`} defaultValue={String(s[k])} onBlur={(e) => setS({ ...s, [k]: num(e.target.value) })} inputMode="decimal" /></label>

  return (
    <section className="card form">
      <h2>Mesa de picnic</h2>
      <p className="muted">Madera maciza, bancas pegadas y patas en «A», como la de la foto. Cambia las personas y sale todo.</p>
      <div className="chips wrap" role="group" aria-label="Personas">{[4, 6, 8, 10].map((n) => <button key={n} type="button" className={`chip ${s.personas === n ? 'on' : ''}`} onClick={() => setS({ ...s, personas: n })}>{n} personas</button>)}</div>
      <div className="chips wrap" role="group" aria-label="Tablas de la cubierta">{([8, 6] as const).map((w) => <button key={w} type="button" className={`chip ${s.tablaCubierta === w ? 'on' : ''}`} onClick={() => setS({ ...s, tablaCubierta: w })}>Cubierta de 2×{w}</button>)}</div>
      {r && price ? (<>
        <div className="note-box"><small>Precio sugerido (sin traslado)</small><div className="result-big">{money(price.priceCents)}</div><small>{r.largoCm} × {r.anchoTotalCm} cm · {r.pt} pies tablares · {r.horas} h</small></div>
        <table className="cut-table"><thead><tr><th>Pieza</th><th>Cant.</th><th>Medida</th><th>Pies t.</th></tr></thead><tbody>
          {r.piezas.map((p) => <tr key={p.n}><td>{p.n}</td><td>{p.q}</td><td>{p.grueso}×{p.ancho}" × {p.largoCm} cm</td><td>{p.pt}</td></tr>)}
        </tbody></table>
        {showCosts && <ul className="moves">
          <li><span>Madera ({r.pt} pt × {money(s.precioPt * 100)}, con {s.desperdicio} % de desperdicio)</span><strong>{money(r.maderaPesos * 100)}</strong></li>
          <li><span>Tornillería y barniz</span><strong>{money((r.materialPesos - r.maderaPesos) * 100)}</strong></li>
          <li><span>No bajes de</span><strong>{money(price.costCents)}</strong></li>
        </ul>}
        <ul className="notes">{r.notas.map((n) => <li key={n}>{n}</li>)}</ul>
        <button type="button" className="btn primary" onClick={() => onPass(picnicTitle(s, r), r)}>Pasar al cotizador</button>
      </>) : <p className="note-box bad">Pon entre 2 y 16 personas.</p>}
      <details className="mini-fold"><summary>Precios y horas</summary>
        <div className="two">{field('personas', 'Personas')}{field('precioPt', 'Pie tablar ($)')}{field('desperdicio', 'Desperdicio (%)')}{field('horas6', 'Horas (mesa de 6)')}{field('tornilleria', 'Tornillería ($, mesa de 6)')}{field('barniz', 'Barniz o sellador ($, mesa de 6)')}</div>
        <small className="muted">Las horas, la tornillería y el barniz se ajustan solos al largo de la mesa. El precio sale de tu sueldo, gastos del taller y ganancia de «Mis costos».</small>
      </details>
    </section>
  )
}
