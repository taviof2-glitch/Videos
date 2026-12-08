// La app aprende cómo cotiza el dueño: de las veces que puso «Mi precio» distinto al sugerido (por tipo de mueble)
// y de los despieces que corrigió en sus obras. Nada se aplica solo: se le propone y él elige.
import type { JobItem } from './jobs'
import { quoterSettings } from './quoter'
import { templateOf } from './bases'
import type { Business, Quote, QuoterSnapshot } from './types'
import { shopData } from './workshop'

/** De qué mueble es la cotización, para juntar las del mismo tipo. */
export const learnKey = (s: Pick<QuoterSnapshot, 'type' | 'base'>) => (s.type === 'otro' && s.base ? `base:${s.base.key}` : s.type)

export function learnName(business: Business, key: string): string {
  if (key.startsWith('base:')) return templateOf(key.slice(5)).name
  return quoterSettings(business).types[key]?.n ?? key
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }

export type PriceHabit = { key: string; n: number; /** Cuánto cobra contra lo sugerido: −12 = 12 % menos. */ pct: number; /** Lo que más veces agregó de las sugerencias. */ extras: { t: string; n: number; cents: number }[] }

/** Por tipo de mueble: cuánto se aleja su precio del sugerido (mediana de sus cotizaciones con «Mi precio»). */
export function priceHabits(quotes: Pick<Quote, 'quoter'>[]): PriceHabit[] {
  const acc = new Map<string, { ratios: number[]; extras: Map<string, { n: number; cents: number }> }>()
  for (const q of quotes) {
    const s = q.quoter
    if (!s?.mine || !(s.mine.sugCents > 0) || !(s.mine.cents > 0)) continue
    const k = learnKey(s)
    const cur = acc.get(k) ?? { ratios: [] as number[], extras: new Map<string, { n: number; cents: number }>() }
    cur.ratios.push(s.mine.cents / s.mine.sugCents)
    for (const e of s.mine.extras ?? []) { const x = cur.extras.get(e.t) ?? { n: 0, cents: 0 }; cur.extras.set(e.t, { n: x.n + 1, cents: e.cents }) }
    acc.set(k, cur)
  }
  return [...acc].map(([key, v]) => ({ key, n: v.ratios.length, pct: Math.round((median(v.ratios) - 1) * 100), extras: [...v.extras].map(([t, x]) => ({ t, ...x })).sort((a, b) => b.n - a.n).slice(0, 6) })).sort((a, b) => b.n - a.n)
}

/** Su ajuste de siempre para este mueble, si ya hay con qué (2 o más cotizaciones y al menos 2 % de diferencia). */
export function myAdjust(habits: PriceHabit[], key: string): PriceHabit | undefined {
  const h = habits.find((x) => x.key === key)
  return h && h.n >= 2 && Math.abs(h.pct) >= 2 ? h : undefined
}

export type CutHabit = { key: string; n: number; /** Tablero de su despiece contra el calculado: 8 = 8 % más. */ m2Pct: number; added: string[]; removed: string[] }

const baseName = (n: string) => n.replace(/\s*\(\d+ de \d+\)$/, '').trim()
const m2 = (ps: { l: number; a: number; q: number; mdf?: boolean }[]) => ps.filter((p) => !p.mdf).reduce((a, p) => a + (p.l * p.a * p.q) / 1e6, 0)

/** Por tipo de mueble: en qué cambia el despiece que él guardó en sus obras contra el que calcula la app. */
export function cutHabits(business: Business, jobs: Pick<JobItem, 'job' | 'quote'>[]): CutHabit[] {
  const acc = new Map<string, { n: number; ratios: number[]; added: Map<string, number>; removed: Map<string, number> }>()
  for (const j of jobs) {
    const s = j.quote?.quoter
    if (!s || !j.job.pieces?.length) continue
    let calc
    try { calc = shopData(j.quote, business, { stage: j.job.stage, startedAt: j.job.startedAt }).pieces } catch { continue }
    if (!calc.length) continue
    const k = learnKey(s)
    const cur = acc.get(k) ?? { n: 0, ratios: [] as number[], added: new Map<string, number>(), removed: new Map<string, number>() }
    cur.n++
    const a = m2(calc), b = m2(j.job.pieces)
    if (a > 0 && b > 0) cur.ratios.push(b / a)
    const cn = new Set(calc.map((p) => baseName(p.n))), mn = new Set(j.job.pieces.map((p) => baseName(p.n)))
    for (const n of mn) if (!cn.has(n)) cur.added.set(n, (cur.added.get(n) ?? 0) + 1)
    for (const n of cn) if (!mn.has(n)) cur.removed.set(n, (cur.removed.get(n) ?? 0) + 1)
    acc.set(k, cur)
  }
  const top = (m: Map<string, number>) => [...m].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([n]) => n)
  return [...acc].map(([key, v]) => ({ key, n: v.n, m2Pct: v.ratios.length ? Math.round((median(v.ratios) - 1) * 100) : 0, added: top(v.added), removed: top(v.removed) }))
}

