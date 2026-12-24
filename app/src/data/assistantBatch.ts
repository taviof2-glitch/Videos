// El lote del asistente: lo que propuso y falta confirmar, paso por paso. Se guarda en el teléfono como JSON puro.
// Aquí no se escribe nada hasta `confirmar`, y cada paso se vuelve a armar en ese momento: si ya no es lo que la persona vio, no corre.
import { traeMedidas } from './noteReader'
import { prepareAction, type AppAction, type Deshacer, type Prepared, type Resultado, type Tipo } from './actions'
import { esRegistro, QUE_BORRAR } from './registros'
import { esTurno } from './turnos'
import { removeAppointment, updateAppointment } from './agenda'
import { listShifts, listWorkers, removeShift, saveShift, undoWorkerPay } from './attendance'
import { executeSale, planSale, saleLines, type SaleAction, type SalePlan } from './assistant'
import { deleteContact } from './contacts'
import { db } from './db'
import { replacePayment, voidPayment } from './debts'
import { STAGES } from './jobs'
import { formatMoney } from './money'
import { deleteQuote, listQuotes, updateQuote } from './quotes'
import { mismoNombre, NUEVO, parecido } from './resolve'
import { refreshSheet, removeNote, saveNote } from './notes'
import { OCULTO, traeOculto } from './privado'
import { roundQty } from './quantity'
import { changeShop, removeShop, restoreShop } from './shoppingNotes'
import { can, currentActor, listEmployees, type Actor, type Permission } from './team'
import { updateExpense, updateSale, voidTransaction } from './transactions'
import { restoreTrash, type TrashKind } from './trash'
import type { Business } from './types'

export type Accion = AppAction | SaleAction
export type Estado = 'pendiente' | 'haciendo' | 'hecho' | 'fallo' | 'quitado'
export type PasoId = `a${number}`
export interface Paso {
  id: PasoId
  action: Accion
  estado: Estado
  titulo: string
  lineas: string[]
  creado?: { tipo: Tipo; id: string }
  deshacer?: Deshacer
  error?: string
  /** Lo que la tarjeta necesita saber además de sus renglones (ver `Prepared`). */
  open?: Prepared['open']
  escoger?: Prepared['escoger']
  peligro?: Prepared['peligro']
  soloDedo?: boolean
  boton?: string
  visto?: string
  /** Ya guardado: qué se dijo, dónde se ve y cuándo fue (ISO). */
  mensaje?: string
  link?: string
  cuando?: string
  /** Cómo quedó el registro al guardarlo: si ya no está igual, alguien lo cambió y no se deshace. */
  sello?: string
  /** El anticipo que se anotó junto con la venta: se va con ella. */
  anticipo?: string
  deshecho?: boolean
  /** Los pasos de antes cuyo registro cambió con este: cómo estaba (`antes`) y cómo lo dejó. Al deshacer este, vuelve a estar como en `antes`. */
  movio?: { id: PasoId; antes: string; sello: string }[]
  /** Propio de esta propuesta: dos ventanas con el mismo lote pueden hacer cada una su «a2», y no son lo mismo. */
  uid?: string
  /** Cuándo se propuso (ms). */
  at?: number
  /** Sube en cada cambio: entre dos copias del mismo paso vale la mayor. */
  n: number
}
/** `desde`: el número del primer paso; sigue la cuenta del lote anterior para que «a3» nunca sea dos cosas en la misma plática. */
export interface Lote { v: 1; id: string; businessId: string; at: string; desde: number; pasos: Paso[] }
/** `venta`: lo que pide `SaleCard`. */
export type PreparadoLote = Prepared & { venta?: SalePlan }

export const HORAS_DESHACER = 24
const MONTO_GRANDE = 500_000
const NO_SABE = 'Eso todavía no lo puede hacer esta versión. Actualiza la app: ciérrala y vuelve a abrirla con internet.'
const CAMBIO = 'Cambió desde que lo viste y no se ha guardado. Revísalo y confírmalo.'
const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : 'No se pudo guardar')
const num = (id: string) => Number(id.replace(/\D/g, ''))

export function nuevoLote(businessId: string, anterior?: Lote): Lote {
  return { v: 1, id: crypto.randomUUID(), businessId, at: new Date().toISOString(), desde: anterior ? siguiente(anterior) : 1, pasos: [] }
}
const siguiente = (l: Lote) => Math.max(l.desde - 1, ...l.pasos.map((p) => num(p.id))) + 1

// ---------------------------------------------------------------------------------------------------------------------
// Lo último que se sabe de cada lote. La pantalla puede traer una copia atrasada (doble toque, o el asistente propuso algo
// mientras se guardaba): sin esto un paso ya hecho volvería a «pendiente» y se guardaría dos veces.

const vivos = new Map<string, Lote>()
type EnCurso = { que: 'confirmar' | 'deshacer'; p: Promise<unknown> }
const enCurso = new Map<string, EnCurso>()

function alDia(l: Lote): Lote {
  const v = vivos.get(l.id)
  if (!v || v === l) return l
  const por = new Map(l.pasos.map((p) => [p.id, p]))
  for (const p of v.pasos) if (p.n >= (por.get(p.id)?.n ?? -1)) por.set(p.id, p)
  return { ...l, pasos: [...por.values()].sort((a, b) => num(a.id) - num(b.id)) }
}
function pon(l: Lote, id: PasoId, cambio: Partial<Paso>): Lote {
  const hoy = alDia(l)
  const next = { ...hoy, pasos: hoy.pasos.map((p) => (p.id === id ? limpio({ ...p, ...cambio, n: p.n + 1 }) : p)) }
  vivos.set(l.id, next)
  return next
}
/** Sin campos en `undefined`: así lo guardado y lo de memoria son iguales. */
const limpio = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

/** Se está guardando (o deshaciendo) en este momento. Un paso «haciendo» sin esto se quedó a medias al cerrarse la app. */
export const enMarcha = (l: Lote): boolean => enCurso.has(l.id)

// ---------------------------------------------------------------------------------------------------------------------
// La forma de cada acción: lo que manda el modelo se revisa y se completa aquí. Una acción nueva se agrega a esta lista.

type Campo = { t: 'texto' | 'numero' | 'si_no' | 'minutos' | 'textos'; menos1?: true; opcional?: true; /** Solo sirve para encontrar algo (o se revisa aparte): puede traer lo tapado. */ busca?: true; /** «-» es quitarlo, y vacío, que no cambia. */ guion?: true } | { t: 'de'; de: readonly string[]; opcional?: true; /** No se supone: sin él, la propuesta se regresa. */ pide?: true } | { t: 'renglones'; de: Record<string, Campo> }
const texto: Campo = { t: 'texto' }, textos: Campo = { t: 'textos' }, numero: Campo = { t: 'numero' }, siNo: Campo = { t: 'si_no' }
const sinCambio: Campo = { t: 'numero', menos1: true }, textoOp: Campo = { t: 'texto', opcional: true }, numeroOp: Campo = { t: 'numero', opcional: true }
const quitable: Campo = { t: 'texto', guion: true }
// Lo que dice cuál es, y las notas que revisa `otroTexto`.
const cual: Campo = { t: 'texto', busca: true }, cuales: Campo = { t: 'textos', busca: true }, notaEntera: Campo = { t: 'texto', guion: true, busca: true }
const uno = (...de: string[]): Campo => ({ t: 'de', de })
const pide = (...de: string[]): Campo => ({ t: 'de', de, pide: true })
const METODOS = ['efectivo', 'transferencia', 'tarjeta', 'otro'], metodo = uno(...METODOS)
const renglon = { nombre: texto, producto_id: texto, cantidad: numero, precio: numero }

