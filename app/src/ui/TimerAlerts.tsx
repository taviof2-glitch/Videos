import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { dueTimers, loadTimers, type RunningTimer } from '../data/timers'
import { beep, unlockSound } from './timerSound'

function notify(t: RunningTimer): void {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return
    const body = { body: t.label, tag: `reloj-${t.id}` }
    // En Android el aviso solo se puede mostrar desde el service worker.
    if (navigator.serviceWorker?.controller) void navigator.serviceWorker.ready.then((r) => r.showNotification('Ya está', body)).catch(() => undefined)
    else new Notification('Ya está', body)
  } catch { /* sin avisos */ }
}

/**
 * Vigila los relojes de secado en toda la app: cuando uno termina suena, vibra, manda notificación (si hay permiso)
 * y deja un aviso en pantalla hasta que lo cierras. Va una sola vez en `Layout`.
 */
export default function TimerAlerts() {
  const [done, setDone] = useState<RunningTimer[]>([])
  useEffect(() => {
    const check = () => {
      const due = dueTimers()
      if (!due.length) return
      beep()
      try { navigator.vibrate?.([300, 150, 300]) } catch { /* sin vibración */ }
      due.forEach(notify)
      setDone((cur) => [...cur, ...due])
    }
    const onShow = () => { if (document.visibilityState === 'visible') check() }
    const onTouch = () => { if (loadTimers().some((t) => !t.notified)) unlockSound() }
    check()
    const id = setInterval(check, 10_000)
    document.addEventListener('visibilitychange', onShow)
    window.addEventListener('pointerdown', onTouch, { passive: true })
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onShow)
      window.removeEventListener('pointerdown', onTouch)
    }
  }, [])
  if (!done.length) return null
  return (
    <div className="toast timer-alert" role="alert">
      <span><strong>Ya está:</strong> {done.map((t) => t.label).join(' · ')}</span>
      <Link className="link" to="/herramientas/tiempos" onClick={() => setDone([])}>Ver</Link>
      <button type="button" className="link" onClick={() => setDone([])}>Cerrar</button>
    </div>
  )
}
