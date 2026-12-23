// La ganancia de cada obra y su lista de compras. Aparte de jobs.ts porque usa el motor del cotizador, que pesa: Inicio
// (lo primero que abre la app) lo carga después, cuando ya se ve la pantalla.
import { dayKey } from './dates'
import { edgeMeters, type CutSpec, type Piece } from './cutlist'
import { timerHasHours } from './jobTimer'
import { STAGES, type JobItem } from './jobs'
import { cantidad } from './quantity'
import { calcQuote, deskJob, measuredJob, projectExtras, quoterSettings, type QuoterConfig, type QuoterForm } from './quoter'
import { newSheets } from './workshop'
import type { Business, Quote, QuoteJob } from './types'

export type JobProfit = {
  /** Lo que se cobra sin IVA. */
  incomeCents: number
  /** Lo que el cotizador calculó que costaría (si la cotización salió de él). */
  estimatedCostCents?: number
  realCostCents: number
  profitCents: number
  /** Diferencia contra lo estimado: positivo = costó más de lo previsto. */
  overCents?: number
  /** Desglose del costo: material (y compras) y la mano de obra con los gastos del taller. */
  materialCents: number
  laborCents: number
  hours: number
  /** De dónde salió el material: tickets y lo anotado, lo descontado del taller, el cálculo del cotizador o no se sabe. */
  materialFrom: 'real' | 'taller' | 'cotizador' | 'margen'
  /** De dónde salieron las horas: las anotadas o el cálculo del cotizador (o las de siempre si no salió de él). */
  hoursFrom: 'real' | 'plan' | 'cotizador' | 'margen'
  /** Todo o parte es calculado (no anotado): la ganancia es aproximada. */
  auto: boolean
}

/** Lo que el cotizador calcula hoy para la cotización de una obra: material y horas. */
function quoterEstimate(business: Pick<Business, 'quoter'>, quote: Quote | undefined, est?: QuoteJob['est']): { materialCents: number; hours: number } | undefined {
  // Sin cotización del cotizador, sirve lo que el dueño dijo que es («qué mueble es» y cuánto).
  const snap = quote?.quoter ?? (est && est.q > 0 ? { type: est.type, q: est.q, km: 0, suave: true, pint: false, cub: false, xmat: 0, xhrs: 0 } : undefined)
  if (!snap) return undefined
  try {
    const { cfg, types, mats, over } = quoterSettings(business)
    const r = calcQuote(cfg, types, snap as unknown as QuoterForm, mats, over)
    if (!(r.hours > 0) || !Number.isFinite(r.hours) || !Number.isFinite(r.materialCents)) return undefined
    return { materialCents: Math.max(0, r.materialCents), hours: r.hours }
  } catch { return undefined } // cotización vieja o incompleta
}

/** Lo que cuesta hoy el material de toda la cotización (el mueble, los demás del proyecto y los otros productos), o nada si no salió del cotizador. */
export function quoteMaterialCents(business: Pick<Business, 'quoter'>, quote: Quote): number | undefined {
  const snap = quote.quoter
  if (!snap) return undefined
  try {
    const { cfg, types, mats, over } = quoterSettings(business)
    const form = snap as unknown as QuoterForm
    const own = snap.soloLineas ? 0 : calcQuote(cfg, types, form, mats, over).materialCents + (snap.sumMore === false ? 0 : projectExtras(cfg, types, form, snap.cut?.more, mats, over).reduce((a, e) => a + e.result.materialCents, 0))
    const cents = own + (snap.lines ?? []).reduce((a, l) => a + calcQuote(cfg, types, l.form, mats, over).materialCents, 0)
    return cents > 0 && Number.isFinite(cents) ? cents : undefined
  } catch { return undefined } // cotización vieja o incompleta
}

/**
 * La ganancia de una obra, siempre: lo cobrado menos el material y las horas (al costo por hora del taller: sueldo más
 * gastos fijos). Usa lo real cuando existe (tickets «para la obra», material y horas anotados, material descontado del
 * taller) y, lo que falte, lo calcula solo con el cotizador. Si la obra no salió del cotizador y no hay nada anotado,
 * supone el margen de siempre del negocio.
 */
