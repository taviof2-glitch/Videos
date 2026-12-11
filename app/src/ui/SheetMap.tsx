import type { CutSheet } from '../data/workshop'

/** Dibujo de una hoja con sus piezas numeradas: dorada la que toca, verde las ya cortadas. */
export default function SheetMap({ sheet, current, done, onPick, order }: { sheet: CutSheet; current?: number; done: (no: number) => boolean; onPick?: (no: number) => void; /** Dibuja los cortes numerados en su orden (`'lines'`: solo las líneas, sin números). */ order?: boolean | 'lines' }) {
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
      {order && sheet.sections.map((s) => (
        <text key={s.label} x={s.x + r * 0.5} y={s.y + r * 0.4} dominantBaseline="hanging" fontSize={r * 2.4} fontWeight="900" fill="#1f4e8c" fillOpacity=".55" pointerEvents="none">{s.label}</text>
      ))}
      {order && sheet.cuts.map((c, n) => { const mx = (c.x1 + c.x2) / 2, my = (c.y1 + c.y2) / 2, col = c.stage === 1 ? '#1f4e8c' : '#c0392b'; return (
        <g key={n} pointerEvents="none">
          <line x1={c.x1} y1={c.y1} x2={c.x2} y2={c.y2} stroke={col} strokeWidth={c.stage === 1 ? r / 3 : r / 5} strokeDasharray={c.stage === 1 ? undefined : `${r * 0.8} ${r * 0.4}`} />
          {order === true && <><circle cx={mx} cy={my} r={r} fill={col} /><text x={mx} y={my} textAnchor="middle" dominantBaseline="central" fontSize={r * 1.15} fontWeight="800" fill="#fff">{n + 1}</text></>}
        </g>
      ) })}
    </svg>
  )
}
