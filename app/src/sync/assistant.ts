// Asistente: manda la conversación y el resumen del negocio a la función del servidor (api/assistant.ts), que es la que habla con Claude.
import { sessionToken } from './runner'

export type ChatMessage = { role: 'user' | 'assistant'; content: string }

/** Lo que se le muestra a la persona cuando el asistente no puede contestar. */
export class AssistantError extends Error {}

const TIMEOUT_MS = 70_000

/** `cotiza`: esta pantalla sabe recibir muebles armados. `borrador`: lo que hay ahora en el Cotizador, para «el mismo pero de 2.60». `avisos`: sabe de recordatorios y avisos en las citas. `zona`: la del negocio, para «hoy» y «mañana». */
export async function askAssistant(messages: ChatMessage[], context: string, o: { cotiza?: boolean; borrador?: string; avisos?: boolean; zona?: string } = {}): Promise<{ text: string; action?: import('../data/assistant').SaleAction | import('../data/actions').AppAction }> {
  if (!navigator.onLine) throw new AssistantError('Sin conexión. El asistente necesita internet.')
  const token = await sessionToken().catch(() => undefined)
  if (!token) throw new AssistantError('Entra a tu cuenta en «Cuenta y nube» para usar el asistente.')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch('/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ messages, context, ...(o.cotiza && { cotiza: 1, ...(o.borrador && { borrador: o.borrador }) }), ...(o.avisos && { avisos: 1 }), ...(o.zona && { zona: o.zona }) }),
      signal: ctrl.signal,
    })
    const body = (await res.json().catch(() => null)) as { text?: string; message?: string; action?: import('../data/assistant').SaleAction | import('../data/actions').AppAction } | null
    if (body?.text) return { text: body.text, ...(body.action && typeof body.action === 'object' && typeof body.action.type === 'string' && { action: body.action }) }
    throw new AssistantError(body?.message ?? 'El asistente no pudo contestar. Vuelve a intentar.')
  } catch (e) {
    if (e instanceof AssistantError) throw e
    throw new AssistantError(ctrl.signal.aborted ? 'El asistente tardó demasiado. Vuelve a intentar.' : 'No se pudo conectar con el asistente. Revisa tu internet.')
  } finally {
    clearTimeout(timer)
  }
}

/** Qué es la foto que se mandó. */
export type ClaseFoto = 'mueble' | 'chat' | 'ticket' | 'otro'
export type FurnitureGuess = { /** Solo con `ficha: 1`. */ clase?: ClaseFoto; /** Lo que se entendió, tal como se dijo: lo resuelve `resolverFicha`. */ ficha?: unknown; /** Lo que no se pudo usar. */ avisos?: string[]; key: string; values: Record<string, number>; explanation: string; assumptions: string[]; confidence: 'alta' | 'media' | 'baja'; /** Si era un chat: lo que se supo del cliente. */ client?: { name: string; phone: string; when: string; address: string; summary: string } }
export type CatalogItem = { key: string; name: string; group?: string; fields: { k: string; label: string; def: number; choices?: [number, string][] }[] }

/** Manda la foto (base64 sin encabezado) y las medidas; regresa qué mueble es y cómo llenarlo. */
export async function analyzeFurniture(input: { image?: string; images?: string[]; mediaType?: string; text: string; catalog: CatalogItem[]; /** Pide la ficha y qué clase de foto es. */ ficha?: 1; /** Pide también cómo está repartido, para armarlo en 3D; 2 = también colores, jaladeras y divisiones adentro de un espacio. */ diseno?: 1 | 2; /** El dueño corrigió qué es. */ clase?: ClaseFoto }): Promise<FurnitureGuess> {
  if (!navigator.onLine) throw new AssistantError('Sin conexión. El asistente necesita internet.')
  const token = await sessionToken().catch(() => undefined)
  if (!token) throw new AssistantError('Entra a tu cuenta en «Cuenta y nube» para usar el asistente.')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch('/api/furniture', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(input), signal: ctrl.signal })
    const body = (await res.json().catch(() => null)) as (FurnitureGuess & { message?: string }) | null
    if (body?.key || (input.ficha && body?.clase && typeof body.explanation === 'string')) return body!
    throw new AssistantError(body?.message ?? 'El asistente no pudo analizar la foto. Vuelve a intentar.')
  } catch (e) {
    if (e instanceof AssistantError) throw e
    throw new AssistantError(ctrl.signal.aborted ? 'El asistente tardó demasiado. Vuelve a intentar.' : 'No se pudo conectar con el asistente. Revisa tu internet.')
  } finally {
    clearTimeout(timer)
  }
}

