// Motor de sincronización: sube lo que hay en `outbox`, descarga lo nuevo del servidor y recalcula el stock.
// No sabe nada de Supabase: habla con un `SyncTransport` (ver replica/sync-design.md).
import { isNetworkError } from './backend'
import { CLASH_KEY, type Clash } from './clash'
import Dexie from 'dexie'
import { citaDeLaNube } from '../data/citaNube'
import { db as appDb, type AppDB } from '../data/db'
import { liveCopy, type Doc } from '../data/docs'
import { editUnseen, mergeEdits, mergeStaleQuote, paidTwice, staleQuote, staleSale } from '../data/edits'
import { keepJob, keepSale } from '../data/jobs'
import { mergesDoc, receiveDoc, rememberBase, stampDoc } from '../data/noteMerge'
import { juntaRetacera } from '../data/offcuts'
import { roundQty } from '../data/quantity'
import { settlePairs, stockWatchKey } from '../data/salePair'
import { invoiceLocked, lineKey } from '../data/transactions'
import { juntaDespiece } from '../data/versiones'
import type { Business, ProductVariant, Quote, StockMovement, Transaction, TransactionItem } from '../data/types'
import { diag } from './diag'
import { markRemote } from './outbox'
import { type PhotoStore, syncPhotos } from './photos'
import { CHILD_TABLES, CHILDREN_OF, type ChildTable, cursorKey, LEDGER_TABLES, LOCAL_FIELDS, ROW_TABLES, tableKind } from './tables'

type Data = Record<string, unknown>

export type Change = { tbl: string; row: Data } | { tbl: string; parentId: string; rows: Data[] }
export interface Assigned {
  tbl: string
  id: string
  number: number
}
export interface PullRow {
  tbl: string
  id: string
  parent_id: string | null
  data: Data
  deleted_at: string | null
  rev: number | string
}
export interface SyncTransport {
  /** `signal`: la vuelta se soltó; la petición debe cortarse para que no llegue tarde y pise algo más nuevo. */
  push(businessId: string, changes: Change[], signal?: AbortSignal): Promise<Assigned[]>
  pull(businessId: string, after: number, limit: number, signal?: AbortSignal): Promise<PullRow[]>
  /** Fotos en Storage; sin esto (versión sin servidor) las fotos solo viven en el dispositivo. */
  photos?: PhotoStore
}

const SYNCED = [...ROW_TABLES, ...LEDGER_TABLES, ...Object.keys(CHILD_TABLES)]
const PUSH_BATCH = 200
const PULL_PAGE = 500
// Una obra con fotos pesa de 1 a 2 MB: los envíos se arman por peso para que con mala señal cada uno alcance a subir.
const PUSH_MAX_CHARS = 800_000

/** Una vuelta que ya se soltó no sigue: ni manda, ni guarda nada más. */
function stopIfReleased(signal?: AbortSignal) {
  if (signal?.aborted) throw signal.reason ?? new Error('timeout: la vuelta se soltó')
}

const uploadKey = (businessId: string) => `upload:${businessId}`

/** A qué negocio pertenece una fila (el negocio mismo no tiene businessId). */
const businessOf = (tbl: string, row: Data) => (tbl === 'business' ? row.id : row.businessId) as string | undefined

/** La fila tal como viaja: sin los campos que solo viven en el dispositivo. */
function toServer(tbl: string, row: Data): Data {
  // Un teléfono sin actualizar no conoce los recordatorios y su Inicio falla: a él le llegan como «Otra cita».
  if (tbl === 'appointment' && row.kind === 'recordatorio') return { ...row, kind: 'otro', recordatorio: true }
  const local = LOCAL_FIELDS[tbl]
  if (!local) return row
  const out = { ...row }
  for (const f of local) delete out[f]
  return out
}

/** La fila como se guarda aquí (ver `toServer`). */
const fromServer = (tbl: string, data: Data): Data => (tbl === 'appointment' ? citaDeLaNube(data) : data)

