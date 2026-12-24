// Lo que el asistente hace con algo que ya está guardado: cambiar una cita o una cotización, corregir una venta, un gasto o un
// abono, borrar y recuperar. Usa las mismas funciones y candados que las pantallas; lo que ahí no se puede, o es muy delicado
// para hacerlo hablando (una obra ya en corte, una venta con factura), abre la pantalla y dice por qué.
import { avisosDeCita, avisosDichos, busca, cents, contactos, enPantalla, METHOD, MONTO_GRANDE, nombreDeNota, obraDe, pregunta, type Armada, type Metodo } from './actionKit'
import { calendarState, formatTime, kindLabel, removeAppointment, updateAppointment, type AppointmentInput } from './agenda'
import { ensureCategory, listCategories } from './categories'
import { createContact, deleteBlock, deleteContact } from './contacts'
import { cuando, dayKey, formatDay, formatDayLong, isValidDayKey, timeKey } from './dates'
import { db } from './db'
import { contactBalance, groupPayments, listPayments, replacePayment, splitPayment, voidPayment, type PaymentPart } from './debts'
import { docNumber } from './folio'
import { STAGE_LABEL } from './jobs'
import { formatMoney } from './money'
import { noteSign } from './noteMerge'
import { getNote, listNotes, noteDetail, removeNote } from './notes'
import { deleteProduct, listProducts } from './products'
import { deleteQuote, getQuoteItems, listQuotes, quoteLock, updateQuote, type QuoteInput } from './quotes'
import { OCULTO, sinPrivado } from './privado'
import { conDicho, mismoNombre, NUEVO, parecido, porId, resolverCon, resolverTodos, type Hallado } from './resolve'
import { can, type Actor, type Permission } from './team'
import { autoConcept, getItems, guardPaid, INVOICE_LOCKED, invoiceLocked, listTransactions, ORDER_LOCKED, payrollHome, PURCHASE_LOCKED, quoteOfSale, updateExpense, updateSale, voidTransaction, type ExpenseInput, type SaleInput } from './transactions'
import { listTrash, restoreTrash, trashKindName, type TrashKind } from './trash'
import type { Appointment, AppointmentKind, Business, PaymentMethod, Quote, QuoteJob, Transaction, TransactionItem } from './types'
import { hasMarks } from './workshop'

const BORRABLES = ['cita', 'venta', 'gasto', 'abono', 'cotizacion', 'cliente', 'proveedor', 'producto', 'nota'] as const
export type Borrable = (typeof BORRABLES)[number]

/** En todas: vacío es «no cambia» (-1 en números) y «-» es quitarlo. */
export type RegistroAction =
  | { type: 'cambiar_cita'; cita: string; cita_id: string; tipo: '' | AppointmentKind; fecha: string; hora: string; cliente: string; cliente_id: string; titulo: string; direccion: string; nota: string; /** Se suma al final de la nota que ya tiene. */ nota_agregar?: string; avisos_minutos?: number[] | null }
  | { type: 'corregir_venta'; venta: string; venta_id: string; monto: number; concepto: string; fecha: string; metodo: '' | Metodo; cliente: string; cliente_id: string; pago: '' | 'contado' | 'fiado'; vence: string }
  | { type: 'corregir_gasto'; gasto: string; gasto_id: string; monto: number; concepto: string; fecha: string; metodo: '' | Metodo; categoria: string; proveedor: string; proveedor_id: string; obra: string; pago: '' | 'contado' | 'credito'; vence: string }
  | { type: 'corregir_abono'; abono: string; abono_id: string; monto: number; fecha: string; metodo: '' | Metodo }
  | { type: 'cambiar_cotizacion'; cotizacion: string; cotizacion_id: string; titulo: string; cliente: string; cliente_id: string; vence: string; anticipo: number; notas: string; notas_agregar?: string }
  | { type: 'borrar'; que: Borrable; cual: string; id: string }
  | { type: 'recuperar'; cual: string; id: string }

export const REGISTRO_TYPES: RegistroAction['type'][] = ['cambiar_cita', 'corregir_venta', 'corregir_gasto', 'corregir_abono', 'cambiar_cotizacion', 'borrar', 'recuperar']
export const QUE_BORRAR: readonly string[] = BORRABLES
export const esRegistro = (a: { type: string }): a is RegistroAction => (REGISTRO_TYPES as string[]).includes(a.type)

/** Lo mismo que piden las pantallas para corregir, borrar o recuperar. */
export function permisosDeRegistro(a: RegistroAction): (Permission | 'owner')[] {
  switch (a.type) {
    case 'corregir_venta': case 'corregir_abono': return ['void']
    case 'corregir_gasto': return ['void', 'expenses']
    case 'recuperar': return ['owner']
    case 'borrar': return a.que === 'venta' || a.que === 'abono' ? ['void'] : a.que === 'gasto' ? ['void', 'expenses'] : a.que === 'proveedor' ? ['expenses'] : a.que === 'producto' ? ['inventory'] : []
    default: return []
  }
}

const METODO_DE: Record<PaymentMethod, string> = { cash: 'efectivo', transfer: 'transferencia', card: 'tarjeta', other: 'otro' }
/** '' = como estaba, «-» = nada. */
const nuevo = (dicho: string, antes: string | undefined) => (dicho.trim() === '-' ? '' : dicho.trim() || (antes ?? ''))
/** «Hora: de 4:00 p. m. a 6:00 p. m.»; nada si no cambió. */
const cambia = (que: string, antes: string | undefined, hoy: string | undefined, nada = 'nada') => ((antes ?? '') === (hoy ?? '') ? '' : `${que}: de ${antes || nada} a ${hoy || nada}`)
const comillas = (s?: string) => (s?.trim() ? `«${s.trim().replace(/\s*\n\s*/g, ' / ')}»` : undefined)

/** Una nota nueva sobre la de antes. `quita`: se pierde algo que ya estaba escrito, así que se confirma viéndola. */
function otroTexto(dicho: string, agregar: string | undefined, antes: string, campo: string): { texto: string; quita: boolean } {
  const d = dicho.trim(), mas = agregar?.trim() ?? '', era = antes.trim()
  // Al asistente le llega recortada y sin lo privado: guardar eso borraría lo demás.
  if ([d, mas].some((x) => x.includes(OCULTO)) || /^(…|\.\.\.)/.test(d)) throw new Error(`Ese texto no es la nota completa y borraría lo que falta. Manda solo lo nuevo en «${campo}».`)
  // Y con sus renglones unidos por « / »: si los trae todos, se quedan como estaban.
  const junto = era.replace(/\s*[\r\n]+\s*/g, ' / '), base = nuevo(junto !== era && d.includes(junto) ? d.replace(junto, () => era) : d, antes)
  return { texto: mas ? [base.trimEnd(), mas].filter(Boolean).join('\n') : base, quita: !!era && !base.includes(era) }
}

