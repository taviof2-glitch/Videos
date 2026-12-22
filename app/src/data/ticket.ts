// Registrar lo que se leyó de un ticket de compra: suma al «Material del taller» (o lo da de alta),
// guarda el precio de ese proveedor y, si se quiere, anota el gasto (con proveedor y obra).
import { ensureCategory } from './categories'
import { createContact, listContacts } from './contacts'
import { dayKey } from './dates'
import { db } from './db'
import { listMaterials } from './materials'
import { sameUnit } from './quantity'
import { actorId } from './team'
import { createExpense } from './transactions'
import { syncQuoterPrices } from './purchaseList'
import type { PaymentMethod, Transaction, WorkMaterial } from './types'

export type TicketApplyLine = {
  /** Material que ya existe; vacío para darlo de alta con `name` y `unit`. */
  materialId: string
  name: string
  unit: string
  quantity: number
  unitCents: number
}

export type TicketApply = {
  supplier: string
  date?: string
  lines: TicketApplyLine[]
  /** Anotar el gasto (lo normal). */
  expense?: { amountCents: number; method: PaymentMethod; jobId?: string }
  /** Lista de precios del proveedor: solo se guardan precios; no se suma existencia ni se anota gasto. */
  pricesOnly?: boolean
  /** Pedido que llegó: la unidad viene de la obra, así que un material que el taller cuenta en otra unidad no se suma (va en `skipped`). */
  checkUnits?: boolean
  /** Cómo empieza el concepto del gasto. Lo normal es «Ticket». */
  label?: string
}

export type TicketResult = { updated: number; created: number; /** No se sumaron: el taller los cuenta en otra unidad. */ skipped: string[]; expense?: Transaction; /** Precios del cotizador que se actualizaron. */ prices: string[] }

/** «MAXIMADERAS, S.A. DE C.V.» → «maximaderas» (para reconocer al mismo proveedor escrito distinto). */
export function supplierKey(name: string): string {
  return name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
    .replace(/\b(s\.?\s?a\.?|de|c\.?\s?v\.?|s\.?\s?de\s?r\.?\s?l\.?|sapi|sab|y|cia|hnos?|hermanos)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
}

/** El proveedor guardado que es el mismo (igual o uno contiene al otro), si existe. */
export function matchSupplier<T extends { name: string }>(name: string, list: T[]): T | undefined {
  const k = supplierKey(name)
  if (k.length < 3) return undefined
  return list.find((c) => supplierKey(c.name) === k) ?? list.find((c) => { const o = supplierKey(c.name); return o.length >= 4 && (k.includes(o) || o.includes(k)) })
}

export async function applyTicket(businessId: string, input: TicketApply): Promise<TicketResult> {
  const lines = input.pricesOnly ? input.lines.filter((l) => l.unitCents > 0) : input.lines.filter((l) => l.quantity > 0)
  const withExpense = !input.pricesOnly && !!input.expense && input.expense.amountCents > 0
  if (!lines.length && !withExpense) throw new Error('No hay nada que registrar')
  // Quién lo anota se lee antes: esa tabla no entra en la transacción.
  const by = await actorId(businessId)
  let updated = 0
  let created = 0
  const skipped: string[] = []
  let expense: Transaction | undefined
  let prices: string[] = []
  // Material y gasto en una sola transacción: si el gasto falla no queda el material sumado (y al reintentar no se suma dos veces).
  await db.transaction('rw', db.business, db.txn, db.category, db.contact, async () => {
    const business = await db.business.get(businessId)
    if (!business) throw new Error('Negocio no encontrado')
    // Si ya existe el proveedor (aunque el ticket lo escriba distinto), se usa su nombre guardado.
    const known = input.supplier.trim() ? matchSupplier(input.supplier, await listContacts(businessId, 'supplier')) : undefined
    const supplier = known?.name ?? input.supplier.trim()
    const list: WorkMaterial[] = listMaterials(business).map((m) => ({ ...m, prices: [...m.prices] }))
    const done: TicketApplyLine[] = []
    for (const l of lines) {
      const price = Math.round(l.unitCents)
      let m = l.materialId ? list.find((x) => x.id === l.materialId) : list.find((x) => x.name.localeCompare(l.name.trim(), 'es', { sensitivity: 'base' }) === 0)
      if (m && input.checkUnits && !sameUnit(m.unit, l.unit)) {
        skipped.push(m.name)
        continue
      }
      if (!m) {
        const name = l.name.trim()
        if (!name) throw new Error('A un artículo le falta el nombre')
        m = { id: crypto.randomUUID(), name, unit: l.unit || 'piezas', stock: 0, prices: [] }
        list.push(m)
        created++
      } else updated++
      if (!input.pricesOnly) m.stock = Math.round((m.stock + l.quantity) * 100) / 100
      if (supplier && price > 0) m.prices = [...m.prices.filter((p) => p.supplier.localeCompare(supplier, 'es', { sensitivity: 'base' }) !== 0), { supplier, priceCents: price }]
      if (price > 0) m.history = [...(m.history ?? []), { supplier, priceCents: price, date: input.date || dayKey(Date.now(), business.timezone) }].slice(-24)
      done.push(l)
    }
    if (done.length) await db.business.update(businessId, { materials: list, updatedAt: new Date().toISOString() })

    if (withExpense && input.expense) {
      const category = await ensureCategory(businessId, 'expense', 'Material')
      const contactId = supplier ? known?.id ?? (await createContact(businessId, 'supplier', { name: supplier })).id : undefined
      const what = done.map((l) => l.name.trim()).filter(Boolean).slice(0, 4).join(', ')
      expense = await createExpense(businessId, {
        amountCents: input.expense.amountCents,
        concept: `${input.label ?? 'Ticket'}${supplier ? ` ${supplier}` : ''}${what ? `: ${what}${done.length > 4 ? '…' : ''}` : ''}`.slice(0, 140),
        categoryId: category.id, paymentMethod: input.expense.method, contactId, jobId: input.expense.jobId || undefined, createdBy: by,
        ...(input.date && { date: `${input.date}T12:00:00` }),
      })
    }
    // Los precios por hoja del ticket dejan al día el cotizador.
    prices = await syncQuoterPrices(businessId, done.map((l) => ({ name: l.name, unit: l.unit, unitCents: l.unitCents })))
  })
  return { updated, created, skipped, expense, prices }
}
