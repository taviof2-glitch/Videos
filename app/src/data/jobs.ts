// Obras del taller: una cotización aceptada o una venta fiada (un encargo) se sigue por etapas hasta entregarla y cobrarla.
// El seguimiento vive en la misma cotización o venta (`job`), así viaja con ella entre aparatos.
import { addDays, dayKey, weekStart } from './dates'
import type { BaseState } from './bases'
import { db } from './db'
import { overpaidBy } from './debts'
import { jobKey, unsettled } from './jobState'
import { listQuotes } from './quotes'
import { softTitle } from './reminder'
import { stableKey } from './stableKey'
import type { SobraAviso } from './avisoSobrantes'
import { quoteOfSale } from './transactions'
import { docNumber, everSynced } from './folio'
import type { Business, JobStage, Quote, QuoteJob, Transaction } from './types'

export const STAGES: JobStage[] = ['anticipo', 'material', 'corte', 'armado', 'listo', 'instalado', 'liquidado']
export const STAGE_LABEL: Record<JobStage, string> = {
  anticipo: 'Por empezar', material: 'Material comprado', corte: 'En corte', armado: 'En armado', listo: 'Listo para entregar', instalado: 'Instalado', liquidado: 'Liquidado',
}
/** Etapas en que la obra ya se entregó. */
const DELIVERED: JobStage[] = ['instalado', 'liquidado']
export const isDelivered = (job: QuoteJob) => DELIVERED.includes(job.stage)

type Holder = { job?: QuoteJob; jobRemoved?: string }

/**
 * La obra puede vivir en una cotización o en una venta: se busca por id en las dos. Lee y escribe en una sola transacción,
 * para que dos cambios seguidos (la nota al salir del campo y el botón de etapa) no se pisen.
 */
async function patchJob(id: string, fn: (h: Holder) => QuoteJob): Promise<void> {
  await db.transaction('rw', db.quote, db.txn, async () => {
    const updatedAt = new Date().toISOString()
    const q = await db.quote.get(id)
    if (q && !q.deletedAt) return void (await db.quote.update(id, { job: fn(q), updatedAt }))
    const t = await db.txn.get(id)
    if (t && !t.deletedAt && t.type === 'sale') {
      // La obra pudo pasar de la venta a su cotización con la pantalla abierta: se sigue escribiendo donde vive.
      const src = await quoteOfSale(t)
      if (src?.job) return void (await db.quote.update(src.id, { job: fn(src), updatedAt }))
      return void (await db.txn.update(id, { job: fn(t), updatedAt }))
    }
    throw new Error('No se encontró la cotización ni la venta')
  })
}

/**
 * Sin fecha escrita, la obra de una cotización nace con la entrega que sale hoy de la carga del taller (o la que ya se
 * le prometió al cliente, si es más tarde). Se cambia en los detalles de la obra.
 */
export async function autoDeliveryDate(quote: Quote | undefined): Promise<string | undefined> {
  try {
    const business = quote && (await db.business.get(quote.businessId))
    if (!quote || !business) return undefined
    // El cálculo de la entrega trae todo el cotizador: se carga hasta que hace falta, para que la app abra rápido.
    const { deliveryWindow, quoteHours } = await import('./capacity')
    const quotes = await listQuotes(business.id)
    const win = deliveryWindow(business, await listJobs(business.id, quotes), dayKey(Date.now(), business.timezone), quoteHours(business, quote), quotes, quote.id)
    const promised = quote.quoter?.deliveryTo
    return promised && promised > win.to ? promised : win.to
  } catch { return undefined }
}

/**
 * Pasa una cotización o venta a obra (empieza en «Por empezar») y devuelve el id donde quedó la obra. Si la venta
 * salió de una cotización, la obra vive en la cotización: ahí están sus medidas, su despiece y sus horas.
 */
export async function startJob(id: string, input: { deliveryDate?: string } = {}): Promise<string> {
  const q = await quoteBehind(id), deliveryDate = input.deliveryDate || (await autoDeliveryDate(q)), fija = await fija3D(q)
  return db.transaction('rw', db.quote, db.txn, async () => startJobIn(id, deliveryDate, fija))
}

