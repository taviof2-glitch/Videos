// Atajos para registrar rápido: los gastos y ventas que más se repiten (gasolina, comida, un servicio de siempre)
// salen como botones que llenan monto, concepto y categoría de un toque.
import { listTransactions } from './transactions'
import type { Transaction } from './types'

export type Repeat = { concept: string; amountCents: number; categoryId?: string; paymentMethod?: Transaction['paymentMethod']; times: number }

/** De los últimos movimientos, los conceptos que más se repiten (con el monto y la categoría de la última vez). */
export function repeatsFrom(txns: Transaction[], max = 4): Repeat[] {
  const map = new Map<string, Repeat & { last: string }>()
  for (const t of txns) {
    const concept = (t.concept ?? '').trim()
    if (!concept || t.purchaseId) continue
    const key = concept.toLowerCase()
    const r = map.get(key)
    if (r) { r.times++; continue }
    // `txns` viene del más reciente al más viejo: la primera vez que aparece es la última que se usó.
    map.set(key, { concept, amountCents: t.amountCents, categoryId: t.categoryId || undefined, paymentMethod: t.paymentMethod, times: 1, last: t.date })
  }
  return [...map.values()].sort((a, b) => b.times - a.times || b.last.localeCompare(a.last)).slice(0, max).map(({ last: _l, ...r }) => r)
}

export async function recentRepeats(businessId: string, type: Transaction['type']): Promise<Repeat[]> {
  return repeatsFrom(await listTransactions(businessId, { type, limit: 80 }))
}
