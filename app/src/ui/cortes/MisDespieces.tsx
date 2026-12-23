import { useState } from 'react'
import { ArrowLeft, Check, Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { dayKey, formatDay } from '../../data/dates'
import type { Lista } from './materiales'
import { avanceDe } from './avance'

const cosas = (n: number, una: string, varias: string) => `${n} ${n === 1 ? una : varias}`
const plano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Los despieces guardados: un toque los abre. Se guardan solos, así que aquí solo se les cambia el nombre, se copian o se borran. */
export default function MisDespieces({ items, abierto, timezone, onAbrir, onNombre, onCopia, onBorra, onCerrar, onNuevo }: { items: Lista[]; /** El que está en pantalla. */ abierto?: string; timezone: string; onAbrir: (d: Lista) => void; onNombre: (d: Lista, name: string) => void; onCopia: (d: Lista) => void; onBorra: (d: Lista) => void; onCerrar: () => void; onNuevo: () => void }) {
  const [busca, setBusca] = useState('')
  const [edita, setEdita] = useState<{ id: string; name: string }>()
  const ven = items.filter((d) => plano(`${d.name} ${d.customer}`).includes(plano(busca.trim())))
  const guarda = () => { const d = edita && items.find((x) => x.id === edita.id); if (d && edita.name.trim() && edita.name.trim() !== d.name) onNombre(d, edita.name); setEdita(undefined) }
  return (
    <>
      <div className="despiece-top">
        <h1>Mis despieces</h1>
        <span className="quick"><button type="button" className="btn ghost small" onClick={onCerrar}><ArrowLeft size={16} aria-hidden /> Regresar</button><button type="button" className="btn primary small" onClick={onNuevo}><Plus size={16} aria-hidden /> Nuevo</button></span>
      </div>
      <section className="card form">
        {items.length > 8 && <label>Buscar<input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nombre o cliente" /></label>}
        {!items.length ? <p className="empty-line">Todavía no hay ninguno. Agrega piezas y tu despiece se guarda solo aquí.</p> : !ven.length ? <p className="empty-line">Ninguno se llama así.</p> : (
          <ul className="mis-despieces">
            {ven.map((d) => {
              const a = avanceDe(d), hecho = a.hojas > 0 && a.cortadas >= a.hojas, va = a.cortadas || a.parte, name = d.name || 'Sin nombre'
              return (
                <li key={d.id}>
                  {edita?.id === d.id ? (
                    <form className="despiece-renombra" onSubmit={(e) => { e.preventDefault(); guarda() }}>
                      <input aria-label="Nombre del despiece" value={edita.name} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setEdita({ id: d.id, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setEdita(undefined) }} />
                      <button type="submit" className="btn primary small">Guardar</button>
                    </form>
                  ) : (
                    <button type="button" className="despiece-abre" onClick={() => onAbrir(d)}>
                      <strong>{name}</strong>
                      <small className="muted">{a.piezas ? cosas(a.piezas, 'pieza', 'piezas') : 'Sin piezas'}{a.hojas ? ` · ${cosas(a.hojas, 'hoja', 'hojas')}` : ''} · {formatDay(dayKey(d.creado ?? d.updatedAt, timezone))}{d.id === abierto ? ' · abierto' : ''}</small>
                      {hecho ? <small className="despiece-va"><Check size={14} aria-hidden /> Todo cortado</small> : va ? <small className="despiece-va">{a.cortadas ? `${a.cortadas} de ${cosas(a.hojas, 'hoja cortada', 'hojas cortadas')}` : 'Ya se empezó a cortar'}</small> : null}
                      {!!va && !hecho && a.hojas > 0 && <span className="wm-bar" aria-hidden><i style={{ width: `${Math.max(4, (a.cortadas / a.hojas) * 100)}%` }} /></span>}
                    </button>
                  )}
                  {edita?.id !== d.id && <span className="despiece-hace">
                    <button type="button" className="icon-btn" aria-label={`Cambiar el nombre de ${name}`} onClick={() => setEdita({ id: d.id, name: d.name })}><Pencil aria-hidden /></button>
                    <button type="button" className="icon-btn" aria-label={`Hacer una copia de ${name}`} onClick={() => onCopia(d)}><Copy aria-hidden /></button>
                    <button type="button" className="icon-btn" aria-label={`Borrar ${name}`} onClick={() => onBorra(d)}><Trash2 aria-hidden /></button>
                  </span>}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </>
  )
}
