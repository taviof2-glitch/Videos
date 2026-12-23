// Resumen del negocio para el asistente: lo mismo que se ve en la app, en texto corto. Sale de los datos del aparato.
import { balanceForRange } from './balance'
import { listContacts } from './contacts'
import { addDays, cuando, dayKey, formatDayLong, isValidDayKey, monthStart, periodRange } from './dates'
import { debtSummary } from './debts'
import { fixedMonth } from './fixed'
import { isDelivered, isLate, listJobs, STAGE_LABEL } from './jobs'
import { isLow, listMaterials } from './materials'
import { METHOD_LABEL } from './methods'
import { formatMoney } from './money'
import { corta, sinPrivado } from './privado'
import { roundQty } from './quantity'
import { listOrders } from './orders'
import { moreContext } from './assistantMore'
import { listProducts } from './products'
import { listQuotes, quoteState } from './quotes'
import { listCategories } from './categories'
import { createContact } from './contacts'
import { createProduct } from './products'
import { createSale } from './transactions'
import { startJob } from './jobs'
import { aplicarCambios, cambiosDe, claveDe, clavesCortas, fichaDeForm, formInicial, leerFicha, resolverFicha, valoresDe, type FichaAviso } from './ficha'
import { learnKey } from './priceLearning'
import { conDicho, NUEVO, quien, resolverCon } from './resolve'
import { displayName, itemKey, lineOf, quoterSettings, type QLine, type QuoterForm } from './quoter'
import { esOtroCliente, type QuoteInbox, type Sobre } from './quoteInbox'
import { can, SOLO_OWNER, type Actor } from './team'
import type { Business, Contact, PaymentMethod, Product, Transaction } from './types'

const MAX_ROWS = 15
const STATE_TEXT: Record<string, string> = { pending: 'vigente', expiring: 'por vencer', expired: 'vencida' }

/** Lista corta: si hay más renglones de los que caben, lo dice. */
function rows(title: string, items: string[]): string[] {
  if (!items.length) return [`${title}: ninguno.`]
  const more = items.length > MAX_ROWS ? [`  (y ${items.length - MAX_ROWS} más que no caben aquí)`] : []
  return [`${title} (${items.length}):`, ...items.slice(0, MAX_ROWS).map((i) => `  - ${i}`), ...more]
}

/**
 * Para gastar menos: de clientes, proveedores y productos solo van los que se mencionan en la conversación
 * (por alguna palabra de su nombre) y los más recientes; el resto se cuenta pero no se manda.
 */
export function relevant<T extends { name: string; updatedAt?: string }>(list: T[], query: string, recent = RECENT): { shown: T[]; more: number } {
  const q = ` ${norm(query)} `
  const hit = (n: string) => norm(n).split(/[^a-z0-9]+/).some((w) => w.length >= 3 && q.includes(w))
  const mentioned = query ? list.filter((x) => hit(x.name)) : []
  const latest = [...list].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')).filter((x) => !mentioned.includes(x)).slice(0, Math.max(0, recent - mentioned.length))
  const shown = [...mentioned.slice(0, LIST_MAX), ...latest]
  return { shown, more: list.length - shown.length }
}
const RECENT = 15

const NOTA_MAX = 240
/** Las notas nuevas se agregan al final: van las últimas que quepan, y si falta algo de antes se nota con «…». */
export function notaReciente(note: string): string {
  const renglones = note.split('\n').map(sinPrivado).filter(Boolean)
  let out = ''
  while (renglones.length) {
    const con = [renglones.at(-1)!, out].filter(Boolean).join(' / ')
    if (con.length > NOTA_MAX) return out ? `… ${out}` : `${corta(con, NOTA_MAX)}…`
    out = con
    renglones.pop()
  }
  return out
}

/**
 * `query`: lo que se ha dicho en la conversación, para mandar solo los clientes y productos que vienen al caso.
 * `actor`: quién pregunta. Lo que no puede ver en sus pantallas no va (lo mismo que cuida `assistantRead.ts`).
 */
