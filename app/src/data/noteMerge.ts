// Dos teléfonos (o dos pestañas) cambiaron la misma nota o el mismo renglón de la lista: se junta lo de los dos.
// `base` es lo que había antes de que cada quien cambiara lo suyo; sin ella solo se suma, no se quita nada.
// Si los dos cambiaron el mismo dato se queda el de aquí y el otro se conserva a la vista, nunca se pierde.
import { db } from './db'
import { cmTexto } from './medida'
import type { Note, NotePiece, OwnMeasure } from './notes'
import type { ShopLine } from './shoppingNotes'
import { VISIT_TEMPLATES, visitTemplate } from './visitSheet'

type Bag = Record<string, unknown>
/** La nube regresa los campos en otro orden: se comparan ordenados y sin los vacíos. */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).filter(([, y]) => y !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))) : x)) ?? ''
const same = (a: unknown, b: unknown) => a === b || canon(a) === canon(b)
const blank = (v: unknown) => v === undefined || v === null || v === '' || v === 0
/** Lo que cuenta como cambio: el nombre se arma solo y las fechas las pone la base. */
export const noteSign = (n: Note) => canon({ ...n, name: undefined, createdAt: undefined, updatedAt: undefined })

/** Un dato: el que cambió. `lost`: los dos lo cambiaron distinto, y es lo que se queda fuera. */
function pick<T>(base: T | undefined, mine: T, theirs: T): { v: T; lost?: T } {
  if (same(mine, theirs) || same(theirs, base)) return { v: mine }
  if (same(mine, base) || blank(mine)) return { v: theirs }
  return blank(theirs) ? { v: mine } : { v: mine, lost: theirs }
}

/** Renglones de texto: los de aquí, sin los que allá se quitaron y con los que allá se agregaron (antes de los nuevos de aquí, donde se está escribiendo). */
function mergeText(base: string | undefined, mine: string, theirs: string): string {
  if (same(mine, theirs) || theirs === base) return mine
  if (mine === base) return theirs
  const m = mine.split('\n'), t = theirs.split('\n'), b = base === undefined ? m.filter((l) => t.includes(l)) : base.split('\n')
  const count = (list: string[]) => { const c = new Map<string, number>(); for (const l of list) c.set(l, (c.get(l) ?? 0) + 1); return c }
  /** Los de `a` que no están en `x`, contando repetidos. */
  const minus = (a: string[], x: string[]) => { const c = count(x); return a.filter((l) => { const n = c.get(l) ?? 0; if (n) c.set(l, n - 1); return !n }) }
  const gone = count(minus(b, t)), kept = m.filter((l) => { const n = gone.get(l) ?? 0; if (n) gone.set(l, n - 1); return !n })
  const added = minus(minus(t, b), minus(m, b)).filter((l) => l.trim())
  let at = kept.length
  while (at > 0 && !b.includes(kept[at - 1])) at--
  return [...kept.slice(0, at), ...added, ...kept.slice(at)].join('\n')
}

/** Cosas con id: se quita la que un lado quitó y el otro no tocó; la que cambió se junta. */
function mergeList<T extends { id: string }>(base: T[] | undefined, mine: T[], theirs: T[], join: (b: T | undefined, m: T, t: T) => T): T[] {
  const was = new Map(base?.map((x) => [x.id, x])), there = new Map(theirs.map((x) => [x.id, x])), here = new Set(mine.map((x) => x.id))
  const out = mine.flatMap((m) => {
    const t = there.get(m.id), b = was.get(m.id)
    if (t) return [join(b, m, t)]
    return b && same(b, m) ? [] : [m]
  })
  theirs.forEach((t, i) => {
    const b = was.get(t.id)
    if (here.has(t.id) || (b && same(b, t))) return
    const before = theirs.slice(0, i).reverse().find((x) => out.some((o) => o.id === x.id))
    out.splice(before ? out.findIndex((o) => o.id === before.id) + 1 : out.length, 0, t)
  })
  return out
}
const mergeSet = (base: string[] = [], mine: string[] = [], theirs: string[] = []) => [...mine.filter((x) => theirs.includes(x) || !base.includes(x)), ...theirs.filter((x) => !mine.includes(x) && !base.includes(x))]

const fieldName = (kind: string, k: string) => (visitTemplate(kind).fields.find((f) => f.k === k) ?? VISIT_TEMPLATES.flatMap((t) => t.fields).find((f) => f.k === k))?.label ?? k

