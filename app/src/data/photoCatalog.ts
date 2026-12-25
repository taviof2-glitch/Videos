// Cotizar desde una foto, de todo: muebles de Bases, tablas de picar, trabajos de Cotizar (closets, cocinas, escritorio…),
// servicios de obra y productos del inventario. Arma la lista que ve el asistente y convierte su respuesta en qué abrir.
import { nuevo, sellarBase } from './carpentry'
import { CON_PATAS, defaultOpts, defaultValues, templateOf, TEMPLATES, type BaseOpts, type BaseState } from './bases'
import { DEFAULT_SPECS, type CutSpec } from './cutlist'
import { formDeBase, formDeServicio, ponerPatas, repartir } from './ficha'
import type { EntradaItem } from './quoteInbox'
import { DEFAULT_FORM, RECEPTION_KEY, type QuoterForm, TABLAS_KEY, type TablasSpec, BOARD_KEY, BUILTIN_MEASURED, DEFAULT_DESK, DEFAULT_SIMPLE, DESK_KEY, MEASURED_KIND, SIMPLE_KEY, quoterSettings, type BoardSpec, type DeskSpec, type SimpleCloset } from './quoter'
import { isOn, serviceDefaults, SERVICES, type ServState } from './services'
import type { Business, Product } from './types'

type Field = { k: string; label: string; def: number; choices?: [number, string][] }
export type PhotoItem = { key: string; name: string; group?: string; fields: Field[] }
export type PhotoGuess = { key: string; values: Record<string, number> }

export type PhotoIntent =
  | { kind: 'base'; state: BaseState; label: string }
  | { kind: 'board'; board: BoardSpec; q: number; label: string }
  | { kind: 'tablas'; tablas: TablasSpec; label: string }
  | { kind: 'cotizar'; type: string; q: number; med?: CutSpec; desk?: DeskSpec; simple?: SimpleCloset; label: string }
  | { kind: 'serv'; serv: ServState; label: string }
  | { kind: 'product'; product: Product; q: number; label: string }

const YESNO: [number, string][] = [[0, 'no'], [1, 'sí']]
const safe = (k: string) => k.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30)

export const BOARD_ITEM: PhotoItem = {
  key: BOARD_KEY, name: 'Tabla de picar de madera maciza (también redonda o con mango, de quesos o de servir)', group: 'Madera', fields: [
    { k: 'madera', label: 'Madera', def: 1, choices: [[1, 'pino'], [2, 'parota'], [3, 'cedro']] },
    { k: 'ancho', label: 'Ancho del cuerpo (mm)', def: 250 }, { k: 'largo', label: 'Largo del cuerpo sin mango (mm)', def: 350 },
    { k: 'redonda', label: 'Redonda u ovalada', def: 0, choices: YESNO }, { k: 'mango', label: 'Con mango', def: 0, choices: YESNO },
    { k: 'mangoLargo', label: 'Largo del mango (mm)', def: 120 }, { k: 'piezas', label: 'Cuántas piezas', def: 1 },
  ],
}

/** Cuántas medidas distintas puede leer el asistente de una lista de tablas. */
export const TABLAS_ROWS = 25
/** Canto de cada fila: el número que manda el asistente y su código (largo 1, largo 2, ancho 1, ancho 2). */
const TABLA_CANTO: [number, string, string][] = [[0, 'sin canto', '----'], [1, '1 largo', 'D---'], [2, '2 largos', 'DD--'], [3, '1 largo y 1 ancho', 'D-D-'], [4, '2 largos y 1 ancho', 'DDD-'], [5, '4 lados', 'DDDD'], [6, '1 largo grueso', 'G---'], [7, '4 lados grueso', 'GGGG']]
export const TABLAS_ITEM: PhotoItem = {
  key: TABLAS_KEY, name: 'Tablas de melamina sueltas cortadas a la medida: una lista de piezas o medidas para cortar (despiece), sin ser un mueble', group: 'Cotizar',
  fields: Array.from({ length: TABLAS_ROWS }, (_, i) => [
    { k: `t${i + 1}_largo`, label: `Fila ${i + 1}: largo (mm)`, def: 0 },
    { k: `t${i + 1}_ancho`, label: `Fila ${i + 1}: ancho (mm)`, def: 0 },
    { k: `t${i + 1}_cant`, label: `Fila ${i + 1}: cuántas`, def: 0 },
    // Las opciones de canto van solo en la fila 1 para no repetir 25 veces lo mismo en el mensaje al asistente.
    { k: `t${i + 1}_canto`, label: i ? `Fila ${i + 1}: canto (mismas opciones que la fila 1)` : 'Fila 1: canto', def: 0, ...(!i && { choices: TABLA_CANTO.map(([v, l]) => [v, l] as [number, string]) }) },
  ]).flat(),
}
/** De las filas del asistente (mm) a la lista del cotizador (cm). */
export function tablasFromGuess(v: Record<string, number>): TablasSpec {
  const tablas: TablasSpec['tablas'] = []
  for (let i = 1; i <= TABLAS_ROWS; i++) {
    const l = v[`t${i}_largo`], a = v[`t${i}_ancho`]
    if (!(l > 0 && a > 0)) continue
    tablas.push({ n: `Tabla ${tablas.length + 1}`, largo: Math.round(Math.max(l, a)) / 10, ancho: Math.round(Math.min(l, a)) / 10, q: Math.max(1, Math.round(v[`t${i}_cant`] || 1)), e: TABLA_CANTO.find(([n]) => n === Math.round(v[`t${i}_canto`] || 0))?.[2] ?? '----' })
  }
  return { tablas: tablas.length ? tablas : [{ n: 'Tabla', largo: 0, ancho: 0, q: 1, e: '----' }] }
}

