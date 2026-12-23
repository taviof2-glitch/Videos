import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { CalendarDays, NotebookPen, PenLine, Ruler, Trash2 } from 'lucide-react'
import { formatTime } from '../data/agenda'
import { listContacts } from '../data/contacts'
import { dayKey } from '../data/dates'
import { leerNota } from '../data/noteReader'
import { applyPhrase, attachNote, missingToQuote, newNote, newPiece, noteEmpty, noteForQuoter, noteOfAppointment, noteText, noteTitle, pieceEmpty, pieceName, quotable, removeNote, toMeasures, undoNote, visitsToMeasure, type Note, type NotePiece } from '../data/notes'
import { putQuoteInbox } from '../data/quoteInbox'
import { openQuotes } from '../data/quotes'
import { whatsappLink } from '../data/reminder'
import type { Business } from '../data/types'
import { VISIT_TEMPLATES } from '../data/visitSheet'
import BackLink from '../ui/BackLink'
import { canDictate, useDictation, useVerLoUltimo } from '../ui/dictation'
import Msg from '../ui/Msg'
import { bad, done, fail, type Note as Aviso } from '../ui/note'
import NotePhotos from '../ui/notes/NotePhotos'
import PieceCard from '../ui/notes/PieceCard'
import PiecePicker from '../ui/notes/PiecePicker'
import QuickBox from '../ui/notes/QuickBox'
import { abreTeclado } from '../ui/notes/teclado'
import { useNote } from '../ui/notes/useNote'
import { useToast } from '../ui/Toast'
import { useWakeLock } from '../ui/useTilt'
import '../styles/notas.css'

/**
 * Una nota. `/notas/nueva` empieza una: `?de=puerta` ya con su primera pieza, `?tipo=libre` de puro texto y `?cita=<id>` con el
 * cliente y la dirección de una cita de la agenda (si esa cita ya tiene nota, abre la suya).
 */
export default function NoteEdit({ business }: { business: Business }) {
  const { id = '' } = useParams(), start = (useLocation().state as { nota?: Note } | null)?.nota
  if (id === 'nueva') return <Start business={business} />
  return <Editor key={id} business={business} id={id} start={start?.id === id ? start : undefined} />
}

function Start({ business }: { business: Business }) {
  const [params] = useSearchParams(), from = (useLocation().state as { from?: string } | null)?.from
  const kind = params.get('de') ?? '', cita = params.get('cita')
  const [note, setNote] = useState<Note | undefined>(() => (cita ? undefined : newNote(params.get('tipo') === 'libre' ? 'libre' : 'medidas', undefined, VISIT_TEMPLATES.some((t) => t.key === kind) ? kind : undefined)))
  useEffect(() => { if (cita) void noteOfAppointment(business.id, cita).then(setNote, () => setNote(newNote('medidas'))) }, [business.id, cita])
  return note ? <Navigate to={`/notas/${note.id}`} replace state={{ nota: note, ...(from && { from }) }} /> : <p className="loading">Abriendo…</p>
}

