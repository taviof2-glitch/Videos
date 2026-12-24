// Material de una obra: con el despiece de la obra se sabe cuántas hojas, cubrecanto y herrajes lleva.
// Al cortarla se descuenta del «Material del taller» y los sobrantes grandes de cada hoja quedan como retazos.
import { db } from './db'
import { updateJob } from './jobs'
import { bestPrice, listMaterials } from './materials'
import { quoteOfSale } from './transactions'
import { quoteItems, type NeedItem } from './materialNeeds'
import { pedido, sameUnit } from './quantity'
import { cutPlan } from './workshop'
import { conSalidas, listOffcuts, type OffcutDraft } from './offcuts'
import { anotaSobras, claveHoja, clavesDe, colorDeHoja, recuerda, restosDe, sueltaSobras, vecinas } from './sobrantes'
import type { Business, MaterialUse, Offcut, Quote, QuoteJob, WorkMaterial } from './types'

export type { OffcutDraft }


export type UseLine = { name: string; qty: number; unit: string; materialId: string; /** Hay ese tablero en varios colores: falta elegir cuál. */ choose?: boolean }
type Skipped = NonNullable<MaterialUse['skipped']>[number]
export type UsePlan = { lines: UseLine[]; offcuts: OffcutDraft[] }

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** Palabras clave de cada artículo de la lista de compras para encontrarlo en el material del taller. */
function keys(name: string): string[][] {
  const n = norm(name)
  const mm = n.match(/(\d+)\s*mm/)?.[1]
  if (n.includes('fondo')) return [['fondo'], ['3 mm', '3mm', 'triplay']]
  if (n.includes('mdf')) return [['mdf'], ...(mm ? [[`${mm} mm`, `${mm}mm`, ` ${mm}`]] : [])]
  // Las patas de madera no son tablero ni niveladoras, y una de 20 cm no sirve por una de 35.
  if (/\bpatas?\b/.test(n) && n.includes('madera')) { const cm = n.match(/(\d+(?:\.\d+)?)\s*cm/)?.[1]; return [['pata'], ['madera'], ...(cm ? [[` ${cm} cm`, ` ${cm}cm`]] : [])] }
  if (n.includes('madera')) return [['madera', 'pino', 'tablero de'], ...(mm ? [[`${mm} mm`, `${mm}mm`, ` ${mm}`]] : [])]
  if (n.includes('led') && n.includes('fuente')) return [['fuente', 'transformador', 'driver']]
  if (n.includes('led')) return [['led']]
  if (n.includes('lambrin')) return [['lambrin', 'tablilla']]
  if (n.includes('push')) return [['push']]
  if (n.includes('piston')) return [['piston']]
  if (n.includes('pata')) return [['pata', 'nivelador']]
  if (/^ruedas?\b/.test(n)) return [['rueda']]
  if (n.includes('melamina')) return [['melamina', 'mdf', 'aglomerado', 'hoja'], ...(mm ? [[`${mm} mm`, `${mm}mm`, ` ${mm}`]] : [])]
  if (n.includes('cubrecanto') || n.includes('canto')) return [['canto', 'cubrecanto', 'tapacanto']]
  if (n.includes('bisagra')) return [['bisagra']]
  if (n.includes('corredera')) return [['corredera', 'riel telescop']]
  if (n.includes('jaladera')) return [['jaladera', 'manija', 'tirador']]
  if (n.includes('riel')) return [['riel']]
  if (n.includes('soporte')) return [['soporte']]
  if (n.includes('tubo')) return [['tubo']]
  return [[n.split(' ')[0]]]
}

const BOARDS = ['fondo', 'mdf', 'madera', 'melamina']
const FILLER = new Set(['para', 'con', 'del', 'los', 'las', 'una', 'por', 'hoja', 'tablero', 'tabla', 'color', 'acabado', 'tono', 'pie', 'pies', 'cara', 'caras', 'veta'])
/** Quita género y plural para comparar: «blanca», «blanco» y «blancos» son lo mismo. */
const stem = (t: string) => (t.length > 3 ? t.replace(/s$/, '').replace(/[ao]$/, '') : t)