/** Junta dos versiones de una nota. `lost`: lo que los dos cambiaron distinto, ya anotado aparte en la nota. `quiet`: es un «Deshacer», eso no se anota. */
export function mergeNote(base: Note | undefined, mine: Note, theirs: Note, quiet = false): { note: Note; lost: string[] } {
  if (noteSign(mine) === noteSign(theirs)) return { note: mine, lost: [] }
  const lost: string[] = [], lines: string[] = []
  const say = (t: string) => { if (quiet) return; lost.push(t); lines.push(`En otro teléfono: ${t}`) }
  const own = (b: OwnMeasure | undefined, m: OwnMeasure, t: OwnMeasure): OwnMeasure => {
    const name = pick(b?.name, m.name, t.name), mm = pick(b?.mm, m.mm, t.mm), raw = pick(b?.raw, m.raw, t.raw).v
    if (name.lost !== undefined || mm.lost !== undefined) say(`${t.name.trim() || 'otra medida'} ${cmTexto(t.mm)} cm`)
    return { id: m.id, name: name.v, mm: mm.v, ...(raw && { raw }) }
  }
  const piece = (b: NotePiece | undefined, m: NotePiece, t: NotePiece): NotePiece => {
    const kind = pick(b?.kind, m.kind, t.kind).v, name = pick(b?.name, m.name, t.name), title = `${visitTemplate(kind).corto}${name.v ? ` ${name.v}` : ''}`
    if (name.lost) say(`${title}: ${name.lost}`)
    const mm: Record<string, number> = {}, texts: Record<string, string> = {}, more: OwnMeasure[] = []
    for (const k of new Set([...Object.keys(m.mm), ...Object.keys(t.mm)])) {
      const x = pick(b?.mm[k], m.mm[k], t.mm[k])
      if (x.v > 0) mm[k] = x.v
      if (x.lost && !quiet) {
        lost.push(`${title}, ${fieldName(kind, k).toLowerCase()}: ${cmTexto(x.lost)} cm`)
        // Siempre el mismo id: si se vuelve a juntar, no se repite.
        more.push({ id: `otro-${m.id}-${k}-${x.lost}`, name: `${fieldName(kind, k)} (otro teléfono)`, mm: x.lost })
      }
    }
    for (const k of new Set([...Object.keys(m.texts), ...Object.keys(t.texts)])) {
      const x = pick(b?.texts[k], m.texts[k], t.texts[k])
      if (x.v) texts[k] = x.v
      if (x.lost) say(`${title}, ${fieldName(kind, k).toLowerCase()}: ${x.lost}`)
    }
    const mix = mergeList(b?.own, m.own, t.own, own)
    return { ...m, kind, name: name.v, mm, texts, checks: mergeSet(b?.checks, m.checks, t.checks), own: [...mix, ...more.filter((o) => !mix.some((x) => x.id === o.id))] }
  }
  const pieces = mergeList(base?.pieces, mine.pieces, theirs.pieces, piece)
  const one = <K extends 'type' | 'quoteId' | 'citaId' | 'address' | 'quick' | 'customer'>(k: K, label?: string) => { const x = pick<Note[K]>(base?.[k], mine[k], theirs[k]); if (x.lost && label !== undefined) say(`${label}${x.lost}`); return x.v }
  const customer = one('customer', 'cliente ')
  const photos = mergeSet(base?.photos, mine.photos, theirs.photos)
  const note: Note = {
    ...mine, type: one('type'), pieces, customer, contactId: customer === mine.customer && customer !== theirs.customer ? mine.contactId : pick(base?.contactId, mine.contactId, theirs.contactId).v,
    address: one('address', 'dirección '), quick: one('quick', ''), quoteId: one('quoteId'), citaId: one('citaId'), photos: photos.length ? photos : undefined, text: '',
  }
  const text = mergeText(base?.text, mine.text, theirs.text), fresh = lines.filter((l) => !text.split('\n').includes(l))
  note.text = [text, ...fresh].filter((x, i) => i > 0 || x).join('\n')
  for (const k of Object.keys(note) as (keyof Note)[]) if (note[k] === undefined) delete note[k]
  return { note, lost }
}

