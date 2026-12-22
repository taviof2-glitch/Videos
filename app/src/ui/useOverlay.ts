import { useEffect, useRef, type RefObject } from 'react'

/** Lo primero que se puede tocar adentro. Los campos de texto se saltan: en el teléfono abrirían el teclado sin pedirlo. */
const FIRST = 'button:not([disabled]), a[href]'

/**
 * Hojas y menús flotantes: al abrir mete el foco, Escape cierra y al cerrar el foco vuelve a donde estaba.
 * `box` es lo que se abre (puede no existir mientras está cerrado).
 */
export function useOverlay(open: boolean, onClose: () => void, box: RefObject<HTMLElement | null>): void {
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })
  useEffect(() => {
    if (!open) return
    const el = box.current
    const before = document.activeElement
    el?.querySelector<HTMLElement>(FIRST)?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current() }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      // Si el foco ya está en otro lado (tocaron otra cosa), no se le quita.
      const now = document.activeElement
      if (before instanceof HTMLElement && before.isConnected && (!now || now === document.body || el?.contains(now))) before.focus({ preventScroll: true })
    }
  }, [open, box])
}
