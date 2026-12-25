// Cuál teléfono trae el último precio. Una cotización (o venta) se sube completa: mover la etapa de la obra en un teléfono
// atrasado regresaría el precio que cambió el otro. Cada cambio de precio, cliente o artículos deja una marca (`edits`), y
// así se sabe si la copia de allá ya incluye lo de aquí.
import { stableKey } from './stableKey'
import { invoiceLocked } from './transactions'
import type { Quote, QuoterSnapshot, SaleInvoice, Transaction } from './types'

const MAX = 40
/** La lista de marcas con una nueva al final. */
export const stamped = (edits: string[] | undefined): string[] => [...(edits ?? []), crypto.randomUUID().slice(0, 8)].slice(-MAX)

/**
 * Huella corta de los muebles de una cotización, para saber si su 3D sigue siendo de ellos. No cuentan el precio, el cliente
 * ni si usa las piezas corregidas, y sale igual aunque la nube cambie el orden de las llaves.
 */
export function firmaMuebles(s: QuoterSnapshot | undefined): string {
  const sinTv = (x: unknown) => JSON.parse(JSON.stringify(x, (k, v: unknown) => (k === 'tv' ? undefined : v)) ?? 'null') as unknown
  const de = (f: { base?: unknown; med?: unknown; parts?: { base?: unknown }[] }) => [f.base, f.med, f.parts?.map((p) => p.base)]
  const t = stableKey(sinTv(s ? [de(s), s.cut?.more, s.lines?.map((l) => de(l.form))] : null))
  let a = 0x811c9dc5, b = 0x9e3779b1
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519) ^ (b >>> 15) }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36)
}

/** Lo que cambia junto con una marca. Lo demás (la obra, fotos, avisos) sigue siendo de cada teléfono. */
const QUOTE_FIELDS = ['title', 'contactId', 'validUntil', 'taxRate', 'discountCents', 'subtotalCents', 'taxCents', 'totalCents', 'advanceCents', 'payBy', 'notes', 'noSketch', 'quoter', 'house', 'houseInfo', 'chosenOption', 'optionApplied', 'optionBase', 'edits'] as const satisfies (keyof Quote)[]
const SALE_FIELDS = ['amountCents', 'concept', 'date', 'paymentMethod', 'status', 'dueDate', 'contactId', 'fromQuote', 'saleApart', 'edits', 'createdAt', 'createdBy'] as const satisfies (keyof Transaction)[]

/** La lista de opciones lleva su propia marca: guardarla no regresa el precio, ni cambiar el precio la borra. */
const OPTION_FIELDS = ['options', 'optionEdits'] as const satisfies (keyof Quote)[]
/** Lo que ampara una factura; sus renglones van en `SaleInvoice.lines`. */
const INVOICED_FIELDS = ['amountCents', 'concept', 'contactId'] as const satisfies (keyof Transaction)[]

type Row = { edits?: string[]; optionEdits?: string[]; createdAt?: string; deletedAt?: string; status?: string; amountCents?: number; invoice?: SaleInvoice }
type Merged<T> = { row?: T; took?: 'edit' | 'paid'; lines?: SaleInvoice['lines'] }

/** `row` con esos campos como los trae `from` (los que no trae, se quitan). */
function withFields<T extends Row>(row: T, from: Row, fields: readonly string[]): T {
  const out = { ...row } as Record<string, unknown>
  for (const k of fields) {
    const v = (from as Record<string, unknown>)[k]
    if (v === undefined) delete out[k]
    else out[k] = v
  }
  return out as T
}

/** ¿La factura `a` debe quedar en lugar de `b`? La misma: cancelada gana siempre. Dos distintas: la de verdad, la que sigue viva, la última. */
function invoiceBeats(a: SaleInvoice | undefined, b: SaleInvoice | undefined): boolean {
  if (!a || !b) return !!a
  if (a.id === b.id) return !!a.canceled && !b.canceled
  if (!a.test !== !b.test) return !a.test
  if (!a.canceled !== !b.canceled) return !a.canceled
  return !!a.at && !!b.at && a.at > b.at
}

const holds = (list: string[], last: string | undefined) => last === undefined || list.includes(last)
/** ¿Lo último que se cambió en `a` no está en `b`? Con la lista llena la marca pudo salirse: ahí no se sabe y se da por vista. */
const unseen = (a: string[] = [], b: string[] = []) => b.length < MAX && !holds(b, a.at(-1))
/** Cada teléfono hizo la venta por su cuenta, o los dos la cambiaron sin ver lo del otro. */
const apart = (a: Row, b: Row) => a.createdAt !== b.createdAt || (unseen(a.edits, b.edits) && unseen(b.edits, a.edits))
/** Los dos la anotaron pagada completa, cada uno por su lado y con otro total: solo puede quedar uno de los cobros. */
export const paidTwice = (a: Row, b: Row) => !a.deletedAt && !b.deletedAt && a.status === 'paid' && b.status === 'paid' && a.amountCents !== b.amountCents && apart(a, b)
/** Aquí hay un cambio de precio, cliente o artículos que la copia de allá no incluye. */
export const editUnseen = (local: Row, remote: Row) => unseen(local.edits, remote.edits)
const union = (mine: string[], theirs: string[]) => [...theirs.filter((e) => !mine.includes(e)), ...mine].slice(-MAX)

