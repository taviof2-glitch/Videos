import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { getBigText, getThemePref, setBigText, setThemePref, getSimple, setSimple, SIMPLE_ROUTES } from '../ui/theme'
import { Link } from 'react-router-dom'
import { backupFileName, exportBackup, importBackup, lastBackupAt, markBackupDone } from '../data/backup'
import type { Business } from '../data/types'
import { restoreBlocked, useSyncStatus } from '../sync/runner'
import { formatDateTime } from '../ui/forms'
import { useActor, useCan } from '../ui/actor'
import CloudBackups from '../ui/CloudBackups'
import { InstallCard } from '../ui/install'
import { downloadBlob, shareFile } from '../ui/share'
import { Box, CookingPot, Scissors, Home as HomeIcon, Wrench, Boxes, CalendarClock, ChartLine, Hammer, FileText, Inbox, Package, ShoppingBag, ShoppingCart, Store, Tag, Truck, Users, Zap, CalendarDays, Images, Wallet, Megaphone, CalendarRange, PackageSearch, LayoutDashboard, PiggyBank, HardHat, UserCog, type LucideIcon, Trash2, ReceiptText, Clock } from 'lucide-react'

type Need = 'owner' | 'ai' | 'expenses' | 'inventory' | 'balance'
type Item = { to: string; label: string; hint?: string; icon: LucideIcon; need?: Need }
/** El menú en grupos, con nombres que no se confunden entre sí. */
const USED_KEY = 'houselite-menu-usadas'
const MENU: { title: string; color: string; items: Item[] }[] = [
  { title: 'Clientes y ventas', color: '#0a84ff', items: [
    { to: '/clientes', label: 'Clientes', icon: Users },
    { to: '/cotizaciones', label: 'Cotizaciones', icon: FileText },
    { to: '/ventas', label: 'Ventas', hint: 'todas las anotadas', icon: ReceiptText, need: 'balance' },
    { to: '/pedidos', label: 'Pedidos', hint: 'del catálogo', icon: Inbox },
    { to: '/campanas', label: 'Campañas', hint: 'mensajes de temporada', icon: Megaphone },
    { to: '/galeria', label: 'Galería', hint: 'trabajos terminados', icon: Images },
    { to: '/catalogo', label: 'Catálogo en línea', icon: ShoppingBag, need: 'owner' },
  ] },
  { title: 'Cotizar y diseñar', color: '#ff9500', items: [
    { to: '/cotizador', label: 'Cotizador', hint: 'un mueble', icon: Zap },
    { to: '/casa', label: 'Cotizar una casa', hint: 'toda la visita', icon: HomeIcon },
    { to: '/plano', label: 'Plano del cuarto', icon: LayoutDashboard },
    { to: '/disenar', label: 'Diseñar mueble 3D', icon: Box },
    { to: '/cocina-3d', label: 'Cocina en 3D', icon: CookingPot },
    { to: '/cortes', label: 'Lista de cortes', hint: 'para el proveedor', icon: Scissors },
  ] },
  { title: 'Obras y taller', color: '#5856d6', items: [
    { to: '/obras', label: 'Obras', icon: Hammer },
    { to: '/agenda', label: 'Agenda', icon: CalendarDays },
    { to: '/modo-taller', label: 'Modo taller', hint: 'pantalla grande', icon: HardHat },
    { to: '/plan', label: 'Plan de la semana', icon: CalendarRange },
    { to: '/herramientas', label: 'Herramientas', hint: 'calculadoras y nivel', icon: Wrench },
  ] },
  { title: 'Material y compras', color: '#a2845e', items: [
    { to: '/material', label: 'Material del taller', hint: 'hojas, herrajes, retazos', icon: Boxes, need: 'inventory' },
    { to: '/material-necesario', label: 'Qué comprar', hint: 'para las obras', icon: PackageSearch, need: 'inventory' },
    { to: '/compras', label: 'Compras', icon: ShoppingCart, need: 'expenses' },
    { to: '/proveedores', label: 'Proveedores', icon: Truck, need: 'expenses' },
    { to: '/inventario', label: 'Inventario', hint: 'productos que vendes', icon: Package },
  ] },
  { title: 'Dinero', color: '#34c759', items: [
    { to: '/mi-dinero', label: 'Mi dinero', hint: 'tu sueldo y tus gastos', icon: PiggyBank, need: 'owner' },
    { to: '/corte', label: 'Corte de caja', hint: 'y meta del mes', icon: Wallet, need: 'balance' },
    { to: '/pagos', label: 'Pagos fijos', hint: 'renta, luz, sueldos', icon: CalendarClock, need: 'expenses' },
    { to: '/estadisticas', label: 'Estadísticas', icon: ChartLine, need: 'balance' },
  ] },
  { title: 'Ajustes', color: '#8e8e93', items: [
    { to: '/negocio', label: 'Datos del negocio', hint: 'y precios del cotizador', icon: Tag, need: 'owner' },
    { to: '/horas', label: 'Horas del equipo', hint: 'entrada, salida y pago por hora', icon: Clock, need: 'owner' },
    { to: '/empleados', label: 'Empleados', hint: 'quién entra y qué ve', icon: UserCog, need: 'owner' },
    { to: '/negocios', label: 'Mis negocios', icon: Store },
    { to: '/papelera', label: 'Papelera', hint: 'recuperar lo borrado y ver últimos cambios', icon: Trash2 },
  ] },
]

