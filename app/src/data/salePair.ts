// Una cotización que ya es obra y su venta por cobrar son un par: mismo total, cliente y artículos. En un teléfono cambian
// juntas (`updateQuote`); con dos, cada una viaja por su lado y pueden llegar distintas. Aquí se revisan después de bajar.
import { db } from './db'
import { hashId } from './derivedId'
import { quoteSaleConcept } from './folio'
import { adjustStock } from './products'
import { roundQty } from './quantity'
import { openSale, QUOTE_SALE_STORES, quoteSaleInput, withPayments } from './quotes'
import { getItems, invoiceLocked, lineKey, qtyByStock, updateSale } from './transactions'
import type { Quote, StockMovement, Transaction, TransactionItem } from './types'

/** Ventas sin cotización que cambiaron los dos teléfonos (las anota el motor de sincronización): su inventario también se revisa. */
export const stockWatchKey = (businessId: string) => `stock:${businessId}`

/**
 * Deja en orden las ventas que salieron de una cotización: la que perdió su enlace se vuelve a ligar, la que sigue por
 * cobrar sin abonos ni factura queda igual a su cotización y el inventario cuadra con lo vendido. No toca una venta cambiada
 * a mano. Los dos teléfonos pueden hacerlo a la vez: llegan a lo mismo. Devuelve cuántas corrigió.
 */
export async function settlePairs(businessId: string): Promise<number> {
  const mine = () => db.txn.where('[businessId+type]').equals([businessId, 'sale']).filter((t) => !!t.fromQuote)
  const live = (await mine().toArray()).filter((t) => !t.deletedAt).map((t) => t.id)
  let fixed = 0
  let failed: unknown
  // Una por una: si alguna no se puede, las demás sí quedan.
  for (const id of live) {
    try {
      await db.transaction('rw', QUOTE_SALE_STORES(), async () => {
        const t = await db.txn.get(id)
        const q = t && !t.deletedAt ? await relink(t) : undefined
        if (t && q && openSale(t) && !t.saleApart && !(await withPayments([id])).size && (await follow(q, t, true))) fixed++
      })
    } catch (e) { failed ??= e }
  }
  const watched = ((await db.syncState.get(stockWatchKey(businessId)))?.value ?? []) as string[]
  fixed += await db.transaction('rw', QUOTE_SALE_STORES(), async () => {
    const loose = (await db.txn.bulkGet(watched)).filter((t): t is Transaction => !!t && t.type === 'sale' && !t.fromQuote && !t.orderId)
    return matchStock([...(await mine().toArray()), ...loose])
  })
  if (failed) throw failed
  return fixed
}

/** La cotización de esta venta, ya ligada a ella. Si apuntaba a una venta borrada (o a ninguna), se corrige. */
async function relink(t: Transaction): Promise<Quote | undefined> {
  const q = await db.quote.get(t.fromQuote!)
  if (!q || q.deletedAt) return undefined
  if (q.status === 'converted' && q.transactionId === t.id) return q
  // Apunta a otra venta: solo se cambia si esa ya se borró (si todavía no llega, se espera).
  if (q.transactionId && q.transactionId !== t.id && !(await db.txn.get(q.transactionId))?.deletedAt) return undefined
  const next: Quote = { ...q, status: 'converted', transactionId: t.id, updatedAt: new Date().toISOString() }
  await db.quote.put(next)
  return next
}

/** Pone en la venta el total, los artículos, el cliente y el nombre de su cotización. `auto`: la llama la sincronización. */
async function follow(q: Quote, sale: Transaction, auto = false): Promise<boolean> {
  const before = await getItems(sale.id)
  const { items, concept } = await quoteSaleInput(q, true, new Set(before.flatMap((i) => i.productId ?? [])))
  // El folio provisional del concepto no cuenta como cambio: solo el nombre del mueble.
  const named = quoteSaleConcept(sale.concept)?.title === q.title
  if (lineKey(items) === lineKey(before) && named && sale.contactId === q.contactId && sale.amountCents === q.totalCents) return false
  const saved = await updateSale(sale.id, { items, concept: named ? sale.concept : concept, contactId: q.contactId, credit: true, dueDate: sale.dueDate ?? q.payBy, fromQuote: q.id, keepStock: auto })
  if (saved.amountCents !== q.totalCents) throw new Error('El total de la venta no coincide con la cotización')
  if (auto) await matchStock([saved], before)
  return true
}

