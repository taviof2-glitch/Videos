// Bases: muebles con despiece automático en milímetros (piezas con cantos, herrajes, horas, acomodo en hojas y precio).
// Las fórmulas son reglas de taller redactadas con nuestras palabras; las medidas de los modelos son guía y se verifican en obra.
import { avisoTarja, jalaDe, type AccPrecio, type Jala } from './accesorios'
import { autoFront, fClip, fDoors, fDoorsOf, fDrawerRow, fDrawers, fDrawersOf, fOpen, fOpenCols } from './front'
import { cmTexto, notaCm } from './medida'
import { aLaHoja, conTope, corredizaConFijo, fijoSiempre, HOJA_ALTO, MALETERO_MM, notaFijo, piezaFijo, puertaYFijo } from './altos'
import { avisoHojaAncha, GOLA, hojaCorrediza, reglaDe, RIEL_DOBLE_J, type ReglaCorrediza } from './corredizas'
import { costoHora, precioCloset, type Closet, type Paredes } from './precioMetro'
import { HOLGURA_CAJA, KITS, PRECIO_NUEVO, sinTvBase, sellarBase, slideOf, slidingLeaf, usoDe } from './carpentry'
import { lectorPlan, planCm, type LectorPlan, type PackOpts, type Piece as CmPiece } from './cutlist'
import { optimize } from './cutOptimizer'
import { pintaPiezas, tonoAjuste, tonosModulo } from './kitchenTonos'
import { counterMeters, DEFAULT_KITCHEN, isUpper, kitchenTitle, moduleState, modulesOf, wallLen, walls, type KitchenState } from './kitchen'
import type { QuoterConfig } from './quoter'
import type { SheetPlan } from './sheetPlan'
import { standardWarnings } from './standards'

/** Canto de cada pieza en 4 letras: largo 1, largo 2, ancho 1, ancho 2. D = delgado, G = grueso (2 mm), - = sin canto. */
export type Edges = string

/** De qué tablero sale una pieza. `t`: melamina, mdf, madera… o el nombre que le puso el dueño en la Lista de cortes. */
export type Tabla = { t: string; esp: number; veta?: boolean; /** Lleva veta y en la misma lista hay otro liso igual: son dos colores, cada uno en sus hojas (ver `apartaVeta`). */ aparte?: boolean }
export type BPiece = {
  n: string
  /** Largo y ancho en mm (el largo siempre es el lado mayor). */
  l: number
  a: number
  q: number
  e: Edges
  /** De MDF de 3 mm (fondos); si no, del tablero. */
  mdf?: boolean
  /** Lleva ranura para el fondo del cajón (4 × 8 mm a 18 mm del borde). */
  ranura?: boolean
  /** Puerta por dentro, al ras de las tablas: su bisagra es la interior. */
  dentro?: true
  /** El largo y el ancho van como se escribieron (largo = sentido de la veta), aunque el ancho sea mayor. */
  fiel?: true
  /** El color, si no es el del mueble (`Design.tonos`): `conTabla` la manda a su propia hoja. */
  tono?: string
  /** Su tablero. Piezas de tableros distintos nunca van en la misma hoja. Falta en lo guardado de antes. */
  mat?: Tabla
  /** Cómo va en la hoja, si se escogió en la Lista de cortes. Manda sobre la veta. */
  giro?: import('./cutOptimizer').Turn
}

export type Hardware = {
  /** Bisagras de cazoleta de 35 mm. */
  bis: number
  /** Pares de correderas por largo en mm. */
  corr: Record<number, number>
  jal: number
  /** Patas niveladoras. */
  pata: number
  /** Soportes ocultos, colgadores o canoplas. */
  sop: number
  /** Tubo para colgar, en metros. */
  tubo: number
  /** Riel de puertas corredizas, en metros. */
  riel: number
  /** Pistones para puertas que abren hacia arriba. */
  piston: number
}

export type FondoTipo = 'embutido' | 'sobrepuesto' | 'ninguno'
export type Estilo = 'A' | 'B'

export type BaseOpts = {
  /** Espesor del tablero en mm. */
  esp: number
  /** Color con veta: las piezas no se giran en la hoja. */
  veta: boolean
  /** La veta la puso la madera, no la persona: al volver a melamina se quita sola. */
  vetaSola?: true
  suave: boolean
  /** Lleva cubierta comprada (solo bajos de cocina y barra). */
  cubierta: boolean
  /** Cuántos muebles iguales. */
  iguales: number
  fondo: FondoTipo
  /** Roperos: A = laterales completos, B = techo encima. */
  estilo: Estilo
  /** Tipo de cubierta comprada: postformado, piedra o sólido. */
  cubiertaTipo?: CubiertaTipo
  /** Sin jaladeras: puertas y cajones con push-open. */
  pushOpen?: boolean
  /** Cómo se dibujan las jaladeras en el 3D: barra (lo normal) o botón. */
  jaladera?: 'barra' | 'boton'
  /** Cómo se apoya en el piso: lo normal del mueble, patas de madera o ruedas. */
  apoyo?: Apoyo
  /** Alto de las patas de madera en mm (solo con apoyo `madera` y en `CON_PATAS`, ver `patasDe`). Sin esto, todo sale como antes de que las patas tuvieran alto. */
  patas?: number
  /** De qué es el tablero: melamina (lo normal), MDF para pintar o madera. */
  tablero?: Tablero
  /** Cocina con perfil gola: sin jaladeras, con el perfil de aluminio embutido en los bajos. */
  gola?: boolean
  /** Frentes shaker: puertas y tapas con marco de MDF pegado y pintadas. */
  frente?: 'liso' | 'shaker'
  /** Puertas y cajones por fuera, tapando el canto. Sin esto, lo nuevo (`tv: 5`) va por dentro, al ras. */
  frentes?: 'fuera'
  /** Corredera oculta (debajo del cajón) en vez de la telescópica. */
  corredera?: 'tele' | 'oculta'
  /** 2 = arma las piezas corregidas (ver carpentry.ts); 3 = además cobra por metro el clóset y la cocina (precioMetro.ts). Sin esto, el despiece de siempre. No lo pone `defaultOpts`. */
  tv?: 2 | 3 | 4 | 5
  /** Clóset con paredes que da más trabajo: se cobra al precio por metro más alto. */
  dificil?: true
  /** Ropero y clóset corredizo: la columna de los cajones mide 50 cm por fuera, como en sus clósets. Sin esto (lo guardado de antes), lo que mida su sección. */
  caj50?: boolean
  /** Cocina: ya hay banco de material, así que los de puertas llevan solo su marco y sus puertas (ver `enBanco`). */
  banco?: true
  /** Clóset: por metro o por material, si él lo escogió. Sin esto, lo normal de ese mueble (`cobroDe`). */
  cobro?: 'metro' | 'material'
}

export type Tablero = 'melamina' | 'mdf' | 'madera'
/**
 * Cambia de qué es el tablero, igual en todas las pantallas. La madera tiene veta (las piezas no se giran) y va de 18 mm para
 * arriba; el MDF se gira; la melamina siempre es de 15 mm. Escoger el que ya tenía no cambia nada.
 */
export function conTablero(o: BaseOpts, v: Tablero): BaseOpts {
  if ((o.tablero ?? 'melamina') === v) return o
  const { vetaSola, ...suyo } = o
  return { ...suyo, tablero: v, ...(v === 'madera' && (!o.veta || vetaSola) && { vetaSola: true as const }), veta: v === 'madera' || (v !== 'mdf' && o.veta && !vetaSola), esp: v === 'madera' ? Math.max(18, o.esp) : v === 'melamina' ? 15 : o.esp }
}
/** Mueble 3D dejaba la madera sin veta: a lo que se hizo ahí se le pone al abrirlo. Las medidas y el grueso no se tocan. */
export const conVetaDeMadera = (s: BaseState): BaseState => (s.opts.tablero === 'madera' && !s.opts.veta ? { ...s, opts: { ...s.opts, veta: true } } : s)
export const TABLERO_LABEL: Record<Tablero, string> = { melamina: 'Melamina', mdf: 'MDF para pintar (laca o pintura)', madera: 'Madera (barniz o tinta)' }
/** Lo que se ve del mueble por pieza: frentes por las dos caras, el resto por una. */
const FRONT_RE = /^(Puerta|Tapa|Frente|Hoja|Cabecera|Panel|Costado)/

export type Apoyo = 'normal' | 'madera' | 'ruedas'
export const APOYO_LABEL: Record<Apoyo, string> = { normal: 'Lo normal (niveladoras)', madera: 'Patas de madera', ruedas: 'Ruedas' }

export type CubiertaTipo = 'post' | 'piedra' | 'solido'
export const CUBIERTA_LABEL: Record<CubiertaTipo, string> = { post: 'Postformado', piedra: 'Piedra (cuarzo, granito, mármol)', solido: 'Superficie sólida' }

export type Field = { k: string; label: string; def: number; min?: number; max?: number; choices?: [number, string][]; /** Solo se ve si este otro campo (un Sí/No) está en Sí. */ when?: string; /** Con `when`: se ve si ese campo vale esto (si no, si vale 1). */ is?: number; /** Con `when`: se ve si ese campo no es 0. */ any?: true; /** Es un conteo, no una medida en mm. */ count?: true }
/** El campo se ve en el formulario (los de una parte apagada se esconden). */
export const fieldShown = (fd: Field, v: Record<string, number>, tv = 4) => (fd !== MALETERO_FIELD || conTope(tv)) && (!fd.when || (fd.any ? !!v[fd.when] : v[fd.when] === (fd.is ?? 1)))
/** Lo que se puede escoger: lo cotizado con las reglas de antes no lleva maletero aparte. */
export const opcionesDe = (fd: Field, tv = 4) => (fd.k === 'maletero' && !conTope(tv) ? fd.choices!.filter(([x]) => x !== APARTE) : fd.choices ?? [])
/** Lleva «(mm)» junto al nombre. */
export const fieldMm = (fd: Field) => !fd.choices && !/^(puertas|repisas|cajones|torres|secciones|niveles|columnas|porColumna|divisiones|tubos|cantidad)/.test(fd.k) && !fd.count
/** Sus opciones son largas: en el teléfono necesita todo el ancho para leerse. */
export const fieldWide = (fd: Pick<Field, 'choices'>) => !!fd.choices?.some(([, l]) => l.length > 9)
/** Cosas que no son tablero ni herraje de siempre: tira LED, fuente, lambrín… con su precio y horas de Mis costos. */
export type Extra = { name: string; qty: number; unit: string; /** Sin precio no se compra (el hueco del horno): solo cuenta sus horas. */ price?: 'ledML' | 'ledFuente' | 'lambrinM2' | 'vidrioM2' | 'espejoM2' | 'golaML' | 'pintM2' | 'push' | 'pataMadera' | AccPrecio; hours?: 'hLed' | 'hLambrin' | 'hGola' | 'hPint'; /** Es de un accesorio o de una jaladera especial (sale en la obra y en el armado). */ acc?: true; /** Horas que cuenta en total, por `cfg.hAcc`. */ hrs?: number; /** Cuántas jaladeras normales sustituye. */ quita?: number }
/** Una parte del frente para el dibujo (mm, desde la esquina de arriba a la izquierda). `open` = hueco abierto; `dim` = acotar su alto. */
export type FrontPart = { x: number; y: number; w: number; h: number; kind: 'drawer' | 'door' | 'open'; dim?: string; /** Huecos abiertos: cuántas repisas se ven adentro. */ shelves?: number; /** Sin jaladera (se abre por el canto). */ liso?: boolean; /** Frente shaker: se dibuja con su marco. */ marco?: boolean }
export type Built = { pieces: BPiece[]; hw: Hardware; puertas: number; cajones: number; notes: string[]; extras?: Extra[]; /** Frente real del mueble para el plano y el 3D; sin esto se dibuja el frente genérico (cajones apilados y puertas). */ front?: FrontPart[]; /** Alto de las patas de madera (mm): el frente es solo el cuerpo y las patas van abajo de él. Falta si no se dijo su alto. */ patas?: number; /** Qué jaladera lleva cada frente, si alguna es especial o propia. */ jalas?: JalaPuesta[] }
export type Preset = { name: string; v: Record<string, number> }

export type Template = {
  key: string
  name: string
  group: string
  fields: Field[]
  /** Se puede marcar «Incluir cubierta». */
  cubierta?: boolean
  /** Muestra el selector de estilo A/B (roperos). */
  estilo?: boolean
  /** Va al piso sin patas: lleva deslizadores. */
  piso?: boolean
  /** Tipo de fondo por defecto. */
  fondo: FondoTipo
  /** Tu precio de venta de referencia ($), para ver si deja ganancia. */
  lista?: number
  /** Va sobre ruedas: abre con «Ruedas» en Apoyo. */
  ruedas?: boolean
  /** Cómo se apoya de inicio (p. ej. patas de madera). */
  apoyo?: Apoyo
  /** Precio amarrado: el mueble con estas medidas se vende en `pesos`; las demás medidas y cajones se cobran en proporción. */
  ref?: { v: Record<string, number>; pesos: number }
  tips: string[]
  presets?: Preset[]
  /** Medidas que salen en el título (ancho × alto × fondo). */
  dims: (v: Record<string, number>) => [number, number, number]
  build: (v: Record<string, number>, o: BaseOpts) => Built
}

export const GROUPS = ['Cocinas', 'Clósets y roperos', 'Recámaras y burós', 'Repisas y libreros', 'Escritorios', 'Muebles de TV', 'Barras e islas', 'Mostradores', 'Mesas, sillas y bancos', 'Comedor y sala', 'Baños', 'Oficina', 'Lavandería y entrada', 'Negocio y exhibición', 'Infantiles', 'Puertas', 'Personalizados'] as const

import { porReglas, toDesign } from './toDesign'
import { CAJON, hinges, DEFAULT_DESIGN, DESIGN_KEY, designBuild, layoutDesign, reglaFijo, topeDe, RIEL_FONDO, sinDeArriba, sinAcc, sinJalas, sinTonos, sinVidrio, type Design, type DesignLayout, type JalaPuesta, accsTodos, type DNode } from './design'
import { bajoDeSiempre } from './toDesign/medidos'
import { stableKey } from './stableKey'
import { readNumber } from './number'

// ——— Reglas generales ———

const fl = Math.floor
const rd = Math.round
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const int = (x: number) => Math.max(0, Math.round(x || 0))

const noHw = (): Hardware => ({ bis: 0, corr: {}, jal: 0, pata: 0, sop: 0, tubo: 0, riel: 0, piston: 0 })

/** Ancho de cada puerta de cubrir: 3 mm de luz por fuera y 10 mm entre puertas. */
export const doorWidth = (W: number, n: number) => fl((W - 6 - 10 * (Math.max(1, n) - 1)) / Math.max(1, n))

/** Bisagras por puerta según su alto. */
export const hingesFor = (alto: number) => (alto <= 900 ? 2 : alto <= 1500 ? 3 : alto <= 2000 ? 4 : 5)

/** Largos comerciales de corredera. */
export const SLIDES = [250, 300, 350, 400, 450, 500, 550, 600]

/**
 * Corredera y lateral de cajón para un hueco de fondo libre `dint`: la corredera más larga que quepa dejando `holg` mm atrás,
 * y el lateral = mín(corredera + 30, fondo libre − holgura).
 */
export function slideFor(dint: number, holg = 20): { lc: number; lateral: number } {
  const room = dint - holg
  const lc = [...SLIDES].reverse().find((s) => s <= room) ?? SLIDES[0]
  return { lc, lateral: Math.min(lc + 30, room) }
}

/** Fondo de cajón (MDF de 3 mm): 8 mm más que el interior de la caja, a lo largo y a lo ancho, para entrar 4 mm en cada ranura. */
export const drawerBottom = (lateral: number, frente: number, e: number) => ({ l: lateral - 2 * e + 8, a: frente + 8 })

/** Cajones de melamina: laterales, frente y contrafrente entre laterales, tapa con canto grueso y fondo de MDF. */
export function drawers(nc: number, o: { wh: number; dint: number; tapaW: number; tapaH: number; e: number; holg?: number; hw: Hardware; out: BPiece[] }) {
  if (nc <= 0) return
  const { lc, lateral } = slideFor(o.dint, o.holg)
  const hb = clamp(o.tapaH - 40, 80, 250)
  o.out.push(
    { n: 'Lateral de cajón', l: lateral, a: hb, q: 2 * nc, e: 'D---', ranura: true },
    { n: 'Frente y contrafrente de cajón', l: o.wh - 26 - 2 * o.e, a: hb, q: 2 * nc, e: 'D---', ranura: true },
    { n: 'Tapa de cajón', l: o.tapaW, a: o.tapaH, q: nc, e: 'GGGG' },
    { n: 'Fondo de cajón', ...drawerBottom(lateral, o.wh - 26 - 2 * o.e, o.e), q: nc, e: '----', mdf: true },
  )
  o.hw.corr[lc] = (o.hw.corr[lc] ?? 0) + nc
  o.hw.jal += nc
}

/** Hoja de MDF de 3 mm para fondos. */
export const MDF_SHEET = { l: 2440, a: 1220 }

/** Zoclo del frente y amarre de atrás, al ras de abajo. Con patas de madera el zoclo del frente se quita y solo queda el amarre. */
const zocloAmarre = (l: number, a: number, patas?: number): BPiece => (patas ? { n: 'Amarre', l, a, q: 1, e: 'D---' } : { n: 'Zoclo y amarre', l, a, q: 2, e: 'D---' })

/** Fondo de MDF: embutido en ranura `(alto − 22) × (ancho − 22)` o sobrepuesto por detrás `alto × ancho`. Si no cabe en la hoja, va en 2. */
function backPanel(out: BPiece[], alto: number, ancho: number, tipo: FondoTipo, name = 'Fondo') {
  if (tipo === 'ninguno') return
  const h = tipo === 'embutido' ? alto - 22 : alto
  const w = tipo === 'embutido' ? ancho - 22 : ancho
  const big = Math.max(h, w)
  const small = Math.min(h, w)
  if (big <= MDF_SHEET.l && small <= MDF_SHEET.a) out.push({ n: name, l: h, a: w, q: 1, e: '----', mdf: true })
  else if (h >= w) out.push({ n: `${name} (en 2 partes)`, l: rd(h / 2), a: w, q: 2, e: '----', mdf: true })
  else out.push({ n: `${name} (en 2 partes)`, l: h, a: rd(w / 2), q: 2, e: '----', mdf: true })
}

const doors = (out: BPiece[], hw: Hardware, n: number, alto: number, ancho: number, name = 'Puerta') => {
  if (n <= 0) return 0
  out.push({ n: name, l: alto, a: ancho, q: n, e: 'GGGG' })
  hw.bis += n * hingesFor(alto)
  hw.jal += n
  return n
}

/** Dos hojas corredizas (sistema de riel arriba y abajo) para un frente de ancho W y alto H. */
const slidingDoors = (out: BPiece[], hw: Hardware, W: number, H: number, nueva?: ReturnType<typeof hojaCorrediza> & { fijo?: number }) => {
  const hoja = nueva ?? { ...slidingLeaf(KITS.closet, W, H, 2), riel: W, fijo: 0 }
  out.push({ n: 'Hoja corrediza', l: hoja.h, a: hoja.w, q: 2, e: 'GGGG' })
  // Entre los costados, en el claro del riel.
  if (hoja.fijo) out.push(piezaFijo(Math.round(2 * hoja.w - 100), hoja.fijo))
  hw.riel += hoja.riel / 1000
  hw.jal += 2
  return 2
}

/** Las hojas corredizas de un hueco: si pasan de la hoja, con su fijo arriba. En lo de antes de `tv: 4`, de piso a techo. */
const corredizas = (W: number, H: number, n: number, v: Record<string, number>, tv?: number) => (conTope(tv) ? corredizaConFijo(W, H, n, reglaV(v), fijoSiempre(tv) && H > HOJA_ALTO) : { ...hojaCorrediza(W, H, n, reglaV(v)), fijo: 0 })
/** El maletero con sus propias puertas («aparte»): 50 cm por dentro. */
const APARTE = 2
/** El fijo de unas corredizas, en el dibujo del frente. */
const fFijo = (x: number, y: number, w: number, h: number): FrontPart[] => (h > 0 ? [{ x, y, w, h, kind: 'door', liso: true }] : [])
/** Alto de las puertas de abajo y de las del maletero, de un frente de `alto`: la tabla del maletero queda tapada a la mitad por cada una. */
const altosAparte = (alto: number, e: number) => { const arriba = Math.round(MALETERO_MM + 1.5 * e - 3); return { arriba, abajo: alto - arriba - 3 } }

/** La regla de las corredizas de «Mis costos» (la pasa `buildBase` con las medidas). */
const reglaV = (v: Record<string, number>): ReglaCorrediza => ({ alto: v.__corrAlto ?? RIEL_DOBLE_J.alto, ancho: v.__corrAncho ?? RIEL_DOBLE_J.ancho, riel: v.__corrRiel ?? RIEL_DOBLE_J.riel })

// ——— Muebles ———

const f = (k: string, label: string, def: number, min = 0, max?: number): Field => ({ k, label, def, min, ...(max !== undefined && { max }) })
const MALETERO_FIELD: Field = { k: 'maletero', label: 'Maletero', def: 0, choices: [[0, 'No'], [1, 'Sí, de 50 cm'], [2, 'Aparte, con sus puertas']] }
const WHD = (v: Record<string, number>): [number, number, number] => [v.ancho, v.alto, v.fondo]

/** Bajo de cocina (caja de 780 sin zoclo; el zoclo va aparte y la cubierta encima). */
function kitchenBase(v: Record<string, number>, o: BaseOpts, opt: { repisas: boolean; fondo: boolean }): Built {
  const e = o.esp
  const { ancho: W, alto: H, fondo: D } = v
  const Wi = W - 2 * e
  const out: BPiece[] = []
  const hw = noHw()
  out.push({ n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' }, { n: 'Amarre', l: Wi, a: 100, q: 2, e: 'D---' })
  const r = opt.repisas ? int(v.repisas) : 0
  if (r) out.push({ n: 'Repisa', l: Wi, a: D - 22, q: r, e: 'D---' })
  const n = int(v.puertas)
  const puertas = doors(out, hw, n, H - 4, doorWidth(W, n))
  out.push({ n: 'Zoclo', l: W, a: 100, q: 1, e: 'D---' })
  if (opt.fondo) backPanel(out, H, W, o.fondo)
  hw.pata += 4
  // El zoclo va aparte, abajo de la caja: las puertas tapan todo su alto.
  const front = n ? fDoorsOf(3, 2, W - 6, n, doorWidth(W, n), H - 4) : fOpen(e, e, Wi, H - 2 * e, r)
  return { pieces: out, hw, puertas, cajones: 0, notes: [], front }
}

/**
 * Vanity de baño: caja sin fondo (pasa la tubería), con puertas y, si se pide, una columna de cajones a un lado.
 * `zoclo` = 0 es flotado (se fija a la pared por dos traseras); con zoclo va al piso. `H` es el alto de la caja sin cubierta.
 */
/** Espejo de arriba del vanity: cuerpo aparte de 5 cm de fondo (respaldo + bastidor), colgado a la pared. */
function vanityMirror(v: Record<string, number>, o: BaseOpts, out: BPiece[], notes: string[]): Extra[] {
  const E = v.espejo || 0, W = v.ancho, e = o.esp
  if (E < 200) return []
  out.push({ n: 'Respaldo del espejo', l: W, a: E, q: 1, e: 'GGGG' }, { n: 'Bastidor del espejo (largo)', l: W, a: 50 - e, q: 2, e: 'D---' }, { n: 'Bastidor del espejo (alto)', l: E - 2 * e, a: 50 - e, q: 2, e: 'D---' })
  notes.push('El espejo es un cuerpo aparte de 5 cm de fondo: respaldo con bastidor por detrás, colgado a la pared arriba del mueble.')
  return [{ name: 'Espejo de 3 mm', qty: Math.max(0.1, Math.ceil((W * E) / 1e4) / 100), unit: 'm²', price: 'espejoM2' }]
}

function vanityBox(v: Record<string, number>, o: BaseOpts, zoclo: number): Built {
  const e = o.esp
  const { ancho: W, alto: H, fondo: D } = v
  const Wi = W - 2 * e
  const Hc = H - zoclo
  const hw = noHw()
  const out: BPiece[] = [
    { n: 'Lateral', l: H, a: D, q: 2, e: zoclo ? 'D---' : 'D-D-' },
    { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' },
    { n: 'Amarre de arriba', l: Wi, a: 100, q: 2, e: 'D---' },
    { n: 'Trasera para fijar a la pared', l: Wi, a: 120, q: zoclo ? 1 : 2, e: '----' },
  ]
  if (zoclo) out.push({ n: 'Zoclo', l: Wi, a: zoclo, q: 1, e: 'D---' })
  const nc = int(v.cajones)
  let n = int(v.puertas)
  const colW = !nc ? 0 : n ? clamp(rd(W * 0.4), 250, 450) : W
  const doorsW = W - colW
  if (doorsW < 250) n = 0
  if (nc) {
    if (colW < W) out.push({ n: 'División', l: Hc - e, a: D - 20, q: 1, e: 'D---' })
    drawers(nc, { wh: colW < W ? colW - 2 * e : Wi, dint: D, tapaW: colW < W ? colW - 5 : W - 6, tapaH: fl((Hc - 6) / nc) - 3, e, holg: v.__holg, hw, out })
  }
  const puertas = doors(out, hw, n, Hc - 6, doorWidth(doorsW, n))
  const r = doorsW >= 250 ? int(v.repisas) : 0
  if (r) out.push({ n: 'Repisa (con saque para el sifón)', l: o.tv && colW > 0 && colW < W ? doorsW - e : doorsW - 2 * e, a: D - 60, q: r, e: 'D---' })
  const front: FrontPart[] = [...(n ? fDoors(0, 0, doorsW, Hc, n) : fOpen(e, e, doorsW - 2 * e, Hc - 2 * e, r)), ...fDrawers(doorsW, 0, colW, Hc, nc)]
  const notes = ['No lleva fondo para que pase la tubería: mide la altura de las tomas y del desagüe antes de poner repisas.']
  if (nc && colW === W) notes.push('El cajón de arriba va en «U»: recorta frente, contrafrente y fondo al centro para librar el sifón.')
  if (!zoclo) notes.push('Va colgado: fíjalo por las dos traseras a muro firme con taquete expansivo; en tablaroca busca el poste o pon refuerzo.')
  const extras = vanityMirror(v, o, out, notes)
  return { pieces: out, hw, puertas, cajones: nc, notes, front, extras }
}

export const TEMPLATES: Template[] = [
  {
    key: DESIGN_KEY, name: 'Diseño libre', group: 'Personalizados', fondo: 'sobrepuesto', piso: true,
    fields: [{ k: 'ancho', label: 'Ancho (mm)', def: 1800, min: 150, max: 6000 }, { k: 'alto', label: 'Alto (mm)', def: 2400, min: 100, max: 3000 }, { k: 'fondo', label: 'Fondo (mm)', def: 600, min: 100, max: 3000 }],
    tips: ['Se arma en Más → Diseñar mueble en 3D.'],
    dims: (v) => [v.ancho, v.alto, v.fondo],
    build: (v, o) => designBuild(DEFAULT_DESIGN, v, o),
  },
  {
    key: 'cocina', name: 'Cocina completa', group: 'Cocinas', fondo: 'embutido', cubierta: true, fields: [],
    tips: ['Fregadero y estufa van completos dentro de un módulo, nunca entre dos.', 'Lo que sobra de cada pared se tapa con un panel de ajuste de 5 a 10 cm.'],
    dims: () => [0, 0, 0],
    build: () => ({ pieces: [], hw: noHw(), puertas: 0, cajones: 0, notes: [] }),
  },
  {
    key: 'coc_bajo', name: 'Cocina – bajo con puertas', group: 'Cocinas', fondo: 'embutido', cubierta: true,
    fields: [f('ancho', 'Ancho', 900, 150, 1200), f('alto', 'Alto de la caja (sin zoclo)', 780, 300, 1000), f('fondo', 'Fondo', 550, 200, 700), f('puertas', 'Puertas', 2, 0, 4), f('repisas', 'Repisas', 1, 0, 4)],
    tips: ['Terminado mide 90 cm: caja de 78, zoclo de 10 y cubierta.', 'El zoclo va metido mínimo 7.5 cm detrás de la puerta y mejor de material resistente a la humedad.'],
    presets: [{ name: 'Botellero de 15 cm (sin puerta)', v: { ancho: 150, puertas: 0, repisas: 3 } }, { name: 'Bajo de 45', v: { ancho: 450, puertas: 1 } }, { name: 'Bajo de 60', v: { ancho: 600, puertas: 2 } }, { name: 'Bajo de 90', v: { ancho: 900, puertas: 2 } }, { name: 'Bajo de 100', v: { ancho: 1000, puertas: 2 } }],
    dims: WHD,
    build: (v, o) => kitchenBase(v, o, { repisas: true, fondo: true }),
  },
  {
    key: 'coc_caj', name: 'Cocina – cajonera baja', group: 'Cocinas', fondo: 'embutido', cubierta: true,
    fields: [f('ancho', 'Ancho', 500, 150, 1000), f('alto', 'Alto de la caja (sin zoclo)', 780, 300, 1000), f('fondo', 'Fondo', 550, 300, 700), f('cajones', 'Cajones', 3, 1, 6)],
    tips: ['Deja mínimo 16 mm libres arriba de cada cajón.', 'Entre tapas van 3 mm; la corredera sale del fondo libre (holgura atrás en Mis costos).'],
    presets: [{ name: 'Cajonero de 2 cajones grandes', v: { ancho: 600, cajones: 2 } }, { name: 'Cajonero de 3 cajones', v: { ancho: 600, cajones: 3 } }, { name: 'Cajonero de 4 cajones', v: { ancho: 600, cajones: 4 } }, { name: 'Condimentero de 15 cm', v: { ancho: 150, cajones: 1 } }],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' }, { n: 'Amarre', l: Wi, a: 100, q: 2, e: 'D---' }, { n: 'Zoclo', l: W, a: 100, q: 1, e: 'D---' }]
      const hw = noHw()
      const n = Math.max(1, int(v.cajones))
      drawers(n, { wh: Wi, dint: D - (o.fondo === 'embutido' ? 22 : 0), tapaW: W - 6, tapaH: fl((H - 4 - 3 * (n - 1)) / n), e, holg: v.__holg, hw, out })
      backPanel(out, H, W, o.fondo)
      hw.pata += 4
      return { pieces: out, hw, puertas: 0, cajones: n, notes: [], front: fDrawersOf(0, 2, W, n, W - 6, fl((H - 4 - 3 * (n - 1)) / n)) }
    },
  },
  {
    key: 'coc_fregadero', name: 'Cocina – bajo fregadero', group: 'Cocinas', fondo: 'embutido', cubierta: true,
    fields: [f('ancho', 'Ancho', 900, 400, 1200), f('alto', 'Alto de la caja (sin zoclo)', 780, 300, 1000), f('fondo', 'Fondo', 550, 300, 700), f('puertas', 'Puertas', 2, 0, 3)],
    tips: ['Sin repisa ni fondo trasero para que pase la tubería.', 'La tarja va completa dentro del módulo, nunca entre dos.'],
    dims: WHD,
    build: (v, o) => kitchenBase(v, o, { repisas: false, fondo: false }),
  },
  {
    key: 'alacena', name: 'Cocina – alacena', group: 'Cocinas', fondo: 'embutido',
    fields: [f('ancho', 'Ancho', 900, 200, 1200), f('alto', 'Alto', 700, 300, 1000), f('fondo', 'Fondo', 300, 200, 400), f('puertas', 'Puertas', 2, 0, 4), f('repisas', 'Repisas', 1, 0, 4)],
    tips: ['Va a 1.40–1.50 m del piso; entre menos fondo tenga el bajo, más alta la alacena.', 'Deja mínimo 30 cm de limpieza entre la cubierta y la alacena.'],
    presets: [{ name: 'Mueble de campana 600 × 400', v: { ancho: 600, alto: 400, fondo: 300, puertas: 2, repisas: 0 } }, { name: 'Mueble de campana 900 × 400', v: { ancho: 900, alto: 400, fondo: 300, puertas: 2, repisas: 0 } }, { name: 'Alacena 600 × 800', v: { ancho: 600, alto: 800, fondo: 300, puertas: 2, repisas: 2 } }, { name: 'Alacena 900 × 900', v: { ancho: 900, alto: 900, fondo: 300, puertas: 2, repisas: 2 } }],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2, e: 'D-DD' }, { n: 'Base y techo', l: Wi, a: D, q: 2, e: 'D---' }]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - 22, q: r, e: 'D---' })
      out.push({ n: 'Amarre para colgar', l: Wi, a: 100, q: 1, e: '----' })
      const hw = noHw()
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, H - 6, doorWidth(W, n))
      backPanel(out, H, W, o.fondo)
      hw.sop += 2
      return { pieces: out, hw, puertas, cajones: 0, notes: [] }
    },
  },
  {
    key: 'sobre_refri', name: 'Cocina – mueble arriba del refri', group: 'Cocinas', fondo: 'embutido',
    fields: [f('ancho', 'Ancho (el del hueco del refri)', 900, 600, 1200), f('alto', 'Alto', 400, 250, 700), f('fondo', 'Fondo', 600, 300, 700), f('puertas', 'Puertas', 2, 0, 4), f('repisas', 'Repisas', 0, 0, 2)],
    tips: ['Del ancho del hueco del refri; rematado a la altura de las alacenas.', 'Con 60 de fondo queda al frente del refri; con 30, al ras de las alacenas.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2, e: 'D-DD' }, { n: 'Base y techo', l: Wi, a: D, q: 2, e: 'D---' }]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - 22, q: r, e: 'D---' })
      out.push({ n: 'Amarre para colgar', l: Wi, a: 100, q: 1, e: '----' })
      const hw = noHw()
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, H - 6, doorWidth(W, n))
      backPanel(out, H, W, o.fondo)
      hw.sop += 2
      return { pieces: out, hw, puertas, cajones: 0, notes: [] }
    },
  },
  {
    key: 'esquinero_L', name: 'Cocina – esquinero en L (bajo)', group: 'Cocinas', fondo: 'embutido', cubierta: true,
    fields: [f('ladoA', 'Lado A', 900, 600, 1200), f('ladoB', 'Lado B', 900, 600, 1200), f('alto', 'Alto de la caja (sin zoclo)', 780, 300, 1000), f('fondo', 'Fondo', 550, 300, 700)],
    tips: ['Deja el esquinero 20 cm separado del muro para absorber errores de obra; lo tapa la cubierta.', 'La caja ciega entra a la esquina; la de puerta da el acceso y el panel de 10 cm evita que choquen las puertas.'],
    dims: (v) => [v.ladoA, v.alto, v.fondo],
    build: (v, o) => {
      const a = kitchenBase({ ancho: v.ladoA, alto: v.alto, fondo: v.fondo, puertas: 0, repisas: 1 }, o, { repisas: true, fondo: true })
      const b = kitchenBase({ ancho: Math.max(300, v.ladoB - v.fondo - 100), alto: v.alto, fondo: v.fondo, puertas: 1, repisas: 1 }, o, { repisas: true, fondo: true })
      const pieces = [...a.pieces.map((p) => ({ ...p, n: `${p.n} (caja ciega)` })), ...b.pieces.map((p) => ({ ...p, n: `${p.n} (caja con puerta)` })), { n: 'Panel de ajuste', l: v.alto - 4, a: 100, q: 1, e: 'GG--' }]
      const hw = sumHw(a.hw, b.hw)
      // De frente se ve la caja ciega y, a un lado, la puerta que da el acceso.
      const e = o.esp, W = v.ladoA, H = v.alto
      const w = doorWidth(Math.max(300, v.ladoB - v.fondo - 100), 1)
      const front = fClip([...fOpen(e, e, W - w - 6 - 2 * e, H - 2 * e, 1), ...fDoorsOf(W - w - 3, 2, w, 1, w, H - 4)], W, H)
      return { pieces, hw, puertas: b.puertas, cajones: 0, notes: [], front }
    },
  },
  {
    key: 'closet', name: 'Clóset por torres (60 × 60)', group: 'Clósets y roperos', fondo: 'embutido',
    fields: [
      f('torres', 'Torres', 2, 1, 8), f('alto', 'Alto', 2200, 1500, 3000), f('cajones', 'Cajones por torre', 0, 0, 6), f('puertas', 'Puertas abatibles por torre (0 = sin puertas)', 2, 0, 2),
      { k: 'corrediza', label: 'Puertas corredizas para todo el frente', def: 0, choices: [[0, 'No'], [1, 'Sí']] }, { k: 'maletero', label: 'Maletero', def: 1, choices: [[1, 'Sí'], [2, 'Aparte, con sus puertas'], [0, 'No']] }, f('tubos', 'Tubos por torre', 1, 0, 2),
    ],
    tips: ['Cada torre mide 60 de ancho y 60 de fondo; el espacio que sobra al lado queda libre para colgar.', 'Con corredizas, cada hoja mide 5 cm menos que el alto del hueco y la mitad del ancho más 5 cm.'],
    dims: (v) => [int(v.torres) * TOWER, v.alto, TOWER],
    build: (v, o) => {
      const e = o.esp
      const W = TOWER
      const D = TOWER
      const H = v.alto
      const Wi = W - 2 * e
      const t = Math.max(1, int(v.torres))
      const tower: BPiece[] = [
        { n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base y techo', l: Wi, a: D, q: 2, e: 'D---' }, { n: 'Zoclo y amarres', l: Wi, a: 100, q: 3, e: 'D---' },
      ]
      const hw = noHw()
      if (v.maletero) tower.push({ n: 'Maletero', l: Wi, a: D - 22, q: 1, e: 'D---' })
      const nc = int(v.cajones)
      if (nc) {
        drawers(nc, { wh: Wi, dint: D - 22, tapaW: Wi - 4, tapaH: 200, e, holg: v.__holg, hw, out: tower })
        tower.push({ n: 'Repisa sobre cajones', l: Wi, a: D - 22, q: 1, e: 'D---' })
      }
      backPanel(tower, H - 100, W, o.fondo)
      const tubos = int(v.tubos)
      hw.tubo += Math.max(0, tubos * Wi) / 1000
      hw.sop += tubos * 2
      let puertas = 0
      const aparte = v.maletero === APARTE && conTope(o.tv), dos = altosAparte(H - 106, e)
      if (!v.corrediza) {
        const np = int(v.puertas)
        puertas = doors(tower, hw, np, aparte ? dos.abajo : H - 106, doorWidth(W, np))
        if (aparte) puertas += doors(tower, hw, np, dos.arriba, doorWidth(W, np), 'Puerta de maletero')
      }
      // Una torre por pieza: todo se multiplica por el número de torres.
      const pieces = tower.map((p) => ({ ...p, q: p.q * t }))
      const all = scaleHw(hw, t)
      puertas *= t
      // Las hojas van por delante de las torres, de muro a muro y de piso a techo.
      const hoja = v.corrediza && o.tv ? corredizas(t * W, aparte ? dos.abajo : H, 2, v, o.tv) : undefined
      if (v.corrediza) puertas += slidingDoors(pieces, all, t * W, H, hoja)
      if (v.corrediza && aparte) puertas += doors(pieces, all, t, dos.arriba, doorWidth(t * W, t), 'Puerta de maletero')
      all.pata += 4 * t
      const ancha = hoja && avisoHojaAncha(hoja.w)
      return { pieces, hw: all, puertas, cajones: nc * t, notes: [...(ancha ? [ancha] : []), ...(hoja?.fijo ? [notaFijo(hoja.fijo)] : [])],
        ...((aparte || hoja?.fijo) && puertas > 0 && { front: [...(aparte ? fDoors(0, 0, t * W, dos.arriba, hoja ? t : t * int(v.puertas)) : fFijo(0, 0, t * W, hoja!.fijo)), ...(hoja ? fDoorsOf(0, H - hoja.h - 25, t * W, 2, hoja.w, hoja.h, true) : fDoors(0, dos.arriba + 3, t * W, dos.abajo, t * int(v.puertas)))] }) }
    },
  },
  {
    key: 'closet_sencillo', name: 'Clóset sencillo abierto (con tubos)', group: 'Clósets y roperos', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 900, 500, 1500), f('alto', 'Alto', 2100, 1500, 3000), f('fondo', 'Fondo', 500, 350, 650), f('tubos', 'Tubos para colgar', 2, 0, 3), f('repisas', 'Repisas', 0, 0, 6), f('puertas', 'Puertas (0 = abierto)', 0, 0, 2), f('zoclo', 'Zoclo', 50, 0, 120)],
    tips: ['Con 2 tubos: el de arriba a unos 1.95 m para blusas y camisas y el de abajo a 1 m para pantalones; abajo cabe el calzado.', 'Arriba del techo queda espacio para canastas.'],
    presets: [{ name: '2100 × 900 × 500 · 2 tubos', v: { alto: 2100, ancho: 900, fondo: 500, tubos: 2, repisas: 0 } }, { name: '2100 × 1200 × 500 · 2 tubos', v: { alto: 2100, ancho: 1200, fondo: 500, tubos: 2, repisas: 0 } }, { name: '1800 × 800 × 450 · 1 tubo y repisa', v: { alto: 1800, ancho: 800, fondo: 450, tubos: 1, repisas: 1 } }],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const z = int(v.zoclo)
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Techo y base', l: Wi, a: D, q: 2, e: 'D---' }]
      if (z) out.push({ n: 'Zoclo', l: Wi, a: z, q: 1, e: 'D---' })
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - 20, q: r, e: 'D---' })
      const hw = noHw()
      const t = int(v.tubos)
      hw.tubo += Math.max(0, t * Wi) / 1000
      hw.sop += 2 * t
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, H - z - 3, doorWidth(W, n))
      backPanel(out, H - z, W, o.fondo)
      return { pieces: out, hw, puertas, cajones: 0, notes: [] }
    },
  },
  {
    key: 'ropero', name: 'Ropero', group: 'Clósets y roperos', fondo: 'sobrepuesto', estilo: true, piso: true,
    fields: [
      f('ancho', 'Ancho', 1200, 500, 2400), f('alto', 'Alto', 1800, 1200, 3000), f('fondo', 'Fondo', 500, 350, 650), f('secciones', 'Secciones', 2, 1, 4), f('puertas', 'Puertas abatibles', 2, 0, 8),
      { k: 'corrediza', label: 'Puertas corredizas', def: 0, choices: [[0, 'No'], [1, 'Sí']] }, f('cajones', 'Cajones (en la sección 1)', 2, 0, 8), f('zoclo', 'Zoclo', 80, 0, 150), f('tapeta', 'Tapeta arriba (0 = sin)', 0, 0, 100), f('tubos', 'Secciones con tubo', 1, 0, 4), MALETERO_FIELD,
    ],
    tips: ['Estilo A: laterales completos y techo entre laterales. Estilo B: techo encima con canto al frente y costados.', 'Las puertas de cubrir dobles son aproximadas: verifica en obra antes de cortar.'],
    presets: [
      ['R1', 1800, 1080, 450, 2, 0, 0], ['R2', 1800, 1200, 500, 4, 2, 0], ['R3', 1900, 1500, 500, 3, 2, 0], ['R4', 1900, 2200, 500, 6, 6, 0], ['R5', 2100, 1900, 500, 7, 3, 0],
      ['R6', 1800, 1800, 500, 6, 4, 0], ['R7', 1750, 1400, 500, 6, 2, 0], ['R8', 1850, 1400, 500, 4, 2, 0], ['R9', 2300, 1700, 600, 0, 8, 1], ['R10', 2100, 2100, 600, 0, 6, 1],
      ['R11', 1800, 1300, 500, 3, 6, 0], ['R12', 2300, 2000, 550, 4, 8, 0], ['R13', 1900, 2000, 500, 4, 6, 0], ['R14', 2200, 2300, 500, 5, 2, 0], ['R15', 2200, 700, 450, 3, 3, 0], ['R16', 1800, 700, 450, 2, 2, 0], ['Armario placard', 2100, 1200, 550, 2, 0, 0],
    ].map(([name, alto, ancho, fondo, puertas, cajones, corrediza]) => ({
      name: `${name} · ${alto}×${ancho}×${fondo}`,
      v: { alto: +alto, ancho: +ancho, fondo: +fondo, puertas: +puertas, cajones: +cajones, corrediza: +corrediza, secciones: +ancho >= 1500 ? 3 : +ancho >= 900 ? 2 : 1 },
    })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const z = int(v.zoclo)
      const tp = int(v.tapeta)
      const Wi = W - 2 * e
      const out: BPiece[] = []
      const hw = noHw()
      if (o.estilo === 'A') out.push({ n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Techo y base', l: Wi, a: D, q: 2, e: 'D---' })
      else out.push({ n: 'Techo', l: W, a: D, q: 1, e: 'D-DD' }, { n: 'Lateral', l: H - e, a: D, q: 2, e: 'D---' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' })
      if (z) out.push({ n: 'Zoclo (frente y atrás)', l: Wi, a: z, q: 2, e: 'D---' })
      if (tp) out.push({ n: 'Tapeta', l: Wi, a: tp, q: 1, e: 'D---' })
      const s = Math.max(1, int(v.secciones))
      const corr = v.corrediza && o.tv ? RIEL_FONDO : 0
      if (s > 1) out.push({ n: 'División vertical', l: H - 2 * e - z, a: D - corr, q: s - 1, e: 'D---' })
      const Ws = rd((Wi - (s - 1) * e) / s)
      const nc = int(v.cajones)
      const dint = D - (o.fondo === 'embutido' ? 22 : 0) - corr
      if (nc) {
        drawers(nc, { wh: Ws, dint, tapaW: Ws - 4, tapaH: 200, e, holg: v.__holg, hw, out })
        out.push({ n: 'Repisa sobre cajones', l: Ws, a: dint, q: 1, e: 'D---' })
      }
      const tubos = Math.min(s, int(v.tubos))
      hw.tubo += Math.max(0, tubos * Ws) / 1000
      hw.sop += tubos * 2
      let puertas = 0
      // Las corregidas corren en el claro: entre los laterales y de la base al techo (o a la tapeta).
      const n = int(v.puertas), aparte = v.maletero === APARTE && conTope(o.tv), claro = H - 2 * e - z - tp, dos = altosAparte(H - z - 3 - tp, e), baja = aparte ? MALETERO_MM + e : 0, k2 = v.corrediza ? Math.max(1, Math.round(W / 600)) : n
      const nueva = corr ? corredizas(Wi, claro - baja, 2, v, o.tv) : undefined
      if (v.corrediza) puertas = slidingDoors(out, hw, W, H, nueva)
      else puertas = doors(out, hw, n, aparte ? dos.abajo : H - z - 3, doorWidth(W, n))
      if (aparte) puertas += doors(out, hw, k2, dos.arriba, doorWidth(W, k2), 'Puerta de maletero')
      if (v.maletero && conTope(o.tv)) out.push({ n: 'Maletero', l: Wi, a: D, q: 1, e: 'D---' })
      backPanel(out, H - z - tp, W, o.fondo)
      hw.pata += 4
      // Los cajones van adentro, en la sección 1: con puertas quedan tapados.
      const hoja = slidingLeaf(KITS.closet, W, H, 2)
      const adentro = [...fOpenCols(e, e + tp, Wi, H - 2 * e - z - tp, s, 0, e), ...fDrawersOf(e, H - z - e - nc * 203, Ws, nc, Ws - 4, 200)]
      const front = fClip([...adentro, ...(v.corrediza ? nueva ? [...fFijo(e, e + tp + baja, Wi, nueva.fijo), ...fDoorsOf(e, e + tp + baja + nueva.fijo + (claro - baja - nueva.fijo - nueva.h) / 2, Wi, 2, nueva.w, nueva.h, true)] : fDoorsOf(0, Math.max(0, (178 - z) / 2), W, 2, hoja.w, hoja.h, true) : fDoorsOf(3, 1 + (aparte ? tp + dos.arriba + 3 : 0), W - 6, n, doorWidth(W, n), aparte ? dos.abajo : H - z - 3)), ...(aparte ? fDoorsOf(3, 1 + tp, W - 6, k2, doorWidth(W, k2), dos.arriba) : [])], W, H)
      return { pieces: out, hw, puertas, cajones: nc, notes: [...(nueva?.fijo ? [notaFijo(nueva.fijo)] : []), ...(nueva ? [] : ['Puertas de cubrir: verifica en obra.']), ...(nueva && avisoHojaAncha(nueva.w) ? [avisoHojaAncha(nueva.w)!] : [])], front }
    },
  },
  {
    key: 'buro', name: 'Buró / mesa de noche', group: 'Recámaras y burós', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 450, 300, 800), f('alto', 'Alto', 500, 300, 900), f('fondo', 'Fondo', 400, 250, 600), f('cajones', 'Cajones', 2, 1, 4)],
    tips: ['El techo vuela 20 mm al frente y lleva canto grueso en los 4 lados.', 'Altura cómoda: a ras del colchón o 5 cm arriba.'],
    presets: [[585, 400, 420, 1], [600, 400, 400, 2], [600, 400, 350, 2], [500, 500, 380, 2], [600, 500, 380, 2]].map(([alto, ancho, fondo, cajones]) => ({ name: `${alto}×${ancho}×${fondo} · ${cajones} ${cajones === 1 ? 'cajón' : 'cajones'}`, v: { alto, ancho, fondo, cajones } })),
    dims: WHD,
    build: (v, o) => dresser({ ...v, columnas: 1, porColumna: v.cajones }, o, 50),
  },
  {
    key: 'comoda', name: 'Cómoda', group: 'Recámaras y burós', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 1200, 500, 2000), f('alto', 'Alto', 800, 500, 1300), f('fondo', 'Fondo', 500, 350, 600), f('porColumna', 'Cajones por columna', 4, 1, 8), f('columnas', 'Columnas de cajones', 2, 1, 3), f('puertas', 'Puertas (en una sección aparte)', 0, 0, 2)],
    tips: ['Techo con 20 mm de vuelo al frente y canto grueso en los 4 lados; zoclo de 80.', 'Con fondo de 450 la corredera es de 40 y el lateral de 430.'],
    presets: [[800, 1200, 450, 4, 2, 0], [918, 600, 450, 4, 1, 0], [900, 900, 450, 4, 1, 0], [900, 1000, 500, 3, 2, 0], [818, 1100, 450, 3, 1, 2], [1018, 1200, 450, 4, 1, 2], [1100, 1100, 450, 3, 2, 2], [1050, 1300, 500, 3, 1, 0]].map(([alto, ancho, fondo, porColumna, columnas, puertas]) => ({ name: `${alto}×${ancho}×${fondo} · ${porColumna * columnas} cajones${puertas ? ` + ${puertas} puertas` : ''}`, v: { alto, ancho, fondo, porColumna, columnas, puertas } })),
    dims: WHD,
    build: (v, o) => dresser(v, o, 80),
  },
  {
    key: 'cama', name: 'Base de cama', group: 'Recámaras y burós', fondo: 'sobrepuesto', piso: true,
    fields: [{ k: 'colchon', label: 'Colchón', def: 3, choices: [[1, 'Individual 90 × 190'], [2, 'Matrimonial 135 × 190'], [3, 'Queen 150 × 200'], [4, 'King 190 × 200']] }],
    tips: ['El interior mide lo del colchón más 20 mm para que entre sin forzar.', 'La placa de apoyo va en 2 piezas porque no cabe en una hoja.'],
    dims: (v) => { const m = MATTRESS[int(v.colchon)] ?? MATTRESS[3]; return [m.a + 172, 900, m.l + 118] },
    build: (v) => {
      const m = MATTRESS[int(v.colchon)] ?? MATTRESS[3]
      const L = m.l
      const A = m.a
      const div = Math.max(2, Math.ceil(L / 400))
      const out: BPiece[] = [
        { n: 'Lateral', l: L, a: 300, q: 2, e: 'D---' }, { n: 'División central', l: A - 100, a: 300, q: div, e: 'D---' },
        { n: 'Placa de cama (en 2 partes)', l: L + 100, a: rd((A + 136) / 2), q: 2, e: '----' }, { n: 'Lateral flotante', l: L + 118, a: 300, q: 2, e: 'D-DD' },
        { n: 'Frente', l: A + 136, a: 300, q: 1, e: 'D-DD' }, { n: 'Cabecera', l: A + 172, a: 900, q: 1, e: 'GGGG' }, { n: 'Parante de cabecera', l: 900, a: 300, q: 2, e: 'D---' },
      ]
      return { pieces: out, hw: { ...noHw(), sop: 20 }, puertas: 0, cajones: 0, notes: [] }
    },
  },
  {
    key: 'librero', name: 'Librero / estante', group: 'Repisas y libreros', fondo: 'embutido', piso: true,
    fields: [f('ancho', 'Ancho', 800, 300, 1500), f('alto', 'Alto', 1800, 500, 2400), f('fondo', 'Fondo', 300, 200, 450), f('repisas', 'Repisas', 4, 0, 10), f('puertas', 'Puertas abajo (0 = sin)', 0, 0, 4), f('cajones', 'Cajones abajo', 0, 0, 4)],
    tips: ['Repisas de más de 80 cm se pandean con libros: pon una división o usa tablero de 18.', 'Las repisas van 22 mm menos de fondo para librar el fondo.'],
    presets: [[1708, 750, 300, 4, 0, 0], [1800, 1450, 300, 4, 0, 0], [1840, 800, 300, 4, 0, 2], [1800, 750, 300, 3, 2, 0], [1370, 970, 300, 2, 0, 2], [1780, 1500, 282, 4, 0, 0], [1690, 400, 200, 4, 0, 0], [2260, 800, 300, 4, 2, 2], [2400, 600, 350, 6, 0, 0]].map(([alto, ancho, fondo, repisas, puertas, cajones]) => ({ name: `${alto}×${ancho}×${fondo}${puertas ? ` · ${puertas} puertas` : ''}${cajones ? ` · ${cajones} cajones` : ''}`, v: { alto, ancho, fondo, repisas, puertas, cajones } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base y techo', l: Wi, a: D, q: 2, e: 'D---' }]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - 22, q: r, e: 'D---' })
      if (!o.patas) out.push({ n: 'Zoclo', l: Wi, a: 100, q: 1, e: 'D---' })
      const hw = noHw()
      const nc = int(v.cajones)
      if (nc) drawers(nc, { wh: Wi, dint: D - (o.fondo === 'embutido' ? 22 : 0), tapaW: W - 6, tapaH: 180, e, holg: v.__holg, hw, out })
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, o.tv || o.patas ? clamp(H - (o.patas ? 6 : 106) - nc * 183, 150, 700) : 700, doorWidth(W, n))
      backPanel(out, H, W, o.fondo)
      return { pieces: out, hw, puertas, cajones: nc, notes: [] }
    },
  },
  {
    key: 'multiusos8', name: 'Multiusos 8 espacios', group: 'Repisas y libreros', fondo: 'embutido', lista: 1499, piso: true,
    fields: [f('ancho', 'Ancho', 600, 400, 1000), f('alto', 'Alto', 1800, 800, 2200), f('fondo', 'Fondo', 250, 200, 400), f('niveles', 'Niveles (2 columnas)', 4, 2, 8)],
    tips: ['Es tu producto gancho: revisa abajo si a ese precio te deja ganancia.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const niv = Math.max(2, int(v.niveles))
      const out: BPiece[] = [
        { n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base y techo', l: Wi, a: D, q: 2, e: 'D---' }, { n: 'Vertical central', l: H - 2 * e, a: D, q: 1, e: 'D---' },
        { n: 'Repisa', l: rd((Wi - e) / 2), a: D, q: (niv - 1) * 2, e: 'D---' },
      ]
      backPanel(out, H, W, o.fondo)
      return { pieces: out, hw: noHw(), puertas: 0, cajones: 0, notes: [] }
    },
  },
  {
    key: 'repisa', name: 'Repisa flotante', group: 'Repisas y libreros', fondo: 'sobrepuesto',
    fields: [f('ancho', 'Largo', 800, 200, 2400), f('fondo', 'Fondo', 250, 100, 400), f('cantidad', 'Cantidad', 1, 1, 20)],
    tips: ['Cada repisa lleva 2 soportes ocultos (o 2 tornillos 6×70 con taquete de 10).'],
    dims: (v) => [v.ancho, 0, v.fondo],
    build: (v, o) => {
      const c = Math.max(1, int(v.cantidad))
      return { pieces: [{ n: 'Repisa', l: v.ancho, a: v.fondo, q: c, e: 'DDDD' }], hw: { ...noHw(), sop: 2 * c }, puertas: 0, cajones: 0, notes: [`Tablero de ${o.esp} mm.`] }
    },
  },
  {
    key: 'escritorio', name: 'Escritorio', group: 'Escritorios', fondo: 'sobrepuesto',
    fields: [f('ancho', 'Ancho', 1200, 600, 2400), f('alto', 'Alto total', 780, 600, 900), f('fondo', 'Fondo', 450, 350, 800), f('cajones', 'Cajones (cajonera de 40 cm)', 0, 0, 4), { k: 'doble', label: 'Tablero doble (2 tableros pegados)', def: 0, choices: [[0, 'No'], [1, 'Sí']] }],
    tips: ['Altura total de 780: laterales de alto − espesor y tablero encima con canto grueso.', 'El faldón de 15 cm atrás le quita el bamboleo.'],
    presets: [[1250, 450], [1350, 400], [1200, 450], [1000, 450], [1500, 600], [2004, 420]].map(([ancho, fondo]) => ({ name: `Tablero ${ancho}×${fondo}`, v: { ancho, fondo } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const top = v.doble ? 2 : 1
      const out: BPiece[] = [
        { n: top === 2 ? 'Tablero (2 pegados)' : 'Tablero', l: W, a: D, q: top, e: 'GGGG' }, { n: 'Pata lateral', l: H - e * top, a: D - 20, q: 2, e: 'D-D-' },
        { n: 'Faldón', l: Wi, a: 150, q: 1, e: 'D---' }, { n: 'Amarre', l: Wi, a: 100, q: 1, e: '----' },
      ]
      const hw = noHw()
      const nc = int(v.cajones)
      if (nc) {
        out.push({ n: 'División de cajonera', l: H - e * top, a: D - 20, q: 1, e: 'D---' })
        drawers(nc, { wh: 400, dint: D - 20, tapaW: 396, tapaH: clamp(fl((H - e * top - 150 - 3 * (nc - 1)) / nc), 100, 250), e, holg: v.__holg, hw, out })
      }
      hw.pata += 4
      return { pieces: out, hw, puertas: 0, cajones: nc, notes: [] }
    },
  },
  {
    key: 'tv', name: 'Mueble de TV flotante', group: 'Muebles de TV', fondo: 'embutido', lista: 1999,
    fields: [f('ancho', 'Ancho', 1500, 600, 2400), f('alto', 'Alto', 350, 200, 600), f('fondo', 'Fondo', 400, 250, 500), f('puertas', 'Puertas', 2, 0, 4), f('divisiones', 'Divisiones', 1, 0, 4)],
    tips: ['Va atornillado al muro con 3 soportes ocultos y taquetes.', 'Compara con tu modelo más vendido (~$1,999) y el básico ($999).'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Base y techo', l: W, a: D, q: 2, e: 'D-DD' }, { n: 'Lateral', l: H - 2 * e, a: D, q: 2, e: 'D---' }]
      const d = int(v.divisiones)
      if (d) out.push({ n: 'División', l: H - 2 * e, a: D - 22, q: d, e: 'D---' })
      const hw = noHw()
      const n = int(v.puertas)
      const puertas = n ? doors(out, hw, n, H - 2 * e - 4, fl((Wi - 4 - 3 * (n - 1)) / n)) : 0
      backPanel(out, H, W, o.fondo)
      hw.sop += 3
      return { pieces: out, hw, puertas, cajones: 0, notes: [] }
    },
  },
  {
    key: 'barra', name: 'Barra / desayunador (cubierta, base y repisero)', group: 'Barras e islas', fondo: 'sobrepuesto', cubierta: true,
    fields: [
      f('ancho', 'Largo de la cubierta', 1500, 600, 3600), f('alto', 'Alto total', 1050, 750, 1200),
      { k: 'base', label: 'Base que la sostiene', def: 1, choices: [[1, 'Mueble cerrado (repisas, puertas o cajones)'], [2, 'Marco hueco (solo para sostener)'], [0, 'Sin base (va al muro con ménsulas)']] },
      { ...f('baseLargo', 'Largo de la base', 1300, 300, 3600), when: 'base', any: true }, { ...f('fondo', 'Fondo de la base', 400, 250, 600), when: 'base', any: true },
      { ...f('repisas', 'Repisas de la base', 1, 0, 4), when: 'base', is: 1, count: true }, { ...f('puertas', 'Puertas de la base', 0, 0, 4), when: 'base', is: 1, count: true }, { ...f('cajones', 'Cajones (columna a un lado)', 0, 0, 5), when: 'base', is: 1, count: true },
      { k: 'repisero', label: 'Repisero arriba del desayunador', def: 0, choices: [[0, 'No'], [1, 'Colgado del techo (con tubos)'], [2, 'Sobre la cubierta (con costados)']] },
      { ...f('repLargo', 'Repisero: largo', 1200, 400, 3600), when: 'repisero', any: true }, { ...f('repFondo', 'Repisero: fondo', 250, 150, 400), when: 'repisero', any: true }, { ...f('repNiveles', 'Repisero: niveles', 2, 1, 5), when: 'repisero', any: true, count: true }, { ...f('repSep', 'Repisero: separación entre niveles', 300, 200, 500), when: 'repisero', any: true },
    ],
    tips: ['La cubierta siempre es de 60 cm de ancho; con «Incluir cubierta» se cobra la cubierta comprada en lugar de la de melamina.', 'La base va más angosta que la cubierta para que entren las piernas de un lado.', 'El repisero colgado lleva tubo con bridas al techo; el de cubierta va atornillado por debajo.', 'Tus barras arrancan en $1,800: compáralo con el precio sugerido.'],
    lista: 1800,
    presets: [
      { name: 'Con marco hueco, sin repisero', v: { base: 2, repisero: 0 } },
      { name: 'Mueble con 3 puertas y repisero colgado', v: { base: 1, puertas: 3, repisas: 1, cajones: 0, repisero: 1 } },
      { name: 'Mueble con cajones y puertas', v: { base: 1, puertas: 2, cajones: 3, repisas: 1 } },
      { name: 'Volada al muro con repisero sobre la cubierta', v: { base: 0, repisero: 2 } },
    ],
    dims: (v) => [v.ancho, v.alto + (v.repisero === 2 ? v.repNiveles * v.repSep : 0), 600],
    build: (v, o) => {
      const e = o.esp
      const W = v.ancho, H = v.alto, CD = 600
      const out: BPiece[] = []
      const hw = noHw()
      const notes: string[] = []
      if (!o.cubierta) out.push({ n: 'Cubierta', l: W, a: CD, q: 1, e: 'GGGG' })
      const cubE = o.cubierta ? 30 : e
      const Hb = H - cubE
      const BL = Math.min(v.baseLargo, W), BD = Math.min(v.fondo, CD)
      let puertas = 0, cajones = 0
      if (v.base === 2) {
        // Marco hueco: dos costados, piso y un travesaño atrás para que no se mueva.
        out.push({ n: 'Costado de la base', l: Hb, a: BD, q: 2, e: 'D-DD' }, { n: 'Piso de la base', l: BL - 2 * e, a: BD, q: 1, e: 'D---' }, { n: 'Travesaño trasero', l: BL - 2 * e, a: 100, q: 1, e: '----' })
        hw.pata += 4
      } else if (v.base === 1) {
        const Wi = BL - 2 * e
        out.push({ n: 'Lateral de la base', l: Hb, a: BD, q: 2, e: 'D---' }, { n: 'Piso de la base', l: Wi, a: BD, q: 1, e: 'D---' }, { n: 'Amarre de arriba', l: Wi, a: 100, q: 2, e: '----' })
        const nc = int(v.cajones), np = int(v.puertas)
        // Puertas y tapas van metidas entre los costados: su alto es el claro entre el piso y el amarre de arriba.
        const claro = o.tv ? Hb - 2 * e : undefined
        // Los cajones van en una columna a un lado (45 cm) y las puertas cubren lo demás.
        const colW = nc && np ? Math.min(450, fl(Wi / 2)) : Wi
        if (nc && np) out.push({ n: 'División de la base', l: claro ?? Hb - e, a: BD - 22, q: 1, e: 'D---' })
        const doorsW = nc && np ? Wi - colW - e : Wi
        const r = int(v.repisas)
        if (r && (np || !nc)) out.push({ n: 'Repisa de la base', l: doorsW, a: BD - 22, q: r, e: 'D---' })
        if (nc) drawers(nc, { wh: colW, dint: BD - (o.fondo === 'ninguno' ? 0 : 22), tapaW: (np ? colW : Wi) - 4, tapaH: fl(((claro ?? Hb) - 4 * (nc + 1)) / nc), e, holg: v.__holg, hw, out })
        cajones = nc
        puertas = np ? doors(out, hw, np, claro != null ? claro - 4 : Hb - 6, fl((doorsW - 4 - 3 * (np - 1)) / np)) : 0
        backPanel(out, Hb, BL, o.fondo)
        hw.pata += 4
      } else {
        hw.sop += Math.max(2, Math.ceil(W / 600))
        notes.push(`Sin base: la cubierta va al muro con ${Math.max(2, Math.ceil(W / 600))} ménsulas o soportes ocultos.`)
      }
      if (v.repisero) {
        const n = int(v.repNiveles), RL = v.repLargo, RD = v.repFondo
        if (v.repisero === 2) {
          out.push({ n: 'Costado del repisero', l: n * v.repSep, a: RD, q: 2, e: 'D-DD' }, { n: 'Repisa del repisero', l: RL - 2 * e, a: RD, q: n, e: 'D---' })
          hw.sop += 2
        } else {
          out.push({ n: 'Repisa del repisero', l: RL, a: RD, q: n, e: 'DDDD' })
          hw.tubo += Math.ceil(4 * (n * v.repSep + 300) / 100) / 10
          hw.sop += 8
          notes.push(`Repisero colgado: 4 tubos de ${n * v.repSep + 300} mm aprox. con bridas al techo (mide el alto real en obra).`)
        }
      }
      return { pieces: out, hw, puertas, cajones, notes }
    },
  },
  {
    key: 'torre', name: 'Cocina – torre / despensa', group: 'Cocinas', fondo: 'embutido',
    fields: [f('ancho', 'Ancho', 600, 300, 900), f('alto', 'Alto', 2100, 1500, 2500), f('fondo', 'Fondo', 600, 300, 650), f('repisas', 'Repisas', 4, 0, 8), f('puertas', 'Puertas (arriba y abajo)', 2, 0, 4)],
    tips: ['Con horno empotrado el fondo es de 60 exacto y deja 10 cm abiertos atrás hasta el techo para el calor.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base y techo', l: Wi, a: D, q: 2, e: 'D---' }, { n: 'Zoclo', l: W, a: 100, q: 1, e: 'D---' }]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - 22, q: r, e: 'D---' })
      const hw = noHw()
      const n = int(v.puertas)
      // Las puertas se reparten en dos alturas: abajo hasta 900 y arriba el resto.
      const filas = n >= 2 ? 2 : 1
      const porFila = Math.max(1, Math.round(n / filas))
      let puertas = 0
      if (n) {
        const abajo = filas === 2 ? 900 : H - 106
        puertas += doors(out, hw, porFila, abajo, doorWidth(W, porFila), filas === 2 ? 'Puerta de abajo' : 'Puerta')
        if (filas === 2) puertas += doors(out, hw, porFila, H - 100 - 900 - 9, doorWidth(W, porFila), 'Puerta de arriba')
      }
      backPanel(out, H - 100, W, o.fondo)
      hw.pata += 4
      const pw = doorWidth(W, porFila)
      const front = !n ? fOpen(e, e, Wi, H - 100 - 2 * e, r) : filas === 1 ? fDoorsOf(3, 3, W - 6, porFila, pw, H - 106) : [...fDoorsOf(3, 3, W - 6, porFila, pw, H - 1009), ...fDoorsOf(3, H - 1003, W - 6, porFila, pw, 900)]
      return { pieces: out, hw, puertas, cajones: 0, notes: [], front }
    },
  },
  {
    key: 'zapatera', name: 'Zapatera', group: 'Clósets y roperos', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 900, 400, 1600), f('alto', 'Alto', 1100, 600, 1800), f('fondo', 'Fondo', 300, 250, 400), f('repisas', 'Repisas', 4, 0, 10), f('puertas', 'Puertas abatibles al frente', 2, 0, 4), { ...f('arriba', 'Puertas que abren hacia arriba (con pistón)', 0, 0, 4), count: true }, f('cajones', 'Cajones', 1, 0, 3)],
    tips: ['Con 30 de fondo la corredera es de 25.', 'Las puertas que abren hacia arriba llevan pistón de 60 N.'],
    presets: [[1250, 900, 300, 4, 0, 0, 1], [1036, 1000, 300, 4, 2, 0, 0], [1100, 900, 300, 4, 2, 0, 0], [1550, 850, 330, 3, 0, 3, 0], [1660, 850, 312, 5, 2, 0, 0]].map(([alto, ancho, fondo, repisas, puertas, arriba, cajones]) => ({ name: `${alto}×${ancho}×${fondo}`, v: { alto, ancho, fondo, repisas, puertas, arriba, cajones } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Lateral', l: H - e, a: D, q: 2, e: 'D---' }, { n: 'Techo', l: W, a: D, q: 1, e: 'D-DD' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' }, { n: 'Zoclo', l: Wi, a: 80, q: 1, e: 'D---' }]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - 20, q: r, e: 'D---' })
      const hw = noHw()
      const nc = int(v.cajones)
      drawers(nc, { wh: Wi, dint: D, tapaW: W - 6, tapaH: 180, e, holg: v.__holg, hw, out })
      let puertas = doors(out, hw, int(v.puertas), Math.max(200, H - 80 - e - 4 - (nc ? 180 * nc : 0)), doorWidth(W, int(v.puertas)))
      const up = int(v.arriba)
      if (up) {
        const alto = fl((H - 80 - e - 4 - (nc ? 180 * nc : 0)) / up)
        out.push({ n: 'Puerta abatible hacia arriba', l: W - 6, a: alto - 3, q: up, e: 'GGGG' })
        hw.bis += up * 2
        hw.piston += up * 2
        hw.jal += up
        puertas += up
      }
      backPanel(out, H - 80, W, o.fondo)
      // Bajo el techo van los cajones y abajo de ellos las puertas.
      const y = e + 2 + 180 * nc, n = int(v.puertas)
      const libre = H - 80 - 2 - y
      const front = fClip([
        ...(n || up ? [] : fOpen(e, y, Wi, libre - e, r)), ...fDrawersOf(0, e + 2, W, nc, W - 6, 180, 0),
        ...fDoorsOf(3, Math.min(y, H - 200), W - 6, n, doorWidth(W, n), Math.max(200, libre)),
        ...(up ? fDrawersOf(0, y, W, up, W - 6, fl(libre / up) - 3).map((p): FrontPart => ({ ...p, kind: 'door' })) : []),
      ], W, H)
      return { pieces: out, hw, puertas, cajones: nc, notes: [], front }
    },
  },
  {
    key: 'cocinero', name: 'Cocinero compacto (bajo + alacena)', group: 'Cocinas', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 1600, 800, 2200), f('alto', 'Alto total', 1900, 1100, 2200), f('fondo', 'Fondo', 468, 300, 600), f('hueco', 'Hueco de microondas (alto)', 450, 0, 600), f('puertasBajo', 'Puertas del bajo', 4, 0, 4), f('puertasArriba', 'Puertas de arriba', 4, 0, 4), f('cajones', 'Cajones del bajo', 0, 0, 4)],
    tips: ['El bajo mide 750 (lateral de 732 más la cubierta); patas niveladoras.', 'Deja el hueco del microondas con ventilación atrás.'],
    presets: [[1770, 915, 418], [1928, 1300, 418], [1850, 1600, 318], [1900, 1600, 468], [2100, 1800, 500], [1820, 1200, 518], [2000, 1600, 568], [1950, 1500, 518], [1950, 1900, 418], [1950, 1300, 368], [1900, 1200, 418], [1800, 1000, 418], [1100, 1200, 418]].map(([alto, ancho, fondo]) => ({ name: `${alto}×${ancho}×${fondo}${alto === 1100 ? ' (infantil)' : ''}`, v: { alto, ancho, fondo, puertasBajo: ancho > 1206 ? 4 : 2, puertasArriba: ancho > 1206 ? 4 : 2 } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const bajo = 750
      const arriba = Math.max(0, H - bajo - int(v.hueco))
      const out: BPiece[] = [
        { n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base y techo', l: Wi, a: D, q: 2, e: 'D---' }, { n: 'Cubierta del bajo', l: Wi, a: D, q: 1, e: 'G---' },
        { n: 'Repisa del bajo', l: Wi, a: D - 20, q: 1, e: 'D---' }, { n: 'Repisa de arriba', l: Wi, a: D - 20, q: arriba > 500 ? 2 : 1, e: 'D---' }, { n: 'Base del hueco', l: Wi, a: D, q: int(v.hueco) ? 1 : 0, e: 'D---' },
      ]
      const hw = noHw()
      const nc = int(v.cajones)
      if (nc) drawers(nc, { wh: Wi, dint: D, tapaW: W - 6, tapaH: 150, e, holg: v.__holg, hw, out })
      const pb = int(v.puertasBajo)
      let puertas = doors(out, hw, pb, bajo - e - 4 - (nc ? 153 * nc : 0), doorWidth(W, pb), 'Puerta del bajo')
      const pa = int(v.puertasArriba)
      if (arriba > 0) puertas += doors(out, hw, pa, arriba - e - 4, doorWidth(W, pa), 'Puerta de arriba')
      backPanel(out, H, W, o.fondo)
      hw.pata += 4
      const y = H - bajo
      const front = fClip([
        ...(arriba > 0 ? (pa ? fDoorsOf(3, 2, W - 6, pa, doorWidth(W, pa), arriba - e - 4) : fOpen(e, e, Wi, arriba - 2 * e, arriba > 500 ? 2 : 1)) : []),
        ...fOpen(e, Math.max(e, arriba), Wi, y - Math.max(e, arriba)),
        ...fDrawersOf(0, y + e + 2, W, nc, W - 6, 150), ...(pb ? fDoorsOf(3, y + e + 2 + 153 * nc, W - 6, pb, doorWidth(W, pb), bajo - e - 4 - 153 * nc) : fOpen(e, y + e + 2 + 153 * nc, Wi, bajo - 2 * e - 4 - 153 * nc, 1)),
      ], W, H)
      return { pieces: out, hw, puertas, cajones: nc, notes: [], front }
    },
  },
  {
    key: 'portamicro', name: 'Portamicroondas', group: 'Cocinas', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 600, 450, 900), f('alto', 'Alto', 920, 600, 1500), f('fondo', 'Fondo', 450, 350, 600), f('puertas', 'Puertas abajo', 1, 0, 2)],
    tips: ['El hueco del micro va arriba con base de 400 de fondo libre y ventilación atrás.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Lateral', l: H - e, a: D, q: 2, e: 'D---' }, { n: 'Techo', l: W, a: D, q: 1, e: 'D-DD' }, { n: 'Base y entrepaño del micro', l: Wi, a: D, q: 2, e: 'D---' }, { n: 'Repisa', l: Wi, a: D - 20, q: 1, e: 'D---' }, { n: 'Zoclo', l: Wi, a: 80, q: 1, e: 'D---' }]
      const hw = noHw()
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, Math.max(200, H - 80 - 400 - e - 4), doorWidth(W, n))
      backPanel(out, H - 80, W, o.fondo)
      const ph = Math.max(200, H - 80 - 400 - e - 4), y = H - 82 - ph
      const front = fClip([...fOpen(e, e, Wi, y - 2 * e), ...(n ? fDoorsOf(3, y, W - 6, n, doorWidth(W, n), ph) : fOpen(e, y, Wi, ph - e, 1))], W, H)
      return { pieces: out, hw, puertas, cajones: 0, notes: [], front }
    },
  },
  {
    key: 'tocador', name: 'Tocador con espejo', group: 'Recámaras y burós', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 900, 600, 1600), f('alto', 'Alto', 750, 600, 900), f('fondo', 'Fondo', 450, 350, 500), f('porColumna', 'Cajones por columna', 4, 1, 6), f('columnas', 'Columnas de cajones', 1, 1, 2)],
    tips: ['El espejo cotízalo aparte con tu vidriero (por ejemplo 695 × 628).'],
    presets: [[750, 900, 450, 4, 1], [800, 950, 400, 3, 1], [750, 1300, 450, 4, 2]].map(([alto, ancho, fondo, porColumna, columnas]) => ({ name: `${alto}×${ancho}×${fondo}`, v: { alto, ancho, fondo, porColumna, columnas } })),
    dims: WHD,
    build: (v, o) => dresser(v, o, 50),
  },
  {
    key: 'cabecera_buros', name: 'Cabecera con burós integrados', group: 'Recámaras y burós', fondo: 'sobrepuesto', piso: true,
    fields: [f('cama', 'Ancho de la cama', 1350, 900, 2000), f('altoCab', 'Alto de la cabecera', 1150, 700, 1500), f('anchoBuro', 'Ancho de cada buró', 550, 400, 700), f('altoBuro', 'Alto del buró', 650, 400, 800), f('fondo', 'Fondo del buró', 450, 350, 500), f('cajones', 'Cajones por buró', 2, 1, 3)],
    tips: ['La cabecera va atornillada a los burós; los burós llevan corredera de 35.'],
    dims: (v) => [v.cama + 2 * v.anchoBuro, v.altoCab, v.fondo],
    build: (v, o) => {
      const b = dresser({ ancho: v.anchoBuro, alto: v.altoBuro, fondo: v.fondo, porColumna: v.cajones, columnas: 1, __holg: v.__holg }, o, 50)
      const pieces = [...b.pieces.map((p) => ({ ...p, n: `${p.n} (buró)`, q: p.q * 2 })), { n: 'Cabecera', l: v.cama + 100, a: v.altoCab, q: 1, e: 'GGGG' }]
      // Un buró de cada lado; en medio, la cabecera.
      const W = v.cama + 2 * v.anchoBuro, per = Math.max(1, int(v.cajones))
      const caj = (x: number) => fDrawersOf(x, v.altoCab - v.altoBuro + o.esp + 2, v.anchoBuro, per, v.anchoBuro - 6, fl((v.altoBuro - o.esp - 50 - 4 - 3 * (per - 1)) / per))
      return { pieces, hw: scaleHw(b.hw, 2), puertas: 0, cajones: b.cajones * 2, notes: [], front: fClip([...caj(0), ...caj(W - v.anchoBuro)], W, v.altoCab) }
    },
  },
  {
    key: 'cama_alta', name: 'Cama alta con escalera-cajonera', group: 'Infantiles', fondo: 'sobrepuesto', piso: true,
    fields: [{ k: 'colchon', label: 'Colchón', def: 1, choices: [[1, 'Individual 90 × 190'], [2, 'Individual chico 80 × 190']] }, f('libre', 'Altura libre abajo', 1400, 900, 1600), f('baranda', 'Baranda arriba del colchón', 450, 300, 600), { k: 'abajo', label: 'Abajo de la cama', def: 0, choices: [[0, 'Nada'], [1, 'Escritorio'], [2, 'Clóset']] }],
    tips: ['Usa base de 25 mm o refuérzala: carga a un niño brincando.', 'La baranda debe quedar mínimo 30 cm arriba del colchón.'],
    dims: (v) => [(int(v.colchon) === 2 ? 800 : 900) + 100, v.libre + v.baranda + 200, 1964 + 1000],
    build: (v, o) => {
      const A = int(v.colchon) === 2 ? 800 : 900
      const L = 1900
      const out: BPiece[] = [
        { n: 'Base de la cama', l: L + 64, a: A + 100, q: 1, e: 'DDDD' }, { n: 'Baranda', l: L + 64, a: v.baranda, q: 2, e: 'GG--' },
        { n: 'Cabecera y piecera', l: A + 100, a: v.libre + v.baranda + 200, q: 2, e: 'GGGG' }, { n: 'Travesaño bajo la base', l: L + 64, a: 150, q: 2, e: '----' },
        { n: 'Lateral de la escalera', l: 1000, a: 1000, q: 2, e: 'GG--' }, { n: 'Paso de escalón', l: 464, a: 300, q: 4, e: 'G---' },
      ]
      const hw: Hardware = o.tv ? noHw() : { ...noHw(), corr: { 300: 3, 200: 1 }, jal: 4 }
      // Cada cajón va entre los dos costados de la escalera (464 libres) y corre en los 300 de su escalón.
      if (o.tv) {
        const caja: BPiece[] = []
        drawers(4, { wh: 464, dint: 300, tapaW: 458, tapaH: 220, e: o.esp, holg: v.__holg, hw, out: caja })
        out.push(...caja.map((p) => (p.n === 'Tapa de cajón' ? { ...p, n: 'Tapa de cajón de escalón' } : p)))
      } else out.push({ n: 'Tapa de cajón de escalón', l: 458, a: 220, q: 4, e: 'GGGG' }, { n: 'Lateral de cajón', l: 280, a: 180, q: 8, e: 'D---' }, { n: 'Frente y contrafrente de cajón', l: 400, a: 180, q: 8, e: 'D---' }, { n: 'Fondo de cajón', l: 400, a: 258, q: 4, e: '----', mdf: true })
      let puertas = 0
      if (v.abajo === 1) out.push({ n: 'Tablero de escritorio', l: 1200, a: 500, q: 1, e: 'GGGG' }, { n: 'Pata de escritorio', l: 760, a: 480, q: 1, e: 'D-D-' })
      if (v.abajo === 2) {
        out.push({ n: 'Lateral de clóset', l: v.libre, a: 550, q: 1, e: 'D---' }, { n: 'Repisa de clóset', l: A + 64, a: 530, q: 1, e: 'D---' })
        hw.tubo += A / 1000
        hw.sop += 2
        puertas = doors(out, hw, 2, v.libre - 6, doorWidth(A + 100, 2))
      }
      // La escalera va al frente: 4 escalones de 25 cm, cada uno con su cajón. Atrás queda el hueco (o el clóset) bajo la cama.
      const W = A + 100, H = v.libre + v.baranda + 200
      const front = fClip([...(v.abajo === 2 ? fDoorsOf(3, H - v.libre + 3, W - 6, 2, doorWidth(W, 2), v.libre - 6) : fOpen(o.esp, H - v.libre, W - 2 * o.esp, v.libre)), ...fDrawersOf(o.esp, H - 985, 464, 4, 458, 220, 30)], W, H)
      return { pieces: out, hw, puertas, cajones: 4, front, notes: [`Altura libre abajo: ${v.libre} mm.`] }
    },
  },
  {
    key: 'mesa_centro', name: 'Mesa de centro', group: 'Mesas, sillas y bancos', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Largo', 800, 500, 1400), f('alto', 'Alto', 450, 300, 550), f('fondo', 'Fondo', 500, 350, 700), f('cajones', 'Cajones', 0, 0, 2)],
    tips: ['Tablero con canto grueso en los 4 lados; la repisa de abajo le da rigidez.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Tablero', l: W, a: D, q: 1, e: 'GGGG' }, { n: 'Lateral', l: H - e, a: D, q: 2, e: 'D-DD' }, { n: 'Repisa de abajo', l: Wi, a: D - 40, q: 1, e: 'D---' }, { n: 'Amarre', l: Wi, a: 100, q: 1, e: '----' }]
      const hw = noHw()
      const nc = int(v.cajones)
      const bay = o.tv && nc > 1 ? fl((Wi - (nc - 1) * e) / nc) : fl(Wi / Math.max(1, nc))
      if (o.tv && nc > 1) out.push({ n: 'División de cajones', l: D - 20, a: 104, q: nc - 1, e: 'D---' })
      drawers(nc, { wh: bay, dint: D - 20, tapaW: fl((W - 6 - 3 * (nc - 1)) / Math.max(1, nc)), tapaH: 100, e, holg: v.__holg, hw, out })
      return { pieces: out, hw, puertas: 0, cajones: nc, notes: [] }
    },
  },
  {
    key: 'consola', name: 'Consola / mesa de recibidor', group: 'Mesas, sillas y bancos', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Largo', 1100, 600, 1800), f('alto', 'Alto', 800, 600, 1000), f('fondo', 'Fondo', 400, 250, 550), f('cajones', 'Cajones (uno junto al otro)', 2, 0, 3), f('frente', 'Alto del frente de cajón', 160, 100, 250), f('repisa', 'Repisa de abajo: altura desde el piso (0 = sin repisa)', 200, 0, 400), { k: 'vidrio', label: 'Vidrio encima', def: 0, choices: [[0, 'No'], [1, 'Sí']] }],
    tips: ['Los dos costados llegan al piso y la cubierta va encima, con canto grueso en los 4 lados.', 'Los cajones cuelgan de la cubierta: entre cajón y cajón va una división para las correderas.', 'La repisa de abajo y el amarre trasero le dan rigidez; no la dejes sin los dos.'],
    presets: [[800, 1000, 350, 2], [800, 1200, 400, 2], [850, 1400, 400, 3], [750, 900, 350, 1]].map(([alto, ancho, fondo, cajones]) => ({ name: `${ancho}×${alto}×${fondo} · ${cajones} ${cajones === 1 ? 'cajón' : 'cajones'}`, v: { alto, ancho, fondo, cajones } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const nc = int(v.cajones), F = nc ? v.frente : 0
      const out: BPiece[] = [{ n: 'Cubierta', l: W, a: D, q: 1, e: 'GGGG' }, { n: 'Costado', l: H - e, a: D, q: 2, e: 'D-DD' }, { n: 'Amarre trasero', l: Wi, a: 120, q: 1, e: '----' }]
      const rep = Math.min(v.repisa, H - 3 * e - F - 100)
      if (rep > 0) out.push({ n: 'Repisa de abajo', l: Wi, a: D - 20, q: 1, e: 'D---' }, { n: 'Faldón de la repisa', l: Wi, a: 60, q: 1, e: 'D---' })
      const hw = noHw()
      const notes: string[] = []
      if (nc) {
        out.push({ n: 'Piso de cajones', l: Wi, a: D - 20, q: 1, e: 'D---' })
        if (nc > 1) out.push({ n: 'División de cajones', l: D - 20, a: F, q: nc - 1, e: 'D---' })
        drawers(nc, { wh: fl((Wi - (nc - 1) * e) / nc), dint: D - 40, tapaW: fl((W - 6 - 3 * (nc - 1)) / nc), tapaH: F - 4, e, holg: v.__holg, hw, out })
      }
      if (rep > 0) notes.push(`La repisa de abajo va a ${rep} mm del piso, atornillada por los costados; el faldón va debajo, al frente.`)
      // Frente como es: cajones angostos arriba, hueco abierto en medio, repisa y hueco hasta el piso.
      const front: FrontPart[] = []
      const topIn = e + (nc ? F + e : 0)
      for (let i = 0; i < nc; i++) front.push({ x: e + (i * Wi) / nc, y: e, w: Wi / nc, h: F, kind: 'drawer', ...(i === nc - 1 && { dim: 'cajón' }) })
      if (rep > 0) front.push({ x: e, y: topIn, w: Wi, h: H - rep - e - topIn, kind: 'open', dim: 'hueco' }, { x: e, y: H - rep + 60, w: Wi, h: rep - 60, kind: 'open' })
      else front.push({ x: e, y: topIn, w: Wi, h: H - topIn, kind: 'open', dim: 'hueco' })
      if (v.vidrio === 1) notes.push(`Vidrio de 6 mm de ${W - 4} × ${D - 4} mm con cantos pulidos: ya va sumado al precio; pídelo a tu vidriero.`)
      return { pieces: out, hw, puertas: 0, cajones: nc, notes, front, ...(v.vidrio === 1 && { extras: [{ name: 'Vidrio de 6 mm pulido', qty: Math.max(0.1, Math.ceil((W * D) / 1e4) / 100), unit: 'm²', price: 'vidrioM2' as const }] }) }
    },
  },
  {
    key: 'carrito', name: 'Carrito auxiliar con cajones (con ruedas)', group: 'Personalizados', fondo: 'sobrepuesto', ruedas: true,
    fields: [f('ancho', 'Ancho', 500, 300, 900), f('alto', 'Alto (con ruedas)', 900, 500, 1400), f('fondo', 'Fondo', 300, 250, 600), f('cajones', 'Cajones', 3, 0, 5), f('nicho', 'Alto del hueco abierto', 350, 0, 700)],
    tips: ['Costados de piso a tope, charola arriba con respaldo, hueco abierto y cajones abajo; va sobre 4 ruedas.'],
    ref: { v: { ancho: 500, alto: 900, fondo: 300, cajones: 3, nicho: 350 }, pesos: 1299 },
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e, RUEDA = 50, CEJA = 40
      const Hb = H - RUEDA
      const nc = int(v.cajones)
      // Sin cajones todo es hueco; con cajones, el hueco deja al menos 100 mm de frente por cajón.
      const nicho = nc ? clamp(v.nicho, 0, Hb - CEJA - 3 * e - nc * 100) : Hb - CEJA - 2 * e
      const zona = Hb - CEJA - e - nicho - (nicho > 0 ? e : 0)
      const out: BPiece[] = [{ n: 'Costado', l: Hb, a: D, q: 2, e: 'DDD-' }, { n: 'Charola de arriba', l: Wi, a: D, q: 1, e: 'D---' }, { n: 'Respaldo de la charola', l: Wi, a: CEJA, q: 1, e: 'D---' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' }]
      if (nicho > 0 && nc) out.push({ n: 'Piso del hueco', l: Wi, a: D, q: 1, e: 'D---' })
      const hw = noHw()
      if (nc) { drawers(nc, { wh: Wi, dint: D - 20, tapaW: W - 4, tapaH: fl(zona / nc) - 3, e, holg: v.__holg, hw, out }); hw.jal -= nc }
      backPanel(out, Hb - CEJA, W, o.fondo)
      const front: FrontPart[] = [{ x: e, y: 0, w: Wi, h: CEJA, kind: 'open' }]
      if (nicho > 0) front.push({ x: e, y: CEJA + e, w: Wi, h: nicho, kind: 'open', dim: 'hueco' })
      for (let i = 0; i < nc; i++) front.push({ x: 2, y: Hb - zona + (i * zona) / nc, w: W - 4, h: zona / nc, kind: 'drawer', liso: true, ...(i === 0 && { dim: 'cajón' }) })
      return { pieces: out, hw, puertas: 0, cajones: nc, notes: ['Sin jaladeras: los cajones se abren por el canto de arriba de la tapa (deja 3 mm entre tapas).', `Las 4 ruedas levantan el mueble ${RUEDA} mm: el alto que pones ya las cuenta.`], front }
    },
  },
  {
    key: 'centro_tv', name: 'Centro de entretenimiento con panel', group: 'Muebles de TV', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 1800, 1200, 2400), f('alto', 'Alto total', 1800, 1200, 2200), f('fondo', 'Fondo de la mesa', 400, 300, 500), f('altoMesa', 'Alto de la mesa', 500, 350, 600), f('repisas', 'Repisas flotantes', 2, 0, 4), f('puertas', 'Puertas de la mesa', 2, 0, 4)],
    tips: ['El panel va atornillado al muro con taquetes en las 4 esquinas y al centro.', 'El vidrio de las repisas (5 mm) cotízalo con tu vidriero.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const hm = v.altoMesa
      const Wi = W - 2 * e
      const out: BPiece[] = [
        // El panel que no cabe en una hoja (más de 1220 por los dos lados) va en 2 partes con la junta al centro.
        ...(Math.min(W, H - hm) > 1220 ? [{ n: 'Panel trasero (en 2 partes)', l: H - hm, a: rd(W / 2), q: 2, e: 'DDDD' }] : [{ n: 'Panel trasero', l: W, a: H - hm, q: 1, e: 'DDDD' }]), { n: 'Tablero de la mesa', l: W, a: D, q: 1, e: 'GGGG' }, { n: 'Lateral de la mesa', l: hm - e, a: D, q: 2, e: 'D-DD' },
        { n: 'Base de la mesa', l: Wi, a: D, q: 1, e: 'D---' }, { n: 'División de la mesa', l: hm - 2 * e, a: D - 20, q: 1, e: 'D---' },
      ]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa flotante', l: fl(W / 2), a: 250, q: r, e: 'DDDD' })
      const hw = { ...noHw(), sop: 2 * r + 5 }
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, hm - (o.tv ? 1 : 2) * e - 4, doorWidth(W, n))
      backPanel(out, hm, W, o.fondo)
      // Arriba el panel; abajo la mesa con sus puertas (o abierta).
      const y = H - hm
      const front = n ? fDoorsOf(3, y + e + 2, W - 6, n, doorWidth(W, n), hm - (o.tv ? 1 : 2) * e - 4) : fOpenCols(e, y + e, Wi, hm - 2 * e, 2, 0, e)
      return { pieces: out, hw, puertas, cajones: 0, notes: [], front }
    },
  },
  {
    key: 'recepcion', name: 'Barra de recepción (recta o en L)', group: 'Mostradores', fondo: 'sobrepuesto', piso: true,
    fields: [
      f('ancho', 'Largo del frente', 2400, 1200, 4800), f('alto', 'Alto del mostrador', 1100, 950, 1250), f('fondo', 'Fondo', 600, 450, 800),
      f('retorno', 'Retorno de la L (0 = recta)', 0, 0, 2400),
      { k: 'cajoneras', label: 'Cajoneras', def: 1, choices: [[0, 'Sin cajonera'], [1, '1 cajonera'], [2, '2 cajoneras']] }, f('cajones', 'Cajones por cajonera', 3, 1, 4),
      { k: 'led', label: 'Luz LED', def: 1, choices: [[0, 'Sin luz'], [1, 'Abajo del frente'], [2, 'Abajo del frente y bajo la cubierta alta']] },
      { k: 'lambrin', label: 'Frente con lambrín (tablillas)', def: 1, choices: [[0, 'No, liso'], [1, 'Sí']] },
    ],
    tips: ['El frente alto tapa el escritorio de trabajo (a 75 cm); arriba va la cubierta de atención.', 'La tira LED va en perfil de aluminio con difusor, remetida en el zoclo; deja la fuente accesible dentro del mueble.', 'El lambrín se pega sobre el frente liso; el frente detrás puede ser del color más económico.', 'Para la L, el retorno se arma aparte y se une en obra.'],
    presets: [{ name: 'Recta 2.40 con 1 cajonera', v: { ancho: 2400, retorno: 0, cajoneras: 1 } }, { name: 'En L 2.40 × 1.50 con 1 cajonera', v: { ancho: 2400, retorno: 1500, cajoneras: 1 } }, { name: 'En L 2.40 × 1.50 con 2 cajoneras', v: { ancho: 2400, retorno: 1500, cajoneras: 2 } }, { name: 'Recta 1.80 con 2 cajoneras', v: { ancho: 1800, retorno: 0, cajoneras: 2 } }],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const R = clamp(v.retorno || 0, 0, 2400)
      const zoclo = 100
      const work = 750 // alto del escritorio de trabajo
      const out: BPiece[] = []
      // Tramos de hasta 2.40 m para que quepan en la hoja.
      const run = (len: number, tag: string) => {
        const n = Math.max(1, Math.ceil(len / 2400))
        const l = fl(len / n)
        out.push(
          { n: `Frente alto${tag}`, l: Math.max(l, H - zoclo), a: Math.min(l, H - zoclo), q: n, e: 'D-DD' },
          { n: `Cubierta de atención${tag}`, l, a: 300, q: n, e: 'GGGG' },
          { n: `Cubierta de trabajo${tag}`, l: l - e, a: D - 60, q: n, e: 'G---' },
          { n: `Zoclo${tag}`, l, a: zoclo, q: n, e: '----' },
          { n: `Amarre${tag}`, l: l - 2 * e, a: 100, q: 2 * n, e: '----' },
        )
      }
      run(W, '')
      if (R > 0) run(R, ' (retorno)')
      const sides = 2 + Math.max(0, Math.ceil(W / 2400) - 1) + (R > 0 ? Math.ceil(R / 2400) : 0)
      out.push({ n: 'Costado', l: H, a: D, q: 2, e: 'DD-D' }, { n: 'Soporte intermedio', l: work - e, a: D - 80, q: Math.max(0, sides - 2) + 1, e: 'D---' })
      const hw = noHw()
      const nCaj = clamp(int(v.cajoneras), 0, 2)
      const nc = clamp(int(v.cajones), 1, 4)
      if (nCaj) {
        out.push({ n: 'Lateral de cajonera', l: work - e, a: D - 80, q: 2 * nCaj, e: 'D---' }, { n: 'Base y techo de cajonera', l: 450 - 2 * e, a: D - 80, q: 2 * nCaj, e: 'D---' }, { n: 'Fondo de cajonera', l: work - e - 10, a: 440, q: nCaj, e: '----', mdf: true })
        for (let i = 0; i < nCaj; i++) drawers(nc, { wh: 450 - 2 * e, dint: D - 80, tapaW: 446, tapaH: clamp(fl((work - e - 3 * (nc + 1)) / nc), 120, 300), e, holg: v.__holg, hw, out })
      }
      const front = (W + R) / 1000
      const extras: Extra[] = []
      const ledM = v.led === 2 ? front * 2 : v.led === 1 ? front : 0
      if (ledM > 0) extras.push({ name: 'Tira LED con perfil y difusor', qty: Math.ceil(ledM * 10) / 10, unit: 'metros', price: 'ledML', hours: 'hLed' }, { name: 'Fuente para LED', qty: Math.max(1, Math.ceil(ledM / 5)), unit: 'piezas', price: 'ledFuente' })
      if (v.lambrin === 1) extras.push({ name: 'Lambrín para el frente', qty: Math.ceil(front * ((H - zoclo) / 1000) * 10) / 10, unit: 'm²', price: 'lambrinM2', hours: 'hLambrin' })
      // Se dibuja del lado de quien atiende, que es donde van las cajoneras.
      const y = H - work + e, tapaH = clamp(fl((work - e - 3 * (nc + 1)) / nc), 120, 300)
      const dibujo = fClip([
        ...fOpen(e + (nCaj ? 450 : 0), y, W - 2 * e - 450 * nCaj, work - e), ...(nCaj ? fDrawersOf(e, y + 3, 450, nc, 446, tapaH) : []), ...(nCaj > 1 ? fDrawersOf(W - e - 450, y + 3, 450, nc, 446, tapaH) : []),
      ], W, H)
      return { pieces: out, hw, puertas: 0, cajones: nCaj * nc, front: dibujo, notes: R > 0 ? ['En L: el frente y el retorno se arman por separado y se unen en obra con tornillo de unión.'] : [], extras }
    },
  },
  {
    key: 'mostrador', name: 'Mostrador', group: 'Mostradores', fondo: 'sobrepuesto', cubierta: true, piso: true,
    fields: [f('ancho', 'Ancho', 1500, 800, 3000), f('alto', 'Alto', 1000, 850, 1150), f('fondo', 'Fondo', 500, 350, 700), f('repisas', 'Repisas por dentro', 2, 0, 4), f('puertas', 'Puertas por dentro', 0, 0, 4)],
    tips: ['El frente va cerrado hacia el cliente y las repisas hacia ti.', 'Con «Incluir cubierta» se cobra la cubierta comprada en lugar de la de melamina.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = []
      if (!o.cubierta) out.push({ n: 'Cubierta', l: W + 40, a: D + 40, q: 1, e: 'GGGG' })
      out.push({ n: 'Frente', l: W, a: H - e, q: 1, e: 'D-DD' }, { n: 'Lateral', l: H - e, a: D - e, q: 2, e: 'D---' }, { n: 'Base', l: Wi, a: D - e, q: 1, e: 'D---' })
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - e - 20, q: r, e: 'D---' })
      const hw = noHw()
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, H - 2 * e - 100, doorWidth(W, n))
      return { pieces: out, hw, puertas, cajones: 0, notes: [] }
    },
  },
  {
    key: 'esquinero_alto', name: 'Cocina – esquinero alto', group: 'Cocinas', fondo: 'embutido',
    fields: [{ k: 'tipo', label: 'Tipo', def: 2, choices: [[1, 'Diagonal (puerta a 45°)'], [2, 'En L (dos puertas)']] }, f('lado', 'Lado (cada pared)', 600, 500, 900), f('alto', 'Alto', 700, 300, 1000), f('fondo', 'Fondo', 300, 250, 400), f('repisas', 'Repisas', 1, 0, 3)],
    tips: ['Techo, base y repisas salen cuadrados: el corte en L o en diagonal se marca sobre la pieza.', 'En L va con bisagra de 180° y bisagra de doble giro; en diagonal, con bisagra de 45°.'],
    dims: (v) => [v.lado, v.alto, v.lado],
    build: (v, o) => {
      const e = o.esp
      const { lado: L, alto: H, fondo: D } = v
      const sq = L - e
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2, e: 'D-DD' }, { n: 'Techo y base (cortar en ' + (v.tipo === 1 ? 'diagonal)' : 'L)'), l: sq, a: sq, q: 2, e: '----' }]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa (cortar igual)', l: sq - 22, a: sq - 22, q: r, e: '----' })
      backPanel(out, H, L, o.fondo, 'Fondo de un lado')
      backPanel(out, H, L - e, o.fondo, 'Fondo del otro lado')
      const hw = noHw()
      let puertas = 0
      if (v.tipo === 1) {
        puertas = doors(out, hw, 1, H - 6, fl(Math.SQRT2 * (L - D)) - 4, 'Puerta diagonal')
      } else {
        puertas = doors(out, hw, 2, H - 6, L - D - 4, 'Puerta (una por lado)')
      }
      hw.sop += 2
      return { pieces: out, hw, puertas, cajones: 0, notes: ['Verifica el ángulo del muro antes de cortar techo y base.'] }
    },
  },
  {
    key: 'columna_horno', name: 'Cocina – columna de horno', group: 'Cocinas', fondo: 'embutido',
    fields: [f('ancho', 'Ancho', 600, 600, 700), f('alto', 'Alto', 2100, 1800, 2400), f('fondo', 'Fondo', 570, 550, 600), f('nicho', 'Alto del nicho del horno', 585, 450, 700), f('base', 'Altura del piso al nicho', 800, 400, 1000), f('cajones', 'Cajones abajo', 2, 0, 3)],
    tips: ['Nicho de 560 × 585 para el horno, con rejilla de ventilación y 10 cm abiertos atrás hasta el techo.', 'El fondo de la columna es de 57 a 60: revisa la ficha del horno.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [
        { n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base y techo', l: Wi, a: D, q: 2, e: 'D---' }, { n: 'Zoclo', l: W, a: 100, q: 1, e: 'D---' },
        { n: 'Entrepaño bajo el horno', l: Wi, a: D, q: 1, e: 'D---' }, { n: 'Entrepaño sobre el horno', l: Wi, a: D - 100, q: 1, e: 'D---' }, { n: 'Rejilla de ventilación (frente)', l: Wi, a: 50, q: 1, e: 'D---' },
      ]
      const hw = noHw()
      const nc = int(v.cajones)
      const abajo = v.base - 100
      if (nc) drawers(nc, { wh: Wi, dint: D - 22, tapaW: W - 6, tapaH: fl((abajo - 4 - 3 * (nc - 1)) / nc), e, holg: v.__holg, hw, out })
      const arriba = H - v.base - v.nicho - 50
      const puertas = arriba > 200 ? doors(out, hw, 1, arriba - 4, W - 6, 'Puerta de arriba') : 0
      if (arriba > 500) out.push({ n: 'Repisa de arriba', l: Wi, a: D - 22, q: 1, e: 'D---' })
      // Sin fondo detrás del horno: solo en la parte de arriba y la de abajo.
      backPanel(out, abajo + 22, W, o.fondo, 'Fondo de abajo')
      if (arriba > 0) backPanel(out, arriba + 22, W, o.fondo, 'Fondo de arriba')
      hw.pata += 4
      const front = fClip([
        ...(puertas ? fDoorsOf(3, 2, W - 6, 1, W - 6, arriba - 4) : fOpen(e, e, Wi, arriba - 2 * e)), ...fOpen(e, arriba + 50, Wi, v.nicho),
        ...(nc ? fDrawersOf(0, H - v.base + 2, W, nc, W - 6, fl((abajo - 4 - 3 * (nc - 1)) / nc)) : fOpen(e, H - v.base + e, Wi, abajo - 2 * e)),
      ], W, H)
      return { pieces: out, hw, puertas, cajones: nc, front, notes: [`Nicho libre de ${Wi} × ${v.nicho} mm.`] }
    },
  },
  {
    key: 'cubo', name: 'Cubo / repisa cubo', group: 'Repisas y libreros', fondo: 'sobrepuesto',
    fields: [f('ancho', 'Ancho', 350, 200, 800), f('alto', 'Alto', 250, 150, 800), f('fondo', 'Fondo', 350, 150, 500), f('cantidad', 'Cantidad', 1, 1, 30)],
    tips: ['Cuatro piezas por cubo; con canto en el frente se ven igual de cualquier lado.'],
    presets: [{ name: 'Cubo 350 × 250 × 350', v: { ancho: 350, alto: 250, fondo: 350 } }, { name: 'Cubo-repisa 600 × 600 × 200', v: { ancho: 600, alto: 600, fondo: 200 } }],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const c = Math.max(1, int(v.cantidad))
      return { pieces: [{ n: 'Techo y base', l: v.ancho, a: v.fondo, q: 2 * c, e: 'D---' }, { n: 'Lateral', l: v.alto - 2 * e, a: v.fondo, q: 2 * c, e: 'D---' }], hw: { ...noHw(), sop: 2 * c }, puertas: 0, cajones: 0, notes: [] }
    },
  },
  {
    key: 'esquinero_repisas', name: 'Esquinero de repisas', group: 'Repisas y libreros', fondo: 'sobrepuesto',
    fields: [f('lado', 'Lado (cada pared)', 300, 200, 600), f('alto', 'Alto', 600, 300, 2000), f('repisas', 'Repisas', 3, 1, 8)],
    tips: ['Las repisas salen cuadradas y se cortan en diagonal: de cada cuadro salen dos.'],
    dims: (v) => [v.lado, v.alto, v.lado],
    build: (v, o) => {
      const e = o.esp
      const L = v.lado
      const r = Math.max(1, int(v.repisas))
      return { pieces: [{ n: 'Lateral', l: v.alto, a: L, q: 1, e: 'D---' }, { n: 'Lateral (el otro lado)', l: v.alto, a: L - e, q: 1, e: 'D---' }, { n: 'Repisa (cuadro para cortar en diagonal)', l: L - e, a: L - e, q: Math.ceil(r / 2), e: '----' }], hw: { ...noHw(), sop: 2 }, puertas: 0, cajones: 0, notes: [] }
    },
  },
  {
    key: 'panel_tv', name: 'Panel flotante de TV', group: 'Muebles de TV', fondo: 'sobrepuesto',
    fields: [f('ancho', 'Ancho', 1600, 800, 2400), f('alto', 'Alto', 1000, 500, 1800), f('repisas', 'Repisas flotantes', 2, 0, 6), f('fondoRepisa', 'Fondo de repisa', 250, 150, 400)],
    tips: ['Atornillado al muro con taquetes en las 4 esquinas y al centro; deja el paso de cables antes de colgarlo.'],
    dims: (v) => [v.ancho, v.alto, v.fondoRepisa],
    build: (v) => {
      const r = int(v.repisas)
      const out: BPiece[] = [{ n: 'Panel', l: v.ancho, a: v.alto, q: 1, e: 'DDDD' }]
      if (r) out.push({ n: 'Repisa flotante', l: fl(v.ancho / 2), a: v.fondoRepisa, q: r, e: 'DDDD' })
      return { pieces: out, hw: { ...noHw(), sop: 5 + 2 * r }, puertas: 0, cajones: 0, notes: [] }
    },
  },
  {
    key: 'tv_modular', name: 'Mueble de TV a elegir (cajonera, marco, lambrín, repisa y torre)', group: 'Muebles de TV', fondo: 'sobrepuesto',
    fields: [
      f('ancho', 'Ancho de la cajonera', 2000, 800, 3000), { k: 'cajonera', label: 'Cajonera flotante de abajo', def: 1, choices: [[1, 'Sí'], [0, 'No']] }, { ...f('altoCaj', 'Alto de la cajonera', 250, 150, 500), when: 'cajonera' }, { ...f('fondo', 'Fondo de la cajonera', 400, 250, 550), when: 'cajonera' }, { ...f('cajones', 'Cajones (lado a lado; 0 = abierta)', 5, 0, 8), when: 'cajonera' },
      { k: 'marco', label: 'Marco para la tele', def: 1, choices: [[1, 'Sí'], [0, 'No']] }, { ...f('marcoAncho', 'Marco: ancho por fuera', 1400, 600, 2600), when: 'marco' }, { ...f('marcoAlto', 'Marco: alto por fuera', 1000, 400, 1800), when: 'marco' }, { ...f('marcoBorde', 'Marco: ancho del borde', 200, 80, 400), when: 'marco' }, { ...f('marcoFondo', 'Marco: grueso (separación del muro)', 100, 0, 250), when: 'marco' },
      { k: 'repisa', label: 'Repisa puente sobre la cajonera', def: 0, choices: [[0, 'No'], [1, 'Sí']] }, { ...f('repisaLargo', 'Repisa: largo', 1200, 400, 2400), when: 'repisa' }, { ...f('repisaFondo', 'Repisa: fondo', 250, 150, 400), when: 'repisa' }, { ...f('repisaAlto', 'Repisa: alto de las patas', 100, 50, 300), when: 'repisa' },
      { k: 'torre', label: 'Torre de repisas a un lado', def: 0, choices: [[0, 'No'], [1, 'Sí']] }, { ...f('torreAlto', 'Torre: alto', 1600, 600, 2400), when: 'torre' }, { ...f('torreAncho', 'Torre: ancho', 300, 200, 600), when: 'torre' }, { ...f('torreFondo', 'Torre: fondo', 300, 200, 450), when: 'torre' }, { ...f('torreRepisas', 'Torre: repisas', 4, 0, 10), when: 'torre', count: true },
      { k: 'lambrin', label: 'Lambrín de fondo', def: 0, choices: [[0, 'No'], [1, 'Sí']] }, { ...f('lambrinAncho', 'Lambrín: ancho', 800, 200, 3000), when: 'lambrin' }, { ...f('lambrinAlto', 'Lambrín: alto', 2200, 500, 2800), when: 'lambrin' },
    ],
    tips: ['Cada parte se pone o se quita: cotiza solo la cajonera, solo el marco o todo junto.', 'Cajonera y marco van atornillados al muro con soportes ocultos y taquetes; deja el paso de cables detrás del marco antes de colgarlo.', 'El lambrín se cobra por m² con el precio de «Mis costos».'],
    presets: [
      { name: 'Solo cajonera y marco', v: { cajonera: 1, marco: 1, repisa: 0, torre: 0, lambrin: 0 } },
      { name: 'Completo: cajonera, marco, repisa, torre y lambrín', v: { cajonera: 1, marco: 1, repisa: 1, torre: 1, lambrin: 1 } },
      { name: 'Solo cajonera flotante', v: { cajonera: 1, marco: 0, repisa: 0, torre: 0, lambrin: 0 } },
      { name: 'Solo marco para la tele', v: { cajonera: 0, marco: 1, repisa: 0, torre: 0, lambrin: 0 } },
    ],
    dims: (v) => [Math.max(v.cajonera === 1 ? v.ancho : 0, v.marco === 1 ? v.marcoAncho : 0, v.lambrin === 1 ? v.lambrinAncho : 0) || v.ancho, Math.max(v.cajonera === 1 ? v.altoCaj : 0, v.marco === 1 ? v.marcoAlto : 0, v.torre === 1 ? v.torreAlto : 0, v.lambrin === 1 ? v.lambrinAlto : 0) || v.altoCaj, v.fondo],
    build: (v, o) => {
      const e = o.esp
      const out: BPiece[] = []
      const hw = noHw()
      const notes: string[] = []
      const extras: Extra[] = []
      let cajones = 0
      if (v.cajonera === 1) {
        const { ancho: W, altoCaj: H, fondo: D } = v
        const n = int(v.cajones), bays = Math.max(1, n)
        out.push({ n: 'Base y techo de la cajonera', l: W, a: D, q: 2, e: 'D-DD' }, { n: 'Lateral de la cajonera', l: D, a: H - 2 * e, q: 2, e: 'D---' })
        if (bays > 1) out.push({ n: 'División de la cajonera', l: D - 22, a: H - 2 * e, q: bays - 1, e: 'D---' })
        const bay = fl((W - 2 * e - (bays - 1) * e) / bays)
        if (n) drawers(n, { wh: o.tv ? bay : bay + 2 * e, dint: D - (o.fondo === 'ninguno' ? 0 : 22), tapaW: fl((W - 2 * e - 4 - 3 * (n - 1)) / n), tapaH: H - 2 * e - 4, e, holg: v.__holg, hw, out })
        cajones = n
        backPanel(out, H, W, o.fondo, 'Fondo de la cajonera')
        hw.sop += Math.max(3, Math.ceil(W / 600))
        if (n) notes.push(`Cajonera con ${n} cajones lado a lado de ${bay} mm de hueco cada uno.`)
      }
      if (v.marco === 1) {
        const { marcoAncho: MW, marcoAlto: MH, marcoBorde: B, marcoFondo: MF } = v
        out.push({ n: 'Panel del marco (arriba y abajo)', l: MW, a: B, q: 2, e: 'DDDD' }, { n: 'Panel del marco (lados)', l: MH - 2 * B, a: B, q: 2, e: 'DD--' })
        if (MF > 0) {
          out.push({ n: 'Costado del marco por fuera (arriba y abajo)', l: MW, a: MF, q: 2, e: 'D---' }, { n: 'Costado del marco por fuera (lados)', l: MH - 2 * e, a: MF, q: 2, e: 'D---' })
          out.push({ n: 'Costado del marco por dentro (arriba y abajo)', l: MW - 2 * B, a: MF, q: 2, e: 'D---' }, { n: 'Costado del marco por dentro (lados)', l: MH - 2 * B - 2 * e, a: MF, q: 2, e: 'D---' })
        }
        hw.sop += 4
        notes.push(`Hueco para la tele: ${MW - 2 * B} × ${MH - 2 * B} mm.`)
      }
      if (v.repisa === 1) {
        out.push({ n: 'Repisa puente', l: v.repisaLargo, a: v.repisaFondo, q: 1, e: 'DDDD' }, { n: 'Pata de la repisa', l: v.repisaFondo, a: v.repisaAlto, q: 2, e: 'D---' })
      }
      if (v.torre === 1) {
        const { torreAlto: TH, torreAncho: TW, torreFondo: TD } = v
        out.push({ n: 'Lateral de la torre', l: TH, a: TD, q: 2, e: 'D---' }, { n: 'Base y techo de la torre', l: TW - 2 * e, a: TD, q: 2, e: 'D---' })
        const r = int(v.torreRepisas)
        if (r) out.push({ n: 'Repisa de la torre', l: TW - 2 * e, a: TD - 22, q: r, e: 'D---' })
        backPanel(out, TH, TW, o.fondo, 'Fondo de la torre')
        hw.sop += 2
      }
      if (v.lambrin === 1) extras.push({ name: 'Lambrín de fondo', qty: Math.ceil((v.lambrinAncho / 1000) * (v.lambrinAlto / 1000) * 10) / 10, unit: 'm²', price: 'lambrinM2', hours: 'hLambrin' })
      if (!out.length && !extras.length) notes.push('Elige al menos una parte: cajonera, marco, repisa, torre o lambrín.')
      // Abajo la cajonera; arriba el hueco de la tele al centro y la torre a un lado si cabe.
      const lado = (on: number, a: number) => (on === 1 ? a : 0)
      const W = Math.max(lado(v.cajonera, v.ancho), lado(v.marco, v.marcoAncho), lado(v.lambrin, v.lambrinAncho)) || v.ancho
      const H = Math.max(lado(v.cajonera, v.altoCaj), lado(v.marco, v.marcoAlto), lado(v.torre, v.torreAlto), lado(v.lambrin, v.lambrinAlto)) || v.altoCaj
      const caj = lado(v.cajonera, v.altoCaj), cx = (W - v.ancho) / 2, B = v.marcoBorde
      const front = fClip([
        ...(v.marco === 1 ? fOpen((W - v.marcoAncho) / 2 + B, B, v.marcoAncho - 2 * B, Math.min(v.marcoAlto - 2 * B, H - caj - B - 20)) : []),
        ...(v.torre === 1 && (v.marco !== 1 || (W - v.marcoAncho) / 2 >= v.torreAncho) ? fOpen(W - v.torreAncho + e, Math.max(0, H - caj - v.torreAlto) + e, v.torreAncho - 2 * e, Math.min(v.torreAlto, H - caj) - 2 * e, int(v.torreRepisas)) : []),
        ...(v.cajonera !== 1 ? [] : cajones ? fDrawerRow(cx + e + 2, H - caj + e + 2, v.ancho - 2 * e - 4, cajones, fl((v.ancho - 2 * e - 4 - 3 * (cajones - 1)) / cajones), caj - 2 * e - 4) : fOpen(cx + e, H - caj + e, v.ancho - 2 * e, caj - 2 * e)),
      ], W, H)
      return { pieces: out, hw, puertas: 0, cajones, notes, extras, front }
    },
  },
  {
    key: 'torre_castillo', name: 'Torre de castillo (con almenas y techo de pico)', group: 'Infantiles', fondo: 'sobrepuesto', piso: true,
    fields: [
      f('ancho', 'Ancho', 450, 250, 900), f('alto', 'Alto del cuerpo', 1500, 600, 2400), f('fondo', 'Fondo', 450, 250, 900), f('repisas', 'Repisas', 3, 0, 10), f('puertas', 'Puertas (0 = abierta)', 0, 0, 2),
      { k: 'almenas', label: 'Almenas arriba', def: 1, choices: [[1, 'Sí'], [0, 'No']] }, { ...f('almenaAlto', 'Alto de las almenas', 120, 60, 250), when: 'almenas' }, { ...f('vuelo', 'Vuelo de las almenas (lo que salen)', 25, 0, 80), when: 'almenas' },
      { k: 'techo', label: 'Techo de pico (pirámide)', def: 1, choices: [[1, 'Sí'], [0, 'No']] }, { ...f('techoAlto', 'Alto del pico', 500, 200, 1000), when: 'techo' },
    ],
    tips: ['Los dientes de las almenas se marcan cada 2 anchos de diente y se cortan con caladora o router antes de enchapar.', 'Los triángulos del techo salen de dos en dos, uno al derecho y otro al revés, del mismo rectángulo.', 'Para que no se vuelque va atornillada al muro con una escuadra.'],
    presets: [{ name: 'Torre abierta con 3 repisas', v: { repisas: 3, puertas: 0 } }, { name: 'Torre con puerta', v: { repisas: 3, puertas: 1 } }, { name: 'Torre lisa sin repisas', v: { repisas: 0, puertas: 0 } }],
    dims: (v) => [v.ancho + (v.almenas === 1 ? 2 * (v.vuelo + 15) : 0), v.alto + (v.almenas === 1 ? v.almenaAlto : 0) + (v.techo === 1 ? v.techoAlto : 0), v.fondo],
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base y techo', l: Wi, a: D, q: 2, e: 'D---' }]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - 22, q: r, e: 'D---' })
      const hw = noHw()
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, H - 6, doorWidth(W, n))
      backPanel(out, H, W, o.fondo)
      const notes: string[] = []
      // Las almenas son un cinturón alrededor de la boca, un poco más grande que el cuerpo (vuelo).
      const bw = W + 2 * (v.vuelo + e), bd = D + 2 * (v.vuelo + e)
      if (v.almenas === 1) {
        out.push({ n: 'Almena frente y atrás', l: bw, a: v.almenaAlto, q: 2, e: 'DDDD' }, { n: 'Almena lados', l: bd - 2 * e, a: v.almenaAlto, q: 2, e: 'DDDD' })
        const diente = clamp(rd(bw / 7), 40, 90)
        notes.push(`Almenas: dientes de ${diente} mm de ancho y ${rd(v.almenaAlto / 2)} mm de hondo, uno sí y uno no.`)
      }
      if (v.techo === 1) {
        // Pirámide de 4 triángulos; cada par sale de un rectángulo de 1.5 × la base por la altura inclinada.
        const tw = v.almenas === 1 ? bw - 2 * e - 2 * v.vuelo : W, td = v.almenas === 1 ? bd - 2 * e - 2 * v.vuelo : D
        const sf = rd(Math.hypot(v.techoAlto, td / 2)), ss = rd(Math.hypot(v.techoAlto, tw / 2))
        out.push({ n: `Triángulos del techo frente y atrás (2 de ${tw} de base × ${sf} de alto)`, l: Math.max(rd(1.5 * tw), sf), a: Math.min(rd(1.5 * tw), sf), q: 1, e: '----' }, { n: `Triángulos del techo lados (2 de ${td} de base × ${ss} de alto)`, l: Math.max(rd(1.5 * td), ss), a: Math.min(rd(1.5 * td), ss), q: 1, e: '----' })
        notes.push('Techo: corta los cantos de los triángulos a bisel para que cierren en el pico, o pégalos a tope y resana.')
      }
      return { pieces: out, hw, puertas, cajones: 0, notes }
    },
  },
  {
    key: 'ropero_infantil', name: 'Ropero infantil abierto (cajones, nicho y tubo, con patas)', group: 'Clósets y roperos', fondo: 'sobrepuesto', piso: true, apoyo: 'madera',
    fields: [
      f('ancho', 'Ancho', 1200, 700, 1800), f('alto', 'Alto total (con patas)', 1450, 900, 2000), f('fondo', 'Fondo', 450, 350, 600),
      f('colIzq', 'Ancho de la columna de cajones', 550, 350, 900), { ...f('cajones', 'Cajones', 3, 0, 6), count: true }, f('altoCajon', 'Alto de cada cajón', 230, 120, 350),
      { k: 'tubo', label: 'Tubo para colgar', def: 1, choices: [[1, 'Sí'], [0, 'No']] }, { ...f('repisasDer', 'Repisas del lado del tubo', 1, 0, 4), count: true }, { ...f('puertasDer', 'Puertas del lado del tubo (0 = abierto)', 0, 0, 2), count: true },
      { k: 'tapa', label: 'Tapa de arriba', def: 2, choices: [[2, 'Igual que la de abajo, a todo lo ancho'], [1, 'Sobresale 1 cm por lado'], [0, 'No lleva']] },
    ],
    tips: ['Lo de arriba de los cajones queda como nicho abierto para canastas.', 'El tubo va a 5 cm del techo; la repisa del lado del tubo se pone a unos 35 cm del piso del mueble.', 'Las patas de madera se cobran en «Apoyo»; cámbialo a lo normal si va al piso.'],
    presets: [{ name: 'Como la foto: 120 × 145 × 45, 3 cajones', v: { ancho: 1200, alto: 1450, fondo: 450, cajones: 3, tubo: 1, repisasDer: 1, puertasDer: 0 } }, { name: 'Con puertas del lado del tubo', v: { puertasDer: 2 } }, { name: '4 cajones sin nicho', v: { cajones: 4, altoCajon: 280 } }],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const patas = (o.apoyo ?? 'normal') === 'madera' ? o.patas ?? PATA_NORMAL : 0
      // 2 = arriba y abajo iguales, a todo lo ancho, y los costados entre las dos. Lo guardado trae 1 y sale como siempre.
      // La tapa al ras es de lo nuevo: en lo ya cotizado sobresale como siempre.
      const ras = v.tapa === 2 && porReglas(o), tapa = v.tapa > 0
      const Hc = H - patas - (tapa ? e : 0)
      const Wi = W - 2 * e
      const Lc = Math.min(v.colIzq - e, Wi - 300), Rc = Wi - Lc - e
      const out: BPiece[] = [{ n: 'Lateral', l: ras ? Hc - e : Hc, a: D, q: 2, e: 'D---' }, { n: 'Base', l: ras ? W : Wi, a: D, q: 1, e: ras ? 'D-DD' : 'D---' }, { n: 'División', l: Hc - (ras ? 1 : 2) * e, a: D - 22, q: 1, e: 'D---' }]
      out.push(tapa ? { n: 'Tapa de arriba', l: ras ? W : W + 20, a: D + 10, q: 1, e: 'GGGG' } : { n: 'Techo', l: Wi, a: D, q: 1, e: 'D---' })
      const hw = noHw()
      const notes: string[] = []
      const nc = int(v.cajones)
      const zona = nc * (v.altoCajon + 4)
      const nicho = Hc - 2 * e - zona - e
      if (nc && nicho > 150) { out.push({ n: 'Repisa sobre los cajones', l: Lc, a: D - 22, q: 1, e: 'D---' }); notes.push(`Nicho abierto arriba de los cajones: ${Lc} × ${nicho} mm.`) }
      if (nc) drawers(nc, { wh: Lc, dint: D - (o.fondo === 'ninguno' ? 0 : 22), tapaW: Lc - 4, tapaH: v.altoCajon, e, holg: v.__holg, hw, out })
      const r = int(v.repisasDer)
      if (r) out.push({ n: 'Repisa del lado del tubo', l: Rc, a: D - 22, q: r, e: 'D---' })
      if (v.tubo === 1) { hw.tubo += Rc / 1000; hw.sop += 2 }
      const np = int(v.puertasDer)
      const puertas = doors(out, hw, np, Hc - 2 * e - 4, fl((Rc - 4 - 3 * (np - 1)) / Math.max(1, np)))
      backPanel(out, Hc, W, o.fondo)
      const y0 = (tapa ? e : 0) + e, piso = H - patas - e, dentro = piso - y0
      const front = fClip([
        ...fOpen(e, y0, Lc, dentro - zona - (nc && nicho > 150 ? e : 0)), ...fDrawersOf(e, piso - zona + 2, Lc, nc, Lc - 4, v.altoCajon, 4),
        ...(np ? fDoorsOf(2 * e + Lc + 2, y0 + 2, Rc - 4, np, fl((Rc - 4 - 3 * (np - 1)) / np), dentro - 4) : fOpen(2 * e + Lc, y0, Rc, dentro, r)),
        // Con su alto dicho, las patas se dibujan aparte: el frente es solo el cuerpo.
        ...(patas && !o.patas ? fOpen(80, H - patas, W - 160, patas) : []),
      ], W, o.patas ? H - patas : H)
      return { pieces: out, hw, puertas, cajones: nc, notes, front }
    },
  },
  {
    key: 'cama_baja', name: 'Cama baja con cajones', group: 'Infantiles', fondo: 'sobrepuesto', piso: true,
    fields: [{ k: 'colchon', label: 'Colchón', def: 1, choices: [[1, 'Individual 90 × 190'], [2, 'Individual chico 80 × 190'], [3, 'Matrimonial 135 × 190']] }, f('cajones', 'Cajones abajo', 3, 0, 6), { k: 'cabecera', label: 'Cabecera y piecera', def: 1, choices: [[1, 'Sí'], [0, 'No']] }],
    tips: ['Cajones con corredera de 45 por el lado libre de la cama.', 'Con 6 cajones van 3 por lado (cama individual con cajones del Tomo I).'],
    dims: (v) => { const m = KID_MATTRESS[int(v.colchon)] ?? KID_MATTRESS[1]; return [m.l + 64, 450, m.a + 60] },
    build: (v, o) => lowBed(v, o, 450),
  },
  {
    key: 'cama_sofa', name: 'Cama sofá', group: 'Infantiles', fondo: 'sobrepuesto', piso: true,
    fields: [{ k: 'colchon', label: 'Colchón', def: 1, choices: [[1, 'Individual 90 × 190'], [2, 'Individual chico 80 × 190']] }, f('cajones', 'Cajones abajo', 2, 0, 4), f('respaldo', 'Alto del respaldo', 400, 250, 600)],
    tips: ['De día es sillón: el respaldo va a lo largo y los brazos en las cabeceras.'],
    dims: (v) => { const m = KID_MATTRESS[int(v.colchon)] ?? KID_MATTRESS[1]; return [m.l + 64, 450 + v.respaldo, m.a + 60] },
    build: (v, o) => {
      const b = lowBed({ ...v, cabecera: 0 }, o, 450 + v.respaldo)
      const m = KID_MATTRESS[int(v.colchon)] ?? KID_MATTRESS[1]
      b.pieces.push({ n: 'Respaldo', l: m.l + 64, a: v.respaldo, q: 1, e: 'GGGG' }, { n: 'Brazo', l: m.a + 60, a: 450 + v.respaldo - 100, q: 2, e: 'GGGG' })
      return b
    },
  },
  {
    key: 'litera', name: 'Litera', group: 'Infantiles', fondo: 'sobrepuesto', piso: true,
    fields: [{ k: 'colchon', label: 'Colchón', def: 1, choices: [[1, 'Individual 90 × 190'], [2, 'Individual chico 80 × 190']] }, f('alto', 'Alto total', 1600, 1400, 1900), { ...f('peldanos', 'Peldaños de la escalera', 4, 3, 6), count: true }],
    tips: ['Deja 75 a 80 cm entre la cama de abajo y la de arriba para sentarse.', 'La baranda de arriba va mínimo 30 cm sobre el colchón.'],
    dims: (v) => { const m = KID_MATTRESS[int(v.colchon)] ?? KID_MATTRESS[1]; return [m.a + 100, v.alto, m.l + 200] },
    build: (v) => {
      const m = KID_MATTRESS[int(v.colchon)] ?? KID_MATTRESS[1]
      const L = m.l + 64
      const A = m.a + 100
      const out: BPiece[] = [
        { n: 'Base de cama', l: L, a: A, q: 2, e: 'DDDD' }, { n: 'Lateral de cama de abajo', l: L, a: 250, q: 2, e: 'GG--' }, { n: 'Baranda de arriba', l: L, a: 450, q: 2, e: 'GG--' },
        { n: 'Cabecera y piecera', l: v.alto, a: A, q: 2, e: 'GGGG' }, { n: 'Larguero de escalera', l: v.alto - 300, a: 80, q: 2, e: 'DDDD' }, { n: 'Peldaño', l: 400, a: 80, q: Math.max(3, int(v.peldanos)), e: 'DD--' },
      ]
      return { pieces: out, hw: noHw(), puertas: 0, cajones: 0, notes: ['Revisa que la escalera quede firme: atorníllala a la cabecera en tres puntos.'] }
    },
  },
  {
    key: 'puerta_mueble', name: 'Puertas sueltas de mueble', group: 'Puertas', fondo: 'sobrepuesto',
    fields: [f('ancho', 'Ancho de cada puerta', 450, 150, 1200), f('alto', 'Alto de cada puerta', 700, 150, 2400), f('cantidad', 'Cantidad', 2, 1, 20), { k: 'arriba', label: 'Abren hacia arriba (con pistón)', def: 0, choices: [[0, 'No'], [1, 'Sí']] }],
    tips: ['Para cambiar frentes de una cocina vieja: mide el hueco y descuenta 3 mm por lado.'],
    dims: (v) => [v.ancho, v.alto, 0],
    build: (v) => {
      const c = Math.max(1, int(v.cantidad))
      const hw = noHw()
      const out: BPiece[] = []
      const puertas = doors(out, hw, c, v.alto, v.ancho)
      if (v.arriba) {
        hw.bis = 2 * c
        hw.piston = 2 * c
      }
      return { pieces: out, hw, puertas, cajones: 0, notes: [] }
    },
  },
  {
    key: 'caja_libre', name: 'Mueble a la medida (caja libre)', group: 'Personalizados', fondo: 'embutido', piso: true,
    fields: [f('ancho', 'Ancho', 800, 200, 2400), f('alto', 'Alto', 900, 200, 2400), f('fondo', 'Fondo', 450, 150, 700), f('repisas', 'Repisas', 1, 0, 10), f('puertas', 'Puertas', 2, 0, 6), f('cajones', 'Cajones abajo', 0, 0, 6), f('divisiones', 'Divisiones verticales', 0, 0, 4)],
    tips: ['Para lo que no está en la lista: arma la caja y ajusta las piezas en SketchCut si hace falta.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base y techo', l: Wi, a: D, q: 2, e: 'D---' }]
      const d = int(v.divisiones)
      if (d) out.push({ n: 'División vertical', l: H - 2 * e, a: D - 22, q: d, e: 'D---' })
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: rd((Wi - d * e) / (d + 1)), a: D - 22, q: r * (d + 1), e: 'D---' })
      const hw = noHw()
      const nc = int(v.cajones)
      // Con divisiones, los cajones se reparten hueco por hueco para que ninguno cruce una división.
      const porHueco = !!o.tv && d > 0 && nc > 0
      const filas = porHueco ? Math.ceil(nc / (d + 1)) : nc
      if (porHueco) {
        const bays = d + 1
        for (let b = 0; b < bays; b++) {
          const k = fl(nc / bays) + (b < nc % bays ? 1 : 0)
          if (k) drawers(k, { wh: fl((Wi - d * e) / bays), dint: D - (o.fondo === 'embutido' ? 22 : 0), tapaW: fl((W - 6 - 3 * d) / bays), tapaH: fl((filas * 183) / k) - 3, e, holg: v.__holg, hw, out })
        }
      } else if (nc) drawers(nc, { wh: Wi, dint: D - (o.fondo === 'embutido' ? 22 : 0), tapaW: W - 6, tapaH: 180, e, holg: v.__holg, hw, out })
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, Math.max(150, H - 6 - filas * 183), doorWidth(W, n))
      backPanel(out, H, W, o.fondo)
      return { pieces: out, hw, puertas, cajones: nc, notes: porHueco ? [`Los cajones van repartidos entre las divisiones: ${filas === 1 ? 'uno' : `hasta ${filas}`} por hueco${nc < d + 1 ? `; ${d + 1 - nc === 1 ? 'un hueco queda' : `${d + 1 - nc} huecos quedan`} sin cajón` : ''}.`] : [] }
    },
  },
  {
    key: 'planchador', name: 'Planchador', group: 'Personalizados', fondo: 'sobrepuesto',
    fields: [f('ancho', 'Ancho', 800, 500, 1200), f('alto', 'Alto', 930, 700, 1100), f('fondo', 'Fondo', 360, 300, 450), f('repisas', 'Repisas', 1, 0, 3)],
    tips: ['Lleva ruedas, tubo ovalado para colgar la ropa planchada y porta-planchador a un costado.'],
    presets: [{ name: '930 × 800 × 360', v: { alto: 930, ancho: 800, fondo: 360 } }, { name: '950 × 650 × 380', v: { alto: 950, ancho: 650, fondo: 380 } }],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Lateral', l: H - e, a: D, q: 2, e: 'D-DD' }, { n: 'Techo', l: W, a: D, q: 1, e: 'GGGG' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' }, { n: 'Porta-planchador', l: 400, a: 120, q: 1, e: 'DDDD' }]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - 20, q: r, e: 'D---' })
      return { pieces: out, hw: { ...noHw(), tubo: Math.max(0, Wi) / 1000, sop: 2 }, puertas: 0, cajones: 0, notes: ['Ruedas: elige «Ruedas» en Apoyo.'] }
    },
  },
  {
    key: 'lavabo', name: 'Mueble de lavabo sencillo', group: 'Baños', fondo: 'embutido', cubierta: true,
    fields: [f('ancho', 'Ancho', 600, 400, 1200), f('alto', 'Alto de la caja', 550, 400, 900), f('fondo', 'Fondo', 450, 300, 600), f('puertas', 'Puertas', 2, 0, 3)],
    tips: ['Sin repisa ni fondo para la tubería; usa tablero resistente a la humedad.', 'La cubierta o el lavabo de sobreponer se cortan a plantilla.'],
    dims: WHD,
    build: (v, o) => kitchenBase(v, o, { repisas: false, fondo: false }),
  },
  // ——— Baños ———
  {
    key: 'botiquin', name: 'Botiquín / gabinete con espejo', group: 'Baños', fondo: 'sobrepuesto',
    fields: [f('ancho', 'Ancho', 600, 300, 1200), f('alto', 'Alto', 700, 400, 1000), f('fondo', 'Fondo', 150, 100, 250), f('repisas', 'Repisas', 2, 0, 5), f('puertas', 'Puertas (con espejo)', 2, 1, 3)],
    tips: ['Va colgado: dos colgadores arriba.', 'El espejo de 3 mm va pegado a cada puerta; pídelo 4 mm más chico que la puerta.'],
    presets: [[600, 700, 150], [800, 700, 150], [450, 600, 130]].map(([ancho, alto, fondo]) => ({ name: `${ancho} × ${alto}`, v: { ancho, alto, fondo } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base y techo', l: Wi, a: D, q: 2, e: 'D---' }]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - 20, q: r, e: 'D---' })
      const hw = noHw()
      const n = Math.max(1, int(v.puertas))
      const puertas = doors(out, hw, n, H - 6, doorWidth(W, n), 'Puerta (lleva espejo)')
      hw.sop += 2
      backPanel(out, H, W, o.fondo)
      const front: FrontPart[] = fDoors(0, 0, W, H, n)
      return { pieces: out, hw, puertas, cajones: 0, notes: ['Espejo de 3 mm pegado a las puertas: ya va sumado al precio; pídelo al vidriero 4 mm más chico que cada puerta.'], front, extras: [{ name: 'Espejo de 3 mm', qty: Math.max(0.1, Math.ceil((W * H) / 1e4) / 100), unit: 'm²', price: 'espejoM2' }] }
    },
  },
  {
    key: 'columna_bano', name: 'Columna / torre de baño', group: 'Baños', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 350, 250, 600), f('alto', 'Alto', 1700, 900, 2200), f('fondo', 'Fondo', 300, 200, 450), f('repisas', 'Repisas', 4, 0, 8), f('puertas', 'Puertas (una sobre otra)', 2, 0, 3), f('cajones', 'Cajones abajo', 0, 0, 3)],
    tips: ['En baño usa melamina resistente a la humedad y sella los cantos de abajo.', 'Zoclo de 80 para que el agua del piso no toque la base.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base y techo', l: Wi, a: D, q: 2, e: 'D---' }, { n: 'Zoclo', l: Wi, a: 80, q: 1, e: 'D---' }]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - 20, q: r, e: 'D---' })
      const hw = noHw()
      const nc = int(v.cajones)
      drawers(nc, { wh: Wi, dint: D, tapaW: W - 6, tapaH: 180, e, holg: v.__holg, hw, out })
      const n = int(v.puertas)
      if (n) {
        const alto = fl((H - 80 - 6 - nc * 183) / n) - 3
        out.push({ n: 'Puerta', l: Math.max(200, alto), a: W - 6, q: n, e: 'GGGG' })
        hw.bis += n * hingesFor(alto)
        hw.jal += n
      }
      backPanel(out, H - 80, W, o.fondo)
      const front: FrontPart[] = [...(n ? Array.from({ length: n }, (_, i) => fDoors(0, (i * (H - 80 - nc * 183)) / n, W, (H - 80 - nc * 183) / n - 3, 1)).flat() : fOpen(e, e, Wi, H - 80 - nc * 183 - 2 * e, r)), ...fDrawers(0, H - 80 - nc * 183, W, nc * 183, nc)]
      return { pieces: out, hw, puertas: n, cajones: nc, notes: [], front }
    },
  },
  {
    key: 'sobre_wc', name: 'Mueble sobre WC o lavadora', group: 'Baños', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 650, 500, 1600), f('alto', 'Alto total', 1800, 1400, 2300), f('fondo', 'Fondo', 250, 180, 450), f('gabinete', 'Alto del gabinete de arriba', 700, 400, 1000), f('repisas', 'Repisas', 2, 0, 4), f('puertas', 'Puertas', 2, 0, 4)],
    tips: ['Abajo queda libre para el WC o la lavadora: revisa que el hueco libre sea más alto que el tanque o la tapa abierta.', 'Dos amarres atrás lo dejan firme; fíjalo también a la pared.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const G = Math.min(v.gabinete, H - 600)
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Lateral (hasta el piso)', l: H, a: D, q: 2, e: 'D-D-' }, { n: 'Techo y base del gabinete', l: Wi, a: D, q: 2, e: 'D---' }, { n: 'Amarre trasero', l: Wi, a: 100, q: 2, e: '----' }]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - 20, q: r, e: 'D---' })
      const hw = noHw()
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, G - 6, doorWidth(W, n))
      backPanel(out, G, W, o.fondo)
      const front: FrontPart[] = [...(n ? fDoors(0, 0, W, G, n) : fOpen(e, e, Wi, G - 2 * e, r)), ...fOpen(e, G, Wi, H - G)]
      return { pieces: out, hw, puertas, cajones: 0, notes: [`Hueco libre abajo: ${rd(H - G)} mm de alto.`], front }
    },
  },
  {
    key: 'vanity', name: 'Vanity de baño al piso', group: 'Baños', fondo: 'ninguno', cubierta: true, piso: true,
    fields: [f('ancho', 'Ancho', 800, 400, 1800), f('alto', 'Alto de la caja (sin cubierta)', 800, 600, 900), f('fondo', 'Fondo', 480, 300, 600), f('puertas', 'Puertas', 2, 0, 4), f('cajones', 'Cajones (columna a un lado)', 0, 0, 4), f('repisas', 'Repisas', 1, 0, 2), f('espejo', 'Alto del espejo de arriba (0 = sin espejo)', 700, 0, 1200)],
    tips: ['En baño usa melamina resistente a la humedad y sella los cantos de abajo.', 'Con la cubierta queda a unos 85 cm; con lavabo de sobreponer baja la caja a 70–75.', 'Sin puertas y con cajones, los cajones ocupan todo el ancho.'],
    presets: [[600, 800, 450, 2, 0], [800, 800, 480, 2, 0], [1000, 800, 480, 2, 3], [1200, 800, 500, 2, 3]].map(([ancho, alto, fondo, puertas, cajones]) => ({ name: `${ancho / 10} cm${cajones ? ' con cajones' : ''}`, v: { ancho, alto, fondo, puertas, cajones } })),
    dims: WHD,
    build: (v, o) => vanityBox(v, o, 100),
  },
  {
    key: 'vanity_flotado', name: 'Vanity flotado', group: 'Baños', fondo: 'ninguno', cubierta: true,
    fields: [f('ancho', 'Ancho', 900, 400, 1800), f('alto', 'Alto de la caja', 450, 300, 650), f('fondo', 'Fondo', 460, 300, 600), f('puertas', 'Puertas', 0, 0, 4), f('cajones', 'Cajones', 2, 0, 3), f('repisas', 'Repisas', 0, 0, 1), f('espejo', 'Alto del espejo de arriba (0 = sin espejo)', 700, 0, 1200)],
    tips: ['Cuélgalo con la cubierta a unos 85 cm del piso (caja a 35–40 cm del piso).', 'Sin puertas, los cajones van a todo lo ancho y el de arriba en «U» para el sifón.', 'Usa correderas de extensión total y melamina resistente a la humedad.'],
    presets: [[600, 450, 450, 0, 1], [800, 450, 460, 0, 2], [1000, 450, 460, 0, 2], [1200, 500, 480, 0, 2]].map(([ancho, alto, fondo, puertas, cajones]) => ({ name: `${ancho / 10} cm, ${cajones} ${cajones === 1 ? 'cajón' : 'cajones'}`, v: { ancho, alto, fondo, puertas, cajones } })),
    dims: WHD,
    build: (v, o) => vanityBox(v, o, 0),
  },
  {
    key: 'vanity_doble', name: 'Vanity doble (dos lavabos)', group: 'Baños', fondo: 'ninguno', cubierta: true, piso: true,
    fields: [f('ancho', 'Ancho', 1500, 1200, 2400), f('alto', 'Alto de la caja (sin cubierta)', 800, 600, 900), f('fondo', 'Fondo', 500, 350, 600), f('puertas', 'Puertas por lado', 2, 1, 2), f('cajones', 'Cajones al centro', 3, 0, 4), f('repisas', 'Repisas por lado', 1, 0, 2), f('espejo', 'Alto del espejo de arriba (0 = sin espejo)', 700, 0, 1200)],
    tips: ['Cada lavabo queda centrado en su lado; los cajones del centro no estorban la tubería.', 'Deja unos 75 cm entre centros de lavabo para que quepan dos personas.', 'De más de 1.80 m ármalo en dos cuerpos para poder meterlo al baño.'],
    presets: [[1200, 2], [1500, 3], [1800, 3]].map(([ancho, cajones]) => ({ name: `${ancho / 10} cm`, v: { ancho, cajones } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const Hc = H - 100
      const hw = noHw()
      const nc = int(v.cajones)
      const n = clamp(int(v.puertas), 1, 2)
      const colW = nc ? clamp(rd(W * 0.25), 300, 500) : 0
      const side = (W - colW) / 2
      const out: BPiece[] = [
        { n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' }, { n: 'Amarre de arriba', l: Wi, a: 100, q: 2, e: 'D---' },
        { n: 'Trasera para fijar a la pared', l: Wi, a: 120, q: 1, e: '----' }, { n: 'Zoclo', l: Wi, a: 100, q: 1, e: 'D---' },
        { n: 'División', l: Hc - e, a: D - 20, q: nc ? 2 : 1, e: 'D---' },
      ]
      drawers(nc, { wh: colW - 2 * e, dint: D, tapaW: colW - 5, tapaH: nc ? fl((Hc - 6) / nc) - 3 : 0, e, holg: v.__holg, hw, out })
      const puertas = doors(out, hw, 2 * n, Hc - 6, doorWidth(side, n))
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa (con saque para el sifón)', l: !o.tv ? rd(side - 2 * e) : nc ? fl(side - e) : fl((Wi - e) / 2), a: D - 60, q: 2 * r, e: 'D---' })
      const front: FrontPart[] = [...fDoors(0, 0, side, Hc, n), ...fDrawers(side, 0, colW, Hc, nc), ...fDoors(side + colW, 0, side, Hc, n)]
      const notes = ['No lleva fondo para que pase la tubería de los dos lavabos.', `Centro de cada lavabo: a ${rd(side / 2)} mm de cada orilla.`]
      const extras = vanityMirror(v, o, out, notes)
      return { pieces: out, hw, puertas, cajones: nc, notes, front, extras }
    },
  },
  {
    key: 'cubierta_lavabo', name: 'Cubierta flotada para lavabo', group: 'Baños', fondo: 'ninguno',
    fields: [f('ancho', 'Ancho', 1000, 500, 2200), f('alto', 'Grueso que se ve', 120, 80, 300), f('fondo', 'Fondo', 480, 350, 600)],
    tips: ['Es un cajón hueco que parece una tabla gruesa: encima va el lavabo de sobreponer.', 'Se cuelga con ménsulas ocultas o ángulo de fierro atornillado al muro (una cada 40–50 cm).', 'Sella muy bien la tapa (formaica, barniz marino o resina): es lo que más agua recibe.'],
    presets: [[800, 120, 450], [1000, 120, 480], [1200, 150, 500]].map(([ancho, alto, fondo]) => ({ name: `${ancho / 10} cm`, v: { ancho, alto, fondo } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const h = Math.max(30, H - 2 * e)
      const out: BPiece[] = [
        { n: 'Tapa', l: W, a: D, q: 1, e: 'GGGG' }, { n: 'Base', l: W, a: D, q: 1, e: 'D-DD' },
        { n: 'Frente', l: W, a: h, q: 1, e: 'D---' }, { n: 'Trasera', l: W - 2 * e, a: h, q: 1, e: '----' },
        { n: 'Costado y costilla', l: D - e, a: h, q: 2 + Math.max(1, fl(W / 450) - 1), e: 'D---' },
      ]
      return { pieces: out, hw: noHw(), puertas: 0, cajones: 0, notes: ['Haz el saque para el céspol antes de armar: márcalo con el lavabo presentado.', 'Las ménsulas o el ángulo no van incluidos: súmalos como extra.'], front: [{ x: 0, y: 0, w: W, h: H, kind: 'drawer', liso: true }] }
    },
  },
  {
    key: 'vanity_maquillaje', name: 'Vanity de maquillaje con espejo', group: 'Recámaras y burós', fondo: 'ninguno', piso: true,
    fields: [f('ancho', 'Ancho', 1000, 700, 1600), f('alto', 'Alto de la mesa', 760, 700, 850), f('fondo', 'Fondo', 450, 350, 550), f('cajones', 'Cajones (columna a un lado)', 3, 0, 4), f('espejo', 'Alto del respaldo con espejo', 700, 0, 1000)],
    tips: ['El respaldo va atornillado por detrás a la mesa y fijado a la pared.', 'El espejo y la tira LED ya van sumados; si quieres focos tipo camerino, cámbialos por el kit de focos.', 'Deja 60 cm libres para las piernas y el banco.'],
    presets: [[800, 2], [1000, 3], [1200, 3]].map(([ancho, cajones]) => ({ name: `${ancho / 10} cm`, v: { ancho, cajones } })),
    dims: (v) => [v.ancho, v.alto + Math.max(0, v.espejo), v.fondo],
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const E = Math.max(0, v.espejo || 0)
      const Wi = W - 2 * e
      const hw = noHw()
      const nc = int(v.cajones)
      const colW = nc ? clamp(rd(W * 0.35), 300, 400) : 0
      const band = H - e - 80
      const out: BPiece[] = [{ n: 'Cubierta', l: W, a: D, q: 1, e: 'GGGG' }, { n: 'Costado', l: H - e, a: D, q: 2, e: 'D-D-' }, { n: 'Faldón trasero', l: Wi, a: 300, q: 1, e: 'D---' }]
      if (nc) {
        out.push({ n: 'División', l: H - e, a: D, q: 1, e: 'D-D-' }, { n: 'Amarre de la cajonera', l: colW - 2 * e, a: 80, q: 2, e: 'D---' })
        drawers(nc, { wh: colW - 2 * e, dint: D, tapaW: colW - 5, tapaH: fl((band - 6) / nc) - 3, e, holg: v.__holg, hw, out })
      }
      const extras: Extra[] = []
      if (E >= 200) {
        out.push({ n: 'Respaldo del espejo', l: W, a: E, q: 1, e: 'GGGG' })
        const ledM = Math.ceil((2 * (W + E)) / 100) / 10
        extras.push({ name: 'Espejo de 3 mm', qty: Math.max(0.1, Math.ceil(((W - 160) * (E - 160)) / 1e4) / 100), unit: 'm²', price: 'espejoM2' }, { name: 'Tira LED alrededor del espejo', qty: ledM, unit: 'metros', price: 'ledML', hours: 'hLed' }, { name: 'Fuente para LED', qty: 1, unit: 'piezas', price: 'ledFuente' })
      }
      const front: FrontPart[] = [...(E >= 200 ? fDoors(0, 0, W, E, 1, true) : []), ...fOpen(e, (E >= 200 ? E : 0) + e, W - colW - 2 * e, H - 2 * e), ...fDrawers(W - colW, (E >= 200 ? E : 0) + e, colW, band, nc)]
      return { pieces: out, hw, puertas: 0, cajones: nc, notes: E >= 200 ? ['Espejo 8 cm más chico por lado que el respaldo, para que la luz quede alrededor.'] : [], extras, front }
    },
  },
  // ——— Oficina ———
  {
    key: 'escritorio_L', name: 'Escritorio en L', group: 'Oficina', fondo: 'ninguno',
    fields: [f('ancho', 'Largo principal', 1500, 1000, 2400), f('retorno', 'Largo del retorno', 1200, 800, 2000), f('alto', 'Alto total', 750, 650, 900), f('fondo', 'Fondo', 550, 400, 800), f('cajones', 'Cajones (cajonera de 40 cm)', 3, 0, 4)],
    tips: ['El retorno se arma aparte y se une por debajo con placas: así pasa por la puerta.', 'Los faldones de 30 cm tapan las piernas y quitan el bamboleo.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const R = Math.max(D + 300, v.retorno)
      const out: BPiece[] = [
        { n: 'Tablero principal', l: W, a: D, q: 1, e: 'GGGG' }, { n: 'Tablero del retorno', l: R - D, a: D, q: 1, e: 'GGGG' },
        { n: 'Pata lateral', l: H - e, a: D - 20, q: 3, e: 'D-D-' }, { n: 'Faldón principal', l: W - 2 * e, a: 300, q: 1, e: 'D---' }, { n: 'Faldón del retorno', l: R - D - e, a: 300, q: 1, e: 'D---' },
      ]
      const hw = noHw()
      const nc = int(v.cajones)
      if (nc) {
        out.push({ n: 'División de cajonera', l: H - e, a: D - 20, q: 1, e: 'D---' })
        drawers(nc, { wh: 400, dint: D - 20, tapaW: 396, tapaH: clamp(fl((H - e - 150 - 3 * (nc - 1)) / nc), 100, 250), e, holg: v.__holg, hw, out })
      }
      hw.pata += 6
      const tapaH = nc ? clamp(fl((H - e - 150 - 3 * (nc - 1)) / nc), 100, 250) : 0, zona = nc * (tapaH + 3)
      const front: FrontPart[] = nc ? [...fDrawersOf(e, e + 2, 400, nc, 396, tapaH), ...fOpen(e, e + zona, 400, H - e - zona), ...fOpen(2 * e + 400, e, W - 3 * e - 400, H - e)] : fOpen(e, e, W - 2 * e, H - e)
      return { pieces: out, hw, puertas: 0, cajones: nc, notes: ['Une los dos tableros por debajo con 2 placas rectas o con minifix.'], front }
    },
  },
  {
    key: 'archivero', name: 'Archivero', group: 'Oficina', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 470, 400, 900), f('alto', 'Alto', 1300, 600, 1400), f('fondo', 'Fondo', 600, 450, 650), f('cajones', 'Cajones', 4, 2, 4)],
    tips: ['Para carpetas colgantes el cajón ocupa unos 30 cm de alto libre: usa corredera de extensión total.', 'Con 4 cajones llenos pesa: fíjalo a la pared para que no se vaya de frente.'],
    presets: [[470, 700, 600, 2], [470, 1000, 600, 3], [470, 1300, 600, 4]].map(([ancho, alto, fondo, cajones]) => ({ name: `${cajones} cajones`, v: { ancho, alto, fondo, cajones } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Lateral', l: H - e, a: D, q: 2, e: 'D---' }, { n: 'Techo', l: W, a: D, q: 1, e: 'GGGG' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' }, { n: 'Zoclo', l: Wi, a: 80, q: 1, e: 'D---' }]
      const hw = noHw()
      const nc = Math.max(1, int(v.cajones))
      drawers(nc, { wh: Wi, dint: D, tapaW: W - 6, tapaH: fl((H - 80 - e - 4) / nc) - 3, e, holg: v.__holg, hw, out })
      backPanel(out, H - 80, W, o.fondo)
      const front: FrontPart[] = fDrawers(0, e, W, H - 80 - e, nc)
      return { pieces: out, hw, puertas: 0, cajones: nc, notes: ['Riel para carpetas colgantes y chapa: se compran aparte.'], front }
    },
  },
  {
    key: 'credenza', name: 'Credenza / librero bajo', group: 'Oficina', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 1600, 800, 2400), f('alto', 'Alto', 750, 500, 1100), f('fondo', 'Fondo', 420, 300, 600), f('divisiones', 'Divisiones verticales', 1, 0, 3), f('repisas', 'Repisas por sección', 1, 0, 3), f('puertas', 'Puertas', 4, 0, 6)],
    tips: ['Cubierta de una pieza con canto grueso; debajo, la caja con zoclo de 80.', 'Sin puertas queda como librero bajo.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const z = o.patas ? 0 : 80
      const out: BPiece[] = [{ n: 'Lateral', l: H - e, a: D, q: 2, e: 'D---' }, { n: 'Cubierta', l: W, a: D + 20, q: 1, e: 'GGGG' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' }, zocloAmarre(Wi, 80, o.patas)]
      const d = int(v.divisiones)
      if (d) out.push({ n: 'División vertical', l: H - 2 * e - z, a: D - 22, q: d, e: 'D---' })
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: rd((Wi - d * e) / (d + 1)), a: D - 22, q: r * (d + 1), e: 'D---' })
      const hw = noHw()
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, H - z - e - 4, doorWidth(W, n))
      backPanel(out, H - z, W, o.fondo)
      const front: FrontPart[] = n ? fDoors(0, e, W, H - z - e, n) : fOpenCols(e, e, Wi, H - z - 2 * e, d + 1, r, e)
      return { pieces: out, hw, puertas, cajones: 0, notes: [], front }
    },
  },
  {
    key: 'mesa_juntas', name: 'Mesa de juntas', group: 'Oficina', fondo: 'ninguno', piso: true,
    fields: [f('ancho', 'Largo', 2400, 1400, 3600), f('alto', 'Alto', 750, 700, 800), f('fondo', 'Ancho de la mesa', 1100, 800, 1200)],
    tips: ['Más de 2.44 m de largo: la cubierta va en dos partes unidas al centro.', 'Calcula 60 cm de orilla por persona.'],
    presets: [[1800, 900], [2400, 1100], [3000, 1200]].map(([ancho, fondo]) => ({ name: `${Math.floor((ancho * 2 + fondo * 2) / 600)} personas · ${ancho} × ${fondo}`, v: { ancho, fondo } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: L, alto: H, fondo: D } = v
      const two = L > 2440
      const patas = two ? 3 : 2
      const out: BPiece[] = [
        two ? { n: 'Cubierta (en 2 partes)', l: rd(L / 2), a: D, q: 2, e: 'GGGG' } : { n: 'Cubierta', l: L, a: D, q: 1, e: 'GGGG' },
        { n: 'Pata de panel', l: H - e, a: D - 300, q: patas, e: 'D-D-' }, { n: 'Faldón central', l: rd((L - 600) / (patas - 1)) - e, a: 400, q: patas - 1, e: 'D---' }, { n: 'Refuerzo bajo cubierta', l: Math.min(2400, L - 200), a: 100, q: 2, e: '----' },
      ]
      const front: FrontPart[] = [...fOpen(0, e, 300 - e, H - e), ...fOpen(300, e, L - 600, H - e), ...fOpen(L - 300 + e, e, 300 - e, H - e)]
      return { pieces: out, hw: noHw(), puertas: 0, cajones: 0, notes: ['Pasacables al centro y caja de contactos: se piden aparte.'], front }
    },
  },
  {
    key: 'estacion', name: 'Estación de trabajo por puestos', group: 'Oficina', fondo: 'ninguno', piso: true,
    fields: [{ ...f('puestos', 'Puestos en fila', 2, 1, 6), count: true as const }, f('ancho', 'Ancho de cada puesto', 1200, 900, 1600), f('alto', 'Alto', 750, 700, 800), f('fondo', 'Fondo', 600, 500, 800), { k: 'mampara', label: 'Mampara al frente', def: 1, choices: [[0, 'No'], [1, 'Sí']] }],
    tips: ['Los puestos comparten la pata de en medio: sale más barato que escritorios sueltos.'],
    dims: (v) => [v.ancho * Math.max(1, int(v.puestos)), v.alto, v.fondo],
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const p = Math.max(1, int(v.puestos))
      const out: BPiece[] = [{ n: 'Tablero', l: W, a: D, q: p, e: 'GGGG' }, { n: 'Pata lateral', l: H - e, a: D - 20, q: p + 1, e: 'D-D-' }, { n: 'Faldón', l: W - e, a: 300, q: p, e: 'D---' }]
      if (v.mampara) out.push({ n: 'Mampara al frente', l: W, a: 450, q: p, e: 'GGGG' })
      const hw = noHw()
      hw.pata += 2 * (p + 1)
      const front: FrontPart[] = Array.from({ length: p }, (_, i) => fOpen(i * W + e, e, W - 2 * e, H - e)).flat()
      return { pieces: out, hw, puertas: 0, cajones: 0, notes: [], front }
    },
  },
  {
    key: 'locker', name: 'Lockers', group: 'Oficina', fondo: 'sobrepuesto', piso: true,
    fields: [{ ...f('columnas', 'Columnas', 2, 1, 4), count: true as const }, { ...f('porColumna', 'Puertas por columna', 3, 1, 5), count: true as const }, f('ancho', 'Ancho de cada columna', 300, 250, 450), f('alto', 'Alto', 1800, 900, 2000), f('fondo', 'Fondo', 400, 300, 500)],
    tips: ['Cada puerta lleva su chapa o portacandado.', 'Zoclo de 80; fíjalo a la pared.'],
    dims: (v) => [int(v.columnas) * v.ancho + (int(v.columnas) + 1) * 15, v.alto, v.fondo],
    build: (v, o) => {
      const e = o.esp
      const { ancho: cw, alto: H, fondo: D } = v
      const cols = Math.max(1, int(v.columnas))
      const per = Math.max(1, int(v.porColumna))
      const W = cols * cw + (cols + 1) * e
      const out: BPiece[] = [{ n: 'Lateral y división', l: H, a: D, q: cols + 1, e: 'D---' }, { n: 'Base, techo y repisa', l: cw, a: D - 2, q: cols * (per + 1), e: 'D---' }, { n: 'Zoclo', l: cw, a: 80, q: cols, e: 'D---' }]
      const alto = fl((H - 80 - 6) / per) - 3
      out.push({ n: 'Puerta', l: alto, a: cw + e - 4, q: cols * per, e: 'GGGG' })
      const hw = noHw()
      hw.bis += cols * per * 2
      backPanel(out, H - 80, W, o.fondo)
      const front: FrontPart[] = Array.from({ length: cols }, (_, c) => Array.from({ length: per }, (_, i) => fDoors(c * (cw + e) + 2, (i * (H - 80)) / per, cw + e - 4, (H - 80) / per - 3, 1)).flat()).flat()
      return { pieces: out, hw, puertas: cols * per, cajones: 0, notes: [`Chapas o portacandados: ${cols * per} (se compran aparte).`], front }
    },
  },
  // ——— Comedor y sala ———
  {
    key: 'mesa_comedor', name: 'Mesa de comedor', group: 'Comedor y sala', fondo: 'ninguno', piso: true,
    fields: [f('ancho', 'Largo', 1600, 800, 2400), f('alto', 'Alto', 750, 700, 800), f('fondo', 'Ancho de la mesa', 900, 700, 1200), { k: 'doble', label: 'Cubierta doble (2 tableros pegados)', def: 1, choices: [[0, 'No'], [1, 'Sí']] }],
    tips: ['Cubierta doble: se ve gruesa y no se pandea.', 'Patas de panel metidas 15 cm de cada orilla para que quepan las sillas.'],
    presets: [[1200, 800, '4 personas'], [1600, 900, '6 personas'], [2000, 1000, '8 personas']].map(([ancho, fondo, n]) => ({ name: `${n} · ${ancho} × ${fondo}`, v: { ancho: ancho as number, fondo: fondo as number } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: L, alto: H, fondo: D } = v
      const top = v.doble ? 2 : 1
      const out: BPiece[] = [
        { n: top === 2 ? 'Cubierta (2 pegadas)' : 'Cubierta', l: L, a: D, q: top, e: 'GGGG' }, { n: 'Pata de panel', l: H - e * top, a: D - 200, q: 2, e: 'D-D-' },
        { n: 'Travesaño central', l: L - 300 - 2 * e, a: 350, q: 1, e: 'D-D-' }, { n: 'Refuerzo bajo cubierta', l: L - 300, a: 100, q: 2, e: '----' },
      ]
      const front: FrontPart[] = [...fOpen(0, e * top, 150, H - e * top), ...fOpen(150 + e, e * top, L - 300 - 2 * e, H - e * top), ...fOpen(L - 150, e * top, 150, H - e * top)]
      return { pieces: out, hw: noHw(), puertas: 0, cajones: 0, notes: [], front }
    },
  },
  {
    key: 'trinchador', name: 'Trinchador / bufetera', group: 'Comedor y sala', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 1600, 900, 2400), f('alto', 'Alto', 850, 700, 1000), f('fondo', 'Fondo', 450, 350, 550), f('cajones', 'Cajones al centro', 3, 0, 5), f('puertas', 'Puertas', 2, 0, 4), f('repisas', 'Repisas por lado', 1, 0, 3)],
    tips: ['Los cajones van en una columna de 45 cm al centro; las puertas a los lados.', 'Cubierta con 20 mm de vuelo y canto grueso.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const z = o.patas ? 0 : 80
      const nc = int(v.cajones)
      const hi = H - 2 * e - z
      const out: BPiece[] = [{ n: 'Lateral', l: H - e, a: D, q: 2, e: 'D---' }, { n: 'Cubierta', l: W, a: D + 20, q: 1, e: 'GGGG' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' }, zocloAmarre(Wi, 80, o.patas)]
      const hw = noHw()
      const side = nc ? rd((Wi - 450 - 2 * e) / 2) : Wi
      if (nc) {
        out.push({ n: 'División vertical', l: hi, a: D - 22, q: 2, e: 'D---' })
        drawers(nc, { wh: 450, dint: D - 22, tapaW: 450 + e - 3, tapaH: fl((hi + e - 4) / nc) - 3, e, holg: v.__holg, hw, out })
      }
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: side, a: D - 42, q: r * (nc ? 2 : 1), e: 'D---' })
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, hi + e - 4, doorWidth(nc ? W - 450 - e : W, n))
      backPanel(out, H - z, W, o.fondo)
      const front: FrontPart[] = nc ? [...(n ? fDoors(0, e, side + e, hi + e, Math.ceil(n / 2)) : fOpen(e, e, side, hi, r)), ...fDrawers(side + e + 3, e, 450 + e - 3, hi + e, nc), ...(n > 1 ? fDoors(W - side - e, e, side + e, hi + e, Math.floor(n / 2)) : fOpen(W - side - e, e, side, hi, r))] : n ? fDoors(0, e, W, hi + e, n) : fOpen(e, e, Wi, hi, r)
      return { pieces: out, hw, puertas, cajones: nc, notes: [], front }
    },
  },
  {
    key: 'vitrina', name: 'Vitrina', group: 'Comedor y sala', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 900, 500, 1200), f('alto', 'Alto', 1900, 1200, 2300), f('fondo', 'Fondo', 400, 300, 500), f('bajo', 'Alto de la parte de abajo (cerrada)', 700, 0, 1000), f('repisas', 'Repisas arriba', 3, 0, 6), f('puertas', 'Puertas de abajo', 2, 0, 2)],
    tips: ['Arriba van puertas de vidrio con marco de aluminio o vidrio templado con bisagra de presión: se piden al vidriero.', 'Las repisas de arriba pueden ser de vidrio de 6 mm.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const z = o.patas ? 0 : 80
      const B = o.patas ? Math.max(0, Math.min(v.bajo, H - 500)) : Math.min(v.bajo, H - 500)
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base y techo', l: Wi, a: D, q: 2, e: 'D---' }]
      if (z) out.push({ n: 'Zoclo', l: Wi, a: z, q: 1, e: 'D---' })
      if (B > 0) out.push({ n: 'Entrepaño fijo', l: Wi, a: D - 22, q: 1, e: 'D---' }, { n: 'Repisa de abajo', l: Wi, a: D - 42, q: 1, e: 'D---' })
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa de arriba', l: Wi, a: D - 42, q: r, e: 'D---' })
      const hw = noHw()
      const n = B > 0 ? int(v.puertas) : 0
      const puertas = doors(out, hw, n, Math.max(200, B - z - 4), doorWidth(W, n), 'Puerta de abajo')
      backPanel(out, H - z, W, o.fondo)
      const front: FrontPart[] = [...fOpen(e, e, Wi, H - B - (B > 0 ? e : z + e), r), ...(B > z ? (n ? fDoors(0, H - B, W, B - z, n) : fOpen(e, H - B + e, Wi, B - z - 2 * e, 1)) : [])]
      return { pieces: out, hw, puertas, cajones: 0, notes: [`Puertas de vidrio de arriba: hueco de ${rd(W - 6)} × ${rd(H - B - 6)} mm. El vidrio ya va sumado al precio; el marco de aluminio pídelo con tu vidriero.`], front, extras: [{ name: 'Vidrio de 6 mm pulido', qty: Math.max(0.1, Math.ceil((W * (H - B)) / 1e4) / 100), unit: 'm²', price: 'vidrioM2' }] }
    },
  },
  {
    key: 'cantina', name: 'Cantina / bar de casa', group: 'Comedor y sala', fondo: 'ninguno', piso: true,
    fields: [f('ancho', 'Ancho', 1200, 800, 2000), f('alto', 'Alto', 1100, 1000, 1200), f('fondo', 'Fondo de la caja', 450, 350, 600), f('vuelo', 'Vuelo de la barra hacia el cliente', 250, 0, 350), f('repisas', 'Repisas', 2, 0, 4), f('puertas', 'Puertas (del lado de quien sirve)', 2, 0, 4)],
    tips: ['El frente que ve la visita es un panel liso con canto grueso; por atrás quedan repisas y puertas.', 'Para bancos altos deja 25 cm de vuelo.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [
        { n: 'Lateral', l: H - e, a: D, q: 2, e: 'D-D-' }, { n: 'Barra', l: W + 40, a: D + v.vuelo, q: 1, e: 'GGGG' }, { n: 'Frente visto', l: Math.max(Wi, H - e - 80), a: Math.min(Wi, H - e - 80), q: 1, e: 'GGGG' },
        { n: 'Base', l: Wi, a: D - e, q: 1, e: 'D---' }, { n: 'Zoclo', l: Wi, a: 80, q: 2, e: 'D---' },
      ]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - e - 20, q: r, e: 'D---' })
      const hw = noHw()
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, o.tv ? H - e - 80 - 4 : 700, doorWidth(W, n))
      const front: FrontPart[] = [] as FrontPart[]
      return { pieces: out, hw, puertas, cajones: 0, notes: ['Botellero en X o portacopas: se agregan como extra.'], front }
    },
  },
  {
    key: 'banca_baul', name: 'Banca baúl (recibidor o pie de cama)', group: 'Comedor y sala', fondo: 'ninguno', piso: true,
    fields: [f('ancho', 'Largo', 1000, 500, 1800), f('alto', 'Alto', 450, 380, 550), f('fondo', 'Fondo', 400, 300, 500)],
    tips: ['La tapa abre hacia arriba: ponle pistón o freno para que no machuque.', 'Con cojín encima sirve de asiento.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [
        { n: 'Lateral', l: H - e, a: D, q: 2, e: 'D-D-' }, { n: 'Frente y trasera', l: Wi, a: H - e - 50, q: 2, e: 'D---' },
        { n: 'Base', l: Wi, a: D - 2 * e, q: 1, e: '----' }, { n: 'Tapa', l: W, a: D + 10, q: 1, e: 'GGGG' },
      ]
      const hw = noHw()
      hw.bis += W > 1200 ? 3 : 2
      hw.piston += 2
      const front: FrontPart[] = [] as FrontPart[]
      return { pieces: out, hw, puertas: 0, cajones: 0, notes: [], front }
    },
  },
  // ——— Lavandería y entrada ———
  {
    key: 'lavanderia', name: 'Mueble de lavandería', group: 'Lavandería y entrada', fondo: 'sobrepuesto',
    fields: [f('ancho', 'Ancho', 1400, 600, 2400), f('alto', 'Alto del gabinete', 700, 400, 1000), f('fondo', 'Fondo', 350, 250, 600), f('puertas', 'Puertas', 3, 0, 5), f('repisas', 'Repisas', 1, 0, 3), { k: 'tubo', label: 'Tubo para colgar debajo', def: 1, choices: [[0, 'No'], [1, 'Sí']] }, { k: 'piso', label: 'Laterales hasta el piso', def: 0, choices: [[0, 'No, va colgado'], [1, 'Sí']] }, { ...f('total', 'Alto total', 2000, 1600, 2400), when: 'piso' }],
    tips: ['Deja 60 cm libres sobre la lavadora de carga superior para abrir la tapa.', 'Con laterales al piso no carga la pared.'],
    dims: (v) => [v.ancho, v.piso ? v.total : v.alto, v.fondo],
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: G, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: v.piso ? 'Lateral (hasta el piso)' : 'Lateral', l: v.piso ? Math.max(G, v.total) : G, a: D, q: 2, e: 'D-D-' }, { n: 'Techo y base', l: Wi, a: D, q: 2, e: 'D---' }]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - 20, q: r, e: 'D---' })
      const hw = noHw()
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, G - 6, doorWidth(W, n))
      if (v.tubo) hw.tubo += Wi / 1000
      if (v.piso) out.push({ n: 'Amarre trasero', l: Wi, a: 100, q: 1, e: '----' })
      else hw.sop += W > 1200 ? 3 : 2
      backPanel(out, G, W, o.fondo)
      const front: FrontPart[] = [...(n ? fDoors(0, 0, W, G, n) : fOpen(e, e, Wi, G - 2 * e, r)), ...(v.piso && v.total > G ? fOpen(e, G, Wi, v.total - G) : [])]
      return { pieces: out, hw, puertas, cajones: 0, notes: [], front }
    },
  },
  {
    key: 'recibidor', name: 'Recibidor con banca y perchero', group: 'Lavandería y entrada', fondo: 'ninguno', piso: true,
    fields: [f('ancho', 'Ancho', 900, 600, 1200), f('alto', 'Alto total', 1800, 1500, 2200), f('fondo', 'Fondo de la banca', 350, 300, 450), f('repisas', 'Repisas para zapatos', 1, 0, 2)],
    tips: ['Banca de 45 cm de alto, panel con ganchos y repisa arriba.', 'El panel se atornilla a la pared: ahí cargan las chamarras.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const P = H - 450
      const out: BPiece[] = [
        { n: 'Asiento', l: W, a: D, q: 1, e: 'GGGG' }, { n: 'Lateral de banca', l: 450 - e, a: D - 10, q: 2, e: 'D-D-' }, { n: 'Piso de banca', l: Wi, a: D - 10, q: 1, e: 'D---' }, { n: 'Amarre', l: Wi, a: 100, q: 1, e: '----' },
        { n: 'Panel para ganchos', l: Math.max(P, W), a: Math.min(P, W), q: 1, e: 'GGGG' }, { n: 'Repisa de arriba', l: W, a: 250, q: 1, e: 'GGGG' }, { n: 'Ménsula', l: 230, a: 200, q: 2, e: 'D-D-' },
      ]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa para zapatos', l: Wi, a: D - 30, q: r, e: 'D---' })
      const hw = noHw()
      hw.sop += 4
      const front: FrontPart[] = fOpen(e, H - 450 + e, Wi, 450 - e, r)
      return { pieces: out, hw, puertas: 0, cajones: 0, notes: ['Ganchos: 4 a 6, se compran aparte.'], front }
    },
  },
  // ——— Recámaras ———
  {
    key: 'cabecera', name: 'Cabecera de melamina', group: 'Recámaras y burós', fondo: 'ninguno',
    fields: [f('ancho', 'Ancho', 1600, 900, 2400), f('alto', 'Alto del panel', 1000, 500, 1200), { k: 'repisa', label: 'Con repisa arriba y costados', def: 0, choices: [[0, 'No, solo panel'], [1, 'Sí']] }, { ...f('fondo', 'Fondo de la repisa', 150, 100, 250), when: 'repisa' }],
    tips: ['Va colgada con soportes ocultos (cleat) a la altura del colchón.', 'Individual 100, matrimonial 140, queen 160 y king 200 cm; deja 5 cm de más por lado.'],
    presets: [[1100, 'Individual'], [1500, 'Matrimonial'], [1700, 'Queen'], [2100, 'King']].map(([ancho, n]) => ({ name: `${n} · ${ancho}`, v: { ancho: ancho as number } })),
    dims: (v) => [v.ancho, v.alto, v.repisa ? v.fondo : 0],
    build: (v, o) => {
      const { ancho: W, alto: H } = v
      const out: BPiece[] = [{ n: 'Panel de cabecera', l: W, a: H, q: 1, e: 'GGGG' }]
      if (v.repisa) out.push({ n: 'Repisa de arriba', l: W + 2 * o.esp, a: v.fondo, q: 1, e: 'GGGG' }, { n: 'Costado', l: H, a: v.fondo, q: 2, e: 'D-D-' })
      const hw = noHw()
      hw.sop += W > 1600 ? 4 : 3
      const front: FrontPart[] = [] as FrontPart[]
      return { pieces: out, hw, puertas: 0, cajones: 0, notes: [], front }
    },
  },
  {
    key: 'cajonera_alta', name: 'Cajonera alta (chiffonier)', group: 'Recámaras y burós', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 600, 400, 1000), f('alto', 'Alto', 1200, 800, 1500), f('fondo', 'Fondo', 450, 350, 550), f('porColumna', 'Cajones', 5, 3, 8), { ...f('columnas', 'Columnas de cajones', 1, 1, 2), count: true as const }, f('puertas', 'Puertas (en una sección aparte)', 0, 0, 1)],
    tips: ['Angosta y alta: fíjala a la pared para que no se voltee al abrir los cajones de arriba.'],
    dims: WHD,
    build: (v, o) => dresser(v, o, 80),
  },
  {
    key: 'closet_corredizo', name: 'Clóset con puertas corredizas', group: 'Clósets y roperos', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 1800, 1200, 2400), f('alto', 'Alto', 2300, 1800, 3000), f('fondo', 'Fondo', 600, 500, 650), f('divisiones', 'Divisiones verticales', 1, 0, 2), f('repisas', 'Repisas', 4, 0, 10), f('cajones', 'Cajones', 3, 0, 6), f('tubos', 'Tubos para colgar', 2, 0, 4), MALETERO_FIELD],
    tips: ['Las hojas corredizas se enciman 10 cm; el interior queda 10 cm más corto de fondo para el riel.', 'Más de 2.40 m de ancho: hazlo en dos cuerpos.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const d = int(v.divisiones)
      const sec = rd((Wi - d * e) / (d + 1))
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Techo y piso', l: Wi, a: D, q: 2, e: 'D---' }, { n: 'Zoclo', l: Wi, a: 80, q: 1, e: 'D---' }]
      if (d) out.push({ n: 'División vertical', l: H - 2 * e - 80, a: D - 100, q: d, e: 'D---' })
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: sec, a: D - 100, q: r, e: 'D---' })
      const hw = noHw()
      const nc = int(v.cajones)
      drawers(nc, { wh: sec, dint: D - 100, tapaW: sec - 6, tapaH: 200, e, holg: v.__holg, hw, out })
      hw.tubo += (int(v.tubos) * sec) / 1000
      const claro = H - 80 - 2 * e, aparte = v.maletero === APARTE && conTope(o.tv), baja = aparte ? MALETERO_MM + e : 0, k2 = Math.max(1, Math.round(W / 600)), arriba = altosAparte(H - 83, e).arriba
      const nueva = o.tv ? corredizas(Wi, claro - baja, 2, v, o.tv) : undefined
      let puertas = slidingDoors(out, hw, W, H - 80, nueva)
      if (aparte) puertas += doors(out, hw, k2, arriba, doorWidth(W, k2), 'Puerta de maletero')
      if (v.maletero && conTope(o.tv)) out.push({ n: 'Maletero', l: Wi, a: aparte ? D : D - 100, q: 1, e: 'D---' })
      backPanel(out, H - 80, W, o.fondo)
      const hoja = nueva ?? slidingLeaf(KITS.closet, W, H - 80, 2)
      // Las hojas tapan los cajones, que van adentro.
      const front: FrontPart[] = fClip([...fDrawersOf(e, H - 80 - e - nc * 203, sec, nc, sec - 6, 200), ...(nueva ? [...fFijo(e, e + baja, Wi, nueva.fijo), ...fDoorsOf(e, e + baja + nueva.fijo + (claro - baja - nueva.fijo - hoja.h) / 2, Wi, 2, hoja.w, hoja.h, true)] : fDoorsOf(0, 89, W, 2, hoja.w, hoja.h, true)), ...(aparte ? fDoorsOf(3, 1, W - 6, k2, doorWidth(W, k2), arriba) : [])], W, H)
      return { pieces: out, hw, puertas, cajones: nc, notes: [...(nueva && avisoHojaAncha(nueva.w) ? [avisoHojaAncha(nueva.w)!] : []), ...(nueva?.fijo ? [notaFijo(nueva.fijo)] : [])], front }
    },
  },
  // ——— Cocina ———
  {
    key: 'isla', name: 'Isla de cocina', group: 'Barras e islas', fondo: 'ninguno', cubierta: true,
    fields: [f('ancho', 'Largo', 1500, 900, 2400), f('alto', 'Alto', 900, 850, 950), f('fondo', 'Fondo total (con vuelo)', 800, 600, 1200), f('vuelo', 'Vuelo para bancos', 250, 0, 350), f('cajones', 'Cajones', 3, 0, 5), f('puertas', 'Puertas', 2, 0, 4), f('repisas', 'Repisas', 1, 0, 2)],
    tips: ['La caja se arma como un bajo de cocina; por el lado del comedor lleva un panel visto.', 'Con cubierta de piedra o postformado, marca «Incluir cubierta»; si no, se hace de melamina.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Dc = Math.max(400, D - v.vuelo - e)
      const hc = H - 100 - (o.cubierta ? 0 : e)
      const Wi = W - 2 * e
      const nc = int(v.cajones)
      const out: BPiece[] = [
        { n: 'Lateral', l: hc, a: Dc, q: 2, e: 'D-D-' }, { n: 'Base', l: Wi, a: Dc, q: 1, e: 'D---' }, { n: 'Amarre', l: Wi, a: 100, q: 2, e: '----' },
        { n: 'Panel visto (lado del comedor)', l: W, a: hc, q: 1, e: 'GGGG' }, { n: 'Zoclo', l: W, a: 100, q: 1, e: 'D---' },
      ]
      if (!o.cubierta) out.push({ n: 'Cubierta de melamina', l: W + 40, a: D, q: 1, e: 'GGGG' })
      const hw = noHw()
      const secs = nc ? 2 : 1
      const sec = rd((Wi - (secs - 1) * e) / secs)
      if (nc) {
        out.push({ n: 'División vertical', l: hc - e, a: Dc - 22, q: 1, e: 'D---' })
        drawers(nc, { wh: sec, dint: Dc - 22, tapaW: fl(W / 2) - 5, tapaH: fl((hc - 4) / nc) - 3, e, holg: v.__holg, hw, out })
      }
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: sec, a: Dc - 42, q: r, e: 'D---' })
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, hc - 4, doorWidth(nc ? fl(W / 2) : W, n))
      hw.pata += 6
      const front: FrontPart[] = nc ? [...fDrawers(0, 0, W / 2 - 3, hc, nc), ...(n ? fDoors(W / 2, 0, W / 2, hc, n) : fOpen(W / 2 + e, e, W / 2 - 2 * e, hc - 2 * e, r))] : n ? fDoors(0, 0, W, hc, n) : fOpen(e, e, Wi, hc - 2 * e, r)
      return { pieces: out, hw, puertas, cajones: nc, notes: [], front }
    },
  },
  // ——— Negocio y exhibición ———
  {
    key: 'exhibidor', name: 'Exhibidor / góndola de pared', group: 'Negocio y exhibición', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 900, 500, 1200), f('alto', 'Alto', 2000, 1200, 2400), f('fondo', 'Fondo', 350, 250, 500), f('repisas', 'Repisas', 5, 1, 9), f('puertas', 'Puertas abajo (bodega)', 2, 0, 2), { k: 'copete', label: 'Copete para letrero', def: 1, choices: [[0, 'No'], [1, 'Sí']] }],
    tips: ['Varios iguales lado a lado: pon «Muebles iguales» y sale el precio de todos.', 'Abajo, 60 cm cerrados sirven de bodega.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base y techo', l: Wi, a: D, q: 2, e: 'D---' }, { n: 'Zoclo', l: Wi, a: 80, q: 1, e: 'D---' }, { n: 'Repisa', l: Wi, a: D - 22, q: Math.max(1, int(v.repisas)), e: 'D---' }]
      const hw = noHw()
      const n = int(v.puertas)
      const puertas = doors(out, hw, n, 600, doorWidth(W, n), 'Puerta de bodega')
      if (v.copete) out.push({ n: 'Copete para letrero', l: W, a: 200, q: 1, e: 'GGGG' })
      backPanel(out, H - 80, W, o.fondo)
      const front: FrontPart[] = [...fOpen(e, e, Wi, H - 80 - (n ? 600 : 0) - 2 * e, Math.max(1, int(v.repisas) - (n ? 1 : 0))), ...fDoors(0, H - 80 - 600, W, 600, n)]
      return { pieces: out, hw, puertas, cajones: 0, notes: [], front }
    },
  },
  {
    key: 'caja_cobro', name: 'Módulo de caja / punto de venta', group: 'Negocio y exhibición', fondo: 'ninguno', piso: true,
    fields: [f('ancho', 'Ancho', 1200, 800, 2000), f('alto', 'Alto de atención', 1050, 950, 1150), f('fondo', 'Fondo', 600, 450, 750), f('cajones', 'Cajones', 2, 0, 3), f('repisas', 'Repisas', 1, 0, 2)],
    tips: ['Cubierta de trabajo a 75 cm por dentro y repisa de atención a 105 cm hacia el cliente.', 'Un cajón con chapa para el dinero.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const fh = H - e - 80
      const out: BPiece[] = [
        { n: 'Lateral', l: H - e, a: D, q: 2, e: 'D-D-' }, { n: 'Repisa de atención', l: W, a: 300, q: 1, e: 'GGGG' }, { n: 'Cubierta de trabajo', l: Wi, a: D - 60, q: 1, e: 'D---' },
        { n: 'Frente visto', l: Math.max(Wi, fh), a: Math.min(Wi, fh), q: 1, e: 'GGGG' }, { n: 'Zoclo', l: Wi, a: 80, q: 1, e: 'D---' },
      ]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - 100, q: r, e: 'D---' })
      const hw = noHw()
      const nc = int(v.cajones)
      if (nc) {
        out.push({ n: 'División de cajonera', l: 750 - e - 80, a: D - 100, q: 1, e: 'D---' })
        drawers(nc, { wh: 400, dint: D - 100, tapaW: 396, tapaH: 150, e, holg: v.__holg, hw, out })
      }
      const front: FrontPart[] = [] as FrontPart[]
      return { pieces: out, hw, puertas: 0, cajones: nc, notes: ['Chapa para el cajón del dinero y pasacables: se compran aparte.'], front }
    },
  },
  // ——— Infantiles ———
  {
    key: 'juguetero', name: 'Juguetero de cubos', group: 'Infantiles', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 1000, 400, 1800), f('alto', 'Alto', 900, 400, 1500), f('fondo', 'Fondo', 350, 250, 450), { ...f('columnas', 'Columnas', 3, 1, 5), count: true as const }, { ...f('niveles', 'Niveles', 3, 1, 5), count: true as const }, f('cajones', 'Cajones en el nivel de abajo', 0, 0, 5)],
    tips: ['Cubos de 30 a 33 cm por dentro para las cajas organizadoras que venden en tiendas.', 'Orillas con canto y sin picos; si pasa de 90 cm de alto, fíjalo a la pared.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const cols = Math.max(1, int(v.columnas))
      const niv = Math.max(1, int(v.niveles))
      const cw = rd((Wi - (cols - 1) * e) / cols)
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2, e: 'D---' }, { n: 'Base y techo', l: Wi, a: D, q: 2, e: 'D---' }]
      if (cols > 1) out.push({ n: 'División vertical', l: H - 2 * e, a: D - 22, q: cols - 1, e: 'D---' })
      if (niv > 1) out.push({ n: 'Entrepaño', l: cw, a: D - 22, q: cols * (niv - 1), e: 'D---' })
      const hw = noHw()
      const nc = Math.min(cols, int(v.cajones))
      drawers(nc, { wh: cw, dint: D - 22, tapaW: cw + e - 4, tapaH: fl((H - 2 * e) / niv) - 4, e, holg: v.__holg, hw, out })
      backPanel(out, H, W, o.fondo)
      const front: FrontPart[] = Array.from({ length: cols }, (_, c) => Array.from({ length: niv }, (_, i) => { const ch = (H - 2 * e - (niv - 1) * e) / niv, x = e + c * (cw + e), y = e + i * (ch + e); return i === niv - 1 && c < nc ? fDrawers(x, y, cw, ch, 1) : fOpen(x, y, cw, ch) }).flat()).flat()
      return { pieces: out, hw, puertas: 0, cajones: nc, notes: [], front }
    },
  },
  {
    key: 'escritorio_librero', name: 'Escritorio con librero (estudio)', group: 'Escritorios', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 1200, 800, 1800), f('alto', 'Alto total', 1800, 1400, 2200), f('fondo', 'Fondo del escritorio', 500, 400, 650), f('repisas', 'Repisas arriba', 2, 1, 4), f('cajones', 'Cajones (cajonera de 40 cm)', 0, 0, 3)],
    tips: ['Escritorio a 75 cm y librero de 25 cm de fondo arriba, entre los mismos laterales.', 'Deja 45 cm libres entre el escritorio y la primera repisa para el monitor.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [
        { n: 'Lateral', l: H, a: D, q: 2, e: 'D-D-' }, { n: 'Tablero del escritorio', l: Wi, a: D, q: 1, e: 'G---' }, { n: 'Faldón', l: Wi, a: 300, q: 1, e: 'D---' },
        { n: 'Techo del librero', l: Wi, a: 250, q: 1, e: 'D---' }, { n: 'Repisa de arriba', l: Wi, a: 250, q: Math.max(1, int(v.repisas)), e: 'D---' },
      ]
      const hw = noHw()
      const nc = int(v.cajones)
      if (nc) {
        out.push({ n: 'División de cajonera', l: 750 - e, a: D - 20, q: 1, e: 'D---' })
        drawers(nc, { wh: 400, dint: D - 20, tapaW: 396, tapaH: clamp(fl((750 - e - 150) / nc), 100, 200), e, holg: v.__holg, hw, out })
      }
      backPanel(out, H - 750, W, o.fondo, 'Fondo del librero')
      const front: FrontPart[] = [...fOpen(e, e, Wi, H - 750 - e, Math.max(1, int(v.repisas))), ...(nc ? [...fDrawers(e, H - 750 + e, 400, Math.min(600, nc * 170), nc), ...fOpen(2 * e + 400, H - 750 + e, Wi - 400 - e, 750 - e)] : fOpen(e, H - 750 + e, Wi, 750 - e))]
      return { pieces: out, hw, puertas: 0, cajones: nc, notes: [], front }
    },
  },
  // ——— Puertas y otros ———
  {
    key: 'puertas_closet', name: 'Puertas corredizas para closet', group: 'Puertas', fondo: 'ninguno',
    fields: [f('ancho', 'Ancho del hueco', 1800, 1000, 3600), f('alto', 'Alto del hueco', 2300, 1800, 3000), { ...f('hojas', 'Hojas', 2, 2, 4), count: true as const }],
    tips: ['Para cerrar un clóset de obra: solo las hojas con su riel arriba y abajo.', 'Con riel doble J: cada hoja mide 5 cm menos de alto que el hueco y se encima con la de al lado.'],
    dims: (v) => [v.ancho, v.alto, 0],
    build: (v, o) => {
      const n = clamp(int(v.hojas), 2, 4)
      const hoja = o.tv ? corredizas(v.ancho, v.alto, n, v, o.tv) : { ...slidingLeaf(KITS.soloPuertas, v.ancho, v.alto, n as 2 | 3 | 4), riel: v.ancho, fijo: 0 }
      const out: BPiece[] = [{ n: 'Hoja corrediza', l: hoja.h, a: hoja.w, q: n, e: 'GGGG' }, ...(hoja.fijo ? [piezaFijo(v.ancho, hoja.fijo)] : [])]
      const hw = noHw()
      hw.riel += hoja.riel / 1000
      hw.jal += n
      const front: FrontPart[] = [...fFijo(0, 0, v.ancho, hoja.fijo), ...fDoorsOf(0, hoja.fijo + (v.alto - hoja.fijo - hoja.h) / 2, v.ancho, n, hoja.w, hoja.h, true)]
      return { pieces: out, hw, puertas: n, cajones: 0, notes: o.tv ? [...(avisoHojaAncha(hoja.w) ? [avisoHojaAncha(hoja.w)!] : []), ...(hoja.fijo ? [notaFijo(hoja.fijo).split(' Si lo')[0]] : [])] : ['Hojas de más de 1.22 m de ancho no salen de una hoja de tablero: agrega otra hoja corrediza.'], front }
    },
  },
  {
    key: 'casa_mascota', name: 'Casa o cama para mascota', group: 'Personalizados', fondo: 'ninguno', piso: true,
    fields: [f('ancho', 'Ancho', 700, 400, 1200), f('alto', 'Alto', 650, 300, 900), f('fondo', 'Fondo', 500, 350, 800)],
    tips: ['El frente lleva la entrada recortada (arco o cuadro): márcala con la mascota de referencia.', 'Techo plano que sirve de mesa lateral.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const out: BPiece[] = [
        { n: 'Lateral', l: H - e, a: D, q: 2, e: 'D-D-' }, { n: 'Techo', l: W + 20, a: D + 20, q: 1, e: 'GGGG' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' },
        { n: 'Frente (con entrada recortada)', l: Wi, a: H - 2 * e - 40, q: 1, e: 'D---' }, { n: 'Trasera', l: Wi, a: H - 2 * e - 40, q: 1, e: '----' },
      ]
      const front: FrontPart[] = fOpen(W * 0.3, H * 0.35, W * 0.4, H * 0.65 - e)
      return { pieces: out, hw: noHw(), puertas: 0, cajones: 0, notes: ['El recorte de la entrada lleva canto flexible o tapacanto en U.'], front }
    },
  },
  // ——— Para cotizar lo que no está en la lista ———
  {
    key: 'pared', name: 'Mueble de pared a pared (se arma solo)', group: 'Personalizados', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho del hueco', 2400, 600, 6000), f('alto', 'Alto', 2400, 600, 2440), f('fondo', 'Fondo', 400, 200, 650), { k: 'cerrado', label: 'Puertas', def: 1, choices: [[0, 'Sin puertas (abierto)'], [1, 'Solo abajo (80 cm)'], [2, 'Todo con puertas']] }, f('cada', 'Alto entre repisas', 350, 200, 600), f('cajones', 'Cajones en total', 0, 0, 12)],
    tips: ['Para cualquier librero, clóset, alacena o mueble de pared: pon las medidas del hueco y la app lo parte en módulos de hasta 90 cm.', 'Cada módulo es una caja independiente: se transportan fácil y se atornillan entre sí.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const n = Math.max(1, Math.ceil(W / 900))
      const mw = fl(W / n)
      const mi = mw - 2 * e
      const r = Math.max(0, Math.round((H - 80) / Math.max(200, v.cada)) - 1)
      const out: BPiece[] = [{ n: 'Lateral', l: H, a: D, q: 2 * n, e: 'D---' }, { n: 'Base y techo', l: mi, a: D, q: 2 * n, e: 'D---' }, { n: 'Zoclo', l: mi, a: 80, q: n, e: 'D---' }]
      if (r) out.push({ n: 'Repisa', l: mi, a: D - 22, q: r * n, e: 'D---' })
      const hw = noHw()
      const nc = int(v.cajones)
      drawers(nc, { wh: mi, dint: D - 22, tapaW: mw - 6, tapaH: 180, e, holg: v.__holg, hw, out })
      const cerr = int(v.cerrado)
      const per = mw > 500 ? 2 : 1
      const puertas = cerr ? doors(out, hw, n * per, cerr === 2 ? H - 80 - 6 : Math.min(800, H - 80) - 6, doorWidth(mw, per)) : 0
      if (o.fondo !== 'ninguno') out.push({ n: 'Fondo', l: H - 80 - (o.fondo === 'embutido' ? 22 : 0), a: mw - (o.fondo === 'embutido' ? 22 : 0), q: n, e: '----', mdf: true })
      const front: FrontPart[] = Array.from({ length: n }, (_, i) => { const x = i * mw, hz = H - 80, low = Math.min(800, hz); return cerr === 2 ? fDoors(x, 0, mw, hz, per) : cerr === 1 ? [...fOpen(x + e, e, mi, hz - low - e, Math.max(0, Math.round((hz - low) / Math.max(200, v.cada)) - 1)), ...fDoors(x, hz - low, mw, low, per)] : fOpen(x + e, e, mi, hz - 2 * e, r) }).flat()
      return { pieces: out, hw, puertas, cajones: nc, notes: [`Se arma en ${n} ${n === 1 ? 'módulo' : 'módulos'} de ${mw} mm de ancho.`], front }
    },
  },
  {
    key: 'por_hojas', name: 'Por hojas (tú dices cuántas lleva)', group: 'Personalizados', fondo: 'ninguno',
    fields: [{ ...f('hojas', 'Hojas de tablero', 2, 1, 30), count: true as const }, { ...f('fondos', 'Hojas de fondo (MDF 3 mm)', 0, 0, 10), count: true as const }, f('puertas', 'Puertas', 0, 0, 40), f('cajones', 'Cajones', 0, 0, 40)],
    tips: ['Para cotizar al momento lo que sea: calcula a ojo cuántas hojas se lleva el trabajo y cuántas puertas y cajones tiene.', 'El precio sale con tu misma regla de siempre (material, herrajes, horas y ganancia). No da despiece.'],
    dims: () => [0, 0, 0],
    build: (v) => {
      const h = Math.max(1, int(v.hojas))
      const out: BPiece[] = [{ n: 'Hoja completa de tablero', l: 2400, a: 1200, q: h, e: '----' }]
      const fnd = int(v.fondos)
      if (fnd) out.push({ n: 'Hoja completa de fondo', l: 2400, a: 1200, q: fnd, e: '----', mdf: true })
      const hw = noHw()
      const np = int(v.puertas)
      const nc = int(v.cajones)
      hw.bis += np * 2
      hw.jal += np + nc
      if (nc) hw.corr[450] = nc
      return { pieces: out, hw, puertas: np, cajones: nc, notes: ['Cotización por hojas: el despiece se hace después, en «Despiece».'] }
    },
  },
  {
    key: 'mesa_libre', name: 'Mesa o mueble con patas a la medida', group: 'Personalizados', fondo: 'ninguno', piso: true,
    fields: [f('ancho', 'Largo', 1200, 300, 2440), f('alto', 'Alto', 750, 200, 1200), f('fondo', 'Fondo', 600, 200, 1220), { k: 'doble', label: 'Cubierta doble', def: 0, choices: [[0, 'No'], [1, 'Sí']] }, f('repisas', 'Repisas entre las patas', 0, 0, 3), f('cajones', 'Cajones bajo la cubierta', 0, 0, 3)],
    tips: ['Sirve para cualquier mesa, banco, barra, mesa de trabajo o base: cubierta, dos patas de panel y faldón.'],
    presets: [['Mesa auxiliar de 50 cm', 500, 550, 400, 1, 0], ['Mesa lateral con cajón', 500, 600, 400, 0, 1], ['Banco de 45 cm', 900, 450, 350, 0, 0], ['Mesa de trabajo 120 × 60', 1200, 900, 600, 1, 0]].map(([name, ancho, alto, fondo, repisas, cajones]) => ({ name: name as string, v: { ancho: +ancho, alto: +alto, fondo: +fondo, repisas: +repisas, cajones: +cajones } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: L, alto: H, fondo: D } = v
      const top = v.doble ? 2 : 1
      const Wi = L - 2 * e - 60
      const out: BPiece[] = [{ n: top === 2 ? 'Cubierta (2 pegadas)' : 'Cubierta', l: L, a: D, q: top, e: 'GGGG' }, { n: 'Pata de panel', l: H - e * top, a: D - 40, q: 2, e: 'D-D-' }, { n: 'Faldón', l: Wi, a: Math.min(200, rd(H / 3)), q: 1, e: 'D---' }]
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - 60, q: r, e: 'D---' })
      const hw = noHw()
      const nc = int(v.cajones)
      const bay = o.tv && nc > 1 ? fl((Wi - (nc - 1) * e) / nc) : fl(Wi / Math.max(1, nc))
      if (o.tv && nc > 1) out.push({ n: 'División de cajones', l: D - 60, a: 124, q: nc - 1, e: 'D---' })
      drawers(nc, { wh: bay, dint: D - 60, tapaW: fl((Wi - 3 * (nc - 1)) / Math.max(1, nc)) - 3, tapaH: 120, e, holg: v.__holg, hw, out })
      const front: FrontPart[] = [...fOpen(e, e * top, 30, H - e * top), ...fOpen(30 + 2 * e, e * top + (nc ? 130 : 0), L - 60 - 4 * e, H - e * top - (nc ? 130 : 0), r), ...(nc ? Array.from({ length: nc }, (_, i) => fDrawers(30 + 2 * e + (i * (L - 60 - 4 * e)) / nc, e * top, (L - 60 - 4 * e) / nc - 3, 127, 1)).flat() : []), ...fOpen(L - 30 - e, e * top, 30, H - e * top)]
      return { pieces: out, hw, puertas: 0, cajones: nc, notes: [], front }
    },
  },
  // ——— Los que más se venden (agregados con su despiece pieza por pieza) ———
  {
    key: 'coffee_bar', name: 'Mueble para cafetera (coffee bar)', group: 'Comedor y sala', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 800, 500, 1400), f('alto', 'Alto del mueble', 900, 750, 1100), f('fondo', 'Fondo', 400, 300, 550), f('cajones', 'Cajones arriba', 1, 0, 2), f('puertas', 'Puertas', 2, 0, 3), f('repisas', 'Repisas adentro', 1, 0, 2), { k: 'alzada', label: 'Repisero de tazas arriba', def: 1, choices: [[0, 'No'], [1, 'Sí']] }, { ...f('altoAlzada', 'Alto del repisero', 600, 300, 900), when: 'alzada' }],
    tips: ['Altura de 90 cm para servir de pie; la cafetera pide 45 cm libres hacia arriba.', 'Cubierta con canto grueso y 20 mm de vuelo al frente.'],
    presets: [[800, 900, 400, 1, 2, 1], [1000, 900, 400, 1, 2, 1], [600, 900, 400, 1, 1, 0], [1200, 900, 450, 2, 3, 1]].map(([ancho, alto, fondo, cajones, puertas, alzada]) => ({ name: `${ancho / 10} cm${alzada ? ' con repisero' : ''}`, v: { ancho, alto, fondo, cajones, puertas, alzada } })),
    dims: (v) => [v.ancho, v.alto + (v.alzada ? v.altoAlzada : 0), v.fondo],
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const z = o.patas ? 0 : 80
      const ha = v.alzada ? v.altoAlzada : 0
      const out: BPiece[] = [{ n: 'Lateral', l: H - e, a: D, q: 2, e: 'D---' }, { n: 'Cubierta', l: W, a: D + 20, q: 1, e: 'GGGG' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' }, zocloAmarre(Wi, 80, o.patas)]
      const hw = noHw()
      const nc = int(v.cajones)
      const np = int(v.puertas)
      const TH = 160
      drawers(nc, { wh: Wi, dint: D, tapaW: W - 6, tapaH: TH, e, holg: v.__holg, hw, out })
      const hd = H - e - z - 4 - nc * (TH + 3)
      const puertas = doors(out, hw, np, hd, doorWidth(W, np))
      const r = int(v.repisas)
      if (r) out.push({ n: 'Repisa', l: Wi, a: D - 20, q: r, e: 'D---' })
      backPanel(out, H - z, W, o.fondo)
      if (ha) {
        out.push({ n: 'Costado del repisero', l: ha, a: 200, q: 2, e: 'D-DD' }, { n: 'Repisa del repisero', l: Wi, a: 200, q: 2, e: 'D---' })
        backPanel(out, ha, W, 'sobrepuesto', 'Respaldo del repisero')
        hw.sop += 2
      }
      const y0 = ha + e
      const front: FrontPart[] = [...(ha ? fOpen(e, 0, Wi, ha, 1) : []), ...fDrawers(0, y0, W, nc * (TH + 3), nc), ...(np ? fDoors(0, y0 + nc * (TH + 3), W, hd, np) : fOpen(e, y0 + nc * (TH + 3), Wi, hd, r))]
      return { pieces: out, hw, puertas, cajones: nc, notes: ha ? ['El repisero se atornilla a la cubierta por abajo y a la pared con 2 escuadras.'] : [], front }
    },
  },
  {
    key: 'zapatera_abatible', name: 'Zapatera estrecha (frentes abatibles)', group: 'Clósets y roperos', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 800, 500, 1200), f('alto', 'Alto', 1200, 450, 1700), f('fondo', 'Fondo', 240, 170, 300), { ...f('frentes', 'Frentes abatibles', 3, 1, 4), count: true }, { k: 'filas', label: 'Charolas por frente', def: 2, choices: [[1, '1 (botas y tenis altos)'], [2, '2 (zapato normal)']], count: true }],
    tips: ['Con 24 cm de fondo cabe en un pasillo; cada frente guarda de 4 a 6 pares.', 'Va atornillada a la pared: al abrir los frentes se va de frente.'],
    presets: [[800, 1200, 240, 3], [600, 1200, 240, 3], [1000, 850, 240, 2], [800, 450, 240, 1]].map(([ancho, alto, fondo, frentes]) => ({ name: `${ancho / 10} × ${alto / 10} cm · ${frentes} frente${frentes === 1 ? '' : 's'}`, v: { ancho, alto, fondo, frentes } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const n = Math.max(1, int(v.frentes))
      const filas = v.filas === 1 ? 1 : 2
      const hf = fl((H - 60 - e - 4 - 3 * (n - 1)) / n)
      const out: BPiece[] = [
        { n: 'Lateral', l: H - e, a: D, q: 2, e: 'D---' }, { n: 'Techo', l: W, a: D, q: 1, e: 'D-DD' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' }, { n: 'Zoclo', l: Wi, a: 60, q: 1, e: 'D---' },
        { n: 'Frente abatible de zapatera', l: W - 6, a: hf, q: n, e: 'GGGG' },
        { n: 'Costado de canasta', l: hf - 40, a: D - 50, q: 2 * n, e: 'D---' },
        { n: 'Charola de canasta', l: Wi - 10 - 2 * e, a: D - 60, q: n * filas, e: 'D---' },
      ]
      if (n > 1) out.push({ n: 'Entrepaño', l: Wi, a: D - 20, q: n - 1, e: 'D---' })
      const hw = { ...noHw(), bis: 2 * n, jal: n, sop: 2 }
      backPanel(out, H - 60, W, o.fondo)
      const front: FrontPart[] = Array.from({ length: n }, (_, i): FrontPart => ({ x: 0, y: e + i * (hf + 3), w: W, h: hf, kind: 'door' }))
      return { pieces: out, hw, puertas: n, cajones: 0, notes: ['Cada frente lleva 1 juego de herraje basculante de zapatera (va contado como 2 bisagras: ajusta si el tuyo cuesta más).', 'Los costados de canasta se cortan en diagonal por atrás para que el frente gire sin pegar.', 'Fíjala a la pared con 2 escuadras.'], front }
    },
  },
  {
    key: 'librero_escalera', name: 'Librero tipo escalera', group: 'Repisas y libreros', fondo: 'ninguno', piso: true,
    fields: [f('ancho', 'Ancho', 600, 400, 1000), f('alto', 'Alto', 1700, 1000, 2000), f('fondo', 'Fondo abajo', 400, 300, 500), { ...f('niveles', 'Niveles', 5, 3, 6), count: true }],
    tips: ['Las repisas se van haciendo angostas hacia arriba: de fondo completo abajo a 20 cm arriba.', 'Cada repisa lleva un respaldo de 6 cm que también amarra los laterales.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const n = clamp(int(v.niveles), 3, 6)
      const out: BPiece[] = [{ n: 'Lateral (corte en diagonal)', l: H, a: D, q: 2, e: 'D---' }]
      for (let i = 0; i < n; i++) out.push({ n: `Repisa nivel ${i + 1}`, l: Wi, a: rd((D - ((D - 200) * i) / (n - 1)) / 10) * 10, q: 1, e: 'D---' })
      out.push({ n: 'Respaldo de repisa', l: Wi, a: 60, q: n, e: 'D---' })
      return { pieces: out, hw: noHw(), puertas: 0, cajones: 0, notes: [`Los 2 laterales se cortan en diagonal: ${D} mm abajo y 200 mm arriba. Marca con regla y corta con sierra circular y guía; enchapa el canto del frente después.`, 'El nivel 1 es el de abajo. Repártelos parejo y fíjalos con 2 tornillos de 4 × 50 por lado.'], front: fOpen(e, 0, Wi, H, n) }
    },
  },
  {
    key: 'cava', name: 'Cava / botellero de vinos', group: 'Comedor y sala', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 600, 300, 1200), f('alto', 'Alto', 900, 400, 2000), f('fondo', 'Fondo', 320, 280, 400), { ...f('columnas', 'Columnas de nichos', 4, 2, 9), count: true }, { ...f('filas', 'Filas de nichos', 6, 2, 16), count: true }],
    tips: ['Cada nicho debe quedar de 95 a 110 mm libres: la botella mide de 75 a 90 mm.', 'Fondo de 32 cm: la botella de 30 cm queda guardada con el corcho hacia el frente.'],
    presets: [[600, 900, 320, 4, 6], [450, 1200, 320, 3, 9], [900, 900, 320, 6, 6]].map(([ancho, alto, fondo, columnas, filas]) => ({ name: `${columnas * filas} botellas · ${ancho / 10} × ${alto / 10} cm`, v: { ancho, alto, fondo, columnas, filas } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const cols = Math.max(2, int(v.columnas))
      const rows = Math.max(2, int(v.filas))
      const Hi = H - 80 - 2 * e
      const cw = fl((Wi - (cols - 1) * e) / cols)
      const ch = fl((Hi - (rows - 1) * e) / rows)
      const out: BPiece[] = [
        { n: 'Lateral', l: H - e, a: D, q: 2, e: 'D---' }, { n: 'Techo', l: W, a: D, q: 1, e: 'D-DD' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' }, { n: 'Zoclo', l: Wi, a: 80, q: 1, e: 'D---' },
        { n: 'Repisa de cava (con muescas)', l: Wi, a: D - 20, q: rows - 1, e: 'D---' }, { n: 'División de cava (con muescas)', l: Hi, a: D - 20, q: cols - 1, e: 'D---' },
      ]
      backPanel(out, H - 80, W, o.fondo)
      const notes = [`Guarda ${cols * rows} botellas: nichos de ${cw} × ${ch} mm libres.`, `Repisas y divisiones se cruzan a media madera: muescas de ${e + 1} mm de ancho hasta la mitad del fondo (${rd((D - 20) / 2)} mm); en las repisas desde el frente y en las divisiones desde atrás.`]
      if (cw < 95 || ch < 95) notes.push('Aviso: el nicho queda de menos de 95 mm y la botella entra forzada. Quita una columna o una fila.')
      return { pieces: out, hw: noHw(), puertas: 0, cajones: 0, notes, front: fOpenCols(e, e, Wi, Hi, cols, rows - 1, e) }
    },
  },
  {
    key: 'escritorio_gamer', name: 'Escritorio gamer (repisa de monitor y nicho de CPU)', group: 'Escritorios', fondo: 'ninguno', piso: true,
    fields: [f('ancho', 'Ancho', 1400, 1000, 2000), f('alto', 'Alto', 750, 700, 800), f('fondo', 'Fondo', 600, 500, 800), { k: 'elevador', label: 'Repisa para monitor', def: 1, choices: [[0, 'No'], [1, 'Sí']] }, { k: 'cpu', label: 'Nicho para el CPU', def: 1, choices: [[0, 'No'], [1, 'Sí']] }, f('cajones', 'Cajones (cajonera de 40 cm)', 0, 0, 3)],
    tips: ['Fondo de 60 cm o más para que el monitor quede a un brazo de distancia.', 'El faldón de 30 cm atrás tapa los cables y le quita el bamboleo.'],
    presets: [[1200, 600, 0], [1400, 600, 0], [1600, 700, 2]].map(([ancho, fondo, cajones]) => ({ name: `${ancho / 10} × ${fondo / 10} cm${cajones ? ` · ${cajones} cajones` : ''}`, v: { ancho, fondo, cajones } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const dp = D - 50
      const out: BPiece[] = [{ n: 'Cubierta', l: W, a: D, q: 1, e: 'GGGG' }, { n: 'Lateral', l: H - e, a: dp, q: 2, e: 'D-D-' }, { n: 'Faldón trasero', l: Wi, a: 300, q: 1, e: 'D---' }]
      const hw = noHw()
      const nc = int(v.cajones)
      const front: FrontPart[] = []
      let x0 = e, x1 = W - e
      if (v.cpu) {
        out.push({ n: 'División del nicho de CPU', l: H - e, a: dp, q: 1, e: 'D-D-' }, { n: 'Base del nicho de CPU', l: 250, a: dp, q: 1, e: 'D---' })
        front.push(...fOpen(e, e, 250, H - e - 80))
        x0 = 2 * e + 250
      }
      if (nc) {
        const th = fl((H - e - 100 - 3 * (nc - 1)) / nc)
        out.push({ n: 'Vertical de cajonera', l: H - e, a: dp, q: 1, e: 'D-D-' }, { n: 'Base de cajonera', l: 400, a: dp, q: 1, e: 'D---' })
        drawers(nc, { wh: 400, dint: dp, tapaW: 400 + 2 * e - 6, tapaH: th, e, holg: v.__holg, hw, out })
        x1 = W - 2 * e - 400
        front.push(...fDrawers(x1, e, 400 + 2 * e, nc * (th + 3), nc))
      }
      front.push(...fOpen(x0, e, x1 - x0, H - e))
      if (v.elevador) {
        const lm = rd((W * 0.6) / 10) * 10
        out.push({ n: 'Repisa de monitor', l: lm, a: 230, q: 1, e: 'GGGG' }, { n: 'Pata de repisa de monitor', l: 230, a: 100, q: 2, e: 'DD-D' })
      }
      return { pieces: out, hw, puertas: 0, cajones: nc, notes: ['Pasacables de 60 mm en la cubierta, atrás del monitor (se compra aparte).', ...(v.cpu ? ['La base del nicho de CPU va a 80 mm del piso para que respire el equipo.'] : []), ...(v.elevador ? ['La repisa de monitor va centrada, a 10 cm de la orilla de atrás, atornillada por abajo de la cubierta.'] : [])], front }
    },
  },
  {
    key: 'escritorio_flotante', name: 'Escritorio flotante de pared', group: 'Escritorios', fondo: 'ninguno',
    fields: [f('ancho', 'Ancho', 1000, 600, 1600), f('alto', 'Alto de la caja', 150, 110, 250), f('fondo', 'Fondo', 450, 350, 600), f('cajones', 'Cajones (lado a lado)', 2, 0, 2), { ...f('repisasArriba', 'Repisas flotantes arriba', 0, 0, 3), count: true }],
    tips: ['Se cuelga con la cubierta a 75 cm del piso.', 'Pared maciza: taquete de 3/8. Tablaroca: solo a los postes.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const nc = int(v.cajones)
      const out: BPiece[] = [{ n: 'Cubierta', l: W, a: D, q: 1, e: 'GGGG' }, { n: 'Lateral', l: D - 20, a: H - e, q: 2, e: 'DD-D' }, { n: 'Base', l: Wi, a: D - 20, q: 1, e: 'D---' }, { n: 'Amarre a muro', l: Wi, a: H - 2 * e, q: 1, e: '----' }]
      if (nc > 1) out.push({ n: 'División', l: D - 20 - e, a: H - 2 * e, q: nc - 1, e: '--D-' })
      const hw = { ...noHw(), sop: 4 }
      const front: FrontPart[] = []
      if (nc) {
        const tw = fl((W - 6 - 3 * (nc - 1)) / nc)
        for (let i = 0; i < nc; i++) drawers(1, { wh: fl((Wi - (nc - 1) * e) / nc), dint: D - 20 - e, tapaW: tw, tapaH: H - e - 3, e, holg: v.__holg, hw, out })
        front.push(...fDrawers(0, e, W, H - e, 1).flatMap((p) => Array.from({ length: nc }, (_, i): FrontPart => ({ ...p, x: i * (tw + 3) + 3, w: tw }))))
      } else front.push(...fOpen(e, e, Wi, H - 2 * e))
      const r = int(v.repisasArriba)
      if (r) { out.push({ n: 'Repisa flotante', l: W, a: 200, q: r, e: 'GGGG' }); hw.sop += 2 * r }
      return { pieces: mergePieces(out), hw, puertas: 0, cajones: nc, notes: ['Aguanta unos 40 kg bien anclado: 4 escuadras o soportes ocultos al amarre de muro.', ...(r ? ['Las repisas de arriba van con soporte oculto, a 40 cm una de otra.'] : [])], front }
    },
  },
  {
    key: 'buro_flotante', name: 'Buró flotante', group: 'Recámaras y burós', fondo: 'sobrepuesto',
    fields: [f('ancho', 'Ancho', 450, 300, 700), f('alto', 'Alto', 250, 150, 450), f('fondo', 'Fondo', 350, 280, 450), f('cajones', 'Cajones', 1, 1, 2)],
    tips: ['Se cuelga con la tapa a ras del colchón o 5 cm arriba.', 'Laterales completos a la vista con canto en 3 lados.'],
    presets: [[450, 250, 350, 1], [500, 350, 400, 2], [400, 200, 350, 1]].map(([ancho, alto, fondo, cajones]) => ({ name: `${ancho / 10} × ${alto / 10} cm · ${cajones} ${cajones === 1 ? 'cajón' : 'cajones'}`, v: { ancho, alto, fondo, cajones } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const nc = Math.max(1, int(v.cajones))
      const out: BPiece[] = [{ n: 'Lateral', l: D, a: H, q: 2, e: 'DD-D' }, { n: 'Techo y base', l: Wi, a: D, q: 2, e: 'D---' }, { n: 'Amarre a muro', l: Wi, a: 80, q: 1, e: '----' }]
      const hw = { ...noHw(), sop: 2 }
      const th = fl((H - 4 - 3 * (nc - 1)) / nc)
      drawers(nc, { wh: Wi, dint: D - (o.fondo === 'embutido' ? 22 : 0), tapaW: W - 6, tapaH: th, e, holg: v.__holg, hw, out })
      backPanel(out, H, W, o.fondo)
      return { pieces: out, hw, puertas: 0, cajones: nc, notes: ['Cuélgalo con 2 colgadores o escuadras al amarre de muro; no lo fijes solo del fondo de 3 mm.'], front: fDrawers(0, 0, W, H, nc) }
    },
  },
  {
    key: 'cambiador', name: 'Cambiador de bebé con cajones', group: 'Infantiles', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 900, 700, 1200), f('alto', 'Alto', 900, 800, 1000), f('fondo', 'Fondo', 500, 450, 600), f('cajones', 'Cajones', 3, 2, 4)],
    tips: ['Altura de 90 cm para cambiar al bebé sin agacharse.', 'Al crecer el niño se quitan las barandas y queda como cómoda.'],
    dims: (v) => [v.ancho, v.alto + 100, v.fondo],
    build: (v, o) => {
      const e = o.esp
      const b = dresser({ ...v, columnas: 1, porColumna: Math.max(2, int(v.cajones)), puertas: 0 }, o, 80)
      const out = [...b.pieces, { n: 'Baranda del cambiador (frente y atrás)', l: v.ancho, a: 100, q: 2, e: 'D-DD' }, { n: 'Baranda del cambiador (costados)', l: v.fondo + 20 - 2 * e, a: 100, q: 2, e: 'D---' }]
      const nc = b.cajones
      return { ...b, pieces: out, notes: ['Colchoneta de cambiador: 80 × 50 cm. Las barandas quedan 10 cm arriba de la cubierta, atornilladas por abajo.', 'Fíjalo a la pared con 2 escuadras (antivuelco).'], front: fDrawers(0, 100 + e, v.ancho, v.alto - e - 80, nc) }
    },
  },
  {
    key: 'mesa_manicure', name: 'Mesa de manicure (uñas)', group: 'Negocio y exhibición', fondo: 'ninguno', piso: true,
    fields: [f('ancho', 'Ancho', 1000, 800, 1400), f('alto', 'Alto', 760, 720, 800), f('fondo', 'Fondo', 450, 400, 600), f('cajones', 'Cajones', 3, 0, 4)],
    tips: ['Fondo de 45 cm: la clienta alcanza sin estirarse.', 'El faldón del lado de la clienta deja 45 cm libres para las rodillas.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const dp = D - 20
      const nc = int(v.cajones)
      const out: BPiece[] = [{ n: 'Cubierta', l: W, a: D, q: 1, e: 'GGGG' }, { n: 'Lateral', l: H - e, a: dp, q: 2, e: 'D-DD' }]
      const hw = noHw()
      const front: FrontPart[] = []
      let x1 = W - e
      if (nc) {
        const th = fl((H - e - 80 - 3 * (nc - 1)) / nc)
        out.push({ n: 'Vertical de cajonera', l: H - e, a: dp, q: 1, e: 'D---' }, { n: 'Base de cajonera', l: 350, a: dp, q: 1, e: 'D---' }, { n: 'Zoclo de cajonera', l: 350, a: 80, q: 1, e: 'D---' })
        drawers(nc, { wh: 350, dint: dp, tapaW: 350 + 2 * e - 6, tapaH: th, e, holg: v.__holg, hw, out })
        x1 = W - 2 * e - 350
        front.push(...fDrawers(x1, e, 350 + 2 * e, nc * (th + 3), nc))
      }
      out.push({ n: 'Faldón', l: nc ? Wi - 350 - e : Wi, a: 300, q: 1, e: 'D---' })
      front.push(...fOpen(e, e, x1 - e, H - e))
      return { pieces: out, hw, puertas: 0, cajones: nc, notes: ['Descansa manos, lámpara y extractor se compran aparte.', 'Pasacables de 60 mm en la cubierta para la lámpara.'], front }
    },
  },
  {
    key: 'estacion_barberia', name: 'Estación de barbería o estética (con espejo)', group: 'Negocio y exhibición', fondo: 'ninguno',
    fields: [f('ancho', 'Ancho', 900, 600, 1400), f('alto', 'Alto del panel', 2000, 1700, 2200), f('fondo', 'Fondo de la repisa', 350, 250, 450), f('cajones', 'Cajones (lado a lado)', 2, 0, 3), { ...f('repisasArriba', 'Repisas arriba del espejo', 1, 0, 2), count: true }],
    tips: ['La repisa de trabajo va a 85 cm del piso; el espejo, de 90 a 180 cm.', 'Panel atornillado a la pared antes de pegar el espejo.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const nc = int(v.cajones)
      const HC = 180
      const out: BPiece[] = []
      if (W <= 1220) out.push({ n: 'Panel trasero', l: H, a: W, q: 1, e: 'DDDD' })
      else out.push({ n: 'Panel trasero (en 2 partes)', l: H, a: rd(W / 2), q: 2, e: 'DDDD' })
      out.push({ n: 'Repisa de trabajo', l: W, a: D, q: 1, e: 'GGGG' }, { n: 'Lateral de la caja', l: D - 20, a: HC, q: 2, e: 'DD-D' }, { n: 'Base de la caja', l: Wi, a: D - 20, q: 1, e: 'D---' })
      if (nc > 1) out.push({ n: 'División', l: D - 20, a: HC - e, q: nc - 1, e: '--D-' })
      const hw = { ...noHw(), sop: 6 }
      const front: FrontPart[] = [...fOpen(0, 0, W, H - 850 - e)]
      if (nc) {
        const tw = fl((W - 6 - 3 * (nc - 1)) / nc)
        for (let i = 0; i < nc; i++) drawers(1, { wh: fl((Wi - (nc - 1) * e) / nc), dint: D - 20, tapaW: tw, tapaH: HC - 3, e, holg: v.__holg, hw, out })
        for (let i = 0; i < nc; i++) front.push({ x: 3 + i * (tw + 3), y: H - 850, w: tw, h: HC - 3, kind: 'drawer' })
      } else front.push(...fOpen(e, H - 850, Wi, HC - e))
      const r = int(v.repisasArriba)
      if (r) { out.push({ n: 'Repisa flotante', l: W, a: 150, q: r, e: 'GGGG' }); hw.sop += 2 * r }
      const espejo = Math.max(0.1, Math.ceil(((W - 100) * 900) / 1e4) / 100)
      return { pieces: mergePieces(out), hw, puertas: 0, cajones: nc, notes: [`Espejo de 3 mm de ${W - 100} × 900 mm pegado al panel con silicón neutro: ya va sumado al precio.`, 'El panel se fija a la pared con 6 taquetes; la caja de cajones se atornilla al panel desde atrás antes de colgarlo.'], extras: [{ name: 'Espejo de 3 mm', qty: espejo, unit: 'm²', price: 'espejoM2' }], front }
    },
  },
  {
    key: 'bote_basura', name: 'Mueble para botes de basura (abatible)', group: 'Lavandería y entrada', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 450, 350, 900), f('alto', 'Alto', 900, 700, 1000), f('fondo', 'Fondo', 400, 350, 500), { k: 'botes', label: 'Botes', def: 1, choices: [[1, '1 bote'], [2, '2 botes (orgánico e inorgánico)']], count: true }],
    tips: ['Para bote de 30 a 40 litros: mide el tuyo y deja 20 mm de holgura en la canasta.', 'El frente gira abajo y se detiene con cadena o tope.'],
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const n = v.botes === 2 ? 2 : 1
      const hf = H - e - 80 - 4
      const wf = fl((W - 6 - 3 * (n - 1)) / n)
      const wc = fl((Wi - (n - 1) * e) / n)
      const out: BPiece[] = [
        { n: 'Lateral', l: H - e, a: D, q: 2, e: 'D---' }, { n: 'Cubierta', l: W, a: D + 20, q: 1, e: 'GGGG' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' }, { n: 'Zoclo y amarre', l: Wi, a: 80, q: 2, e: 'D---' },
        { n: 'Frente abatible del bote', l: hf, a: wf, q: n, e: 'GGGG' }, { n: 'Costado de canasta', l: 400, a: D - 80, q: 2 * n, e: 'D---' }, { n: 'Piso de canasta', l: wc - 10 - 2 * e, a: D - 80, q: n, e: 'D---' },
      ]
      if (n > 1) out.push({ n: 'División', l: H - 2 * e - 80, a: D - 20, q: 1, e: 'D---' })
      backPanel(out, H - 80, W, o.fondo)
      return { pieces: out, hw: { ...noHw(), bis: 2 * n, jal: n, sop: n }, puertas: n, cajones: 0, notes: ['Cada frente gira con 2 bisagras abajo y lleva cadena o tope (va contado como un soporte).', 'Los costados de la canasta se cortan en diagonal arriba para que el frente abra 45°.'], front: fDoors(0, e, W, hf, n) }
    },
  },
  {
    key: 'mesa_abatible', name: 'Mesa abatible de pared', group: 'Mesas, sillas y bancos', fondo: 'ninguno',
    fields: [f('ancho', 'Largo', 800, 500, 1200), f('alto', 'Altura a la que se cuelga', 750, 700, 1100), f('fondo', 'Cuánto sale de la pared', 500, 350, 700)],
    tips: ['A 75 cm sirve de comedor o escritorio; a 105 cm, de barra.', 'Cerrada ocupa 4 cm de la pared.'],
    dims: WHD,
    build: (v) => {
      const { ancho: W, fondo: D } = v
      const out: BPiece[] = [{ n: 'Cubierta abatible', l: W, a: D, q: 1, e: 'GGGG' }, { n: 'Larguero de muro', l: W, a: 100, q: 1, e: 'DDDD' }]
      return { pieces: out, hw: { ...noHw(), sop: 2 }, puertas: 0, cajones: 0, notes: [`Lleva 2 ménsulas abatibles metálicas de ${D >= 500 ? 40 : 30} cm (van contadas como soportes: ajusta si las tuyas cuestan más).`, 'El larguero va a la pared con 4 taquetes; las ménsulas se atornillan al larguero y a la cubierta.'], front: fOpen(0, 0, W, 100) }
    },
  },
  {
    key: 'gabinete_multiusos', name: 'Gabinete multiusos (puertas y repisas)', group: 'Lavandería y entrada', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 800, 400, 1200), f('alto', 'Alto', 1800, 900, 2300), f('fondo', 'Fondo', 400, 300, 600), f('repisas', 'Repisas', 4, 1, 7), { k: 'puertas', label: 'Puertas', def: 2, choices: [[1, '1 puerta'], [2, '2 puertas'], [4, '4 puertas (2 arriba y 2 abajo)']] }],
    tips: ['Sirve de despensa, para limpieza, lavandería, oficina o taller.', 'De más de 1.50 m de alto, fíjalo a la pared.'],
    presets: [[600, 1800, 400, 4, 2], [800, 1800, 400, 4, 2], [800, 2100, 450, 5, 4], [450, 1800, 400, 4, 1]].map(([ancho, alto, fondo, repisas, puertas]) => ({ name: `${ancho / 10} × ${alto / 10} cm · ${puertas} puerta${puertas === 1 ? '' : 's'}`, v: { ancho, alto, fondo, repisas, puertas } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const np = v.puertas === 1 ? 1 : v.puertas === 4 ? 4 : 2
      const cols = np === 1 ? 1 : 2
      const filas = np === 4 ? 2 : 1
      const r = Math.max(1, int(v.repisas))
      const out: BPiece[] = [{ n: 'Lateral', l: H - e, a: D, q: 2, e: 'D---' }, { n: 'Techo', l: W, a: D, q: 1, e: 'D-DD' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' }, { n: 'Zoclo', l: Wi, a: 80, q: 1, e: 'D---' }]
      if (filas === 2) { out.push({ n: 'Repisa fija', l: Wi, a: D - 20, q: 1, e: 'D---' }); if (r > 1) out.push({ n: 'Repisa', l: Wi, a: D - 20, q: r - 1, e: 'D---' }) } else out.push({ n: 'Repisa', l: Wi, a: D - 20, q: r, e: 'D---' })
      const hw = noHw()
      const hd = fl((H - 80 - e - 4 - 3 * (filas - 1)) / filas)
      const puertas = doors(out, hw, np, hd, doorWidth(W, cols))
      backPanel(out, H - 80, W, o.fondo)
      const front: FrontPart[] = Array.from({ length: filas }, (_, i) => fDoors(0, e + i * (hd + 3), W, hd, cols)).flat()
      return { pieces: out, hw, puertas, cajones: 0, notes: [filas === 2 ? 'La repisa fija va a la mitad, donde se juntan las puertas de arriba y de abajo.' : 'Las repisas pueden ir movibles con soportes de 5 mm.', ...(H > 1500 ? ['Fíjalo a la pared con 2 escuadras (antivuelco).'] : [])], front }
    },
  },
  {
    key: 'tv_piso', name: 'Mueble de TV de piso', group: 'Muebles de TV', fondo: 'sobrepuesto', piso: true,
    fields: [f('ancho', 'Ancho', 1500, 900, 2400), f('alto', 'Alto', 500, 350, 700), f('fondo', 'Fondo', 400, 300, 500), f('divisiones', 'Divisiones verticales', 2, 0, 3), f('puertas', 'Puertas (una por sección, de las orillas al centro)', 2, 0, 4), f('repisas', 'Repisas por sección abierta', 1, 0, 2)],
    tips: ['Para una pantalla de 55" (123 cm de ancho) el mueble va de 150 cm o más.', 'Altura de 50 cm: el centro de la pantalla queda a la vista sentado.'],
    presets: [[1200, 500, 400, 1, 1], [1500, 500, 400, 2, 2], [1800, 500, 400, 2, 2], [2000, 550, 450, 3, 2]].map(([ancho, alto, fondo, divisiones, puertas]) => ({ name: `${ancho / 10} cm · ${puertas} puerta${puertas === 1 ? '' : 's'}`, v: { ancho, alto, fondo, divisiones, puertas } })),
    dims: WHD,
    build: (v, o) => {
      const e = o.esp
      const { ancho: W, alto: H, fondo: D } = v
      const Wi = W - 2 * e
      const z = o.patas ? 0 : 60
      const d = int(v.divisiones)
      const sec = d + 1
      const np = Math.min(sec, int(v.puertas))
      const ws = fl((Wi - d * e) / sec)
      const hi = H - 2 * e - z
      const out: BPiece[] = [{ n: 'Lateral', l: H - e, a: D, q: 2, e: 'D---' }, { n: 'Cubierta', l: W, a: D + 20, q: 1, e: 'GGGG' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' }, zocloAmarre(Wi, 60, o.patas)]
      if (d) out.push({ n: 'División', l: hi, a: D - 20, q: d, e: 'D---' })
      const r = int(v.repisas)
      const abiertas = sec - np
      if (r && abiertas) out.push({ n: 'Repisa', l: ws, a: D - 30, q: r * abiertas, e: 'D---' })
      if (np) out.push({ n: 'Repisa', l: ws, a: D - 40, q: np, e: 'D---' })
      const hw = noHw()
      const wd = fl((W - 6 - 3 * (sec - 1)) / sec)
      const hd = H - e - z - 4
      const puertas = doors(out, hw, np, hd, wd)
      backPanel(out, H - z, W, o.fondo)
      // Las puertas van de las orillas al centro: izquierda, derecha, segunda de la izquierda…
      const orden = Array.from({ length: sec }, (_, i) => (i % 2 ? sec - 1 - fl(i / 2) : fl(i / 2)))
      const conPuerta = new Set(orden.slice(0, np))
      const front: FrontPart[] = Array.from({ length: sec }, (_, i): FrontPart => (conPuerta.has(i) ? { x: i * (wd + 3) + 3, y: e, w: wd, h: hd, kind: 'door' } : { x: e + i * (ws + e), y: e, w: ws, h: hi, kind: 'open', ...(r > 0 && { shelves: r }) }))
      return { pieces: mergePieces(out), hw, puertas, cajones: 0, notes: ['Deja un pasacables de 60 mm en el fondo de cada sección con aparatos.', ...(W > 1800 ? ['De más de 1.80 m lleva una pata o zoclo al centro para que la base no se cuelgue.'] : [])], front }
    },
  },
]

const TOWER = 600
/** Medidas de colchón en mm (México). */
/** Colchones de niño (mm). */
const KID_MATTRESS: Record<number, { l: number; a: number }> = { 1: { l: 1900, a: 900 }, 2: { l: 1900, a: 800 }, 3: { l: 1900, a: 1350 } }

/** Cama baja: base, laterales, cabecera y piecera opcionales y cajones abajo (corredera de 45). */
function lowBed(v: Record<string, number>, o: BaseOpts, H: number): Built {
  const e = o.esp
  const m = KID_MATTRESS[int(v.colchon)] ?? KID_MATTRESS[1]
  const L = m.l + 64
  const A = m.a + 60
  const out: BPiece[] = [{ n: 'Base', l: L - 4, a: A - 40, q: 1, e: '----' }, { n: 'Columna (lateral)', l: L, a: 300, q: 2, e: 'GG--' }, { n: 'Travesaño', l: A - 2 * e, a: 300, q: 2, e: 'D---' }]
  if (v.cabecera) out.push({ n: 'Cabecera y piecera', l: A + 40, a: 450, q: 2, e: 'GGGG' })
  const hw = noHw()
  const nc = int(v.cajones)
  const cols = Math.max(1, Math.ceil(nc / (nc > 3 ? 2 : 1)))
  if (nc && o.tv) {
    // De 4 en adelante salen por los dos lados: cada uno tiene la mitad del ancho de la cama.
    if (cols > 1) out.push({ n: 'División de cajones', l: A - 2 * e, a: 300, q: cols - 1, e: 'D---' })
    drawers(nc, { wh: fl((L - 2 * e - (cols - 1) * e) / cols), dint: nc > 3 ? fl((A - 2 * e) / 2) : 500, tapaW: fl(L / cols) - 6, tapaH: 220, e, holg: v.__holg, hw, out })
  } else if (nc) drawers(nc, { wh: fl(L / Math.max(1, Math.ceil(nc / (nc > 3 ? 2 : 1)))) - 40, dint: 500, tapaW: fl(L / Math.ceil(nc / (nc > 3 ? 2 : 1))) - 6, tapaH: 220, e, holg: v.__holg, hw, out })
  // Se dibuja por el lado largo; con 4 o más, la otra mitad va por el lado de atrás.
  const front = nc ? fDrawerRow(3, H - 260, L - 6, cols, fl(L / cols) - 6, 220) : []
  return { pieces: out, hw, puertas: 0, cajones: nc, notes: nc && o.tv ? [`Cajones: haz su hueco en el lateral de la cama (${cols} de ${fl((L - 2 * e - (cols - 1) * e) / cols)} mm de ancho${nc > 3 ? ' por lado' : ''}).`] : [], front }
}

const MATTRESS: Record<number, { l: number; a: number }> = { 1: { l: 1900, a: 900 }, 2: { l: 1900, a: 1350 }, 3: { l: 2000, a: 1500 }, 4: { l: 2000, a: 1900 } }

/** Buró y cómoda: techo encima con vuelo, base, zoclo y amarre, verticales y columnas de cajones. */
function dresser(v: Record<string, number>, o: BaseOpts, zoclo: number): Built {
  const e = o.esp
  const { ancho: W, alto: H, fondo: D } = v
  const Wi = W - 2 * e
  const z = o.patas ? 0 : zoclo
  const cols = Math.max(1, int(v.columnas))
  const per = Math.max(1, int(v.porColumna))
  const out: BPiece[] = [
    { n: 'Lateral', l: H - e, a: D, q: 2, e: 'D---' }, { n: 'Base', l: Wi, a: D, q: 1, e: 'D---' },
    zocloAmarre(Wi, zoclo, o.patas), { n: 'Techo', l: W, a: D + 20, q: 1, e: 'GGGG' },
  ]
  const np = int(v.puertas)
  // Las puertas van en una sección propia, al lado de las columnas de cajones.
  const sections = cols + (np ? 1 : 0)
  if (sections > 1) out.push({ n: 'Vertical', l: H - (o.tv || o.patas ? 2 : 1) * e - z, a: D, q: sections - 1, e: 'D---' })
  const hw = noHw()
  const wc = rd((Wi - (sections - 1) * e) / sections)
  const tapaW = fl((W - 6 - 3 * (sections - 1)) / sections)
  const tapaH = fl((H - e - z - 4 - 3 * (per - 1)) / per)
  for (let c = 0; c < cols; c++) drawers(per, { wh: wc, dint: D - (o.fondo === 'embutido' ? 22 : 0), tapaW, tapaH, e, holg: v.__holg, hw, out })
  const puertas = np ? doors(out, hw, np, H - e - z - 4, fl((tapaW - 3 * (np - 1)) / np)) : 0
  backPanel(out, H - z, W, o.fondo)
  return { pieces: mergePieces(out), hw, puertas, cajones: cols * per, notes: [] }
}

function sumHw(a: Hardware, b: Hardware): Hardware {
  const corr = { ...a.corr }
  for (const [k, n] of Object.entries(b.corr)) corr[+k] = (corr[+k] ?? 0) + n
  return { bis: a.bis + b.bis, corr, jal: a.jal + b.jal, pata: a.pata + b.pata, sop: a.sop + b.sop, tubo: a.tubo + b.tubo, riel: a.riel + b.riel, piston: a.piston + b.piston }
}

function scaleHw(h: Hardware, n: number): Hardware {
  return { bis: h.bis * n, corr: Object.fromEntries(Object.entries(h.corr).map(([k, q]) => [k, q * n])), jal: h.jal * n, pata: h.pata * n, sop: h.sop * n, tubo: h.tubo * n, riel: h.riel * n, piston: h.piston * n }
}

/** Junta piezas iguales (mismo nombre, medidas, cantos y material). */
function mergePieces(list: BPiece[]): BPiece[] {
  const out: BPiece[] = []
  for (const p of list) {
    const same = out.find((x) => x.n === p.n && x.l === p.l && x.a === p.a && x.e === p.e && !!x.mdf === !!p.mdf && !!x.ranura === !!p.ranura && !!x.dentro === !!p.dentro && x.tono === p.tono)
    if (same) same.q += p.q
    else out.push({ ...p })
  }
  return out
}

/** Largo siempre mayor que ancho; al girar, los cantos se reordenan con la pieza. */
function normalize(p: BPiece): BPiece {
  const l = rd(p.l)
  const a = rd(p.a)
  if (l >= a || p.fiel) return { ...p, l, a }
  const e = p.e.padEnd(4, '-')
  return { ...p, l: a, a: l, e: e[2] + e[3] + e[0] + e[1] }
}

export const templateOf = (key: string) => TEMPLATES.find((t) => t.key === key) ?? TEMPLATES[1]

export const defaultValues = (t: Template): Record<string, number> => Object.fromEntries(t.fields.map((x) => [x.k, x.def]))

/** Tope de un campo de cantidad (repisas, cajones, puertas…) cuando el mueble no trae el suyo. */
export const MAX_COUNT = 40
/** Es un campo de cantidad: se escribe un número de cosas, no una medida. */
export const fieldCount = (fd: Field) => !fd.choices && !fieldMm(fd)
/** Una cantidad dentro de lo que el mueble puede llevar. */
export const clampCount = (fd: Field, n: number) => clamp(Number.isFinite(n) ? n : 0, fd.min ?? 0, fd.max ?? MAX_COUNT)
/** Los valores con las cantidades recortadas a su tope: un «600» escrito en el campo equivocado no arma miles de piezas. */
export function clampCounts(t: Template, values: Record<string, number>): Record<string, number> {
  const out = { ...values }
  for (const fd of t.fields) if (fieldCount(fd) && out[fd.k] !== undefined) out[fd.k] = clampCount(fd, out[fd.k])
  return out
}

// ——— Patas de madera ———

/** Los muebles que llevan patas de madera con su propio alto. Los demás solo las cobran, como siempre. */
export const CON_PATAS = [DESIGN_KEY, 'tv', 'tv_piso', 'buro', 'comoda', 'credenza', 'trinchador', 'cajonera_alta', 'coffee_bar', 'librero', 'vitrina', 'caja_libre', 'ropero_infantil']
/** Su `alto` guardado ya es el total con patas; en los demás es solo el cuerpo. */
const ALTO_ES_TOTAL = ['ropero_infantil']
/** Lo que mide la pata de madera si no se dijo (mm). */
export const PATA_NORMAL = 200
/** Lo menos que puede medir el cuerpo sin las patas (mm). */
export const CUERPO_MIN = 150

type ConOpts = Pick<BaseState, 'key' | 'values' | 'opts'>
/** Alto de las patas de madera (mm) de un mueble que lo tiene dicho; 0 = no lleva o no se sabe (todo sale como antes). */
export function patasDe(s: Pick<BaseState, 'key'> & { opts?: BaseOpts }): number {
  const p = s.opts?.patas
  return s.opts?.apoyo === 'madera' && p !== undefined && p > 0 && Number.isFinite(p) && CON_PATAS.includes(s.key) ? p : 0
}
/** Las medidas del mueble como se ve (mm): `cuerpo` es lo que se corta y se dibuja, `total` va del piso hasta arriba. Sin patas son iguales. */
export function medidas(s: ConOpts): { W: number; cuerpo: number; patas: number; total: number; D: number } {
  const t = templateOf(s.key), [W, H, D] = t.dims({ ...defaultValues(t), ...s.values }), patas = patasDe(s), es = ALTO_ES_TOTAL.includes(s.key)
  return { W, cuerpo: es ? H - patas : H, patas, total: es ? H : H + patas, D }
}
/** Los tres altos ligados de la pantalla (mm), del campo «alto»: en el mueble para cafetera no cuentan el repisero de arriba. */
export function altosDe(s: ConOpts): { total: number; patas: number; cuerpo: number } {
  const alto = s.values.alto ?? defaultValues(templateOf(s.key)).alto ?? 0, patas = patasDe(s), es = ALTO_ES_TOTAL.includes(s.key)
  return { total: es ? alto : alto + patas, patas, cuerpo: es ? alto - patas : alto }
}
/** El mueble con ese alto total y esas patas de madera (mm): de aquí sale lo que se guarda. Si no es de `CON_PATAS`, regresa igual. */
export function conPatas<T extends ConOpts>(s: T, total: number, patas: number): T {
  if (!CON_PATAS.includes(s.key)) return s
  return { ...s, values: { ...s.values, alto: ALTO_ES_TOTAL.includes(s.key) ? total : total - patas }, opts: { ...s.opts, apoyo: 'madera', patas } }
}
/** Cambia cómo se apoya. Al dejar la madera se olvida el alto de las patas y el mueble se queda con su alto total, el que se ve en pantalla. */
export function conApoyo<T extends ConOpts>(s: T, apoyo: Apoyo): T {
  if (apoyo === 'madera') return { ...s, opts: { ...s.opts, apoyo } }
  const { patas: _p, ...opts } = s.opts
  return { ...s, ...(patasDe(s) > 0 && { values: { ...s.values, alto: altosDe(s).total } }), opts: { ...opts, apoyo } }
}
/** Los consejos del mueble, sin lo que ya no es cierto cuando lleva sus patas. */
export function tipsDe(s: ConOpts): string[] {
  const { tips } = templateOf(s.key)
  if (!patasDe(s)) return tips
  return [...(s.key === 'tv' ? ['Con patas va en el piso: los 3 soportes al muro son para que no se voltee.'] : []), ...tips.filter((x) => !(s.key === 'tv' && x.startsWith('Va atornillado al muro'))).map((x) => x.replace(/(?:;| con) zoclo de 80/, ''))]
}
/** Lleva patas de madera pero no se sabe si su alto ya las incluye: hay que preguntar «¿ya incluye las patas?». */
export const faltaPatas = (s: ConOpts): boolean => s.opts.apoyo === 'madera' && CON_PATAS.includes(s.key) && !ALTO_ES_TOTAL.includes(s.key) && !patasDe(s)
/** Lo menos que puede medir el cuerpo con los cajones que lleva (mm). */
export function cuerpoMin(s: ConOpts): number {
  const t = templateOf(s.key), v = clampCounts(t, { ...defaultValues(t), ...s.values }), e = s.opts.esp
  const parejos = (n: number) => 2 * e + 4 + n * 93, nc = int(v.cajones ?? 0), np = int(v.puertas ?? 0)
  // Cajones que se reparten el alto (tapa de 9 cm o más) y, en los otros, cajones de alto fijo con su puerta o hueco.
  const pide = s.key === 'buro' ? parejos(nc) : s.key === 'comoda' || s.key === 'cajonera_alta' ? parejos(int(v.porColumna)) : s.key === 'trinchador' ? parejos(nc)
    : s.key === 'coffee_bar' ? e + 4 + nc * 163 + 120
      : s.key === 'librero' ? 2 * e + nc * 183 + (np ? 156 : 0)
        : s.key === 'caja_libre' ? 2 * e + (s.opts.tv && v.divisiones ? Math.ceil(nc / (int(v.divisiones) + 1)) : nc) * 183 + (np ? 156 : 0)
          : s.key === 'ropero_infantil' ? 3 * e + nc * (v.altoCajon + 4) + 4
            // Los 50 cm del vidrio y, si lleva parte cerrada, una puerta que se pueda usar.
            : s.key === 'vitrina' && v.bajo > 0 ? 500 + Math.min(v.bajo, 150) : 0
  return Math.max(CUERPO_MIN, Math.ceil(pide / 10) * 10)
}

/** Lo de «Mis costos» que cambia medidas de piezas: la holgura atrás del cajón y la regla de las corredizas. */
export type Taller = Partial<Pick<QuoterConfig, 'holgCajon' | 'corrAlto' | 'corrAncho' | 'corrRiel' | 'golaLuz' | 'golaC'>>
/** El acomodo en 3D de un mueble con diseño, con sus patas y la holgura de «Mis costos»: las mismas cajas y piezas que cotiza `buildBase`. */
export function acomodoDe(s: ConOpts & Pick<BaseState, 'design'>, cfg?: Taller): DesignLayout {
  const d = s.design ?? DEFAULT_DESIGN
  return layoutDesign(s.opts.pushOpen || s.opts.gola ? sinJalas(d) : d, s.values.ancho || 1000, s.values.alto || 1000, s.values.fondo || 500, s.opts.esp || 15, cfg?.holgCajon || 20, patasDe(s), reglaDe(cfg ?? {}), false, topeDe(s.opts.tv, d), reglaFijo(s.opts.tv, (s.values.alto || 1000) + patasDe(s), d))
}

export type FieldIssue = { level: 'error' | 'warn'; text: string }
const cm = (mm: number) => `${Math.round(mm) / 10} cm`
/**
 * Qué tiene de raro lo escrito en un campo (undefined = bien). `raw` es el texto tal como se escribió, si lo hay.
 * Un error no deja cotizar; un aviso solo pide revisar (hay muebles fuera de lo normal).
 */
export function fieldIssue(fd: Field, raw: string | undefined, value: number): FieldIssue | undefined {
  if (fd.choices) return undefined
  if (raw !== undefined && readNumber(raw) === null) return { level: 'error', text: raw.trim() ? `Solo números en: ${fd.label}` : `Falta: ${fd.label}` }
  if (!fieldMm(fd)) return undefined
  const min = fd.min ?? 0
  if (!Number.isFinite(value) || value < 0 || (value === 0 && min > 0)) return { level: 'error', text: `Falta: ${fd.label}` }
  if (value < min) return { level: 'error', text: `Muy chico: ${fd.max !== undefined ? `lo normal es de ${cm(min)} a ${cm(fd.max)}` : `lo menos es ${cm(min)}`}. Aquí se escribe en centímetros.` }
  if (fd.max !== undefined && value > fd.max) return { level: 'warn', text: `Más de lo normal (${cm(fd.max)}). Revisa.` }
  return undefined
}
/** Con las patas, al cuerpo no le queda alto para lo que lleva. */
function muyBajo(s: ConOpts & Pick<BaseState, 'design'>, cfg?: Taller): string | undefined {
  const { cuerpo } = altosDe(s), min = cuerpoMin(s)
  if (!(cuerpo >= min)) return `El mueble queda de ${cm(Math.max(0, cuerpo || 0))} sin las patas: lo menos es ${cm(min)}.`
  if (s.key === DESIGN_KEY && !acomodoDe(s, cfg).ok) return `El mueble queda de ${cm(cuerpo)} sin las patas y no cabe lo que lleva.`
  return undefined
}
/** Lo raro de cada campo a la vista de un mueble, por clave del campo. La cocina completa se arma con su asistente y no pasa por aquí. Con patas (`opts`), el alto se revisa del piso hasta arriba. `cfg`: «Mis costos», por la holgura del cajón y la regla de las corredizas. */
export function fieldIssues(s: Pick<BaseState, 'key' | 'values'> & Partial<Pick<BaseState, 'opts' | 'design'>>, raw: Record<string, string> = {}, cfg?: Taller): Record<string, FieldIssue> {
  if (s.key === 'cocina') return {}
  const t = templateOf(s.key)
  const v = { ...defaultValues(t), ...s.values }
  const out: Record<string, FieldIssue> = {}
  for (const fd of t.fields) {
    if (!fieldShown(fd, v)) continue
    const alto = fd.k === 'alto' && patasDe(s) ? { ...s, values: v, opts: s.opts! } : undefined
    const issue = fieldIssue(fd, raw[fd.k], alto ? altosDe(alto).total : v[fd.k]), bajo = alto && muyBajo(alto, cfg)
    if (issue?.level === 'error') out[fd.k] = issue
    else if (bajo) out[fd.k] = { level: 'error', text: bajo }
    else if (issue) out[fd.k] = issue
  }
  // Editado en 3D: si algo ya no cabe, no se cotiza ni se corta.
  if (s.key === DESIGN_KEY && s.design?.v === 2 && s.opts && !out.ancho && !out.alto && !out.fondo) for (const f of acomodoDe({ ...s, values: v, opts: s.opts }, cfg).faltas) out[({ x: 'ancho', y: 'alto', z: 'fondo' } as const)[f.eje]] ??= { level: 'error', text: f.texto }
  if (raw.patas !== undefined && s.opts?.apoyo === 'madera' && CON_PATAS.includes(s.key) && !((readNumber(raw.patas) ?? 0) > 0)) out.patas = { level: 'error', text: raw.patas.trim() && readNumber(raw.patas) === null ? 'Solo números en: Patas' : 'Falta: Patas' }
  return out
}

export type BaseState = { key: string; values: Record<string, number>; opts: BaseOpts; /** Solo con key = 'cocina'. */ kitchen?: KitchenState; /** Solo con key = 'disenador': el mueble armado en el diseñador. */ design?: import('./design').Design }

export function defaultOpts(cfg: Pick<QuoterConfig, 'esp'>, t: Template): BaseOpts {
  return { esp: cfg.esp, veta: false, suave: true, cubierta: false, iguales: 1, fondo: t.fondo, estilo: 'A', ...(t.ruedas && { apoyo: 'ruedas' as const }), ...(t.apoyo && { apoyo: t.apoyo }), ...(CON_CAJ50.includes(t.key) && { caj50: true }) }
}
/** Los de cocina que se pueden poner en un banco de material. Las cajoneras no: van completas. */
export const CON_BANCO = ['coc_bajo', 'coc_fregadero', 'esquinero_L']
/** Va solo con marco y puertas, en un banco de material. Sin puertas no hay marco que poner. */
export const enBanco = (s: BaseState): boolean => !!s.opts.banco && CON_BANCO.includes(s.key) && (s.key === 'esquinero_L' || int({ ...defaultValues(templateOf(s.key)), ...s.values }.puertas) > 0)
/** La puerta del esquinero en L y lo que tapa su panel ciego cuando va en banco de material (mm). */
export const ESQUINA_BANCO = { puerta: 300, panel: 350 }
/** Los que llevan su cajonera de 50. */
export const CON_CAJ50 = ['ropero', 'closet_corredizo']

/** Toda la cocina: el despiece de cada módulo junto. Los paneles de ajuste van como piezas sueltas. */
function kitchenBuild(k: KitchenState, o: BaseOpts, cfg: Pick<QuoterConfig, 'holgCajon'> & StyleCfg): Built {
  const all: Built[] = []
  const loose: BPiece[] = []
  for (const m of modulesOf(k)) {
    if (m.kind === 'ajuste') {
      const c = tonoAjuste(k, m)
      if (m.ancho > 0) loose.push({ n: 'Panel de ajuste', l: 776, a: m.ancho, q: 1, e: 'D---', ...(c && { tono: c.n }) })
      continue
    }
    const st = moduleState(m, o, k)
    if (!st) continue
    const b = buildBase(st, cfg)
    all.push({ ...b, pieces: pintaPiezas(b.pieces, tonosModulo(k, m)) })
  }
  // Lo que no es tablero de cada módulo (perfil gola, pintura de frentes…), sumado por nombre.
  const extras: Extra[] = []
  for (const x of all.flatMap((b) => b.extras ?? [])) {
    const same = extras.find((y) => y.name === x.name)
    if (same) { same.qty = Math.round((same.qty + x.qty) * 100) / 100; if (x.hrs) same.hrs = (same.hrs ?? 0) + x.hrs; if (x.quita) same.quita = (same.quita ?? 0) + x.quita }
    else extras.push({ ...x })
  }
  return {
    pieces: [...all.flatMap((b) => b.pieces), ...loose],
    hw: all.reduce((a, b) => sumHw(a, b.hw), noHw()),
    puertas: all.reduce((a, b) => a + b.puertas, 0),
    cajones: all.reduce((a, b) => a + b.cajones, 0),
    notes: [...new Set(all.flatMap((b) => b.notes))],
    ...(extras.length && { extras }),
  }
}

// ——— Estilos de la biblioteca: gola, shaker y corredera oculta ———

/** Bajos de cocina que llevan el perfil gola embutido. */
export const GOLA_BAJOS = ['coc_bajo', 'coc_caj', 'coc_fregadero']
/** Alacenas: con gola la puerta baja de la caja para abrir con los dedos. */
export const GOLA_ALTOS = ['alacena', 'sobre_refri', 'esquinero_alto']
/** Torres: con gola se cotizan con push-open. */
export const GOLA_TORRES = ['torre', 'columna_horno']
export const golaFits = (key: string) => key === 'cocina' || GOLA_BAJOS.includes(key) || GOLA_ALTOS.includes(key) || GOLA_TORRES.includes(key)
/** Lo que se le quita al frente de arriba para que entre la mano bajo el perfil L (mm). */
export const GOLA_LUZ = GOLA.luz
/** Lo que se reparten las dos tapas que comparten un perfil C (mm). */
export const GOLA_C = GOLA.c
/** Lo que baja la puerta de una alacena con gola (mm). */
export const GOLA_UNERO = 20
/** Ancho de las tiras del marco shaker (mm). */
export const SHAKER_MARCO = 70
/** Filas de perfil gola de una cajonera: L arriba y un C por cada dos cajones. */
export const golaRows = (cajones: number) => (cajones >= 2 ? 1 + fl(cajones / 2) : 1)

/**
 * Aplica el estilo elegido a un mueble ya armado (medidas todavía como las dio la plantilla: la puerta trae el alto en
 * `l` y la tapa de cajón en `a`). Son reglas de taller generales: el saque y la luz exacta se verifican con el perfil y
 * la corredera que se compren.
 */
type StyleCfg = Partial<Pick<QuoterConfig, 'corrAlto' | 'corrAncho' | 'corrRiel' | 'golaLuz' | 'golaC' | 'golaUnero' | 'shakerMarco'>>

function styleBuilt(b: Built, key: string, W: number, o: BaseOpts, cfg: StyleCfg = {}): Built {
  const LUZ = cfg.golaLuz ?? GOLA_LUZ, C = cfg.golaC ?? GOLA_C, UNERO = cfg.golaUnero ?? GOLA_UNERO, MARCO = clamp(cfg.shakerMarco ?? SHAKER_MARCO, 30, 150)
  const gola = !!o.gola && golaFits(key)
  const shaker = o.frente === 'shaker'
  const oculta = o.corredera === 'oculta' && b.cajones > 0
  if (!gola && !shaker && !oculta) return b
  let pieces = b.pieces.map((p) => ({ ...p }))
  const hw = { ...b.hw, corr: { ...b.hw.corr } }
  const notes = [...b.notes]
  const extras = [...(b.extras ?? [])]
  const isDoor = (p: BPiece) => p.n.startsWith('Puerta')
  const isTapa = (p: BPiece) => p.n.startsWith('Tapa de cajón')
  if (gola && GOLA_BAJOS.includes(key) && (b.puertas > 0 || b.cajones > 0)) {
    const rows = b.cajones > 0 ? golaRows(b.cajones) : 1
    const menos = b.cajones > 0 ? fl((LUZ + C * (rows - 1)) / b.cajones) : 0
    for (const p of pieces) {
      if (isDoor(p)) p.l -= LUZ
      else if (isTapa(p)) p.a -= menos
    }
    hw.jal = 0
    extras.push({ name: 'Perfil gola', qty: Math.round((W / 1000) * rows * 100) / 100, unit: 'm', price: 'golaML', hours: 'hGola' })
    notes.push(`Gola: los costados llevan saque para el perfil (L arriba${rows > 1 ? ` y ${rows - 1} C entre cajones` : ''}). Los frentes ya salen más cortos para que entre la mano; verifica el saque con tu perfil.`)
  } else if (gola && GOLA_ALTOS.includes(key) && b.puertas > 0) {
    for (const p of pieces) if (isDoor(p)) p.l += UNERO
    hw.jal = 0
    notes.push(`Sin jaladera: la puerta baja ${UNERO} mm de la caja para abrir con los dedos.`)
  } else if (gola && GOLA_TORRES.includes(key) && hw.jal > 0) {
    extras.push({ name: 'Push-open', qty: hw.jal, unit: 'pza', price: 'push' })
    hw.jal = 0
    notes.push('Torre en cocina con gola: se cotiza con push-open (el perfil gola vertical se cotiza aparte si lo quieres).')
  }
  if (oculta && o.tv) {
    // Regla de la corredera oculta: la caja mide su hueco menos 12 y el lateral, el largo de la corredera menos 10.
    const mas = (porReglas(o) ? CAJON.menosClaro : HOLGURA_CAJA.normal) - HOLGURA_CAJA.oculta
    const lateral = (l: number) => Math.min(l, slideOf(l) - 10)
    for (const p of pieces) {
      if (p.n.startsWith('Frente y contrafrente de cajón')) p.l += mas
      else if (p.n.startsWith('Lateral de cajón')) p.l = lateral(p.l)
      else if (p.n.startsWith('Fondo de cajón')) { p.a += mas; p.l = lateral(p.l + 2 * o.esp - 8) - 2 * o.esp + 8 }
    }
    notes.push('Corredera oculta: la caja del cajón queda 12 mm más angosta que su hueco, su costado mide 10 mm menos que la corredera y el fondo va remetido 13 mm. Verifica con la ficha de tu corredera.')
  } else if (oculta) {
    for (const p of pieces) {
      if (p.n.startsWith('Frente y contrafrente de cajón')) p.l += 16
      else if (p.n.startsWith('Fondo de cajón')) p.a += 16
    }
    notes.push('Corredera oculta: la caja del cajón queda 10 mm más angosta que el hueco y el fondo va remetido 13 mm. Verifica con la ficha de tu corredera.')
  }
  if (shaker) {
    const marcos: BPiece[] = []
    let m2 = 0
    let lisas = 0
    for (const p of pieces) {
      if (!isDoor(p) && !isTapa(p)) continue
      p.e = '----'
      m2 += (p.l * p.a * p.q) / 1e6
      if (Math.min(p.l, p.a) < 2 * MARCO + 40) { lisas += p.q; continue }
      const L = Math.max(p.l, p.a), A = Math.min(p.l, p.a)
      marcos.push({ n: 'Marco shaker (larguero)', l: L, a: MARCO, q: 2 * p.q, e: '----', mdf: true }, { n: 'Marco shaker (travesaño)', l: A - 2 * MARCO, a: MARCO, q: 2 * p.q, e: '----', mdf: true })
    }
    if (m2 > 0) {
      pieces = [...pieces, ...marcos]
      extras.push({ name: 'Pintura de frentes shaker', qty: Math.round(m2 * 2 * 100) / 100, unit: 'm²', price: 'pintM2', hours: 'hPint' })
      notes.push(`Frentes shaker: marco de MDF delgado de ${MARCO / 10} cm pegado sobre el frente, sin canto y pintados por las dos caras.${lisas ? ` ${lisas === 1 ? 'Un frente queda liso' : `${lisas} frentes quedan lisos`} por ser muy ${lisas === 1 ? 'angosto' : 'angostos'} para el marco.` : ''}`)
    }
  }
  return { ...b, pieces, hw, notes, ...(extras.length && { extras }) }
}

/** Junta varios muebles ya armados en un solo despiece (para el proyecto de la biblioteca). */
export function combineBuilt(list: Built[]): Built {
  return {
    pieces: mergePieces(list.flatMap((b) => b.pieces)),
    hw: list.reduce((a, b) => sumHw(a, b.hw), noHw()),
    puertas: list.reduce((a, b) => a + b.puertas, 0),
    cajones: list.reduce((a, b) => a + b.cajones, 0),
    notes: [],
    extras: list.flatMap((b) => b.extras ?? []),
  }
}

/** Los clósets, y lo hecho en 3D que es un clóset o pasa de la hoja de alto: sus tablas se parten para que quepan. */
const ALTOS = new Set(['closet', 'closet_sencillo', 'ropero', 'closet_corredizo'])
/** Es un clóset empotrado (el hueco de un banco de cocina no lo es). */
const esCajaDeCasa = (s: BaseState): boolean => !!s.design?.empotrado && !s.design.empotrado.banco
const esAlto = (s: BaseState): boolean => (s.key === DESIGN_KEY ? esCajaDeCasa(s) || CLOSET_POR_METRO.includes(s.design?.origen?.key ?? '') || Math.max(s.values.alto, s.values.ancho) > HOJA_ALTO : ALTOS.has(s.key))

/** El mueble con que abre la pestaña. */
export function initialBase(cfg: Pick<QuoterConfig, 'esp'>): BaseState {
  const t = templateOf('coc_bajo')
  return { key: t.key, values: defaultValues(t), opts: defaultOpts(cfg, t) }
}

/** El mueble del catálogo con las reglas de hoy: sale de su mismo 3D, así las piezas y el dibujo son los mismos. Nada si no se puede pasar: se arma como siempre y se dice. */
function conReglasHoy(s: BaseState, cfg: Pick<QuoterConfig, 'holgCajon'> & StyleCfg, v: Record<string, number>, o: BaseOpts): Built | undefined {
  if (s.key === 'esquinero_L' && enBanco(s)) {
    // En la esquina queda un panel ciego en una pared y, en la otra, el marco con su puerta.
    const x = conReglasHoy({ ...s, key: 'coc_bajo', values: { ancho: ESQUINA_BANCO.puerta, alto: v.alto, fondo: v.fondo, puertas: 1, repisas: 0 } }, cfg, { ...v, ancho: ESQUINA_BANCO.puerta, puertas: 1 }, o)
    return x && { ...x, front: undefined, pieces: [...x.pieces, { n: 'Panel de ajuste', l: v.alto - 4, a: ESQUINA_BANCO.panel, q: 1, e: 'D---' }] }
  }
  const d = toDesign(s, cfg)
  if ('no' in d) { const b = templateOf(s.key).build(v, o); return b.puertas + b.cajones ? { ...b, notes: [...b.notes, NOTA_POR_FUERA] } : b }
  return designBuild(d.base.design!, { ...v, ...d.base.values }, { ...o, patas: d.base.opts.patas })
}
/** Lo que se dice cuando un mueble todavía no se arma con las reglas de hoy. */
export const NOTA_POR_FUERA = 'Ojo: este mueble todavía sale como antes, con sus puertas y cajones por fuera. Revisa las medidas antes de cortar.'

/** Arma el mueble: piezas (ya multiplicadas por «cuántos iguales»), herrajes y conteos. */
export function buildBase(s: BaseState, cfg: Pick<QuoterConfig, 'holgCajon'> & StyleCfg): Built {
  const t = templateOf(s.key)
  const v = { ...clampCounts(t, { ...defaultValues(t), ...s.values }), __holg: cfg.holgCajon, ...(cfg.corrAlto != null && { __corrAlto: cfg.corrAlto }), ...(cfg.corrAncho != null && { __corrAncho: cfg.corrAncho }), ...(cfg.corrRiel != null && { __corrRiel: cfg.corrRiel }), ...(cfg.golaLuz != null && { __golaLuz: cfg.golaLuz }), ...(cfg.golaC != null && { __golaC: cfg.golaC }) }
  // `patas` solo cuenta con patas de madera y en los muebles que las llevan: en lo demás es como si no estuviera.
  const patas = patasDe(s), opts: BaseOpts = !patas && s.opts.patas !== undefined ? { ...s.opts, patas: undefined } : s.opts
  const b0 = s.key === 'cocina' ? kitchenBuild(s.kitchen ?? DEFAULT_KITCHEN, s.opts, cfg) : s.key === DESIGN_KEY ? designBuild(s.design ?? DEFAULT_DESIGN, v, opts) : porReglas(s.opts) || enBanco(s) ? conReglasHoy(s, cfg, v, opts) ?? t.build(v, opts) : t.build(v, opts)
  const n = Math.max(1, int(s.opts.iguales))
  const [fw, fh] = s.key === 'cocina' || s.key === DESIGN_KEY ? [0, 0] : t.dims(v)
  // La cocina completa ya trae el estilo en cada módulo.
  const b1 = s.key === 'cocina' ? b0 : styleBuilt(b0, s.key, fw, s.opts, cfg)
  // Lo nuevo que pasa de 2.44 m sale en piezas que sí caben en la hoja; el 3D ya trae sus puertas con fijo.
  const hoja = topeDe(s.opts.tv, s.key === DESIGN_KEY ? s.design : undefined) && esAlto(s) ? aLaHoja(b1.pieces.map(normalize)) : undefined, b: Built = hoja ? { ...b1, pieces: hoja.pieces, notes: [...new Set([...b1.notes, ...hoja.notes])] } : b1
  const sinJal = !!s.opts.gola && golaFits(s.key)
  const marco = s.opts.frente === 'shaker'
  const front0 = (b0.front ?? (fw > 0 && fh > 0 ? autoFront(b0, fw, fh, s.opts.esp) : undefined))?.filter((p) => p.w > 1 && p.h > 1).map((p) => (p.kind === 'open' || (!sinJal && !marco) ? p : { ...p, ...(sinJal && { liso: true }), ...(marco && Math.min(p.w, p.h) >= 2 * clamp(cfg.shakerMarco ?? SHAKER_MARCO, 30, 150) + 40 && { marco: true }) }))
  // La puerta que no cabe en la hoja, con su fijo arriba.
  const front = !hoja || s.key === DESIGN_KEY ? front0 : front0?.flatMap((p) => { const { puerta, fijo } = puertaYFijo(p.kind === 'door' ? p.h : 0); return fijo ? [{ ...p, h: fijo, liso: true }, { ...p, y: p.y + p.h - puerta, h: puerta }] : [p] })
  return {
    pieces: mergePieces(b.pieces.filter((p) => p.q > 0 && p.l > 0 && p.a > 0).map(normalize)).map((p) => ({ ...p, q: p.q * n })),
    hw: scaleHw(b.hw, n), puertas: b.puertas * n, cajones: b.cajones * n, notes: b.notes,
    ...(front && { front }),
    ...(patas > 0 && { patas }),
    ...(b.extras?.length && { extras: b.extras.filter((x) => x.qty > 0).map((x) => ({ ...x, qty: Math.round(x.qty * n * 10) / 10, ...(x.hrs && { hrs: x.hrs * n }), ...(x.quita && { quita: x.quita * n }) })) }),
    ...(b.jalas && { jalas: b.jalas.map((x) => ({ ...x, q: x.q * n })) }),
  }
}

// ——— Acomodo en hojas ———

export type SheetSpec = { l: number; a: number; sierra: number; refile: number }
export type PlacedPiece = { i: number; x: number; y: number; w: number; h: number; rot: boolean }
/** `free`: los huecos que quedan sin usar en la hoja (mm, ya con el refilado), para guardarlos como retazos. */
export type Sheet = { placed: PlacedPiece[]; usedPct: number; free: { x: number; y: number; w: number; h: number }[]; /** Si es un retazo u hoja que ya se tenía: su medida (mm). */ size?: { l: number; a: number }; /** Sentido pedido para el primer corte (solo el acomodo nuevo). */ dir?: 'largo' | 'ancho' }
export type Layout = { sheets: Sheet[]; tooBig: number[] }

/**
 * Guillotina «mejor ajuste por el lado corto»: piezas de mayor a menor, cada una al hueco donde sobre menos por su lado corto,
 * y el hueco se parte por el eje que deja el sobrante más grande. `fixed` = no girar (veta). `idx` dice qué piezas acomodar.
 */
/** Acomodo rápido directo, sin guardar ni mejorar. Lo que se ve en pantalla sale de `BaseResult.board`; este lo usa la base de cama, que cobra por hojas. */
export const packSheets = (pieces: BPiece[], idx: number[], sheet: SheetSpec, fixed: boolean): Layout => optimize(pieces, idx, sheet, fixed, true)

/** Acomodo sencillo de una sola pasada (el de antes); queda de referencia para las pruebas. */
export function packSimple(pieces: BPiece[], idx: number[], sheet: SheetSpec, fixed: boolean): Layout {
  const W = sheet.l - 2 * sheet.refile
  const H = sheet.a - 2 * sheet.refile
  const k = sheet.sierra
  const items: { i: number; w: number; h: number }[] = []
  const tooBig: number[] = []
  for (const i of idx) {
    const p = pieces[i]
    const fits = (p.l <= W && p.a <= H) || (!fixed && p.a <= W && p.l <= H)
    if (!fits) tooBig.push(i)
    else for (let c = 0; c < p.q; c++) items.push({ i, w: p.l, h: p.a })
  }
  items.sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h)
  type Free = { x: number; y: number; w: number; h: number }
  const sheets: { free: Free[]; placed: PlacedPiece[] }[] = []
  for (const it of items) {
    const opts: [number, number, boolean][] = [[it.w, it.h, false]]
    if (!fixed && it.w !== it.h) opts.push([it.h, it.w, true])
    let best: { s: number; f: number; w: number; h: number; rot: boolean; score: number } | undefined
    const tryIn = (s: number) =>
      sheets[s].free.forEach((fr, fi) => {
        for (const [w, h, rot] of opts) {
          if (w > fr.w || h > fr.h) continue
          const score = Math.min(fr.w - w, fr.h - h)
          if (!best || score < best.score) best = { s, f: fi, w, h, rot, score }
        }
      })
    for (let s = 0; s < sheets.length; s++) tryIn(s)
    if (!best) {
      sheets.push({ free: [{ x: 0, y: 0, w: W, h: H }], placed: [] })
      tryIn(sheets.length - 1)
    }
    if (!best) continue
    const sh = sheets[best.s]
    const fr = sh.free.splice(best.f, 1)[0]
    sh.placed.push({ i: it.i, x: fr.x + sheet.refile, y: fr.y + sheet.refile, w: best.w, h: best.h, rot: best.rot })
    const rw = fr.w - best.w - k
    const bh = fr.h - best.h - k
    // Corte a todo lo largo por el lado que deja el sobrante más grande.
    if (rw * fr.h >= bh * fr.w) {
      if (rw > 0) sh.free.push({ x: fr.x + best.w + k, y: fr.y, w: rw, h: fr.h })
      if (bh > 0) sh.free.push({ x: fr.x, y: fr.y + best.h + k, w: best.w, h: bh })
    } else {
      if (bh > 0) sh.free.push({ x: fr.x, y: fr.y + best.h + k, w: fr.w, h: bh })
      if (rw > 0) sh.free.push({ x: fr.x + best.w + k, y: fr.y, w: rw, h: best.h })
    }
  }
  const area = sheet.l * sheet.a
  return { sheets: sheets.map((s) => ({ placed: s.placed, usedPct: Math.round((s.placed.reduce((a, p) => a + p.w * p.h, 0) / area) * 100), free: s.free.map((f) => ({ ...f, x: f.x + sheet.refile, y: f.y + sheet.refile })) })), tooBig }
}

/** Así empiezan los avisos del estándar del taller dentro de las notas del mueble (`calcBase`): la pantalla los saca a la vista. */
export const STD_NOTE = 'Aviso de estándar: '
/** Tope de «¿Cuántos iguales?». */
export const MAX_IGUALES = 99

// ——— Resultado ———

/** Metros de canto delgado y grueso (sin desperdicio). */
export function edgeLength(pieces: BPiece[]): { d: number; g: number } {
  let d = 0
  let g = 0
  for (const p of pieces) {
    p.e.split('').forEach((c, i) => {
      const len = ((i < 2 ? p.l : p.a) * p.q) / 1000
      if (c === 'D') d += len
      if (c === 'G') g += len
    })
  }
  return { d, g }
}

export type BaseResult = {
  /** Es el mueble de referencia tal cual (ver `Template.ref`). */
  exacto?: boolean
  /** Su precio es por metro lineal del mueble completo (precioMetro.ts). */
  porMetro?: boolean
  built: Built
  /** Hojas de tablero y de fondo. Se acomodan hasta que alguien las lee: el precio no depende de ellas. */
  board: SheetPlan
  mdf: SheetPlan
  boardIdx: number[]
  mdfIdx: number[]
  /** Metros de canto ya con el 10 % de desperdicio. */
  edge: { d: number; g: number }
  tornillos: number
  screws: { t50: number; t30: number; t17: number }
  angulos: number
  tramos: number
  apoyo: { tipo: Apoyo; n: number; /** Alto de cada pata de madera (mm), si se dijo. */ alto?: number }
  tapas: number
  clavos: number
  deslizadores: number
  /** Pesos. */
  material: number
  /** Desglose del material en pesos. */
  parts: [string, number][]
  hours: number
  /** m² de tablero en piezas (sin contar fondos de 3 mm). */
  m2: number
  /** Precio por el estándar del taller ($, sin redondear ni flete); sin él (`m2Precio` en 0) se cobra costo + ganancia. */
  precio?: number
}

export function sheetOf(cfg: Pick<QuoterConfig, 'hojaL' | 'hojaA' | 'sierra' | 'refile'>): SheetSpec {
  return { l: cfg.hojaL, a: cfg.hojaA, sierra: cfg.sierra, refile: cfg.refile }
}

/** Hoja de fondo de 3 mm: no se refila. */
const mdfSheet = (cfg: Pick<QuoterConfig, 'sierra'>): SheetSpec => ({ l: MDF_SHEET.l, a: MDF_SHEET.a, sierra: cfg.sierra, refile: 0 })
/** El acomodo del tablero y del fondo de una lista de piezas, con la hoja y el disco de «Mis costos». */
export function planesDe(pieces: BPiece[], cfg: Pick<QuoterConfig, 'hojaL' | 'hojaA' | 'sierra' | 'refile'>, veta: boolean): { board: LectorPlan; mdf: LectorPlan; boardIdx: number[]; mdfIdx: number[] } {
  const boardIdx = pieces.flatMap((p, i) => (p.mdf ? [] : [i])), mdfIdx = pieces.flatMap((p, i) => (p.mdf ? [i] : []))
  return { board: lectorPlan(pieces, boardIdx, sheetOf(cfg), { veta }), mdf: lectorPlan(pieces, mdfIdx, mdfSheet(cfg), { veta: false }), boardIdx, mdfIdx }
}
/** Dos piezas con la misma llave salen de la misma hoja. */
export const tablaKey = (m?: Tabla): string => (m ? `${tablaBase(m)}${m.aparte ? '|veta' : ''}` : '')
/** Material y grueso, sin fijarse en la veta. */
export const tablaBase = (m?: Tabla): string => (m ? `${m.t.trim().toLowerCase()}|${m.esp}` : '')
/** «melamina 15», «melamina 15 con veta», «MDF 15», «madera 18». */
export const tablaNombre = (m?: Tabla): string => (m ? `${m.t.toLowerCase() === 'mdf' ? 'MDF' : m.t} ${m.esp}${m.aparte ? ' con veta' : ''}` : 'tablero')
/** Anota en cada pieza de qué tablero sale (los fondos de 3 mm van aparte). Lo que va de otro color sale de su propia hoja. */
export const conTabla = (ps: BPiece[], t: string, esp: number, veta = false): BPiece[] => ps.map(({ tono, ...p }) => (p.mdf ? p : { ...p, mat: { t: tono ? `${t} ${tono}` : t, esp, ...(veta && { veta }) } }))
/** Las piezas de un mueble para la Lista de cortes: cada una dice su tablero («madera 18»), para que llegue con su nombre y su grueso. */
export const piezasDe = (s: BaseState, ps: BPiece[]): BPiece[] => conTabla(ps, s.opts.tablero ?? 'melamina', s.opts.esp, s.opts.veta)
/** Los tableros que en la lista van con veta y también lisos. */
const enLosDos = (ps: BPiece[]): Set<string> => { const de = (veta: boolean) => new Set(ps.filter((p) => !p.mdf && p.mat && !!p.mat.veta === veta).map((p) => tablaBase(p.mat))), lisos = de(false); return new Set([...de(true)].filter((k) => lisos.has(k))) }
/** Si un mueble con veta y otro liso comparten material y grueso. */
export const mezclaVeta = (ps: BPiece[]): boolean => enLosDos(ps).size > 0
/** Con veta y liso del mismo material y grueso son dos colores: los de veta quedan en su propio tablero. */
export function apartaVeta(ps: BPiece[]): BPiece[] {
  const dos = enLosDos(ps)
  return dos.size ? ps.map((p) => (!p.mdf && p.mat?.veta && dos.has(tablaBase(p.mat)) ? { ...p, mat: { ...p.mat, aparte: true } } : p)) : ps
}
/** Un tablero de la lista con sus piezas (`idx`: su lugar en ella). */
export type GrupoTablero = { key: string; nombre: string; mat?: Tabla; veta: boolean; idx: number[] }
/** Los tableros distintos de una lista de piezas, sin los fondos. Las que no dicen de cuál son van con el primero. */
export function tablerosDe(pieces: BPiece[]): GrupoTablero[] {
  const primera = pieces.find((p) => !p.mdf && p.mat)?.mat, por = new Map<string, GrupoTablero>()
  pieces.forEach((p, i) => {
    if (p.mdf) return
    const mat = p.mat ?? primera, key = tablaKey(mat), g = por.get(key)
    if (g) { g.idx.push(i); g.veta ||= !!p.mat?.veta } else por.set(key, { key, nombre: tablaNombre(mat), ...(mat && { mat }), veta: !!p.mat?.veta, idx: [i] })
  })
  return [...por.values()]
}
/** «1 hoja de melamina 15 + 1 de madera 18»; con un solo tablero, «2 hojas de tablero». */
export const hojasTexto = (l: { nombre: string; hojas: number }[]): string => (l.length > 1 ? l : l.map((x) => ({ ...x, nombre: 'tablero' }))).map((x, i) => `${x.hojas}${i ? '' : x.hojas === 1 ? ' hoja' : ' hojas'} de ${x.nombre}`).join(' + ')
/** Agrega `board` y `mdf` como propiedades que se calculan al leerlas. */
export function conAcomodo<T extends object>(r: T, p: { board: LectorPlan; mdf: LectorPlan }): T & { board: SheetPlan; mdf: SheetPlan } {
  return Object.defineProperties(r, { board: { enumerable: true, get: () => p.board() }, mdf: { enumerable: true, get: () => p.mdf() } }) as T & { board: SheetPlan; mdf: SheetPlan }
}

type SinHojas = Omit<BaseResult, 'board' | 'mdf'>

/**
 * El despiece con su costo y su precio. El precio sigue el estándar del taller (`cfg.m2Precio` por m² de tablero en
 * piezas, ver `calcBaseRaw`). Si el mueble tiene precio de lista (`Template.lista`, con sus medidas de fábrica) o de
 * referencia (`Template.ref`), ese mueble sale en ese precio y las demás medidas, cajones o materiales en proporción.
 */
export function calcBase(s: BaseState, cfg: QuoterConfig): BaseResult {
  const r = calcListed(s, cfg)
  // Lo que se sale del estándar del taller (puertas muy anchas, repisas largas sin apoyo, piezas que no caben en la hoja) sale como aviso.
  const tarja = s.key === 'coc_fregadero' || (s.key === DESIGN_KEY && s.design?.origen?.key === 'coc_fregadero' && !s.design.cuerpos?.some((c) => c.nueva)) ? avisoTarja(s.values.ancho, s.values.fondo, s.opts.esp) : undefined
  const avisos = [...(tarja ? [tarja] : []), ...standardWarnings(r.built.pieces, cfg, usoDe(s.key), s.opts.esp)].map((w) => `${STD_NOTE}${w}`)
  const { board, mdf } = planesDe(r.built.pieces, cfg, s.opts.veta)
  const notes = [...r.built.notes, ...avisos].map(notaCm)
  return conAcomodo({ ...r, built: { ...r.built, notes } }, { board, mdf })
}

// Lo ya calculado, amarrado al objeto de costos: al guardar otros en «Mis costos» empieza de cero.
const memos = new WeakMap<QuoterConfig, Map<string, BaseResult>>()
/** Tope por si se teclean muchas medidas distintas en un rato. */
const MEMO_MAX = 600

/** `calcBase` guardado por mueble, medidas y opciones, para no acomodar las mismas hojas varias veces. No se modifica lo que regresa. */
export function calcBaseOnce(s: BaseState, cfg: QuoterConfig): BaseResult {
  let memo = memos.get(cfg)
  if (!memo) memos.set(cfg, (memo = new Map()))
  const key = JSON.stringify(s)
  let r = memo.get(key)
  if (!r) {
    if (memo.size >= MEMO_MAX) memo.clear()
    memo.set(key, (r = calcBase(s, cfg)))
  }
  return r
}

export const LISTA_NOTE = 'Precio amarrado a tu precio de lista'
/** El precio de referencia del mueble (el carrito de $1,299, que va sin flete): el del catálogo y ese mismo ya pasado al 3D. */
export const precioRef = (s: Pick<BaseState, 'key' | 'design'>) => templateOf(s.key === DESIGN_KEY && s.design?.origen?.lista ? s.design.origen.key : s.key).ref
/** Uno con precio de lista ya pasado al 3D al que se le movió algo: su precio ya no es el del catálogo. */
export function listaCambiada(s: BaseState): boolean {
  const o = s.key === DESIGN_KEY ? s.design?.origen : undefined
  if (!o?.lista) return false
  const { origen: _o, ...d } = sinTonos(s.design!), que = ({ tv: _t, iguales: _n, ...x }: BaseOpts) => x
  return stableKey([d, s.values, que(s.opts)]) !== stableKey([o.lista.design, o.lista.mide, que(o.opts)])
}
type EnLista = { /** Lo que vale en el catálogo ($). */ lista: number; /** Lo que da por m² recién pasado al 3D ($): completo y sin lo que va aparte. */ igual: number; solo: number; /** Lo que cuesta lo que ya traía aparte ($). */ aparte: number }
const listas = new WeakMap<QuoterConfig, WeakMap<object, Map<string, EnLista | undefined>>>()
/** Contra qué se compara un diseño que salió de un mueble con precio de lista. No depende de lo que se le mueva: al arrastrar se saca una sola vez. */
function listaEn3D(s: BaseState, cfg: QuoterConfig): EnLista | undefined {
  const o = s.design!.origen!, l = o.lista!, opts: BaseOpts = { ...o.opts, tv: s.opts.tv, iguales: s.opts.iguales }, key = `${s.opts.tv} ${s.opts.iguales}`
  let por = listas.get(cfg)
  if (!por) listas.set(cfg, (por = new WeakMap()))
  let m = por.get(o)
  if (!m) por.set(o, (m = new Map()))
  if (!m.has(key)) {
    const lista = calcListed({ key: o.key, values: l.de, opts }, cfg).precio, base: BaseState = { key: DESIGN_KEY, values: l.mide, opts, design: l.design }, igual = calcBaseRaw(base, cfg).precio, solo = calcBaseRaw({ ...base, design: soloMueble(l.design) }, cfg).precio
    m.set(key, lista != null && igual! > 0 && solo! > 0 ? { lista, igual: igual!, solo: solo!, aparte: costoAparte(base, cfg) } : undefined)
  }
  return m.get(key)
}
/** Las piezas y el dinero, sin las hojas (el precio no depende del acomodo). */
function calcListed(s: BaseState, cfg: QuoterConfig): SinHojas {
  const tv = s.opts.tv ?? s.kitchen?.tv
  // Lo nuevo con precio de referencia (el carrito de $1,299) sale en su precio tal cual, sin redondearlo a 50.
  const refer = precioRef(s)
  if ((tv ?? 0) >= 3 && refer) {
    const r = calcListed(sellarBase(s, 2), cfg), p = refer.pesos * Math.max(1, int(s.opts.iguales))
    // En 3D, uno apenas más chico no sale más caro por el redondeo a $50.
    const tope = s.key === DESIGN_KEY && r.precio != null && r.precio < p && a50(r.precio) >= p && Math.abs((listaEn3D(s, cfg)?.lista ?? 0) - p) < 0.005
    return { ...r, ...(r.precio != null && (tope || Math.abs(r.precio - p) < 0.005) && { precio: p, exacto: true }) }
  }
  const metro = (tv ?? 0) >= 3 ? porMetro(s, cfg) : undefined
  if (metro != null) {
    const r = calcBaseRaw(s, cfg)
    if (!porReglas(s.opts) || s.key === DESIGN_KEY) return { ...r, precio: metro, porMetro: true }
    // Las reglas de hoy solo cambian las piezas: el material y las horas de la cuenta son los de siempre.
    const was = calcBaseRaw(sellarBase(s, 4), cfg)
    return { ...r, material: was.material, parts: was.parts, hours: was.hours, m2: was.m2, precio: metro, porMetro: true }
  }
  if (s.opts.cobro === 'material' && cobroDe(s) && !s.design?.origen?.lista) return calcBaseRaw(s, cfg)
  if (tv && !PRECIO_NUEVO.has(s.key)) {
    // Piezas corregidas con el dinero de siempre: el material, las horas, los m² y el precio salen del despiece de antes.
    const { precio: _p, ...now } = calcBaseRaw(s, cfg)
    const was = calcListed(sinTvBase(s), cfg)
    const lista = was.built.notes.filter((n) => n.startsWith(LISTA_NOTE))
    return { ...now, built: { ...now.built, notes: [...now.built.notes, ...lista] }, material: was.material, parts: was.parts, hours: was.hours, m2: was.m2, ...(was.precio != null && { precio: was.precio }) }
  }
  const r = calcBaseRaw(s, cfg)
  if (s.key === DESIGN_KEY && s.design?.origen?.lista) {
    const k = r.precio == null ? undefined : listaEn3D(s, cfg)
    if (!k) return r
    const o = s.design.origen, note = `${LISTA_NOTE}: $${Math.round(k.lista).toLocaleString('es-MX')} «${templateOf(o.key).name}» como estaba en el catálogo. Lo que le cambies sube o baja en proporción a su material; la luz, el vidrio y la cubierta comprada van a su costo con tu ganancia. Por m² (sin lista) este saldría en $${a50(r.precio!).toLocaleString('es-MX')}.`
    // Lo que va aparte no lleva el descuento de la lista: a su costo con su ganancia. Si se le quita algo que ya traía, baja lo que ahí valía.
    const { sin, cuesta } = agregados(s, cfg), gana = 1 + cfg.margen / 100, mas = gana * (costoAparte(sin, cfg) - k.aparte), solo = calcBaseRaw({ ...s, design: soloMueble(s.design) }, cfg).precio!
    return { ...r, precio: Math.max(0, k.lista * (solo / k.solo) + mas * (mas < 0 ? Math.min(1, k.lista / k.igual) : 1)) + gana * cuesta, built: { ...r.built, notes: [...r.built.notes, note] } }
  }
  const t = templateOf(s.key)
  const anchor = t.ref ?? (t.lista ? { v: {}, pesos: t.lista } : undefined)
  if (!anchor || r.precio == null) return r
  const rv = { ...defaultValues(t), ...anchor.v }
  const ref = calcBaseRaw({ key: s.key, values: rv, opts: { ...defaultOpts(cfg, t), ...(tv && { tv }) } }, cfg)
  if (!(ref.precio! > 0)) return r
  const note = `${LISTA_NOTE}: $${anchor.pesos.toLocaleString('es-MX')} el de ${t.dims(rv).filter((x) => x > 0).join(' × ')} mm. Por m² (sin lista) este saldría en $${(Math.ceil(r.precio / 50) * 50).toLocaleString('es-MX')}.`
  return { ...r, precio: (anchor.pesos * r.precio) / ref.precio!, built: { ...r.built, notes: [...r.built.notes, note] } }
}

/** Lo que cuesta un mueble con su despiece: material y horas, en pesos. */
const costoRaw = (s: BaseState, cfg: QuoterConfig) => { const r = calcBaseRaw(s, cfg); return r.material + r.hours * costoHora(cfg) }
/** Lo que cuesta lo que un diseño lleva aparte del puro mueble. */
const costoAparte = (s: BaseState, cfg: QuoterConfig) => costoRaw(s, cfg) - costoRaw({ ...s, design: soloMueble(s.design!) }, cfg)

/** Los que se cobran por metro aunque se editen en 3D: `origen.key` de su diseño (`cot_closet` es el cotizado por medidas). */
export const CLOSET_POR_METRO = ['closet', 'ropero', 'closet_corredizo', 'cot_closet']
/** El clóset, ropero o clóset corredizo de Bases como lo ve la cuenta por metro; nada si es otro mueble. Editado en 3D se cuenta lo que trae su diseño. */
export function closetDe(s0: BaseState): Closet | undefined {
  const s = s0.key === DESIGN_KEY && s0.design ? { ...s0, design: sinDeArriba(s0.design) } : s0, x = vistoCloset(s)
  return x && conTope(s.opts.tv) ? { ...x, paredes: paredesDe(s) } : x
}
/** Empotrado, con paredes o con paredes y más trabajo. */
function paredesDe(s: BaseState): Paredes {
  return s.design?.empotrado ? 0 : s.opts.dificil ? 2 : 1
}
function vistoCloset(s: BaseState): Closet | undefined {
  if (s.key === DESIGN_KEY) {
    const key = s.design?.origen?.key ?? ''
    // El empotrado siempre es un clóset: va por metro igual que los demás, aunque lleve menos madera.
    const emp = esCajaDeCasa(s) ? s.design!.empotrado : undefined
    if (!emp && !CLOSET_POR_METRO.includes(key) && !(s.opts.cobro === 'metro' && conTope(s.opts.tv))) return undefined
    // Las puertas del maletero no cuentan aparte: el precio por metro es del clóset completo.
    const L = acomodoDe(s), suyos = new Map(conTope(s.opts.tv) ? [undefined, ...(s.design!.cuerpos ?? [])].map((c) => [c?.id, deMaletero((c?.design ?? s.design!).root)]) : []), de = (part: string) => L.boxes.filter((b) => b.ref?.part === part && !(part === 'puerta' && suyos.get(b.ref.cuerpo)?.has(b.ref.node!)))
    return {
      ancho: s.values.ancho, alto: s.values.alto, fondo: s.values.fondo, sinFondo: !(emp ? emp.antes.fondo : s.design!.fondo || s.design!.cuerpos?.some((c) => c.nueva && c.design.fondo)), puertas: de('puerta').length, corrediza: de('puerta').some((b) => b.corre != null), cajones: L.cajones,
      // En las torres y el ropero las repisas ya van en el metro; en el corredizo cuentan las que pasan de lo normal.
      repisas: key === 'closet_corredizo' || key === 'cot_closet' || !key ? de('repisa').length : 0, tubos: de('tubo').length,
    }
  }
  const t = templateOf(s.key)
  const v = clampCounts(t, { ...defaultValues(t), ...s.values }), sinFondo = s.opts.fondo === 'ninguno'
  const dim = { ancho: v.ancho, alto: v.alto, fondo: v.fondo, sinFondo }
  if (s.key === 'closet') {
    const n = Math.max(1, int(v.torres))
    return { ...dim, ancho: n * TOWER, fondo: TOWER, puertas: v.corrediza ? 2 : n * int(v.puertas), corrediza: !!v.corrediza, cajones: n * int(v.cajones), repisas: 0, tubos: n * int(v.tubos) }
  }
  if (s.key === 'ropero') return { ...dim, puertas: v.corrediza ? 2 : int(v.puertas), corrediza: !!v.corrediza, cajones: int(v.cajones), repisas: 0, tubos: Math.min(Math.max(1, int(v.secciones)), int(v.tubos)) }
  if (s.key === 'closet_corredizo') return { ...dim, puertas: 2, corrediza: true, cajones: int(v.cajones), repisas: int(v.repisas), tubos: int(v.tubos) }
  return undefined
}

/** Los espacios de un maletero que lleva sus propias puertas, si abajo hay otras. */
function deMaletero(n: DNode): Set<string> | undefined {
  if (n.kind === 'leaf') return n.dentro && deMaletero(n.dentro)
  const hojas = (x: DNode): string[] => (x.kind === 'leaf' ? (/^puertas?$/.test(x.fill) ? [x.id] : []) : x.parts.flatMap(hojas))
  if (!n.maletero) return undefined
  const [a, ...r] = n.parts
  return r.some((x) => hojas(x).length) ? new Set(hojas(a)) : undefined
}

/** ¿Es un clóset de los que se pueden cobrar por metro o por material? El hecho desde cero cuenta si es alto; el empotrado, siempre. */
export function puedeSerCloset(s: BaseState): boolean {
  const d = s.key === DESIGN_KEY ? s.design : undefined, key = d?.origen?.key
  if (!d) return CLOSET_POR_METRO.includes(s.key)
  return esCajaDeCasa(s) || CLOSET_POR_METRO.includes(key ?? '') || (!key && !d.sinCaja && !d.empotrado && altosDe(s).total >= 1500 && s.values.fondo >= 450)
}
/** Cómo se cobra: lo que él escogió o lo normal (los clósets y todo lo empotrado, por metro; lo demás, por material). */
export function cobroDe(s: BaseState): 'metro' | 'material' | undefined {
  if (!conTope(s.opts.tv) || !puedeSerCloset(s)) return undefined
  return s.opts.cobro ?? (s.key !== DESIGN_KEY || s.design?.empotrado || s.design?.origen ? 'metro' : 'material')
}
export type DosPrecios = { /** Pesos por mueble, sin flete. */ metro: number; material: number; va: 'metro' | 'material'; /** Con cuál se gana más; `igual` si casi da lo mismo. */ mejor: 'metro' | 'material' | 'igual'; paredes: Paredes }
/** El mismo clóset cobrado de las dos formas, para que él escoja; nada si no es un clóset o el precio por metro está apagado. */
export function dosPrecios(s: BaseState, cfg: QuoterConfig): DosPrecios | undefined {
  const va = cobroDe(s)
  if (!va) return undefined
  const n = Math.max(1, int(s.opts.iguales)), con = (cobro: 'metro' | 'material') => { const r = calcListed({ ...s, opts: { ...s.opts, cobro } }, cfg); return cobro === 'metro' && !r.porMetro ? undefined : r.precio ?? r.material * (1 + cfg.margen / 100) + r.hours * costoHora(cfg) * (1 + cfg.margen / 100) }
  const metro = con('metro'), material = con('material')
  return metro && material ? { metro: a50(metro / n), material: a50(material / n), va, mejor: cualConviene(metro, material), paredes: paredesDe(s) } : undefined
}
/** Con menos de 4 % de diferencia da lo mismo. */
export const cualConviene = (metro: number, material: number): DosPrecios['mejor'] => (Math.abs(metro - material) <= 0.04 * Math.max(metro, material) ? 'igual' : metro > material ? 'metro' : 'material')

/** Metros que se cobran de una cocina: el largo de sus paredes, con cada esquina contada una sola vez (60 cm). */
export function metrosCocina(k: KitchenState): number {
  const largo = walls(k).reduce((a, p) => a + wallLen(k, p), 0) / 1000
  return Math.max(0, largo - 0.6 * (k.forma === 'L' ? 1 : k.forma === 'U' ? 2 : 0))
}

/** Lo que se cobra por una alacena suelta con su despiece ($, sin redondear). */
export function precioAlacena(cfg: QuoterConfig, v: { ancho: number; alto?: number; fondo?: number; puertas?: number; repisas?: number }): number {
  const t = templateOf('alacena')
  const s: BaseState = { key: 'alacena', values: { ...defaultValues(t), ...v }, opts: { ...defaultOpts(cfg, t), tv: 2 } }
  return calcListed(s, cfg).precio ?? costoRaw(s, cfg) * (1 + cfg.margen / 100)
}

/** Lo que se cobra: de $50 en $50, para arriba. */
const a50 = (x: number) => Math.ceil(x / 50 - 1e-9) * 50
/** La alacena suelta vale lo que da su despiece: la de un metro de fábrica, redondeada como se cobra. */
export const alacenaPorMetro = (cfg: QuoterConfig) => a50(precioAlacena(cfg, { ancho: 1000 }))
/** Lo que se cobra por metro de los muebles de abajo de una cocina, ya sin las alacenas ni la cubierta (que van aparte). */
export const bajoPorMetro = (cfg: QuoterConfig): number | undefined => (cfg.cocinaMl > 0 ? Math.max(cfg.cocinaMl / 3, cfg.cocinaMl - alacenaPorMetro(cfg) - (1 + cfg.margen / 100) * cfg.cubML) : undefined)
/** `origen.key` de los bajos de cocina cotizados por medidas o por metro que se editan en 3D: siguen cobrándose por metro. */
export const BAJO_POR_METRO = 'cot_bajo'

/** El puro mueble, sin lo que no va en el metro ni en el precio de lista: LED, vidrio, accesorios, jaladeras especiales, cubierta comprada y las piezas que él le agregó. Eso se cobra aparte. */
function soloMueble(dis: Design): Design {
  const { extras: _e, cubierta, ...d } = sinAcc(sinJalas(dis))
  const libres = d.libres?.filter((p) => !p.nueva)
  return { ...d, ...(cubierta?.mat === 'tablero' && { cubierta }), ...(libres && { libres }), ...(d.cuerpos && { cuerpos: d.cuerpos.map((c) => ({ ...c, design: soloMueble(c.design) })) }), ...(!d.sinCaja && { root: sinVidrio(d.root) }) }
}

/**
 * Lo que él agregó y se cobra siempre, aunque al mueble se le quite otra cosa: sus accesorios y las jaladeras con precio propio. `sin`: el
 * mueble sin eso (los frentes sin jaladera siguen sin ella); `cuesta`: lo que valen puestos ($, sin ganancia).
 */
function agregados(s: BaseState, cfg: QuoterConfig): { sin: BaseState; cuesta: number } {
  const cara = (j?: Jala | null) => !!j && !!jalaDe(j.k).precio, hoja = (n: DNode): boolean => (n.kind === 'split' ? n.parts.some(hoja) : !!n.jalas?.some(cara) || (!!n.dentro && hoja(n.dentro))), d = s.design
  const caras = (x: Design): boolean => cara(x.jala) || hoja(x.root) || !!x.cuerpos?.some((c) => caras(c.design))
  if (!d || (!accsTodos(d).length && !caras(d))) return { sin: s, cuesta: 0 }
  const normal = (n: DNode): DNode => (n.kind === 'split' ? { ...n, parts: n.parts.map(normal) } : { ...n, ...(n.jalas && { jalas: n.jalas.map((j) => (cara(j) ? null : j)) }), ...(n.dentro && { dentro: normal(n.dentro) }) })
  const quita = ({ jala, ...x }: Design): Design => ({ ...x, ...(jala && !cara(jala) && { jala }), root: normal(x.root), ...(x.cuerpos && { cuerpos: x.cuerpos.map((c) => ({ ...c, design: quita(c.design) })) }) }), sin = { ...s, design: sinAcc(quita(d)) }
  return { sin, cuesta: Math.max(0, costoRaw(s, cfg) - costoRaw(sin, cfg)) }
}

/** El precio por metro de «Mis costos» (clóset completo, cocina con todo) aplicado a este mueble; nada si no va por metro. */
function porMetro(s: BaseState, cfg: QuoterConfig): number | undefined {
  const suyo = s.key === DESIGN_KEY ? s.design?.origen?.key : undefined
  const t = templateOf(suyo && TEMPLATES.some((x) => x.key === suyo) ? suyo : s.key), n = Math.max(1, int(s.opts.iguales)), gana = 1 + cfg.margen / 100
  const closet = cobroDe(s) === 'material' ? undefined : closetDe(s)
  if (closet) {
    const precio = precioCloset(closet, cfg)
    if (precio == null) return undefined
    // Tablero, frentes, correderas o patas distintas de las normales: lo que cuesten de más, con su ganancia.
    const normal: BaseState = { ...s, opts: { ...defaultOpts(cfg, t), caj50: s.opts.caj50, suave: s.opts.suave, fondo: s.opts.fondo, estilo: s.opts.estilo, esp: s.opts.esp, iguales: n, tv: s.opts.tv ?? 3, ...(s.opts.dificil && { dificil: true }), ...(s.opts.cobro && { cobro: s.opts.cobro }) }, ...(s.key === DESIGN_KEY && s.design && { design: soloMueble(sinDeArriba(s.design)) }) }
    const { sin, cuesta } = agregados(s, cfg)
    return n * precio + gana * (Math.max(0, costoRaw(sin, cfg) - costoRaw(normal, cfg)) + cuesta)
  }
  if (s.key === DESIGN_KEY && s.design?.origen?.key === BAJO_POR_METRO && cfg.cocinaMl > 0) {
    // Los bajos por medidas que ya se editan en 3D: el de siempre de ese largo vale su metro y este, en proporción a lo que cuesta. La cubierta,
    // el vidrio, la luz, otro tablero y lo que él agregó van aparte, a su costo con su ganancia.
    const d = s.design, cub = cubiertaMl(s) * cubPrice(cfg, d.cubierta?.mat as CubiertaTipo) * n, opts: BaseOpts = { ...defaultOpts(cfg, t), suave: s.opts.suave, fondo: s.opts.fondo, estilo: s.opts.estilo, esp: s.opts.esp, iguales: n, tv: 3 }
    const solo = costoRaw({ ...s, opts, design: { ...soloMueble(d), ...(d.cubierta && { cubierta: d.cubierta }) } }, cfg), ref = costoRaw(bajoDeSiempre(s.values.ancho, opts, d.origen!.values.ancho, d.frentes), cfg)
    const { sin, cuesta } = agregados(s, cfg)
    return ref > 0 ? (bajoPorMetro(cfg)! * s.values.ancho * n * (solo - cub)) / ref / 1000 + gana * (cub + Math.max(0, costoRaw(sin, cfg) - solo) + cuesta) : undefined
  }
  if (s.key !== 'cocina' || !(cfg.cocinaMl > 0)) return undefined
  const k = s.kitchen ?? DEFAULT_KITCHEN, metros = metrosCocina(k)
  const de = (kitchen: KitchenState, opts: BaseOpts) => {
    // El dinero de la cocina sale siempre de las mismas cuentas, aunque sus piezas vayan con las reglas de hoy.
    const mods = modulesOf(kitchen), tvD = Math.min(4, opts.tv ?? 4) as 3 | 4, parte = (altos: boolean): BaseState => ({ ...s, kitchen: { ...kitchen, tv: tvD, modules: mods.filter((m) => isUpper(m) === altos) }, opts: { ...opts, tv: tvD, cubierta: false } })
    const altos = calcBaseRaw(parte(true), cfg)
    return { bajos: costoRaw(parte(false), cfg), altos: mods.some(isUpper) ? (altos.precio ?? gana * (altos.material + altos.hours * costoHora(cfg))) : 0, cub: opts.cubierta ? gana * counterMeters(mods) * cubPrice(cfg, opts.cubiertaTipo) * n : 0 }
  }
  // La cocina de referencia: las mismas paredes con sus módulos solos, alacenas y cubierta de postformado.
  const { modules: _m, banco: _b, ...sola } = k
  const ref = de({ ...sola, alacenas: true, sobreRefri: true, torre: false }, { ...defaultOpts(cfg, t), suave: s.opts.suave, iguales: n, cubierta: true, tv: 3 })
  const hoy = de(k, s.opts)
  if (!(ref.bajos > 0)) return undefined
  // Lo de abajo es lo que queda del precio por metro al quitar alacenas y cubierta (nunca menos de la tercera parte).
  const total = cfg.cocinaMl * metros * n
  return (Math.max(total / 3, total - ref.altos - ref.cub) * hoy.bajos) / ref.bajos + hoy.altos + hoy.cub
}

/** Muebles cuya «Base» antes se llamaba «Piso» y no contaba ángulos: siguen igual, para que su costo no cambie por el puro nombre. */
const BASE_ERA_PISO = new Set(['ropero_infantil', 'locker', 'banca_baul', 'casa_mascota'])

/**
 * Tornillería de un despiece (Anexo A4): 4×50 en la estructura (4 por pieza que se une, +10 %), 4×30 en correderas
 * (6 por lado) y jaladeras (2), 3.5×17 en bisagras (4) y fondos de cajón (6); ángulo de plástico doble 40×20 (dos por
 * repisa, base, techo o división); tapa tornillos en lo que queda a la vista (la mitad) y un clavo cada 12 cm del
 * perímetro de los fondos (no en los de cajón).
 */
export function fasteners(pieces: BPiece[], hw: Hardware, key?: string) {
  const pares = Object.values(hw.corr).reduce((a, n) => a + n, 0)
  const fronts = /^(Puerta|Tapa|Hoja|Cabecera|Panel)/
  const struct = pieces.filter((p) => !p.mdf && !fronts.test(p.n)).reduce((a, p) => a + p.q, 0)
  const drawerBacks = pieces.filter((p) => p.n.startsWith('Fondo de cajón')).reduce((a, p) => a + p.q, 0)
  const screws = { t50: Math.ceil(struct * 4 * 1.1), t30: 12 * pares + 2 * hw.jal, t17: 4 * hw.bis + 6 * drawerBacks }
  const tornillos = screws.t50 + screws.t30 + screws.t17
  const angulos = 2 * pieces.filter((p) => /^(Repisa|Base|Techo|División|Vertical|Entrepaño|Maletero)/.test(p.n) && !(key && BASE_ERA_PISO.has(key) && p.n.startsWith('Base'))).reduce((a, p) => a + p.q, 0)
  const tapas = Math.ceil(tornillos / 2)
  const clavos = Math.ceil(pieces.filter((p) => p.mdf && !p.n.startsWith('Fondo de cajón')).reduce((a, p) => a + (2 * (p.l + p.a) * p.q) / 120, 0))
  return { screws, tornillos, angulos, tapas, clavos }
}

function calcBaseRaw(s: BaseState, cfg: QuoterConfig): SinHojas {
  const tablero: Tablero = s.opts.tablero ?? 'melamina'
  const raw0 = buildBase(s, cfg)
  // MDF y madera no llevan cubrecanto: los cantos se lijan y se pintan o barnizan con lo demás.
  const built = tablero === 'melamina' ? raw0 : { ...raw0, pieces: raw0.pieces.map((p) => (p.mdf ? p : { ...p, e: '----' })) }
  const finishM2 = tablero === 'melamina' ? 0 : built.pieces.filter((p) => !p.mdf).reduce((a, p) => a + ((p.l * p.a) / 1e6) * p.q * (FRONT_RE.test(p.n) ? 2 : 1), 0)
  const sheetPrice = tablero === 'mdf' ? cfg.hojaMdf : tablero === 'madera' ? cfg.hojaMadera : cfg.hoja
  const t = templateOf(s.key)
  const boardIdx = built.pieces.flatMap((p, i) => (p.mdf ? [] : [i]))
  const mdfIdx = built.pieces.flatMap((p, i) => (p.mdf ? [i] : []))
  const raw = edgeLength(built.pieces)
  const edge = { d: raw.d * 1.1, g: raw.g * 1.1 }
  const hw = built.hw
  const pares = Object.values(hw.corr).reduce((a, n) => a + n, 0)
  const { screws, tornillos, angulos, tapas, clavos } = fasteners(built.pieces, hw, s.key)
  // Tubo ovalado de 1" en tramos de 3 m.
  const tramos = Math.ceil(hw.tubo / 3 - 1e-9)
  const n = Math.max(1, int(s.opts.iguales))
  const [W] = t.dims({ ...defaultValues(t), ...s.values })
  // Anexo A4: tapa tornillos en lo que queda a la vista (aprox. la mitad), un clavo cada 12 cm del perímetro de los fondos
  // (no en los fondos de cajón) y 4 deslizadores por mueble que va al piso sin patas.
  const apoyo = s.opts.apoyo ?? 'normal'
  const especiales = apoyo !== 'normal' ? 4 * n : 0
  const deslizadores = apoyo === 'normal' && t.piso && hw.pata === 0 && !(s.key === DESIGN_KEY && s.design?.armado?.soportes) ? 4 * n : 0
  const patas = apoyo === 'normal' ? hw.pata : 0
  // El tablero se cobra por lo que se gasta (m² de piezas + desperdicio), no por hojas enteras: el retazo se queda en el taller.
  const waste = 1 + cfg.desp / 100
  // «Por hojas»: se cobran hojas enteras con la medida real de la hoja del taller, sin sumar desperdicio.
  const whole = s.key === 'por_hojas'
  const sheetM2 = (cfg.hojaL * cfg.hojaA) / 1e6
  const count = (mdf: boolean) => built.pieces.reduce((a, p) => a + (!!p.mdf === mdf ? p.q : 0), 0)
  const m2 = whole ? count(false) * sheetM2 : built.pieces.reduce((a, p) => a + (p.mdf ? 0 : (p.l * p.a * p.q) / 1e6), 0)
  const m2Mdf = built.pieces.reduce((a, p) => a + (p.mdf ? (p.l * p.a * p.q) / 1e6 : 0), 0)
  const sheetsUsed = whole ? count(false) : (m2 / sheetM2) * waste
  const mdfUsed = whole ? count(true) : (m2Mdf / ((MDF_SHEET.l * MDF_SHEET.a) / 1e6)) * waste
  const parts: [string, number][] = [
    [tablero === 'mdf' ? 'Hojas de MDF' : tablero === 'madera' ? 'Tableros de madera' : 'Hojas de tablero', sheetsUsed * sheetPrice],
    [tablero === 'mdf' ? 'Pintura o laca y sellador' : 'Barniz o tinta', tablero === 'mdf' ? finishM2 * cfg.pintM2 : tablero === 'madera' ? finishM2 * cfg.barnizM2 : 0],
    ['Hojas de fondo', mdfUsed * cfg.fondo],
    ['Canto delgado', edge.d * cfg.tcD],
    ['Canto grueso', edge.g * cfg.tcG],
    ['Bisagras', hw.bis * (s.opts.suave ? cfg.bisS : cfg.bisN)],
    ['Correderas', pares * (s.opts.corredera === 'oculta' ? cfg.corrOculta : cfg.corr)],
    [s.opts.pushOpen ? 'Push-open' : 'Jaladeras', hw.jal * (s.opts.pushOpen ? cfg.push : cfg.jal)],
    ['Patas', patas * cfg.pata],
    [apoyo === 'ruedas' ? 'Ruedas' : 'Patas de madera', especiales * (apoyo === 'ruedas' ? cfg.rueda : cfg.pataMadera)],
    ['Soportes y colgadores', hw.sop * cfg.sop],
    ['Tubo (tramos de 3 m)', tramos * 3 * cfg.tuboML],
    ['Riel para puertas corredizas', hw.riel * cfg.rielML],
    ['Pistones', hw.piston * cfg.piston],
    ['Tornillos 4×50', screws.t50 * cfg.tor],
    ['Tornillos 4×30', screws.t30 * cfg.tor30],
    ['Tornillos 3.5×17', screws.t17 * cfg.tor17],
    ['Ángulos de plástico 40×20', angulos * cfg.angulo],
    ['Tapa tornillos', tapas * cfg.tapa],
    ['Clavos para fondos', clavos * cfg.clavo],
    ['Deslizadores', deslizadores * cfg.deslz],
    ...(built.extras ?? []).map((x): [string, number] => [x.name, x.price ? x.qty * cfg[x.price] : 0]),
    // La comprada de un diseño sale de su `cubierta` y de ningún otro lado: se cobra una vez, con lo que vuela.
    ['Cubierta', s.key === DESIGN_KEY ? cubiertaMl(s) * cubPrice(cfg, s.design?.cubierta?.mat as CubiertaTipo) * n : t.cubierta && s.opts.cubierta ? (s.key === 'cocina' ? counterMeters(modulesOf(s.kitchen ?? DEFAULT_KITCHEN)) : W / 1000) * cubPrice(cfg, s.opts.cubiertaTipo) * n : 0],
  ]
  const material = parts.reduce((a, [, v]) => a + v, 0)
  // Instalación: una vez por mueble; en la cocina, una por módulo.
  const installs = s.key === 'cocina' ? modulesOf(s.kitchen ?? DEFAULT_KITCHEN).filter((m) => moduleState(m, s.opts)).length : 1
  // Las piezas de la caja del cajón no se cuentan aparte: su trabajo ya va en las horas por cajón.
  const loose = built.pieces.reduce((a, p) => a + (/^(Lateral de cajón|Frente y contrafrente de cajón|Fondo de cajón|Tapa de cajón)/.test(p.n) ? 0 : p.q), 0)
  // Lo que lleva poner los accesorios. La jaladera especial va en lugar de una normal: al precio solo se le suma la diferencia.
  const hrsAcc = (built.extras ?? []).reduce((a, x) => a + (x.hrs ?? 0), 0) * cfg.hAcc, normales = (built.extras ?? []).reduce((a, x) => a + (x.quita ?? 0), 0) * cfg.jal, deJal = (built.extras ?? []).reduce((a, x) => a + (x.quita && x.price ? Math.min(x.qty * cfg[x.price], x.quita * cfg.jal) : 0), 0)
  // Instalar o entregar: completo de 4 m² de tablero para arriba; un mueble chico se lleva una parte (mínimo la cuarta).
  const instK = Math.min(1, Math.max(0.25, m2 / (n * installs) / 4))
  const hours = loose * cfg.hPieza + built.cajones * cfg.hCajon + built.puertas * cfg.hPuerta + cfg.hInst * n * installs * instK + finishM2 * (tablero === 'mdf' ? cfg.hPint : tablero === 'madera' ? cfg.hBarniz : 0) + (built.extras ?? []).reduce((a, x) => a + (x.hours ? x.qty * cfg[x.hours] : 0), 0) + hrsAcc
  // Estándar del taller: tanto por m² de tablero. Ya incluye canto, tornillos, pegamento, fondos y herrajes hasta un tope;
  // los herrajes y el trabajo de cajones y puertas que pasan del tope, y lo que no es tablero (cubierta, LED, lambrín, pintura, tablero más caro) se suman a costo + ganancia.
  let precio: number | undefined
  if (cfg.m2Precio > 0) {
    const accs = new Set((built.extras ?? []).filter((x) => x.acc).map((x) => x.name))
    const sum = (re: RegExp) => parts.reduce((a, [name, v]) => a + (re.test(name) && !accs.has(name) ? v : 0), 0)
    const herr = sum(/^(Bisagras|Correderas|Push-open|Jaladeras|Patas|Ruedas|Patas de madera|Soportes y colgadores|Tubo|Riel|Pistones)/) + normales
    const extraNames = new Set(['Pintura o laca y sellador', 'Barniz o tinta', 'Cubierta', ...(built.extras ?? []).map((x) => x.name)])
    const extra = parts.reduce((a, [name, v]) => a + (extraNames.has(name) ? v : 0), 0) + Math.max(0, sheetsUsed * (sheetPrice - cfg.hoja)) - deJal
    const extraHrs = finishM2 * (tablero === 'mdf' ? cfg.hPint : tablero === 'madera' ? cfg.hBarniz : 0) + (built.extras ?? []).reduce((a, x) => a + (x.hours ? x.qty * cfg[x.hours] : 0), 0) + hrsAcc
    const perHour = (cfg.sueldo + cfg.gastos) / (cfg.dias * cfg.hDia || 1)
    const base = m2 * cfg.m2Precio
    // Cajones y puertas son el trabajo de más: sus horas cuentan junto con los herrajes contra el tope.
    const fino = herr + (built.cajones * cfg.hCajon + built.puertas * cfg.hPuerta) * perHour
    // Los accesorios y las jaladeras especiales van encima del mínimo: en un mueble chico tampoco salen gratis.
    const deAcc = accs.size ? (built.extras ?? []).reduce((a, x) => a + (x.acc ? (x.price ? x.qty * cfg[x.price] : 0) + (x.hours ? x.qty * cfg[x.hours] * perHour : 0) : 0), 0) - deJal + hrsAcc * perHour : 0, encima = (1 + cfg.margen / 100) * deAcc
    precio = Math.max(cfg.m2Min * n, base + (1 + cfg.margen / 100) * (Math.max(0, fino - (base * cfg.m2Herr) / 100) + extra + extraHrs * perHour) - encima) + encima
  }
  return { built, boardIdx, mdfIdx, edge, tornillos, screws, angulos, tramos, apoyo: { tipo: apoyo, n: especiales, ...(built.patas && { alto: built.patas }) }, tapas, clavos, deslizadores, material, parts: parts.filter(([, v]) => v > 0), hours, m2, ...(precio != null && { precio }) }
}

/** Lo que se compra aparte de un mueble: el hueco del horno solo cuenta horas, no se compra. */
export const comprados = (b: Pick<Built, 'extras'>): Extra[] => (b.extras ?? []).filter((x) => x.price)

/** Metros de cubierta comprada de un mueble editado en 3D, con lo que vuela a los lados; 0 si no lleva o es de tablero. */
export function cubiertaMl(s: Pick<BaseState, 'key' | 'values' | 'design'>): number {
  const c = s.key === DESIGN_KEY ? s.design?.cubierta : undefined
  return c && c.mat !== 'tablero' ? ((s.values.ancho || 1000) + c.vuelo.i + c.vuelo.d) / 1000 : 0
}
/** Precio por metro de la cubierta según su tipo. */
export const cubPrice = (cfg: Pick<QuoterConfig, 'cubML' | 'cubPiedra' | 'cubSolido'>, tipo: CubiertaTipo = 'post') => (tipo === 'piedra' ? cfg.cubPiedra : tipo === 'solido' ? cfg.cubSolido : cfg.cubML)

/** La cubierta comprada que lleva un mueble editado en 3D (con sus iguales): de qué es y cuántos metros. */
export type CubiertaObra = { tipo: CubiertaTipo; m: number }
export function cubiertaDe(s: BaseState): CubiertaObra | undefined {
  const m = cubiertaMl(s) * Math.max(1, int(s.opts.iguales))
  return m > 0 ? { tipo: s.design!.cubierta!.mat as CubiertaTipo, m: Math.round(m * 100) / 100 } : undefined
}
/** «Cubierta de piedra (cuarzo, granito, mármol)». */
export const cubiertaNombre = (tipo: CubiertaTipo) => `Cubierta de ${CUBIERTA_LABEL[tipo].toLowerCase()}`

/** Cómo se llama el mueble. Uno del catálogo pasado a piezas en el 3D se sigue llamando como era: «Buró», no «Diseño libre». */
export const nombreBase = (s: Pick<BaseState, 'key' | 'design'>): string => {
  const o = s.key === DESIGN_KEY ? s.design?.origen : undefined
  return o?.nombre ?? templateOf(o && TEMPLATES.some((t) => t.key === o.key) ? o.key : s.key).name
}
/** El nombre del mueble con sus medidas en centímetros: «Buró 50×60×40 cm». */
export const baseTitle = (s: BaseState): string => titulo(s, 'cm')
/** Como se escribía antes, en milímetros: solo para reconocer lo que ya está guardado. */
export const baseTitleMm = (s: BaseState): string => titulo(s, 'mm')
function titulo(s: BaseState, u: 'cm' | 'mm'): string {
  if (s.key === 'cocina') return kitchenTitle(s.kitchen ?? DEFAULT_KITCHEN, u)
  const { W: w, total: h, D: d } = medidas(s), nombre = nombreBase(s)
  const n = Math.max(1, int(s.opts.iguales))
  const mat = s.opts.tablero === 'mdf' ? ' en MDF' : s.opts.tablero === 'madera' ? ' en madera' : ''
  return `${nombre}${enBanco(s) ? ' (solo marco y puertas)' : ''}${mat} ${[w, h, d].filter((x) => x > 0).map((x) => (u === 'cm' ? cmTexto(x) : rd(x))).join('×')} ${u}${n > 1 ? ` (×${n})` : ''}`
}

/** «1 largo», «2 largos y 1 ancho», «4 lados grueso»… */
export function edgeText(e: Edges): string {
  const parts: string[] = []
  for (const kind of ['D', 'G'] as const) {
    const l = [e[0], e[1]].filter((c) => c === kind).length
    const a = [e[2], e[3]].filter((c) => c === kind).length
    if (!l && !a) continue
    const word = kind === 'G' ? ' grueso' : ''
    if (l === 2 && a === 2) parts.push(`4 lados${word}`)
    else parts.push([l && `${l} largo${l > 1 ? 's' : ''}`, a && `${a} ancho${a > 1 ? 's' : ''}`].filter(Boolean).join(' y ') + word)
  }
  return parts.join(', ') || 'sin canto'
}

/** Cuántas bisagras lleva cada puerta: «2 en la puerta de 37.4 × 86.4». Vacío si las piezas no lo dicen todo. */
export function bisagrasPorPuerta(b: Pick<Built, 'pieces' | 'hw'>): string[] {
  const ps = b.pieces.filter((p) => /^Puerta/.test(p.n) && !/corrediza/i.test(p.n))
  if (!b.hw.bis || ps.reduce((a, p) => a + p.q * hinges(p.l), 0) !== b.hw.bis) return []
  const son = new Map<string, number>()
  for (const p of ps) { const k = `${hinges(p.l)}|${cmTexto(p.a)} × ${cmTexto(p.l)}`; son.set(k, (son.get(k) ?? 0) + p.q) }
  return [...son].map(([k, q]) => { const [n, m] = k.split('|'); return q > 1 ? `${n} en cada una de las ${q} puertas de ${m}` : `${n} en la puerta de ${m}` })
}
export function hardwareList(hw: Hardware, tornillos: number, suave: boolean, r?: Pick<BaseResult, 'screws' | 'angulos' | 'tramos' | 'apoyo'> & { built?: BaseResult['built'] }, push = false): string[] {
  const out: string[] = []
  const porPuerta = r?.built ? bisagrasPorPuerta(r.built) : []
  if (hw.bis) out.push(`${hw.bis} bisagras de cazoleta 35 mm${suave ? ' (cierre suave)' : ''}${porPuerta.length ? `: ${porPuerta.join(', ')}` : ''}`)
  for (const [l, n] of Object.entries(hw.corr).sort((a, b) => +a[0] - +b[0])) out.push(`${n} par${n === 1 ? '' : 'es'} de correderas de ${+l / 10} cm`)
  if (hw.jal) out.push(push ? `${hw.jal} mecanismos push-open (sin jaladeras)` : `${hw.jal} jaladeras`)
  if (hw.pata && (!r || r.apoyo.tipo === 'normal')) out.push(`${hw.pata} patas niveladoras`)
  if (r?.apoyo.n) out.push(`${r.apoyo.n} ${r.apoyo.tipo === 'ruedas' ? 'ruedas' : `patas de madera de ${cmTexto(r.apoyo.alto ?? PATA_NORMAL)} cm`}`)
  if (hw.sop) out.push(`${hw.sop} soportes, colgadores o canoplas`)
  if (hw.tubo) out.push(`${Math.round(hw.tubo * 100) / 100} m de tubo ovalado de 1"${r ? ` (${r.tramos} tramo${r.tramos === 1 ? '' : 's'} de 3 m)` : ''}`)
  if (hw.riel) out.push(`${Math.round(hw.riel * 100) / 100} m de riel para puertas corredizas`)
  if (hw.piston) out.push(`${hw.piston} pistones`)
  if (r) {
    out.push(`Tornillos: ${r.screws.t50} de 4×50, ${r.screws.t30} de 4×30 y ${r.screws.t17} de 3.5×17 (aprox.)`)
    if (r.angulos) out.push(`${r.angulos} ángulos de plástico 40×20`)
  } else out.push(`${tornillos} tornillos (aprox.)`)
  return out
}

export function cutText(s: BaseState, r: BaseResult, cfg: Pick<QuoterConfig, 'hojaL' | 'hojaA'>): string {
  const lines = r.built.pieces.map((p, i) => `${i + 1}. ${p.n} — ${p.l} x ${p.a} mm — ${p.q} pza${p.q === 1 ? '' : 's'}${p.mdf ? ' — MDF 3 mm' : ` — canto: ${edgeText(p.e)}`}${p.ranura ? ' — ranura' : ''}`)
  return [
    `*Despiece: ${baseTitle(s)}*`,
    `${s.opts.tablero === 'mdf' ? 'MDF' : s.opts.tablero === 'madera' ? 'Madera' : 'Tablero'} de ${s.opts.esp} mm${s.opts.veta ? ', con veta (no girar)' : ''}${s.opts.tablero && s.opts.tablero !== 'melamina' ? ' · sin cubrecanto: cantos lijados y ' + (s.opts.tablero === 'mdf' ? 'pintados' : 'barnizados') : ''}`,
    '',
    ...lines,
    '',
    `Hojas de ${cfg.hojaL}×${cfg.hojaA}: ${r.board.sheets.length}`,
    r.mdf.sheets.length ? `Hojas de fondo 3 mm: ${r.mdf.sheets.length}` : '',
    ...comprados(r.built).map((x) => `${x.name}: ${x.qty} ${x.unit}`),
    r.edge.d + r.edge.g > 0 ? `Canto delgado: ${r.edge.d.toFixed(1)} m · Canto grueso: ${r.edge.g.toFixed(1)} m` : '',
  ].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n')
}

export function cutCsv(r: BaseResult, veta: boolean): string {
  const varios = tablerosDe(r.built.pieces).length > 1
  const cell = (c: string) => (c === '-' ? '' : c)
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  const rows = r.built.pieces.map((p) => [esc(p.mdf ? `${p.n} (MDF 3 mm)` : p.n), p.l, p.a, p.q, ...p.e.padEnd(4, '-').split('').map(cell), (varios ? p.mat?.veta : veta) && !p.mdf ? 'Sí' : 'No', ...(varios ? [esc(p.mdf ? 'MDF 3' : tablaNombre(p.mat))] : [])].join(','))
  return ['Pieza,Largo,Ancho,Cantidad,CantoL1,CantoL2,CantoA1,CantoA2,Veta' + (varios ? ',Material' : ''), ...rows].join('\n')
}

/** Medidas de hoja que se usan en las madererías. */
export const SHEET_PRESETS: [number, number][] = [[2440, 1220], [2440, 1830], [2440, 2150], [2440, 2140]]

/**
 * Archivo para SketchCut PRO (.sct, versión 3.0), armado a partir del ejemplo de un proyecto real:
 * encabezado con la hoja, luego `<Parts>` con cada pieza (largo X ancho X cantidad) y la posición de cada copia en la hoja
 * (`1{girada}{hoja}_-1X{x}X{y}`, en mm desde la esquina). Solo el despiece: los cantos van vacíos (`0X0_0X0`) y se marcan en SketchCut.
 * Banderas: `10` si la pieza se puede girar, `00` con veta. Confirmado con dos archivos reales.
 */
export function sketchCutFile(r: BaseResult, cfg: Pick<QuoterConfig, 'hojaL' | 'hojaA' | 'refile'>, which: 'board' | 'mdf' = 'board', veta = false): string {
  const lay = which === 'board' ? r.board : r.mdf
  const sheet = which === 'board' ? { l: cfg.hojaL, a: cfg.hojaA } : MDF_SHEET
  const idx = which === 'board' ? r.boardIdx : r.mdfIdx
  // Nuestro acomodo deja la orilla refilada; SketchCut cuenta desde la esquina útil.
  return writeSct(r.built.pieces, lay, idx, sheet, which === 'board' ? cfg.refile : 0, veta)
}

/**
 * Cantos de las piezas del cotizador por medidas (cocina, closet, TV, escritorio, librero, baño, barra), por su nombre:
 * lo que se ve de frente lleva canto grueso (puertas, frentes, cubierta), el frente de la caja lleva delgado y lo que
 * queda tapado no lleva. Orden: largo 1, largo 2, ancho 1, ancho 2.
 */
const CM_EDGES: [RegExp, string][] = [
  [/^Fondo/i, '----'],
  [/^Puerta|^Frente de caj[oó]n|^Tapa de caj[oó]n/i, 'GGGG'],
  [/^Cubierta/i, 'G-GG'],
  [/^(Costado|Lateral) exterior/i, 'D-DD'],
  [/^Costado|^Lateral|^Divisi[oó]n|^Entrepa[ñn]o|^Repisa|^Maletero|^Piso|^Base|^Techo|^Frente y trasera de caja/i, 'D---'],
  [/^Zoclo|^Amarre|^Fald[oó]n/i, '----'],
]
export const cmEdges = (name: string, material = 'melamina') => (material === 'fondo' ? '----' : CM_EDGES.find(([re]) => re.test(name))?.[1] ?? '----')

/** El despiece del cotizador normal (medidas en cm) para SketchCut PRO: sale del mismo acomodo que se ve en pantalla. */
export function sketchCutFromCm(pieces: CmPiece[], material: 'melamina' | 'fondo', girar: boolean, o: PackOpts = {}): string {
  const { list, plan, sheet } = planCm(pieces, material, girar, o)
  return writeSct(list.map((p) => ({ ...p, e: cmEdges(p.n, material) })), plan, list.map((_, i) => i), sheet, sheet.refile, !girar)
}

export function writeSct(pieces: BPiece[], lay: Layout, idx: number[], sheet: { l: number; a: number }, refile: number, veta: boolean): string {
  const placements = new Map<number, string[]>()
  lay.sheets.forEach((s, si) => {
    for (const p of s.placed) {
      const list = placements.get(p.i) ?? []
      list.push(`1${p.rot ? 1 : 0}${si + 1}_-1X${Math.round(p.x - refile)}X${Math.round(p.y - refile)}`)
      placements.set(p.i, list)
    }
  })
  const parts = idx.filter((i) => placements.has(i))
  const body = parts.flatMap((i) => {
    const p = pieces[i]
    const pos = placements.get(i)!
    return [`${p.l}X${p.a}X${pos.length}`, '0X0_0X0', veta && !p.mdf ? '00' : '10', ...pos]
  })
  const head = ['<V3.0>', '1', `${sheet.l}X${sheet.a}_${Math.max(1, lay.sheets.length)}`, '2X2X0_True', '', '', '', '', '', '2', '', '0.4', '', '1', '', '', '', '', '', '', '', '', '', '']
  return [...head, `<Parts>${parts.length}`, ...body, '<USnips>0', '<NSnips>0', '8', '15', '4', ''].join('\n')
}
