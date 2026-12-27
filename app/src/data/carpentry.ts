// Reglas de carpintería en un solo lugar: luces, caja de cajón, puertas corredizas, hoja útil, repisas y corte con canto.
// Y el candado `tv`: las piezas corregidas solo salen en lo que trae `tv: 2`. Lo guardado sin `tv` se arma como siempre,
// pieza por pieza, y lo que lo trae cobra lo mismo que antes (ver `PRECIO_NUEVO`). Medidas en mm.
import { buildBase, doorWidth, SLIDES, slideFor, templateOf, type BaseState, type BPiece, type SheetSpec } from './bases'
import { cutList, type CutSpec } from './cutlist'
import { DEFAULT_CONFIG, DEFAULT_TYPES, cutSpecOf, receptionState, RECEPTION_KEY, SIMPLE_KEY, simpleState, type QuoterForm } from './quoter'
import { shelfSag } from './shopCalc2'

/** Luces entre piezas terminadas (con su canto puesto). */
export const LUZ = { puertaOrilla: 3, entrePuertas: 3, metida: 6, entreCajones: 3, repisa: 2 } as const

/**
 * Medida terminada de `n` puertas. `sobrepuesta` y `actual` van por fuera (el hueco es el frente del mueble); `metida` va
 * entre los costados (el hueco es el claro). `actual` es la regla con la que se arman hoy todos los muebles.
 */
export function doorSize(hueco: { w: number; h: number }, n: number, tipo: 'sobrepuesta' | 'metida' | 'actual'): { w: number; h: number } {
  const k = Math.max(1, Math.round(n || 1))
  if (tipo === 'actual') return { w: doorWidth(hueco.w, k), h: hueco.h - 4 }
  const orillas = tipo === 'metida' ? LUZ.metida : 2 * LUZ.puertaOrilla
  return { w: Math.floor((hueco.w - orillas - LUZ.entrePuertas * (k - 1)) / k), h: hueco.h - orillas }
}

/** Lo que la caja del cajón queda más angosta que su hueco: 13 mm por lado con corredera normal y 6 con la oculta. */
export const HOLGURA_CAJA = { normal: 26, oculta: 12 } as const

/** Caja de un cajón: ancho por fuera, largo del lateral, ancho por dentro y el largo de su corredera (`lc`). */
export function drawerBox(hueco: { w: number; fondo: number }, e: number, corredera: 'normal' | 'oculta'): { ancho: number; lateral: number; interior: number; lc: number } {
  const { lc, lateral } = slideFor(hueco.fondo)
  const ancho = hueco.w - HOLGURA_CAJA[corredera]
  return { ancho, lateral: corredera === 'oculta' ? lc - 10 : lateral, interior: ancho - 2 * e, lc }
}

/** La corredera comercial que lleva un lateral ya cortado. */
export const slideOf = (lateral: number) => [...SLIDES].reverse().find((s) => s <= lateral) ?? SLIDES[0]

/**
 * Un juego de puertas corredizas. `traslape`: lo que se encima cada hoja con la de junto. `porHoja`: lo que crece cada
 * hoja sin importar cuántas sean (si se da, manda sobre el traslape). `fondoMenos`: lo que el riel le quita al interior.
 */
export type SlidingKit = { id: string; nombre: string; altoMenos: number; traslape: number; fondoMenos: number; maxPeso?: number; porHoja?: number }
/** La regla de cada lugar en lo guardado de antes. Lo nuevo usa una sola (ver corredizas.ts). */
export const KITS = {
  closet: { id: 'closet', nombre: 'Clóset y ropero', altoMenos: 178, traslape: -16, fondoMenos: 0 },
  soloPuertas: { id: 'soloPuertas', nombre: 'Solo las puertas del clóset', altoMenos: 60, traslape: 50, fondoMenos: 0, porHoja: 25 },
  medidas: { id: 'medidas', nombre: 'Clóset por medidas', altoMenos: 40, traslape: 30, fondoMenos: 0 },
} as const satisfies Record<string, SlidingKit>
/** Medida de cada hoja corrediza para un claro de W × H. */
export function slidingLeaf(kit: SlidingKit, W: number, H: number, n: 2 | 3 | 4): { w: number; h: number } {
  const w = kit.porHoja != null ? Math.floor(W / n) + kit.porHoja : Math.floor((W + kit.traslape * (n - 1)) / n)
  return { w, h: H - kit.altoMenos }
}