/** Las palabras del nombre que no son el tipo de material ni su medida: lo que lo distingue (color, acabado, modelo). */
function extras(name: string, groups: string[][]): string[] {
  const known = new Set(groups.flat().flatMap((k) => k.trim().split(' ')).map(stem))
  return norm(name).split(/[^a-z]+/).filter((t) => t.length > 2 && !FILLER.has(t)).map(stem).filter((t) => !known.has(t))
}

/** Palabras de acabado: no bastan para decir que dos tableros son del mismo color («nogal mate» no es «blanco mate»). */
const FINISH = new Set(['mate', 'brillante', 'brillo', 'claro', 'oscuro', 'natural', 'liso', 'textura', 'texturizado', 'poro'].map(stem))

/** Acabados de la superficie: si la hoja no dice el suyo, no ponen en duda el color. «Claro» y «oscuro» sí son otro color. */
const SURFACE = new Set(['mate', 'brillante', 'brillo', 'natural', 'liso', 'textura', 'texturizado', 'poro'].map(stem))

/** El color está escrito como duda, no como decisión: «Por definir», «El cliente lo escoge», «No sé», «¿Nogal?». */
const DOUBT = /\?|\b(por|sin|falta|a) (definir|elegir|escoger|confirmar|decidir|ver)\b|\bsin color\b|\bpendiente|\bno (se(?=\s*($|[,.;:)!]|sabe|ha\b|han\b|cual|que\b|si\b|aun|todavia))|sabe\w*|esta\w*|ha|han|definid\w*|elegid\w*)\b|\b(aun|todavia|luego|despues)\b|\b(elij|elig|elegir|escog|escoj|defin|decid|confirm)(?!id|io|ieron|o\b|ad|itiv)|\bcualquier/
/** Una nota de que el color ya se decidió («Nogal, lo eligieron los dos», «Nogal (no se pinta)») no es parte del color. */
const decided = (color: string) => norm(color).replace(/[,;(][^,;()]*\b(elig|escog|confirm|decid|no se pinta)[^,;()]*\)?/g, ' ')
const unsure = (color: string | undefined) => !!color && DOUBT.test(norm(color))

/** Los tableros sin color en el nombre llevan el color de la cotización; los que ya lo dicen se quedan con el suyo. */
export function withColor<T extends { name: string }>(items: T[], color: string | undefined): (T & { color?: string })[] {
  const c = color?.trim()
  if (!c) return items
  return items.map((it) => {
    const groups = keys(it.name)
    return BOARDS.some((b) => groups[0].includes(b)) && extras(it.name, groups).length === 0 ? { ...it, color: c } : it
  })
}

const isMelamina = (groups: string[][]) => groups[0][0] === 'melamina'

/** El nombre para mostrar o pedir: la melamina dice su color («Hoja de melamina de 15 mm, color Nogal»). */
export const withColorName = (it: { name: string; color?: string }) => (it.color && !unsure(it.color) && isMelamina(keys(it.name)) ? `${it.name}, color ${it.color}` : it.name)

/**
 * El material del taller que corresponde a un renglón. Primero el que se llama igual; si no, el del mismo tipo y
 * grosor. En tableros el color manda: «nogal» nunca se cuenta como «blanca», y si no se sabe el color (ni en el renglón
 * ni en la cotización, `color`) y hay tableros de varios colores no se adivina (regresa '' para que se elija a mano).
 */
export const matchMaterial = (name: string, list: WorkMaterial[], color?: string): string => findMaterial(name, list, color).id

/** No se sabe el color y en el taller hay ese tablero en varios: hay que elegir cuál. */
export const needsChoice = (name: string, list: WorkMaterial[], color?: string): boolean => findMaterial(name, list, color).among.length > 0

