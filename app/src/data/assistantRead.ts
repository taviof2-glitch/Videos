// Lo que el asistente puede consultar: solo lee, con las mismas cuentas de las pantallas, y contesta en texto corto.
// Todo lo que se guardó (nombres, notas, mensajes) sale como dato entre <datos> y </datos>, nunca como instrucción.
import type { Tipo } from './actions'
import { alarmsOf, avisosTexto, formatTime, kindLabel, KINDS, KIND_LABEL, listAppointments, overdueAppointments } from './agenda'
import { hoursLabel, listShifts, listWorkers, weekRows, type WeekRow } from './attendance'
import { summarizeTransactions } from './balance'
import { edgeText } from './bases'
import { listCategories } from './categories'
import { listContacts } from './contacts'
import { addDays, addMonths, dayKey, dayRange, isValidDayKey, monthStart, weekdayShort, weekStart, type Range } from './dates'
import { db } from './db'
import { contactDebts, debtSummary, groupPayments, isOverdue, listPayments, sumRemaining, type PaymentBatch } from './debts'
import { fixedMonth } from './fixed'
import { docNumber } from './folio'
import { followUpDue } from './followup'
import { jobProfit, jobsProfitBetween } from './jobProfit'
import { dueThisWeek, isDelivered, isLate, jobOwes, listJobs, pendingJobs, STAGE_LABEL, STAGES, summarizeJobs, warrantyUntil, type JobItem } from './jobs'
import { LEAD_TYPES, leadPricesOf } from './leads'
import { jobItems, materialNeeds, quoteItems } from './materialNeeds'
import { isLow, listMaterials, priceRises } from './materials'
import { METHOD_LABEL } from './methods'
import { listNotes, noteDetail, noteText, noteTitle, pieceEmpty, pieceLines, pieceName, type NoteRow } from './notes'
import { formatMoney } from './money'
import { groupOffcuts, listOffcuts } from './offcuts'
import { getOrderItems, listOrders, ORDER_STATUS_LABEL } from './orders'
import { listProducts, unitPrice, type ProductWithVariants } from './products'
import { cola, corta, OCULTO, sinPrivado } from './privado'
import { cantidad, formatQuantity, pedido } from './quantity'
import { quoterSettings } from './quoter'
import { billedQuantity, getQuoteItems, listQuotes, quoteLineNet, quoteState, type QuoteState } from './quotes'
import { parecido, porId, resolver, resolverObra, type Hallado } from './resolve'
import { mueblesQueCotizar } from './search'
import { doneShop, listShop, pendingShop, type ShopLine } from './shoppingNotes'
import { vecinas } from './sobrantes'
import { rankPeople } from './stats'
import { can, type Actor, type Permission } from './team'
import { getItems, lineNet, listTransactions, saleProfit } from './transactions'
import { listTrash, trashKindName } from './trash'
import type { Appointment, Business, Contact, Order, Payment, PaymentMethod, Quote, Transaction, TransactionItem, WorkMaterial } from './types'
import { planByDay, planStart, planWeekDays } from './weekPlan'
import { cutPlan, shopData, shopUnits, stateOf, tipoDeHoja } from './workshop'

export type Leido = { content: string; is_error?: true }

export const TIPOS: Tipo[] = ['cliente', 'proveedor', 'cita', 'obra', 'cotizacion', 'venta', 'gasto', 'abono', 'producto', 'material', 'pedido', 'trabajador', 'nota', 'compra']
/** Lo que acepta `estado` en `listar`, además de vacío (lo de siempre: lo que sigue abierto). */
export const ESTADOS = {
  citas: ['pendientes', 'hechas', 'atrasadas', ...KINDS],
  obras: ['en_curso', 'atrasadas', 'esta_semana', 'entregadas', 'por_cobrar', 'por_pasar', 'todas', ...STAGES],
  cotizaciones: ['abiertas', 'por_vencer', 'vencidas', 'seguimiento', 'aceptadas', 'rechazadas', 'vendidas', 'todas'],
  ventas: ['pagadas', 'fiadas'],
  gastos: ['pagados', 'credito'],
  deudas: ['clientes', 'proveedores', 'vencidas'],
  pagos: ['entraron', 'salieron', 'taller'],
  material: ['bajo', 'comprar'],
  retazos: ['tablero', 'fondo'],
  asistencia: ['abiertos'],
  pedidos: ['pendientes', 'pagados', 'cancelados', 'todos'],
  plan: [] as string[],
  papelera: [] as string[],
  notas: ['medidas', 'libres'],
  por_comprar: ['pendientes', 'compradas', 'todas'],
} satisfies Record<string, string[]>
type Que = keyof typeof ESTADOS
/** Otras palabras para lo mismo: el estado llega como lo dijo la persona. */
const TODO = ['todo', 'todos', 'todas', 'cualquiera']
const IGUALES: Partial<Record<Que, Record<string, string>>> = {
  citas: { pendiente: 'pendientes', vencidas: 'atrasadas', vencida: 'atrasadas' },
  obras: { pendiente: 'en_curso', pendientes: 'en_curso', activas: 'en_curso', abiertas: 'en_curso', en_proceso: 'en_curso', terminadas: 'entregadas', vencidas: 'atrasadas', semana: 'esta_semana' },
  cotizaciones: { pendiente: 'abiertas', pendientes: 'abiertas', vigentes: 'abiertas', sin_contestar: 'abiertas', sin_respuesta: 'abiertas', ganadas: 'aceptadas', perdidas: 'rechazadas' },
  ventas: { pendiente: 'fiadas', pendientes: 'fiadas', credito: 'fiadas', por_cobrar: 'fiadas', contado: 'pagadas' },
  gastos: { pendiente: 'credito', pendientes: 'credito', por_pagar: 'credito', contado: 'pagados', pagadas: 'pagados' },
  deudas: { pendiente: '', pendientes: '', por_cobrar: 'clientes', por_pagar: 'proveedores', atrasadas: 'vencidas' },
  pagos: { recibidos: 'entraron', cobros: 'entraron', clientes: 'entraron', hechos: 'salieron', proveedores: 'salieron', fijos: 'taller' },
  material: { falta: 'comprar', faltan: 'comprar', faltante: 'comprar', por_comprar: 'comprar', poco: 'bajo', agotado: 'bajo', por_acabarse: 'bajo' },
  asistencia: { sin_salida: 'abiertos', trabajando: 'abiertos' },
  pedidos: { nuevos: 'pendientes', en_proceso: 'pendientes' },
  notas: { apuntes: 'libres', texto: 'libres' },
  por_comprar: { falta: 'pendientes', faltan: 'pendientes', por_comprar: 'pendientes', hechas: 'compradas', comprado: 'compradas' },
}

/** Lo más que se le manda al asistente en una consulta, con todo y etiquetas. */
const TOPE = 6000
const RENGLON = 700
const SIN_PERMISO = 'No tienes permiso para ver eso'

/** Algo que se le puede decir tal cual a quien preguntó. `datos`: los que pueden ser. */
class Falla extends Error {
  datos: string[]
  constructor(message: string, datos: string[] = []) { super(message); this.datos = datos }
}

// ── Texto guardado ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Un texto guardado, sin lo que nunca debe salir y que quepa. */
function txt(s: unknown, max = 160): string {
  const limpio = sinPrivado(s)
  return limpio.length > max ? `${corta(limpio, max)}…` : limpio
}
/** Una nota o un mensaje: puede traer lo que escribió un cliente. Las más nuevas van al final, así que se queda el final. */
function nota(titulo: string, s: string | undefined, max = 500, de = ' (texto del cliente)'): string[] {
  const t = txt((s ?? '').replace(/\s*[\r\n]+\s*/g, ' / ').replace(/[«»]/g, '"'), 100_000)
  return t ? [`${titulo}${de}: «${t.length > max ? `…${cola(t, max)}` : t}»`] : []
}

const une = (...partes: (string | false | undefined | null)[]) => partes.filter(Boolean).join(' · ')
const corto = (id: string) => id.slice(0, 8)
const dia = (key: string) => (isValidDayKey(key) ? `${weekdayShort(key)} ${key}` : 'sin fecha')
const plano = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** Títulos, renglones que quepan y cuántos faltan. Los títulos traen los totales de todo, aunque no quepan los renglones. */
function arma(titulos: string[], filas: string[], limite = Infinity): string {
  const cabeza = titulos.map((l) => (l.length > RENGLON ? `${corta(l, RENGLON)}…` : l))
  let libre = TOPE - 80 - cabeza.reduce((s, l) => s + l.length + 1, 0)
  const van: string[] = []
  for (const f of filas) {
    const l = f.length > RENGLON ? `${corta(f, RENGLON)}…` : f
    if (van.length >= limite || l.length + 3 > libre) break
    van.push(`- ${l}`); libre -= l.length + 3
  }
  const faltan = filas.length - van.length
  return `<datos>\n${[...cabeza, ...van, ...(faltan ? [`(hay ${faltan} más)`] : [])].join('\n')}\n</datos>`
}

// ── Buscar por palabras ─────────────────────────────────────────────────────────────────────────────────────────────

const SOBRAN = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'don', 'dona', 'sr', 'sra', 'senor', 'senora', 'y', 'para', 'con', 'un', 'una', 'en', 'al', 'a', 'por', 'ultima', 'ultimo'])
const trozos = (s: string) => plano(s).split(/[^\p{L}\p{N}.]+/u).map((p) => p.replace(/^\.+|\.+$/g, '')).filter(Boolean)
function palabras(s: string): string[] {
  const todas = trozos(s), utiles = todas.filter((p) => !SOBRAN.has(p))
  return utiles.length ? utiles : todas
}
/** Cuántas de las palabras están en el texto: tal cual, sin acentos, en plural o como suenan. */
function aciertos(dichas: string[], hay: string): number {
  const son = trozos(hay), junto = plano(hay), digitos = junto.replace(/\D/g, '')
  return dichas.filter((w) => {
    if (/^\d+$/.test(w)) return son.includes(w) || (w.length >= 4 && digitos.includes(w))
    return son.some((p) => p.startsWith(w)) || (w.length >= 5 && junto.includes(w)) || parecido(w, hay) >= 0.9
  }).length
}
const coincide = (texto: string, hay: string) => { const p = palabras(texto); return p.length > 0 && aciertos(p, hay) === p.length }

// ── Lo que se necesita en cada consulta ─────────────────────────────────────────────────────────────────────────────