/** Si lleva un mueble editado en 3D (los de antes y los del catálogo no llevan `v: 2`). */
export const lleva3D = (q: Pick<Quote, 'quoter'> | undefined): boolean => disenos(q).some((d) => d.v === 2)
/** Alguno de sus muebles en 3D trae accesorios o jaladeras escogidas ahí. */
export const llevaAcc = (q: Pick<Quote, 'quoter'> | undefined): boolean => disenos(q).some((d) => { const t = JSON.stringify(d); return /"(acc|jalas?|empotrado)":/.test(t) })
const disenos = (q: Pick<Quote, 'quoter'> | undefined): NonNullable<BaseState['design']>[] => {
  const s = q?.quoter, de = (f?: { base?: BaseState; parts?: { base?: BaseState }[] }) => [f?.base, ...(f?.parts ?? []).map((p) => p.base)]
  return [...de(s), ...(s?.lines ?? []).flatMap((l) => de(l.form))].flatMap((b) => b?.design ?? [])
}
/**
 * Con qué se le guardan las piezas a la obra de un mueble en 3D al empezarla (ver `conPiezasDe3D`). Trae todo el cotizador: se
 * carga antes de abrir la transacción, y solo si hace falta. Si no se puede, la obra empieza igual y avisa que se revisen.
 */
export async function fija3D(q: Quote | undefined): Promise<((q: Quote, job: QuoteJob) => QuoteJob) | undefined> {
  if (!q || !lleva3D(q)) return undefined
  const business = await db.business.get(q.businessId), w = business && (await import('./workshop').catch(() => undefined))
  return w && ((h, job) => { try { return w.conPiezasDe3D(h, business, job) } catch { return job } })
}

/** La cotización de esta obra: la del id, o de la que salió esa venta. */
async function quoteBehind(id: string): Promise<Quote | undefined> {
  const q = await db.quote.get(id)
  const sale = q ? undefined : await db.txn.get(id)
  return q ?? (sale && (await quoteOfSale(sale)))
}

/** Lo mismo, dentro de una transacción que ya trae cotizaciones y ventas (la fecha de entrega y `fija`, de `fija3D`, se sacan antes). Una cotización se pasa con `passToJob` (accept.ts), que además anota su venta. */
export async function startJobIn(id: string, deliveryDate: string | undefined, fija?: (q: Quote, job: QuoteJob) => QuoteJob): Promise<string> {
  const q = await db.quote.get(id)
  // Una cotización ya convertida en venta y la venta son el mismo trabajo: solo puede ser obra una de las dos.
  if (q?.transactionId && (await db.txn.get(q.transactionId))?.job) throw new Error('La venta de esa cotización ya es una obra')
  const sale = q ? undefined : await db.txn.get(id)
  const src = sale && (await quoteOfSale(sale))
  if (src?.job) throw new Error('La cotización de esa venta ya es una obra')
  const at = src?.id ?? id
  await patchJob(at, (h) => {
    if (h.job) throw new Error('Eso ya es una obra')
    const job: QuoteJob = { stage: 'anticipo', startedAt: new Date().toISOString(), ...(deliveryDate && { deliveryDate }) }
    return fija ? fija(h as Quote, job) : job
  })
  // Pasarla a obra es aceptarla (o reabrirla, si estaba rechazada): que no siga como «Pendiente» ni como perdida en Cotizaciones.
  if (q?.status === 'pending' || q?.status === 'rejected') { const now = new Date().toISOString(); await db.quote.update(id, { status: 'accepted', acceptedAt: now, updatedAt: now }) }
  return at
}

const jobText = (a?: string, b?: string) => (!b || a?.includes(b) ? a : !a || b.includes(a) ? b : `${a}\n${b}`)

/**
 * La misma obra guardada en dos lados (los dos teléfonos la movieron, o uno sigue con la versión vieja): manda la de la
 * cotización, pero no se pierde lo que solo está en la venta: fotos, bitácora, cambios, notas y una etapa puesta después.
 * Nunca toma de ahí la marca de «pagada»: eso escondería dinero por cobrar.
 */