/** `among`: los tableros entre los que hay que elegir (vacío si no hay duda). */
export function findMaterial(name: string, list: WorkMaterial[], color?: string): { id: string; among: string[] } {
  const groups = keys(name)
  const board = BOARDS.some((b) => groups[0].includes(b))
  const want = extras(name, groups)
  // El color de la cotización solo cuenta si el renglón no trae el suyo.
  const doubt = isMelamina(groups) && !want.length && unsure(color)
  const tint = board && !want.length && color && !unsure(color) ? extras(decided(color), groups) : []
  let found = list.flatMap((m) => {
    const n = ` ${norm(m.name)} `
    if (!groups.every((g) => g.some((k) => n.includes(k)))) return []
    return [{ id: m.id, own: extras(m.name, groups), melamina: n.includes('melamina'), pataMadera: n.includes('pata') && n.includes('madera'), score: groups.reduce((a, g) => a + g.filter((k) => n.includes(k)).length, 0) }]
  })
  // Las niveladoras tampoco se surten con patas de madera.
  if (norm(name).includes('nivelador')) found = found.filter((c) => !c.pataMadera)
  // Un MDF crudo no se toma por melamina si en el taller sí hay melamina.
  if (isMelamina(groups) && found.some((c) => c.melamina)) found = found.filter((c) => c.melamina)
  type Found = (typeof found)[number]
  const top = (c: Found[]) => ({ id: c.reduce<Found | undefined>((best, x) => (!best || x.score > best.score ? x : best), undefined)?.id ?? '', among: [] as string[] })
  // «Por definir», «Nogal por confirmar»: el color no está decidido, así que se pregunta aunque haya uno solo.
  if (doubt && found.some((c) => c.own.length)) return { id: '', among: found.map((c) => c.id) }
  /**
   * Los que comparten color con `words`. En un tablero solo vale si uno contiene al otro («Nogal» y «nogal tzalam»); si
   * cada uno trae una palabra que el otro no («Gris Oxford» y «gris claro») o empatan dos distintos, hay que elegir.
   */
  const alike = (words: string[]) => {
    const color = words.filter((t) => !FINISH.has(t))
    const c = found.filter((x) => x.own.some((t) => (color.length ? color : words).includes(t)))
    if (!c.length) return undefined
    const common = (x: Found) => x.own.filter((t) => words.includes(t)).length
    const most = Math.max(...c.map(common))
    const near = c.filter((x) => common(x) === most)
    if (!board) return top(near)
    const inside = near.filter((x) => x.own.every((t) => words.includes(t)))
    const best = inside.length ? inside : near.filter((x) => color.length > 0 && words.every((t) => x.own.includes(t) || (SURFACE.has(t) && !x.own.some((o) => FINISH.has(o)))))
    // Al fondo, el MDF y la madera el color de la cotización solo les da preferencia: uno parecido no obliga a elegir.
    if (!best.length) return words === tint && !isMelamina(groups) ? undefined : { id: '', among: c.map((x) => x.id) }
    return new Set(best.map((x) => [...x.own].sort().join(' '))).size > 1 ? { id: '', among: best.map((x) => x.id) } : top(best)
  }
  const tinted = tint.length ? alike(tint) : undefined
  if (tinted) return tinted
  const same = list.find((m) => norm(m.name).trim() === norm(name).trim())
  if (same) return { id: same.id, among: [] }
  const named = want.length ? alike(want) : undefined
  if (named) return named
  const plain = found.filter((c) => c.own.length === 0)
  if (plain.length) return top(plain)
  // Lo que queda trae otro color o modelo que no se pide. (MDF, madera y fondo se pintan o van atrás: ahí el color de
  // la cotización solo da preferencia.)
  if (board && (want.length > 0 || (tint.length > 0 && isMelamina(groups)))) return { id: '', among: [] }
  if (board && found.length > 1) return { id: '', among: found.map((c) => c.id) }
  return top(found)
}

/**
 * El color que se propone para los retazos de tablero: el de la hoja del taller elegida para la obra; si su nombre no lo
 * dice o no hay hoja elegida, el de la cotización. Vacío si no se sabe o si se usan hojas de varios colores.
 */
export function boardColor(lines: Pick<UseLine, 'name' | 'materialId'>[], list: WorkMaterial[], quoteColor?: string): string {
  const colors = new Map<string, string>()
  for (const l of lines) {
    const kind = keys(l.name)[0]
    const m = kind.includes('fondo') || !BOARDS.some((b) => kind.includes(b)) ? undefined : list.find((x) => x.id === l.materialId)
    if (!m) continue
    const groups = keys(m.name)
    const words = m.name.split(/[^\p{L}\p{M}]+/u).filter((w) => extras(w, groups).length > 0)
    if (words.length) colors.set(words.map((w) => stem(norm(w))).sort().join(' '), words.join(' '))
  }
  if (colors.size > 1) return ''
  const c = [...colors.values()][0] ?? (unsure(quoteColor) ? '' : quoteColor?.trim() ?? '')
  return c.charAt(0).toUpperCase() + c.slice(1)
}

