import { useState } from 'react'
import { Recycle, Trash2 } from 'lucide-react'
import { updateJob, type JobItem } from '../data/jobs'
import { listOffcuts, removeOffcuts } from '../data/offcuts'
import { quoterSettings } from '../data/quoter'
import type { Business } from '../data/types'
import type { CutSheet, JobOffcut } from '../data/workshop'

const cm = (mm: number) => Math.round(mm) / 10
const num = (s: string) => Number(s.replace(',', '.')) || 0

/**
 * Retazos para cortar la obra: se escogen de la retacera o se anota un pedazo a mano, y la lista de cortes
 * acomoda primero ahí las piezas que quepan; lo demás sigue saliendo de hojas enteras.
 */
export default function JobOffcuts({ item, business, sheets, onError }: { item: JobItem; business: Business; sheets: CutSheet[]; onError: (m: string) => void }) {
  const chosen = item.job.useOffcuts ?? []
  const esp = quoterSettings(business).cfg.esp
  const stock = listOffcuts(business).filter((o) => (o.kind === 'fondo' ? o.esp <= 6 : o.esp === esp))
  const [l, setL] = useState('')
  const [a, setA] = useState('')
  const [kind, setKind] = useState<JobOffcut['kind']>('tablero')
  const [busy, setBusy] = useState(false)
  const save = (next: JobOffcut[]) => { onError(''); void updateJob(item.id, { useOffcuts: next.length ? next : undefined }).catch((e) => onError(e instanceof Error ? e.message : 'No se pudo guardar')) }
  const has = (id: string) => chosen.some((c) => c.id === id)
  const toggle = (o: (typeof stock)[number]) => save(has(o.id) ? chosen.filter((c) => c.id !== o.id) : [...chosen, { id: o.id, l: o.l, a: o.a, kind: o.kind, color: o.color }])
  const add = () => {
    const L = num(l) * 10, A = num(a) * 10
    if (!(L > 0 && A > 0)) return onError('Escribe el largo y el ancho del pedazo en centímetros.')
    save([...chosen, { l: Math.max(L, A), a: Math.min(L, A), kind }])
    setL(''); setA('')
  }
  const used = sheets.filter((s) => s.offcut)
  const inOff = used.reduce((t, s) => t + s.steps.length, 0)
  const toTake = chosen.filter((c) => c.id && !c.taken && stock.some((o) => o.id === c.id))
  const take = () => {
    setBusy(true)
    void removeOffcuts(business.id, toTake.map((c) => c.id!)).then(() => updateJob(item.id, { useOffcuts: chosen.map((c) => (c.id ? { ...c, taken: true } : c)) }))
      .catch((e) => onError(e instanceof Error ? e.message : 'No se pudo guardar')).finally(() => setBusy(false))
  }
  return (
    <details className="mini-fold wm-off" open={chosen.length > 0}>
      <summary><Recycle className="i-inline" aria-hidden /> Usar retazos{chosen.length ? ` (${chosen.length})` : ''}</summary>
      <small className="muted">Sin retazos, todo sale de hojas enteras. Marca los pedazos que quieras aprovechar y el corte se acomoda a su medida.</small>
      {chosen.length > 0 && (
        <p className="note-box">
          {inOff > 0 ? <>De retazos salen <strong>{inOff} {inOff === 1 ? 'pieza' : 'piezas'}</strong> (en {used.length} {used.length === 1 ? 'retazo' : 'retazos'}); lo demás, de hojas.</> : 'Ninguna pieza cabe en los retazos escogidos.'}
        </p>
      )}
      {stock.length > 0 ? (
        <ul className="wm-offlist" aria-label="Retazos de la retacera">
          {stock.map((o) => (
            <li key={o.id}>
              <label className="check">
                <input type="checkbox" checked={has(o.id)} onChange={() => toggle(o)} />
                <span><strong>{cm(o.l)} × {cm(o.a)} cm</strong> · {o.kind === 'fondo' ? 'Fondo 3 mm' : `Tablero ${o.esp} mm`} · {o.color || 'sin color'}{o.from ? <small className="muted"> (de {o.from})</small> : null}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : <p className="muted">No hay retazos guardados de tablero de {esp} mm ni de fondo. Puedes anotar aquí abajo un pedazo que tengas a la mano.</p>}
      {chosen.filter((c) => !c.id || !stock.some((o) => o.id === c.id)).map((c) => (
        <div key={`${c.id ?? 'm'}${c.l}${c.a}${c.kind}${chosen.indexOf(c)}`} className="row-between">
          <span><strong>{cm(c.l)} × {cm(c.a)} cm</strong> · {c.kind === 'fondo' ? 'Fondo 3 mm' : 'Tablero'}{c.id ? ' · ya fuera de la retacera' : ' · anotado a mano'}</span>
          <button type="button" className="icon-btn" aria-label={`Quitar el pedazo de ${cm(c.l)} por ${cm(c.a)}`} onClick={() => save(chosen.filter((x) => x !== c))}><Trash2 aria-hidden /></button>
        </div>
      ))}
      <div className="wm-offadd">
        <label><span>Largo (cm)</span><input inputMode="decimal" value={l} onChange={(e) => setL(e.target.value)} /></label>
        <label><span>Ancho (cm)</span><input inputMode="decimal" value={a} onChange={(e) => setA(e.target.value)} /></label>
        <label><span>De qué</span><select value={kind} onChange={(e) => setKind(e.target.value as JobOffcut['kind'])}><option value="tablero">Tablero</option><option value="fondo">Fondo 3 mm</option></select></label>
        <button type="button" className="btn ghost small" onClick={add}>Agregar pedazo</button>
      </div>
      {toTake.length > 0 && inOff > 0 && <button type="button" className="btn ghost small" disabled={busy} onClick={take}>Ya los corté: quitar {toTake.length === 1 ? 'ese retazo' : `esos ${toTake.length} retazos`} de la retacera</button>}
    </details>
  )
}
