// Material necesario: cuánto piden las obras por cortar (y, si se quiere, las cotizaciones aceptadas), cuánto hay en
// «Material del taller», qué falta comprar y qué obras ya pueden cortarse. Toma el despiece del Cotizador y también
// los muebles de Bases. El material se reparte a las obras en orden de fecha de entrega (la más cercana primero).
import { calcBase, type BaseState } from './bases'
import { listContacts } from './contacts'
import { addDays } from './dates'
import { listJobs, type JobItem } from './jobs'
import { shoppingList, type ShoppingItem } from './jobProfit'
import { bestPrice, listMaterials } from './materials'
import { findMaterial, withColor, withColorName } from './materialUse'
import { sameUnit } from './quantity'
import { listQuotes } from './quotes'
import { tarimaItems } from './tarima'
import { anuncioItems } from './anuncio'
import { jobOf, quoterSettings, RECEPTION_KEY, receptionState, TAPIZ_KEY, TARIMA_KEY, ANUNCIO_KEY, type QuoterConfig, type QuoterForm } from './quoter'
import { tapiz, type TapizSpec } from './tapiz'
import type { Business, Contact, Quote, WorkMaterial } from './types'

export const WHOLE = ['hojas', 'piezas', 'pares', 'cajas']
const r1 = (x: number) => Math.round(x * 10) / 10
export const PRE_CUT = ['anticipo', 'material', 'corte']

/** Lo que lleva un mueble de Bases, como lista de compras. */
export function baseItems(s: BaseState, cfg: QuoterConfig): ShoppingItem[] {
  const r = calcBase(s, cfg)
  const t = s.opts.tablero ?? 'melamina'
  const sheet = t === 'mdf' ? `Hoja de MDF de ${s.opts.esp} mm` : t === 'madera' ? `Tablero de madera de ${s.opts.esp} mm` : `Hoja de melamina de ${s.opts.esp} mm`
  const pares = Object.values(r.built.hw.corr).reduce((a, n) => a + n, 0)
  const out: ShoppingItem[] = []
  const add = (name: string, qty: number, unit: string) => { if (qty > 0) out.push({ name, qty: r1(qty), unit }) }
  add(sheet, r.board.sheets.length + r.board.tooBig.length, 'hojas')
  add('Hoja de fondo de 3 mm', r.mdf.sheets.length, 'hojas')
  add('Cubrecanto', Math.ceil(r.edge.d + r.edge.g), 'metros')
  add('Bisagras', r.built.hw.bis, 'piezas')
  add('Correderas', pares, 'pares')
  add(s.opts.pushOpen ? 'Push-open' : 'Jaladeras', r.built.hw.jal, 'piezas')
  add('Tubo para colgar', r.tramos * 3, 'metros')
  add('Soportes de tubo', r.built.hw.sop, 'piezas')
  add('Riel para puertas corredizas', r.built.hw.riel, 'metros')
  add('Pistones', r.built.hw.piston, 'piezas')
  for (const x of r.built.extras ?? []) add(x.name, x.qty, x.unit === 'm²' ? 'metros' : x.unit)
  add('Patas niveladoras', s.opts.apoyo && s.opts.apoyo !== 'normal' ? 0 : r.built.hw.pata, 'piezas')
  return out
}

/** Lo que lleva un mueble tapizado (por `n` piezas iguales): madera, tela, espuma, triplay, botones. */
export function tapizItems(spec: TapizSpec, cfg: QuoterConfig, n = 1): ShoppingItem[] {
  const r = tapiz(spec, cfg)
  if ('error' in r || !(n > 0)) return []
  const out: ShoppingItem[] = []
  const add = (name: string, qty: number, unit: string) => { if (qty > 0) out.push({ name, qty: r1(qty), unit }) }
  add('Madera sólida (pies tablares)', r.pt * n, 'pies')
  add('Tela de tapicería (1.40 m de ancho)', r.telaM * n, 'metros')
  for (const e of r.espumas) add(`Hule espuma de ${e.cm} cm`, Math.ceil(e.m2 * n * 1.1 * 10) / 10, 'm²')
  add('Triplay de 12 mm', Math.ceil((r.triplayM2 * n * 1.15) / 2.977), 'hojas')
  add('Botones forrados', r.botones * n, 'piezas')
  return out
}

