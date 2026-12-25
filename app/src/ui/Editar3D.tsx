import { useMemo } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Box } from 'lucide-react'
import { quoterSettings } from '../data/quoter'
import type { Business, Quote } from '../data/types'
import { muebles3D } from './muebles3D'

/** «Editar en 3D» de cada mueble de la cotización o de su obra. Con varios van plegados; el que todavía no se puede dice por qué. */
export default function Editar3D({ business, quote, abierta = false, from }: { business: Business; quote: Quote | undefined; abierta?: boolean; /** A dónde regresar, si no es esta misma dirección. */ from?: string }) {
  const { pathname, search } = useLocation()
  const todos = useMemo(() => (quote ? muebles3D(quote, quoterSettings(business).cfg, abierta) : []), [quote, business, abierta])
  if (!quote || !todos.length) return null
  const van = todos.flatMap((m) => ('slot' in m ? [m] : [])), no = new Map<string, string[]>()
  for (const m of todos) if ('no' in m) no.set(m.no, [...(no.get(m.no) ?? []), m.nombre])
  const boton = (m: (typeof van)[number], solo: boolean) => (
    <Link key={m.slot} to={`/disenar?q=${quote.id}&pieza=${m.slot}`} state={{ from: from ?? pathname + search }} className="btn ghost" aria-label={`Editar en 3D: ${m.nombre}`}><Box size={18} aria-hidden /> {solo ? 'Editar en 3D' : m.nombre}</Link>
  )
  const porque = [...no].map(([t, n]) => <small key={t} className="muted">{[...new Set(n)].join(', ')}: {t}</small>)
  if (van.length + no.size <= 1) return <>{van.map((m) => boton(m, true))}{porque}</>
  return (
    <details className="more-fold">
      <summary>Editar en 3D ({todos.length} muebles)</summary>
      <div className="more-fold-body">{van.map((m) => boton(m, false))}{porque}</div>
    </details>
  )
}