/** Se va a quitar un texto que traía algo privado. El asistente no lo leyó, así que no pudo avisar: se confirma viéndolo. */
const quitaPrivado = (antes: string | undefined, hoy: string | undefined) => !!antes?.trim() && !(hoy ?? '').includes(antes.trim()) && sinPrivado(antes).includes(OCULTO)

/** `mas`: lo que la distingue de otra con el mismo `label`. `persona`: de quién es, si su nombre va en `name`; `resto`, lo demás de `name`. */
type Fila = { id: string; name: string; label: string; cents?: number; mas?: string; persona?: string; resto?: string }
const PAPELERA = 'en la Papelera'
/** Cuál es: por su id, por sus palabras o por su monto. `filas`, en el orden en que conviene verlas. Si hay más de una, la tarjeta para escoger. */
function halla(que: string, campo: string, id: string, dicho: string, todas: Fila[], sonPreferidas?: (f: Fila) => boolean): Fila | Armada {
  const t = dicho.trim()
  if (!t && !id.trim()) throw new Error(que === PAPELERA ? 'Dime qué quieres recuperar de la Papelera.' : `Dime cuál es ${que}: de quién es, de qué o ${que === 'la cita' ? 'de qué día' : 'de cuánto'}.`)
  const iguales = new Map<string, number>()
  for (const f of todas) iguales.set(f.label, (iguales.get(f.label) ?? 0) + 1)
  const filas = todas.map((f) => (iguales.get(f.label)! > 1 && f.mas ? { ...f, label: `${f.label} · ${f.mas}` } : f)), preferidas = sonPreferidas ? filas.filter(sonPreferidas) : filas
  // «La cita de Lupita» es Lupita: lo demás no está en su nombre.
  const t2 = t.replace(/^(?:la|el|una?|mi)?\s*(?:cita|venta|gasto|abono|pago|cotizaci[oó]n|nota)\s+(?:del?|a|con|para)\s+(?:la\s+|el\s+)?/i, '')
  const n = Math.round(Number(t2.replace(/[$,\s]|pesos/g, '')) * 100), porMonto = (f: Fila) => n > 0 && f.cents === n
  let h: Hallado<Fila> = porId(id, filas).ok === 'ninguno' ? resolverTodos(t2, preferidas, porMonto) : resolverCon(id, t2, filas)
  if (h.ok === 'ninguno') h = resolverTodos(t2, filas, porMonto)
  else if (sonPreferidas && porId(id, filas).ok === 'ninguno') {
    // Se prefiere la de esa persona que viene, no la de otra que también se llama así: «Juan» y «Juan Pérez».
    const ya: Fila[] = h.ok === 'uno' ? [h.item] : h.items, otras = filas.filter((f) => !!f.persona && !ya.some((x) => x.id === f.id || x.persona === f.persona) && parecido(t2, f.name) >= 0.9 && parecido(t2, f.resto ?? '') < 0.9)
    if (otras.length) h = { ok: 'varios', items: [...ya, ...otras] }
  }
  if (h.ok === 'uno') return h.item
  if (h.ok === 'ninguno') throw new Error(t ? `No encontré ${que} «${t}».` : que === PAPELERA ? 'Eso ya no está en la Papelera.' : `No encontré ${que}: quizá ya se borró.`)
  const van = new Set(h.items.map((x) => x.id))
  return pregunta(t || (que === PAPELERA ? 'eso' : que), campo, filas.filter((f) => van.has(f.id)), false, 'dime también de qué es, qué día o de cuánto')
}
const esTarjeta = (x: Fila | Armada): x is Armada => 'huella' in x

const nombresDe = async (business: Business) => new Map((await db.contact.where({ businessId: business.id }).toArray()).map((c) => [c.id, c.name]))

/** Con la obra ya en el taller o cobrada, cambiar o borrar lo que la sostiene se hace viéndola. */
function obraAvanzada(job: QuoteJob | undefined): string {
  if (!job) return ''
  if (job.paid || job.stage === 'liquidado') return 'Su obra ya está liquidada'
  if (hasMarks(job) || !['anticipo', 'material'].includes(job.stage)) return `Su obra ya se empezó en el taller (${STAGE_LABEL[job.stage].toLowerCase()})`
  return ''
}

const dia = (t: { date: string }, b: Business) => dayKey(t.date, b.timezone)
const anotado = (t: { createdAt: string }, b: Business) => `se anotó a las ${formatTime(timeKey(t.createdAt, b.timezone)).toLowerCase()}`
async function filasDeDinero(business: Business, type: 'sale' | 'expense', names: Map<string, string>, money: (c: number) => string): Promise<Fila[]> {
  return (await listTransactions(business.id, { type })).map((t) => ({
    id: t.id, cents: t.amountCents, name: [names.get(t.contactId ?? ''), t.concept].filter(Boolean).join(' ') || (type === 'sale' ? 'Venta' : 'Gasto'),
    mas: anotado(t, business),
    label: [names.get(t.contactId ?? ''), t.concept || (type === 'sale' ? 'Venta' : 'Gasto'), money(t.amountCents), formatDay(dia(t, business))].filter(Boolean).join(' · '),
  }))
}
/** El día nuevo de un movimiento, o nada si es el mismo. Hoy es en este momento. */
function otroDia(dicho: string, antes: string, today: string, business: Business): string | undefined {
  const f = dicho.trim()
  if (!f || f === dayKey(antes, business.timezone)) return undefined
  return cuando(f, today, business.timezone) ?? new Date().toISOString()
}
function vencimiento(dicho: string, antes: string | undefined, credit: boolean): string | undefined {
  if (!credit) return undefined
  const v = nuevo(dicho, antes)
  if (v && !isValidDayKey(v)) throw new Error('No entendí la fecha límite.')
  return v || undefined
}