function Editor({ business, id, start }: { business: Business; id: string; start?: Note }) {
  const navigate = useNavigate(), { note, state, saved, lost, seenLost, edit, stop, settle, exists } = useNote(business.id, id, start)
  const [openId, setOpenId] = useState<string>(), [picking, setPicking] = useState(false), [msg, setMsg] = useState<Aviso>(), [seen, setSeen] = useState(''), [busy, setBusy] = useState(false)
  const { toast, say } = useToast(), quick = useRef<HTMLTextAreaElement>(null), body = useRef<HTMLDivElement>(null)
  useWakeLock() // midiendo, la pantalla no se apaga

  // Al abrir, el cursor ya está listo: en la primera medida si se eligió qué es; si no, en la caja de escribir.
  const ready = state === 'lista', fresh = useRef(false)
  useEffect(() => {
    if (!ready || fresh.current) return
    fresh.current = true
    // Una que ya tiene cosas se abre para leerla: el teclado la taparía.
    if (exists.current) return
    ;(body.current?.querySelector<HTMLElement>('.nota-campos input') ?? quick.current ?? body.current?.querySelector<HTMLElement>('textarea'))?.focus()
  }, [ready, exists])
  /** Hace el cambio y pone el cursor en el mismo toque: así el teclado del iPhone no se cierra. */
  const focusAfter = (change: () => void, where: string) => { 
    flushSync(change)
    const x = body.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(where)
    x?.focus()
    // Se sigue escribiendo al final, no antes de lo que ya estaba.
    if (x instanceof HTMLTextAreaElement) x.setSelectionRange(x.value.length, x.value.length)
  }

  if (state === 'cargando') return <p className="loading">Abriendo…</p>
  if (!note) return (
    <>
      <section className="row-between"><BackLink fallback="/notas" /><h1 className="grow">Nota</h1></section>
      <section className="empty-state"><h2>Esa nota ya no está</h2><p className="muted">{state === 'borrada' ? 'Se borró. Durante 30 días se puede recuperar en la Papelera.' : 'Puede que se haya borrado en otro teléfono.'}</p><Link className="btn primary" to="/notas">Ver mis notas</Link></section>
    </>
  )

  const open = note.pieces.find((p) => p.id === openId) ?? note.pieces[note.pieces.length - 1]
  const setPiece = (pid: string, fn: (p: NotePiece) => NotePiece) => edit((n) => ({ ...n, pieces: n.pieces.map((p) => (p.id === pid ? fn(p) : p)) }))
  const add = (kind: string) => { const p = newPiece(kind); focusAfter(() => { edit((n) => ({ ...n, pieces: [...n.pieces, p] })); setOpenId(p.id); setPicking(false) }, '.nota-campos input') }
  /** Lo que iba a ser una medida acabó siendo un apunte: lo escrito se pasa tal cual. */
  const toFree = () => focusAfter(() => edit((n) => ({ ...n, type: 'libre', text: [n.text.trimEnd(), n.quick].filter(Boolean).join('\n'), quick: undefined })), '.nota-libre')
  const apply = (text: string) => {
    let before = note, r = applyPhrase({ ...note, quick: undefined }, text, open?.id)
    edit((n) => { before = { ...n, quick: text }; r = applyPhrase({ ...n, quick: undefined }, text, open?.id); return r.note })
    if (r.pieceId) setOpenId(r.pieceId)
    setMsg(undefined); setSeen([...r.changed, ...r.warnings].join(' '))
    say(r.changed.length ? 'Anotado. Cambió algo que ya estaba.' : 'Anotado.', () => { edit((now) => undoNote(before, r.note, now)); setSeen('') })
    return r
  }
  /** Lo que quedó escrito en la caja se anota antes de usar la nota. `false`: tiene una duda que hay que ver. */
  const applyRest = () => { if (!note.quick?.trim()) return true; const r = apply(note.quick); return !r.warnings.length && !r.changed.length }
  const removePiece = (p: NotePiece) => {
    const at = note.pieces.indexOf(p)
    edit((n) => ({ ...n, pieces: n.pieces.filter((x) => x.id !== p.id) }))
    say(`Se quitó ${pieceName(note, p)}.`, () => edit((n) => ({ ...n, pieces: [...n.pieces.slice(0, at), p, ...n.pieces.slice(at)] })))
  }
  const duplicate = (p: NotePiece) => { const c: NotePiece = { ...p, id: crypto.randomUUID(), name: undefined, own: p.own.map((o) => ({ ...o, id: crypto.randomUUID() })) }; edit((n) => { const i = n.pieces.findIndex((x) => x.id === p.id); return { ...n, pieces: [...n.pieces.slice(0, i + 1), c, ...n.pieces.slice(i + 1)] } }); setOpenId(c.id); say('Duplicada: cambia solo lo que sea distinto.') }
  const duplicateHere = (p: NotePiece) => focusAfter(() => duplicate(p), '.nota-campos input')
  async function remove() {
    if (!note) return
    await stop()
    if (exists.current) await removeNote(business.id, note.id)
    navigate('/notas', { replace: true, state: exists.current ? { borrada: { id: note.id, name: noteTitle(note) } } : undefined })
  }
  async function quote() {
    if (!note) return
    if (!applyRest()) return setMsg(bad('Anoté lo que faltaba de la caja. Revisa el aviso de arriba y toca otra vez «Cotizar».'))
    setBusy(true)
    try {
      const x = await noteForQuoter(await settle(), business)
      if (!x) setMsg(bad('Con esas medidas todavía no se puede cotizar.'))
      else if (!putQuoteInbox(business.id, x)) setMsg(bad('Tu teléfono no tiene espacio para pasar las medidas al Cotizador. Borra algo y vuelve a intentar.'))
      else return navigate('/cotizador')
    } catch (e) { setMsg(fail(e, 'pasar las medidas al Cotizador')) }
    setBusy(false)
  }
  const text = noteText(note), empty = noteEmpty(note)
  const share = (
    <div className="quick">
      <a className="btn sale" href={whatsappLink(text)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
      <button type="button" className="btn ghost" onClick={() => void navigator.clipboard.writeText(text).then(() => say('Copiada.'), () => setMsg(bad('No se pudo copiar.')))}>Copiar</button>
    </div>
  )
  const all = note.quick?.trim() ? applyPhrase({ ...note, quick: undefined }, note.quick, open?.id).note : note
  const canQuote = all.pieces.some(quotable), lacking = all.pieces.flatMap((p) => { const m = missingToQuote(p); return m?.length && !pieceEmpty(p) ? [`${pieceName(all, p)}: falta ${m.join(' y ')}`] : [] })

  return (
    <div ref={body} className="nota">
      <section className="row-between nota-top">
        <BackLink fallback="/notas" />
        <h1 className="grow">{empty ? (note.type === 'libre' ? 'Nota' : 'Voy a medir') : noteTitle(note)}</h1>
        <small className={saved === 'error' ? 'error' : 'muted'} role="status">{saved === 'error' ? 'No se guardó' : saved === 'si' ? 'Guardada' : saved === 'no' ? 'Guardando…' : ''}</small>
        {!empty && <button type="button" className="icon-btn" aria-label="Borrar la nota" onClick={() => void remove()}><Trash2 aria-hidden /></button>}
      </section>
      {saved === 'error' && <p className="note-box bad" role="alert">Tu teléfono no dejó guardar. Copia la nota antes de cerrar y revisa el espacio.</p>}

      {lost.length > 0 && <p className="note-box info" role="status">En otro teléfono decía distinto: {lost.join('; ')}. Lo dejé anotado aparte, revisa cuál va. <button type="button" className="link" onClick={seenLost}>Entendido</button></p>}

      {note.type === 'libre' ? (
        <>
          <FreeText value={note.text} onChange={(t) => edit((n) => ({ ...n, text: t }))} />
          {!empty && share}
          {leerNota(note.text).length > 0 && <button type="button" className="btn ghost" onClick={() => { const before = note, after = toMeasures(note); edit(() => after); say('Las medidas pasaron a sus campos. El texto sigue abajo.', () => edit((now) => undoNote(before, after, now))) }}><Ruler aria-hidden /> Pasar las medidas a sus campos</button>}
          <Msg note={msg} />
        </>
      ) : (
        <>
          <QuickBox ref={quick} value={note.quick ?? ''} base={open?.kind ?? ''} onChange={(t) => edit((n) => ({ ...n, quick: t || undefined }))} onApply={apply} />
          {seen && <p className="note-box info" role="status">{seen}</p>}
          <Msg note={msg} />
          {note.pieces.map((p) => <PieceCard key={p.id} note={note} piece={p} open={p === open} onOpen={() => setOpenId(p.id)} onChange={(fn) => setPiece(p.id, fn)} onDuplicate={() => duplicateHere(p)} onRemove={() => removePiece(p)} />)}
          {note.pieces.length === 0 ? (
            <section className="nota-inicio">
              <PiecePicker short label="Qué vas a medir" onPick={add} />
              {empty && <Today business={business} />}
              <div className="quick">
                <button type="button" className="btn ghost small" onClick={toFree}><PenLine aria-hidden /> Nota libre</button>
                <Link className="btn ghost small" to="/notas"><NotebookPen aria-hidden /> Mis notas</Link>
              </div>
            </section>
          ) : picking
            ? <section className="card"><h2>¿Qué más vas a medir?</h2><PiecePicker short label="Qué vas a medir" onPick={add} /></section>
            : <button type="button" className="btn ghost" onClick={() => setPicking(true)}>Medir otra cosa</button>}
          <section className="card form">
            <h2>Cliente y notas</h2>
            <Client business={business} note={note} edit={edit} />
            <label>Lo que platicaron<textarea rows={3} value={note.text} onChange={(e) => edit((n) => ({ ...n, text: e.target.value }))} placeholder="Color, detalles, por dónde entra el mueble" /></label>
            <NotePhotos businessId={business.id} ids={note.photos ?? []} onChange={(fn) => edit((n) => { const ids = fn(n.photos ?? []); return { ...n, photos: ids.length ? ids : undefined } })} say={say} />
          </section>
          {!empty && (
            <section className="card form">
              <h2>Usar estas medidas</h2>
              <button type="button" className="btn primary" disabled={!canQuote || busy} onClick={() => void quote()}>{busy ? 'Pasando…' : 'Cotizar con estas medidas'}</button>
              {lacking.length > 0 ? <small className="muted">{canQuote ? 'Todavía no se pasa ' : 'Para cotizar, '}{lacking.join('. ')}.</small> : !canQuote && <small className="muted">Anota el ancho y el alto de una puerta o un mueble. Un muro o una ventana se quedan como dato.</small>}
              {share}
              <Attach business={business} note={note} onSave={async (q) => { applyRest(); const extra = await attachNote({ ...await settle(), quoteId: q }, q); edit((n) => ({ ...n, quoteId: q })); return extra }} />
            </section>
          )}
        </>
      )}
      {toast}
    </div>
  )
}

/** La visita de hoy en la agenda: un toque pone su cliente y su dirección. */
function Today({ business }: { business: Business }) {
  const from = (useLocation().state as { from?: string } | null)?.from
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
  const list = useLiveQuery(() => visitsToMeasure(business.id, today), [business.id, today])
  if (!list?.length) return null
  return (
    <div className="nota-hoy">
      {list.slice(0, 3).map((a) => <Link key={a.id} className="btn small" replace to={`/notas/nueva?cita=${a.id}`} state={{ from }} onClick={() => abreTeclado('text')}><CalendarDays aria-hidden /> <span>Visita de hoy: {a.who}{a.time ? `, ${formatTime(a.time)}` : ''}</span></Link>)}
    </div>
  )
}

/** Nota sin título: escribir y ya. */
function FreeText({ value, onChange }: { value: string; onChange: (t: string) => void }) {
  const box = useRef<HTMLTextAreaElement>(null), voice = useDictation(onChange, onChange)
  useVerLoUltimo(box, value, voice.listening)
  return (
    <>
      <textarea ref={box} className="nota-libre" value={value} readOnly={voice.listening} aria-label="Nota" placeholder={voice.listening ? 'Te escucho…' : 'Escribe aquí'} onChange={(e) => { voice.clearError(); onChange(e.target.value) }} />
      {canDictate() && <button type="button" className="btn ghost" onClick={() => voice.toggle(value && !/\s$/.test(value) ? `${value}\n` : value)}>{voice.listening ? 'Terminar de dictar' : 'Dictar'}</button>}
      {voice.error && <p className="error" role="alert">{voice.error}</p>}
    </>
  )
}

type Edit = (fn: (n: Note) => Note) => void
/** Cliente guardado o solo un nombre, y la dirección. Nada es obligatorio. */
function Client({ business, note, edit }: { business: Business; note: Note; edit: Edit }) {
  const list = useLiveQuery(() => listContacts(business.id, 'customer'), [business.id]) ?? []
  const put = (name: string) => {
    const same = list.filter((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase()), c = same.length === 1 ? same[0] : undefined
    edit((n) => ({ ...n, customer: name || undefined, contactId: c?.id, ...(c?.address && !n.address && { address: c.address }) }))
  }
  return (
    <>
      <label>Cliente<input value={note.customer ?? ''} list="nota-clientes" autoComplete="off" placeholder="Nombre" onChange={(e) => put(e.target.value)} /></label>
      <datalist id="nota-clientes">{list.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      <label>Dirección<input value={note.address ?? ''} autoComplete="off" onChange={(e) => edit((n) => ({ ...n, address: e.target.value || undefined }))} /></label>
    </>
  )
}

/** Guardarla en una cotización u obra que ya existe. */
function Attach({ business, note, onSave }: { business: Business; note: Note; onSave: (quoteId: string) => Promise<string> }) {
  const quotes = useLiveQuery(() => openQuotes(business.id), [business.id])
  const [pick, setPick] = useState<string>(), [msg, setMsg] = useState<Aviso>()
  const mine = quotes?.find((q) => q.id === note.quoteId), id = pick ?? mine?.id ?? ''
  if (!quotes?.length) return null
  return (
    <>
      <div className="nota-junta">
        <label>Guardar en una cotización u obra<select value={id} onChange={(e) => { setPick(e.target.value); setMsg(undefined) }}><option value="">Elige cuál</option>{[...(mine ? [mine] : []), ...quotes.filter((q) => q !== mine).slice(0, 60)].map((q) => <option key={q.id} value={q.id}>#{q.number} · {q.title}</option>)}</select></label>
        <button type="button" className="btn small" disabled={!id} onClick={() => void onSave(id).then((extra) => setMsg(done(`Guardada ahí.${extra}`)), (e) => setMsg(fail(e, 'guardar en la cotización')))}>Guardar</button>
      </div>
      <Msg note={msg} />
    </>
  )
}