/** Lo último que este teléfono subió de cada fila: así, cuando regresa en la descarga, no se confunde con el cambio de otra persona. */
const sent = new Map<string, string>()
const CLASH_NAME: Record<string, string> = { quote: 'una cotización', contact: 'un contacto', product: 'un producto', appointment: 'una cita', txn: 'una venta o gasto', order: 'un pedido', doc: 'un plano o diseño' }
const CLASH_DOC: Record<string, string> = { note: 'una nota', notePhoto: 'una foto de una nota', compra: 'algo de tu lista por comprar' }
/** `theirs`: se quedó lo del otro teléfono. */
function noteClash(tbl: string, id: string, row: Data, theirs = false, o: { copia?: string; both?: boolean } = {}) {
  // Una nota o un renglón de la lista trae su nombre adentro.
  const local: Data = tbl === 'doc' && row.data && typeof row.data === 'object' ? { name: (row.data as Data).name ?? (row.data as Data).text, kind: row.kind } : row
  const { copia, both } = o
  const what = copia ? 'un despiece' : (tbl === 'doc' && CLASH_DOC[String(local.kind)]) || CLASH_NAME[tbl]
  if (!what || typeof localStorage === 'undefined') return
  try {
    const list = (JSON.parse(localStorage.getItem(CLASH_KEY) ?? '[]') as (Clash & { id?: string })[]).filter((c) => c.id !== id).slice(-4)
    const name = typeof local.name === 'string' ? local.name : typeof local.title === 'string' ? local.title : typeof local.concept === 'string' ? local.concept : typeof local.number === 'number' ? `#${local.number}` : ''
    localStorage.setItem(CLASH_KEY, JSON.stringify([...list, { id, what, name, at: Date.now(), ...(theirs && { theirs }), ...(copia && { copia }), ...(both && { both }) }]))
    globalThis.dispatchEvent?.(new Event(CLASH_KEY))
  } catch { /* sin espacio: no se avisa */ }
}

/** Arma los cambios de unas filas (cada documento con todas sus líneas actuales). Las filas que ya no existen se omiten. */
async function buildChanges(db: AppDB, businessId: string, keys: { tbl: string; rowId: string }[]): Promise<Change[]> {
  const changes: Change[] = []
  const seen = new Set<string>()
  for (const { tbl, rowId } of keys) {
    const key = `${tbl}:${rowId}`
    if (seen.has(key)) continue
    seen.add(key)
    const row = (await db.table(tbl).get(rowId)) as Data | undefined
    if (!row || businessOf(tbl, row) !== businessId) continue
    const children = CHILDREN_OF[tbl]
    const rows = children && ((await db.table(children.table).where(children.field).equals(rowId).toArray()) as Data[])
    // La factura viaja con sus renglones: el servidor no reenvía los que no cambiaron, y al otro teléfono le pueden faltar.
    const invoice = (row as Partial<Transaction>).invoice
    const full = tbl === 'txn' && invoice && invoiceLocked({ invoice }) ? { ...row, invoice: { ...invoice, lines: rows } } : row
    changes.push({ tbl, row: toServer(tbl, full) })
    if (children) changes.push({ tbl: children.table, parentId: rowId, rows: rows! })
  }
  return changes
}

/** Guarda los folios que asignó el servidor (sin volver a ponerlos en la cola). */
async function applyAssigned(db: AppDB, assigned: Assigned[], doneSeqs: number[]) {
  await db.transaction('rw', [db.outbox, db.quote, db.order], async () => {
    markRemote(Dexie.currentTransaction.idbtrans)
    await db.outbox.bulkDelete(doneSeqs)
    for (const a of assigned) {
      if (a.tbl !== 'quote' && a.tbl !== 'order') continue
      await db.table(a.tbl).where('id').equals(a.id).modify((r: { number: number; numberPending?: boolean }) => {
        r.number = a.number
        delete r.numberPending
      })
    }
  })
}

/** Una fila con sus líneas (viajan juntas, la fila primero) y las entradas de la cola que quedan resueltas al subirla. */
interface Unit {
  changes: Change[]
  seqs: number[]
  size: number
}

const unitOf = (changes: Change[], seqs: number[] = []): Unit => ({ changes, seqs, size: JSON.stringify(changes).length })

/** Las notas y la lista por comprar viajan con la marca de lo que este teléfono ya vio (ver noteMerge.ts). Se guarda antes de mandar. */
async function stampUnits(db: AppDB, units: Unit[]) {
  const rows = units.flatMap((u) => u.changes).flatMap((c) => ('row' in c && c.tbl === 'doc' && mergesDoc(c.row.kind) ? [c] : []))
  if (!rows.length) return
  await db.transaction('rw', db.syncState, async () => {
    for (const c of rows) c.row = { ...c.row, vv: await stampDoc(db.syncState, c.row as never) }
  })
}

/** Parte las filas en envíos de hasta `PUSH_MAX_CHARS`; una fila más pesada que eso viaja sola. */
function byWeight(units: Unit[]): Unit[][] {
  const groups: Unit[][] = []
  let size = 0
  for (const u of units) {
    if (!groups.length || size + u.size > PUSH_MAX_CHARS) {
      groups.push([])
      size = 0
    }
    groups[groups.length - 1].push(u)
    size += u.size
  }
  return groups
}

