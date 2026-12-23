// Los sobrantes de una obra entran solos a la retacera cuando su hoja queda cortada (todas sus piezas marcadas, o la obra ya
// pasó de «En corte»), y salen si se le quita la marca. Si la hoja era un retazo, ese retazo sale. Todo va en la misma
// transacción que la marca, y cada obra anota lo que dejó cada hoja (`QuoteJob.sobras`): nada se guarda dos veces.
import { avisaSobrantes, type SobraAviso } from './avisoSobrantes'
import type { CutProject } from './cutProject'
import { baseTitle, baseTitleMm, tablaBase, tablaKey, tablerosDe, type Tabla } from './bases'
import { projectTitle } from './cutlist'
import { db } from './db'
import { hashId } from './derivedId'
import { isDelivered, mutateJob, STAGES } from './jobs'
import { boardColor, materialLines, type UseLine } from './materialUse'
import { listMaterials } from './materials'
import { colorLimpio, colorStem, conSalidas, deMano, listOffcuts, marcaUsado, sabeVeta, saveOffcuts, usableRests, type OffcutDraft } from './offcuts'
import { displayName, quoterSettings, type QuoterForm } from './quoter'
import { quoteOfSale } from './transactions'
import type { Business, Offcut, Quote, QuoteJob, SobrasHoja } from './types'
import { cutPlan, hasMarks, shopData, stateOf, type CutSheet, type JobOffcut } from './workshop'

// ── Las hojas y lo que dejan ────────────────────────────────────────────────────────────────────────────────────────
/** La hoja dentro de la obra: su número ya no cambia desde que se empieza. */
export const claveHoja = (s: Pick<CutSheet, 'kind' | 'mat' | 'offcut' | 'index'>) => `${s.kind === 'Tablero' ? 't' : 'f'}|${tablaKey(s.mat)}|${s.offcut ? 'r' : 'h'}${s.index}`
type Resto = { l: number; a: number; veta?: true }
/** Los sobrantes que vale la pena guardar de una hoja: los mismos que se ven en su dibujo. */
export const restosDe = (s: Pick<CutSheet, 'rest'>, conVeta = false): Resto[] => usableRests((s.rest ?? []).map((x) => ({ w: x.l, h: x.a })), conVeta || !!s.rest?.[0]?.veta)
/** Cada sobrante con su clave: la medida, y cuál es si hay varios iguales. */
export function clavesDe(rs: Resto[]): (Resto & { k: string })[] {
  const van = new Map<string, number>()
  return rs.map((r) => { const m = `${r.l}x${r.a}`, i = van.get(m) ?? 0; van.set(m, i + 1); return { ...r, k: `${m}.${i}` } })
}
const idDe = (jobId: string, hoja: string, v: number, k: string) => hashId(`${jobId}|${hoja}|${v}|${k}`)
const pasada = (job: QuoteJob) => STAGES.indexOf(job.stage) > STAGES.indexOf('corte')
const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/**
 * De qué color es el tablero de una hoja: el del material que se descontó o el que le toca del taller; si no, el de la
 * cotización (el MDF y la madera se pintan: esos se quedan con su nombre). Vacío si no se sabe.
 */
export function colorDeHoja(b: Business, q: Quote | undefined, job: QuoteJob | undefined, s: Pick<CutSheet, 'kind' | 'mat'>, todos: Tabla[] = []): string {
  const list = listMaterials(b), fondo = s.kind !== 'Tablero'
  // Dos tableros iguales, uno con veta y otro liso: son dos colores y la cotización solo dice uno.
  if (!fondo && s.mat && new Set(todos.filter((t) => tablaBase(t) === tablaBase(s.mat)).map(tablaKey)).size > 1) return ''
  const pedidas = q ? materialLines(b, { ...q, job }) : [], usadas: UseLine[] = (job?.materialUse?.lines ?? []).map((l) => ({ ...l }))
  if (fondo) {
    for (const l of [...usadas, ...pedidas]) {
      if (!/fondo/.test(norm(l.name))) continue
      const m = list.find((x) => x.id === l.materialId), palabras = (m?.name ?? '').split(/[^\p{L}\p{M}]+/u).filter((w) => w.length > 2 && !/^(hoja|fondo|para|triplay|mdf|de|del|con|mm)$/.test(norm(w)))
      if (palabras.length) { const c = palabras.join(' '); return c.charAt(0).toUpperCase() + c.slice(1) }
    }
    return ''
  }
  const tipo = norm(s.mat?.t ?? 'melamina')
  const suyas = (ls: UseLine[]) => ls.filter((l) => {
    const t = norm(l.name), mm = t.match(/(\d+)\s*mm/)?.[1]
    return !/fondo/.test(t) && (!s.mat || ((t.includes(tipo) || (tipo === 'melamina' && !/mdf|madera|triplay/.test(t))) && (!mm || Number(mm) === s.mat.esp)))
  })
  const deQ = tipo === 'melamina' ? q?.color : undefined
  const c = boardColor(suyas(usadas), list) || boardColor(suyas(pedidas), list, deQ)
  // La de la lista de cortes ya trae su color en el nombre («Melamina blanca»).
  const nombre = (s.mat?.t ?? '').replace(/^melamina\s*/i, '')
  return c || (tipo === 'mdf' ? 'MDF' : nombre.charAt(0).toUpperCase() + nombre.slice(1))
}

type Obra = { id: string; businessId: string; q?: Quote; job: QuoteJob; title: string; hint: string; /** De un despiece suelto: el color y el grueso de cada hoja. */ hojas?: Map<string, HojaSuelta> }
/** La obra como está guardada, con lo mismo que ven las pantallas para sacar su despiece. */
async function obraDe(id: string): Promise<Obra | undefined> {
  const conPista = async (q: Quote) => [q.title, ...(q.quoter ? [] : (await db.quoteItem.where('quoteId').equals(q.id).toArray()).map((i) => i.name))].join(' · ')
  const q = await db.quote.get(id)
  if (q && !q.deletedAt) return q.job && { id: q.id, businessId: q.businessId, q, job: q.job, title: q.title, hint: await conPista(q) }
  const t = await db.txn.get(id)
  if (!t || t.deletedAt) return undefined
  const src = await quoteOfSale(t)
  if (src?.job) return { id: src.id, businessId: src.businessId, q: src, job: src.job, title: src.title, hint: await conPista(src) }
  return t.job && { id: t.id, businessId: t.businessId, q: src, job: t.job, title: t.concept || src?.title || 'Venta', hint: src ? await conPista(src) : (t.concept ?? '') }
}

type Hojas = { todas: Map<string, CutSheet>; cortadas: Set<string>; plan?: Pick<ReturnType<typeof cutPlan>, 'sheets' | 'tablaDe' | 'gruesos'> }
/** Las hojas de la obra y cuáles ya están cortadas. Un despiece propuesto que nadie ha usado no cuenta: no se sabe qué se cortó. */
function hojasDe(o: Obra, b: Business): Hojas {
  const marcas = Object.values(o.job.pieceState ?? {}).some((x) => x >= 1), fin = pasada(o.job)
  if (!marcas && (!fin || !['medidas', 'guardado'].includes(shopData(o.q, b, o.job, o.hint).source))) return { todas: new Map(), cortadas: new Set() }
  const plan = cutPlan(o.q, b, o.job, o.hint), todas = new Map(plan.sheets.map((s) => [claveHoja(s), s]))
  return { todas, plan, cortadas: new Set([...todas].filter(([, s]) => s.steps.length > 0 && (fin || s.steps.every((p) => stateOf(o.job, p.no) >= 1))).map(([k]) => k)) }
}

