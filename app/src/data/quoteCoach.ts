// El «entrenador» del cotizador: junta todo lo que la app aprende para cotizar mejor cada vez.
// Precio (lo que cobra y lo que le aceptan), obra real (horas y material contra lo cotizado), salud del precio por m²
// y motivos por los que no se cierran. Nada se aplica solo: se propone y el dueño elige.
import type { JobItem } from './jobs'
import { learnKey, learnName, learnPrices, type Learned } from './priceLearning'
import { calcQuote, quoterSettings, saveQuoterSettings, type JobType, type QuoterConfig, type QuoterForm } from './quoter'
import type { Business, Quote } from './types'

export type RealRow = { key: string; jobs: number; /** Horas reales contra cotizadas: 20 = 20 % más. */ hoursPct?: number; /** Material real contra cotizado. */ matPct?: number }

/** Por mueble: cuánto se pasan (o sobran) las horas y el material reales de sus obras contra lo que calculó el cotizador. */
export function realLearning(business: Business, jobs: Pick<JobItem, 'job' | 'quote' | 'spentCents'>[]): RealRow[] {
  const { cfg, types, mats, over } = quoterSettings(business)
  const acc = new Map<string, { jobs: number; hq: number; hr: number; mq: number; mr: number }>()
  for (const j of jobs) {
    const s = j.quote?.quoter
    if (!s) continue
    let est
    try { est = calcQuote(cfg, types, s as unknown as QuoterForm, mats, over) } catch { continue }
    const realH = j.job.realHours
    const realM = (j.spentCents ?? 0) + (j.job.realMaterialCents ?? 0)
    const okH = !!realH && realH > 0 && est.hours > 0
    const okM = realM > 0 && est.materialCents > 0
    if (!okH && !okM) continue
    const k = learnKey(s)
    const cur = acc.get(k) ?? { jobs: 0, hq: 0, hr: 0, mq: 0, mr: 0 }
    acc.set(k, { jobs: cur.jobs + 1, hq: cur.hq + (okH ? est.hours : 0), hr: cur.hr + (okH ? realH! : 0), mq: cur.mq + (okM ? est.materialCents : 0), mr: cur.mr + (okM ? realM : 0) })
  }
  const pct = (real: number, quoted: number) => (quoted > 0 ? Math.round((real / quoted - 1) * 100) : undefined)
  return [...acc].map(([key, v]) => ({ key, jobs: v.jobs, hoursPct: pct(v.hr, v.hq), matPct: pct(v.mr, v.mq) }))
}

/** Lo que habría que sumarle al precio para cubrir lo que de verdad cuestan sus obras de ese mueble (a costo + ganancia). */
export function realExtraCents(row: RealRow | undefined, r: { materialCents: number; laborCents: number; shopCents: number }, margen: number): number {
  if (!row) return 0
  const extra = Math.max(0, row.matPct ?? 0) / 100 * r.materialCents + Math.max(0, row.hoursPct ?? 0) / 100 * (r.laborCents + r.shopCents)
  return Math.round((extra * (1 + margen / 100)) / 5000) * 5000
}

export type WinRow = { key: string; sent: number; won: number; lost: number; /** % de las cerradas (aceptadas o rechazadas) que sí se hicieron. */ winPct?: number; /** Motivo más repetido de las que no. */ why?: string; tip?: string }

