// Retacera (pedacera): los sobrantes de cada hoja que deja un mueble, con su color y grosor, y la revisión de si un
// proyecto nuevo sale con lo que hay guardado. Medidas en mm.
import { db } from './db'
import type { Business, Offcut } from './types'

/** Un sobrante cuenta como retazo si mide al menos esto (mm): sirve para costados chicos, repisas o frentes de cajón. */
export const MIN_SHORT = 150
export const MIN_LONG = 300

export type Rect = { w: number; h: number }
/** `de`: de qué hoja de la obra es y cuál de sus sobrantes (ver sobrantes.ts). */
export type OffcutDraft = Omit<Offcut, 'id' | 'at'> & { de?: { hoja: string; k: string } }
export type NeedPiece = { n: string; l: number; a: number; q: number; /** El largo va como se escribió (con la veta), aunque el ancho sea mayor. */ fiel?: true }

/** Los huecos libres de una hoja que valen la pena como retazo, de mayor a menor. El largo es el lado mayor; si la hoja lleva veta (`conVeta`), el que corre con ella. */
export function usableRests(free: Rect[], conVeta = false): { l: number; a: number; veta?: true }[] {
  return free
    .map((f) => (conVeta ? { l: Math.floor(f.w), a: Math.floor(f.h), veta: true as const } : { l: Math.floor(Math.max(f.w, f.h)), a: Math.floor(Math.min(f.w, f.h)) }))
    .filter((r) => Math.min(r.l, r.a) >= MIN_SHORT && Math.max(r.l, r.a) >= MIN_LONG)
    .sort((x, y) => y.l * y.a - x.l * x.a)
}

export const listOffcuts = (b: { offcuts?: Offcut[] }): Offcut[] => (b.offcuts ?? []).filter((o) => Number.isFinite(o.l) && Number.isFinite(o.esp))

/** ¿Se sabe por dónde corre la veta del retazo? En uno cuadrado da lo mismo. */
export const sabeVeta = (o: { l: number; a: number; veta?: true }) => !!o.veta || o.l === o.a
/** El retazo con su veta ya dicha: por su lado largo o por el corto. */
export const conSuVeta = <T extends { l: number; a: number }>(o: T, porLargo: boolean): T & { veta: true } => ({ ...o, l: porLargo ? Math.max(o.l, o.a) : Math.min(o.l, o.a), a: porLargo ? Math.min(o.l, o.a) : Math.max(o.l, o.a), veta: true })

/** Color sin acentos, mayúsculas ni género: «Blanco» y «blanca» son el mismo. */
export const colorStem = (s: string) => s.trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[oa]\b/g, '')
/** El color de un retazo sin el tipo de tablero ni su grueso: «Melamina Blanco 15 mm» → «Blanco». Vacío si no dice color. */
export function colorLimpio(s: string): string {
  const c = s.replace(/\d+([.,]\d+)?\s*mm\b/gi, ' ').replace(/^\s*((hoja|tablero)\s+(de\s+)?)?(melamina|fondo)(\s+de)?(?=\s|$)/i, ' ').replace(/\s+/g, ' ').trim()
  return /^sin color$/i.test(c) ? '' : c.charAt(0).toUpperCase() + c.slice(1)
}
/** Nombre del grupo: tipo, grosor y color («Tablero 15 mm · Blanco»). Sin color escrito es «Sin color». */
export const offcutGroup = (o: Pick<Offcut, 'kind' | 'esp' | 'color'>) => `${o.kind === 'fondo' ? 'Fondo' : 'Tablero'} ${o.esp} mm · ${o.color.trim() || 'Sin color'}`

