// La agenda en el calendario del teléfono. Aquí, el iPhone: un enlace privado que su calendario lee solo (0023_calendar_feed.sql).
// Un enlace por teléfono: el dueño y su esposa pueden usar la misma cuenta o cada quien la suya; quitar uno no toca el otro.
import { noteReady } from '../data/phoneCalendar'
import { currentActor } from '../data/team'
import { UserError } from './backend'
import { SUPABASE_KEY, SUPABASE_URL } from './config'
import { fetchWithTimeout } from './net'
import { sessionToken } from './runner'

export type FeedOpts = { direccion: boolean; alarmas: boolean }
/** `readAt`: la última vez que un calendario lo leyó; sin él, todavía nadie lo agrega. */
export type Feed = { id: string; label: string; opts: FeedOpts; createdAt: string; readAt: string | null }
/** `abrir` lo toca la persona en su iPhone; `copiar` es para pegarlo a mano en Calendario (o mandarlo al otro teléfono). */
export type FeedLinks = { abrir: string; copiar: string }

export const FEED_WARNING = 'Quien tenga este enlace puede ver tu agenda. No lo compartas.'
export const FEED_DELAY = 'Tu iPhone decide cada cuándo se actualiza y puede tardar horas. Para una cita de hoy o mañana usa «Agregar con alarma».'
export const FEED_ALARMS = 'Al agregarlo, revisa que «Eliminar alarmas» esté apagado; si no, no va a sonar.'

const NO_CLOUD = Symbol('sin función')

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T | typeof NO_CLOUD> {
  const token = await sessionToken().catch(() => undefined)
  if (!token) throw new UserError('Entra a tu cuenta en «Cuenta y nube» para conectar tu calendario.')
  const r = await fetchWithTimeout(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  }, 15_000).catch(() => {
    throw new UserError('No hay conexión. Vuelve a intentar.')
  })
  if (r.ok) return (await r.json()) as T
  const { code, message } = ((await r.json().catch(() => ({}))) ?? {}) as { code?: string; message?: string }
  // La nube todavía no tiene la función: la opción se esconde.
  if (code === 'PGRST202') return NO_CLOUD
  if (message === 'forbidden') throw new UserError('Solo el dueño puede conectar la agenda a un calendario.')
  if (message === 'too_many') throw new UserError('Ya tienes 6 calendarios conectados. Quita uno que no uses.')
  throw new UserError('No se pudo guardar en la nube. Vuelve a intentar.')
}

/** Con PINs, un empleado que usa el teléfono del dueño trae su sesión: el servidor no lo distingue, aquí sí. */
async function onlyOwner(businessId: string): Promise<void> {
  if ((await currentActor(businessId))?.role !== 'owner') throw new UserError('Solo el dueño puede conectar la agenda a un calendario.')
}

/** Calendarios conectados. `null`: la nube todavía no sabe hacerlo; hay que esconder la opción. */
export async function listFeeds(businessId: string): Promise<Feed[] | null> {
  await onlyOwner(businessId)
  const r = await rpc<Feed[]>('calendar_feed_list', { p_business: businessId })
  noteReady(businessId, 'iphone', r !== NO_CLOUD)
  return r === NO_CLOUD ? null : r
}

/** 32 bytes al azar: 43 letras. */
export function newFeedToken(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function tokenHash(token: string): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

export function feedLinks(token: string, origin = location.origin): FeedLinks {
  const copiar = `${origin}/cal/${token}.ics`
  return { copiar, abrir: copiar.replace(/^https?:/, 'webcal:') }
}

/** Crea un enlace. Se enseña una sola vez: en la nube solo queda su huella. */
export async function createFeed(businessId: string, label: string, opts: FeedOpts = { direccion: true, alarmas: true }): Promise<{ id: string; links: FeedLinks }> {
  await onlyOwner(businessId)
  const token = newFeedToken()
  const id = await rpc<string>('calendar_feed_create', { p_business: businessId, p_hash: await tokenHash(token), p_label: label, p_opts: opts })
  if (id === NO_CLOUD) throw new UserError('Esta opción todavía no está lista en la nube.')
  return { id, links: feedLinks(token) }
}

/** Quita un calendario; sin `id`, todos. El enlace deja de servir al momento. */
export async function revokeFeed(businessId: string, id?: string): Promise<void> {
  await onlyOwner(businessId)
  if ((await rpc('calendar_feed_revoke', { p_business: businessId, p_id: id ?? null })) === NO_CLOUD) throw new UserError('Esta opción todavía no está lista en la nube.')
}

/** Cambia el enlace. Primero el nuevo: si falla, el de antes sigue sirviendo. */
export async function replaceFeed(businessId: string, old: Feed): Promise<{ id: string; links: FeedLinks }> {
  const next = await createFeed(businessId, old.label, old.opts)
  await revokeFeed(businessId, old.id)
  return next
}
