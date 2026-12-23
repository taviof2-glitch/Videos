import ClashNote from './ClashNote'
import { Suspense, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigationType, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { listBusinesses } from '../data/business'
import { lock } from '../data/team'
import { PHASE_TEXT, useSyncStatus, type SyncPhase } from '../sync/runner'
import { useActor, useCan } from './actor'
import defaultLogo from '../assets/houselite-logo.webp'
import { ChevronDown, ChevronLeft, Lock, Search, Sparkles } from 'lucide-react'
import { groupOf, nameOf } from './where'
import { bumpMenuUse, menuAllowed, readMenuUse, topMenu } from './menuUse'
import { SIMPLE_ROUTES } from './theme'
import { useWide } from './useWide'
import TabIcon, { type TabIconName } from './TabIcon'
import Fab from './Fab'
import TimerAlerts from './TimerAlerts'
import { ErrorBoundary } from './lazyPage'

const TABS: { to: string; label: string; icon: TabIconName }[] = [
  { to: '/', label: 'Inicio', icon: 'inicio' },
  { to: '/balance', label: 'Balance', icon: 'balance' },
  { to: '/deudas', label: 'Deudas', icon: 'deudas' },
  { to: '/cotizador', label: 'Cotizador', icon: 'cotizador' },
  { to: '/mas', label: 'Más', icon: 'mas' },
]

/** Accesos directos del riel en computadora: lo que más usas; mientras no haya cuenta, lo de diario. */
const RAIL_FILL = [...SIMPLE_ROUTES, '/plan', '/modo-taller']
const RAIL_SKIP = TABS.map((t) => t.to)
const RAIL_COUNT = 8

/** El estado de la nube en pocas letras, para la cabecera del teléfono (el texto completo queda en la etiqueta). */
const PHASE_SHORT: Partial<Record<SyncPhase, string>> = { syncing: 'Subiendo…', offline: 'Sin red', error: 'Error', 'signed-out': 'Entrar' }

/**
 * `keep`: pantallas que no se desmontan al salir (ruta → pantalla). Se esconden y, al regresar, siguen como las dejaste.
 * Su `<Route>` debe quedar vacío; aquí se dibujan.
 */
export default function Layout({ businessName, businessId, logo, keep = {} }: { businessName: string; businessId: string; logo?: string; keep?: Record<string, ReactNode> }) {
  const [seen, setSeen] = useState<string[]>([])
  const sync = useSyncStatus()
  const actor = useActor()
  const can = useCan()
  // El logo y el nombre llevan a Inicio. Cambiar de negocio solo se ofrece al dueño cuando hay más de uno en este teléfono.
  const many = (useLiveQuery(() => listBusinesses(), [])?.length ?? 0) > 1 && actor.role === 'owner'
  const tabs = TABS.filter((t) => t.to !== '/balance' || can('balance'))
  // El asistente va en medio de la barra, resaltado (si se puede usar en esta app y con estos permisos).
  const assistant = can('balance') && import.meta.env.VITE_SYNC !== 'off'
  const half = Math.ceil(tabs.length / 2)
  // «/cotizador/» es la misma pantalla que «/cotizador».
  const pathname = useLocation().pathname.replace(/(.)\/+$/, '$1')
  const navigate = useNavigate() // quien entra empieza en Inicio, no en la pantalla de la persona anterior
  // Pantallas que viven dentro de «Más»: arriba se dice en qué grupo estás y un toque te regresa al menú.
  const group = groupOf(pathname)
  if (pathname in keep && !seen.includes(pathname)) setSeen([...seen, pathname])
  // Se cuentan al abrir la app, para que no cambien de lugar mientras trabajas.
  const wide = useWide()
  const [used] = useState(readMenuUse)
  const rail = wide ? topMenu(used, { allowed: (it) => menuAllowed(it, actor.role === 'owner', can), count: RAIL_COUNT, fill: RAIL_FILL, skip: RAIL_SKIP }) : []
  const inRail = rail.some(({ it }) => pathname === it.to || pathname.startsWith(`${it.to}/`))
  const tab = (t: (typeof TABS)[number]) => (
    <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => (isActive || (t.to === '/mas' && !!group && !inRail) ? 'tab active' : 'tab')}>
      <TabIcon name={t.icon} />
      <span>{t.label}</span>
    </NavLink>
  )
  const text = sync.link ? PHASE_TEXT[sync.phase] : undefined
  const short = PHASE_SHORT[sync.phase]
  const pending = sync.pending > 0 && sync.phase !== 'syncing' && sync.phase !== 'idle' ? ` · ${sync.pending}` : ''
  // Hacia dónde entra la pantalla nueva: una pestaña sube suave; entrar a un detalle llega por la derecha; regresar, por la izquierda.
  const navType = useNavigationType()
  const last = useRef({ path: pathname, dir: 'tab' })
  const scrolls = useRef(new Map<string, number>())
  if (last.current.path !== pathname) {
    scrolls.current.set(last.current.path, window.scrollY)
    const isTab = pathname === '/asistente' || TABS.some((t) => t.to === pathname)
    last.current = { path: pathname, dir: isTab ? 'tab' : navType === 'POP' ? 'back' : 'fwd' }
  }
  // Una pantalla nueva abre arriba. Al regresar (o en las pantallas que no se desmontan) se vuelve a donde estabas.
  useLayoutEffect(() => {
    const back = navType === 'POP' || pathname in keep
    window.scrollTo(0, back ? scrolls.current.get(pathname) ?? 0 : 0)
  }, [pathname]) // eslint-disable-line react-hooks/exhaustive-deps
  // El título de la pestaña del navegador dice en qué pantalla estás. Se vuelve a leer un poco después: algunas ponen su título al llegar los datos.
  useEffect(() => {
    const put = () => {
      // Las pantallas que no se desmontan siguen ahí, escondidas: su título no cuenta.
      const h = [...document.querySelectorAll('main h1')].find((el) => !el.closest('[hidden]'))?.textContent?.trim() || nameOf(pathname)
      document.title = h ? `${h} · Houselite` : 'Houselite'
    }
    put()
    const t = setTimeout(put, 600)
    return () => clearTimeout(t)
  }, [pathname])
  return (
    <div className="shell">
      <header className={actor.id ? 'topbar with-who' : 'topbar'}>
        <Link to="/" className="brand-mark" aria-label={`${businessName}: ir a Inicio`}>
          <img src={logo || defaultLogo} alt="" />
        </Link>
        <div className="topbar-id">
          {many ? (
            <Link to="/negocios" className="biz-switch" aria-label={`${businessName}: cambiar de negocio`}>
              <span>{actor.id ? actor.name : businessName}</span> <ChevronDown aria-hidden size={16} strokeWidth={2.25} />
            </Link>
          ) : (
            <Link to="/" className="biz-switch" tabIndex={-1} aria-hidden>
              <span>{actor.id ? actor.name : businessName}</span>
            </Link>
          )}
          {actor.id && <small>{actor.role === 'owner' ? 'Dueño' : 'Empleado'}</small>}
        </div>
        {text && (
          <Link to="/cuenta" className={`sync-pill ${sync.phase}`} title="Cuenta y nube" aria-label={`Nube: ${text}${pending}`}>
            <span aria-hidden className="dot" />
            <span className="txt" aria-hidden>{short ? <><span className="long">{text}</span><span className="short">{short}</span></> : text}{pending && <span className="n">{pending}</span>}</span>
          </Link>
        )}
        <Fab />
        <Link to="/buscar" className="search-btn" aria-label="Buscar"><Search aria-hidden size={18} strokeWidth={2.25} /></Link>
        {actor.id && (
          <button type="button" className="who" onClick={() => { navigate('/'); void lock(businessId) }} aria-label="Cambiar de usuario">
            <Lock aria-hidden size={14} strokeWidth={2.25} /> <span className="lbl">Cambiar</span>
          </button>
        )}
      </header>
      <main className={`content enter-${last.current.dir}`}>
        {group && <Link to="/mas" className="crumb"><ChevronLeft aria-hidden size={16} strokeWidth={2.5} />Más <span aria-hidden>·</span> {group}</Link>}
        <ClashNote />
        {/* Si una pantalla truena, el aviso sale aquí adentro: la cabecera y la barra de abajo siguen sirviendo. */}
        <ErrorBoundary path={pathname}>
          <Suspense fallback={<p className="loading" role="status">Cargando…</p>}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
        {seen.map((p) => (
          <div key={p} className="keep" hidden={p !== pathname}>
            <ErrorBoundary path={pathname}>
              <Suspense fallback={<p className="loading" role="status">Cargando…</p>}>{keep[p]}</Suspense>
            </ErrorBoundary>
          </div>
        ))}
      </main>
      <TimerAlerts />
      <nav className="tabbar" aria-label="Navegación principal" style={{ '--tabs': tabs.length + (assistant ? 1 : 0) } as CSSProperties}>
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
        {rail.length > 0 && (
          <div className="rail-more" role="group" aria-label="Accesos directos">
            {rail.map(({ it }) => <NavLink key={it.to} to={it.to} onClick={() => bumpMenuUse(it.to)}><it.icon aria-hidden strokeWidth={2} />{it.label}</NavLink>)}
          </div>
        )}
      </nav>
    </div>
  )
}
