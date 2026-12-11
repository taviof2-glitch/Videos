import ClashNote from './ClashNote'
import { Suspense, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigationType } from 'react-router-dom'
import { lock } from '../data/team'
import { PHASE_TEXT, useSyncStatus } from '../sync/runner'
import { useActor, useCan } from './actor'
import defaultLogo from '../assets/houselite-logo.webp'
import { ChevronDown, ChevronLeft, Lock, Search, Sparkles } from 'lucide-react'
import { groupOf } from './where'
import TabIcon, { type TabIconName } from './TabIcon'
import Fab from './Fab'

const TABS: { to: string; label: string; icon: TabIconName }[] = [
  { to: '/', label: 'Inicio', icon: 'inicio' },
  { to: '/balance', label: 'Balance', icon: 'balance' },
  { to: '/deudas', label: 'Deudas', icon: 'deudas' },
  { to: '/cotizador', label: 'Cotizador', icon: 'cotizador' },
  { to: '/mas', label: 'Más', icon: 'mas' },
]

/**
 * `keep`: pantallas que no se desmontan al salir (ruta → pantalla). Se esconden y, al regresar, siguen como las dejaste.
 * Su `<Route>` debe quedar vacío; aquí se dibujan.
 */
export default function Layout({ businessName, businessId, logo, keep = {} }: { businessName: string; businessId: string; logo?: string; keep?: Record<string, ReactNode> }) {
  const [seen, setSeen] = useState<string[]>([])
  const sync = useSyncStatus()
  const actor = useActor()
  const can = useCan()
  const tabs = TABS.filter((t) => t.to !== '/balance' || can('balance'))
  // El asistente va en medio de la barra, resaltado (si se puede usar en esta app y con estos permisos).
  const assistant = can('balance') && import.meta.env.VITE_SYNC !== 'off'
  const half = Math.ceil(tabs.length / 2)
  const { pathname } = useLocation()
  // Pantallas que viven dentro de «Más»: arriba se dice en qué grupo estás y un toque te regresa al menú.
  const group = groupOf(pathname)
  if (pathname in keep && !seen.includes(pathname)) setSeen([...seen, pathname])
  const tab = (t: (typeof TABS)[number]) => (
    <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => (isActive || (t.to === '/mas' && !!group) ? 'tab active' : 'tab')}>
      <TabIcon name={t.icon} />
      <span>{t.label}</span>
    </NavLink>
  )
  const text = sync.link ? PHASE_TEXT[sync.phase] : undefined
  // Hacia dónde entra la pantalla nueva: una pestaña sube suave; entrar a un detalle llega por la derecha; regresar, por la izquierda.
  const navType = useNavigationType()
  const last = useRef({ path: pathname, dir: 'tab' })
  if (last.current.path !== pathname) {
    const isTab = pathname === '/asistente' || TABS.some((t) => t.to === pathname)
    last.current = { path: pathname, dir: isTab ? 'tab' : navType === 'POP' ? 'back' : 'fwd' }
  }
  return (
    <div className="shell">
      <header className="topbar">
        <Link to="/negocios" className="brand-mark" aria-label={`${businessName}: cambiar de negocio`}>
          <img src={logo || defaultLogo} alt="" />
        </Link>
        <div className="topbar-id">
          <Link to="/negocios" className="biz-switch" tabIndex={-1} aria-hidden>
            <span>{actor.id ? actor.name : businessName}</span> <ChevronDown size={16} strokeWidth={2.25} />
          </Link>
          {actor.id && <small>{actor.role === 'owner' ? 'Propietario' : 'Empleado'}</small>}
        </div>
        {text && (
          <Link to="/cuenta" className={`sync-pill ${sync.phase}`} title="Cuenta y nube">
            <span aria-hidden className="dot" />
            {text}
            {sync.pending > 0 && sync.phase !== 'syncing' && sync.phase !== 'idle' ? ` · ${sync.pending}` : ''}
          </Link>
        )}
        <Link to="/buscar" className="search-btn" aria-label="Buscar"><Search aria-hidden size={18} strokeWidth={2.25} /></Link>
        {actor.id && (
          <button type="button" className="who" onClick={() => void lock(businessId)} aria-label="Cambiar de usuario">
            <Lock aria-hidden size={14} strokeWidth={2.25} /> Cambiar
          </button>
        )}
      </header>
      <main className={`content enter-${last.current.dir}`}>
        {group && <Link to="/mas" className="crumb"><ChevronLeft aria-hidden size={16} strokeWidth={2.5} />Más <span aria-hidden>·</span> {group}</Link>}
        <ClashNote />
        <Suspense fallback={<p className="loading" role="status">Cargando…</p>}>
          <Outlet />
        </Suspense>
        {seen.map((p) => (
          <div key={p} className="keep" hidden={p !== pathname}>
            <Suspense fallback={<p className="loading" role="status">Cargando…</p>}>{keep[p]}</Suspense>
          </div>
        ))}
      </main>
      <Fab />
      <nav className="tabbar" aria-label="Navegación principal" style={{ gridTemplateColumns: `repeat(${tabs.length + (assistant ? 1 : 0)}, 1fr)` }}>
        {assistant ? tabs.slice(0, half).map(tab) : tabs.map(tab)}
        {assistant && (
          <NavLink to="/asistente" className={({ isActive }) => (isActive ? 'tab tab-ai active' : 'tab tab-ai')} aria-label="Asistente">
            <span className="ai-orb" aria-hidden>
              <i className="ai-ring" />
              <svg viewBox="184 184 656 656"><g fill="none" stroke="currentColor" strokeWidth="92" strokeLinecap="round" strokeLinejoin="round"><path d="M344 314v396M680 314v396" /><path d="M344 534l168-90 168 90" /></g></svg>
              <Sparkles className="ai-spark" strokeWidth={2.4} />
            </span>
            <span>Asistente</span>
          </NavLink>
        )}
        {assistant && tabs.slice(half).map(tab)}
      </nav>
    </div>
  )
}