export async function businessContext(business: Business, today: string, query = '', actor: Actor = SOLO_OWNER): Promise<string> {
  const gastos = can(actor, 'expenses'), inventario = can(actor, 'inventory')
  const money = (c: number) => formatMoney(c, business.currency)
  const tz = business.timezone
  const lastMonth = addDays(monthStart(today), -1)
  const [day, month, prev, receivable, payable, jobs, quotes, fixed, orders, restock, customers, products, suppliers, categories] = await Promise.all([
    balanceForRange(business.id, periodRange('day', today, tz)),
    balanceForRange(business.id, periodRange('month', today, tz)),
    balanceForRange(business.id, periodRange('month', lastMonth, tz)),
    debtSummary(business.id, 'receivable', today),
    debtSummary(business.id, 'payable', today),
    listJobs(business.id),
    listQuotes(business.id),
    fixedMonth(business, today, today),
    listOrders(business.id),
    listProducts(business.id, { onlyRestock: true }),
    listContacts(business.id, 'customer'),
    listProducts(business.id),
    listContacts(business.id, 'supplier'),
    listCategories(business.id, 'expense'),
  ])
  const name = new Map(customers.map((c) => [c.id, sinPrivado(c.name)]))
  const who = (id: string) => name.get(id) ?? 'cliente sin nombre'
  const bal = (label: string, b: typeof day) => `${label}: cobrado ${money(b.incomeCents)} (${b.salesCount} ventas registradas, contando las de crédito)${gastos ? `, gastos pagados ${money(b.expenseCents)} (${b.expenseCount} gastos), balance ${money(b.profitCents)}` : ''}.`
  const debt = (d: (typeof receivable)['debtors'][number]) => `${sinPrivado(d.contact.name)}: ${money(d.balanceCents)}${d.overdueCents ? ` (vencido ${money(d.overdueCents)})` : ''}${d.nextDue ? `, fecha límite ${d.nextDue}` : ''}`
  const active = jobs.filter((x) => x.job.stage !== 'liquidado')
  const open = quotes.filter((q) => q.status === 'pending' && !q.job)
  const low = listMaterials(business).filter(isLow)
  const more = await moreContext(business, today, { jobs, quotes, orders, customers, actor })
  return [
    `Negocio: ${sinPrivado(business.name)}. Hoy es ${today}. Montos en ${business.currency}.`,
    'El balance cuenta lo cobrado y lo pagado; las ventas a crédito cuentan cuando se cobran.',
    '',
    bal('Hoy', day),
    bal('Este mes', month),
    bal('Mes pasado', prev),
    '',
    `Clientes que deben: total ${money(receivable.totalCents)}, vencido ${money(receivable.overdueCents)}.`,
    ...rows('Clientes con saldo', receivable.debtors.map(debt)),
    ...(gastos ? [
      `Lo que el negocio debe a proveedores: total ${money(payable.totalCents)}, vencido ${money(payable.overdueCents)}.`,
      ...rows('Proveedores con saldo', payable.debtors.map(debt)),
    ] : []),
    '',
    ...rows('Obras en curso', active.map((x) => {
      const j = x.job
      const flags = [isLate(j, today) ? 'ATRASADA' : '', isDelivered(j) ? 'entregada sin liquidar' : ''].filter(Boolean).join(', ')
      return `${x.folio} ${sinPrivado(x.title)}${x.quote?.color ? ` (color ${sinPrivado(x.quote.color)})` : ''} — ${who(x.contactId ?? '')}: etapa «${STAGE_LABEL[j.stage]}», entrega ${j.deliveryDate ?? 'sin fecha'}, total ${money(x.totalCents)}, falta cobrar ${money(x.balanceCents)}${flags ? ` [${flags}]` : ''}${j.note?.trim() ? `. Nota: ${notaReciente(j.note)}` : ''}`
    })),
    '',
    ...rows('Cotizaciones sin cerrar', open.map((q) => `#${q.number} ${sinPrivado(q.title)} — ${who(q.contactId)}: ${money(q.totalCents)}, ${STATE_TEXT[quoteState(q, today)] ?? ''} hasta ${q.validUntil}`)),
    '',
    ...(gastos ? [`Pagos del taller este mes: se esperan ${money(fixed.expectedCents)}, pagado ${money(fixed.paidCents)}, falta ${money(fixed.remainingCents)}.`,
    ...rows('Pagos del taller', fixed.rows.filter((r) => r.state !== 'no-toca').map((r) => `${sinPrivado(r.payment.name)}: ${money(r.payment.amountCents)}, ${r.state}${r.state !== 'pagado' ? `, falta ${money(r.remainingCents)}` : ''}`))] : []),
    '',
    ...(inventario ? rows('Material del taller por comprar', low.map((m) => `${sinPrivado(m.name)}: quedan ${m.stock} ${m.unit} (mínimo ${m.min})`)) : []),
    `Productos del inventario por reabastecer: ${restock.length}.`,
    ...more,
    '',
    'Para preparar ventas (id corto entre corchetes):',
    ...(() => {
      const s = relevant(suppliers, query, 8)
      const [clientes, productos] = paraVender(business, customers, products, query)
      return [
        clientes,
        ...(gastos ? [
          `Proveedores: ${s.shown.map((x) => `${sinPrivado(x.name)} [${shortId(x.id)}]`).join('; ') || 'ninguno'}${hayMas(s.more)}`,
          `Categorías de gasto: ${categories.map((x) => sinPrivado(x.name)).join(', ') || 'ninguna'}`,
        ] : []),
        productos,
      ]
    })(),
  ].join('\n')
}

