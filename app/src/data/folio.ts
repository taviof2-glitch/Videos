import { db } from './db'
import { cursorKey, linkKey } from '../sync/tables'

/** Con la cuenta conectada a este negocio, el servidor es quien da los folios: lo que se crea aquí es provisional. */
export async function isLinked(businessId: string): Promise<boolean> {
  return !!(await db.syncState.get(linkKey(businessId)))
}

/** Este negocio vive en la nube (ahora o antes de cerrar la sesión): lo que hay en el aparato puede estar atrasado hasta bajar lo nuevo. */
export async function everSynced(businessId: string): Promise<boolean> {
  return (await isLinked(businessId)) || !!(await db.syncState.get(cursorKey(businessId)))
}

type Numbered = { id: string; number: number; numberPending?: boolean }

/** Código corto del folio provisional: los primeros 6 caracteres del id, en mayúsculas («P-3F9A2C»). */
export const provisionalCode = (id: string) => `P-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`

/** Lo que se ve en pantalla y en el PDF: «#8», o «P-3F9A2C» mientras el servidor no asigna el número. */
export const docNumber = (d: Numbered) => (d.numberPending ? provisionalCode(d.id) : `#${d.number}`)

/** El concepto que lleva la venta de una cotización («Cotización #12 · Clóset de 2 m»), separado en folio y mueble. */
export function quoteSaleConcept(concept: string): { folio: string; title: string } | undefined {
  const m = /^Cotización (#\d+|P-[0-9A-F]{6})(?: · (.+))?$/.exec(concept)
  return m ? { folio: m[1], title: m[2] ?? '' } : undefined
}