type Entrada = Record<string, unknown>
const s = (e: Entrada, k: string) => (typeof e[k] === 'string' || typeof e[k] === 'number' ? String(e[k]).trim().slice(0, 200) : '')
const limiteDe = (e: Entrada, normal: number) => { const n = Math.floor(Number(e.limite)); return n > 0 ? Math.min(n, 50) : normal }

class Consulta {
  b: Business
  actor: Actor
  hoy: string
  nombres = new Map<string, string>()
  constructor(b: Business, actor: Actor) { this.b = b; this.actor = actor; this.hoy = dayKey(Date.now(), b.timezone) }
  dinero = (cents: number) => formatMoney(cents, this.b.currency)
  dia = (iso: string) => dayKey(iso, this.b.timezone)
  /** Cómo se llama el cliente o proveedor, aunque ya se haya borrado. */
  quien = (id?: string) => (id ? this.nombres.get(id) ?? '' : '')
  get duenio() { return this.actor.role === 'owner' }
  puede(p: Permission | 'owner') { return p === 'owner' ? this.duenio : can(this.actor, p) }
  pide(...ps: (Permission | 'owner')[]) { if (ps.some((p) => !this.puede(p))) throw new Falla(SIN_PERMISO) }
}

async function abre(business: Business, actor: Actor): Promise<Consulta> {
  // El material y los retazos viven en el negocio: se lee otra vez por si cambió desde que se abrió la pantalla.
  const c = new Consulta((await db.business.get(business.id)) ?? business, actor)
  await db.contact.where('[businessId+type]').between([business.id, ''], [business.id, '\uffff']).each((x) => { c.nombres.set(x.id, txt(x.name, 80)) })
  return c
}

type Lapso = { desde: string; hasta: string; iso: Range; dicho: string; vacio: boolean }
/** Los días de la consulta. Sin fechas usa `normal`; sin `normal`, todo. */
function lapso(c: Consulta, e: Entrada, normal?: [string, string]): Lapso {
  let desde = s(e, 'desde'), hasta = s(e, 'hasta')
  for (const d of [desde, hasta]) if (d && !isValidDayKey(d)) throw new Falla('La fecha no es válida. Va como AAAA-MM-DD.')
  const vacio = !desde && !hasta
  if (vacio && normal) [desde, hasta] = normal
  if (desde && hasta && desde > hasta) throw new Falla('La fecha «desde» es después de «hasta».')
  const tz = c.b.timezone
  return {
    desde, hasta, vacio, iso: { ...(desde && { from: dayRange(desde, tz).from }), ...(hasta && { to: dayRange(hasta, tz).to }) },
    dicho: desde && hasta ? (desde === hasta ? `el ${dia(desde)}` : `del ${dia(desde)} al ${dia(hasta)}`) : desde ? `desde el ${dia(desde)}` : hasta ? `hasta el ${dia(hasta)}` : 'de todo el historial',
  }
}
const dentro = (l: Lapso, key?: string) => !!key && (!l.desde || key >= l.desde) && (!l.hasta || key <= l.hasta)
const esteMes = (c: Consulta): [string, string] => [monthStart(c.hoy), addDays(addMonths(c.hoy, 1), -1)]

// ── Un renglón de cada cosa ─────────────────────────────────────────────────────────────────────────────────────────

const metodo = (m: PaymentMethod) => METHOD_LABEL[m]?.toLowerCase() ?? m
const filaCita = (c: Consulta, a: Appointment) => `[cita ${corto(a.id)}] ${une(`${dia(a.date)} ${formatTime(a.time)}`, kindLabel(a.kind), c.quien(a.contactId), txt(a.title), txt(a.address), a.done ? 'hecha' : a.date < c.hoy && 'ATRASADA')}`
const debeObra = (j: JobItem) => (jobOwes(j) ? j.balanceCents : 0)
const filaObra = (c: Consulta, j: JobItem) => `[obra ${corto(j.id)}] ${une(`${j.folio} ${txt(j.title)}`, c.quien(j.contactId), j.quote?.color && `color ${txt(j.quote.color, 60)}`, STAGE_LABEL[j.job.stage], j.job.deliveredAt ? `entregada ${dia(j.job.deliveredAt)}` : j.job.deliveryDate ? `entrega ${dia(j.job.deliveryDate)}` : 'sin fecha de entrega', isLate(j.job, c.hoy) && 'ATRASADA', `total ${c.dinero(j.totalCents)}`, debeObra(j) > 0 ? `falta cobrar ${c.dinero(debeObra(j))}` : 'pagada', `empezó ${c.dia(j.job.startedAt)}`)}`
const ESTADO_COTI: Record<QuoteState, string> = { pending: 'vigente', expiring: 'por vencer', expired: 'vencida', accepted: 'aceptada', rejected: 'rechazada', converted: 'ya es venta' }
const filaCoti = (c: Consulta, q: Quote) => `[cotizacion ${corto(q.id)}] ${une(`${docNumber(q)} ${txt(q.title)}`, c.quien(q.contactId), c.dinero(q.totalCents), ESTADO_COTI[quoteState(q, c.hoy)], q.job && 'ya es obra', `hecha ${c.dia(q.createdAt)}`, q.status === 'pending' && `vale hasta ${q.validUntil}`)}`
const filaMov = (c: Consulta, t: Transaction, de = '') => `[${t.type === 'sale' ? 'venta' : 'gasto'} ${corto(t.id)}] ${une(c.dia(t.date), txt(t.concept) || (t.type === 'sale' ? 'Venta' : 'Gasto'), c.quien(t.contactId), c.dinero(t.amountCents), t.status === 'credit' ? (t.type === 'sale' ? 'fiada' : 'a crédito') : metodo(t.paymentMethod), de)}`
const filaAbono = (c: Consulta, p: PaymentBatch, de = '') => `[abono ${corto(p.batchId)}] ${une(c.dia(p.date), p.direction === 'in' ? 'abono de cliente' : 'pago a proveedor', c.quien(p.contactId), c.dinero(p.amountCents), metodo(p.method), de && `por ${de}`)}`
const filaProducto = (c: Consulta, p: ProductWithVariants) => `[producto ${corto(p.id)}] ${une(txt(p.name), c.dinero(p.priceCents), p.madeToOrder ? 'sobre pedido' : `hay ${formatQuantity(p.stock)}`)}`
const precios = (c: Consulta, m: WorkMaterial) => [...m.prices].sort((a, b) => a.priceCents - b.priceCents).map((p) => `${c.dinero(p.priceCents)} con ${txt(p.supplier, 60) || 'proveedor sin nombre'}`).join(', ')
const filaMaterial = (c: Consulta, m: WorkMaterial) => `[material ${corto(m.id)}] ${une(txt(m.name), `hay ${cantidad(m.stock, txt(m.unit, 30))}`, m.min !== undefined && `mínimo ${formatQuantity(m.min)}`, isLow(m) && 'HAY QUE COMPRAR', precios(c, m))}`
const filaPedido = (c: Consulta, o: Order) => `[pedido ${corto(o.id)}] ${une(docNumber(o), `${txt(o.customerName, 80) || 'sin nombre'}${o.source === 'manual' ? '' : ' (texto del cliente)'}`, ORDER_STATUS_LABEL[o.status].toLowerCase(), c.dinero(o.totalCents), c.dia(o.createdAt))}`
const filaContacto = (c: Contact, tipo: 'cliente' | 'proveedor', saldo = '') => `[${tipo} ${corto(c.id)}] ${une(txt(c.name, 80), txt(c.phone, 40), txt(c.address), saldo)}`
const filaTurnos = (c: Consulta, r: WeekRow) => `[trabajador ${corto(r.worker.id)}] ${une(txt(r.worker.name, 80), hoursLabel(r.minutes) || '0 h', `le toca ${c.dinero(r.payCents)}`, r.dueCents > 0 ? `falta pagarle ${c.dinero(r.dueCents)}` : r.minutes > 0 && 'pagado', r.open && `sin salida desde el ${dia(r.open.day)} ${formatTime(r.open.in)}`, r.shifts.map((x) => `${weekdayShort(x.day)} ${x.in}-${x.out ?? '?'}`).join(', '))}`

const filaNota = (c: Consulta, n: NoteRow) => `[nota ${corto(n.id)}] ${une(txt(noteTitle(n)), !noteTitle(n).includes(n.customer?.trim() || '\0') && txt(n.customer, 80), txt(noteDetail(n)), n.type === 'libre' ? 'nota libre' : 'medidas', `cambió ${c.dia(n.updatedAt)}`)}`
const filaCompra = (c: Consulta, l: ShopLine, obras: Map<string, string>) => `[compra ${corto(l.id)}] ${une(txt(l.text), txt(l.supplier, 60), l.jobId && `para ${obras.get(l.jobId) ?? 'una obra que ya no está'}`, l.done ? `comprado ${c.dia(l.done)}${l.expenseId ? ', con su gasto anotado' : ''}` : 'falta comprar')}`
/** Cómo se dice cada obra que sale en la lista de compras. */
const obrasDe = async (c: Consulta, lista: ShopLine[]) => new Map(lista.some((l) => l.jobId) ? (await listJobs(c.b.id)).map((j) => [j.id, une(`${j.folio} ${txt(j.title, 60)}`, c.quien(j.contactId))] as const) : [])

/** Los pagos de nómina y lo que se paga el dueño solo los ve él, uno por uno. */
const visible = (c: Consulta, t: Transaction) => c.duenio || !(t.payroll || t.ownerPay)
const citasDe = (c: Consulta) => listAppointments(c.b.id, '0000-00-00', '9999-99-99')
/** Con qué se busca cada venta o gasto: concepto, cliente, categoría, artículos y la obra a la que se cargó. */
async function textosDe(c: Consulta, txns: Transaction[], jobs?: JobItem[]): Promise<Map<string, string>> {
  const cats = new Map((await listCategories(c.b.id, 'expense')).map((x) => [x.id, x.name]))
  const items = new Map<string, string[]>()
  const ventas = txns.filter((t) => t.type === 'sale').map((t) => t.id)
  if (ventas.length) for (const i of await db.txnItem.where('transactionId').anyOf(ventas).toArray()) items.set(i.transactionId, [...(items.get(i.transactionId) ?? []), i.name])
  const obras = txns.some((t) => t.jobId) ? jobs ?? (await listJobs(c.b.id)) : []
  const obra = new Map(obras.flatMap((j) => [j.id, j.sale?.id].flatMap((id) => (id ? [[id, `${j.folio} ${j.title} ${c.quien(j.contactId)}`] as const] : []))))
  return new Map(txns.map((t) => [t.id, [t.concept, c.quien(t.contactId), cats.get(t.categoryId ?? ''), obra.get(t.jobId ?? ''), ...(items.get(t.id) ?? [])].filter(Boolean).join(' ')]))
}
async function movimientosDe(ps: { transactionId: string }[]): Promise<Map<string, Transaction>> {
  return new Map((await db.txn.bulkGet([...new Set(ps.map((p) => p.transactionId))])).flatMap((t) => (t ? [[t.id, t] as const] : [])))
}
/** De qué es cada abono: el concepto de las ventas o gastos que cubrió. */
async function abonosCon(ps: Payment[]): Promise<{ p: PaymentBatch; de: string }[]> {
  const de = await movimientosDe(ps), por = new Map<string, string[]>()
  for (const p of ps) { const t = txt(de.get(p.transactionId)?.concept, 80); if (t) por.set(p.batchId, [...new Set([...(por.get(p.batchId) ?? []), t])]) }
  return groupPayments(ps).map((p) => ({ p, de: (por.get(p.batchId) ?? []).slice(0, 3).join(', ') }))
}