/** El nombre sin las medidas que el Cotizador le ponía al final: «Buró en MDF 45×50×40 cm (×2)» → «buro»; «Cocina en L 300 + 240 cm» → «cocina en l». */
const sinMedidas = (s: string) => s.replace(/ \(asistente\)/, '').replace(/(\s+en (mdf|madera))?(\s+de)?\s+\d+([.,]\d+)?(\s*[x×+]\s*\d+([.,]\d+)?)*\s*(cm|mm|m)(\s*\([^()]*\))?$/, '').trim()
const llano = (s = '') => norm(s).trim()
/** Se llaman igual, aunque uno de los dos traiga además sus medidas. Con medidas distintas no son el mismo. */
export function mismoNombre(x = '', y = ''): boolean {
  const a = llano(x), b = llano(y)
  return !!a && !!b && (a === b || sinMedidas(a) === b || a === sinMedidas(b))
}
/**
 * Con qué nombres guardaba sus sobrantes el botón de antes para esta cotización. No siempre era su título: a «Cocina completa»
 * le ponía «Cocina en L 300 + 240 cm», y a «Buró y 2 productos más», «Buró 45×50×40 cm y 2 más». Nada si no salió del Cotizador.
 */
function nombresDelBoton(b: Business, q: Quote | undefined): Set<string> | undefined {
  const s = q?.quoter
  if (!s) return undefined
  try {
    const { cfg, types } = quoterSettings(b), lines = s.lines ?? [], mas = (x: string, n: number) => (n > 0 ? `${x} y ${n} más` : x)
    const suyos = s.soloLineas && lines.length ? [mas(lines[0].name, lines.length - 1)]
      : (s.base && !s.partido?.nombre ? [baseTitle(s.base), baseTitleMm(s.base)] : [displayName(types, s as unknown as QuoterForm, cfg)]).map((x) => mas(x, lines.length))
    return new Set([...suyos, ...(s.cut ? [projectTitle([s.cut.spec, ...(s.cut.more ?? [])])] : [])].map(llano))
  } catch { return undefined }
}

type Llamada = { titulo: string; nombres?: Set<string> }
/**
 * Lo que hay que saber de las demás obras: los retazos que tienen escogidos (las abiertas), los que ya son de ellas y cómo se
 * llaman (también las que ya tienen retazos suyos); una cotización que no es obra no cuenta. `nombres`: los que el botón de
 * antes le daba a esta. `suyas`: los ids con que se conoce a esta.
 */
export type Vecinas = { ocupados: Set<string>; ajenos: Set<string>; otras: Llamada[]; nombres?: Set<string>; suyas: Set<string> }
export async function vecinas(businessId: string, menos: string, title = ''): Promise<Vecinas> {
  const out: Vecinas = { ocupados: new Set(), ajenos: new Set(), otras: [], suyas: new Set([menos]) }, b = title ? await db.business.get(businessId) : undefined
  const ve = (r: { job?: QuoteJob; deletedAt?: string }, titulo: string, q?: Quote) => {
    if (r.deletedAt || !r.job) return
    if (b) out.otras.push({ titulo, nombres: nombresDelBoton(b, q) })
    if (!isDelivered(r.job)) for (const o of r.job.useOffcuts ?? []) if (o.id && !o.taken) out.ocupados.add(o.id)
    for (const i of [...(r.job.materialUse?.offcutIds ?? []), ...(r.job.yaRetazos ?? []).map((o) => o.id)]) out.ajenos.add(i)
  }
  // Una cotización y su venta se llaman igual y son la misma obra: la venta solo cuenta si la obra es de ella.
  const conObra = new Set<string>(), con = (b ? listOffcuts(b) : []).filter((o) => o.job), duenas = new Set(con.map((o) => o.job)), de = new Map<string, Quote>()
  await db.quote.where('businessId').equals(businessId).each((q) => {
    if (q.transactionId && q.job && !q.deletedAt) conObra.add(q.transactionId)
    if (q.transactionId && !q.deletedAt) de.set(q.transactionId, q)
    if (duenas.has(q.id)) de.set(q.id, q)
    if (q.id === menos || (!!menos && q.transactionId === menos)) {
      for (const i of [q.id, q.transactionId]) if (i) out.suyas.add(i)
      if (b) out.nombres = nombresDelBoton(b, q)
    } else ve(q, q.title, q)
  })
  await db.txn.where('[businessId+type]').equals([businessId, 'sale']).each((t) => { if (t.job && !out.suyas.has(t.id) && !conObra.has(t.id)) ve(t, t.concept ?? '', de.get(t.id)) })
  // Los retazos que ya son de otra, aunque ya no sea obra.
  for (const o of new Map(con.map((o) => [`${o.job}|${o.from}`, o])).values()) if (b && !out.suyas.has(o.job!)) out.otras.push({ titulo: o.from ?? '', nombres: nombresDelBoton(b, de.get(o.job!)) })
  return out
}
/** Los que guardaba el botón «Guardar sobrantes» de antes no decían de qué obra eran: se conocen por el nombre, si ninguna otra se puede llamar igual. */
function porNombre(o: Offcut, title: string, v: Vecinas): boolean {
  const from = llano(o.from), justo = !!v.nombres?.has(from)
  if (o.job || !from || v.ajenos.has(o.id) || !(justo || mismoNombre(from, title))) return false
  // Con las medidas de esta, las que se llaman igual pero miden otra cosa no estorban (casi todas las cocinas son «Cocina completa»).
  const medido = justo && /\d\s*(cm|mm)\b/.test(from)
  return !v.otras.some((x) => x.nombres?.has(from) || llano(x.titulo) === from || (!(medido && x.nombres) && (mismoNombre(x.titulo, from) || mismoNombre(x.titulo, title))))
}

/** Los que la propia obra tiene escogidos y todavía no corta. */
const escogidos = (job: QuoteJob) => (job.useOffcuts ?? []).flatMap((o) => (o.id && !o.taken ? [o.id] : []))

const mide = (o: { l: number; a: number }, l: number, a: number) => (o.l === l && o.a === a) || (o.l === a && o.a === l)

/** Uno de los dos no dice su color, o dicen el mismo. */
const mismoColor = (x: string, y: string) => { const [a, b] = [colorStem(colorLimpio(x)), colorStem(colorLimpio(y))]; return !a || !b || a === b }

/**
 * Lo anotado de una hoja, con los sobrantes suyos que ya están en la retacera y la obra no recuerda: se quitó la obra y se volvió
 * a empezar, o regresó a una copia atrasada de otro teléfono. `tapa`: esa hoja ya había dejado otros, guardados a mano; no se le suma nada.
 */
export function recuerda(x: { list: Offcut[]; sobras: QuoteJob['sobras']; suyas: Set<string>; /** Las hojas que tiene hoy la obra. */ todas?: { has: (k: string) => boolean } }, hoja: string, ya: SobrasHoja | undefined, rs: (Resto & { k: string })[] = []): { ya: SobrasHoja | undefined; tapa: boolean } {
  const anotados = new Set(Object.values(x.sobras ?? {}).flatMap((s) => (s.ids ?? []).map((i) => i.id))), ids = [...(ya?.ids ?? [])]
  let tapa = false
  for (const o of x.list) {
    if (!o.hoja || !o.job || !x.suyas.has(o.job) || anotados.has(o.id) || o.hoja[0] !== hoja[0]) continue
    const esta = o.hoja === hoja, r = esta || (x.todas && !x.todas.has(o.hoja)) ? rs.find((y) => mide(o, y.l, y.a) && !ids.some((i) => i.k === y.k)) : undefined, mio = deMano(o.id)
    if (!r && !esta) continue
    if (!r && mio) { tapa = true; continue }
    let n = 0
    while (ids.some((i) => i.k === `${o.l}x${o.a}.${n}`)) n++
    ids.push({ id: o.id, k: r?.k ?? `${o.l}x${o.a}.${n}`, ...(mio && { mio: true as const }) })
  }
  return { ya: ids.length > (ya?.ids?.length ?? 0) ? { ...ya, ids } : ya, tapa }
}
/**
 * ¿Este sobrante es uno guardado a mano que ya se usó o se borró? La obra lo sabe si no se ha quitado; si se volvió a empezar,
 * lo dice la retacera (`marcaUsado`). `no`: los que en esa hoja ya se dieron por usados.
 */
