import { formatMoney } from '../data/money'
import type { QuoterConfig } from '../data/quoter'
import { seatOf, slats, TARIMA_KINDS, TARIMA_SHORT, tarima, tarimaOf, type TarimaKind, type TarimaSpec } from '../data/tarima'
import Tarjetas from './cotizador/Tarjetas'
import LiveNum from './LiveNum'
import { Medida } from './MedFields'

const WOOD = '#dcc59a', DARK = '#b98f5e', LINE = '#8b7654'

/** Dibujo de frente del mueble de tarima, con sus tablas (solo para darse una idea). */
export function TarimaSketch({ spec: s, size = 220 }: { spec: Pick<TarimaSpec, 'kind' | 'ancho' | 'fondo' | 'alto'>; size?: number }) {
  const A = Math.max(30, s.ancho), H = Math.max(20, s.alto), k = s.kind, S = seatOf(s)
  const pad = 6, sc = (size - 2 * pad) / Math.max(A, H)
  const w = A * sc + 2 * pad, h = H * sc + 2 * pad
  const R = (x: number, y0: number, bw: number, bh: number, fill = WOOD, key?: string) => <rect key={key ?? `${x}-${y0}-${bw}-${bh}`} x={pad + x * sc} y={pad + (H - y0 - bh) * sc} width={Math.max(1, bw * sc)} height={Math.max(1, bh * sc)} rx={1} fill={fill} stroke={LINE} strokeWidth={0.7} />
  const out: React.ReactNode[] = []
  const rows = (y0: number, y1: number, x0 = 0, x1 = A) => { const n = slats(y1 - y0), each = (y1 - y0) / n; for (let i = 0; i < n; i++) out.push(R(x0, y0 + i * each + 0.5, x1 - x0, each - 1, WOOD, `r${y0}-${i}`)) }
  if (k === 'banca' || k === 'banca_resp' || k === 'sillon') {
    const resp = k !== 'banca', leg = 6
    out.push(R(0, 0, leg, resp ? H : S - 2, DARK, 'l1'), R(A - leg, 0, leg, resp ? H : S - 2, DARK, 'l2'))
    out.push(R(leg, 12, A - 2 * leg, 6, WOOD, 'ch'), R(0, S - 8, A, 6, DARK, 'lar'), R(-1, S - 2, A + 2, 2.5, WOOD, 'seat'))
    if (resp) { const n = Math.max(2, slats(H - S - 12) - 1), gap = (H - S - 12) / (n + 0.5); for (let i = 0; i < n; i++) out.push(R(leg, S + 6 + i * gap, A - 2 * leg, 7, WOOD, `b${i}`)); out.push(R(-2, H - 7, A + 4, 7, WOOD, 'cop')) }
    if (k === 'sillon') out.push(R(-3, S + 18, leg + 6, 3, WOOD, 'a1'), R(A - leg - 3, S + 18, leg + 6, 3, WOOD, 'a2'))
  } else if (k === 'mesa' || k === 'mesa_centro') {
    out.push(R(4, 0, 6, H - 2, DARK, 'l1'), R(A - 10, 0, 6, H - 2, DARK, 'l2'), R(4, H - 11, A - 8, 7, DARK, 'lar'), R(-1, H - 2.5, A + 2, 2.5, WOOD, 'top'))
    out.push(k === 'mesa_centro' ? R(8, 8, A - 16, 2.5, WOOD, 'ent') : R(10, 14, A - 20, 5, WOOD, 'ch'))
  } else if (k === 'jardinera') {
    rows(0, H - 2); out.push(R(0, 0, 5, H, DARK, 'p1'), R(A - 5, 0, 5, H, DARK, 'p2'), R(-2, H - 2.5, A + 4, 2.5, WOOD, 'rem'))
  } else {
    out.push(R(0, 0, 6, H, DARK, 'p1'), R(A - 6, 0, 6, H, DARK, 'p2')); rows(40, H - 3, 6, A - 6); out.push(R(-2, H - 3, A + 4, 3, WOOD, 'rem'))
  }
  return <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden style={{ maxWidth: '100%', height: 'auto' }}>{out}</svg>
}

