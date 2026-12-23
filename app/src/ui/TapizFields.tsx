import { formatMoney } from '../data/money'
import type { QuoterConfig } from '../data/quoter'
import TapizSketch from './TapizSketch'
import { CABECERA_SIZES, TAPIZ_KINDS, tapiz, tapizOf, type TapizKind, type TapizSpec } from '../data/tapiz'
import Tarjetas from './cotizador/Tarjetas'
import LiveNum from './LiveNum'
import { Medida } from './MedFields'


/** Campos de los muebles tapizados de madera sólida dentro del Cotizador: tipo, medidas estándar editables y precios. */
export default function TapizFields({ spec: s, onChange, cfg, currency, showCosts }: { spec: TapizSpec; onChange: (s: TapizSpec) => void; cfg: QuoterConfig; currency: string; showCosts: boolean }) {
  const r = tapiz(s, cfg)
  const money = (p: number) => formatMoney(Math.round(p * 100), currency)
  const cab = s.kind === 'cabecera'
  const field = (k: keyof TapizSpec, label: string) => <label>{label}<LiveNum value={Number(s[k] ?? 0)} onChange={(n) => onChange({ ...s, [k]: n })} /></label>
  const cm = (k: 'ancho' | 'fondo' | 'alto' | 'asiento', label: string, de: [number, number]) => <Medida label={label} de={de} siempre={TAPIZ_KINDS[s.kind][k]} v={s[k]} on={(n) => onChange({ ...s, [k]: n })} />
  const std = TAPIZ_KINDS[s.kind]
  const isStd = s.ancho === std.ancho && s.fondo === std.fondo && s.alto === std.alto && s.asiento === std.asiento
  return (
    <fieldset className="grupo">
      <legend>Mueble tapizado <small className="muted">(madera sólida)</small></legend>
      <Tarjetas label="Qué mueble" v={s.kind} on={(k) => onChange(tapizOf(k, s))} items={(Object.keys(TAPIZ_KINDS) as TapizKind[]).map((k) => [k, TAPIZ_KINDS[k].n, <TapizSketch spec={{ ...TAPIZ_KINDS[k], kind: k }} size={84} />])} />
      <div className="tapiz-big"><TapizSketch spec={s} size={170} labels /></div>
      {cab && <div className="chips scroll-x" role="group" aria-label="Tamaño de la cama">{CABECERA_SIZES.map(([n, a]) => <button key={n} type="button" className={`chip ${s.ancho === a ? 'on' : ''}`} aria-pressed={s.ancho === a} onClick={() => onChange({ ...s, ancho: a })}>{n} ({a} cm)</button>)}</div>}
      <div className="two">
        {cm('ancho', 'Ancho', [30, 300])}
        {!cab && cm('fondo', 'Fondo', [25, 120])}
        {cm('alto', cab ? 'Alto desde el piso' : 'Alto total', [30, 200])}
        {!cab && s.kind !== 'banca' && cm('asiento', 'Alto del asiento', [20, 110])}
      </div>
      {!isStd && <button type="button" className="link" onClick={() => onChange(tapizOf(s.kind, s))}>Volver a la estándar ({std.ancho}{cab ? '' : ` × ${std.fondo}`} × {std.alto} cm)</button>}
      <label className="check"><input type="checkbox" checked={s.capitonado} onChange={(e) => onChange({ ...s, capitonado: e.target.checked })} /><span>Capitonado (con botones)</span></label>
      {'error' in r ? <p className="note-box bad">{r.error}</p> : (<>
        <p className="note-box">{r.pt} pies tablares · {r.telaM} m de tela · {r.botones ? `${r.botones} botones · ` : ''}{r.horas} h por pieza{showCosts ? ` · material ${money(r.materialPesos)}` : ''}</p>
        <details className="mini-fold"><summary>Piezas de madera y notas ({r.piezas.reduce((t, p) => t + p.q, 0)})</summary>
          <table className="cut-table"><thead><tr><th>Pieza</th><th>Cant.</th><th>Medida</th><th>Pies t.</th></tr></thead><tbody>
            {r.piezas.map((p) => <tr key={p.n}><td>{p.n}</td><td>{p.q}</td><td>{p.grueso}×{p.ancho}" × {Math.round(p.largoCm)} cm</td><td>{p.pt}</td></tr>)}
          </tbody></table>
          <ul className="notes-list">{r.notas.map((n) => <li key={n}>{n}</li>)}</ul>
        </details>
      </>)}
      <details className="mini-fold"><summary>Precios de madera, tela y espuma</summary>
        <div className="two">{field('precioPt', 'Pie tablar ($)')}{field('telaM', 'Tela, metro de 1.40 m ($)')}{field('espuma', 'Hule espuma, $ por m² por cm')}{field('triplayHoja', 'Hoja de triplay 12 mm ($)')}{field('boton', 'Botón forrado, c/u ($)')}{field('insumos', 'Grapas, pegamento, guata y tornillos ($)')}{field('desperdicio', 'Desperdicio de madera (%)')}{field('hPieza', 'Horas por pieza de madera')}{field('hTapizM2', 'Horas de tapicería por m²')}{field('hBoton', 'Horas por botón')}</div>
        <small className="muted">Estos precios se guardan en tu negocio y valen en todos tus teléfonos. El barniz y su tiempo salen de «Mis costos». «Cantidad» abajo es cuántas piezas iguales.</small>
      </details>
    </fieldset>
  )
}