/** «Dejar la venta en $X»: el dueño iguala a su cotización una venta que quedó distinta. Con abonos se puede, si no pasan del total. */
export async function matchSale(quoteId: string): Promise<void> {
  await db.transaction('rw', QUOTE_SALE_STORES(), async () => {
    const q = await db.quote.get(quoteId)
    const sale = await db.txn.get(q?.transactionId ?? '')
    if (!q || q.deletedAt || !sale || !openSale(sale)) throw new Error('Esta venta ya no se puede cambiar desde aquí: hazlo en Ventas')
    await follow(q, sale)
  })
}

/** La venta de esta obra no dice lo mismo que su cotización. `can`: se puede igualar con un toque (sigue por cobrar y sin factura). */
export function saleMismatch(q: Quote | undefined, sale: Transaction | undefined): { quoteCents: number; saleCents: number; can: boolean } | undefined {
  if (!q || !sale || q.transactionId !== sale.id || q.totalCents === sale.amountCents) return undefined
  return { quoteCents: q.totalCents, saleCents: sale.amountCents, can: sale.status === 'credit' && !sale.orderId && !invoiceLocked(sale) }
}

/**
 * Que lo descontado del inventario por cada venta sea lo que dicen sus renglones (nada, si se borró). Si los dos teléfonos
 * movieron existencias por la misma venta, la diferencia se corrige con un movimiento que sale igual en los dos.
 * `before`: los renglones que tenía, si se acaban de cambiar sin mover existencias.
 */
async function matchStock(sales: Transaction[], before: TransactionItem[] = []): Promise<number> {
  const ids = sales.map((t) => t.id)
  const byTxn = <T extends { transactionId?: string }>(rows: T[]) => rows.reduce((m, r) => m.set(r.transactionId!, [...(m.get(r.transactionId!) ?? []), r]), new Map<string, T[]>())
  const items = byTxn(await db.txnItem.where('transactionId').anyOf(ids).toArray())
  const moves = byTxn(await db.stockMovement.where('transactionId').anyOf(ids).toArray())
  const old = qtyByStock(before)
  let fixed = 0
  for (const t of sales) {
    const sold = t.deletedAt ? new Map<string, never>() : qtyByStock(items.get(t.id) ?? [])
    const moved = new Map<string, { productId: string; variantId?: string; rows: StockMovement[] }>()
    for (const m of moves.get(t.id) ?? []) {
      const k = `${m.productId}|${m.variantId ?? ''}`
      moved.set(k, { productId: m.productId, variantId: m.variantId, rows: [...(moved.get(k)?.rows ?? []), m] })
    }
    for (const k of new Set([...sold.keys(), ...moved.keys(), ...old.keys()])) {
      const ref = (sold.get(k) ?? moved.get(k) ?? old.get(k))!
      const rows = moved.get(k)?.rows
      // Sin ningún movimiento, esta venta nunca descontó ese producto (se hace sobre pedido): solo cuenta lo que cambió.
      const out = rows ? -rows.reduce((s, m) => s + m.delta, 0) : before.length ? (old.get(k)?.qty ?? 0) : (sold.get(k)?.qty ?? 0)
      const delta = roundQty(out - (sold.get(k)?.qty ?? 0))
      if (!delta) continue
      const p = await db.product.get(ref.productId)
      const v = ref.variantId ? await db.productVariant.get(ref.variantId) : undefined
      if (!p || p.madeToOrder || (ref.variantId ? v?.productId !== p.id : p.hasVariants)) continue
      const id = hashId([t.id, k, ...(rows ?? []).map((m) => m.id).sort()].join())
      if (await db.stockMovement.get(id)) continue
      await adjustStock(p.id, delta, t.deletedAt ? 'void' : 'sale', t.id, ref.variantId, id)
      fixed++
    }
  }
  return fixed
}