/** Agrupa por tipo, grosor y color (lo que importa para poder usarlos juntos). «blanca» y «Blanco» son el mismo grupo. */
export function groupOffcuts(list: Offcut[]): { key: string; items: Offcut[]; areaM2: number }[] {
  const map = new Map<string, { key: string; items: Offcut[] }>()
  for (const o of list) {
    const key = offcutGroup(o)
    const id = `${o.kind}|${o.esp}|${colorStem(o.color.trim() || 'Sin color')}`
    const g = map.get(id) ?? { key, items: [] }
    g.items.push(o)
    map.set(id, g)
  }
  return [...map.values()].map(({ key, items }) => ({ key, items: items.sort((a, b) => b.l * b.a - a.l * a.a), areaM2: Math.round(items.reduce((s, o) => s + o.l * o.a, 0) / 10_000) / 100 })).sort((a, b) => a.key.localeCompare(b.key, 'es'))
}

type Retacera = Pick<Business, 'offcuts' | 'offcutsGone' | 'offcutsSueltos'>
const MAX_GONE = 400
/** Lo guardó alguien a mano (los que se guardan solos llevan un id calculado, ver `hashId`). */
export const deMano = (id: string) => id[14] !== '8'
/** Con esto se anota, junto a los que salieron, el guardado a mano que una obra ya tenía por suyo: `hoja` es la suya, o solo `t`/`f` si aún no se cortaba. */
export const marcaUsado = (job: string, hoja: string, o: { l: number; a: number }) => `usado|${job}|${hoja}|${Math.max(o.l, o.a)}x${Math.min(o.l, o.a)}|`
/** La retacera con la lista nueva, anotando los que salieron para que un teléfono atrasado no los regrese. `sueltos`: los que salieron sin usarse (se quitó la marca o la lista los cambió por otros). */
export function conSalidas(b: Retacera, next: Offcut[], sueltos: string[] = []): Retacera {
  const quedan = new Set(next.map((o) => o.id)), salen = (b.offcuts ?? []).filter((o) => !quedan.has(o.id)), van = new Set(salen.map((o) => o.id))
  const libres = [...new Set([...(b.offcutsSueltos ?? []), ...sueltos.filter((i) => van.has(i))])].slice(-MAX_GONE), libre = new Set(libres)
  // El id de los guardados a mano no se puede calcular otra vez: se anota de qué obra, hoja y medida era, por si la obra se vuelve a empezar.
  const usados = salen.flatMap((o) => (o.job && deMano(o.id) && !libre.has(o.id) ? [marcaUsado(o.job, o.hoja ?? (o.kind === 'fondo' ? 'f' : 't'), o) + o.id] : []))
  const gone = [...new Set([...(b.offcutsGone ?? []), ...van, ...usados])].slice(-MAX_GONE)
  return { offcuts: next, ...(gone.length && { offcutsGone: gone }), ...(libres.length && { offcutsSueltos: libres }) }
}

/**
 * Junta la retacera de dos teléfonos: manda `base`, más los que `otra` guardó y aquí faltan, menos los que ya
 * salieron en cualquiera de los dos. `cambia`: queda distinta de la de `base`.
 */
export function juntaRetacera(base: Retacera, otra: Retacera): Retacera & { cambia: boolean } {
  const gone = [...new Set([...(base.offcutsGone ?? []), ...(otra.offcutsGone ?? [])])].slice(-MAX_GONE), fuera = new Set(gone)
  const libres = [...new Set([...(base.offcutsSueltos ?? []), ...(otra.offcutsSueltos ?? [])])].slice(-MAX_GONE)
  const suyos = base.offcuts ?? [], ids = new Set(suyos.map((o) => o.id)), otros = new Map((otra.offcuts ?? []).map((o) => [o.id, o]))
  // Si en uno ya se dijo por dónde corre la veta o de qué obra es, el otro también lo sabe.
  const quedan = suyos.filter((o) => !fuera.has(o.id)).map((o) => {
    const x = otros.get(o.id), veta = x?.veta && !o.veta, deObra = x?.job && (!o.job || (x.hoja && !o.hoja))
    return x && (veta || deObra) ? { ...o, ...(veta && { l: x.l, a: x.a, veta: x.veta }), ...(deObra && { job: x.job, ...(x.hoja && { hoja: x.hoja }) }) } : o
  })
  const nuevos = (otra.offcuts ?? []).filter((o) => (o.job || o.junta) && !ids.has(o.id) && !fuera.has(o.id))
  return { ...((base.offcuts || nuevos.length) && { offcuts: [...quedan, ...nuevos] }), ...(gone.length && { offcutsGone: gone }), ...(libres.length && { offcutsSueltos: libres }), cambia: nuevos.length > 0 || quedan.length !== suyos.length || quedan.some((o) => !suyos.includes(o)) }
}