export function mergeJobs(main: QuoteJob, old: QuoteJob, oldIsNewer: boolean): QuoteJob {
  const { paid: _p, ...extra } = old
  const out: QuoteJob = { ...(oldIsNewer && extra), ...main }
  if ((old.stageAt ?? '') > (main.stageAt ?? '')) {
    out.stage = old.stage
    out.stageAt = old.stageAt
    if (old.deliveredAt) out.deliveredAt = old.deliveredAt
    else delete out.deliveredAt
  }
  const note = jobText(main.note, old.note)
  if (note) out.note = note
  const more = (old.photos ?? []).map((p, i) => ({ p, stage: old.photoStages?.[i] ?? 'anticipo' as JobStage })).filter((x) => !main.photos?.includes(x.p))
  if (more.length) {
    const mine = main.photos ?? []
    out.photos = [...mine, ...more.map((x) => x.p)]
    out.photoStages = [...mine.map((_, i) => main.photoStages?.[i] ?? 'anticipo' as JobStage), ...more.map((x) => x.stage)]
  }
  const log = (old.log ?? []).filter((l) => !main.log?.some((m) => m.at === l.at && m.text === l.text))
  if (log.length) out.log = [...(main.log ?? []), ...log].sort((a, b) => a.at.localeCompare(b.at))
  const changes = (old.changes ?? []).filter((c) => !main.changes?.some((m) => m.id === c.id))
  if (changes.length) out.changes = [...(main.changes ?? []), ...changes]
  return out
}

/**
 * La sincronización bajó una cotización o venta que aquí tiene un cambio sin subir. Gana la de aquí, menos en la obra: si
 * esta copia todavía no la conocía, la toma (subirla sin obra la borraría de los dos teléfonos), y una que el dueño quitó
 * a propósito (`jobRemoved`) no revive, se haya quitado aquí o en el otro. `voided`: la venta de esa cotización, borrada aquí;
 * `fresh`, si ese borrado aún no sube. Devuelve la fila corregida, o undefined si no hay nada que cambiar.
 */
export function keepJob<T extends Holder>(local: T, remote: Holder, voided?: Holder, fresh = false): T | undefined {
  const next: T = { ...local }
  if (remote.jobRemoved !== undefined) {
    if (next.job && jobKey(next.job) === remote.jobRemoved) {
      delete next.job
      next.jobRemoved = remote.jobRemoved
    }
    next.jobRemoved ??= remote.jobRemoved
  }
  if (remote.job && jobKey(remote.job) !== local.jobRemoved) {
    // Solo la obra que viene de allá puede traer un cobro que aquí ya se deshizo; la de aquí ya se corrigió al borrar la venta.
    const clean = (job: QuoteJob) => (voided ? unsettled(job) : job)
    if (!next.job) next.job = clean(remote.job)
    // Al borrar la venta aquí, su obra pasó a la cotización sin saber lo que ya había avanzado en el otro teléfono.
    else if (fresh && voided?.job && jobKey(next.job) === jobKey(remote.job)) next.job = clean(mergeJobs(remote.job, next.job, true))
  }
  return JSON.stringify(next) === JSON.stringify(local) ? undefined : next
}

/**
 * Igual que `keepJob`, para la venta: un cambio de aquí hecho antes de saber que la cotización ya era venta no le quita el
 * enlace (saldría «sin venta» y se anotaría dos veces). `voided`: esa venta se borró. undefined si no hay nada que cambiar.
 */
export function keepSale<T extends Partial<Pick<Quote, 'status' | 'transactionId' | 'deletedAt'>>>(local: T, remote: Partial<Quote>, voided = false): T | undefined {
  if (voided || local.deletedAt || local.status === 'converted' || remote.status !== 'converted' || !remote.transactionId) return undefined
  return { ...local, status: 'converted', transactionId: remote.transactionId }
}

/**
 * Obras que quedaron guardadas en la venta aunque la venta salió de una cotización (así se guardaban antes): pasan a la
 * cotización, con los gastos y las citas de Agenda que apuntaban a la venta. Si la cotización ya tiene la obra, la de la
 * venta se junta con ella y se quita: nunca queda en las dos. Devuelve cuántas quitó de la venta.
 * Con cuenta conectada solo la llama la sincronización, después de bajar lo último; al abrir la app, ver `relinkLocalJobs`.
 */
