// Buscador general: clientes, proveedores, cotizaciones, obras, ventas, pedidos, productos y citas por nombre,
// teléfono, folio o concepto. Sin acentos ni mayúsculas. También los muebles que se cotizan, ya con su precio.
import { formatTime } from './agenda'
import { altosDe } from './bases'
import { dayKey, formatDay, formatDayLong } from './dates'
import { db } from './db'
import { docNumber } from './folio'
import { listNotes, noteDetail, noteMatches, noteTitle } from './notes'
import { listShop } from './shoppingNotes'
import { listJobs, STAGE_LABEL } from './jobs'
import { formatMoney } from './money'
import { ORDER_STATUS_LABEL } from './orders'
import { datosDeNota, leerPatas, leerPuertas, medidaTexto, mueblesConNombre, resolverFicha, usadosDe, type FichaDato } from './ficha'
import type { QuoteInbox } from './quoteInbox'
import type { Business } from './types'

export type Hit = { kind: 'cotizar' | 'cliente' | 'proveedor' | 'cotización' | 'obra' | 'venta' | 'gasto' | 'pedido' | 'producto' | 'cita' | 'nota' | 'por comprar'; title: string; detail: string; to: string; date?: string; /** Un mueble ya armado: se deja en el buzón del Cotizador al tocarlo. */ entrada?: Omit<QuoteInbox, 'v' | 'id' | 'at'> }

export const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** ¿Coincide? Cada palabra de la búsqueda debe aparecer; los números también se buscan en teléfonos sin espacios. */
export function matches(query: string, ...fields: (string | undefined)[]): boolean {
  const words = norm(query).split(/\s+/).filter(Boolean)
  if (!words.length) return false
  const hay = norm(fields.filter(Boolean).join(' '))
  const digits = hay.replace(/[^\d]/g, '')
  return words.every((w) => hay.includes(w) || (/^\d{3,}$/.test(w) && digits.includes(w)))
}

/** Otras palabras con las que se busca un mueble. */
const OTRAS: Record<string, string> = {
  cot_closet: 'ropero armario vestidor guardarropa', ropero: 'armario guardarropa', buro: 'mesita de noche', comoda: 'cajonera gavetero', tv: 'tele television', cot_tv: 'tele television', librero: 'estante repisero', cot_librero: 'estante repisero',
  litera: 'camas dobles', cocina: 'cocina integral gabinetes', alacena: 'gabinete alto', barra: 'desayunador', cot_barra: 'desayunador', cot_bano: 'mueble de baño lavabo ovalin', vanity: 'mueble de baño lavabo ovalin', escritorio: 'oficina estudio', cot_escritorio: 'oficina estudio', repisa: 'entrepaño flotante',
  closet_corredizo: 'corredizo corrediza corredizos corredizas ropero armario', recepcion: 'mostrador recibidor', zapatera: 'zapatos', tabla_picar: 'quesos parota', locker: 'casilleros', vitrina: 'cristalero', torre: 'despensa',
}

/** «closets», «tocadores»: la misma palabra en plural. */
const uno = (w: string, p: string) => w.length > 3 && ((w.endsWith('s') && p === w.slice(0, -1)) || (w.endsWith('es') && p === w.slice(0, -2)))
const SOBRAN = new Set(['de', 'del', 'para', 'con', 'un', 'una', 'el', 'la', 'los', 'las', 'en', 'por', 'x', 'm', 'mt', 'mts', 'metro', 'metros', 'cm', 'cms', 'centimetros', 'mm', 'y', 'ancho', 'largo',
  // Lo de pedir: «quiero un closet», «cuánto cuesta una litera».
  'quiero', 'quisiera', 'necesito', 'busco', 'cotizar', 'cotiza', 'cotizame', 'cotizacion', 'precio', 'cuanto', 'cuesta', 'cuestan', 'hacer', 'me'])
/** «clóset de 2.40 sin puertas» → closet, 2.4 m de ancho, 0 puertas. Con dos medidas no se sabe cuál es cuál: van las normales. */
function leerMueble(query: string): { palabras: string[]; ancho?: number; datos: FichaDato[] } {
  const datos = datosDeNota(query), t = leerPuertas(leerPatas(query).resto).resto
  const nums = [...t.matchAll(/(\d+(?:[.,]\d+)?)\s*(mts?|metros?|m|cms?|centimetros|mm)?(?![a-z0-9])/g)]
  const palabras = t.replace(/\d+(?:[.,]\d+)?\s*(mts?|metros?|cms?|centimetros|mm|m)?(?![a-z0-9])/g, ' ').split(/[^a-z0-9]+/).filter((w) => w && !SOBRAN.has(w))
  if (nums.length !== 1 || !palabras.length) return { palabras, datos }
  const v = Number(nums[0][1].replace(',', '.')), u = nums[0][2] ?? ''
  const m = u === 'mm' ? v / 1000 : u.startsWith('c') ? v / 100 : u ? v : v <= 8 ? (Number.isInteger(v) ? 0 : v) : v >= 30 && v <= 800 ? v / 100 : 0
  return { palabras, datos, ...(m >= 0.2 && m <= 8 && { ancho: Math.round(m * 1000) / 1000 }) }
}

