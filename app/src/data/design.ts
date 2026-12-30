// Diseñador de muebles por módulos: el mueble es una caja que se divide en columnas y niveles; cada espacio lleva
// algo (repisas, tubo, puerta, cajones o nada). De ahí salen la vista 3D, el despiece, los herrajes y el precio (con el
// mismo cálculo de Bases: el diseño vive en BaseState.design con la clave «disenador»). Medidas en mm.
import type { BaseOpts, BPiece, Built, CubiertaTipo, Extra, FrontPart, Hardware } from './bases'
import { accDe, FUENTE, jalaDe, LED, nombreCompra, nombreJala, type AccItem, type Jala, type Medida } from './accesorios'
import { conTope, corredizaConFijo, FIJO, FIJO_MIN, fijoSiempre, HOJA_ALTO, LUZ_FIJO, notaFijo, PUERTA_CORTA, puertaYFijo, tirasFijo } from './altos'
import { avisoHojaAncha, GOLA, hojaCorrediza, reglaDe, type ReglaCorrediza } from './corredizas'

export type Fill = 'abierto' | 'repisas' | 'tubo' | 'tubo2' | 'puerta' | 'puertas' | 'cajones'
export const FILL_LABEL: Record<Fill, string> = { abierto: 'Abierto', repisas: 'Repisas', tubo: 'Tubo', tubo2: 'Doble tubo', puerta: 'Puerta', puertas: '2 puertas', cajones: 'Cajones' }

// Los campos opcionales son de la versión 2 (`Design.v`): sin ellos el mueble sale idéntico a como salía antes.
export type Leaf = {
  id: string; kind: 'leaf'; fill: Fill
  /** Repisas o cajones; en `puertas`, cuántas si son 3 o más. */
  n: number
  /** Alto fijo (mm) del frente de cada cajón, de abajo hacia arriba; null = se reparte. */
  altos?: (number | null)[]
  /** A qué altura va cada repisa (mm, del piso del espacio a su cara de abajo), de abajo hacia arriba; null = se reparte. En los tubos, de arriba hacia abajo. */
  pos?: (number | null)[]
  /** Lo que va atrás de las puertas (repisas, tubo, divisiones y cajones con `interno`; ahí adentro no van otras puertas). */
  dentro?: DNode
  /** `puertas`: corredizas en riel doble J, metidas entre los costados; lo de adentro queda 10 cm más corto para el riel. */
  corrediza?: true
  /** Puertas que abren hacia arriba, con sus pistones. */
  abatible?: true
  /** Puertas o repisas de vidrio: no son tablero, se cobran por m². */
  vidrio?: true
  /** `cajones` que van atrás de una puerta: con su frente metido. Sin esto, atrás de una puerta no se arman. */
  interno?: true
  /** La caja del cajón, si él la cambió (mm): su alto y su largo hacia el fondo. Sin esto, la regla del taller (`cajaCajon`). */
  caja?: { h?: number; l?: number }
  /** Los accesorios de este espacio. Los de una puerta o un cajón dicen en cuál (`Acc.i`). */
  acc?: Acc[]
  /** La jaladera de cada puerta o cajón, en su orden; `null` = la del mueble. */
  jalas?: (Jala | null)[]
  /** El color de cada puerta o tapa de cajón, en su orden, y el de la caja de cada cajón; `null` = el de todas. */
  tonos?: (Tono | null)[]; tonosCaja?: (Tono | null)[]
}
/** Un color de tablero: cómo se llama, cómo se dibuja y, si es del muestrario, cuál es (para su foto). */
export type Tono = { n: string; hex: string; m?: string }
/** Lo que se pinta junto: el mueble completo, puertas y tapas de cajón, la caja de los cajones, divisiones y repisas, y el fondo. */
export type GrupoTono = 'todo' | 'frentes' | 'cajones' | 'dentro' | 'fondo'
/** Un accesorio puesto. `k` = su id del catálogo (`accesorios.ts`). Medidas y lugar en mm; lo que falta se acomoda solo. */
export type Acc = {
  id: string; k: string
  /** Desde la esquina de abajo a la izquierda de su espacio (en la cubierta y en un frente, de ellos). Si ya no cabe ahí, se recorre. */
  x?: number; y?: number
  w?: number; h?: number; d?: number
  n?: number
  /** `frente` y `cajon`: en cuál puerta o cajón va (0 = el primero). */
  i?: number
  /** `lado`: en cuál costado. Sin esto, el izquierdo. */
  lado?: 'd'
}
export type Split = { id: string; kind: 'split'; /** col = lado a lado; row = uno arriba de otro (el primero es el de arriba). */ dir: 'col' | 'row'; parts: DNode[]; /** Medida fija de cada parte (mm); null = se reparte. */ sizes: (number | null)[]; /** La tabla de arriba es la del maletero. */ maletero?: true; /** Se partió al soltar algo aquí (`designMove`): `id` = lo que se soltó; si se va, se vuelve a juntar. `tablas`: sus tablas eran las repisas del espacio. */ hecho?: { id: string; tablas?: true } }
export type DNode = Leaf | Split
/** `tablero`: del mismo tablero, encima de los laterales (en lugar del techo). Los demás son comprados, van sobre el techo y se cobran por metro. */
export type Cubierta = { mat: 'tablero' | CubiertaTipo; /** Grueso (mm); de tablero va en capas del grueso del mueble. */ esp: number; /** Lo que vuela al frente, a la izquierda y a la derecha (mm). */ vuelo: { f: number; i: number; d: number } }
/** Cómo sigue una pieza suelta al mueble cuando cambia de tamaño, en cada eje: pegada al inicio, al centro, al final, estirada entre las dos orillas o en proporción. */
export type Ancla = 'i' | 'c' | 'f' | 'e' | 'p'
type Eje = 'x' | 'y' | 'z'
type Lugar = { /** Desde la esquina de atrás, abajo, izquierda del mueble sin patas (mm). */ x: number; y: number; z: number; w: number; h: number; d: number; /** Sin decirla, se saca de dónde está. */ ancla?: Partial<Record<Eje, Ancla>> }
/** Una pieza que no es de la caja: mesas, escritorios, cabeceras, faldones, patas. */
export type PiezaLibre = Lugar & {
  id: string; /** Cómo se llama en el despiece. */ n: string
  /** `madera` y `metal` son patas compradas (por pieza); `mdf` es de 3 mm; vidrio y espejo van por m²; el tubo para colgar, por metro. */
  mat: 'tablero' | 'mdf' | 'madera' | 'metal' | 'vidrio' | 'espejo' | 'tubo'
  /** Hacia dónde va el grueso (y = acostada, x = de costado, z = de frente); esa medida la pone el material. En las patas no cuenta. */
  eje: Eje
  /** Tableros pegados uno sobre otro. */ capas?: number
  /** Canto: largo 1, largo 2, ancho 1 y ancho 2. El largo es el ancho del mueble (en la de costado, su alto). */ e?: string
  /** Cuántas iguales, cada una corrida `paso` de la anterior. */ q?: number; paso?: Partial<Record<Eje, number>>
  /** La agregó él en el 3D: en un clóset, que va por metro, se cobra aparte. */ nueva?: true
}
/** Otra caja completa dentro del mismo mueble (la cajonera de un escritorio, un buró de la cabecera, la alacena de arriba). */
export type Cuerpo = Lugar & { id: string; n?: string; design: Design; /** Es una de varias cajas independientes: al cambiar de medida, las de junto se recorren. */ nueva?: true }
export type Design = {
  root: DNode; /** Alto del zoclo (0 = sin zoclo). */ zoclo: number; /** Lleva fondo de 3 mm. */ fondo: boolean
  /** 2 = usa algo que una app vieja no entiende (cortaría o cobraría mal): sus piezas se fijan al entrar a una obra. */
  v?: 2
  cubierta?: Cubierta
  /** Armado como los muebles del catálogo: cómo va el fondo, si lleva amarre atrás del zoclo y soportes a la pared. Lo pone `toDesign`. */
  armado?: { fondo: 'sobrepuesto' | 'embutido'; amarre?: true; soportes?: number; /** Patas niveladoras. */ niveladoras?: number; /** Traseras de 12 cm para fijar a la pared: 1 arriba, 2 arriba y abajo. */ traseras?: 1 | 2; /** En mesas y escritorios la de arriba es su faldón (o amarre) y mide esto (mm); la de abajo, un amarre de 10 cm. */ faldon?: number }
  /** El mueble del catálogo de donde salió, para poder regresar a él. */
  origen?: { key: string; values: Record<string, number>; opts: BaseOpts; /** Cómo se llama, si no es del catálogo (uno cotizado por medidas: `key` empieza con «cot_»). */ nombre?: string
    /** Si el del catálogo tiene precio de lista: sus medidas (`de`) y cómo quedó recién pasado al 3D. Sin mover nada vale lo mismo y de ahí sube o baja en proporción. Los diseños guardados sin esto siguen por material. */
    lista?: { de: Record<string, number>; mide: Record<string, number>; design: Design } }
  /** Lo que se supuso al leer una foto y hay que confirmar. */
  revisa?: { id: string; que: string }[]
  /** Sin caja: solo piezas sueltas, otros cuerpos y cubierta. */
  sinCaja?: true
  /** Puertas y cajones metidos entre las tablas, al ras, o por fuera tapando el canto; los dos con 3 mm de luz por orilla. Sin esto, como se armaba antes. */
  frentes?: 'dentro' | 'fuera'
  /** La de arriba y la de abajo van iguales, a todo lo ancho, y los costados entre ellas (así los arma el taller). Sin zoclo; se pone con `setATope`. Sin esto, la base va entre los costados. */
  aTope?: true
  /** Lo que él escogió arriba de las puertas en lo que pasa de 2.44 m: con fijo (`alto` en mm; sin él, el que haga falta) o sin fijo. Sin esto manda la regla con que se hizo (`tv`). Vale también en lo guardado de antes. */
  fijo?: { si: boolean; alto?: number }
  /** Sin base: abierto al piso (tampoco lleva zoclo). */
  sinBase?: true
  /**
   * Clóset empotrado: los lados, el fondo, el techo y el piso son los de la casa. Solo lleva un marco de canto al frente, pegado al muro
   * (`marco` = su ancho hacia adentro, mm). `antes` = lo que traía, para regresarlo si se quita. Se pone con `setEmpotrado`.
   */
  empotrado?: { marco: number; /** No es un clóset: es un hueco del banco de material de una cocina. */ banco?: true; antes: Pick<Design, 'zoclo' | 'fondo' | 'sinBase' | 'arriba' | 'armado' | 'cubierta'> & { /** Las patas o ruedas que traía. */ apoyo?: BaseOpts['apoyo']; patas?: number } }
  /** Qué lleva arriba en lugar del techo: dos amarres de 10 cm (bajos de cocina y baño) o nada. */
  arriba?: 'amarres' | 'abierto'
  /** El del catálogo no lleva jaladeras: no se cuentan ni se cobran hasta que él escoja una. */
  sinJaladeras?: true
  libres?: PiezaLibre[]
  cuerpos?: Cuerpo[]
  /** Las medidas del mueble (sin patas) con que se escribieron `libres` y `cuerpos`: con otras se acomodan solos (`estira`). */
  para?: { W: number; H: number; D: number }
  /** LED, lambrín y demás que no es tablero. `de` = la medida con que se contó: `ancho` crece con el ancho (mm) y `area` con el frente (mm²). */
  extras?: (Extra & { de?: { ancho: number } | { area: number } })[]
  /** Los accesorios que van en la cubierta (tarja, parrilla). Solo en el diseño principal. */
  acc?: Acc[]
  /** La jaladera de todo el mueble cuando no es barra ni botón normal; también vale en sus `cuerpos`. */
  jala?: Jala
  /** Lo que va de otro color que el mueble: por grupo y pieza por pieza (el de cada frente va en su espacio, `Leaf.tonos`). Se pone con `ponTono`. */
  tonos?: Partial<Record<GrupoTono, Tono>> & { piezas?: { ref: BoxRef; c: Tono }[] }
}

export const DESIGN_KEY = 'disenador'
const uid = () => Math.random().toString(36).slice(2, 10)
export const leaf = (fill: Fill = 'abierto', n = 0): Leaf => ({ id: uid(), kind: 'leaf', fill, n })
export const split = (dir: 'col' | 'row', parts: DNode[], sizes?: (number | null)[]): Split => ({ id: uid(), kind: 'split', dir, parts, sizes: sizes ?? parts.map(() => null) })

/** Lo normal del marco de un clóset empotrado: de canto y pegado al muro (mm). */
export const MARCO = 70
/** Un hueco del banco de material de una cocina: sin caja, solo su marco y lo que lleve al frente. */
export const enBancoDeMaterial = (): Omit<Design, 'root' | 'zoclo'> => ({ fondo: false, sinBase: true, armado: { fondo: 'sobrepuesto' }, empotrado: { marco: MARCO, banco: true, antes: { zoclo: 0, fondo: false, arriba: 'amarres' } } })
/** La cajonera de un clóset siempre es de 50 cm de ancho con sus tablas: 47 por dentro. */
export const CAJONERA = 470
/** Lo que miden de alto sus cajones: 30 cm cada uno; de 3 en adelante, 90 entre todos. */
export const altoCajonera = (n: number) => 300 * Math.min(3, Math.max(1, n))
/** Una puerta de clóset con su maletero y lo demás atrás. */
export const conMaleteroAtras = (puerta: Leaf, abajo: DNode, alto: number): Leaf => ({ ...puerta, dentro: alto ? { ...split('row', [leaf(), abajo], [alto, null]), maletero: true } : abajo })
/** Cajonera del clóset de la casa: puerta arriba con su maletero y repisas, y los cajones a la vista abajo. */
export const cajonera = (cajones: number, repisas: number, maletero: number): Split => split('row', [conMaleteroAtras(leaf('puerta'), repisas ? leaf('repisas', repisas) : leaf(), maletero), leaf('cajones', cajones)], [null, altoCajonera(cajones)])
/** El clóset de la casa: empotrado, cajonera de 50 con su puerta, dos puertas grandes con dos tubos y el fijo corrido arriba de 2.44. */
export const closetModelo = (): Design => ({
  v: 2, zoclo: 0, fondo: false, sinBase: true, empotrado: { marco: MARCO, antes: { zoclo: 0, fondo: true } },
  root: split('col', [cajonera(3, 2, 500), conMaleteroAtras(leaf('puertas'), leaf('tubo2'), 500)], [CAJONERA, null]),
})

export const DEFAULT_DESIGN: Design = { zoclo: 0, fondo: true, root: split('col', [split('row', [leaf('repisas', 1), leaf('tubo')], [350, null]), split('row', [leaf('repisas', 1), leaf('repisas', 4)], [350, null])]) }

/** Diseños para empezar (medidas sugeridas en `v`). */
export const DESIGN_PRESETS: { name: string; v: { ancho: number; alto: number; fondo: number }; make: () => Design }[] = [
  { name: 'Closet Houselite', v: { ancho: 1600, alto: 2600, fondo: 600 }, make: closetModelo },
  { name: 'Closet de 2 torres', v: { ancho: 1800, alto: 2400, fondo: 600 }, make: () => ({ zoclo: 0, fondo: true, root: split('col', [split('row', [leaf('repisas', 1), leaf('tubo')], [350, null]), split('row', [leaf('repisas', 1), leaf('repisas', 4)], [350, null])]) }) },
  { name: 'Closet con cajonera', v: { ancho: 2400, alto: 2400, fondo: 600 }, make: () => ({ zoclo: 0, fondo: true, root: split('col', [split('row', [leaf('repisas', 1), leaf('tubo')], [350, null]), split('row', [leaf('repisas', 1), leaf('repisas', 2), leaf('cajones', 4)], [350, null, 800]), split('row', [leaf('repisas', 1), leaf('tubo2')], [350, null])]) }) },
  { name: 'Ropero con puertas', v: { ancho: 1200, alto: 2000, fondo: 550 }, make: () => ({ zoclo: 80, fondo: true, root: split('row', [leaf('puertas'), leaf('cajones', 2)], [null, 400]) }) },
  { name: 'Librero', v: { ancho: 1200, alto: 1800, fondo: 300 }, make: () => ({ zoclo: 80, fondo: true, root: split('col', [leaf('repisas', 4), leaf('repisas', 4)]) }) },
  { name: 'Mueble de TV', v: { ancho: 1800, alto: 500, fondo: 400 }, make: () => ({ zoclo: 0, fondo: true, root: split('col', [leaf('puerta'), leaf('abierto'), leaf('cajones', 2)], [450, null, 450]) }) },
  { name: 'Cajonera', v: { ancho: 600, alto: 900, fondo: 500 }, make: () => ({ zoclo: 80, fondo: true, root: leaf('cajones', 4) }) },
  { name: 'Closet de 3 torres con puertas', v: { ancho: 2400, alto: 2400, fondo: 600 }, make: () => ({ zoclo: 80, fondo: true, root: split('col', [split('row', [leaf('puertas'), leaf('cajones', 2)], [null, 450]), leaf('puertas'), split('row', [leaf('puertas'), leaf('cajones', 2)], [null, 450])]) }) },
  { name: 'Cómoda de 6 cajones', v: { ancho: 1200, alto: 850, fondo: 450 }, make: () => ({ zoclo: 80, fondo: true, root: split('col', [leaf('cajones', 3), leaf('cajones', 3)]) }) },
  { name: 'Buró', v: { ancho: 450, alto: 550, fondo: 400 }, make: () => ({ zoclo: 60, fondo: true, root: split('row', [leaf('abierto'), leaf('cajones', 2)], [140, null]) }) },
  { name: 'Zapatera', v: { ancho: 800, alto: 1200, fondo: 350 }, make: () => ({ zoclo: 60, fondo: true, root: split('col', [leaf('repisas', 5), leaf('repisas', 5)]) }) },
  { name: 'Despensero', v: { ancho: 800, alto: 2100, fondo: 500 }, make: () => ({ zoclo: 80, fondo: true, root: split('row', [leaf('puertas'), leaf('cajones', 2), leaf('puertas')], [null, 400, 700]) }) },
  { name: 'Mueble de baño', v: { ancho: 900, alto: 750, fondo: 450 }, make: () => ({ zoclo: 100, fondo: true, root: split('col', [leaf('puertas'), leaf('cajones', 3)], [null, 350]) }) },
  { name: 'Centro de entretenimiento', v: { ancho: 2400, alto: 1900, fondo: 400 }, make: () => ({ zoclo: 60, fondo: true, root: split('col', [split('row', [leaf('repisas', 3), leaf('puerta')], [null, 500]), split('row', [leaf('repisas', 1), leaf('abierto'), leaf('cajones', 2)], [350, null, 400]), split('row', [leaf('repisas', 3), leaf('puerta')], [null, 500])], [500, null, 500]) }) },
  { name: 'Caja vacía', v: { ancho: 1000, alto: 1000, fondo: 500 }, make: () => ({ zoclo: 0, fondo: true, root: leaf('abierto') }) },
]

