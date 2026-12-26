// El gadget de números del negocio en la pantalla del celular (0025_metrics_feed.sql). Aquí solo se ve si sigue conectado y se le quita el acceso.
import { UserError } from './backend'
import { SUPABASE_KEY, SUPABASE_URL } from './config'
import { fetchWithTimeout } from './net'
import { sessionToken } from './runner'

export type GadgetStatus = { count: number; readAt: string | null }

async function rpc<T>(fn: string, businessId: string): Promise<T> {
  const token = await sessionToken()
  const r = await fetchWithTimeout(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_business: businessId }),
  }, 15_000)
  if (!r.ok) throw new Error(`gadget ${r.status}`)
  return (await r.json()) as T
}

/** `undefined`: sin conexión, sin permiso o sin gadgets; no hay nada que enseñar. */
export async function gadgetStatus(businessId: string): Promise<GadgetStatus | undefined> {
  const s = await rpc<GadgetStatus>('metrics_feed_status', businessId).catch(() => undefined)
  return s?.count ? s : undefined
}

export async function revokeGadget(businessId: string): Promise<void> {
  await rpc('metrics_feed_revoke', businessId).catch(() => { throw new UserError('No se pudo quitar. Revisa tu internet y vuelve a intentar.') })
}