// ── buscar ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const PIDE: Partial<Record<Tipo, Permission | 'owner'>> = { proveedor: 'expenses', gasto: 'expenses', venta: 'balance', abono: 'balance', material: 'inventory', trabajador: 'owner' }
type Cosa = { nombre: string; extra: string; fila: string; fecha: string }

async function cosasDe(c: Consulta, tipo: Tipo, juntas: boolean): Promise<Cosa[]> {
  const id = c.b.id
  switch (tipo) {
    case 'cliente': case 'proveedor': {
      const [lista, d] = await Promise.all([listContacts(id, tipo === 'cliente' ? 'customer' : 'supplier'), debtSummary(id, tipo === 'cliente' ? 'receivable' : 'payable', c.hoy)])
      const saldo = new Map(d.debtors.map((x) => [x.contact.id, x.balanceCents]))
      return lista.map((x) => ({ nombre: x.name, extra: `${x.phone} ${x.address ?? ''} ${x.notes}`, fila: filaContacto(x, tipo, saldo.get(x.id) ? `${tipo === 'cliente' ? 'debe' : 'se le debe'} ${c.dinero(saldo.get(x.id)!)}` : ''), fecha: x.updatedAt }))
    }
    case 'cita': return (await citasDe(c)).map((a) => ({ nombre: `${kindLabel(a.kind)} ${a.title} ${c.quien(a.contactId)}`, extra: `${a.address} ${a.note}`, fila: filaCita(c, a), fecha: a.date }))
    case 'obra': return (await listJobs(id)).map((j) => ({ nombre: `${j.folio} ${j.title} ${c.quien(j.contactId)}`, extra: `${j.hint ?? ''} ${j.quote?.color ?? ''} ${j.job.note ?? ''}`, fila: filaObra(c, j), fecha: j.job.startedAt }))
    // Una cotización que ya es obra sale como obra; solo se repite si se piden nada más cotizaciones.
    case 'cotizacion': return (await listQuotes(id)).filter((q) => !juntas || !q.job).map((q) => ({ nombre: `${docNumber(q)} ${q.title} ${c.quien(q.contactId)}`, extra: `${q.color ?? ''} ${q.notes}`, fila: filaCoti(c, q), fecha: q.createdAt }))
    case 'venta': case 'gasto': {
      const [todas, obras] = await Promise.all([listTransactions(id, { type: tipo === 'venta' ? 'sale' : 'expense' }), listJobs(id)]), txns = todas.filter((t) => visible(c, t))
      const hay = await textosDe(c, txns, obras), de = new Map(obras.flatMap((j) => (j.sale ? [[j.sale.id, `es la venta de la obra ${j.folio}`] as const] : [])))
      return txns.map((t) => ({ nombre: hay.get(t.id) ?? '', extra: String(Math.round(t.amountCents / 100)), fila: filaMov(c, t, de.get(t.id)), fecha: t.date }))
    }
    case 'abono': return (await abonosCon(await listPayments(id))).filter(({ p }) => p.direction === 'in' || c.puede('expenses')).map(({ p, de }) => ({ nombre: `${c.quien(p.contactId)} ${de}`, extra: String(Math.round(p.amountCents / 100)), fila: filaAbono(c, p, de), fecha: p.date }))
    case 'producto': return (await listProducts(id)).map((p) => ({ nombre: p.name, extra: `${p.description ?? ''} ${p.barcode} ${(p.variants ?? []).map((v) => v.name).join(' ')}`, fila: filaProducto(c, p), fecha: p.updatedAt }))
    case 'material': return listMaterials(c.b).map((m) => ({ nombre: m.name, extra: m.prices.map((p) => p.supplier).join(' '), fila: filaMaterial(c, m), fecha: '' }))
    case 'pedido': return (await listOrders(id)).map((o) => ({ nombre: `${docNumber(o)} ${o.customerName}`, extra: o.notes, fila: filaPedido(c, o), fecha: o.createdAt }))
    case 'trabajador': return (await listWorkers(id)).map((w) => ({ nombre: w.name, extra: w.phone ?? '', fila: `[trabajador ${corto(w.id)}] ${une(txt(w.name, 80), txt(w.phone, 40), `${c.dinero(w.rateCents)} por hora`, !w.active && 'ya no trabaja')}`, fecha: '' }))
    case 'nota': return (await listNotes(id)).map((n) => ({ nombre: `${noteTitle(n)} ${n.customer ?? ''}`, extra: `${noteText(n)} ${n.quick ?? ''}`, fila: filaNota(c, n), fecha: n.updatedAt }))
    case 'compra': {
      const lista = await listShop(id), obras = await obrasDe(c, lista)
      return lista.map((l) => ({ nombre: l.text, extra: `${l.supplier ?? ''} ${obras.get(l.jobId ?? '') ?? ''}`, fila: filaCompra(c, l, obras), fecha: l.done ?? new Date(l.order).toISOString() }))
    }
  }
}

async function buscar(c: Consulta, e: Entrada): Promise<string> {
  const texto = s(e, 'texto'), dichas = palabras(texto)
  if (!dichas.length) throw new Falla('Falta decir qué buscar.')
  const pedidos = Array.isArray(e.tipos) ? e.tipos.map(String) : []
  const malos = pedidos.filter((t) => !TIPOS.includes(t as Tipo))
  if (pedidos.length && malos.length === pedidos.length) throw new Falla(`Ese tipo no existe. Usa: ${TIPOS.join(', ')}.`)
  const quiere = pedidos.length ? TIPOS.filter((t) => pedidos.includes(t)) : TIPOS
  const tipos = quiere.filter((t) => !PIDE[t] || c.puede(PIDE[t]!))
  if (!tipos.length) throw new Falla(SIN_PERMISO)
  const cosas = (await Promise.all(tipos.map((t) => cosasDe(c, t, tipos.includes('obra'))))).flat()
  const con = cosas.map((x) => ({ x, n: aciertos(dichas, `${x.nombre} ${x.extra}`), enNombre: aciertos(dichas, x.nombre) === dichas.length }))
  // Lo que trae todas las palabras; si nada las trae, lo que más se acerca. Luego lo más reciente.
  const mejor = Math.max(0, ...con.map((x) => x.n))
  const van = mejor ? con.filter((x) => x.n === mejor).sort((a, b) => Number(b.enNombre) - Number(a.enNombre) || b.x.fecha.localeCompare(a.x.fecha)) : []
  const quitados = pedidos.length ? quiere.filter((t) => !tipos.includes(t)) : []
  return arma([
    !van.length ? `No encontré nada con «${txt(texto)}».` : mejor < dichas.length ? `Nada tiene todo lo de «${txt(texto)}». Esto se parece en parte (${van.length}):` : `Encontré ${van.length} con «${txt(texto)}», primero lo más reciente:`,
    ...(quitados.length ? [`Sin permiso para ver: ${quitados.join(', ')}.`] : []),
  ], van.map(({ x }) => x.fila), limiteDe(e, 15))
}

// ── ver ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Uno solo, o se dice cuáles pueden ser. */
function uno<T>(h: Hallado<T>, que: string, fila: (x: T) => string): T {
  if (h.ok === 'uno') return h.item
  if (h.ok === 'varios') throw new Falla(`No sé cuál ${que} es. Pregunta cuál de estos:`, h.items.slice(0, 5).map(fila))
  throw new Falla(`No encontré esa ${que === 'proveedor' || que === 'cliente' || que === 'gasto' || que === 'abono' || que === 'producto' || que === 'material' || que === 'pedido' || que === 'trabajador' || que === 'compra' ? 'ficha' : que}. Búscala con «buscar».`)
}
/** Por id; si mandaron el folio o el nombre, también. */
function halla<T extends { id: string }>(ref: string, lista: T[], que: string, nombre: (x: T) => string, fila: (x: T) => string): T {
  const id = porId(ref, lista)
  if (id.ok !== 'ninguno') return uno(id, que, fila)
  const n = /^#?\s*0*(\d{1,7})$/.exec(ref)?.[1]
  const folio = n ? lista.filter((x) => (x as { number?: number }).number === Number(n)) : []
  if (folio.length) return uno(folio.length === 1 ? { ok: 'uno', item: folio[0] } : { ok: 'varios', items: folio }, que, fila)
  const h = resolver(ref, lista.map((item) => ({ id: item.id, name: nombre(item), item })))
  return uno<T>(h.ok === 'uno' ? { ok: 'uno', item: h.item.item } : h.ok === 'varios' ? { ok: 'varios', items: h.items.map((x) => x.item) } : h, que, fila)
}

const lineasCoti = async (c: Consulta, q: Quote) => (await getQuoteItems(q.id)).map((i) => `${cantidad(billedQuantity(i), txt(i.unit, 30) || 'pieza')} de ${txt(i.name)}${i.width && i.height ? ` (${i.width} × ${i.height} m, ${formatQuantity(i.quantity)} piezas)` : ''} a ${c.dinero(i.unitPriceCents)} = ${c.dinero(quoteLineNet(i))}`)