/** Lee y escribe la retacera en una sola transacción: dos cambios al mismo tiempo ya no se pisan. */
async function write(businessId: string, fn: (list: Offcut[]) => Offcut[], sueltos?: string[]) {
  await db.transaction('rw', db.business, async () => {
    const b = await db.business.get(businessId)
    if (!b) throw new Error('Negocio no encontrado')
    await db.business.update(businessId, { ...conSalidas(b, fn(listOffcuts(b)), sueltos), updatedAt: new Date().toISOString() })
  })
}

/** `antes`: los que esta misma lista ya había guardado. Se cambian por los de ahora, sin tocar los que ya se usaron o se quitaron ni los que una obra ya hizo suyos al cortar su hoja. */
export async function saveOffcuts(businessId: string, drafts: OffcutDraft[], antes: string[] = []): Promise<Offcut[]> {
  const at = new Date().toISOString()
  const add = drafts.filter((d) => d.l > 0 && d.a > 0).map((d) => ({ ...d, ...(!d.veta && { l: Math.max(d.l, d.a), a: Math.min(d.l, d.a) }), color: d.color.trim(), id: crypto.randomUUID(), junta: true as const, at }))
  await write(businessId, (list) => [...list.filter((o) => o.hoja || !antes.includes(o.id)), ...add], antes)
  return add
}

/** Guarda por dónde corre la veta de un retazo que no lo decía. */
export const setOffcutVeta = (businessId: string, id: string, porLargo: boolean) => write(businessId, (list) => list.map((o) => (o.id === id ? conSuVeta(o, porLargo) : o)))

export const removeOffcut = (businessId: string, id: string) => write(businessId, (list) => list.filter((o) => o.id !== id))

export async function addOffcut(businessId: string, input: { l: number; a: number; esp: number; color: string; kind: Offcut['kind'] }): Promise<void> {
  if (!(input.l >= 10 && input.a >= 10)) throw new Error('Escribe las medidas del retazo')
  if (!(input.esp > 0)) throw new Error('Escribe el grosor en mm')
  await saveOffcuts(businessId, [{ ...input, color: input.color || 'Sin color' }])
}

export type OffcutPlan = {
  /** Todo el proyecto sale de retazos. */
  fits: boolean
  /** Qué piezas van en cada retazo usado. */
  used: { offcut: Offcut; pieces: { n: string; l: number; a: number }[] }[]
  /** Piezas que no caben en ningún retazo. */
  missing: { n: string; l: number; a: number }[]
  /** Lo que sobra de los retazos usados (vuelve a la retacera si se usan). */
  leftovers: { from: Offcut; l: number; a: number; veta?: true }[]
  /** Retazos que coinciden en tipo, grosor y color. */
  candidates: number
  /** De esos, los que no se usan todavía: el material lleva veta y no se sabe por dónde corre la suya. */
  dudosos: Offcut[]
}

/**
 * ¿Sale el proyecto con la pedacera? Acomoda las piezas en los retazos que coinciden (tipo, grosor y color si se pide),
 * de la pieza más grande a la más chica, cada una en el hueco donde sobra menos (cortes rectos, con el grueso de la sierra).
 */
