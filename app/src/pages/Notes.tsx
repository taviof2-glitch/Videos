import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ChevronRight, NotebookPen, PenLine, Ruler, Search, ShoppingCart, StickyNote, Trash2 } from 'lucide-react'
import { dayKey, formatDay } from '../data/dates'
import { listNotes, noteDetail, noteMatches, noteTitle, removeNote, rescueDrafts, restoreNote } from '../data/notes'
import { listShop, pendingShop } from '../data/shoppingNotes'
import type { Business } from '../data/types'
import { visitTemplate } from '../data/visitSheet'
import PiecePicker from '../ui/notes/PiecePicker'
import { abreTeclado } from '../ui/notes/teclado'
import { useToast } from '../ui/Toast'
import TypeGlyph from '../ui/TypeGlyph'
import '../styles/notas.css'

/** Notas: medir en casa del cliente y apuntar lo que sea, sin salir de la app. */
export default function Notes({ business }: { business: Business }) {
  const navigate = useNavigate(), gone = (useLocation().state as { borrada?: { id: string; name: string } } | null)?.borrada
  const [q, setQ] = useState(''), [limit, setLimit] = useState(40), { toast, say } = useToast()
  const notes = useLiveQuery(() => listNotes(business.id), [business.id])
  const undo = (id: string, name: string) => say(`Se borró «${name}».`, () => void restoreNote(business.id, id).catch(() => say('No se pudo recuperar. Búscala en la Papelera.')))
  useEffect(() => { void rescueDrafts(business.id).catch(() => undefined) }, [business.id])
  // Se borró desde adentro de la nota: aquí se puede deshacer. Una sola vez, no al volver a esta pantalla.
  useEffect(() => { if (gone) { undo(gone.id, gone.name); navigate('/notas', { replace: true, state: null }) } }, [gone]) // eslint-disable-line react-hooks/exhaustive-deps
  const go = (query: string, keys: 'decimal' | 'text') => { abreTeclado(keys); navigate(`/notas/nueva${query}`) }
  const toBuy = useLiveQuery(async () => pendingShop(await listShop(business.id)).length, [business.id]) ?? 0
  const found = notes?.filter((n) => !q.trim() || noteMatches(n, q))
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
  const when = (iso: string) => { const d = dayKey(iso, business.timezone); return d === today ? 'Hoy' : formatDay(d) }
  return (
    <>
      <h1>Notas</h1>
      <section className="card">
        <h2>Voy a medir</h2>
        <PiecePicker label="Qué vas a medir" onPick={(k) => go(`?de=${k}`, 'decimal')} />
        <div className="quick">
          <button type="button" className="btn primary" onClick={() => go('', 'text')}><Ruler aria-hidden /> De corrido</button>
          <button type="button" className="btn" onClick={() => go('?tipo=libre', 'text')}><PenLine aria-hidden /> Nota libre</button>
        </div>
      </section>
      <Link to="/material-necesario?apuntar=1" className="card nota-cerrada nota-compra" onClick={() => abreTeclado('text')}><ShoppingCart className="nota-ic" aria-hidden strokeWidth={1.75} /><span className="grow"><strong>Lista por comprar</strong><small className="muted">{toBuy ? `${toBuy} por comprar` : 'Apunta lo que hace falta'}</small></span><ChevronRight aria-hidden /></Link>
      {!!notes?.length && <label className="search-box"><Search aria-hidden /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cliente, medida o palabra" aria-label="Buscar en las notas" enterKeyHint="search" /></label>}
      {found === undefined ? <p className="loading">Cargando…</p> : found.length === 0 ? (
        <section className="empty-state"><NotebookPen aria-hidden strokeWidth={1.75} /><h2>{q.trim() ? 'No encontré nada' : 'Aquí van tus notas'}</h2><p className="muted">{q.trim() ? `Ninguna nota dice «${q.trim()}».` : 'Elige qué vas a medir y escribe. Se guarda sola, aunque no haya señal.'}</p></section>
      ) : (
        <ul className="card list nota-lista">
          {found.slice(0, limit).map((n) => {
            const name = noteTitle(n), detail = noteDetail(n)
            return (
              <li key={n.id}>
                <Link to={`/notas/${n.id}`} className="nota-fila">
                  {n.type === 'libre' || !n.pieces.length ? <StickyNote className="nota-ic" aria-hidden strokeWidth={1.75} /> : <TypeGlyph kind={visitTemplate(n.pieces[0].kind).glyph} />}
                  <span className="grow"><strong>{name}</strong>{detail && <small className="muted">{detail}</small>}<small className="muted">{when(n.updatedAt)}</small></span>
                </Link>
                <button type="button" className="icon-btn" aria-label={`Borrar «${name}»`} onClick={() => void removeNote(business.id, n.id).then(() => undo(n.id, name))}><Trash2 aria-hidden /></button>
              </li>
            )
          })}
        </ul>
      )}
      {!!found && found.length > limit && <button type="button" className="btn ghost" onClick={() => setLimit(limit + 60)}>Ver más</button>}
      {toast}
    </>
  )
}
