import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { recentChanges } from '../data/activity'
import { listTrash, restoreTrash, TRASH_DAYS, trashKindName, type TrashItem } from '../data/trash'
import type { Business } from '../data/types'

const ago = (iso: string) => { const d = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000); return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días` }

/** Papelera: lo que se borró en los últimos 30 días y se puede recuperar. */
export default function Trash({ business }: { business: Business }) {
  const items = useLiveQuery(() => listTrash(business.id), [business.id])
  const changes = useLiveQuery(() => recentChanges(business.id, business.currency), [business.id, business.currency])
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const [busy, setBusy] = useState('')
  async function back(it: TrashItem) {
    setBusy(it.id)
    try { setMsg({ ok: true, text: await restoreTrash(business.id, it.kind, it.id) }) }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo recuperar' }) }
    setBusy('')
  }
  return (
    <>
      <h1>Papelera</h1>
      <p className="muted">Lo que borraste en los últimos {TRASH_DAYS} días. Los abonos anulados y lo que venía de Compras, Pedidos o nómina no salen aquí: esos se vuelven a anotar.</p>
      {msg && <p className={msg.ok ? 'note-box' : 'error'} role="status">{msg.text}</p>}
      {items && items.length === 0 && <section className="card empty-state"><Trash2 aria-hidden strokeWidth={1.6} /><h2>No hay nada borrado</h2><p className="muted">Lo que borres se queda aquí por si lo quieres recuperar.</p></section>}
      {items && items.length > 0 && (
        <section className="card">
          <ul className="list">
            {items.map((it) => (
              <li key={`${it.kind}${it.id}`} className="row-between">
                <span><strong>{it.title}</strong><br /><small className="muted">{[trashKindName(it.kind), it.detail, `borrado ${ago(it.deletedAt)}`].filter(Boolean).join(' · ')}</small></span>
                <button type="button" className="btn ghost" disabled={busy === it.id} onClick={() => void back(it)}>Recuperar</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <details className="card form fold-card">
        <summary><h2>Últimos cambios (14 días)</h2></summary>
        <p className="muted">Qué se anotó, cambió o borró y cuándo. El nombre sale solo si usan empleados con PIN.</p>
        {changes && changes.length === 0 && <p className="empty-line">Sin movimientos en estos días.</p>}
        <ul className="plain-list">
          {(changes ?? []).map((c) => (
            <li key={`${c.id}${c.at}`}><span>{c.what}<br /><small className="muted">{[c.action, ago(c.at), c.by && `lo anotó ${c.by}`].filter(Boolean).join(' · ')}</small></span></li>
          ))}
        </ul>
      </details>
    </>
  )
}