/**
 * Lo que se gasta en la obra y los retazos que deja. Si se editó la lista de material de la obra manda esa; si no, su
 * despiece. Los tableros se buscan con el color de la cotización.
 */
export function planMaterialUse(business: Business, quote: Quote): UsePlan | undefined {
  const cut = quote.quoter?.cut
  const edited = quote.job?.materialList
  if (!cut && !edited?.length) return undefined
  const lines = materialLines(business, quote)
  // Todos los sobrantes aprovechables de cada hoja, del mismo acomodo que se ve en la obra. Los que ya se guardaron solos al
  // cortarla (o ya se usaron) no se ofrecen otra vez.
  const offcuts: OffcutDraft[] = []
  if (cut) {
    const { sheets } = cutPlan(quote, business, quote.job), varios = sheets.some((s) => s.mat), stock = listOffcuts(business), todas = new Set(sheets.map(claveHoja)), suyas = new Set([quote.id, ...(quote.transactionId ? [quote.transactionId] : [])])
    for (const s of sheets) {
      const fondo = s.kind !== 'Tablero', hoja = claveHoja(s), rs = clavesDe(restosDe(s)), anotado = quote.job?.sobras?.[hoja]
      if (anotado?.on || anotado?.antes) continue
      const { ya, tapa } = recuerda({ list: stock, sobras: quote.job?.sobras, suyas, todas }, hoja, anotado, rs)
      if (tapa) continue
      const color = varios && !fondo ? colorDeHoja(business, quote, quote.job, s, sheets.flatMap((x) => x.mat ?? [])) : ''
      for (const { k, ...r } of rs) if (!ya?.no?.includes(k) && !ya?.ids?.some((i) => i.k === k)) offcuts.push({ ...r, esp: fondo ? 3 : (s.mat?.esp ?? cut.spec.grosor), color, kind: fondo ? 'fondo' : 'tablero', from: quote.title || 'Obra', sheet: s.index, de: { hoja, k } })
    }
  }
  return { lines, offcuts }
}

/** El material que lleva la obra (su lista editada o el de su despiece), con el del taller que le corresponde a cada renglón. */
export function materialLines(business: Business, quote: Quote): UseLine[] {
  const list = listMaterials(business)
  const items: { name: string; qty: number; unit: string; materialId?: string }[] = quote.job?.materialList ?? quoteItems(quote, business)
  return withColor(items, quote.color).map((i): UseLine => {
    if (i.materialId && list.some((x) => x.id === i.materialId)) return { name: i.name, qty: i.qty, unit: i.unit, materialId: i.materialId }
    const f = findMaterial(i.name, list, i.color)
    return { name: withColorName(i), qty: i.qty, unit: i.unit, materialId: f.id, ...(f.among.length > 0 && { choose: true }) }
  })
}

/** Descuenta `lines` de `list` (la cambia) y dice qué se descontó y qué no, con el motivo. */
function settle(list: WorkMaterial[], lines: UseLine[]): { used: MaterialUse['lines']; skipped: Skipped[] } {
  const used: MaterialUse['lines'] = []
  const skipped: Skipped[] = []
  for (const l of lines) {
    if (!(l.qty > 0)) continue
    const m = list.find((x) => x.id === l.materialId)
    // Si el taller lo cuenta en otra unidad (piezas contra cajas) no se descuenta: no se puede convertir solo.
    if (!m || !sameUnit(l.unit, m.unit)) { skipped.push({ name: l.name, qty: l.qty, unit: l.unit, why: m ? 'unidad' : 'falta' }); continue }
    const qty = Math.min(m.stock, l.qty)
    m.stock = Math.round((m.stock - qty) * 100) / 100
    if (qty > 0) used.push({ materialId: m.id, name: m.name, qty, unit: m.unit, costCents: Math.round(qty * (bestPrice(m)?.priceCents ?? 0)) })
    if (qty < l.qty) skipped.push({ name: m.name, qty: Math.round((l.qty - qty) * 100) / 100, unit: m.unit, why: 'poco' })
  }
  return { used, skipped }
}