/** Lo más que acepta el servidor entre todas las fotos (letras en base64). */
const MAX_FOTOS = 4_000_000
/** Las fotos listas para mandar: con una o dos van grandes (se leen mejor las cotas); si pesan de más, se achican hasta que quepan. */
export async function prepararFotos(files: File[]): Promise<{ data: string; preview: string }[]> {
  const { shrinkPhoto } = await import('../ui/photoShrink')
  let fotos: { data: string; preview: string }[] = []
  for (const lado of files.length <= 2 ? [2200, 1800, 1400, 1000] : [1600, 1300, 1000]) {
    fotos = await Promise.all(files.map((f) => shrinkPhoto(f, lado, 0.85)))
    if (fotos.reduce((s, f) => s + f.data.length, 0) <= MAX_FOTOS) break
  }
  return fotos
}

/** Un mueble listo para el buzón del Cotizador, con lo que hay que revisar. */
export type EntradaDeFoto = Omit<import('../data/quoteInbox').QuoteInbox, 'v' | 'id' | 'at'>

/**
 * De lo que se leyó en la foto o el chat a lo que abre el Cotizador, con el mismo cálculo que el asistente (`resolverFicha`).
 * Si el servidor no mandó ficha (o es una lista de tablas), se usan los campos de siempre. `undefined`: no se pudo armar.
 */
export async function fotoAEntrada(g: FurnitureGuess, business: import('../data/types').Business, products: import('../data/types').Product[], origen: 'foto' | 'chat'): Promise<(EntradaDeFoto & { precioVistoCents: number }) | undefined> {
  // Se cargan aquí para que la app no los traiga al abrir.
  const [{ leerFicha, resolverFicha, usadosDe }, { formDeIntent, photoIntent }, { lineOf, quoterSettings, TABLAS_KEY }] = await Promise.all([import('../data/ficha'), import('../data/photoCatalog'), import('../data/quoter')])
  const { cfg, types, mats, over } = quoterSettings(business)
  const { ficha, avisos: leidos } = leerFicha(g.ficha)
  const r = resolverFicha({ ...ficha, muebles: ficha.muebles.filter((m) => m.clave !== TABLAS_KEY) }, business, products, await usadosDe(business.id))
  const items = [...r.items]
  let precioCents = r.precioCents, entendi = r.entendi
  if (!items.length || g.key === TABLAS_KEY) {
    const i = photoIntent(g, business, products)
    if (i) {
      const it = formDeIntent(i, business)
      const x = it.kind === 'form' && items.length ? { ...it, form: { ...it.form, km: 0 } } : it
      items.push(x)
      precioCents += x.kind === 'form' ? lineOf(cfg, types, x.form, mats, over).priceCents : (products.find((p) => p.id === x.productId)?.priceCents ?? 0) * x.q
      entendi = [entendi, i.label].filter(Boolean).join(' · ')
    }
  }
  if (!items.length) return undefined
  const c = g.client
  const cliente = { ...(c?.name && { nombre: c.name }), ...(c?.phone && { telefono: c.phone }), ...(c?.when && { cuando: c.when }), ...(c?.address && { direccion: c.address }), ...r.cliente }
  const avisos = [
    ...(g.avisos ?? []).map((texto) => ({ mueble: 0, nivel: 'revisar' as const, texto })), ...leidos, ...r.avisos,
    ...(g.confidence === 'baja' ? [{ mueble: 0, nivel: 'revisar' as const, texto: 'Casi todas las medidas son estimadas: revísalas antes de mandar el precio.' }] : []),
    ...g.assumptions.map((texto) => ({ mueble: 0, nivel: 'info' as const, texto })), ...(cliente.direccion ? [{ mueble: 0, nivel: 'info' as const, texto: `Dirección: ${cliente.direccion}` }] : []),
  ]
  return { accion: 'auto', origen, items, entendi, precioVistoCents: precioCents, ...(avisos.length && { avisos }), ...(r.preguntas.length && { preguntas: r.preguntas }), ...(Object.keys(cliente).length && { client: cliente }), ...(r.desc && { desc: r.desc }) }
}

/** Lo que cotiza el negocio, para una foto o un chat: la lista de siempre y la cocina completa con sus paredes. */
export async function listaParaFotos(business: import('../data/types').Business, products: import('../data/types').Product[]): Promise<CatalogItem[]> {
  const [{ camposDe }, { photoCatalog }] = await Promise.all([import('../data/ficha'), import('../data/photoCatalog')])
  return [{ key: 'cocina', name: 'Cocina completa por paredes: muebles bajos, alacenas y cubierta (medidas en mm)', group: 'Cocinas', fields: camposDe('cocina', business) }, ...photoCatalog(business, products)]
}

