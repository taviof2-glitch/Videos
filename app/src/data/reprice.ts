// Recalcular con los costos de hoy: una cotización vieja se hizo con el precio del material de ese día. Antes de
// aceptarla, se compara lo que costaba entonces contra lo que cuesta hoy.
import { calcBase } from './bases'
import { calcQuote, quoterSettings, type QuoterForm } from './quoter'
import type { Business, Quote } from './types'

export type Reprice = { costThenCents: number; costNowCents: number; priceNowCents: number; diffCents: number; pct: number }

export function repriceToday(quote: Quote, business: Business): Reprice | undefined {
  const s = quote.quoter
  if (!s || !(s.costCents > 0) || s.parts?.length) return undefined
  const { cfg, types, mats, over } = quoterSettings(business)
  try {
    let form = s as unknown as QuoterForm
    // Mueble de Bases: su material y horas se guardaron ya calculados; se vuelven a sacar con los precios de hoy.
    if (s.base) {
      const b = calcBase(s.base, cfg)
      form = { ...form, xmat: b.material, xhrs: b.hours }
    }
    const r = calcQuote(cfg, types, form, mats, over)
    if (!(r.costCents > 0)) return undefined
    const diff = r.costCents - s.costCents
    return { costThenCents: s.costCents, costNowCents: r.costCents, priceNowCents: r.priceCents, diffCents: diff, pct: Math.round((diff / s.costCents) * 100) }
  } catch { return undefined }
}
