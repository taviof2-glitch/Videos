// Piezas que comparten las acciones del asistente (actions.ts, registros.ts y turnos.ts): cómo se ve una tarjeta y a quién o a qué se refiere.
import { alarmsOf, avisosPorSonar, avisosTexto, formatTime, yaPaso, type AppointmentInput } from './agenda'
import { listContacts } from './contacts'
import { formatDay } from './dates'
import type { ExpenseInput, SaleInput } from './transactions'
import type { PaymentPart } from './debts'
import type { QuoteInput } from './quotes'
import type { Shift } from './attendance'
import { MAX_ALARMS } from './ics'
import { listJobs, STAGE_LABEL, type JobItem } from './jobs'
import { noteTitle, type Note } from './notes'
import { NUEVO, resolverCon, resolverObra, type Hallado } from './resolve'
import type { ShopLine } from './shoppingNotes'
import type { Permission } from './team'
import type { TrashKind } from './trash'
import type { Appointment, Business, PaymentMethod } from './types'

export type Metodo = 'efectivo' | 'transferencia' | 'tarjeta' | 'otro'
export const METHOD: Record<Metodo, PaymentMethod> = { efectivo: 'cash', transferencia: 'transfer', tarjeta: 'card', otro: 'other' }

/** `job`: la obra que se movió o entró al taller, para avisar al equipo. */
export type JobChange = { customer: string; title: string; stageLabel: string; isNew?: boolean }
export type Tipo = 'cliente' | 'proveedor' | 'cita' | 'obra' | 'cotizacion' | 'venta' | 'gasto' | 'abono' | 'producto' | 'material' | 'pedido' | 'trabajador' | 'nota' | 'compra'
/** Cómo se quita lo que se acaba de guardar. */
export type Deshacer =
  | { como: 'borrar'; tipo: 'cita' | 'venta' | 'gasto' | 'cotizacion' | 'cliente'; id: string }
  | { como: 'papelera'; tipo: TrashKind; id: string }
  | { como: 'abono'; batchId: string }
  | { como: 'cita'; id: string; antes: AppointmentInput; rev: number }
  /** `antes`: cómo estaba; sin él, la nota es nueva y se borra. */
  | { como: 'nota'; id: string; antes?: Note }
  /** Correcciones de algo ya guardado: `antes`, cómo estaba, completo. */
  | { como: 'venta'; id: string; antes: SaleInput }
  | { como: 'gasto'; id: string; antes: ExpenseInput }
  | { como: 'cotizacion'; id: string; antes: QuoteInput }
  | { como: 'abono_antes'; batchId: string; /** El que tenía antes de corregirlo. */ era?: string; antes: { amountCents: number; date: string; method: PaymentMethod; /** Cuánto le tocó a cada deuda. */ reparto?: PaymentPart[] } }
  /** Un turno del equipo; sin `antes`, es nuevo y se borra. */
  | { como: 'turno'; id: string; antes?: Omit<Shift, 'paidAt' | 'payExpenseId'> }
  /** El pago de la semana de un trabajador. */
  | { como: 'raya'; expenseId: string }
  | { como: 'compras'; que: 'apuntadas' | 'marcadas' | 'quitadas'; ids: string[]; antes?: Pick<ShopLine, 'id' | 'done' | 'noExpense'>[] }

export interface Resultado {
  message: string
  link?: string
  job?: JobChange
  payment?: { contactId: string; cents: number }
  creado?: { tipo: Tipo; id: string }
  deshacer?: Deshacer
  /** La cita que se puede agregar al calendario del teléfono. */
  calendario?: { citaId: string }
}

/** Lo que se muestra para confirmar y la función que lo hace. */
export interface Prepared {
  title: string
  lines: string[]
  /** En vez de confirmar, un botón que abre WhatsApp o una pantalla. */
  open?: { href: string; label: string; external: boolean }
  permiso?: Permission | 'owner'
  /** Borra algo: la tarjeta va en rojo. */
  peligro?: { recuperable: boolean; arrastra: string[] }
  /** Nunca se confirma por voz. */
  soloDedo?: boolean
  /** El dinero que toca una corrección, el mayor entre antes y después: sin esto, corregir dinero nunca se confirma por voz. */
  monto?: number
  /** Cómo estaba el registro al armar la tarjeta: si alguien lo cambió, aunque no se note en los renglones, no se guarda sin volver a verlo. */
  visto?: string
  /** Lo que dice el botón, si no es «Confirmar» o «Sí, borrar». */
  boton?: string
  /** Hay más de uno que puede ser: se pone el `id` escogido en ese `campo` de la acción y se vuelve a preparar. */
  escoger?: { campo: string; opciones: { id: string; label: string }[] }
  run: () => Promise<Resultado>
}

/** `huella`: a quién y cuánto toca. Si al confirmar ya no es la misma, no se guarda. */
export type Armada = Omit<Prepared, 'permiso'> & { huella: string }

export const cents = (pesos: number) => Math.round(Math.max(0, pesos) * 100)
export const phone = (s: string) => s.replace(/[^\d+]/g, '')

/** Desde este monto se confirma con el dedo. */
export const MONTO_GRANDE = 500_000
const MAX_OPCIONES = 8

