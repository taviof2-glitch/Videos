// Acciones que prepara el asistente (además de la venta, ver assistant.ts): se describen para confirmarlas y solo se hacen al confirmar.
import { passToJob } from './accept'
import { addChange } from './changes'
import { comoSeLiquida, settleJob } from './settle'
import { ensureCategory, listCategories } from './categories'
import { avisosDeCita, avisosDichos, busca, cents, contactos, METHOD, MONTO_GRANDE, nombreDeNota, obraDe, phone, pregunta, type Armada, type Metodo, type Prepared } from './actionKit'
import { armarRegistro, esRegistro, permisosDeRegistro, REGISTRO_TYPES, type RegistroAction } from './registros'
import { armarTurno, esTurno, TURNO_TYPES, type TurnoAction } from './turnos'
import { checkPhone, createContact, updateContact } from './contacts'
import { addDays, cuando, dayKey, formatDay, formatDayLong, isValidDayKey } from './dates'
import { addPayment, contactBalance } from './debts'
import { listFixed, payFixed } from './fixed'
import { mutateJob, setJobPaid, setJobStage, STAGE_LABEL } from './jobs'
import { formatMoney } from './money'
import { roundQty } from './quantity'
import { createProduct, listProducts, updateProduct } from './products'
import { createQuote, listQuotes, setQuoteStatus } from './quotes'
import { createExpense } from './transactions'
import { planAppend, planNote, savePlan, type NotePlan } from './apuntes'
import { noteSign } from './noteMerge'
import { getNote, listNotes, noteDetail, noteMatches, noteTitle, type Note, type NoteRow } from './notes'
import { addShop, alike, changeShop, listShop, pendingShop, readShop, removeShop, splitLines, tickShop, type ShopLine } from './shoppingNotes'
import { conDicho, mismoNombre, NUEVO, porId, quien, resolver, resolverCon, resolverTodos, type Hallado } from './resolve'
import { can, currentActor, type Actor, type Permission } from './team'
import type { AppointmentKind, Business, JobStage, QuoteJob } from './types'
import { createAppointment, formatTime, KIND_LABEL, kindLabel, setAppointmentDone } from './agenda'
import { db } from './db'
import { adjustMaterial, listMaterials, saveMaterial, UNITS } from './materials'
import { addOffcut } from './offcuts'
import { saveMonthGoal } from './cashcut'
import { LEAD_TYPES, leadPricesOf, saveLeadPrices } from './leads'
import { whatsappLink } from './reminder'
import { sobrasText } from './avisoSobrantes'
import { autoUseOnCut, cutNote } from './materialUse'

export type AppAction =
  | RegistroAction
  | TurnoAction
  | { type: 'gasto'; concepto: string; monto: number; categoria: string; proveedor: string; proveedor_id: string; pago: 'contado' | 'credito'; metodo: Metodo; /** Día en que se pagó; sin él, hoy. */ fecha?: string; /** La obra para la que se compró. */ obra?: string }
  | { type: 'abono'; nombre: string; contacto_id: string; de: 'cliente' | 'proveedor'; monto: number; metodo: Metodo; fecha?: string }
  | { type: 'cotizacion'; cliente: string; cliente_id: string; telefono: string; titulo: string; lineas: { nombre: string; producto_id: string; cantidad: number; precio: number }[]; anticipo: number; iva: boolean; vigencia_dias: number }
  | { type: 'estado_cotizacion'; numero: number; estado: 'aceptada' | 'rechazada' | 'obra' }
  | { type: 'obra'; referencia: string; etapa: '' | JobStage; fecha_entrega: string; nota: string; liquidado: '' | 'si' | 'no'; horas_reales?: number; material_real?: number; cambio?: string; cambio_monto?: number; /** Con qué pagaron, al liquidarla. */ metodo?: Metodo }
  | { type: 'cita'; tipo: AppointmentKind; fecha: string; hora: string; cliente: string; cliente_id: string; titulo: string; direccion: string; nota: string; /** Minutos antes de cada aviso; sin mandar, los de su tipo; vacío, ninguno. */ avisos_minutos?: number[] | null }
  | { type: 'estado_cita'; cita_id: string; hecha: boolean }
  | { type: 'material'; nombre: string; cambio: number; existencia: number; minimo: number; unidad: string; /** El que se escogió en la tarjeta, o `nuevo`. */ material_id?: string }
  | { type: 'retazo'; largo_mm: number; ancho_mm: number; grosor_mm: number; color: string; tipo: 'tablero' | 'fondo' }
  | { type: 'mensaje'; nombre: string; contacto_id: string; telefono: string; texto: string }
  | { type: 'abrir_pantalla'; pantalla: string; motivo: string }
  | { type: 'meta_mes'; monto: number }
  | { type: 'precio_linea'; tipo: string; precio_por_metro: number }
  | { type: 'pago_taller'; nombre: string; monto: number; metodo: Metodo }
  | { type: 'producto'; nombre: string; producto_id: string; precio: number; costo: number; existencias: number; sobre_pedido: '' | 'si' | 'no'; descripcion: string }
  | { type: 'contacto'; nombre: string; contacto_id: string; tipo: 'cliente' | 'proveedor'; telefono: string }
  | { type: 'nota'; /** Como se dictó: las medidas se entienden solas. */ texto: string; cliente: string; cliente_id: string; direccion: string; cita_id: string; /** Se queda como texto aunque traiga números. */ libre: boolean }
  | { type: 'agregar_nota'; nota: string; nota_id: string; texto: string }
  | { type: 'compras'; renglones: string[]; obra: string; proveedor: string; proveedor_id: string }
  | { type: 'marcar_compras'; que: 'comprado' | 'falta' | 'quitar'; /** Id o palabras de cada renglón. */ cuales: string[]; /** Su gasto se anota por otro lado: ya no se pregunta por él. */ gasto_aparte: boolean }

export const ACTION_TYPES = ['gasto', 'abono', 'cotizacion', 'estado_cotizacion', 'obra', 'pago_taller', 'producto', 'contacto', 'cita', 'estado_cita', 'material', 'retazo', 'mensaje', 'abrir_pantalla', 'meta_mes', 'precio_linea', 'nota', 'agregar_nota', 'compras', 'marcar_compras', ...REGISTRO_TYPES, ...TURNO_TYPES]

