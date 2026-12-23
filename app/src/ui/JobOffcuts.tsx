import { useEffect, useState } from 'react'
import { Recycle, Trash2 } from 'lucide-react'
import { updateJob, type JobItem } from '../data/jobs'
import { conSuVeta, listOffcuts, setOffcutVeta } from '../data/offcuts'
import { tablaKey, tablaNombre } from '../data/bases'
import { retazosApartados, retazosQueSirven, sacaRetazos, usarRetazos, type Sirven } from '../data/sobrantes'
import type { Business } from '../data/types'
import type { cutPlan, JobOffcut } from '../data/workshop'
import { useRetazosPropios } from './useRetazosPropios'
import VetaRetazo from './VetaRetazo'

const cm = (mm: number) => Math.round(mm) / 10
const num = (s: string) => Number(s.replace(',', '.')) || 0

/**
 * Retazos para cortar la obra: se escogen de la retacera o se anota un pedazo a mano, y la lista de cortes
 * acomoda primero ahí las piezas que quepan; lo demás sigue saliendo de hojas enteras.
 */
export default function JobOffcuts({ item, business, plan, onError }: { item: JobItem; business: Business; plan: ReturnType<typeof cutPlan>; onError: (m: string) => void }) {
  const chosen = item.job.useOffcuts ?? []
  const { sheets, dudaVeta, dudaTabla, tablaDe, gruesos } = plan
  const has = (id: string) => chosen.some((c) => c.id === id)
  const propio = useRetazosPropios(business, item.id)
  const stock = listOffcuts(business).filter((o) => has(o.id) || (!propio(o) && (o.kind === 'fondo' ? o.esp <= 6 : gruesos.includes(o.esp))))
  const [l, setL] = useState('')
  const [a, setA] = useState('')
  const [kind, setKind] = useState<JobOffcut['kind']>('tablero')
  const [busy, setBusy] = useState(false)
  const save = (next: JobOffcut[]) => { onError(''); void updateJob(item.id, { useOffcuts: next.length ? next : undefined }).catch((e) => onError(e instanceof Error ? e.message : 'No se pudo guardar')) }
  /** Ya están en la obra, pero esperan a que se diga por dónde les corre la veta. */
  const dudas = chosen.filter(dudaVeta), sinTabla = chosen.filter((o) => dudaTabla(o).length)
  const toggle = (o: (typeof stock)[number]) => save(has(o.id) ? chosen.filter((c) => c.id !== o.id) : [...chosen, { id: o.id, l: o.l, a: o.a, kind: o.kind, color: o.color, ...(o.veta && { veta: o.veta }) }])
  /** Ya dijo por dónde corre: se queda en la obra y, si es de la retacera, también allá. */
  const responde = (o: JobOffcut, porLargo: boolean) => {
    save(chosen.map((c) => (c === o ? conSuVeta(o, porLargo) : c)))
    if (o.id) void setOffcutVeta(business.id, o.id, porLargo).catch(() => {})
  }
  const add = () => {
    const L = num(l) * 10, A = num(a) * 10
    if (!(L > 0 && A > 0)) return onError('Escribe el largo y el ancho del pedazo en centímetros.')
    save([...chosen, { l: Math.max(L, A), a: Math.min(L, A), kind }])
    setL(''); setA('')
  }
  const used = sheets.filter((s) => s.offcut)
  const inOff = used.reduce((t, s) => t + s.steps.length, 0)
  const toTake = chosen.filter((c) => c.id && !c.taken && !dudas.includes(c) && !sinTabla.includes(c) && stock.some((o) => o.id === c.id))
  const take = () => {
    setBusy(true)
    void sacaRetazos(item.id, business.id, toTake.map((c) => ({ id: c.id!, mat: tablaDe(c) })))
      .catch((e) => onError(e instanceof Error ? e.message : 'No se pudo guardar')).finally(() => setBusy(false))
  }
  // Los guardados que de veras ahorran material aquí. Se busca después de pintar: cada prueba acomoda toda la obra.
  const [sirven, setSirven] = useState<{ job: JobItem['job']; business: Business } & Sirven>()
  useEffect(() => {
    if (!business.offcuts?.length) return
    let vivo = true
    const t = setTimeout(() => void retazosApartados(business.id, item.id).then((ocupados) => {
      if (vivo) setSirven({ job: item.job, business, ...retazosQueSirven(business, item, ocupados) })
    }).catch(() => {}), 1200)
    return () => { vivo = false; clearTimeout(t) }
  }, [business, item])
  const van = sirven?.job === item.job && sirven.business === business ? sirven.picks : []
  const usar = () => {
    setBusy(true); onError('')
    void usarRetazos(item.id, business.id, van).then((x) => { if (!x) onError('Esos retazos ya no están libres.') }, (e) => onError(e instanceof Error ? e.message : 'No se pudo guardar')).finally(() => setBusy(false))
  }
  return (
    <>
    {van.length > 0 && (
      <div className="note-box ok cut-undo wrap">
        <span>{van.length === 1 ? 'Tienes 1 retazo que sirve' : `Tienes ${van.length} retazos que sirven`} para {sirven!.piezas} {sirven!.piezas === 1 ? 'pieza' : 'piezas'}.</span>
        <button type="button" className="btn ghost small" disabled={busy} onClick={usar}>Usar los que sirven ({van.length})</button>
      </div>
    )}
    <details className="mini-fold wm-off" open={chosen.length > 0}>
      <summary><Recycle className="i-inline" aria-hidden /> Usar retazos{chosen.length ? ` (${chosen.length})` : ''}</summary>
      <small className="muted">Sin retazos, todo sale de hojas enteras. Marca los pedazos que quieras aprovechar y el corte se acomoda a su medida.</small>
      {chosen.length > 0 && (
        <p className="note-box">
          {inOff > 0 ? <>De retazos salen <strong>{inOff} {inOff === 1 ? 'pieza' : 'piezas'}</strong> (en {used.length} {used.length === 1 ? 'retazo' : 'retazos'}); lo demás, de hojas.</> : dudas.length + sinTabla.length ? `Primero di ${sinTabla.length ? 'de cuál tablero es' : 'por dónde corre la veta'}; luego se acomodan las piezas.` : 'Ninguna pieza cabe en los retazos escogidos.'}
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
      ) : <p className="muted">No hay retazos guardados de tablero de {gruesos.join(' o ')} mm ni de fondo. Puedes anotar aquí abajo un pedazo que tengas a la mano.</p>}
      {chosen.filter((c) => !c.id || !stock.some((o) => o.id === c.id)).map((c) => (
        <div key={`${c.id ?? 'm'}${c.l}${c.a}${c.kind}${chosen.indexOf(c)}`} className="row-between">
          <span><strong>{cm(c.l)} × {cm(c.a)} cm</strong> · {c.kind === 'fondo' ? 'Fondo 3 mm' : 'Tablero'}{c.id ? ' · ya fuera de la retacera' : ' · anotado a mano'}</span>
          <button type="button" className="icon-btn" aria-label={`Quitar el pedazo de ${cm(c.l)} por ${cm(c.a)}`} onClick={() => save(chosen.filter((x) => x !== c))}><Trash2 aria-hidden /></button>
        </div>
      ))}
      {sinTabla.map((c) => (
        <div key={`t${chosen.indexOf(c)}`} className="note-box warn" role="group" aria-label={`Tablero del retazo de ${cm(c.l)} × ${cm(c.a)} cm`}>
          <span>Retazo de {cm(c.l)} × {cm(c.a)} cm{c.color ? ` (${c.color})` : ''}: ¿de cuál tablero es?</span>
          <div className="chips wrap">{dudaTabla(c).map((t) => <button key={tablaKey(t)} type="button" className="chip" onClick={() => save(chosen.map((x) => (x === c ? { ...x, mat: tablaKey(t) } : x)))}>{tablaNombre(t)}</button>)}</div>
        </div>
      ))}
      {dudas.map((c) => <VetaRetazo key={`v${chosen.indexOf(c)}`} medida={`${cm(c.l)} × ${cm(c.a)} cm`} onResponde={(x) => responde(c, x)} />)}
      <div className="wm-offadd">
        <label><span>Largo (cm)</span><input inputMode="decimal" value={l} onChange={(e) => setL(e.target.value)} /></label>
        <label><span>Ancho (cm)</span><input inputMode="decimal" value={a} onChange={(e) => setA(e.target.value)} /></label>
        <label><span>De qué</span><select value={kind} onChange={(e) => setKind(e.target.value as JobOffcut['kind'])}><option value="tablero">Tablero</option><option value="fondo">Fondo 3 mm</option></select></label>
        <button type="button" className="btn ghost small" onClick={add}>Agregar pedazo</button>
      </div>
      {toTake.length > 0 && inOff > 0 && <button type="button" className="btn ghost small wm-offtake" disabled={busy} onClick={take}>Ya los corté: quitar {toTake.length === 1 ? 'ese retazo' : `esos ${toTake.length} retazos`} de la retacera</button>}
    </details>
    </>
  )
}
