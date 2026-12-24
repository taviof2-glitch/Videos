import { isValidDayKey } from './dates'
import { db } from './db'
import { derivedId } from './derivedId'
import { stamped } from './edits'
import { addPayment, advanceDate } from './debts'
import { docNumber, quoteSaleConcept } from './folio'
import { jobKey, unsettled } from './jobState'
import { actorId } from './team'
import { adjustStock, unitCost } from './products'
import { roundQty } from './quantity'
import { quoteSaleInput } from './quotes'
import type { PaymentMethod, ProductVariant, Quote, Transaction, TransactionItem } from './types'

export type ItemInput = {
  productId?: string
  /** Obligatorio si el producto tiene variantes. */
  variantId?: string
  /** Obligatorio si no hay productId (línea libre); si hay, se toma del producto. */
  name?: string
  quantity: number
  unitPriceCents: number
  /** Si falta: el costo que ya tenía la línea al editar, o el costo actual del producto. */
  unitCostCents?: number
  /** Descuento de la línea, en centavos; no puede superar el importe (cantidad × precio). */
  discountCents?: number
}

export type SaleInput = {
  /** Interno: el id de la venta, si no es al azar (la de una cotización, ver quotes.ts). */
  id?: string
  /** Interno: quién lo registró cuando lo llama otra operación que ya lo averiguó (p. ej. cobrar un pedido). */
  createdBy?: string
  /** Con productos. Si va vacío o falta, es una venta rápida y se usa `amountCents`. */
  items?: ItemInput[]
  amountCents?: number
  concept?: string
  paymentMethod?: PaymentMethod
  /** ISO. Al editar, si falta se conserva la fecha original. */
  date?: string
  contactId?: string
  /** Interno: enlaza la venta con el pedido que la originó (ver orders.ts). */
  orderId?: string
  /** Fiado: exige cliente. Se cobra con abonos (ver debts.ts). Al editar, falta = contado. */
  credit?: boolean
  /** Fecha límite de pago, 'YYYY-MM-DD'. Solo con `credit`. */
  dueDate?: string
  /** Interno: la cotización de la que sale; la venta se mantiene igual a ella (ver salePair.ts). */
  fromQuote?: string
  /** Interno, con `fromQuote` al editar: conserva un cliente o un concepto escritos a mano en la venta. */
  saleApart?: boolean
  /** Interno, al editar: no mueve existencias (quien llama las cuadra después). */
  keepStock?: boolean
  /** Solo al registrar un fiado: lo que dejó de anticipo. Se guarda junto con la venta, o no se guarda ninguno de los dos. */
  advanceCents?: number
}

export type ExpenseInput = {
  /** Interno: ver SaleInput. */
  createdBy?: string
  amountCents: number
  concept?: string
  categoryId?: string
  paymentMethod?: PaymentMethod
  date?: string
  contactId?: string
  /** A crédito con proveedor: exige proveedor. Se paga con abonos (ver debts.ts). */
  credit?: boolean
  dueDate?: string
  /** Interno: enlaza el gasto con la compra que lo originó (ver purchases.ts). */
  purchaseId?: string
  /** Interno: el pago habitual del taller que cubre este gasto (ver fixed.ts). */
  fixedId?: string
  /** La obra para la que se compró (suma a su costo real). */
  jobId?: string
  /** Interno: el gasto es un pago de nómina (ver payroll.ts y attendance.ts); solo se deshace desde donde se pagó. */
  payroll?: Transaction['payroll']
  /** Interno: es el sueldo que se pagó el dueño (ver personal.ts). */
  ownerPay?: boolean
}

export const ORDER_LOCKED = 'Esta venta viene de un pedido: cancela o cambia el pedido desde Pedidos'
export const INVOICE_LOCKED = 'Esta venta tiene factura: primero cancélala'

/** Con factura timbrada (de verdad y sin cancelar) la venta ya no se cambia ni se borra: el SAT tiene esos datos. */
export const invoiceLocked = (t: Pick<Transaction, 'invoice'>) => !!t.invoice && !t.invoice.test && !t.invoice.canceled

