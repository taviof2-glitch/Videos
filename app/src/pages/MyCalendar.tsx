import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BellRing, CalendarCheck, CalendarPlus, Copy, RefreshCw, TriangleAlert } from 'lucide-react'
import { calendarFor, findTest, forgetCalendar, formatTime, handAdded, markInCalendar, removeAppointment, testAppointment, yaPaso } from '../data/agenda'
import { dayKey, formatDay } from '../data/dates'
import { arrivesAlone, detectPhone, linkWorks, setPhoneLink, usePendingCalendar, usePhoneLink, type Via } from '../data/phoneCalendar'
import type { Business } from '../data/types'
import { createFeed, FEED_ALARMS, FEED_DELAY, FEED_WARNING, listFeeds, replaceFeed, revokeFeed, type Feed, type FeedLinks } from '../sync/calendar'
import { connectGoogle, disconnectGoogle, googleResult, googleState, noteGoogle, syncGoogle, type GoogleConnection } from '../sync/googleCalendar'
import { noteFeeds } from '../sync/phoneCalendar'
import { useSyncStatus } from '../sync/runner'
import { useActor } from '../ui/actor'
import BackLink from '../ui/BackLink'
import CalendarButton, { ALARM_TRUTH } from '../ui/CalendarButton'
import { formatDateTime } from '../ui/forms'

type Msg = { ok: boolean; text: string }
/** `undefined`: preguntando. `null`: la nube todavía no puede; la opción no se ofrece. */
type Loaded<T> = T[] | null | undefined

const PENDING = 'houselite-google-nombre'
/** Sin PINs la persona se llama «Dueño», y así no se reconoce nada. */
const phoneName = (phone: string, who: string) => (who === 'Dueño' ? `Mi ${phone}` : `${phone} de ${who}`.slice(0, 40))
const why = (e: unknown) => (e instanceof Error ? e.message : 'No se pudo. Vuelve a intentar.')
const TABS: [Via, string][] = [['google', 'Android'], ['iphone', 'iPhone']]

const remember = (label: string) => { try { localStorage.setItem(PENDING, label) } catch { /* solo sirve para reconocerlo al regresar */ } }
const recall = () => { try { const v = localStorage.getItem(PENDING); localStorage.removeItem(PENDING); return v } catch { return null } }