// ── Edición del árbol ───────────────────────────────────────────────────────────────────────────────────────────────
const mapNode = (n: DNode, id: string, fn: (x: DNode) => DNode): DNode => (n.id === id ? fn(n) : n.kind === 'split' ? { ...n, parts: n.parts.map((p) => mapNode(p, id, fn)) } : n.dentro ? { ...n, dentro: mapNode(n.dentro, id, fn) } : n)
export const findNode = (n: DNode, id: string): DNode | undefined => (n.id === id ? n : n.kind === 'split' ? n.parts.map((p) => findNode(p, id)).find(Boolean) : n.dentro && findNode(n.dentro, id))
export function parentOf(n: DNode, id: string): Split | undefined {
  if (n.kind !== 'split') return n.dentro && parentOf(n.dentro, id)
  if (n.parts.some((p) => p.id === id)) return n
  for (const p of n.parts) { const r = parentOf(p, id); if (r) return r }
  return undefined
}

/** Divide un espacio en `count` partes (lo que tenía se queda en la primera). */
/** La primera parte conserva el id del espacio, para que siga elegido después de dividir. */
export const divide = (d: Design, id: string, dir: 'col' | 'row', count: number): Design => ({ ...d, root: mapNode(d.root, id, (x) => split(dir, [x, ...Array.from({ length: Math.max(1, count - 1) }, () => leaf())])) })
export const setFill = (d: Design, id: string, fill: Fill, n?: number): Design => {
  const root = mapNode(d.root, id, (x) => (x.kind === 'leaf' ? ajustaListas(x, fill, n ?? (fill === 'repisas' ? Math.max(1, x.n || 2) : fill === 'cajones' ? Math.max(1, x.n || 3) : 0)) : x))
  return fill === 'cajones' && esInterior(root, id) ? { ...d, v: 2, root: mapNode(root, id, internos) } : { ...d, root }
}
/** Ese espacio va atrás de una puerta. */
export const esInterior = (n: DNode, id: string): boolean => (n.kind === 'split' ? n.parts.some((p) => esInterior(p, id)) : !!n.dentro && !!findNode(n.dentro, id))
/** Lo mismo con melamina donde llevaba vidrio, para saber cuánto cuesta el vidrio de más. */
export const sinVidrio = (n: DNode): DNode => { if (n.kind === 'split') return { ...n, parts: n.parts.map(sinVidrio) }; const { vidrio: _v, ...x } = n; return x.dentro ? { ...x, dentro: sinVidrio(x.dentro) } : x }
/** Lo mismo, listo para ir atrás de una puerta: sus cajones con el frente metido, y sin puertas propias (queda lo que tapaban). */
export const internos = (n: DNode): DNode => (n.kind === 'split' ? { ...n, parts: n.parts.map(internos) } : n.fill === 'cajones' ? internoDe(n) : n.fill === 'puerta' || n.fill === 'puertas' || (n.fill === 'abierto' && n.dentro) ? { ...(n.dentro ? internos(n.dentro) : leaf()), id: n.id } : n)
/** Un espacio con cajones listo para ir atrás de una puerta; ahí la cerradura no se alcanza. */
const internoDe = ({ acc, ...n }: Leaf): Leaf => { const a = acc?.filter((x) => x.k !== 'cerradura'); return { ...n, interno: true, ...(a?.length && { acc: a }) } }
/** Pasa a `r` los accesorios y las jaladeras de `x` que siguen teniendo dónde ir: los de un frente, si sigue ese frente; los de adentro, al espacio o atrás de sus puertas. */
export function conLoDe(x: Leaf, r: Leaf): Leaf {
  if (!x.acc?.length && !x.jalas && !x.tonos && !x.tonosCaja) return r
  const clase = (n: Leaf) => (n.fill === 'cajones' ? 'c' : puertasDe(n) ? 'p' : ''), que = clase(r), igual = !!que && clase(x) === que, k = cuantosFrentes(r)
  const frente = igual ? (x.acc ?? []).filter((a) => enFrente(a) && (a.i ?? 0) < k) : [], dentro = (x.acc ?? []).filter((a) => !enFrente(a)), jalas = igual ? x.jalas?.slice(0, k) : undefined, tonos = igual ? x.tonos?.slice(0, k) : undefined, tonosCaja = igual && que === 'c' ? x.tonosCaja?.slice(0, k) : undefined
  const suyos = que ? frente : dentro.filter((a) => accDe(a.k)?.va !== 'llena' || r.fill === 'abierto'), atras = que === 'p' && dentro.length ? r.dentro ?? leaf() : undefined
  return { ...r, ...(suyos.length && { acc: suyos }), ...(jalas?.some((j) => j) && { jalas }), ...(tonos?.some(Boolean) && { tonos }), ...(tonosCaja?.some(Boolean) && { tonosCaja }), ...(atras?.kind === 'leaf' && { dentro: { ...atras, acc: [...(atras.acc ?? []), ...dentro] } }) }
}
/** Cambia lo que lleva un espacio sin dejar medidas fijas que ya no le tocan (los cajones y repisas que quedan conservan la suya). */
function ajustaListas(de: Leaf, fill: Fill, n: number): Leaf {
  const { altos, pos, dentro, corrediza, abatible, vidrio, interno, caja, acc: _acc, jalas: _jalas, ...x } = de
  const lista = (l: (number | null)[] | undefined, suya: boolean) => { const r = suya && l ? Array.from({ length: fill === 'tubo2' ? Math.max(2, Math.round(n)) : Math.max(1, Math.round(n)) }, (_, i) => l[i] ?? null) : []; return r.some((v) => v != null) ? r : undefined }
  const a = lista(altos, fill === 'cajones'), p = lista(pos, fill === 'repisas' || ((fill === 'tubo' || fill === 'tubo2') && fill === x.fill))
  // Con un cajón fijo de menos, alguno tiene que absorber lo que queda.
  if (a && !a.includes(null)) a[a.length - 1] = null
  const puertas = fill === 'puerta' || fill === 'puertas', igual = x.fill === fill || (puertas && (x.fill === 'puerta' || x.fill === 'puertas'))
  return conLoDe(de, {
    ...x, fill, n, ...(a?.some((v) => v != null) && { altos: a }), ...(p && { pos: p }), ...(dentro && puertas && { dentro }),
    ...(corrediza && fill === 'puertas' && { corrediza }), ...(abatible && puertas && { abatible }), ...(vidrio && igual && { vidrio }), ...(interno && fill === 'cajones' && { interno }), ...(caja && fill === 'cajones' && { caja }),
  })
}
/** Quita la división: el grupo vuelve a ser un solo espacio (con lo que tenía su primera parte si era un espacio). */
export function unsplit(d: Design, id: string): Design {
  const p = parentOf(d.root, id)
  if (!p) return d
  const first = p.parts[0]
  return { ...d, root: mapNode(d.root, p.id, () => (first.kind === 'leaf' ? { ...first, id: uid() } : leaf())) }
}
/** El alto o el largo de la caja de esos cajones (mm); null = la regla del taller. */
export function setCaja(d: Design, id: string, que: 'h' | 'l', mm: number | null): Design {
  return { ...d, root: mapNode(d.root, id, (x) => { if (x.kind !== 'leaf') return x; const { caja, ...r } = x, { [que]: _q, ...c } = caja ?? {}, y = { ...c, ...(mm && mm > 0 && { [que]: Math.round(mm) }) }; return { ...r, ...(Object.keys(y).length > 0 && { caja: y }) } }) }
}
/** Medida fija (mm) de una parte dentro de su grupo; null = automática. */
export function setSize(d: Design, id: string, mm: number | null): Design {
  const p = parentOf(d.root, id)
  if (!p) return d
  const i = p.parts.findIndex((x) => x.id === id)
  return { ...d, root: mapNode(d.root, p.id, (x) => (x.kind === 'split' ? { ...x, sizes: x.sizes.map((s, k) => (k === i ? (mm && mm > 0 ? Math.round(mm) : null) : s)) } : x)) }
}

const reId = (n: DNode): DNode => (n.kind === 'leaf' ? { ...n, id: uid(), ...(n.dentro && { dentro: reId(n.dentro) }), ...(n.acc && { acc: n.acc.map((a) => ({ ...a, id: uid() })) }) } : { ...n, id: uid(), parts: n.parts.map(reId) })
const cajonesDe = (n: DNode): number => (n.kind === 'split' ? n.parts.reduce((a, p) => a + cajonesDe(p), 0) : n.fill === 'cajones' ? Math.max(1, Math.round(n.n)) : 0)
const firstLeaf = (n: DNode): Leaf => (n.kind === 'leaf' ? n : firstLeaf(n.parts[0]))

/** Lo que se le puede poner a un espacio con un toque: lo sencillo y combinaciones ya armadas. */
export const COMBOS: { name: string; make: () => DNode }[] = [
  { name: 'Abierto', make: () => leaf('abierto') },
  { name: 'Repisas', make: () => leaf('repisas', 3) },
  { name: 'Tubo', make: () => leaf('tubo') },
  { name: 'Doble tubo', make: () => leaf('tubo2') },
  { name: 'Puerta', make: () => leaf('puerta') },
  { name: '2 puertas', make: () => leaf('puertas') },
  { name: 'Cajones', make: () => leaf('cajones', 3) },
  { name: 'Repisa y tubo', make: () => split('row', [leaf('repisas', 1), leaf('tubo')], [350, null]) },
  { name: 'Tubo y cajones', make: () => split('row', [leaf('tubo'), leaf('cajones', 3)], [null, 600]) },
  { name: 'Repisas y cajones', make: () => split('row', [leaf('repisas', 3), leaf('cajones', 2)], [null, 400]) },
  { name: 'Puertas y cajones', make: () => split('row', [leaf('puertas'), leaf('cajones', 2)], [null, 400]) },
  { name: 'Nicho y puerta', make: () => split('row', [leaf('abierto'), leaf('puerta')], [300, null]) },
]
/** Pone en un espacio algo del catálogo; regresa también qué espacio queda elegido. */
export function applyCombo(d: Design, id: string, make: () => DNode, room?: { w: number; h: number }): { design: Design; id: string } {
  let made = make()
  // Si la medida fija de la combinación no cabe bien en el espacio (más de 60 %), se reparte parejo.
  if (made.kind === 'split' && room) {
    const avail = made.dir === 'col' ? room.w : room.h
    if (made.sizes.reduce<number>((a, s) => a + (s ?? 0), 0) > avail * 0.6) made = { ...made, sizes: made.parts.map(() => null) }
  }
  const adentro = esInterior(d.root, id) && !!cajonesDe(made)
  if (adentro) made = internos(made)
  const antes = findNode(d.root, id), node = made.kind !== 'leaf' ? made : antes?.kind === 'leaf' ? conLoDe(antes, { ...made, id }) : { ...made, id }
  return { design: { ...d, ...(adentro && { v: 2 as const }), root: mapNode(d.root, id, () => node) }, id: firstLeaf(node).id }
}
/** Otro espacio igual, pegado al elegido (en su mismo grupo; si es todo el mueble, se parte en dos columnas). */
export function duplicatePart(d: Design, id: string): { design: Design; id: string } {
  const n = findNode(d.root, id)
  if (!n) return { design: d, id }
  const copy = reId(n)
  const p = parentOf(d.root, id)
  if (!p) return { design: { ...d, root: split('col', [n, copy]) }, id: firstLeaf(copy).id }
  const i = p.parts.findIndex((x) => x.id === id)
  const sizes = p.sizes.length === p.parts.length ? p.sizes : p.parts.map(() => null)
  return { design: { ...d, root: mapNode(d.root, p.id, (x) => (x.kind === 'split' ? { ...x, parts: [...p.parts.slice(0, i + 1), copy, ...p.parts.slice(i + 1)], sizes: [...sizes.slice(0, i + 1), sizes[i], ...sizes.slice(i + 1)] } : x)) }, id: firstLeaf(copy).id }
}
/** Quita un espacio de su grupo (los demás se reparten el lugar). Si quedaba uno solo, el grupo desaparece. */
export function removePart(d: Design, id: string): Design {
  const p = parentOf(d.root, id)
  if (!p) return d
  const i = p.parts.findIndex((x) => x.id === id)
  const parts = p.parts.filter((_, k) => k !== i)
  if (parts.length === 1) return { ...d, root: mapNode(d.root, p.id, () => parts[0]) }
  return { ...d, root: mapNode(d.root, p.id, (x) => (x.kind === 'split' ? { ...x, parts, sizes: (p.sizes.length === p.parts.length ? p.sizes : p.parts.map(() => null)).filter((_, k) => k !== i).map((s, k, all) => (all.every((v) => v !== null) && k === all.length - 1 ? null : s)) } : x)) }
}
/** Agrega una torre (columna) al final del mueble. */
export function addColumn(d: Design): { design: Design; id: string } {
  const nl = leaf('repisas', 3)
  const r = d.root
  if (r.kind === 'split' && r.dir === 'col') return { design: { ...d, root: { ...r, parts: [...r.parts, nl], sizes: [...(r.sizes.length === r.parts.length ? r.sizes : r.parts.map(() => null)), null] } }, id: nl.id }
  return { design: { ...d, root: split('col', [r, nl]) }, id: nl.id }
}

/**
 * Arrastrar una división (o repisa fija) en el 3D: la parte de antes crece `delta` mm y la de después se encoge lo mismo.
 * `sizes` son las medidas reales del grupo al empezar a arrastrar. Se ajusta a centímetros y deja mínimo 10 cm por lado.
 */
export function dragDivider(d: Design, grabId: string, sizes: number[], delta: number, min = 100): Design {
  const [splitId, idx] = grabId.split(':')
  const i = Number(idx)
  if (!(i >= 0) || i + 1 >= sizes.length) return d
  const both = sizes[i] + sizes[i + 1]
  if (both < 2 * min) return d
  const a = Math.max(min, Math.min(both - min, Math.round((sizes[i] + delta) / 10) * 10))
  return { ...d, root: mapNode(d.root, splitId, (x) => (x.kind === 'split' ? { ...x, sizes: sizes.map((_s, k) => (k === i ? a : k === i + 1 ? Math.round((both - a) * 10) / 10 : (x.sizes[k] ?? null))) } : x)) }
}

// ── Acomodo ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export type Parte = 'lateral' | 'base' | 'techo' | 'zoclo' | 'amarre' | 'fondo' | 'cubierta' | 'division' | 'repisa_fija' | 'repisa' | 'tubo' | 'puerta' | 'cajon' | 'pata' | 'trasera' | 'libre' | 'accesorio' | 'fijo' | 'gola'
/** Qué pieza es una caja: `node` = el espacio (repisa, tubo, puerta, cajón) o el grupo (división, repisa fija); `i` = cuál, contando de abajo hacia arriba y de izquierda a derecha (las repisas fijas y los tubos, de arriba hacia abajo). `cuerpo` = de cuál de `Design.cuerpos` es; en una pieza suelta (`libre`), `node` es su id; en un accesorio, el id del `Acc` (no el del espacio) e `i` cuál de sus cajas. */
export type BoxRef = { node?: string; part: Parte; i?: number; cuerpo?: string }
export const mismaRef = (a?: BoxRef, b?: BoxRef) => !!a && !!b && a.part === b.part && a.node === b.node && a.cuerpo === b.cuerpo && (a.i ?? 0) === (b.i ?? 0)
/** Caja 3D: posición desde la esquina de atrás, abajo, izquierda (x a la derecha, y hacia arriba, z hacia el frente). */
export type Box = { name: string; role: 'casco' | 'fondo' | 'frente' | 'repisa' | 'tubo' | 'zoclo' | 'cubierta' | 'aparato' | 'tarja' | 'parrilla' | 'pared' | 'piso' | 'vidrio' | 'ref' | 'colchon' | 'tela' | 'madera'; x: number; y: number; z: number; w: number; h: number; d: number; /** Puertas: de qué lado van las bisagras. */ hinge?: 'l' | 'r'; /** Frentes de cajón. */ drawer?: boolean; /** Hoja corrediza: no gira, se recorre estos mm para abrir (negativo = a la izquierda). */ corre?: number; /** Hacia dónde ve el frente (normal +z si falta). */ face?: '+z' | '-z' | '+x' | '-x'; /** De qué parte del mueble es (ver `BoxRef`). */ ref?: BoxRef; /** Se puede arrastrar en el 3D: qué es (`id`), sobre qué eje se mueve y hacia dónde crece la medida. */ grab?: { id: string; axis: 'x' | 'y' | 'z'; sign: 1 | -1 }; /** Es un accesorio: qué es, cuántos lleva y a qué frente va pegado (se abre con él). `tabla`: es de tablero, va al despiece. */ acc?: { k: string; n?: number; pega?: BoxRef; tabla?: true }; /** Solo en frentes con jaladera especial o propia; sin esto se dibuja la del mueble. */ jala?: Jala; /** La puerta abre hacia arriba: gira de su orilla de arriba y su jaladera va abajo y acostada. */ sube?: true
  /** De otro color que el mueble. */ tono?: Tono
  /** La caja del cajón (mm): dónde empieza desde la esquina de abajo a la izquierda de su tapa, lo que mide por fuera y su corredera. */ caja?: { x: number; y: number; w: number; h: number; l: number; corr: number; tono?: Tono }
  /** Sus bisagras: cuántas y cuánto tapa la puerta la tabla donde van (negativo = va por dentro; sin él, no topa con una tabla). */ bis?: { n: number; v?: number } }
/** Unas piezas con su jaladera: para barrenar y para la obra. `n`, `l` y `a` como salen en el despiece, con `l` el lado largo. `alta`: tapa de cajón más alta que ancha (su ancho es `a`). */
export type JalaPuesta = { n: string; l: number; a: number; q: number; j: Jala; alta?: true }
export type Region = { id: string; x: number; y: number; w: number; h: number; fill: Fill; n: number; /** De cuál de los `cuerpos` es. */ cuerpo?: string }
export type DesignLayout = { /** Medida real (mm) de cada parte de cada grupo, por id del grupo. */ splits: Record<string, number[]>; boxes: Box[]; regions: Region[]; /** Lo que va atrás de las puertas. */ adentro: Region[]; pieces: BPiece[]; hw: Hardware; puertas: number; cajones: number; notes: string[]; ok: boolean; /** Lo que no cabe, en palabras (`x` = a lo ancho, `y` = a lo alto, `z` = a lo hondo). En un diseño de la versión 2 cualquiera deja `ok` en falso. */ faltas: Falta[]; /** LED, vidrio, patas sueltas… lo que no es tablero ni herraje. */ extras?: Extra[]; /** Los accesorios de adentro de los cajones: no se dibujan, pero se listan y se quitan. `pega` = su cajón. */ enCajon?: Box[]; /** Todos los frentes con su jaladera, si alguna es especial o propia. */ jalas?: JalaPuesta[] }
export type Falta = { eje: 'x' | 'y' | 'z'; texto: string }