export type NeedItem = ShoppingItem & { /** Calculado por metro (sin medidas), aproximado. */ est?: boolean; /** Material del taller elegido a mano. */ materialId?: string; /** Color de la cotización, para los tableros que no dicen el suyo. */ color?: string }

/**
 * Todo lo que lleva una cotización: su despiece del Cotizador, los muebles de Bases (sueltos o en partidas) y, si se
 * cotizó por metro sin medidas, un estimado con lo que lleva ese trabajo por unidad (hojas, fondo, herrajes).
 */
export function quoteItems(q: Quote, business: Business): NeedItem[] {
  const s = q.quoter
  if (!s) return []
  const { cfg, types } = quoterSettings(business)
  const items: NeedItem[] = [...shoppingList(q, cfg)]
  if (s.base) items.push(...baseItems(s.base, cfg))
  if (s.type === RECEPTION_KEY && s.recep) items.push(...baseItems(receptionState(s.recep, cfg, s.q, s.suave), cfg))
  for (const p of s.parts ?? []) if (p.base) items.push(...baseItems(p.base, cfg))
  if (s.type === TAPIZ_KEY && s.tapiz) items.push(...tapizItems(s.tapiz, cfg, s.q || 1))
  for (const l of s.lines ?? []) if (l.form.type === TAPIZ_KEY && l.form.tapiz) items.push(...tapizItems(l.form.tapiz, cfg, l.q || 1))
  if (s.type === TARIMA_KEY && s.tarima) items.push(...tarimaItems(s.tarima, cfg, s.q || 1))
  for (const l of s.lines ?? []) if (l.form.type === TARIMA_KEY && l.form.tarima) items.push(...tarimaItems(l.form.tarima, cfg, l.q || 1))
  if (s.type === ANUNCIO_KEY && s.anuncio) items.push(...anuncioItems(s.anuncio, s.q || 1))
  for (const l of s.lines ?? []) if (l.form.type === ANUNCIO_KEY && l.form.anuncio) items.push(...anuncioItems(l.form.anuncio, l.q || 1))
  if (!items.length) {
    const t = jobOf(types, s as unknown as QuoterForm, cfg)
    const n = Math.max(0, s.q || 0)
    const add = (name: string, per: number, unit: string, whole = true) => { const v = per * n; if (v > 0) items.push({ name, qty: whole ? Math.ceil(v - 1e-9) : r1(v), unit, est: true }) }
    if (t) {
      add(s.mat ? `${s.mat} (${cfg.esp} mm)` : `Hoja de melamina de ${cfg.esp} mm`, t.h * (1 + cfg.desp / 100), 'hojas')
      if (!s.sinFondo) add('Hoja de fondo de 3 mm', t.f, 'hojas')
      add('Bisagras', t.b, 'piezas')
      add('Correderas', t.c, 'pares')
      add('Jaladeras', t.j, 'piezas')
    }
  }
  return withColor(items, q.color)
}

/** Lo que lleva una obra: lo de su cotización más lo que se le agregó a mano. */
export function jobItems(j: JobItem, business: Business): NeedItem[] {
  if (j.job.materialList) return withColor(j.job.materialList.filter((m) => m.qty > 0 && m.name.trim()), j.quote?.color)
  return autoItems(j, business)
}

/** El cálculo automático (cotización + lo agregado a mano), sin la lista editada. */
export function autoItems(j: JobItem, business: Business): NeedItem[] {
  return [...(j.quote ? quoteItems(j.quote, business) : []), ...withColor((j.job.extraMaterial ?? []).filter((m) => m.qty > 0 && m.name.trim()), j.quote?.color)]
}

