import { useState } from 'react'
import { ensureLeadToken, estimateRange, LEAD_TYPES, leadPricesOf, leadUrl, saveLeadPrices } from '../data/leads'
import { formatMoney, parseMoney } from '../data/money'
import type { Business } from '../data/types'
import ShareLink from './ShareLink'

/** Cotizador en línea: precio por metro de cada tipo de mueble y el enlace para poner en Facebook, Instagram o WhatsApp. */
export default function LeadCard({ business }: { business: Business }) {
  const prices = leadPricesOf(business)
  const [text, setText] = useState<Record<string, string>>(() => Object.fromEntries(LEAD_TYPES.map(([k]) => [k, String(prices[k] / 100)])))
  const save = () => void saveLeadPrices(business.id, Object.fromEntries(LEAD_TYPES.map(([k]) => [k, parseMoney(text[k]) ?? prices[k]])))
  return (
    <section className="card form">
      <h2>Cotizador en línea para clientes</h2>
      <p className="muted">El cliente elige el mueble y los metros, ve un precio aproximado (±15 %) y te deja su nombre y WhatsApp. Te llega a Pedidos con aviso al teléfono.</p>
      {LEAD_TYPES.map(([k, label]) => (
        <label key={k}>{label} <small className="muted">por metro</small><input value={text[k]} onChange={(e) => setText({ ...text, [k]: e.target.value })} onBlur={save} inputMode="decimal" /></label>
      ))}
      <small className="muted">Ej.: closet de 2 m a {formatMoney(prices.closet * 2, business.currency)} → el cliente ve de {formatMoney(estimateRange(prices.closet, 2)[0], business.currency)} a {formatMoney(estimateRange(prices.closet, 2)[1], business.currency)}.</small>
      <ShareLink rowId={business.id} token={business.leadToken} create={() => ensureLeadToken(business)} urlOf={leadUrl} text={(url) => `Cotiza tu mueble a la medida con ${business.name}: ${url}`} country={business.country} shareTitle={`Cotiza con ${business.name}`} />
    </section>
  )
}