const noHw = (): Hardware => ({ bis: 0, corr: {}, jal: 0, pata: 0, sop: 0, tubo: 0, riel: 0, piston: 0 })
/** Cuántas bisagras lleva una puerta según su alto (mm). */
export const hinges = (alto: number) => (alto <= 900 ? 2 : alto <= 1500 ? 3 : alto <= 2000 ? 4 : 5)
const SLIDES = [250, 300, 350, 400, 450, 500, 550, 600]

/** Lo menos que miden el frente de un cajón y un espacio (mm). */
export const CAJON_MIN = 90, ESPACIO_MIN = 60
const cmT = (mm: number) => `${Math.round(mm) / 10} cm`

/** Grueso real de la cubierta (mm): la de tablero va en capas completas. */
export const gruesoCubierta = (c: Cubierta | undefined, esp: number): number => (!c ? 0 : c.mat === 'tablero' ? Math.max(1, Math.round(c.esp / esp)) * esp : Math.max(1, c.esp))
/** Alto (mm) de cada cajón de un espacio, de abajo hacia arriba. Si todos traen medida fija, el de arriba cierra la cuenta. */
export function altosCajon(n: Leaf, fh: number): number[] {
  const k = Math.max(1, Math.round(n.n)), libre = fh - 3 * (k - 1)
  const fijos = Array.from({ length: k }, (_, i) => n.altos?.[i] ?? null)
  if (!fijos.includes(null)) fijos[k - 1] = null
  const autos = fijos.filter((x) => x == null).length, cada = (libre - fijos.reduce<number>((a, x) => a + (x ?? 0), 0)) / autos
  return fijos.map((x) => x ?? cada)
}
/** A qué altura queda cada repisa (mm, del piso del espacio a su cara de abajo): las sueltas se reparten entre las fijas. */
export function alturasRepisa(n: Leaf, h: number, esp: number): number[] {
  const k = Math.max(1, Math.round(n.n)), out: number[] = []
  for (let i = 0, piso = 0; i < k;) {
    let j = i
    while (j < k && n.pos?.[j] == null) j++
    const m = j - i, hueco = ((j < k ? n.pos![j]! : h) - piso - m * esp) / (m + 1)
    for (let q = 0; q < m; q++) out.push(piso + (q + 1) * hueco + q * esp)
    if (j < k) { out.push(n.pos![j]!); piso = n.pos![j]! + esp }
    i = j + 1
  }
  return out
}

/** Lo que mide el grueso de las repisas de un espacio: las de vidrio van de 6 mm. */
export const VIDRIO = 6
export const gruesoRepisa = (n: Leaf, esp: number): number => (n.vidrio ? VIDRIO : esp)
export const ALTO_TUBO = 25
export const tubosDe = (n: Leaf): number => (n.fill === 'tubo' ? 1 : n.fill === 'tubo2' ? Math.max(2, Math.round(n.n) || 0) : 0)
/** A qué altura va cada tubo (mm, del piso del espacio), de arriba hacia abajo; los que no tienen medida, donde siempre. */
export const alturasTubo = (n: Leaf, h: number): number[] => { const k = tubosDe(n); const out: number[] = []
  for (let i = 0; i < k; i++) {
    const auto = k === 2 && i ? h / 2 - 60 : h - 60 - (i * h) / k, j = n.pos?.findIndex((p, q) => q > i && p != null) ?? -1
    // Si el que sí tiene medida le estorba, se acomoda a la mitad de lo que le dejan.
    const alto = (i ? out[i - 1] : h) - ALTO_TUBO, bajo = j > 0 ? n.pos![j]! + ALTO_TUBO * (j - i) : ALTO_TUBO * (k - 1 - i)
    out.push(n.pos?.[i] ?? (n.pos && (auto > alto || auto < bajo) ? (alto + bajo) / 2 : auto))
  }
  return out
}

// ── Piezas sueltas y otros cuerpos ──────────────────────────────────────────────────────────────────────────────────
const LARGO = { x: 'w', y: 'h', z: 'd' } as const, EJES = ['x', 'y', 'z'] as const
/** El grueso de una pieza suelta (mm); nada en las patas, que tienen sus tres medidas. */
export const gruesoLibre = (p: PiezaLibre, esp: number): number | undefined => (p.mat === 'tablero' ? esp * Math.max(1, Math.round(p.capas ?? 1)) : p.mat === 'mdf' || p.mat === 'espejo' ? 3 : p.mat === 'vidrio' ? VIDRIO : undefined)
export const cuantasLibre = (p: PiezaLibre): number => Math.max(1, Math.min(40, Math.round(p.q ?? 1)))
/** De dónde se agarra algo que va de `a` a `a + l` en un mueble que mide `A`. */
export const anclaDe = (a: number, l: number, A: number, estira = true): Ancla => (estira && l > A / 2 ? 'e' : Math.abs(A - l - 2 * a) < 2 ? 'c' : A - l - a < a ? 'f' : 'i')
/** Las piezas sueltas y los otros cuerpos acomodados al tamaño que tiene ahora el mueble (sin patas). Con el mismo tamaño regresa el mismo diseño. */
export function estira(d: Design, W: number, H: number, D: number): Design {
  const p = d.para
  if (!(d.libres?.length || d.cuerpos?.length)) return d
  if (!p || (p.W === W && p.H === H && p.D === D)) return p ? d : { ...d, para: { W, H, D } }
  const de = { x: p.W, y: p.H, z: p.D }, a = { x: W, y: H, z: D }, r1 = (x: number) => Math.round(x * 10) / 10
  const uno = <T extends Lugar & Partial<Pick<PiezaLibre, 'q' | 'paso' | 'eje' | 'mat'>>>(o: T): T => {
    const out: T = { ...o, ...(o.paso && { paso: { ...o.paso } }) }, q = Math.max(1, Math.round(o.q ?? 1))
    for (const k of EJES) {
      if (a[k] === de[k]) continue
      const L = LARGO[k], paso = o.paso?.[k] ?? 0, crece = !(o.eje === k && o.mat !== 'madera' && o.mat !== 'metal'), largo = o[L] + Math.abs(paso) * (q - 1), ini = Math.min(o[k], o[k] + paso * (q - 1))
      const an = o.ancla?.[k] ?? anclaDe(ini, largo, de[k], crece || !!paso), dif = a[k] - de[k], x = a[k] / de[k]
      if (an === 'f') out[k] = r1(o[k] + dif)
      else if (an === 'c') out[k] = r1(o[k] + dif / 2)
      else if (an === 'e' && paso && q > 1) { out.paso![k] = r1(paso + (Math.sign(paso) * dif) / (q - 1)); if (paso < 0) out[k] = r1(o[k] + dif) }
      else if (an === 'e' && crece) out[L] = r1(o[L] + dif)
      else if (an === 'p') {
        out[k] = Math.round(o[k] * x)
        if (paso) out.paso![k] = r1(paso * x)
        else if (crece) out[L] = Math.round((o[k] + o[L]) * x) - out[k]
      }
    }
    return out
  }
  return { ...d, para: { W, H, D }, ...(d.libres && { libres: d.libres.map(uno) }), ...(d.cuerpos && { cuerpos: d.cuerpos.map(uno) }) }
}
/** Las tablas de atrás que lleva, de arriba hacia abajo: para fijarlo a la pared o, en mesas y escritorios, su faldón y su amarre. */
export function trasDe(d: Pick<Design, 'armado'>): { n: string; h: number; e: string }[] {
  const k = d.armado?.traseras ?? 0, f = d.armado?.faldon
  return ([f ? { n: f < 150 ? 'Amarre' : 'Faldón', h: f, e: f < 150 ? '----' : 'D---' } : { n: 'Trasera para fijar a la pared', h: 120, e: '----' }, f ? { n: 'Amarre', h: 100, e: '----' } : { n: 'Trasera para fijar a la pared', h: 120, e: '----' }]).slice(0, k)
}
/** Lo mismo sin las cajas que se pusieron arriba de otra: no le suman metros al frente. */
export function sinDeArriba(d: Design): Design {
  const c = d.cuerpos?.filter((x) => !(x.nueva && x.y >= 1))
  return !c?.length || c.length === d.cuerpos!.length ? d : { ...d, cuerpos: c }
}
/** El diseño de un cuerpo como se arma: con patas de madera, el que llega al piso va sin zoclo. */
export const disenoCuerpo = (c: Cuerpo, patas = 0): Design => { const { cuerpos: _c, libres: _l, para: _p, ...x } = c.design; return { ...x, v: 2, zoclo: patas > 0 && c.y < 1 ? 0 : x.zoclo } }

/** Se puede armar a tope: con base y con techo completo o cubierta del mismo tablero, sin zoclo, y que salga de una hoja. */
export const cabeATope = (d: Design): boolean => !d.sinCaja && !d.empotrado
/** Las reglas del taller para la caja de un cajón (mm): 5 cm menos que el fondo del mueble y 45 lo más; 2.5 cm menos que su claro. */
export const CAJON = { menosFondo: 50, maxLargo: 450, menosClaro: 25, maxAlto: 200, minAlto: 100, menosCara: 100, maxCara: 300 } as const
/** Lo que mide de alto la caja según su cara: 10 cm menos, entre 10 y 20; las caras de menos de 15 llevan una más chica (10 → 7.5). */
export const altoCaja = (cara: number): number => (cara < 150 ? Math.max(50, Math.min(CAJON.minAlto, Math.round(cara - 25))) : Math.max(CAJON.minAlto, Math.min(CAJON.maxAlto, Math.round(cara - CAJON.menosCara))))
/** Los muebles que van colgados en la pared: ahí los laterales van completos y lo demás entre ellos. Los de tele no: van como los de piso. */
export const AEREOS = new Set(['alacena', 'sobre_refri', 'esquinero_alto', 'cubo', 'botiquin', 'buro_flotante', 'vanity_flotado', 'escritorio_flotante', 'lavanderia', 'estacion_barberia', 'cot_alacena'])
/** Cómo se arma lo nuevo (`tv: 5`): arriba y abajo iguales a todo lo ancho (menos los aéreos) y los frentes por dentro, al ras. */
export function conReglas(d: Design, aereo = false, frentes: NonNullable<Design['frentes']> = 'dentro'): Design {
  const { aTope: _a, ...r } = conFrentesEn(d, frentes)
  return { ...r, ...(!aereo && !d.sinCaja && { aTope: true as const }), ...(r.cuerpos && { cuerpos: r.cuerpos.map((c) => { const { aTope: _t, ...x } = c.design; return { ...c, design: { ...x, ...(!aereo && { aTope: true as const }) } } }) }) }
}
/** Los frentes por dentro o por fuera, en todas sus cajas. Por dentro la cubierta ya no vuela para taparlos: arriba y abajo miden lo mismo de fondo. */
export function conFrentesEn(d: Design, frentes: NonNullable<Design['frentes']>): Design {
  const c = d.cubierta, ras = frentes === 'dentro' && c?.mat === 'tablero' && !c.vuelo.i && !c.vuelo.d && c.vuelo.f > 0 && c.vuelo.f <= 20
  return { ...d, frentes, ...(ras && { cubierta: { ...c, vuelo: { ...c.vuelo, f: 0 } } }), ...(d.cuerpos && { cuerpos: d.cuerpos.map((x) => ({ ...x, design: conFrentesEn(x.design, frentes) })) }) }
}
export const llevaATope = (d: Design): boolean => !!d.aTope && cabeATope(d)
/** La luz de un frente a cada orilla y entre dos puertas (mm): dos puertas en 65 cm salen de 32, y un cajón en 47, de 46.4. */
export const LUZ_FRENTE = 3, LUZ_PUERTAS = 4
/**
 * La cuenta del ancho, de orilla a orilla: costado, espacio, división, espacio… y lo que suma. Solo si el mueble va dividido lado a lado.
 */
export function cuentaAncho(L: Pick<DesignLayout, 'splits'>, d: Design, W: number, esp: number): { partes: number[]; suma: number } | undefined {
  const sz = d.root.kind === 'split' && d.root.dir === 'col' && !d.sinCaja ? L.splits[d.root.id] : undefined
  if (!sz) return undefined
  const partes = [esp, ...sz.flatMap((s, i) => (i ? [esp, s] : [s])), esp], suma = Math.round(partes.reduce((a, b) => a + b, 0) * 10) / 10
  return Math.abs(suma - W) < 1 ? { partes, suma } : undefined
}

/** Reparte `total` entre partes con medida fija y automáticas, descontando las divisiones de `esp`. */
function sizesOf(total: number, sizes: (number | null)[], esp: number): number[] {
  const free = total - esp * (sizes.length - 1)
  const fixed = sizes.reduce<number>((s, x) => s + (x ?? 0), 0)
  const autos = sizes.filter((x) => x == null).length
  const each = autos ? (free - fixed) / autos : 0
  const out = sizes.map((x) => (x == null ? each : x))
  // Si no hay automáticas, la última se ajusta para cerrar la medida.
  if (!autos && out.length) out[out.length - 1] += free - fixed
  return out.map((x) => Math.round(x * 10) / 10)
}

/** `siempre`: lo que pasa de 2.44 m (`total`, desde el piso) lleva fijo aunque sus puertas quepan. `hasta`: dónde empieza el de las cajas de junto. */
export type ReglaFijo = { siempre: boolean; total: number; hasta?: number; /** El alto que él pidió (mm). */ alto?: number }
/** Si lo que no cabe en la hoja sale con fijo y en partes (`tope`), y si el fijo va aunque la puerta quepa: manda lo que él escogió (`Design.fijo`); si no, la regla de `tv`. */
export const topeDe = (tv: number | undefined, d?: Pick<Design, 'fijo'>): boolean => conTope(tv) || !!d?.fijo?.si
export const reglaFijo = (tv: number | undefined, alto: number, d?: Pick<Design, 'fijo'>): ReglaFijo | undefined => ((d?.fijo ? d.fijo.si : fijoSiempre(tv)) ? { siempre: true, total: alto, ...(d?.fijo?.alto && { alto: d.fijo.alto }) } : undefined)
const llevaPuertas = (n: DNode): boolean => (n.kind === 'leaf' ? puertasDe(n) > 0 : n.parts.some(llevaPuertas))
/** De este alto para arriba (mm), la gola de una puerta va parada, del lado que abre: arriba no se alcanza. */
export const GOLA_ALTA = 1200
/** Lo que el perfil baja por atrás del frente de abajo y lo que sube por atrás del de arriba (mm): la caja del cajón no debe toparlo. */
const GOLA_BAJA = 35, GOLA_SUBE = 25
/** De qué lado va la gola de una puerta de `alto` mm. La que abre hacia arriba siempre la lleva abajo. */
export const ladoGola = (j: Jala, alto: number, sube = false): 'arriba' | 'abajo' | 'lado' => (sube ? 'abajo' : j.o === 'v' ? 'lado' : j.y === 'abajo' ? 'abajo' : j.o === 'h' || j.y ? 'arriba' : alto > GOLA_ALTA ? 'lado' : 'arriba')
/** Arriba de cuáles cajones (de abajo hacia arriba) va un perfil: uno hasta arriba y uno por cada dos cajones que siguen, que lo comparten. */
export function canalesGola(gola: boolean[]): boolean[] {
  const canal = gola.map(() => false), n = gola.length
  for (let i = n - 1; i >= 0; i--) {
    if (!gola[i]) continue
    if (i < n - 1 && i > 0 && gola[i - 1]) canal[--i] = true
    else canal[i] = true
  }
  return canal
}
/**
 * `H` es el alto del cuerpo con todo y cubierta. Con `patas` (mm) el zoclo se quita, todo sube y abajo van las 4 patas de madera; las piezas no
 * cambian por ellas. `holg` = lo que se deja atrás del cajón (`cfg.holgCajon`). Cada caja de tablero es una pieza del despiece y al revés; la
 * caja del cajón (4 costados y su fondo) no se dibuja: va con su tapa.
 */