/** De lo que regresa el asistente (mm) a la tabla del cotizador (cm). */
export function boardFromGuess(v: Record<string, number>): { board: BoardSpec; q: number } {
  const cm = (mm: number | undefined, def: number) => (mm && mm > 0 ? Math.round(mm) / 10 : def)
  const madera = v.madera === 2 ? 'parota' : v.madera === 3 ? 'cedro' : 'pino'
  const a = cm(v.ancho, 25), l = cm(v.largo, 35)
  return { board: { madera, ancho: Math.min(a, l), largo: Math.max(a, l), redonda: v.redonda === 1, mango: v.mango === 1, mangoLargo: cm(v.mangoLargo, 12) }, q: Math.max(1, Math.round(v.piezas || 1)) }
}

const MED_FIELDS = (s: CutSpec): Field[] => [
  { k: 'largo', label: 'Largo o ancho del frente (cm)', def: s.largo }, { k: 'alto', label: 'Alto (cm)', def: s.alto }, { k: 'fondo', label: 'Fondo (cm)', def: s.fondo },
  { k: 'puertas', label: 'Puertas en total (abatibles o corredizas, cuéntalas todas)', def: s.puertas }, { k: 'cajones', label: 'Cajones en total (cuéntalos todos)', def: s.cajones }, { k: 'entrepanos', label: 'Entrepaños o repisas', def: s.entrepanos },
]

/** Patas de madera: no son campo de la plantilla, van en sus opciones (`ponerPatas`). La flotante no se ofrece con patas: esa es la de piso. */
const PATAS_FIELDS: Field[] = [{ k: 'patas', label: 'Alto de las patas de madera (mm); 0 si no lleva', def: 0 }, { k: 'altoSinPatas', label: 'Alto del mueble sin contar las patas (mm), solo si lo dicen así', def: 0 }]