/** Pantallas a las que el asistente puede llevar. */
export const SCREENS: Record<string, [string, string]> = { inicio: ['/', 'Inicio'], agenda: ['/agenda', 'Agenda'], obras: ['/obras', 'Obras'], cotizaciones: ['/cotizaciones', 'Cotizaciones'], cotizador: ['/cotizador', 'Cotizador'], material: ['/material', 'Material del taller'], campanas: ['/campanas', 'Campañas'], galeria: ['/galeria', 'Galería'], corte: ['/corte', 'Corte de caja'], estadisticas: ['/estadisticas', 'Estadísticas'], pedidos: ['/pedidos', 'Pedidos'], clientes: ['/clientes', 'Clientes'], proveedores: ['/proveedores', 'Proveedores'], inventario: ['/inventario', 'Inventario'], compras: ['/compras', 'Compras'], pagos: ['/pagos', 'Pagos fijos'], deudas: ['/deudas', 'Deudas'], negocio: ['/negocio', 'Datos del negocio'], mas: ['/mas', 'Más'], catalogo: ['/catalogo', 'Catálogo'], balance: ['/balance', 'Balance'], cuenta: ['/cuenta', 'Cuenta y nube'], plan: ['/plan', 'Plan de la semana'], buscar: ['/buscar', 'Buscar'], material_necesario: ['/material-necesario', 'Qué comprar para las obras'], herramientas: ['/herramientas', 'Herramientas'], casa: ['/casa', 'Cotizar una casa'], disenar: ['/disenar', 'Diseñar en 3D'], cocina3d: ['/cocina-3d', 'Cocina en 3D'], cortes: ['/cortes', 'Despiece'], notas: ['/notas', 'Notas'], mi_calendario: ['/mi-calendario', 'Mi calendario'], plano: ['/plano', 'Plano del cuarto'], plano_casa: ['/plano-casa', 'Plano de toda la casa'], mi_dinero: ['/mi-dinero', 'Mi dinero'], papelera: ['/papelera', 'Papelera'], horas: ['/horas', 'Horas del equipo'] }

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase()
export type { Deshacer, JobChange, Prepared, Resultado, Tipo } from './actionKit'

const NO_PUEDES: Record<Permission | 'owner', string> = {
  balance: 'ver ni cambiar los costos y la meta del negocio', expenses: 'registrar gastos ni ver proveedores', inventory: 'cambiar productos ni material',
  void: 'liquidar ni corregir cobros', owner: 'cambiar los datos del negocio',
}

/** Lo mismo que piden las pantallas, y además liquidar una obra pide el permiso de corregir dinero. */
function permisos(a: AppAction): (Permission | 'owner')[] {
  switch (a.type) {
    case 'gasto': case 'pago_taller': return ['expenses']
    case 'abono': return a.de === 'proveedor' ? ['expenses'] : []
    case 'contacto': return a.tipo === 'proveedor' ? ['expenses'] : []
    case 'obra': return [...(a.liquidado || a.etapa === 'liquidado' ? ['void' as const] : []), ...((a.material_real ?? -1) >= 0 ? ['balance' as const] : [])]
    case 'producto': case 'material': case 'retazo': return ['inventory']
    case 'meta_mes': return ['balance']
    case 'precio_linea': return ['owner']
    default: return esRegistro(a) ? permisosDeRegistro(a) : esTurno(a) ? ['owner'] : []
  }
}

function revisaPermiso(a: AppAction, actor: Actor | null) {
  if (!actor) throw new Error('Primero entra con tu PIN.')
  const falta = permisos(a).find((p) => (p === 'owner' ? actor.role !== 'owner' : !can(actor, p)))
  if (falta) throw new Error(`No tienes permiso para ${falta !== 'owner' ? NO_PUEDES[falta] : a.type === 'recuperar' ? 'abrir la Papelera' : esTurno(a) ? 'ver ni cambiar las horas y pagos del equipo' : NO_PUEDES.owner}. Pídeselo al dueño.`)
}

/** ¿Es ese y no otro que se parece? Por su id, o porque se llama igual. */
const seguro = (id: string, dicho: string, x: { id: string; name: string }) => porId(id, [x]).ok === 'uno' || mismoNombre(dicho, x.name)

const enUno = (s: string) => s.trim().replace(/\s*\n\s*/g, ' / ')
/** Lo que se va a anotar en una nota que ya existe: cómo está, qué cambia y qué se agrega. */
function tarjetaDeNota(business: Business, p: NotePlan & { base: Note }, texto: string, mas: string[] = []): Armada {
  const era = p.base.address?.trim() ?? '', va = p.note.address?.trim() ?? '', quien = p.note.customer !== p.base.customer && p.note.customer
  const hoy = noteDetail(p.base) || p.base.text.trim().split('\n').at(-1)!
  return {
    title: 'Agregar a una nota', lines: [`Nota: ${noteTitle(p.base)}`, ...mas.filter(Boolean), ...(quien ? [`Cliente: ${quien}${p.note.contactId ? '' : ' (sin darlo de alta)'}`] : []), ...(va !== era ? [era ? `Dirección: de ${era} a ${va}` : `Dirección: ${va}`] : []), hoy ? `Ahora dice: ${enUno(hoy)}` : 'Ahora está vacía', ...p.measures.map((x) => `Queda: ${x}`), `Se escribe al final: «${enUno(texto)}»`, ...p.warnings.map((x) => `Revisa: ${x}`)],
    // Corregir una medida ya anotada también se ve antes: con ella se corta.
    huella: p.base.id, visto: noteSign(p.base), ...((p.warnings.length > 0 || p.corrects || (!!era && va !== era)) && { soloDedo: true }),
    run: async () => {
      const n = await savePlan(business.id, p), { createdAt: _c, updatedAt: _u, ...antes } = p.base as NoteRow
      return { message: `Se agregó a la nota «${noteTitle(n)}».`, link: `/notas/${n.id}`, creado: { tipo: 'nota', id: n.id }, deshacer: { como: 'nota', id: n.id, antes } }
    },
  }
}

/** Un renglón de la lista para distinguirlo de otro igual. */
const renglonDe = (l: ShopLine) => [l.text, l.supplier, l.done && 'ya comprado'].filter(Boolean).join(' · ')
/** Cuál renglón de la lista es. «Las pijas» encuentra «10 pijas de 2 pulgadas»; «diez pijas», también. */
function hallaCompra(dicho: string, lista: ShopLine[]): Hallado<ShopLine> {
  const todas = lista.map((l) => ({ id: l.id, name: l.text, l })), corto = readShop(dicho).name
  const tal = resolver(dicho, todas), h = tal.ok === 'ninguno' ? resolver(corto, todas) : tal
  return h.ok === 'ninguno' ? h : h.ok === 'uno' ? { ok: 'uno', item: h.item.l } : { ok: 'varios', items: h.items.map((x) => x.l) }
}

/**
 * Arma la tarjeta para confirmar. Sin `actor` cuenta quien está usando la app. Al confirmar se revisa otra vez el permiso y
 * se vuelve a leer todo: si mientras tanto cambió el registro o el monto, no se guarda nada.
 */