export function layoutDesign(dis: Design, W: number, H: number, D: number, esp: number, holg = 20, patas = 0, corr: ReglaCorrediza = reglaDe({}), sub = false, tope = false, fijo?: ReglaFijo): DesignLayout {
  const d = estira(dis, W, H, D), caja = !d.sinCaja, conBase = caja && !d.sinBase
  const boxes: Box[] = []
  const regions: Region[] = []
  const adentro: Region[] = []
  const splits: Record<string, number[]> = {}
  const pieces: BPiece[] = []
  const hw = noHw()
  const notes: string[] = []
  const faltas: Falta[] = []
  let puertas = 0, cajones = 0, ok = true
  // Empotrado: el marco va al frente y lo demás llega hasta el muro por atrás de él (`PF` = hasta dónde sin toparlo).
  const emp = caja ? d.empotrado : undefined, PF = D - (emp?.marco ?? 0)
  let saques = false
  const z0 = d.zoclo > 0 && !(patas > 0) && conBase ? d.zoclo : 0
  const iw = W - 2 * esp
  const nuevo = d.v === 2, cub = d.cubierta, propia = cub?.mat === 'tablero', emb = d.fondo && d.armado?.fondo === 'embutido'
  // La cubierta va incluida en el alto: `Hc` es la caja. La de tablero se apoya en los laterales y hace de techo.
  const Hc = H - gruesoCubierta(cub, esp)
  // Con el fondo en ranura, lo de adentro se hace 22 mm para el frente.
  const tras = caja ? (d.armado?.traseras ?? 0) : 0, atras = Math.max(emb ? 22 : 0, tras ? esp : 0)
  const conTecho = caja && !propia && !d.arriba, amarres = caja && d.arriba === 'amarres', tapa = conTecho || amarres
  // Lo que no es tablero se junta por nombre; el vidrio y el espejo, en m².
  const aparte = new Map<string, Extra>()
  const extra = (x: Extra) => { const y = aparte.get(x.name); if (!y) { aparte.set(x.name, { ...x }); return } y.qty += x.qty; if (x.acc) y.acc = true; if (x.hrs) y.hrs = (y.hrs ?? 0) + x.hrs; if (x.quita) y.quita = (y.quita ?? 0) + x.quita }
  const vidrio = (w: number, h: number, q = 1) => extra({ name: 'Vidrio de 6 mm pulido', qty: (w * h * q) / 1e6, unit: 'm²', price: 'vidrioM2' })
  const piece = (n: string, l: number, a: number, e: string, q = 1, mdf = false, ranura = false) => { if (l > 0 && a > 0) pieces.push({ n, l: Math.round(l), a: Math.round(a), q, e, ...(mdf && { mdf: true }), ...(ranura && { ranura: true }) }) }
  const falta = (eje: Falta['eje'], texto: string) => { if (!faltas.some((f) => f.texto === texto)) faltas.push({ eje, texto }) }
  // Casco.
  if (emp) {
    const M = emp.marco
    for (const i of [0, 1]) boxes.push({ name: 'Marco de lado', role: 'casco', ref: { part: 'lateral', i }, x: i ? W - esp : 0, y: 0, z: PF, w: esp, h: Hc, d: M, ...(i && { grab: { id: 'W', axis: 'x' as const, sign: 1 as const } }) })
    boxes.push({ name: 'Marco de arriba', role: 'casco', ref: { part: 'techo' }, x: esp, y: Hc - esp, z: PF, w: iw, h: esp, d: M, grab: { id: 'H', axis: 'y', sign: 1 } })
    piece('Marco de lado', Hc, M, 'D---', 2); piece('Marco de arriba', iw, M, 'D---')
    notes.push(emp.banco ? `Va en su banco de material: no lleva caja, solo su marco de ${cmT(M)} y sus puertas. Mide el hueco arriba, en medio y abajo, y pon la medida más chica.` : `Va empotrado: usa tus paredes, piso y techo, y solo lleva su marco de ${cmT(M)}. Mide el hueco arriba, en medio y abajo, y pon la medida más chica.`)
    if (PF < 150) falta('z', `Con ${cmT(D)} de fondo y un marco de ${cmT(M)} no queda lugar adentro.`)
  }
  // A tope: arriba y abajo a todo lo ancho, y los costados entre las dos.
  const entre = llevaATope(d), ly = entre && conBase ? z0 + esp : 0, lh = Hc - ly - (entre && conTecho ? esp : 0), bx = entre ? 0 : esp, bw = entre ? W : iw
  if (entre) notes.push(`Arriba y abajo van a todo lo ancho (${cmT(W)}) y los costados entre las dos, a tope hasta la orilla.`)
  if (caja && !emp) boxes.push({ name: 'Lateral', role: 'casco', ref: { part: 'lateral', i: 0 }, x: 0, y: ly, z: 0, w: esp, h: lh, d: D }, { name: 'Lateral', role: 'casco', ref: { part: 'lateral', i: 1 }, x: W - esp, y: ly, z: 0, w: esp, h: lh, d: D, grab: { id: 'W', axis: 'x', sign: 1 } })
  if (caja && !emp) piece('Lateral', lh, D, 'D---', 2)
  if (conBase) boxes.push({ name: 'Base', role: 'casco', ref: { part: 'base' }, x: bx, y: z0, z: 0, w: bw, h: esp, d: D })
  if (conTecho && !emp) boxes.push({ name: 'Techo', role: 'casco', ref: { part: 'techo' }, x: bx, y: Hc - esp, z: 0, w: bw, h: esp, d: D, ...(!cub && { grab: { id: 'H', axis: 'y' as const, sign: 1 as const } }) })
  if (!emp && (conBase || conTecho)) piece(conBase && conTecho ? 'Base y techo' : conBase ? 'Base' : 'Techo', bw, D, entre ? 'D-DD' : 'D---', conBase && conTecho ? 2 : 1)
  if (amarres) {
    const g = Math.min(100, Math.floor((D - atras) / 2) - 1)
    for (const [i, z] of [atras, D - g].entries()) boxes.push({ name: 'Amarre de arriba', role: 'casco', ref: { part: 'amarre', i: i + 1 }, x: esp, y: Hc - esp, z, w: iw, h: esp, d: g })
    if (g < 30) falta('z', `Con ${cmT(D)} de fondo no caben los dos amarres de arriba.`)
    piece('Amarre de arriba', iw, g, 'D---', 2)
  }
  if (tras) {
    // Quedan al ras de abajo de lo que lleve arriba y de arriba de la base; lo de adentro empieza enfrente de ellas.
    const suyas = trasDe(d), piso = z0 + (conBase ? esp : 0), arriba = Hc - (tapa ? esp : 0) - suyas[0].h
    // La que no sale de una hoja va en partes, una junto a otra.
    const k = Math.ceil(iw / 2440 - 1e-9)
    suyas.forEach((t, i) => { for (let j = 0; j < k; j++) boxes.push({ name: t.n, role: 'casco', ref: { part: 'trasera', i: i + j * suyas.length }, x: esp + (j * iw) / k, y: i ? piso : arriba, z: 0, w: iw / k, h: t.h, d: esp }) })
    if (arriba < piso + (suyas[1]?.h ?? 0)) falta('y', d.armado?.faldon ? 'No cabe su faldón: hazlo más alto.' : 'No caben las traseras para fijarlo a la pared: hazlo más alto.')
    for (const t of suyas[1] && suyas[1].n === suyas[0].n && suyas[1].h === suyas[0].h ? [{ ...suyas[0], q: 2 }] : suyas.map((t) => ({ ...t, q: 1 }))) piece(k > 1 ? `${t.n} (en ${k} partes)` : t.n, iw / k, t.h, t.e, t.q * k)
  }
  if (cub) {
    const { f, i, d: der } = cub.vuelo, capas = propia ? Math.round((H - Hc) / esp) : 1, g = (H - Hc) / capas
    for (let k = 0; k < capas; k++) boxes.push({ name: 'Cubierta', role: propia ? 'casco' : 'cubierta', ref: { part: 'cubierta', i: k }, x: -i, y: Hc + k * g, z: 0, w: W + i + der, h: g, d: D + f, ...(k === capas - 1 && { grab: { id: 'H', axis: 'y' as const, sign: 1 as const } }) })
    if (propia) piece(capas > 1 ? `Cubierta (${capas} pegadas)` : 'Cubierta', W + i + der, D + f, 'GGGG', capas)
    if (i + der > 0) notes.push(`Con lo que vuela la cubierta, el mueble ocupa ${cmT(W + i + der)} de ancho.`)
  }
  if (z0 > 0 && entre) {
    // La de abajo descansa en un marco de zoclo completo: frente, atrás y dos lados entre ellos.
    const lz = D - 60 - 2 * esp
    boxes.push({ name: 'Zoclo', role: 'zoclo', ref: { part: 'zoclo' }, x: 0, y: 0, z: D - 60 - esp, w: W, h: z0, d: esp }, { name: 'Zoclo de atrás', role: 'zoclo', ref: { part: 'zoclo', i: 1 }, x: 0, y: 0, z: 0, w: W, h: z0, d: esp })
    for (const i of [0, 1]) boxes.push({ name: 'Zoclo de lado', role: 'zoclo', ref: { part: 'zoclo', i: 2 + i }, x: i ? W - esp : 0, y: 0, z: esp, w: esp, h: z0, d: lz })
    piece('Zoclo', W, z0, 'D---'); piece('Zoclo de atrás', W, z0, 'D---'); piece('Zoclo de lado', lz, z0, 'D---', 2)
  } else if (z0 > 0) { boxes.push({ name: 'Zoclo', role: 'zoclo', ref: { part: 'zoclo' }, x: esp, y: 0, z: D - 60 - esp, w: iw, h: z0, d: esp }); piece('Zoclo', iw, z0, 'D---') }
  if (z0 > 0 && !entre && d.armado?.amarre) { boxes.push({ name: 'Amarre', role: 'casco', ref: { part: 'amarre' }, x: esp, y: 0, z: 0, w: iw, h: z0, d: esp }); piece('Amarre', iw, z0, 'D---') }
  if (caja && d.fondo && !d.armado) { boxes.push({ name: 'Fondo', role: 'fondo', ref: { part: 'fondo' }, x: 0, y: 0, z: -3, w: W, h: Hc, d: 3 }); piece('Fondo', W, Hc, '----', 1, true) }
  if (caja && d.fondo && d.armado) {
    // Como en el catálogo: con amarre empieza arriba del zoclo; si no cabe en la hoja de 1.22 × 2.44 va en dos partes.
    const y = (d.armado.amarre || entre ? z0 : 0) + atras / 2, h = H - y - atras / 2 - (propia ? 0 : H - Hc), w = W - atras, z = emb ? 8 : -3
    const n = Math.max(h, w) > 2440 || Math.min(h, w) > 1220 ? 2 : 1, alto = h >= w
    for (let i = 0; i < n; i++) boxes.push({ name: 'Fondo', role: 'fondo', ref: { part: 'fondo', i }, x: atras / 2 + (alto ? 0 : (i * w) / n), y: y + (alto ? (i * h) / n : 0), z, w: alto ? w : w / n, h: alto ? h / n : h, d: 3 })
    piece(n > 1 ? 'Fondo (en 2 partes)' : 'Fondo', alto ? h / n : h, alto ? w : w / n, '----', n, true)
  }
  if (d.armado?.soportes) hw.sop += d.armado.soportes
  if (d.armado?.niveladoras) hw.pata += d.armado.niveladoras
  const inner = { x: esp, y: z0 + (conBase ? esp : 0), w: iw, h: Hc - ((conBase ? 1 : 0) + (tapa ? 1 : 0)) * esp - z0 }
  if (!caja) { /* sin caja no hay espacios */ } else if (inner.w <= 50 || inner.h <= 50) { ok = false; falta(inner.w <= 50 ? 'x' : 'y', 'El mueble queda muy chico: no le queda lugar por dentro.') }

  const jalas: JalaPuesta[] = [], enCajon: Box[] = []
  /** Los perfiles gola (los cajones de atrás de una puerta solo si él se los puso): cada uno es una tira en el hueco que dejan los frentes. No es pieza de tablero: se compra por metro. */
  const llevaGola = (n: Leaf, i: number, oculto = false) => { const j = n.jalas?.[i] ?? (oculto ? undefined : d.jala); return j?.k === 'gola' ? j : undefined }, luzG = corr.gola ?? GOLA, cortesGola = new Map<string, number>()
  let golas = 0
  const canal = (n: Leaf, c: { x: number; y: number; w: number; h: number }, z: number, que: 'L' | 'C', donde: string) => {
    const largo = Math.max(c.w, c.h)
    boxes.push({ name: 'Perfil gola', role: 'aparato', ref: { node: n.id, part: 'gola', i: golas++ }, ...c, z, d: 3 })
    extra({ name: 'Perfil gola', qty: largo / 1000, unit: 'm', price: 'golaML', hours: 'hGola', acc: true })
    const t = `de ${cmT(largo)} en ${que}, ${donde}`
    cortesGola.set(t, (cortesGola.get(t) ?? 0) + 1)
  }
  const pon = (p: JalaPuesta) => { const ya = jalas.find((o) => o.n === p.n && o.l === p.l && o.a === p.a && o.alta === p.alta && JSON.stringify(o.j) === JSON.stringify(p.j)); if (ya) ya.q += p.q; else jalas.push({ ...p }) }
  /** La jaladera de un frente: la normal del taller se cuenta en `hw.jal`, como siempre; la especial se compra aparte y sustituye a una normal. */
  const jaladera = (n: Leaf, i: number, b: Box, pieza: string, va: 'cajon' | 'puerta' | 'sube' | 'corrediza', oculto = false) => {
    const suya = n.jalas?.[i] ?? d.jala, sinCanal = suya?.k === 'gola' && (va === 'corrediza' || (oculto && !n.jalas?.[i])), j = sinCanal ? { k: 'ninguna' } : suya
    pon({ n: pieza, l: Math.round(Math.max(b.w, b.h)), a: Math.round(Math.min(b.w, b.h)), q: 1, j: j ?? NORMAL, ...(va === 'cajon' && b.h > b.w && { alta: true as const }) })
    if (n.tonos?.[i]) b.tono = n.tonos[i]!
    if (b.caja && n.tonosCaja?.[i]) b.caja.tono = n.tonosCaja[i]!
    if (!j) { hw.jal += 1; return }
    b.jala = j
    const it = jalaDe(j.k), o = j.o ?? (va === 'cajon' || va === 'sube' ? 'h' : 'v'), lado = o === 'h' ? b.w : b.h, largo = (j.c ?? it.centros[0] ?? 0) + it.sobra, que = va === 'cajon' ? 'un cajón' : 'una puerta'
    if (it.id !== j.k) notes.push('Trae una jaladera que esta versión no conoce: actualiza la app.')
    if (sinCanal) { notes.push(va === 'corrediza' ? 'Las hojas corredizas no llevan gola: van sin jaladera y se recorren por el canto.' : 'Los cajones de atrás de las puertas van sin gola: se abren por el canto.'); return }
    if (it.id === 'gola') { extra({ name: 'Perfil gola', qty: 0, unit: 'm', price: 'golaML', hours: 'hGola', acc: true, quita: 1 }); return }
    if (it.id === 'ninguna') { notes.push(`${va === 'cajon' ? 'Un cajón' : 'Una puerta'} va sin jaladera: se abre por el canto.`); return }
    if (va === 'corrediza' && !['embutida', 'concha', 'perfil'].includes(it.id)) notes.push('En las hojas corredizas esa jaladera estorba al recorrerlas: mejor embutida, de concha o perfil de canto.')
    if (it.por === 'uno' && (it.precio || j.c) && largo + 20 > lado + 0.01) falta(o === 'h' ? 'x' : 'y', `La jaladera de ${cmT(largo)} no cabe en ${que} de ${cmT(lado)}.`)
    if (it.precio) extra({ name: nombreJala(j), qty: it.por === 'frente' ? lado / 1000 : 1, unit: it.por === 'frente' ? 'metros' : 'piezas', price: it.precio, acc: true, quita: 1 })
    else hw.jal += 1
  }
  /** Lo que se compra y las horas de un accesorio que mide `c`. */
  const compra = (a: Acc, it: AccItem, c: { w: number; h: number }) => {
    const p = it.compra, qty = p?.por === 'n' ? cuantosAcc(a, it) ?? 1 : p?.por === 'ancho' ? c.w / 1000 : p?.por === 'area' ? (c.w * c.h) / 1e6 : 1
    if (it.id === 'luz') extra({ name: LED, qty, unit: 'metros', price: 'ledML', hours: 'hLed', acc: true })
    else if (p || it.hrs) extra({ name: nombreCompra(it), qty, unit: p?.unidad ?? 'piezas', ...(p && { price: p.precio }), acc: true, ...(it.hrs && { hrs: it.hrs }) })
    if (!p && !it.tablas && it.nota) notes.push(`${it.nombre}: ${it.nota}`)
  }
  const loQueEs = (b: Box) => (b.ref?.part === 'repisa' ? `la repisa ${(b.ref.i ?? 0) + 1}` : b.ref?.part === 'cajon' ? 'un cajón' : b.ref?.part === 'tubo' ? 'el tubo' : b.ref?.part === 'division' || b.ref?.part === 'repisa_fija' ? 'una pared' : `«${b.name}»`)
  const desconocido = () => falta('x', 'Trae un accesorio que esta versión no conoce: actualiza la app.')
  /** Los accesorios de un espacio, ya con sus repisas, tubos o frentes puestos (`desde` = la primera de sus cajas). */
  const accesorios = (n: Leaf, fill: Fill, z: Hueco, desde: number, frentes: { b: Box; hb?: number }[], cajon?: { w: number; d: number }) => {
    const sueltos = n.acc!.filter((a) => !enFrente(a)), usados = new Set<number>()
    for (const a of n.acc!) {
      const it = accDe(a.k)
      if (!it) { desconocido(); continue }
      const k = cuantosAcc(a, it), caja = (c: Hueco, pega?: BoxRef, hinge?: 'l' | 'r'): Box => ({ name: it.nombre, role: it.rol, ref: { node: a.id, part: 'accesorio', i: 0 }, ...c, ...(hinge && { hinge }), acc: { k: it.id, ...(k && { n: k }), ...(pega && { pega }) } })
      const choca = (b: Box, bs: Box[]) => { const o = bs.find((q) => q !== b && seEnciman(b, q)); if (o) falta('y', `${it.nombre}: choca con ${loQueEs(o)}. Cámbialo de lugar.`) }
      if (enFrente(a)) {
        const f = frentes[a.i ?? 0], tipo = fill === 'cajones' ? 'cajon' as const : 'puerta' as const
        if (!f || (it.va === 'cajon' ? tipo !== 'cajon' : !it.en?.includes(tipo))) { falta('x', `${it.nombre}: aquí no hay ${it.va === 'cajon' || !it.en?.includes('puerta') ? 'cajón' : 'puerta'} donde ponerlo.`); continue }
        if (it.va === 'cajon') {
          // Adentro del cajón no se dibuja: se revisa contra su caja.
          const c = cajaAcc(a, it, { x: 0, y: 0, z: 0, w: cajon!.w, h: f.hb! - 20, d: cajon!.d })
          if ('no' in c) falta(c.eje, `${c.no.slice(0, -1)} dentro del cajón.`)
          else if (usados.has(a.i ?? 0)) falta('x', 'Ese cajón ya lleva uno.')
          else { compra(a, it, c); enCajon.push(caja({ x: f.b.x + (f.b.w - c.w) / 2, y: f.b.y + 20, z: f.b.z - c.d, w: c.w, h: c.h, d: c.d }, f.b.ref)) }
          usados.add(a.i ?? 0)
          continue
        }
        const b = f.b, mov = b.corre != null, fuera = it.cara === 'fuera'
        if (b.role === 'vidrio') { falta('z', `${it.nombre}: en una puerta de vidrio no se puede poner.`); continue }
        if (mov && it.id !== 'cerradura') { falta('z', `${it.nombre}: en una corrediza no cabe, chocaría con la otra hoja.`); continue }
        if (tipo === 'cajon' && b.z < ZF - 0.5) { falta('z', `${it.nombre}: no va en un cajón de atrás de una puerta.`); continue }
        const x0 = fuera ? b.x : Math.max(b.x, z.x), y0 = fuera ? b.y : Math.max(b.y, z.y)
        const zf: Hueco = fuera ? { x: b.x, y: b.y, z: b.z + b.d, w: b.w, h: b.h, d: 50 } : { ...z, x: x0, y: y0, w: Math.min(b.x + b.w, z.x + z.w) - x0, h: Math.min(b.y + b.h, z.y + z.h) - y0 }
        // La cerradura y el imán van del lado que abre, donde no estorban a la jaladera.
        const abre = (w: number, m: number) => (b.hinge === 'r' ? m : zf.w - m - w), lugar = it.id === 'cerradura' ? (tipo === 'cajon' ? { y: zf.h - 35 } : { x: abre(25, 20), y: zf.h / 2 + 150 }) : it.id === 'reten' ? { x: abre(50, 10), y: zf.h - 25 } : {}
        const c = cajaAcc({ ...lugar, ...a }, it, zf)
        if ('no' in c) { falta(c.eje, c.no); continue }
        const nueva = caja(c, b.ref, b.hinge)
        choca(nueva, fuera ? boxes.filter((q) => q.acc?.pega && mismaRef(q.acc.pega, b.ref)) : boxes.slice(desde))
        boxes.push(nueva); compra(a, it, c)
        continue
      }
      if (fill === 'cajones' || puertasDe({ ...n, fill })) { falta('y', `${it.nombre}: aquí ${fill === 'cajones' ? 'van cajones' : 'va una puerta'}. Ponlo en otro espacio.`); continue }
      if (it.va === 'cubierta') { falta('y', `${it.nombre}: va en la cubierta.`); continue }
      const suyas = boxes.slice(desde)
      if (it.va === 'llena') {
        if (fill !== 'abierto' || sueltos.length > 1) { falta('y', `${it.nombre}: usa todo el espacio. Quita lo demás o ponlo en otro.`); continue }
        const c = cajaAcc(a, it, z)
        if ('no' in c) { falta(c.eje, c.no); continue }
        if (it.tablas) {
          if (z.w > c.w + 0.5) { falta('x', `${it.nombre}: llega a ${cmT(c.w)} de ancho y el espacio mide ${cmT(z.w)}. Pon una pared.`); continue }
          for (const b of tablasAcc(it.tablas, k!, c, esp, piece, falta)) boxes.push({ ...b, ref: { node: a.id, part: 'accesorio', i: boxes.length - desde }, acc: { k: it.id, n: k!, tabla: true } })
          if (it.tablas === 'zapatera') hw.sop += 4 * k!
        } else boxes.push(caja(c))
        compra(a, it, c)
        continue
      }
      // Entre las repisas: en el hueco más cercano a donde va, para que al moverlas no se encimen.
      const rep = suyas.filter((b) => b.ref?.part === 'repisa').sort((p, q) => p.y - q.y), huecos = [...rep, undefined].map((r, i): Hueco => { const y0 = i ? rep[i - 1].y + rep[i - 1].h : z.y; return { ...z, y: y0, h: (r ? r.y : z.y + z.h) - y0 } })
      const lejos = (c: Hueco) => (a.y != null ? Math.abs(c.y - z.y - a.y) : it.va === 'piso' ? c.y : it.va === 'fondo' ? Math.abs(c.y + c.h / 2 - z.y - z.h / 2) : -c.y - c.h)
      const caben = huecos.flatMap((h) => { const c = cajaAcc({ ...a, ...(a.y != null && { y: a.y - (h.y - z.y) }) }, it, h); return 'no' in c ? [] : [c] }).sort((p, q) => lejos(p) - lejos(q))
      if (!caben.length) { const c = cajaAcc(a, it, z); if ('no' in c) falta(c.eje, c.no); else falta('y', `${it.nombre}: no cabe entre las repisas. Quita una o ponlo en otro espacio.`); continue }
      const c = caben[0], nueva = caja(c)
      choca(nueva, suyas)
      boxes.push(nueva); compra(a, it, c)
      if (it.va === 'piso' && sueltos.length === 1 && z.w - c.w > 100) notes.push(`Sobran ${cmT(z.w - c.w)} junto a ${it.nombre.toLowerCase()}: puedes poner una pared.`)
    }
  }

  /** Empotrado: cuánto se alarga una tabla de ese espacio para llegar al muro, a cada lado y hasta arriba (lo que ocupa el marco). */
  const alMuro = (x: number, y: number, w: number, h: number) => ({ i: emp && Math.abs(x - inner.x) < 1 ? x : 0, d: emp && Math.abs(x + w - (inner.x + inner.w)) < 1 ? W - x - w : 0, t: emp && Math.abs(y + h - (inner.y + inner.h)) < 1 ? Hc - y - h : 0 })
  /** La tabla que llega al frente y topa con el marco lleva un saque en la esquina para librarlo. */
  const saque = (topa: number, F: number) => { if (!topa || F <= PF) return ''; saques = true; return ' (con saque)' }

  /** Lo que queda arriba de una puerta que ya va del máximo de la hoja. */
  const fijos: { id: string; x: number; y: number; z: number; w: number; h: number }[] = []
  const fijoDe = (n: Leaf, x: number, y: number, z: number, w: number, h: number) => { fijos.push({ id: n.id, x, y, z, w, h }) }
  let saqueFijo = 0
  /** El fijo corre parejo por todas las puertas seguidas, no uno por puerta. */
  const ponFijos = () => {
    const cerca = (a: number, b: number) => Math.abs(a - b) < 1, juntos: typeof fijos = []
    for (const f of [...fijos].sort((a, b) => a.x - b.x)) {
      const con = juntos.find((j) => cerca(j.y, f.y) && cerca(j.h, f.h) && cerca(j.z, f.z) && Math.abs(j.x + j.w - f.x) < (al === 'dentro' ? esp + 2 * LUZ_FRENTE + 1 : 5))
      if (con) {
        // Por dentro pasa por enfrente de la división: esa lleva su saque arriba.
        const de = con.x + con.w, tapa = al === 'dentro' ? boxes.filter((b) => b.ref?.part === 'division' && b.x > de - 1 && b.x + b.w < f.x + 1 && b.y + b.h > f.y + 1 && b.z + b.d > f.z + 1) : []
        for (const b of tapa) { const q = pieces.find((x) => x.n === 'División vertical' && cerca(x.l, b.h) && cerca(x.a, b.d)); if (!q) continue; if (q.q > 1) { q.q--; pieces.push({ ...q, q: 1, n: 'División vertical (con saque)' }) } else q.n = 'División vertical (con saque)' }
        if (tapa.length) saqueFijo = f.h + LUZ_FRENTE
        con.w = f.x + f.w - con.x
      }
      else juntos.push({ ...f })
    }
    for (const f of juntos) {
      const { q, l } = tirasFijo(f.w, f.h)
      for (let i = 0; i < q; i++) boxes.push({ name: FIJO, role: 'casco', ref: { node: f.id, part: 'fijo', i }, x: f.x + i * l, y: f.y, z: f.z + (saqueFijo ? 0.4 : 0), w: l, h: f.h, d: esp })
      piece(FIJO, l, f.h, 'GGGG', q)
      notes.push(notaFijo(f.h))
    }
  }
  /** Lo que tapa un frente: el grueso entero por fuera y la mitad sobre divisiones; por dentro, nada y deja su luz. `ZF`: dónde empieza. */
  const al = d.frentes, orilla = al ? LUZ_FRENTE : 1.5, ov = (outer: boolean) => (al === 'dentro' ? -LUZ_FRENTE : outer ? esp - orilla : esp / 2 - 1.5), ZF = al === 'dentro' ? D - esp : D, luzP = al ? LUZ_PUERTAS : 3
  /** Lo que tapa un frente arriba y abajo de su espacio. */
  const tapaAlto = (y: number, h: number) => {
    const arriba = Math.abs(y + h - (inner.y + inner.h)) < 1, abajo = Math.abs(y - inner.y) < 1
    if (al === 'dentro') return { arriba, ovB: abajo && emp ? -10 : -LUZ_FRENTE, ovT: -LUZ_FRENTE }
    return { arriba, ovB: abajo && !conBase ? (emp ? -10 : -2.5) : ov(abajo), ovT: arriba && emp ? esp - 5 : arriba && !tapa ? -2.5 : ov(arriba) }
  }
  /** Alto del fijo que pide la puerta más alta: las demás que llegan hasta arriba terminan en su misma línea, aunque abajo lleven cajones. */
  const lineaFijo = (n: DNode, y: number, h: number): number => {
    if (n.kind === 'split') {
      if (n.dir === 'col') return Math.max(0, ...n.parts.map((p) => lineaFijo(p, y, h)))
      const sz = sizesOf(h, n.sizes.length === n.parts.length ? n.sizes : n.parts.map(() => null), esp)
      return n.parts.length ? lineaFijo(n.parts[0], y + h - sz[0], sz[0]) : 0
    }
    const { arriba, ovB, ovT } = tapaAlto(y, h)
    return arriba && puertasDe(n) && !n.corrediza && !n.vidrio && !n.abatible ? puertaYFijo(h + ovB + ovT).fijo : 0
  }
  /** Lo mismo con las reglas de hoy: todo lo que pasa de 2.44 m pide la línea de una puerta completa, también las cortas, las corredizas y las de vidrio. */
  const { ovB: b0, ovT: ovA } = tapaAlto(inner.y, inner.h), pasa = !!fijo?.siempre && fijo.total > HOJA_ALTO
  const completa = Math.max(puertaYFijo(inner.h + b0 + ovA, true).fijo, fijo?.alto ?? 0)
  const pide = (n: DNode, y: number, h: number, completa: number): { abre: number; corre: number } => {
    if (n.kind === 'split') {
      const suyas = n.sizes.length === n.parts.length ? n.sizes : n.parts.map(() => null)
      if (n.dir === 'col') return n.parts.map((p) => pide(p, y, h, completa)).reduce((a, x) => ({ abre: Math.max(a.abre, x.abre), corre: Math.max(a.corre, x.corre) }), { abre: 0, corre: 0 })
      // El maletero aparte ya lleva sus propias puertas arriba: ese no lleva fijo.
      if (!n.parts.length || (n.maletero && llevaPuertas(n.parts[0]) && n.parts.slice(1).some(llevaPuertas))) return { abre: 0, corre: 0 }
      const s = sizesOf(h, suyas, esp)[0]
      return pide(n.parts[0], y + h - s, s, completa)
    }
    const { arriba, ovB, ovT } = tapaAlto(y, h)
    if (!arriba || !puertasDe(n)) return { abre: 0, corre: 0 }
    if (n.corrediza) return { abre: 0, corre: corredizaConFijo(1000, inner.h, 2, corr, true).fijo + ovT }
    return { abre: h + ovB + ovT - LUZ_FIJO - completa >= PUERTA_CORTA ? completa : 0, corre: 0 }
  }
  const pideCon = (c: number) => (pasa && caja ? pide(d.root, inner.y, inner.h, c) : { abre: 0, corre: 0 }), entera = pideCon(completa)
  // Si todas son tan cortas que a esa línea no queda puerta, llevan el fijo más angosto.
  const pedido = entera.abre || entera.corre ? entera : pideCon(FIJO_MIN)
  const suya = Math.max(tope && caja ? lineaFijo(d.root, inner.y, inner.h) : 0, pedido.abre, pedido.corre), orillaA = inner.y + inner.h + ovA
  // Varias cajas que llegan al mismo alto comparten la línea más baja.
  const cajas = (d.cuerpos ?? []).filter((c) => c.w > 0 && c.h > 0 && c.d > 0), techoM = Math.max(caja ? Hc : 0, ...cajas.map((c) => c.y + c.h)), parejaCon = (y: number) => Math.abs(y - techoM) < 5
  const armaCaja = (c: Cuerpo, hasta?: number) => layoutDesign({ ...sinPropia(disenoCuerpo(c, patas)), ...(d.jala && { jala: d.jala }), ...(d.frentes && !c.design.frentes && { frentes: d.frentes }) }, c.w, c.h, c.d, esp, holg, 0, corr, true, tope, fijo && { ...fijo, total: c.y <= 200 ? c.y + c.h + patas : c.h, hasta })
  const armadas = new Map(cajas.map((c) => [c, armaCaja(c)]))
  const lineas = [...(suya && parejaCon(Hc) ? [orillaA - suya] : []), ...cajas.filter((c) => parejaCon(c.y + c.h)).flatMap((c) => armadas.get(c)!.boxes.filter((b) => b.ref?.part === 'fijo').map((b) => b.y + c.y))]
  const comun = fijo?.siempre && cajas.length && lineas.length ? Math.min(...lineas) : undefined
  // Una caja chica encima de otra es su maletero: sus puertas se quedan completas.
  if (comun != null) for (const c of cajas) if (parejaCon(c.y + c.h) && !(c.y > 200 && c.h <= 600)) armadas.set(c, armaCaja(c, comun - c.y))
  const hasta = fijo?.hasta ?? (comun != null && parejaCon(Hc) ? comun : undefined)
  const linea = caja ? Math.max(suya, hasta != null ? orillaA - hasta : 0) : 0
  const place = (n: DNode, x: number, y: number, w: number, h: number, tapado = false, F = D) => {
    if (w <= 0 || h <= 0) { ok = false; falta(w <= 0 ? 'x' : 'y', 'Un espacio se queda sin lugar: quita una medida fija o haz más grande el mueble.'); return }
    if (n.kind === 'split') {
      const total = n.dir === 'col' ? w : h, suyas = n.sizes.length === n.parts.length ? n.sizes : n.parts.map(() => null)
      const sz = sizesOf(total, suyas, esp)
      splits[n.id] = sz
      if (sz.some((s) => s < ESPACIO_MIN)) {
        ok = false; notes.push('Hay un espacio de menos de 6 cm: revisa las medidas fijas.')
        const fijas = suyas.reduce<number>((a, s) => a + (s ?? 0), 0), eje = n.dir === 'col' ? 'x' : 'y'
        falta(eje, fijas > 0 ? `Las medidas fijas de ${eje === 'x' ? 'ancho' : 'alto'} suman ${cmT(fijas)} y para todos los espacios solo hay ${cmT(total - esp * (n.parts.length - 1))}.` : `Los ${n.parts.length} espacios quedan de ${cmT(Math.min(...sz))} de ${eje === 'x' ? 'ancho' : 'alto'}: lo menos es ${cmT(ESPACIO_MIN)}.`)
      }
      const m = alMuro(x, y, w, h)
      let cur = n.dir === 'col' ? x : y + h // las filas se acomodan de arriba hacia abajo
      n.parts.forEach((p, i) => {
        const s = sz[i]
        if (n.dir === 'col') {
          place(p, cur, y, s, h, tapado, F)
          cur += s
          if (i < n.parts.length - 1) { boxes.push({ name: 'División', role: 'casco', ref: { node: n.id, part: 'division', i }, x: cur, y, z: atras, w: esp, h: h + m.t, d: F - atras, grab: { id: `${n.id}:${i}`, axis: 'x', sign: 1 } }); piece(`División vertical${saque(m.t, F)}`, h + m.t, F - atras, 'D---'); cur += esp }
        } else {
          cur -= s
          const fija = n.maletero && i === 0 ? 'Maletero' : 'Repisa fija'
          place(p, x, cur, w, s, tapado, F)
          if (i < n.parts.length - 1) { cur -= esp; boxes.push({ name: fija, role: 'casco', ref: { node: n.id, part: 'repisa_fija', i }, x: x - m.i, y: cur, z: atras, w: w + m.i + m.d, h: esp, d: F - atras, grab: { id: `${n.id}:${i}`, axis: 'y', sign: -1 } }); piece(`${fija}${saque(m.i + m.d, F)}`, w + m.i + m.d, F - atras, 'D---') }
        }
      })
      return
    }
    // Atrás de una puerta no van otros frentes: chocarían.
    const fill: Fill = tapado && ((n.fill === 'cajones' && !n.interno) || n.fill === 'puerta' || n.fill === 'puertas') ? 'abierto' : n.fill
    ;(tapado ? adentro : regions).push({ id: n.id, x, y, w, h, fill, n: n.n })
    // Lo que tapa la puerta o el cajón: el grueso entero por fuera y la mitad sobre divisiones. La cubierta de tablero no se tapa.
    const ovL = ov(Math.abs(x - inner.x) < 1), ovR = ov(Math.abs(x + w - (inner.x + inner.w)) < 1)
    const { arriba, ovB, ovT } = tapaAlto(y, h), luzT = al ? LUZ_FRENTE : 2
    // El cajón de atrás de una puerta lleva su frente metido entre los costados.
    const [fx, fy, fw, fh] = tapado ? [x + luzT, y + luzT, w - 2 * luzT, h - 2 * luzT] : [x - ovL, y - ovB, w + ovL + ovR, h + ovB + ovT]
    const m = alMuro(x, y, w, h)
    // Una corredera o un accesorio de lado no se atornilla al muro: atrás del marco va un costado, al ras de él.
    if ((m.i || m.d) && (fill === 'cajones' || n.acc?.some((a) => !enFrente(a) && ['llena', 'lado'].includes(accDe(a.k)?.va ?? '')))) {
      const F1 = Math.min(F, PF)
      for (const [i, va] of [m.i, m.d].entries()) if (va) { boxes.push({ name: 'Costado contra el muro', role: 'casco', ref: { node: n.id, part: 'lateral', i }, x: i ? W - esp : 0, y, z: atras, w: esp, h: h + m.t, d: F1 - atras }); piece('Costado contra el muro', h + m.t, F1 - atras, F > PF ? '----' : 'D---') }
      m.i = m.d = 0
    }
    const xm = x - m.i, wm = w + m.i + m.d
    const desde = boxes.length, frentes: { b: Box; hb?: number }[] = []
    let cajon: { w: number; d: number } | undefined
    switch (fill) {
      case 'repisas': {
        const k = Math.max(1, Math.round(n.n)), prof = emp ? Math.min(F, PF) - atras : F < D ? F - atras : emb ? D - atras : D - 20, vid = nuevo && !!n.vidrio, g = vid ? VIDRIO : esp
        const repisa = (i: number, ry: number) => boxes.push({ name: vid ? 'Repisa de vidrio' : 'Repisa', role: vid ? 'vidrio' : 'repisa', ref: { node: n.id, part: 'repisa', i }, x: xm + 1, y: ry, z: atras, w: wm - 2, h: g, d: prof })
        if (!n.pos?.some((p) => p != null)) for (let i = 1; i <= k; i++) repisa(i - 1, y + (i * (h - k * g)) / (k + 1) + (i - 1) * g)
        else {
          const ys = alturasRepisa(n, h, g)
          ys.forEach((r, i) => repisa(i, y + r))
          const mal = ys.findIndex((r, i) => r < 0 || r + g > (ys[i + 1] ?? h))
          if (mal >= 0) falta('y', n.pos[mal] != null ? `La repisa que va a ${cmT(n.pos[mal]!)} ya no cabe: su espacio mide ${cmT(h)} de alto.` : `Las repisas no caben: su espacio mide ${cmT(h)} de alto.`)
        }
        if (k * g >= h) falta('y', `${k} repisas no caben en ${cmT(h)} de alto.`)
        if (prof < 50) falta('z', `Con ${cmT(D)} de fondo no queda lugar para las repisas.`)
        if (vid) vidrio(wm - 2, prof, k)
        else piece('Repisa', wm - 2, prof, 'D---', k)
        // Las del catálogo van atornilladas con su ángulo; las de aquí, en soportes.
        if (!d.armado || vid) hw.sop += 4 * k
        break
      }
      case 'tubo': case 'tubo2': {
        const ys = nuevo && (n.pos || tubosDe(n) > 2) ? alturasTubo(n, h).map((t) => y + t) : fill === 'tubo' ? [y + h - 60] : [y + h - 60, y + h / 2 - 60]
        ys.forEach((ty, i) => boxes.push({ name: 'Tubo', role: 'tubo', ref: { node: n.id, part: 'tubo', i }, x: xm, y: ty, z: (F < D ? (atras + F) / 2 : D / 2) - 12, w: wm, h: 25, d: 25 }))
        if (nuevo && (n.pos || ys.length > 2)) { const mal = ys.findIndex((t, i) => t < y || t + ALTO_TUBO > (i ? ys[i - 1] : y + h) + 0.01); if (mal >= 0) falta('y', n.pos?.[mal] != null ? `El tubo que va a ${cmT(n.pos[mal]!)} ya no cabe: su espacio mide ${cmT(h)} de alto.` : `Los tubos no caben: su espacio mide ${cmT(h)} de alto.`) }
        hw.tubo += (wm / 1000) * ys.length
        hw.sop += 2 * ys.length
        if (h < 120) falta('y', `En ${cmT(h)} de alto no cabe el tubo.`)
        if (fill === 'tubo2' && ys.length === 2 && h < 1800) notes.push('El doble tubo necesita unos 1.80 m de alto para colgar camisas arriba y abajo.')
        break
      }
      case 'puerta': case 'puertas': {
        const k = nuevo ? puertasDe(n) : fill === 'puerta' ? 1 : 2
        if (nuevo && n.corrediza && fill === 'puertas') {
          // Riel doble J: las hojas corren entre los costados, en dos carriles, y lo de adentro empieza atrás del riel.
          const alto = linea > 0 && arriba && fijo?.siempre ? linea - ovT : 0, sola = hojaCorrediza(w, h, k, corr)
          const hoja = alto ? { ...sola, h: Math.floor(sola.h - alto), fijo: alto } : tope ? corredizaConFijo(w, h, k, corr) : { ...hojaCorrediza(w, h, k, corr), fijo: 0 }, F2 = D - RIEL_FONDO
          for (let i = 0; i < k; i++) { const hx = x + (i * (w - hoja.w)) / (k - 1); boxes.push({ name: 'Hoja corrediza', role: 'frente', ref: { node: n.id, part: 'puerta', i }, x: hx, y: y + (h - hoja.fijo - hoja.h) / 2, z: D - (i % 2 ? 25 + esp : 45 + 2 * esp), w: hoja.w, h: hoja.h, d: esp, hinge: i === k - 1 ? 'r' : 'l', corre: ((i === k - 1 ? -1 : 1) * (w - hoja.w)) / (k - 1) }); frentes.push({ b: boxes[boxes.length - 1] }); jaladera(n, i, frentes[i].b, 'Hoja corrediza', 'corrediza') }
          piece('Hoja corrediza', hoja.h, hoja.w, 'GGGG', k)
          // Junto a puertas que abren, el fijo sigue la misma tira.
          if (hoja.fijo) { if (alto && pedido.abre) fijoDe(n, fx, fy + fh - linea, ZF, fw, linea); else fijoDe(n, x, y + h - hoja.fijo, D - esp, w, hoja.fijo) }
          hw.riel += hoja.riel / 1000; puertas += k
          const ancha = avisoHojaAncha(hoja.w)
          if (ancha) notes.push(ancha)
          if (hoja.w < 200) falta('x', `Las hojas corredizas quedan de ${cmT(hoja.w)} de ancho: quita una.`)
          if (hoja.h < 150) falta('y', `En ${cmT(h)} de alto no caben las puertas corredizas.`)
          if (F2 - atras < 100) falta('z', `Las corredizas ocupan 10 cm para su riel: con ${cmT(D)} de fondo no queda lugar adentro.`)
          else if (n.dentro) place(n.dentro, x, y, w, h, true, F2)
          break
        }
        // Con gola parada la puerta se hace angosta del lado que abre; las dos que se juntan comparten su perfil.
        const gola = Array.from({ length: k }, (_, i) => { const j = nuevo && n.vidrio ? undefined : llevaGola(n, i); return j && ladoGola(j, fh, nuevo && !!n.abatible) })
        const ranura = gola.map(() => 0)
        gola.forEach((g, i) => { if (g === 'lado') ranura[k > 1 && i === k - 1 ? i - 1 : i] = k === 1 ? luzG.luz : luzG.c })
        const dw = k === 1 ? fw - ranura[0] : (fw - luzP * (k - 1) - ranura.reduce((a, x) => a + x, 0)) / k
        const xp = (i: number) => fx + i * (dw + luzP) + ranura.slice(0, i).reduce((a, x) => a + x, 0)
        // La que llega hasta arriba junto a una más alta que la hoja termina en su misma línea, también la de vidrio y la que sube.
        const pareja = fh - LUZ_FIJO - linea, sigue = linea > 0 && arriba && pareja >= PUERTA_CORTA
        if (nuevo && n.vidrio) {
          const alta = sigue ? pareja : fh
          if (sigue) fijoDe(n, fx, fy + fh - linea, ZF, fw, linea)
          for (let i = 0; i < k; i++) boxes.push({ name: 'Puerta de vidrio', role: 'vidrio', ref: { node: n.id, part: 'puerta', i }, x: fx + i * (dw + luzP), y: fy, z: al === 'dentro' ? D - VIDRIO : D, w: dw, h: alta, d: VIDRIO }), frentes.push({ b: boxes[boxes.length - 1] })
          vidrio(dw, alta, k)
          notes.push(`Puertas de vidrio: ${k} de ${cmT(dw)} × ${cmT(alta)}. El vidrio ya va en el precio; las bisagras y el marco de aluminio pídelos con tu vidriero.`)
        } else {
          const sube = nuevo && !!n.abatible
          const { puerta: ph, fijo } = sigue ? { puerta: pareja, fijo: linea } : !tope || sube ? { puerta: fh, fijo: 0 } : puertaYFijo(fh)
          const altoP = gola.map((g) => ph - (g === 'arriba' || g === 'abajo' ? luzG.luz : 0))
          for (let i = 0; i < k; i++) { boxes.push({ name: 'Puerta', role: 'frente', ref: { node: n.id, part: 'puerta', i }, x: xp(i), y: fy + (gola[i] === 'abajo' ? luzG.luz : 0), z: ZF, w: dw, h: altoP[i], d: esp, hinge: k > 1 && i === k - 1 ? 'r' : 'l', ...(sube ? { sube: true as const, bis: { n: 2, v: ovT } } : { bis: { n: hinges(altoP[i]), ...(k > 1 && i === k - 1 ? { v: ovR } : !i && { v: ovL }) } }) }); frentes.push({ b: boxes[boxes.length - 1] }); jaladera(n, i, frentes[i].b, sube ? 'Puerta abatible hacia arriba' : 'Puerta', sube ? 'sube' : 'puerta') }
          for (const a of new Set(altoP)) { piece(sube ? 'Puerta abatible hacia arriba' : 'Puerta', a, dw, 'GGGG', altoP.filter((q) => q === a).length); if (al === 'dentro') pieces[pieces.length - 1].dentro = true }
          for (let i = 0; i < k; i++) {
            const g = gola[i]
            if (ranura[i]) canal(n, { x: xp(i) + dw, y: fy, w: k === 1 ? ranura[i] : ranura[i] + luzP, h: ph }, ZF, k === 1 ? 'L' : 'C', k === 1 ? 'parado, del lado que abre la puerta' : 'parado, entre las dos puertas')
            // Una sola tira corre por todas las puertas seguidas.
            if ((g !== 'arriba' && g !== 'abajo') || (i && gola[i - 1] === g && !ranura[i - 1])) continue
            let u = i
            while (u + 1 < k && gola[u + 1] === g && !ranura[u]) u++
            canal(n, { x: xp(i), y: g === 'arriba' ? fy + ph - luzG.luz : fy, w: xp(u) + dw - xp(i), h: luzG.luz }, ZF, 'L', g === 'arriba' ? 'arriba de las puertas' : 'abajo de las puertas')
          }
          if (al === 'dentro') { if (!sube) notes.push('Las puertas van por dentro, al ras: usa bisagra interior (codo alto) y pon sus bases 15 mm más atrás. Lo de atrás de las puertas va remetido 2 cm.') }
          if (fijo) fijoDe(n, fx, fy + fh - fijo, ZF, fw, fijo)
          hw.bis += altoP.reduce((q, a) => q + (sube ? 2 : hinges(a)), 0)
          if (sube) hw.piston += 2 * k
          puertas += k
        }
        if (dw > 600) notes.push(`Una puerta queda de ${Math.round(dw / 10)} cm de ancho: mejor ponle ${nuevo ? k + 1 : 2} puertas.`)
        if (dw < 120) falta('x', `Las puertas quedan de ${cmT(dw)} de ancho: quita una.`)
        if (n.dentro) place(n.dentro, x, y, w, h, true, al === 'dentro' ? F - 20 : F)
        break
      }
      case 'cajones': {
        const k = Math.max(1, Math.round(n.n))
        const fijos = !!n.altos?.some((a) => a != null)
        // Con gola los cajones se reparten lo que dejan libre los perfiles.
        const gola = canalesGola(Array.from({ length: k }, (_, i) => !!llevaGola(n, i, tapado))), hueco = gola.map((g, i) => (!g ? 0 : i === k - 1 ? luzG.luz : luzG.c)), fc = fh - hueco.reduce((a, x) => a + x, 0), sube = (i: number) => hueco.slice(0, i).reduce((a, x) => a + x, 0)
        const ths = fijos ? altosCajon(n, fc) : [], th0 = (fc - 3 * (k - 1)) / k, th = fijos ? Math.min(...ths) : th0
        const room = (d.armado ? F - atras : F - Math.max(20, atras)) - (tapado ? Math.max(holg, esp) : al === 'dentro' ? esp + holg : holg)
        const slide = (x: number) => [...SLIDES].reverse().find((s) => s <= x) ?? SLIDES[0]
        let lc = slide(room)
        const libre = F - atras - (tapado || al === 'dentro' ? esp : 0), lateral = al ? Math.round(Math.min(n.caja?.l ?? Math.min(CAJON.maxLargo, D - CAJON.menosFondo), libre - 5)) : Math.min(lc + 30, room), claro = al ? CAJON.menosClaro : 26
        const altoDe = (alto: number) => (!al ? Math.max(80, Math.min(250, alto - 40)) : n.caja?.h ? Math.min(n.caja.h, Math.max(50, Math.floor(alto - 20))) : altoCaja(alto))
        if (al) lc = slide(lateral)
        // Fondo en ranura de 4 mm por lado; a 15 mm da lo mismo que la cuenta de antes.
        const fondoL = nuevo ? lateral - 2 * esp + 8 : lateral - 22, fondoA = nuevo ? w - claro - 2 * esp + 8 : w - 48
        /** La caja de cada cajón, ya librando el perfil de arriba y el de abajo de su tapa. */
        const bajoTapa = (i: number, alto: number) => { const lo = i && gola[i - 1] ? GOLA_SUBE : 20, hi = gola[i] ? GOLA_BAJA : 0, libre = !!hi || lo > 20, hb = libre ? Math.min(altoDe(alto), Math.max(50, Math.floor(alto - lo - hi))) : altoDe(alto); return { hb, y: libre ? Math.max(0, Math.min(lo, alto - hb)) : Math.min(20, Math.max(0, (alto - hb) / 2)) } }
        const caja = (alto: number, q: number, hb = altoDe(alto)) => {
          piece('Lateral de cajón', lateral, hb, 'D---', 2 * q, false, nuevo)
          piece('Frente y contrafrente de cajón', w - claro - 2 * esp, hb, 'D---', 2 * q, false, nuevo)
          piece('Tapa de cajón', fw, alto, 'GGGG', q)
          piece('Fondo de cajón', fondoL, fondoA, '----', q, true)
        }
        cajon = { w: w - claro - 2 * esp, d: lateral - 2 * esp }
        const tapa = (i: number, y1: number, alto: number) => { const b = bajoTapa(i, alto); boxes.push({ name: 'Tapa de cajón', role: 'frente', ref: { node: n.id, part: 'cajon', i }, x: fx, y: y1, z: tapado ? F - esp : ZF, w: fw, h: alto, d: esp, drawer: true, caja: { x: x + claro / 2 - fx, y: b.y, w: w - claro, h: b.hb, l: lateral, corr: lc } }); frentes.push({ b: boxes[boxes.length - 1], hb: b.hb }); jaladera(n, i, frentes[i].b, 'Tapa de cajón', 'cajon', tapado) }
        if (fijos) { let y1 = fy; ths.forEach((a, i) => { tapa(i, y1, a); y1 += a + 3 + hueco[i] }); if (!gola.includes(true)) for (const a of new Set(ths)) caja(a, ths.filter((t) => t === a).length) }
        else { for (let i = 0; i < k; i++) tapa(i, fy + i * (th + 3) + sube(i), th); if (!gola.includes(true)) caja(th, k) }
        if (gola.includes(true)) {
          const grupos = new Map<string, [number, number, number]>(), zg = tapado ? F - esp : ZF
          frentes.forEach((f) => { const id = `${f.b.h}|${f.hb}`, g = grupos.get(id); if (g) g[1]++; else grupos.set(id, [f.b.h, 1, f.hb!]) })
          for (const g of grupos.values()) caja(...g)
          for (let i = k - 1; i >= 0; i--) { if (!gola[i]) continue; const b = frentes[i].b, y1 = b.y + b.h; canal(n, { x: fx, y: y1, w: fw, h: hueco[i] + (i < k - 1 ? 3 : 0) }, zg, i === k - 1 ? 'L' : 'C', i === k - 1 ? 'arriba del cajón de arriba' : 'entre cajones') }
        }
        hw.corr[lc] = (hw.corr[lc] ?? 0) + k
        cajones += k
        if (th < 100) notes.push('Hay cajones de menos de 10 cm de alto: quita uno o dale más alto al espacio.')
        if (th < CAJON_MIN - 0.5) {
          const suma = (n.altos ?? []).slice(0, k).reduce<number>((a, x) => a + (x ?? 0), 0)
          falta('y', suma > 0 ? `Los cajones con alto fijo suman ${cmT(suma)} y no dejan lugar a los demás: su espacio mide ${cmT(h)}.` : `${k === 1 ? 'El cajón queda' : `Los ${k} cajones quedan`} de ${cmT(th)} de alto: lo menos es ${cmT(CAJON_MIN)}.`)
        }
        if (al && th > CAJON.maxCara + 1) notes.push(`Las caras de los cajones quedan de ${cmT(th)}: lo más que manejas son 30 cm. Mejor pon ${Math.ceil((fh + 3) / (CAJON.maxCara + 3))}.`)
        if (w - 26 - 2 * esp < 60) falta('x', `Un cajón queda de ${cmT(w)} de ancho por dentro: no cabe su caja.`)
        if ((al ? lateral : room) < SLIDES[0]) falta('z', `Con ${cmT(D)} de fondo no entra ni la corredera más corta (25 cm).`)
        break
      }
      default: break
    }
    if (n.acc?.length) accesorios(n, fill, { x, y, z: atras, w, h, d: F - atras - (al === 'dentro' && !tapado && puertasDe({ ...n, fill }) ? 20 : 0) }, desde, frentes, cajon)
  }
  if (caja) place(d.root, inner.x, inner.y, inner.w, inner.h)
  ponFijos()
  if (cortesGola.size) {
    notes.push(`Perfil gola, corta: ${[...cortesGola].map(([t, q]) => `${q} ${t}`).join('; ')}.`)
    notes.push(al === 'dentro' ? 'La gola va por dentro, entre los costados: preséntala con tu perfil antes de atornillar, y deja las repisas 3 cm atrás del frente donde pase.' : 'Donde pasa la gola, los costados llevan un saque al frente: mídelo con tu perfil antes de cortar. Los frentes ya salen más cortos para que entre la mano.')
  }
  if (saqueFijo) notes.push(`A la división «con saque» quítale arriba, al frente, ${cmT(esp)} de fondo × ${cmT(saqueFijo)} de alto: por ahí pasa corrido el fijo.`)
  if (saques) notes.push(`Las tablas que dicen «con saque» llegan al frente: córtales la esquina que topa con el marco (${cmT(esp)} × ${cmT(emp!.marco)}).`)
  if (emp && emp.marco < 50 && hw.bis) notes.push('Para colgar puertas el marco debe medir al menos 5 cm: ahí van las bases de las bisagras.')
  for (const c of d.cuerpos ?? []) {
    if (!(c.w > 0 && c.h > 0 && c.d > 0)) { falta(c.w > 0 ? (c.h > 0 ? 'z' : 'y') : 'x', `${c.n ?? 'Una de sus cajas'} se queda sin lugar.`); continue }
    const L = armadas.get(c)!, mueve = (r: Region): Region => ({ ...r, x: r.x + c.x, y: r.y + c.y, cuerpo: c.id })
    for (const { grab: _g, ...b } of L.boxes) boxes.push({ ...b, x: b.x + c.x, y: b.y + c.y, z: b.z + c.z, ref: { ...b.ref!, cuerpo: c.id }, ...(b.acc?.pega && { acc: { ...b.acc, pega: { ...b.acc.pega, cuerpo: c.id } } }) })
    regions.push(...L.regions.map(mueve)); adentro.push(...L.adentro.map(mueve)); pieces.push(...L.pieces); notes.push(...L.notes); Object.assign(splits, L.splits)
    for (const f of L.faltas) falta(f.eje, c.n ? `${c.n}: ${f.texto}` : f.texto)
    for (const x of L.extras ?? []) extra(x)
    L.jalas?.forEach(pon)
    for (const b of L.enCajon ?? []) enCajon.push({ ...b, x: b.x + c.x, y: b.y + c.y, z: b.z + c.z, ref: { ...b.ref!, cuerpo: c.id }, ...(b.acc?.pega && { acc: { ...b.acc, pega: { ...b.acc.pega, cuerpo: c.id } } }) })
    for (const k of ['bis', 'jal', 'pata', 'sop', 'tubo', 'riel', 'piston'] as const) hw[k] += L.hw[k]
    for (const [l, q] of Object.entries(L.hw.corr)) hw.corr[+l] = (hw.corr[+l] ?? 0) + q
    puertas += L.puertas; cajones += L.cajones; ok &&= L.ok
  }
  for (const p of d.libres ?? []) {
    const g = gruesoLibre(p, esp), q = cuantasLibre(p), capas = p.mat === 'tablero' ? Math.max(1, Math.round(p.capas ?? 1)) : 1
    const m = { w: p.w, h: p.h, d: p.d, ...(g && { [LARGO[p.eje]]: g }) }, corta = EJES.find((k) => !(m[LARGO[k]] >= (g && k === p.eje ? 1 : 20)))
    if (corta) { falta(corta, m[LARGO[corta]] > 0 ? `${p.n} queda de ${cmT(m[LARGO[corta]])}: es muy poco.` : `${p.n} se queda sin lugar.`); if (!(m[LARGO[corta]] > 0)) continue }
    const [l, a] = p.eje === 'x' ? [m.h, m.d] : p.eje === 'y' ? [m.w, m.d] : [m.w, m.h]
    for (let i = 0; i < q; i++) for (let c = 0; c < capas; c++) {
      const b = { ...m, x: p.x + i * (p.paso?.x ?? 0), y: p.y + i * (p.paso?.y ?? 0), z: p.z + i * (p.paso?.z ?? 0) }
      if (capas > 1) { b[LARGO[p.eje]] = esp; b[p.eje] += c * esp }
      boxes.push({ name: p.n, role: p.mat === 'tablero' ? 'casco' : p.mat === 'mdf' ? 'fondo' : p.mat === 'madera' ? 'madera' : p.mat === 'metal' ? 'aparato' : p.mat === 'tubo' ? 'tubo' : 'vidrio', ref: { node: p.id, part: 'libre', i: i * capas + c }, ...b })
    }
    if (p.mat === 'tablero') piece(capas > 1 ? `${p.n} (${capas} pegadas)` : p.n, l, a, p.e ?? 'D---', q * capas)
    else if (p.mat === 'mdf') piece(p.n, l, a, '----', q, true)
    else if (p.mat === 'vidrio') vidrio(l, a, q)
    else if (p.mat === 'tubo') hw.tubo += (m.w * q) / 1000
    else if (p.mat === 'espejo') extra({ name: 'Espejo de 3 mm', qty: (l * a * q) / 1e6, unit: 'm²', price: 'espejoM2' })
    else {
      extra({ name: `${p.n} de ${p.mat === 'metal' ? 'metal' : 'madera'} de ${cmT(Math.max(m.w, m.h, m.d))}`, qty: q, unit: 'piezas', price: 'pataMadera' })
      if (p.mat === 'metal') notes.push('Las patas de metal se cobran al precio de las de madera de «Mis costos»: revísalo.')
    }
  }
  // Lo de la cubierta: la parrilla va encima y su corte llega abajo; la tina de la tarja, abajo, entre los dos amarres.
  const deck: Box[] = []
  for (const a of sub ? [] : d.acc ?? []) {
    const it = accDe(a.k), tina = it?.id === 'tarja', bajo = it?.abajo, g = amarres ? Math.min(100, Math.floor((D - atras) / 2) - 1) : 0
    if (!it) { desconocido(); continue }
    if (!cub) { falta('y', `${it.nombre}: necesita cubierta. Agrégala primero.`); continue }
    if (bajo && conTecho) { falta('y', `${it.nombre}: con techo completo no cabe. Cámbialo por dos amarres.`); continue }
    if (bajo && D < bajo.fondo - 0.01) { falta('z', `${it.nombre}: necesita un mueble de ${cmT(bajo.fondo)} de fondo y este mide ${cmT(D)}${tina ? ': no alcanza' : ''}.`); continue }
    const alto = pideAcc(a, it).h, abajo = { y: Hc - (bajo?.h ?? alto), z: atras + g, h: bajo?.h ?? alto, d: D - g - (amarres ? 0 : 20) - atras - g }, c = cajaAcc(a, it, tina ? { x: caja ? esp : 0, w: caja ? iw : W, ...abajo } : { x: 0, y: H, z: 0, w: W, h: alto, d: D })
    if ('no' in c) { falta(c.eje, c.no); continue }
    const b: Box = { name: it.nombre, role: it.rol, ref: { node: a.id, part: 'accesorio', i: 0 }, ...c, acc: { k: it.id } }, seCruzan = (p: { x: number; w: number }, o: { x: number; w: number }) => Math.min(p.x + p.w, o.x + o.w) - Math.max(p.x, o.x) > 0.4
    // Lo que tiene que quedar libre debajo de la cubierta: la tina o el corte de la parrilla.
    const hueco: Box | undefined = tina ? b : bajo && { ...b, ...abajo, x: b.x + (b.w - bajo.w) / 2, w: bajo.w }
    const otro = deck.find((o) => seCruzan(b, o)), topa = hueco && boxes.find((o) => o.ref?.part !== 'cubierta' && seEnciman(hueco, o))
    if (otro) falta('x', `${it.nombre}: se encima con ${otro.name.toLowerCase()}. Recórrela.`)
    else if (hueco && [...regions, ...adentro].some((r) => r.fill === 'cajones' && !r.cuerpo && seCruzan(hueco, r) && r.y + r.h > hueco.y + 0.4)) falta('y', `Abajo de la ${it.nombre.toLowerCase()} no van cajones: recórrela o quítalos.`)
    else if (topa) falta('y', tina ? `${it.nombre}: choca con ${loQueEs(topa)}. Recórrela o quita lo que estorba.` : `${it.nombre}: necesita ${cmT(hueco!.h)} libres debajo de la cubierta y ahí está ${loQueEs(topa)}. Recórrela o quita lo que estorba.`)
    if (tina) notes.push('La cubierta se compra completa: el hueco de la tarja no se descuenta.')
    deck.push(b); boxes.push(b); compra(a, it, c)
  }
  if (d.cuerpos?.length || d.libres?.length) chocan(boxes, W, H, D, falta)
  for (const x of d.extras ?? []) { const { de, ...y } = x; extra({ ...y, qty: !de ? x.qty : 'ancho' in de ? (x.qty * W) / de.ancho : (x.qty * W * H) / de.area }) }
  // La luz que él puso en los espacios lleva su fuente: una por cada 5 m de toda la tira.
  const tira = sub ? undefined : aparte.get(LED), fuentes = tira?.acc ? Math.ceil(tira.qty / 5 - 1e-6) - (aparte.get(FUENTE)?.qty ?? 0) : 0
  if (fuentes > 0) extra({ name: FUENTE, qty: fuentes, unit: 'piezas', price: 'ledFuente', acc: true })
  if (!tope && (W > 2440 || H > 2440)) notes.push(emp ? 'El hueco mide más que una hoja (2.44 m): el marco y las tablas que pasan de eso van en dos partes.' : 'El mueble mide más que una hoja (2.44 m): los laterales o la base van en dos partes.')
  if (patas > 0) {
    for (const b of boxes) b.y += patas
    for (const r of [...regions, ...adentro]) r.y += patas
    const g = Math.min(45, W / 4, D / 4), m = Math.min(40, W / 8, D / 8)
    let i = 0
    for (const z of [m, D - m - g]) for (const x of [m, W - m - g]) boxes.push({ name: 'Pata de madera', role: 'madera', ref: { part: 'pata', i: i++ }, x, y: 0, z, w: g, h: patas, d: g })
  }
  if (nuevo && faltas.length) ok = false
  if (!sub) { const colores = pinta(d, boxes, pieces, esp); if (colores.length) notes.push(d.tonos?.todo ? (colores.length > 1 ? `Lleva ${colores.length} colores: ${colores.join(', ')}. Cada color se corta de su propia hoja.` : `Este mueble va en ${colores[0]}.`) : `Lleva más de un color: el del mueble y ${colores.join(', ')}. Cada color se corta de su propia hoja.`) }
  // Como en el catálogo: el vidrio y el espejo, de 0.01 en 0.01 m² y mínimo 0.1; lo que se compra por pieza, entero.
  const extras = [...aparte.values()].filter((x) => x.qty > 0).map((x) => ({ ...x, qty: x.unit === 'm²' && (x.price === 'vidrioM2' || x.price === 'espejoM2') ? Math.max(0.1, Math.ceil(x.qty * 100 - 1e-6) / 100) : x.unit === 'piezas' ? Math.ceil(x.qty - 1e-6) : Math.ceil(x.qty * 10 - 1e-6) / 10 }))
  return { splits, boxes, regions, adentro, pieces, hw, puertas, cajones, notes: [...new Set(notes)], ok, faltas, ...(extras.length && { extras }), ...(enCajon.length && { enCajon }), ...((sub || jalas.some((j) => j.j !== NORMAL)) && { jalas }) }
}
const ADENTRO: Parte[] = ['division', 'repisa', 'repisa_fija']
/** Le pone su color a cada caja y, en el despiece, aparta las piezas de ese color. Regresa los colores que no son el del mueble. */
function pinta(d: Design, boxes: Box[], pieces: BPiece[], esp: number): string[] {
  const t = d.tonos, son = new Set<string>()
  if (!t && !boxes.some((b) => b.tono || b.caja?.tono)) return []
  const aparta = (n: string, x: number, y: number, q: number, c: Tono) => {
    const l = Math.max(x, y), a = Math.min(x, y), pal = n.toLowerCase(), cerca = (u: number, v: number) => Math.abs(u - v) <= 1
    const nota = (p: BPiece) => { const o = p.n.toLowerCase(); return o === pal ? 3 : o.startsWith(pal) ? 2 : o.includes(pal) ? 1 : 0 }
    // Las del cajón no se confunden con las del mueble aunque midan igual.
    const van = pieces.filter((p) => !p.mdf && !p.tono && cerca(Math.max(p.l, p.a), l) && cerca(Math.min(p.l, p.a), a) && /de cajón/i.test(p.n) === /de cajón/i.test(n)).sort((p, o) => nota(o) - nota(p))
    for (const p of van) {
      if (q <= 0) return
      son.add(c.n)
      if (p.q <= q) { p.tono = c.n; q -= p.q } else { p.q -= q; pieces.splice(pieces.indexOf(p) + 1, 0, { ...p, q, tono: c.n }); q = 0 }
    }
  }
  for (const b of boxes) {
    const part = b.ref?.part, tablero = b.role === 'frente' || b.role === 'casco' || b.role === 'repisa' || b.role === 'zoclo' || b.role === 'fondo'
    if (tablero && !(b.acc && !b.acc.tabla)) {
      const c = t?.piezas?.find((p) => mismaRef(p.ref, b.ref))?.c ?? b.tono ?? (b.role === 'frente' || part === 'fijo' ? t?.frentes : b.role === 'fondo' ? t?.fondo : part && (ADENTRO.includes(part) || b.acc?.tabla) ? t?.dentro : undefined) ?? (b.role === 'fondo' ? undefined : t?.todo)
      if (c) { b.tono = c; const [m1, m2] = [b.w, b.h, b.d].sort((x, y) => y - x); if (b.role !== 'fondo') aparta(b.name, m1, m2, 1, c) }
    }
    const k = b.caja && (b.caja.tono ?? t?.cajones ?? t?.todo)
    if (k) { b.caja = { ...b.caja!, tono: k }; aparta('Lateral de cajón', b.caja.l, b.caja.h, 2, k); aparta('Frente y contrafrente de cajón', b.caja.w - 2 * esp, b.caja.h, 2, k) }
  }
  return [...son]
}
/** Pinta un grupo completo (se quitan los colores sueltos de ese grupo) o una sola pieza; `caja` = la caja del cajón, no su tapa. `null` = como el mueble. */
export function ponTono(d: Design, en: GrupoTono | { ref: BoxRef; caja?: true }, c: Tono | null): Design {
  const { tonos: t0 = {}, ...r } = d, { piezas = [], ...g } = t0
  const con = (x: Design, grupos: typeof g, ps: typeof piezas): Design => { const t = { ...grupos, ...(ps.length && { piezas: ps }) }; return { ...x, v: 2, ...(Object.keys(t).length && { tonos: t }) } }
  if (typeof en === 'string') {
    const { [en]: _x, ...otros } = g, quita = en === 'frentes' ? 'tonos' as const : en === 'cajones' ? 'tonosCaja' as const : undefined
    const limpia = (x: Design): Design => ({ ...x, root: porHojas(x.root, (l) => { const { [quita!]: _q, ...y } = l; return y }), ...(x.cuerpos && { cuerpos: x.cuerpos.map((k) => ({ ...k, design: limpia(k.design) })) }) })
    return con(quita ? limpia(r as Design) : (r as Design), { ...otros, ...(c && { [en]: c }) }, piezas.filter((p) => !(en === 'dentro' ? ADENTRO.includes(p.ref.part) : en === 'fondo' ? p.ref.part === 'fondo' : en === 'frentes' && p.ref.part === 'fijo')))
  }
  const { ref, caja } = en
  if (ref.part !== 'cajon' && ref.part !== 'puerta') return con(r as Design, g, [...piezas.filter((p) => !mismaRef(p.ref, ref)), ...(c ? [{ ref, c }] : [])])
  const k = caja ? 'tonosCaja' as const : 'tonos' as const
  const una = (x: Design): Design => ({ ...x, root: mapNode(x.root, ref.node!, (l) => {
    if (l.kind !== 'leaf') return l
    const ts = Array.from({ length: cuantosFrentes(l) }, (_, i) => (i === (ref.i ?? 0) ? c : l[k]?.[i] ?? null)), { [k]: _q, ...y } = l
    return { ...y, ...(ts.some(Boolean) && { [k]: ts }) }
  }) })
  return con(ref.cuerpo ? { ...(r as Design), cuerpos: d.cuerpos?.map((x) => (x.id === ref.cuerpo ? { ...x, design: una(x.design) } : x)) } : una(r as Design), g, piezas)
}
const porHojas = (n: DNode, fn: (l: Leaf) => Leaf): DNode => (n.kind === 'split' ? { ...n, parts: n.parts.map((p) => porHojas(p, fn)) } : fn(n.dentro ? { ...n, dentro: porHojas(n.dentro, fn) } : n))
/** El mismo diseño sin sus colores: no cambian su precio. */
export function sinTonos({ tonos: _t, ...d }: Design): Design {
  return { ...d, root: porHojas(d.root, ({ tonos: _a, tonosCaja: _b, ...l }) => l), ...(d.cuerpos && { cuerpos: d.cuerpos.map((c) => ({ ...c, design: sinTonos(c.design) })) }) }
}
/** Cambia cada color por otro. */
export function cambiaTonos(d: Design, fn: (t: Tono) => Tono): Design {
  const l = (ts?: (Tono | null)[]) => ts?.map((t) => t && fn(t)), { piezas, ...g } = d.tonos ?? {}
  return { ...d, root: porHojas(d.root, (x) => ({ ...x, ...(x.tonos && { tonos: l(x.tonos)! }), ...(x.tonosCaja && { tonosCaja: l(x.tonosCaja)! }) })), ...(d.tonos && { tonos: { ...Object.fromEntries(Object.entries(g).map(([k, t]) => [k, fn(t as Tono)])), ...(piezas && { piezas: piezas.map((p) => ({ ...p, c: fn(p.c) })) }) } }) }
}
/** Quita los colores que ya son el del mueble, para no separar hojas de lo mismo. */
export function tonosSin(d: Design, color: string): Design {
  const suyo = d.tonos?.todo && d.tonos.todo.n.toLowerCase() !== color.toLowerCase() ? d.tonos.todo : undefined
  if (suyo) color = suyo.n
  const fuera = (c?: Tono | null) => !!c && c.n.toLowerCase() === color.toLowerCase(), limpia = (x: Design): Design => {
    const { tonos: t, ...r } = x, { piezas, ...g } = t ?? {}, gs = Object.fromEntries(Object.entries(g).filter(([k, c]) => (k === 'todo' ? !!suyo : !fuera(c as Tono)))), ps = piezas?.filter((p) => !fuera(p.c)) ?? []
    // Una pieza suelta del color del mueble dentro de un grupo de otro color sí lo necesita: ahí se queda.
    const lista = (ts: (Tono | null)[] | undefined, grupo?: Tono) => (grupo ? ts : ts?.map((c) => (fuera(c) ? null : c)))
    const root = porHojas(r.root, ({ tonos: a, tonosCaja: b, ...l }) => { const p = lista(a, gs.frentes as Tono), q = lista(b, gs.cajones as Tono); return { ...l, ...(p?.some(Boolean) && { tonos: p }), ...(q?.some(Boolean) && { tonosCaja: q }) } })
    return { ...r, root, ...(r.cuerpos && { cuerpos: r.cuerpos.map((c) => ({ ...c, design: limpia(c.design) })) }), ...((Object.keys(gs).length || ps.length) && { tonos: { ...gs, ...(ps.length && { piezas: ps }) } }) }
  }
  return limpia(d)
}
/** La jaladera de un frente que lleva la normal del mueble: cuál es la dicen sus opciones (`designBuild`). */
const NORMAL: Jala = { k: 'normal' }
const sinPropia = ({ jala: _j, ...d }: Design): Design => d
/** Las tablas de un accesorio hecho de tablero: cada caja es una pieza del despiece. */
function tablasAcc(que: 'zapatera' | 'casillero', n: number, c: Hueco, esp: number, piece: (n: string, l: number, a: number, e: string, q?: number) => void, falta: (e: Falta['eje'], t: string) => void): Omit<Box, 'ref' | 'acc'>[] {
  const tabla = (name: string, y: number): Omit<Box, 'ref' | 'acc'> => ({ name, role: 'repisa', x: c.x + 1, y, z: c.z, w: c.w - 2, h: esp, d: c.d })
  if (que === 'zapatera') {
    const cada = (c.h - n * esp) / (n + 1)
    if (cada < 80) falta('y', `Zapatera: con ${n} tablas quedan huecos de ${cmT(Math.max(0, cada))}. Ponle menos.`)
    piece('Repisa para zapatos', c.w - 2, c.d, 'D---', n)
    return Array.from({ length: n }, (_, i) => tabla('Repisa para zapatos', c.y + (i + 1) * cada + i * esp))
  }
  const f = Math.max(1, Math.floor((c.h + esp) / (110 + esp))), alto = (c.h - (f - 1) * esp) / f, w = (c.w - (n - 1) * esp) / n
  if (w < 80) falta('x', `Casillero de botellas: con ${n} a lo ancho quedan de ${cmT(Math.max(0, w))}. Ponle menos.`)
  piece('Repisa de casillero', c.w - 2, c.d, 'D---', f - 1)
  piece('División de casillero', alto, c.d, 'D---', f * (n - 1))
  return Array.from({ length: f }, (_, i) => i).flatMap((i) => [
    ...(i ? [tabla('Repisa de casillero', c.y + i * alto + (i - 1) * esp)] : []),
    ...Array.from({ length: n - 1 }, (_, j): Omit<Box, 'ref' | 'acc'> => ({ name: 'División de casillero', role: 'repisa', x: c.x + (j + 1) * w + j * esp, y: c.y + i * (alto + esp), z: c.z, w: esp, h: alto, d: c.d })),
  ])
}
/** Lo que el riel de las corredizas le quita de fondo a lo de adentro (mm). */
export const RIEL_FONDO = 100
/** De qué parte del mueble es una caja: la principal, otro cuerpo o una pieza suelta. */
export const grupoDe = (b: Box): string => (b.ref?.part === 'libre' ? `libre ${b.ref.node}` : (b.ref?.cuerpo ?? ''))
export const seEnciman = (a: Box, b: Box, T = 0.4): boolean => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > T && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > T && Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z) > T
/** Las piezas sueltas y los otros cuerpos no se salen del mueble ni se meten uno en otro. (El fondo de 3 mm sí: entra en su ranura o va clavado por atrás.) */
function chocan(boxes: Box[], W: number, H: number, D: number, falta: (e: Falta['eje'], t: string) => void) {
  const bs = boxes.filter((b) => b.role !== 'fondo'), M = { x: W, y: H, z: D }
  const nombre = (b: Box) => `«${b.name}»`
  for (const b of bs) if (b.ref?.part === 'libre' || b.ref?.cuerpo) for (const k of EJES) if ((b[k] < -0.4 && !(k === 'x' && b.ref.part === 'cubierta')) || (b[k] + b[LARGO[k]] > M[k] + 0.4 && !(k === 'z' && (b.ref.part === 'puerta' || b.ref.part === 'cajon' || b.ref.part === 'fijo' || b.acc?.pega)) && !(k !== 'y' && b.ref.part === 'cubierta'))) falta(k, `${nombre(b)} se sale del mueble a lo ${{ x: 'ancho', y: 'alto', z: 'hondo' }[k]}.`)
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) if ((grupoDe(bs[i]) !== grupoDe(bs[j]) || (bs[i].ref?.part === 'libre' && bs[j].ref?.part === 'libre')) && seEnciman(bs[i], bs[j])) {
    const a = bs[i], b = bs[j], sobra = EJES.map((k) => Math.min(a[k] + a[LARGO[k]], b[k] + b[LARGO[k]]) - Math.max(a[k], b[k]))
    falta(EJES[sobra.indexOf(Math.min(...sobra))], `${nombre(a)} se encima con ${nombre(b)}.`)
  }
}

