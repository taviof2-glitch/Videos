import type { Note } from './note'

/** El éxito se anuncia con calma; el error se anuncia de inmediato y en rojo. */
export default function Msg({ note }: { note: Note | undefined }) {
  if (!note) return null
  return note.ok ? <p className="success" role="status">{note.text}</p> : <p className="error" role="alert">{note.text}</p>
}