/** Junta dos versiones de un renglón por comprar: palomearlo en uno y corregirlo en otro no se estorban. */
export function mergeShop(base: ShopLine | undefined, mine: ShopLine, theirs: ShopLine): { line: ShopLine; lost: boolean } {
  const line: Bag = { id: mine.id }, b = (base ?? {}) as unknown as Bag, m = mine as unknown as Bag, t = theirs as unknown as Bag
  let lost = false
  for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) {
    // La paloma se compara por sí o no: la hora distinta no es otro dato.
    const x = k === 'done' && b[k] === undefined ? { v: m[k] ?? t[k], lost: undefined } : k === 'id' ? { v: mine.id, lost: undefined } : same(m[k], t[k]) || same(t[k], b[k]) ? { v: m[k], lost: undefined } : same(m[k], b[k]) ? { v: t[k], lost: undefined } : { v: m[k], lost: t[k] }
    if (x.v !== undefined) line[k] = x.v
    if (k === 'text' && x.lost) { line.other = x.lost; lost = true }
    else if (x.lost !== undefined) lost = true
  }
  return { line: line as unknown as ShopLine, lost }
}

// ---------- De dónde partió cada cambio sin subir ----------

const BASE = (id: string) => `base:${id}`
/** Antes del primer cambio sin subir se guarda cómo estaba la fila (solo en este teléfono). Va en la misma transacción del cambio. */
export async function rememberBase(id: string, data: unknown): Promise<void> {
  if (await db.outbox.where({ tbl: 'doc', rowId: id }).count()) return
  await db.syncState.put({ key: BASE(id), value: data })
}
type Row = { id: string; kind?: string; data?: unknown; deletedAt?: string; updatedAt?: string }
type Kv = { get: (k: string) => Promise<{ value: unknown } | undefined>; put: (r: { key: string; value: unknown }) => Promise<unknown>; delete: (k: string) => Promise<void> }
export const mergesDoc = (kind: unknown): boolean => kind === 'note' || kind === 'compra'

// ---------- Qué ha visto cada teléfono ----------
// La nube guarda la última fila que le llega, aunque quien la subió no haya visto la anterior. Por eso cada fila viaja con `vv`:
// cuántas veces la ha subido cada teléfono que ya venía junto en ella. Si llega una que no trae lo que este teléfono subió, lo
// pisó sin verlo: se vuelve a juntar y se sube otra vez. Se guarda aquí, así que cerrar la app no lo borra.

type Vv = Record<string, number>
type Version = { vv: Vv; data: unknown; gone?: boolean }
type Seen = { vv: Vv; /** Las últimas que vio o subió, la más nueva al final: de aquí sale de dónde partió el otro. */ hist: Version[] }
const SEEN = (id: string) => `visto:${id}`
const DEVICE = 'equipo'
const KEEP = 6
const within = (a: Vv, b: Vv) => Object.entries(a).every(([k, n]) => (b[k] ?? 0) >= n)
const equal = (a: Vv, b: Vv) => within(a, b) && within(b, a)
const join = (a: Vv, b: Vv): Vv => { const out = { ...a }; for (const [k, n] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, n); return out }
const seenOf = async (state: Kv, id: string): Promise<Seen> => ((await state.get(SEEN(id)))?.value as Seen | undefined) ?? { vv: {}, hist: [] }
const saveSeen = (state: Kv, id: string, vv: Vv, hist: Version[]) => state.put({ key: SEEN(id), value: { vv, hist: hist.slice(-KEEP) } })

/** Justo antes de subir una nota o un renglón: anota aquí lo que se va a mandar y regresa la marca con la que viaja. */
export async function stampDoc(state: Kv, row: Row): Promise<Vv> {
  let device = (await state.get(DEVICE))?.value as string | undefined
  if (!device) await state.put({ key: DEVICE, value: (device = crypto.randomUUID().slice(0, 8)) })
  const seen = await seenOf(state, row.id), hist = [...seen.hist], last = hist[hist.length - 1]
  // Otro intento de lo mismo (se perdió la respuesta): no es otra versión.
  if (last && equal(last.vv, seen.vv) && (last.vv[device] ?? 0) > 0 && !last.gone === !row.deletedAt && same(last.data, row.data)) return seen.vv
  const base = hist.length ? undefined : (await state.get(BASE(row.id)))?.value
  if (base !== undefined) hist.push({ vv: seen.vv, data: base })
  const vv = { ...seen.vv, [device]: (seen.vv[device] ?? 0) + 1 }
  await saveSeen(state, row.id, vv, [...hist, { vv, data: row.data, ...(row.deletedAt && { gone: true }) }])
  return vv
}