// ── Accesorios y jaladeras ──────────────────────────────────────────────────────────────────────────────────────────
/** Una puerta o un cajón con todo lo suyo. */
export type Frente = { alto: number | null; jala: Jala | null; acc: Acc[]; tono?: Tono | null; tonoCaja?: Tono | null }
/** Va en una puerta o en un cajón, no en el espacio. */
export const enFrente = (a: Acc): boolean => { const v = accDe(a.k)?.va; return v ? v === 'frente' || v === 'cajon' : a.i != null }
/** Cuántos frentes lleva un espacio: sus cajones o sus puertas. */
export const cuantosFrentes = (n: Leaf): number => (n.fill === 'cajones' ? Math.max(1, Math.round(n.n)) : puertasDe(n))
/** Las puertas o los cajones de un espacio, cada uno con su alto, su jaladera y sus accesorios. */
export const frentesDe = (n: Leaf): Frente[] => Array.from({ length: cuantosFrentes(n) }, (_, i) => ({ alto: n.fill === 'cajones' ? n.altos?.[i] ?? null : null, jala: n.jalas?.[i] ?? null, ...(n.tonos?.[i] && { tono: n.tonos[i] }), ...(n.tonosCaja?.[i] && { tonoCaja: n.tonosCaja[i] }), acc: (n.acc ?? []).filter((a) => enFrente(a) && (a.i ?? 0) === i) }))
/** El mismo espacio con esos frentes: su número, sus altos, sus jaladeras y sus accesorios. */
export function conFrentes(n: Leaf, f: Frente[]): Leaf {
  const { altos: _a, jalas: _j, acc: _c, tonos: _t, tonosCaja: _k, ...x } = n, acc = [...(n.acc ?? []).filter((a) => !enFrente(a)), ...f.flatMap((q, i) => q.acc.map(({ i: _i, ...a }): Acc => ({ ...a, ...(i && { i }) })))]
  const cuantos = n.fill === 'cajones' ? { n: f.length } : { fill: f.length === 1 ? 'puerta' as const : 'puertas' as const, n: f.length > 2 ? f.length : 0 }
  return { ...x, ...cuantos, ...(n.fill === 'cajones' && f.some((q) => q.alto != null) && { altos: f.map((q) => q.alto) }), ...(f.some((q) => q.jala) && { jalas: f.map((q) => q.jala) }), ...(f.some((q) => q.tono) && { tonos: f.map((q) => q.tono ?? null) }), ...(f.some((q) => q.tonoCaja) && { tonosCaja: f.map((q) => q.tonoCaja ?? null) }), ...(acc.length && { acc }) }
}
/** Todos los accesorios de un árbol, también atrás de las puertas. */
export const accsDe = (n: DNode): Acc[] => (n.kind === 'split' ? n.parts.flatMap(accsDe) : [...(n.acc ?? []), ...(n.dentro ? accsDe(n.dentro) : [])])
/** Los de todo el mueble: su árbol, su cubierta y sus otras cajas. */
export const accsTodos = (d: Design): Acc[] => [...(d.sinCaja ? [] : accsDe(d.root)), ...(d.acc ?? []), ...(d.cuerpos ?? []).flatMap((c) => accsTodos(c.design))]
/** El espacio (o el diseño, si va en la cubierta) que tiene ese accesorio. */
export function duenoAcc(d: Design, id: string): { acc: Acc; leaf?: Leaf } | undefined {
  const deck = d.acc?.find((a) => a.id === id)
  if (deck) return { acc: deck }
  const baja = (n: DNode): { acc: Acc; leaf: Leaf } | undefined => {
    if (n.kind === 'split') { for (const p of n.parts) { const r = baja(p); if (r) return r } return undefined }
    const acc = n.acc?.find((a) => a.id === id)
    return acc ? { acc, leaf: n } : n.dentro && baja(n.dentro)
  }
  return baja(d.root)
}
/** Cambia un accesorio (o lo quita, si regresa nada) en el árbol o en la cubierta. */
export function cambiaAcc(d: Design, id: string, fn: (a: Acc) => Acc | undefined): Design {
  const de = (l?: Acc[]) => l?.flatMap((a) => (a.id === id ? [fn(a) ?? []].flat() : [a]))
  const baja = (n: DNode): DNode => { if (n.kind === 'split') return { ...n, parts: n.parts.map(baja) }; const { acc, ...x } = n, l = de(acc); return { ...x, ...(l?.length && { acc: l }), ...(x.dentro && { dentro: baja(x.dentro) }) } }
  const { acc, ...r } = d, l = de(acc)
  return { ...r, root: baja(d.root), ...(l?.length && { acc: l }) }
}
/** El diseño sin jaladeras especiales ni propias: con push-open o gola no se ponen ni se cobran. */
export const sinJalas = (d: Design): Design => {
  const hoja = (n: DNode): DNode => { if (n.kind === 'split') return { ...n, parts: n.parts.map(hoja) }; const { jalas: _j, ...x } = n; return x.dentro ? { ...x, dentro: hoja(x.dentro) } : x }
  const { jala: _j, ...x } = d
  return { ...x, root: hoja(d.root), ...(d.cuerpos && { cuerpos: d.cuerpos.map((c) => ({ ...c, design: sinJalas(c.design) })) }) }
}
/** El diseño sin sus accesorios. */
export const sinAcc = (d: Design): Design => {
  const hoja = (n: DNode): DNode => { if (n.kind === 'split') return { ...n, parts: n.parts.map(hoja) }; const { acc: _a, ...x } = n; return x.dentro ? { ...x, dentro: hoja(x.dentro) } : x }
  const { acc: _a, ...x } = d
  return { ...x, root: hoja(d.root), ...(d.cuerpos && { cuerpos: d.cuerpos.map((c) => ({ ...c, design: sinAcc(c.design) })) }) }
}
/** Un hueco o una caja, sin nombre (mm). */
export type Hueco = { x: number; y: number; z: number; w: number; h: number; d: number }
const minimaDe = (m: Medida) => (typeof m === 'number' ? m : m.min), maximaDe = (m: Medida) => (typeof m === 'number' ? m : m.max)
/** Cuántos lleva (ganchos, tablas, filas). */
export const cuantosAcc = (a: Acc, it: AccItem): number | undefined => it.n && Math.max(it.n.min, Math.min(it.n.max, Math.round(a.n ?? it.n.ini)))
/** Lo menos que pide de ancho, alto y fondo con lo que él le puso. */
export const pideAcc = (a: Acc, it: AccItem): { w: number; h: number; d: number } => ({ w: Math.max(minimaDe(it.w), it.paso ? it.paso * cuantosAcc(a, it)! : 0), h: minimaDe(it.h), d: minimaDe(it.d) })
/** Lo que mide y dónde queda en ese lugar, o por qué no cabe. La usan el despiece, el 3D y los lugares: una sola cuenta. En un frente, `z` es el hueco de adelante o de atrás de esa puerta. */
export function cajaAcc(a: Acc, it: AccItem, z: Hueco): Hueco | { no: string; eje: 'x' | 'y' | 'z' } {
  const min = pideAcc(a, it), out = { w: 0, h: 0, d: 0 }
  // Lo que sale jalando se queda 2 cm atrás del frente, si el fondo alcanza.
  const frente = it.z === 'frente' && it.va !== 'cajon' && it.va !== 'frente' && z.d - 20 >= min.d ? 20 : 0
  for (const [k, eje, que] of [['w', 'x', 'ancho'], ['h', 'y', 'alto'], ['d', 'z', 'fondo']] as const) {
    const hay = z[k] - (k === 'd' ? frente : 0)
    if (hay < min[k] - 0.01) return { no: `${it.nombre}: necesita ${cmT(min[k])} de ${que} y hay ${cmT(Math.max(0, hay))}.`, eje }
    // El espejo deja libre donde va la jaladera.
    const cabe = it.id === 'espejo' && k === 'w' ? Math.max(min.w, hay - 120) : hay
    out[k] = Math.min(cabe, Math.max(min[k], Math.min(maximaDe(it[k]), a[k] ?? Infinity)))
  }
  const en = (v: number, libre: number) => Math.max(0, Math.min(libre, v)), lx = z.w - out.w, ly = z.h - out.h
  const x = it.va === 'lado' ? (a.lado === 'd' ? lx : 0) : it.va === 'llena' ? lx / 2 : a.x != null ? en(a.x, lx) : lx / 2
  const y = it.va === 'llena' || it.va === 'cubierta' ? 0 : a.y != null ? en(a.y, ly) : it.va === 'piso' || it.va === 'cajon' ? 0 : it.va === 'cuelga' || it.va === 'lado' ? ly : ly / 2
  const atras = it.va === 'frente' ? it.cara === 'dentro' : it.z === 'frente'
  return { x: z.x + x, y: z.y + y, z: z.z + (atras ? z.d - frente - out.d : it.z === 'centro' ? (z.d - out.d) / 2 : 0), ...out }
}

