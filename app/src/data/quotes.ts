import Dexie from 'dexie'
import { addDays, dayKey, daysBetween, isValidDayKey } from './dates'
import { addPayment, advanceDate } from './debts'
import { db } from './db'
import { derivedId } from './derivedId'
import { firmaMuebles, stamped } from './edits'
import { docNumber, isLinked, quoteSaleConcept } from './folio'
import { unsettled } from './jobState'
import { actorId } from './team'
import { formatQuantity, roundQty } from './quantity'
import { createSale, getItems, invoiceLocked, lineTotal, listTransactions, updateSale, type ItemInput } from './transactions'
import type { PaymentMethod, ProductVariant, Quote, QuoteItem, QuoteStatus, QuoterSnapshot, Transaction } from './types'

export type Discount = { type: 'percent' | 'amount'; value: number }

export type QuoteItemInput = {
  productId?: string
  /** Obligatorio si el producto tiene variantes. */
  variantId?: string
  /** Obligatorio si no hay productId (línea libre); si hay, se toma del producto. */
  name?: string
  /** Pieza por defecto; m² en un artículo por área. */
  unit?: string
  quantity: number
  unitPriceCents: number
  /** Porcentaje (0-100) o monto en centavos, que no puede superar el importe de la línea. */
  discount?: Discount
  /** Por área (m²): ancho × alto × piezas. Solo en artículos sin inventario; el precio es por m². */
  width?: number
  height?: number
}

export type QuoteInput = {
  title?: string
  contactId: string
  /** Última fecha de vigencia, 'YYYY-MM-DD'. */
  validUntil: string
  /** Porcentaje de IVA (16 = 16 %); 0 o falta = sin IVA. */
  taxRate?: number
  /** Anticipo que se pide, en centavos; no puede superar el total. */
  advanceCents?: number
  /** Fecha estimada de pago del resto, 'YYYY-MM-DD'. */
  payBy?: string
  notes?: string
  /** true = sin bocetos; false = con bocetos; sin indicar = como estaba. */
  noSketch?: boolean
  items: QuoteItemInput[]
  /** Datos del cotizador rápido, si la cotización salió de ahí. */
  quoter?: QuoterSnapshot
}

export const DEFAULT_UNIT = 'pieza'
export const AREA_UNIT = 'm²'
export const DEFAULT_VALIDITY_DAYS = 15
/** Una cotización pendiente con esta vigencia o menos se marca "por vencer". */
export const EXPIRING_DAYS = 3

const STORES = () => [db.quote, db.quoteItem, db.product, db.productVariant, db.contact]
/** Lo que hace falta para anotar o cambiar la venta de una cotización en la misma transacción. */
export const QUOTE_SALE_STORES = () => [...STORES(), db.txn, db.txnItem, db.stockMovement, db.payment]

type Priced = Pick<QuoteItem, 'quantity' | 'unitPriceCents'> & Partial<Pick<QuoteItem, 'width' | 'height' | 'discountType' | 'discountValue'>>

export const isAreaItem = (i: Pick<Priced, 'width' | 'height'>) => !!i.width && !!i.height

/** Lo que se cobra: piezas, o m² (ancho × alto × piezas) en un artículo por área. Se redondea a 3 decimales. */
export const billedQuantity = (i: Priced) => (isAreaItem(i) ? roundQty(i.width! * i.height! * i.quantity) : i.quantity)

export const quoteLineGross = (i: Priced) => lineTotal(billedQuantity(i), i.unitPriceCents)

/** Descuento de la línea en centavos (un solo redondeo; nunca más que el importe). */
export function quoteLineDiscount(i: Priced): number {
  if (!i.discountType || !i.discountValue) return 0
  const gross = quoteLineGross(i)
  const raw = i.discountType === 'percent' ? Math.round((gross * Math.round(i.discountValue * 100)) / 10000) : Math.round(i.discountValue)
  return Math.min(raw, gross)
}

export const quoteLineNet = (i: Priced) => quoteLineGross(i) - quoteLineDiscount(i)

