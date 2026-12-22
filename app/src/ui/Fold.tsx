import type { ReactNode } from 'react'

/** Sección que se abre al tocarla: para lo que se usa poco y alarga la pantalla. */
export default function Fold({ title, hint, open, onToggle, children }: { title: string; hint?: string; open?: boolean; /** Para quien la abre desde un botón de fuera y necesita saber cómo quedó. */ onToggle?: (open: boolean) => void; children: ReactNode }) {
  return (
    <details className="fold" open={open} onToggle={onToggle && ((e) => onToggle(e.currentTarget.open))}>
      <summary><span>{title}</span>{hint && <small className="muted">{hint}</small>}</summary>
      <div className="fold-body">{children}</div>
    </details>
  )
}