/** La venta como está, completa: `updateSale` reemplaza todo. El concepto automático no se manda, para que siga a sus renglones. */
const ventaCompleta = (t: Transaction, items: TransactionItem[]): SaleInput => ({
  ...(items.length ? { items: items.map((i) => ({ productId: i.productId, variantId: i.variantId, name: i.name, quantity: i.quantity, unitPriceCents: i.unitPriceCents, unitCostCents: i.unitCostCents, discountCents: i.discountCents })) } : { amountCents: t.amountCents }),
  ...((!items.length || t.concept !== autoConcept(items)) && { concept: t.concept }),
  paymentMethod: t.paymentMethod, date: t.date, contactId: t.contactId, credit: t.status === 'credit', dueDate: t.dueDate,
})
const gastoCompleto = (t: Transaction): ExpenseInput => ({ amountCents: t.amountCents, concept: t.concept, categoryId: t.categoryId, paymentMethod: t.paymentMethod, date: t.date, contactId: t.contactId, credit: t.status === 'credit', dueDate: t.dueDate, jobId: t.jobId })
const cotizacionCompleta = async (q: Quote): Promise<QuoteInput> => ({
  title: q.title, contactId: q.contactId, validUntil: q.validUntil, taxRate: q.taxRate, advanceCents: q.advanceCents, payBy: q.payBy, notes: q.notes,
  items: (await getQuoteItems(q.id)).map((i) => ({ productId: i.productId, variantId: i.variantId, name: i.name, unit: i.unit, quantity: i.quantity, unitPriceCents: i.unitPriceCents, ...(i.discountType && { discount: { type: i.discountType, value: i.discountValue ?? 0 } }), width: i.width, height: i.height })),
})
const citaCompleta = (c: Appointment): AppointmentInput => ({ kind: c.kind, date: c.date, time: c.time, contactId: c.contactId, title: c.title, address: c.address, note: c.note, linkId: c.linkId, alarms: c.alarms })
const marca = (x: { updatedAt: string; rev?: number; edits?: string[] }) => `${x.updatedAt}|${x.rev ?? 0}|${x.edits?.at(-1) ?? ''}`

/** Los abonos vivos de una venta o gasto: también son parte de lo que se vio. */
const abonosDe = async (id: string) => (await db.payment.where({ transactionId: id }).filter((p) => !p.deletedAt).toArray()).map((p) => `${p.id}|${p.amountCents}`).sort().join()

/** A quién queda: el de antes, otro que ya existe, uno nuevo, o nadie. */
async function otraPersona(business: Business, type: 'customer' | 'supplier', campo: string, id: string, dicho: string, antes: string | undefined, names: Map<string, string>): Promise<{ id?: string; alta?: string; linea: string } | Armada> {
  const que = type === 'customer' ? 'Cliente' : 'Proveedor', era = names.get(antes ?? '')
  if (dicho.trim() === '-') return { linea: cambia(que, era, undefined, 'nadie') }
  if (!dicho.trim() && !id.trim()) return { id: antes, linea: '' }
  const h = busca(id, dicho, await contactos(business, type))
  if (h.ok === 'varios') return pregunta(dicho || `el ${que.toLowerCase()}`, campo, h.items.map((c) => ({ id: c.id, label: [c.name, c.phone || c.address || 'sin teléfono'].join(' · ') })), !!dicho.trim())
  if (h.ok === 'uno') return { id: h.item.id, linea: h.item.id === antes ? '' : `${que}: de ${era ?? 'nadie'} a ${conDicho(h.item.name, dicho)}` }
  if (!dicho.trim()) throw new Error(`No encontré a ese ${que.toLowerCase()}.`)
  return { alta: dicho.trim(), linea: `${que}: de ${era ?? 'nadie'} a ${dicho.trim()} (nuevo)` }
}
/** Si al guardar algo no se puede, tampoco queda dado de alta el cliente nuevo. */
const junto = <T>(f: () => Promise<T>) => db.transaction('rw', db.tables, f)
const quienQueda = async (business: Business, type: 'customer' | 'supplier', p: { id?: string; alta?: string }) => (p.alta ? (await createContact(business.id, type, { name: p.alta })).id : p.id)

const NADA = 'No dijiste qué cambiar, o ya está así.'