/**
 * Importe, descuentos, subtotal, IVA y total. Cada línea se redondea una vez;
 * el IVA se redondea una sola vez sobre el subtotal (ya sin descuentos).
 */
export function quoteTotals(items: Priced[], taxRate: number) {
  const grossCents = items.reduce((sum, i) => sum + quoteLineGross(i), 0)
  const discountCents = items.reduce((sum, i) => sum + quoteLineDiscount(i), 0)
  const subtotalCents = grossCents - discountCents
  // en puntos base (16 % = 1600) para no arrastrar errores de coma flotante
  const taxCents = Math.round((subtotalCents * Math.round(taxRate * 100)) / 10000)
  return { grossCents, discountCents, subtotalCents, taxCents, totalCents: subtotalCents + taxCents }
}

const totalsFields = (t: ReturnType<typeof quoteTotals>) => ({ discountCents: t.discountCents, subtotalCents: t.subtotalCents, taxCents: t.taxCents, totalCents: t.totalCents })

type Line = Omit<QuoteItem, 'id' | 'quoteId'>

/** Medidas de un artículo por área: ambas o ninguna, positivas y solo sin inventario. */
function checkArea(it: QuoteItemInput): { width: number; height: number } | undefined {
  if (it.width === undefined && it.height === undefined) return undefined
  if (it.productId) throw new Error('El cálculo por área solo aplica a artículos sin inventario')
  const width = roundQty(it.width ?? 0)
  const height = roundQty(it.height ?? 0)
  if (!(width > 0) || !(height > 0)) throw new Error('Escribe el ancho y el alto en metros (mayores que cero)')
  return { width, height }
}

/** Valida el descuento y lo normaliza (sin descuento = nada guardado). */
function checkDiscount(it: QuoteItemInput, billedQty: number): Pick<Line, 'discountType' | 'discountValue'> | undefined {
  const d = it.discount
  if (!d || !d.value) return undefined
  if (!Number.isFinite(d.value) || d.value < 0) throw new Error('El descuento no es válido')
  if (d.type === 'percent') {
    if (d.value > 100) throw new Error('El descuento no puede pasar de 100 %')
    return { discountType: 'percent', discountValue: d.value }
  }
  if (d.type !== 'amount' || !Number.isInteger(d.value)) throw new Error('El descuento no es válido')
  if (d.value > lineTotal(billedQty, it.unitPriceCents)) throw new Error('El descuento no puede superar el importe del artículo')
  return { discountType: 'amount', discountValue: d.value }
}

async function buildLines(businessId: string, items: QuoteItemInput[], kept: QuoteItem[] = []): Promise<Line[]> {
  if (items.length === 0) throw new Error('Agrega al menos un artículo')
  const keptProducts = new Set(kept.map((i) => i.productId).filter(Boolean))
  const lines: Line[] = []
  for (const [position, it] of items.entries()) {
    const quantity = roundQty(it.quantity)
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('La cantidad debe ser mayor que cero')
    if (!Number.isInteger(it.unitPriceCents) || it.unitPriceCents < 0) throw new Error('El precio no es válido')
    const area = checkArea(it)
    const unit = area ? AREA_UNIT : it.unit?.trim() || DEFAULT_UNIT
    const discount = checkDiscount(it, area ? roundQty(area.width * area.height * quantity) : quantity)
    if (it.productId) {
      const p = await db.product.get(it.productId)
      // Un producto archivado después de cotizar se puede seguir conservando al editar.
      if (!p || p.businessId !== businessId || (p.deletedAt && !keptProducts.has(p.id))) throw new Error('Uno de los productos ya no existe')
      let variant: ProductVariant | undefined
      if (it.variantId) {
        variant = await db.productVariant.get(it.variantId)
        const keptVariant = kept.some((k) => k.variantId === it.variantId)
        if (!variant || variant.productId !== p.id || (variant.deletedAt && !keptVariant)) throw new Error('Una de las variantes ya no existe')
      } else if (p.hasVariants) {
        throw new Error(`Elige la variante de "${p.name}"`)
      }
      lines.push({
        position, productId: p.id, ...(variant && { variantId: variant.id }), name: it.name?.trim() || (variant ? `${p.name} (${variant.name})` : p.name),
        unit, quantity, unitPriceCents: it.unitPriceCents, ...discount,
      })
    } else {
      const name = it.name?.trim()
      if (!name) throw new Error('Cada artículo necesita un nombre o un producto del inventario')
      lines.push({ position, name, unit, quantity, unitPriceCents: it.unitPriceCents, ...discount, ...area })
    }
  }
  return lines
}

