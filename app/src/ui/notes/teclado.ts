import { useEffect, useState } from 'react'

/**
 * En iPhone el teclado solo sale si se enfoca un campo en el mismo toque, y la pantalla de la nota todavía no existe. Se enfoca uno
 * prestado; cuando la nota abre, el foco pasa al suyo y el teclado ya está arriba.
 */
export function abreTeclado(modo: 'decimal' | 'text'): void {
  const i = document.createElement('input')
  i.inputMode = modo; i.className = 'nota-prestado'; i.tabIndex = -1; i.setAttribute('aria-hidden', 'true')
  document.body.append(i)
  i.focus({ preventScroll: true })
  setTimeout(() => i.remove(), 1500)
}

/** Cuánto tapa el teclado por abajo, en px (0 si está cerrado). El de números del iPhone no trae tecla para seguir: el botón se pone encima. */
export function useTeclado(on: boolean): number {
  const [px, setPx] = useState(0)
  useEffect(() => {
    const v = window.visualViewport
    if (!on || !v) return
    // Menos de 120 px es la barra del navegador, no el teclado. Con zoom la cuenta no sirve.
    const mide = () => { const d = Math.round(window.innerHeight - v.height - v.offsetTop); setPx(v.scale < 1.05 && d > 120 ? d : 0) }
    mide()
    v.addEventListener('resize', mide); v.addEventListener('scroll', mide)
    return () => { v.removeEventListener('resize', mide); v.removeEventListener('scroll', mide) }
  }, [on])
  return on ? px : 0
}