const FORMA: Record<Accion['type'], Record<string, Campo>> = {
  venta: { cliente: texto, cliente_id: texto, telefono: texto, productos: { t: 'renglones', de: { ...renglon, medidas: texto } }, pago: uno('contado', 'fiado'), metodo, anticipo: numero, encargo: siNo, fecha: textoOp, vence: textoOp },
  gasto: { concepto: texto, monto: numero, categoria: texto, proveedor: texto, proveedor_id: texto, pago: uno('contado', 'credito'), metodo, fecha: textoOp, obra: textoOp },
  abono: { nombre: texto, contacto_id: texto, de: uno('cliente', 'proveedor'), monto: numero, metodo, fecha: textoOp },
  cotizacion: { cliente: texto, cliente_id: texto, telefono: texto, titulo: texto, lineas: { t: 'renglones', de: renglon }, anticipo: numero, iva: siNo, vigencia_dias: numero },
  estado_cotizacion: { numero, estado: uno('aceptada', 'rechazada', 'obra') },
  obra: { referencia: texto, etapa: uno('', ...STAGES), fecha_entrega: texto, nota: texto, liquidado: uno('', 'si', 'no'), horas_reales: sinCambio, material_real: sinCambio, cambio: texto, cambio_monto: numeroOp, metodo: { t: 'de', de: METODOS, opcional: true } },
  cita: { tipo: uno('medir', 'instalar', 'entregar', 'otro', 'recordatorio'), fecha: texto, hora: texto, cliente: texto, cliente_id: texto, titulo: texto, direccion: texto, nota: texto, avisos_minutos: { t: 'minutos', opcional: true } },
  estado_cita: { cita_id: texto, hecha: siNo },
  material: { nombre: texto, cambio: numero, existencia: sinCambio, minimo: sinCambio, unidad: texto, material_id: textoOp },
  retazo: { largo_mm: numero, ancho_mm: numero, grosor_mm: numero, color: texto, tipo: uno('tablero', 'fondo') },
  mensaje: { nombre: texto, contacto_id: texto, telefono: texto, texto },
  abrir_pantalla: { pantalla: texto, motivo: texto },
  meta_mes: { monto: numero },
  precio_linea: { tipo: texto, precio_por_metro: numero },
  pago_taller: { nombre: texto, monto: numero, metodo },
  producto: { nombre: texto, producto_id: texto, precio: sinCambio, costo: sinCambio, existencias: sinCambio, sobre_pedido: uno('', 'si', 'no'), descripcion: texto },
  contacto: { nombre: texto, contacto_id: texto, tipo: uno('cliente', 'proveedor'), telefono: texto },
  nota: { texto, cliente: texto, cliente_id: texto, direccion: texto, cita_id: texto, libre: siNo },
  agregar_nota: { nota: cual, nota_id: texto, texto },
  compras: { renglones: textos, obra: texto, proveedor: texto, proveedor_id: texto },
  marcar_compras: { que: pide('comprado', 'falta', 'quitar'), cuales, gasto_aparte: siNo },
  cambiar_cita: { cita: cual, cita_id: texto, tipo: uno('', 'medir', 'instalar', 'entregar', 'otro', 'recordatorio'), fecha: texto, hora: quitable, cliente: quitable, cliente_id: texto, titulo: quitable, direccion: quitable, nota: notaEntera, nota_agregar: textoOp, avisos_minutos: { t: 'minutos', opcional: true } },
  corregir_venta: { venta: cual, venta_id: texto, monto: sinCambio, concepto: quitable, fecha: texto, metodo: uno('', ...METODOS), cliente: quitable, cliente_id: texto, pago: uno('', 'contado', 'fiado'), vence: quitable },
  corregir_gasto: { gasto: cual, gasto_id: texto, monto: sinCambio, concepto: quitable, fecha: texto, metodo: uno('', ...METODOS), categoria: quitable, proveedor: quitable, proveedor_id: texto, obra: quitable, pago: uno('', 'contado', 'credito'), vence: quitable },
  corregir_abono: { abono: cual, abono_id: texto, monto: sinCambio, fecha: texto, metodo: uno('', ...METODOS) },
  cambiar_cotizacion: { cotizacion: cual, cotizacion_id: texto, titulo: quitable, cliente: texto, cliente_id: texto, vence: texto, anticipo: sinCambio, notas: notaEntera, notas_agregar: textoOp },
  borrar: { que: pide(...QUE_BORRAR), cual, id: texto },
  recuperar: { cual, id: texto },
  asistencia: { trabajador: texto, trabajador_id: texto, que: pide('entrada', 'salida', 'falta', 'turno'), dia: texto, hora: texto, hora_salida: texto, comida_min: sinCambio, turno_id: texto },
  pago_semana: { trabajador: texto, trabajador_id: texto, semana: texto, metodo },
}
const MAX_RENGLONES = 50
type Suelta = Record<string, unknown>

function valorDe(campo: string, c: Campo, v: unknown): unknown {
  const mal = () => new Error(`No entendí «${campo}»: ${String(typeof v === 'object' ? JSON.stringify(v) : v).slice(0, 60)}.`)
  if (v === undefined || v === null) {
    if ('opcional' in c && c.opcional) return undefined
    if ('pide' in c && c.pide) throw new Error(`Falta decir «${campo}»: ${c.de.join(', ')}.`)
    return c.t === 'texto' ? '' : c.t === 'numero' ? (c.menos1 ? -1 : 0) : c.t === 'si_no' ? false : c.t === 'de' ? (c.de.includes('') ? '' : c.de[0]) : []
  }
  // Al asistente le llega así lo privado: guardarlo borraría lo que de verdad dice.
  if ((c.t === 'texto' || c.t === 'textos') && !c.busca && (Array.isArray(v) ? v : [v]).some(traeOculto)) throw new Error(`«${campo}» trae ${OCULTO}, que tapa un dato privado, y al guardarlo se perdería. Deja ese campo sin cambio y manda aparte solo lo nuevo, o que lo cambie la persona en su pantalla.`)
  switch (c.t) {
    case 'texto': if (typeof v !== 'string' && typeof v !== 'number') throw mal(); return String(v)
    case 'numero': {
      // «$1,250.50»: la coma solo separa miles.
      const s = String(v).trim().replace(/^\$\s*/, ''), n = typeof v === 'number' ? v : /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? Number(s.replace(/,/g, '')) : s ? Number(s) : NaN
      if (!Number.isFinite(n)) throw mal()
      return n
    }
    case 'si_no': if (typeof v === 'boolean') return v; if (/^(s[ií]|true)$/i.test(String(v))) return true; if (/^(no|false)$/i.test(String(v))) return false; throw mal()
    case 'de': if (!c.de.includes(v as string)) throw mal(); return v
    case 'minutos': {
      const l = Array.isArray(v) ? v : String(v).split(',').map((x) => x.trim()).filter(Boolean)
      return l.map((x) => { const n = Number(x); if (!Number.isInteger(n) || n < 0) throw mal(); return n })
    }
    case 'textos': {
      const l = Array.isArray(v) ? v : String(v).split(/[\n;]/)
      if (l.length > MAX_RENGLONES || l.some((x) => typeof x !== 'string' && typeof x !== 'number')) throw mal()
      return l.map((x) => String(x).trim()).filter(Boolean)
    }
    case 'renglones': {
      if (!Array.isArray(v) || v.length > MAX_RENGLONES || v.some((x) => !x || typeof x !== 'object')) throw mal()
      return v.map((x) => conForma(c.de, x as Suelta))
    }
  }
}
function conForma(f: Record<string, Campo>, o: Suelta): Suelta {
  const out: Suelta = {}
  for (const [k, c] of Object.entries(f)) { const v = valorDe(k, c, o[k]); if (v !== undefined) out[k] = v }
  return out
}
function leer(raw: unknown): Accion {
  const o = raw as Suelta | null, type = o && typeof o === 'object' ? o.type : undefined
  if (typeof type !== 'string' || !Object.hasOwn(FORMA, type)) throw new Error(NO_SABE)
  return { type, ...conForma(FORMA[type as Accion['type']], o!) } as Accion
}

// ---------------------------------------------------------------------------------------------------------------------
// Un paso que usa lo de otro: `@a1` en un campo de id, o el mismo nombre nuevo dicho dos veces.

const REF = /^@a(\d+)$/
/** Se espera a otro paso: no es un fallo. */
class Espera extends Error {}

type Persona = { id: 'cliente_id' | 'proveedor_id' | 'contacto_id'; nombre: 'cliente' | 'proveedor' | 'nombre'; tipo: 'cliente' | 'proveedor' }
function personaDe(a: Accion): Persona | undefined {
  switch (a.type) {
    case 'venta': case 'cotizacion': case 'cita': case 'nota': case 'cambiar_cita': case 'corregir_venta': case 'cambiar_cotizacion': return { id: 'cliente_id', nombre: 'cliente', tipo: 'cliente' }
    case 'gasto': case 'compras': case 'corregir_gasto': return { id: 'proveedor_id', nombre: 'proveedor', tipo: 'proveedor' }
    case 'mensaje': return { id: 'contacto_id', nombre: 'nombre', tipo: 'cliente' }
    case 'abono': return { id: 'contacto_id', nombre: 'nombre', tipo: a.de }
    case 'contacto': return { id: 'contacto_id', nombre: 'nombre', tipo: a.tipo }
    default: return undefined
  }
}
const NOMBRE = { cliente: 'Cliente', proveedor: 'Proveedor' }
/** El nombre de quien da de alta este paso, si da de alta a alguien. */
function altaDe(p: Paso, tipo: 'cliente' | 'proveedor'): string | undefined {
  const q = personaDe(p.action)
  if (!q || q.tipo !== tipo) return undefined
  const nombre = String((p.action as unknown as Suelta)[q.nombre]).trim()
  const alta = p.action.type === 'contacto' ? p.titulo === `${NOMBRE[tipo]} nuevo` : p.lineas.includes(`${NOMBRE[tipo]} nuevo: ${nombre}`)
  return nombre && alta ? nombre : undefined
}
/** El contacto que quedó con ese paso ya guardado. */
async function contactoDe(p: Paso, tipo: 'cliente' | 'proveedor') {
  if (!p.creado) return undefined
  const { tipo: que, id } = p.creado
  const cid = que === tipo ? id : que === 'venta' || que === 'gasto' ? (await db.txn.get(id))?.contactId : que === 'cita' ? (await db.appointment.get(id))?.contactId : que === 'cotizacion' ? (await db.quote.get(id))?.contactId : undefined
  const c = cid ? await db.contact.get(cid) : undefined
  return c && !c.deletedAt && c.type === (tipo === 'cliente' ? 'customer' : 'supplier') ? c : undefined
}
/** Qué tipo de registro cabe en cada campo que no es una persona. */
const CABE: Record<string, Tipo[]> = { producto_id: ['producto'], material_id: ['material'], cita_id: ['cita'], venta_id: ['venta'], gasto_id: ['gasto'], abono_id: ['abono'], cotizacion_id: ['cotizacion'], nota_id: ['nota'], obra: ['venta', 'cotizacion', 'obra'], referencia: ['venta', 'cotizacion', 'obra'] }

