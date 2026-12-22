import { useRef, useState, type ReactNode } from 'react'
import { CircleHelp } from 'lucide-react'
import { useOverlay } from './useOverlay'

/** Ayudita «?»: un toque explica en dos renglones para qué sirve esa parte. */
export default function Hint({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const pop = useRef<HTMLSpanElement>(null)
  useOverlay(open, () => setOpen(false), pop)
  return (
    <span className="hint-tip">
      <button type="button" className="hint-btn" aria-expanded={open} aria-label={`Ayuda: ${title}`} onClick={() => setOpen(!open)}><CircleHelp aria-hidden strokeWidth={2} /></button>
      {open && <span className="hint-pop" ref={pop} role="note"><strong>{title}</strong>{children}<button type="button" className="link" onClick={() => setOpen(false)}>Entendido</button></span>}
    </span>
  )
}
