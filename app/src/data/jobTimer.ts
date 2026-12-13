// Cronómetro de la obra por fase (corte, enchapado, armado, instalación) y lista de lo que se usó con su costo.
// Son funciones puras: la pantalla guarda el resultado con updateJob. El total de horas se copia a `realHours`
// y la suma de costos a `realMaterialCents`, que es lo que usa jobProfit para la ganancia real.
import type { JobCostLine, JobTimer, TimerPhase } from './types'

export const PHASES: TimerPhase[] = ['corte', 'enchapado', 'armado', 'instalado']
export const PHASE_LABEL: Record<TimerPhase, string> = { corte: 'Corte', enchapado: 'Enchapado', armado: 'Armado', instalado: 'Instalación' }
/** Un tramo corriendo más de esto casi seguro se quedó prendido (se avisa para corregirlo). */
export const FORGOTTEN_MS = 6 * 3600_000

const EMPTY: JobTimer = { ms: {} }

/** Las fases que lleva esta obra (la instalación se puede quitar). */
export const phasesOf = (t: JobTimer | undefined): TimerPhase[] => PHASES.filter((p) => !(p === 'instalado' && t?.noInstall))

/** Milisegundos de una fase, contando lo que va corriendo. */
export function phaseMs(t: JobTimer | undefined, phase: TimerPhase, now: number): number {
  const saved = t?.ms[phase] ?? 0
  return t?.run?.phase === phase ? saved + Math.max(0, now - Date.parse(t.run.since)) : saved
}
export const totalMs = (t: JobTimer | undefined, now: number) => PHASES.reduce((s, p) => s + phaseMs(t, p, now), 0)
/** Horas con dos decimales. */
export const msToHours = (ms: number) => Math.round(ms / 36_000) / 100