export type TicketLine = { text: string; name: string; quantity: number; unit: string; unitCents: number; materialId: string; isMaterial: boolean }
export type TicketRead = { supplier: string; date: string; totalCents: number; lines: TicketLine[]; doubts: string[] }

/** Manda la foto del ticket (base64 sin encabezado) y la lista del material del taller; regresa lo leído para revisarlo. */
export async function readTicket(input: { image: string; mediaType?: string; materials: { id: string; name: string; unit: string }[]; suppliers?: string[]; /** 'lista' = lista de precios del proveedor (foto o PDF). */ kind?: 'lista' }): Promise<TicketRead> {
  if (!navigator.onLine) throw new AssistantError('Sin conexión. El asistente necesita internet.')
  const token = await sessionToken().catch(() => undefined)
  if (!token) throw new AssistantError('Entra a tu cuenta en «Cuenta y nube» para usar el asistente.')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch('/api/ticket', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(input), signal: ctrl.signal })
    const body = (await res.json().catch(() => null)) as (TicketRead & { message?: string }) | null
    if (body && Array.isArray(body.lines)) return body
    throw new AssistantError(body?.message ?? 'El asistente no pudo leer el ticket. Vuelve a intentar.')
  } catch (e) {
    if (e instanceof AssistantError) throw e
    throw new AssistantError(ctrl.signal.aborted ? 'El asistente tardó demasiado. Vuelve a intentar.' : 'No se pudo conectar con el asistente. Revisa tu internet.')
  } finally {
    clearTimeout(timer)
  }
}

export type TransferRead = { isReceipt: boolean; amountCents: number; date: string; payer: string; payee: string; bank: string; concept: string; reference: string; doubts: string[] }

/** Manda la captura del comprobante de pago (transferencia o depósito); regresa monto, fecha y quién pagó para revisarlo. */
export async function readTransfer(input: { image: string; mediaType?: string }): Promise<TransferRead> {
  if (!navigator.onLine) throw new AssistantError('Sin conexión. El asistente necesita internet.')
  const token = await sessionToken().catch(() => undefined)
  if (!token) throw new AssistantError('Entra a tu cuenta en «Cuenta y nube» para usar el asistente.')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch('/api/ticket', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ ...input, kind: 'pago' }), signal: ctrl.signal })
    const body = (await res.json().catch(() => null)) as { pay?: TransferRead; message?: string } | null
    if (body?.pay && typeof body.pay.amountCents === 'number') return body.pay
    throw new AssistantError(body?.message ?? 'El asistente no pudo leer el comprobante. Vuelve a intentar.')
  } catch (e) {
    if (e instanceof AssistantError) throw e
    throw new AssistantError(ctrl.signal.aborted ? 'El asistente tardó demasiado. Vuelve a intentar.' : 'No se pudo conectar con el asistente. Revisa tu internet.')
  } finally {
    clearTimeout(timer)
  }
}

export type PlanRead = { lines: { type: string; name: string; place: string; ancho: number; alto: number; qty: number; corners: number; note: string }[]; m2: number; assumptions: string[]; confidence: 'alta' | 'media' | 'baja' }

/** Manda la foto del plano; regresa los renglones de la casa con sus medidas. */
export async function readHousePlan(input: { image: string; mediaType?: string; text: string; types: { key: string; name: string }[] }): Promise<PlanRead> {
  if (!navigator.onLine) throw new AssistantError('Sin conexión. El asistente necesita internet.')
  const token = await sessionToken().catch(() => undefined)
  if (!token) throw new AssistantError('Entra a tu cuenta en «Cuenta y nube» para usar el asistente.')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch('/api/plan', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(input), signal: ctrl.signal })
    const body = (await res.json().catch(() => null)) as (PlanRead & { message?: string }) | null
    if (body && Array.isArray(body.lines)) return body
    throw new AssistantError(body?.message ?? 'El asistente no pudo leer el plano. Vuelve a intentar.')
  } catch (e) {
    if (e instanceof AssistantError) throw e
    throw new AssistantError(ctrl.signal.aborted ? 'El asistente tardó demasiado. Vuelve a intentar.' : 'No se pudo conectar con el asistente. Revisa tu internet.')
  } finally {
    clearTimeout(timer)
  }
}