/**
 * Manda un envío. Si el servidor lo rechaza (no es falla de red) y trae varias filas, lo parte a la mitad hasta
 * aislar la fila mala: las demás suben y esa se queda en la cola. Devuelve el error de la fila mala, si hubo.
 */
async function sendUnits(transport: SyncTransport, businessId: string, units: Unit[], onSent: (assigned: Assigned[], units: Unit[]) => Promise<void>, signal?: AbortSignal): Promise<unknown> {
  stopIfReleased(signal)
  const changes = units.flatMap((u) => u.changes)
  let assigned: Assigned[] = []
  try {
    if (changes.length) assigned = await transport.push(businessId, changes, signal)
  } catch (e) {
    if (isNetworkError(e)) throw e
    if (units.length === 1) return e
    const half = Math.ceil(units.length / 2)
    const first = await sendUnits(transport, businessId, units.slice(0, half), onSent, signal)
    const second = await sendUnits(transport, businessId, units.slice(half), onSent, signal)
    return first ?? second
  }
  await onSent(assigned, units)
  return undefined
}

/** Sube todo lo pendiente de este negocio. Devuelve cuántas filas subió. Si el servidor rechazó alguna, sube las demás y al final lanza ese error. */
export async function push(db: AppDB, transport: SyncTransport, businessId: string, onStep?: (step: SyncStep) => void, signal?: AbortSignal): Promise<number> {
  const step = (s: SyncStep) => {
    stopIfReleased(signal)
    onStep?.(s)
  }
  let after = 0
  let pushed = 0
  let rejected: unknown
  for (;;) {
    step('push:leer-cola')
    const entries = await db.outbox.where('seq').above(after).limit(PUSH_BATCH).toArray()
    if (!entries.length) {
      if (rejected !== undefined) throw rejected
      return pushed
    }
    after = entries[entries.length - 1].seq!
    step(`push:armar-${entries.length}`)
    const { units, gone } = await db.transaction('r', SYNCED.map((t) => db.table(t)), async () => {
      const byRow = new Map<string, Unit>()
      const gone: number[] = []
      for (const e of entries) {
        const row = (await db.table(e.tbl).get(e.rowId)) as Data | undefined
        // Las entradas de otro negocio se quedan en la cola (T14); las de filas que ya no existen se descartan.
        if (row && businessOf(e.tbl, row) !== businessId) continue
        if (!row) {
          gone.push(e.seq!)
          continue
        }
        const key = `${e.tbl}:${e.rowId}`
        let unit = byRow.get(key)
        if (!unit) byRow.set(key, (unit = unitOf(await buildChanges(db, businessId, [e]))))
        unit.seqs.push(e.seq!)
      }
      return { units: [...byRow.values()], gone }
    })
    if (gone.length) await applyAssigned(db, [], gone)
    await stampUnits(db, units)
    for (const group of byWeight(units)) {
      step(`push:enviar-${group.length}`)
      for (const u of group) for (const c of u.changes) if ('row' in c && typeof c.row.updatedAt === 'string') sent.set(`${c.tbl}:${String(c.row.id)}`, c.row.updatedAt)
      const failed = await sendUnits(transport, businessId, group, async (assigned, done) => {
        step('push:aplicar')
        await applyAssigned(db, assigned, done.flatMap((u) => u.seqs))
        pushed += done.filter((u) => u.changes.length).length
      }, signal)
      rejected ??= failed
    }
  }
}

/** Recalcula la caché de stock de productos y variantes a partir de los movimientos (la del servidor no manda). */
async function recomputeStock(db: AppDB, productIds: Set<string>) {
  for (const productId of productIds) {
    const product = await db.product.get(productId)
    if (!product) continue
    const moves: StockMovement[] = await db.stockMovement.where({ productId }).toArray()
    const stock = roundQty(moves.reduce((s, m) => s + m.delta, 0))
    if (product.stock !== stock) await db.product.update(productId, { stock })
    const variants: ProductVariant[] = await db.productVariant.where({ productId }).toArray()
    for (const v of variants) {
      const vs = roundQty(moves.filter((m) => m.variantId === v.id).reduce((s, m) => s + m.delta, 0))
      if (v.stock !== vs) await db.productVariant.update(v.id, { stock: vs })
    }
  }
}

