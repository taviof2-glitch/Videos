import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useHere } from './from'
import { CalendarPlus, FileText, Minus, Plus, Search } from 'lucide-react'
import { useCan } from './actor'
import { useOverlay } from './useOverlay'

// Solo en las pantallas del día: en las listas (traen su propio botón de agregar) y donde se trabaja no hace falta.
const SHOW = /^\/(balance|deudas|obras|mas|plan|corte)?\/?$/

/** Botón «+» de la cabecera, junto a la lupa: desde las pantallas del día, un toque abre venta, gasto, cotización o cita. */
export default function Fab() {
  const { pathname } = useLocation()
  const here = useHere()
  const can = useCan()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const navigate = useNavigate()
  useEffect(() => setOpen(false), [pathname])
  const menu = useRef<HTMLDivElement>(null)
  useOverlay(open, () => setOpen(false), menu)
  if (!SHOW.test(pathname)) return null
  const acts = [
    { to: '/venta/nueva', label: 'Venta', icon: Plus, tone: 'c-sale' },
    ...(can('expenses') ? [{ to: '/gasto/nuevo', label: 'Gasto', icon: Minus, tone: 'c-expense' }] : []),
    { to: '/cotizador', label: 'Cotización', icon: FileText, tone: 'c-quote' },
    { to: '/agenda?nueva=1', label: 'Cita', icon: CalendarPlus, tone: 'c-date' },
  ]
  return (
    <>
      <div className={`fab ${open ? 'open' : ''}`}>
        <button type="button" className="fab-btn" aria-expanded={open} aria-label={open ? 'Cerrar' : 'Registrar algo rápido'} onClick={() => setOpen(!open)}><Plus aria-hidden strokeWidth={2.6} /></button>
        {open && (
          <div className="fab-menu" ref={menu}>
            <form className="fab-search" role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) { navigate(`/buscar?q=${encodeURIComponent(q.trim())}`); setQ(''); setOpen(false) } }}>
              <Search aria-hidden />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente, obra, folio…" aria-label="Buscar" enterKeyHint="search" />
            </form>
            {acts.map((a, i) => (
              <Link key={a.to} to={a.to} state={here} className={`fab-item ${a.tone}`} style={{ animationDelay: `${(i + 1) * 35}ms` }}>
                <span>{a.label}</span><i><a.icon aria-hidden strokeWidth={2.4} /></i>
              </Link>
            ))}
          </div>
        )}
      </div>
      {open && <button type="button" className="fab-veil" aria-label="Cerrar" onClick={() => setOpen(false)} />}
    </>
  )
}
