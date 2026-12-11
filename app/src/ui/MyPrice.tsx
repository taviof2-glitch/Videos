// «Mi precio»: el dueño pone lo que él cobraría; la app lo guarda junto al sugerido y va aprendiendo su ajuste por mueble.
// También propone lo que se le puede estar olvidando (de su historial y del asistente), para elegirlo con una palomita.
import { useState, type ReactNode } from 'react'
import { basicChecks, type CutHabit, type PriceHabit, type Suggestion } from '../data/priceLearning'

type Props = {
  sugCents: number
  cents?: number
  extras: Suggestion[]
  habit?: PriceHabit
  cut?: CutHabit
  /** Pregunta al asistente; si falla (sin internet o sin sesión) se usan las revisiones básicas. */
  ask: () => Promise<Suggestion[]>
  onChange: (cents: number | undefined, extras: Suggestion[]) => void
  money: (cents: number) => string
  children?: ReactNode
}

const round10 = (cents: number) => Math.round(cents / 1000) * 1000

export default function MyPrice({ sugCents, cents, extras, habit, cut, ask, onChange, money, children }: Props) {
  const [found, setFound] = useState<Suggestion[]>([])
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string>()
  const cur = cents ?? sugCents
  const pct = sugCents > 0 && cents ? Math.round((cents / sugCents - 1) * 100) : 0
  const habitCents = habit ? round10(sugCents * (1 + habit.pct / 100)) : 0
  // Primero lo que él ya suele agregar; luego lo que se encontró ahora; lo ya elegido siempre se ve.
  const rows: Suggestion[] = []
  for (const s of [...extras, ...(habit?.extras ?? []).map((e) => ({ t: e.t, cents: e.cents })), ...found]) if (!rows.some((x) => x.t === s.t)) rows.push(s)
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const amountOf = (s: Suggestion) => (s.t in amounts ? Math.max(0, Math.round((parseFloat(amounts[s.t]) || 0) * 100)) : (extras.find((e) => e.t === s.t)?.cents ?? s.cents))

  function toggle(s: Suggestion) {
    const on = extras.find((e) => e.t === s.t)
    if (on) {
      const rest = extras.filter((e) => e.t !== s.t)
      const next = cur - on.cents
      onChange(next === sugCents && !rest.length ? undefined : Math.max(0, next), rest)
    } else {
      const c = amountOf(s)
      onChange(cur + c, [...extras, { t: s.t, cents: c }])
    }
  }

  async function look() {
    setBusy(true)
    setNote(undefined)
    try {
      const got = await ask()
      if (!got.length) throw new Error('vacío')
      setFound(got)
    } catch {
      setFound(basicChecks(sugCents))
      setNote('No pude consultar al asistente (revisa internet o tu sesión). Te dejo las revisiones de siempre.')
    }
    setBusy(false)
  }

  return (
    <details className="card form fold-card my-price">
      <summary><h2>Mi precio <small className="muted">· si lo darías en otra cantidad</small></h2></summary>
      <label>
        ¿En cuánto lo darías tú? <small className="muted">(sin IVA · sugerido {money(sugCents)})</small>
        <input inputMode="numeric" value={cents ? String(Math.round(cents / 100)) : ''} placeholder={String(Math.round(sugCents / 100))} onChange={(e) => { const v = Math.round((parseFloat(e.target.value.replace(/[^\d.]/g, '')) || 0) * 100); onChange(v > 0 ? v : undefined, v > 0 ? extras : []) }} aria-label="Mi precio" />
      </label>
      {cents ? (
        <p className="note-box">
          Se cotiza en <strong>{money(cents)}</strong>{pct ? ` (${pct > 0 ? '+' : '−'}${Math.abs(pct)} % contra lo sugerido)` : ''}. Al guardar, la app aprende de este ajuste.{' '}
          <button type="button" className="btn ghost small" onClick={() => onChange(undefined, [])}>Volver al sugerido</button>
        </p>
      ) : null}
      {habit && habitCents > 0 && habitCents !== cents && (
        <p className="note-box" role="status">
          En tus últimas {habit.n} de este mueble cobraste {Math.abs(habit.pct)} % {habit.pct > 0 ? 'más' : 'menos'} que lo sugerido: serían <strong>{money(habitCents)}</strong>.{' '}
          <button type="button" className="btn small" onClick={() => onChange(habitCents, [])}>Usar</button>
        </p>
      )}
      {cut && (Math.abs(cut.m2Pct) >= 3 || cut.added.length > 0 || cut.removed.length > 0) && (
        <p className="note-box">
          De tus despieces de este mueble ({cut.n}):{Math.abs(cut.m2Pct) >= 3 ? ` usas ${Math.abs(cut.m2Pct)} % ${cut.m2Pct > 0 ? 'más' : 'menos'} tablero que el calculado.` : ''}{cut.added.length ? ` Tú agregas: ${cut.added.join(', ')}.` : ''}{cut.removed.length ? ` Tú quitas: ${cut.removed.join(', ')}.` : ''}
        </p>
      )}
      {rows.length > 0 && (
        <ul className="my-price-list">
          {rows.map((s) => {
            const on = extras.some((e) => e.t === s.t)
            return (
              <li key={s.t}>
                <label className="check"><input type="checkbox" checked={on} onChange={() => toggle(s)} /> <span>{s.t}</span></label>
                <span className="my-price-amt">$<input inputMode="numeric" disabled={on} value={s.t in amounts && !on ? amounts[s.t] : String(Math.round(amountOf(s) / 100))} onChange={(e) => setAmounts({ ...amounts, [s.t]: e.target.value.replace(/[^\d.]/g, '') })} aria-label={`Pesos de ${s.t}`} /></span>
              </li>
            )
          })}
        </ul>
      )}
      {children}
      {note && <p className="note-box" role="status">{note}</p>}
      <button type="button" className="btn ghost" disabled={busy} onClick={() => void look()}>{busy ? 'Revisando…' : '¿Qué se me olvida?'}</button>
      <small className="muted">Palomea lo que sí quieras cobrar: se suma a tu precio. Puedes cambiar los pesos antes de palomear.</small>
    </details>
  )
}