export async function armarRegistro(business: Business, a: RegistroAction, actor: Actor | null, today: string): Promise<Armada> {
  const money = (c: number) => formatMoney(c, business.currency)
  const names = await nombresDe(business)
  switch (a.type) {
    case 'cambiar_cita': {
      const c = await hallaCita(business, names, 'cita_id', a.cita_id, a.cita, today)
      if ('huella' in c) return c
      const quien = await otraPersona(business, 'customer', 'cliente_id', a.cliente_id, a.cliente, c.contactId, names)
      if ('huella' in quien) return quien
      if (a.fecha.trim() && !isValidDayKey(a.fecha.trim())) throw new Error('No entendí el día de la cita.')
      const hora = nuevo(a.hora, c.time)
      if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) throw new Error('No entendí la hora de la cita.')
      // Otro cliente vive en otro lado: la dirección que venía del anterior no se queda.
      const otro = quien.linea ? await Promise.all([c.contactId, quien.id].map((x) => (x ? db.contact.get(x) : undefined))) : undefined
      const base = otro && (!c.address || c.address === otro[0]?.address) ? otro[1]?.address : c.address
      const alarms = avisosDichos(a.avisos_minutos), nota = otroTexto(a.nota, a.nota_agregar, c.note, 'nota_agregar')
      const antes = citaCompleta(c), next: AppointmentInput = { ...antes, kind: a.tipo || c.kind, date: a.fecha.trim() || c.date, time: hora || undefined, contactId: quien.id, title: nuevo(a.titulo, c.title), address: nuevo(a.direccion, base), note: nota.texto, alarms: alarms ?? c.alarms }
      const nueva = { kind: next.kind, date: next.date, time: next.time, alarms: next.alarms }, avisos = avisosDeCita(nueva, business, today)
      const lines = [
        cambia('Qué es', kindLabel(c.kind), kindLabel(next.kind)), next.date !== c.date && `Día: de ${formatDayLong(c.date)} a ${formatDayLong(next.date)}`,
        cambia('Hora', c.time && formatTime(c.time).toLowerCase(), hora && formatTime(hora).toLowerCase(), 'sin hora'), quien.linea,
        cambia('Asunto', comillas(c.title), comillas(next.title)), cambia('Dirección', c.address, next.address), cambia('Nota', comillas(c.note), comillas(next.note)),
      ].filter(Boolean) as string[]
      if (!lines.length && !alarms) throw new Error(NADA)
      const cuandoCambia = next.date !== c.date || next.time !== c.time || next.kind !== c.kind || !!alarms
      return {
        title: 'Cambiar cita', huella: c.id, visto: marca(c), monto: 0, ...(((cuandoCambia && avisos.sinSonar) || !!quien.linea || nota.quita || quitaPrivado(c.title, next.title) || quitaPrivado(c.address, next.address)) && { soloDedo: true }),
        lines: [c.resumen, ...lines, ...(cuandoCambia ? [avisos.paso, avisos.linea] : []), c.done ? 'Ojo: esta cita ya está marcada como hecha.' : '', calendarState(c) !== 'no' ? 'Ya está en tu calendario: después de guardar, vuelve a agregarla para que también cambie ahí.' : ''].filter(Boolean),
        run: async () => {
          const r = await junto(async () => updateAppointment(c.id, { ...next, contactId: await quienQueda(business, 'customer', quien) }))
          return { message: 'Cita cambiada.', link: '/agenda', creado: { tipo: 'cita', id: r.id }, deshacer: { como: 'cita', id: r.id, antes, rev: r.rev ?? 0 }, ...(!avisos.paso && { calendario: { citaId: r.id } }) }
        },
      }
    }
    case 'corregir_venta': {
      const f = halla('la venta', 'venta_id', a.venta_id, a.venta, await filasDeDinero(business, 'sale', names, money))
      if (esTarjeta(f)) return f
      const t = (await db.txn.get(f.id))!, title = 'Corregir venta', aLaVenta = (por: string) => enPantalla(title, [f.label, por], `/venta/${t.id}`, 'Ver la venta')
      if (t.orderId) return aLaVenta(`${ORDER_LOCKED}.`)
      if (invoiceLocked(t)) return aLaVenta(`${INVOICE_LOCKED}.`)
      const items = await getItems(t.id), antes = ventaCompleta(t, items), quien = await otraPersona(business, 'customer', 'cliente_id', a.cliente_id, a.cliente, t.contactId, names)
      if ('huella' in quien) return quien
      const total = a.monto >= 0 ? cents(a.monto) : t.amountCents
      if (!total) throw new Error('La venta no puede quedar en $0. Si no fue, pídeme que la borre.')
      const credit = a.pago ? a.pago === 'fiado' : t.status === 'credit', method = a.metodo ? METHOD[a.metodo] : t.paymentMethod
      const date = otroDia(a.fecha, t.date, today, business), dueDate = vencimiento(a.vence, t.dueDate, credit), concept = a.concepto.trim() ? nuevo(a.concepto, '') : antes.concept
      const q = await quoteOfSale(t), delicado = total !== t.amountCents || !!quien.linea || a.pago !== '' && credit !== (t.status === 'credit')
      const avance = delicado ? obraAvanzada(t.job ?? q?.job) : ''
      if (avance) return aLaVenta(`${avance}: el dinero de esa venta se corrige viéndola.`)
      if (q && (total !== t.amountCents || quien.linea)) return enPantalla(title, [f.label, `Esta venta salió de la cotización ${docNumber(q)}: el monto y el cliente se cambian ahí, para que las dos queden iguales.`], `/cotizaciones/${q.id}`, 'Ver la cotización')
      const next: SaleInput = { ...antes, concept, paymentMethod: method, contactId: quien.id, credit, dueDate, ...(date && { date }) }
      let descuento = ''
      if (total !== t.amountCents) {
        if (!items.length) next.amountCents = total
        else {
          // Con varios productos no se adivina a cuál le cambia el precio.
          const [x] = items, unit = total / x.quantity
          if (items.length > 1 || !Number.isInteger(unit)) return enPantalla(title, [f.label, items.length > 1 ? 'Esta venta tiene varios productos: cambia ahí el precio del que está mal.' : `Son ${x.quantity} piezas y ese total no sale parejo: cambia ahí el precio de cada una.`], `/venta/${t.id}/editar`, 'Editar la venta')
          next.items = [{ ...antes.items![0], unitPriceCents: unit, discountCents: 0 }]
          if (x.quantity !== 1) descuento = `Cada pieza queda en ${money(unit)}`
          if (x.discountCents) descuento = [descuento, `Se quita su descuento de ${money(x.discountCents)}`].filter(Boolean).join('. ')
        }
      }
      if (credit && !quien.id && !quien.alta) throw new Error('Para dejarla fiada dime de qué cliente es.')
      await guardPaid(t, { amountCents: total, status: credit ? 'credit' : 'paid', contactId: quien.alta ? NUEVO : quien.id })
      const cambios = [
        cambia('Total', money(t.amountCents), money(total)), descuento, concept !== antes.concept && cambia('Concepto', comillas(t.concept), comillas(concept)), date && `Fecha: de ${formatDayLong(dia(t, business))} a ${formatDayLong(a.fecha.trim())}`,
        credit !== (t.status === 'credit') && (credit ? 'De pagada a fiada: queda como dinero por cobrar' : 'De fiada a pagada: ya no queda como deuda'),
        cambia('Forma de pago', METODO_DE[t.paymentMethod], METODO_DE[method]), quien.linea, cambia('Fecha límite', t.dueDate && formatDay(t.dueDate), dueDate && formatDay(dueDate), 'sin fecha'),
      ].filter(Boolean) as string[]
      if (!cambios.length) throw new Error(NADA)
      return {
        title, lines: [f.label, ...cambios], huella: t.id, visto: `${marca(t)}|${await abonosDe(t.id)}`, ...tope(Math.max(total, t.amountCents)), ...((quien.linea || credit !== (t.status === 'credit') || quitaPrivado(t.concept, concept ?? t.concept)) && { soloDedo: true }),
        run: async () => {
          await junto(async () => updateSale(t.id, { ...next, contactId: await quienQueda(business, 'customer', quien) }))
          return { message: 'Venta corregida.', link: `/venta/${t.id}`, creado: { tipo: 'venta', id: t.id }, // Con su cotización, para que al deshacer se vuelva a igualar sola con ella, si así estaba.
            deshacer: { como: 'venta', id: t.id, antes: { ...antes, ...(t.fromQuote && { fromQuote: t.fromQuote, saleApart: t.saleApart }) } } }
        },
      }
    }
    case 'corregir_gasto': {
      const f = halla('el gasto', 'gasto_id', a.gasto_id, a.gasto, await filasDeDinero(business, 'expense', names, money))
      if (esTarjeta(f)) return f
      const t = (await db.txn.get(f.id))!, title = 'Corregir gasto', cerrado = gastoCerrado(t, title, f.label)
      if (cerrado) return cerrado
      const quien = await otraPersona(business, 'supplier', 'proveedor_id', a.proveedor_id, a.proveedor, t.contactId, names)
      if ('huella' in quien) return quien
      const obra = a.obra.trim() && a.obra.trim() !== '-' ? await obraDe(business, a.obra) : undefined
      if (obra?.varias) return pregunta(a.obra, 'obra', obra.varias)
      const total = a.monto >= 0 ? cents(a.monto) : t.amountCents
      if (!total) throw new Error('El gasto no puede quedar en $0. Si no fue, pídeme que lo borre.')
      const cats = await listCategories(business.id, 'expense'), era = cats.find((c) => c.id === t.categoryId)?.name, dicha = a.categoria.trim()
      const cat = dicha === '-' ? undefined : dicha ? cats.find((c) => mismoNombre(c.name, dicha)) : cats.find((c) => c.id === t.categoryId), nuevaCat = !!dicha && dicha !== '-' && !cat
      const credit = a.pago ? a.pago === 'credito' : t.status === 'credit', method = a.metodo ? METHOD[a.metodo] : t.paymentMethod
      if (credit && !quien.id && !quien.alta) throw new Error('Para dejarlo a crédito dime de qué proveedor es.')
      await guardPaid(t, { amountCents: total, status: credit ? 'credit' : 'paid', contactId: quien.alta ? NUEVO : quien.id })
      const date = otroDia(a.fecha, t.date, today, business), dueDate = vencimiento(a.vence, t.dueDate, credit), concept = nuevo(a.concepto, t.concept), jobId = a.obra.trim() === '-' ? undefined : obra?.job?.id ?? t.jobId
      const deObra = async (id?: string) => { const q = id ? await db.quote.get(id) : undefined, v = id && !q ? await db.txn.get(id) : undefined; return q ? [names.get(q.contactId), q.title || docNumber(q)].filter(Boolean).join(' · ') : v ? v.concept : undefined }
      const cambios = [
        cambia('Monto', money(t.amountCents), money(total)), cambia('Concepto', comillas(t.concept), comillas(concept)), date && `Fecha: de ${formatDayLong(dia(t, business))} a ${formatDayLong(a.fecha.trim())}`,
        cambia('Categoría', era, nuevaCat ? `${dicha} (nueva)` : cat?.name, 'ninguna'), credit !== (t.status === 'credit') && (credit ? 'De pagado a crédito: queda como dinero por pagar' : 'De crédito a pagado: ya no queda como deuda'),
        cambia('Forma de pago', METODO_DE[t.paymentMethod], METODO_DE[method]), quien.linea, jobId !== t.jobId && `Obra: de ${(await deObra(t.jobId)) ?? 'ninguna'} a ${obra?.job ? obra.label(obra.job) : 'ninguna'}`,
        cambia('Fecha límite', t.dueDate && formatDay(t.dueDate), dueDate && formatDay(dueDate), 'sin fecha'),
      ].filter(Boolean) as string[]
      if (!cambios.length) throw new Error(NADA)
      return {
        title, lines: [`${f.label}${era ? ` · ${era}` : ''}`, ...cambios], huella: t.id, visto: `${marca(t)}|${await abonosDe(t.id)}`, ...tope(Math.max(total, t.amountCents)), ...((quien.linea || credit !== (t.status === 'credit') || quitaPrivado(t.concept, concept)) && { soloDedo: true }),
        run: async () => {
          await junto(async () => {
            const contactId = await quienQueda(business, 'supplier', quien), categoryId = nuevaCat ? (await ensureCategory(business.id, 'expense', dicha)).id : dicha ? cat?.id : t.categoryId
            await updateExpense(t.id, { amountCents: total, concept, categoryId, paymentMethod: method, date: date ?? t.date, contactId, credit, dueDate, jobId })
          })
          return { message: 'Gasto corregido.', link: `/gasto/${t.id}`, creado: { tipo: 'gasto', id: t.id }, deshacer: { como: 'gasto', id: t.id, antes: gastoCompleto(t) } }
        },
      }
    }
    case 'corregir_abono': {
      const b = await hallaAbono(business, names, 'abono_id', a.abono_id, a.abono, actor, money)
      if ('huella' in b) return b
      const title = 'Corregir abono', cerrado = await abonoCerrado(b, title)
      if (cerrado) return cerrado
      const total = a.monto >= 0 ? cents(a.monto) : b.cents, method = a.metodo ? METHOD[a.metodo] : b.method, date = otroDia(a.fecha, b.date, today, business)
      if (!total) throw new Error('El abono no puede quedar en $0. Si no fue, pídeme que lo borre.')
      const debe = await contactBalance(b.contactId), tope = debe + b.cents
      if (total > tope) throw new Error(`Con ese abono ${b.nombre} pagaría de más: lo más que cabe son ${money(tope)}.`)
      const van = await splitPayment(b.id, total), reparto = total !== b.cents ? await repartoDe(van, money) : []
      const cambios = [cambia('Monto', money(b.cents), money(total)), ...reparto, total !== b.cents && `El saldo queda en ${money(tope - total)}`, date && `Fecha: de ${formatDayLong(dia(b, business))} a ${formatDayLong(a.fecha.trim())}`, cambia('Forma de pago', METODO_DE[b.method], METODO_DE[method])].filter(Boolean) as string[]
      if (!cambios.length) throw new Error(NADA)
      return {
        title, lines: [b.label, ...cambios], huella: b.id, visto: `${b.sello}|${debe}|${JSON.stringify(van.after)}`, monto: b.cents, ...((total !== b.cents || b.cents > MONTO_GRANDE) && { soloDedo: true }),
        run: async () => {
          const batchId = await replacePayment(b.id, { amountCents: total, method, ...(date && { date }) })
          return { message: 'Abono corregido.', link: `/deudas/${b.contactId}`, creado: { tipo: 'abono', id: batchId }, deshacer: { como: 'abono_antes', batchId, era: b.id, antes: { amountCents: b.cents, date: b.date, method: b.method, reparto: van.before } } }
        },
      }
    }
    case 'cambiar_cotizacion': {
      const q = await hallaCotizacion(business, names, 'cotizacion_id', a.cotizacion_id, a.cotizacion, money)
      if ('huella' in q) return q
      const title = `Cambiar cotización ${docNumber(q)}`, label = resumenDeCotizacion(q, names, money), cerrada = await quoteLock(q), avance = obraAvanzada(q.job)
      if (cerrada || avance) return enPantalla(title, [label, cerrada ? `${cerrada}.` : `${avance}: sus datos se cambian viéndola.`], `/cotizaciones/${q.id}`, 'Ver la cotización')
      const quien = await otraPersona(business, 'customer', 'cliente_id', a.cliente_id, a.cliente === '-' ? '' : a.cliente, q.contactId, names)
      if ('huella' in quien) return quien
      const antes = await cotizacionCompleta(q), advanceCents = a.anticipo >= 0 ? cents(a.anticipo) : q.advanceCents, validUntil = a.vence.trim() || q.validUntil
      if (!isValidDayKey(validUntil)) throw new Error('No entendí hasta qué día vale la cotización.')
      if ((advanceCents ?? 0) > q.totalCents) throw new Error(`El anticipo no puede superar el total (${money(q.totalCents)}).`)
      const notas = otroTexto(a.notas, a.notas_agregar, q.notes, 'notas_agregar')
      const next = { ...antes, title: nuevo(a.titulo, q.title), notes: notas.texto, advanceCents, validUntil }
      const cambios = [
        cambia('Título', comillas(q.title), comillas(next.title)), quien.linea, validUntil !== q.validUntil && `Vale hasta: de ${formatDay(q.validUntil)} a ${formatDay(validUntil)}`,
        cambia('Anticipo', money(q.advanceCents ?? 0), money(advanceCents ?? 0)), cambia('Notas', comillas(q.notes), comillas(next.notes)),
      ].filter(Boolean) as string[]
      if (!cambios.length) throw new Error(NADA)
      return {
        title, lines: [label, ...cambios, validUntil !== q.validUntil && validUntil < today ? 'Ojo: ese día ya pasó, quedaría vencida.' : '', q.status === 'converted' ? 'Su venta por cobrar cambia igual.' : ''].filter(Boolean),
        huella: q.id, visto: marca(q), ...tope(q.totalCents), ...((quien.linea || q.status !== 'pending' || notas.quita || quitaPrivado(q.title, next.title)) && { soloDedo: true }),
        run: async () => {
          await junto(async () => updateQuote(q.id, { ...next, contactId: (await quienQueda(business, 'customer', quien))! }))
          return { message: 'Cotización cambiada.', link: `/cotizaciones/${q.id}`, creado: { tipo: 'cotizacion', id: q.id }, deshacer: { como: 'cotizacion', id: q.id, antes } }
        },
      }
    }
    case 'borrar': return armarBorrar(business, a, actor, today, names, money)
    case 'recuperar': {
      const todo = await listTrash(business.id)
      const f = halla(PAPELERA, 'id', a.id, a.cual, todo.map((x) => ({ id: x.id, name: `${x.title} ${x.detail}`, label: [x.title, x.detail, `se borró el ${formatDay(dayKey(x.deletedAt, business.timezone))}`].filter(Boolean).join(' · ') })))
      if (esTarjeta(f)) return f
      const x = todo.find((y) => y.id === f.id)!
      const ojo: Partial<Record<TrashKind, string>> = {
        quote: 'Vuelve con otro número, y los enlaces que ya habías mandado dejan de servir.', product: 'Vuelve con existencia en 0: hay que anotar cuántos tienes.',
        txn: x.title.startsWith('Venta') ? 'Vuelve a contar como venta, con su misma fecha. Si traía productos, se descuentan otra vez del inventario.' : 'Vuelve a contar como gasto, con su misma fecha.', contact: 'Vuelve con sus ventas, cotizaciones, abonos y citas.',
      }
      const link: Record<TrashKind, string> = { quote: '/cotizaciones', contact: x.detail === 'Proveedor' ? '/proveedores' : '/clientes', product: '/inventario', appointment: '/agenda', doc: x.detail === 'Nota' ? '/notas' : x.detail === 'Por comprar' ? '/material-necesario' : '/papelera', txn: '/balance' }
      return {
        title: `Recuperar de la Papelera: ${(x.kind === 'doc' ? x.detail : x.kind === 'txn' ? (x.title.startsWith('Venta') ? 'venta' : 'gasto') : trashKindName(x.kind)).toLowerCase()}`, lines: [f.label, ojo[x.kind] ?? ''].filter(Boolean), huella: `${x.kind}|${x.id}`, visto: x.deletedAt, soloDedo: true, boton: 'Sí, recuperar',
        run: async () => ({ message: await restoreTrash(business.id, x.kind, x.id), link: link[x.kind] }),
      }
    }
  }
}
/** De qué deudas sale o a cuáles se va la diferencia; con una sola no hay nada que decir. */
async function repartoDe({ before, after }: { before: PaymentPart[]; after: PaymentPart[] }, money: (c: number) => string): Promise<string[]> {
  const ids = [...new Set([...before, ...after].map((p) => p.transactionId))], de = (l: PaymentPart[], id: string) => l.find((p) => p.transactionId === id)?.amountCents ?? 0
  if (ids.length < 2) return []
  const txns = await db.txn.bulkGet(ids)
  return ids.flatMap((id, i) => (de(before, id) === de(after, id) ? [] : [`Se abona a «${txns[i]?.concept || 'sin concepto'}»: de ${money(de(before, id))} a ${money(de(after, id))}`]))
}
const tope = (c: number) => ({ monto: c, ...(c > MONTO_GRANDE && { soloDedo: true }) })

