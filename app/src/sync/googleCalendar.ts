// Calendario de Google (Android, o quien use Google Calendar): conectar la cuenta, ponerla al día y desconectarla.
// El trabajo lo hace el servidor (api/_google.ts) con las citas que ya están en la nube. Aquí se anota que una cita cambió, también sin
// internet, y se pide la puesta al día en cuanto sube. La pide cualquier teléfono del equipo: así, la cita que guarda uno le suena al otro.
import { db } from '../data/db'
import { calendarMark, clearCalendarMark, dirtyBusinesses, markCalendarDirty, noteReady, phoneLink, setPhoneLink } from '../data/phoneCalendar'
import { currentActor } from '../data/team'
import { fetchWithTimeout } from './net'
import { onOutboxWrite, onRemoteAppointments } from './outbox'
import { getSyncStatus, sessionToken, subscribeSync, syncNow } from './runner'

export interface GoogleConnection {
  id: string
  /** El nombre que se le puso al conectar («Teléfono de Juan»). */
  label: string
  /** `reconectar`: Google ya no acepta la conexión y las citas nuevas no llegan. */
  status: 'ok' | 'reconectar'
  lastOk?: string | null
  /** La conectó esta misma cuenta de Houselite. */
  mine: boolean
}
/** `ready` falso: faltan las llaves del servidor o esta persona no es el dueño; la pantalla no enseña la opción. */
export interface GoogleState { ready: boolean; connections: GoogleConnection[] }

const NO_ANSWER = 'No hay conexión. Vuelve a intentar.'
const ONLY_OWNER = 'Solo el dueño puede conectar la agenda a un calendario.'