/**
 * Mientras dura una descarga: las líneas de documentos que aquí tienen un cambio sin subir (`rows`) y los documentos cuyo
 * precio se tomó de allá (`took`), que también toman sus líneas. Pueden llegar antes que el documento o en otra página.
 * `mine`: los renglones que tenía aquí una cotización, o una venta pagada o facturada, por si llegaron los de una copia
 * atrasada (`staleQuote`, `staleSale`).
 */
type Held = { rows: PullRow[]; took: Record<string, 'edit' | 'paid' | 'replaced'>; mine?: Record<string, Data[]> }
const heldKey = (businessId: string) => `held:${businessId}`

/** Una venta suelta (o cambiada a mano) no tiene con qué compararse: si aquí se cambió y queda lo de allá, hay que decirlo. */
const byItself = (t: Transaction) => !t.fromQuote || !!t.saleApart
/** Una de las dos copias (`mine`) trae un cambio que la que se queda (`kept`) no incluye. */
const lostEdit = (mine: Transaction, kept: Partial<Transaction>) => !kept.deletedAt && byItself(mine) && editUnseen(mine, kept)
const otherLines = async (db: AppDB, local: Transaction, next: Transaction, lines: TransactionItem[]) =>
  byItself(local) && (local.amountCents !== next.amountCents || lineKey(await db.txnItem.where('transactionId').equals(local.id).sortBy('position')) !== lineKey(lines))

/** Anota que hay que revisar el inventario de esta venta en cada bajada (`settlePairs`): sus movimientos pueden llegar después. */
async function watchStock(db: AppDB, businessId: string, id: string) {
  const key = stockWatchKey(businessId)
  const ids = ((await db.syncState.get(key))?.value ?? []) as string[]
  if (!ids.includes(id)) await db.syncState.put({ key, value: [...ids, id].slice(-200) })
}

