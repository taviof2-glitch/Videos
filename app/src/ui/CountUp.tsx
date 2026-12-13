import { useEffect, useRef, useState } from 'react'

/** Una cantidad que «corre» hasta su valor nuevo (medio segundo). Con movimiento reducido cambia de golpe. */
export default function CountUp({ cents, format }: { cents: number; format: (c: number) => string }) {
  const [shown, setShown] = useState(cents)
  const from = useRef(cents)
  useEffect(() => {
    const start = from.current
    if (start === cents) return
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) { from.current = cents; setShown(cents); return }
    const t0 = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 520)
      const v = Math.round(start + (cents - start) * (1 - Math.pow(1 - k, 3)))
      from.current = v
      setShown(v)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [cents])
  // Los centavos van aparte para poder dibujarlos más chicos junto a una cifra grande.
  const txt = format(shown), dot = txt.lastIndexOf('.')
  return dot > 0 && /^\d{2}$/.test(txt.slice(dot + 1)) ? <>{txt.slice(0, dot)}<span className="cents">{txt.slice(dot)}</span></> : <>{txt}</>
}
