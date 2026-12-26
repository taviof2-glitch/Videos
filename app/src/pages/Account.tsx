import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Business } from '../data/types'
import { accountError, type BusinessStatus } from '../sync/backend'
import { accountProblem, businessStatus, connectBusiness, PHASE_TEXT, deviceIsEmpty, downloadBusiness, myBusinesses, resendConfirmation, signIn, signOut, syncNow, useSyncStatus } from '../sync/runner'
import { currentActor } from '../data/team'
import { gadgetStatus, revokeGadget, type GadgetStatus } from '../sync/metricsFeed'
import { formatDateTime } from '../ui/forms'
import { ChevronLeft } from 'lucide-react'

/** Cuenta y sincronización (/cuenta). También se abre sin negocio, desde la bienvenida, en un aparato nuevo. */
export default function Account({ business }: { business: Business | null }) {
  const st = useSyncStatus()

  return (
    <>
      <div className="row-between">
        {/* Con negocio abierto ya hay migaja «Más · Ajustes» arriba; la flecha solo hace falta al venir de la bienvenida. */}
        {!business && <Link to="/bienvenida" className="back" aria-label="Volver"><ChevronLeft size={24} strokeWidth={2} aria-hidden /></Link>}
        <h1 className="grow">Cuenta y nube</h1>
      </div>
      {!st.available ? (
        <section className="card">
          <p>Esta versión de prueba no se conecta al servidor. Tus datos se quedan solo en este navegador.</p>
          <p className="muted">La cuenta y la sincronización funcionan en la app instalada.</p>
        </section>
      ) : !st.session ? (
        <SignInForm />
      ) : st.link ? (
        <Linked business={business} />
      ) : (
        <NotLinked business={business} />
      )}
    </>
  )
}

function SignInForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [unconfirmed, setUnconfirmed] = useState(false)
  const [info, setInfo] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setInfo('')
    setUnconfirmed(false)
    if (!email.trim()) return setError('Escribe tu correo.')
    setBusy(true)
    try {
      await signIn(email, password)
    } catch (err) {
      setError(accountError(err))
      if (/email not confirmed/i.test(err instanceof Error ? err.message : '')) setUnconfirmed(true)
    }
    setBusy(false)
  }

  async function resend() {
    setError('')
    try {
      await resendConfirmation(email)
      setInfo(`Te reenviamos el correo a ${email.trim()}.`)
    } catch (err) {
      setError(accountError(err))
    }
  }

  // No hay «Crear cuenta»: la cuenta del negocio ya existe y nadie más debe poder abrir una.
  return (
    <form className="card form" onSubmit={submit}>
      <h2>Entrar</h2>
      <p className="muted">Con la cuenta del negocio, los datos se guardan también en la nube y se comparten entre tus teléfonos.</p>
      <label>
        Correo
        <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tucorreo@ejemplo.com" />
      </label>
      <label>
        Contraseña
        <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <p className="notice bad" role="alert">{error}</p>}
      {info && <p className="notice ok" role="status">{info}</p>}
      {unconfirmed && <button type="button" className="btn ghost" onClick={() => void resend()}>Reenviar correo de confirmación</button>}
      <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Un momento…' : 'Entrar'}</button>
      <small className="hint">¿No tienes la cuenta? Pídele al dueño el correo y la contraseña del negocio.</small>
    </form>
  )
}

function NotLinked({ business }: { business: Business | null }) {
  const st = useSyncStatus()
  const [state, setState] = useState<BusinessStatus>()
  const [others, setOthers] = useState<{ businessId: string; name: string }[]>()
  const [empty, setEmpty] = useState<boolean>()
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const [s, mine, e] = await Promise.all([business ? businessStatus(business.id) : Promise.resolve(undefined), myBusinesses(), deviceIsEmpty()])
        if (!alive) return
        setState(s)
        setOthers(mine.filter((b) => b.businessId !== business?.id))
        setEmpty(e)
      } catch (err) {
        if (alive) setError(accountProblem(err))
      }
    })()
    return () => {
      alive = false
    }
  }, [business])

  async function upload() {
    if (!business) return
    setBusy(true)
    setError('')
    try {
      await connectBusiness(business.id, (done, total) => setProgress({ done, total }))
    } catch (err) {
      setError(accountProblem(err))
    }
    setBusy(false)
  }

  async function download(id: string) {
    setBusy(true)
    setError('')
    try {
      await downloadBusiness(id)
    } catch (err) {
      setError(accountProblem(err))
      setBusy(false)
    }
  }

  const loading = others === undefined && !error

  return (
    <>
      <section className="card form">
        <p>
          Sesión iniciada como <strong>{st.session?.email}</strong>.
        </p>
        {loading && <p className="muted">Consultando tu cuenta…</p>}
        {business && state === 'unclaimed' && (
          <>
            <h2>Subir mis datos</h2>
            <p>Se suben a tu cuenta todos los datos de <strong>{business.name}</strong> que hay en este aparato. Después se mantienen al día solos.</p>
            <p className="muted">Puede tardar un poco la primera vez. Si se corta, vuelve a tocar el botón: sigue donde se quedó.</p>
          </>
        )}
        {business && state === 'member' && (
          <>
            <h2>{business.name} ya está en tu cuenta</h2>
            <p className="muted">Se sube lo que falte de este aparato y queda conectado.</p>
          </>
        )}
        {business && state === 'forbidden' && <p className="notice bad" role="alert">Este negocio pertenece a otra cuenta. Entra con la cuenta con la que lo subiste.</p>}
        {business && (state === 'unclaimed' || state === 'member') && (
          <button type="button" className="btn primary" disabled={busy} onClick={() => void upload()}>
            {busy ? (progress ? `Subiendo ${progress.done} de ${progress.total}…` : 'Subiendo…') : state === 'unclaimed' ? 'Subir mis datos' : 'Conectar este aparato'}
          </button>
        )}
        {busy && progress && progress.total > 0 && <progress max={progress.total} value={progress.done} />}
        {!business && others?.length === 0 && (
          <p>Tu cuenta aún no tiene negocios. Vuelve a la bienvenida, crea tu negocio y súbelo desde <strong>Más → Cuenta y nube</strong>.</p>
        )}
        {error && <p className="notice bad" role="alert">{error}</p>}
      </section>

      {others && others.length > 0 && (
        <section className="card form">
          <h2>Negocios de tu cuenta</h2>
          {empty ? (
            <p className="muted">Descarga uno para usarlo en este teléfono.</p>
          ) : (
            <p className="muted">Este aparato ya tiene datos propios, así que no se pueden reemplazar desde aquí.</p>
          )}
          {others.map((b) => (
            <button key={b.businessId} type="button" className="btn ghost" disabled={busy || !empty} onClick={() => void download(b.businessId)}>
              Descargar {b.name || 'negocio sin nombre'}
            </button>
          ))}
        </section>
      )}

      <button type="button" className="btn danger-text" disabled={busy} onClick={() => void signOut()}>Cerrar sesión</button>
    </>
  )
}