const hayMas = (n: number) => (n > 0 ? ` (y ${n} más que no se mencionan; si piden otro, búscalo por su nombre exacto o trátalo como nuevo)` : '')
/** Los renglones de clientes y de productos con su id corto. */
function paraVender(business: Business, customers: Contact[], products: Product[], query: string): [string, string] {
  const c = relevant(customers, query), p = relevant(products, query)
  return [
    `Clientes: ${c.shown.map((x) => `${sinPrivado(x.name)} [${shortId(x.id)}]`).join('; ') || 'ninguno'}${hayMas(c.more)}`,
    `Productos: ${p.shown.map((x) => `${sinPrivado(x.name)} ${formatMoney(x.priceCents, business.currency)}${x.madeToOrder ? ' sobre pedido' : ''} [${shortId(x.id)}]`).join('; ') || 'ninguno'}${hayMas(p.more)}`,
  ]
}

/**
 * Lo que hace falta para dictar una venta, y nada más: esa pantalla también la usa quien no tiene permiso de ver el balance,
 * así que aquí no van balances, deudas, gastos ni proveedores.
 */
export async function saleContext(business: Business, today: string, query = ''): Promise<string> {
  const [customers, products] = await Promise.all([listContacts(business.id, 'customer'), listProducts(business.id)])
  return [
    `Negocio: ${sinPrivado(business.name)}. Hoy es ${today}. Montos en ${business.currency}.`,
    'Esta pantalla solo registra ventas. Si preguntan otra cosa, di que aquí solo se registran ventas.',
    '',
    'Para preparar ventas (id corto entre corchetes):',
    ...paraVender(business, customers, products, query),
  ].join('\n')
}

const LIST_MAX = 100
const shortId = (id: string) => id.slice(0, 8)

/** La venta que preparó el asistente (lo que manda su herramienta proponer_venta). */
export type SaleAction = {
  type: 'venta'
  cliente: string
  cliente_id: string
  telefono: string
  productos: { nombre: string; producto_id: string; cantidad: number; precio: number; medidas: string }[]
  pago: 'contado' | 'fiado'
  metodo: 'efectivo' | 'transferencia' | 'tarjeta' | 'otro'
  anticipo: number
  encargo: boolean
  /** Día en que se vendió; sin él, hoy. */
  fecha?: string
  /** Día límite para pagar una venta fiada. */
  vence?: string
}

const METHOD: Record<SaleAction['metodo'], PaymentMethod> = { efectivo: 'cash', transferencia: 'transfer', tarjeta: 'card', otro: 'other' }
const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase()

/** Lo que se va a hacer, ya resuelto contra los datos: qué cliente y productos existen y cuáles se crean. */
export type SalePlan = {
  contact?: Contact
  /** El nombre como se dijo, si no es igual al guardado. */
  dicho?: string
  /** Puede ser más de un cliente: se pone el `id` escogido en `cliente_id` y se vuelve a preparar. Así no se puede guardar. */
  escoger?: { title: string; opciones: { id: string; label: string }[] }
  newContact?: string
  lines: { product?: Product; newProduct?: { name: string; description: string }; quantity: number; priceCents: number }[]
  totalCents: number
  credit: boolean
  advanceCents: number
  method: PaymentMethod
  asJob: boolean
  /** Solo si no fue hoy: el momento que se guarda y el día. */
  date?: string
  day?: string
  dueDate?: string
}