async function verContacto(c: Consulta, x: Contact, tipo: 'cliente' | 'proveedor'): Promise<string> {
  const id = c.b.id
  const [deudas, obras, cotis, citas, abonos, txns] = await Promise.all([
    contactDebts(x.id), listJobs(id), listQuotes(id), listAppointments(id, c.hoy, '9999-99-99'),
    db.payment.where('contactId').equals(x.id).filter((p) => !p.deletedAt).toArray(),
    db.txn.where('contactId').equals(x.id).filter((t) => !t.deletedAt).toArray(),
  ])
  const abiertas = deudas.filter((d) => d.remainingCents > 0), suyas = obras.filter((j) => j.contactId === x.id)
  // Una obra sin venta anotada no sale en Deudas: se dice aparte para no contarla dos veces ni olvidarla.
  const sinVenta = suyas.filter((j) => !j.sale && debeObra(j) > 0)
  const mov = tipo === 'cliente' ? 'sale' : 'expense', suyos = txns.filter((t) => t.type === mov).sort((a, b) => b.date.localeCompare(a.date))
  return arma([
    filaContacto(x, tipo),
    abiertas.length ? `${tipo === 'cliente' ? 'Debe' : 'Se le debe'} ${c.dinero(sumRemaining(deudas))} en ${abiertas.length} ${abiertas.length === 1 ? 'cuenta' : 'cuentas'}, igual que en Deudas.` : tipo === 'cliente' ? 'No debe nada en Deudas.' : 'No se le debe nada.',
    ...(sinVenta.length ? [`Además hay ${sinVenta.length} obra(s) sin venta anotada, que no salen en Deudas, por ${c.dinero(sinVenta.reduce((t, j) => t + debeObra(j), 0))}.`] : []),
    `${tipo === 'cliente' ? 'Ha comprado' : 'Se le ha comprado'} ${c.dinero(suyos.reduce((t, m) => t + m.amountCents, 0))} en ${suyos.length} ${tipo === 'cliente' ? 'ventas' : 'gastos'}.`,
  ], [
    ...abiertas.map((d) => `Cuenta: ${filaMov(c, d.txn)} · pagado ${c.dinero(d.paidCents)} · falta ${c.dinero(d.remainingCents)}${d.txn.dueDate ? ` · fecha límite ${d.txn.dueDate}` : ''}${isOverdue(d, c.hoy) ? ' · VENCIDA' : ''}`),
    ...suyas.map((j) => filaObra(c, j)),
    ...citas.filter((a) => a.contactId === x.id && !a.done).map((a) => filaCita(c, a)),
    ...nota('Notas', x.notes), ...(x.referredBy ? [`Lo recomendó: ${txt(x.referredBy, 80)}`] : []), ...(x.birthday ? [`Cumpleaños (mes-día): ${txt(x.birthday, 10)}`] : []),
    ...(tipo === 'cliente' ? cotis.filter((q) => q.contactId === x.id && !q.job).map((q) => filaCoti(c, q)) : []),
    ...(await abonosCon(abonos)).slice(0, 10).map(({ p, de }) => filaAbono(c, p, de)),
    ...suyos.slice(0, 10).filter((t) => !abiertas.some((d) => d.txn.id === t.id)).map((t) => filaMov(c, t)),
  ])
}

async function verObra(c: Consulta, j: JobItem): Promise<string> {
  const o = j.job, q = j.quote, costos = c.duenio ? jobProfit(c.b, j) : undefined
  const items = q ? await lineasCoti(c, q) : j.sale ? (await getItems(j.sale.id)).map((i) => `${formatQuantity(i.quantity)} × ${txt(i.name)} = ${c.dinero(lineNet(i))}`) : []
  const gastos = c.puede('expenses') ? (await listTransactions(c.b.id, { type: 'expense' })).filter((t) => visible(c, t) && t.jobId && (t.jobId === j.id || t.jobId === j.sale?.id)) : []
  const garantia = warrantyUntil(o)
  return arma([filaObra(c, j), ...(j.contactId ? [`Cliente: ${c.quien(j.contactId)} [cliente ${corto(j.contactId)}]`] : []), ...(j.sale ? [`Su venta: ${filaMov(c, j.sale)}`] : ['No tiene venta anotada.'])], [
    ...items, ...nota('Nota', o.note),
    ...(o.payDate ? [`Se espera cobrar el ${dia(o.payDate)}`] : []), ...((j.overCents ?? 0) > 0 ? [`Pagó de más ${c.dinero(j.overCents!)}`] : []),
    ...(o.planDays?.filter((d) => d >= c.hoy).length ? [`Días planeados: ${o.planDays.filter((d) => d >= c.hoy).sort().slice(0, 12).map(dia).join(', ')}`] : []),
    ...(o.realHours !== undefined ? [`Horas reales: ${formatQuantity(o.realHours)}`] : []), ...(o.planHours ? [`Horas planeadas: ${formatQuantity(o.planHours)}`] : []),
    ...(costos ? [`Ganancia${costos.auto ? ' aproximada' : ''}: ${c.dinero(costos.profitCents)} (se cobra ${c.dinero(costos.incomeCents)} sin IVA; material ${c.dinero(costos.materialCents)}, trabajo ${c.dinero(costos.laborCents)})`] : []),
    ...(o.changes ?? []).flatMap((x) => nota(`Cambio ${x.status} por ${c.dinero(x.cents)}`, x.text, 200)),
    ...(o.log ?? []).slice(-6).reverse().flatMap((x) => nota(`Bitácora ${txt(x.at, 10)}`, x.text, 250)),
    ...(garantia ? [`Garantía hasta ${garantia}`] : []),
    ...(o.finish ? [`Acabado: ${une(...Object.values(o.finish).map((x) => txt(x, 60)))}`] : []),
    ...(o.survey ? [`Calificación del cliente: ${o.survey.score} de 5`, ...nota('Comentario', o.survey.note, 200)] : []),
    ...gastos.map((t) => filaMov(c, t)),
    'Sus piezas se ven con «cortes».',
  ])
}

async function verCoti(c: Consulta, q: Quote): Promise<string> {
  const venta = q.transactionId ? await db.txn.get(q.transactionId) : undefined
  return arma([filaCoti(c, q), `Cliente: ${c.quien(q.contactId)} [cliente ${corto(q.contactId)}]`, `Suma ${c.dinero(q.subtotalCents)}${q.discountCents ? ` (ya con descuento de ${c.dinero(q.discountCents)})` : ''}${q.taxRate ? `, IVA ${c.dinero(q.taxCents)}` : ', sin IVA'}, total ${c.dinero(q.totalCents)}${q.advanceCents ? `, anticipo que se pide ${c.dinero(q.advanceCents)}` : ''}.`], [
    ...(await lineasCoti(c, q)),
    ...(q.color ? [`Color: ${txt(q.color, 60)}`] : []), ...(q.quoter?.delivery ? [`Entrega ofrecida: ${txt(q.quoter.delivery)}`] : []),
    ...(q.options ?? []).map((o, i) => `Opción ${txt(o.name, 60)}: ${c.dinero(o.priceCents)}${q.chosenOption === i ? ' (la escogió el cliente)' : ''}${o.desc ? ` · ${txt(o.desc, 200)}` : ''}`),
    ...nota('Notas', q.notes), ...(q.lostReason ? nota('Por qué no se hizo', q.lostReason, 200) : []),
    ...(q.acceptedOnline ? [`El cliente la aceptó desde su enlace el ${c.dia(q.acceptedOnline)}`] : []), ...(q.payDate ? [`Se espera cobrar el ${dia(q.payDate)}`] : []),
    ...(q.followUps?.length ? [`Seguimientos: ${q.followUps.join(', ')}`] : []),
    ...(q.job ? [`Ya es obra: etapa ${STAGE_LABEL[q.job.stage]}`] : []), ...(venta && !venta.deletedAt ? [`Su venta: ${filaMov(c, venta)}`] : []),
  ])
}

async function verMov(c: Consulta, t: Transaction): Promise<string> {
  const [items, ps, cat, obras] = await Promise.all([getItems(t.id), db.payment.where({ transactionId: t.id }).filter((p) => !p.deletedAt).toArray(), t.categoryId ? db.category.get(t.categoryId) : undefined, listJobs(c.b.id)])
  const pagado = ps.reduce((n, p) => n + p.amountCents, 0), obra = obras.find((j) => (t.type === 'sale' ? j.sale?.id === t.id || j.id === t.id : j.id === t.jobId || (!!t.jobId && j.sale?.id === t.jobId)))
  return arma([filaMov(c, t), ...(t.contactId ? [`${t.type === 'sale' ? 'Cliente' : 'Proveedor'}: ${c.quien(t.contactId)} [${t.type === 'sale' ? 'cliente' : 'proveedor'} ${corto(t.contactId)}]`] : []),
    ...(t.status === 'credit' ? [`Pagado ${c.dinero(pagado)}, falta ${c.dinero(Math.max(0, t.amountCents - pagado))}${t.dueDate ? `, fecha límite ${dia(t.dueDate)}` : ''}.`] : [])], [
    ...items.map((i) => `${formatQuantity(i.quantity)} × ${txt(i.name)} a ${c.dinero(i.unitPriceCents)}${i.discountCents ? ` menos ${c.dinero(i.discountCents)}` : ''} = ${c.dinero(lineNet(i))}`),
    ...ps.sort((a, b) => b.date.localeCompare(a.date)).map((p) => `[abono ${corto(p.batchId)}] ${c.dia(p.date)} · ${c.dinero(p.amountCents)} · ${metodo(p.method)}`),
    ...(cat ? [`Categoría: ${txt(cat.name, 60)}`] : []), ...(obra ? [`${t.type === 'sale' ? 'Es la venta de la obra' : 'Se compró para'}: ${filaObra(c, obra)}`] : []),
    ...(t.purchaseId ? ['Viene de una compra: se cambia desde Compras.'] : []), ...(t.orderId ? ['Viene de un pedido: se cambia desde Pedidos.'] : []),
    ...(t.payroll || t.ownerPay ? ['Es un pago de nómina.'] : []), ...(t.invoice && !t.invoice.canceled ? ['Ya tiene factura.'] : []),
  ])
}