function Linked({ business }: { business: Business | null }) {
  const st = useSyncStatus()
  const [confirmOut, setConfirmOut] = useState(false)

  return (
    <>
      <section className="card form">
        <p>
          <strong>{business?.name}</strong> está conectado a la cuenta <strong>{st.link?.email}</strong>.
        </p>
        <p>
          Estado: <strong>{PHASE_TEXT[st.phase] ?? '…'}</strong>
          {st.phase === 'syncing' && st.step && <> · {st.step}</>}
          {st.pending > 0 && <> · {st.pending === 1 ? '1 cambio sin subir' : `${st.pending} cambios sin subir`}</>}
        </p>
        <p className="muted">Última sincronización: {st.lastSyncAt ? formatDateTime(st.lastSyncAt) : 'nunca'}</p>
        {st.phase === 'offline' && <p className="muted">Puedes seguir vendiendo: los cambios se suben solos cuando vuelva el internet.</p>}
        {st.phase === 'error' && st.error && <p className="notice bad" role="alert">{st.error}</p>}
        <button type="button" className="btn primary" disabled={st.phase === 'syncing'} onClick={() => void syncNow()}>Sincronizar ahora</button>
        {(st.lastProblem || st.photoProblem) && (
          <details className="diag">
            <summary>Detalle técnico</summary>
            {st.lastProblem && <p>Último fallo: {st.lastProblem}</p>}
            {st.photoProblem && <p>Fotos: {st.photoProblem}</p>}
          </details>
        )}
        <p className="muted small">Versión {__APP_BUILD__}</p>
      </section>
      {business && <Gadget businessId={business.id} />}
      {confirmOut ? (
        <section className="card confirm">
          <p>
            {st.pending > 0 ? `Hay ${st.pending} cambios sin subir: se quedan en este aparato y se suben cuando vuelvas a entrar. ` : ''}
            Mientras no entres, este aparato no se sincroniza. ¿Cerrar sesión?
          </p>
          <div className="quick">
            <button type="button" className="btn ghost" onClick={() => setConfirmOut(false)}>Cancelar</button>
            <button type="button" className="btn expense" onClick={() => void signOut()}>Cerrar sesión</button>
          </div>
        </section>
      ) : (
        <button type="button" className="btn danger-text" onClick={() => setConfirmOut(true)}>Cerrar sesión</button>
      )}
    </>
  )
}

/** El gadget de la pantalla de inicio lee los totales con un enlace propio: si se pierde el celular, aquí se le quita. */
function Gadget({ businessId }: { businessId: string }) {
  const [status, setStatus] = useState<GadgetStatus>()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string }>()

  useEffect(() => {
    let alive = true
    void (async () => {
      if ((await currentActor(businessId))?.role !== 'owner') return
      const s = await gadgetStatus(businessId)
      if (alive) setStatus(s)
    })()
    return () => { alive = false }
  }, [businessId])

  async function remove() {
    setBusy(true)
    try {
      await revokeGadget(businessId)
      setStatus(undefined)
      setNote({ ok: true, text: 'Listo: el gadget ya no puede leer tus números.' })
    } catch (e) {
      setNote({ ok: false, text: accountError(e) })
    }
    setBusy(false)
    setAsking(false)
  }

  if (!status && !note) return null
  return (
    <section className="card form">
      <h2>Gadget del celular</h2>
      {status && <p className="muted">Enseña los totales del negocio en tu pantalla de inicio. {status.readAt ? `Última vez que los leyó: ${formatDateTime(status.readAt)}.` : 'Todavía no los ha leído.'}</p>}
      {note && <p className={`notice ${note.ok ? 'ok' : 'bad'}`} role={note.ok ? 'status' : 'alert'}>{note.text}</p>}
      {status && (asking ? (
        <>
          <p>El gadget va a dejar de actualizarse. Para volver a usarlo hay que conectarlo otra vez. ¿Quitarle el acceso?</p>
          <div className="quick">
            <button type="button" className="btn ghost" onClick={() => setAsking(false)}>Cancelar</button>
            <button type="button" className="btn expense" disabled={busy} onClick={() => void remove()}>{busy ? 'Quitando…' : 'Quitar acceso'}</button>
          </div>
        </>
      ) : <button type="button" className="btn ghost" onClick={() => { setNote(undefined); setAsking(true) }}>Quitar acceso</button>)}
    </section>
  )
}
