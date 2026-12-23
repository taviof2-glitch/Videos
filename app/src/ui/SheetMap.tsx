import type { Corte, CutSheet, CutStep } from '../data/workshop'

type Props = {
  sheet: CutSheet; current?: number; done: (no: number) => boolean; onPick?: (no: number) => void
  /** Dibuja los cortes numerados en su orden (`'lines'`: solo las líneas, sin números). */ order?: boolean | 'lines'
  /** El corte que toca: el pedazo que se mete a la sierra, dónde va la guía y por dónde pasa el disco. */ corte?: Corte
}

/** Dibujo de una hoja con la letra de cada pieza: dorada la que toca, verde las ya cortadas. */
export default function SheetMap({ sheet, current, done, onPick, order, corte }: Props) {
  const r = Math.max(26, Math.min(sheet.l, sheet.a) / 22)
  // La letra se lee igual en una hoja entera que en un retazo: su tamaño va con el ancho del dibujo.
  const min = Math.max(sheet.l, sheet.a) / 26
  const letra = (s: CutStep, k: number) => {
    const lado = Math.min(s.w, s.h), size = Math.max(min, Math.min(min * 1.65, lado / 1.7)), flaca = lado < size * 1.15
    // En las tiras flacas la letra se va recorriendo, para que no quede encima de la de la tira de junto.
    const f = flaca ? 0.14 + 0.18 * (k % 5) : 0.5
    return <text x={s.x + s.w * (s.w >= s.h ? f : 0.5)} y={s.y + s.h * (s.w >= s.h ? 0.5 : f)} fontSize={size} strokeWidth={flaca ? size / 4 : 0}>{s.code ?? s.no}</text>
  }
  const t = corte?.trozo, c = corte?.linea
  // La guía va en la orilla del pedazo que queda a esa medida del disco.
  const guia = t && c && (c.x1 === c.x2
    ? (() => { const x = Math.abs(c.x1 - t.x - corte.guia) < 0.6 ? t.x : t.x + t.w; return { x1: x, y1: t.y, x2: x, y2: t.y + t.h } })()
    : (() => { const y = Math.abs(c.y1 - t.y - corte.guia) < 0.6 ? t.y : t.y + t.h; return { x1: t.x, y1: y, x2: t.x + t.w, y2: y } })())
  const paint = (s: CutStep) => (corte ? (corte.salen.includes(s.no) ? 'now' : corte.nos.includes(s.no) ? 'soft' : done(s.no) ? 'ok' : '') : s.no === current ? 'now' : done(s.no) ? 'ok' : '')
  return (
    <svg viewBox={`0 0 ${sheet.l} ${sheet.a}`} className="sheet-map shop-map" role="img" aria-label={corte ? `Hoja ${sheet.index}: por dónde va el corte` : `Hoja ${sheet.index}`}>
      <rect width={sheet.l} height={sheet.a} className="sm-sheet" />
      {sheet.steps.map((s) => (
        <g key={s.no} data-pieza={s.no} onClick={onPick && (() => onPick(s.no))}><rect x={s.x} y={s.y} width={s.w} height={s.h} className={`sm-piece ${paint(s)}`} /></g>
      ))}
      <g className="sm-codes" pointerEvents="none">{sheet.steps.map((s, k) => <g key={s.no} className={paint(s)}>{letra(s, k)}</g>)}</g>
      {t && <path className="sm-dim" fillRule="evenodd" d={`M0 0H${sheet.l}V${sheet.a}H0ZM${t.x} ${t.y}V${t.y + t.h}H${t.x + t.w}V${t.y}Z`} />}
      {guia && <line {...guia} className="sm-guide" />}
      {corte?.linea && <line {...corte.linea} className="sm-blade" />}
      {corte?.tipo === 'refila' && corte.guia > 0 && <rect x={corte.guia} y={corte.guia} width={sheet.l - 2 * corte.guia} height={sheet.a - 2 * corte.guia} className="sm-blade" />}
      {order && sheet.sections.map((s) => (
        <text key={s.label} x={s.x + r * 0.5} y={s.y + r * 0.4} dominantBaseline="hanging" fontSize={r * 2.4} className="sm-section">{s.label}</text>
      ))}
      {order && sheet.cuts.map((x, n) => { const mx = (x.x1 + x.x2) / 2, my = (x.y1 + x.y2) / 2; return (
        <g key={n} pointerEvents="none" className={`sm-cut ${x.stage === 1 ? 'one' : ''}`}>
          <line x1={x.x1} y1={x.y1} x2={x.x2} y2={x.y2} strokeWidth={x.stage === 1 ? r / 3 : r / 5} strokeDasharray={x.stage === 1 ? undefined : `${r * 0.8} ${r * 0.4}`} />
          {order === true && <><circle cx={mx} cy={my} r={r} /><text x={mx} y={my} fontSize={r * 1.15}>{n + 1}</text></>}
        </g>
      ) })}
    </svg>
  )
}