export type Suggestion = { t: string; cents: number }

/** Lo que casi siempre se olvida, por si no hay asistente a la mano. Los pesos son un punto de partida: se pueden cambiar. */
export function basicChecks(priceCents: number): Suggestion[] {
  const pct = (p: number) => Math.max(5000, Math.round((priceCents * p) / 100 / 1000) * 1000)
  return [
    { t: 'Consumibles: tornillos, pegamento, tapas, lijas, brocas', cents: pct(2) },
    { t: 'Imprevistos: una pieza mal cortada o un canto que se repite', cents: pct(3) },
    { t: 'Segunda vuelta para ajustar o terminar de instalar', cents: 30000 },
    { t: 'Maniobras: subir escaleras, desarmar para que pase', cents: 20000 },
    { t: 'Quitar el mueble viejo y dejar limpio', cents: 20000 },
  ]
}

/** Lee la respuesta del asistente: un renglón por sugerencia, «texto | pesos». */
export function parseSuggestions(text: string): Suggestion[] {
  const out: Suggestion[] = []
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*(?:[-*•]|\d+[.)])\s*(.+?)\s*\|\s*\$?\s*([\d.,]+)/)
    if (!m) continue
    const pesos = parseFloat(m[2].replace(/,/g, ''))
    const t = m[1].replace(/\*\*/g, '').trim()
    if (t && Number.isFinite(pesos) && pesos >= 0 && pesos < 1e6) out.push({ t: t.slice(0, 140), cents: Math.round(pesos * 100) })
  }
  return out.slice(0, 8)
}

/** Lo que se le cuenta al asistente de esta cotización y de cómo cotiza el dueño. */
export function forgetPrompt(o: { name: string; detail: string; pieces: { n: string; l: number; a: number; q: number }[]; hw: string; materialPesos: number; hours: number; pricePesos: number; km: number; habit?: PriceHabit; cut?: CutHabit }): string {
  return [
    `Estoy cotizando: ${o.name}${o.detail ? ` (${o.detail})` : ''}.`,
    `La app calcula: material $${Math.round(o.materialPesos)}, ${Math.round(o.hours * 10) / 10} h de trabajo, precio $${Math.round(o.pricePesos)}; distancia a la obra ${o.km} km.`,
    o.pieces.length ? `Despiece (mm): ${o.pieces.slice(0, 40).map((p) => `${p.q}× ${p.n} ${Math.round(p.l)}×${Math.round(p.a)}`).join('; ')}.` : 'No tiene despiece de tablero.',
    o.hw ? `Herrajes contados: ${o.hw}.` : '',
    o.habit ? `Mi costumbre en este mueble (${o.habit.n} cotizaciones): cobro ${o.habit.pct >= 0 ? `${o.habit.pct} % más` : `${-o.habit.pct} % menos`} que lo sugerido.${o.habit.extras.length ? ` Suelo agregar: ${o.habit.extras.map((e) => e.t).join('; ')}.` : ''}` : '',
    o.cut ? `En mis obras de este mueble mi despiece real lleva ${o.cut.m2Pct >= 0 ? `${o.cut.m2Pct} % más` : `${-o.cut.m2Pct} % menos`} tablero que el calculado.${o.cut.added.length ? ` Piezas que yo agrego: ${o.cut.added.join(', ')}.` : ''}${o.cut.removed.length ? ` Piezas que yo quito: ${o.cut.removed.join(', ')}.` : ''}` : '',
    'Dime qué puede estar faltando en esta cotización que un carpintero suele olvidar (piezas, herrajes, consumibles, tiempo, traslados, instalación, imprevistos). Solo lo que NO esté ya contado arriba y que aplique a este mueble.',
    'Contesta ÚNICAMENTE con una lista de 3 a 6 renglones, cada uno con este formato exacto: «- qué es y por qué | pesos» (pesos = cuánto sumarle al precio, número sin signo ni comas). Sin introducción ni cierre.',
  ].filter(Boolean).join('\n')
}