async function checkHeader(businessId: string, input: QuoteInput) {
  const contact = await db.contact.get(input.contactId)
  if (!contact || contact.deletedAt || contact.businessId !== businessId || contact.type !== 'customer') throw new Error('Elige un cliente')
  if (!isValidDayKey(input.validUntil)) throw new Error('La fecha de vigencia no es válida')
  const taxRate = input.taxRate ?? 0
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) throw new Error('El IVA debe estar entre 0 y 100 %')
  return taxRate
}

/** Anticipo (no mayor que el total) y fecha estimada de pago. */
function checkPayment(input: QuoteInput, totalCents: number) {
  const advanceCents = input.advanceCents ?? 0
  if (!Number.isInteger(advanceCents) || advanceCents < 0) throw new Error('El anticipo no es válido')
  if (advanceCents > totalCents) throw new Error('El anticipo no puede superar el total')
  const payBy = input.payBy?.trim() || undefined
  if (payBy && !isValidDayKey(payBy)) throw new Error('La fecha estimada de pago no es válida')
  return { advanceCents, payBy }
}

export async function createQuote(businessId: string, input: QuoteInput): Promise<Quote> {
  const pending = await isLinked(businessId)
  const by = await actorId(businessId)
  return db.transaction('rw', STORES(), async () => {
    const taxRate = await checkHeader(businessId, input)
    const lines = await buildLines(businessId, input.items)
    const totals = quoteTotals(lines, taxRate)
    const payment = checkPayment(input, totals.totalCents)
    const last = await db.quote.where('[businessId+number]').between([businessId, 0], [businessId, Number.MAX_SAFE_INTEGER]).last()
    const now = new Date().toISOString()
    const quote: Quote = {
      id: crypto.randomUUID(), businessId, number: (last?.number ?? 0) + 1, ...(pending && { numberPending: true }), ...(by && { createdBy: by }), title: input.title?.trim() ?? '', contactId: input.contactId,
      validUntil: input.validUntil, status: 'pending', taxRate, ...totalsFields(totals), ...payment, notes: input.notes?.trim() ?? '', ...(input.noSketch && { noSketch: true }),
      ...(input.quoter && { quoter: input.quoter }), createdAt: now, updatedAt: now,
    }
    await db.quote.add(quote)
    await db.quoteItem.bulkAdd(lines.map((l) => ({ ...l, id: crypto.randomUUID(), quoteId: quote.id })))
    return quote
  })
}

async function liveQuote(id: string): Promise<Quote> {
  const q = await db.quote.get(id)
  if (!q || q.deletedAt) throw new Error('La cotización no existe')
  return q
}

const SOLD = 'Ya se convirtió en venta: no se puede editar'

/** Una venta que todavía puede cambiar con su cotización: por cobrar, sin factura (los abonos se revisan aparte). */
export const openSale = (t: Transaction | undefined): t is Transaction => !!t && !t.deletedAt && t.status === 'credit' && !t.orderId && !invoiceLocked(t)

/** Las ventas de esta lista que ya tienen algún abono. */
export async function withPayments(ids: string[]): Promise<Set<string>> {
  return new Set((await db.payment.where('transactionId').anyOf(ids).filter((p) => !p.deletedAt).toArray()).map((p) => p.transactionId))
}

/**
 * Por qué ya no se puede editar una cotización; undefined = sí se puede. La que pasó a obra sin que hayan pagado nada se
 * sigue editando, y su venta por cobrar cambia con ella. Con abonos, de contado o con factura, ya no.
 */
