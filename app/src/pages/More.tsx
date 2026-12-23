import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type KeyboardEvent } from 'react'
import { getBigText, getThemePref, setBigText, setThemePref, getSimple, setSimple, SIMPLE_ROUTES, type ThemePref } from '../ui/theme'
import { Link } from 'react-router-dom'
import { backupFileName, exportBackup, importBackup, lastBackupAt, markBackupDone } from '../data/backup'
import type { Business } from '../data/types'
import { restoreBlocked, useSyncStatus } from '../sync/runner'
import { formatDateTime } from '../ui/forms'
import { useActor, useCan } from '../ui/actor'
import CloudBackups from '../ui/CloudBackups'
import { InstallCard } from '../ui/install'
import { downloadBlob, shareFile } from '../ui/share'
import { MENU, type MenuItem as Item } from '../ui/menu'
import { bumpMenuUse, menuAllowed, readMenuUse, topMenu } from '../ui/menuUse'
import { ArchiveRestore, CloudCheck, HardDriveDownload, SunMoon, type LucideIcon } from 'lucide-react'
const THEMES = [['auto', 'Automática'], ['light', 'Clara'], ['dark', 'Oscura']] as const
const listed = new Intl.ListFormat('es', { type: 'conjunction' })

/** Va a una tarjeta de esta misma pantalla y, si está plegada, la abre. */
function openCard(id: string) {
  const el = document.getElementById(id)
  if (el instanceof HTMLDetailsElement) el.open = true
  el?.scrollIntoView({ block: 'start' })
  el?.querySelector<HTMLElement>('summary, button, a, input')?.focus({ preventScroll: true })
}