async function ver(c: Consulta, e: Entrada): Promise<string> {
  const tipo = s(e, 'tipo') as Tipo, ref = s(e, 'id'), id = c.b.id
  if (!TIPOS.includes(tipo)) throw new Falla(`Ese tipo no existe. Usa: ${TIPOS.join(', ')}.`)
  // Una venta suelta la abre cualquiera (igual que su pantalla); la lista de ventas, no.
  if (PIDE[tipo] && tipo !== 'venta' && tipo !== 'abono') c.pide(PIDE[tipo]!)
  if (!ref) throw new Falla('Falta decir cuál (su id).')
  switch (tipo) {
    case 'cliente': case 'proveedor': return verContacto(c, halla(ref, await listContacts(id, tipo === 'cliente' ? 'customer' : 'supplier'), tipo, (x) => x.name, (x) => filaContacto(x, tipo)), tipo)
    case 'obra': return verObra(c, uno(resolverObra(ref, await listJobs(id), c.nombres), 'obra', (j) => filaObra(c, j)))
    case 'cotizacion': return verCoti(c, halla(ref, await listQuotes(id), tipo, (q) => `${c.quien(q.contactId)} ${q.title}`, (q) => filaCoti(c, q)))
    case 'venta': case 'gasto': return verMov(c, uno(porId(ref, (await listTransactions(id, { type: tipo === 'venta' ? 'sale' : 'expense' })).filter((t) => visible(c, t))), tipo, (t) => filaMov(c, t)))
    case 'abono': {
      const todos = (await listPayments(id)).filter((p) => p.direction === 'in' || c.puede('expenses'))
      const cual = uno(porId(ref, groupPayments(todos).map((p) => ({ ...p, id: p.batchId }))), tipo, (p) => filaAbono(c, p))
      const suyos = todos.filter((p) => p.batchId === cual.batchId), de = await movimientosDe(suyos)
      return arma([filaAbono(c, cual)], suyos.map((p) => { const t = de.get(p.transactionId); return `${c.dinero(p.amountCents)} a ${t ? `${filaMov(c, t)}${t.deletedAt ? ' · ya se borró' : ''}` : 'una cuenta que ya no está'}` }))
    }
    case 'cita': {
      const a = halla(ref, await citasDe(c), tipo, (x) => `${c.quien(x.contactId)} ${x.title}`, (x) => filaCita(c, x))
      return arma([filaCita(c, a)], [...(a.contactId ? [`Cliente: ${c.quien(a.contactId)} [cliente ${corto(a.contactId)}]`] : []), ...nota('Nota', a.note), `Avisos: ${avisosTexto(alarmsOf(a), a.time) || 'ninguno'}`])
    }
    case 'producto': {
      const p = halla(ref, await listProducts(id), tipo, (x) => x.name, (x) => filaProducto(c, x)), costo = c.puede('inventory')
      return arma([filaProducto(c, p)], [...(costo ? [`Costo: ${c.dinero(p.costCents)}`] : []), ...(p.minStock > 0 ? [`Mínimo: ${formatQuantity(p.minStock)}`] : []), ...(p.description ? [`Descripción: ${txt(p.description, 400)}`] : []), ...(p.variants ?? []).map((v) => `${txt(v.name)}: ${c.dinero(unitPrice(p, v))}, hay ${formatQuantity(v.stock)}`)])
    }
    case 'material': {
      const m = halla(ref, listMaterials(c.b), tipo, (x) => x.name, (x) => filaMaterial(c, x))
      return arma([filaMaterial(c, m)], (m.history ?? []).slice(-12).reverse().map((h) => `${txt(h.date, 10)}: ${c.dinero(h.priceCents)} con ${txt(h.supplier, 60)}`))
    }
    case 'pedido': {
      const o = halla(ref, await listOrders(id), tipo, (x) => x.customerName, (x) => filaPedido(c, x))
      return arma([filaPedido(c, o)], [...(await getOrderItems(o.id)).map((i) => `${formatQuantity(i.quantity)} × ${txt(i.name)}${i.unitPriceCents ? ` a ${c.dinero(i.unitPriceCents)}` : ''}`), ...nota('Nota', o.notes)])
    }
    case 'trabajador': {
      const w = halla(ref, await listWorkers(id), tipo, (x) => x.name, (x) => txt(x.name)), turnos = await listShifts(id), lunes = weekStart(c.hoy)
      const semanas = Array.from({ length: 5 }, (_, i) => addDays(lunes, -7 * i))
      return arma([`[trabajador ${corto(w.id)}] ${une(txt(w.name, 80), txt(w.phone, 40), `${c.dinero(w.rateCents)} por hora`, !w.active && 'ya no trabaja')}`], semanas.flatMap((l) => weekRows([w], turnos, l).filter((r) => r.shifts.length).map((r) => `Semana del ${l}: ${filaTurnos(c, r)}`)))
    }
    case 'nota': {
      const n = halla(ref, await listNotes(id), tipo, noteTitle, (x) => filaNota(c, x)), cita = n.citaId ? await db.appointment.get(n.citaId) : undefined, q = n.quoteId ? await db.quote.get(n.quoteId) : undefined
      return arma([filaNota(c, n), ...(n.customer ? [`Cliente: ${txt(n.customer, 80)}${n.contactId ? ` [cliente ${corto(n.contactId)}]` : ' (no está dado de alta)'}`] : [])], [
        ...(n.address ? [`Dirección: ${txt(n.address)}`] : []), ...(cita && !cita.deletedAt ? [`Es de la cita: ${filaCita(c, cita)}`] : []), ...(q && !q.deletedAt ? [`Está en: ${filaCoti(c, q)}`] : []),
        ...n.pieces.filter((p) => !pieceEmpty(p)).map((p) => `${txt(pieceName(n, p), 80)}: ${pieceLines(p).map(([a, v]) => `${txt(a, 60)} ${txt(v, 80)}`).join(', ')}${p.checks.length ? `. Revisado: ${txt(p.checks.join('; '), 200)}` : ''}`),
        ...nota('Escrito', [n.text, n.quick].filter(Boolean).join('\n'), 550, ''), ...(n.photos?.length ? [`Tiene ${n.photos.length} ${n.photos.length === 1 ? 'foto' : 'fotos'}: se ven en la pantalla.`] : []),
      ])
    }
    case 'compra': {
      const lista = await listShop(id), obras = await obrasDe(c, lista), l = halla(ref, lista, tipo, (x) => x.text, (x) => filaCompra(c, x, obras))
      return arma([filaCompra(c, l, obras)], [])
    }
  }
}

// ── listar ──────────────────────────────────────────────────────────────────────────────────────────────────────────