export function jobProfit(business: Pick<Business, 'quoter'>, item: Pick<JobItem, 'job' | 'incomeCents' | 'quote' | 'spentCents'>): JobProfit {
  const { job, incomeCents } = item
  const { cfg } = quoterSettings(business)
  const hourly = (cfg.sueldo + cfg.gastos) / (cfg.dias * cfg.hDia || 1)
  const est = quoterEstimate(business, item.quote, job.est)
  const noted = (item.spentCents ?? 0) + (job.realMaterialCents ?? 0)
  const fromShop = job.materialUse ? job.materialUse.lines.reduce((a, l) => a + l.costCents, 0) : 0
  const hasRealMat = noted > 0 || job.realMaterialCents !== undefined
  const estimatedCostCents = item.quote?.quoter?.costCents
  let materialFrom: JobProfit['materialFrom'], materialCents: number
  if (hasRealMat) { materialFrom = 'real'; materialCents = noted }
  else if (fromShop > 0) { materialFrom = 'taller'; materialCents = fromShop }
  else if (est) { materialFrom = 'cotizador'; materialCents = est.materialCents }
  else { materialFrom = 'margen'; materialCents = 0 }
  let hoursFrom: JobProfit['hoursFrom'], hours: number
  // Las horas del cronómetro van creciendo mientras se trabaja: solo son las reales de toda la obra cuando ya quedó
  // lista o si ya pasaron de lo planeado. Antes se usa lo planeado, para que unos minutos no inflen la ganancia.
  const fromTimer = timerHasHours(job.timer)
  const planned = job.planHours || est?.hours
  const timerCounts = !fromTimer || !planned || STAGES.indexOf(job.stage) >= STAGES.indexOf('listo') || (job.realHours ?? 0) >= planned
  if (job.realHours !== undefined && timerCounts) { hoursFrom = 'real'; hours = job.realHours }
  else if (job.planHours) { hoursFrom = 'plan'; hours = job.planHours }
  else if (est) { hoursFrom = 'cotizador'; hours = est.hours }
  else { hoursFrom = 'margen'; hours = 0 }
  let laborCents = Math.round(hours * hourly * 100)
  let realCostCents = materialCents + laborCents
  if (materialFrom === 'margen') {
    // Sin material anotado y no salió del cotizador: se supone la ganancia de siempre del negocio. Si ya hay horas, son
    // parte de ese costo (o lo rebasan); el resto es material. Así anotar horas no borra el costo supuesto.
    realCostCents = Math.max(laborCents, Math.round(incomeCents / (1 + cfg.margen / 100)))
    materialCents = realCostCents - laborCents
  } else if (hoursFrom === 'margen') {
    // Hay material real pero no horas ni cotizador: solo cuenta el material.
    laborCents = 0
    realCostCents = materialCents
  }
  return {
    incomeCents, realCostCents, profitCents: incomeCents - realCostCents, materialCents, laborCents, hours: Math.round(hours * 10) / 10, materialFrom, hoursFrom,
    auto: materialFrom === 'cotizador' || materialFrom === 'margen' || hoursFrom !== 'real',
    ...(estimatedCostCents !== undefined && { estimatedCostCents, overCents: realCostCents - estimatedCostCents }),
  }
}

/** La obra ya va perdiendo o gastó más material del que se calculó (solo con gastos reales anotados). */
export const jobLosing = (p: JobProfit) => p.materialFrom === 'real' && (p.profitCents < 0 || (p.estimatedCostCents !== undefined && (p.overCents ?? 0) > 0))

/**
 * Veredicto al terminar una obra: cuánto ganaste de verdad contra lo que planeaba el cotizador y, si quedó corto,
 * cuánto subirle al precio la próxima vez para ganar lo planeado.
 */