/** Dónde se deshace un pago de nómina. Borrar solo el gasto dejaría la semana, los turnos o el retiro como pagados. */
export function payrollHome(t: Pick<Transaction, 'payroll' | 'ownerPay'>): { href: string; label: string } | undefined {
  if (t.ownerPay) return { href: '/mi-dinero', label: 'Mi dinero' }
  if (t.payroll?.kind === 'week') return { href: '/empleados', label: 'Empleados' }
  if (t.payroll?.kind === 'shifts') return { href: '/horas', label: 'Horas del equipo' }
  return undefined
}

/** Cada línea se redondea una sola vez al centavo. */
export const lineTotal = (quantity: number, unitPriceCents: number) => Math.round(quantity * unitPriceCents)

/** Importe de una línea ya con su descuento. */
export const lineNet = (i: { quantity: number; unitPriceCents: number; discountCents?: number }) => lineTotal(i.quantity, i.unitPriceCents) - (i.discountCents ?? 0)

const STORES = () => [db.txn, db.txnItem, db.product, db.productVariant, db.stockMovement, db.payment]
/** Borrar una venta también suelta su cotización: quien llame a `voidLinkedTransaction` dentro de otra transacción debe traer `db.quote`. */
const VOID_STORES = () => [...STORES(), db.quote]

function checkDate(date: string | undefined, fallback: string): string {
  if (date === undefined) return fallback
  const d = new Date(date)
  if (Number.isNaN(d.getTime())) throw new Error('La fecha no es válida')
  return d.toISOString()
}

const CREDIT_NEEDS = {
  sale: 'Para vender fiado elige un cliente',
  expense: 'Para registrar un gasto a crédito elige un proveedor',
}

/** Estado de pago y fecha límite. Un fiado sin contacto no se sabría a quién cobrar. */
function creditFields(input: { credit?: boolean; dueDate?: string; contactId?: string }, type: Transaction['type']) {
  if (!input.credit) return { status: 'paid' as const, dueDate: undefined }
  if (!input.contactId) throw new Error(CREDIT_NEEDS[type])
  const dueDate = input.dueDate?.trim() || undefined
  if (dueDate && !isValidDayKey(dueDate)) throw new Error('La fecha límite no es válida')
  return { status: 'credit' as const, dueDate }
}

/** Con abonos ya registrados no se puede cambiar lo que los sostiene. */
export async function guardPaid(old: Transaction, next: { amountCents: number; status: Transaction['status']; contactId?: string }) {
  const rows = await db.payment.where({ transactionId: old.id }).filter((p) => !p.deletedAt).toArray()
  if (rows.length === 0) return
  if (next.status !== old.status) throw new Error('Ya tiene abonos: no se puede cambiar entre contado y fiado')
  if (next.contactId !== old.contactId) throw new Error('Ya tiene abonos: no se puede cambiar el contacto')
  if (next.amountCents < rows.reduce((sum, p) => sum + p.amountCents, 0)) throw new Error('El monto no puede ser menor a lo ya abonado')
}

function checkAmount(cents: number | undefined): number {
  if (cents === undefined || !Number.isInteger(cents) || cents <= 0) throw new Error('El monto debe ser mayor que cero')
  return cents
}

type Line = Omit<TransactionItem, 'id' | 'transactionId'>

const stockKey = (productId: string, variantId?: string) => `${productId}|${variantId ?? ''}`