/** Un gasto que nació en otro lado (compra o nómina) se corrige y se borra ahí. */
function gastoCerrado(t: Transaction, title: string, label: string): Armada | undefined {
  if (t.purchaseId) return enPantalla(title, [label, `${PURCHASE_LOCKED}.`], `/compras/${t.purchaseId}`, 'Ver la compra')
  const home = payrollHome(t)
  return home && enPantalla(title, [label, `Este gasto es un pago de nómina: deshazlo desde ${home.label}.`], home.href, `Ir a ${home.label}`)
}

const resumenDeCita = (c: Appointment, names: Map<string, string>) => [kindLabel(c.kind), names.get(c.contactId ?? ''), c.title, `${formatDayLong(c.date)}, ${formatTime(c.time).toLowerCase()}`].filter(Boolean).join(' · ')
async function hallaCita(business: Business, names: Map<string, string>, campo: string, id: string, dicho: string, today: string): Promise<(Appointment & { resumen: string }) | Armada> {
  // «La cita de Lupita» es la que viene, no una de hace un mes. Primero las que vienen, la más cercana arriba; luego las que ya pasaron.
  const viene = (c: Appointment) => !c.done && c.date >= today, orden = (x: Appointment, y: Appointment) => x.date.localeCompare(y.date) || (x.time ?? '').localeCompare(y.time ?? '')
  const vivas = (await db.appointment.where('businessId').equals(business.id).filter((x) => !x.deletedAt).toArray()).sort(orden), todas = [...vivas.filter(viene), ...vivas.filter((c) => !viene(c)).reverse()], vienen = new Set(vivas.filter(viene).map((c) => c.id))
  const f = halla('la cita', campo, id, dicho, todas.map((c) => ({
    id: c.id, name: [names.get(c.contactId ?? ''), c.title, kindLabel(c.kind)].filter(Boolean).join(' '), persona: c.contactId, resto: [c.title, kindLabel(c.kind)].filter(Boolean).join(' '), label: resumenDeCita(c, names),
    mas: [c.address, comillas(c.note.slice(0, 60)), anotado(c, business)].filter(Boolean).join(' · '),
  })), (x) => vienen.has(x.id))
  return esTarjeta(f) ? f : { ...todas.find((c) => c.id === f.id)!, resumen: f.label }
}