export async function planSale(business: Business, a: SaleAction): Promise<SalePlan> {
  const [customers, products] = await Promise.all([listContacts(business.id, 'customer'), listProducts(business.id)])
  const name = a.cliente.trim()
  // La misma regla que las demás acciones: con duda se pregunta, para no cobrarle a otra persona.
  const h = a.cliente_id === NUEVO ? undefined : resolverCon(a.cliente_id, name, customers)
  const contact = h?.ok === 'uno' ? h.item : undefined
  // La misma cantidad que se guarda (3 decimales), para que el total de la tarjeta sea el que se cobra.
  const lines = a.productos.map((p) => ({ ...p, cantidad: roundQty(p.cantidad) })).filter((p) => p.cantidad > 0).map((p) => {
    const product = (p.producto_id && products.find((x) => x.id.startsWith(p.producto_id))) || products.find((x) => norm(x.name) === norm(p.nombre))
    const priceCents = Math.round(Math.max(0, p.precio) * 100)
    return product ? { product, quantity: p.cantidad, priceCents } : { newProduct: { name: p.nombre.trim() || 'Producto', description: p.medidas.trim() }, quantity: p.cantidad, priceCents }
  })
  if (!lines.length) throw new Error('La venta no trae productos.')
  const totalCents = lines.reduce((s, l) => s + Math.round(l.quantity * l.priceCents), 0)
  const credit = a.pago === 'fiado'
  if (credit && !contact && !name) throw new Error('Una venta fiada necesita cliente.')
  const today = dayKey(Date.now(), business.timezone), date = cuando(a.fecha, today, business.timezone), dueDate = a.vence?.trim() || undefined
  if (dueDate && !credit) throw new Error('Solo una venta fiada lleva fecha para pagar.')
  if (dueDate && !isValidDayKey(dueDate)) throw new Error('No entendí la fecha para pagar.')
  if (dueDate && dueDate < (date ? a.fecha!.trim() : today)) throw new Error('La fecha para pagar no puede ser antes de la venta.')
  return {
    ...(h?.ok === 'varios' && { escoger: { title: name ? `¿Cuál es «${name}»?` : '¿Qué cliente es?', opciones: [...h.items.slice(0, 8).map((c) => ({ id: c.id, label: quien(c) })), ...(name ? [{ id: NUEVO, label: `Es nuevo: ${name}` }] : [])] } }),
    ...(contact ? { contact, ...(conDicho(contact.name, name) !== contact.name && { dicho: name }) } : name ? { newContact: name } : {}),
    lines, totalCents, credit, advanceCents: credit ? Math.min(totalCents, Math.round(Math.max(0, a.anticipo) * 100)) : 0, method: METHOD[a.metodo] ?? 'cash', asJob: a.encargo,
    ...(date && { date, day: a.fecha!.trim() }), ...(dueDate && { dueDate }),
  }
}

/** Guarda la venta ya confirmada: crea el cliente y los productos nuevos (sobre pedido), la venta, el anticipo y la obra si es encargo. */
export async function executeSale(business: Business, a: SaleAction): Promise<Transaction> {
  const plan = await planSale(business, a)
  if (plan.escoger) throw new Error('Primero escoge de qué cliente es la venta.')
  const contact = plan.contact ?? (plan.newContact ? await createContact(business.id, 'customer', { name: plan.newContact, phone: a.telefono.replace(/[^\d+]/g, '') }) : undefined)
  const items = []
  for (const l of plan.lines) {
    const product = l.product ?? (await createProduct(business.id, { name: l.newProduct!.name, priceCents: l.priceCents, madeToOrder: true, ...(l.newProduct!.description && { description: l.newProduct!.description }) }))
    items.push({ productId: product.id, quantity: l.quantity, unitPriceCents: l.priceCents })
  }
  const sale = await createSale(business.id, { items, contactId: contact?.id, credit: plan.credit, paymentMethod: plan.method, date: plan.date, ...(plan.credit && { advanceCents: plan.advanceCents, dueDate: plan.dueDate }) })
  if (plan.asJob) await startJob(sale.id)
  return sale
}

/** Los días de la venta que no son lo normal: si no fue hoy y para cuándo paga. */
export const saleDays = (p: SalePlan): string[] => [...(p.day ? [`Fecha: ${formatDayLong(p.day)}`] : []), ...(p.dueDate ? [`Para pagar a más tardar: ${formatDayLong(p.dueDate)}`] : [])]