/** Valida las líneas y resuelve nombre y costo. `kept` = líneas anteriores (al editar). */
async function buildLines(businessId: string, items: ItemInput[], kept: TransactionItem[] = []): Promise<Line[]> {
  const keptBy = new Map(kept.filter((i) => i.productId).map((i) => [stockKey(i.productId!, i.variantId), i]))
  const keptProducts = new Set(kept.map((i) => i.productId).filter(Boolean))
  const lines: Line[] = []
  for (const it of items) {
    const quantity = roundQty(it.quantity)
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('La cantidad debe ser mayor que cero')
    if (!Number.isInteger(it.unitPriceCents) || it.unitPriceCents < 0) throw new Error('El precio no es válido')
    const discountCents = it.discountCents ?? 0
    if (!Number.isInteger(discountCents) || discountCents < 0) throw new Error('El descuento no es válido')
    if (discountCents > lineTotal(quantity, it.unitPriceCents)) throw new Error('El descuento no puede superar el importe de la línea')
    if (it.productId) {
      const product = await db.product.get(it.productId)
      // Un producto (o variante) borrado después de la venta se puede seguir conservando al editarla.
      if (!product || product.businessId !== businessId || (product.deletedAt && !keptProducts.has(it.productId))) {
        throw new Error('Uno de los productos ya no existe')
      }
      const before = keptBy.get(stockKey(product.id, it.variantId))
      let variant: ProductVariant | undefined
      if (it.variantId) {
        variant = await db.productVariant.get(it.variantId)
        if (!variant || variant.productId !== product.id || (variant.deletedAt && !before)) throw new Error('Una de las variantes ya no existe')
      } else if (product.hasVariants) {
        throw new Error(`Elige la variante de "${product.name}"`)
      }
      lines.push({
        productId: product.id,
        ...(variant && { variantId: variant.id }),
        name: it.name?.trim() || before?.name || (variant ? `${product.name} (${variant.name})` : product.name),
        quantity,
        unitPriceCents: it.unitPriceCents,
        unitCostCents: it.unitCostCents ?? before?.unitCostCents ?? unitCost(product, variant),
        ...(discountCents > 0 && { discountCents }),
      })
    } else {
      const name = it.name?.trim()
      if (!name) throw new Error('Cada línea necesita un nombre o un producto')
      lines.push({ name, quantity, unitPriceCents: it.unitPriceCents, unitCostCents: it.unitCostCents ?? 0, ...(discountCents > 0 && { discountCents }) })
    }
  }
  return lines
}

/** Concepto automático de una venta con productos: "Silla ×3, Mesa". */
export function autoConcept(lines: { name: string; quantity: number }[]): string {
  return lines.map((l) => (l.quantity === 1 ? l.name : `${l.name} ×${l.quantity}`)).join(', ')
}

function saleConcept(input: SaleInput, lines: Line[]): string {
  return input.concept?.trim() || autoConcept(lines)
}

function saleTotal(input: SaleInput, lines: Line[]): number {
  return lines.length ? lines.reduce((sum, l) => sum + lineNet(l), 0) : checkAmount(input.amountCents)
}

/** Los renglones como los ve el cliente, para saber si dos listas son iguales. */
export const lineKey = (lines: ItemInput[]) => JSON.stringify(lines.map((l) => [l.name?.trim(), roundQty(l.quantity), l.unitPriceCents, l.discountCents ?? 0]))

type StockQty = { productId: string; variantId?: string; qty: number }

/** Stock que debe quedar descontado, por producto (y variante). */
export function qtyByStock(lines: { productId?: string; variantId?: string; quantity: number }[]): Map<string, StockQty> {
  const m = new Map<string, StockQty>()
  for (const l of lines) {
    if (!l.productId) continue
    const k = stockKey(l.productId, l.variantId)
    const prev = m.get(k)
    m.set(k, { productId: l.productId, variantId: l.variantId, qty: roundQty((prev?.qty ?? 0) + l.quantity) })
  }
  return m
}

/**
 * Registra una venta y descuenta el stock en la misma transacción.
 * Vender más de lo que hay no se bloquea: el stock queda negativo (la pantalla avisa).
 * El anticipo de un fiado entra en esa misma transacción: si algo falla no queda la venta a medias (que al reintentar se duplicaba).
 */