/**
 * Un renglón contra el taller: su material (el elegido a mano o el que corresponde por nombre y color), `clash` (la unidad
 * del taller) si se cuentan distinto y no se puede comparar, o `choose` si hay ese tablero en varios colores (cuáles).
 */
export function resolveItem(it: NeedItem, materials: WorkMaterial[]): { material?: WorkMaterial; clash?: string; choose?: WorkMaterial[] } {
  const chosen = materials.find((x) => x.id === it.materialId)
  const f = chosen ? { id: chosen.id, among: [] as string[] } : findMaterial(it.name, materials, it.color)
  if (f.among.length) return { choose: materials.filter((x) => f.among.includes(x.id)) }
  const m = materials.find((x) => x.id === f.id)
  if (!m) return {}
  return sameUnit(it.unit, m.unit) ? { material: m } : { clash: m.unit }
}

/** Aviso corto cuando la obra y el taller cuentan el material en unidades distintas. */
export const clashNote = (unit: string, shopUnit: string) => `La obra lo pide en ${unit} y el taller lo cuenta en ${shopUnit}. Revisa.`

export type NeedJob = { id: string; label: string; due?: string; kind: 'obra' | 'aceptada'; items: (NeedItem & { key: string; missing: number; clash?: string; /** Falta elegir el color. */ choose?: boolean })[]; ready: boolean }
export type NeedLine = {
  key: string; name: string; unit: string; need: number; have: number; short: number; materialId: string; supplier: string; priceCents: number; jobs: string[]
  /** El taller lo cuenta en esta otra unidad: no se compara ni entra al pedido. */
  clash?: string
  /** Hay de varios colores y falta elegir cuál (en esta obra o cotización): no se compara ni entra al pedido. */
  choose?: { id: string; kind: NeedJob['kind'] }
}
export type Needs = { lines: NeedLine[]; jobs: NeedJob[]; buyCents: number; unknown: NeedLine[] }

export async function materialNeeds(business: Business, includeAccepted = false): Promise<Needs> {
  const [jobs, customers, quotes] = await Promise.all([listJobs(business.id), listContacts(business.id, 'customer'), includeAccepted ? listQuotes(business.id) : []])
  return needsOf(business, jobs, customers, quotes)
}

