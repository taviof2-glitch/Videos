// Material necesario: cuánto piden las obras por cortar (y, si se quiere, las cotizaciones aceptadas), cuánto hay en
// «Material del taller», qué falta comprar y qué obras ya pueden cortarse. Toma el despiece del Cotizador y también
// los muebles de Bases. El material se reparte a las obras en orden de fecha de entrega (la más cercana primero).
import { calcBase, comprados, cubiertaDe, cubiertaNombre, type BaseState } from './bases'
import { listContacts } from './contacts'
import { addDays } from './dates'
import { listJobs, type JobItem } from './jobs'
import { hardwareItems, type ShoppingItem } from './jobProfit'
import { cutList } from './cutlist'
import { apoyoNombre, herrajesFijos, newSheets, quoteBases, sumaAccesorios } from './workshop'
import { bestPrice, listMaterials } from './materials'
import { findMaterial, withColor, withColorName } from './materialUse'
import { sameUnit } from './quantity'
import { listQuotes } from './quotes'
import { tarimaItems } from './tarima'
import { anuncioItems } from './anuncio'
import { cutSpecOf, jobOf, quoterSettings, RECEPTION_KEY, TAPIZ_KEY, TARIMA_KEY, ANUNCIO_KEY, type QuoterConfig, type QuoterForm } from './quoter'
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
  for (const x of comprados(r.built)) add(x.name, x.qty, x.unit === 'm²' ? 'metros' : x.unit)
  // Las patas de madera (con su alto) y las ruedas van en lugar de las niveladoras.
  if (r.apoyo.n) add(apoyoNombre(r.apoyo), r.apoyo.n, 'piezas')
  else add('Patas niveladoras', r.built.hw.pata, 'piezas')
  // La cubierta comprada de un mueble editado en 3D: se cobra por metro y hay que pedirla.
  const cub = cubiertaDe(s)
  if (cub) out.push({ name: cubiertaNombre(cub.tipo), qty: cub.m, unit: 'metros' })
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
 * Todo lo que lleva una cotización, sumando todos sus productos: las hojas que corta la obra, los herrajes de cada mueble y,
 * de lo cotizado por metro sin medidas, un estimado con lo que lleva ese trabajo por unidad.
 */
export function quoteItems(q: Quote, business: Business): NeedItem[] {
  const s = q.quoter
  if (!s) return []
  const { cfg, types } = quoterSettings(business)
  const sinHojas = (l: ShoppingItem[]) => l.filter((i) => i.unit !== 'hojas')
  // Las hojas de todos los productos juntos, como los corta la obra; los herrajes, de cada mueble.
  const items: NeedItem[] = [...newSheets(q, business)]
  if (s.cut) items.push(...hardwareItems([s.cut.spec, ...(s.cut.more ?? [])], s.cut.pieces, cfg))
  const bases = quoteBases(q, cfg).flatMap((b) => sinHojas(baseItems(b, cfg))), fijo = herrajesFijos(q.job)
  // Una obra con sus piezas fijas se para en las patas que van con ellas, aunque la cotización ya diga otras.
  const esApoyo = (i: ShoppingItem) => /^(Patas de madera|Patas niveladoras|Ruedas|Cubierta de)\b/.test(i.name)
  const suyas: ShoppingItem[] = fijo ? [...(fijo.apoyo?.otros ?? []).map((a) => ({ name: apoyoNombre(a), qty: a.n, unit: 'piezas' })), ...[fijo.apoyo?.niveladoras ?? fijo.hw.pata].filter((n) => n > 0).map((qty) => ({ name: 'Patas niveladoras', qty, unit: 'piezas' })), ...(fijo.cubiertas ?? []).map((c) => ({ name: cubiertaNombre(c.tipo), qty: c.m, unit: 'metros' }))] : []
  const cuenta = (l: ShoppingItem[]) => { const m = new Map<string, number>(); for (const i of l) m.set(i.name, (m.get(i.name) ?? 0) + i.qty); return [...m].sort().join() }
  items.push(...(fijo && bases.length && cuenta(bases.filter(esApoyo)) !== cuenta(suyas) ? [...bases.filter((i) => !esApoyo(i)), ...suyas] : bases))
  // Los accesorios y las jaladeras también son los que quedaron fijos en la obra.
  if (fijo?.accesorios) {
    const hoy = new Map<string, number>(), unidad = (u: string) => (u === 'm²' ? 'metros' : u)
    for (const c of sumaAccesorios(quoteBases(q, cfg).map((b) => calcBase(b, cfg).built))) hoy.set(c.name, c.qty)
    if (cuenta([...hoy].map(([name, qty]) => ({ name, qty, unit: '' }))) !== cuenta(fijo.accesorios)) {
      for (const i of items) { const n = i.est ? 0 : Math.min(i.qty, hoy.get(i.name) ?? 0); if (n) { i.qty = r1(i.qty - n); hoy.set(i.name, hoy.get(i.name)! - n) } }
      items.push(...fijo.accesorios.map((c) => ({ ...c, qty: r1(c.qty), unit: unidad(c.unit) })))
      if (fijo.jalas) { const deEllos = items.filter((i) => i.name === 'Jaladeras' && bases.includes(i)); deEllos.forEach((i, k) => { i.qty = k ? 0 : fijo.hw.jal }); if (!deEllos.length && fijo.hw.jal) items.push({ name: 'Jaladeras', qty: fijo.hw.jal, unit: 'piezas' }) }
      items.splice(0, items.length, ...items.filter((i) => i.qty > 0))
    }
  }
  const add = (name: string, per: number, n: number, unit: string, whole = true) => { const v = per * n; if (v > 0) items.push({ name, qty: whole ? Math.ceil(v - 1e-9) : r1(v), unit, est: true }) }
  const propio = (f: QuoterForm, principal: boolean) => {
    const n = f.q || 1
    if (f.type === TAPIZ_KEY && f.tapiz) return void items.push(...tapizItems(f.tapiz, cfg, n))
    if (f.type === TARIMA_KEY && f.tarima) return void items.push(...tarimaItems(f.tarima, cfg, n))
    if (f.type === ANUNCIO_KEY && f.anuncio) return void items.push(...anuncioItems(f.anuncio, n))
    if (f.base || f.parts?.length || f.type === RECEPTION_KEY) return
    const spec = principal ? s.cut?.spec : cutSpecOf(types, f, cfg.esp)
    if (spec) { if (!principal) items.push(...hardwareItems([spec], cutList(spec), cfg)); return }
    // Por metro, sin medidas: un estimado con lo que lleva ese trabajo por unidad.
    const t = jobOf(types, f, cfg), q0 = Math.max(0, f.q || 0)
    if (!t) return
    add(f.mat ? `${f.mat} (${cfg.esp} mm)` : `Hoja de melamina de ${cfg.esp} mm`, t.h * (1 + cfg.desp / 100), q0, 'hojas')
    if (!f.sinFondo) add('Hoja de fondo de 3 mm', t.f, q0, 'hojas')
    add('Bisagras', t.b, q0, 'piezas')
    add('Correderas', t.c, q0, 'pares')
    add('Jaladeras', t.j, q0, 'piezas')
  }
  if (!s.soloLineas) propio(s as unknown as QuoterForm, true)
  for (const l of s.lines ?? []) propio(l.form, false)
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