/** Por mueble: de cada 10 que cotiza cuántas le aceptan, y qué le conviene hacer con el precio. */
export function winLearning(quotes: Pick<Quote, 'quoter' | 'status' | 'lostReason'>[]): WinRow[] {
  const acc = new Map<string, { sent: number; won: number; lost: number; why: Map<string, number> }>()
  for (const q of quotes) {
    if (!q.quoter) continue
    const k = learnKey(q.quoter)
    const cur = acc.get(k) ?? { sent: 0, won: 0, lost: 0, why: new Map<string, number>() }
    cur.sent++
    if (q.status === 'accepted' || q.status === 'converted') cur.won++
    if (q.status === 'rejected') { cur.lost++; if (q.lostReason) cur.why.set(q.lostReason, (cur.why.get(q.lostReason) ?? 0) + 1) }
    acc.set(k, cur)
  }
  return [...acc].map(([key, v]) => {
    const closed = v.won + v.lost
    const winPct = closed >= 3 ? Math.round((v.won / closed) * 100) : undefined
    const why = [...v.why].sort((a, b) => b[1] - a[1])[0]?.[0]
    const tip = winPct === undefined ? undefined
      : winPct >= 80 ? 'Casi todas te las aceptan: aguanta subirle 5 %.'
      : winPct <= 35 ? (why === 'Precio' ? 'Se te van por precio: ofrece una opción más sencilla antes que bajarle.' : why ? `Se te van sobre todo por: ${why.toLowerCase()}.` : 'Te aceptan pocas: anota por qué no se hicieron para saber si es el precio.')
      : undefined
    return { key, sent: v.sent, won: v.won, lost: v.lost, ...(winPct !== undefined && { winPct }), ...(why && { why }), ...(tip && { tip }) }
  }).sort((a, b) => b.sent - a.sent)
}

const SHEET_M2 = 2.98
export type M2Health = { boardPerM2: number; sharePct: number; tone: 'ok' | 'warn' | 'bad'; /** Precio por m² que deja el tablero en 40 % del precio. */ suggest: number }

/** Cuánto de tu precio por m² se va solo en tablero (con desperdicio). Arriba de 45 % ya aprieta; arriba de 55 % casi no deja. */
export function m2Health(cfg: Pick<QuoterConfig, 'hoja' | 'desp' | 'm2Precio'>): M2Health | undefined {
  if (!(cfg.m2Precio > 0) || !(cfg.hoja > 0)) return undefined
  const boardPerM2 = (cfg.hoja * (1 + cfg.desp / 100)) / SHEET_M2
  const share = boardPerM2 / cfg.m2Precio
  return { boardPerM2: Math.round(boardPerM2), sharePct: Math.round(share * 100), tone: share > 0.55 ? 'bad' : share > 0.45 ? 'warn' : 'ok', suggest: Math.ceil(boardPerM2 / 0.4 / 50) * 50 }
}

const up = (v: number, pct: number, step: number) => (v > 0 ? Math.ceil((v * (1 + pct / 100)) / step) * step : v)

/** Sube (o baja) de un jalón tus precios de lista: el precio por m², su mínimo, y la lista de cada trabajo y del escritorio. */
export function raisedPrices(cfg: QuoterConfig, types: Record<string, JobType>, pct: number): { cfg: QuoterConfig; types: Record<string, JobType> } {
  return {
    cfg: { ...cfg, m2Precio: up(cfg.m2Precio, pct, 10), m2Min: up(cfg.m2Min, pct, 10), deskLista: up(cfg.deskLista, pct, 50) },
    types: Object.fromEntries(Object.entries(types).map(([k, t]) => [k, { ...t, lista: up(t.lista, pct, 50) }])),
  }
}

export async function applyRaise(business: Business, pct: number): Promise<void> {
  const { cfg, types, mats, serv, over } = quoterSettings(business)
  const next = raisedPrices(cfg, types, pct)
  await saveQuoterSettings(business.id, next.cfg, next.types, mats, serv, over)
}

export type CoachRow = { key: string; name: string; price?: Learned; real?: RealRow; win?: WinRow }

/** Todo lo aprendido, mueble por mueble (los que más datos tienen primero). */
export function coach(business: Business, quotes: Pick<Quote, 'quoter' | 'status' | 'createdAt' | 'lostReason'>[], jobs: Pick<JobItem, 'job' | 'quote' | 'spentCents'>[], now = Date.now()): CoachRow[] {
  const price = learnPrices(quotes, now), real = realLearning(business, jobs), win = winLearning(quotes)
  const keys = [...new Set([...win.map((x) => x.key), ...real.map((x) => x.key), ...price.map((x) => x.key)])]
  return keys.map((key) => ({ key, name: learnName(business, key), price: price.find((x) => x.key === key), real: real.find((x) => x.key === key), win: win.find((x) => x.key === key) }))
}