function yaUsado(x: Pick<Mesa, 'gone' | 'otras' | 'job'> & { sobras?: QuoteJob['sobras'] }, hoja: string, no: Set<string>, r: Resto): boolean {
  const cuantos = (h: string) => { const ms = [...x.otras.suyas].map((j) => marcaUsado(j, h, r)); return [...x.gone].filter((g) => ms.some((m) => g.startsWith(m))).length }
  const iguales = (ks: Iterable<string>) => [...ks].filter((k) => { const [l, a] = k.split('.')[0].split('x').map(Number); return mide(r, l, a) }).length
  const aqui = iguales(no), suyos = cuantos(hoja)
  if (suyos > aqui) return true
  const sinHoja = cuantos(hoja[0])
  return sinHoja > 0 && sinHoja > aqui - suyos + iguales(Object.entries(x.sobras ?? {}).flatMap(([h, s]) => (h !== hoja && h[0] === hoja[0] ? (s.no ?? []) : [])))
}
/** Con `tapa`, los que falten de esa hoja no se guardan. */
const conTapa = ({ ya, tapa }: ReturnType<typeof recuerda>, rs: { k: string }[]): SobrasHoja | undefined => (tapa ? { ...ya, no: [...new Set([...(ya?.no ?? []), ...rs.flatMap((r) => (ya?.ids?.some((i) => i.k === r.k) ? [] : [r.k]))])] } : ya)

type Mesa = { jobId: string; title: string; job: QuoteJob; list: Offcut[]; gone: Set<string>; sueltos: Set<string>; otras: Vecinas; at: string; /** Lo anotado de todas las hojas hasta ahora. */ sobras?: QuoteJob['sobras']; /** Los que guardó la tarjeta de material de antes, que no anotaba de qué hoja eran. */ viejos?: Set<string> }
/** Mete a `list` los sobrantes `rs` de una hoja con su id de siempre, sin repetir los que ya estaban ni los que ya salieron. */
function mete(x: Mesa, hoja: string, ya: SobrasHoja | undefined, rs: (Resto & { k: string } & Pick<Offcut, 'esp' | 'color' | 'kind' | 'sheet'>)[]): { list: Offcut[]; nota: SobrasHoja; nuevos: string[]; job: QuoteJob } {
  const no = new Set(ya?.no), habia = ya?.ids ?? [], ids = habia.filter((i) => !rs.some((r) => r.k === i.k)), nuevos: string[] = []
  let list = x.list, listas = x.job.yaRetazos ?? []
  const adopta = (o: Offcut, k: string) => { list = list.map((y) => (y === o ? { ...o, job: x.jobId, hoja } : y)); ids.push({ id: o.id, k, mio: true }) }
  /** Todavía no es de ninguna hoja ni de otra obra. */
  const libre = (o: Offcut) => !o.hoja && (!o.job || x.otras.suyas.has(o.job))
  for (const { k, ...r } of rs) {
    if (no.has(k)) continue
    const suyo = habia.find((i) => i.k === k)
    if (suyo && list.some((o) => o.id === suyo.id)) { ids.push(suyo); list = list.map((o) => (o.id === suyo.id && o.job && o.hoja !== hoja ? { ...o, hoja } : o)); continue }
    // El que salió solo por quitar la marca (la obra regresó a una copia de antes) puede volver a entrar.
    if (suyo && !x.sueltos.has(suyo.id)) { no.add(k); continue }
    if (x.viejos) {
      const van = list.filter((o) => x.viejos!.has(o.id) && libre(o) && o.kind === r.kind && mide(o, r.l, r.a)), o = van.find((y) => y.sheet === r.sheet) ?? van[0]
      // El que ya no está se usó o no se quiso guardar.
      if (o) adopta(o, k); else no.add(k)
      continue
    }
    // Los que salieron solo por quitar la marca no cuentan como usados: este lleva el id que sigue, aunque la obra ya no se acuerde.
    let v = ya?.v ?? 0
    while (x.gone.has(idDe(x.jobId, hoja, v, k)) && x.sueltos.has(idDe(x.jobId, hoja, v, k))) v++
    const id = idDe(x.jobId, hoja, v, k)
    if (list.some((o) => o.id === id)) { ids.push({ id, k }); continue }
    if (x.gone.has(id)) { no.add(k); continue }
    // El mismo sobrante ya se había guardado a mano: se queda ese. Desde la lista de cortes la obra sabe cuál es, y el retazo de
    // quién es. Los de antes no lo decían: se conocen por el nombre, y no vale si otra obra se llama igual o es de otro color.
    const deLista = listas.find((o) => o.kind === r.kind && mide(o, r.l, r.a)), van = list.filter((o) => libre(o) && o.kind === r.kind && mide(o, r.l, r.a))
    const mismo = deLista ? van.find((o) => o.id === deLista.id)
      : van.find((o) => o.job) ?? van.find((o) => o.esp === r.esp && mismoColor(o.color, r.color) && porNombre(o, x.title, x.otras))
    if (deLista) listas = listas.filter((o) => o !== deLista)
    if (mismo) { adopta(mismo, k); continue }
    if (deLista || yaUsado(x, hoja, no, r)) { no.add(k); continue }
    nuevos.push(id)
    list = [...list, { ...r, color: r.color.trim() || 'Sin color', from: x.title || 'Obra', job: x.jobId, hoja, id, at: x.at }]
    ids.push({ id, k })
  }
  const { yaRetazos: _y, ...job } = x.job, { no: _n, ...resto } = ya ?? {}
  return { list, nuevos, nota: { ...resto, on: true, ids, ...(no.size && { no: [...no] }) }, job: { ...job, ...(listas.length && { yaRetazos: listas }) } }
}

/** Los retazos que se guardan desde la tarjeta de material (`de` dice su hoja): entran una vez y quedan anotados en la obra. `ids`: los que entraron ahora. */
export function anotaSobras(x0: Omit<Mesa, 'viejos'>, si: OffcutDraft[], no: OffcutDraft[]): { list: Offcut[]; ids: string[]; anota: Pick<QuoteJob, 'sobras' | 'yaRetazos'> } {
  let x = x0
  const sobras = { ...x.job.sobras }, ids: string[] = []
  const hojas = new Set([...si, ...no].flatMap((o) => o.de?.hoja ?? []))
  for (const hoja of hojas) {
    const ya = sobras[hoja]
    if (ya?.on || ya?.antes) continue
    const fuera = no.flatMap((o) => (o.de?.hoja === hoja ? [o.de.k] : []))
    const rs = si.flatMap(({ de, from: _f, ...o }) => (de?.hoja === hoja ? [{ ...o, k: de.k }] : [])), sabe = conTapa(recuerda({ list: x.list, sobras, suyas: x.otras.suyas }, hoja, ya, rs), rs)
    const r = mete({ ...x, sobras }, hoja, { ...sabe, no: [...(sabe?.no ?? []), ...fuera] }, rs)
    x = { ...x, list: r.list, job: r.job }; sobras[hoja] = { ...r.nota, tarjeta: fuera }; ids.push(...r.nuevos)
  }
  return { list: x.list, ids, anota: hojas.size ? { sobras, yaRetazos: x.job.yaRetazos } : {} }
}
/**
 * Se deshizo la tarjeta de material, que había guardado `ids` (`list`: la retacera antes de quitarlos). Sus hojas pueden volver a
 * guardar todo, también lo que ahí se desmarcó, menos los que ya se usaron o borraron. Las que ya se cortaron lo guardan solas
 * en el siguiente cambio de la obra, si antes no se vuelve a llenar la tarjeta.
 */
