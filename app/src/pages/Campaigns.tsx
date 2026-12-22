import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { campaignForDate, CAMPAIGNS, campaignSent, campaignTargets, fillCampaign, markCampaignSent, moveOldCampaignSent, unmarkCampaignSent } from '../data/campaigns'
import { listContacts } from '../data/contacts'
import { dayKey, formatDay } from '../data/dates'
import { formatMoney } from '../data/money'
import { whatsappLink } from '../data/reminder'
import type { Business } from '../data/types'
import { useDraft } from '../ui/useDraft'

/** Campañas de temporada: un mensaje para los clientes que ya compraron; se manda uno por uno al tocar «WhatsApp». */
export default function Campaigns({ business }: { business: Business }) {
  // Abre en la campaña de la temporada; el texto que cambies se queda guardado en este teléfono.
  const [key, setKey] = useState(() => campaignForDate(dayKey(Date.now(), business.timezone)))
  const [edits, setEdits] = useDraft<Record<string, string>>(business.id, 'campanas', {})
  const original = CAMPAIGNS.find((c) => c.key === key)!.text
  const [months, setMonths] = useState<number | undefined>(24)
  const targets = useLiveQuery(async () => campaignTargets(business.id, await listContacts(business.id, 'customer'), months, dayKey(Date.now(), business.timezone), business.timezone), [business.id, business.timezone, months])
  const sent = useLiveQuery(() => campaignSent(business.id, key), [business.id, key]) ?? []
  const text = edits[key] ?? original
  useEffect(() => { void moveOldCampaignSent(business.id) }, [business.id])
  const left = targets?.filter((t) => !sent.includes(t.contact.id)).length ?? 0

  return (
    <>
      <h1>Campañas</h1>
      <p className="muted">Manda un mensaje de temporada a clientes que ya te compraron. Nada se envía solo: tocas «WhatsApp» con cada uno y se abre el mensaje listo.</p>

      <section className="card form">
        <div className="chips wrap" role="group" aria-label="Campaña">
          {CAMPAIGNS.map((c) => <button key={c.key} type="button" className={`chip ${key === c.key ? 'on' : ''}`} aria-pressed={key === c.key} onClick={() => setKey(c.key)}>{c.name}</button>)}
        </div>
        <label>Mensaje <small className="muted">({'{nombre}'} se cambia por el nombre de cada cliente)</small><textarea rows={5} value={text} onChange={(e) => setEdits({ ...edits, [key]: e.target.value })} /></label>
        {text !== original && <button type="button" className="link" onClick={() => setEdits(Object.fromEntries(Object.entries(edits).filter(([k]) => k !== key)))}>Volver al texto original</button>}
        <label>Clientes que compraron
          <select value={months ?? 0} onChange={(e) => setMonths(Number(e.target.value) || undefined)}>
            <option value={6}>en los últimos 6 meses</option>
            <option value={12}>en el último año</option>
            <option value={24}>en los últimos 2 años</option>
            <option value={0}>alguna vez</option>
          </select>
        </label>
      </section>

      <section className="card">
        <h2>{targets ? `${targets.length} ${targets.length === 1 ? 'cliente' : 'clientes'} · ${left === 0 && targets.length > 0 ? 'ya les escribiste a todos' : left === 1 ? 'falta 1' : `faltan ${left}`}` : 'Clientes'}</h2>
        {targets && targets.length === 0 && <p className="empty-line">No hay clientes con teléfono y compras en ese tiempo. Guarda el teléfono de tus clientes al vender.</p>}
        <ul className="moves campaign-list">
          {targets?.map(({ contact, lastBuy, total }) => {
            const done = sent.includes(contact.id)
            return (
              <li key={contact.id} className={done ? 'sent' : ''}>
                <span className="grow">{contact.name}<small className="muted"> · última compra {formatDay(dayKey(lastBuy, business.timezone))} · {formatMoney(total, business.currency)}</small></span>
                <a className={`btn small ${done ? 'ghost' : 'primary'}`} href={whatsappLink(fillCampaign(text, { name: contact.name, business: business.name }), contact.phone, business.country)} target="_blank" rel="noopener noreferrer" onClick={() => void markCampaignSent(business.id, key, contact.id)}>{done ? 'Enviado ✓' : 'WhatsApp'}</a>
                {done && <button type="button" className="link" onClick={() => void unmarkCampaignSent(business.id, key, contact.id)}>Deshacer</button>}
              </li>
            )
          })}
        </ul>
      </section>
    </>
  )
}
