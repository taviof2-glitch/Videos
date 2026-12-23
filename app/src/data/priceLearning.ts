// La app aprende cómo cotiza el dueño: de las veces que puso «Mi precio» distinto al sugerido (por tipo de mueble)
// y de los despieces que corrigió en sus obras. Nada se aplica solo: se le propone y él elige.
import type { BPiece } from './bases'
import { db } from './db'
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

/** El cuerpo de arriba de un mueble partido: su precio es una parte del entero, no enseña cómo se cobra ese mueble. */
const esParte = (s: Pick<QuoterSnapshot, 'partido'>) => s.partido?.cuerpo === 'arriba'

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }

export type PriceHabit = { key: string; n: number; /** Cuánto cobra contra lo sugerido: −12 = 12 % menos. */ pct: number; /** Lo que más veces agregó de las sugerencias. */ extras: { t: string; n: number; cents: number }[] }

/** Por tipo de mueble: cuánto se aleja su precio del sugerido (mediana de sus cotizaciones con «Mi precio»). */
export function priceHabits(quotes: Pick<Quote, 'quoter'>[]): PriceHabit[] {
  const acc = new Map<string, { ratios: number[]; extras: Map<string, { n: number; cents: number }> }>()
  for (const q of quotes) {
    const s = q.quoter
    if (!s?.mine || esParte(s) || !(s.mine.sugCents > 0) || !(s.mine.cents > 0)) continue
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

/** Lo aprendido de un mueble: el ajuste, con cuántas cotizaciones y qué tan seguro está. */
export type Learned = PriceHabit & { /** 0 a 1: sube con cada cotización, más con las que el cliente aceptó. */ conf: number; won: number; lost: number }

const HALF_LIFE_DAYS = 180
/** Lo que pesa una cotización: la que el cliente aceptó vale el doble; la que rechazó, la mitad; la que sigue abierta solo cuenta si él puso su precio. */
const outcomeWeight = (status: string | undefined, mine: boolean) => (status === 'accepted' || status === 'converted' ? 2 : status === 'rejected' ? 0.5 : mine ? 1 : 0.25)

/**
 * El algoritmo que aprende a cotizar. Cada cotización guardada es una muestra de «precio final ÷ sugerido»:
 * - pesa más la reciente (a los 6 meses vale la mitad) y la que el cliente aceptó; una rechazada jala 5 % hacia abajo;
 * - con pocas muestras de un mueble se apoya en cómo cobra en general (todos sus muebles) y, sin nada, en el sugerido;
 * - cada cotización nueva mueve el ajuste un poco y sube la confianza. Nada se aplica solo: se propone y él elige.
 */
export function learnPrices(quotes: Pick<Quote, 'quoter' | 'status' | 'createdAt'>[], now = Date.now()): Learned[] {
  const acc = new Map<string, { w: number; wr: number; n: number; won: number; lost: number }>()
  let W = 0, WR = 0
  for (const q of quotes) {
    const s = q.quoter
    if (!s || esParte(s)) continue
    const mine = !!s.mine && s.mine.sugCents > 0 && s.mine.cents > 0
    let r = mine ? s.mine!.cents / s.mine!.sugCents : 1
    if (!(r > 0.3 && r < 3)) continue
    if (q.status === 'rejected') r *= 0.95
    const age = Math.max(0, (now - (Date.parse(q.createdAt ?? '') || now)) / 86400000)
    const w = outcomeWeight(q.status, mine) * 0.5 ** (age / HALF_LIFE_DAYS)
    const k = learnKey(s)
    const cur = acc.get(k) ?? { w: 0, wr: 0, n: 0, won: 0, lost: 0 }
    acc.set(k, { w: cur.w + w, wr: cur.wr + w * r, n: cur.n + 1, won: cur.won + (q.status === 'accepted' || q.status === 'converted' ? 1 : 0), lost: cur.lost + (q.status === 'rejected' ? 1 : 0) })
    W += w; WR += w * r
  }
  // Cómo cobra en general, jalado hacia el sugerido mientras hay poco.
  const general = (WR + 3) / (W + 3)
  const habits = priceHabits(quotes)
  return [...acc].map(([key, v]) => {
    const f = (v.wr + 2 * general) / (v.w + 2)
    return { key, n: v.n, pct: Math.round((f - 1) * 100), extras: habits.find((h) => h.key === key)?.extras ?? [], conf: Math.round((v.w / (v.w + 2)) * 100) / 100, won: v.won, lost: v.lost }
  }).sort((a, b) => b.conf - a.conf)
}

/** Lo aprendido para este mueble, si ya hay con qué proponer (algo de confianza y al menos 2 % de diferencia). */
export function learnedFor(learned: Learned[], key: string): Learned | undefined {
  const l = learned.find((x) => x.key === key)
  return l && l.conf >= 0.3 && Math.abs(l.pct) >= 2 ? l : undefined
}
export const confWord = (conf: number) => (conf >= 0.7 ? 'alta' : conf >= 0.45 ? 'media' : 'baja')

export type CutHabit = { key: string; n: number; /** Tablero de su despiece contra el calculado: 8 = 8 % más. */ m2Pct: number; added: string[]; removed: string[] }

const baseName = (n: string) => n.replace(/\s*\(\d+ de \d+\)$/, '').trim()
const m2 = (ps: { l: number; a: number; q: number; mdf?: boolean }[]) => ps.filter((p) => !p.mdf).reduce((a, p) => a + (p.l * p.a * p.q) / 1e6, 0)

/** Por tipo de mueble: en qué cambia el despiece que él guardó en sus obras contra el que calcula la app. */
export function cutHabits(business: Business, jobs: Pick<JobItem, 'job' | 'quote'>[], lessons: CutLesson[] = business.cutLearn ?? []): CutHabit[] {
  const acc = new Map<string, { n: number; ratios: number[]; added: Map<string, number>; removed: Map<string, number> }>()
  for (const j of jobs) {
    const s = j.quote?.quoter
    // Las que guardó la app sola al marcar la primera pieza no son un despiece corregido.
    if (!s || !j.job.pieces?.length || j.job.piecesAuto) continue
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
  for (const l of lessons) {
    const cur = acc.get(l.key) ?? { n: 0, ratios: [] as number[], added: new Map<string, number>(), removed: new Map<string, number>() }
    cur.n++
    if (l.m2Ratio > 0) cur.ratios.push(l.m2Ratio)
    for (const n of l.added) cur.added.set(n, (cur.added.get(n) ?? 0) + 1)
    for (const n of l.removed) cur.removed.set(n, (cur.removed.get(n) ?? 0) + 1)
    acc.set(l.key, cur)
  }
  const top = (m: Map<string, number>) => [...m].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([n]) => n)
  return [...acc].map(([key, v]) => ({ key, n: v.n, m2Pct: v.ratios.length ? Math.round((median(v.ratios) - 1) * 100) : 0, added: top(v.added), removed: top(v.removed) }))
}

/** Un despiece que el dueño enseñó (captura o archivo), ya comparado con el calculado. */
export type CutLesson = { key: string; at: string; /** Su tablero entre el calculado. */ m2Ratio: number; added: string[]; removed: string[]; /** De su archivo de SketchCut: hojas que usó y si deja girar las piezas. */ sheets?: number; rotates?: boolean }

/** El archivo no es texto (un proyecto binario del programa de cortes). */
export const looksBinary = (text: string) => { const s = text.slice(0, 4000); let bad = 0; for (const c of s) if (c === '\uFFFD' || c.charCodeAt(0) < 9) bad++; return s.length > 0 && bad / s.length > 0.02 }

/** Lee piezas de un texto o CSV: en cada renglón, las dos primeras medidas son largo y ancho, y el entero que sigue la cantidad. */
export function parsePiecesText(text: string): BPiece[] {
  const rows: { n: string; l: number; a: number; q: number }[] = []
  let lines = 0
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    lines++
    const nums = [...line.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => ({ v: parseFloat(m[0].replace(',', '.')), i: m.index }))
    const d = nums.findIndex((x, k) => x.v >= 30 && (nums[k + 1]?.v ?? 0) >= 30)
    if (d < 0) continue
    const q = nums.slice(d + 2).find((x) => Number.isInteger(x.v) && x.v >= 1 && x.v <= 500)?.v ?? 1
    const name = line.slice(0, nums[d].i).replace(/^[\s\d.,;:|#)-]+/, '').replace(/[\s,;:|"'\t]+$/, '').replace(/^["']/, '').trim()
    rows.push({ n: name.slice(0, 40), l: nums[d].v, a: nums[d + 1].v, q })
  }
  // Solo se confía si casi todos los renglones eran piezas (si no, es otro formato y lo lee el asistente).
  if (rows.length < 1 || rows.length < lines * 0.6) return []
  // Medidas chicas en todo el archivo: venía en centímetros.
  const k = rows.every((r) => r.l <= 300 && r.a <= 300) ? 10 : 1
  return rows.slice(0, 200).map((r, i) => { const l = Math.round(r.l * k), a = Math.round(r.a * k); return { n: r.n || `Pieza ${i + 1}`, l: Math.max(l, a), a: Math.min(l, a), q: r.q, e: '----' as BPiece['e'] } })
}

/** Lo que trae un proyecto de SketchCut PRO (.sct): piezas, hoja y cómo quedaron acomodadas. */
export type SctRead = { pieces: BPiece[]; sheet?: { l: number; a: number }; sheets: number; /** Copias que el programa giró. */ rotated: number; /** Piezas marcadas con veta (no se giran). */ fixed: number }

/** Lee un .sct: tras `<Parts>`, cada pieza es `largoXanchoXcantidad`, sus cantos, su bandera de giro (`00` = con veta) y una línea por copia acomodada (`1{girada}{hoja}_…`). */
export function readSct(text: string): SctRead | undefined {
  const lines = text.split(/\r?\n/).map((x) => x.trim())
  const at = lines.findIndex((x) => /^<Parts>/i.test(x))
  if (at < 0) return undefined
  const sh = lines.slice(0, at).map((x) => x.match(/^(\d+(?:\.\d+)?)X(\d+(?:\.\d+)?)_(\d+)$/)).find(Boolean)
  const out: SctRead = { pieces: [], sheets: 0, rotated: 0, fixed: 0, ...(sh && { sheet: { l: Number(sh[1]), a: Number(sh[2]) } }) }
  const used = new Set<string>()
  let cur: BPiece | undefined
  for (const line of lines.slice(at + 1)) {
    if (/^<(USnips|NSnips)/i.test(line)) break
    const part = line.match(/^(\d+(?:\.\d+)?)X(\d+(?:\.\d+)?)X(\d+)$/)
    if (part) {
      const l = Math.round(Number(part[1])), a = Math.round(Number(part[2])), q = Number(part[3])
      cur = l > 0 && a > 0 && q > 0 ? { n: `Pieza ${out.pieces.length + 1}`, l: Math.max(l, a), a: Math.min(l, a), q, e: '----' as BPiece['e'] } : undefined
      if (cur) out.pieces.push(cur)
      continue
    }
    if (!cur) continue
    if (line === '00') { out.fixed += cur.q; cur.giro = 'largo' }
    const pos = line.match(/^1([01])(\d+)_/)
    if (pos) { if (pos[1] === '1') out.rotated++; used.add(pos[2]) }
  }
  out.sheets = used.size || (sh ? Number(sh[3]) : 0)
  return out.pieces.length ? out : undefined
}

/** Compara su despiece con el calculado, pieza por pieza y por medida (los nombres de una captura no sirven para comparar). */
export function lessonFrom(key: string, mine: Pick<BPiece, 'n' | 'l' | 'a' | 'q' | 'mdf'>[], calc: Pick<BPiece, 'n' | 'l' | 'a' | 'q' | 'mdf'>[], at = new Date().toISOString()): CutLesson {
  const left = calc.map((p) => ({ ...p }))
  const added: string[] = []
  for (const p of mine) {
    let q = p.q
    for (const c of left) {
      if (q <= 0) break
      if (c.q > 0 && Math.abs(c.l - p.l) <= 2 && Math.abs(c.a - p.a) <= 2) { const t = Math.min(q, c.q); q -= t; c.q -= t }
    }
    if (q > 0) added.push(`${q} × ${Math.round(p.l)}×${Math.round(p.a)}`)
  }
  const removed = left.filter((c) => c.q > 0).map((c) => `${c.q} × ${baseName(c.n)} ${Math.round(c.l)}×${Math.round(c.a)}`)
  const a = m2(calc.filter((p) => !p.mdf)), b = m2(mine)
  // Una captura no distingue el fondo de MDF: si su lista trae todo, se compara contra todo.
  const all = calc.reduce((s, p) => s + (p.l * p.a * p.q) / 1e6, 0)
  const ref = Math.abs(b - all) < Math.abs(b - a) ? all : a
  return { key, at, m2Ratio: ref > 0 ? Math.round((b / ref) * 1000) / 1000 : 0, added: added.slice(0, 8), removed: removed.slice(0, 8) }
}

/** Guarda la lección en el negocio (las 60 más nuevas). */
export async function saveCutLesson(businessId: string, lesson: CutLesson): Promise<void> {
  const old = (await db.business.get(businessId))?.cutLearn ?? []
  await db.business.update(businessId, { cutLearn: [...old, lesson].slice(-60), updatedAt: new Date().toISOString() })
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

/** Si ninguna pieza se gira, el tablero va con veta; si son algunas, cada una lleva la suya. `mueble`: la veta de lo que se cotiza, cuando el archivo no la dice. */
export function conSuVeta(pieces: BPiece[], mueble?: boolean): { pieces: BPiece[]; veta: boolean } {
  const veta = !!mueble || pieces.every((p) => p.giro === 'largo')
  return { pieces: veta ? pieces.map(({ giro: _g, ...p }) => p) : pieces, veta }
}
