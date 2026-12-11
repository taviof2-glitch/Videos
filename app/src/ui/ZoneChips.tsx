import { useState } from 'react'
import { updateBusiness } from '../data/business'
import type { Business } from '../data/types'

/** Zonas de entrega: un toque pone los km de ida (y con eso el flete). Se guardan en el negocio. */
export default function ZoneChips({ business, km, onPick }: { business: Business; km: string; onPick: (km: number) => void }) {
  const zones = business.zones ?? []
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const kmN = Number(km.replace(',', '.')) || 0
  const save = (next: { name: string; km: number }[]) => void updateBusiness(business.id, { zones: next })
  return (
    <div className="chips wrap" role="group" aria-label="Zona de entrega">
      <small className="muted">Zona</small>
      {zones.map((z) => <button key={z.name} type="button" className={`chip ${kmN === z.km ? 'on' : ''}`} aria-pressed={kmN === z.km} onClick={() => onPick(z.km)}>{z.name} · {z.km} km</button>)}
      {adding ? (
        <>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre de la zona" aria-label="Nombre de la zona" style={{ maxWidth: '11rem' }} />
          <button type="button" className="chip on" disabled={!name.trim() || kmN <= 0} onClick={() => { save([...zones.filter((z) => z.name !== name.trim()), { name: name.trim(), km: kmN }]); setName(''); setAdding(false) }}>Guardar con {kmN} km</button>
          {zones.length > 0 && <button type="button" className="chip" onClick={() => { save(zones.filter((z) => z.km !== kmN)); setAdding(false) }}>Borrar la de {kmN} km</button>}
        </>
      ) : <button type="button" className="chip" onClick={() => setAdding(true)}>＋ Guardar zona</button>}
    </div>
  )
}