async function holder(jobId: string): Promise<{ job: QuoteJob; title: string } | undefined> {
  const q = await db.quote.get(jobId)
  if (q?.job && !q.deletedAt) return { job: q.job, title: q.title }
  const t = await db.txn.get(jobId)
  // La obra pudo pasar de la venta a su cotización: manda la de la cotización.
  const src = t && !t.deletedAt ? await quoteOfSale(t) : undefined
  if (src?.job) return { job: src.job, title: src.title }
  if (t?.job && !t.deletedAt) return { job: t.job, title: t.concept || 'Venta' }
  return undefined
}

/**
 * Descuenta el material de la obra (nunca baja de cero) y guarda sus retazos. Se puede deshacer.
 * El descuento y la marca en la obra van en una sola transacción: si algo falla no queda el taller con menos
 * material y la obra sin marcar (que al reintentar descontaría dos veces). `no`: los retazos que no se quisieron guardar.
 */
export async function applyMaterialUse(businessId: string, jobId: string, lines: UseLine[], offcuts: OffcutDraft[], no: OffcutDraft[] = []): Promise<MaterialUse> {
  return db.transaction('rw', db.business, db.quote, db.txn, async () => {
    const h = await holder(jobId)
    if (!h) throw new Error('No se encontró la obra')
    if (h.job.materialUse) throw new Error('El material de esta obra ya se descontó')
    const b = await db.business.get(businessId)
    if (!b) throw new Error('Negocio no encontrado')
    const now = new Date().toISOString()
    // Los de una hoja de la obra quedan anotados en ella: al marcarla cortada no se guardan otra vez.
    const deHoja = anotaSobras({ jobId, title: h.title, job: h.job, list: listOffcuts(b), gone: new Set(b.offcutsGone), sueltos: new Set(b.offcutsSueltos), otras: await vecinas(businessId, jobId, h.title), at: now }, offcuts, no)
    const sueltos: Offcut[] = offcuts.filter((o) => !o.de).map((o) => ({ ...o, color: o.color.trim() || 'Sin color', from: o.from || h.title, id: crypto.randomUUID(), at: now }))
    const list = listMaterials(b).map((m) => ({ ...m }))
    const { used, skipped } = settle(list, lines)
    await db.business.update(businessId, { materials: list, ...conSalidas(b, [...deHoja.list, ...sueltos]), updatedAt: now })
    const use: MaterialUse = { at: now, lines: used, offcutIds: [...deHoja.ids, ...sueltos.map((o) => o.id)], ...(deHoja.anota.sobras && { porHoja: true as const }), ...(skipped.length > 0 && { skipped }) }
    await updateJob(jobId, { materialUse: use, ...deHoja.anota })
    return use
  })
}

/** Regresa al taller lo que se descontó y quita los retazos que guardó esa tarjeta, todo o nada. */
export async function undoMaterialUse(businessId: string, jobId: string): Promise<void> {
  await db.transaction('rw', db.business, db.quote, db.txn, async () => {
    const job = (await holder(jobId))?.job, use = job?.materialUse
    if (!use) return
    const b = await db.business.get(businessId)
    if (b) {
      const list = listMaterials(b).map((m) => {
        const back = use.lines.filter((l) => l.materialId === m.id).reduce((a, l) => a + l.qty, 0)
        return back ? { ...m, stock: Math.round((m.stock + back) * 100) / 100 } : m
      })
      await db.business.update(businessId, { materials: list, ...conSalidas(b, listOffcuts(b).filter((o) => !use.offcutIds.includes(o.id)), listOffcuts(b).flatMap((o) => (use.offcutIds.includes(o.id) ? [o.id] : []))), updatedAt: new Date().toISOString() })
    }
    await updateJob(jobId, { materialUse: undefined, ...(job?.sobras && { sobras: sueltaSobras(job.sobras, use.offcutIds, listOffcuts(b ?? {}), b?.offcutsSueltos) }) })
  })
}

export const materialUseCost = (use: MaterialUse) => use.lines.reduce((a, l) => a + l.costCents, 0)

export type Shortage = { name: string; need: number; have: number; unit: string; missing: boolean; /** Hay de varios colores y falta elegir cuál. */ choose?: boolean }