/** Cómo paga: de contado o fiado, con qué, y si se sigue en Obras. */
export function salePay(p: SalePlan, currency: string): string {
  const con = ` (${METHOD_LABEL[p.method].toLowerCase()})`
  return `${p.credit ? `Fiado${p.advanceCents ? `, con anticipo de ${formatMoney(p.advanceCents, currency)}${con}` : ''}` : `De contado${con}`}${p.asJob ? ', se sigue en Obras' : ''}`
}

/** Los renglones de la tarjeta de venta, para leerla en voz alta. */
export function saleLines(p: SalePlan, currency: string): string[] {
  const money = (c: number) => formatMoney(c, currency)
  return [
    p.contact ? `Cliente: ${conDicho(p.contact.name, p.dicho ?? '')}` : p.newContact ? `Cliente nuevo: ${p.newContact}` : 'Sin cliente',
    ...p.lines.map((l) => `${l.quantity} × ${l.product?.name ?? `${l.newProduct!.name}, producto nuevo`}: ${money(Math.round(l.quantity * l.priceCents))}`),
    `Total: ${money(p.totalCents)}`,
    salePay(p, currency),
    ...saleDays(p),
  ]
}

/** Resumen corto de la venta propuesta (queda en la conversación para que el asistente sepa qué propuso). */
export function saleSummary(a: SaleAction): string {
  return `${a.cliente || 'sin cliente'}; ${a.productos.map((p) => `${p.cantidad} × ${p.nombre}${p.medidas ? ` (${p.medidas})` : ''} a $${p.precio}`).join(', ')}; ${a.pago}${a.anticipo ? `, anticipo $${a.anticipo}` : ''}${a.encargo ? ', encargo' : ''}`
}

// ---------------------------------------------------------------------------------------------------------------------
// «Cotiza un buró de 50»: de lo que entendió el asistente a un mueble con precio para el Cotizador

const sinAcento = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
/** Solo quiere saber cuánto cuesta: se le dice, sin cambiarlo de pantalla. */
export const soloPregunta = (q: string) => /\b(cuanto|que precio|en cuanto)\b.*\b(cuesta|cuestan|sale|salen|vale|valen|cobro|cobrar|costaria|saldria|seria|precio)\b/.test(sinAcento(q)) && !/\b(cotiza|cotizame|cotizale|cotizacion|hazme|hazle|arma|armame|agrega|agregale)\b/.test(sinAcento(q))
/** Pidió además guardar o mandar: eso siempre lo confirma él, así que no se le mueve la pantalla. */
export const pideGuardarOMandar = (q: string) => /\b(guarda|guardala|guardalo|guardame|manda|mandala|mandalo|mandale|mandame|mandaselo|mandasela|envia|enviala|envialo|enviale|enviaselo|enviasela|registra|registrala)\b/.test(sinAcento(q))

/** Las claves con que el asistente dice qué mueble es; van en el resumen, que se queda en caché. */
export const clavesParaCotizar = (business: Business) => `\nClaves para cotizar (clave=nombre: campos; [0/1] es no/sí):\n${clavesCortas(business)}`

/** Lo que hay en el Cotizador, para «el mismo pero de 2.60». Vacío si no hay nada. */
export function textoEnPantalla(business: Business, form: QuoterForm | undefined, cliente = '', lines: QLine[] = []): string {
  if (!form) return ''
  // Cada producto con su número: así «al buró ponle 60» dice a cuál y no se le cambia al de pantalla.
  const otros = lines.slice(0, 10).map((l, i) => `${i + 1}: ${corta((esProducto(l.form) ? `${sinPrivado(l.name)}, cantidad ${l.q}` : fichaDeForm(l.form, business)).replace(/\n/g, ', '), 200)}`)
  return corta([`0 (en pantalla): ${fichaDeForm(form, business)}`, ...(cliente.trim() ? [`Cliente: ${sinPrivado(cliente)}`] : []), ...(otros.length ? ['Otros productos de esta cotización, con su número:', ...otros] : [])].join('\n'), 2900)
}
/** Un producto del inventario: tiene su precio de venta y no se le cambian medidas. */
const esProducto = (f: QuoterForm) => f.type === 'otro' && !f.base && !f.serv && !f.parts?.length && !f.xmat && !f.xhrs

