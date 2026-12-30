// Los colores de una cocina: por grupo en toda la cocina, por módulo y pieza por pieza. No cambian el precio; en el despiece cada
// color sale aparte para cortarlo de su propia hoja.
import type { BPiece } from './bases'
import type { Box, GrupoTono, Parte, Tono } from './design'
import { isUpper, modulesOf, type KitchenState, type KModule } from './kitchen'

export type GrupoCocina = 'todo' | 'abajo' | 'arriba' | 'cajones' | 'dentro' | 'fondo'
export type TonosCocina = Partial<Record<GrupoCocina, Tono>>
/** Una sola pieza de un módulo: `i` = cuál de las de su tipo, en el orden en que salen en el despiece. */
export type PiezaModulo = { p: Parte; i: number }
export type TonosModulo = Partial<Record<GrupoTono, Tono>> & { piezas?: (PiezaModulo & { c: Tono })[] }

/** Con qué nombre sale cada pieza en el despiece del módulo. */
const NOMBRE: Partial<Record<Parte, RegExp>> = {
  puerta: /^(Puerta|Hoja)/i, cajon: /^Tapa de cajón/i, fijo: /^(Fijo|Panel de ajuste)/i, lateral: /^(Lateral(?! de cajón)|Marco de lado)/i, base: /^Base/i, techo: /^(Techo|Base y techo|Marco de arriba)/i,
  amarre: /^Amarre(?! para colgar)/i, repisa: /^Repisa(?! fija)/i, repisa_fija: /^Repisa fija/i, division: /^(División|Vertical)/i, trasera: /^(Trasera|Amarre para colgar)/i, zoclo: /^Zoclo/i, fondo: /^Fondo(?! de cajón)/i,
}
/** Las piezas que se pueden pintar una por una, y cómo se llaman. */
export const PARTE_NOMBRE: Partial<Record<Parte, string>> = { puerta: 'Puerta', cajon: 'Tapa del cajón', fijo: 'Fijo', lateral: 'Costado', base: 'Tabla de abajo', techo: 'Tabla de arriba', amarre: 'Amarre', repisa: 'Repisa', repisa_fija: 'Repisa fija', division: 'División', trasera: 'Trasera', zoclo: 'Zoclo', fondo: 'Fondo' }

/** Los colores que de verdad lleva un módulo: los suyos y, si no tiene, los de la cocina. */
export function tonosModulo(k: Pick<KitchenState, 'tonos'>, m: KModule): TonosModulo {
  const c = k.tonos ?? {}, t = m.tonos ?? {}, hereda = !t.todo
  const una = (g: GrupoTono, x?: Tono): TonosModulo => { const v = t[g] ?? (hereda ? x : undefined); return v ? { [g]: v } : {} }
  return { ...una('todo', c.todo), ...una('frentes', isUpper(m) ? c.arriba : c.abajo), ...una('cajones', c.cajones), ...una('dentro', c.dentro), ...una('fondo', c.fondo), ...(t.piezas?.length && { piezas: t.piezas }) }
}
export const llevaTonos = (t: TonosModulo) => Object.keys(t).length > 0

const DENTRO: Parte[] = ['division', 'repisa', 'repisa_fija']
const delGrupo = (t: TonosModulo, p: Parte): Tono | undefined => (p === 'fondo' ? t.fondo : (p === 'puerta' || p === 'cajon' || p === 'fijo' ? t.frentes : DENTRO.includes(p) ? t.dentro : undefined) ?? t.todo)
/** De qué parte del módulo es una caja: el zoclo suelto es zoclo. */
export const parteDe = (b: Pick<Box, 'ref' | 'name'>): Parte | undefined => (b.ref?.part === 'libre' && /^Zoclo/i.test(b.name) ? 'zoclo' : b.ref?.part)