/** Cuántas puertas lleva un espacio (0 = no lleva). Solo cuenta en la versión 2: un diseño viejo con «2 puertas» siempre lleva 2. */
export const puertasDe = (n: Leaf): number => (n.fill === 'puerta' ? 1 : n.fill === 'puertas' ? Math.max(2, Math.round(n.n) || 0) : 0)

/** El frente para el plano y las hojas, sacado de las mismas cajas del 3D. `H` = alto del cuerpo. */
export function frontDe(L: DesignLayout, H: number, patas = 0): FrontPart[] {
  const y = (b: { y: number; h: number }) => H + patas - b.y - b.h, tapados = new Set(L.adentro.map((r) => r.id))
  return [
    ...L.boxes.filter((b) => (b.role === 'frente' || (b.role === 'vidrio' && b.ref?.part === 'puerta')) && !tapados.has(b.ref?.node ?? '')).map((b): FrontPart => ({ x: b.x, y: y(b), w: b.w, h: b.h, kind: b.drawer ? 'drawer' : 'door', ...(b.corre != null && { liso: true }) })),
    ...L.boxes.filter((b) => b.ref?.part === 'fijo').map((b): FrontPart => ({ x: b.x, y: y(b), w: b.w, h: b.h, kind: 'door', liso: true })),
    ...L.boxes.filter((b) => b.ref?.part === 'libre').map((b): FrontPart => ({ x: b.x, y: y(b), w: b.w, h: b.h, kind: 'open' })),
    ...L.regions.filter((r) => r.fill !== 'cajones' && r.fill !== 'puerta' && r.fill !== 'puertas').map((r): FrontPart => ({ x: r.x, y: y(r), w: r.w, h: r.h, kind: 'open', ...(r.fill === 'repisas' && { shelves: Math.max(1, Math.round(r.n)) }) })),
  ].sort((a, b) => a.x - b.x || a.y - b.y)
}