export async function relinkSaleJobs(businessId: string): Promise<number> {
  return db.transaction('rw', db.quote, db.txn, db.appointment, async () => {
    const byId = new Map((await liveSales(businessId)).map((t) => [t.id, t]))
    const updatedAt = new Date().toISOString()
    const home = new Map<string, string>()
    let moved = 0
    for (const q of await listQuotes(businessId)) {
      const t = q.transactionId ? byId.get(q.transactionId) : undefined
      if (!t || (!t.job && !q.job)) continue
      home.set(t.id, q.id)
      if (!t.job) continue
      const { job, ...rest } = t
      // Una que ya se quitó a propósito solo se borra de la venta.
      const next = q.jobRemoved === jobKey(job) ? q.job : q.job ? mergeJobs(q.job, job, t.updatedAt > q.updatedAt) : job
      if (stableKey(next) !== stableKey(q.job)) await db.quote.update(q.id, { job: next, updatedAt })
      await db.txn.put({ ...rest, updatedAt })
      moved++
    }
    if (!home.size) return moved
    // También los que llegaron después apuntando a la venta (se anotaron en el teléfono que aún no la movía).
    await db.txn.where('[businessId+type]').equals([businessId, 'expense']).filter((x) => !x.deletedAt && !!x.jobId && home.has(x.jobId)).modify((x) => { x.jobId = home.get(x.jobId!); x.updatedAt = updatedAt })
    await db.appointment.where({ businessId }).filter((a) => !a.deletedAt && !!a.linkId && home.has(a.linkId)).modify((a) => { a.linkId = home.get(a.linkId!); a.updatedAt = updatedAt })
    return moved
  })
}

/** Al abrir la app: solo en un negocio que no vive en la nube. Si vive ahí, estos datos pueden estar atrasados. */
export async function relinkLocalJobs(businessId: string): Promise<number> {
  return (await everSynced(businessId)) ? 0 : relinkSaleJobs(businessId)
}

const need = (q: Holder): QuoteJob => {
  if (!q.job) throw new Error('No es una obra')
  return q.job
}

/** Cambia la obra a partir de como está guardada en este momento (no de la copia que trae la pantalla). */
export async function mutateJob(id: string, fn: (job: QuoteJob) => QuoteJob): Promise<void> {
  await patchJob(id, (h) => fn(need(h)))
}

/**
 * Cambia de etapa. Al llegar a «instalado» se anota el día de entrega (de ahí corre la garantía). Al pasar de «En corte» sus
 * hojas cuentan como cortadas y sus sobrantes se guardan solos en la retacera: regresa cuántos.
 */
export async function setJobStage(quoteId: string, stage: JobStage, today?: string): Promise<SobraAviso | undefined> {
  // El acomodo de las hojas trae todo el cotizador: se carga antes de abrir la transacción.
  const guarda = (await import('./sobrantes').catch(() => undefined))?.conSobrantes
  const cambio = () => patchJob(quoteId, (q) => {
    const job = need(q)
    const { deliveredAt: _d, ...rest } = job
    const delivered = DELIVERED.includes(stage)
    return { ...rest, stage, ...(stage !== job.stage && { stageAt: today ?? new Date().toISOString().slice(0, 10) }), ...(delivered && { deliveredAt: job.deliveredAt ?? today ?? new Date().toISOString().slice(0, 10) }) }
  })
  // Sin internet y sin esa parte de la app guardada en el teléfono, la etapa se cambia igual.
  return guarda ? guarda(quoteId, cambio) : cambio().then(() => undefined)
}