/** Aplica una página de filas del servidor en una sola transacción y avanza el cursor. */
async function applyPage(db: AppDB, businessId: string, rows: PullRow[]) {
  await db.transaction('rw', [...SYNCED.map((t) => db.table(t)), db.outbox, db.syncState], async () => {
    markRemote(Dexie.currentTransaction.idbtrans)
    // Lo que este dispositivo cambió y aún no subió no se pisa: se sube después y el servidor decide.
    const pending = new Set((await db.outbox.toArray()).map((e) => `${e.tbl}:${e.rowId}`))
    const touched = new Set<string>()
    const came = new Set<string>() // documentos que ya llegaron en esta página
    const held = ((await db.syncState.get(heldKey(businessId)))?.value ?? { rows: [], took: {} }) as Held
    const replaceLines = async (tbl: ChildTable, parentId: string, lines: Data[]) => {
      await db.table(tbl).where(CHILD_TABLES[tbl].field).equals(parentId).delete()
      await db.table(tbl).bulkPut(lines)
    }
    const child = async (r: PullRow) => {
      const table = db.table(r.tbl)
      const { parent, field } = CHILD_TABLES[r.tbl as ChildTable]
      const key = `${parent}:${r.parent_id}`
      // Cada teléfono hizo sus propios renglones de la misma venta: los de allá reemplazan a los de aquí.
      if (held.took[key] === 'paid' && !r.deleted_at) {
        await table.where(field).equals(r.parent_id!).delete()
        held.took[key] = 'replaced'
      }
      if (r.deleted_at) await table.delete(r.id)
      else await table.put(r.data)
    }
    for (const r of rows) {
      const kind = tableKind(r.tbl)
      if (!kind) continue // tabla de una versión más nueva de la app
      const table = db.table(r.tbl)
      if (kind === 'child') {
        const { parent } = CHILD_TABLES[r.tbl as ChildTable]
        const key = `${parent}:${r.parent_id}`
        if (r.parent_id && pending.has(key) && !held.took[key]) {
          held.rows.push(r)
          continue
        }
        if ((r.tbl === 'txnItem' || r.tbl === 'quoteItem') && r.parent_id && !pending.has(key) && !came.has(key) && !held.mine?.[key]) {
          const sale = r.tbl === 'txnItem' ? await db.txn.get(r.parent_id) : undefined
          const mine = r.tbl === 'quoteItem' || (sale && (sale.status === 'paid' || invoiceLocked(sale))) ? await db.table(r.tbl).where(CHILD_TABLES[r.tbl].field).equals(r.parent_id).toArray() : []
          if (mine.length) (held.mine ??= {})[key] = mine as Data[]
        }
        await child(r)
        continue
      }
      const rowKey = `${r.tbl}:${r.id}`
      came.add(rowKey)
      let retry = false
      let mineLines: Data[] | undefined
      if (r.tbl === 'txn' || r.tbl === 'quote') {
        const local = (await table.get(r.id)) as Transaction | Quote | undefined
        const wasPending = pending.has(rowKey)
        if (local && r.data && !wasPending) {
          mineLines = held.mine?.[rowKey]
          if (r.tbl === 'txn' ? staleSale(local, r.data) : staleQuote(local, r.data)) {
            retry = true
            pending.add(rowKey)
            delete held.took[rowKey]
            await db.outbox.add({ tbl: r.tbl, rowId: r.id }) // a mano: lo que se escribe aquí no se encola solo
          } else if (r.tbl === 'txn' && (paidTwice(local, r.data) || lostEdit(local as Transaction, r.data))) noteClash('txn', r.id, r.data, true)
        }
        if (held.mine) delete held.mine[rowKey]
        // Los dos cambiaron una venta que no salió de cotización: su inventario se cuadra después de bajar.
        if (r.tbl === 'txn' && local && r.data && !(local as Transaction).fromQuote && (editUnseen(local, r.data) || ((wasPending || retry) && editUnseen(r.data, local)))) await watchStock(db, businessId, r.id)
      }
      if (r.tbl === 'doc' && r.data) {
        // Un despiece sabe de qué versiones viene: se queda el más nuevo, y si cada teléfono lo cambió por su lado, los dos.
        const j = juntaDespiece((await db.doc.get(r.id)) as Doc | undefined, r.data as unknown as Doc, crypto.randomUUID(), pending.has(rowKey))
        if (j) {
          await db.doc.bulkPut([j.queda, ...(j.aparte ? [j.aparte] : [])] as Doc[])
          await db.outbox.where('[tbl+rowId]').equals(['doc', r.id]).delete()
          // A mano: lo que se escribe aquí no se encola solo.
          for (const rowId of [...(j.sube ? [r.id] : []), ...(j.aparte ? [j.aparte.id] : [])]) await db.outbox.add({ tbl: 'doc', rowId })
          if (j.sube) pending.add(rowKey); else pending.delete(rowKey)
          const nombre = (d: unknown) => ({ name: (d as { name?: string }).name ?? '' })
          if (j.aparte) noteClash('doc', r.id, nombre(r.data.data), false, { copia: nombre(j.aparte.data).name })
          else if (j.avisa) noteClash('doc', r.id, nombre(j.queda.data))
          continue
        }
      }
      if (r.tbl === 'doc' && r.data && mergesDoc(r.data.kind)) {
        // Notas y lista por comprar: se junta lo de los dos teléfonos, aunque lo de aquí ya se hubiera subido y lo pisaran.
        const local = await db.doc.get(r.id)
        const restored = async () => {
          const here = await db.doc.where({ businessId, kind: local!.kind }).toArray()
          const known = liveCopy(here, r.id)
          if (known || local!.deletedAt) return known
          // La copia que hizo el otro teléfono viene más adelante en esta misma página.
          const next = liveCopy([...here, ...rows.flatMap((x) => (x.tbl === 'doc' && x.data?.kind === local!.kind ? [x.data as unknown as Doc] : []))], r.id)
          if (!next) return undefined
          const { row } = await receiveDoc<Doc>(db.syncState, undefined, next, false, false)
          await table.put(row)
          return row
        }
        const at = r.data.updatedAt
        const m = await receiveDoc<Doc>(db.syncState, local, r.data as never, pending.has(rowKey), !!at && at === sent.get(rowKey), restored)
        await table.put(m.row)
        if (m.copy) {
          const was = await db.doc.get(m.copy.id)
          if (was) await rememberBase(was)
          await table.put(m.copy)
          pending.add(`doc:${m.copy.id}`)
        }
        // A mano: aquí nada se encola solo.
        for (const rowId of [...(m.up ? [r.id] : []), ...(m.copy ? [m.copy.id] : [])]) await db.outbox.add({ tbl: 'doc', rowId })
        if (m.up) pending.add(rowKey)
        if (m.lost) noteClash('doc', (m.copy ?? m.row).id, (m.copy ?? m.row) as never, false, { both: true })
        continue
      }
      if (pending.has(rowKey)) {
        // Otra persona cambió esto mismo mientras aquí había un cambio sin subir: gana el de este teléfono, pero se avisa.
        const local = (await table.get(r.id)) as Data | undefined
        const remoteAt = r.data?.updatedAt as string | undefined
        const two = r.tbl === 'quote' || r.tbl === 'txn' ? r.tbl : undefined
        if (local && r.data && r.tbl === 'business') {
          // Los retazos que cada teléfono guardó solo al cortar se juntan. Si aquí no falta subir nada más, lo demás es lo de allá.
          const mine = local as unknown as Business, theirs = r.data as unknown as Business, solo = !!mine.retazosAt && mine.retazosAt === mine.updatedAt
          const { cambia: _c, ...junta } = solo ? juntaRetacera(theirs, mine) : juntaRetacera(mine, theirs)
          await table.put(solo ? { ...theirs, ...junta, updatedAt: mine.updatedAt, retazosAt: mine.retazosAt } : { ...mine, ...junta })
          if (solo) continue // no se perdió nada de allá
        }
        const merged = local && r.data && two && (retry && two === 'quote' ? mergeStaleQuote(local, r.data) : mergeEdits(two, local, r.data, two === 'quote' || !(await db.payment.where({ transactionId: r.id }).filter((p) => !p.deletedAt).count()))) || {}
        if (local && r.data && two === 'txn' && ((merged.took === 'paid' && (paidTwice(local, r.data) || lostEdit(local as unknown as Transaction, r.data))) || (merged.lines && await otherLines(db, local as unknown as Transaction, merged.row as unknown as Transaction, merged.lines)))) noteClash('txn', r.id, r.data, true)
        else if (local && r.data && retry && (two === 'quote' ? 'clash' in merged && merged.clash : paidTwice(local, r.data) || lostEdit(r.data as unknown as Transaction, local))) noteClash(r.tbl, r.id, local)
        if (local && !retry && !merged.took && !merged.lines && remoteAt && remoteAt !== local.updatedAt && remoteAt !== sent.get(`${r.tbl}:${r.id}`)) noteClash(r.tbl, r.id, local)
        if (local && r.data && two) {
          const mine = merged.row ?? local
          const remote = r.data as Partial<Quote>
          const sale = remote.transactionId ? await db.txn.get(remote.transactionId) : undefined
          const job = keepJob(mine, remote, sale?.deletedAt ? sale : undefined, pending.has(`txn:${sale?.id}`))
          const kept = (r.tbl === 'quote' && keepSale(job ?? mine, remote, !!sale?.deletedAt)) || job || merged.row
          if (kept) await table.put(kept)
          if (retry && mineLines && !merged.took) await replaceLines(two === 'txn' ? 'txnItem' : 'quoteItem', r.id, mineLines)
          if (merged.lines) {
            await replaceLines('txnItem', r.id, merged.lines as unknown as Data[])
            held.took[rowKey] = 'replaced'
            held.rows = held.rows.filter((h) => h.parent_id !== r.id)
          } else if (merged.took) {
            const key = `${r.tbl}:${r.id}`
            held.took[key] = merged.took
            const ready = (h: PullRow) => `${CHILD_TABLES[h.tbl as ChildTable].parent}:${h.parent_id}` === key
            for (const h of held.rows.filter(ready)) await child(h)
            held.rows = held.rows.filter((h) => !ready(h))
          }
        }
        continue
      }
      let data = fromServer(r.tbl, r.data)
      const local = LOCAL_FIELDS[r.tbl]
      if (local) {
        const existing = (await table.get(r.id)) as Data | undefined
        data = { ...data }
        for (const f of local) data[f] = existing?.[f] ?? (r.tbl === 'product' && f === 'photos' ? [] : undefined)
      }
      const antes = r.tbl === 'business' && data ? ((await table.get(r.id)) as unknown as Business | undefined) : undefined
      if (antes) {
        // El otro teléfono subió su copia sin los retazos que se guardaron aquí: se juntan y se vuelve a subir.
        const { cambia, ...junta } = juntaRetacera(data as unknown as Business, antes)
        data = { ...data, ...junta, ...(cambia && { retazosAt: data.updatedAt }) }
        if (cambia) await db.outbox.add({ tbl: 'business', rowId: r.id })
      }
      await table.put(data)
      if (r.tbl === 'product') touched.add(r.id)
      if (r.tbl === 'productVariant' || r.tbl === 'stockMovement') touched.add((data as { productId: string }).productId)
    }
    await recomputeStock(db, touched)
    if (held.rows.length || Object.keys(held.took).length || held.mine) await db.syncState.put({ key: heldKey(businessId), value: held })
    await db.syncState.put({ key: cursorKey(businessId), value: Number(rows[rows.length - 1].rev) })
  })
}