/** Cuál es cada caja dentro de su tipo. */
export function numera(boxes: Box[]): (PiezaModulo | undefined)[] {
  const van = new Map<Parte, number>()
  return boxes.map((b) => { const p = parteDe(b); if (!p || !NOMBRE[p]) return undefined; const i = van.get(p) ?? 0; van.set(p, i + 1); return { p, i } })
}
/** Le pone su color a cada caja de un módulo. */
export function pintaCajas(boxes: Box[], t: TonosModulo): Box[] {
  if (!llevaTonos(t)) return boxes
  const n = numera(boxes)
  return boxes.map((b, j) => {
    const x = n[j], c = x && (t.piezas?.find((q) => q.p === x.p && q.i === x.i)?.c ?? delGrupo(t, x.p)), k = b.caja && (t.cajones ?? t.todo)
    return c || k ? { ...b, ...(c && { tono: c }), ...(k && { caja: { ...b.caja!, tono: k } }) } : b
  })
}
/** Aparta en el despiece de un módulo las piezas que van de otro color. El fondo de MDF no se aparta: no sale de la hoja de color. */
export function pintaPiezas(pieces: BPiece[], t0: TonosModulo): BPiece[] {
  if (!llevaTonos(t0)) return pieces
  // Con las reglas de antes la repisa fija de la torre sale como una repisa más: es la última.
  const repisas = pieces.reduce((n, p) => n + (NOMBRE.repisa!.test(p.n) ? p.q : 0), 0), t = t0.piezas && !pieces.some((p) => NOMBRE.repisa_fija!.test(p.n)) ? { ...t0, piezas: t0.piezas.map((q) => (q.p === 'repisa_fija' ? { ...q, p: 'repisa' as const, i: repisas - 1 } : q)) } : t0
  const van = new Map<Parte, number>(), sale = new Map<BPiece, BPiece[]>()
  // De arriba hacia abajo, como en el dibujo: con las reglas de antes la torre dice primero su puerta de abajo.
  for (const p of [...pieces].sort((a, b) => Number(/de abajo/i.test(a.n)) - Number(/de abajo/i.test(b.n)))) sale.set(p, una(p, van, t))
  return pieces.flatMap((p) => sale.get(p)!)
}
function una(p: BPiece, van: Map<Parte, number>, t: TonosModulo): BPiece[] {
  if (p.mdf) return [p]
  if (/de cajón/i.test(p.n) && !/^Tapa/i.test(p.n)) { const c = t.cajones ?? t.todo; return [c ? { ...p, tono: c.n } : p] }
  // «Base y techo» son dos piezas del mismo renglón: la primera es la de abajo.
  const parte = (/^Base y techo/i.test(p.n) ? 'base' : (Object.keys(NOMBRE) as Parte[]).find((k) => NOMBRE[k]!.test(p.n))) as Parte | undefined
  const color = Array.from({ length: p.q }, (_, j): string | undefined => {
    if (!parte) return t.todo?.n
    const y = /^Base y techo/i.test(p.n) && j % 2 ? 'techo' : parte, i = van.get(y) ?? 0
    van.set(y, i + 1)
    return (t.piezas?.find((q) => q.p === y && q.i === i)?.c ?? delGrupo(t, y))?.n
  })
  const cuantas = new Map<string | undefined, number>()
  for (const c of color) cuantas.set(c, (cuantas.get(c) ?? 0) + 1)
  return [...cuantas].map(([c, q]) => ({ ...p, q, ...(c && { tono: c }) }))
}
/** El color del panel de ajuste: tapa de frente, así que va como las puertas de abajo. */
export const tonoAjuste = (k: Pick<KitchenState, 'tonos'>, m: KModule): Tono | undefined => m.tonos?.frentes ?? m.tonos?.todo ?? k.tonos?.abajo ?? k.tonos?.todo