export const sueltaSobras = (sobras: NonNullable<QuoteJob['sobras']>, ids: string[], list: Offcut[], sueltos: string[] = []): QuoteJob['sobras'] => Object.fromEntries(Object.entries(sobras).map(([k, s]) => {
  const { tarjeta, on: _o, ...r } = s
  if (!tarjeta) return [k, s]
  const suyos = (s.ids ?? []).filter((i) => ids.includes(i.id))
  if (!suyos.length && !tarjeta.length) return [k, { ...r, on: true }]
  const no = [...new Set([...(s.no ?? []).filter((x) => !tarjeta.includes(x)), ...suyos.filter((i) => !sueltos.includes(i.id) && !list.some((o) => o.id === i.id)).map((i) => i.k)])]
  return [k, { ...limpia(s, no, (s.ids ?? []).filter((i) => !suyos.includes(i))), ...(s.cortada && { cortada: true as const }) }]
}))
/** La hoja sin sus sobrantes guardados (menos `ids`, que se quedan); lo que se vuelva a guardar lleva otro id. */
const limpia = (s: SobrasHoja, no = s.no, ids: SobrasHoja['ids'] = []): SobrasHoja => ({ v: (s.v ?? 0) + 1, ...(ids.length && { ids }), ...(no?.length && { no }), ...(s.de && { de: s.de }) })
/** Hojas ya cortadas con sobrantes por guardar. */
const pendiente = (s: SobrasHoja | undefined) => !!s?.cortada && !s.on

/** El retazo escogido que es esta hoja. Primero los que ya se habían sacado de la retacera. */
function retazoDe(s: CutSheet, chosen: JobOffcut[], plan: NonNullable<Hojas['plan']>): JobOffcut | undefined {
  const kind = s.kind === 'Tablero' ? 'tablero' : 'fondo', va = chosen.filter((o) => o.kind === kind && !o.hoja && (!s.mat || plan.tablaDe(o) === tablaKey(s.mat)))
  const igual = va.filter((o) => o.l === s.l && o.a === s.a), de = igual.length ? igual : va.filter((o) => mide(o, s.l, s.a))
  return de.find((o) => o.taken) ?? de[0]
}

type Cambio = { A: Hojas; B: Hojas; nuevas: string[]; perdidas: string[] }
/** Compara la obra antes y después del cambio: qué hojas quedaron cortadas (o tenían sobrantes por guardar) y cuáles dejaron de estarlo. */
function cambian(b: Business, antes: Obra, luego: Obra): Cambio | undefined {
  // Las dos ya pasaron de corte: todo estaba cortado y así sigue.
  if (pasada(antes.job) && pasada(luego.job) && !Object.values(luego.job.sobras ?? {}).some(pendiente)) return undefined
  const A = hojasDe(antes, b), B = hojasDe(luego, b)
  const nuevas = [...B.cortadas].filter((k) => !A.cortadas.has(k) || pendiente(luego.job.sobras?.[k])), perdidas = [...A.cortadas].filter((k) => !B.cortadas.has(k))
  return nuevas.length || perdidas.length ? { A, B, nuevas, perdidas } : undefined
}

/** Dice cómo quedan la retacera y lo anotado en la obra con ese cambio. */
function cuadra(b: Business, luego: Obra, { B, nuevas, perdidas }: Cambio, otras: Vecinas, at: string): { list: Offcut[]; sueltos: string[]; job: QuoteJob; aviso: SobraAviso } {
  const sobras = { ...luego.job.sobras }, aviso: SobraAviso = { jobId: luego.id, hojas: [], guardados: 0, quitados: 0, usados: 0, nuevos: [] }
  let list = listOffcuts(b), job = luego.job, chosen = job.useOffcuts ?? []
  const gone = new Set(b.offcutsGone), sueltos = new Set(b.offcutsSueltos), ocupados = new Set([...otras.ocupados, ...escogidos(job)])
  // La misma hoja con otra clave: al corregir las piezas la obra pasó a llevar varios tableros.
  const corta = (k: string) => `${k[0]}${k.slice(k.lastIndexOf('|'))}`
  for (const k of [...nuevas]) {
    const at = perdidas.findIndex((p) => corta(p) === corta(k) && !B.todas.has(p))
    if (at < 0) continue
    const [p] = perdidas.splice(at, 1)
    if (sobras[p]) { sobras[k] = sobras[p]; delete sobras[p]; chosen = chosen.map((o) => (o.hoja === p ? { ...o, hoja: k } : o)) }
    else sobras[k] = { antes: true }
    if (!pendiente(sobras[k])) nuevas.splice(nuevas.indexOf(k), 1)
  }
  for (const k of perdidas) {
    const s = sobras[k]?.antes ? sobras[k] : recuerda({ list, sobras, suyas: otras.suyas }, k, sobras[k]).ya
    // Se cortó antes de que se guardaran solos: por más veces que se quite y se ponga la marca, no se guarda.
    if (!s || s.antes) { sobras[k] = { antes: true }; continue }
    const no = new Set(s.no), quedan: NonNullable<SobrasHoja['ids']> = []
    for (const i of s.ids ?? []) {
      // El que ya no está se usó, salvo que hubiera salido por quitar la marca: la obra regresó a una copia de cuando estaba cortada.
      if (!list.some((o) => o.id === i.id)) { if (!sueltos.has(i.id)) no.add(i.k); continue }
      // El guardado a mano y el que alguna obra (esta u otra) ya escogió se quedan, y la hoja los reconoce si se vuelve a cortar.
      if (i.mio || ocupados.has(i.id)) { quedan.push(i); continue }
      list = list.filter((o) => o.id !== i.id); sueltos.add(i.id); aviso.quitados++
    }
    if (s.de) {
      // El retazo que se había cortado regresa, con otro id para que los demás teléfonos no lo den por usado.
      let n = s.v ?? 0
      const otro = () => hashId(`${s.de!.id}|${luego.id}|${k}|${n}`)
      while (gone.has(otro())) n++
      const vuelve: Offcut = { ...s.de, id: otro(), junta: true }
      list = [...list.filter((o) => o.id !== vuelve.id), vuelve]
      chosen = chosen.map((o) => { if (o.hoja !== k) return o; const { hoja: _h, taken: _t, ...r } = o; return { ...r, id: vuelve.id } })
    } else chosen = chosen.map((o) => { if (o.hoja !== k) return o; const { hoja: _h, ...r } = o; return r })
    const { de: _d, ...suelta } = limpia(s, [...no], quedan)
    sobras[k] = { ...suelta, ...(s.tarjeta && { tarjeta: s.tarjeta }) }
    aviso.hojas.push(k)
  }
  // La tarjeta de material de antes guardó los sobrantes de todas las hojas sin anotar de cuál eran.
  const viejos = job.materialUse?.offcutIds.length && !job.materialUse.porHoja ? new Set(job.materialUse.offcutIds) : undefined
  for (const k of nuevas) {
    const s = B.todas.get(k)!, plan = B.plan!
    let ya: SobrasHoja | undefined = sobras[k]
    if (ya?.antes) continue
    const fondo = s.kind !== 'Tablero', suyo = s.offcut ? chosen.find((o) => o.hoja === k) ?? retazoDe(s, chosen, plan) : undefined
    const sale = suyo?.id && !suyo.taken ? list.find((o) => o.id === suyo.id) : undefined, de = sale ?? ya?.de
    if (suyo) { const mat = plan.tablaDe(suyo); chosen = chosen.map((o) => (o === suyo ? { ...o, ...(mat && { mat }), ...(o.id && { taken: true }), hoja: k } : o)) }
    if (sale) { list = list.filter((o) => o !== sale); aviso.usados++ }
    const rs = clavesDe(restosDe(s, !!(suyo?.veta ?? de?.veta) && s.l === suyo?.l))
    ya = conTapa(recuerda({ list, sobras, suyas: otras.suyas, todas: B.todas }, k, ya, rs), rs)
    const color = !rs.length ? '' : de?.color || suyo?.color || luego.hojas?.get(k)?.color || colorDeHoja(b, luego.q, luego.job, s, plan.sheets.flatMap((x) => x.mat ?? []))
    const esp = de?.esp ?? luego.hojas?.get(k)?.esp ?? (fondo ? 3 : (s.mat?.esp ?? plan.gruesos[0]))
    // Los que la tarjeta guardó de más (cambiaron las piezas antes de cortar) salen.
    const sobran = (ya?.ids ?? []).filter((i) => !rs.some((r) => r.k === i.k)), fuera = new Set(viejos ? [] : sobran.filter((i) => !i.mio && !ocupados.has(i.id)).map((i) => i.id))
    list = list.filter((o) => !fuera.has(o.id)); for (const i of fuera) sueltos.add(i)
    const r = mete({ jobId: luego.id, title: luego.title, job, list, gone, sueltos, otras, at, sobras, viejos }, k, ya && { ...ya, ids: (ya.ids ?? []).filter((i) => !sobran.includes(i)) }, rs.map((x) => ({ ...x, esp, color, kind: fondo ? 'fondo' as const : 'tablero' as const, sheet: s.index })))
    list = r.list; job = r.job; aviso.guardados += r.nuevos.length; aviso.nuevos.push(...r.nuevos)
    sobras[k] = { ...r.nota, cortada: true, ...(viejos && { tarjeta: r.nota.tarjeta ?? [] }), ...(sale && { de: sale }) }
    aviso.hojas.push(k)
  }
  return { list, sueltos: [...sueltos], aviso, job: { ...job, sobras, ...(chosen.length && { useOffcuts: chosen }) } }
}