/** Lo que cuenta de un renglón que se borró allá: haberlo corregido, no palomearlo. */
const shopSign = (l: unknown) => canon({ ...(l as object), done: undefined, order: undefined, other: undefined, noExpense: undefined, expenseId: undefined })

export type Received<T> = { row: T; /** Se guarda además: lo que se escribió aquí de algo que allá se borró, o lo recuperado con «Deshacer». */ copy?: T; lost: boolean; /** Hay que volver a subirla. */ up: boolean }
/**
 * Llegó de la nube una nota o un renglón. `pending`: aquí tiene un cambio sin subir. `own`: solo para filas sin marca, es lo que
 * este teléfono acaba de subir. `restored`: la copia viva de una que aquí se borró y se recuperó.
 */
export async function receiveDoc<T extends Row>(state: Kv, local: T | undefined, incoming: T & { vv?: Vv }, pending: boolean, own: boolean, restored?: T): Promise<Received<T>> {
  const { vv, ...rest } = incoming, remote = rest as unknown as T, id = remote.id
  const seen = await seenOf(state, id)
  const take = async (): Promise<Received<T>> => {
    // Lo que había aquí antes también se recuerda: otro teléfono pudo haber partido de ahí.
    const was: Version[] = seen.hist.length || !local || !vv ? seen.hist : [{ vv: seen.vv, data: local.data }]
    if (vv) await saveSeen(state, id, vv, local ? [...was.filter((h) => !equal(h.vv, vv)), { vv, data: remote.data, ...(remote.deletedAt && { gone: true }) }] : [])
    else await state.delete(SEEN(id))
    await state.delete(BASE(id))
    return { row: remote, lost: false, up: false }
  }
  if (!local || (local.deletedAt && remote.deletedAt) || (!pending && (!vv || within(seen.vv, vv)))) return take()

  const before = (await state.get(BASE(id)))?.value
  let base = before
  if (vv) {
    const from = [...seen.hist].reverse().find((h) => within(h.vv, vv))
    base = from ? from.data : within(seen.vv, vv) ? before : undefined
    // Ya la conocía: es lo que este teléfono subió (o algo más viejo) y aquí va más adelante.
    const twin = seen.hist.find((h) => equal(h.vv, vv)) ?? (seen.hist.length ? undefined : { data: before, gone: false })
    own = within(vv, seen.vv) && !!remote.deletedAt === !!twin?.gone && (twin?.data === undefined || same(twin.data, remote.data))
    if (own) return { row: local, lost: false, up: !pending }
    await saveSeen(state, id, join(seen.vv, vv), [...seen.hist.filter((h) => !equal(h.vv, vv)), { vv, data: remote.data, ...(remote.deletedAt && { gone: true }) }])
  }
  if (remote.deletedAt) {
    const sign = local.kind === 'note' ? (x: unknown) => noteSign(x as Note) : shopSign
    if (base !== undefined && sign(base) === sign(local.data)) return { row: remote, lost: false, up: false }
    // Una fila borrada ya no revive en la nube: lo que se escribió aquí queda en una copia.
    const copy = crypto.randomUUID()
    return { row: remote, copy: { ...local, id: copy, data: { ...(local.data as object), id: copy }, restoredFrom: local.id }, lost: false, up: false }
  }
  await state.put({ key: BASE(id), value: remote.data })
  if (own) return { row: local, lost: false, up: false }
  const mix = (mine: unknown): { data: unknown; lost: boolean } => {
    if (local.kind === 'compra') { const r = mergeShop(base as ShopLine | undefined, mine as ShopLine, remote.data as ShopLine); return { data: r.line, lost: r.lost } }
    const r = mergeNote(base as Note | undefined, mine as Note, remote.data as Note)
    return { data: r.note, lost: r.lost.length > 0 }
  }
  const m = mix(local.data), row = { ...local, data: m.data }
  // Aquí se borró: se queda borrada, pero «Deshacer» trae también lo que cambió allá.
  if (local.deletedAt) return { row, ...(restored && { copy: { ...restored, data: { ...(mix({ ...(restored.data as object), id }).data as object), id: restored.id } } }), lost: false, up: !pending }
  if (!pending && same(m.data, remote.data)) return { row: remote, lost: false, up: false }
  return { row, lost: m.lost, up: !pending }
}