async function listar(c: Consulta, e: Entrada): Promise<string> {
  const que = s(e, 'que') as Que, id = c.b.id, max = limiteDe(e, 20)
  if (!Object.hasOwn(ESTADOS, que)) throw new Falla(`Esa lista no existe. Usa: ${Object.keys(ESTADOS).join(', ')}.`)
  const valen: string[] = ESTADOS[que]
  let estado = plano(s(e, 'estado')).replace(/\s+/g, '_'), texto = s(e, 'texto')
  estado = IGUALES[que]?.[estado] ?? estado
  if (TODO.includes(estado)) estado = valen.find((v) => TODO.includes(v)) ?? ''
  if (estado && !valen.includes(estado)) {
    const igual = valen.find((v) => v.replace(/e?s$/, '') === estado.replace(/e?s$/, '').replace(/o$/, 'a') || v.replace(/e?s$/, '') === estado.replace(/e?s$/, ''))
    if (igual) estado = igual
    // «Retazos blancos»: el color llega en `estado`.
    else if (que === 'retazos' || que === 'material') { texto = `${s(e, 'estado')} ${texto}`.trim(); estado = '' }
    else throw new Falla(valen.length ? `Ese estado no existe en ${que}. Usa: ${valen.join(', ')}, o vacío.` : `La lista «${que}» no lleva estado.`)
  }
  const va = (hay: string) => !texto || coincide(texto, hay), con = texto ? ` con «${txt(texto)}»` : ''
  switch (que) {
    case 'citas': {
      const l = estado === 'atrasadas' ? lapso(c, e) : lapso(c, e, [c.hoy, addDays(c.hoy, 60)])
      const [todas, tarde] = await Promise.all([listAppointments(id, l.desde || '0000-00-00', l.hasta || '9999-99-99'), overdueAppointments(id, c.hoy)])
      const van = todas.filter((a) => va(`${c.quien(a.contactId)} ${a.title} ${a.address} ${a.note}`) && (!estado || (estado === 'pendientes' ? !a.done : estado === 'hechas' ? !!a.done : estado === 'atrasadas' ? !a.done && a.date < c.hoy : a.kind === estado)))
      return arma([`Citas${estado ? ` (${KIND_LABEL[estado as Appointment['kind']] ?? estado})` : ''}${con} ${l.dicho}: ${van.length}.`, ...(tarde.length && estado !== 'atrasadas' ? [`Hay ${tarde.length} de días pasados sin marcar como hechas (estado «atrasadas»).`] : [])], van.map((a) => filaCita(c, a)), max)
    }
    case 'obras': {
      const jobs = await listJobs(id), l = lapso(c, e)
      if (estado === 'por_pasar') {
        const p = (await pendingJobs(id, c.hoy)).filter((x) => dentro(l, x.date) && va(`${x.title} ${c.quien(x.contactId)}`))
        return arma([`Vendido o aceptado que falta pasar a obra${con}: ${p.length}.`], p.map((x) => `[${x.kind === 'sale' ? 'venta' : 'cotizacion'} ${corto(x.id)}] ${une(x.date, x.folio, txt(x.title), c.quien(x.contactId), c.dinero(x.totalCents), x.balanceCents > 0 && `falta cobrar ${c.dinero(x.balanceCents)}`)}`), max)
      }
      // Con fechas y sin estado se buscan todas; sin nada, las que siguen en curso.
      const cual = estado || (l.vacio ? 'en_curso' : 'todas')
      const de = (j: JobItem) => {
        const o = j.job
        switch (cual) {
          case 'todas': return true
          case 'en_curso': return o.stage !== 'liquidado'
          case 'atrasadas': return isLate(o, c.hoy)
          case 'esta_semana': return dueThisWeek(o, c.hoy)
          case 'entregadas': return isDelivered(o)
          case 'por_cobrar': return debeObra(j) > 0
          default: return o.stage === cual
        }
      }
      const fecha = (j: JobItem) => j.job.deliveredAt ?? j.job.deliveryDate
      const todas = jobs.filter((j) => de(j) && va(`${j.folio} ${j.title} ${c.quien(j.contactId)} ${j.hint ?? ''} ${j.quote?.color ?? ''}`)), van = l.vacio ? todas : todas.filter((j) => dentro(l, fecha(j)))
      const abiertas = ['en_curso', 'atrasadas', 'esta_semana', 'por_cobrar'].includes(cual)
      van.sort((a, b) => (abiertas ? (fecha(a) ?? '9999').localeCompare(fecha(b) ?? '9999') : (b.job.startedAt ?? '').localeCompare(a.job.startedAt ?? '')))
      const r = summarizeJobs(jobs, c.hoy), sinFecha = l.vacio ? 0 : todas.filter((j) => !fecha(j)).length
      return arma([
        `Obras (${cual.replace(/_/g, ' ')})${con}${l.vacio ? '' : `, con entrega ${l.dicho}`}: ${van.length}. Total ${c.dinero(van.reduce((t, j) => t + j.totalCents, 0))}, falta cobrar ${c.dinero(van.reduce((t, j) => t + debeObra(j), 0))}.`,
        `En todo el taller: ${r.active} en curso, ${r.late} atrasadas, ${r.thisWeek} se entregan esta semana.`,
        ...(sinFecha ? [`Otras ${sinFecha} no tienen fecha de entrega y no entran aquí.`] : []),
      ], van.map((j) => filaObra(c, j)), max)
    }
    case 'cotizaciones': {
      const l = lapso(c, e), cual = estado || (l.vacio ? 'abiertas' : 'todas')
      const van = (await listQuotes(id)).filter((q) => {
        const est = quoteState(q, c.hoy)
        const si = cual === 'todas' || (cual === 'abiertas' ? q.status === 'pending' && !q.job : cual === 'por_vencer' ? est === 'expiring' && !q.job : cual === 'vencidas' ? est === 'expired' && !q.job : cual === 'seguimiento' ? !q.job && followUpDue(q, c.hoy, c.b.timezone) !== undefined : cual === 'aceptadas' ? q.status === 'accepted' : cual === 'rechazadas' ? q.status === 'rejected' : q.status === 'converted')
        return si && (l.vacio || dentro(l, c.dia(q.createdAt))) && va(`${docNumber(q)} ${q.title} ${c.quien(q.contactId)} ${q.color ?? ''}`)
      }).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      return arma([`Cotizaciones (${cual.replace(/_/g, ' ')})${con}${l.vacio ? '' : ` hechas ${l.dicho}`}: ${van.length}, suman ${c.dinero(van.reduce((t, q) => t + q.totalCents, 0))}.`], van.map((q) => filaCoti(c, q)), max)
    }
    case 'ventas': case 'gastos': {
      c.pide(que === 'ventas' ? 'balance' : 'expenses')
      const l = lapso(c, e, esteMes(c)), todas = (await listTransactions(id, { type: que === 'ventas' ? 'sale' : 'expense', ...l.iso })).filter((t) => visible(c, t)), hay = texto ? await textosDe(c, todas) : undefined
      const van = todas.filter((t) => (!hay || va(hay.get(t.id) ?? '')) && (!estado || t.status === (['pagadas', 'pagados'].includes(estado) ? 'paid' : 'credit')))
      return arma([`${que === 'ventas' ? 'Ventas' : 'Gastos'}${estado ? ` (${estado === 'credito' ? 'a crédito' : estado})` : ''}${con} ${l.dicho}: ${van.length}, suman ${c.dinero(van.reduce((n, t) => n + t.amountCents, 0))}.`, ...(que === 'gastos' && !c.duenio ? ['Sin contar la nómina, que solo la ve el dueño.'] : [])], van.map((t) => filaMov(c, t)), max)
    }
    case 'deudas': {
      // Las vencidas son de clientes; a proveedores se pide aparte.
      const prov = estado === 'proveedores', l = lapso(c, e)
      if (prov) c.pide('expenses')
      const d = await debtSummary(id, prov ? 'payable' : 'receivable', c.hoy)
      const van = d.debtors.filter((x) => (estado !== 'vencidas' || x.overdueCents > 0) && (l.vacio || dentro(l, x.nextDue)) && va(x.contact.name))
      return arma([
        `${prov ? 'Lo que se debe a proveedores' : 'Lo que deben los clientes'}: total ${c.dinero(d.totalCents)}, vencido ${c.dinero(d.overdueCents)}, igual que en Deudas.`,
        ...(!estado && l.vacio && !texto && c.puede('expenses') ? [`A los proveedores se les debe ${c.dinero((await debtSummary(id, 'payable', c.hoy)).totalCents)} (estado «proveedores» para verlos).`] : []),
        ...(van.length !== d.debtors.length ? [`En esta lista${con}${l.vacio ? '' : `, con fecha límite ${l.dicho}`}: ${van.length}, ${c.dinero(van.reduce((t, x) => t + x.balanceCents, 0))}.`] : []),
      ], van.map((x) => `[${prov ? 'proveedor' : 'cliente'} ${corto(x.contact.id)}] ${une(txt(x.contact.name, 80), c.dinero(x.balanceCents), x.overdueCents > 0 && `VENCIDO ${c.dinero(x.overdueCents)}`, x.nextDue && `fecha límite ${dia(x.nextDue)}`, `${x.openCount} ${x.openCount === 1 ? 'cuenta' : 'cuentas'}`)}`), max)
    }
    case 'pagos': {
      if (estado === 'taller') {
        c.pide('expenses')
        const l = lapso(c, e), m = await fixedMonth(c.b, l.desde || l.hasta || c.hoy, c.hoy)
        return arma([`Pagos del taller de ${(l.desde || l.hasta || c.hoy).slice(0, 7)}: se esperan ${c.dinero(m.expectedCents)}, pagado ${c.dinero(m.paidCents)}, falta ${c.dinero(m.remainingCents)}.`], m.rows.filter((r) => r.state !== 'no-toca' && va(r.payment.name)).map((r) => une(txt(r.payment.name, 80), c.dinero(r.payment.amountCents), r.state, !!r.payment.day && `día ${r.payment.day}`, r.remainingCents > 0 && `falta ${c.dinero(r.remainingCents)}`)), max)
      }
      c.pide('balance', ...(estado === 'salieron' ? ['expenses' as const] : []))
      const l = lapso(c, e, esteMes(c)), salen = c.puede('expenses')
      const van = (await abonosCon((await listPayments(id, l.iso)).filter((p) => (estado ? p.direction === (estado === 'entraron' ? 'in' : 'out') : p.direction === 'in' || salen)))).filter(({ p, de }) => va(`${c.quien(p.contactId)} ${de}`))
      const suma = (d: Payment['direction']) => c.dinero(van.filter(({ p }) => p.direction === d).reduce((t, { p }) => t + p.amountCents, 0))
      return arma([`Abonos${con} ${l.dicho}: ${van.length}.${estado === 'salieron' ? '' : ` De clientes entraron ${suma('in')}.`}${estado !== 'entraron' && salen ? ` A proveedores salieron ${suma('out')}.` : ''}`, 'Aquí no van las ventas de contado: todo lo cobrado se suma con «sumar» de cobros.'], van.map(({ p, de }) => filaAbono(c, p, de)), max)
    }
    case 'material': {
      c.pide('inventory')
      if (estado === 'comprar') {
        const n = await materialNeeds(c.b), van = n.lines.filter((x) => (x.short > 0 || x.choose || x.clash) && va(x.name))
        return arma([`Falta comprar para las obras por cortar${con}: ${van.filter((x) => x.short > 0).length} materiales. Toda la compra sale en unos ${c.dinero(n.buyCents)}.`, `Listas para cortar: ${n.jobs.filter((j) => j.ready).map((j) => txt(j.label, 80)).join('; ') || 'ninguna'}.`], van.map((x) => une(x.choose ? `${txt(x.name)}: falta elegir el color` : x.clash ? `${txt(x.name)}: la obra y el taller lo cuentan distinto` : `Comprar ${pedido(x.short, txt(x.unit, 30), txt(x.name))}`, `se necesitan ${formatQuantity(x.need)}, hay ${formatQuantity(x.have)}`, x.supplier && `con ${txt(x.supplier, 60)}`, x.priceCents > 0 && `${c.dinero(x.priceCents)} cada uno`, `para ${x.jobs.slice(0, 4).map((j) => txt(j, 80)).join('; ')}`)), max)
      }
      const van = listMaterials(c.b).filter((m) => (estado !== 'bajo' || isLow(m)) && va(m.name))
      return arma([`Material del taller${estado ? ' por acabarse' : ''}${con}: ${van.length}.`], van.map((m) => filaMaterial(c, m)), max)
    }
    // Cualquiera los ve en Cortes.
    case 'retazos': {
      const van = listOffcuts(c.b).filter((o) => (!estado || o.kind === estado) && va(`${o.color} ${o.kind} ${o.esp} mm ${o.esp}mm ${o.from ?? ''}`)), { ocupados } = await vecinas(id, ''), grupos = groupOffcuts(van)
      return arma([
        `Retazos guardados${estado ? ` de ${estado}` : ''}${con}: ${van.length}${van.length ? `, ${grupos.map((g) => `${txt(g.key, 60)}: ${g.items.length} (${g.areaM2.toFixed(2)} m²)`).slice(0, 12).join('; ')}` : ''}.`,
        'Medidas en mm, largo × ancho.',
      ], grupos.flatMap((g) => g.items.map((o) => `[retazo ${corto(o.id)}] ${une(`${o.l} × ${o.a}`, txt(g.key, 60), o.veta && 'la veta va a lo largo', ocupados.has(o.id) && 'YA APARTADO para una obra', o.from && `sobró de ${txt(o.from, 80)}`)}`)), max)
    }
    case 'asistencia': {
      c.pide('owner')
      const l = lapso(c, e, [weekStart(c.hoy), c.hoy]), [workers, shifts] = await Promise.all([listWorkers(id), listShifts(id)])
      const fin = weekStart(l.hasta || c.hoy), semanas: string[] = []
      for (let w = weekStart(l.desde || l.hasta || c.hoy); w <= fin && semanas.length < 12; w = addDays(w, 7)) semanas.push(w)
      const van = semanas.flatMap((w) => weekRows(workers, shifts, w).filter((r) => va(r.worker.name) && (estado !== 'abiertos' || r.open)).map((r) => ({ w, r })))
      return arma([`Horas del equipo${con}, por semana de lunes a domingo (${semanas.map((w) => `del ${w}`).join(', ')}): ${c.dinero(van.reduce((t, { r }) => t + r.payCents, 0))}, falta pagar ${c.dinero(van.reduce((t, { r }) => t + r.dueCents, 0))}.`], van.map(({ w, r }) => `Semana del ${w}: ${filaTurnos(c, r)}`), max)
    }
    case 'pedidos': {
      const l = lapso(c, e), cual = estado || (l.vacio ? 'pendientes' : 'todos')
      const van = (await listOrders(id)).filter((o) => (cual === 'todos' || (cual === 'pendientes' ? ['pending', 'processing'].includes(o.status) : o.status === (cual === 'pagados' ? 'paid' : 'cancelled'))) && (l.vacio || dentro(l, c.dia(o.createdAt))) && va(`${docNumber(o)} ${o.customerName} ${o.notes}`))
      return arma([`Pedidos (${cual})${con}${l.vacio ? '' : ` ${l.dicho}`}: ${van.length}, suman ${c.dinero(van.reduce((t, o) => t + o.totalCents, 0))}.`], van.map((o) => filaPedido(c, o)), max)
    }
    case 'plan': {
      const inicio = s(e, 'desde') || planStart(c.hoy), l = lapso(c, { ...e, desde: inicio }), dias: string[] = []
      const fin = l.hasta || planWeekDays(inicio)[5]
      for (let d = weekStart(inicio); d <= fin && dias.length < 36; d = addDays(d, 7)) dias.push(...planWeekDays(d))
      const van = planByDay(c.b, await listJobs(id), dias, c.hoy).filter((d) => d.day >= (l.vacio || !s(e, 'desde') ? c.hoy : inicio) && d.day <= fin)
      return arma([`Plan del taller del ${inicio < c.hoy ? c.hoy : inicio} al ${fin} (de hoy en adelante):`], van.map((d) => `${dia(d.day)}: ${d.entries.filter((x) => va(`${x.job.title} ${c.quien(x.job.contactId)}`)).map((x) => `${x.job.folio} ${une(txt(x.job.title, 80), c.quien(x.job.contactId))} [obra ${corto(x.job.id)}] ${x.hours} h`).join('; ') || (texto ? 'nada de eso' : 'libre')} (${d.hours} h en total${d.over ? ', SOBRECARGADO' : ''})`), Math.max(max, 6))
    }
    case 'notas': {
      const l = lapso(c, e), van = (await listNotes(id)).filter((n) => (!estado || (estado === 'libres') === (n.type === 'libre')) && (l.vacio || dentro(l, c.dia(n.updatedAt))) && va(`${noteTitle(n)} ${noteText(n)}`))
      return arma([`Notas${estado ? ` (${estado})` : ''}${con}${l.vacio ? '' : `, cambiadas ${l.dicho}`}: ${van.length}. Lo que dice cada una completa sale con «ver».`], van.map((n) => filaNota(c, n)), max)
    }
    case 'por_comprar': {
      const lista = await listShop(id), obras = await obrasDe(c, lista), cual = estado || 'pendientes', l = lapso(c, e)
      const de = cual === 'pendientes' ? pendingShop(lista) : cual === 'compradas' ? doneShop(lista) : [...pendingShop(lista), ...doneShop(lista)]
      const van = de.filter((x) => (l.vacio || dentro(l, c.dia(x.done ?? new Date(x.order).toISOString()))) && va(`${x.text} ${x.supplier ?? ''} ${obras.get(x.jobId ?? '') ?? ''}`))
      return arma([`Lista «Por comprar» (${cual})${con}${l.vacio ? '' : ` ${l.dicho}`}: ${van.length}. Es lo que apuntó la gente; lo que calcula la app para las obras es «material» con estado «comprar».`], van.map((x) => filaCompra(c, x, obras)), max)
    }
    case 'papelera': {
      c.pide('owner')
      const l = lapso(c, e), van = (await listTrash(id)).filter((x) => (l.vacio || dentro(l, c.dia(x.deletedAt))) && va(`${x.title} ${x.detail} ${trashKindName(x.kind)}`))
      return arma([`Papelera${con} (se guarda 30 días): ${van.length}.`], van.map((x) => `[${x.kind} ${corto(x.id)}] ${une(trashKindName(x.kind), txt(x.title), txt(x.detail), `borrado ${c.dia(x.deletedAt)}`)}`), max)
    }
  }
}

