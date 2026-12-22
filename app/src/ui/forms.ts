import { createContact, findSimilarContact } from '../data/contacts'
import type { ContactType, Transaction } from '../data/types'

export { METHODS, METHOD_LABEL } from '../data/methods'

/** Valor del <select> para "crear uno nuevo desde aquí". */
export const NEW_OPTION = '__nuevo__'

/**
 * Devuelve el id elegido, creando el contacto si se escogió "nuevo". '' = ninguno.
 * `onCreated` se llama en cuanto se crea, para que el formulario pase a elegir ese contacto:
 * si el guardado falla después y la persona reintenta, no se crea otro igual.
 * `extra` trae lo que ya se sabe del contacto nuevo (su teléfono).
 * Si ya hay uno con ese nombre o ese teléfono, se usa ese en vez de crear otro igual.
 */
export async function resolveContactId(
  businessId: string,
  type: ContactType,
  value: string,
  newName: string,
  onCreated?: (id: string) => void,
  extra?: { phone?: string },
): Promise<string> {
  if (value !== NEW_OPTION) return value
  if (!newName.trim()) return ''
  const twin = await findSimilarContact(businessId, type, { name: newName, ...extra })
  // Mismo nombre pero otro teléfono: es otra persona, se guarda aparte.
  const digits = (s = '') => s.replace(/\D/g, '').slice(-10)
  const other = !!twin && digits(extra?.phone).length === 10 && digits(twin.phone).length === 10 && digits(extra?.phone) !== digits(twin.phone)
  const { id } = twin && !other ? twin : await createContact(businessId, type, { name: newName, ...extra })
  onCreated?.(id)
  return id
}

const NO_SPACE = 'QuotaExceededError'

/**
 * El motivo de un error para enseñarlo en pantalla. Lo que escribe la capa de datos ya está en español y dice qué falta:
 * se usa tal cual. Lo demás (teléfono lleno, sin internet, fallas del navegador en inglés) se explica con qué hacer.
 * `que` es el verbo de lo que se intentaba: «guardar la máquina».
 */
export function explicar(err: unknown, que: string): string {
  const e = err as { name?: string; message?: string; inner?: { name?: string } } | undefined
  // Dexie a veces envuelve el error de espacio en uno de «operación cancelada».
  if (e?.name === NO_SPACE || e?.inner?.name === NO_SPACE) return `No se pudo ${que}. El teléfono ya no tiene espacio: borra fotos viejas de las obras.`
  if (e?.name === 'TypeError' && /fetch|network|load failed/i.test(e.message ?? '')) return `No se pudo ${que}. Revisa tu internet y vuelve a intentar.`
  if (err instanceof Error && err.name === 'Error' && err.message) return err.message
  return `No se pudo ${que}. Vuelve a intentar; si sigue, cierra la app y ábrela de nuevo.`
}

/** ISO UTC -> valor de <input type="datetime-local"> en la hora del dispositivo. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Lo más tarde que se puede escoger en un campo de fecha y hora: hoy a las 11:59 p. m. */
export const endOfToday = (now: Date = new Date()) => `${toLocalInput(now.toISOString()).slice(0, 10)}T23:59`

export function fromLocalInput(value: string): string | undefined {
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
}

/** Título de una fila de movimiento. */
export function movementTitle(t: Pick<Transaction, 'type' | 'concept'>, categoryName?: string): string {
  if (t.concept) return t.concept
  return t.type === 'sale' ? 'Venta rápida' : (categoryName ?? 'Gasto')
}
