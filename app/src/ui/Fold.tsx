import type { ReactNode } from 'react'

/** Sección que se abre al tocarla: para lo que se usa poco y alarga la pantalla. */
export default function Fold({ title, hint, open, children }: { title: string; hint?: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="fold" open={open}>
      <summary><span>{title}</span>{hint && <small className="muted">{hint}</small>}</summary>
      <div className="fold-body">{children}</div>
    </details>
  )
}