export async function quoteLock(q: Pick<Quote, 'status' | 'transactionId' | 'totalCents'>): Promise<string | undefined> {
  if (q.status !== 'converted') return undefined
  const sale = await db.txn.get(q.transactionId ?? '')
  if (!openSale(sale) || (await withPayments([sale.id])).size) return SOLD
  // Alguien le sumó o quitó algo a la venta: editar la cotización lo borraría sin avisar.
  return sale.amountCents === q.totalCents ? undefined : 'Su venta se cambió aparte y ya no es igual a la cotización: haz el cambio en Ventas'
}

/** De estas cotizaciones, las que son venta por cobrar y todavía no reciben ni un abono (sus ids). */
export async function editableSales(quotes: Quote[]): Promise<Set<string>> {
  const sold = quotes.filter((q) => q.status === 'converted' && !!q.transactionId)
  const sales = await db.txn.bulkGet(sold.map((q) => q.transactionId!))
  const open = sold.filter((q, i) => { const t = sales[i]; return openSale(t) && t.amountCents === q.totalCents })
  const paid = await withPayments(open.map((q) => q.transactionId!))
  return new Set(open.filter((q) => !paid.has(q.transactionId!)).map((q) => q.id))
}

/** Cotizaciones que todavía se pueden cambiar: pendientes, aceptadas y las obras por las que no han pagado nada. */
export async function openQuotes(businessId: string): Promise<Quote[]> {
  const quotes = await listQuotes(businessId)
  const editable = await editableSales(quotes)
  return quotes.filter((q) => q.status === 'pending' || q.status === 'accepted' || editable.has(q.id))
}

/** Reemplaza los datos y los artículos. Si ya es venta por cobrar y nadie ha pagado nada, la venta queda igual a la cotización; si no, no se edita. */
export async function updateQuote(id: string, input: QuoteInput): Promise<Quote> {
  const suelta = !Dexie.currentTransaction
  let otro3D = false
  const saved = await db.transaction('rw', QUOTE_SALE_STORES(), async () => {
    const old = await liveQuote(id)
    const lock = await quoteLock(old)
    if (lock) throw new Error(lock)
    const taxRate = await checkHeader(old.businessId, input)
    const before = await getQuoteItems(id)
    const lines = await buildLines(old.businessId, input.items, before)
    const totals = quoteTotals(lines, taxRate)
    // Una opción ya aplicada describe el total: si cambian los artículos se suelta (elegir una opción la vuelve a anotar).
    // La que el cliente eligió en su enlace y falta aplicar se queda: es su respuesta, y de ella sale el aviso de poner ese precio.
    const { chosenOption, optionApplied, optionBase, ...rest } = old
    const what = (ls: Pick<QuoteItem, 'name' | 'quantity' | 'unitPriceCents' | 'discountType' | 'discountValue'>[]) => JSON.stringify(ls.map((l) => [l.name, l.quantity, l.unitPriceCents, l.discountType ?? '', l.discountValue ?? 0]))
    const keep = !optionApplied || (totals.totalCents === old.totalCents && what(lines) === what(before))
    const kept = { ...rest, ...(keep && chosenOption !== undefined && { chosenOption, ...(optionApplied && { optionApplied }), ...(optionBase && { optionBase }) }) }
    // Si cambian los muebles, el 3D guardado dice de cuáles era: así se sabe que puede estar atrasado.
    const de = old.view3d && input.quoter && firmaMuebles(old.quoter)
    otro3D = !!de && de !== firmaMuebles(input.quoter)
    const next: Quote = {
      ...kept, ...(otro3D && { view3d: { ...old.view3d!, de: old.view3d!.de ?? de } }), title: input.title?.trim() ?? '', contactId: input.contactId, validUntil: input.validUntil, taxRate,
      ...totalsFields(totals), ...checkPayment(input, totals.totalCents), notes: input.notes?.trim() ?? '', ...(input.quoter && { quoter: input.quoter }), ...(input.noSketch !== undefined && { noSketch: input.noSketch || undefined }), edits: stamped(old.edits), updatedAt: new Date().toISOString(),
    }
    await db.quoteItem.where({ quoteId: id }).delete()
    await db.quoteItem.bulkAdd(lines.map((l) => ({ ...l, id: crypto.randomUUID(), quoteId: id })))
    await db.quote.put(next)
    if (next.status === 'converted') await followQuote(old, next)
    return next
  })
  // El dibujo se rehace aparte: trae todo el diseñador, y dentro de otra transacción no se puede cargar. Si no se pudo, queda marcado.
  if (!otro3D || !suelta) return saved
  await import('./furnitureEdit').then((m) => m.refrescaVista(id)).catch(() => undefined)
  return (await db.quote.get(id)) ?? saved
}