/** La acción con los ids de verdad. `hacer`: ya se va a guardar, todo de lo que depende tiene que estar hecho. `de`: el paso que da de alta a su cliente o proveedor. */
async function amarrar(l: Lote, id: PasoId | undefined, a0: Accion, hacer: boolean): Promise<{ a: Accion; de?: number }> {
  const a = structuredClone(a0) as unknown as Suelta
  const antes = l.pasos.filter((p) => !id || num(p.id) < num(id))
  const busca = (n: number): Paso => {
    const p = antes.find((x) => num(x.id) === n)
    if (!p) throw new Error(`No hay un paso ${n} en lo que está por confirmar: usa el id o el nombre.`)
    if (p.estado === 'quitado' || p.estado === 'fallo') throw new Error(`El paso ${n} no se guardó, así que esto no se puede hacer.`)
    if (p.estado !== 'hecho' && hacer) throw new Espera(`Primero confirma el paso ${n}.`)
    return p
  }
  let de: number | undefined
  const q = personaDe(a0)
  if (q) {
    const dicho = String(a[q.id] ?? '').trim(), ref = REF.exec(dicho), nombre = String(a[q.nombre] ?? '')
    const suyo = ref ? busca(Number(ref[1]))
      // El mismo nombre nuevo dos veces es la misma persona. Un mensaje o un abono no dan de alta a nadie, pero sí pueden ser para ella.
      : (!dicho || dicho === NUEVO) && a0.type !== 'contacto' ? antes.find((p) => (p.estado === 'hecho' || p.estado === 'pendiente') && mismoNombre(altaDe(p, q.tipo) ?? '', nombre)) : undefined
    if (suyo) {
      const c = suyo.estado === 'hecho' ? await contactoDe(suyo, q.tipo) : undefined, alta = altaDe(suyo, q.tipo)
      // El número dice una persona y el nombre dice otra: no se escoge por ella.
      const son = [alta, c?.name].filter((x) => !!x) as string[]
      if (ref && nombre.trim() && son.length && !son.some((x) => mismoNombre(x, nombre) || parecido(nombre, x) >= 0.9)) throw new Error(`El paso ${num(suyo.id)} es de «${son[0]}» y dijiste «${nombre.trim()}»: deja solo uno de los dos.`)
      if (c) { a[q.id] = c.id; a[q.nombre] = c.name }
      else if (suyo.estado === 'pendiente' && alta) {
        if (hacer) throw new Espera(`Primero confirma el paso ${num(suyo.id)}.`)
        de = num(suyo.id); a[q.id] = NUEVO; a[q.nombre] = alta
        if (a0.type === 'mensaje' && !a.telefono && 'telefono' in suyo.action) a.telefono = suyo.action.telefono
      } else if (ref) throw new Error(`El paso ${num(suyo.id)} no da de alta a ese ${q.tipo}: usa su nombre o su id.`)
    }
  }
  const otro = async (o: Suelta, campo: string) => {
    const ref = REF.exec(String(o[campo] ?? '').trim())
    if (!ref) return
    const p = busca(Number(ref[1]))
    if (p.estado === 'hecho' && p.creado && CABE[campo].includes(p.creado.tipo)) {
      o[campo] = p.creado.id
      if (campo === 'producto_id') o.nombre = (await db.product.get(p.creado.id))?.name ?? o.nombre
    } else if (p.estado === 'pendiente' && campo === 'producto_id' && o !== a && p.action.type === 'producto' && p.titulo === 'Producto nuevo') { o[campo] = ''; o.nombre = p.action.nombre.trim() }
    else throw new Error(p.estado === 'hecho' ? `El paso ${num(p.id)} no creó lo que hace falta aquí.` : `Eso se puede hasta que se guarde el paso ${num(p.id)}: confírmalo y vuelve a pedirlo.`)
  }
  for (const campo of Object.keys(CABE)) if (campo in a) await otro(a, campo)
  for (const lista of [a.productos, a.lineas]) if (Array.isArray(lista)) for (const r of lista as Suelta[]) {
    await otro(r, 'producto_id')
    // Un id de menos de 8 letras no dice cuál es.
    if (String(r.producto_id).trim().length < 8) r.producto_id = ''
  }
  return { a: a as unknown as Accion, ...(de && { de }) }
}

// ---------------------------------------------------------------------------------------------------------------------
// Armar la tarjeta

async function revisaQuien(business: Business, actor: Actor) {
  const ahora = await currentActor(business.id)
  if (!actor || !ahora) throw new Error('Primero entra con tu PIN.')
  return ahora
}

/** La venta usa lo mismo que su tarjeta de siempre: `planSale` para verla y `executeSale` para guardarla. */
async function prepararVenta(business: Business, a: SaleAction, actor: Actor): Promise<PreparadoLote> {
  await revisaQuien(business, actor)
  const plan = await planSale(business, a)
  if (plan.escoger) return { title: plan.escoger.title, lines: plan.escoger.opciones.map((o) => o.label), escoger: { campo: 'cliente_id', opciones: plan.escoger.opciones }, venta: plan, run: async () => { throw new Error('Primero escoge de qué cliente es la venta.') } }
  const huella = (p: SalePlan) => JSON.stringify([p.contact?.id, p.newContact, p.lines.map((x) => [x.product?.id, x.quantity, x.priceCents]), p.credit, p.advanceCents, p.day, p.dueDate, p.escoger])
  return {
    title: 'Venta por confirmar', lines: saleLines(plan, business.currency), venta: plan, ...(plan.totalCents > MONTO_GRANDE && { soloDedo: true }),
    run: () => db.transaction('rw', db.tables, async () => {
      // Cliente, productos, venta, anticipo y obra van juntos: si algo falla no queda nada a medias y se puede volver a intentar.
      await revisaQuien(business, actor)
      if (huella(await planSale(business, a)) !== huella(plan)) throw new Error('Esto cambió desde que se armó la tarjeta y no se guardó. Revisa y vuelve a pedirlo.')
      const sale = await executeSale(business, a)
      return { message: `Venta registrada por ${formatMoney(sale.amountCents, business.currency)}.`, link: `/venta/${sale.id}`, creado: { tipo: 'venta', id: sale.id }, deshacer: { como: 'borrar', tipo: 'venta', id: sale.id } } satisfies Resultado
    }),
  }
}

async function armar(l: Lote, id: PasoId | undefined, action: Accion, business: Business, actor: Actor, hacer: boolean): Promise<PreparadoLote> {
  if (l.businessId !== business.id) throw new Error('Esto se pidió en otro negocio.')
  const { a, de } = await amarrar(l, id, action, hacer)
  const b = (await db.business.get(business.id)) ?? business
  const prep: PreparadoLote = a.type === 'venta' ? await prepararVenta(b, a, actor) : await prepareAction(b, a, actor)
  if (!de) return prep
  return { ...prep, lines: prep.lines.map((x) => x.replace(/^(Cliente|Proveedor) nuevo: (.*)$/, `$1: $2 (nuevo, el del paso ${de})`).replace(/^(Cliente: .*) \(sin darlo de alta\)$/, `$1 (nuevo, el del paso ${de})`)) }
}
const vista = (p: Prepared) => ({ titulo: p.title, lineas: p.lines, open: p.open, escoger: p.escoger, peligro: p.peligro, soloDedo: p.soloDedo, boton: p.boton, visto: p.visto })

/** ¿Es lo mismo que la persona vio? Solo se acepta que lo «nuevo» ya exista cuando lo dio de alta otro paso de este lote. */
function esLoQueVio(l: Lote, p: Paso, prep: Prepared): boolean {
  const hechos = l.pasos.filter((x) => x.estado === 'hecho')
  const igual = (vio: string, hay: string) => {
    if (vio === hay) return true
    const persona = /^(.*) \(nuevo, el del paso \d+\)$/.exec(vio)
    if (persona) return persona[1] === hay
    const cat = /^(Categoría: .*) \(nueva\)$/.exec(vio)
    if (cat) return cat[1] === hay && hechos.some((x) => x.lineas.includes(vio))
    const prod = /^[\d.]+ × (.+), producto nuevo: /.exec(vio)
    return !!prod && vio.replace(', producto nuevo: ', ': ') === hay && hechos.some((x) => (x.titulo === 'Producto nuevo' && x.lineas[0] === prod[1]) || x.lineas.some((y) => /^[\d.]+ × (.+), producto nuevo: /.exec(y)?.[1] === prod[1]))
  }
  // Lo que cambió aunque la tarjeta no lo diga: otro teléfono le puso una nota a esa cita.
  return p.visto === prep.visto && p.titulo === prep.title && p.lineas.length === prep.lines.length && p.lineas.every((x, i) => igual(x, prep.lines[i]))
}