/**
 * Descarga lo nuevo del servidor. Devuelve cuántas filas recibió.
 * Solo termina con una página vacía: el servidor corta las páginas por peso (~3 MB), así que una con pocas filas no dice
 * que ya no haya más (basta que la siguiente fila sea muy pesada).
 */
export async function pull(db: AppDB, transport: SyncTransport, businessId: string, onStep?: (step: SyncStep) => void, signal?: AbortSignal): Promise<number> {
  const step = (s: SyncStep) => {
    stopIfReleased(signal)
    onStep?.(s)
  }
  let pulled = 0
  for (;;) {
    step('pull:cursor')
    const cursor = Number((await db.syncState.get(cursorKey(businessId)))?.value ?? 0)
    step('pull:pedir')
    const rows = await transport.pull(businessId, cursor, PULL_PAGE, signal)
    if (!rows.length) {
      if (await db.syncState.get(heldKey(businessId))) await db.syncState.delete(heldKey(businessId))
      return pulled
    }
    step(`pull:aplicar-${rows.length}`)
    await applyPage(db, businessId, rows)
    pulled += rows.length
  }
}

/** El paso en que va la vuelta: «push», «pull», «photos» y, tras los dos puntos, el detalle (para saber dónde se atora). */
export type SyncStep = string

/**
 * Los datos: primero baja (así se ve lo que cambió otra persona o el cliente en su enlace mientras aquí hay algo
 * sin subir, y sale el aviso), luego sube y, si subió algo, vuelve a bajar lo que el servidor corrigió (folios, lo aceptado en línea).
 * `afterPull` corre con lo último ya bajado y antes de subir: ahí van los arreglos de datos viejos, que con datos atrasados
 * pisarían lo que avanzó el otro teléfono.
 */
