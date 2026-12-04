// Tiempos de secado y pegado: valores de costumbre (se pueden cambiar al poner el reloj). Los relojes se guardan en el
// teléfono para que sigan aunque se cierre la pantalla.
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

export type RunningTimer = { id: string; label: string; end: number }
const KEY = 'houselite-timers'

export function loadTimers(): RunningTimer[] {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as RunningTimer[]).filter((t) => t && typeof t.end === 'number') } catch { return [] }
}
export function storeTimers(l: RunningTimer[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(l)) } catch { /* sin espacio */ }
}
export function leftText(ms: number): string {
  if (ms <= 0) return 'Listo'
  const m = Math.ceil(ms / 60000)
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${m} min`
}