export const contactos = (business: Business, type: 'customer' | 'supplier') => listContacts(business.id, type)
export const busca = <T extends { id: string; name: string }>(id: string, texto: string, lista: T[]): Hallado<T> => (id === NUEVO ? { ok: 'ninguno' } : resolverCon(id, texto, lista))

/** De quién es una nota y de qué: el título de una libre no trae al cliente. */
export const nombreDeNota = (n: Note) => { const t = noteTitle(n), c = n.customer?.trim(); return c && !t.startsWith(c) ? `${t} · ${c}` : t }

/** Dos botones que dicen lo mismo no dejan escoger: se numeran. */
function distintos(todas: { id: string; label: string }[]): { id: string; label: string }[] {
  const van = new Map<string, number>()
  return todas.map((o) => {
    if (todas.filter((x) => x.label === o.label).length < 2) return o
    const n = (van.get(o.label) ?? 0) + 1
    van.set(o.label, n)
    return { id: o.id, label: `${o.label} · opción ${n}` }
  })
}

/** Tarjeta para escoger entre varios. `nuevo`: también puede ser alguien o algo que no está. `resto`: cómo encontrar los que no caben. */
export function pregunta(dicho: string, campo: string, todas: { id: string; label: string }[], nuevo = false, resto = 'dímelo con el nombre completo'): Armada {
  const opciones = distintos(todas).slice(0, MAX_OPCIONES)
  const mas = todas.length - opciones.length
  if (nuevo) opciones.push({ id: NUEVO, label: `Es nuevo: ${dicho.trim()}` })
  return {
    title: `¿Cuál es «${dicho.trim()}»?`, lines: [...opciones.map((o) => o.label), ...(mas > 0 ? [`Y ${mas} más: ${resto}.`] : [])], huella: '?', escoger: { campo, opciones },
    run: async () => { throw new Error('Hay más de uno: dime cuál es, con su nombre completo.') },
  }
}

export async function obraDe(business: Business, ref: string) {
  const [jobs, clientes] = await Promise.all([listJobs(business.id), contactos(business, 'customer')])
  const names = new Map(clientes.map((c) => [c.id, c.name]))
  const label = (j: JobItem) => `${names.get(j.contactId ?? '') ?? 'Cliente'} · ${j.title} · ${j.folio}`
  const h = resolverObra(ref, jobs, names)
  if (h.ok === 'ninguno') throw new Error(ref.trim() ? `No encontré la obra «${ref.trim()}».` : 'Dime de qué obra: el cliente o el número.')
  // Las que siguen en el taller, primero.
  const varias = h.ok === 'varios' ? [...h.items].sort((x, y) => Number(x.job.stage === 'liquidado') - Number(y.job.stage === 'liquidado')).map((j) => ({ id: j.id, label: `${label(j)} · ${STAGE_LABEL[j.job.stage]}` })) : undefined
  return { job: h.ok === 'uno' ? h.item : undefined, varias, names, label }
}

/** Tarjeta que no guarda: dice por qué desde aquí no se puede y lleva a la pantalla donde sí. */
export const enPantalla = (title: string, lines: string[], href: string, label: string): Armada => ({ title, lines: lines.filter(Boolean), huella: '', open: { href, label, external: false }, run: async () => ({ message: '' }) })

/** Qué avisos van a sonar, dicho para la tarjeta. `sinSonar`: ya pasó o ninguno alcanza; hay que verla, por si la fecha se entendió mal. */
export function avisosDeCita(a: Pick<Appointment, 'kind' | 'date' | 'time' | 'alarms'>, business: Business, today: string): { paso: string; linea: string; sinSonar: boolean } {
  const avisos = alarmsOf(a), hora = a.time
  const que = !yaPaso(a, business.timezone) ? '' : a.date < today ? 'esa fecha' : 'esa hora'
  // Lo mismo con cada aviso: «hoy», sin hora, avisaría a las 8:00, que quizá ya quedaron atrás.
  const suenan = avisosPorSonar(avisos, a, business.timezone), tarde = avisos.filter((m) => !suenan.includes(m)), ninguno = !que && !!tarde.length && !suenan.length
  return {
    paso: que && `Ojo: ${que} ya pasó (${formatDay(a.date)}${hora ? `, ${formatTime(hora).toLowerCase()}` : ''}). Revísala: ya no puede sonar ningún aviso.`,
    linea: que ? '' : ninguno ? `Ojo: no va a sonar ningún aviso, ya pasó su hora (${avisosTexto(tarde, hora)}). Dime a qué hora avisarte.`
      : suenan.length ? `Avisos al agregarla a tu calendario: ${avisosTexto(suenan, hora)}${tarde.length ? `. Ya no alcanza a sonar: ${avisosTexto(tarde, hora)}` : ''}` : 'Sin avisos',
    sinSonar: !!que || ninguno,
  }
}
/** Los avisos dichos, en orden y sin repetir; undefined si no dijeron. */
export function avisosDichos(minutos: number[] | null | undefined): number[] | undefined {
  const alarms = Array.isArray(minutos) ? [...new Set(minutos)].sort((x, y) => y - x) : undefined
  if (alarms?.some((m) => !Number.isInteger(m) || m < 0 || m > 28 * 1440)) throw new Error('No entendí cuándo avisarte.')
  if (alarms && alarms.length > MAX_ALARMS) throw new Error(`Son máximo ${MAX_ALARMS} avisos por cita.`)
  return alarms
}