/** Los muebles que se parecen a lo que se busca, ya cotizados con medidas normales y el mismo cálculo que usa el asistente. */
export async function mueblesQueCotizar(business: Business, query: string, max = 3): Promise<Hit[]> {
  const { palabras, ancho, datos: piezas } = leerMueble(query), q = palabras.join(' ')
  if (q.length < 3) return []
  const puntos = (nombre: string, clave: string): number => {
    const n = norm(nombre), ps = n.split(/[^a-z0-9]+/)
    if (n.startsWith(q)) return 0
    if (palabras.every((w) => ps.some((p) => p.startsWith(w) || uno(w, p)))) return 1
    const todas = `${n} ${norm(OTRAS[clave] ?? '')}`.split(/[^a-z0-9]+/)
    if (palabras.every((w) => todas.some((p) => p.startsWith(w) || uno(w, p)))) return 2
    // Sobró alguna palabra («nicho»): si empieza con el nombre del mueble, se ofrece por lo demás, y primero el que más tenga.
    return todas.some((p) => p === palabras[0] || uno(palabras[0], p)) ? 3 + palabras.filter((w) => !todas.some((p) => p.startsWith(w) || uno(w, p))).length / 100 : 9
  }
  const cerca = mueblesConNombre(business).map((m) => ({ ...m, p: puntos(m.nombre, m.clave) })).filter((m) => m.p < 9).sort((a, b) => a.p - b.p).filter((m, _, l) => m.p < 3 || l[0].p >= 3)
  if (!cerca.length) return []
  const usados = await usadosDe(business.id)
  const datos: FichaDato[] = [...(ancho ? [{ campo: 'ancho', valor: ancho, unidad: 'm' as const, dicho: `${ancho} m`, origen: 'dicho' as const }] : []), ...piezas]
  // Los que no aguantan ese ancho van al final, con sus medidas normales y dicho así.
  const hits: Hit[] = [], chicos: Hit[] = [], vistos = new Set<string>()
  for (const m of cerca) {
    const r = resolverFicha({ accion: 'nuevo', muebles: [{ clave: m.clave, cantidad: 1, datos, color: '', material: '', detalles: [] }], cambios: [], falta: [], cliente: {} }, business, [], usados)
    const it = r.items[0]
    if (it?.kind !== 'form' || !(r.precioCents > 0)) continue
    // El mismo mueble con sus dos cálculos sale una sola vez.
    const k = `${it.form.type}:${it.form.base?.key ?? ''}`
    if (vistos.has(k)) continue
    vistos.add(k)
    const conAncho = !!ancho && Object.entries(it.origen ?? {}).some(([campo, o]) => o === 'dicho' && campo !== 'puertas' && campo !== 'cajones') && !r.avisos.some((a) => a.nivel === 'error')
    if (ancho && !conAncho && r.avisos.some((a) => a.nivel === 'error')) continue
    // Las patas de madera se dicen con el alto total; lo que haya que revisar o preguntar de ellas llega al Cotizador.
    const { total, patas } = it.form.base ? altosDe(it.form.base) : { total: 0, patas: 0 }, dePatas = piezas.some((d) => d.campo === 'patas') ? r.avisos.filter((a) => a.nivel !== 'info') : []
    const como = `${conAncho ? `de ${ancho} m de ancho` : patas ? '' : 'con medidas normales'}${patas ? `${conAncho ? ', ' : ''}${medidaTexto(total)} de alto con patas de ${medidaTexto(patas)}` : ''}`
    ;(ancho && !conAncho ? chicos : hits).push({ kind: 'cotizar', title: it.label, detail: `${formatMoney(r.precioCents, business.currency)} ${como}`, to: '/cotizador', entrada: { accion: 'auto', origen: 'buscador', items: r.items, entendi: conAncho || !ancho ? r.entendi : `${it.label} con medidas normales`, precioVistoCents: r.precioCents, ...(dePatas.length && { avisos: dePatas }), ...(r.preguntas.length && { preguntas: r.preguntas }) } })
    if (hits.length >= max) break
  }
  return hits.length ? hits : chicos.slice(0, max)
}