export async function syncData(db: AppDB, transport: SyncTransport, businessId: string, onStep?: (step: SyncStep) => void, afterPull?: (pulled: number) => Promise<unknown>, signal?: AbortSignal) {
  const first = await pull(db, transport, businessId, onStep, signal)
  stopIfReleased(signal)
  await afterPull?.(first)
  if (first) await pairUp(db, businessId)
  // Después de bajar: lo que se vuelve a encolar ya trae lo último del servidor y no pisa nada.
  await requeueMissed(db, businessId)
  const pushed = await push(db, transport, businessId, onStep, signal)
  const second = pushed ? await pull(db, transport, businessId, onStep, signal) : 0
  stopIfReleased(signal)
  // Lo que el servidor corrigió también puede dejar distintas una cotización y su venta; lo que se arregle aquí sube en la siguiente vuelta.
  if (second) await pairUp(db, businessId)
  return { pushed, pulled: first + second }
}

/** Cotización y venta iguales otra vez (ver salePair.ts, que trabaja sobre la base de la app). Si falla no detiene los datos. */
async function pairUp(db: AppDB, businessId: string) {
  if (db !== appDb) return
  try {
    await settlePairs(businessId)
  } catch (e) {
    diag('cotizacion-venta', { problem: (e instanceof Error ? e.message : String(e)).slice(0, 200) })
  }
}

/** Las fotos van aparte: así los datos quedan al día aunque Storage falle o vaya lento. */
export async function syncPhotosRound(db: AppDB, transport: SyncTransport, businessId: string, signal?: AbortSignal) {
  if (!transport.photos) return
  const { uploaded } = await syncPhotos(db, transport.photos, businessId, signal)
  if (uploaded) await push(db, transport, businessId, undefined, signal)
}

/** Una vuelta completa: datos y luego fotos. */
export async function syncOnce(db: AppDB, transport: SyncTransport, businessId: string, onStep?: (step: SyncStep) => void) {
  const result = await syncData(db, transport, businessId, onStep)
  onStep?.('photos')
  await syncPhotosRound(db, transport, businessId)
  return result
}

/** Orden de subida inicial: primero lo que otras filas mencionan. Las líneas viajan con su documento. */
export const UPLOAD_ORDER = ['business', 'category', 'contact', 'employee', 'product', 'productVariant', 'txn', 'purchase', 'quote', 'order', 'appointment', 'doc', 'stockMovement', 'payment'] as const

/** Hay una subida inicial que se cortó a medias y falta terminarla. */
export const uploadPending = async (db: AppDB, businessId: string) => !!(await db.syncState.get(uploadKey(businessId)))

/**
 * Antes, la subida inicial se saltaba empleados, citas y guardados (planos, diseños, despieces, Mi dinero, Horas) y
 * además borraba su cola. Una sola vez por negocio conectado, esas filas se vuelven a poner en la cola.
 */
const MISSED_TABLES = ['employee', 'appointment', 'doc'] as const
const requeueKey = (businessId: string) => `repair:upload-v2:${businessId}`

