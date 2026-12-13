import { useEffect, useState } from 'react'

const STEPS = ['Mueble', 'Medidas', 'Precio', 'Cliente']

/** Barra de pasos del Cotizador: marca en cuál vas y un toque te lleva a ese paso. */
export default function StepBar() {
  const [cur, setCur] = useState(0)
  useEffect(() => {
    let raf = 0
    const read = () => {
      raf = 0
      let c = 0
      STEPS.forEach((_, i) => {
        const el = document.getElementById(`paso-${i + 1}`)
        if (el && el.getBoundingClientRect().top < window.innerHeight * 0.5) c = i
      })
      setCur(c)
    }
    const on = () => { if (!raf) raf = requestAnimationFrame(read) }
    read()
    document.addEventListener('scroll', on, { passive: true, capture: true })
    return () => { document.removeEventListener('scroll', on, { capture: true }); if (raf) cancelAnimationFrame(raf) }
  }, [])
  const go = (i: number) => {
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    document.getElementById(`paso-${i + 1}`)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' })
  }
  return (
    <nav className="step-bar" aria-label="Pasos de la cotización">
      {STEPS.map((s, i) => (
        <button key={s} type="button" className={i === cur ? 'on' : i < cur ? 'done' : ''} aria-current={i === cur ? 'step' : undefined} onClick={() => go(i)}>
          <b>{i + 1}</b>{s}
        </button>
      ))}
    </nav>
  )
}