/** Más: accesos y copia de seguridad (exportar / importar). */
export default function More({ business }: { business: Business }) {
  const last = useLiveQuery(async () => (await lastBackupAt()) ?? null, [])
  const persisted = useLiveQuery(async () => (await navigator.storage?.persisted?.()) ?? null, [])
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const [pending, setPending] = useState<{ name: string; text: string }>()
  const [busy, setBusy] = useState(false)
  const [find, setFind] = useState('')
  const [used] = useState<Record<string, number>>(() => { try { return JSON.parse(localStorage.getItem(USED_KEY) ?? '{}') as Record<string, number> } catch { return {} } })
  const [theme, setTheme] = useState(getThemePref)
  const [big, setBig] = useState(getBigText)
  const [simple, setSimpleOn] = useState(getSimple)
  const [showAll, setShowAll] = useState(false)
  const short = simple && !showAll && !find
  const sync = useSyncStatus()
  const isOwner = useActor().role === 'owner'
  const can = useCan()

  async function exportNow() {
    setBusy(true)
    setMessage(undefined)
    try {
      const file = await exportBackup()
      const saved = await downloadBlob(new Blob([JSON.stringify(file)], { type: 'application/json' }), backupFileName(file.exportedAt))
      if (saved) await markBackupDone(file.exportedAt)
      setMessage(saved ? { ok: true, text: 'Copia descargada. Guárdala en un lugar seguro (tu correo, Drive o la computadora).' } : { ok: false, text: 'No se guardó el archivo. Cuando quieras, vuelve a intentarlo.' })
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'No se pudo crear la copia' })
    }
    setBusy(false)
  }

  /** La misma copia, por el menú de compartir del teléfono (correo, Drive, WhatsApp contigo mismo). Va como .txt porque así la aceptan todos. */
  async function sendCopy() {
    setBusy(true)
    setMessage(undefined)
    try {
      const data = await exportBackup()
      const file = new File([JSON.stringify(data)], backupFileName(data.exportedAt).replace(/\.json$/, '.txt'), { type: 'text/plain' })
      if (typeof navigator.canShare !== 'function' || !navigator.canShare({ files: [file] })) throw new Error('Este teléfono no deja mandar archivos desde aquí. Usa «Descargar copia» y súbela tú a tu correo o Drive.')
      await shareFile(file, 'Copia de Houselite', `Copia de seguridad del ${data.exportedAt.slice(0, 10)}`)
      await markBackupDone(data.exportedAt)
      setMessage({ ok: true, text: 'Listo. Si la mandaste a tu correo o a Drive, ahí queda guardada fuera del teléfono.' })
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'No se pudo mandar la copia' })
    }
    setBusy(false)
  }

  async function pick(file: File | undefined) {
    setMessage(undefined)
    if (!file) return
    setPending({ name: file.name, text: await file.text() })
  }

  async function confirmImport() {
    if (!pending) return
    setBusy(true)
    try {
      const s = await importBackup(pending.text)
      const n = (c: number, one: string, many: string) => `${c} ${c === 1 ? one : many}`
      setMessage({ ok: true, text: `Copia restaurada: ${n(s.products, 'producto', 'productos')}, ${n(s.contacts, 'contacto', 'contactos')} y ${n(s.movements, 'movimiento', 'movimientos')}.` })
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'No se pudo restaurar la copia' })
    }
    setPending(undefined)
    setBusy(false)
  }

  const allowed = (it: Item) => !it.need || (it.need === 'owner' ? isOwner : it.need === 'ai' ? can('balance') && import.meta.env.VITE_SYNC !== 'off' : can(it.need))
  const plain = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const hit = (it: Item) => !find.trim() || plain(`${it.label} ${it.hint ?? ''}`).includes(plain(find.trim()))
  const top = MENU.flatMap((g) => g.items.filter(allowed).map((it) => ({ it, color: g.color, n: used[it.to] ?? 0 }))).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 6)
  const bump = (to: string) => { try { localStorage.setItem(USED_KEY, JSON.stringify({ ...used, [to]: (used[to] ?? 0) + 1 })) } catch { /* sin espacio */ } }

  return (
    <>
      <h1>Más</h1>

      <section className="card">
        <h2>{business.name}</h2>
        <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Buscar en el menú…" aria-label="Buscar en el menú" />
        {!find && !short && top.length >= 3 && (
          <div className="menu-group">
            <h3>Tus más usadas</h3>
            <div className="grid even">{top.map(({ it, color }) => <Link key={it.to} to={it.to} className="module" onClick={() => bump(it.to)}><i className="mod-ic" style={{ background: color }}><it.icon aria-hidden strokeWidth={2.1} /></i><span>{it.label}</span></Link>)}</div>
          </div>
        )}
        {find && !MENU.some((g) => g.items.some((it) => allowed(it) && hit(it))) && <p className="muted">No hay nada con «{find}».</p>}
        {short && (
          <div className="menu-group">
            <h3>Lo de diario</h3>
            <div className="grid even">{MENU.flatMap((g) => g.items.filter((it) => SIMPLE_ROUTES.includes(it.to) && allowed(it)).map((it) => ({ it, color: g.color }))).sort((a, b) => SIMPLE_ROUTES.indexOf(a.it.to) - SIMPLE_ROUTES.indexOf(b.it.to)).map(({ it, color }) => <Link key={it.to} to={it.to} className="module" onClick={() => bump(it.to)}><i className="mod-ic" style={{ background: color }}><it.icon aria-hidden strokeWidth={2.1} /></i><span>{it.label}</span></Link>)}</div>
            <button type="button" className="btn ghost" onClick={() => setShowAll(true)}>Ver todo el menú</button>
          </div>
        )}
        {!short && simple && !find && <button type="button" className="link" onClick={() => setShowAll(false)}>← Solo lo de diario</button>}
        {!short && MENU.map((g) => {
          const items = g.items.filter((it) => allowed(it) && hit(it))
          return items.length ? (
            <div key={g.title} className="menu-group">
              <h3>{g.title}</h3>
              <div className="grid even">{items.map((it) => <Link key={it.to} to={it.to} className="module" onClick={() => bump(it.to)}><i className="mod-ic" style={{ background: g.color }}><it.icon aria-hidden strokeWidth={2.1} /></i><span>{it.label}{it.hint && <small>{it.hint}</small>}</span></Link>)}</div>
            </div>
          ) : null
        })}
      </section>

      <section className="card">
        <h2>Apariencia</h2>
        <div className="seg three" role="tablist" aria-label="Apariencia">
          {([['auto', 'Automática'], ['light', 'Clara'], ['dark', 'Oscura']] as const).map(([v, label]) => <button key={v} type="button" role="tab" aria-selected={theme === v} onClick={() => { setThemePref(v); setTheme(v) }}>{label}</button>)}
        </div>
        <small className="muted">Automática: se pone oscura cuando tu teléfono está en modo noche.</small>
        <label className="check"><input type="checkbox" checked={big} onChange={(e) => { setBigText(e.target.checked); setBig(e.target.checked) }} /><span>Letra grande (para el taller)</span></label>
        <label className="check"><input type="checkbox" checked={simple} onChange={(e) => { setSimple(e.target.checked); setSimpleOn(e.target.checked); setShowAll(false) }} /><span>Modo sencillo <small className="muted">· en este teléfono solo sale lo de diario: cotizar, obras, clientes, agenda y qué comprar</small></span></label>
      </section>

      <InstallCard />

      {isOwner && sync.available && (
        <section className="card">
          <h2>Cuenta y nube</h2>
          <p className="muted">
            {sync.link ? `Conectado a ${sync.link.email}. Tus datos se guardan también en la nube.` : 'Crea una cuenta para guardar tus datos en la nube y usarlos en el aparato del mostrador.'}
          </p>
          <Link to="/cuenta" className="btn ghost">{sync.link ? 'Ver cuenta' : 'Entrar o crear cuenta'}</Link>
        </section>
      )}

      {isOwner && (
        <>
      <details className="card fold-card">
        <summary><h2>Copia de seguridad</h2></summary>
        <p className="muted">
          {sync.link
            ? 'Además de la nube, puedes descargar una copia para guardarla tú.'
            : 'Tus datos viven solo en este dispositivo. Si borras los datos del navegador o cambias de teléfono, se pierden: descarga una copia con frecuencia.'}
        </p>
        <p>
          Última copia: <strong>{last === undefined ? '…' : last ? formatDateTime(last) : 'nunca'}</strong>
          {persisted === false && <small className="muted"> · El navegador podría borrar los datos si falta espacio.</small>}
        </p>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void exportNow()}>Descargar copia</button>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => void sendCopy()}>Mandar copia a mi correo o Drive</button>
      </details>

      {sync.link && <CloudBackups businessId={business.id} />}

      <details className="card form fold-card">
        <summary><h2>Restaurar una copia</h2></summary>
        <p className="muted">Reemplaza <strong>todo</strong> lo que hay ahora en este dispositivo por el contenido de la copia.</p>
        {restoreBlocked() ? (
          <p className="warn">Con la cuenta conectada no se puede restaurar una copia (borraría datos que ya están en la nube). Si de verdad lo necesitas, cierra sesión primero.</p>
        ) : pending ? (
          <div className="confirm">
            <p>¿Restaurar <strong>{pending.name}</strong>? Se borrarán los datos actuales. Si dudas, cancela y descarga primero una copia de lo de hoy.</p>
            <div className="quick">
              <button type="button" className="btn ghost" onClick={() => setPending(undefined)}>Cancelar</button>
              <button type="button" className="btn expense" disabled={busy} onClick={() => void confirmImport()}>Sí, restaurar</button>
            </div>
          </div>
        ) : (
          <label className="btn ghost file-btn">
            Elegir archivo de copia…
            <input type="file" accept="application/json,.json,.txt,text/plain" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
          </label>
        )}
      </details>

        </>
      )}

      {message && <p className={message.ok ? 'success' : 'error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
    </>
  )
}
