import type { CutSheet } from '../data/workshop'

/** Dibujo de una hoja con sus piezas numeradas: dorada la que toca, verde las ya cortadas. */
export default function SheetMap({ sheet, current, done, onPick, order }: { sheet: CutSheet; current?: number; done: (no: number) => boolean; onPick?: (no: number) => void; /** Dibuja los cortes numerados en su orden. */ order?: boolean }) {
  const r = Math.max(26, Math.min(sheet.l, sheet.a) / 22)
  return (
    <svg viewBox={`0 0 ${sheet.l} ${sheet.a}`} className="sheet-map" role="img" aria-label={`Hoja ${sheet.index}`}>
      <rect width={sheet.l} height={sheet.a} fill="#f1efe9" stroke="#8a8a80" strokeWidth="6" />
      {sheet.steps.map((s) => (
        <g key={s.no} onClick={onPick && (() => onPick(s.no))}>
          <rect x={s.x} y={s.y} width={s.w} height={s.h} fill={s.no === current ? '#c9a24a' : done(s.no) ? '#b9d8c4' : '#fff'} stroke="#555" strokeWidth="4" />
          {Math.min(s.w, s.h) > 110 && <text x={s.x + s.w / 2} y={s.y + s.h / 2} textAnchor="middle" dominantBaseline="central" fontSize={Math.min(90, Math.min(s.w, s.h) / 2.2)} fontWeight="700" fill="#222">{s.no}</text>}
        </g>
      ))}
      {order && sheet.cuts.map((c, n) => { const mx = (c.x1 + c.x2) / 2, my = (c.y1 + c.y2) / 2; return (
        <g key={n} pointerEvents="none">
          <line x1={c.x1} y1={c.y1} x2={c.x2} y2={c.y2} stroke="#c0392b" strokeWidth={r / 5} strokeDasharray={`${r * 0.8} ${r * 0.4}`} />
          <circle cx={mx} cy={my} r={r} fill="#c0392b" /><text x={mx} y={my} textAnchor="middle" dominantBaseline="central" fontSize={r * 1.15} fontWeight="800" fill="#fff">{n + 1}</text>
        </g>
      ) })}
    </svg>
  )
}