/** Este negocio ya tiene completo lo de `MISSED_TABLES` en el servidor (se acaba de subir o de bajar entero). */
export const markUploadComplete = (db: AppDB, businessId: string) => db.syncState.put({ key: requeueKey(businessId), value: true })

async function requeueMissed(db: AppDB, businessId: string) {
  if (await db.syncState.get(requeueKey(businessId))) return
  await db.transaction('rw', [...MISSED_TABLES.map((t) => db.table(t)), db.outbox, db.syncState], async () => {
    for (const tbl of MISSED_TABLES) {
      // También las borradas (traen deletedAt): así el borrado llega al otro teléfono.
      const ids = (await db.table(tbl).where('businessId').equals(businessId).primaryKeys()) as string[]
      if (ids.length) await db.outbox.bulkAdd(ids.map((rowId) => ({ tbl, rowId })))
    }
    await markUploadComplete(db, businessId)
  })
}

type UploadProgress = { tbl: string; lastId: string; done: number; outboxSeq: number }

/**
 * Deja la marca de «subida inicial pendiente» (o devuelve el avance que ya había). Va antes de reclamar el negocio y del
 * primer envío: si se corta ahí, el siguiente intento sabe que todavía falta subirlo todo.
 */
export async function beginUpload(db: AppDB, businessId: string): Promise<UploadProgress> {
  const saved = (await db.syncState.get(uploadKey(businessId)))?.value as Partial<UploadProgress> | undefined
  // Un avance guardado por una versión anterior (apuntaba a la tabla por posición) no sirve: se empieza de nuevo, que no daña.
  if (saved && (UPLOAD_ORDER as readonly string[]).includes(saved.tbl ?? '')) return saved as UploadProgress
  const progress: UploadProgress = { tbl: UPLOAD_ORDER[0], lastId: '', done: 0, outboxSeq: (await db.outbox.orderBy('seq').last())?.seq ?? 0 }
  await db.syncState.put({ key: uploadKey(businessId), value: { ...progress } })
  return progress
}

/**
 * Primera conexión: sube todos los datos del negocio que hay en este dispositivo, por lotes.
 * Si se corta, la siguiente llamada sigue donde se quedó. Al terminar, la cola anterior ya no hace falta.
 */
export async function uploadAll(db: AppDB, transport: SyncTransport, businessId: string, onProgress?: (done: number, total: number) => void) {
  const count = async (tbl: string) =>
    tbl === 'business' ? 1 : db.table(tbl).filter((r: Data) => r.businessId === businessId).count()
  const total = (await Promise.all(UPLOAD_ORDER.map(count))).reduce((a, b) => a + b, 0)
  const progress = await beginUpload(db, businessId)
  onProgress?.(progress.done, total)
  for (let i = (UPLOAD_ORDER as readonly string[]).indexOf(progress.tbl); i < UPLOAD_ORDER.length; i++) {
    const tbl = UPLOAD_ORDER[i]
    if (tbl !== progress.tbl) {
      progress.tbl = tbl
      progress.lastId = ''
    }
    for (;;) {
      const rows = (await db.table(tbl).where('id').above(progress.lastId).limit(PUSH_BATCH).toArray()) as Data[]
      if (!rows.length) break
      progress.lastId = rows[rows.length - 1].id as string
      const mine = rows.filter((r) => businessOf(tbl, r) === businessId)
      if (mine.length) {
        const units: Unit[] = []
        for (const r of mine) units.push(unitOf(await buildChanges(db, businessId, [{ tbl, rowId: r.id as string }])))
        await stampUnits(db, units)
        for (const group of byWeight(units)) {
          const failed = await sendUnits(transport, businessId, group, async () => undefined)
          if (failed !== undefined) throw failed
        }
        progress.done += mine.length
      }
      await db.syncState.put({ key: uploadKey(businessId), value: { ...progress } })
      onProgress?.(progress.done, total)
    }
  }
  // Lo de este negocio que estaba en la cola antes de empezar ya subió; lo escrito durante la subida y lo de otros
  // negocios del aparato se queda y se sube después.
  await db.transaction('rw', [...UPLOAD_ORDER.map((t) => db.table(t)), db.outbox, db.syncState], async () => {
    const old = await db.outbox.where('seq').belowOrEqual(progress.outboxSeq).toArray()
    const done: number[] = []
    for (const e of old) {
      const row = (await db.table(e.tbl).get(e.rowId)) as Data | undefined
      if (!row || businessOf(e.tbl, row) === businessId) done.push(e.seq!)
    }
    await db.outbox.bulkDelete(done)
    await db.syncState.delete(uploadKey(businessId))
    await markUploadComplete(db, businessId)
  })
}
