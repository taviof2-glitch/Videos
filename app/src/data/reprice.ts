// Recalcular con los costos de hoy: una cotización vieja se hizo con el precio del material de ese día. Antes de
// aceptarla, se compara lo que costaba entonces contra lo que cuesta hoy, con todos sus productos.
import { calcQuote, projectExtras, quoterSettings, sinCobrado, todayBase, type QLine, type QuoterForm } from './quoter'
import type { Business, Quote } from './types'

export type Reprice = { costThenCents: number; costNowCents: number; priceNowCents: number; diffCents: number; pct: number }

export function repriceToday(quote: Quote, business: Business): Reprice | undefined {
  const s = quote.quoter
  if (!s || !(s.costCents > 0) || s.parts?.length) return undefined
  const { cfg, types, mats, over } = quoterSettings(business)
  // Mueble de Bases: su material y horas se guardaron ya calculados; se vuelven a sacar con los precios de hoy.
  const alDia = (f: QuoterForm & { std?: { mat: number; hrs: number } }): QuoterForm => (f.base ? { ...f, ...todayBase(cfg, { ...f, base: f.base }) } : f)
  const hoy = (f: QuoterForm) => calcQuote(cfg, types, alDia(f), mats, over)
  try {
    const form = s as unknown as QuoterForm
    const suyos = s.soloLineas && s.lines?.length ? [] : [hoy(form), ...(s.sumMore === false ? [] : projectExtras(cfg, types, form, sinCobrado(s.cut?.more ?? []), mats, over).map((x) => x.result))]
    // Lo que no se puede volver a calcular (del inventario, a mano, con partidas) sigue en lo que costaba.
    const fijo = ({ form: f }: QLine) => !!f.parts?.length || (f.type === 'otro' && !f.base && !f.serv)
    const lineas = (s.lines ?? []).map((l) => { const r = fijo(l) ? undefined : hoy(l.form); return r && r.costCents > 0 && !r.error ? r : l })
    if (suyos[0] && !(suyos[0].costCents > 0)) return undefined
    const todo = [...suyos, ...lineas], suma = (k: 'costCents' | 'priceCents') => todo.reduce((a, x) => a + x[k], 0), costNowCents = suma('costCents')
    if (!(costNowCents > 0)) return undefined
    const diff = costNowCents - s.costCents
    return { costThenCents: s.costCents, costNowCents, priceNowCents: suma('priceCents'), diffCents: diff, pct: Math.round((diff / s.costCents) * 100) }
  } catch { return undefined }
}