const resumenDeCotizacion = (q: Quote, names: Map<string, string>, money: (c: number) => string) => [names.get(q.contactId), q.title || 'Cotización', docNumber(q), money(q.totalCents)].filter(Boolean).join(' · ')
async function hallaCotizacion(business: Business, names: Map<string, string>, campo: string, id: string, dicho: string, money: (c: number) => string): Promise<Quote | Armada> {
  const todas = await listQuotes(business.id), folio = /^(?:cotizaci[oó]n\s*)?#?\s*(\d+)$/i.exec(dicho.trim())
  const conFolio = folio && !id.trim() ? todas.filter((q) => !q.numberPending && q.number === Number(folio[1])) : []
  // «900» a secas puede ser el número de una y el total de otra.
  if (conFolio.length === 1 && (/\D/.test(dicho.trim()) || !todas.some((q) => q.id !== conFolio[0].id && q.totalCents === Number(folio![1]) * 100))) return conFolio[0]
  const f = halla('la cotización', campo, id, dicho, todas.map((q) => ({ id: q.id, name: [names.get(q.contactId), q.title, conFolio.length === 1 && conFolio[0].id === q.id && folio![1]].filter(Boolean).join(' '), label: resumenDeCotizacion(q, names, money), cents: q.totalCents })))
  return esTarjeta(f) ? f : todas.find((q) => q.id === f.id)!
}

