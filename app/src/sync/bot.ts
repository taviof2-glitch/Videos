// Probar el bot de WhatsApp desde la app: manda la plática a api/_bot.ts por /api/furniture?bot=1. No le escribe a nadie.
import type { ParaCotizador } from '../bot/motor'
import type { Business } from '../data/types'
import { sessionToken } from './runner'

export type MensajeBot = { de: 'cliente' | 'bot'; texto: string }
export type RespuestaBot = { texto: string; imagenes: string[]; para?: ParaCotizador; pasar?: { motivo: string; nombre: string } }

export async function pruebaBot(hilo: MensajeBot[], business: Business): Promise<RespuestaBot> {
  if (!navigator.onLine) throw new Error('Sin conexión. El bot necesita internet.')
  const token = await sessionToken().catch(() => undefined)
  if (!token) throw new Error('Entra a tu cuenta en «Cuenta y nube» para probar el bot.')
  const ctrl = new AbortController(), reloj = setTimeout(() => ctrl.abort(), 60_000)
  try {
    const res = await fetch('/api/furniture?bot=1', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, signal: ctrl.signal,
      body: JSON.stringify({ hilo, negocio: { id: business.id, name: business.name, ...(business.quoter && { quoter: business.quoter }) } }),
    })
    const r = (await res.json().catch(() => null)) as (RespuestaBot & { message?: string }) | null
    if (!res.ok || typeof r?.texto !== 'string') throw new Error(r?.message ?? 'El bot no pudo contestar. Vuelve a intentar.')
    return { ...r, imagenes: Array.isArray(r.imagenes) ? r.imagenes : [] }
  } catch (e) {
    if (ctrl.signal.aborted) throw new Error('El bot tardó demasiado. Vuelve a intentar.')
    throw e instanceof TypeError ? new Error('No se pudo conectar. Revisa tu internet.') : e
  } finally {
    clearTimeout(reloj)
  }
}