export async function prepareAction(business: Business, a: AppAction, actor?: Actor): Promise<Prepared> {
  const quienPide = actor ?? (await currentActor(business.id))
  revisaPermiso(a, quienPide)
  const { huella, ...tarjeta } = await armar(business, a, quienPide)
  const permiso = permisos(a)[0]
  return {
    ...tarjeta, ...(permiso && { permiso }),
    run: async () => {
      if (actor) revisaPermiso(a, actor)
      const quienConfirma = await currentActor(business.id)
      revisaPermiso(a, quienConfirma)
      const ahora = await armar((await db.business.get(business.id)) ?? business, a, quienConfirma)
      if (ahora.huella !== huella) throw new Error('Esto cambió desde que se armó la tarjeta y no se guardó. Revisa y vuelve a pedirlo.')
      return ahora.run()
    },
  }
}

async function armar(business: Business, a: AppAction, actor: Actor | null): Promise<Armada> {
  const money = (c: number) => formatMoney(c, business.currency)
  const today = dayKey(Date.now(), business.timezone)
  const grande = (c: number) => c > MONTO_GRANDE && { soloDedo: true }
  switch (a.type) {
    case 'gasto': {
      const amount = cents(a.monto)
      if (!amount) throw new Error('El gasto no trae monto.')
      const h = busca(a.proveedor_id, a.proveedor, await contactos(business, 'supplier'))
      if (h.ok === 'varios') return pregunta(a.proveedor || 'el proveedor', 'proveedor_id', h.items.map((c) => ({ id: c.id, label: quien(c) })), !!a.proveedor.trim())
      const supplier = h.ok === 'uno' ? h.item : undefined
      const date = cuando(a.fecha, today, business.timezone)
      const obra = a.obra?.trim() ? await obraDe(business, a.obra) : undefined
      if (obra?.varias) return pregunta(a.obra!, 'obra', obra.varias)
      const credit = a.pago === 'credito'
      if (credit && !supplier && !a.proveedor.trim()) throw new Error('Un gasto a crédito necesita proveedor.')
      const cats = await listCategories(business.id, 'expense')
      const cat = a.categoria.trim() ? cats.find((c) => norm(c.name) === norm(a.categoria)) : undefined
      return {
        title: 'Gasto por confirmar',
        lines: [`${a.concepto || 'Gasto'}: ${money(amount)}`, a.categoria.trim() ? `Categoría: ${cat?.name ?? `${a.categoria.trim()} (nueva)`}` : '', supplier ? `Proveedor: ${conDicho(supplier.name, a.proveedor)}` : a.proveedor.trim() ? `Proveedor nuevo: ${a.proveedor.trim()}` : '', obra?.job ? `Para la obra: ${obra.label(obra.job)}` : '', date ? `Fecha: ${formatDayLong(a.fecha!.trim())}` : '', credit ? 'A crédito' : `De contado (${a.metodo})`].filter(Boolean),
        huella: `${supplier?.id}|${obra?.job?.id}`, ...grande(amount),
        run: async () => {
          const contact = supplier ?? (a.proveedor.trim() ? await createContact(business.id, 'supplier', { name: a.proveedor.trim() }) : undefined)
          const category = a.categoria.trim() ? await ensureCategory(business.id, 'expense', a.categoria) : undefined
          const t = await createExpense(business.id, { amountCents: amount, concept: a.concepto, categoryId: category?.id, contactId: contact?.id, credit, paymentMethod: METHOD[a.metodo], date, jobId: obra?.job?.id })
          return { message: `Gasto registrado: ${money(amount)}.`, link: `/gasto/${t.id}`, creado: { tipo: 'gasto', id: t.id }, deshacer: { como: 'borrar', tipo: 'gasto', id: t.id } }
        },
      }
    }
    case 'abono': {
      const amount = cents(a.monto)
      const type = a.de === 'proveedor' ? 'supplier' : 'customer'
      const h = busca(a.contacto_id, a.nombre, await contactos(business, type))
      if (h.ok === 'varios') return pregunta(a.nombre || 'ese contacto', 'contacto_id', h.items.map((c) => ({ id: c.id, label: quien(c) })))
      const contact = h.ok === 'uno' ? h.item : undefined
      if (!contact) throw new Error(`No encontré a ${a.nombre || 'ese contacto'} entre tus ${a.de === 'proveedor' ? 'proveedores' : 'clientes'}.`)
      if (!amount) throw new Error('El abono no trae monto.')
      const debe = await contactBalance(contact.id)
      if (amount > debe) throw new Error(debe > 0 ? `El saldo de ${contact.name} es ${money(debe)}: el abono no puede ser mayor.` : `${contact.name} no tiene deudas pendientes.`)
      const date = cuando(a.fecha, today, business.timezone)
      return {
        title: 'Abono por confirmar',
        lines: [`${a.de === 'proveedor' ? 'Pago a' : 'Abono de'} ${conDicho(contact.name, a.nombre)}: ${money(amount)} (${a.metodo})`, ...(date ? [`Fecha: ${formatDayLong(a.fecha!.trim())}`] : []), 'Se aplica a sus deudas más antiguas primero.'],
        huella: contact.id, ...grande(amount),
        run: async () => {
          const batchId = await addPayment(contact.id, amount, { method: METHOD[a.metodo], date })
          return { message: `Abono registrado: ${money(amount)}.`, link: `/deudas/${contact.id}`, payment: { contactId: contact.id, cents: amount }, creado: { tipo: 'abono', id: batchId }, deshacer: { como: 'abono', batchId } }
        },
      }
    }
    case 'cotizacion': {
      const h = busca(a.cliente_id, a.cliente, await contactos(business, 'customer'))
      if (h.ok === 'varios') return pregunta(a.cliente || 'el cliente', 'cliente_id', h.items.map((c) => ({ id: c.id, label: quien(c) })), !!a.cliente.trim())
      const contact = h.ok === 'uno' ? h.item : undefined
      if (!contact && !a.cliente.trim()) throw new Error('La cotización necesita cliente.')
      if (!contact) checkPhone(phone(a.telefono))
      const products = await listProducts(business.id)
      const lines = a.lineas.map((l) => ({ ...l, cantidad: roundQty(l.cantidad) })).filter((l) => l.cantidad > 0).map((l) => ({ ...l, product: ((p) => (p.ok === 'uno' ? p.item : undefined))(porId(l.producto_id, products)) }))
      if (!lines.length) throw new Error('La cotización no trae artículos.')
      const subtotal = lines.reduce((s, l) => s + Math.round(l.cantidad * cents(l.precio)), 0)
      const total = a.iva ? Math.round(subtotal * 1.16) : subtotal
      if (!(total > 0)) throw new Error('Esa cotización sale en $0: dime el precio o pídeme «cotiza» con las medidas y la armo en el Cotizador.')
      const days = a.vigencia_dias > 0 ? Math.round(a.vigencia_dias) : 15
      return {
        title: 'Cotización por confirmar',
        lines: [contact ? `Cliente: ${conDicho(contact.name, a.cliente)}` : `Cliente nuevo: ${a.cliente.trim()}`, ...(contact && phone(a.telefono) && phone(a.telefono) !== phone(contact.phone ?? '') ? [`El teléfono que dijiste (${a.telefono.trim()}) no se guarda: ${contact.phone ? `el suyo es ${contact.phone}` : 'cámbialo en su ficha'}`] : []), ...(a.titulo ? [`Título: ${a.titulo}`] : []), ...lines.map((l) => `${l.cantidad} × ${l.product?.name ?? l.nombre} — ${money(Math.round(l.cantidad * cents(l.precio)))}`), `Total: ${money(total)}${a.iva ? ' con IVA' : ''}`, ...(a.anticipo > 0 ? [`Anticipo: ${money(Math.min(total, cents(a.anticipo)))}`] : []), `Vigencia: ${days} días`],
        huella: `${contact?.id}|${lines.map((l) => l.product?.id).join()}`, ...grande(total),
        run: async () => {
          const c = contact ?? (await createContact(business.id, 'customer', { name: a.cliente.trim(), phone: phone(a.telefono) }))
          const q = await createQuote(business.id, {
            title: a.titulo, contactId: c.id, validUntil: addDays(today, days), taxRate: a.iva ? 16 : 0, advanceCents: Math.min(total, cents(a.anticipo)),
            items: lines.map((l) => (l.product ? { productId: l.product.id, quantity: l.cantidad, unitPriceCents: cents(l.precio) } : { name: l.nombre, quantity: l.cantidad, unitPriceCents: cents(l.precio) })),
          })
          return { message: 'Cotización guardada.', link: `/cotizaciones/${q.id}`, creado: { tipo: 'cotizacion', id: q.id }, deshacer: { como: 'borrar', tipo: 'cotizacion', id: q.id } }
        },
      }
    }
    case 'estado_cotizacion': {
      // El número de una que aún no sube puede repetirse: manda la que ya lo tiene fijo.
      const mismas = (await listQuotes(business.id)).filter((x) => x.number === Math.round(a.numero)).sort((x, y) => Number(!!x.numberPending) - Number(!!y.numberPending))
      const q = mismas[0]
      if (!q) throw new Error(`No encontré la cotización #${a.numero}.`)
      if (mismas.length > 1 && !!mismas[1].numberPending === !!q.numberPending) throw new Error(`Hay más de una cotización #${q.number}: hazlo desde Cotizaciones.`)
      const cliente = (await contactos(business, 'customer')).find((c) => c.id === q.contactId)?.name ?? ''
      const label = a.estado === 'obra' ? 'Pasarla a obra' : a.estado === 'aceptada' ? 'Marcarla aceptada' : 'Marcarla rechazada'
      return {
        title: `Cotización #${q.number}`,
        lines: [[cliente, q.title || 'Cotización', money(q.totalCents)].filter(Boolean).join(' · '), label, ...(a.estado === 'obra' && q.status !== 'converted' ? ['Se anota la venta por cobrar.'] : [])],
        huella: `${q.id}|${q.totalCents}|${q.status}`, soloDedo: true,
        run: async () => {
          if (a.estado === 'obra') await passToJob(q.id)
          else await setQuoteStatus(q.id, a.estado === 'aceptada' ? 'accepted' : 'rejected')
          return { message: `Listo: ${label.toLowerCase()}.`, link: a.estado === 'obra' ? '/obras' : `/cotizaciones/${q.id}`, ...(a.estado === 'obra' && { job: { customer: cliente, title: q.title || `Cotización #${q.number}`, stageLabel: STAGE_LABEL.anticipo, isNew: true } }) }
        },
      }
    }
    case 'obra': {
      const { job, varias, names, label } = await obraDe(business, a.referencia)
      if (!job) return pregunta(a.referencia, 'referencia', varias!)
      const entrega = a.fecha_entrega?.trim(), nota = a.nota?.trim(), cambio = a.cambio?.trim(), extra = cents(a.cambio_monto ?? 0)
      if (entrega && !isValidDayKey(entrega)) throw new Error('No entendí la fecha de entrega.')
      const horas = (a.horas_reales ?? -1) >= 0 ? a.horas_reales : undefined, material = (a.material_real ?? -1) >= 0 ? cents(a.material_real!) : undefined
      const liquida = a.etapa === 'liquidado' || a.liquidado === 'si'
      if (liquida && a.liquidado === 'no') throw new Error('Dime si ya la liquidaron o no.')
      // Si su venta todavía no llega a este teléfono solo se puede poner la marca: no se dice que se cobró.
      const falta = liquida ? job.balanceCents : 0, como = falta > 0 ? await comoSeLiquida(job) : 'nada'
      const cobro = como === 'nada' ? 0 : falta, metodo: Metodo = a.metodo && METHOD[a.metodo] ? a.metodo : 'efectivo'
      const changes = [
        a.etapa && `Etapa: ${STAGE_LABEL[a.etapa]}`, entrega && `Entrega: ${formatDayLong(entrega)}`, nota && `Agregar nota: ${nota}`,
        liquida && (cobro > 0 ? `Ya está liquidada: se anota el cobro de ${money(cobro)} (${metodo})` : falta > 0 ? `Solo se marca como liquidada: su venta todavía no está en este teléfono, así que no se anota el cobro de ${money(falta)}` : 'Ya está liquidada: no falta nada por cobrar'),
        a.liquidado === 'no' && 'Quitar «liquidada»', horas !== undefined && `Horas reales: ${horas}`, material !== undefined && `Material real: ${money(material)}`,
        cambio && `Cambio pedido: ${cambio}${extra > 0 ? ` (+${money(extra)})` : ' (sin costo)'}`,
      ].filter(Boolean) as string[]
      if (!changes.length) throw new Error('No dijiste qué cambiar de la obra.')
      return {
        title: 'Cambio de obra por confirmar',
        lines: [label(job), ...changes],
        huella: `${job.id}|${falta}|${como}`, ...((liquida || a.liquidado === 'no' || material !== undefined || extra > 0) && { soloDedo: true }),
        run: async () => {
          const pago = falta > 0 ? await settleJob(business.id, job.id, METHOD[metodo]) : undefined
          const sobras = a.etapa ? await setJobStage(job.id, a.etapa, today) : undefined
          const cut = a.etapa === 'corte' ? cutNote(await autoUseOnCut(business.id, job.id).catch(() => 'error' as const)) : undefined
          const patch: Partial<QuoteJob> = { ...(entrega && { deliveryDate: entrega }), ...(horas !== undefined && { realHours: horas }), ...(material !== undefined && { realMaterialCents: material }) }
          // La nota se suma a la que haya en este momento: nunca reemplaza lo que ya estaba escrito.
          if (nota || Object.keys(patch).length) await mutateJob(job.id, (j) => ({ ...j, ...patch, ...(nota && { note: [j.note, `${formatDay(today)}: ${nota}`].filter(Boolean).join('\n') }) }))
          if (a.liquidado === 'no') await setJobPaid(job.id, false)
          if (cambio) await addChange(job, cambio, extra)
          return { message: ['Obra actualizada.', pago && (pago.how === 'nada' ? 'Solo quedó marcada como liquidada: no se anotó ningún cobro.' : `Se anotó el cobro de ${money(pago.cents)} (${metodo}).`), cut?.text, sobras && sobrasText(sobras)].filter(Boolean).join(' '), link: '/obras', ...(a.etapa && { job: { customer: names.get(job.contactId ?? '') ?? '', title: job.title, stageLabel: STAGE_LABEL[a.etapa] } }) }
        },
      }
    }
    case 'pago_taller': {
      const h = resolver(a.nombre, listFixed(business))
      if (h.ok === 'varios') return pregunta(a.nombre, 'nombre', h.items.map((x) => ({ id: x.id, label: `${x.name} · ${money(x.amountCents)}` })))
      const p = h.ok === 'uno' ? h.item : undefined
      if (!p) throw new Error(`No encontré el pago «${a.nombre}» en tus pagos del taller.`)
      const amount = cents(a.monto) || p.amountCents
      return {
        title: 'Pago del taller por confirmar',
        lines: [`${p.name}: ${money(amount)} (${a.metodo})`, 'Se registra como gasto.'],
        huella: `${p.id}|${amount}`, ...grande(amount),
        run: async () => {
          const t = await payFixed(business.id, p, { amountCents: amount, paymentMethod: METHOD[a.metodo] })
          return { message: `Pago registrado: ${p.name}.`, link: '/pagos', creado: { tipo: 'gasto', id: t.id }, deshacer: { como: 'borrar', tipo: 'gasto', id: t.id } }
        },
      }
    }
    case 'producto': {
      const products = await listProducts(business.id)
      const h = busca(a.producto_id, a.nombre, products)
      // Uno que solo se parece puede ser otro nuevo: se pregunta antes de cambiarle el precio.
      if (h.ok === 'varios' || (h.ok === 'uno' && !seguro(a.producto_id, a.nombre, h.item))) return pregunta(a.nombre || 'el producto', 'producto_id', (h.ok === 'uno' ? [h.item] : h.items).map((p) => ({ id: p.id, label: `${p.name} · ${money(p.priceCents)}` })), !!a.nombre.trim())
      const found = h.ok === 'uno' ? h.item : undefined
      if (!found && !a.nombre.trim()) throw new Error('Dime de qué producto.')
      if (found?.hasVariants && a.existencias >= 0) throw new Error(`«${found.name}» tiene variantes: sus existencias se cambian en su ficha.`)
      const changes = { ...(a.precio >= 0 && { priceCents: cents(a.precio) }), ...(a.costo >= 0 && { costCents: cents(a.costo) }), ...(a.existencias >= 0 && a.sobre_pedido !== 'si' && { stock: a.existencias }), ...(a.sobre_pedido && { madeToOrder: a.sobre_pedido === 'si' }), ...(a.descripcion && { description: a.descripcion }) }
      const lines = [a.precio >= 0 && (found ? `Precio: de ${money(found.priceCents)} a ${money(cents(a.precio))}` : `Precio: ${money(cents(a.precio))}`), a.costo >= 0 && `Costo: ${money(cents(a.costo))}`, a.existencias >= 0 && a.sobre_pedido !== 'si' && `Existencias: ${a.existencias}`, a.sobre_pedido === 'si' && 'Sobre pedido', a.sobre_pedido === 'no' && 'Con existencias (no sobre pedido)', a.descripcion && `Descripción: ${a.descripcion}`].filter(Boolean) as string[]
      if (found && !lines.length) throw new Error('No dijiste qué cambiar del producto.')
      return {
        title: found ? `Cambiar «${found.name}»` : 'Producto nuevo',
        lines: [...(found ? [] : [a.nombre]), ...lines],
        huella: `${found?.id}|${found && a.precio >= 0 ? found.priceCents : ''}`, ...(found && (a.precio >= 0 || a.costo >= 0) && { soloDedo: true }),
        run: async () => {
          const p = found ? await updateProduct(found.id, changes) : await createProduct(business.id, { name: a.nombre.trim(), ...changes })
          return { message: found ? 'Producto actualizado.' : 'Producto creado.', link: `/inventario/${p.id}`, ...(!found && { creado: { tipo: 'producto', id: p.id } }) }
        },
      }
    }
    case 'contacto': {
      const type = a.tipo === 'proveedor' ? 'supplier' : 'customer'
      const h = busca(a.contacto_id, a.nombre, await contactos(business, type))
      // Uno que solo se parece puede ser otra persona: se pregunta antes de cambiarle el teléfono.
      if (h.ok === 'varios' || (h.ok === 'uno' && !seguro(a.contacto_id, a.nombre, h.item))) return pregunta(a.nombre || 'ese contacto', 'contacto_id', (h.ok === 'uno' ? [h.item] : h.items).map((c) => ({ id: c.id, label: quien(c) })), !!a.nombre.trim())
      const found = h.ok === 'uno' ? h.item : undefined
      if (!found && !a.nombre.trim()) throw new Error('Dime el nombre.')
      checkPhone(phone(a.telefono))
      if (found && !a.telefono.trim()) throw new Error(`${found.name} ya existe.`)
      return {
        title: found ? `Cambiar a ${found.name}` : `${a.tipo === 'proveedor' ? 'Proveedor' : 'Cliente'} nuevo`,
        lines: [found ? found.name : a.nombre.trim(), ...(a.telefono.trim() ? [found?.phone ? `Teléfono: de ${found.phone} a ${a.telefono.trim()}` : `Teléfono: ${a.telefono.trim()}`] : [])],
        huella: `${found?.id}|${found?.phone}`,
        run: async () => {
          const c = found ? await updateContact(found.id, { ...found, phone: phone(a.telefono) }) : await createContact(business.id, type, { name: a.nombre.trim(), phone: phone(a.telefono) })
          return { message: found ? 'Contacto actualizado.' : 'Contacto creado.', link: `/${a.tipo === 'proveedor' ? 'proveedores' : 'clientes'}/${c.id}`, ...(!found && { creado: { tipo: a.tipo === 'proveedor' ? 'proveedor' : 'cliente', id: c.id }, ...(type === 'customer' && { deshacer: { como: 'borrar', tipo: 'cliente', id: c.id } }) }) }
        },
      }
    }
    case 'cita': {
      const h = busca(a.cliente_id, a.cliente, await contactos(business, 'customer'))
      if (h.ok === 'varios') return pregunta(a.cliente || 'el cliente', 'cliente_id', h.items.map((c) => ({ id: c.id, label: quien(c) })), !!a.cliente.trim())
      const contact = h.ok === 'uno' ? h.item : undefined
      if (a.hora.trim() && !/^([01]\d|2[0-3]):[0-5]\d$/.test(a.hora.trim())) throw new Error('No entendí la hora de la cita.')
      if (!isValidDayKey(a.fecha)) throw new Error('Falta el día de la cita.')
      const recuerda = a.tipo === 'recordatorio', dicho = a.cliente.trim()
      // «Recuérdame hablarle a Juan» no da de alta a Juan: si no es cliente, su nombre se queda en lo que hay que recordar.
      const nuevo = !contact && !!dicho && (!recuerda || a.cliente_id === NUEVO)
      const titulo = recuerda && !contact && !nuevo && dicho && !norm(a.titulo).includes(norm(dicho)) ? [a.titulo.trim(), dicho].filter(Boolean).join(' · ') : a.titulo.trim()
      if (recuerda && !titulo && !contact && !nuevo) throw new Error('Dime qué quieres recordar.')
      const alarms = avisosDichos(a.avisos_minutos)
      // Una alarma de algo que ya pasó no suena: se avisa, por si la fecha se entendió mal.
      const hora = a.hora.trim() || undefined, { paso, linea, sinSonar } = avisosDeCita({ kind: a.tipo, date: a.fecha, time: hora, alarms }, business, today)
      const address = a.direccion.trim() || contact?.address || ''
      return {
        title: recuerda ? 'Recordatorio por confirmar' : 'Cita por confirmar',
        lines: [`${KIND_LABEL[a.tipo]} · ${formatDayLong(a.fecha)}, ${formatTime(hora).toLowerCase()}`, paso, contact ? `Cliente: ${conDicho(contact.name, a.cliente)}` : nuevo ? `Cliente nuevo: ${dicho}` : '', titulo, address && `Dirección: ${address}`, a.nota, linea].filter(Boolean),
        huella: `${contact?.id}`, ...(sinSonar && { soloDedo: true }),
        run: async () => {
          const c = contact ?? (nuevo ? await createContact(business.id, 'customer', { name: dicho }) : undefined)
          const cita = await createAppointment(business.id, { kind: a.tipo, date: a.fecha, time: a.hora, contactId: c?.id, title: titulo, address, note: a.nota, alarms })
          return { message: recuerda ? 'Recordatorio guardado.' : 'Cita agendada.', link: '/agenda', creado: { tipo: 'cita', id: cita.id }, deshacer: { como: 'borrar', tipo: 'cita', id: cita.id }, ...(!paso && { calendario: { citaId: cita.id } }) }
        },
      }
    }
    case 'nota': {
      const citas = a.cita_id.trim() ? porId(a.cita_id, await db.appointment.where('businessId').equals(business.id).filter((x) => !x.deletedAt).toArray()) : undefined
      const cita = citas?.ok === 'uno' ? citas.item : undefined
      if (citas && !cita) throw new Error('No encontré esa cita en la agenda.')
      let h = busca(a.cliente_id, a.cliente, await contactos(business, 'customer'))
      // Dos Lupitas, pero la cita es de una de ellas.
      const suya = h.ok === 'varios' && cita?.contactId ? h.items.find((c) => c.id === cita.contactId) : undefined
      if (suya) h = { ok: 'uno', item: suya }
      if (h.ok === 'varios') return pregunta(a.cliente || 'el cliente', 'cliente_id', h.items.map((c) => ({ id: c.id, label: quien(c) })), !!a.cliente.trim())
      const contact = h.ok === 'uno' ? h.item : undefined, dicho = a.cliente.trim()
      if (cita?.contactId && dicho && contact?.id !== cita.contactId) throw new Error(`Esa cita es de ${(await db.contact.get(cita.contactId))?.name ?? 'otro cliente'}, no de ${dicho}.`)
      const deCita = cita ? `Cita: ${kindLabel(cita.kind)} · ${formatDayLong(cita.date)}, ${formatTime(cita.time).toLowerCase()}` : ''
      const p = await planNote(business.id, a.texto, { ...(a.libre && { kind: 'libre' as const }), customer: contact?.name ?? dicho, contactId: contact?.id, address: a.direccion.trim() || (cita ? '' : contact?.address), citaId: cita?.id })
      // Esa visita ya tiene su nota: se le agrega, en vez de hacer otra.
      if (p.base) {
        if (contact && p.base.contactId && p.base.contactId !== contact.id) throw new Error(`La nota de esa cita es de ${p.base.customer || 'otro cliente'}, no de ${contact.name}.`)
        return tarjetaDeNota(business, { ...p, base: p.base }, a.texto, [deCita])
      }
      const n = p.note
      return {
        title: 'Nota por confirmar',
        lines: [...p.measures, `${p.measures.length ? 'Escrito: ' : ''}«${enUno(n.text)}»`, n.contactId ? `Cliente: ${contact ? conDicho(contact.name, a.cliente) : n.customer}` : n.customer ? `Cliente: ${n.customer} (sin darlo de alta)` : '', deCita, n.address ? `Dirección: ${n.address}` : '', ...p.warnings.map((x) => `Revisa: ${x}`)].filter(Boolean),
        huella: `${n.contactId}|${cita?.id}|${cita?.updatedAt}`, ...(p.warnings.length > 0 && { soloDedo: true }),
        run: async () => {
          const { id } = await savePlan(business.id, p)
          return { message: 'Nota guardada.', link: `/notas/${id}`, creado: { tipo: 'nota', id }, deshacer: { como: 'nota', id } }
        },
      }
    }
    case 'agregar_nota': {
      const notas = await listNotes(business.id), dicho = a.nota.trim()
      if (!dicho && !a.nota_id.trim()) throw new Error('Dime en cuál nota: el cliente o de qué es.')
      const conNombre = notas.map((n) => ({ ...n, name: nombreDeNota(n) }))
      let h: Hallado<NoteRow> = porId(a.nota_id, notas).ok === 'ninguno' ? resolverTodos(dicho, conNombre) : resolverCon(a.nota_id, dicho, conNombre)
      // Por lo que dice adentro: la dirección, una medida, una palabra.
      if (h.ok === 'ninguno' && dicho) { const van = notas.filter((n) => noteMatches(n, dicho)); h = van.length === 1 ? { ok: 'uno', item: van[0] } : van.length ? { ok: 'varios', items: van } : h }
      if (h.ok === 'varios') return pregunta(dicho || 'la nota', 'nota_id', h.items.map((n) => ({ id: n.id, label: [nombreDeNota(n), noteDetail(n), formatDay(dayKey(n.updatedAt, business.timezone))].filter(Boolean).join(' · ') })))
      const base = h.ok === 'uno' ? await getNote(business.id, h.item.id) : undefined
      if (!base || base === 'borrada') throw new Error(`No encontré la nota${dicho ? ` «${dicho}»` : ''}.`)
      return tarjetaDeNota(business, { ...planAppend(base, a.texto), base }, a.texto)
    }
    case 'compras': {
      const lines = a.renglones.flatMap(splitLines)
      if (!lines.length) throw new Error('Dime qué hay que comprar.')
      // Los proveedores solo los ve quien puede ver gastos; los demás escriben el nombre, como en la pantalla.
      const h: Hallado<{ id: string; name: string }> = actor && can(actor, 'expenses') ? busca(a.proveedor_id, a.proveedor, await contactos(business, 'supplier')) : { ok: 'ninguno' }
      if (h.ok === 'varios') return pregunta(a.proveedor || 'el proveedor', 'proveedor_id', h.items.map((c) => ({ id: c.id, label: quien(c) })), !!a.proveedor.trim())
      const supplier = h.ok === 'uno' ? h.item.name : a.proveedor.trim()
      const obra = a.obra.trim() ? await obraDe(business, a.obra) : undefined
      if (obra?.varias) return pregunta(a.obra, 'obra', obra.varias)
      if (obra?.job?.job.stage === 'liquidado') throw new Error(`La obra ${obra.label(obra.job)} ya está liquidada: no se le puede apuntar material.`)
      const hay = pendingShop(await listShop(business.id)).map((l) => { const r = readShop(l.text); return { name: r.unit === 'hojas' ? `hoja ${r.name}` : r.name, l } })
      return {
        title: 'Apuntar en Por comprar',
        lines: [...lines, supplier && `Proveedor: ${h.ok === 'uno' ? conDicho(supplier, a.proveedor) : supplier}`, obra?.job ? `Para la obra: ${obra.label(obra.job)}` : '', ...[...new Set(lines.flatMap((t) => alike(t, hay).map((x) => x.l.text)))].slice(0, 5).map((t) => `Ojo: ya tienes apuntado «${t}»`)].filter(Boolean),
        huella: `${supplier}|${obra?.job?.id}`,
        run: async () => {
          const ids = await addShop(business.id, lines, { jobId: obra?.job?.id, supplier })
          return { message: lines.length === 1 ? 'Apuntado en Por comprar.' : `Se apuntaron ${lines.length} cosas en Por comprar.`, link: '/material-necesario', creado: { tipo: 'compra', id: ids[0] }, deshacer: { como: 'compras', que: 'apuntadas', ids } }
        },
      }
    }
    case 'marcar_compras': {
      if (!a.cuales.length) throw new Error('Dime cuáles renglones de la lista.')
      const todas = await listShop(business.id), sirven = todas.filter((l) => (a.que === 'comprado' ? !l.done : a.que === 'falta' ? !!l.done : true)), van: ShopLine[] = []
      for (const [i, dicho] of a.cuales.entries()) {
        const id = porId(dicho, todas)
        if (id.ok === 'uno' && !sirven.includes(id.item)) throw new Error(`«${id.item.text}» ${a.que === 'comprado' ? 'ya está marcado como comprado' : 'no está marcado como comprado'}.`)
        const h = id.ok === 'uno' ? id : hallaCompra(dicho, sirven)
        if (h.ok === 'varios') return pregunta(id.ok === 'varios' ? 'ese renglón' : dicho, `cuales.${i}`, h.items.map((l) => ({ id: l.id, label: renglonDe(l) })))
        if (h.ok === 'ninguno') throw new Error(`No encontré «${dicho.trim()}» en Por comprar${a.que === 'comprado' ? ', entre lo que falta' : a.que === 'falta' ? ', entre lo comprado' : ''}.`)
        if (!van.some((l) => l.id === h.item.id)) van.push(h.item)
      }
      const ids = van.map((l) => l.id), antes = van.map(({ id, done, noExpense }) => ({ id, ...(done && { done }), ...(noExpense && { noExpense }) }))
      const huella = JSON.stringify(van.map((l) => [l.id, l.text, l.done, l.expenseId, l.noExpense, l.supplier, l.jobId]))
      if (a.que === 'quitar') {
        const compradas = van.some((l) => l.done)
        return {
          title: 'Borrar de Por comprar', lines: van.map(renglonDe), huella, visto: huella, soloDedo: true, peligro: { recuperable: !compradas, arrastra: [] },
          run: async () => { await removeShop(ids); return { message: van.length === 1 ? 'Se borró de Por comprar.' : `Se borraron ${van.length} de Por comprar.`, link: '/material-necesario', deshacer: { como: 'compras', que: 'quitadas', ids } } },
        }
      }
      const si = a.que === 'comprado'
      return {
        title: si ? 'Marcar como comprado' : 'Regresar a lo que falta comprar',
        lines: [...van.map((l) => `${l.text}: de ${si ? 'por comprar a comprado' : 'comprado a por comprar'}`), si ? (a.gasto_aparte ? 'Su gasto va aparte: la lista ya no lo pregunta.' : 'No anota ningún gasto.') : van.some((l) => l.expenseId) ? 'Su gasto ya está anotado y se queda.' : ''].filter(Boolean),
        huella, visto: huella,
        run: async () => {
          await (si && a.gasto_aparte ? changeShop(ids, { done: new Date().toISOString(), noExpense: true }) : tickShop(ids, si))
          return { message: si ? 'Marcado como comprado.' : 'Regresó a lo que falta comprar.', link: '/material-necesario', deshacer: { como: 'compras', que: 'marcadas', ids, antes } }
        },
      }
    }
    case 'estado_cita': {
      const h = porId(a.cita_id, await db.appointment.where('businessId').equals(business.id).filter((x) => !x.deletedAt).toArray())
      const ap = h.ok === 'uno' ? h.item : undefined
      if (!ap) throw new Error('No encontré esa cita en la agenda.')
      return {
        title: a.hecha ? 'Marcar cita como hecha' : 'Desmarcar cita',
        lines: [`${kindLabel(ap.kind)} · ${formatDayLong(ap.date)}, ${formatTime(ap.time).toLowerCase()}`, (ap.contactId && (await db.contact.get(ap.contactId))?.name) || '', ap.title].filter(Boolean),
        huella: `${ap.id}|${ap.date}`,
        run: async () => { await setAppointmentDone(ap.id, a.hecha); return { message: a.hecha ? 'Cita marcada como hecha.' : 'Cita desmarcada.', link: '/agenda' } },
      }
    }
    case 'material': {
      const h = busca(a.material_id ?? '', a.nombre, listMaterials(business))
      if (h.ok === 'varios') return pregunta(a.nombre, 'material_id', h.items.map((x) => ({ id: x.id, label: `${x.name} · hay ${x.stock} ${x.unit}` })), a.cambio >= 0)
      const m = h.ok === 'uno' ? h.item : undefined
      if (!m && !a.nombre.trim()) throw new Error('Dime de qué material.')
      if (!m && a.cambio < 0) throw new Error(`No encontré el material «${a.nombre.trim()}».`)
      const unit = UNITS.includes(a.unidad) ? a.unidad : ''
      const lines = [a.cambio ? `${a.cambio > 0 ? 'Sumar' : 'Restar'} ${Math.abs(a.cambio)}${m ? ` (queda ${Math.max(0, m.stock + a.cambio)})` : ''}` : '', a.existencia >= 0 ? `Existencia: ${a.existencia}` : '', a.minimo >= 0 ? `Mínimo: ${a.minimo}` : '', unit && `Unidad: ${unit}`].filter(Boolean)
      if (!lines.length) throw new Error('No dijiste qué cambiar del material.')
      return {
        title: m ? `Material: ${porId(a.nombre, [m]).ok === 'uno' ? m.name : conDicho(m.name, a.nombre)}` : `Material nuevo: ${a.nombre.trim()}`,
        lines,
        huella: `${m?.id}`,
        run: async () => {
          if (m && a.existencia < 0 && a.minimo < 0 && !unit) await adjustMaterial(business.id, m.id, a.cambio)
          else await saveMaterial(business.id, { id: m?.id, name: m?.name ?? a.nombre, unit: unit || m?.unit || 'piezas', stock: Math.max(0, (a.existencia >= 0 ? a.existencia : (m?.stock ?? 0)) + (a.existencia >= 0 ? 0 : a.cambio)), min: a.minimo >= 0 ? a.minimo : m?.min, prices: m?.prices })
          return { message: 'Material actualizado.', link: '/material' }
        },
      }
    }
    case 'retazo': {
      const l = Math.round(Math.max(a.largo_mm, a.ancho_mm)), w = Math.round(Math.min(a.largo_mm, a.ancho_mm))
      if (!(l > 0 && w > 0 && a.grosor_mm > 0)) throw new Error('Faltan las medidas del retazo.')
      return {
        title: 'Retazo para la retacera',
        lines: [`${l} × ${w} mm · ${a.tipo} de ${a.grosor_mm} mm · ${a.color || 'sin color'}`],
        huella: '',
        run: async () => { await addOffcut(business.id, { l, a: w, esp: a.grosor_mm, color: a.color.trim(), kind: a.tipo }); return { message: 'Retazo guardado.', link: '/material' } },
      }
    }
    case 'mensaje': {
      const tipos = { customer: 'cliente', supplier: 'proveedor' }
      const clientes = await contactos(business, 'customer'), proveedores = await contactos(business, 'supplier')
      const verProveedores = !!actor && can(actor, 'expenses')
      const h = busca(a.contacto_id, a.nombre, verProveedores ? [...clientes, ...proveedores] : clientes)
      // Quien no puede ver proveedores tampoco ve aquí su nombre ni su teléfono.
      if (!verProveedores && h.ok === 'ninguno' && !phone(a.telefono) && busca(a.contacto_id, a.nombre, proveedores).ok !== 'ninguno') throw new Error(`No tienes permiso para ${NO_PUEDES.expenses}. Pídeselo al dueño.`)
      // Con el número dicho ya se sabe a quién va.
      if (h.ok === 'varios' && !phone(a.telefono)) return pregunta(a.nombre || 'ese contacto', 'contacto_id', h.items.map((x) => ({ id: x.id, label: `${quien(x)} · ${tipos[x.type]}` })))
      const c = h.ok === 'uno' ? h.item : undefined
      const tel = phone(a.telefono) || c?.phone || ''
      return {
        title: `Mensaje para ${c ? conDicho(c.name, a.nombre) : a.nombre}`,
        huella: `${c?.id}`,
        // El número al que se va a abrir siempre a la vista: así se nota si no es el del cliente.
        lines: [tel ? `Para el ${tel}${c?.phone && phone(c.phone) !== tel ? ` (el guardado de ${c.name} es ${c.phone})` : ''}` : '(Sin teléfono guardado: WhatsApp te pedirá elegir el contacto.)', a.texto],
        open: { href: whatsappLink(a.texto, tel, business.country), label: 'Abrir en WhatsApp', external: true },
        run: async () => ({ message: 'Mensaje listo.' }),
      }
    }
    case 'abrir_pantalla': {
      const de = SCREENS[a.pantalla || 'inicio']
      if (!de) throw new Error('Esa pantalla no la tiene esta versión. Actualiza la app: ciérrala y vuelve a abrirla con internet.')
      const [to, label] = de
      return { title: label, lines: [a.motivo], huella: '', open: { href: to, label: `Ir a ${label}`, external: false }, run: async () => ({ message: '' }) }
    }
    case 'meta_mes': {
      const amount = cents(a.monto)
      return {
        title: 'Meta de ventas del mes',
        lines: [amount ? `Nueva meta: ${money(amount)}` : 'Quitar la meta'],
        huella: '', soloDedo: true,
        run: async () => { await saveMonthGoal(business.id, amount || undefined); return { message: amount ? `Meta puesta: ${money(amount)}.` : 'Meta quitada.', link: '/corte' } },
      }
    }
    case 'precio_linea': {
      const t = LEAD_TYPES.find(([k]) => k === a.tipo)
      if (!t || !(a.precio_por_metro > 0)) throw new Error('Falta el mueble o el precio.')
      return {
        title: 'Precio del cotizador en línea',
        lines: [`${t[1]}: de ${money(leadPricesOf(business)[t[0]])} a ${money(cents(a.precio_por_metro))} por metro`],
        huella: `${leadPricesOf(business)[t[0]]}`, soloDedo: true,
        run: async () => { await saveLeadPrices(business.id, { ...leadPricesOf(business), [t[0]]: cents(a.precio_por_metro) }); return { message: 'Precio actualizado.', link: '/negocio' } },
      }
    }
    default: {
      if (esRegistro(a)) return armarRegistro(business, a, actor, today)
      if (esTurno(a)) return armarTurno(business, a, today)
      throw new Error('Eso todavía no lo puede hacer esta versión. Actualiza la app: ciérrala y vuelve a abrirla con internet.')
    }
  }
}