/** Aceptada, rechazada o de nuevo pendiente. Convertir en venta es aparte (`convertQuote`). */
export async function setQuoteStatus(id: string, status: Exclude<QuoteStatus, 'converted'>): Promise<void> {
  const q = await liveQuote(id)
  if (q.status === 'converted') throw new Error('Ya se convirtió en venta')
  const now = new Date().toISOString()
  await db.quote.update(id, { status, updatedAt: now, ...(status === 'accepted' && q.status !== 'accepted' && { acceptedAt: now }) })
}

/** Borrado lógico. Una cotización convertida no se borra: su venta la respalda. */
export async function deleteQuote(id: string): Promise<void> {
  const q = await liveQuote(id)
  if (q.status === 'converted') throw new Error('Ya se convirtió en venta: no se puede borrar')
  const now = new Date().toISOString()
  await db.quote.update(id, { deletedAt: now, updatedAt: now })
}

export async function getQuote(id: string): Promise<Quote | undefined> {
  const q = await db.quote.get(id)
  return q && !q.deletedAt ? q : undefined
}

export async function getQuoteItems(quoteId: string): Promise<QuoteItem[]> {
  return (await db.quoteItem.where({ quoteId }).toArray()).sort((a, b) => a.position - b.position)
}

/** Cotizaciones vivas del negocio, la más reciente primero. */
export async function listQuotes(businessId: string): Promise<Quote[]> {
  const rows = await db.quote.where('[businessId+status]').between([businessId, ''], [businessId, '￿']).filter((q) => !q.deletedAt).toArray()
  return rows.sort((a, b) => b.number - a.number)
}

export type QuoteState = QuoteStatus | 'expiring' | 'expired'

/** Estado visible: una pendiente pasa a "por vencer" y "vencida" según su fecha (`today` = día de hoy del negocio). */
export function quoteState(q: Pick<Quote, 'status' | 'validUntil'>, today: string): QuoteState {
  if (q.status !== 'pending') return q.status
  if (q.validUntil < today) return 'expired'
  return daysBetween(today, q.validUntil) <= EXPIRING_DAYS ? 'expiring' : 'pending'
}

export const needsAttention = (q: Pick<Quote, 'status' | 'validUntil'>, today: string) => ['expiring', 'expired'].includes(quoteState(q, today))

export type ConvertOptions = {
  /** Fiado: se cobra con abonos. Si no, de contado. */
  credit?: boolean
  dueDate?: string
  method?: PaymentMethod
  /** Anticipo recibido ahora (solo con `credit`); queda como abono de esta venta. */
  advanceCents?: number
  date?: string
}

/** ¿La venta de esta cotización convertida ya se borró? (La fila borrada sigue ahí con su marca; si aún no llega del otro teléfono, no cuenta.) */
export async function saleGone(q: Pick<Quote, 'status' | 'transactionId'>): Promise<boolean> {
  if (q.status !== 'converted' || !q.transactionId) return false
  return !!(await db.txn.get(q.transactionId))?.deletedAt
}