export async function createSale(businessId: string, input: SaleInput): Promise<Transaction> {
  const by = 'createdBy' in input ? input.createdBy : await actorId(businessId)
  const advance = input.advanceCents ?? 0
  if (!Number.isInteger(advance) || advance < 0) throw new Error('El anticipo no es válido')
  if (advance > 0 && !input.credit) throw new Error('Un anticipo solo aplica a una venta fiada')
  return db.transaction('rw', advance > 0 ? [...STORES(), db.contact] : STORES(), async () => {
    const now = new Date().toISOString()
    const lines = await buildLines(businessId, input.items ?? [])
    const credit = creditFields(input, 'sale')
    const sale: Transaction = {
      id: input.id ?? crypto.randomUUID(),
      businessId,
      type: 'sale',
      amountCents: saleTotal(input, lines),
      concept: saleConcept(input, lines),
      date: checkDate(input.date, now),
      paymentMethod: input.paymentMethod ?? 'cash',
      ...credit,
      contactId: input.contactId || undefined,
      ...(input.orderId && { orderId: input.orderId }),
      ...(input.fromQuote && { fromQuote: input.fromQuote }),
      ...(by && { createdBy: by }),
      createdAt: now,
      updatedAt: now,
    }
    await db.txn.add(sale)
    await db.txnItem.bulkAdd(lines.map((l, position) => ({ ...l, position, id: crypto.randomUUID(), transactionId: sale.id })))
    for (const [n, q] of [...qtyByStock(lines).values()].entries()) await adjustStock(q.productId, -q.qty, 'sale', sale.id, q.variantId, input.id && derivedId(input.id, n + 1))
    if (advance > sale.amountCents) throw new Error('El anticipo no puede superar el total')
    if (advance > 0) await addPayment(sale.contactId!, advance, { method: sale.paymentMethod, transactionId: sale.id, date: advanceDate(sale.date, now), createdBy: by })
    return sale
  })
}

async function liveTxn(id: string, type: Transaction['type']): Promise<Transaction> {
  const t = await db.txn.get(id)
  if (!t || t.deletedAt || t.type !== type) throw new Error(type === 'sale' ? 'La venta no existe' : 'El gasto no existe')
  return t
}

/**
 * Edita una venta reemplazando sus datos por `input`. El stock se corrige con movimientos
 * por la diferencia de cada producto (no se reescribe el historial).
 */
export async function updateSale(id: string, input: SaleInput): Promise<Transaction> {
  return db.transaction('rw', STORES(), async () => {
    const old = await liveTxn(id, 'sale')
    if (old.orderId) throw new Error(ORDER_LOCKED)
    if (invoiceLocked(old)) throw new Error(INVOICE_LOCKED)
    const oldItems = await getItems(id)
    const lines = await buildLines(old.businessId, input.items ?? [], oldItems)
    const amountCents = saleTotal(input, lines)
    const credit = creditFields(input, 'sale')
    await guardPaid(old, { amountCents, status: credit.status, contactId: input.contactId || undefined })
    const before = qtyByStock(oldItems)
    const after = qtyByStock(lines)
    if (!input.keepStock) for (const k of new Set([...before.keys(), ...after.keys()])) {
      const ref = (before.get(k) ?? after.get(k))!
      const diff = roundQty((before.get(k)?.qty ?? 0) - (after.get(k)?.qty ?? 0))
      if (diff !== 0) await adjustStock(ref.productId, diff, 'sale', id, ref.variantId)
    }
    await db.txnItem.where({ transactionId: id }).delete()
    await db.txnItem.bulkAdd(lines.map((l, position) => ({ ...l, position, id: crypto.randomUUID(), transactionId: id })))
    const concept = saleConcept(input, lines)
    // Cambiada a mano en Ventas: ya no se iguala sola a su cotización.
    const byHand = !!old.fromQuote && (amountCents !== old.amountCents || concept !== old.concept || (input.contactId || undefined) !== old.contactId || lineKey(lines) !== lineKey(oldItems))
    const next: Transaction = {
      ...old,
      ...credit,
      ...(input.fromQuote && { fromQuote: input.fromQuote }),
      saleApart: (input.fromQuote ? input.saleApart : old.saleApart || byHand) || undefined,
      edits: stamped(old.edits),
      amountCents,
      concept,
      date: checkDate(input.date, old.date),
      paymentMethod: input.paymentMethod ?? old.paymentMethod,
      contactId: input.contactId || undefined,
      updatedAt: new Date().toISOString(),
    }
    await db.txn.put(next)
    return next
  })
}

