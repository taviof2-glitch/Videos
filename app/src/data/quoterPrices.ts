// Qué tan viejos son los precios de «Mis costos». Aparte de quoter.ts para que Inicio avise sin cargar todo el cotizador.
import type { Business } from './types'

/** Días desde que se guardaron los costos del cotizador; `undefined` si nunca se han confirmado. */
export function pricesAgeDays(business: Pick<Business, 'quoter'>, now = Date.now()): number | undefined {
  const at = business.quoter?.pricedAt
  return at ? Math.max(0, Math.floor((now - Date.parse(at)) / 86400000)) : undefined
}
export const PRICES_STALE_DAYS = 60