/** Lo que de verdad se aprovecha de una hoja, ya sin la orilla que se refila. */
export function usableSheet(s: SheetSpec): { l: number; a: number } {
  const r = 2 * Math.max(0, s.refile || 0)
  return { l: s.l - r, a: s.a - r }
}

export type ShelfUse = 'ropa' | 'trastes' | 'libros'
const USO: Record<ShelfUse, string> = { ropa: 'ropa doblada', trastes: 'trastes o despensa', libros: 'libros' }
/** Aviso si una repisa se va a pandear con lo que va a cargar; nada si aguanta. */
export function shelfWarning(claro: number, fondo: number, e: number, uso: ShelfUse): string | undefined {
  if (!(claro > 0 && fondo > 0 && e > 0)) return undefined
  const r = shelfSag({ largo: claro, fondo, esp: e, load: uso, board: 'melamina' })
  return r.ok ? undefined : `Repisa de ${Math.round(claro / 10)} cm con ${USO[uso]}: se va a pandear. De ${Math.floor(r.maxLargo / 10)} cm en adelante ponle una división o un refuerzo.`
}

/** Medida a la que se corta: la terminada menos el grueso de su canto. Con el descuento apagado devuelve la terminada. */
export function cutSizeOf(p: BPiece, canto: { d: number; g: number; descontar: boolean }): { l: number; a: number } {
  if (!canto.descontar) return { l: p.l, a: p.a }
  const mm = (i: number) => (p.e[i] === 'D' ? canto.d : p.e[i] === 'G' ? canto.g : 0)
  // Los cantos de los largos le quitan al ancho, y los de los anchos al largo.
  return { l: Math.round((p.l - mm(2) - mm(3)) * 10) / 10, a: Math.round((p.a - mm(0) - mm(1)) * 10) / 10 }
}

// ── El candado ──────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Muebles que ya cobran con sus piezas corregidas porque el dueño aceptó el precio nuevo: la clave de la plantilla
 * («tv_modular») o `med:` y el tipo por medidas («med:tv»). Vacío = todos cobran como siempre.
 */
export const PRECIO_NUEVO = new Set<string>()

/** 2 = piezas corregidas al precio de siempre. 3 = mueble nuevo: además el clóset y la cocina se cobran por metro (precioMetro.ts). */
export type Tv = 2 | 3 | 4 | 5
export const sellarBase = (b: BaseState, tv: Tv = b.opts.tv ?? 2): BaseState => ({ ...b, opts: { ...b.opts, tv }, ...(b.kitchen && { kitchen: { ...b.kitchen, tv } }) })
export const sellarSpec = (s: CutSpec, tv: Tv = s.tv ?? 2): CutSpec => ({ ...s, tv })
/** Pone las piezas corregidas sin mover el precio. Nunca se le aplica a algo guardado sin que el dueño lo pida. */
export function sellar(form: QuoterForm, tv: Tv = form.tv ?? 2): QuoterForm {
  return {
    ...form, tv,
    ...(form.base && { base: sellarBase(form.base, tv) }),
    ...(form.med && { med: sellarSpec(form.med, tv) }),
    ...(form.parts && { parts: form.parts.map((p) => (p.base ? { ...p, base: sellarBase(p.base, tv) } : p)) }),
  }
}
/** Marca un mueble NUEVO: piezas corregidas y precios de hoy. */
export const nuevo = (form: QuoterForm): QuoterForm => sellar(form, 5)