export async function createExpense(businessId: string, input: ExpenseInput): Promise<Transaction> {
  const now = new Date().toISOString()
  const credit = creditFields(input, 'expense')
  const by = 'createdBy' in input ? input.createdBy : await actorId(businessId)
  const expense: Transaction = {
    id: crypto.randomUUID(),
    businessId,
    type: 'expense',
    amountCents: checkAmount(input.amountCents),
    concept: input.concept?.trim() ?? '',
    date: checkDate(input.date, now),
    paymentMethod: input.paymentMethod ?? 'cash',
    ...credit,
    contactId: input.contactId || undefined,
    categoryId: input.categoryId || undefined,
    ...(input.purchaseId && { purchaseId: input.purchaseId }),
    ...(input.fixedId && { fixedId: input.fixedId }),
    ...(input.jobId && { jobId: input.jobId }),
    ...(input.payroll && { payroll: input.payroll }),
    ...(input.ownerPay && { ownerPay: true }),
    ...(by && { createdBy: by }),
    createdAt: now,
    updatedAt: now,
  }
  await db.txn.add(expense)
  return expense
}

export async function updateExpense(id: string, input: ExpenseInput): Promise<Transaction> {
  return db.transaction('rw', [db.txn, db.payment], async () => {
    const old = await liveTxn(id, 'expense')
    if (old.purchaseId) throw new Error(PURCHASE_LOCKED)
    const amountCents = checkAmount(input.amountCents)
    const credit = creditFields(input, 'expense')
    await guardPaid(old, { amountCents, status: credit.status, contactId: input.contactId || undefined })
    const next: Transaction = {
      ...old,
      ...credit,
      amountCents,
      concept: input.concept?.trim() ?? '',
      date: checkDate(input.date, old.date),
      paymentMethod: input.paymentMethod ?? old.paymentMethod,
      contactId: input.contactId || undefined,
      categoryId: input.categoryId || undefined,
      jobId: input.jobId || undefined,
      updatedAt: new Date().toISOString(),
    }
    await db.txn.put(next)
    return next
  })
}

/**
 * Borra una venta o gasto (borrado lógico). En una venta, el stock vuelve al inventario
 * con movimientos 'void'; las líneas se conservan para el historial.
 */
export async function voidTransaction(id: string): Promise<void> {
  const t = await db.txn.get(id)
  if (t && !t.deletedAt) {
    if (t.purchaseId) throw new Error(PURCHASE_LOCKED)
    if (t.orderId) throw new Error(ORDER_LOCKED)
    if (invoiceLocked(t)) throw new Error(INVOICE_LOCKED)
    const home = payrollHome(t)
    if (home) throw new Error(`Este gasto es un pago de nómina: deshazlo desde ${home.label}`)
  }
  await voidLinkedTransaction(id)
}

export const PURCHASE_LOCKED = 'Este gasto viene de una compra: anúlala desde Compras y vuelve a registrarla'

/**
 * Igual que `voidTransaction` pero sin los candados de origen: la usan quienes crearon el movimiento (compras, pedidos,
 * nómina) para deshacerlo. Lo que dependía de una venta se suelta aquí mismo: su cotización vuelve a «aceptada» (y se
 * puede cobrar otra vez) y los gastos que decían ser de esa obra dejan de apuntar a una obra que ya no existe.
 */