export function profitVerdict(p: Pick<JobProfit, 'incomeCents' | 'estimatedCostCents' | 'realCostCents' | 'profitCents'>): { tone: 'good' | 'ok' | 'bad'; planned?: number; raisePct?: number } {
  const planned = p.estimatedCostCents !== undefined ? p.incomeCents - p.estimatedCostCents : undefined
  if (p.profitCents < 0) return { tone: 'bad', planned, raisePct: Math.ceil(((p.realCostCents * 1.15) / Math.max(1, p.incomeCents) - 1) * 100) }
  if (planned !== undefined && planned > 0 && p.profitCents < planned * 0.85) {
    // Para ganar lo planeado con el costo real: precio nuevo = costo real + ganancia planeada.
    return { tone: 'ok', planned, raisePct: Math.max(1, Math.ceil(((p.realCostCents + planned) / Math.max(1, p.incomeCents) - 1) * 100)) }
  }
  return { tone: 'good', planned }
}

/**
 * La ganancia de las obras que se empezaron en un periodo (días del negocio, los dos incluidos), o nada si no hubo.
 * `auto`: alguna es calculada, así que la suma es aproximada.
 */
export function jobsProfitBetween(business: Pick<Business, 'quoter' | 'timezone'>, jobs: JobItem[], from: string, to: string): { count: number; profitCents: number; auto: boolean } | undefined {
  const rows = jobs.filter((j) => {
    const day = j.job.startedAt && dayKey(j.job.startedAt, business.timezone)
    return !!day && day >= from && day <= to
  }).map((j) => jobProfit(business, j))
  return rows.length ? { count: rows.length, profitCents: rows.reduce((sum, p) => sum + p.profitCents, 0), auto: rows.some((p) => p.auto) } : undefined
}

export type ShoppingItem = { name: string; qty: number; unit: string }

/** Lo que hay que comprar para una obra con despiece por medidas: hojas (las mismas que corta la obra), herrajes, tubos y riel. */
export function shoppingList(quote: Quote, cfg: QuoterConfig): ShoppingItem[] {
  const cut = quote.quoter?.cut
  if (!cut) return []
  return [...newSheets(quote, { quoter: { cfg } } as Business), ...hardwareItems([cut.spec, ...(cut.more ?? [])], cut.pieces, cfg)]
}

/** Canto, herrajes, tubos y riel de muebles por medidas. */
export function hardwareItems(specs: CutSpec[], pieces: Piece[], cfg: QuoterConfig): ShoppingItem[] {
  const out: ShoppingItem[] = []
  const add = (name: string, qty: number, unit: string) => {
    if (qty > 0) out.push({ name, qty: Math.round(qty * 10) / 10, unit })
  }
  let bisagras = 0, correderas = 0, jaladeras = 0, riel = 0
  for (const s of specs) {
    const t = s.kind === 'escritorio' ? deskJob({ largo: s.largo, fondo: s.fondo, alto: s.alto, cajones: s.cajones, retorno: s.retorno }, cfg) : measuredJob(s, cfg)
    bisagras += t.b
    correderas += t.c
    jaladeras += t.j
    if (s.kind === 'closet' && s.puertaTipo === 'corrediza' && s.puertas > 0) riel += s.largo / 100
  }
  add('Cubrecanto', Math.ceil(edgeMeters(pieces)), 'metros')
  add('Bisagras', bisagras, 'piezas')
  add('Correderas', correderas, 'pares')
  add('Jaladeras', jaladeras, 'piezas')
  add('Riel para puertas corredizas', riel, 'metros')
  const tubes = pieces.filter((p) => p.material === 'tubo')
  add('Tubo para colgar', tubes.reduce((a, p) => a + (p.qty * p.largo) / 100, 0), 'metros')
  add('Soportes de tubo', tubes.reduce((a, p) => a + p.qty * 2, 0), 'piezas')
  return out
}

export function shoppingText(quote: Quote, cfg: QuoterConfig, customer: string): string {
  const items = shoppingList(quote, cfg)
  return [`*Lista de compras: ${quote.title}${customer ? ` (${customer})` : ''}*`, ...items.map((i) => `${cantidad(i.qty, i.unit)} — ${i.name}`)].join('\n')
}
