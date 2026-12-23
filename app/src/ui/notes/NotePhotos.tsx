import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { Camera } from 'lucide-react'
import { addNotePhoto, MAX_NOTE_PHOTOS, notePhotos, removeNotePhoto } from '../../data/notes'
import Msg from '../Msg'
import { fail, type Note as Aviso } from '../note'
import PhotoMarker from '../PhotoMarker'

/** Fotos del espacio con las medidas encima. Se guardan solas con la nota: al tomarlas y con cada medida que se les pone. */
export default function NotePhotos({ businessId, ids, onChange, say }: { businessId: string; ids: string[]; onChange: (fn: (ids: string[]) => string[]) => void; say: (text: string, undo?: () => void) => void }) {
  const [open, setOpen] = useState<string>(), [msg, setMsg] = useState<Aviso>()
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const photos = useLiveQuery(() => notePhotos(ids), [ids.join()]) ?? []
  const save = (id: string, uri: string) => {
    queue.current = queue.current.then(() => addNotePhoto(businessId, uri, id)).then(() => { onChange((x) => (x.includes(id) ? x : [...x, id])); setMsg(undefined) }, (e) => setMsg(fail(e, 'guardar la foto')))
  }
  const remove = async (id: string, uri: string) => {
    const at = ids.indexOf(id)
    try {
      await removeNotePhoto(id)
      onChange((x) => x.filter((y) => y !== id))
      say('Se quitó la foto.', () => void addNotePhoto(businessId, uri).then((n) => onChange((x) => [...x.slice(0, at), n, ...x.slice(at)]), (e) => setMsg(fail(e, 'recuperar la foto'))))
    } catch (e) { setMsg(fail(e, 'quitar la foto')) }
  }
  const seen = photos.filter((f) => f.id !== open)
  return (
    <div className="form">
      {seen.length > 0 && <div className="job-photos">{seen.map((f, i) => <figure key={f.id}><img src={f.uri} alt={`Foto con medidas ${i + 1}`} /><button type="button" className="btn small ghost" onClick={() => void remove(f.id, f.uri)}>Quitar</button></figure>)}</div>}
      {open ? (
        <>
          <PhotoMarker key={open} onDraw={(uri) => save(open, uri)}><small className="muted">La foto se guarda sola en la nota.</small></PhotoMarker>
          <button type="button" className="btn ghost" onClick={() => setOpen(undefined)}>{ids.includes(open) ? 'Listo' : 'Cancelar'}</button>
        </>
      ) : ids.length < MAX_NOTE_PHOTOS ? <button type="button" className="btn ghost" onClick={() => setOpen(crypto.randomUUID())}><Camera aria-hidden /> Foto con medidas</button> : <small className="muted">Caben {MAX_NOTE_PHOTOS} fotos por nota.</small>}
      <Msg note={msg} />
    </div>
  )
}