export async function voidLinkedTransaction(id: string): Promise<void> {
  await db.transaction('rw', VOID_STORES(), async () => {
    const t = await db.txn.get(id)
    if (!t || t.deletedAt) throw new Error('El movimiento no existe')
    // Sin su venta, los abonos seguirían contando como dinero cobrado.
    if ((await db.payment.where({ transactionId: id }).filter((p) => !p.deletedAt).count()) > 0) {
      throw new Error(t.status === 'credit' ? 'Primero anula los abonos de esta deuda' : t.type === 'sale' ? 'Esta venta ya está pagada y además tiene un abono: primero quita el abono repetido' : 'Este gasto ya está pagado y además tiene un abono: primero quita el abono repetido')
    }
    const now = new Date().toISOString()
    let links: Transaction['voidLinks']
    if (t.type === 'sale') {
      const items = await db.txnItem.where({ transactionId: id }).toArray()
      for (const q of qtyByStock(items).values()) await adjustStock(q.productId, q.qty, 'void', id, q.variantId)
      const quotes = await db.quote.where('[businessId+status]').equals([t.businessId, 'converted']).filter((q) => q.transactionId === id && !q.deletedAt).toArray()
      // Una obra guardada todavía en la venta (así era antes) no se va con ella: es la de la cotización y pasa ahí.
      if (t.job) for (const q of quotes) if (!q.job && q.jobRemoved !== jobKey(t.job)) q.job = t.job
      for (const q of quotes) {
        // La obra vive en la cotización y se queda, pero ya no está cobrada: sin la marca, y si estaba «Liquidada» regresa a
        // «Instalado», para que vuelva a salir en el dinero por cobrar.
        await db.quote.put({ ...q, status: 'accepted', transactionId: undefined, ...(q.job && { job: unsettled(q.job) }), updatedAt: now })
      }
      // Si la venta era obra, la obra se va con ella: sus gastos quedan como gastos sin obra. Si la obra sigue viva en la
      // cotización (los gastos apuntaban a la venta porque antes vivía ahí), se van con la obra.
      const home = quotes.find((q) => q.job)?.id
      const spent = await db.txn.where('[businessId+type]').equals([t.businessId, 'expense']).filter((x) => x.jobId === id && !x.deletedAt).toArray()
      for (const x of spent) await db.txn.update(x.id, { jobId: home, updatedAt: now })
      // Se apunta qué se soltó, para que «Deshacer» y la Papelera lo vuelvan a ligar.
      const q = quotes[0]
      if (q || spent.length) links = { ...(q && { quoteId: q.id, ...(q.totalCents === t.amountCents && { quoteCents: q.totalCents }), ...(q.job?.paid && { quotePaid: true }), ...(q.job?.stage === 'liquidado' && { quoteSettled: { at: q.job.stageAt } }) }), ...(!home && spent.length && { expenseIds: spent.map((x) => x.id) }) }
    }
    await db.txn.update(id, { deletedAt: now, updatedAt: now, ...(links && { voidLinks: links }) })
  })
}

/** ¿Se puede recuperar este movimiento borrado? Lo que nació en Compras, Pedidos o nómina se vuelve a anotar desde ahí. */
export const restorable = (t: Pick<Transaction, 'deletedAt' | 'purchaseId' | 'orderId' | 'payroll' | 'ownerPay'>) =>
  !!t.deletedAt && !t.purchaseId && !t.orderId && !payrollHome(t)

/** La cotización viva con ese id, o la copia con la que se recuperó de la Papelera. */
async function liveQuoteOf(id: string): Promise<Quote | undefined> {
  const q = await db.quote.get(id)
  if (!q?.deletedAt) return q
  const copy = await db.quote.where('[businessId+number]').between([q.businessId, 0], [q.businessId, Number.MAX_SAFE_INTEGER]).filter((x) => (x as { restoredFrom?: string }).restoredFrom === id).first()
  return copy && liveQuoteOf(copy.id)
}

/** Dónde vive hoy la obra que tenía este id: ahí mismo, en su cotización o en la copia recuperada. undefined = se borró. */
export async function jobHome(id: string): Promise<string | undefined> {
  if (await db.quote.get(id)) return (await liveQuoteOf(id))?.id
  const t = await db.txn.get(id)
  if (!t) return id // aún no llega del otro teléfono
  const q = t.deletedAt ? t.voidLinks?.quoteId && (await liveQuoteOf(t.voidLinks.quoteId)) : await quoteOfSale(t)
  if (q && q.job) return q.id
  if (!t.deletedAt) return id
  const copy = await db.txn.where('[businessId+type]').equals([t.businessId, 'sale']).filter((x) => x.restoredFrom === id).first()
  return copy && jobHome(copy.id)
}