/** Lo que no alcanza en el taller para el despiece de la obra, lo que no está dado de alta y lo que falta elegir de color. */
export function materialShortage(business: Business, quote: Quote): Shortage[] {
  const list = listMaterials(business)
  if (!list.length) return [] // si no lleva control de material, no se avisa
  const need = new Map<string, Shortage>()
  const items: NeedItem[] = quote.job?.materialList ? withColor(quote.job.materialList, quote.color) : quoteItems(quote, business)
  for (const it of items) {
    const chosen = list.find((x) => x.id === it.materialId)
    const f = chosen ? { id: chosen.id, among: [] } : findMaterial(it.name, list, it.color)
    const m = list.find((x) => x.id === f.id)
    if (!m && !/^(Hoja|Tablero|Bisagras|Correderas)/.test(it.name)) continue
    if (m && !sameUnit(it.unit, m.unit)) continue // otra unidad: no se puede saber si alcanza
    const choose = f.among.length > 0
    const name = m?.name ?? withColorName(it)
    const key = f.id || name
    const cur = need.get(key) ?? { name, need: 0, have: m?.stock ?? 0, unit: m?.unit ?? it.unit, missing: !m && !choose, ...(choose && { choose }) }
    cur.need = Math.round((cur.need + it.qty) * 10) / 10
    need.set(key, cur)
  }
  return [...need.values()].filter((x) => x.missing || x.choose || x.have < x.need)
}

/** Qué pasó con el material al pasar a corte. `choose`: falta elegir el color de esto, y por eso no se descontó nada. */
export type CutResult = { used: MaterialUse['lines']; skipped: Skipped[]; choose: UseLine[] }

/**
 * Al pasar una obra a «Corte»: descuenta sola el material de su despiece o de su lista editada (sin retazos: esos se
 * guardan solos al marcar cortada cada hoja, ver sobrantes.ts). Si falta elegir un color no descuenta nada ni marca la
 * obra, para que se elija y se descuente completo. Regresa qué se descontó y qué no; nada si no hay qué descontar,
 * ya se descontó o el taller no lleva control de material.
 */
export async function autoUseOnCut(businessId: string, jobId: string): Promise<CutResult | undefined> {
  const b = await db.business.get(businessId)
  const q = await db.quote.get(jobId)
  if (!b || !q?.job || q.job.materialUse || !listMaterials(b).length) return undefined
  const lines = (planMaterialUse(b, q)?.lines ?? []).filter((l) => l.qty > 0)
  if (!lines.length) return undefined
  const choose = lines.filter((l) => l.choose)
  if (choose.length) return { used: [], skipped: [], choose }
  // Si nada se puede descontar, la obra tampoco se marca como descontada.
  const dry = settle(listMaterials(b).map((m) => ({ ...m })), lines)
  if (!dry.used.length) return { ...dry, choose: [] }
  const use = await applyMaterialUse(businessId, jobId, lines, [])
  return { used: use.lines, skipped: use.skipped ?? [], choose: [] }
}

const WHY: Record<Skipped['why'], string> = { falta: 'no está en Material del taller', unidad: 'el taller lo cuenta en otra unidad', poco: 'no alcanzó lo que había' }
const listed = (ls: { name: string; qty: number; unit: string }[]) => ls.map((l) => pedido(l.qty, l.unit, l.name)).join('; ')

/** Lo que no se descontó y por qué, agrupado por motivo: «4 bisagras (no está en Material del taller)». */
export const skippedText = (skipped: Skipped[]) => (['falta', 'poco', 'unidad'] as const).flatMap((why) => {
  const ls = skipped.filter((x) => x.why === why)
  return ls.length ? [`${listed(ls)} (${why === 'falta' && ls.length > 1 ? 'no están en Material del taller' : WHY[why]})`] : []
}).join('. ')

/** Aviso al pasar a corte. `ok`: todo se descontó; si no, dice qué quedó sin descontar. `choose`: hay que elegir el color. */
export type CutNote = { ok: boolean; text: string; choose?: boolean }
export function cutNote(r: CutResult | 'error' | undefined): CutNote | undefined {
  if (!r) return undefined
  if (r === 'error') return { ok: false, text: 'No se pudo descontar el material del taller. Descuéntalo en los detalles de la obra.' }
  if (r.choose.length) return { ok: false, choose: true, text: `Falta elegir el color: ${listed(r.choose)}. Todavía no se descontó nada del taller.` }
  const text = [r.used.length ? `Se descontó del taller: ${listed(r.used)}.` : '', r.skipped.length ? `No se descontó: ${skippedText(r.skipped)}.` : ''].filter(Boolean).join(' ')
  return text ? { ok: !r.skipped.length, text } : undefined
}
