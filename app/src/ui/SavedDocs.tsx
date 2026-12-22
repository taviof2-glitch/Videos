import type { ReactNode } from 'react'

/** Lista de cosas guardadas (planos, casas, diseños, cocinas): tocar el nombre lo abre y «Quitar» lo saca de la lista. */
export default function SavedDocs<T extends { id: string; name: string }>({ items, detail, onOpen, onRemove }: { items: T[]; detail?: (x: T) => ReactNode; onOpen: (x: T) => void; onRemove: (x: T) => void }) {
  if (!items.length) return null
  return (
    <ul className="moves saved-docs">
      {items.map((x) => (
        <li key={x.id}>
          <button type="button" className="link grow" onClick={() => onOpen(x)}>{x.name || 'Sin nombre'}{detail && <small className="muted">{detail(x)}</small>}</button>
          <button type="button" className="link danger-link" aria-label={`Quitar ${x.name || 'sin nombre'}`} onClick={() => onRemove(x)}>Quitar</button>
        </li>
      ))}
    </ul>
  )
}