/**
 * Los sobrantes que todavía van a entrar solos cuando se corte lo que le falta a la obra de esa cotización, justo como van a
 * entrar: ni los de hojas ya cortadas ni los que ya están guardados o se usaron. Nulo si no es obra.
 */
export async function porSobrar(q: Pick<Quote, 'id' | 'transactionId'>): Promise<Offcut[] | null> {
  const o = (await obraDe(q.id)) ?? (q.transactionId ? await obraDe(q.transactionId) : undefined), b = o && (await db.business.get(o.businessId))
  if (!o || !b) return null
  if (pasada(o.job)) return []
  const otras = await vecinas(b.id, o.id, o.title)
  try {
    const { cortadas } = hojasDe(o, b), plan = cutPlan(o.q, b, o.job, o.hint), B: Hojas = { plan, cortadas, todas: new Map(plan.sheets.map((s) => [claveHoja(s), s])) }
    const { list, aviso } = cuadra(b, o, { A: B, B, nuevas: [...B.todas].flatMap(([k, s]) => (s.steps.length && !cortadas.has(k) ? [k] : [])), perdidas: [] }, otras, '')
    return list.filter((x) => aviso.nuevos.includes(x.id))
  } catch { return [] }
}

/** Guarda la retacera. Si lo único sin subir del negocio son estos retazos, queda dicho: así un precio cambiado en otro teléfono no se pierde. */
async function guarda(b: Business, list: Offcut[], at: string, sueltos: string[] = []) {
  const sinSubir = await db.outbox.where({ tbl: 'business', rowId: b.id }).count()
  const { retazosAt } = b, solo = !sinSubir || (!!retazosAt && retazosAt === b.updatedAt)
  await db.business.update(b.id, { ...conSalidas(b, list, sueltos), updatedAt: at, retazosAt: solo ? at : undefined })
}

/**
 * Hace un cambio de la obra (marcas, etapa o piezas) y, en la misma transacción, guarda los sobrantes de las hojas que con eso
 * quedaron cortadas y quita los de las que dejaron de estarlo. Solo cuenta lo que cambia: una obra que ya iba adelantada no
 * vacía sus sobrantes de antes. `retazos`: los que la lista de cortes ya había guardado a mano.
 */
export async function conSobrantes(id: string, cambio: () => Promise<void>, retazos?: string[], suelto?: DeLista): Promise<SobraAviso | undefined> {
  const aviso = await db.transaction('rw', [db.business, db.quote, db.txn, db.quoteItem, db.outbox, ...(suelto ? [db.doc] : [])], async () => {
    const antes = await obraDe(id)
    await cambio()
    const deSuelto = antes && suelto ? await pasaDeLista(id, suelto) : []
    if (antes && (retazos?.length || deSuelto.length)) await apunta(id, antes.businessId, [...(retazos ?? []), ...deSuelto])
    const luego = antes && (await obraDe(id)), b = luego && (await db.business.get(luego.businessId))
    if (!antes || !luego || !b) return undefined
    const at = new Date().toISOString()
    let c: Cambio | undefined, r: ReturnType<typeof cuadra>
    // Unas medidas fuera de rango no deben impedir marcar la pieza.
    try { c = cambian(b, antes, luego) } catch { return undefined }
    if (!c) return undefined
    const otras = await vecinas(b.id, luego.id, luego.title)
    try { r = cuadra(b, luego, c, otras, at) } catch { return undefined }
    const { sobras, useOffcuts, yaRetazos } = r.job
    const habia = b.offcuts ?? []
    if (r.list.length !== habia.length || r.list.some((o) => !habia.includes(o))) await guarda(b, r.list, at, r.sueltos)
    await mutateJob(id, ({ yaRetazos: _y, ...j }) => ({ ...j, sobras, ...(useOffcuts && { useOffcuts }), ...(yaRetazos && { yaRetazos }) }))
    return r.aviso.guardados + r.aviso.quitados + r.aviso.usados ? r.aviso : undefined
  })
  if (aviso) avisaSobrantes(aviso)
  return aviso
}

/** `fuera`: los que la lista ya había guardado y se cambiaron por estos. Cada retazo dice de qué obra es, por si la obra lo olvida. */
async function apunta(id: string, businessId: string, retazos: string[], fuera: string[] = []) {
  const b = await db.business.get(businessId), list = listOffcuts(b ?? {}), son = list.filter((o) => retazos.includes(o.id) && !o.hoja)
  if (!b || !(son.length || fuera.length)) return
  // La lista estaba ligada a otra obra: esa ya no los espera.
  for (const otra of new Set(son.flatMap((o) => (o.job && o.job !== id ? [o.job] : [])))) await olvida(otra, son.map((o) => o.id))
  if (son.some((o) => o.job !== id)) await guarda(b, list.map((o) => (son.includes(o) ? { ...o, job: id } : o)), new Date().toISOString())
  await mutateJob(id, (j) => ({ ...j, yaRetazos: [...(j.yaRetazos ?? []).filter((x) => !son.some((o) => o.id === x.id) && !fuera.includes(x.id)), ...son.map(({ id: i, l, a, kind }) => ({ id: i, l, a, kind }))] }))
}
async function olvida(id: string, retazos: string[]) {
  if ((await obraDe(id))?.job.yaRetazos?.some((o) => retazos.includes(o.id))) await mutateJob(id, (j) => ({ ...j, yaRetazos: j.yaRetazos?.filter((o) => !retazos.includes(o.id)) }))
}
/** Anota en la obra los retazos que se guardaron a mano desde la lista de cortes, para no guardarlos otra vez al cortar. */
export const apuntaRetazos = (jobId: string, businessId: string, ids: string[]): Promise<void> => db.transaction('rw', [db.business, db.quote, db.txn, db.quoteItem, db.outbox], () => apunta(jobId, businessId, ids))

/**
 * «Guardar retazos» de la lista de cortes: cambia los que esa lista ya había guardado (`antes`) por los de ahora, sin repetir ni
 * quitar los que una obra ya hizo suyos al cortarse. `jobId`: la obra a la que está ligada. `ids`: los que quedan de la lista.
 */