/** Lo mismo sin el candado, para armar la versión de siempre (con ella se saca el dinero). */
export function sinTvBase(b: BaseState): BaseState {
  if (!b.opts.tv && !b.kitchen?.tv) return b
  const { tv: _o, ...opts } = b.opts
  if (!b.kitchen) return { ...b, opts }
  const { tv: _k, ...kitchen } = b.kitchen
  return { ...b, opts, kitchen }
}
export function sinTvSpec(s: CutSpec): CutSpec {
  if (!s.tv) return s
  const { tv: _s, corr: _c, ...rest } = s
  return rest
}
export function sinTv<T extends Partial<Pick<QuoterForm, 'base' | 'med' | 'parts' | 'tv'>>>(form: T): T {
  const { tv: _f, ...f } = form
  return {
    ...f,
    ...(f.base && { base: sinTvBase(f.base) }),
    ...(f.med && { med: sinTvSpec(f.med) }),
    ...(f.parts && { parts: f.parts.map((p) => (p.base ? { ...p, base: sinTvBase(p.base) } : p)) }),
  } as T
}

// ── Qué cambia ──────────────────────────────────────────────────────────────────────────────────────────────────────
type Row = { n: string; l: number; a: number; q: number }
const rowsOfBase = (b: BaseState): Row[] => buildBase(b, DEFAULT_CONFIG).pieces
const rowsOfSpec = (s: CutSpec): Row[] => cutList(s).map((p) => ({ n: p.name, l: Math.round(p.largo * 10), a: Math.round(p.ancho * 10), q: p.qty }))

/** Cada mueble de lo que se cotiza, armado como siempre y con las piezas corregidas. */
function pairs(form: QuoterForm): [Row[], Row[]][] {
  const out: [Row[], Row[]][] = []
  const base = (b: BaseState) => out.push([rowsOfBase(sinTvBase(b)), rowsOfBase(sellarBase(b))])
  if (form.base) base(form.base)
  for (const p of form.parts ?? []) if (p.base) base(p.base)
  if (form.type === RECEPTION_KEY && form.recep) base(receptionState(form.recep, DEFAULT_CONFIG, form.q, form.suave))
  if (form.type === SIMPLE_KEY && form.simple) base(simpleState(form.simple, DEFAULT_CONFIG))
  const spec = cutSpecOf(DEFAULT_TYPES, form)
  if (spec) out.push([rowsOfSpec(sinTvSpec(spec)), rowsOfSpec(sellarSpec(spec))])
  return out
}

const cm = (mm: number) => String(Math.round(mm) / 10)
const size = (r: Row) => `${cm(r.l)} × ${cm(r.a)} cm`
/**
 * Qué piezas cambian al usar las corregidas, en palabras del taller («Repisa: 46.5 × 41.8 cm (antes 45 × 41.8 cm)»).
 * Lista vacía = el mueble ya salía bien y no hay nada que cambiar.
 */
export function fixNotes(form: QuoterForm): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const say = (t: string) => { if (!seen.has(t)) { seen.add(t); out.push(t) } }
  for (const [old, now] of pairs(form)) {
    const names = [...new Set([...now, ...old].map((r) => r.n))]
    for (const n of names) {
      const id = (r: Row) => `${r.l}|${r.a}|${r.q}`
      const a = old.filter((r) => r.n === n), b = now.filter((r) => r.n === n)
      const gone = a.filter((r) => !b.some((x) => id(x) === id(r))), came = b.filter((r) => !a.some((x) => id(x) === id(r)))
      came.forEach((r, i) => {
        const was = gone[i]
        if (!was) say(`${n}: se ${r.q === 1 ? 'agrega 1 pieza' : `agregan ${r.q} piezas`} de ${size(r)}`)
        else if (size(was) === size(r)) say(`${n}: ${r.q} ${r.q === 1 ? 'pieza' : 'piezas'} (antes ${was.q})`)
        else say(`${n}: ${size(r)} (antes ${size(was)})`)
      })
      gone.slice(came.length).forEach((r) => say(`${n}: ya no lleva ${r.q === 1 ? 'la pieza' : `las ${r.q} piezas`} de ${size(r)}`))
    }
  }
  return out
}

/** Para qué se usan las repisas de cada mueble, según su grupo y su nombre. */
export function usoDe(key: string): ShelfUse {
  const t = templateOf(key)
  const s = `${key} ${t.name}`.toLowerCase()
  if (/librer|libro|escritorio|oficina/.test(s)) return 'libros'
  if (t.group === 'Cocinas' || /cocina|alacena|despensa|cantina|barra|cafe|coffee|trinchador|microondas|vitrina|exhibidor/.test(s)) return 'trastes'
  return 'ropa'
}
