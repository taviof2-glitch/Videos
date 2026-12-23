import { tablaBase, tablaKey, tablerosDe, type BPiece, type Edges, type Sheet, type SheetSpec, type Tabla } from '../../data/bases'
import { cutSize, fromBases, newMaterial, stockDe, type CutMaterial, type CutPiece, type CutProject } from '../../data/cutProject'
import { usefulOffcuts } from '../../data/cutOptimizer'
import type { Despiece } from '../../data/despieces'
import { colorLimpio } from '../../data/offcuts'
import type { QuoterConfig } from '../../data/quoter'
import { matSuelto, type HojaSuelta } from '../../data/sobrantes'
import { pieceCodes, slotsDe, soloSlot, type PlanSlot, type SavedPlan } from '../../data/sheetPlan'
import { lectorDe, type Grupo, type Slot } from './Hojas'

type Cfg = Pick<QuoterConfig, 'esp' | 'hojaL' | 'hojaA' | 'hoja' | 'fondo'>
export const esFondo = (m?: Pick<CutMaterial, 'esp'>) => !!m && m.esp <= 6
export const fondoNuevo = (cfg: Cfg): CutMaterial => ({ ...newMaterial(cfg, 'Fondo MDF'), esp: 3, price: cfg.fondo })
const plano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const mayus = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** Las palabras que dicen cuál es («melamina roble claro» → roble, claro), sin fijarse en blanca o blanco. */
const senas = (s: string) => plano(s).split(/[^a-z0-9]+/).filter((w) => w && !/^(melaminas?|tableros?|hojas?|de|en|color|la|el)$/.test(w)).map((w) => w.replace(/[ao]s?$/, ''))
/** De qué está hecho un material de la lista. */
export const tipoDe = (m: CutMaterial): string => m.tabla ?? (/mdf/i.test(m.name) ? 'mdf' : /madera|pino|cedro|triplay|parota/i.test(m.name) ? 'madera' : 'melamina')
/** El tablero de un material, para decirle a la obra de dónde sale cada pieza. */
export const tablaDe = (m: CutMaterial): Tabla => ({ t: m.tabla ?? m.name.trim(), esp: m.esp, ...(m.veta && { veta: true }), ...(m.aparte && { aparte: true }) })

/** El tablero de cada material de la lista. Dos materiales distintos nunca quedan como el mismo. */
export function tablasDe(mats: CutMaterial[]): Map<string, Tabla> {
  const out = new Map<string, Tabla>(), ya = new Set<string>(), lisos = new Set(mats.filter((m) => !esFondo(m) && !m.veta).map((m) => tablaBase(tablaDe(m))))
  for (const m of mats) {
    if (esFondo(m)) continue
    let t = tablaDe(m)
    if (m.veta && lisos.has(tablaBase(t))) t = { ...t, aparte: true }
    for (let n = 1; ya.has(tablaKey(t)); n++) t = { ...t, t: `${m.name.trim() || 'Tablero'}${n > 1 ? ` ${n}` : ''}` }
    ya.add(tablaKey(t)); out.set(m.id, t)
  }
  return out
}

/** Qué acomodo guardado le toca a cada material: el de su tablero (o del fondo). Dos con las mismas piezas nunca se llevan el mismo. */
export function slotsDeGrupos(grupos: (Grupo & { mat: CutMaterial })[], plan?: SavedPlan): Record<string, PlanSlot | undefined> {
  const out: Record<string, PlanSlot | undefined> = {}, hay = slotsDe(plan).filter((s): s is PlanSlot => !!s), tablas = tablasDe(grupos.map((g) => g.mat)), usados = new Set<PlanSlot>()
  if (!hay.length) return out
  const lectores = grupos.map((g) => ({ g, l: lectorDe(g), key: tablas.get(g.id) && tablaKey(tablas.get(g.id)) }))
  for (const exacto of [true, false]) for (const { g, l, key } of lectores) {
    const s = out[g.id] ? undefined : hay.find((x) => !usados.has(x) && (!exacto || (esFondo(g.mat) ? x === plan?.fondo : x !== plan?.fondo && x.mat === key)) && l.guardado(soloSlot(x)))
    if (s) { usados.add(s); out[g.id] = s }
  }
  return out
}