export async function guardaDeLista(businessId: string, jobId: string | undefined, drafts: OffcutDraft[], antes: string[] = [], /** El despiece suelto, si no es de una obra: lo que ya guardaron sus hojas no se repite. */ lista?: Pick<Suelto, 'id' | 'sobras' | 'usados'>): Promise<{ nuevos: Offcut[]; ids: string[] }> {
  return db.transaction('rw', [db.business, db.quote, db.txn, db.quoteItem, db.outbox, db.doc], async () => {
    const o = (jobId ? await obraDe(jobId) : undefined) ?? (lista && { id: lista.id, job: comoObra(lista) }), suyas = o ? (await vecinas(businessId, o.id)).suyas : new Set<string>(), list = listOffcuts((await db.business.get(businessId)) ?? {})
    const anotados = new Set(Object.values(o?.job.sobras ?? {}).flatMap((s) => (s.ids ?? []).map((i) => i.id))), quedan = list.filter((x) => x.hoja && antes.includes(x.id)).map((x) => x.id)
    const suelto = lista && !(o && 'businessId' in o) ? await filaDe(lista.id) : undefined
    // Los que este despiece ya había guardado y se usaron o se borraron.
    const idos = (suelto?.data.yaRetazos ?? []).filter((x) => !list.some((y) => y.id === x.id)), usados = [...idos]
    // Los que ya están: los de una hoja cortada que la obra no recuerda y los que otra lista de esta obra ya guardó.
    const hay = list.filter((x) => !anotados.has(x.id) && (x.hoja ? antes.includes(x.id) || suyas.has(x.job ?? '') : !antes.includes(x.id) && suyas.has(x.job ?? '')))
    const faltan = sinGuardados(drafts, o?.job, (d) => d.kind).filter((d) => {
      const i = hay.findIndex((x) => x.kind === d.kind && mide(x, Math.floor(d.l), Math.floor(d.a)))
      if (i < 0) return true
      quedan.push(...hay.splice(i, 1).map((x) => x.id))
      return false
    }).filter((d) => { const i = usados.findIndex((x) => x.kind === d.kind && mide(x, Math.floor(d.l), Math.floor(d.a))); if (i >= 0) usados.splice(i, 1); return i < 0 })
    const salen = list.filter((x) => antes.includes(x.id) && !x.hoja)
    const nuevos = await saveOffcuts(businessId, faltan, antes)
    for (const otra of new Set(salen.flatMap((x) => (x.job && x.job !== o?.id ? [x.job] : [])))) await olvida(otra, antes)
    const ids = [...new Set([...quedan, ...nuevos.map((x) => x.id)])]
    if (suelto) {
      // El despiece anota sus medidas, como la obra: el que después se use o se borre no regresa al cortar su hoja.
      const son = listOffcuts((await db.business.get(businessId)) ?? {}).filter((x) => ids.includes(x.id) && !x.hoja).map(({ id, l, a, kind }) => ({ id, l, a, kind }))
      await db.doc.update(suelto.id, { data: { ...suelto.data, yaRetazos: [...idos, ...son] }, updatedAt: new Date().toISOString() })
    }
    if (o && 'businessId' in o) await apunta(o.id, businessId, nuevos.map((x) => x.id), antes)
    return { nuevos, ids }
  })
}

/** De unos sobrantes por guardar, los que la obra no ha guardado ya. */
export function sinGuardados<T extends { l: number; a: number }>(drafts: T[], job: QuoteJob | undefined, kind: (d: T) => Offcut['kind']): T[] {
  const ya = Object.entries(job?.sobras ?? {}).flatMap(([h, s]) => [...(s.ids ?? []).map((i) => i.k), ...(s.no ?? [])].map((k) => { const [l, a] = k.split('.')[0].split('x').map(Number); return { l, a, kind: h[0] === 't' ? 'tablero' : 'fondo' } }))
  return drafts.filter((d) => { const i = ya.findIndex((o) => o.kind === kind(d) && mide(o, Math.floor(d.l), Math.floor(d.a))); if (i >= 0) ya.splice(i, 1); return i < 0 })
}

/** «Deshacer» del aviso: esos sobrantes (`solo`, los que dijo el aviso) salen de la retacera y ya no regresan solos. Los guardados a mano se quedan. Las piezas siguen marcadas. */
export async function deshacerSobrantes(id: string, hojas: string[], solo?: string[]): Promise<number> {
  return db.transaction('rw', [db.business, db.quote, db.txn, db.quoteItem, db.outbox, db.doc], async () => {
    const deObra = await obraDe(id), fila = deObra ? undefined : await filaDe(id), o = deObra ?? (fila && { id, businessId: fila.businessId, job: comoObra(fila.data) }), b = o && (await db.business.get(o.businessId))
    if (!o || !b) return 0
    const { ocupados } = await vecinas(b.id, o.id), suyos = escogidos(o.job), sobras = { ...o.job.sobras }, fuera = new Set<string>()
    for (const h of hojas) {
      const s = sobras[h]
      if (!s?.ids?.length) continue
      for (const i of s.ids) if (!i.mio && !ocupados.has(i.id) && !suyos.includes(i.id) && (!solo || solo.includes(i.id))) fuera.add(i.id)
      sobras[h] = { ...s, ids: s.ids.filter((i) => !fuera.has(i.id)), no: [...new Set([...(s.no ?? []), ...s.ids.filter((i) => fuera.has(i.id)).map((i) => i.k)])] }
    }
    const list = listOffcuts(b), quedan = list.filter((x) => !fuera.has(x.id))
    if (quedan.length !== list.length) await guarda(b, quedan, new Date().toISOString())
    if (fila) await db.doc.update(fila.id, { data: { ...fila.data, sobras }, updatedAt: new Date().toISOString() })
    else await mutateJob(id, (j) => ({ ...j, sobras }))
    return list.length - quedan.length
  })
}

// ── Despieces sueltos (sin obra) ────────────────────────────────────────────────────────────────────────────────────
/** Lo que un despiece anota de sus sobrantes, igual que una obra. `usados`: los de la retacera que lleva en sus hojas. `retazos`: los que guardó a mano. */
export type Suelto = Pick<CutProject, 'id'> & { sobras?: QuoteJob['sobras']; usados?: JobOffcut[]; retazos?: string[]; /** De esos, los que todavía no son de una hoja cortada, con su medida: así se sabe cuál falta porque ya se usó. */ yaRetazos?: QuoteJob['yaRetazos']; obra?: string }
/** En un despiece cada material es su propio tablero, aunque se llamen igual. */
export const matSuelto = (materialId: string): Tabla => ({ t: materialId, esp: 0 })
export const tablaSuelta = (materialId: string) => tablaKey(matSuelto(materialId))
/** Una hoja a la que ya se le cortó algo. `completa`: ya no le falta ninguna pieza. */
export type HojaSuelta = { k: string; completa: boolean; hoja: CutSheet; color: string; esp: number }
/** El despiece suelto que se guarda en una obra. `hojas`: las que ya se cortaron, con su clave allá y su dibujo. */
export type DeLista = { id: string; hojas: { k: string; hoja: Pick<CutSheet, 'l' | 'a' | 'steps'>; /** La clave de su tablero en la obra. */ mat?: string }[] }
const comoObra = (l: Pick<Suelto, 'sobras' | 'usados'>): QuoteJob => ({ stage: 'corte', sobras: l.sobras, ...(l.usados?.length && { useOffcuts: l.usados }) }) as QuoteJob
/** La fila del despiece guardado; si se borró y se recuperó, la de su copia. */
export async function filaDe(id: string) {
  let d = await db.doc.get(id)
  if (d?.deletedAt) {
    const todas = await db.doc.where({ businessId: d.businessId, kind: 'cutProject' }).toArray()
    for (let n = 0; d?.deletedAt && n < 50; n++) { const de: string = d.id; d = todas.find((x) => x.restoredFrom === de && !x.deletedAt) ?? todas.find((x) => x.restoredFrom === de) }
  }
  return d && !d.deletedAt && d.kind === 'cutProject' ? { ...d, data: d.data as Suelto & { updatedAt?: string } & Record<string, unknown> } : undefined
}

/** Lo que el despiece guardado tiene anotado. */
export const despieceDe = async <T extends Suelto = Suelto>(id: string): Promise<T | undefined> => { const f = await filaDe(id); return f && ({ ...f.data, id: f.id } as unknown as T) }

/**
 * Los sobrantes de un despiece suelto, con las mismas reglas que una obra. Compara lo que ya tenía anotado con sus hojas de
 * ahora: la que se completó guarda los suyos y la que dejó de estarlo los saca. Va dentro de la transacción de quien guarda el
 * despiece. Nada si no cambió ninguna hoja.
 */