/** Una cotización que quedó «convertida» sin venta vuelve a aceptada, para poder cobrarla, editarla o borrarla. */
export async function reopenQuote(id: string): Promise<void> {
  await db.transaction('rw', [db.quote, db.txn], async () => {
    const q = await liveQuote(id)
    if (!(await saleGone(q))) throw new Error('La venta de esta cotización sigue viva')
    const job = q.job && unsettled(q.job)
    await db.quote.put({ ...q, status: 'accepted', transactionId: undefined, ...(job && { job }), updatedAt: new Date().toISOString() })
  })
}

/**
 * Los renglones y el concepto que lleva la venta de esta cotización. Una línea por área pasa con sus m² como cantidad; su
 * descuento viaja como descuento de línea. Con `loose`, un producto que ya no está en el inventario (y no venía en `kept`,
 * los que la venta ya tenía) pasa como renglón escrito a mano en vez de detener todo.
 */
export async function quoteSaleInput(q: Quote, loose = true, kept: Set<string> = new Set()): Promise<{ items: ItemInput[]; concept: string }> {
  const items: ItemInput[] = []
  for (const i of await getQuoteItems(q.id)) {
    const discountCents = quoteLineDiscount(i) || undefined
    if (isAreaItem(i)) {
      const size = `${formatQuantity(i.quantity)} pza de ${formatQuantity(i.width!)} × ${formatQuantity(i.height!)} m`
      items.push({ name: `${i.name} (${size})`, quantity: billedQuantity(i), unitPriceCents: i.unitPriceCents, discountCents })
      continue
    }
    const linked = !!i.productId && (!loose || kept.has(i.productId) || (await inStock(i)))
    items.push({ ...(linked && { productId: i.productId, variantId: i.variantId }), name: i.name, quantity: i.quantity, unitPriceCents: i.unitPriceCents, discountCents })
  }
  // El IVA es dinero que se cobra pero no ganancia: su costo es igual a su precio.
  if (q.taxCents > 0) items.push({ name: `IVA ${q.taxRate}%`, quantity: 1, unitPriceCents: q.taxCents, unitCostCents: q.taxCents })
  return { items, concept: q.title ? `Cotización ${docNumber(q)} · ${q.title}` : `Cotización ${docNumber(q)}` }
}

/** ¿El producto (y su variante) de este renglón sigue en el inventario? */
async function inStock(i: QuoteItem): Promise<boolean> {
  const p = await db.product.get(i.productId!)
  if (!p || p.deletedAt) return false
  if (!i.variantId) return !p.hasVariants
  const v = await db.productVariant.get(i.variantId)
  return !!v && !v.deletedAt
}

/** Deja la venta por cobrar igual a su cotización recién editada. Solo escribe si de verdad cambió algo de la venta. */
async function followQuote(old: Quote, next: Quote): Promise<void> {
  const sale = (await db.txn.get(next.transactionId!))!
  const before = await getItems(sale.id)
  const { items, concept } = await quoteSaleInput(next, true, new Set(before.flatMap((i) => i.productId ?? [])))
  const input = {
    items,
    // Un concepto o un cliente escritos a mano en la venta se respetan.
    concept: quoteSaleConcept(sale.concept) ? concept : sale.concept,
    contactId: next.contactId === old.contactId ? sale.contactId : next.contactId,
    credit: true, dueDate: sale.dueDate === old.payBy ? next.payBy : sale.dueDate,
  }
  const what = (ls: ItemInput[]) => JSON.stringify(ls.map((l) => [l.productId ?? '', l.variantId ?? '', l.name, l.quantity, l.unitPriceCents, l.discountCents ?? 0]))
  if (what(items) === what(before) && input.concept === sale.concept && input.contactId === sale.contactId && input.dueDate === sale.dueDate) return
  const saved = await updateSale(sale.id, { ...input, fromQuote: next.id, saleApart: input.contactId !== next.contactId || input.concept !== concept })
  if (saved.amountCents !== next.totalCents) throw new Error('El total de la venta no coincide con la cotización')
}

/**
 * Convierte la cotización en una venta con los mismos artículos y precios (el IVA entra como una línea más).
 * Descuenta el stock de los productos. Todo o nada: si algo falla no queda venta ni cambio de estado.
 */