/** Una hoja ya cortada: `ids` dice qué pieza de la lista es cada lugar, para que no se pierda al agregar o quitar otras. */
export type HojaCortada = { n: number; sheet: Sheet; ids: string[]; /** La obra ya la tenía empezada: no se suelta desde aquí. */ deObra?: true; /** Todavía le faltan piezas por cortar. */ parte?: true; /** Si va a medias, los lugares de `sheet` que ya se cortaron. */ hechas?: number[]; /** Los que ya traía cortados la obra: esos no se sueltan aquí. */ deAlla?: number[]; /** El número con que se veía al empezarla («Hoja 2»): es suyo aunque cambien las demás. */ num?: number }
/** El despiece con lo de esta pantalla: el acomodo de cada material, las hojas ya cortadas y de dónde vino. */
export type Lista = Despiece & { planes?: Record<string, Slot>; cortadas?: Record<string, HojaCortada[]>; /** Algo de la cotización que no trajo piezas (una puerta): se dice hasta que se quita. */ falta?: string; vuelta?: { a: string; pieces: BPiece[]; veta?: boolean } }

/** La clave de una hoja empezada, para saber qué sobrantes dejó. Con dos del mismo número, la segunda lleva una letra. */
export function claveDe(materialId: string, hs: HojaCortada[], at: number, fondo: boolean): string {
  const de = (h: HojaCortada) => `${h.sheet.size ? 'r' : 'h'}${h.num ?? h.n + 1}`, k = de(hs[at]), antes = hs.slice(0, at).filter((h) => de(h) === k).length
  return `${fondo ? 'f' : 't'}|${materialId}|${k}${antes ? String.fromCharCode(97 + antes) : ''}`
}
/** Las hojas empezadas del despiece con lo que dejan, para guardarlo. Las que vienen de una obra son de la obra. */
export const hojasDe = (p: Lista): HojaSuelta[] => p.materials.flatMap((m) => (p.cortadas?.[m.id] ?? []).flatMap((h, at, hs): HojaSuelta[] => {
  if (h.deObra) return []
  const fondo = esFondo(m), veta = m.veta && !fondo, { l, a } = h.sheet.size ?? m
  const rest = usefulOffcuts(h.sheet.free, undefined, undefined, veta).map((f) => ({ l: f.w, a: f.h, ...(veta && { veta: true as const }) }))
  return [{ k: claveDe(m.id, hs, at, fondo), completa: !h.parte, color: colorLimpio(m.name) || 'Sin color', esp: m.esp, hoja: { kind: fondo ? 'Fondo 3 mm' : 'Tablero', mat: matSuelto(m.id), index: h.num ?? h.n + 1, l, a, usedPct: h.sheet.usedPct, ...(h.sheet.size && { offcut: true }), steps: h.sheet.placed.map((s, j) => ({ no: j, name: '', l: s.w, a: s.h, edges: '', x: s.x, y: s.y, w: s.w, h: s.h })), rest, cuts: [], sections: [] } }]
}))
/** Un despiece de antes de que los sobrantes se guardaran solos: lo que ya tenía cortado no se toca. */
export const conSobras = (p: Lista): Lista => (p.sobras ? p : { ...p, sobras: Object.fromEntries(hojasDe(p).filter((h) => h.completa).map((h) => [h.k, { antes: true as const }])) })
/** Qué lugares de la hoja ya se cortaron. */
export const hechasDe = (h: HojaCortada): number[] => (h.parte ? h.hechas ?? [] : h.sheet.placed.map((_, j) => j))

export const enLista = (x: CutPiece) => x.l > 0 && x.a > 0 && x.qty > 0
export const edgeDe = (x: CutPiece) => `${x.c1 || '-'}${x.c2 || '-'}${x.l1 || '-'}${x.l2 || '-'}` as Edges
/** Una pieza de la lista como la leen el acomodo, las letras y la obra, a la medida de corte. */
export const aBase = (p: CutProject, x: CutPiece, m?: CutMaterial): BPiece & { caz?: number } => ({ n: x.name || 'Pieza', ...cutSize(p, x), q: x.qty, e: edgeDe(x), ...(x.fiel && { fiel: true as const }), ...(esFondo(m) && { mdf: true }), ...(x.groove && { ranura: true }), ...(x.drills35 > 0 && { caz: x.drills35 }) })