/** Más: accesos y copia de seguridad (exportar / importar). */
export default function More({ business }: { business: Business }) {
  const last = useLiveQuery(async () => (await lastBackupAt()) ?? null, [])
  const persisted = useLiveQuery(async () => (await navigator.storage?.persisted?.()) ?? null, [])
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const [pending, setPending] = useState<{ name: string; text: string }>()
  const [busy, setBusy] = useState(false)
  const [find, setFind] = useState('')
  const [used] = useState(readMenuUse)
  const [theme, setTheme] = useState(getThemePref)
  const [big, setBig] = useState(getBigText)
  const [simple, setSimpleOn] = useState(getSimple)
  const [showAll, setShowAll] = useState(false)
  const short = simple && !showAll && !find
  const sync = useSyncStatus()
  // La sesión caducó pero el negocio sigue conectado: nada sube hasta volver a entrar.
  const signedOut = !!sync.link && sync.phase === 'signed-out'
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

  const allowed = (it: Item) => menuAllowed(it, isOwner, can)
  const plain = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const words = plain(find).split(/\s+/).filter(Boolean)
  const hit = (it: Pick<Item, 'label' | 'hint' | 'keywords'>) => { const all = plain(`${it.label} ${it.hint ?? ''} ${it.keywords ?? ''}`); return words.every((w) => all.includes(w)) }
  // Lo que no es pantalla sino una tarjeta de aquí abajo: también se encuentra con el buscador.
  const cards: { id: string; label: string; keywords: string; icon: LucideIcon; show: boolean }[] = [
    { id: 'mas-apariencia', label: 'Apariencia', keywords: 'tema oscuro claro noche letra grande modo sencillo', icon: SunMoon, show: true },
    { id: 'mas-nube', label: 'Cuenta y nube', keywords: 'correo contraseña sesión entrar sincronizar', icon: CloudCheck, show: isOwner && sync.available },
    { id: 'mas-copia', label: 'Copia de seguridad', keywords: 'respaldo backup guardar descargar drive', icon: HardDriveDownload, show: isOwner },
    { id: 'mas-restaurar', label: 'Restaurar una copia', keywords: 'respaldo backup recuperar', icon: ArchiveRestore, show: isOwner },
  ]
  const foundCards = words.length ? cards.filter((c) => c.show && hit(c)) : []
  const daily = MENU.flatMap((g) => g.items.filter((it) => SIMPLE_ROUTES.includes(it.to) && allowed(it)).map((it) => ({ it, color: g.color }))).sort((a, b) => SIMPLE_ROUTES.indexOf(a.it.to) - SIMPLE_ROUTES.indexOf(b.it.to))
  const top = topMenu(used, { allowed })

  const chooseTheme = (v: ThemePref) => { setThemePref(v); setTheme(v) }
  /** Con teclado, las flechas cambian la opción, como en cualquier grupo de «elige una». */
  function themeKeys(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const i = (THEMES.findIndex(([v]) => v === theme) + step + THEMES.length) % THEMES.length
    chooseTheme(THEMES[i][0])
    ;(e.currentTarget.children[i] as HTMLElement).focus()
  }

  return (
    <>
      <h1>Más</h1>

      <section className="card">
        <h2>{business.name}</h2>
        <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Buscar en el menú…" aria-label="Buscar en el menú" />
        {!find && !short && top.length >= 3 && (
          <div className="menu-group">
            <h3>Tus más usadas</h3>
            <div className="grid even">{top.map(({ it, color }) => <Link key={it.to} to={it.to} className="module" onClick={() => bumpMenuUse(it.to)}><i className={`mod-ic ${color}`}><it.icon aria-hidden strokeWidth={2.1} /></i><span>{it.label}</span></Link>)}</div>
          </div>
        )}
        {words.length > 0 && !foundCards.length && !MENU.some((g) => g.items.some((it) => allowed(it) && hit(it))) && <p className="empty-line">No hay nada con «{find}».</p>}
        {short && (
          <div className="menu-group">
            <h3>Lo de diario</h3>
            <div className="grid even">{daily.map(({ it, color }) => <Link key={it.to} to={it.to} className="module" onClick={() => bumpMenuUse(it.to)}><i className={`mod-ic ${color}`}><it.icon aria-hidden strokeWidth={2.1} /></i><span>{it.label}</span></Link>)}</div>
            <button type="button" className="btn ghost" onClick={() => setShowAll(true)}>Ver todo el menú</button>
          </div>
        )}
        {!short && simple && !find && <button type="button" className="link" onClick={() => setShowAll(false)}>← Solo lo de diario</button>}
        {!short && MENU.map((g) => {
          const items = g.items.filter((it) => allowed(it) && hit(it))
          return items.length ? (
            <div key={g.title} className="menu-group">
              <h3>{g.title}</h3>
              <div className="grid even">{items.map((it) => <Link key={it.to} to={it.to} className="module" onClick={() => bumpMenuUse(it.to)}><i className={`mod-ic ${g.color}`}><it.icon aria-hidden strokeWidth={2.1} /></i><span>{it.label}{it.hint && <small className="sr-only"> {it.hint}</small>}</span></Link>)}</div>
            </div>
          ) : null
        })}
        {foundCards.length > 0 && (
          <div className="menu-group">
            <h3>En esta pantalla</h3>
            <div className="grid even">{foundCards.map((c) => <button key={c.id} type="button" className="module" onClick={() => openCard(c.id)}><i className="mod-ic c-gray"><c.icon aria-hidden strokeWidth={2.1} /></i><span>{c.label}</span></button>)}</div>
          </div>
        )}
      </section>

      <section className="card" id="mas-apariencia">
        <h2>Apariencia</h2>
        <div className="seg three" role="radiogroup" aria-label="Apariencia" onKeyDown={themeKeys}>
          {THEMES.map(([v, label]) => <button key={v} type="button" role="radio" aria-checked={theme === v} tabIndex={theme === v ? 0 : -1} className={theme === v ? 'on' : undefined} onClick={() => chooseTheme(v)}>{label}</button>)}
        </div>
        <small className="muted">Automática: se pone oscura cuando tu teléfono está en modo noche.</small>
        <label className="check"><input type="checkbox" checked={big} onChange={(e) => { setBigText(e.target.checked); setBig(e.target.checked) }} /><span>Letra grande (para el taller)</span></label>
        <label className="check"><input type="checkbox" checked={simple} onChange={(e) => { setSimple(e.target.checked); setSimpleOn(e.target.checked); setShowAll(false) }} /><span>Modo sencillo <small className="muted">· en este teléfono solo sale lo de diario: {listed.format(daily.map(({ it }) => it.label.toLowerCase()))}</small></span></label>
      </section>

      <InstallCard />

      {isOwner && sync.available && (
        <section className="card stack tight" id="mas-nube">
          <h2>Cuenta y nube</h2>
          {signedOut ? (
            <p className="notice bad" role="status">Se cerró tu sesión: tus cambios no se están subiendo a la nube.{sync.pending > 0 && ` Hay ${sync.pending} sin subir.`}</p>
          ) : (
            <p className="muted">
              {sync.link ? `Conectado a ${sync.link.email}. Tus datos se guardan también en la nube.` : 'Crea una cuenta para guardar tus datos en la nube y usarlos en tu otro teléfono.'}
            </p>
          )}
          <Link to="/cuenta" className={signedOut ? 'btn dark' : 'btn ghost'}>{signedOut ? 'Volver a entrar' : sync.link ? 'Ver cuenta' : 'Entrar o crear cuenta'}</Link>
        </section>
      )}

      {isOwner && (
        <>
      <details className="card fold-card" id="mas-copia">
        <summary><h2>Copia de seguridad</h2></summary>
        <p className="muted">
          {sync.link
            ? 'Además de la nube, puedes descargar una copia para guardarla tú.'
            : 'Tus datos viven solo en este teléfono. Si borras los datos del navegador o cambias de teléfono, se pierden: descarga una copia con frecuencia.'}
        </p>
        <p>
          Última copia: <strong>{last === undefined ? '…' : last ? formatDateTime(last) : 'nunca'}</strong>
          {persisted === false && <small className="muted"> · El navegador podría borrar los datos si falta espacio.</small>}
        </p>
        <div className="stack">
          <button type="button" className="btn primary" disabled={busy} onClick={() => void exportNow()}>Descargar copia</button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => void sendCopy()}>Mandar copia a mi correo o Drive</button>
        </div>
      </details>

      {sync.link && !signedOut && <CloudBackups businessId={business.id} />}

      <details className="card form fold-card" id="mas-restaurar">
        <summary><h2>Restaurar una copia</h2></summary>
        <p className="muted">Reemplaza <strong>todo</strong> lo que hay ahora en este teléfono por el contenido de la copia.</p>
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