/** La cotización de la que salió una venta borrada. */
async function quoteOfVoided(old: Transaction): Promise<Quote | undefined> {
  if (old.voidLinks?.quoteId) return liveQuoteOf(old.voidLinks.quoteId)
  // Ventas borradas antes de que se apuntara qué se soltaba: su cotización sigue apuntándolas, o se reconoce por su folio en el concepto.
  const converted = await db.quote.where('[businessId+status]').equals([old.businessId, 'converted']).filter((x) => !x.deletedAt).toArray()
  const direct = converted.find((x) => x.transactionId === old.id)
  const folio = quoteSaleConcept(old.concept)?.folio
  if (direct || !folio) return direct
  const accepted = await db.quote.where('[businessId+status]').equals([old.businessId, 'accepted']).filter((x) => !x.deletedAt).toArray()
  return [...accepted, ...converted].find((x) => docNumber(x) === folio && x.totalCents === old.amountCents)
}

/**
 * Recupera una venta o gasto borrado. En la nube el borrado gana, así que vuelve como copia nueva: misma fecha, cliente,
 * forma de pago y renglones (el inventario se descuenta otra vez). Lo que se soltó al borrar se vuelve a ligar: la
 * cotización queda otra vez «convertida» y los gastos de la obra regresan a ella. Si esa cotización ya se cobró con otra
 * venta, no se recupera: sería el mismo ingreso dos veces. La factura no se copia.
 */
export async function restoreTransaction(id: string): Promise<Transaction> {
  return db.transaction('rw', [...VOID_STORES(), db.quoteItem, db.appointment], async () => {
    const old = await db.txn.get(id)
    if (!old?.deletedAt) throw new Error('Ese movimiento no está borrado')
    if (!restorable(old)) throw new Error('Este movimiento se vuelve a anotar desde donde se hizo (Compras, Pedidos o nómina)')
    if (await db.txn.where('[businessId+type]').equals([old.businessId, old.type]).filter((x) => x.restoredFrom === id).count()) throw new Error('Ese movimiento ya se recuperó')
    const common = { concept: old.concept, paymentMethod: old.paymentMethod, date: old.date, contactId: old.contactId, credit: old.status === 'credit', dueDate: old.dueDate, createdBy: old.createdBy }
    if (old.type === 'expense') {
      const jobId = old.jobId && (await jobHome(old.jobId))
      const e = await createExpense(old.businessId, { ...common, amountCents: old.amountCents, categoryId: old.categoryId, fixedId: old.fixedId, jobId })
      await db.txn.update(e.id, { restoredFrom: id })
      // Su obra se fue con una venta borrada: se apunta ahí, para que regrese con ella si también se recupera.
      const gone = old.jobId && !jobId ? await db.txn.get(old.jobId) : undefined
      if (gone?.deletedAt) await db.txn.update(gone.id, { voidLinks: { ...gone.voidLinks, expenseIds: [...(gone.voidLinks?.expenseIds ?? []), e.id] } })
      return { ...e, restoredFrom: id }
    }
    const q = await quoteOfVoided(old)
    if (q?.status === 'converted' && q.transactionId && q.transactionId !== id && !(await db.txn.get(q.transactionId))?.deletedAt) throw new Error('Esta cotización ya se cobró otra vez: recuperar esta venta anotaría el mismo dinero dos veces')
    let items: ItemInput[] = []
    for (const i of await getItems(id)) {
      // Un producto que ya se borró del inventario vuelve como renglón escrito a mano.
      const p = i.productId ? await db.product.get(i.productId) : undefined
      const v = i.variantId ? await db.productVariant.get(i.variantId) : undefined
      const alive = !!p && !p.deletedAt && (i.variantId ? !!v && !v.deletedAt : !p.hasVariants)
      items.push({ ...(alive && { productId: i.productId, variantId: i.variantId }), name: i.name, quantity: i.quantity, unitPriceCents: i.unitPriceCents, unitCostCents: i.unitCostCents, discountCents: i.discountCents })
    }
    // La cotización pudo cambiar mientras su venta por cobrar estaba borrada: vuelve como está hoy, no como estaba.
    if (q && old.status === 'credit' && old.voidLinks?.quoteCents === old.amountCents && (q.totalCents !== old.amountCents || !old.saleApart)) {
      const now = await quoteSaleInput(q)
      if (lineKey(now.items) !== lineKey(items)) items = now.items // iguales: se quedan los de la venta, con el costo de ese día
      if (q.totalCents !== old.amountCents || quoteSaleConcept(old.concept)) common.concept = now.concept
      if (q.totalCents !== old.amountCents || old.fromQuote) common.contactId = q.contactId
    }
    const sale = await createSale(old.businessId, { ...common, items, amountCents: old.amountCents, fromQuote: q?.id })
    const extra: Partial<Transaction> = { restoredFrom: id, ...(old.job && !q?.job && q?.jobRemoved !== jobKey(old.job) && { job: old.job }), ...(old.refPhoto && { refPhoto: old.refPhoto }), ...(old.refMore && { refMore: old.refMore }), ...(old.noJob && { noJob: true }), ...(old.saleApart && q?.totalCents === old.amountCents && { saleApart: true }) }
    await db.txn.update(sale.id, extra)
    const now = new Date().toISOString()
    if (q) {
      const settled = old.voidLinks?.quoteSettled
      const job = q.job && { ...q.job, ...(old.voidLinks?.quotePaid && { paid: true }), ...(settled && q.job.stage === 'instalado' && { stage: 'liquidado' as const, stageAt: settled.at }) }
      await db.quote.put({ ...q, status: 'converted', transactionId: sale.id, ...(job && { job }), updatedAt: now })
    }
    for (const eid of old.voidLinks?.expenseIds ?? []) {
      const e = await db.txn.get(eid)
      if (e && !e.deletedAt && !e.jobId) await db.txn.update(eid, { jobId: q?.job ? q.id : sale.id, updatedAt: now })
    }
    // Las citas de la obra la siguen a donde quedó.
    await db.appointment.where({ businessId: old.businessId }).filter((a) => a.linkId === id && !a.deletedAt).modify({ linkId: q?.job ? q.id : sale.id, updatedAt: now })
    return { ...sale, ...extra }
  })
}

