// Las notas y la lista de compras en tres funciones, para quien las use sin pantalla (el asistente, un atajo). Son las mismas filas
// que ven Notas y «Qué comprar»: lo que se agregue aquí aparece ahí solo. Nada de aquí manda mensajes ni toca dinero.
import { applyPhrase, getNote, listNotes, newNote, noteDetail, noteMatches, noteOfAppointment, noteText, noteTitle, pieceEmpty, pieceLines, pieceName, refreshSheet, saveNote, type Note, type NoteRow } from './notes'
import { traeMedidas } from './noteReader'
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
export type NoteExtra = { kind?: 'libre'; customer?: string; contactId?: string; address?: string; /** La cita de esa visita: si ya tiene su nota, se le agrega. */ citaId?: string }
/** Cómo va a quedar una nota, sin guardar nada. `base`: la que ya existía, si es para agregarle. */
export type NotePlan = {
  base?: Note
  note: Note
  /** Lo nuevo o distinto, por pieza: «Puerta: ancho de 80 cm a 90 cm, muro 15 cm». */
  measures: string[]
  /** Cambia una medida que ya estaba anotada. */
  corrects: boolean
  warnings: string[]
  /** Se puede guardar con un «sí»: una nota nueva sin dudas, o un texto sin medidas. Lo demás se confirma viéndolo. */
  voz: boolean
}

/** Lo que `after` dice y `before` no, en renglones. */
function newMeasures(before: Note | undefined, after: Note): string[] {
  return after.pieces.flatMap((p) => {
    const old = before?.pieces.find((x) => x.id === p.id), was = old ? pieceLines(old) : [], now = pieceLines(p)
    const once = (rows: [string, string][], k: string) => rows.filter(([a]) => a === k).length === 1
    const say = now.filter(([a, v]) => !was.some(([x, y]) => x === a && y === v)).map(([a, v]) => {
      const from = once(was, a) && once(now, a) ? was.find(([x]) => x === a)![1] : ''
      return `${a.toLowerCase()} ${from ? `de ${from} a ${v}` : v}`
    })
    return say.length ? [`${pieceName(after, p)}: ${say.join(', ')}`] : old || pieceEmpty(p) ? [] : [pieceName(after, p)]
  })
}

/** Agregarle algo a una nota: las medidas van a sus campos y la frase se queda escrita al final. En una nota libre es solo texto. */
export function planAppend(base: Note, text: string, onlyText = base.type === 'libre'): NotePlan {
  const words = text.trim()
  if (!words) throw new Error('No dijiste qué anotar')
  const r = onlyText ? { note: { ...base, text: [base.text.trimEnd(), words].filter(Boolean).join('\n') }, changed: [], warnings: [] } : applyPhrase(base, words, undefined, true)
  // Lo que se estaba escribiendo en la pantalla y no se ha anotado se queda como está.
  const note = { ...r.note, ...(base.quick && { quick: base.quick }) }
  const corrects = r.changed.length > 0
  // Una medida mal entendida echa a perder una hoja: se ve antes, aunque no haya dudas y aunque la nota sea nueva.
  const mide = (n: Note) => JSON.stringify(n.pieces.map((p) => [p.id, p.mm, p.own]))
  const voz = !r.warnings.length && !corrects && !traeMedidas(words) && mide(note) === mide(base)
  return { base, note, measures: newMeasures(base, note), corrects, warnings: r.warnings, voz }
}

/** Cómo quedaría una nota nueva: con medidas («puerta 80 por 2.10, muro 15») van en sus campos; si no trae, es libre. */
/** Dos cifras o más, o una unidad: si nada llegó a un campo, se dice. */
const SUENA_A_MEDIDA = /\d{2}|\b(cms?|mm|mts?|metros?|cent[ií]metros?|mil[ií]metros?|pulgadas?|cuartos?)\b/i
export async function planNote(businessId: string, text: string, extra: NoteExtra = {}): Promise<NotePlan> {
  const words = text.trim()
  if (!words) throw new Error('La nota está vacía')
  if (extra.citaId) {
    const n = await noteOfAppointment(businessId, extra.citaId), saved = await getNote(businessId, n.id)
    if (saved && saved !== 'borrada') {
      // La dirección dicha es la buena; el cliente, solo si la nota no lo tenía.
      const p = planAppend(saved, words, extra.kind === 'libre' || saved.type === 'libre')
      return { ...p, note: { ...p.note, ...who({ address: extra.address, ...(!saved.customer?.trim() && { customer: extra.customer, contactId: extra.contactId }) }) } }
    }
    const { base: _b, ...plan } = planAppend(n, words, extra.kind === 'libre')
    return { ...plan, note: { ...plan.note, ...who(extra) }, measures: newMeasures(undefined, plan.note) }
  }
  const read = applyPhrase(newNote('medidas'), words, undefined, true), measured = extra.kind !== 'libre' && read.note.pieces.length > 0
  const note = { ...(measured ? read.note : { ...newNote('libre'), text: words }), ...who(extra) }
  const warnings = measured || (extra.kind !== 'libre' && traeMedidas(words)) ? [...read.warnings, ...(!measured && !read.warnings.length && SUENA_A_MEDIDA.test(words) ? ['no puse ninguna medida en sus campos: queda solo escrita'] : [])] : []
  return { note, measures: newMeasures(undefined, note), corrects: false, warnings, voz: !measured && !traeMedidas(words) }
}
const who = (x: NoteExtra) => ({ ...(x.customer?.trim() && { customer: x.customer.trim(), contactId: x.contactId }), ...(x.address?.trim() && { address: x.address.trim() }) })

/** Guarda lo planeado. Si la nota cambió entre tanto se juntan, y la hoja de su cotización se pone al día, como al salir de la pantalla. */
export async function savePlan(businessId: string, p: NotePlan): Promise<Note> {
  const { note } = await saveNote(businessId, p.note, p.base)
  if (note.quoteId) await refreshSheet(businessId, note.id)
  return note
}

/**
 * Guarda una nota nueva. Si el texto trae medidas («puerta 80 por 2.10, muro 15») quedan en sus campos y la frase se conserva;
 * si no, es una nota libre. `kind: 'libre'` la deja como texto aunque traiga números.
 */
export async function addNote(businessId: string, text: string, extra: NoteExtra = {}): Promise<AddedNote> {
  const plan = await planNote(businessId, text, extra), note = await savePlan(businessId, plan)
  return { id: note.id, title: noteTitle(note), text: noteText(note), warnings: plan.warnings, to: `/notas/${note.id}` }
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