/** Qué jaladera lleva un mueble en 3D. */
export const jaladeraDe = (s: { opts: Pick<BaseOpts, 'pushOpen' | 'gola' | 'jaladera'>; design?: Design }): 'barra' | 'boton' | 'ninguna' => (s.opts.pushOpen || s.opts.gola ? 'ninguna' : s.opts.jaladera ?? (s.design?.sinJaladeras ? 'ninguna' : 'barra'))
/** Los muros de la casa alrededor de un clóset empotrado, solo para verlos: no son piezas. */
export const conMuros = (boxes: Box[], d: Pick<Design, 'empotrado'> | undefined, W: number, H: number, D: number): Box[] => {
  if (!d?.empotrado) return boxes
  const g = 60, muro = (x: number, z: number, w: number, dd: number, face: '+x' | '-x' | '+z'): Box => ({ name: 'Muro', role: 'pared', x, y: 0, z, w, h: H, d: dd, face })
  return [...boxes, muro(-g, 0, g, D, '+x'), muro(W, 0, g, D, '-x'), muro(-g, -g, W + 2 * g, g, '+z')]
}
/** Las cajas con sus 4 ruedas, solo para dibujarlo: se compran, no son piezas. Van en el hueco que el mueble deja en el piso; si no lo deja, no se dibujan. */
export function conRuedas(boxes: Box[], apoyo: BaseOpts['apoyo'], W: number, D: number): Box[] {
  const h = apoyo === 'ruedas' ? Math.min(...boxes.map((b) => b.y)) : 0
  return h >= 20 && h <= 200 ? [...boxes, ...[25, D - 25 - h].flatMap((z) => [25, W - 47].map((x): Box => ({ name: 'Rueda', role: 'aparato', x, y: 0, z, w: 22, h, d: h })))] : boxes
}
/** Una rueda de `conRuedas`; en el link del cliente las cajas llegan sin nombre. */
export const esRueda = (b: Box): boolean => b.role === 'aparato' && !b.face && !b.ref && b.w === 22 && b.h === b.d