/** Agrega una propuesta. No guarda nada; si no se puede armar, el error dice por qué y el lote queda igual. */
export async function agregar(l: Lote, a: unknown, b: Business, actor: Actor): Promise<{ lote: Lote; paso: Paso; prep: PreparadoLote }> {
  const action = leer(a)
  const prep = await armar(alDia(l), undefined, action, b, actor, false)
  const hoy = alDia(l)
  const paso: Paso = limpio({ id: `a${siguiente(hoy)}` as PasoId, action, estado: 'pendiente' as const, ...vista(prep), uid: crypto.randomUUID(), at: Date.now(), n: 0 })
  const lote = { ...hoy, pasos: [...hoy.pasos, paso] }
  vivos.set(l.id, lote)
  return { lote, paso, prep }
}

/** De qué es una propuesta, para saber si otra la corrige. Vacío: dos de esas pueden ir juntas (la etapa de una obra y luego su entrega). */
function sujeto(a: Accion): string {
  switch (a.type) {
    case 'gasto': return a.concepto
    case 'venta': return a.productos.map((p) => p.nombre).sort().join(' y ')
    case 'cotizacion': return a.titulo || a.lineas.map((x) => x.nombre).join(' y ')
    case 'abono': case 'contacto': case 'pago_taller': return a.nombre
    case 'cita': return `${a.tipo} ${a.titulo}`
    case 'estado_cotizacion': return `${a.numero}`
    case 'estado_cita': return a.cita_id
    case 'precio_linea': return a.tipo
    case 'meta_mes': return 'meta'
    default: return ''
  }
}
/** Mismo tipo, misma cosa y misma persona (si las dos la dicen): «mejor fueron 600» y no otro gasto. */
function corrige(a: Accion, b: Accion): boolean {
  if (a.type !== b.type || !mismoNombre(sujeto(a), sujeto(b))) return false
  const q = personaDe(a), quien = (x: Accion) => (q ? String((x as unknown as Suelta)[q.nombre]).trim() : '')
  return !quien(a) || !quien(b) || mismoNombre(quien(a), quien(b)) || parecido(quien(a), quien(b)) >= 0.9 || parecido(quien(b), quien(a)) >= 0.9
}
/**
 * Como `agregar`, para el asistente de antes, que no sabe corregir una tarjeta y propone otra completa: la que corrige se
 * cambia por la nueva. `parecida`: otra del mismo tipo que se quedó, para decirlo. `guardada`: la misma cosa, ya guardada.
 */
export async function agregarOCambiar(l: Lote, a: unknown, b: Business, actor: Actor): Promise<{ lote: Lote; paso: Paso; preps: Record<string, PreparadoLote>; cambiada?: Paso; parecida?: Paso; guardada?: Paso }> {
  const r = await agregar(l, a, b, actor), otras = alDia(r.lote).pasos.filter((p) => p.id !== r.paso.id && p.action.type === r.paso.action.type)
  const cambiada = otras.findLast((p) => (p.estado === 'pendiente' || p.estado === 'fallo') && corrige(p.action, r.paso.action))
  const { lote, preps } = await repasar(cambiada ? quitar(r.lote, [cambiada.id]) : r.lote, b, actor)
  const parecida = cambiada ? undefined : otras.findLast((p) => p.estado === 'pendiente' || p.estado === 'fallo')
  const guardada = cambiada ? undefined : otras.findLast((p) => (p.estado === 'hecho' || p.estado === 'haciendo') && corrige(p.action, r.paso.action))
  return { lote, preps, paso: lote.pasos.find((p) => p.id === r.paso.id)!, ...(cambiada && { cambiada }), ...(parecida && { parecida }), ...(guardada && { guardada }) }
}

/** «Nuevo, el del paso 1» y «nuevo» son lo mismo para quien lo ve: solo cambia quién lo da de alta, porque quitó el otro. */
const sinPaso = (x: string) => x.replace(/^(Cliente|Proveedor): (.*) \(nuevo, el del paso \d+\)$/, '$1 nuevo: $2')

/**
 * Vuelve a armar lo que falta por confirmar: al abrir la app, después de `cambiar` o `quitar`, y al terminar `confirmar`.
 * `preps` trae lo que no se puede guardar en el teléfono (la venta para `SaleCard`).
 */
export async function repasar(l: Lote, b: Business, actor: Actor): Promise<{ lote: Lote; preps: Record<string, PreparadoLote> }> {
  let lote = await loDeOtraVentana(alDia(l))
  const preps: Record<string, PreparadoLote> = {}
  for (const { id } of lote.pasos) {
    const p = lote.pasos.find((x) => x.id === id)!
    if (p.estado !== 'pendiente') continue
    let cambio: Partial<Paso>
    try {
      const prep = await armar(lote, id, p.action, b, actor, false)
      preps[id] = prep
      // Sin título es que la persona lo acaba de cambiar: lo nuevo es lo que pidió. Si cambió por otra cosa, se le avisa.
      const igual = !p.titulo || esLoQueVio(lote, p, prep) || esLoQueVio(lote, { ...p, lineas: p.lineas.map(sinPaso) }, { ...prep, lines: prep.lines.map(sinPaso) })
      cambio = { ...vista(prep), error: igual ? p.error : CAMBIO }
    } catch (e) { cambio = { error: mensajeDe(e) } }
    // Mientras se armaba pudo empezar a guardarse o cambiarse: eso manda.
    lote = alDia(lote)
    if (lote.pasos.find((x) => x.id === id)!.n === p.n) lote = pon(lote, id, cambio)
  }
  return { lote, preps }
}

// ---------------------------------------------------------------------------------------------------------------------
// Cambiar y quitar

const NOMBRE_DE_ID: Record<string, string[]> = { cliente: ['cliente_id'], proveedor: ['proveedor_id'], nombre: ['contacto_id', 'producto_id', 'material_id'], nota: ['nota_id'], cita: ['cita_id'], venta: ['venta_id'], gasto: ['gasto_id'], abono: ['abono_id'], cotizacion: ['cotizacion_id'], cual: ['id'], trabajador: ['trabajador_id', 'turno_id'] }
function ponCampo(o: Suelta, f: Record<string, Campo>, campo: string, valor: string) {
  if (!Object.hasOwn(f, campo) || f[campo].t === 'renglones') throw new Error(`No conozco el campo «${campo}».`)
  const v = valorDe(campo, f[campo], valor === '-' && !('guion' in f[campo]) ? (f[campo].t === 'minutos' ? [] : undefined) : valor)
  if (v === undefined) delete o[campo]
  else o[campo] = v
  // Otro nombre es otra persona u otra cosa: el id que traía ya no vale.
  for (const id of NOMBRE_DE_ID[campo] ?? []) if (id in o) o[id] = ''
}

/** Vacío = sin cambio; «-» = vaciar (o quitar ese renglón). Un renglón: `productos.0.precio`. Luego hay que `repasar`: sin verlo de nuevo no se guarda. */
export function cambiar(l: Lote, id: string, cambios: { campo: string; valor: string }[]): Lote {
  const p = alDia(l).pasos.find((x) => x.id === id)
  if (!p || p.estado === 'quitado') throw new Error(`No hay un paso ${num(id) || id} por confirmar.`)
  if (p.estado === 'hecho') throw new Error('Eso ya se guardó: cámbialo en su pantalla.')
  if (p.estado === 'haciendo') throw new Error('Eso se estaba guardando: revisa primero si quedó.')
  const a = structuredClone(p.action) as unknown as Suelta, f = FORMA[p.action.type]
  // Los nombres primero: así, si también viene el id, no se borra.
  const orden = cambios.filter((c) => c.valor.trim()).sort((x, y) => Number(/_id$/.test(x.campo)) - Number(/_id$/.test(y.campo)))
  const borra: [unknown[], unknown][] = [], sueltos = new Set<string>()
  for (const { campo, valor } of orden) {
    const r = /^(productos|lineas|renglones|cuales)\.(\d+)(?:\.(\w+))?$/.exec(campo), de = r && Object.hasOwn(f, r[1]) ? f[r[1]] : undefined
    if (r && de?.t === 'textos' && !r[3]) {
      const l = a[r[1]] as string[]
      if (l[Number(r[2])] === undefined) throw new Error(`No hay un renglón ${Number(r[2]) + 1}.`)
      // El que se quita se vacía y se saca al final: así los demás números no se recorren.
      l[Number(r[2])] = valor.trim() === '-' ? '' : (valorDe(r[1], de, [valor.trim()]) as string[])[0]; sueltos.add(r[1]); continue
    }
    if (!r || de?.t !== 'renglones') { ponCampo(a, f, campo, valor.trim()); continue }
    const lista = a[r[1]] as Suelta[], fila = lista[Number(r[2])]
    if (!fila) throw new Error(`No hay un renglón ${Number(r[2]) + 1}.`)
    if (r[3]) ponCampo(fila, de.de, r[3], valor.trim())
    else if (valor.trim() === '-') borra.push([lista, fila])
    else throw new Error(`No conozco el campo «${campo}».`)
  }
  for (const [lista, fila] of borra) lista.splice(lista.indexOf(fila), 1)
  for (const k of sueltos) a[k] = (a[k] as string[]).filter(Boolean)
  return pon(l, p.id, { action: a as unknown as Accion, estado: 'pendiente', titulo: '', lineas: [], open: undefined, escoger: undefined, peligro: undefined, soloDedo: undefined, boton: undefined, visto: undefined, error: undefined })
}