export async function convertQuote(id: string, opts: ConvertOptions = {}): Promise<{ sale: Transaction; quote: Quote }> {
  const by = await actorId((await db.quote.get(id))?.businessId ?? '')
  return db.transaction('rw', QUOTE_SALE_STORES(), async () => convertIn(id, opts, by))
}

/**
 * Lo mismo, dentro de una transacción que ya trae `QUOTE_SALE_STORES` (ver accept.ts); `by` = quién la registra.
 * `loose`: un producto que ya se borró del inventario no la detiene (pasa como renglón a mano).
 */
export async function convertIn(id: string, opts: ConvertOptions, by: string | undefined, loose = false): Promise<{ sale: Transaction; quote: Quote }> {
  const advance = opts.advanceCents ?? 0
  const q = await liveQuote(id)
  // Una «convertida» cuya venta ya no existe (se borró antes de que borrar la soltara) se puede volver a cobrar.
  if (q.status === 'converted' && !(await saleGone(q))) throw new Error('Ya se convirtió en venta')
  if (q.status === 'rejected') throw new Error('La cotización está rechazada: márcala como pendiente para convertirla')
  if (advance !== 0 && (!Number.isInteger(advance) || advance < 0)) throw new Error('El anticipo no es válido')
  if (advance > 0 && !opts.credit) throw new Error('Un anticipo solo aplica a una venta fiada')
  if (advance > q.totalCents) throw new Error('El anticipo no puede superar el total')

  const input = { ...(await quoteSaleInput(q, loose)), contactId: q.contactId, paymentMethod: opts.method, credit: opts.credit, dueDate: opts.dueDate, date: opts.date, fromQuote: id }
  const { saleId, live } = await saleSlot(q)
  let sale: Transaction
  if (!live) sale = await createSale(q.businessId, { ...input, id: saleId, createdBy: by })
  // Su venta sigue viva pero la cotización perdió el enlace (la pisó una copia atrasada del otro teléfono): es la misma.
  else if (openSale(live) && !(await withPayments([live.id])).size) sale = await updateSale(live.id, { ...input, date: opts.date && live.date })
  else if (opts.credit && !advance) sale = live
  else throw new Error('Esta cotización ya tiene su venta: anota el cobro ahí, en Ventas')
  if (sale !== live && sale.amountCents !== q.totalCents) throw new Error('El total de la venta no coincide con la cotización')
  if (advance > 0) await addPayment(q.contactId, advance, { method: opts.method, transactionId: sale.id, createdBy: by, ...(opts.date && { date: advanceDate(sale.date) }) })
  const quote: Quote = { ...q, status: 'converted', transactionId: sale.id, updatedAt: new Date().toISOString() }
  await db.quote.put(quote)
  return { sale, quote }
}

/**
 * El id que le toca a la venta de esta cotización (el siguiente, si ya se borró alguna), y la venta si ya existe y sigue
 * viva. Una que se borró y se recuperó lleva otro id: también es la suya.
 */
async function saleSlot(q: Quote): Promise<{ saleId: string; live?: Transaction }> {
  const gone = new Set(q.transactionId ? [q.transactionId] : [])
  for (let n = 0; n < 200; n++) {
    const saleId = derivedId(q.id, n * 256)
    const t = await db.txn.get(saleId)
    if (t?.deletedAt) { gone.add(t.id); continue }
    if (t || !gone.size) return { saleId, ...(t && { live: t }) }
    const live = await restoredSale(q, gone)
    return { saleId: live?.id ?? saleId, ...(live && { live }) }
  }
  return { saleId: crypto.randomUUID() }
}

/** La copia viva con la que se recuperó alguna de esas ventas borradas de la cotización (o la copia de la copia). */
async function restoredSale(q: Quote, gone: Set<string>): Promise<Transaction | undefined> {
  const sales = await listTransactions(q.businessId, { type: 'sale' })
  const own = sales.find((t) => t.fromQuote === q.id)
  if (own) return own
  for (const t of sales) {
    for (let from = t.restoredFrom, hops = 0; from && hops < 20; hops++) {
      if (gone.has(from)) return t
      from = (await db.txn.get(from))?.restoredFrom
    }
  }
  return undefined
}

