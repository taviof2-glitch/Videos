import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { CalendarPlus, FileText, Minus, Plus } from 'lucide-react'
import { useCan } from './actor'

// Donde ya se está capturando o platicando, el botón estorba.
const HIDE = /\/(nueva|nuevo|editar|abono|comprobante)(\/|$)|^\/(asistente|cotizador|negocios|buscar|casa|disenar|plano)/

/** Botón «+» flotante: desde cualquier pantalla, un toque abre venta, gasto, cotización o cita. */
export default function Fab() {
  const { pathname } = useLocation()
  const can = useCan()
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [pathname])
  if (HIDE.test(pathname)) return null
  const acts = [
    { to: '/venta/nueva', label: 'Venta', icon: Plus, color: '#34c759' },
    ...(can('expenses') ? [{ to: '/gasto/nuevo', label: 'Gasto', icon: Minus, color: '#ff3b30' }] : []),
    { to: '/cotizador', label: 'Cotización', icon: FileText, color: '#0a84ff' },
    { to: '/agenda?nueva=1', label: 'Cita', icon: CalendarPlus, color: '#5856d6' },
  ]
  return (
    <>
      {open && <button type="button" className="fab-veil" aria-label="Cerrar" onClick={() => setOpen(false)} />}
      <div className={`fab ${open ? 'open' : ''}`}>
        {open && (
          <div className="fab-menu" role="menu">
            {acts.map((a, i) => (
              <Link key={a.to} to={a.to} role="menuitem" className="fab-item" style={{ animationDelay: `${(acts.length - 1 - i) * 35}ms` }}>
                <span>{a.label}</span><i style={{ background: a.color }}><a.icon aria-hidden strokeWidth={2.4} /></i>
              </Link>
            ))}
          </div>
        )}
        <button type="button" className="fab-btn" aria-expanded={open} aria-label={open ? 'Cerrar' : 'Registrar algo rápido'} onClick={() => setOpen(!open)}><Plus aria-hidden strokeWidth={2.6} /></button>
      </div>
    </>
  )
}