/** Horas escritas a mano: «2,5», «2.5» o «2.5 h» → 2.5. undefined si está vacío, no es un número o es negativo. */
export const parseHours = (text: string): number | undefined => {
  const n = parseFloat(text.trim().replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

export type JobPatch = Partial<Pick<QuoteJob, 'deliveryDate' | 'payDate' | 'note' | 'realMaterialCents' | 'realHours' | 'planHours' | 'warrantyMonths' | 'trackToken' | 'materialUse' | 'gallery' | 'reviewAsked' | 'adjustOffered' | 'qc' | 'signature' | 'signedAt' | 'survey' | 'before' | 'planDays' | 'extraMaterial' | 'materialList' | 'pieces' | 'useOffcuts' | 'cutDir' | 'rotate' | 'pieceState' | 'sobras' | 'yaRetazos' | 'assemblyDone' | 'changes' | 'finish' | 'log' | 'est' | 'timer' | 'costs'>>

/** Código nuevo para el enlace de seguimiento (difícil de adivinar). */
export function newTrackToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export const trackUrl = (token: string, origin = location.origin) => `${origin}/s/${token}`

export const MAX_JOB_PHOTOS = 6
const MAX_PHOTO_CHARS = 160_000

/** Agrega una foto (data URI de JPEG ya reducido) a la obra. */
export async function addJobPhoto(quoteId: string, dataUri: string): Promise<void> {
  if (!/^data:image\/jpeg;base64,/.test(dataUri)) throw new Error('La foto no es válida')
  if (dataUri.length > MAX_PHOTO_CHARS) throw new Error('La foto pesa demasiado')
  await patchJob(quoteId, (q) => {
    const job = need(q)
    if ((job.photos?.length ?? 0) >= MAX_JOB_PHOTOS) throw new Error(`Máximo ${MAX_JOB_PHOTOS} fotos por obra`)
    // Se anota en qué etapa iba, para ver el avance en orden.
    const stages = [...(job.photoStages ?? []), ...Array<JobStage>(Math.max(0, (job.photos?.length ?? 0) - (job.photoStages?.length ?? 0))).fill('anticipo'), job.stage]
    return { ...job, photos: [...(job.photos ?? []), dataUri], photoStages: stages }
  })
}

export async function removeJobPhoto(quoteId: string, index: number): Promise<void> {
  await patchJob(quoteId, (q) => {
    const { photos = [], photoStages, ...rest } = need(q)
    const next = photos.filter((_, i) => i !== index)
    const stages = photoStages?.length === photos.length ? photoStages.filter((_, i) => i !== index) : undefined
    return { ...rest, ...(next.length && { photos: next }), ...(next.length && stages && { photoStages: stages }) }
  })
}

/** Cambia fecha de entrega, nota, costos reales o garantía. `undefined` borra el dato. */
export async function updateJob(quoteId: string, patch: JobPatch): Promise<void> {
  await patchJob(quoteId, (q) => {
    const next: QuoteJob = { ...need(q) }
    for (const k of Object.keys(patch) as (keyof JobPatch)[]) {
      const v = patch[k]
      if (v === undefined || v === '' || (typeof v === 'number' && !(v >= 0))) delete next[k]
      else (next as unknown as Record<string, unknown>)[k] = v
    }
    return next
  })
}

/** Quita la obra (la cotización o la venta se quedan). Se apunta cuál, para que no regrese con una copia atrasada del otro teléfono. */
export async function removeJob(id: string): Promise<void> {
  await db.transaction('rw', db.quote, db.txn, async () => {
    const updatedAt = new Date().toISOString()
    // Si la obra llegó guardada en la venta y en su cotización, se quita de las dos: si no, volvería a salir.
    let q = await db.quote.get(id)
    const t = await db.txn.get(q ? (q.transactionId ?? '') : id)
    if (!q && t) q = await quoteOfSale(t)
    const gone = q?.job ?? t?.job
    if (!gone) return
    if (q) {
      const { job: _j, ...rest } = q
      await db.quote.put({ ...rest, jobRemoved: jobKey(gone), updatedAt })
    }
    if (t?.job) {
      const { job: _j, ...rest } = t
      await db.txn.put({ ...rest, jobRemoved: jobKey(gone), updatedAt })
    }
  })
}

/** Una obra en el tablero, venga de una cotización o de una venta fiada. */
export type JobItem = {
  id: string
  kind: 'quote' | 'sale'
  job: QuoteJob
  title: string
  /** Título y nombres de sus artículos: pista para proponer el despiece cuando no trae medidas. */
  hint?: string
  contactId?: string
  /** «#12» de la cotización o «Venta» con su fecha. */
  folio: string
  totalCents: number
  /** Lo que se cobra sin IVA (para la ganancia). */
  incomeCents: number
  /** Lo que falta cobrar. Si hay venta fiada, sale de los abonos reales; si no, total menos anticipo. */
  balanceCents: number
  /** Lo que ya pagó de más: el total bajó después de un abono, o un teléfono anotó el abono y el otro que pagó todo. */
  overCents?: number
  quote?: Quote
  sale?: Transaction
  /** Gastos y compras registrados para esta obra (suman a su costo real). */
  spentCents?: number
}

async function paidBySale(businessId: string): Promise<Map<string, number>> {
  const paid = new Map<string, number>()
  for (const p of await db.payment.where('[businessId+date]').between([businessId, ''], [businessId, '\uffff']).toArray()) if (!p.deletedAt) paid.set(p.transactionId, (paid.get(p.transactionId) ?? 0) + p.amountCents)
  return paid
}

const saleBalance = (t: Transaction, paid: Map<string, number>) => (t.status === 'credit' ? Math.max(0, t.amountCents - (paid.get(t.id) ?? 0)) : 0)

const overpaid = (t: Transaction | undefined, paid: Map<string, number>) => {
  const over = t ? overpaidBy(t, paid.get(t.id) ?? 0) : 0
  return over > 0 && { overCents: over }
}

/** Ventas que se pueden volver obra: vivas, sin obra y que no vienen de una cotización que ya es obra. */
async function liveSales(businessId: string): Promise<Transaction[]> {
  return db.txn.where('[businessId+type]').equals([businessId, 'sale']).filter((t) => !t.deletedAt).toArray()
}

/** Lo gastado en cada obra: gastos y compras vivos que dicen para qué obra fueron. */
export async function spentByJob(businessId: string): Promise<Map<string, number>> {
  const spent = new Map<string, number>()
  const rows = await db.txn.where('[businessId+type]').equals([businessId, 'expense']).filter((t) => !t.deletedAt && !!t.jobId).toArray()
  for (const t of rows) spent.set(t.jobId!, (spent.get(t.jobId!) ?? 0) + t.amountCents)
  return spent
}

/** La obra con ese id. También acepta el de su venta: así la buscan los enlaces de cuando la obra vivía ahí. */
export const findJob = (jobs: JobItem[], id: string | undefined): JobItem | undefined => (id ? (jobs.find((j) => j.id === id) ?? jobs.find((j) => j.sale?.id === id)) : undefined)

/** `known`: las cotizaciones ya leídas por quien llama, para no volver a leer toda la tabla (trae las fotos de cada obra). */
export async function listJobs(businessId: string, known?: Quote[]): Promise<JobItem[]> {
  const [quotes, sales, paid, spent] = await Promise.all([known ?? listQuotes(businessId), liveSales(businessId), paidBySale(businessId), spentByJob(businessId)])
  const byId = new Map(sales.map((t) => [t.id, t]))
  const out: JobItem[] = []
  // Nombres de los artículos de las cotizaciones hechas a mano: de ahí se propone su despiece.
  const manual = quotes.filter((q) => q.job && !q.quoter).map((q) => q.id)
  const itemNames = new Map<string, string[]>()
  if (manual.length) for (const it of await db.quoteItem.where('quoteId').anyOf(manual).toArray()) itemNames.set(it.quoteId, [...(itemNames.get(it.quoteId) ?? []), it.name])
  for (const q of quotes) {
    if (!q.job) continue
    const sale = q.transactionId ? byId.get(q.transactionId) : undefined
    const spentCents = (spent.get(q.id) ?? 0) + (sale ? (spent.get(sale.id) ?? 0) : 0)
    out.push({ id: q.id, kind: 'quote', job: q.job, title: q.title, hint: [q.title, ...(itemNames.get(q.id) ?? [])].join(' · '), contactId: q.contactId, folio: docNumber(q), totalCents: q.totalCents, incomeCents: q.subtotalCents, balanceCents: q.job.paid ? 0 : sale ? saleBalance(sale, paid) : balanceDue(q), quote: q, ...(sale && { sale }), ...overpaid(sale, paid), ...(spentCents && { spentCents }) })
  }
  const bySale = new Map(quotes.filter((q) => q.transactionId).map((q) => [q.transactionId!, q]))
  for (const t of sales) {
    if (!t.job) continue
    // Obra guardada en la venta de una cotización (llegó así de otro teléfono): no pierde su cotización.
    const q = bySale.get(t.id)
    // Si llegó en las dos, ya salió arriba con su cotización: aquí sería la misma obra (y el mismo saldo) dos veces.
    if (q?.job) continue
    out.push({ id: t.id, kind: 'sale', job: t.job, title: t.concept || q?.title || 'Venta', hint: q ? [q.title, ...(itemNames.get(q.id) ?? [])].join(' · ') : (t.concept ?? ''), contactId: t.contactId, folio: q ? docNumber(q) : `Venta del ${t.date.slice(8, 10)}/${t.date.slice(5, 7)}`, totalCents: t.amountCents, incomeCents: q ? q.subtotalCents : t.amountCents, balanceCents: t.job.paid ? 0 : saleBalance(t, paid), sale: t, ...overpaid(t, paid), ...(q && { quote: q }), ...(spent.get(t.id) && { spentCents: spent.get(t.id) }) })
  }
  return out
}

/** Ventas fiadas que aún deben algo y no son obra: lo que normalmente es un encargo sin entregar. */
/**
 * Ventas que se pueden pasar a obra: las fiadas que aún deben. Con `includePaid`, también las ya liquidadas o de contado
 * de los últimos 6 meses (pagadas pero quizá sin entregar).
 */
export async function salesForJobs(businessId: string, includePaid = false, today = new Date().toISOString().slice(0, 10), known?: Quote[]): Promise<{ sale: Transaction; balanceCents: number }[]> {
  const [quotes, sales, paid] = await Promise.all([known ?? listQuotes(businessId), liveSales(businessId), paidBySale(businessId)])
  const taken = new Set(quotes.filter((q) => q.job && q.transactionId).map((q) => q.transactionId!))
  return sales
    .filter((t) => !t.job && !taken.has(t.id) && (t.status === 'credit' || includePaid))
    .map((sale) => ({ sale, balanceCents: saleBalance(sale, paid) }))
    .filter((x) => x.balanceCents > 0 || (includePaid && x.sale.date.slice(0, 10) >= addDays(today, -183)))
    .sort((a, b) => b.sale.date.localeCompare(a.sale.date))
}

/** Una obra puede no tener título: se le dice por su folio. */
export const nombreObra = (j: Pick<JobItem, 'title' | 'folio'>) => j.title.trim() || `Obra ${j.folio}`

/** Algo vendido o aceptado que todavía no es obra. */
export type PendingJob = { id: string; kind: 'sale' | 'quote'; title: string; contactId?: string; date: string; totalCents: number; balanceCents: number; folio: string }

/**
 * Lo que ya se vendió o aceptó y no se ha pasado a obra, para no tener que buscarlo: ventas (fiadas con saldo, o de los
 * últimos 6 meses) y cotizaciones aceptadas sin venta. No salen las que se marcaron «No es obra».
 */
export async function pendingJobs(businessId: string, today = new Date().toISOString().slice(0, 10), known?: Quote[]): Promise<PendingJob[]> {
  const quotes = known ?? (await listQuotes(businessId))
  const sales = await salesForJobs(businessId, true, today, quotes)
  const out: PendingJob[] = sales.filter(({ sale }) => !sale.noJob).map(({ sale, balanceCents }) => ({ id: sale.id, kind: 'sale', title: sale.concept || 'Venta', contactId: sale.contactId, date: sale.date.slice(0, 10), totalCents: sale.amountCents, balanceCents, folio: 'Venta' }))
  for (const q of quotes) {
    if (q.job || q.noJob || q.status !== 'accepted' || q.transactionId) continue
    out.push({ id: q.id, kind: 'quote', title: q.title, contactId: q.contactId, date: (q.updatedAt ?? q.createdAt).slice(0, 10), totalCents: q.totalCents, balanceCents: balanceDue(q), folio: `Cotización ${docNumber(q)} aceptada` })
  }
  return out.sort((a, b) => b.date.localeCompare(a.date))
}

/** «No es obra» (p. ej. una venta de mostrador): deja de salir en la lista; con `on = false` vuelve a salir. */
export async function setNoJob(id: string, on: boolean): Promise<void> {
  const updatedAt = new Date().toISOString()
  const q = await db.quote.get(id)
  if (q && !q.deletedAt) { const { noJob: _n, ...rest } = q; return void (await db.quote.put({ ...rest, ...(on && { noJob: true }), updatedAt })) }
  const t = await db.txn.get(id)
  if (t && !t.deletedAt && t.type === 'sale') { const { noJob: _n, ...rest } = t; return void (await db.txn.put({ ...rest, ...(on && { noJob: true }), updatedAt })) }
  throw new Error('No se encontró la venta ni la cotización')
}

/** Marca que ya pagó todo (o lo desmarca), para obras sin abonos registrados en la app. */
export async function setJobPaid(id: string, paid: boolean): Promise<void> {
  await patchJob(id, (h) => {
    const { paid: _p, ...rest } = need(h)
    return { ...rest, ...(paid && { paid: true }) }
  })
}

/**
 * ¿Falta cobrarla? «Liquidada» cierra la cuenta, menos si su venta fiada todavía debe (p. ej. se anuló el último abono):
 * ahí manda el saldo, igual que en Deudas.
 */
export const jobOwes = (j: Pick<JobItem, 'job' | 'balanceCents' | 'sale'>) => !j.job.paid && j.balanceCents > 0 && (j.job.stage !== 'liquidado' || j.sale?.status === 'credit')

/** Atrasada: tiene fecha, ya pasó y no se ha entregado. */
export const isLate = (job: QuoteJob, today: string) => !!job.deliveryDate && job.deliveryDate < today && !isDelivered(job)
/** Se entrega esta semana (de hoy al domingo) y no se ha entregado. */
export const dueThisWeek = (job: QuoteJob, today: string) => !!job.deliveryDate && !isDelivered(job) && job.deliveryDate >= today && job.deliveryDate <= addDays(weekStart(today), 6)

/** Hasta qué día cubre la garantía, si la obra ya se entregó y tiene garantía. */
export function warrantyUntil(job: QuoteJob): string | undefined {
  if (!job.deliveredAt || !job.warrantyMonths) return undefined
  // Mismo día, tantos meses después (si ese mes es más corto, su último día).
  const [y, m, d] = job.deliveredAt.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1 + job.warrantyMonths, 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  return `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
}

/** En qué paso conviene abrir «Entregar y cobrar» (0 revisión, 1 firma, 2 cobro, 3 recibo): el primero que falta. */
export const deliverStep = (job: QuoteJob, balanceCents: number) => (!job.qc?.length ? 0 : !job.signature ? 1 : balanceCents > 0 ? 2 : 3)

/** Ya se instaló pero falta liquidarla. */
export const awaitingPayment = (job: QuoteJob) => job.stage === 'instalado'
/** Lo que falta cobrar de una cotización que aún no es venta: todo (el anticipo acordado todavía no se recibe). */
export const balanceDue = (quote: Quote) => Math.max(0, quote.totalCents)

/** El mensaje para recordarle al cliente el saldo de su obra. */
export function balanceReminder(o: { customer: string; businessName: string; title: string; balanceCents: number; currency: string }): string {
  const first = o.customer.trim().split(/\s+/)[0]
  const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: o.currency }).format(o.balanceCents / 100)
  return `Hola${first ? ` ${first}` : ''}, gracias por tu confianza. Te escribo de ${o.businessName}: ya quedó instalado tu ${softTitle(o.title)} y queda pendiente el saldo de ${money}. ¿Cuándo te queda bien liquidarlo? Cualquier detalle, aquí estoy.`
}

export type JobSummary = { active: number; late: number; thisWeek: number; unpaid: number }
export async function jobSummary(business: Business, today = dayKey(Date.now(), business.timezone)): Promise<JobSummary> {
  return summarizeJobs(await listJobs(business.id), today)
}
/** El resumen de unas obras ya leídas. */
export function summarizeJobs(items: JobItem[], today: string): JobSummary {
  const jobs = items.map((x) => x.job)
  return { active: jobs.filter((j) => j.stage !== 'liquidado').length, late: jobs.filter((j) => isLate(j, today)).length, thisWeek: jobs.filter((j) => dueThisWeek(j, today)).length, unpaid: items.filter((x) => awaitingPayment(x.job) && x.balanceCents > 0).length }
}
