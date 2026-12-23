// El buzón del Cotizador: por aquí le llega un mueble ya armado desde el asistente, una foto, la Biblioteca, etc.
// Se guarda en el teléfono hasta que el Cotizador lo pone y su borrador ya quedó guardado: recargar no pierde ni repite.
import type { FichaAviso, FichaCliente, Origen, Pregunta } from './ficha'
import type { QLine, QuoterForm } from './quoter'

export type EntradaItem =
  | { kind: 'form'; form: QuoterForm; label: string; origen?: Record<string, Origen> }
  | { kind: 'product'; productId: string; q: number; label: string }

/** Sobre qué cotización se hizo la cuenta de «el mismo pero…»: si al abrirlo ya hay otra en pantalla, no se le encima. */
export type Sobre = { key: string; quoteId?: string; cliente: string; /** Distancia de esa obra: el flete va en un solo producto y el que se copia puede no traerlo. */ km?: number }

export type QuoteInbox = {
  v: 1; id: string; at: string
  /** `auto`: se suma, cambia o empieza una nueva según lo que haya en pantalla (regla contra encimar). */
  accion: 'nueva' | 'agregar' | 'cambiar' | 'auto'
  items: EntradaItem[]; lines?: QLine[]; grupo?: string
  entendi?: string; cambio?: string[]; preguntas?: Pregunta[]; avisos?: FichaAviso[]
  client?: FichaCliente & { contactId?: string }; desc?: string; km?: number; precioVistoCents?: number
  /** Lo que el cliente vio en línea por el primer mueble (centavos): se compara con el precio que lleve en pantalla. */
  vioEnLinea?: { lo: number; hi: number }
  sobre?: Sobre
  /** Con `cambiar`: la huella del producto de la lista que cambia; sin esto, cambia el de pantalla. */
  renglon?: string
  /** La nota de medidas de donde salió: al guardar la cotización quedan ligadas. */
  nota?: string
  origen: 'asistente' | 'foto' | 'biblioteca' | 'disenador' | 'cocina3d' | 'pedido' | 'chat' | 'buscador'
}

/** Sin acentos ni mayúsculas, para comparar nombres. */
export const llano = (s: unknown) => (typeof s === 'string' ? s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') : '')
/** El cliente que se nombró es otro. «Ana» con «Ana López» en pantalla es la misma; «Ana López» con «Ana», no se sabe: cuenta como otra. */
export const esOtroCliente = (enPantalla: unknown, dicho: string | undefined): boolean => { const a = llano(enPantalla), b = llano(dicho); return !!a && !!b && a !== b && !a.startsWith(`${b} `) }
const KEY = (businessId: string) => `houselite-cotizador-buzon-${businessId}`
/** Pasado este tiempo ya no se abre solo: sería una sorpresa. */
const VIVE_MS = 12 * 3600 * 1000

/** Deja un mueble para el Cotizador. `false` si el teléfono no tuvo espacio. */
export function putQuoteInbox(businessId: string, x: Omit<QuoteInbox, 'v' | 'id' | 'at'>): boolean {
  try {
    const full: QuoteInbox = { ...x, v: 1, id: crypto.randomUUID(), at: new Date().toISOString() }
    localStorage.setItem(KEY(businessId), JSON.stringify(full))
    return true
  } catch { return false }
}

const esItem = (i: unknown): i is EntradaItem => {
  const x = i as EntradaItem | null
  if (!x || typeof x !== 'object') return false
  if (x.kind === 'product') return typeof x.productId === 'string' && x.q > 0
  return x.kind === 'form' && !!x.form && typeof x.form === 'object' && typeof x.form.type === 'string' && Number.isFinite(x.form.q)
}

/** Lo que espera en el buzón, sin borrarlo. `null` si no hay, está dañado o ya es viejo. */
export function peekQuoteInbox(businessId: string): QuoteInbox | null {
  try {
    const x = JSON.parse(localStorage.getItem(KEY(businessId)) ?? 'null') as QuoteInbox | null
    if (!x || typeof x !== 'object' || x.v !== 1 || typeof x.id !== 'string' || !Array.isArray(x.items) || !x.items.length || !x.items.every(esItem)) return null
    const age = Date.now() - Date.parse(x.at)
    return age <= VIVE_MS && age > -VIVE_MS ? x : null
  } catch { return null }
}

/** Lo quita solo si sigue siendo ese (pudo llegar otro mientras tanto). */
export function clearQuoteInbox(businessId: string, id: string): void {
  try {
    const x = JSON.parse(localStorage.getItem(KEY(businessId)) ?? 'null') as { id?: string } | null
    if (x?.id === id) localStorage.removeItem(KEY(businessId))
  } catch { /* sin acceso al almacenamiento */ }
}