/** Lo demás que hay en el Cotizador además del mueble en pantalla. `lines`: los otros productos, en el orden en que se numeran. */
/** Un precio como se dice: con IVA si la cotización lo lleva, para que sea el mismo que sale en el Cotizador. */
export const precioDicho = (cents: number, currency: string, iva = 0) => `${formatMoney(cents, currency)}${iva > 0 ? ` más IVA: ${formatMoney(Math.round(cents * (1 + iva / 100)), currency)}` : ''}`
export type EnCotizador = { /** % de IVA que lleva la cotización en pantalla. */ iva?: number; /** Lo que suman hoy sus productos, sin IVA. Falta si no hay nada armado. */ sumaCents?: number; lines?: QLine[]; cliente?: string; quoteId?: string; mine?: { key: string; cents: number } }

/** ¿Este trabajo es del mueble que nombró? El mismo mueble puede ir por medidas o con despiece exacto. */
const esDe = (f: QuoterForm, clave: string, business: Business) => { const k = (claveDe(clave, business) ?? clave).replace(/^cot_/, ''); return valoresDe(f, business)?.clave.replace(/^cot_/, '') === k }

export type Cotizado = {
  /** Lo que se pone en el Cotizador; no viene si no se reconoció nada. */
  inbox?: Omit<QuoteInbox, 'v' | 'id' | 'at'>
  /** Se abre solo, o se queda como tarjeta en el chat. */
  abrir: boolean; lines: string[]; precioCents: number; texto: string
  /** Lo que se dice si al final no entró al Cotizador (sin «Agregué»). */
  sinAbrir?: string
}