/** Cambia un paso y lo vuelve a armar. Si así no se puede (un día que no existe), se queda como estaba y el error dice por qué. */
export async function corregir(l: Lote, id: string, cambios: { campo: string; valor: string }[], b: Business, actor: Actor): Promise<{ lote: Lote; paso: Paso; prep: PreparadoLote }> {
  const antes = alDia(l).pasos.find((x) => x.id === id)
  const { lote, preps } = await repasar(cambiar(l, id, cambios), b, actor)
  const paso = lote.pasos.find((x) => x.id === id)!
  if (preps[id]) return { lote, paso, prep: preps[id] }
  if (paso.estado === 'pendiente' && !paso.titulo && antes) pon(lote, antes.id, { error: undefined, ...antes })
  throw new Error(paso.error ?? 'No se pudo cambiar.')
}

/** Quita lo que no se ha guardado. Lo hecho se queda: para eso está `deshacer`. */
export function quitar(l: Lote, ids: string[]): Lote {
  let lote = alDia(l)
  for (const p of lote.pasos) if (ids.includes(p.id) && (p.estado === 'pendiente' || p.estado === 'fallo' || (p.estado === 'haciendo' && !enMarcha(l)))) lote = pon(lote, p.id, { estado: 'quitado', error: undefined })
  return lote
}

// ---------------------------------------------------------------------------------------------------------------------
// Confirmar

/** Los que entran en «Confirmar todo»: ya vistos, sin nada que escoger y que no son abrir WhatsApp o una pantalla. Lo que cambió se confirma aparte. */
export const confirmables = (l: Lote): PasoId[] => l.pasos.filter((p) => p.estado === 'pendiente' && p.lineas.length > 0 && !p.open && !p.escoger && p.error !== CAMBIO).map((p) => p.id)

/** Hasta aquí se guarda diciendo «sí», sumando todas las tarjetas. */
export const TOPE_VOZ = MONTO_GRANDE
/** Para comparar palabras completas: sin acentos ni signos, y con un espacio a cada lado. */
const plano = (x: string) => ` ${x.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `
/** Sueldos dictados como gasto (sobre `plano`). Ante la duda, el dedo. */
const NOMINA = / (nominas?|sueldos?|salarios?|rayas?|quincenas?|quincenal(es)?|semanal(es)?|semanas? (de|del|a|al|para)|(pago|pagos|paga) (de )?(la|una|esta|su) semana|jornal(es)?|jornadas?|jornaler[oa]s?|mano de obra|horas? extras?|dias? trabajados?|aguinaldos?|vacaciones|destajos?|finiquitos?|liquidacion(es)?|prestaciones|ayudantes?|chalan(es)?|trabajador(es|as?)?|emplead[oa]s?|peon(es)?|personal) /
/** Dinero que se le da a alguien: «Pago a Chuy», «Adelanto para el maestro». Si no es un proveedor que ya se conoce, puede ser del equipo. */
const A_ALGUIEN = / (pago|pagos|abono|adelanto|anticipo|prestamo|vale) (a|al|para) /
const esNomina = (textos: string[]) => NOMINA.test(plano(textos.join(' ')))
const pesosACents = (n: number) => Math.round(Math.max(0, n) * 100)

/** El dinero que mueve un paso (0 si no mueve), o nada si ese tipo siempre se confirma con el dedo. Una acción nueva entra aquí solo a propósito. */
function montoPorVoz(p: Paso, prep: PreparadoLote | undefined): number | undefined {
  const a = p.action
  switch (a.type) {
    // En $0 algo faltó: mejor verla.
    case 'venta': return prep?.venta?.totalCents || undefined
    case 'gasto': return esNomina([a.categoria, ...p.lineas]) || (A_ALGUIEN.test(plano(a.concepto)) && !p.lineas.some((x) => x.startsWith('Proveedor: '))) ? undefined : pesosACents(a.monto)
    case 'abono': return a.de === 'proveedor' && esNomina(p.lineas) ? undefined : pesosACents(a.monto)
    case 'cotizacion': {
      const total = Math.round(a.lineas.reduce((s, l) => s + Math.round(roundQty(l.cantidad) * pesosACents(l.precio)), 0) * (a.iva ? 1.16 : 1))
      // Un anticipo mayor que el total se guarda recortado: no sería lo que se leyó.
      return pesosACents(a.anticipo) > total ? undefined : total
    }
    case 'producto': return Math.max(pesosACents(a.precio), pesosACents(a.costo))
    // Cambiar de etapa además guarda sobrantes y descuenta retazos: la tarjeta no lo dice, así que tampoco se leería.
    case 'obra': return a.etapa || a.liquidado ? undefined : 0
    case 'estado_cita': return a.hecha ? 0 : undefined
    // Una medida se confirma viéndola, también si va en el título o la nota de una cita o de una cotización.
    case 'cita': return traeMedidas(`${a.titulo ?? ''} ${a.nota ?? ''}`) ? undefined : 0
    case 'contacto': case 'material': case 'retazo': case 'compras': return 0
    // La tarjeta dice si se puede (`NotePlan.voz`): una medida para una nota que ya tiene piezas se confirma viéndola.
    case 'nota': case 'agregar_nota': return prep?.monto
    case 'marcar_compras': return a.que === 'quitar' ? undefined : 0
    // Correcciones: lo que sea mayor entre antes y después. Lo delicado (de quién es, fiada o pagada, cuánto fue un abono) ya trae `soloDedo`.
    case 'cambiar_cita': return traeMedidas(`${a.titulo ?? ''} ${a.nota ?? ''} ${a.nota_agregar ?? ''}`) ? undefined : prep?.monto
    case 'cambiar_cotizacion': return traeMedidas(`${a.titulo ?? ''} ${a.notas ?? ''} ${a.notas_agregar ?? ''}`) ? undefined : prep?.monto
    case 'corregir_venta': return prep?.monto
    case 'corregir_gasto': case 'corregir_abono': return esNomina(p.lineas) || p.lineas.some((x) => A_ALGUIEN.test(plano(x))) ? undefined : prep?.monto
    // La entrada y la salida de este momento, como el botón de Horas del equipo; con otra hora cambia lo que se le paga.
    case 'asistencia': return a.que === 'entrada' || a.que === 'salida' ? 0 : undefined
    default: return undefined
  }
}

/** Lo que se guarda y la tarjeta no dice en sus renglones. */
function loQueNoDice(p: Paso, prep: PreparadoLote | undefined): string[] {
  const a = p.action, alta = p.lineas.some((x) => /^Cliente nuevo: /.test(x))
  return [
    ...(prep?.venta?.lines ?? []).filter((l) => l.newProduct?.description).map((l) => `Medidas de ${l.newProduct!.name}: ${l.newProduct!.description}`),
    ...((a.type === 'venta' || a.type === 'cotizacion') && alta && a.telefono.trim() ? [`Teléfono: ${a.telefono.trim()}`] : []),
  ]
}

const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'don', 'dona', 'y'])
/**
 * Cada nombre y apellido de quien cobra en el taller: con PIN, en Horas del equipo, con tarifa en la raya o con horas en el
 * cronómetro de una obra. Se comparan todos: a «José Luis Ruiz» le dicen «Luis».
 */
async function nombresDelEquipo(b: Business): Promise<string[]> {
  const [conPin, enHoras, obras] = await Promise.all([listEmployees(b.id), listWorkers(b.id), listQuotes(b.id)])
  const duenos = new Set(conPin.filter((e) => e.role === 'owner').map((e) => plano(e.name)))
  const cronometro = obras.flatMap((q) => (q.job?.timer?.log ?? []).map((l) => l.who)).filter((x) => !duenos.has(plano(x)))
  const todos = [...conPin.filter((e) => e.role !== 'owner').map((e) => e.name), ...enHoras.map((w) => w.name), ...Object.keys(b.payRates ?? {}), ...cronometro]
  return [...new Set(todos.flatMap((n) => plano(n).trim().split(' ')).filter((x) => x.length > 1 && !PARTICULAS.has(x)))]
}
/** ¿Alguna palabra es uno de esos nombres, o suena igual («Chui» y «Chuy»)? */
const nombra = (textos: string[], nombres: string[]) => plano(textos.join(' ')).trim().split(' ').some((p) => nombres.some((n) => parecido(p, n) >= 0.9))

/** Lo que se lee para guardar con un «sí». `huella`: si ya no es la misma, lo leído no es lo que se guardaría. */
export interface LecturaLote { titulo: string; lineas: string[]; ids: PasoId[]; huella: string }
const faltan = (l: Lote) => l.pasos.filter((p) => p.estado !== 'hecho' && p.estado !== 'quitado')
export const huellaDeLote = (l: Lote | undefined): string => (l ? JSON.stringify([l.id, faltan(l).map((p) => [p.id, p.uid, p.estado, p.titulo, p.lineas, p.action, p.visto])]) : '')

/**
 * Todo lo que falta por confirmar, completo, para leerlo y guardarlo con un «sí». Nada si alguna tarjeta pide el dedo: borrar,
 * abrir, escoger, liquidar, nómina, algo que falló, o si entre todas pasan de `TOPE_VOZ`. `preps`: las de `repasar`.
 */
