// Cuál teléfono trae el último precio. Una cotización (o venta) se sube completa: mover la etapa de la obra en un teléfono
// atrasado regresaría el precio que cambió el otro. Cada cambio de precio, cliente o artículos deja una marca (`edits`), y
// así se sabe si la copia de allá ya incluye lo de aquí.
import type { Quote, Transaction } from './types'

const MAX = 40
/** La lista de marcas con una nueva al final. */
export const stamped = (edits: string[] | undefined): string[] => [...(edits ?? []), crypto.randomUUID().slice(0, 8)].slice(-MAX)

/** Lo que cambia junto con una marca. Lo demás (la obra, fotos, avisos) sigue siendo de cada teléfono. */
const QUOTE_FIELDS = ['title', 'contactId', 'validUntil', 'taxRate', 'discountCents', 'subtotalCents', 'taxCents', 'totalCents', 'advanceCents', 'payBy', 'notes', 'noSketch', 'quoter', 'house', 'houseInfo', 'options', 'chosenOption', 'optionApplied', 'optionBase', 'edits'] as const satisfies (keyof Quote)[]
const SALE_FIELDS = ['amountCents', 'concept', 'date', 'paymentMethod', 'status', 'dueDate', 'contactId', 'fromQuote', 'saleApart', 'edits', 'createdAt', 'createdBy'] as const satisfies (keyof Transaction)[]

type Row = { edits?: string[]; createdAt?: string; deletedAt?: string; status?: string; invoice?: unknown }

/**
 * Bajó una cotización o venta que aquí tiene un cambio sin subir. `took`: el precio, el cliente y los renglones son los de
 * allá (aquí solo se había movido otra cosa); si no, se quedan los de aquí. `row`: la fila corregida, o undefined si no cambia.
 * `unpaid`: aquí esa venta no tiene abonos. Una que allá ya está pagada nunca vuelve a «por cobrar» por una copia de aquí
 * que no lo sabía (los dos teléfonos hacen la misma venta, con el mismo id, al pasar la misma cotización). Si cada uno hizo la
 * suya y aquí hubo un abono, también queda pagada: el abono no se borra y la obra avisa que pagó de más.
 * La factura de allá tampoco se pierde, aunque aquí se haya cambiado la venta.
 */
export function mergeEdits<T extends Row>(tbl: 'quote' | 'txn', local: T, remote: Row, unpaid: boolean): { row?: T; took?: 'edit' | 'paid' } {
  if (local.deletedAt || remote.deletedAt) return {}
  const kept = mergeRow(tbl, local, remote, unpaid)
  return remote.invoice && !local.invoice ? { ...kept, row: { ...(kept.row ?? local), invoice: remote.invoice } } : kept
}

function mergeRow<T extends Row>(tbl: 'quote' | 'txn', local: T, remote: Row, unpaid: boolean): { row?: T; took?: 'edit' | 'paid' } {
  const mine = local.edits ?? [], theirs = remote.edits ?? []
  const same = mine.at(-1) === theirs.at(-1)
  // Cada teléfono hizo la venta por su cuenta: sus marcas no se comparan.
  const twins = tbl === 'txn' && local.createdAt !== remote.createdAt
  const holds = (list: string[], last: string | undefined) => last === undefined || list.includes(last)
  const behind = !twins && !same && holds(theirs, mine.at(-1))
  const ahead = !twins && !same && holds(mine, theirs.at(-1))
  const paid = tbl === 'txn' && remote.status === 'paid' && local.status === 'credit' && (unpaid || twins) && !ahead
  if (behind || paid) {
    const row = { ...local } as Record<string, unknown>
    for (const k of tbl === 'quote' ? QUOTE_FIELDS : SALE_FIELDS) {
      const v = (remote as Record<string, unknown>)[k]
      if (v === undefined) delete row[k]
      else row[k] = v
    }
    return { row: row as T, took: paid ? 'paid' : 'edit' }
  }
  // Los dos cambiaron el precio: gana el de aquí, y se apunta que ya incluye lo de allá.
  if (!same && !ahead) return { row: { ...local, edits: [...theirs.filter((e) => !mine.includes(e)), ...mine].slice(-MAX) } }
  return {}
}