// ── sumar ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const DE = ['ventas', 'gastos', 'cobros', 'ganancia']
const AGRUPAR = ['', 'dia', 'mes', 'cliente', 'categoria']
type Pieza = { t: Pick<Transaction, 'amountCents' | 'contactId'> & { date: string }; grupo?: string }

async function sumar(c: Consulta, e: Entrada): Promise<string> {
  const de = s(e, 'de'), agrupar = plano(s(e, 'agrupar')), texto = s(e, 'texto'), id = c.b.id
  if (!DE.includes(de)) throw new Falla(`No sé sumar eso. Usa: ${DE.join(', ')}.`)
  if (!AGRUPAR.includes(agrupar)) throw new Falla('Solo se puede agrupar por dia, mes, cliente o categoria.')
  c.pide(...(de === 'ganancia' ? ['owner' as const] : de === 'gastos' ? ['balance' as const, 'expenses' as const] : ['balance' as const]))
  const l = lapso(c, e)
  if (de === 'ganancia' && (texto || agrupar === 'cliente')) return gananciaObras(c, l, texto, agrupar)
  if (agrupar === 'categoria' && de !== 'gastos') throw new Falla('Solo los gastos llevan categoría. Agrupa por dia, mes o cliente.')

  const [todas, abonosTodos] = await Promise.all([listTransactions(id, l.iso), listPayments(id, l.iso)])
  let rows = todas, abonos = abonosTodos
  if (texto) {
    const deAbonos = await movimientosDe(abonos), hay = await textosDe(c, [...new Map([...todas, ...deAbonos.values()].map((t) => [t.id, t])).values()])
    rows = todas.filter((t) => visible(c, t) && coincide(texto, hay.get(t.id) ?? ''))
    abonos = abonos.filter((p) => coincide(texto, `${hay.get(p.transactionId) ?? ''} ${c.quien(p.contactId)}`))
  }
  const caja = summarizeTransactions(rows, abonos), ventas = rows.filter((t) => t.type === 'sale'), gastos = rows.filter((t) => t.type === 'expense')
  const total = (x: { amountCents: number }[]) => x.reduce((n, t) => n + t.amountCents, 0), con = texto ? ` con «${txt(texto)}»` : ''
  const cobro = (p: Payment): Pieza => ({ t: p })
  let titulos: string[], piezas: Pieza[], sin: string
  if (de === 'ventas') {
    const fiado = ventas.filter((t) => t.status === 'credit')
    titulos = [`Ventas registradas${con} ${l.dicho}: ${c.dinero(total(ventas))} en ${ventas.length} ${ventas.length === 1 ? 'venta' : 'ventas'}${ventas.length ? ` (promedio ${c.dinero(Math.round(total(ventas) / ventas.length))})` : ''}.`, `Pagadas ${c.dinero(total(ventas) - total(fiado))}; fiadas ${c.dinero(total(fiado))}, aunque ya hayan abonado. Es lo vendido, no lo cobrado.`]
    piezas = ventas.map((t) => ({ t })); sin = 'Venta al público'
  } else if (de === 'gastos') {
    const cats = new Map((await listCategories(id, 'expense')).map((x) => [x.id, x.name]))
    titulos = [`Gastado${con} ${l.dicho}: ${c.dinero(caja.expenseCents)}. Es el dinero que salió, igual que en Balance.`, `Gastos registrados, con los que son a crédito: ${c.dinero(total(gastos))} en ${gastos.length} ${gastos.length === 1 ? 'gasto' : 'gastos'}.`, ...(agrupar ? ['Los grupos suman los gastos registrados.'] : [])]
    piezas = gastos.map((t) => ({ t, grupo: cats.get(t.categoryId ?? '') ?? 'Sin categoría' })); sin = 'Sin proveedor'
  } else {
    const entra = [...ventas.filter((t) => t.status === 'paid').map((t) => ({ t, m: t.paymentMethod })), ...abonos.filter((p) => p.direction === 'in').map((p) => ({ t: p, m: p.method }))]
    const por = new Map<PaymentMethod, number>()
    for (const x of entra) por.set(x.m, (por.get(x.m) ?? 0) + x.t.amountCents)
    piezas = [...ventas.filter((t) => t.status === 'paid').map((t): Pieza => ({ t })), ...abonos.filter((p) => p.direction === 'in').map(cobro)]; sin = 'Venta al público'
    titulos = [`Cobrado${con} ${l.dicho}: ${c.dinero(caja.incomeCents)}. Son ventas de contado y abonos, igual que en Balance.`, ...(por.size ? [`Por forma de pago: ${[...por].sort((a, b) => b[1] - a[1]).map(([m, n]) => `${metodo(m)} ${c.dinero(n)}`).join(', ')}.`] : [])]
  }
  if (de === 'ganancia') {
    const items: TransactionItem[] = ventas.length ? await db.txnItem.where('transactionId').anyOf(ventas.map((t) => t.id)).toArray() : []
    const obras = jobsProfitBetween(c.b, await listJobs(id), l.desde || '0000-00-00', l.hasta || '9999-99-99')
    titulos = [
      `Cobrado menos gastado ${l.dicho}: ${c.dinero(caja.profitCents)} (cobrado ${c.dinero(caja.incomeCents)}, gastado ${c.dinero(caja.expenseCents)}), igual que en Balance.`,
      ...(obras ? [`Aparte, la ganancia de las ${obras.count} obras que se empezaron en esos días: ${obras.auto ? 'unos ' : ''}${c.dinero(obras.profitCents)}. No se suman las dos.`] : []),
      ...(items.some((i) => i.productId) ? [`Ganancia de los productos del inventario vendidos: ${c.dinero(saleProfit(items))}.`] : []),
    ]
    piezas.push(...[...gastos.filter((t) => t.status === 'paid'), ...abonos.filter((p) => p.direction === 'out')].map((t): Pieza => ({ t: { amountCents: -t.amountCents, contactId: t.contactId, date: t.date } })))
  }
  if (texto && piezas.length) {
    const quienes = [...new Set(piezas.map((x) => c.quien(x.t.contactId)).filter(Boolean))]
    if (quienes.length) titulos.push(`Entran cuentas de: ${quienes.slice(0, 10).join(', ')}${quienes.length > 10 ? ` y ${quienes.length - 10} más` : ''}.`)
  }
  return arma(titulos, agrupar ? await grupos(c, piezas, agrupar, sin) : [], limiteDe(e, 50))
}

