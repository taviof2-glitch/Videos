import { useMemo } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Box } from 'lucide-react'
import type { Business, Quote } from '../data/types'
import { mueblesDe } from '../data/furnitureEdit'
import { muebles3D } from './muebles3D'
import { dudasDe } from './piezas'

/** «Editar en 3D» de cada mueble de la cotización o de su obra. Con varios van plegados; el que todavía no se puede dice por qué. */
export default function Editar3D({ business, quote, from }: { business: Business; quote: Quote | undefined; /** A dónde regresar, si no es esta misma dirección. */ from?: string }) {
  const { pathname, search } = useLocation()
  const todos = useMemo(() => (quote ? muebles3D(quote, business) : []), [quote, business])
  if (!quote || !todos.length) return null
  const van = todos.flatMap((m) => ('slot' in m ? [m] : [])), no = new Map<string, string[]>()
  for (const m of todos) if ('no' in m) no.set(m.no, [...(no.get(m.no) ?? []), m.nombre])
  // Lo que se supuso de una foto y nadie ha confirmado: se dice donde se manda y donde se corta.
  const dudas = mueblesDe(quote).map((m) => ({ ...m, que: [...new Set(dudasDe(m.base).map((d) => d.que))] })).filter((m) => m.que.length)
  const aviso = dudas.length > 0 && <div className="note-box warn" role="note">Falta confirmar en el 3D antes de mandar o cortar:{dudas.map((m) => <div key={m.slot}>{todos.length > 1 && <strong>{m.nombre}</strong>}<ul className="warn-list">{m.que.map((t) => <li key={t}>{t}</li>)}</ul></div>)}</div>
  const boton = (m: (typeof van)[number], solo: boolean) => (
    <Link key={m.slot} to={`${m.ruta ?? '/disenar'}?q=${quote.id}&pieza=${m.slot}`} state={{ from: from ?? pathname + search }} className="btn ghost" aria-label={`Editar en 3D: ${m.nombre}`}><Box size={18} aria-hidden /> {solo ? 'Editar en 3D' : m.nombre}</Link>
  )
  const porque = [...no].map(([t, n]) => <small key={t} className="muted">{[...new Set(n)].join(', ')}: {t}</small>)
  if (van.length + no.size <= 1) return <>{aviso}{van.map((m) => boton(m, true))}{porque}</>
  return (
    <>{aviso}<details className="more-fold">
      <summary>Editar en 3D ({todos.length} muebles)</summary>
      <div className="more-fold-body">{van.map((m) => boton(m, false))}{porque}</div>
    </details></>
  )
}
