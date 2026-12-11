// Sensor de inclinación del teléfono (para el nivel, el medidor de ángulos y el desplome en la visita) y pantalla
// siempre encendida mientras se usa.
import { useEffect, useRef, useState } from 'react'
import { levelAngles } from '../data/shopCalc2'

type Motion = { accelerationIncludingGravity: { x: number | null; y: number | null; z: number | null } | null }
export type Tilt = ReturnType<typeof levelAngles>

export function useTilt() {
  const [on, setOn] = useState(false)
  const [err, setErr] = useState('')
  const [a, setA] = useState<Tilt>({ flat: true, x: 0, y: 0, roll: 0, slope: 0, edge: 0, side: 1 })
  const smooth = useRef<[number, number, number] | undefined>(undefined)
  const got = useRef(false)

  useEffect(() => {
    if (!on) return
    got.current = false
    const h = (e: Event) => {
      const g = (e as unknown as Motion).accelerationIncludingGravity
      if (!g || g.x === null || g.y === null || g.z === null) return
      got.current = true
      const p = smooth.current ?? [g.x, g.y, g.z]
      const s: [number, number, number] = [p[0] + (g.x - p[0]) * 0.15, p[1] + (g.y - p[1]) * 0.15, p[2] + (g.z - p[2]) * 0.15]
      smooth.current = s
      setA(levelAngles(s[0], s[1], s[2]))
    }
    window.addEventListener('devicemotion', h)
    const t = setTimeout(() => { if (!got.current) setErr('Este aparato no tiene sensor de movimiento (o el navegador no lo deja usar). Ábrelo en tu teléfono.') }, 2500)
    return () => { window.removeEventListener('devicemotion', h); clearTimeout(t) }
  }, [on])

  async function start() {
    setErr('')
    const D = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent
    if (!D) return setErr('Este navegador no tiene sensor de movimiento.')
    // En iPhone hay que pedir permiso; en los demás se intenta leer de todos modos (si no llega nada, se avisa).
    let denied = false
    try { if (D.requestPermission) denied = (await D.requestPermission()) !== 'granted' } catch { denied = false }
    if (denied && /iPhone|iPad|iPod/.test(navigator.userAgent)) return setErr('No diste permiso para usar el sensor. Vuelve a tocar el botón y acepta.')
    setOn(true)
  }
  return { on, err, a, start }
}

type Lock = { release: () => Promise<void> }
/** Mantiene la pantalla encendida mientras `active` (si el teléfono lo permite). */
export function useWakeLock(active = true): void {
  useEffect(() => {
    if (!active) return
    const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<Lock> } }).wakeLock
    if (!wl) return
    let lock: Lock | undefined
    let alive = true
    const get = () => { if (document.visibilityState === 'visible') void wl.request('screen').then((l) => { if (alive) lock = l; else void l.release() }, () => undefined) }
    get()
    document.addEventListener('visibilitychange', get)
    return () => { alive = false; document.removeEventListener('visibilitychange', get); void lock?.release().catch(() => undefined) }
  }, [active])
}