/** «1 h 05 min», «12 min», «0 min». */
export function formatDuration(ms: number): string {
  const min = Math.floor(ms / 60_000)
  if (min === 0 && ms >= 1000) return `${Math.floor(ms / 1000)} s`
  const h = Math.floor(min / 60)
  return h ? `${h} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`
}
/** Reloj «1:05:09» para lo que va corriendo. */
export function formatClock(ms: number): string {
  const s = Math.floor(ms / 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`
}

/** Pausa: lo que iba corriendo se suma a su fase y el reloj se detiene. */
const localDay = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

export function pauseTimer(t: JobTimer | undefined, now: number): JobTimer {
  const cur = t ?? EMPTY
  if (!cur.run) return cur
  const { run, ...rest } = cur
  // Para la raya: el rato trabajado se apunta a quien lo corrió, en el día en que empezó.
  const worked = Math.max(0, now - Date.parse(run.since))
  const who = run.who || 'Dueño'
  const day = localDay(Date.parse(run.since))
  const log = [...(cur.log ?? [])]
  const i = log.findIndex((l) => l.who === who && l.day === day)
  if (i >= 0) log[i] = { ...log[i], ms: log[i].ms + worked }
  else if (worked > 0) log.push({ who, day, ms: worked })
  return { ...rest, ms: { ...cur.ms, [run.phase]: phaseMs(cur, run.phase, now) }, last: run.phase, ...(log.length && { log: log.slice(-400) }) }
}

/** Empieza (o continúa) una fase; si otra iba corriendo, primero se guarda su tiempo. */
export function startPhase(t: JobTimer | undefined, phase: TimerPhase, now: number, who?: string): JobTimer {
  const paused = pauseTimer(t, now)
  return { ...paused, ...(phase === 'instalado' && { noInstall: false }), run: { phase, since: new Date(now).toISOString(), ...(who && { who }) }, last: phase }
}

/** La fase en la que se está (corriendo o la última que se trabajó); al inicio, la primera. */
export const currentPhase = (t: JobTimer | undefined): TimerPhase => t?.run?.phase ?? t?.last ?? PHASES[0]

/** La fase que sigue a la actual, si hay. */
export function nextPhaseOf(t: JobTimer | undefined): TimerPhase | undefined {
  const list = phasesOf(t)
  return list[list.indexOf(currentPhase(t)) + 1]
}

/** Corrige a mano los minutos de una fase (si estaba corriendo, se pausa). */
export function setPhaseMinutes(t: JobTimer | undefined, phase: TimerPhase, minutes: number, now: number): JobTimer {
  const paused = pauseTimer(t, now)
  const ms = { ...paused.ms }
  if (minutes > 0) ms[phase] = Math.round(minutes) * 60_000
  else delete ms[phase]
  return { ...paused, ms }
}

/** Con o sin instalación (quitarla borra su tiempo solo si no tiene). */
export function setNoInstall(t: JobTimer | undefined, no: boolean, now: number): JobTimer {
  const cur = no && t?.run?.phase === 'instalado' ? pauseTimer(t, now) : (t ?? EMPTY)
  return { ...cur, noInstall: no, ...(no && cur.last === 'instalado' && { last: 'armado' as TimerPhase }) }
}

/** ¿Se quedó prendido? */
export const looksForgotten = (t: JobTimer | undefined, now: number) => !!t?.run && now - Date.parse(t.run.since) > FORGOTTEN_MS

/** Lo que se guarda en la obra: el cronómetro y, si ya hay tiempo, las horas reales (al pausar o cambiar de fase). */
export function timerPatch(t: JobTimer, now: number): { timer: JobTimer; realHours?: number } {
  const ms = PHASES.reduce((s, p) => s + (t.ms[p] ?? 0), 0)
  void now
  return { timer: t, ...(ms > 0 && { realHours: msToHours(ms) }) }
}

/** Cosas que casi siempre se usan, para agregarlas de un toque. */
export const COST_PRESETS = ['Tablero', 'Canto', 'Correderas', 'Bisagras', 'Jaladeras', 'Tornillos', 'Pegamento', 'Fondo MDF', 'Flete']

export const costsTotal = (lines: JobCostLine[] | undefined) => (lines ?? []).reduce((s, l) => s + l.cents, 0)

export function addCost(lines: JobCostLine[] | undefined, name: string, cents: number): JobCostLine[] {
  const n = name.trim()
  if (!n) throw new Error('Escribe qué usaste')
  if (!Number.isInteger(cents) || cents <= 0) throw new Error('Pon cuánto costó')
  return [...(lines ?? []), { id: crypto.randomUUID(), n, cents }]
}
export const removeCost = (lines: JobCostLine[] | undefined, id: string) => (lines ?? []).filter((l) => l.id !== id)

/** Lo que se guarda: la lista y su suma como material real de la obra (vacía: se quita el material anotado). */
export function costsPatch(lines: JobCostLine[]): { costs?: JobCostLine[]; realMaterialCents?: number } {
  return lines.length ? { costs: lines, realMaterialCents: costsTotal(lines) } : { costs: undefined, realMaterialCents: undefined }
}

export type PhaseShare = { phase: TimerPhase; label: string; ms: number; pct: number }

/** De todas las obras cronometradas: cuánto tiempo se va en cada fase y qué parte del total es. */
export function phaseShares(timers: (JobTimer | undefined)[], now: number): { jobs: number; totalMs: number; rows: PhaseShare[] } {
  const used = timers.filter((t) => totalMs(t, now) > 0)
  const total = used.reduce((s, t) => s + totalMs(t, now), 0)
  const rows = PHASES.map((phase) => {
    const ms = used.reduce((s, t) => s + phaseMs(t, phase, now), 0)
    return { phase, label: PHASE_LABEL[phase], ms, pct: total ? Math.round((ms / total) * 100) : 0 }
  }).filter((r) => r.ms > 0)
  // Que los porcentajes sumen 100: el redondeo que sobra o falta se lo lleva la fase más grande.
  const big = rows.reduce<PhaseShare | undefined>((m, r) => (!m || r.ms > m.ms ? r : m), undefined)
  if (big) big.pct += 100 - rows.reduce((s, r) => s + r.pct, 0)
  return { jobs: used.length, totalMs: total, rows }
}
