import { useEffect, useState } from 'react'
import { Pause, Play, SkipForward, Timer, X } from 'lucide-react'
import { updateJob } from '../data/jobs'
import { COST_PRESETS, PHASE_LABEL, addCost, costsPatch, costsTotal, currentPhase, formatClock, formatDuration, looksForgotten, nextPhaseOf, pauseTimer, phaseMs, phasesOf, removeCost, setNoInstall, setPhaseMinutes, startPhase, timerPatch, totalMs } from '../data/jobTimer'
import { parseMoney } from '../data/money'
import { useActor } from './actor'
import type { QuoteJob, TimerPhase } from '../data/types'

/** Cronómetro de la obra por fase: empezar, pausar, continuar y pasar a la siguiente. Las horas van a la ganancia. */
export function JobTimerCard({ jobId, job, onError }: { jobId: string; job: QuoteJob; onError: (m: string) => void }) {
  const t = job.timer
  const actor = useActor()
  const [now, setNow] = useState(() => Date.now())
  const [fix, setFix] = useState<TimerPhase>()
  const [fixVal, setFixVal] = useState('')
  const running = !!t?.run
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [running])

  const save = (next: ReturnType<typeof pauseTimer>) => void updateJob(jobId, timerPatch(next, Date.now())).catch((e) => onError(e instanceof Error ? e.message : 'No se pudo guardar el tiempo'))
  const cur = currentPhase(t)
  const next = nextPhaseOf(t)
  const list = phasesOf(t)
  const total = totalMs(t, now)
  const started = total > 0 || running

  return (
    <section className={`job-timer ${running ? 'on' : ''}`} aria-label="Cronómetro de la obra">
      <div className="row-between">
        <strong><Timer className="i-inline" size={18} aria-hidden /> Tiempo de trabajo</strong>
        <strong className="job-timer-total">{running ? formatClock(phaseMs(t, cur, now)) : formatDuration(total)}</strong>
      </div>
      <div className="job-timer-phases" role="group" aria-label="Fases">
        {list.map((p) => {
          const ms = phaseMs(t, p, now)
          return (
            <button key={p} type="button" className={`job-phase ${p === cur && started ? 'now' : ''} ${ms > 0 && p !== cur ? 'done' : ''}`} aria-pressed={p === cur && running} onClick={() => save(startPhase(t, p, Date.now(), actor.name))}>
              <span>{PHASE_LABEL[p]}</span>
              <small>{ms > 0 ? formatDuration(ms) : '—'}</small>
            </button>
          )
        })}
      </div>
      {looksForgotten(t, now) && <p className="note-box bad">⚠️ Lleva más de 6 horas corriendo. Si se quedó prendido, pausa y corrige los minutos abajo.</p>}
      <div className="quick">
        {running
          ? <button type="button" className="btn ghost" onClick={() => save(pauseTimer(t, Date.now()))}><Pause aria-hidden /> Pausar</button>
          : <button type="button" className="btn primary" onClick={() => save(startPhase(t, cur, Date.now(), actor.name))}><Play aria-hidden /> {started ? `Continuar ${PHASE_LABEL[cur].toLowerCase()}` : 'Empezar corte'}</button>}
        {started && next && <button type="button" className="btn ghost" onClick={() => save(startPhase(t, next, Date.now(), actor.name))}><SkipForward aria-hidden /> Sigue: {PHASE_LABEL[next].toLowerCase()}</button>}
      </div>
      <small className="muted">
        {running ? `Corriendo: ${PHASE_LABEL[cur].toLowerCase()}. Pausa si te vas a otra cosa; el tiempo se queda guardado.` : started ? `En pausa. Total: ${formatDuration(total)} (ya cuenta como horas reales en la ganancia).` : 'Toca «Empezar» cuando arranques. Puedes pausar y seguir cuando quieras; también tocar una fase para brincar a ella.'}
      </small>
      <details className="mini-fold">
        <summary>Corregir tiempos o quitar la instalación</summary>
        <label className="check"><input type="checkbox" checked={!t?.noInstall} onChange={(e) => save(setNoInstall(t, !e.target.checked, Date.now()))} /><span>Esta obra lleva instalación</span></label>
        <div className="job-timer-fix">
          {list.map((p) => (
            <label key={p}><small>{PHASE_LABEL[p]} (min)</small>
              <input inputMode="numeric" value={fix === p ? fixVal : String(Math.round(phaseMs(t, p, now) / 60_000) || '')} placeholder="0"
                onFocus={() => { setFix(p); setFixVal(String(Math.round(phaseMs(t, p, now) / 60_000) || '')) }}
                onChange={(e) => setFixVal(e.target.value)}
                onBlur={() => { const n = parseInt(fixVal) || 0; setFix(undefined); if (n !== Math.round(phaseMs(t, p, Date.now()) / 60_000)) save(setPhaseMinutes(t, p, n, Date.now())) }} />
            </label>
          ))}
        </div>
      </details>
    </section>
  )
}

/** Lo que se usó en la obra, cosa por cosa con su costo. La suma es el material real de la ganancia. */
export function JobCostList({ jobId, job, money, spentCents, onError }: { jobId: string; job: QuoteJob; money: (c: number) => string; spentCents?: number; onError: (m: string) => void }) {
  const [name, setName] = useState('')
  const [cost, setCost] = useState('')
  const lines = job.costs ?? []
  const save = (next: typeof lines) => void updateJob(jobId, costsPatch(next)).catch((e) => onError(e instanceof Error ? e.message : 'No se pudo guardar'))
  const add = () => {
    try {
      const next = addCost(lines, name, parseMoney(cost) ?? 0)
      save(next); setName(''); setCost('')
    } catch (e) { onError(e instanceof Error ? e.message : 'No se pudo agregar') }
  }
  return (
    <div className="job-costs">
      <h3>Lo que usé y cuánto costó</h3>
      {lines.length > 0 && (
        <ul className="moves">
          {lines.map((l) => (
            <li key={l.id}>
              <span>{l.n}</span>
              <span className="row-gap"><strong>{money(l.cents)}</strong><button type="button" className="btn ghost small" aria-label={`Quitar ${l.n}`} onClick={() => save(removeCost(lines, l.id))}><X size={16} aria-hidden /></button></span>
            </li>
          ))}
          <li><span><strong>Suma</strong>{spentCents ? <small className="muted"> · más {money(spentCents)} de tickets «para la obra»</small> : ''}</span><strong>{money(costsTotal(lines))}</strong></li>
        </ul>
      )}
      <div className="chips wrap" role="group" aria-label="Cosas comunes">
        {COST_PRESETS.filter((p) => !lines.some((l) => l.n === p)).map((p) => <button key={p} type="button" className={`chip ${name === p ? 'on' : ''}`} onClick={() => setName(p)}>+ {p}</button>)}
      </div>
      <div className="job-cost-add">
        <label><small>Qué usaste</small><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Tablero nogal" /></label>
        <label><small>Costó ($)</small><input value={cost} onChange={(e) => setCost(e.target.value)} inputMode="decimal" placeholder="0" onKeyDown={(e) => { if (e.key === 'Enter') add() }} /></label>
        <button type="button" className="btn primary small" onClick={add}>Agregar</button>
      </div>
      <small className="muted">Anota cada cosa (tablero, canto, herrajes…). La suma se usa como material real para tu ganancia. Lo que compres con ticket «para la obra» se suma aparte, no lo repitas aquí.</small>
    </div>
  )
}