/** La cotización de la que salió esta venta, si salió de una. */
export async function quoteOfSale(t: Pick<Transaction, 'id' | 'businessId'>): Promise<Quote | undefined> {
  return db.quote.where('[businessId+status]').equals([t.businessId, 'converted']).filter((q) => q.transactionId === t.id && !q.deletedAt).first()
}

export async function getTransaction(id: string): Promise<Transaction | undefined> {
  const t = await db.txn.get(id)
  return t && !t.deletedAt ? t : undefined
}

/** Líneas de una venta en el orden en que se capturaron. */
export async function getItems(transactionId: string): Promise<TransactionItem[]> {
  const items = await db.txnItem.where({ transactionId }).toArray()
  return items.sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
}

export type TxnFilter = { type?: Transaction['type']; from?: string; to?: string; limit?: number }

/** Movimientos vivos del negocio, los más recientes primero. `from`/`to` son ISO, ambos inclusivos. */
export async function listTransactions(businessId: string, filter: TxnFilter = {}): Promise<Transaction[]> {
  const rows = await db.txn
    .where('[businessId+date]')
    .between([businessId, filter.from ?? ''], [businessId, filter.to ?? '￿'], true, true)
    .filter((t) => !t.deletedAt && (!filter.type || t.type === filter.type))
    .reverse()
    .toArray()
  rows.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
  return filter.limit ? rows.slice(0, filter.limit) : rows
}

/**
 * Ganancia de los productos del inventario de una venta: suma de (precio − costo) por línea. Las líneas escritas a mano
 * (un mueble a la medida, la instalación, el IVA) no tienen costo guardado y no cuentan: saldrían como pura ganancia.
 */
export function saleProfit(items: TransactionItem[]): number {
  return items.filter((i) => i.productId).reduce((sum, i) => sum + lineNet(i) - lineTotal(i.quantity, i.unitCostCents), 0)
}