/** Campos de los muebles de madera de tarima dentro del Cotizador: tipo, medidas, acabado y lo que cuesta la tarima. */
export default function TarimaFields({ spec: s, onChange, cfg, currency, showCosts }: { spec: TarimaSpec; onChange: (s: TarimaSpec) => void; cfg: QuoterConfig; currency: string; showCosts: boolean }) {
  const r = tarima(s, cfg)
  const money = (p: number) => formatMoney(Math.round(p * 100), currency)
  const cab = s.kind === 'cabecera'
  const field = (k: keyof TarimaSpec, label: string) => <label>{label}<LiveNum value={Number(s[k] ?? 0)} onChange={(n) => onChange({ ...s, [k]: n })} /></label>
  const cm = (k: 'ancho' | 'fondo' | 'alto', label: string, de: [number, number]) => <Medida label={label} de={de} siempre={TARIMA_KINDS[s.kind][k]} v={s[k]} on={(n) => onChange({ ...s, [k]: n })} />
  const std = TARIMA_KINDS[s.kind]
  const isStd = s.ancho === std.ancho && s.fondo === std.fondo && s.alto === std.alto
  return (
    <fieldset className="grupo">
      <legend>Mueble de tarima <small className="muted">(madera recuperada)</small></legend>
      <Tarjetas label="Qué mueble" v={s.kind} on={(k) => onChange(tarimaOf(k, s))} items={(Object.keys(TARIMA_KINDS) as TarimaKind[]).map((k) => [k, TARIMA_SHORT[k], <TarimaSketch spec={{ ...TARIMA_KINDS[k], kind: k }} size={84} />])} />
      <div className="tapiz-big"><TarimaSketch spec={s} size={150} /></div>
      <div className={cab ? 'two' : 'three cm-tres'}>
        {cm('ancho', 'Ancho', [30, 300])}
        {!cab && cm('fondo', 'Fondo', [20, 150])}
        {cm('alto', cab ? 'Alto desde el piso' : 'Alto', [cab ? 80 : 20, 220])}
      </div>
      {!isStd && <button type="button" className="link" onClick={() => onChange(tarimaOf(s.kind, s))}>Volver a la estándar ({std.ancho}{cab ? '' : ` × ${std.fondo}`} × {std.alto} cm)</button>}
      <div className="chips wrap" role="group" aria-label="Acabado">{([['barniz', 'Lijada y barnizada'], ['rustico', 'Rústica (sin barniz)']] as const).map(([v, n]) => <button key={v} type="button" className={`chip ${s.acabado === v ? 'on' : ''}`} aria-pressed={s.acabado === v} onClick={() => onChange({ ...s, acabado: v })}>{n}</button>)}</div>
      {'error' in r ? <p className="note-box bad">{r.error}</p> : (<>
        <p className="note-box">{r.tarimas} {r.tarimas === 1 ? 'tarima' : 'tarimas'} · {r.tablas} tablas y {r.barrotes} barrotes · {r.horas} h por pieza{showCosts ? ` · material ${money(r.materialPesos)}` : ''}</p>
        <details className="mini-fold"><summary>Piezas y notas ({r.piezas.reduce((t, p) => t + p.q, 0)})</summary>
          <table className="cut-table"><thead><tr><th>Pieza</th><th>Cant.</th><th>De</th><th>Largo</th></tr></thead><tbody>
            {r.piezas.map((p) => <tr key={p.n}><td>{p.n}</td><td>{p.q}</td><td>{p.de}</td><td>{p.largoCm} cm</td></tr>)}
          </tbody></table>
          <ul className="notes-list">{r.notas.map((n) => <li key={n}>{n}</li>)}</ul>
        </details>
      </>)}
      <details className="mini-fold"><summary>Precio de la tarima y horas</summary>
        <div className="two">{field('precioTarima', 'Cada tarima ($)')}{field('tablasPorTarima', 'Tablas buenas por tarima')}{field('barrotesPorTarima', 'Barrotes por tarima')}{field('largoTabla', 'Largo de la tabla (cm)')}{field('largoBarrote', 'Largo del barrote (cm)')}{field('desperdicio', 'Tablas que salen malas (%)')}{field('tornilleria', 'Tornillos y pegamento ($)')}{field('lija', 'Lijas ($)')}{field('hDesarmar', 'Horas por tarima (desarmar)')}{field('hPieza', 'Horas por pieza (cortar y armar)')}{field('hLijadoM2', 'Horas de lijado por m²')}</div>
        <small className="muted">Estos precios se guardan en tu negocio y valen en todos tus teléfonos. El barniz y su tiempo salen de «Mis costos». «Cantidad» abajo es cuántas piezas iguales.</small>
      </details>
    </fieldset>
  )
}