export async function paraLeer(l: Lote, preps: Record<string, PreparadoLote>, b: Business): Promise<LecturaLote | undefined> {
  const pasos = faltan(l)
  if (!pasos.length || l.businessId !== b.id || enMarcha(l)) return undefined
  const paga = (a: Accion) => a.type === 'gasto' || a.type === 'corregir_gasto' || a.type === 'corregir_abono' || (a.type === 'abono' && a.de === 'proveedor')
  const equipo = pasos.some((p) => paga(p.action)) ? await nombresDelEquipo(b) : []
  let total = 0
  for (const p of pasos) {
    // Lo que cambió desde que se vio sí entra: aquí se vuelve a decir completo.
    if (p.estado !== 'pendiente' || !p.titulo || !p.lineas.length || !preps[p.id] || p.open || p.escoger || p.peligro || p.soloDedo || (p.error && p.error !== CAMBIO)) return undefined
    const cents = montoPorVoz(p, preps[p.id])
    if (cents === undefined || !Number.isFinite(cents)) return undefined
    // Dinero para alguien del equipo es nómina aunque no lo diga.
    if (paga(p.action) && nombra(p.lineas, equipo)) return undefined
    // Un enlace no se lee letra por letra.
    if (p.lineas.some((x) => /https?:\/\//i.test(x))) return undefined
    total += cents
  }
  if (total > TOPE_VOZ) return undefined
  const varios = pasos.length > 1
  return {
    titulo: varios ? `Son ${pasos.length} cosas por confirmar` : pasos[0].titulo,
    lineas: pasos.flatMap((p, i) => [...(varios ? [`${i + 1}: ${p.titulo.replace(/ por confirmar$/, '')}`] : []), ...p.lineas, ...loQueNoDice(p, preps[p.id])]),
    ids: pasos.map((p) => p.id), huella: huellaDeLote(l),
  }
}

/**
 * Guarda esos pasos en orden y para en el primero que no se pueda: lo hecho queda. `guarda` apunta el lote en el teléfono antes
 * y después de cada uno. `alGuardar`: por cada uno guardado, para avisar al equipo y ofrecer el calendario.
 * Un segundo toque mientras guarda recibe la misma respuesta.
 */
export function confirmar(l: Lote, ids: string[], b: Business, actor: Actor, guarda: (l: Lote) => void, alGuardar?: (p: Paso, r: Resultado) => void): Promise<Lote> {
  return conCandado(l, 'confirmar', () => hacer(l, ids, b, actor, guarda, alGuardar))
}
function conCandado<T>(l: Lote, que: EnCurso['que'], f: () => Promise<T>): Promise<T> {
  const ya = enCurso.get(l.id)
  if (ya) return ya.que === que ? (ya.p as Promise<T>) : Promise.reject(new Error('Espera a que termine lo anterior.'))
  const p = f().finally(() => enCurso.delete(l.id))
  enCurso.set(l.id, { que, p })
  return p
}

// La misma plática puede estar abierta en dos ventanas (la pestaña y la app instalada), y cada una tiene su propia memoria.
// Antes de guardar, el paso se aparta en la base: solo una lo logra, y la otra toma lo que haya quedado.
// Una marca se borra a los `DIAS_MARCA`; una propuesta más vieja que eso ya no se guarda, porque no se sabría si otra ventana lo hizo.
const PREFIJO = 'asistente-paso:', DIAS_MARCA = 30
const llave = (l: Lote, id: PasoId) => `${PREFIJO}${l.id}:${id}:${l.pasos.find((p) => p.id === id)?.uid ?? ''}`
type Marca = { at: number; /** Lo que se guardó: la otra ventana pudo tenerlo corregido. */ action?: Accion; paso?: Partial<Paso> }
const laMarca = (value?: string): Marca | undefined => { try { return value ? (JSON.parse(value) as Marca) : undefined } catch { return undefined } }

const DISTINTO = 'Se guardó en otra ventana, distinto a lo que decía aquí.'
/** Lo que quedó en la otra ventana, para ponerlo aquí. Si aquí decía otra cosa, se avisa; si allá se deshizo, lo de aquí sigue en pie. */
function deLaMarca(m: Marca | undefined, p: Paso): Partial<Paso> | undefined {
  if (!m?.paso) return undefined
  if (!m.action || JSON.stringify(m.action) === JSON.stringify(p.action)) return { ...m.paso, error: undefined }
  if (m.paso.estado === 'quitado') return undefined
  return { ...m.paso, action: m.action, mensaje: [m.paso.mensaje, DISTINTO].filter(Boolean).join(' '), error: undefined }
}

/** Aparta el paso para esta ventana. Si otra ya lo tenía, regresa cómo quedó; «haciendo» si no se sabe. */
async function aparta(l: Lote, id: PasoId): Promise<Partial<Paso> | undefined> {
  const p = l.pasos.find((x) => x.id === id)!
  const mia = await db.transaction('rw', db.meta, async () => {
    const m = await db.meta.get(llave(l, id)), marca = laMarca(m?.value)
    if (m && !(marca?.paso?.estado === 'quitado' && !deLaMarca(marca, p))) return false
    await db.meta.put({ key: llave(l, id), value: JSON.stringify({ at: Date.now() } satisfies Marca) })
    return true
  })
  if (mia) return undefined
  // Quizá la otra ventana lo está guardando en este momento.
  for (let i = 0; i < 20; i++) {
    const m = await db.meta.get(llave(l, id))
    if (!m) return { estado: 'pendiente', error: 'No se pudo guardar en la otra ventana. Vuelve a confirmar.' }
    const paso = deLaMarca(laMarca(m.value), p)
    if (paso) return paso
    await new Promise((r) => setTimeout(r, 150))
  }
  return { estado: 'haciendo' }
}
const suelta = (l: Lote, id: PasoId) => db.meta.delete(llave(l, id)).catch(() => undefined)
/** Deja dicho cómo quedó, para las demás ventanas, y tira lo de hace días. */
async function cuenta(l: Lote, id: PasoId) {
  const p = l.pasos.find((x) => x.id === id)!
  const { action, id: _i, n: _n, uid: _u, at: _t, open: _o, escoger: _e, peligro: _p, error: _x, boton: _b, visto: _v, ...paso } = p
  try {
    await db.meta.put({ key: llave(l, id), value: JSON.stringify({ at: Date.now(), action, paso } satisfies Marca) })
    await db.meta.where('key').startsWith(PREFIJO).filter((m) => (laMarca(m.value)?.at ?? 0) < Date.now() - DIAS_MARCA * 86_400_000).delete()
  } catch { /* lo importante ya se guardó */ }
}
/** Lo que otra ventana ya guardó o deshizo de este lote. */
async function loDeOtraVentana(l: Lote): Promise<Lote> {
  // Uno «haciendo» que no está en marcha se quedó a medias: si alcanzó a guardarse, la marca lo dice.
  const faltan = l.pasos.filter((p) => p.estado === 'pendiente' || p.estado === 'fallo' || (p.estado === 'haciendo' && !enMarcha(l)))
  const marcas = faltan.length ? await db.meta.bulkGet(faltan.map((p) => llave(l, p.id))) : []
  let lote = l
  faltan.forEach((p, i) => {
    const paso = deLaMarca(laMarca(marcas[i]?.value), p)
    // Entre tanto pudo cambiar aquí mismo.
    if (paso && alDia(lote).pasos.find((x) => x.id === p.id)?.n === p.n) lote = pon(lote, p.id, paso)
  })
  return lote
}

async function hacer(l: Lote, ids: string[], b: Business, actor: Actor, guarda: (l: Lote) => void, alGuardar?: (p: Paso, r: Resultado) => void): Promise<Lote> {
  if (l.businessId !== b.id) throw new Error('Esto se pidió en otro negocio.')
  let lote = alDia(l)
  const apunta = () => { try { guarda(lote) } catch { /* ya se guardó lo importante; en memoria sigue bien */ } }
  const para = (id: PasoId, cambio: Partial<Paso>) => { lote = pon(lote, id, cambio); apunta(); return lote }
  for (const id of lote.pasos.filter((p) => ids.includes(p.id)).map((p) => p.id)) {
    const p = alDia(lote).pasos.find((x) => x.id === id)!
    if ((p.estado !== 'pendiente' && p.estado !== 'fallo') || p.open) continue
    // Lo corrigieron y la pantalla todavía enseñaba lo de antes: el toque fue para lo de antes.
    const visto = l.pasos.find((x) => x.id === id)
    if (!visto || JSON.stringify([visto.titulo, visto.lineas, visto.action]) !== JSON.stringify([p.titulo, p.lineas, p.action])) return para(id, { estado: 'pendiente', error: CAMBIO })
    if (p.at && Date.now() - p.at > DIAS_MARCA * 86_400_000) return para(id, { estado: 'fallo', error: `Esto se pidió hace más de ${DIAS_MARCA} días y no se guardó. Quítalo y vuelve a pedirlo.` })
    let prep: PreparadoLote
    try { prep = await armar(alDia(lote), id, p.action, b, actor, true) }
    catch (e) { return para(id, { estado: e instanceof Espera ? 'pendiente' : 'fallo', error: mensajeDe(e) }) }
    // Lo cambiaron o lo quitaron mientras se armaba.
    if (alDia(lote).pasos.find((x) => x.id === id)!.n !== p.n) return alDia(lote)
    if (prep.escoger || prep.open || !esLoQueVio(alDia(lote), p, prep)) return para(id, { ...vista(prep), estado: 'pendiente', error: prep.escoger ? 'Primero escoge cuál es.' : CAMBIO })
    lote = pon(lote, id, { estado: 'haciendo', error: undefined })
    // Sin poder apuntar que empezó, al reabrir la app se vería como pendiente y se guardaría dos veces.
    try { guarda(lote) } catch { lote = pon(lote, id, { estado: 'pendiente', error: 'Tu teléfono no tiene espacio para guardar. Borra algo y vuelve a intentar.' }); return lote }
    let r: Resultado, antes = new Map<PasoId, string>()
    try {
      const ya = await aparta(lote, id)
      if (ya) { lote = pon(lote, id, ya); apunta(); if (ya.estado === 'haciendo' || ya.estado === 'pendiente') return lote; continue }
      antes = new Map(await sellosDe(alDia(lote).pasos))
      r = await prep.run()
    } catch (e) { await suelta(lote, id); return para(id, { estado: 'fallo', error: mensajeDe(e) }) }
    const marca = r.deshacer ? await marcaDe(r.deshacer).catch(() => undefined) : undefined
    const movio: Paso['movio'] = []
    if (marca) for (const [x, sello] of await sellosDe(alDia(lote).pasos)) { const era = antes.get(x); if (era && era !== sello) movio.push({ id: x, antes: era, sello }) }
    lote = pon(lote, id, { estado: 'hecho', creado: r.creado, mensaje: r.message, link: r.link, cuando: new Date().toISOString(), ...(marca && { deshacer: r.deshacer, ...marca }), ...(movio.length && { movio }) })
    await cuenta(lote, id)
    apunta()
    try { alGuardar?.(lote.pasos.find((x) => x.id === id)!, r) } catch { /* un aviso que falla no detiene lo demás */ }
  }
  return alDia(lote)
}

// ---------------------------------------------------------------------------------------------------------------------
// Deshacer

const TABLA = { cita: 'appointment', venta: 'txn', gasto: 'txn', cotizacion: 'quote', cliente: 'contact' } as const
const abonosDe = (ventaId: string) => db.payment.where({ transactionId: ventaId }).filter((p) => !p.deletedAt).toArray()

/** Cómo está el registro en este momento. Vacío si ya no está. */
async function selloDe(d: Deshacer): Promise<string> {
  if (d.como === 'abono') return (await db.payment.where('batchId').equals(d.batchId).filter((p) => !p.deletedAt).toArray()).map((p) => `${p.id}|${p.updatedAt}|${p.amountCents}`).sort().join()
  if (d.como === 'papelera') return 'papelera'
  if (d.como === 'abono_antes') return selloDe({ como: 'abono', batchId: d.batchId })
  if (d.como === 'turno' || d.como === 'raya') {
    const r = d.como === 'turno' ? await db.doc.get(d.id) : await db.txn.get(d.expenseId)
    return r && !r.deletedAt ? r.updatedAt : ''
  }
  if (d.como === 'nota' || d.como === 'compras') {
    const filas = await db.doc.bulkGet(d.como === 'nota' ? [d.id] : d.ids), quitadas = d.como === 'compras' && d.que === 'quitadas'
    // De la lista, un sello por renglón: si falta uno, los demás siguen diciendo cómo están.
    const sellos = filas.map((x, i) => (x && !!x.deletedAt === quitadas ? `${x.id}|${x.updatedAt}` : d.como === 'compras' ? `${d.ids[i]}|` : ''))
    return sellos.some((x) => x && !x.endsWith('|')) ? sellos.join() : ''
  }
  const r = (await db.table(TABLA[d.como === 'borrar' ? d.tipo : d.como]).get(d.id)) as { deletedAt?: string; updatedAt: string; rev?: number; edits?: string[] } | undefined
  if (!r || r.deletedAt) return ''
  return d.como === 'cita' ? `${r.rev ?? 0}` : [r.updatedAt, r.rev ?? 0, r.edits?.at(-1) ?? ''].join('|')
}
/** El sello en las partes que se comparan por separado: los renglones de la lista, cada uno; lo demás es uno solo. */
const partesDe = (d: Deshacer | undefined, sello = '') => (d?.como === 'compras' ? sello.split(',') : [sello])
const faltaAlgo = (d: Deshacer, sello: string) => partesDe(d, sello).some((x) => !x || (d.como === 'compras' && x.endsWith('|')))
async function marcaDe(d: Deshacer): Promise<Pick<Paso, 'sello' | 'anticipo'> | undefined> {
  const sello = d.como === 'cita' ? `${d.rev}` : await selloDe(d)
  const anticipo = d.como === 'borrar' && d.tipo === 'venta' ? (await abonosDe(d.id))[0]?.batchId : undefined
  return sello ? { sello, ...(anticipo && { anticipo }) } : undefined
}

/** Cómo está en este momento el registro de cada paso ya guardado. */
const sellosDe = (pasos: Paso[]) => Promise.all(pasos.filter((p) => p.estado === 'hecho' && p.deshacer && p.sello).map(async (p) => [p.id, await selloDe(p.deshacer!).catch(() => '')] as const))

function permisoDe(d: Deshacer): Permission | 'owner' | undefined {
  switch (d.como) {
    case 'abono': case 'abono_antes': case 'venta': case 'gasto': return 'void'
    case 'papelera': case 'turno': case 'raya': return 'owner'
    case 'borrar': return d.tipo === 'venta' || d.tipo === 'gasto' ? 'void' : d.tipo === 'cliente' ? 'owner' : undefined
    default: return undefined
  }
}

/** El cliente de un paso, sin «Cliente:» ni si es nuevo. */
const clienteDe = (p: Paso) => /^Cliente(?: nuevo)?: (.*?)(?: \(nuevo, el del paso \d+\))?$/.exec(p.lineas.find((x) => x.startsWith('Cliente')) ?? '')?.[1]
/** Cómo se le dice a un paso: «Gasto: Clavos: $200.00», «Venta: Beto, 2 × Buró, $3,000.00». */
export function nombreDePaso(p: Paso): string {
  const titulo = p.titulo.replace(/ por confirmar$/, '')
  if (p.action.type === 'venta' && !p.escoger) {
    const cosas = p.lineas.filter((x) => /^[\d.]+ × /.test(x)).map((x) => x.replace(/(, producto nuevo)?: [^:]*$/, ''))
    const total = p.lineas.find((x) => x.startsWith('Total: '))?.slice(7)
    if (cosas.length && total) return `${titulo}: ${[clienteDe(p), `${cosas[0]}${cosas.length > 1 ? ` y ${cosas.length - 1} más` : ''}`, total].filter(Boolean).join(', ')}`
  }
  return [titulo, p.lineas[0]].filter(Boolean).join(': ')
}
/** Lo que se lee de un paso ya guardado. A una cita o cotización se le agrega cuál es: dos iguales no se distinguirían. */
export function dichoDePaso(p: Paso): string {
  // De algo que ya existía se dice qué cambió o qué se borró: su primer renglón es como estaba antes.
  if (p.mensaje && esTurno(p.action)) return p.mensaje
  if (p.mensaje && esRegistro(p.action)) {
    const que = p.action.type === 'recuperar' ? [] : p.action.type === 'borrar' ? p.lineas.slice(0, 1) : p.lineas.slice(1).filter((x) => /: de /.test(x))
    return que.length ? `${p.mensaje.replace(/\.$/, '')}: ${que.join('; ').replace(/\.$/, '')}.` : p.mensaje
  }
  const cual = p.creado?.tipo === 'cita' ? [p.lineas[0], clienteDe(p)] : p.creado?.tipo === 'cotizacion' ? [clienteDe(p), p.lineas.find((x) => x.startsWith('Título: '))?.slice(8)] : []
  const mas = cual.filter(Boolean).join(', ')
  return !p.mensaje ? nombreDePaso(p) : mas ? `${p.mensaje.replace(/\.$/, '')}: ${mas.replace(/\.$/, '')}.` : p.mensaje
}
const aTiempo = (p: Paso, ahora: number) => !!p.cuando && ahora - Date.parse(p.cuando) <= HORAS_DESHACER * 3_600_000

/** Lo guardado, de lo último a lo primero: la tarjeta 2 se pudo confirmar antes que la 1. */
const delUltimo = (l: Lote) => l.pasos.filter((p) => p.estado === 'hecho').reverse().sort((a, b) => (b.cuando ?? '').localeCompare(a.cuando ?? ''))

/** Lo que se quitaría y lo que no tiene vuelta, para enseñarlo antes de deshacer. En el orden en que se va a hacer. */
export function porDeshacer(l: Lote, ahora = Date.now()): { si: Paso[]; no: Paso[] } {
  const hechos = delUltimo(l)
  const se = (p: Paso) => !!p.deshacer && aTiempo(p, ahora)
  return { si: hechos.filter(se), no: hechos.filter((p) => !se(p)) }
}

/** Deshacer puede dejar el mismo registro con otro id (una copia de la Papelera, un abono anotado de nuevo): cuál era y cuál es. */
type Cambio = [de: string, a: string]
const TABLA_DE = { quote: 'quote', contact: 'contact', product: 'product', appointment: 'appointment', doc: 'doc', txn: 'txn' } as const satisfies Record<TrashKind, string>
async function copiaDe(tabla: string, businessId: string, ids: string[]): Promise<Cambio[]> {
  const copias = (await db.table(tabla).filter((x: { businessId: string; restoredFrom?: string; deletedAt?: string }) => x.businessId === businessId && !x.deletedAt && !!x.restoredFrom && ids.includes(x.restoredFrom)).toArray()) as { id: string; restoredFrom: string }[]
  return copias.map((x) => [x.restoredFrom, x.id])
}

async function regresa(p: Paso, business: Business): Promise<Cambio[]> {
  const d = p.deshacer!
  if (d.como === 'papelera') { await restoreTrash(business.id, d.tipo, d.id); return copiaDe(TABLA_DE[d.tipo], business.id, [d.id]) }
  if (d.como === 'abono_antes') {
    const id = await db.transaction('rw', db.tables, async () => { await sigueIgual(p); return replacePayment(d.batchId, d.antes) })
    // Al corregirlo ya había cambiado de número una vez: los pasos de antes conocen el primero.
    return [[d.batchId, id], ...(d.era ? [[d.era, id] as Cambio] : [])]
  }
  await quitaODevuelve(p, d, business)
  return d.como === 'compras' && d.que === 'quitadas' ? copiaDe('doc', business.id, d.ids) : []
}
/** Lo recuperado de la Papelera vive con otro id, y pudo borrarse y recuperarse más de una vez. */
async function sigueEnCopia(d: Deshacer): Promise<boolean> {
  const tabla = d.como === 'borrar' ? TABLA[d.tipo] : d.como === 'nota' || d.como === 'compras' ? 'doc' : d.como in TABLA ? TABLA[d.como as keyof typeof TABLA] : undefined
  if (!tabla) return false
  let ids = 'ids' in d ? d.ids : 'id' in d ? [d.id] : []
  for (let n = 0; ids.length && n < 20; n++) {
    const copias = (await db.table(tabla).filter((x: { restoredFrom?: string }) => !!x.restoredFrom && ids.includes(x.restoredFrom)).toArray()) as { id: string; deletedAt?: string }[]
    if (copias.some((x) => !x.deletedAt)) return true
    ids = copias.map((x) => x.id)
  }
  return false
}
async function sigueIgual(p: Paso) {
  const hoy = await selloDe(p.deshacer!)
  if (faltaAlgo(p.deshacer!, hoy)) throw new Error((await sigueEnCopia(p.deshacer!)) ? 'se borró y se recuperó de la Papelera: sigue guardado, quítalo en su pantalla' : 'ya no está')
  if (hoy !== p.sello) throw new Error('alguien lo cambió después')
}
async function quitaODevuelve(p: Paso, d: Exclude<Deshacer, { como: 'papelera' | 'abono_antes' }>, business: Business) {
  // Revisar y quitar van juntos: entre una cosa y otra no se cuela un cambio.
  await db.transaction('rw', db.tables, async () => {
    await sigueIgual(p)
    if (d.como === 'abono') return voidPayment(d.batchId)
    if (d.como === 'cita') { await updateAppointment(d.id, d.antes); return }
    if (d.como === 'venta') { await updateSale(d.id, d.antes); return }
    if (d.como === 'gasto') { await updateExpense(d.id, d.antes); return }
    if (d.como === 'cotizacion') { await updateQuote(d.id, d.antes); return }
    if (d.como === 'raya') return undoWorkerPay(business.id, d.expenseId)
    if (d.como === 'turno') {
      if (d.antes) { await saveShift(business.id, d.antes); return }
      if ((await listShifts(business.id)).find((x) => x.id === d.id)?.paidAt) throw new Error('ese turno ya está pagado')
      return removeShift(business.id, d.id)
    }
    if (d.como === 'nota') {
      if (!d.antes) return removeNote(business.id, d.id)
      await saveNote(business.id, { ...d.antes, id: d.id })
      return refreshSheet(business.id, d.id)
    }
    if (d.como === 'compras') {
      if (d.que === 'apuntadas') return removeShop(d.ids)
      if (d.que === 'quitadas') return restoreShop(business.id, d.ids)
      for (const x of d.antes ?? []) await changeShop([x.id], { done: x.done, noExpense: x.noExpense })
      return
    }
    switch (d.tipo) {
      case 'cita': return removeAppointment(d.id)
      case 'cotizacion': return deleteQuote(d.id)
      case 'gasto': return voidTransaction(d.id)
      case 'venta': {
        const abonos = await abonosDe(d.id)
        if (abonos.some((x) => x.batchId !== p.anticipo)) throw new Error('ya tiene otro abono')
        // Los gastos de esa obra se quedarían sin obra.
        if (await db.txn.where({ businessId: business.id }).filter((x) => x.jobId === d.id && !x.deletedAt).count()) throw new Error('ya tiene gastos anotados: quítalos primero')
        if (abonos.length) await voidPayment(p.anticipo!)
        return voidTransaction(d.id)
      }
      case 'cliente': {
        const suyo = (x: { contactId?: string; deletedAt?: string }) => x.contactId === d.id && !x.deletedAt
        const usan = await Promise.all([
          db.txn.where({ contactId: d.id }).filter(suyo).count(), db.quote.where({ contactId: d.id }).filter(suyo).count(), db.payment.where({ contactId: d.id }).filter(suyo).count(),
          db.appointment.where({ businessId: business.id }).filter(suyo).count(), db.order.where('[businessId+status]').between([business.id, ''], [business.id, '\uffff']).filter(suyo).count(),
        ])
        if (usan.some(Boolean)) throw new Error('ya tiene ventas, cotizaciones, pedidos o citas')
        return deleteContact(d.id)
      }
    }
  })
}

/** Quita lo que guardó este lote, del último al primero. Lo que no se puede se queda y se dice por qué. */
export function deshacer(l: Lote, b: Business, actor: Actor, ahora = Date.now()): Promise<{ hechos: string[]; no: string[]; lote: Lote }> {
  return conCandado(l, 'deshacer', async () => {
    if (l.businessId !== b.id) throw new Error('Esto se pidió en otro negocio.')
    let lote = alDia(l)
    const hechos: string[] = [], no: string[] = []
    const orden = delUltimo(lote).map((x) => x.id)
    for (const id of orden) {
      const p = lote.pasos.find((x) => x.id === id)!, nombre = nombreDePaso(p)
      try {
        if (!p.deshacer) throw new Error('no se puede deshacer desde aquí')
        if (!aTiempo(p, ahora)) throw new Error(`ya pasaron más de ${HORAS_DESHACER} horas`)
        const falta = permisoDe(p.deshacer), quienes = [actor, await revisaQuien(b, actor)]
        if (falta && quienes.some((q) => (falta === 'owner' ? q.role !== 'owner' : !can(q, falta)))) throw new Error('no tienes permiso para borrarlo')
        const estaba = new Map(await sellosDe(lote.pasos.filter((x) => x.id !== id)))
        const cambios = await regresa(p, b)
        lote = pon(lote, p.id, { estado: 'quitado', deshecho: true })
        for (const x of lote.pasos.filter((y) => y.estado === 'hecho' && y.deshacer)) {
          // Un id es único: donde aparezca (su registro, su cliente, su anticipo) es ese.
          const { deshacer, creado, anticipo, link } = x, era = JSON.stringify({ deshacer, creado, anticipo, link })
          const hoy = JSON.parse(cambios.reduce((s, [de, a]) => s.replaceAll(de, a), era)) as Pick<Paso, 'deshacer' | 'creado' | 'anticipo' | 'link'>
          if (JSON.stringify(hoy) !== era) lote = pon(lote, x.id, hoy)
        }
        // El registro volvió a como estaba antes de este paso, pero con otro sello: se cambia el viejo por el nuevo en todos los
        // pasos que lo recuerdan, no solo en el anterior. Si alguien más lo tocó, ninguno coincide y no se pisa.
        for (const [de, nuevo] of await sellosDe(lote.pasos)) {
          const d = lote.pasos.find((x) => x.id === de)!.deshacer, partes = (s?: string) => partesDe(d, s)
          const m = p.movio?.find((x) => x.id === de), era = partes(estaba.get(de)), antes = partes(m?.antes), dejo = partes(m?.sello)
          const cambio = partes(nuevo).map((hoy, i) => ({ viejo: m && dejo[i] === era[i] ? antes[i] : era[i], hoy })).filter((c) => c.viejo && c.hoy && c.viejo !== c.hoy)
          if (!cambio.length) continue
          const pone = (s: string) => partes(s).map((x) => cambio.find((c) => c.viejo === x)?.hoy ?? x).join()
          for (const x of lote.pasos) {
            const movio = x.movio?.map((y) => (y.id === de ? { ...y, sello: pone(y.sello) } : y)), sello = x.id === de && x.sello ? pone(x.sello) : x.sello
            if (sello !== x.sello || JSON.stringify(movio) !== JSON.stringify(x.movio)) lote = pon(lote, x.id, { movio, sello })
          }
        }
        await cuenta(lote, p.id)
        hechos.push(nombre)
      } catch (e) { no.push(`${nombre} — ${mensajeDe(e).replace(/^\p{Lu}(?=\p{Ll})/u, (x) => x.toLowerCase())}`) }
    }
    return { hechos, no, lote: alDia(lote) }
  })
}