export function planWithOffcuts(pieces: NeedPiece[], stock: Offcut[], filter: { kind: Offcut['kind']; esp: number; color?: string }, opts: { kerf?: number; fixed?: boolean } = {}): OffcutPlan {
  const kerf = opts.kerf ?? 2
  const todos = stock.filter((o) => o.kind === filter.kind && o.esp === filter.esp && (!filter.color || colorStem(o.color) === colorStem(filter.color)))
  const dudosos = opts.fixed ? todos.filter((o) => !sabeVeta(o)) : [], bins = todos.filter((o) => !dudosos.includes(o))
  type Free = { x: number; y: number; w: number; h: number }
  // Retazo: largo en x (con veta, ella también va en x). Se prueban primero los retazos chicos para no desperdiciar los grandes.
  const state = bins.map((o) => ({ o, free: [{ x: 0, y: 0, w: o.l, h: o.a }] as Free[], pieces: [] as { n: string; l: number; a: number }[] }))
  const items = pieces.flatMap((p) => Array.from({ length: p.q }, () => (opts.fixed && p.fiel ? { n: p.n, l: p.l, a: p.a } : { n: p.n, l: Math.max(p.l, p.a), a: Math.min(p.l, p.a) })))
  items.sort((x, y) => y.l * y.a - x.l * x.a || y.l - x.l)
  const missing: OffcutPlan['missing'] = []
  for (const it of items) {
    const opts2: [number, number][] = [[it.l, it.a]]
    if (!opts.fixed && it.l !== it.a) opts2.push([it.a, it.l])
    let best: { b: number; f: number; w: number; h: number; score: number } | undefined
    state.forEach((st, b) => st.free.forEach((fr, f) => {
      for (const [w, h] of opts2) {
        if (w > fr.w || h > fr.h) continue
        // Primero el hueco donde sobra menos; a igualdad, el retazo más chico.
        const score = Math.min(fr.w - w, fr.h - h) * 1e6 + st.o.l * st.o.a / 1e3
        if (!best || score < best.score) best = { b, f, w, h, score }
      }
    }))
    if (!best) { missing.push(it); continue }
    const st = state[best.b]
    const fr = st.free.splice(best.f, 1)[0]
    st.pieces.push(it)
    const rw = fr.w - best.w - kerf
    const bh = fr.h - best.h - kerf
    if (rw * fr.h >= bh * fr.w) {
      if (rw > 0) st.free.push({ x: fr.x + best.w + kerf, y: fr.y, w: rw, h: fr.h })
      if (bh > 0) st.free.push({ x: fr.x, y: fr.y + best.h + kerf, w: best.w, h: bh })
    } else {
      if (bh > 0) st.free.push({ x: fr.x, y: fr.y + best.h + kerf, w: fr.w, h: bh })
      if (rw > 0) st.free.push({ x: fr.x + best.w + kerf, y: fr.y, w: rw, h: best.h })
    }
  }
  const usedStates = state.filter((s) => s.pieces.length)
  return {
    fits: missing.length === 0 && items.length > 0,
    used: usedStates.map((s) => ({ offcut: s.o, pieces: s.pieces })),
    missing,
    leftovers: usedStates.flatMap((s) => usableRests(s.free, !!s.o.veta).map((r) => ({ from: s.o, ...r }))),
    candidates: todos.length,
    dudosos,
  }
}

/** Usar la pedacera para un proyecto: salen los retazos usados y entran sus sobrantes aprovechables. */
export async function applyOffcutPlan(businessId: string, plan: Pick<OffcutPlan, 'used' | 'leftovers'>, from: string): Promise<void> {
  const ids = plan.used.map((u) => u.offcut.id)
  const at = new Date().toISOString()
  const back: Offcut[] = plan.leftovers.map((r) => ({ id: crypto.randomUUID(), l: r.l, a: r.a, ...(r.veta && { veta: r.veta }), esp: r.from.esp, color: r.from.color, kind: r.from.kind, from, junta: true, at }))
  await write(businessId, (list) => [...list.filter((o) => !ids.includes(o.id)), ...back])
}

/** Los colores que hay en la retacera para un tipo y grosor (para elegir con cuál revisar). */
export const offcutColors = (list: Offcut[], kind: Offcut['kind'], esp: number) => [...new Map(list.filter((o) => o.kind === kind && o.esp === esp).reverse().map((o) => [colorStem(o.color), o.color])).values()].sort((a, b) => a.localeCompare(b, 'es'))