export async function searchAll(business: Business, query: string, max = 40): Promise<Hit[]> {
  const q = query.trim().replace(/^#/, '')
  if (q.length < 2 && !/^\d$/.test(q)) return []
  const money = (c: number) => formatMoney(c, business.currency)
  const id = business.id
  const [contacts, quotes, txns, orders, products, appts, jobs, notes, shop] = await Promise.all([
    db.contact.where('[businessId+type]').between([id, ''], [id, '￿']).filter((c) => !c.deletedAt).toArray(),
    db.quote.where('[businessId+status]').between([id, ''], [id, '￿']).filter((x) => !x.deletedAt).toArray(),
    db.txn.where('[businessId+date]').between([id, ''], [id, '￿']).filter((t) => !t.deletedAt).toArray(),
    db.order.where('[businessId+status]').between([id, ''], [id, '￿']).filter((o) => !o.deletedAt).toArray(),
    db.product.where('[businessId+name]').between([id, ''], [id, '\uffff']).filter((p) => !p.deletedAt).toArray(),
    db.appointment.where('businessId').equals(id).filter((a) => !a.deletedAt).toArray(),
    listJobs(id),
    listNotes(id),
    listShop(id),
  ])
  const names = new Map(contacts.map((c) => [c.id, c.name]))
  const who = (cid?: string) => (cid && names.get(cid)) || ''
  const dots = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ')
  const hits: Hit[] = []
  for (const c of contacts) if (matches(q, c.name, c.phone, c.documentId, c.address, c.notes)) hits.push({ kind: c.type === 'supplier' ? 'proveedor' : 'cliente', title: c.name, detail: [c.phone, c.address].filter(Boolean).join(' · '), to: `/${c.type === 'supplier' ? 'proveedores' : 'clientes'}/${c.id}` })
  for (const j of jobs) if (matches(q, j.title, j.folio, who(j.contactId), j.job.note, j.quote?.color)) hits.push({ kind: 'obra', title: dots(j.title, who(j.contactId)), detail: dots(STAGE_LABEL[j.job.stage], j.job.deliveryDate && `entrega ${formatDay(j.job.deliveryDate)}`, money(j.totalCents)), to: `/obras?abrir=${j.id}`, date: j.job.startedAt })
  for (const x of quotes) if (!x.job && matches(q, x.title, String(x.number), docNumber(x), who(x.contactId))) hits.push({ kind: 'cotización', title: `${docNumber(x)} ${x.title || 'Cotización'}`, detail: dots(who(x.contactId), money(x.totalCents)), to: `/cotizaciones/${x.id}`, date: x.createdAt })
  for (const t of txns) if (matches(q, t.concept, who(t.contactId), String(Math.round(t.amountCents / 100)))) hits.push({ kind: t.type === 'sale' ? 'venta' : 'gasto', title: t.concept || (t.type === 'sale' ? 'Venta' : 'Gasto'), detail: dots(who(t.contactId), money(t.amountCents), formatDay(dayKey(t.date, business.timezone)), t.status === 'credit' && (t.type === 'sale' ? 'fiado' : 'a crédito')), to: `/${t.type === 'sale' ? 'venta' : 'gasto'}/${t.id}`, date: t.date })
  for (const o of orders) if (matches(q, o.customerName, String(o.number), o.notes)) hits.push({ kind: 'pedido', title: `Pedido #${o.number} · ${o.customerName || 'sin nombre'}`, detail: dots(ORDER_STATUS_LABEL[o.status].toLowerCase(), o.totalCents > 0 && money(o.totalCents)), to: `/pedidos/${o.id}`, date: o.createdAt })
  for (const p of products) if (matches(q, p.name, p.description, p.barcode)) hits.push({ kind: 'producto', title: p.name, detail: money(p.priceCents), to: `/inventario/${p.id}` })
  for (const a of appts) if (matches(q, a.title, who(a.contactId), a.address, a.note)) hits.push({ kind: 'cita', title: a.title || who(a.contactId) || 'Cita', detail: dots(`${formatDayLong(a.date)}${a.time ? `, ${formatTime(a.time)}` : ''}`, a.address), to: `/agenda?dia=${a.date}`, date: a.date })
  for (const n of notes) if (noteMatches(n, q)) hits.push({ kind: 'nota', title: noteTitle(n), detail: noteDetail(n), to: `/notas/${n.id}`, date: n.updatedAt })
  for (const l of shop) if (matches(q, l.text, l.supplier)) hits.push({ kind: 'por comprar', title: l.text, detail: dots(l.done ? 'ya comprado' : 'en tu lista', l.supplier), to: '/material-necesario', date: l.done })
  // Primero lo que coincide en el título; luego lo más reciente.
  const inTitle = (h: Hit) => (matches(q, h.title) ? 0 : 1)
  return hits.sort((a, b) => inTitle(a) - inTitle(b) || (b.date ?? '').localeCompare(a.date ?? '')).slice(0, max)
}
