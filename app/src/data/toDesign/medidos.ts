// Los muebles cotizados por medidas (cocina, TV, librero, baño, barra) armados como árbol de espacios, con las mismas reglas del despiece por
// medidas (`cutList`): los mismos módulos, puertas, cajones y repisas. Aquí no se importa `bases`: de ahí se usa para cobrar los bajos por metro.
import type { BaseState } from '../bases'
import { DEFAULT_SPECS, drawerModules, enBancoMed, modules, type CutSpec } from '../cutlist'
import { conReglas, DESIGN_KEY, enBancoDeMaterial, leaf, split, type Cubierta, type Cuerpo, type Design, type DNode, type PiezaLibre } from '../design'
import { armando, conPuertas, espacio, int, juntos, paraCajones, reparte, type Arma } from './comun'

/** Alto del zoclo de los bajos y del frente de un cajón apilado (mm), como en el despiece por medidas. */
const ZOCLO = 100, FRENTE = 180
export type Medido = Pick<CutSpec, 'kind' | 'largo' | 'alto' | 'fondo'>
export const MEDIDOS = ['bajo', 'alacena', 'tv', 'librero', 'bano', 'barra'] as const

/** Cajones y puertas de un mueble de una sola caja. `alto` y `ancho`: el lugar por dentro (mm). */
function frente(s: CutSpec, ancho: number, alto: number, e: number): DNode {
  const k = int(s.puertas), c = int(s.cajones), r = int(s.entrepanos), div = int(s.divisiones), n = div + 1, hueco = (ancho - div * e) / n
  const repisas = (q: number, secciones: number) => juntos('col', reparte(q, secciones).map((x) => espacio(0, x)))
  if (!c) return conPuertas(k, repisas(r, n))
  // Los que llenan casi todo el alto se reparten en él; si no, van apilados abajo con su frente de 18 cm y arriba queda abierto.
  const pila = (libre: number, solos: boolean, q: number): DNode => {
    const th = Math.min(FRENTE - 3, libre / c - 3), caj = paraCajones(c, th, e, true)
    return (solos && libre / c <= 300) || libre - caj - e < 100 ? leaf('cajones', c) : split('row', [espacio(0, q), leaf('cajones', c)], [null, Math.round(caj)])
  }
  if (div) return split('col', [pila(alto, k > 0, 0), conPuertas(k, repisas(r, div))], [Math.round(hueco), null])
  if (!k) return pila(alto, false, Math.max(0, r - 1))
  // La tabla que divide los cajones de las puertas cuenta como una de sus repisas.
  const th = Math.min(FRENTE, (alto + 2 * e) / 2 / c) - 3
  return split('row', [leaf('cajones', c), conPuertas(k, espacio(0, Math.max(0, r - 1)))], [Math.round(paraCajones(c, th, e, false, true)), null])
}

/** El mueble por medidas listo para el 3D. `cubierta`: la comprada, que va encima del alto. */
export function muebleMedido(s: CutSpec, e: number, o: { cubierta?: Cubierta; sinFondo?: boolean } = {}): Arma {
  const mm = (x: number) => Math.round(Math.max(0, x) * 10), W = mm(s.largo), H = mm(s.alto), D = mm(s.fondo), cub = o.cubierta, fondo = !(o.sinFondo || s.sinFondo), armado: NonNullable<Design['armado']> = { fondo: 'sobrepuesto' }
  const mide = { ancho: W, alto: H + (cub?.esp ?? 0), fondo: D }, conCub = cub && { cubierta: cub }
  if (s.kind !== 'bajo' && s.kind !== 'alacena') return { root: frente(s, W - 2 * e, H - 2 * e, e), zoclo: 0, mide, resto: { fondo, armado, ...conCub } }
  const bajo = s.kind === 'bajo', y = bajo ? ZOCLO : 0, ws = modules(s).map(mm), conCajones = drawerModules(s), k = int(s.puertas), n = int(s.divisiones) + 1
  const suArmado: Design['armado'] = bajo ? { ...armado, niveladoras: 4 } : { ...armado, soportes: 2, traseras: 1 }
  // Un módulo angosto lleva una sola puerta, igual que en su despiece.
  const root = (i: number): DNode => (i < conCajones ? leaf('cajones', int(s.cajones)) : conPuertas(ws.length > 1 && ws[i] <= 600 ? Math.min(1, k) : k, juntos('col', reparte(int(s.entrepanos), n).map((q) => espacio(0, q)))))
  if (!bajo && ws.length === 1) return { root: root(0), zoclo: 0, mide, resto: { fondo, armado: suArmado, ...conCub } }
  const cuerpos: Cuerpo[] = [], libres: PiezaLibre[] = []
  ws.forEach((w, i) => {
    const x = ws.slice(0, i).reduce((a, b) => a + b, 0), va = i === ws.length - 1 ? W - x : w
    // Donde ya hay banco de material, los de puertas van sin caja: su marco y sus puertas.
    if (enBancoMed(s) && i >= conCajones) {
      cuerpos.push({ id: `modulo${i + 1}`, n: ws.length > 1 ? `Módulo ${i + 1}` : 'Mueble', x, y, z: 0, w: va, h: H - y, d: D, ancla: { x: 'p', y: 'e', z: 'e' }, design: { v: 2, root: conPuertas(ws.length > 1 && w <= 600 ? 1 : k, leaf()), zoclo: 0, ...enBancoDeMaterial() } })
      return
    }
    cuerpos.push({ id: `modulo${i + 1}`, n: ws.length > 1 ? `Módulo ${i + 1}` : 'Mueble', x, y, z: 0, w: va, h: H - y, d: D, ancla: { x: 'p', y: 'e', z: 'e' }, design: { v: 2, root: root(i), zoclo: 0, fondo, armado: suArmado, ...(bajo && { arriba: 'amarres' as const }) } })
    if (bajo) libres.push({ id: `zoclo${i + 1}`, n: 'Zoclo', mat: 'tablero', eje: 'z', x, y: 0, z: D - 60 - e, w: va, h: ZOCLO, d: e, e: 'D---', ancla: { x: 'p', y: 'i', z: 'f' } })
  })
  return { root: leaf(), zoclo: 0, mide, resto: { sinCaja: true, fondo: false, armado, cuerpos, ...(libres.length && { libres }), ...conCub } }
}

/** El bajo de siempre de ese largo (mm), sin cubierta: vale justo su precio por metro y con él se compara el que se editó en 3D. `de`: el largo con que
 *  se cotizó; lleva los módulos de ese largo, estirados, para que un centímetro más nunca lo abarate por cambiar de módulos. */
export function bajoDeSiempre(ancho: number, opts: BaseState['opts'], de = ancho, /** Se armó con las reglas de hoy: se compara contra uno igual. */ frentes?: Design['frentes']): BaseState {
  const { root, resto, mide } = armando(frentes === 'dentro', () => muebleMedido({ ...DEFAULT_SPECS.bajo, largo: de / 10, tv: 3 }, opts.esp)), m = mide!, d: Design = { v: 2, root, zoclo: 0, fondo: false, ...resto, para: { W: m.ancho, H: m.alto, D: m.fondo } }
  return { key: DESIGN_KEY, values: { ...m, ancho }, opts, design: frentes ? conReglas(d, false, frentes) : d }
}