export async function cuadraLista(businessId: string, l: Suelto & { title: string }, hojas: HojaSuelta[]): Promise<(Pick<Suelto, 'sobras' | 'usados' | 'yaRetazos'> & { aviso: SobraAviso }) | undefined> {
  const sobras = l.sobras ?? {}, van = hojas.filter((h) => h.completa), listas = new Set(van.map((h) => h.k))
  const nuevas = van.filter((h) => !sobras[h.k]?.on && !sobras[h.k]?.antes).map((h) => h.k), perdidas = Object.keys(sobras).filter((k) => sobras[k].on && !listas.has(k))
  const b = nuevas.length || perdidas.length ? await db.business.get(businessId) : undefined
  if (!b) return undefined
  const ya = l.yaRetazos ?? [], a_mano = [...ya, ...listOffcuts(b).filter((o) => l.retazos?.includes(o.id) && !o.hoja && !ya.some((x) => x.id === o.id)).map(({ id, l: x, a, kind }) => ({ id, l: x, a, kind }))]
  const luego: Obra = { id: l.id, businessId, title: l.title, hint: '', hojas: new Map(hojas.map((h) => [h.k, h])), job: { ...comoObra(l), ...(a_mano.length && { yaRetazos: a_mano }) } }
  // Las hojas que ya no están cortadas siguen siendo suyas: ninguna otra toma lo que dejaron.
  const nada: CutSheet = { kind: 'Tablero', index: 0, l: 0, a: 0, usedPct: 0, steps: [], cuts: [], sections: [] }
  const B: Hojas = { todas: new Map([...Object.keys(sobras).map((k) => [k, nada] as const), ...hojas.map((h) => [h.k, h.hoja] as const)]), cortadas: listas, plan: { sheets: hojas.map((h) => h.hoja), tablaDe: (o) => o.mat, gruesos: [hojas[0]?.esp ?? 15] } }
  const at = new Date().toISOString(), r = cuadra(b, luego, { A: B, B, nuevas, perdidas }, await vecinas(businessId, l.id, l.title), at), habia = b.offcuts ?? []
  if (r.list.length !== habia.length || r.list.some((o) => !habia.includes(o))) await guarda(b, r.list, at, r.sueltos)
  return { sobras: r.job.sobras, usados: r.job.useOffcuts, yaRetazos: r.job.yaRetazos ?? [], aviso: r.aviso }
}

const dibujo = (s: Pick<CutSheet, 'l' | 'a' | 'steps'>) => `${s.l}x${s.a}:${s.steps.map((p) => [p.x, p.y, p.w, p.h].map((n) => Math.round(n)).join()).sort().join(';')}`
/**
 * El despiece se guardó en la obra: lo que dejaron sus hojas pasa a la obra tal cual, así al quedar cortadas allá no se guarda
 * otra vez ni regresa lo que ya se usó. Regresa los retazos de las hojas que la obra acomodó de otro modo, para que los
 * reconozca por su medida.
 */
async function pasaDeLista(jobId: string, d: DeLista): Promise<string[]> {
  const fila = await filaDe(d.id), o = await obraDe(jobId), b = o && (await db.business.get(o.businessId))
  if (!fila || !o || !b) return []
  const suyas = fila.data.sobras ?? {}, { todas, cortadas } = hojasDe(o, b), libres = [...todas], sobras = { ...o.job.sobras }, sueltos: string[] = []
  const habia = listOffcuts(b), apartados = new Set([...(await vecinas(b.id, jobId)).ocupados, ...escogidos(o.job)]), ya = (s: SobrasHoja) => !!(s.on || s.antes)
  let list = habia, usa = o.job.useOffcuts
  // Primero las cortadas: con hojas iguales, cada una se queda con una que allá también lo esté.
  for (const [k, s] of Object.entries(suyas).sort(([, x], [, y]) => Number(ya(y)) - Number(ya(x)))) {
    const h = d.hojas.find((x) => x.k === k), ids = (s.ids ?? []).map((i) => i.id)
    let at = -1, mejor = -1
    if (h) for (const [i, [c, x]] of libres.entries()) {
      if (c[0] !== k[0] || !!x.offcut !== /\|r\d+[a-z]?$/.test(k) || dibujo(x) !== dibujo(h.hoja)) continue
      const va = (cortadas.has(c) === ya(s) ? 2 : 0) + (h.mat && x.mat && tablaKey(x.mat) === h.mat ? 1 : 0)
      if (va > mejor) { at = i; mejor = va }
    }
    if (at < 0) {
      list = list.map((x) => { if (!ids.includes(x.id)) return x; const { hoja: _h, ...r } = x; sueltos.push(x.id); return r })
      continue
    }
    const [[suya]] = libres.splice(at, 1), alla = sobras[suya]
    if (alla?.antes || (alla && s.antes)) continue
    if (alla) { const r = unaSola(alla, s, list, apartados); list = r.list; sobras[suya] = r.nota }
    else { const { on: _o, cortada: _c, tarjeta: _t, ...queda } = s; sobras[suya] = queda }
    const suyos = new Set(sobras[suya].ids?.map((i) => i.id))
    list = list.map((x) => (ids.includes(x.id) && suyos.has(x.id) ? { ...x, job: jobId, hoja: suya } : x))
    // El retazo que se cortó ya salió: la obra lo sabe, para regresarlo si se quita la marca.
    if (s.de && suya.includes('|r')) { let ya = false; usa = usa?.map((x) => { if (ya || x.taken || x.hoja || !mide(x, s.de!.l, s.de!.a)) return x; ya = true; return { ...x, id: s.de!.id, taken: true, hoja: suya } }) }
  }
  if (list.length !== habia.length || list.some((x, i) => x !== habia[i])) await guarda(b, list, new Date().toISOString())
  // Los que se guardaron a mano y ya se usaron: la obra tampoco los vuelve a guardar.
  const idos = (fila.data.yaRetazos ?? []).filter((x) => !list.some((y) => y.id === x.id))
  await mutateJob(jobId, (j) => ({ ...j, sobras, ...(usa && { useOffcuts: usa }), ...(idos.length && { yaRetazos: [...(j.yaRetazos ?? []).filter((x) => !idos.some((y) => y.id === x.id)), ...idos] }) }))
  // Desde aquí la obra lleva la cuenta.
  await db.doc.update(fila.id, { data: { ...fila.data, obra: jobId, sobras: Object.fromEntries(Object.keys(suyas).map((k) => [k, { antes: true as const }])) }, updatedAt: new Date().toISOString() })
  return sueltos
}
/** La misma hoja se marcó en la obra y en el despiece: cada sobrante es uno solo. Queda el de la obra, salvo que el otro sea guardado a mano o ya esté escogido; el que en alguno de los dos ya se usó, sale. */
function unaSola(alla: SobrasHoja, s: SobrasHoja, list: Offcut[], apartados: Set<string>): { nota: SobrasHoja; list: Offcut[] } {
  const ids = [...(alla.ids ?? [])], no = new Set(alla.no), fuera = new Set<string>()
  const esta = (id: string) => list.some((o) => o.id === id), libre = (i: { id: string; mio?: true }) => !i.mio && !apartados.has(i.id)
  const usado = (k: string) => {
    const at = ids.findIndex((i) => i.k === k)
    if (at >= 0 && esta(ids[at].id)) { if (!libre(ids[at])) return; fuera.add(ids[at].id) }
    if (at >= 0) ids.splice(at, 1)
    no.add(k)
  }
  for (const k of s.no ?? []) usado(k)
  for (const i of s.ids ?? []) {
    const at = ids.findIndex((x) => x.k === i.k)
    if (at >= 0 && ids[at].id === i.id) continue
    if (!esta(i.id)) usado(i.k)
    else if (at < 0 && !no.has(i.k)) ids.push(i)
    else if (libre(i)) fuera.add(i.id)
    else if (at >= 0 && esta(ids[at].id) && libre(ids[at])) { fuera.add(ids[at].id); ids[at] = i }
  }
  const { no: _n, ...resto } = alla
  return { nota: { ...resto, ids, ...(no.size && { no: [...no] }), ...(!alla.de && s.de && { de: s.de }) }, list: list.filter((o) => !fuera.has(o.id)) }
}