async function ask<T>(action: string, body: Record<string, unknown>, ms = 20_000): Promise<T> {
  const token = await sessionToken().catch(() => undefined)
  if (!token) throw new Error('Entra a tu cuenta en «Cuenta y nube» para conectar tu calendario.')
  const r = await fetchWithTimeout(`/api/push?google=${action}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
  }, ms).catch(() => {
    throw new Error(NO_ANSWER)
  })
  const data = (await r.json().catch(() => ({}))) as { message?: string }
  if (!r.ok) throw Object.assign(new Error(data.message === 'sin_permiso' ? ONLY_OWNER : data.message || NO_ANSWER), { status: r.status })
  return data as T
}

/** El dueño, o quien usa la app sin PIN. En un teléfono compartido, el empleado que entró con su PIN no. */
async function isOwner(businessId: string): Promise<boolean> {
  return (await currentActor(businessId))?.role === 'owner'
}

export async function googleState(businessId: string): Promise<GoogleState> {
  if (!(await isOwner(businessId))) return { ready: false, connections: [] }
  const s = await ask<GoogleState>('estado', { businessId })
  noteReady(businessId, 'google', s.ready)
  return s
}

/** Pone al día lo apuntado en el teléfono con lo que contestó la nube. */
export function noteGoogle(businessId: string, list: GoogleConnection[]): void {
  const l = phoneLink(businessId)
  if (l?.via !== 'google') return
  const c = list.find((x) => x.id === l.id)
  setPhoneLink(businessId, c && { via: 'google', id: c.id, ...(c.lastOk && { seen: c.lastOk }), ...(c.status === 'reconectar' && { bad: true }) })
}

/** Después de cada vuelta, lo que dice la Agenda se pone al día: si Google cortó la conexión, regresa «Agregar con alarma». */
async function refreshLink(businessId: string, reconnect: boolean): Promise<void> {
  const l = phoneLink(businessId)
  if (l?.via !== 'google') return
  // Alguna se cortó: mientras no se sepa cuál, no se da por hecho que las citas llegan aquí.
  if (reconnect) setPhoneLink(businessId, { ...l, bad: true })
  const s = await googleState(businessId).catch(() => undefined)
  if (s?.ready) noteGoogle(businessId, s.connections ?? [])
}

/** Lleva a la pantalla de Google. Regresa a /mi-calendario?google=listo|cancelado|vencido|permiso|fallo. */
export async function connectGoogle(businessId: string, label: string, go: (url: string) => void = (url) => location.assign(url)): Promise<void> {
  if (!(await isOwner(businessId))) throw new Error(ONLY_OWNER)
  const { url } = await ask<{ url: string }>('start', { businessId, label })
  if (!url?.startsWith('https://accounts.google.com/')) throw new Error(NO_ANSWER)
  go(url)
}

/** Qué decir al regresar de Google (`?google=` de la dirección). */
export function googleResult(code: string | null): { ok: boolean; text: string } | undefined {
  switch (code) {
    case null: return undefined
    case 'listo': return { ok: true, text: 'Listo. Tus citas van a llegar solas a tu calendario de Google, con su aviso.' }
    case 'cancelado': return { ok: false, text: 'No se conectó: cancelaste en la pantalla de Google.' }
    case 'permiso': return { ok: false, text: 'Faltó marcar la casilla del calendario en la pantalla de Google. Vuelve a conectar y déjala marcada.' }
    case 'vencido': return { ok: false, text: 'Pasó mucho tiempo o se abrió en otro navegador. Vuelve a tocar «Conectar».' }
    default: return { ok: false, text: 'Google no dejó conectar. Vuelve a intentar en un rato.' }
  }
}

/** Desconecta y quita el calendario «Houselite» de Google. `clean` falso: hay que borrarlo a mano en Google Calendar. */
export async function disconnectGoogle(businessId: string, id: string): Promise<{ clean: boolean }> {
  if (!(await isOwner(businessId))) throw new Error(ONLY_OWNER)
  return ask<{ clean: boolean }>('disconnect', { businessId, id }, 45_000)
}

/** Citas guardadas que todavía no suben, por negocio. */
async function waiting(): Promise<Map<string, string[]>> {
  const ids = [...new Set((await db.outbox.filter((e) => e.tbl === 'appointment').toArray()).map((e) => e.rowId))]
  const out = new Map<string, string[]>()
  for (const a of await db.appointment.bulkGet(ids)) if (a) out.set(a.businessId, [...(out.get(a.businessId) ?? []), a.id])
  return out
}

export type SyncNowResult = 'listo' | 'reconectar' | 'sin-conectar' | 'pendiente'

let running: Promise<SyncNowResult> | undefined

/** Pide la puesta al día. Si algo queda a medias se vuelve a pedir en la siguiente sincronización. `check`: revisa que el calendario exista. */
export function syncGoogle(businessId: string, check = false): Promise<SyncNowResult> {
  const before = running?.catch(() => undefined)
  const mine = (async (): Promise<SyncNowResult> => {
    await before
    if ((await waiting()).has(businessId)) {
      await syncNow()
      const left = (await waiting()).get(businessId)
      if (left) {
        markCalendarDirty(businessId, left)
        return 'pendiente'
      }
    }
    const mark = calendarMark(businessId)
    const r = await ask<{ connections: number; reconnect: number; pending: boolean }>('sync', { businessId, check }, 60_000)
    if (r.pending) markCalendarDirty(businessId, [], true)
    // Si otra cita cambió mientras tanto, la marca es otra y se queda.
    else if (calendarMark(businessId)?.v === mark?.v) clearCalendarMark(businessId)
    await refreshLink(businessId, r.reconnect > 0)
    if (r.pending) return 'pendiente'
    return r.reconnect ? 'reconectar' : r.connections ? 'listo' : 'sin-conectar'
  })()
  running = mine
  void mine.catch(() => undefined).finally(() => { if (running === mine) running = undefined })
  return mine
}

/** Arranca una vez, al abrir la app: anota las citas que cambian y, cuando ya subieron, pide ponerlas en el calendario. Regresa cómo detenerlo. */
export function watchGoogleCalendar(): () => void {
  let last: string | undefined
  let working = false
  let off = false
  let opened = false
  const note = () => void waiting().then((list) => list.forEach((ids, b) => markCalendarDirty(b, ids))).catch(() => undefined)
  const flush = async () => {
    const s = getSyncStatus()
    if (off || working || s.phase !== 'idle' || !s.lastSyncAt || s.lastSyncAt === last) return
    last = s.lastSyncAt
    working = true
    try {
      // Al abrir la app se pregunta una vez, por si otro teléfono guardó una cita y no alcanzó a mandarla.
      if (!opened) {
        opened = true
        for (const b of await db.business.toCollection().primaryKeys()) if (phoneLink(b)?.via === 'google') markCalendarDirty(b)
      }
      const list = dirtyBusinesses()
      const blocked = list.length ? await waiting() : new Map<string, string[]>()
      for (const businessId of list) {
        if (blocked.has(businessId)) continue
        await syncGoogle(businessId).catch((e: { status?: number }) => {
          // 503: el servidor no tiene las llaves de Google. 403: ese negocio ya no es de esta cuenta. No hay nada que repetir.
          if (e.status === 503 || e.status === 403) clearCalendarMark(businessId)
        })
      }
    } catch { /* se intenta en la siguiente vuelta */ } finally {
      working = false
    }
  }
  note()
  const stopWrites = onOutboxWrite(note)
  // La que baja de otro teléfono: quizá aquel no alcanzó a pedir que se mandara (versión anterior, o cerró la app).
  const stopRemote = onRemoteAppointments((b, ids) => { if (phoneLink(b)?.via === 'google') markCalendarDirty(b, ids) })
  const stopSync = subscribeSync(() => void flush())
  void flush()
  return () => {
    off = true
    stopWrites()
    stopRemote()
    stopSync()
  }
}