/** Todo lo que el negocio cotiza, como lista para el asistente. */
export function photoCatalog(business: Business, products: Product[] = []): PhotoItem[] {
  const { types, serv } = quoterSettings(business)
  const bases: PhotoItem[] = TEMPLATES.filter((t) => t.key !== 'cocina' && t.key !== 'disenador').map((t) => ({ key: t.key, name: `${t.name} (despiece exacto, medidas en mm)`, group: t.group, fields: [...t.fields.map((f) => ({ k: f.k, label: f.label, def: f.def, ...(f.choices && { choices: f.choices }) })), ...(CON_PATAS.includes(t.key) && t.key !== 'tv' ? PATAS_FIELDS : [])] }))
  const cot: PhotoItem[] = []
  for (const [k, t] of Object.entries(types)) {
    if (k === 'otro' || safe(k) !== k) continue
    const kind = MEASURED_KIND[k]
    const fields = kind ? [...MED_FIELDS(DEFAULT_SPECS[kind]), ...(kind === 'closet' ? [{ k: 'corredizas', label: 'Puertas corredizas (con riel)', def: 0, choices: YESNO }] : [])] : [{ k: 'cantidad', label: `Cantidad en ${t.u}`, def: 1 }]
    cot.push({ key: `cot_${k}`, name: `${t.n} (Cotizar${kind ? ', por medidas' : `, por ${t.u}`})`, group: 'Cotizar', fields })
  }
  for (const [k, label] of Object.entries(BUILTIN_MEASURED)) if (!(k in types)) cot.push({ key: `cot_${k}`, name: `${label} (Cotizar, por medidas)`, group: 'Cotizar', fields: MED_FIELDS(DEFAULT_SPECS[MEASURED_KIND[k]]) })
  if (!(DESK_KEY in types)) cot.push({ key: `cot_${DESK_KEY}`, name: 'Escritorio a la medida (Cotizar)', group: 'Cotizar', fields: [{ k: 'largo', label: 'Largo (cm)', def: DEFAULT_DESK.largo }, { k: 'fondo', label: 'Fondo (cm)', def: DEFAULT_DESK.fondo }, { k: 'alto', label: 'Alto (cm)', def: DEFAULT_DESK.alto }, { k: 'cajones', label: 'Cajones', def: DEFAULT_DESK.cajones }] })
  if (!(SIMPLE_KEY in types)) cot.push({ key: `cot_${SIMPLE_KEY}`, name: 'Closet sencillo abierto con tubos, sin puertas (Cotizar)', group: 'Cotizar', fields: [{ k: 'ancho', label: 'Ancho (cm)', def: DEFAULT_SIMPLE.ancho }, { k: 'alto', label: 'Alto (cm)', def: DEFAULT_SIMPLE.alto }, { k: 'fondo', label: 'Fondo (cm)', def: DEFAULT_SIMPLE.fondo }, { k: 'tubos', label: 'Tubos', def: DEFAULT_SIMPLE.tubos }, { k: 'repisas', label: 'Repisas', def: DEFAULT_SIMPLE.repisas }] })
  const srv: PhotoItem[] = SERVICES.filter((s) => isOn(s.key, serv)).map((s) => ({ key: `srv_${safe(s.key)}`, name: `${s.name}: ${s.desc} (servicio de obra)`, group: 'Servicios', fields: s.fields.map((f) => ({ k: f.k, label: `${f.label}${f.unit ? ` (${f.unit})` : ''}`, def: f.def, ...(f.choices && { choices: f.choices }) })) }))
  const prods: PhotoItem[] = products.filter((p) => !p.deletedAt).slice(0, 60).map((p) => ({ key: `prod_${p.id.replace(/[^a-z0-9]/gi, '').slice(0, 12).toLowerCase()}`, name: `${p.name}${p.description ? ` — ${p.description.slice(0, 60)}` : ''} (producto del inventario, $${(p.priceCents / 100).toFixed(0)})`, group: 'Productos', fields: [{ k: 'piezas', label: 'Cuántas piezas', def: 1 }] }))
  return [...bases, BOARD_ITEM, ...(TABLAS_KEY in types ? [] : [TABLAS_ITEM]), ...cot, ...srv, ...prods]
}