/** Lo mismo con las obras y los clientes ya leídos. `quotes`: las cotizaciones cuyas aceptadas también cuentan. */
export function needsOf(business: Business, jobs: JobItem[], customers: Contact[], quotes: Quote[] = []): Needs {
  const materials = listMaterials(business)
  const names = new Map(customers.map((c) => [c.id, c.name]))
  const sources: { id: string; label: string; due?: string; kind: NeedJob['kind']; items: NeedItem[] }[] = []
  // Todas las obras por cortar, aunque no tengan material calculado (así se ve cuáles faltan por llenar).
  for (const j of jobs) {
    if (!PRE_CUT.includes(j.job.stage) || j.job.materialUse) continue
    sources.push({ id: j.id, label: [names.get(j.contactId ?? ''), j.title].filter(Boolean).join(' · '), due: j.job.deliveryDate, kind: 'obra', items: jobItems(j, business) })
  }
  for (const q of quotes) {
    if (q.job || q.status !== 'accepted') continue
    const items = quoteItems(q, business)
    if (items.length) sources.push({ id: q.id, label: `${[names.get(q.contactId), q.title].filter(Boolean).join(' · ')} (aceptada)`, kind: 'aceptada', items })
  }
  sources.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'obra' ? -1 : 1) || (a.due ?? '9999').localeCompare(b.due ?? '9999'))

  const lines = new Map<string, NeedLine>()
  const left = new Map(materials.map((m) => [m.id, m.stock]))
  const out: NeedJob[] = []
  for (const s of sources) {
    const items = s.items.map((it) => {
      const { material: m, clash, choose } = resolveItem(it, materials)
      const name = m?.name ?? withColorName(it)
      const materialId = m?.id ?? ''
      // Con otra unidad va en su propio renglón, con su nombre y su unidad, sin tocar las existencias.
      const key = materialId || (clash || choose ? `${name}·${it.unit}${choose ? '·color' : ''}` : name)
      const cur = lines.get(key) ?? { key, name, unit: m?.unit ?? it.unit, need: 0, have: m?.stock ?? 0, short: 0, materialId, supplier: '', priceCents: 0, jobs: [], ...(clash && { clash }), ...(choose && { choose: { id: s.id, kind: s.kind } }) }
      cur.need = r1(cur.need + it.qty)
      if (!cur.jobs.includes(s.label)) cur.jobs.push(s.label)
      lines.set(key, cur)
      // Se le asigna a esta obra lo que quede en el taller (las de entrega más cercana toman primero).
      const avail = materialId ? left.get(materialId) ?? 0 : 0
      const take = Math.min(avail, it.qty)
      if (materialId) left.set(materialId, r1(avail - take))
      // Falta elegir el color: solo se dice que falta si ni juntando todos los colores alcanza.
      const missing = clash ? 0 : choose ? r1(Math.max(0, it.qty - choose.reduce((a, x) => a + x.stock, 0))) : r1(it.qty - take)
      return { ...it, name, key, missing, ...(clash && { clash }), ...(choose && { choose: true }) }
    })
    out.push({ id: s.id, label: s.label, due: s.due, kind: s.kind, items, ready: items.length > 0 && items.every((i) => i.missing <= 0 && !i.clash && !i.choose) })
  }
  const all = [...lines.values()].map((l) => {
    const m = materials.find((x) => x.id === l.materialId)
    const raw = l.clash || l.choose ? 0 : Math.max(0, r1(l.need - l.have))
    const best = m ? bestPrice(m) : undefined
    return { ...l, short: WHOLE.includes(l.unit) ? Math.ceil(raw) : raw, supplier: best?.supplier ?? '', priceCents: best?.priceCents ?? 0 }
  })
  all.sort((a, b) => (b.short > 0 ? 1 : 0) - (a.short > 0 ? 1 : 0) || a.name.localeCompare(b.name, 'es'))
  return { lines: all, jobs: out, buyCents: all.reduce((s, l) => s + Math.round(l.short * l.priceCents), 0), unknown: all.filter((l) => !l.materialId && !l.clash && !l.choose) }
}

/** Una obra por entregar pronto a la que todavía le falta comprar material. */
export type MaterialDue = { id: string; title: string; due: string; missing: number }

/** Días antes de la entrega en que ya urge tener el material. */
export const MATERIAL_DUE_DAYS = 7

/**
 * Obras que se entregan en 7 días o menos (o ya se atrasaron) y siguen sin material, la más próxima primero. Solo las
 * que están «Por empezar»: en «Material comprado» el dueño ya dijo que lo tiene, aunque no esté dado de alta en el taller.
 */
export function materialDue(business: Business, jobs: JobItem[], today: string): MaterialDue[] {
  const limit = addDays(today, MATERIAL_DUE_DAYS)
  const soon = new Map(jobs.filter((j) => j.job.stage === 'anticipo' && !!j.job.deliveryDate && j.job.deliveryDate <= limit).map((j) => [j.id, j]))
  if (!soon.size) return []
  // El reparto se hace con todas las obras por cortar, para no contar dos veces la misma hoja del taller.
  return needsOf(business, jobs, []).jobs.flatMap((n) => {
    const j = soon.get(n.id)
    const missing = n.items.filter((i) => i.missing > 0).length
    return j && missing > 0 ? [{ id: j.id, title: j.title, due: j.job.deliveryDate!, missing }] : []
  })
}