// ——— Limpieza automática ———

/** Las cotizaciones que no se concretan se borran solas a los 30 días; 5 días antes sale el aviso. */
export const AUTO_DELETE_DAYS = 30
export const WARN_DAYS = 5
/** Las cotizaciones que ya existían cuando llegó esta función tienen al menos su aviso de 5 días antes de borrarse. */
const FEATURE_START = '2026-11-27'

/**
 * Solo se borran las que nunca se concretaron: pendientes o rechazadas, que no son obra ni venta. Tampoco se borran las
 * que ya avanzaron con el cliente: se fue a medir, escogió una opción o la aceptó desde su enlace.
 */
export const autoDeletable = (q: Pick<Quote, 'status' | 'job' | 'transactionId' | 'deletedAt' | 'visit' | 'chosenOption' | 'acceptedOnline'>) =>
  !q.deletedAt && (q.status === 'pending' || q.status === 'rejected') && !q.job && !q.transactionId && !q.visit && q.chosenOption === undefined && !q.acceptedOnline

type Deletable = Pick<Quote, 'createdAt' | 'updatedAt' | 'keepUntil'>

/** El día en que se borra ('YYYY-MM-DD'): 30 días desde la última vez que se movió, o hasta cuándo se pidió conservar. */
export function deleteOn(q: Deletable, timeZone: string): string {
  const touched = q.updatedAt > q.createdAt ? q.updatedAt : q.createdAt
  const base = addDays(dayKey(touched, timeZone), AUTO_DELETE_DAYS)
  const floor = addDays(FEATURE_START, WARN_DAYS + 1)
  return [base, floor, q.keepUntil ?? ''].reduce((a, b) => (b > a ? b : a))
}

/** Cuántos días le quedan (0 = se borra hoy). */
export const daysToDelete = (q: Deletable, today: string, timeZone: string) => daysBetween(today, deleteOn(q, timeZone))

/** Las que se borran en los próximos 5 días, de la más próxima a la más lejana. */
export function deletingSoon(quotes: Quote[], today: string, timeZone: string): Quote[] {
  return quotes.filter((q) => autoDeletable(q) && daysToDelete(q, today, timeZone) <= WARN_DAYS).sort((a, b) => deleteOn(a, timeZone).localeCompare(deleteOn(b, timeZone)))
}

/** Conservar otros 30 días (desde el día en que se iba a borrar, o desde hoy si ya pasó). */
export async function keepQuote(id: string, today: string, timeZone: string): Promise<void> {
  const q = await liveQuote(id)
  const from = deleteOn(q, timeZone)
  await db.quote.update(id, { keepUntil: addDays(from > today ? from : today, AUTO_DELETE_DAYS), updatedAt: new Date().toISOString() })
}

/**
 * Borra (borrado lógico) las que ya llegaron a su día. Devuelve cuántas borró. Si tienen una cita pendiente en la Agenda
 * se conservan hasta 30 días después de la cita.
 */
export async function purgeStaleQuotes(businessId: string, today: string, timeZone: string): Promise<number> {
  const soon = deletingSoon(await listQuotes(businessId), today, timeZone)
  if (!soon.length) return 0
  const now = new Date().toISOString()
  const visits = new Map<string, string>()
  for (const a of await db.appointment.where('businessId').equals(businessId).toArray()) {
    if (a.linkId && !a.deletedAt && !a.done && a.date >= today && a.date > (visits.get(a.linkId) ?? '')) visits.set(a.linkId, a.date)
  }
  for (const q of soon) if (visits.has(q.id)) await db.quote.update(q.id, { keepUntil: addDays(visits.get(q.id)!, AUTO_DELETE_DAYS), updatedAt: now })
  const due = soon.filter((q) => !visits.has(q.id) && deleteOn(q, timeZone) <= today)
  for (const q of due) await db.quote.update(q.id, { deletedAt: now, updatedAt: now })
  return due.length
}