/** Para Bases: el mueble diseñado como cualquier otro (piezas, herrajes y conteos). */
export function designBuild(dis: Design, v: Record<string, number>, o: BaseOpts): Built {
  const d = o.pushOpen || o.gola ? sinJalas(dis) : dis
  const L = layoutDesign(d, v.ancho || 1000, v.alto || 1000, v.fondo || 500, o.esp || 15, v.__holg || 20, o.patas, reglaDe({ corrAlto: v.__corrAlto, corrAncho: v.__corrAncho, corrRiel: v.__corrRiel, golaLuz: v.__golaLuz, golaC: v.__golaC }), false, topeDe(o.tv, d), reglaFijo(o.tv, (v.alto || 1000) + (o.patas ?? 0), d))
  const sin = !!d.sinJaladeras && !d.jala && !o.pushOpen && !o.jaladera && L.puertas + L.cajones > 0
  const notes = !sin ? L.notes : [...L.notes, ...(L.cajones ? ['Sin jaladeras: los cajones se abren por el canto de arriba de la tapa (deja 3 mm entre tapas).'] : []), ...(L.puertas ? [`Sin jaladeras: chapas o portacandados: ${L.puertas} (se compran aparte).`] : [])]
  // Sin jaladeras en el mueble, solo se cuentan las que él puso en una puerta o un cajón.
  const normal: Jala = { k: jaladeraDe({ opts: o, design: d }) }, propias = L.jalas?.reduce((q, x) => q + (x.j !== NORMAL && x.j.k !== 'ninguna' && !jalaDe(x.j.k).precio ? x.q : 0), 0) ?? 0
  return { pieces: L.pieces, hw: sin ? { ...L.hw, jal: propias } : L.hw, puertas: L.puertas, cajones: L.cajones, notes, ...(L.extras && { extras: L.extras }), ...(L.jalas && { jalas: L.jalas.map((x) => (x.j === NORMAL ? { ...x, j: normal } : x)) }), ...(d.v === 2 && { front: frontDe(L, v.alto || 1000, o.patas) }) }
}

/** Resumen corto para el título. */
export function designSummary(d: Design): string {
  const c: Record<Fill, number> = { abierto: 0, repisas: 0, tubo: 0, tubo2: 0, puerta: 0, puertas: 0, cajones: 0 }
  const walk = (n: DNode) => { if (n.kind === 'split') n.parts.forEach(walk); else if (n.fill === 'puertas' && d.v === 2) c.puertas += puertasDe(n) / 2; else c[n.fill] += n.fill === 'cajones' || n.fill === 'repisas' ? n.n : 1; if (n.kind === 'leaf' && n.dentro) walk(n.dentro) }
  if (!d.sinCaja) walk(d.root)
  for (const x of d.cuerpos ?? []) walk(x.design.root)
  const doors = c.puerta + 2 * c.puertas, sueltas = (d.libres ?? []).reduce((a, p) => a + cuantasLibre(p), 0), accs = accsTodos(d).length
  const texto = [doors && `${doors} puerta${doors > 1 ? 's' : ''}`, c.cajones && `${c.cajones} ${c.cajones > 1 ? 'cajones' : 'cajón'}`, (c.tubo + 2 * c.tubo2) && `${c.tubo + 2 * c.tubo2} tubo${c.tubo + 2 * c.tubo2 > 1 ? 's' : ''}`, c.repisas && `${c.repisas} repisa${c.repisas > 1 ? 's' : ''}`, sueltas && `${sueltas} pieza${sueltas > 1 ? 's sueltas' : ' suelta'}`].filter(Boolean).join(', '), van = `${accs} accesorio${accs > 1 ? 's' : ''}`
  return !accs ? texto : texto ? `${texto} y ${van}` : van
}