/**
 * Bajó una cotización o venta que aquí tiene un cambio sin subir. `took`: el precio, el cliente y los renglones son los de
 * allá (aquí solo se había movido otra cosa); si no, se quedan los de aquí. `row`: la fila corregida, o undefined si no cambia.
 * `unpaid`: aquí esa venta no tiene abonos. Una que allá ya está pagada nunca vuelve a «por cobrar» por una copia de aquí
 * que no lo sabía (los dos teléfonos hacen la misma venta, con el mismo id, al pasar la misma cotización). Si aquí hubo un
 * abono, también queda pagada: el abono no se borra y la venta avisa que pagó de más.
 * Con factura vigente en un solo lado, el importe y los renglones son los de ese lado: si son los de allá vienen en `lines`,
 * porque el servidor no vuelve a mandar renglones que no cambiaron.
 */
export function mergeEdits<T extends Row>(tbl: 'quote' | 'txn', local: T, remote: Row, unpaid: boolean): Merged<T> {
  if (local.deletedAt || remote.deletedAt) return {}
  const kept = mergeRow(tbl, local, remote, unpaid)
  if (tbl === 'quote') return mergeOptions(kept, local, remote)
  const row = kept.row ?? local
  if (invoiceBeats(remote.invoice, local.invoice)) {
    const withInvoice = { ...row, invoice: remote.invoice }
    // Una app vieja no manda los renglones: ahí solo se conserva la factura.
    if (!invoiceLocked(remote) || !remote.invoice?.lines) return { ...kept, row: withInvoice }
    return { row: withFields(withInvoice, remote, INVOICED_FIELDS), lines: remote.invoice.lines }
  }
  if (invoiceLocked(local) && local.invoice!.id !== remote.invoice?.id) return { row: withFields(row, local, INVOICED_FIELDS) }
  return kept
}

/**
 * Bajó una venta que aquí no tenía cambios pendientes, pero el otro teléfono la subió sin haber visto la de aquí (los dos
 * sincronizaron casi al mismo tiempo): regresaría a «por cobrar» una ya pagada, o borraría su factura (o que se canceló).
 * La de aquí se junta con ella y se vuelve a subir. Solo pasa de «por cobrar» a pagada, así que no hay ida y vuelta.
 * Si las dos están pagadas con otro total queda la mayor, igual en los dos teléfonos: es dinero que sí se anotó.
 */
export function staleSale(local: Row, remote: Row): boolean {
  if (local.deletedAt || remote.deletedAt) return false
  const last = local.edits?.at(-1)
  const mine = local.createdAt !== remote.createdAt || (!!last && !remote.edits?.includes(last))
  if (paidTwice(local, remote) && local.amountCents! > remote.amountCents!) return true
  return (mine && local.status === 'paid' && remote.status === 'credit') || invoiceBeats(local.invoice, remote.invoice)
}

/** Lo mismo para una cotización: la que llega no incluye el último precio (o las últimas opciones) de aquí. */
export const staleQuote = (local: Row, remote: Row): boolean =>
  !local.deletedAt && !remote.deletedAt && (unseen(local.edits, remote.edits) || unseen(local.optionEdits, remote.optionEdits))

/**
 * Junta la que llegó con la de aquí. Aquí no había cambios sin subir, así que lo demás (la etapa de la obra, fotos) es lo de
 * allá. `clash`: los dos cambiaron el precio (o las opciones); quedó lo de aquí. La marca viaja, así que no hay ida y vuelta.
 */
export function mergeStaleQuote<T extends Row>(local: T, remote: Row): Merged<T> & { clash: boolean } {
  const merged = mergeEdits('quote', local, remote, true)
  const both = (k: 'edits' | 'optionEdits') => unseen(local[k], remote[k]) && unseen(remote[k], local[k])
  return { ...merged, row: withFields(remote as T, merged.row ?? local, [...QUOTE_FIELDS, ...OPTION_FIELDS]), clash: both('edits') || both('optionEdits') }
}

function mergeOptions<T extends Row>(kept: Merged<T>, local: T, remote: Row): Merged<T> {
  const mine = local.optionEdits ?? [], theirs = remote.optionEdits ?? []
  // Guardadas antes de que las opciones tuvieran su marca: van con el precio, como siempre.
  if (mine.at(-1) === theirs.at(-1)) return kept.took ? { ...kept, row: withFields(kept.row!, remote, OPTION_FIELDS) } : kept
  if (holds(theirs, mine.at(-1))) return { ...kept, row: withFields(kept.row ?? local, remote, OPTION_FIELDS) }
  if (holds(mine, theirs.at(-1))) return kept
  return { ...kept, row: { ...(kept.row ?? local), optionEdits: union(mine, theirs) } }
}

function mergeRow<T extends Row>(tbl: 'quote' | 'txn', local: T, remote: Row, unpaid: boolean): Merged<T> {
  const mine = local.edits ?? [], theirs = remote.edits ?? []
  const same = mine.at(-1) === theirs.at(-1)
  // Cada teléfono hizo la venta por su cuenta: sus marcas no se comparan.
  const twins = tbl === 'txn' && local.createdAt !== remote.createdAt
  const behind = !twins && !same && holds(theirs, mine.at(-1))
  const ahead = !twins && !same && holds(mine, theirs.at(-1))
  const paid = tbl === 'txn' && remote.status === 'paid' && (local.status === 'credit' ? (unpaid || twins || !same) && !ahead : twins && remote.amountCents! > local.amountCents!)
  if (behind || paid) return { row: withFields(local, remote, tbl === 'quote' ? QUOTE_FIELDS : SALE_FIELDS), took: paid ? 'paid' : 'edit' }
  // Los dos cambiaron el precio: gana el de aquí, y se apunta que ya incluye lo de allá.
  if (!same && !ahead) return { row: { ...local, edits: union(mine, theirs) } }
  return {}
}