type Abono = { id: string; contactId: string; nombre: string; cents: number; date: string; method: PaymentMethod; label: string; sello: string; ventas: string[] }
async function hallaAbono(business: Business, names: Map<string, string>, campo: string, id: string, dicho: string, actor: Actor | null, money: (c: number) => string): Promise<Abono | Armada> {
  const rows = await listPayments(business.id)
  // Lo que se le paga a un proveedor solo lo ve quien puede ver gastos.
  const van = groupPayments(rows).filter((b) => b.direction === 'in' || (!!actor && can(actor, 'expenses')))
  const label = (b: (typeof van)[number]) => `${b.direction === 'in' ? 'Abono de' : 'Pago a'} ${names.get(b.contactId) ?? 'alguien'} · ${money(b.amountCents)} (${METODO_DE[b.method]}) · ${formatDay(dia(b, business))}`
  const txns = new Map((await db.txn.bulkGet([...new Set(rows.map((p) => p.transactionId))])).flatMap((t) => (t ? [[t.id, t] as const] : [])))
  const de = (id: string) => [...new Set(rows.filter((p) => p.batchId === id).map((p) => txns.get(p.transactionId)?.concept).filter(Boolean))].join(', ')
  const f = halla('el abono', campo, id, dicho, van.map((b) => ({ id: b.batchId, name: names.get(b.contactId) ?? '', label: label(b), cents: b.amountCents, mas: [de(b.batchId) && `de ${de(b.batchId)}`, anotado(b, business)].filter(Boolean).join(' · ') })))
  if (esTarjeta(f)) return f
  const b = van.find((x) => x.batchId === f.id)!, suyas = rows.filter((p) => p.batchId === b.batchId)
  return { id: b.batchId, contactId: b.contactId, nombre: names.get(b.contactId) ?? '', cents: b.amountCents, date: b.date, method: b.method, label: f.label, sello: suyas.map((p) => `${p.id}|${p.updatedAt}|${p.amountCents}`).sort().join(), ventas: [...new Set(suyas.map((p) => p.transactionId))] }
}
/** El abono de una obra liquidada, o de una venta borrada o ya pagada aparte, se aclara en la cuenta de esa persona. */
async function abonoCerrado(b: Abono, title: string): Promise<Armada | undefined> {
  for (const id of b.ventas) {
    const t = await db.txn.get(id), job = t && (t.job ?? (await quoteOfSale(t))?.job)
    const por = !t || t.deletedAt ? 'Lo que pagaba este abono ya se borró' : t.status !== 'credit' ? 'Lo que pagaba este abono ya estaba pagado' : job && (job.paid || job.stage === 'liquidado') ? 'Su obra ya está liquidada' : ''
    if (por) return enPantalla(title, [b.label, `${por}: revísalo en su cuenta.`], `/deudas/${b.contactId}`, 'Ver su cuenta')
  }
  return undefined
}

