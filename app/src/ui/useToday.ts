import { useEffect, useState } from 'react'
import { dayKey } from '../data/dates'

/** El día de hoy ('YYYY-MM-DD') en la zona del negocio. Si la app se queda abierta pasada la medianoche, cambia solo. */
export function useToday(timeZone: string): string {
  const [today, setToday] = useState(() => dayKey(Date.now(), timeZone))
  useEffect(() => {
    const tick = () => setToday(dayKey(Date.now(), timeZone))
    const id = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [timeZone])
  return today
}

/**
 * Un día elegido en pantalla que empieza en hoy. Si seguía en «hoy» cuando cambió el día, se pasa al día nuevo;
 * si el dueño ya había elegido otro día, se queda donde lo dejó.
 */
export function useAnchor(today: string): [string, (day: string) => void] {
  const [state, setState] = useState({ day: today, today })
  if (state.today !== today) setState({ day: state.day === state.today ? today : state.day, today })
  return [state.day === state.today ? today : state.day, (day) => setState({ day, today })]
}