/** «Ya los corté»: esos retazos salen de la retacera y la obra lo anota, todo o nada. */
export async function sacaRetazos(id: string, businessId: string, son: { id: string; mat?: string }[]): Promise<void> {
  await db.transaction('rw', [db.business, db.quote, db.txn, db.outbox], async () => {
    const b = await db.business.get(businessId)
    if (!b) throw new Error('Negocio no encontrado')
    await guarda(b, listOffcuts(b).filter((o) => !son.some((x) => x.id === o.id)), new Date().toISOString())
    await mutateJob(id, (j) => ({ ...j, useOffcuts: j.useOffcuts?.map((o) => { const x = !o.taken && son.find((y) => y.id === o.id); return x ? { ...o, ...(x.mat && { mat: x.mat }), taken: true } : o }) }))
  })
}

// ── Aprovechar los retazos guardados ────────────────────────────────────────────────────────────────────────────────
/** Cuántos retazos se prueban como mucho (los más grandes): cada prueba acomoda toda la obra. */
const MAX_PRUEBA = 12
export type Sirven = { picks: JobOffcut[]; piezas: number }
/**
 * Los retazos guardados que le sirven a la obra: del mismo tipo, grosor y color (si no se sabe el color, ninguno), con la veta
 * ya dicha si hace falta, que ninguna otra obra abierta tenga escogidos y en los que de veras cae alguna pieza sin gastar más
 * hojas ni mover las que ya se empezaron.
 */
export function retazosQueSirven(b: Business, o: { quote?: Quote; job: QuoteJob; hint?: string; title: string }, ocupados: Set<string>): Sirven {
  const nada: Sirven = { picks: [], piezas: 0 }, { job, quote: q } = o, hint = o.hint ?? o.title, chosen = job.useOffcuts ?? []
  // Una obra de antes, empezada sin acomodo guardado, se movería completa.
  if (pasada(job) || (hasMarks(job) && !job.sheetPlan)) return nada
  const stock = listOffcuts(b).filter((x) => !ocupados.has(x.id) && !chosen.some((c) => c.id === x.id) && colorLimpio(x.color))
  if (!stock.length) return nada
  const data = shopData(q, b, job, hint)
  if (!data.pieces.length) return nada
  const tabs = tablerosDe(data.pieces.filter((p) => p.q > 0)), varios = tabs.length > 1, hoy = cutPlan(q, b, job, hint), mats = tabs.flatMap((t) => t.mat ?? [])
  const empezada = (s: CutSheet) => s.steps.some((p) => stateOf(job, p.no) >= 1)
  const libres = hoy.sheets.filter((s) => !s.offcut && !empezada(s))
  const cabe = (x: Offcut, ss: CutSheet[]) => ss.some((s) => s.steps.some((p) => Math.max(p.l, p.a) <= Math.max(x.l, x.a) && Math.min(p.l, p.a) <= Math.min(x.l, x.a)))
  const grupos = [
    ...tabs.map((t) => ({ kind: 'tablero' as const, esp: t.mat?.esp ?? hoy.gruesos[0], mat: varios ? t.key : undefined, color: colorDeHoja(b, q, job, { kind: 'Tablero', mat: t.mat }, mats), hojas: libres.filter((s) => s.kind === 'Tablero' && (!varios || tablaKey(s.mat) === t.key)) })),
    { kind: 'fondo' as const, esp: 3, mat: undefined, color: colorDeHoja(b, q, job, { kind: 'Fondo 3 mm' }), hojas: libres.filter((s) => s.kind !== 'Tablero') },
  ].filter((g) => g.color && g.hojas.length)
  const cand = stock.flatMap((x): JobOffcut[] => {
    const van = grupos.filter((g) => g.kind === x.kind && g.esp === x.esp && colorStem(colorLimpio(g.color)) === colorStem(colorLimpio(x.color)) && cabe(x, g.hojas))
    if (van.length !== 1) return []
    const c: JobOffcut = { id: x.id, l: x.l, a: x.a, kind: x.kind, color: x.color, ...(x.veta && { veta: x.veta }), ...(van[0].mat && { mat: van[0].mat }) }
    return !sabeVeta(x) && hoy.dudaVeta(c) ? [] : [c]
  }).sort((x, y) => y.l * y.a - x.l * x.a).slice(0, MAX_PRUEBA)
  const enteras = (p: typeof hoy) => p.sheets.filter((s) => !s.offcut).length, lugar = (s: CutSheet) => s.steps.map((p) => [p.no, p.x, p.y, p.w, p.h].join()).sort().join(';')
  const quietas = hoy.sheets.filter(empezada)
  for (let picks = cand, i = 0; picks.length && i < 5; i++) {
    const p = cutPlan(q, b, { ...job, useOffcuts: [...chosen, ...picks] }, hint), claves = new Map(p.sheets.map((s) => [claveHoja(s), s]))
    if (enteras(p) > enteras(hoy) || p.tooBig.length > hoy.tooBig.length || quietas.some((s) => { const x = claves.get(claveHoja(s)); return !x || lugar(x) !== lugar(s) })) return nada
    // Las hojas de retazo se reparten: primero a los que la obra ya tenía escogidos.
    const quedan = [...chosen.filter((c) => !c.hoja), ...picks], usados = new Map<JobOffcut, number>()
    for (const s of p.sheets) {
      if (!s.offcut || !s.steps.length || chosen.some((c) => c.hoja === claveHoja(s))) continue
      const at = quedan.findIndex((c) => (c.kind === 'tablero') === (s.kind === 'Tablero') && mide(c, s.l, s.a) && (!s.mat || !c.mat || c.mat === tablaKey(s.mat)))
      if (at >= 0) usados.set(quedan.splice(at, 1)[0], s.steps.length)
    }
    const van = picks.filter((c) => usados.has(c))
    if (van.length === picks.length) return { picks: van, piezas: van.reduce((t, c) => t + usados.get(c)!, 0) }
    picks = van
  }
  return nada
}
/** Los que son de esta misma obra (o parecen serlo): a ella no se le ofrecen, son lo que sobra de sus propias hojas. */
export async function retazosPropios(businessId: string, id: string): Promise<Set<string>> {
  const o = await obraDe(id)
  if (!o) return new Set(Object.values((await despieceDe(id))?.sobras ?? {}).flatMap((s) => (s.ids ?? []).map((i) => i.id)))
  const v = await vecinas(businessId, o.id, o.title), suyos = new Set([...(o.job.yaRetazos ?? []).map((x) => x.id), ...(o.job.materialUse?.offcutIds ?? [])])
  return new Set(listOffcuts((await db.business.get(businessId)) ?? {}).filter((x) => (x.job ? v.suyas.has(x.job) : suyos.has(x.id) || porNombre(x, o.title, v))).map((x) => x.id))
}
/** Los que no se le ofrecen a la obra: los que otra abierta ya tiene escogidos y los suyos. */
export const retazosApartados = async (businessId: string, menos: string) => new Set([...(await vecinas(businessId, menos)).ocupados, ...(await retazosPropios(businessId, menos))])

/** Escoge para la obra los retazos que le sirven, revisando en ese momento que sigan guardados y que otra obra no los haya tomado. */
export async function usarRetazos(id: string, businessId: string, picks: JobOffcut[]): Promise<number> {
  return db.transaction('rw', db.business, db.quote, db.txn, db.quoteItem, async () => {
    const hay = new Set(listOffcuts((await db.business.get(businessId)) ?? {}).map((o) => o.id)), ocupados = await retazosApartados(businessId, id)
    let van = 0
    await mutateJob(id, (j) => {
      const suyos = j.useOffcuts ?? [], mas = pasada(j) ? [] : picks.filter((p) => p.id && hay.has(p.id) && !ocupados.has(p.id) && !suyos.some((c) => c.id === p.id))
      van = mas.length
      return mas.length ? { ...j, useOffcuts: [...suyos, ...mas] } : j
    })
    return van
  })
}
