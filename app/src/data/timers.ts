// Tiempos de secado y pegado: valores de costumbre (se pueden cambiar al poner el reloj). Los relojes se guardan en el
// teléfono para que sigan aunque se cierre la pantalla. El aviso lo da `ui/TimerAlerts.tsx` (sonido en `ui/timerSound.ts`), montado en toda la app.
export type TimerPreset = { key: string; name: string; steps: [string, number][] }

/** Minutos por paso. Son tiempos normales a temperatura ambiente; con frío o humedad tardan más. */
export const TIMER_PRESETS: TimerPreset[] = [
  { key: 'blanco', name: 'Pegamento blanco (PVA)', steps: [['Quitar prensas', 45], ['Trabajar la pieza', 240], ['Curado completo', 1440]] },
  { key: 'contacto', name: 'Pegamento de contacto', steps: [['Dejar orear antes de unir', 15]] },
  { key: 'sellador', name: 'Sellador (nitro)', steps: [['Lijar y dar otra mano', 30]] },
  { key: 'laca', name: 'Laca', steps: [['Otra mano', 20], ['Manipular', 60]] },
  { key: 'poliuretano', name: 'Barniz de poliuretano', steps: [['Otra mano', 240], ['Manipular', 480], ['Curado completo', 2880]] },
  { key: 'agua', name: 'Barniz base agua', steps: [['Otra mano', 120], ['Manipular', 240]] },
  { key: 'tinta', name: 'Tinta', steps: [['Sellar encima', 30]] },
  { key: 'resanador', name: 'Resanador o pasta', steps: [['Lijar', 60]] },
  { key: 'silicon', name: 'Silicón', steps: [['Seca al tacto', 30], ['Curado completo', 1440]] },
]

/** `notified`: ya se avisó que terminó (para no repetir el aviso cada vez que se revisa). */
export type RunningTimer = { id: string; label: string; end: number; notified?: true }
const KEY = 'houselite-timers'
const listeners = new Set<() => void>()

export function loadTimers(): RunningTimer[] {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as RunningTimer[]).filter((t) => t && typeof t.end === 'number') } catch { return [] }
}
export function storeTimers(l: RunningTimer[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(l)) } catch { /* sin espacio */ }
  for (const f of listeners) f()
}
/** Avisa a quien muestre la lista cada vez que cambia (regresa cómo dejar de escuchar). */
export function onTimersChange(f: () => void): () => void {
  listeners.add(f)
  return () => void listeners.delete(f)
}
export function addTimer(label: string, minutes: number, now = Date.now()): void {
  storeTimers([...loadTimers(), { id: crypto.randomUUID(), label, end: now + minutes * 60000 }])
}
export function removeTimer(id: string): void {
  storeTimers(loadTimers().filter((t) => t.id !== id))
}
/** Los relojes que ya terminaron y de los que todavía no se avisaba; quedan marcados para avisar una sola vez. */
export function dueTimers(now = Date.now()): RunningTimer[] {
  const all = loadTimers()
  const due = all.filter((t) => t.end <= now && !t.notified)
  if (due.length) storeTimers(all.map((t) => (t.end <= now ? { ...t, notified: true as const } : t)))
  return due
}
export function leftText(ms: number): string {
  if (ms <= 0) return 'Listo'
  const m = Math.ceil(ms / 60000)
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${m} min`
}