const Note = ({ msg }: { msg?: Msg }) => (msg ? <p className={`note-box ${msg.ok ? 'ok' : 'bad'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p> : null)

/** Mi calendario: que las citas lleguen solas al calendario del teléfono, con su aviso. Solo el dueño. */
export default function MyCalendar({ business }: { business: Business }) {
  const st = useSyncStatus()
  const link = usePhoneLink(business.id)
  const [device] = useState(() => detectPhone())
  const [tab, setTab] = useState<Via>(link?.via ?? device ?? 'google')
  const [google, setGoogle] = useState<Loaded<GoogleConnection>>()
  const [feeds, setFeeds] = useState<Loaded<Feed>>()
  const [problem, setProblem] = useState('')
  const [msg, setMsg] = useState<Msg>()
  const [busy, setBusy] = useState('')
  const [params, setParams] = useSearchParams()
  const online = !!st.session && !!st.link
  const works = linkWorks(link)
  const unsent = usePendingCalendar(business.id)
  // Lo automático solo se promete si ya se puede en el teléfono escogido.
  const auto = works || !!(tab === 'google' ? google : feeds)

  const load = useCallback(async () => {
    setProblem('')
    const fail = (e: unknown) => { setProblem(why(e)) }
    await Promise.all([
      googleState(business.id).then((s) => { const l = s.ready ? s.connections ?? [] : null; setGoogle(l); if (l) noteGoogle(business.id, l) }, fail),
      listFeeds(business.id).then((l) => { setFeeds(l); if (l) noteFeeds(business.id, l) }, fail),
    ])
  }, [business.id])

  useEffect(() => {
    if (!online) return
    void load()
    // Al regresar del calendario del teléfono se ve si ya quedó.
    const again = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', again)
    return () => document.removeEventListener('visibilitychange', again)
  }, [online, load])

  /** Un botón a la vez, con su mensaje. */
  const run = async (name: string, job: () => Promise<Msg | undefined>) => {
    if (busy) return
    setBusy(name)
    setMsg(undefined)
    try {
      setMsg(await job())
    } catch (e) {
      setMsg({ ok: false, text: why(e) })
    }
    setBusy('')
  }

  const sync = async (done: string): Promise<Msg> => {
    const r = await syncGoogle(business.id, true)
    await load()
    if (r === 'listo') return { ok: true, text: done }
    if (r === 'reconectar') return { ok: false, text: 'Google ya no acepta una de las conexiones. Vuelve a conectarla.' }
    if (r === 'sin-conectar') return { ok: false, text: 'Todavía no hay ningún calendario de Google conectado.' }
    return { ok: false, text: 'Quedaron citas por mandar. Se mandan solas en un rato, o toca «Poner al día».' }
  }

  // De regreso de Google (?google=…): se dice cómo salió y se mandan las citas en ese momento.
  const code = params.get('google')
  const returned = useRef('')
  useEffect(() => {
    if (!code || returned.current === code) return
    if (code === 'listo' && !online) return
    returned.current = code
    const said = googleResult(code)!
    const label = recall()
    setTab('google')
    setParams({}, { replace: true })
    if (!said.ok) {
      setMsg(said)
      return
    }
    void run('sync', async () => {
      const mine = ((await googleState(business.id)).connections ?? []).filter((c) => c.mine)
      const now = mine.filter((c) => c.label === label).at(-1) ?? mine.at(-1)
      if (now) setPhoneLink(business.id, { via: 'google', id: now.id })
      return sync(said.text)
    })
  })

  const props = { business, busy, run, link, device }
  return (
    <>
      <section className="row-between"><h1><BackLink fallback="/agenda" /> Mi calendario</h1></section>
      <p className="muted">{works ? 'Tus citas llegan solas al calendario de tu teléfono, con su aviso.' : auto ? 'Haz que tus citas lleguen solas al calendario de tu teléfono, con su aviso.' : 'Pon tus citas en el calendario de tu teléfono, con su aviso.'}{auto && ' Lo que se manda solo no lleva montos, teléfonos ni notas.'}</p>

      <section className={`note-box ${works ? 'ok' : link ? 'warn' : 'info'}`} aria-label="Cómo está este teléfono">
        {works ? <><CalendarCheck className="i-inline" aria-hidden /> Este teléfono está conectado. Última vez al día: {formatDateTime(link!.seen!)}</>
          : !link ? 'Este teléfono todavía no está conectado.'
            : link.bad ? <><TriangleAlert className="i-inline" aria-hidden /> Google dejó de aceptar la conexión. Vuelve a conectar para que tus citas sigan llegando.</>
              : link.via === 'iphone' && !link.seen ? 'Falta agregar el enlace en tu iPhone. Mientras, usa «Agregar con alarma».'
                : <><TriangleAlert className="i-inline" aria-hidden /> {link.seen ? `Desde el ${formatDateTime(link.seen)} no se pone al día` : 'Todavía no se manda ninguna cita'}. Mientras, usa «Agregar con alarma».</>}
      </section>
      {works && unsent.some && busy !== 'sync' && <p className="note-box warn" role="status">Faltan citas por mandar. Deja la app abierta y con internet{link?.via === 'google' && ', o toca «Poner al día»'}.</p>}
      <Note msg={msg} />
      {busy === 'sync' && <p className="muted" role="status">Mandando tus citas…</p>}

      {works && <Twice business={business} />}

      {!online ? (
        <section className="card cal-stack">
          <h2>Primero entra a tu cuenta</h2>
          <p>Para que las citas lleguen solas, tu negocio tiene que estar en la nube.</p>
          <Link className="btn primary" to="/cuenta">Abrir «Cuenta y nube»</Link>
        </section>
      ) : (
        <>
          <div className="chips wrap" role="group" aria-label="Qué teléfono vas a conectar">
            {TABS.map(([v, name]) => <button key={v} type="button" className={`chip ${tab === v ? 'on' : ''}`} aria-pressed={tab === v} onClick={() => { setTab(v); setMsg(undefined) }}>{name}{device === v ? ' (este)' : ''}</button>)}
          </div>
          {problem && <p className="note-box warn" role="alert">{problem} <button type="button" className="link" onClick={() => void load()}>Reintentar</button></p>}
          {tab === 'google'
            ? <GooglePath {...props} list={google} failed={!!problem} sync={sync} reload={load} />
            : <IphonePath {...props} list={feeds} failed={!!problem} reload={load} />}
        </>
      )}

      <Try business={business} busy={busy} run={run} />
    </>
  )
}

type PathProps = { business: Business; busy: string; run: (name: string, job: () => Promise<Msg | undefined>) => Promise<void>; link?: { via: Via; id: string }; device?: Via; failed: boolean; reload: () => Promise<void> }

/** La opción automática todavía no se puede: se dice qué sí se puede. */
function NotYet({ children }: { children: ReactNode }) {
  return (
    <section className="card cal-stack">
      <h2>Por ahora, cita por cita</h2>
      <p>{children} Mientras, en cada cita de la Agenda toca <strong>«Agregar con alarma»</strong>.</p>
      <Link className="btn ghost" to="/agenda">Ir a la Agenda</Link>
    </section>
  )
}

function NameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <label>Nombre para reconocerlo<input value={value} maxLength={40} onChange={(e) => onChange(e.target.value)} /></label>
}

/** «Quitar», con su pregunta. */
function Remove({ text, yes, busy, onYes }: { text: string; yes: string; busy: boolean; onYes: () => void }) {
  const [ask, setAsk] = useState(false)
  if (!ask) return <button type="button" className="link danger-link" onClick={() => setAsk(true)}>{yes}</button>
  return (
    <>
      <p>{text}</p>
      <div className="quick">
        <button type="button" className="btn ghost" onClick={() => setAsk(false)}>No</button>
        <button type="button" className="btn expense" disabled={busy} onClick={onYes}>Sí, {yes.toLowerCase()}</button>
      </div>
    </>
  )
}

function GooglePath({ business, busy, run, link, list, failed, sync, reload }: PathProps & { list: Loaded<GoogleConnection>; sync: (done: string) => Promise<Msg> }) {
  const actor = useActor()
  const [label, setLabel] = useState(phoneName('Android', actor.name))
  if (list === undefined) return failed ? null : <p className="loading">Revisando…</p>
  if (list === null) return <NotYet>La conexión con Google todavía no está lista.</NotYet>
  const mine = list.some((c) => c.id === link?.id && c.status === 'ok')
  const connect = (name: string) => void run('connect', async () => {
    remember(name)
    await connectGoogle(business.id, name)
    return undefined
  })
  return (
    <section className="card cal-stack">
      <h2>Google Calendar</h2>
      {link?.via === 'iphone' && <p className="note-box warn">Este teléfono ya usa el enlace de iPhone. Si conectas también Google aquí, cada cita te va a salir dos veces.</p>}
      {!mine && (
        <>
          <ol className="steps">
            <li>Toca <strong>Conectar</strong> y escoge la cuenta de Google de este teléfono.</li>
            <li>Si Google dice que no verificó la app, toca <strong>Configuración avanzada</strong> y sigue.</li>
            <li>Deja marcada la casilla del calendario y acepta.</li>
          </ol>
          <NameField value={label} onChange={setLabel} />
          <button type="button" className="btn primary" disabled={!!busy} onClick={() => connect(label.trim() || 'Android')}><CalendarPlus aria-hidden /> {busy === 'connect' ? 'Abriendo Google…' : 'Conectar Google Calendar'}</button>
        </>
      )}
      {list.length > 0 && (
        <ul className="cal-list">
          {list.map((c) => (
            <li key={c.id}>
              <p><strong>{c.label || 'Google Calendar'}</strong>{c.id === link?.id && <span className="badge ok">Este teléfono</span>}<br />
                <small className="muted">{c.status === 'reconectar' ? 'Hay que volver a conectarlo: no le llegan citas nuevas.' : c.lastOk ? `Al día: ${formatDateTime(c.lastOk)}` : 'Conectado; todavía no se mandan sus citas.'}</small></p>
              {c.status === 'reconectar' && c.id !== link?.id && <button type="button" className="btn primary small" disabled={!!busy} onClick={() => connect(c.label || 'Android')}>Volver a conectar</button>}
              {c.id !== link?.id && c.status === 'ok' && <button type="button" className="btn ghost small" onClick={() => setPhoneLink(business.id, { via: 'google', id: c.id, ...(c.lastOk && { seen: c.lastOk }) })}>Es la de este teléfono</button>}
              <Remove yes="Desconectar" text="Se quita el calendario «Houselite» con sus avisos. Tus citas siguen aquí." busy={!!busy} onYes={() => void run('drop', async () => {
                const { clean } = await disconnectGoogle(business.id, c.id)
                await reload()
                return clean ? { ok: true, text: 'Listo, se desconectó.' } : { ok: false, text: 'Se desconectó, pero Google no dejó borrar el calendario. Bórralo tú en Google Calendar: busca «Houselite».' }
              })} />
            </li>
          ))}
        </ul>
      )}
      {list.some((c) => c.status === 'ok') && <button type="button" className="btn ghost" disabled={!!busy} onClick={() => void run('sync', () => sync('Listo, tu calendario está al día.'))}><RefreshCw aria-hidden /> Poner al día</button>}
      <p className="hint">{ALARM_TRUTH}</p>
    </section>
  )
}

function IphonePath({ business, busy, run, link, device, list, failed, reload }: PathProps & { list: Loaded<Feed> }) {
  const actor = useActor()
  const [label, setLabel] = useState(device === 'iphone' ? phoneName('iPhone', actor.name) : 'iPhone')
  const [fresh, setFresh] = useState<{ id: string; links: FeedLinks; replaced?: boolean }>()
  const [copied, setCopied] = useState('')
  const here = device === 'iphone'
  if (list === undefined) return failed ? null : <p className="loading">Revisando…</p>
  if (list === null) return <NotYet>El enlace para iPhone todavía no está listo.</NotYet>
  const mine = list.some((f) => f.id === link?.id)
  const made = async (next: { id: string; links: FeedLinks }, forHere: boolean, replaced: boolean) => {
    if (forHere) setPhoneLink(business.id, { via: 'iphone', id: next.id })
    setCopied('')
    setFresh({ ...next, replaced })
    await reload()
    return undefined
  }
  return (
    <section className="card cal-stack">
      <h2>Calendario del iPhone</h2>
      {here && link?.via === 'google' && <p className="note-box warn">Este teléfono ya está conectado con Google. Si agregas también el enlace, cada cita te va a salir dos veces.</p>}
      {!here && !fresh && <p>Lo más fácil es abrir esta misma pantalla en el iPhone y crear ahí su enlace.</p>}
      {fresh ? (
        <>
          <p className="note-box warn">{FEED_WARNING} Solo se enseña esta vez.</p>
          {fresh.replaced && <p className="note-box warn">El enlace anterior ya no sirve. Borra también el calendario «Houselite» viejo del iPhone, para que no suene con datos atrasados.</p>}
          {here && <a className="btn primary" href={fresh.links.abrir}><CalendarPlus aria-hidden /> Abrir en Calendario</a>}
          <button type="button" className={`btn ${here ? 'ghost' : 'primary'}`} onClick={() => void navigator.clipboard.writeText(fresh.links.copiar).then(() => setCopied('Enlace copiado.'), () => setCopied('No se pudo copiar: mantén el dedo sobre el enlace.'))}><Copy aria-hidden /> Copiar enlace</button>
          <p className="track-url">{fresh.links.copiar}</p>
          {copied && <p className="hint" role="status">{copied}</p>}
          <ol className="steps">
            <li>{here ? <>Toca <strong>Abrir en Calendario</strong> y luego <strong>Suscribirse</strong>.</> : <>Pasa el enlace al iPhone y ábrelo ahí.</>}</li>
            <li>{FEED_ALARMS}</li>
            <li>Si no se abre: copia el enlace y en Calendario ve a <strong>Calendarios</strong> → <strong>Agregar calendario</strong> → <strong>Agregar calendario de suscripción</strong>.</li>
          </ol>
        </>
      ) : !(here && mine) && (
        <>
          <NameField value={label} onChange={setLabel} />
          <button type="button" className={`btn ${here ? 'primary' : 'ghost'}`} disabled={!!busy} onClick={() => void run('feed', async () => made(await createFeed(business.id, label.trim() || 'iPhone'), here, false))}><CalendarPlus aria-hidden /> {busy === 'feed' ? 'Creando…' : 'Crear enlace'}</button>
        </>
      )}
      {list.length > 0 && (
        <ul className="cal-list">
          {list.map((f) => (
            <li key={f.id}>
              <p><strong>{f.label || 'iPhone'}</strong>{f.id === link?.id && <span className="badge ok">Este teléfono</span>}<br />
                <small className="muted">{f.readAt ? `Lo leyó por última vez: ${formatDateTime(f.readAt)}` : 'Todavía no se agrega a ningún calendario.'}</small></p>
              {here && f.id !== link?.id && f.readAt && <button type="button" className="btn ghost small" onClick={() => setPhoneLink(business.id, { via: 'iphone', id: f.id, seen: f.readAt! })}>Es el de este teléfono</button>}
              {f.id !== fresh?.id && <button type="button" className="btn ghost small" disabled={!!busy} onClick={() => void run('feed', async () => made(await replaceFeed(business.id, f), f.id === link?.id, !!f.readAt))}>{f.readAt ? 'Cambiar enlace' : 'Hacer otro enlace'}</button>}
              <Remove yes="Quitar" text="El enlace deja de servir. Las citas que ya tenía ese iPhone pueden quedarse ahí y sonar: borra también su calendario «Houselite»." busy={!!busy} onYes={() => void run('drop', async () => {
                await revokeFeed(business.id, f.id)
                if (fresh?.id === f.id) setFresh(undefined)
                await reload()
                return { ok: true, text: f.readAt ? 'Listo, el enlace ya no sirve. En el iPhone borra el calendario «Houselite»: Calendario → Calendarios → la «i» → Eliminar calendario.' : 'Listo, se quitó el enlace.' }
              })} />
            </li>
          ))}
        </ul>
      )}
      <p className="hint">{FEED_DELAY} {ALARM_TRUTH}</p>
    </section>
  )
}

/** Citas que se agregaron a mano antes de conectar: ahora salen dos veces y con dos avisos. */
function Twice({ business }: { business: Business }) {
  const link = usePhoneLink(business.id)
  const [tick, again] = useState(0)
  const { ids } = usePendingCalendar(business.id)
  const list = (useLiveQuery(() => handAdded(business.id, dayKey(Date.now(), business.timezone)), [business.id, tick]) ?? []).filter((e) => arrivesAlone(link, e.date, business.timezone) && !ids.includes(e.id))
  if (!list.length) return null
  return (
    <section className="card cal-stack">
      <h2>Salen dos veces</h2>
      <p>{list.length === 1 ? 'Esta cita la agregaste a mano y también llega sola.' : 'Estas citas las agregaste a mano y también llegan solas.'} En tu calendario borra la que <strong>no</strong> está en «Houselite» y luego toca «Ya la borré».</p>
      <ul className="cal-list">
        {list.map((e) => (
          <li key={e.id}>
            <p><strong>{e.title}</strong><br /><small className="muted">{formatDay(e.date)}, {formatTime(e.time)}</small></p>
            <button type="button" className="btn ghost small" onClick={() => { forgetCalendar(business.id, e.id); again((n) => n + 1) }}>Ya la borré</button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Cita de prueba, para oír el aviso antes de confiarse. */
function Try({ business, busy, run }: { business: Business; busy: string; run: PathProps['run'] }) {
  const link = usePhoneLink(business.id)
  const test = useLiveQuery(async () => { const a = await findTest(business.id); return a && calendarFor(a.id) }, [business.id])
  // La prueba puede pasar con esta pantalla abierta.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(t) }, [])
  const past = !!test && yaPaso(test.appointment, business.timezone, now)
  const alone = !!test && arrivesAlone(link, test.appointment.date, business.timezone)
  const send = async (done: string): Promise<Msg | undefined> => {
    if (!linkWorks(link) || link?.via !== 'google') return undefined
    const r = await syncGoogle(business.id)
    return r === 'listo' ? { ok: true, text: done } : { ok: false, text: 'No se alcanzó a mandar a Google. Toca «Poner al día» y revisa tu calendario.' }
  }
  return (
    <section className="card cal-stack">
      <h2>Haz una prueba</h2>
      {!test ? (
        <>
          <p>Hace una cita para dentro de 10 minutos, con aviso 5 minutos antes. {linkWorks(link) ? 'Sale en todos los calendarios conectados.' : 'Este teléfono todavía no tiene un calendario conectado: la prueba no llega sola, la agregas tú con el botón que sale aquí.'}</p>
          <button type="button" className="btn ghost" disabled={!!busy} onClick={() => void run('test', async () => { await testAppointment(business.id, business.timezone); return send('Ya se mandó la prueba a tu calendario.') })}><BellRing aria-hidden /> Hacer cita de prueba</button>
        </>
      ) : (
        <>
          {past
            ? <p><strong>La prueba ya pasó. ¿Sonó?</strong> Si no, súbele al volumen, quita el modo silencio y revisa que tu calendario pueda mandar notificaciones. Luego toca «Otra vez».</p>
            : <p>La prueba es {formatDay(test.appointment.date)}, {formatTime(test.appointment.time)}, y avisa 5 minutos antes. Bloquea tu teléfono y espera.</p>}
          {!past && link?.via === 'iphone' && linkWorks(link) && <p className="hint">Para que el iPhone la lea ya: en Calendario abre «Calendarios» y desliza la lista hacia abajo. Si no llega, agrégala aquí a mano.</p>}
          {!past && !alone && <CalendarButton event={test.event} business={business} primary onSent={() => markInCalendar(test.appointment, test.event)} />}
          <div className="quick">
            <button type="button" className="btn ghost" disabled={!!busy} onClick={() => void run('test', async () => { await testAppointment(business.id, business.timezone); return send('Prueba cambiada en tu calendario.') })}>Otra vez</button>
            <button type="button" className="btn ghost" disabled={!!busy} onClick={() => void run('test', async () => { await removeAppointment(test.appointment.id); return send('Prueba borrada, también de tu calendario.') })}>Borrar la prueba</button>
          </div>
        </>
      )}
    </section>
  )
}