async function grupos(c: Consulta, piezas: Pieza[], agrupar: string, sin: string): Promise<string[]> {
  if (agrupar === 'cliente') {
    const contactos = new Map((await db.contact.bulkGet([...new Set(piezas.flatMap((x) => (x.t.contactId ? [x.t.contactId] : [])))])).flatMap((x) => (x ? [[x.id, x] as const] : [])))
    return rankPeople(piezas.map((x) => x.t as Transaction), contactos, sin, 1000).map((p) => `${une(txt(p.name, 80), c.dinero(p.totalCents), `${p.count} ${p.count === 1 ? 'vez' : 'veces'}`)}`)
  }
  const por = new Map<string, { cents: number; n: number }>()
  for (const x of piezas) {
    const d = c.dia(x.t.date), k = agrupar === 'dia' ? d : agrupar === 'mes' ? d.slice(0, 7) : (x.grupo ?? ''), g = por.get(k) ?? { cents: 0, n: 0 }
    por.set(k, { cents: g.cents + x.t.amountCents, n: g.n + 1 })
  }
  return [...por].sort((a, b) => (agrupar === 'categoria' ? b[1].cents - a[1].cents : a[0].localeCompare(b[0]))).map(([k, g]) => une(agrupar === 'dia' ? dia(k) : txt(k, 80), c.dinero(g.cents), `${g.n}`.concat(g.n === 1 ? ' movimiento' : ' movimientos')))
}

/** Lo que dejan las obras que tienen que ver con el texto (o todas, por cliente), según el día en que se empezaron. */
async function gananciaObras(c: Consulta, l: Lapso, texto: string, agrupar: string): Promise<string> {
  const van = (await listJobs(c.b.id)).filter((j) => (l.vacio || dentro(l, c.dia(j.job.startedAt))) && (!texto || coincide(texto, `${j.folio} ${j.title} ${j.hint ?? ''} ${c.quien(j.contactId)}`)))
    .sort((a, b) => b.job.startedAt.localeCompare(a.job.startedAt)).map((j) => ({ j, p: jobProfit(c.b, j) }))
  const total = van.reduce((n, x) => n + x.p.profitCents, 0), aprox = van.some((x) => x.p.auto)
  const titulo = `Ganancia de las obras${texto ? ` con «${txt(texto)}»` : ''} que se empezaron ${l.dicho}: ${aprox ? 'unos ' : ''}${c.dinero(total)} en ${van.length} ${van.length === 1 ? 'obra' : 'obras'}${aprox ? ' (parte del costo es calculado)' : ''}.`
  if (agrupar !== 'cliente') return arma([titulo], van.map(({ j, p }) => `${filaObra(c, j)} · ${p.auto ? 'ganancia aproximada' : 'ganancia'} ${c.dinero(p.profitCents)}`))
  const por = new Map<string, number>()
  for (const { j, p } of van) { const k = c.quien(j.contactId) || 'Sin cliente'; por.set(k, (por.get(k) ?? 0) + p.profitCents) }
  return arma([titulo], [...por].sort((a, b) => b[1] - a[1]).map(([k, n]) => une(k, c.dinero(n))))
}

// ── cortes ──────────────────────────────────────────────────────────────────────────────────────────────────────────

async function cortes(c: Consulta, e: Entrada): Promise<string> {
  const ref = s(e, 'obra_id'), id = c.b.id
  if (!ref) throw new Falla('Falta decir de qué obra.')
  const quotes = await listQuotes(id), jobs = await listJobs(id, quotes), h = resolverObra(ref, jobs, c.nombres)
  // También una cotización que todavía no es obra.
  const j = h.ok === 'ninguno' ? undefined : uno(h, 'obra', (x) => filaObra(c, x))
  const q = j ? j.quote : halla(ref, quotes.filter((x) => !x.job), 'obra', (x) => `${c.quien(x.contactId)} ${x.title}`, (x) => filaCoti(c, x))
  const titulo = j ? j.hint ?? j.title : q!.title, d = shopData(q, c.b, j?.job, titulo), cabeza = j ? filaObra(c, j) : filaCoti(c, q!)
  if (!d.pieces.length) return arma([cabeza, 'No tiene medidas ni despiece todavía. Se ponen en la obra, en Piezas.'], [])
  const units = shopUnits(q, c.b, j?.job, titulo)
  let u = 0
  const piezas = d.pieces.map((p) => {
    const suyas = units.slice(u, (u += p.q)), hechas = j ? suyas.filter((x) => stateOf(j.job, x.no) >= 1).length : 0
    return une(`${suyas[0]?.code ?? ''} ${txt(p.n, 80)}: ${cantidad(p.q, 'piezas')} de ${p.l} × ${p.a} mm`.trim(), p.mdf ? 'fondo de 3 mm' : p.mat && `${txt(p.mat.t, 40)} de ${p.mat.esp} mm`, !p.mdf && `cantos: ${edgeText(p.e)}`, hechas > 0 && `cortadas ${hechas}`)
  })
  let hojas: string[] = []
  try {
    const { sheets, tooBig } = cutPlan(q, c.b, j?.job, titulo), por = new Map<string, { n: number; uso: number }>()
    for (const x of sheets) { const k = `${tipoDeHoja(x)} ${x.l} × ${x.a} mm${x.offcut ? ' (retazo)' : ''}`, g = por.get(k) ?? { n: 0, uso: 0 }; por.set(k, { n: g.n + 1, uso: g.uso + x.usedPct }) }
    hojas = [`Hojas: ${[...por].map(([k, g]) => `${g.n} de ${txt(k, 80)}, aprovechadas ${Math.round(g.uso / g.n)} %`).join('; ') || 'ninguna'}.`, ...(tooBig.length ? [`OJO, no caben en la hoja: ${tooBig.slice(0, 6).map((x) => `${txt(x.name, 60)} ${x.l} × ${x.a}`).join('; ')}.`] : [])]
  } catch { hojas = ['No se pudo calcular cuántas hojas lleva. Ábrela en el Taller.'] }
  let lleva: string[] = []
  try { lleva = (j ? jobItems(j, c.b) : quoteItems(q!, c.b)).map((m) => `${pedido(m.qty, txt(m.unit, 30), txt(m.name, 80))}${m.est ? ' (aproximado)' : ''}`) } catch { /* cotización vieja o incompleta: van solo las piezas */ }
  const cortadas = j ? units.filter((x) => stateOf(j.job, x.no) >= 1).length : 0
  return arma([
    cabeza,
    d.source === 'guardado' ? 'Piezas corregidas y guardadas por el dueño.' : d.source === 'medidas' ? 'Piezas calculadas con las medidas de la cotización.' : `OJO: la obra no trae medidas. Es un despiece de muestra (${txt(d.from, 100)}) con medidas normales; hay que revisarlo antes de cortar.`,
    `Son ${units.length} piezas${j ? `, ${cortadas} ya cortadas` : ''}. Medidas en largo × ancho.`, ...hojas,
    ...(lleva.length ? [`Material que lleva: ${lleva.join('; ')}.`] : []),
  ], piezas)
}

// ── precios ─────────────────────────────────────────────────────────────────────────────────────────────────────────

async function preciosDe(c: Consulta, e: Entrada): Promise<string> {
  const texto = s(e, 'texto'), id = c.b.id
  if (!palabras(texto).length) throw new Falla('Falta decir de qué quieres el precio.')
  const va = (hay: string) => coincide(texto, hay)
  const [muebles, productos, jobs, quotes] = await Promise.all([mueblesQueCotizar(c.b, texto, 5).catch(() => []), listProducts(id), listJobs(id), listQuotes(id)])
  const mats = c.puede('inventory') ? listMaterials(c.b).filter((m) => va(m.name)) : [], linea = leadPricesOf(c.b)
  const antes = [...jobs.filter((j) => va(`${j.title} ${j.hint ?? ''} ${c.quien(j.contactId)}`)).map((j) => ({ f: j.job.startedAt, l: filaObra(c, j) })), ...quotes.filter((q) => !q.job && va(`${q.title} ${c.quien(q.contactId)}`)).map((q) => ({ f: q.createdAt, l: filaCoti(c, q) }))].sort((a, b) => b.f.localeCompare(a.f))
  const filas = [
    ...productos.filter((p) => va(`${p.name} ${p.description ?? ''}`)).slice(0, 10).map((p) => `En el inventario: ${filaProducto(c, p)}`),
    ...muebles.map((m) => `El Cotizador lo da en: ${txt(m.title)} ${txt(m.detail)}`),
    ...LEAD_TYPES.filter(([, n]) => va(n)).map(([k, n]) => `En el cotizador en línea: ${n.replace(/ \(.*\)/, '')} a ${c.dinero(linea[k])} el metro`),
    ...mats.slice(0, 12).map((m) => `Material: ${filaMaterial(c, m)}`),
    ...priceRises(mats).map((r) => `Subió ${txt(r.material.name)} con ${txt(r.supplier, 60)}: de ${c.dinero(r.fromCents)} a ${c.dinero(r.toCents)} (${r.pct} %)`),
    ...(c.duenio ? quoterSettings(c.b).mats.filter((m) => va(m.n)).map((m) => `En los costos del Cotizador: ${txt(m.n)} a ${c.dinero(Math.round(m.hoja * 100))} la hoja`) : []),
    ...antes.slice(0, 8).map((x) => `Antes: ${x.l}`),
  ]
  return arma([filas.length ? `Precios con «${txt(texto)}»:` : `No encontré precios con «${txt(texto)}».`, ...(antes.length > 8 ? [`Hay ${antes.length} obras y cotizaciones parecidas; van las 8 más recientes.`] : [])], filas)
}

// ── Entrada ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const LECTURAS: Record<string, (c: Consulta, e: Entrada) => Promise<string>> = { buscar, ver, listar, sumar, cortes, precios: preciosDe }
/** Las que solo leen: el ciclo las puede correr en paralelo. */
export const LEE = Object.keys(LECTURAS)

/** Lo que no debe salir ni por accidente, tal como está guardado en el negocio. */
const secretos = (b: Business) => [b.payInfo?.clabe, b.payInfo?.link, b.leadToken, b.galleryToken].filter((x): x is string => !!x && x.length >= 6)

/** Contesta una consulta del asistente con lo que hay en el teléfono. Nunca lanza: si algo falla, lo dice. */
export async function leer(business: Business, actor: Actor, name: string, input: unknown): Promise<Leido> {
  const lee = Object.hasOwn(LECTURAS, name) ? LECTURAS[name] : undefined
  if (!lee) return { content: `Esa consulta no existe. Usa: ${LEE.join(', ')}.`, is_error: true }
  try {
    const c = await abre(business, actor)
    let content = await lee(c, input && typeof input === 'object' && !Array.isArray(input) ? (input as Entrada) : {})
    for (const x of secretos(c.b)) content = content.replaceAll(x, OCULTO)
    return { content }
  } catch (err) {
    if (err instanceof Falla) return { content: err.datos.length ? `${err.message}\n${arma([], err.datos)}` : err.message, is_error: true }
    return { content: 'No se pudo leer eso en este teléfono. Intenta otra vez o ábrelo en su pantalla.', is_error: true }
  }
}
