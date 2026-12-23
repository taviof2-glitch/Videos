import { useEffect, useRef, type ReactNode } from 'react'

/** Los tipos de un trabajo con su dibujo, en un solo renglón que se desliza; el elegido queda a la vista. */
export default function Tarjetas<T extends string>({ label, items, v, on }: { label: string; items: [T, string, ReactNode][]; v: T; on: (v: T) => void }) {
  const fila = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const f = fila.current, x = f?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (f && x) f.scrollLeft = x.offsetLeft - f.offsetLeft - (f.clientWidth - x.offsetWidth) / 2
  }, [v])
  return (
    <div className="tapiz-grid" role="group" aria-label={label} ref={fila}>
      {items.map(([k, n, dibujo]) => <button key={k} type="button" className={`tapiz-card ${v === k ? 'on' : ''}`} aria-pressed={v === k} onClick={() => on(k)}>{dibujo}<span>{n}</span></button>)}
    </div>
  )
}