/** Las piezas de cada material, con sus letras y sus reglas, como las acomoda y las dibuja la pantalla. */
export function gruposDe(q: Lista, sierra: number, refile: number): (Grupo & { ids: string[]; mat: CutMaterial })[] {
  const v = q.pieces.filter(enLista), letra = pieceCodes(v.map((x) => aBase(q, x, q.materials.find((m) => m.id === x.materialId))))
  return q.materials.flatMap((m): (Grupo & { ids: string[]; mat: CutMaterial })[] => {
    const suyas = v.flatMap((x, i) => (x.materialId === m.id ? [{ x, cod: letra[i] }] : []))
    if (!suyas.length) return []
    const ids = suyas.map((s) => s.x.id), at = new Map(ids.map((id, i) => [id, i]))
    return [{
      id: m.id, nombre: `${m.name} ${m.esp} mm`, mat: m, ids, cods: suyas.map((s) => s.cod),
      pieces: suyas.map((s) => aBase(q, s.x, m)), idx: suyas.map((_, i) => i),
      spec: { l: m.l, a: m.a, sierra: q.sierra ?? sierra, refile: esFondo(m) ? 0 : (q.refile ?? refile) },
      opts: { lock: suyas.map((s) => !!s.x.fijo), turn: suyas.map((s) => s.x.giro), goal: q.goal, stock: stockDe(m), mode: q.dir, veta: m.veta },
      cortadas: (q.cortadas?.[m.id] ?? []).filter((h) => h.ids.every((id) => at.has(id))).map((h) => ({ n: h.n, ...(h.parte && { parte: true as const, hechas: h.hechas }), sheet: { ...h.sheet, placed: h.sheet.placed.map((s, k) => ({ ...s, i: at.get(h.ids[k])! })) } })),
    }]
  })
}

/** «MDF 18», «Triplay de pino 6»: el número del final es el grueso. */
const GRUESO_SOLO = /(?:melamina|mdf|triplay|aglomerado|osb|madera|macopan)(?:\s.*)?\s(?:2[.,]5|3|5[.,]5|6|9|12|15|16|18|19|25)$/
/** A qué material va una pieza que dice el suyo («Melamina roble 18 mm»). Si no está en la lista se crea uno con ese nombre: nunca se mete callada en otro. */
export function materialLeido(texto: string, mats: CutMaterial[], matDe: CutMaterial, cfg: Cfg, /** La pieza es un fondo. */ fondo = false): CutMaterial {
  // «MDF 18», sin decir mm, también es el grueso.
  const t0 = texto.trim().replace(/\b(mdf|triplay|melamina)(\d)/i, '$1 $2'), solo = GRUESO_SOLO.test(plano(t0)) ? `${t0} mm` : t0, k = plano(solo), esp = Number(k.match(/(\d+(?:[.,]\d+)?)\s*(?:mm|milimetros)/)?.[1].replace(',', '.')) || undefined
  // «Fondo mdf», «fondo de triplay», sin grueso: es del delgado, nunca una hoja de 15. Si la lista ya trae uno que se llama así, es ese.
  if (fondo && !esp && /\b(mdf|triplay|fibracel|macocel|macopan)\b/.test(k) && !mats.some((m) => /^(fondo|respaldo)/.test(plano(m.name)) && plano(m.name).trim() === k)) {
    const nombre = t0.replace(/^\s*(fond(o|ito)s?|fdos?|respaldos?|espaldas?)\s+(de\s+)?/i, ''), cual = senas(nombre).filter((w) => !/^(fibracel|macocel|macopan)/.test(w))
    return mats.find((m) => esFondo(m) && cual.every((w) => senas(m.name).includes(w))) ?? { ...fondoNuevo(cfg), ...(cual.some((w) => w !== 'mdf') && { name: `${mayus(nombre)} 3 mm` }) }
  }
  // El que se llama igual manda, aunque tenga puesto otro grueso.
  const sinMm = (s: string) => plano(s).replace(/\s*(?:mm|milimetros)\s*$/, '').trim(), mismo = mats.filter((m) => sinMm(m.name) === sinMm(solo))
  const suEsp = mismo.filter((m) => !esp || m.esp === esp), van0 = suEsp.length ? suEsp : mismo
  if (van0.length) return van0.find((m) => m.id === matDe.id) ?? van0[0]
  const igual = mats.filter((m) => plano(m.name).trim() === k.replace(/\s*\d+(?:[.,]\d+)?\s*(?:mm|milimetros)\s*$/, '').trim() && (!esp || m.esp === esp))
  if (igual.length) return igual.find((m) => m.id === matDe.id) ?? igual[0]
  const nombre = solo.replace(/\b(?:de\s+)?\d+(?:[.,]\d+)?\s*(?:mm|mil[ií]metros)\b\.?/i, ' ').replace(/\s+/g, ' ').trim(), dice = senas(nombre)
  if (/fibracel|macocel|\bfondos?\b|\brespaldos?\b/.test(k) || (esp && esp <= 6)) {
    // «Triplay 6 mm» no es el «Fondo MDF» de 3: si no está, se crea.
    const cual = dice.filter((w) => !/^(fond|respald|fibracel|macocel)/.test(w))
    return mats.find((m) => esFondo(m) && (!esp || m.esp === esp) && cual.every((w) => senas(m.name).includes(w))) ?? { ...fondoNuevo(cfg), ...(cual.length && { name: mayus(nombre) }), ...(esp && { esp }) }
  }
  const van = mats.filter((m) => !esFondo(m) && (!esp || m.esp === esp))
  // Primero el escogido: «melamina», sin color, es la que se está usando.
  const m = [...van].sort((x, y) => Number(y.id === matDe.id) - Number(x.id === matDe.id)).find((x) => (dice.length ? dice.every((w) => senas(x.name).includes(w)) : !/melamina/.test(k) || tipoDe(x) === 'melamina'))
  return m ?? { ...newMaterial(cfg, mayus(nombre || matDe.name)), esp: esp ?? matDe.esp, l: matDe.l, a: matDe.a, price: matDe.price }
}

