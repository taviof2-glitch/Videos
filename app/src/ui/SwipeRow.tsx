import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

/** Aviso entre filas: al abrir una, las demás se cierran. */
const OPENED = 'swipe-row-opened'

/**
 * Fila que se desliza a la izquierda para mostrar acciones (como en el correo del teléfono). El contenido sigue al dedo;
 * al soltar se queda abierta si pasó de la mitad. Un toque normal sigue abriendo la fila. Solo hay una abierta a la vez.
 * `onClose` avisa cuando vuelve a cerrarse (para desarmar un «¿Seguro?» que quedó a medias).
 */
export default function SwipeRow({ children, actions, width = 152, onClose }: { children: ReactNode; actions: ReactNode; width?: number; onClose?: () => void }) {
  const id = useId()
  const [x, setX] = useState(0)
  const open = x < 0
  useEffect(() => {
    if (!open) return
    const other = (e: Event) => { if ((e as CustomEvent<string>).detail !== id) { setX(0); onClose?.() } }
    window.addEventListener(OPENED, other)
    return () => window.removeEventListener(OPENED, other)
  }, [open, id, onClose])
  const [drag, setDrag] = useState(false)
  const start = useRef<{ x: number; y: number; base: number; lock?: 'h' | 'v' }>(undefined)
  const moved = useRef(false)
  const down = (e: React.PointerEvent) => { start.current = { x: e.clientX, y: e.clientY, base: x }; moved.current = false }
  const move = (e: React.PointerEvent) => {
    const s = start.current
    if (!s) return
    const dx = e.clientX - s.x, dy = e.clientY - s.y
    if (!s.lock) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
      s.lock = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v'
      if (s.lock === 'h') { setDrag(true); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId) }
    }
    if (s.lock !== 'h') return
    moved.current = true
    const raw = s.base + dx
    // Pasando el tope se estira con resistencia.
    setX(raw > 0 ? 0 : raw < -width ? -width - (-(raw + width)) ** 0.7 : raw)
  }
  const up = () => {
    if (start.current?.lock === 'h') {
      const stay = x < -width / 2
      setX(stay ? -width : 0)
      if (stay) window.dispatchEvent(new CustomEvent(OPENED, { detail: id }))
      else onClose?.()
    }
    start.current = undefined
    setDrag(false)
  }
  return (
    <div className={`swipe ${x < 0 ? 'opened' : ''}`}>
      <div className="swipe-acts" style={{ width }} aria-hidden={x === 0}>{actions}</div>
      <div className="swipe-body" style={{ transform: `translateX(${x}px)`, transition: drag ? 'none' : undefined }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onDragStart={(e) => e.preventDefault()}
        onClickCapture={(e) => { if (moved.current || x < 0) { e.preventDefault(); e.stopPropagation(); if (!moved.current) { setX(0); onClose?.() } moved.current = false } }}>
        {children}
      </div>
    </div>
  )
}
