/** Anillo de la meta del mes: se llena conforme vendes; la rayita marca por dónde deberías ir hoy. */
export default function GoalRing({ pct, expectedPct, done }: { pct: number; expectedPct: number; done: boolean }) {
  const R = 42, C = 2 * Math.PI * R
  const p = Math.max(0, Math.min(100, pct))
  const a = (Math.min(100, expectedPct) / 100) * 2 * Math.PI - Math.PI / 2
  return (
    <svg className={`goal-ring ${done ? 'done' : ''}`} viewBox="0 0 100 100" role="img" aria-label={`${Math.round(pct)} % de la meta`}>
      <circle cx="50" cy="50" r={R} className="track" />
      <circle cx="50" cy="50" r={R} className="fill" strokeDasharray={C} style={{ strokeDashoffset: C * (1 - p / 100) }} transform="rotate(-90 50 50)" />
      {!done && <line x1={50 + Math.cos(a) * 35} y1={50 + Math.sin(a) * 35} x2={50 + Math.cos(a) * 49} y2={50 + Math.sin(a) * 49} className="mark" />}
      <text x="50" y="50" className="num">{done ? '✓' : `${Math.round(pct)}%`}</text>
      {done && [0, 1, 2, 3, 4, 5, 6, 7].map((i) => <circle key={i} className="pop" cx={50 + Math.cos((i * Math.PI) / 4) * 46} cy={50 + Math.sin((i * Math.PI) / 4) * 46} r="2.2" style={{ animationDelay: `${i * 60}ms` }} />)}
    </svg>
  )
}