/** Resuelve lo que mandó el asistente. El precio sale siempre del cálculo de la app. `form`: lo que hay en pantalla; `hay`: lo demás de esa cotización. */
export async function prepararCotizacion(business: Business, raw: unknown, pregunta: string, form?: QuoterForm, hay: EnCotizador = {}): Promise<Cotizado | undefined> {
  const { ficha, avisos: leidos } = leerFicha(raw)
  if (ficha.accion === 'no_es_cotizacion' && !ficha.muebles.length) return undefined
  const money = (c: number) => formatMoney(c, business.currency)
  const { cfg, types, mats, over } = quoterSettings(business)
  const tarjeta = ficha.accion === 'preguntar_precio' || soloPregunta(pregunta) || pideGuardarOMandar(pregunta)
  const sinDireccion = (a: FichaAviso[]): FichaAviso[] => (ficha.cliente.direccion ? [...a, { mueble: 0, nivel: 'info', texto: `Dirección: ${ficha.cliente.direccion}` }] : a)
  const di = (s: string) => s.replace(/[.\s]+$/, '')

  const lines = hay.lines ?? [], cliente = hay.cliente ?? ''
  // El flete va en un solo producto de la cotización: de ahí sale la distancia de la obra.
  const kmObra = form && (form.km > 0 ? form.km : lines.find((l) => l.form.km > 0)?.form.km ?? 0)
  const sobre: Sobre | undefined = form && { key: itemKey(form), cliente, ...(hay.quoteId && { quoteId: hay.quoteId }), ...(kmObra && { km: kmObra }) }
  // Una cotización para otra persona empieza sin IVA.
  const conIva = (cents: number, otro = false) => precioDicho(cents, business.currency, otro ? 0 : hay.iva)
  const nombreDe = (g: QuoterForm) => displayName(types, g, cfg)
  const nada = (texto: string): Cotizado => ({ abrir: false, lines: [texto], precioCents: 0, texto })
  let cambiaPorOtro = false
  if (ficha.accion === 'cambiar') {
    if (!form && !ficha.muebles.length) return { abrir: false, lines: ['No hay ningún mueble en el Cotizador para cambiar. Dime cuál quieres cotizar y sus medidas.'], precioCents: 0, texto: 'No hay ningún mueble en el Cotizador para cambiar. Dime cuál cotizo.' }
    const todos = cambiosDe(ficha), pide = ficha.muebles[0]?.clave
    const paraOtro = esOtroCliente(cliente, ficha.cliente.nombre)
    const k = pide && claveDe(pide, business), deEse = k ? formInicial(k, business) : undefined
    if (form && !todos.length && ficha.cliente.nombre && (!pide || esDe(form, pide, business))) {
      // «La misma pero para Beto»: con otro cliente es otra cotización, con todo lo que lleva esta.
      if (!paraOtro && cliente.trim()) return nada(`Esa cotización ya es de ${cliente.trim()}.`)
      const nuevo = { ...form, ...(ficha.cliente.km !== undefined && { km: ficha.cliente.km }) }
      const line = lineOf(cfg, types, nuevo, mats, over), total = line.priceCents + (paraOtro ? lines.reduce((a, l) => a + l.priceCents, 0) : 0)
      const que = `${nombreDe(nuevo)}${paraOtro && lines.length ? ` y ${lines.length === 1 ? 'otro producto' : `otros ${lines.length} productos`}` : ''}, para ${ficha.cliente.nombre}`
      // La copia lleva lo sugerido: si a este cliente se le puso otro precio, se dice.
      const suyo = paraOtro && hay.mine && hay.mine.key === learnKey(form) && hay.mine.cents !== lineOf(cfg, types, form, mats, over).priceCents ? hay.mine.cents : undefined
      const ojo = suyo === undefined ? undefined : `A ${cliente.trim()} le pusiste tu precio de ${money(suyo)} en ${nombreDe(form)}; aquí va lo sugerido.`
      return {
        abrir: !tarjeta, precioCents: total, lines: [que, `Precio: ${conIva(total, paraOtro)}`, ...(ojo ? [ojo] : [])], texto: `${que}. Sale en ${conIva(total, paraOtro)}.${ojo ? ` ${ojo}` : ''}`,
        inbox: { accion: paraOtro ? 'nueva' : 'cambiar', origen: 'asistente', items: [{ kind: 'form', form: nuevo, label: nombreDe(nuevo) }], ...(paraOtro ? { lines, entendi: que } : { cambio: [`Cliente: ${ficha.cliente.nombre}`], sobre }), avisos: sinDireccion(ojo ? [...leidos, { mueble: 0, nivel: 'revisar', texto: ojo }] : leidos), client: ficha.cliente, precioVistoCents: total },
      }
    }
    // ¿A cuál? Primero el número que dijo; si no, el que nombró; si no nombró ninguno, el de pantalla. Nunca a otro por error.
    const num = todos.find((c) => c.mueble > 0)?.mueble ?? 0
    let en = -1   // -1: el de pantalla
    if (form && num > 0) {
      if (!lines[num - 1]) return nada(`En esta cotización no hay un producto ${num}. Dime cuál cambio.`)
      en = num - 1
    } else if (form && pide && !esDe(form, pide, business)) {
      const son = lines.flatMap((l, i) => (esDe(l.form, pide, business) ? [i] : []))
      if (son.length > 1) return nada(`Hay ${son.length} iguales de ese tipo: ${son.map((i) => `producto ${i + 1}, ${fichaDeForm(lines[i].form, business).split('\n')[0].slice(0, 90)}`).join('; ')}. Dime cuál cambio.`)
      if (son.length) en = son[0]
      else if (ficha.cambios.length) return nada(`En esta cotización no hay ${deEse ? `«${nombreDe(deEse)}»` : 'ese mueble'}, así que no cambié nada. Dime cuál cambio o pídeme agregarlo.`)
      else cambiaPorOtro = true
    }
    if (form && !cambiaPorOtro) {
      const actual = en < 0 ? form : lines[en].form
      if (en >= 0 && esProducto(actual)) return nada(`«${lines[en].name}» es de tu inventario: cámbialo en el Cotizador.`)
      const suyos = todos.filter((c) => c.mueble === num)
      const r = aplicarCambios(actual, suyos.map((c) => ({ ...c, mueble: 0 })), business)
      const nuevo = { ...r.form, ...(paraOtro && !(r.form.km > 0) && kmObra && { km: kmObra }), ...((en < 0 || paraOtro) && ficha.cliente.km !== undefined && { km: ficha.cliente.km }) }
      const line = lineOf(cfg, types, nuevo, mats, over), nombre = nombreDe(nuevo)
      const avisos = sinDireccion([...leidos, ...r.avisos, ...(suyos.length < todos.length ? [{ mueble: 0, nivel: 'revisar' as const, texto: `Solo cambié ${nombre}. Dime aparte lo de los otros.` }] : [])])
      const cambio = en < 0 ? r.antesDespues : r.antesDespues.map((t, i) => (i ? t : `${nombre} · ${t}`))
      const que = r.antesDespues.join(' · ')
      const hizo = r.antesDespues.length > 0 || (en < 0 && ficha.cliente.km !== undefined)
      // Con «Mi precio» puesto, en pantalla se cobra ese: se dicen los dos para que no parezcan distintos.
      const suyo = en < 0 && !paraOtro && hay.mine && hay.mine.key === learnKey(nuevo) && hay.mine.cents !== line.priceCents ? hay.mine.cents : undefined
      const sale = suyo === undefined ? `Sale en ${conIva(line.priceCents, paraOtro)}.` : `Lo sugerido es ${money(line.priceCents)}; tienes puesto tu precio de ${conIva(suyo)}.`
      return {
        abrir: !tarjeta && hizo, precioCents: line.priceCents, lines: [nombre, ...(r.antesDespues.length ? r.antesDespues : ['Sin cambios']), suyo === undefined ? `Precio: ${conIva(line.priceCents, paraOtro)}` : sale, ...avisos.map((a) => a.texto)],
        texto: que ? `${nombre}, ${que}. ${sale}` : hizo ? `${nombre}. ${sale}` : `No le pude cambiar eso a ${nombre}.`,
        inbox: { accion: 'cambiar', origen: 'asistente', items: [{ kind: 'form', form: nuevo, label: nombre }], cambio, avisos, preguntas: r.preguntas, client: ficha.cliente, desc: r.desc, precioVistoCents: line.priceCents, sobre, ...(en >= 0 && { renglon: itemKey(lines[en].form) }) },
      }
    }
  }

  const [products, quotes] = await Promise.all([listProducts(business.id), listQuotes(business.id)])
  const usados: Record<string, number> = {}
  for (const q of quotes) if (q.quoter) { const k = learnKey(q.quoter); usados[k] = (usados[k] ?? 0) + 1 }
  const r = resolverFicha(ficha, business, products, usados)
  const avisos = sinDireccion([...leidos, ...r.avisos])
  if (!r.items.length) return { abrir: false, lines: [...(avisos.length ? avisos.map((a) => a.texto) : ['No reconocí qué mueble es.']), 'Dímelo con otras palabras o elígelo tú en el Cotizador.'], precioCents: 0, texto: 'No reconocí qué mueble es. Dímelo con otras palabras o elígelo en el Cotizador.' }
  let precioCents = r.precioCents
  const uno = r.items[0]
  if (cambiaPorOtro && form && uno.kind === 'form') {
    // El mueble que entra se queda con el flete del que sale: ni se pierde ni se cobra dos veces.
    const km = r.cliente.km ?? (esOtroCliente(cliente, r.cliente.nombre) ? kmObra! : form.km)
    if (km !== uno.form.km) {
      const con = { ...uno.form, km }
      if (precioCents > 0) precioCents += lineOf(cfg, types, con, mats, over).priceCents - lineOf(cfg, types, uno.form, mats, over).priceCents
      r.items[0] = { ...uno, form: con }
    }
  }
  const accion = ficha.accion === 'agregar' ? 'agregar' : cambiaPorOtro ? 'cambiar' : 'auto'
  const otro = esOtroCliente(cliente, r.cliente.nombre), agrega = accion === 'agregar' && !otro && hay.sumaCents !== undefined && precioCents > 0
  // Si otro producto ya trae el flete, el que se agrega entra sin él (igual que en `entrar`).
  if (agrega && uno.kind === 'form' && uno.form.km > 0 && kmObra) precioCents += lineOf(cfg, types, { ...uno.form, km: 0 }, mats, over).priceCents - lineOf(cfg, types, uno.form, mats, over).priceCents
  const suelto = `${di(r.entendi)}. ${precioCents > 0 ? `Sale en ${conIva(precioCents, otro)}.` : 'Falta un dato para darle precio.'}`
  return {
    abrir: !tarjeta, precioCents: precioCents, lines: [r.entendi, precioCents > 0 ? `Precio: ${conIva(precioCents, otro)}` : 'Falta un dato para darle precio.', ...avisos.map((a) => a.texto), ...r.preguntas.map((p) => p.texto)],
    texto: agrega && !tarjeta ? `Agregué ${di(r.entendi)}: ${money(precioCents)}. Total: ${conIva(hay.sumaCents! + precioCents)}.` : suelto, sinAbrir: suelto,
    inbox: { accion, ...(accion !== 'auto' && { sobre }), origen: 'asistente', items: r.items, entendi: r.entendi, avisos, preguntas: r.preguntas, client: r.cliente, ...(r.cliente.km !== undefined && { km: r.cliente.km }), desc: r.desc, precioVistoCents: precioCents },
  }
}