async function armarBorrar(business: Business, a: Extract<RegistroAction, { type: 'borrar' }>, actor: Actor | null, today: string, names: Map<string, string>, money: (c: number) => string): Promise<Armada> {
  const roja = (title: string, lines: string[], huella: string, visto: string, run: Armada['run'], arrastra: (string | false | undefined)[] = [], recuperable = true): Armada => ({ title, lines, huella, visto, soloDedo: true, peligro: { recuperable, arrastra: arrastra.filter((x): x is string => !!x) }, run })
  switch (a.que) {
    case 'cita': {
      const c = await hallaCita(business, names, 'id', a.id, a.cual, today)
      if ('huella' in c) return c
      return roja('Borrar cita', [c.resumen], c.id, marca(c), async () => { await removeAppointment(c.id); return { message: 'Cita borrada.', link: '/agenda', deshacer: { como: 'papelera', tipo: 'appointment', id: c.id } } },
        [calendarState(c) !== 'no' && 'También está en tu calendario: en la Agenda te decimos cómo quitarla de ahí.'])
    }
    case 'venta': {
      const f = halla('la venta', 'id', a.id, a.cual, await filasDeDinero(business, 'sale', names, money))
      if (esTarjeta(f)) return f
      const t = (await db.txn.get(f.id))!, title = 'Borrar venta', no = (por: string) => enPantalla(title, [f.label, por], `/venta/${t.id}`, 'Ver la venta')
      if (t.orderId) return no(`${ORDER_LOCKED}.`)
      if (invoiceLocked(t)) return no(`${INVOICE_LOCKED}.`)
      const abonos = await abonosDe(t.id), q = await quoteOfSale(t), avance = obraAvanzada(t.job ?? q?.job)
      if (abonos) return no('Ya tiene abonos: primero hay que anularlos en la cuenta del cliente.')
      if (avance) return no(`${avance}: bórrala viéndola.`)
      return roja(title, [f.label], t.id, marca(t), async () => { await voidTransaction(t.id); return { message: 'Venta borrada.', deshacer: { como: 'papelera', tipo: 'txn', id: t.id } } },
        [(await getItems(t.id)).some((i) => i.productId) && 'Los productos vuelven al inventario.', t.job && !q?.job && 'También se borra su obra, con sus fotos y su avance.', q && `La cotización ${docNumber(q)} vuelve a quedar aceptada y sin cobrar.`])
    }
    case 'gasto': {
      const f = halla('el gasto', 'id', a.id, a.cual, await filasDeDinero(business, 'expense', names, money))
      if (esTarjeta(f)) return f
      const t = (await db.txn.get(f.id))!, title = 'Borrar gasto', cerrado = gastoCerrado(t, title, f.label)
      if (cerrado) return cerrado
      if (await abonosDe(t.id)) return enPantalla(title, [f.label, 'Ya tiene pagos: primero hay que anularlos en la cuenta del proveedor.'], `/gasto/${t.id}`, 'Ver el gasto')
      return roja(title, [f.label], t.id, marca(t), async () => { await voidTransaction(t.id); return { message: 'Gasto borrado.', deshacer: { como: 'papelera', tipo: 'txn', id: t.id } } })
    }
    case 'abono': {
      const b = await hallaAbono(business, names, 'id', a.id, a.cual, actor, money)
      if ('huella' in b) return b
      const cerrado = await abonoCerrado(b, 'Borrar abono')
      if (cerrado) return cerrado
      const debe = await contactBalance(b.contactId)
      return roja('Borrar abono', [b.label], b.id, `${b.sello}|${debe}`, async () => { await voidPayment(b.id); return { message: 'Abono borrado.', link: `/deudas/${b.contactId}` } }, [`El saldo de ${b.nombre} sube de ${money(debe)} a ${money(debe + b.cents)}.`], false)
    }
    case 'cotizacion': {
      const q = await hallaCotizacion(business, names, 'id', a.id, a.cual, money)
      if ('huella' in q) return q
      const title = 'Borrar cotización', label = resumenDeCotizacion(q, names, money), avance = obraAvanzada(q.job)
      if (q.status === 'converted' || avance) return enPantalla(title, [label, avance ? `${avance}: revísala antes de borrarla.` : 'Ya se convirtió en venta: no se puede borrar.'], `/cotizaciones/${q.id}`, 'Ver la cotización')
      return roja(title, [label], q.id, marca(q), async () => { await deleteQuote(q.id); return { message: 'Cotización borrada.', link: '/cotizaciones', deshacer: { como: 'papelera', tipo: 'quote', id: q.id } } }, [q.job && 'También se va su obra.', 'Si la recuperas, vuelve con otro número y sus enlaces dejan de servir.'])
    }
    case 'cliente': case 'proveedor': {
      const h = busca(a.id, a.cual, await contactos(business, a.que === 'cliente' ? 'customer' : 'supplier'))
      if (h.ok === 'varios') return pregunta(a.cual || `el ${a.que}`, 'id', h.items.map((c) => ({ id: c.id, label: [c.name, c.phone || c.address || 'sin teléfono'].join(' · ') })))
      if (h.ok === 'ninguno') throw new Error(a.cual.trim() ? `No encontré a «${a.cual.trim()}» entre tus ${a.que === 'cliente' ? 'clientes' : 'proveedores'}.` : `Dime a qué ${a.que}.`)
      const c = h.item, title = `Borrar ${a.que}`, link = `/${a.que === 'cliente' ? 'clientes' : 'proveedores'}`, por = await deleteBlock(c.id), label = [conDicho(c.name, a.cual), c.phone].filter(Boolean).join(' · ')
      if (por) return enPantalla(title, [label, `${por}.`], `${link}/${c.id}`, 'Ver su ficha')
      return roja(title, [label], c.id, marca(c), async () => { await deleteContact(c.id); return { message: `${a.que === 'cliente' ? 'Cliente' : 'Proveedor'} borrado.`, link, deshacer: { como: 'papelera', tipo: 'contact', id: c.id } } }, [a.que === 'cliente' ? 'Sus ventas y cotizaciones se conservan.' : 'Sus compras y gastos se conservan.'])
    }
    case 'producto': {
      const h = busca(a.id, a.cual, await listProducts(business.id))
      if (h.ok === 'varios') return pregunta(a.cual || 'el producto', 'id', h.items.map((p) => ({ id: p.id, label: `${p.name} · ${money(p.priceCents)}` })))
      if (h.ok === 'ninguno') throw new Error(a.cual.trim() ? `No encontré el producto «${a.cual.trim()}».` : 'Dime qué producto.')
      const p = h.item
      return roja('Borrar producto', [`${conDicho(p.name, a.cual)} · ${money(p.priceCents)}`], p.id, marca(p), async () => { await deleteProduct(p.id); return { message: 'Producto borrado.', link: '/inventario' } }, [!p.madeToOrder && p.stock > 0 && `Hay ${p.stock} en existencia: si lo recuperas, vuelve en 0.`, 'Su historial se conserva.'])
    }
    case 'nota': {
      const f = halla('la nota', 'id', a.id, a.cual, (await listNotes(business.id)).map((n) => ({ id: n.id, name: nombreDeNota(n), label: [nombreDeNota(n), noteDetail(n), formatDay(dayKey(n.updatedAt, business.timezone))].filter(Boolean).join(' · ') })))
      if (esTarjeta(f)) return f
      const n = await getNote(business.id, f.id)
      if (!n || n === 'borrada') throw new Error('Esa nota ya no está.')
      return roja('Borrar nota', [f.label], n.id, noteSign(n), async () => { await removeNote(business.id, n.id); return { message: 'Nota borrada.', link: '/notas', deshacer: { como: 'papelera', tipo: 'doc', id: n.id } } })
    }
  }
}