const sinVacio = <T extends object>(t: T): T | undefined => (Object.keys(t).length ? t : undefined)
const conT = <T extends { tonos?: unknown }>({ tonos: _t, ...x }: T, t: object | undefined): T => ({ ...x, ...(t && { tonos: t }) }) as T
/** Qué se pinta: un grupo de la cocina, un grupo de un módulo o una pieza suya. */
export type EnCocina = GrupoCocina | { m: string; en: GrupoTono | PiezaModulo }
/** Pinta la cocina; `null` = como lo demás. Al pintar un grupo de toda la cocina se quitan los colores sueltos de ese grupo. */
export function ponTonoCocina(k: KitchenState, en: EnCocina, c: Tono | null): KitchenState {
  if (typeof en === 'string') {
    const { [en]: _x, ...t } = k.tonos ?? {}, g: GrupoTono = en === 'abajo' || en === 'arriba' ? 'frentes' : en
    const toca = (m: KModule) => !!m.tonos && (en === 'abajo' ? !isUpper(m) : en === 'arriba' ? isUpper(m) : true)
    const limpia = (m: KModule): KModule => { const { [g]: _g, piezas, ...r } = m.tonos!, ps = piezas?.filter((p) => (g === 'todo' ? false : g === 'frentes' ? !['puerta', 'cajon', 'fijo'].includes(p.p) : g === 'dentro' ? !DENTRO.includes(p.p) : g === 'fondo' ? p.p !== 'fondo' : true)); return conT(m, sinVacio({ ...(g === 'todo' ? {} : r), ...(ps?.length && { piezas: ps }) })) }
    return conT({ ...k, ...(k.modules?.some(toca) && { modules: k.modules.map((m) => (toca(m) ? limpia(m) : m)) }) }, sinVacio({ ...(en === 'todo' ? {} : t), ...(c && { [en]: c }) }))
  }
  const una = (m: KModule): KModule => {
    const { piezas = [], ...g } = m.tonos ?? {}, { en: q } = en
    if (typeof q !== 'string') { const ps = [...piezas.filter((p) => p.p !== q.p || p.i !== q.i), ...(c ? [{ ...q, c }] : [])]; return conT(m, sinVacio({ ...g, ...(ps.length && { piezas: ps }) })) }
    const { [q]: _x, ...r } = g, limpio = q === 'todo' ? {} : r, ps = piezas.filter((p) => q !== 'todo' && !(q === 'frentes' ? ['puerta', 'cajon', 'fijo'].includes(p.p) : q === 'dentro' ? DENTRO.includes(p.p) : q === 'fondo' && p.p === 'fondo'))
    return conT(m, sinVacio({ ...limpio, ...(c && { [q]: c }), ...(ps.length && { piezas: ps }) }))
  }
  return { ...k, modules: modulesOf(k).map((m) => (m.id === en.m ? una(m) : m)) }
}
/** Quita los colores que ya son el de la cocina, para no separar hojas de lo mismo. */
export function tonosSinCocina(k: KitchenState, color: string): KitchenState {
  const es = (t?: Tono) => !!t && t.n.toLowerCase() === color.toLowerCase(), { todo, ...g0 } = k.tonos ?? {}, suyo = todo && !es(todo) ? todo : undefined
  const g: TonosCocina = { ...Object.fromEntries(Object.entries(g0).filter(([, t]) => suyo || !es(t))), ...(suyo && { todo: suyo }) }, con = conT(k, sinVacio(g))
  if (!k.modules?.some((m) => m.tonos)) return con
  return { ...con, modules: k.modules.map((m) => {
    if (!m.tonos) return m
    const { piezas, ...r } = m.tonos, sin = tonosModulo(con, { ...m, tonos: undefined }), q = Object.fromEntries(Object.entries(r).filter(([x, t]) => !es(t) || !!sin[x as GrupoTono] || !!sin.todo || (x !== 'todo' && r.todo && !es(r.todo)) || (x === 'todo' && llevaTonos(sin)))) as TonosModulo
    const da = tonosModulo(con, { ...m, tonos: q }), ps = piezas?.filter((p) => !es(p.c) || !!delGrupo(da, p.p))
    return conT(m, sinVacio({ ...q, ...(ps?.length && { piezas: ps }) }))
  }) }
}
/** Lo que se puede pintar de un jalón en toda la cocina. */
export const GRUPOS_COCINA: [GrupoCocina, string][] = [['todo', 'Todo'], ['abajo', 'Puertas de abajo'], ['arriba', 'Puertas de arriba'], ['cajones', 'Cajones por dentro'], ['dentro', 'Repisas'], ['fondo', 'Fondo']]
/** Qué lleva esta cocina de eso. */
export const gruposCocina = (k: KitchenState, boxes: Box[]): Partial<Record<GrupoCocina, boolean>> => {
  const arriba = new Set(modulesOf(k).filter(isUpper).map((m) => m.id)), f = boxes.filter((b) => b.role === 'frente')
  return { abajo: f.some((b) => !arriba.has(b.grab?.id ?? '')), arriba: f.some((b) => arriba.has(b.grab?.id ?? '')), cajones: f.some((b) => b.drawer), dentro: boxes.some((b) => !!b.ref && DENTRO.includes(b.ref.part)), fondo: boxes.some((b) => b.role === 'fondo') }
}
