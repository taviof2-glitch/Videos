import type { CutSheet } from '../data/workshop'

/** Dibujo de una hoja con sus piezas numeradas: dorada la que toca, verde las ya cortadas. */
export default function SheetMap({ sheet, current, done, onPick }: { sheet: CutSheet; current?: number; done: (no: number) => boolean; onPick?: (no: number) => void }) {
  return (
    <svg viewBox={`0 0 ${sheet.l} ${sheet.a}`} className="sheet-map" role="img" aria-label={`Hoja ${sheet.index}`}>
      <rect width={sheet.l} height={sheet.a} fill="#f1efe9" stroke="#8a8a80" strokeWidth="6" />
      {sheet.steps.map((s) => (
        <g key={s.no} onClick={onPick && (() => onPick(s.no))}>
          <rect x={s.x} y={s.y} width={s.w} height={s.h} fill={s.no === current ? '#c9a24a' : done(s.no) ? '#b9d8c4' : '#fff'} stroke="#555" strokeWidth="4" />
          {Math.min(s.w, s.h) > 110 && <text x={s.x + s.w / 2} y={s.y + s.h / 2} textAnchor="middle" dominantBaseline="central" fontSize={Math.min(90, Math.min(s.w, s.h) / 2.2)} fontWeight="700" fill="#222">{s.no}</text>}
        </g>
      ))}
    </svg>
  )
}
