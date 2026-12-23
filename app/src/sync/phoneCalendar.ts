// Revisa con la nube si la conexión de este teléfono sigue viva, para que la Agenda no diga «llega sola» cuando ya no llega.
import { currentActor } from '../data/team'
import { detectPhone, phoneLink, setPhoneLink } from '../data/phoneCalendar'
import { listFeeds, type Feed } from './calendar'
import { googleState, noteGoogle } from './googleCalendar'
import { getSyncStatus } from './runner'

export function noteFeeds(businessId: string, list: Feed[]): void {
  const l = phoneLink(businessId)
  if (l?.via !== 'iphone') return
  const f = list.find((x) => x.id === l.id)
  setPhoneLink(businessId, f && { via: 'iphone', id: f.id, ...(f.readAt && { seen: f.readAt }) })
}

let checked = 0

/** Revisa la conexión de este teléfono o, si no tiene, qué opciones automáticas se le pueden ofrecer. Máximo cada 5 minutos. */
export async function checkPhoneCalendar(businessId: string): Promise<void> {
  const l = phoneLink(businessId)
  const s = getSyncStatus()
  if (!navigator.onLine || !s.session || s.link?.businessId !== businessId || Date.now() - checked < 5 * 60_000) return
  // Al empleado con PIN la nube no le contesta: eso no quiere decir que se desconectó.
  if ((await currentActor(businessId))?.role !== 'owner') return
  checked = Date.now()
  const via = l?.via ?? detectPhone()
  // Sin red se queda lo último que se supo; la conexión caduca sola.
  await Promise.all([
    via !== 'iphone' && googleState(businessId).then((g) => { if (g.ready) noteGoogle(businessId, g.connections ?? []) }),
    via !== 'google' && listFeeds(businessId).then((f) => { if (f) noteFeeds(businessId, f) }),
  ].map((x) => Promise.resolve(x).catch(() => undefined)))
}