/** Qué abrir con la respuesta del asistente. Las opciones son las de fábrica: nada del mueble que estaba en pantalla se hereda. */
export function photoIntent(g: PhotoGuess, business: Business, products: Product[], _antes?: BaseOpts): PhotoIntent | undefined {
  const v = g.values
  const n = (k: string, def: number) => (Number.isFinite(v[k]) && v[k] > 0 ? v[k] : def)
  if (g.key === TABLAS_KEY) {
    const tablas = tablasFromGuess(v)
    const n = tablas.tablas.reduce((a, t) => a + (t.largo > 0 ? t.q : 0), 0)
    return { kind: 'tablas', tablas, label: `Tablas de melamina (${n} ${n === 1 ? 'pieza' : 'piezas'})` }
  }
  if (g.key === BOARD_KEY) {
    const { board, q } = boardFromGuess(v)
    return { kind: 'board', board, q, label: 'Tabla de picar' }
  }
  if (g.key.startsWith('prod_')) {
    const id = g.key.slice(5)
    const product = products.find((p) => p.id.replace(/[^a-z0-9]/gi, '').slice(0, 12).toLowerCase() === id)
    return product && { kind: 'product', product, q: Math.max(1, Math.round(n('piezas', 1))), label: product.name }
  }
  if (g.key.startsWith('srv_')) {
    const s = SERVICES.find((x) => `srv_${safe(x.key)}` === g.key)
    return s && { kind: 'serv', serv: { key: s.key, values: { ...serviceDefaults(s), ...v } }, label: s.name }
  }
  if (g.key.startsWith('cot_')) {
    const type = g.key.slice(4)
    const { types } = quoterSettings(business)
    if (type === DESK_KEY && !(type in types)) return { kind: 'cotizar', type, q: 1, desk: { largo: n('largo', DEFAULT_DESK.largo), fondo: n('fondo', DEFAULT_DESK.fondo), alto: n('alto', DEFAULT_DESK.alto), cajones: Math.round(v.cajones ?? DEFAULT_DESK.cajones) }, label: 'Escritorio a la medida' }
    if (type === SIMPLE_KEY && !(type in types)) return { kind: 'cotizar', type, q: 1, simple: { ancho: n('ancho', DEFAULT_SIMPLE.ancho), alto: n('alto', DEFAULT_SIMPLE.alto), fondo: n('fondo', DEFAULT_SIMPLE.fondo), tubos: Math.round(v.tubos ?? DEFAULT_SIMPLE.tubos), repisas: Math.round(v.repisas ?? DEFAULT_SIMPLE.repisas) }, label: 'Closet sencillo abierto' }
    const kind = MEASURED_KIND[type]
    const label = types[type]?.n ?? BUILTIN_MEASURED[type] ?? type
    if (kind) {
      const d = DEFAULT_SPECS[kind]
      const med: CutSpec = { ...d, largo: n('largo', d.largo), alto: n('alto', d.alto), fondo: n('fondo', d.fondo), puertas: v.corredizas === 1 && !(v.puertas > 0) ? 2 : Math.round(v.puertas ?? d.puertas), cajones: Math.round(v.cajones ?? d.cajones), entrepanos: Math.round(v.entrepanos ?? d.entrepanos), ...(kind === 'closet' && v.corredizas !== undefined && { puertaTipo: v.corredizas === 1 ? 'corrediza' : 'abatible' }) }
      // Los cajones y puertas que cuenta el asistente son del mueble completo: aquí se reparten por torre o módulo.
      const r = repartir(g.key, { largo: med.largo }, { ...(v.cajones !== undefined && { cajones: v.cajones }), ...(v.puertas !== undefined && !(v.corredizas === 1 && !(v.puertas > 0)) && { puertas: v.puertas }) }).values
      if (r.cajones !== undefined) med.cajones = r.cajones
      if (r.puertas !== undefined) med.puertas = kind === 'closet' && v.corredizas === 1 ? Math.max(2, r.puertas) : r.puertas
      if (r.modCajones !== undefined) med.modCajones = r.modCajones
      if (r.nMod !== undefined) med.nMod = r.nMod
      if (kind === 'closet' && r.torres !== undefined) med.divisiones = r.torres - 1
      return { kind: 'cotizar', type, q: 1, med, label }
    }
    if (type in types) return { kind: 'cotizar', type, q: n('cantidad', 1), label }
    return undefined
  }
  const t = TEMPLATES.find((x) => x.key === g.key)
  if (!t) return undefined
  const tt = templateOf(t.key), { patas, altoSinPatas, ...suyos } = v, nuevo: BaseState = { key: tt.key, values: { ...defaultValues(tt), ...suyos }, opts: { ...defaultOpts(quoterSettings(business).cfg, tt), cubierta: false } }
  // Un 0 aquí es «no se dijo»: el alto de la foto va del piso hasta arriba y las patas se le quitan al mueble.
  return { kind: 'base', state: ponerPatas(nuevo, { ...(suyos.alto > 0 && { alto: suyos.alto }), ...(patas > 0 && { patas }), ...(altoSinPatas > 0 && { cuerpo: altoSinPatas }) }).base, label: tt.name }
}

/** Lo que reconoció la foto, como trabajo listo para el Cotizador (siempre ahí, nunca en otra pestaña). */
export function formDeIntent(i: PhotoIntent, business: Business): EntradaItem {
  const nueva = (type: string, x: Partial<QuoterForm>): EntradaItem => ({ kind: 'form', label: i.label, form: nuevo({ type, q: 1, km: DEFAULT_FORM.km, suave: true, pint: false, cub: true, xmat: 0, xhrs: 0, ...x }) })
  switch (i.kind) {
    case 'product': return { kind: 'product', productId: i.product.id, q: i.q, label: i.label }
    case 'board': return nueva(BOARD_KEY, { board: i.board, q: i.q })
    case 'tablas': return nueva(TABLAS_KEY, { tablas: i.tablas })
    case 'serv': return { kind: 'form', label: i.label, form: formDeServicio(i.serv, business) }
    case 'cotizar': return nueva(i.type, { q: i.q, ...(i.med && { med: i.med }), ...(i.desk && { desk: i.desk }), ...(i.simple && { simple: i.simple }) })
    case 'base': {
      if (i.state.key === 'recepcion' && !(RECEPTION_KEY in quoterSettings(business).types)) {
        const v = i.state.values
        return nueva(RECEPTION_KEY, { recep: { largo: (v.ancho || 2400) / 10, alto: (v.alto || 1100) / 10, fondo: (v.fondo || 600) / 10, retorno: (v.retorno || 0) / 10, cajoneras: v.cajoneras ?? 1, cajones: v.cajones || 3, led: v.led ?? 1, lambrin: v.lambrin !== 0 } })
      }
      return { kind: 'form', label: i.label, form: nuevo(formDeBase(sellarBase(i.state, 4), business)) }
    }
  }
}
