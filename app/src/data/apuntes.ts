// Las notas y la lista de compras en tres funciones, para quien las use sin pantalla (el asistente, un atajo). Son las mismas filas
// que ven Notas y «Qué comprar»: lo que se agregue aquí aparece ahí solo. Nada de aquí manda mensajes ni toca dinero.
import { applyPhrase, listNotes, newNote, noteDetail, noteMatches, noteText, noteTitle, saveNote, type NoteRow } from './notes'
import { addShop, splitLines, splitSpoken } from './shoppingNotes'

export type AddedNote = {
  id: string
  title: string
  /** Todo lo anotado, como se manda por WhatsApp: sirve para repetirle a la persona qué se entendió. */
  text: string
  /** Lo que conviene revisar («¿80 cm o 8 m?»). Hay que decírselo a la persona. */
  warnings: string[]
  to: string
}
/**
 * Guarda una nota nueva. Si el texto trae medidas («puerta 80 por 2.10, muro 15») quedan en sus campos y la frase se conserva;
 * si no, es una nota libre. `kind: 'libre'` la deja como texto aunque traiga números.
 */
export async function addNote(businessId: string, text: string, extra: { kind?: 'libre'; customer?: string; contactId?: string; address?: string } = {}): Promise<AddedNote> {
  const words = text.trim()
  if (!words) throw new Error('La nota está vacía')
  const read = applyPhrase(newNote('medidas'), words), measured = extra.kind !== 'libre' && read.note.pieces.length > 0
  const note = { ...(measured ? read.note : { ...newNote('libre'), text: words }), ...(extra.customer?.trim() && { customer: extra.customer.trim() }), ...(extra.contactId && { contactId: extra.contactId }), ...(extra.address?.trim() && { address: extra.address.trim() }) }
  await saveNote(businessId, note)
  return { id: note.id, title: noteTitle(note), text: noteText(note), warnings: measured ? read.warnings : [], to: `/notas/${note.id}` }
}

/** Notas que tienen todas las palabras (cliente, dirección, medidas o texto), la más reciente primero. Sin palabras, las últimas. */
export async function findNotes(businessId: string, query = '', limit = 8): Promise<{ id: string; title: string; detail: string; to: string; note: NoteRow }[]> {
  return (await listNotes(businessId)).filter((n) => noteMatches(n, query)).slice(0, limit).map((n) => ({ id: n.id, title: noteTitle(n), detail: noteDetail(n), to: `/notas/${n.id}`, note: n }))
}

/**
 * Apunta en la lista por comprar. Un texto se parte en renglones como al dictar («diez pijas y dos hojas blanco 15»); un arreglo
 * va tal cual, una cosa por renglón. Regresa los ids: con `removeShop(ids)` se deshace.
 */
export async function addShoppingLines(businessId: string, what: string | string[], extra: { jobId?: string; supplier?: string } = {}): Promise<string[]> {
  return addShop(businessId, typeof what === 'string' ? splitSpoken(what) : what.flatMap(splitLines), extra)
}