/** Los materiales y las piezas de un mueble: cada tablero distinto en su material, con su grueso y su veta, y los fondos en el suyo. */
export function materialesDeMueble(pcs: BPiece[], lista: { mats: CutMaterial[]; pieces: CutPiece[]; board?: CutMaterial }, cfg: Cfg, o: { color?: string; /** Lista nueva solo para este mueble. */ nueva?: boolean; /** No girar las piezas. En falta, lo que diga cada tablero. */ veta?: boolean; plan?: SavedPlan } = {}): { mats: CutMaterial[]; pieces: CutPiece[] } {
  const mats = [...lista.mats], tabs = tablerosDe(pcs), varios = tabs.length > 1, dosColores = tabs.some((t) => t.mat?.aparte), usados = new Set(lista.pieces.map((p) => p.materialId)), de = new Map<number, CutMaterial>()
  const pon = (m: CutMaterial) => { const i = mats.findIndex((x) => x.id === m.id); if (i < 0) mats.push(m); else mats[i] = m; usados.add(m.id); return m }
  const hojaDe = (key?: string): SheetSpec | undefined => (key === undefined ? o.plan?.fondo : varios ? [o.plan?.tablero, ...(o.plan?.otros ?? [])].find((s) => s?.mat === key) : o.plan?.tablero)?.hoja
  const board = lista.board ?? mats.find((m) => !esFondo(m)) ?? newMaterial(cfg, 'Melamina blanca')
  tabs.forEach((t, n) => {
    const veta = o.veta ?? t.veta, tipo = t.mat?.t ?? 'melamina', hoja = hojaDe(t.key)
    const deQue = tipo !== 'melamina' ? (tipo === 'mdf' ? 'MDF' : mayus(tipo)) : o.color ? `Melamina ${o.color}` : undefined
    // «Melamina con veta» y «Melamina lisa»: que se vea cuál es cuál.
    const nombre = t.mat?.aparte ? `${deQue ?? 'Melamina'} con veta` : deQue ?? (dosColores && n ? 'Melamina lisa' : undefined)
    const sirve = (m: CutMaterial) => !esFondo(m) && (!t.mat || (m.esp === t.mat.esp && plano(tipoDe(m)) === plano(tipo)) || tablaKey(tablaDe(m)) === t.key) && (dosColores ? m.veta === veta : m.veta || !veta) && !(n && usados.has(m.id) && de.has(tabs[0].idx[0]) && m.id === de.get(tabs[0].idx[0])!.id)
    const libre = !n && (o.nueva || !usados.has(board.id)) && !esFondo(board)
    const m = libre
      ? pon({ ...board, veta: o.nueva || dosColores ? veta : board.veta || veta, ...(t.mat?.aparte && { aparte: true }), ...(t.mat && { esp: t.mat.esp }), ...(nombre && { name: nombre }), ...(t.mat && { tabla: tipo }), ...(hoja && { l: hoja.l, a: hoja.a }) })
      : (sirve(board) ? board : mats.find(sirve)) ?? pon({ ...newMaterial(cfg, nombre ?? (n || veta ? `Melamina${veta ? ' con veta' : ''}` : 'Melamina blanca')), esp: t.mat?.esp ?? board.esp, veta, ...(t.mat?.aparte && { aparte: true }), ...(t.mat && { tabla: tipo }), ...(hoja && { l: hoja.l, a: hoja.a }) })
    usados.add(m.id)
    for (const i of t.idx) de.set(i, m)
  })
  let back = mats.find(esFondo)
  if (!back && pcs.some((p) => p.mdf && p.q > 0)) { const h = hojaDe(); back = pon({ ...fondoNuevo(cfg), ...(h && { l: h.l, a: h.a }) }) }
  return { mats, pieces: pcs.flatMap((p, i) => fromBases([p], de.get(i) ?? board, back ?? board)) }
}
