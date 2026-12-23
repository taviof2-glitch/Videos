import { useState } from 'react'
import { ponerNombre } from '../data/quoter'
import type { Business } from '../data/types'

/** Antes de pasar a obra una cotización que se guardó sin nombre: se le pone aquí mismo, o se pasa así a propósito. */
export default function PonleNombre({ business, quoteId, onListo, onCancel }: { business: Business; quoteId: string; onListo: () => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <form className="card form" onSubmit={(e) => { e.preventDefault(); if (busy || !name.trim()) return; setBusy(true); void ponerNombre(business, quoteId, name).then(onListo, (err) => { setError(err instanceof Error ? err.message : 'No se pudo guardar el nombre'); setBusy(false) }) }}>
      <label>
        Ponle nombre al cliente antes de pasarla a obra
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. María López" maxLength={80} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="price-drift-btns">
        <button type="submit" className="btn primary small" disabled={busy || !name.trim()}>Guardar nombre y seguir</button>
        <button type="button" className="btn ghost small" onClick={onListo}>Seguir sin nombre</button>
        <button type="button" className="btn ghost small" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  )
}
