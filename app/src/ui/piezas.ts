// Lo que el editor 3D hace con la pieza elegida, además de sus medidas (data/designEdit): la lista para escogerla, otra igual y quitarla.
import { acomodoDe, type BaseState } from '../data/bases'
import { DEFAULT_DESIGN, DESIGN_KEY, duplicatePart, findNode, mismaRef, parentOf, removePart, setFill, setSize, unsplit, type BoxRef, type Design, type DesignLayout, type DNode, type Leaf } from '../data/design'
import { cambiaPatas, camposMueble, piezaDe, setCubierta, setPuertas, setRepisas, setZoclo, type Cambio, type Campo } from '../data/designEdit'

const diseno = (s: BaseState): Design => s.design ?? DEFAULT_DESIGN
/** Cómo queda el mueble; si algo que cabía ya no cabe, se queda como estaba y dice por qué. */
export function prueba(s: BaseState, r: BaseState, holgCajon?: number): Cambio {
  const cfg = holgCajon ? { holgCajon } : undefined, L = acomodoDe(r, cfg), antes = acomodoDe(s, cfg)
  const ok = L.faltas.length ? L.faltas.length <= antes.faltas.length && antes.faltas.length > 0 : L.ok || !antes.ok
  return ok ? { base: r, ok, avisos: L.faltas.map((f) => f.texto) } : { base: s, ok, avisos: L.faltas.length ? L.faltas.map((f) => f.texto) : ['Así no se puede armar.'] }
}
const con = (s: BaseState, design: Design): BaseState => ({ ...s, key: DESIGN_KEY, design })
/** Otro espacio igual pegado a este. Si con las medidas fijas del grupo no cabe, se sueltan y se dice. */
export function otroEspacio(s: BaseState, id: string, holgCajon?: number): Cambio & { id: string } {
  const r = duplicatePart(diseno(s), id), a = prueba(s, con(s, r.design), holgCajon), g = parentOf(r.design.root, id)
  if (a.ok || !g) return { ...a, id: r.id }
  const libre = g.parts.reduce((d, p) => setSize(d, p.id, null), r.design), b = prueba(s, con(s, libre), holgCajon)
  return { ...b, id: r.id, ...(b.ok && { avisos: ['Se soltaron las medidas fijas de ese grupo para que cupiera.'] }) }
}
const enHoja = (n: DNode, id: string, fn: (x: Leaf) => Leaf): DNode => (n.kind === 'split' ? { ...n, parts: n.parts.map((p) => enHoja(p, id, fn)) } : n.id === id ? fn(n) : n.dentro ? { ...n, dentro: enHoja(n.dentro, id, fn) } : n)
/** Quita la medida del que se fue: los demás conservan la suya. */
const sin = (l: (number | null)[] | undefined, n: number, i: number) => { const r = Array.from({ length: n }, (_, k) => l?.[k] ?? null).filter((_, k) => k !== i); return r.some((x) => x != null) ? r : undefined }

/** Otra igual junto a la pieza: un cajón, repisa o puerta más, u otro espacio como el que divide. Nada si de esa solo lleva una. */
export function otraIgual(s: BaseState, ref: BoxRef, holgCajon?: number): (Cambio & { ref: BoxRef }) | undefined {
  const d = diseno(s), n = ref.node ? findNode(d.root, ref.node) : undefined
  if (n?.kind === 'split') { const p = n.parts[(ref.i ?? 0) + 1]; return p && { ...otroEspacio(s, p.id, holgCajon), ref: { ...ref, i: (ref.i ?? 0) + 1 } } }
  if (n?.kind !== 'leaf') return undefined
  const k = Math.max(1, Math.round(n.n))
  if (ref.part === 'cajon' || ref.part === 'repisa') return { ...prueba(s, con(s, setFill(d, n.id, n.fill, k + 1)), holgCajon), ref: { ...ref, i: k } }
  if (ref.part === 'puerta') { const q = n.fill === 'puerta' ? 1 : Math.max(2, k); return { ...prueba(s, con(s, setPuertas(d, n.id, q + 1)), holgCajon), ref: { ...ref, i: 0 } } }
  if (ref.part === 'tubo' && n.fill === 'tubo') return { ...prueba(s, con(s, setFill(d, n.id, 'tubo2')), holgCajon), ref }
  return undefined
}

/** Quita la pieza. Lo que ocupaba se reparte entre las demás. Nada si el mueble no se puede armar sin ella. */
export function quitaPieza(s: BaseState, ref: BoxRef, holgCajon?: number): Cambio | undefined {
  const d = diseno(s), n = ref.node ? findNode(d.root, ref.node) : undefined, i = ref.i ?? 0, va = (x: Design) => prueba(s, con(s, x), holgCajon)
  if (n?.kind === 'split') {
    // Al quitar la tabla se juntan dos espacios: se queda el que lleva algo.
    const a = n.parts[i], b = n.parts[i + 1]
    return b && va(removePart(d, (b.kind === 'leaf' && b.fill === 'abierto' ? b : a.kind === 'leaf' && a.fill === 'abierto' ? a : b).id))
  }
  if (n?.kind === 'leaf') {
    const k = Math.max(1, Math.round(n.n)), vacio = () => va(setFill(d, n.id, 'abierto'))
    if (ref.part === 'cajon') { if (k < 2) return vacio(); return va({ ...d, root: enHoja(d.root, n.id, ({ altos, ...x }) => { const l = sin(altos, k, i); if (l && !l.includes(null)) l[l.length - 1] = null; return { ...x, n: k - 1, ...(l?.some((v) => v != null) && { altos: l }) } }) }) }
    if (ref.part === 'repisa') { if (k < 2) return atrasDePuerta(d.root, n.id) ? va(setRepisas(d, atrasDePuerta(d.root, n.id)!, 0)) : vacio(); return va({ ...d, root: enHoja(d.root, n.id, ({ pos, ...x }) => { const l = sin(pos, k, i); return { ...x, n: k - 1, ...(l && { pos: l }) } }) }) }
    if (ref.part === 'puerta') return va(setPuertas(d, n.id, n.fill === 'puerta' ? 0 : Math.max(2, k) - 1))
    if (ref.part === 'tubo') return n.fill === 'tubo2' ? va(setFill(d, n.id, 'tubo')) : vacio()
  }
  if (ref.part === 'cubierta') return va(setCubierta(d, null, s.opts.esp))
  if (ref.part === 'fondo') return va({ ...d, fondo: false })
  if (ref.part === 'zoclo') return va(setZoclo(d, 0))
  if (ref.part === 'pata') return prueba(s, cambiaPatas(s, 0), holgCajon)
  return undefined
}
/** El espacio con puertas que tapa a este, si va atrás de unas. */
const atrasDePuerta = (n: DNode, id: string): string | undefined => (n.kind === 'split' ? n.parts.map((p) => atrasDePuerta(p, id)).find(Boolean) : n.dentro?.id === id ? n.id : n.dentro && atrasDePuerta(n.dentro, id))

/** El ancho y el alto de un espacio, por dentro; donde el mueble no está partido en esa dirección, los del mueble. */
export function camposEspacio(s: BaseState, id: string, holgCajon?: number): Campo[] {
  const root = diseno(s).root, por: { col?: Campo; row?: Campo } = {}
  for (let cur = id, p = parentOf(root, cur); p; cur = p.id, p = parentOf(root, cur)) {
    if (por[p.dir]) continue
    const i = p.parts.findIndex((x) => x.id === cur), ref: BoxRef = { node: p.id, part: p.dir === 'col' ? 'division' : 'repisa_fija', i: Math.min(i, p.parts.length - 2) }
    const c = piezaDe(s, ref, holgCajon)?.campos.find((x) => x.node === cur)
    if (c) por[p.dir] = { ...c, label: p.dir === 'col' ? 'Ancho del espacio (por dentro)' : 'Alto del espacio (por dentro)' }
  }
  const m = camposMueble(s)
  return [por.col ?? m.find((c) => c.k === 'ancho')!, por.row ?? m.find((c) => c.k === 'alto_total')!]
}
export const juntaEspacio = (s: BaseState, id: string): BaseState => con(s, unsplit(diseno(s), id))

export type EnLista = { ref: BoxRef; nombre: string; mide: string }
const GRUPO: [string, BoxRef['part'][]][] = [['Cajones', ['cajon']], ['Puertas', ['puerta']], ['Repisas y tubos', ['repisa', 'repisa_fija', 'tubo']], ['Divisiones', ['division']], ['Cuerpo', ['cubierta', 'techo', 'lateral', 'base', 'fondo', 'zoclo', 'amarre', 'pata']]]
/** Todas las piezas, por tipo, para escoger las que con el dedo no se alcanzan. Una entrada por pieza (las capas o mitades de una van juntas). */
export function listaPiezas(s: BaseState, L: DesignLayout, holgCajon?: number): { grupo: string; piezas: EnLista[] }[] {
  const root = diseno(s).root, columna = (id?: string) => { if (!id || root.kind !== 'split' || root.dir !== 'col' || root.id === id) return ''; const i = root.parts.findIndex((p) => findNode(p, id)); return i < 0 ? '' : `columna ${i + 1}` }
  return GRUPO.map(([grupo, partes]) => {
    const vistas: BoxRef[] = [], piezas: EnLista[] = []
    for (const b of L.boxes) {
      const ref = b.ref
      if (!ref || !partes.includes(ref.part) || vistas.some((x) => mismaRef(x, ref) || (x.part === ref.part && ['cubierta', 'fondo', 'pata'].includes(ref.part)))) continue
      vistas.push(ref)
      const p = piezaDe(s, ref, holgCajon)
      if (!p) continue
      const lado = ref.part === 'lateral' ? (ref.i ? 'derecho' : 'izquierdo') : columna(ref.node), c = (mm: number) => Math.round(mm) / 10
      // Una tabla se dice por sus dos lados grandes; un cajón o una puerta, por su frente.
      const [x, y] = ref.part === 'cajon' || ref.part === 'puerta' || ref.part === 'fondo' || ref.part === 'zoclo' ? [p.mide.w, p.mide.h] : [p.mide.w, p.mide.h, p.mide.d].sort((m, n) => n - m)
      piezas.push({ ref, nombre: [p.nombre.replace(/ \(de abajo hacia arriba\)/, ''), lado].filter(Boolean).join(' · '), mide: `${c(x)} × ${c(y)} cm` })
    }
    return { grupo, piezas }
  }).filter((g) => g.piezas.length)
}

// ── Borrador del mueble de una cotización ───────────────────────────────────────────────────────────────────────────
// Uno por mueble y solo en este teléfono: la cotización no cambia hasta «Guardar».
const llave = (quoteId: string, slot: string) => `houselite-editar3d-${quoteId}-${slot}`
/** Lo que quedó a medias de ese mueble. `viejo`: había algo, pero la cotización ya trae otro mueble y no se puede seguir. */
export function leerEdicion(quoteId: string, slot: string, huella: string): { state?: BaseState; viejo?: true } {
  try {
    const x = JSON.parse(localStorage.getItem(llave(quoteId, slot)) ?? 'null') as { huella: string; state: BaseState } | null
    return !x?.state?.design ? {} : x.huella === huella ? { state: x.state } : { viejo: true }
  } catch { return {} }
}
export function guardarEdicion(quoteId: string, slot: string, huella: string, state: BaseState | undefined): void {
  try { if (state) localStorage.setItem(llave(quoteId, slot), JSON.stringify({ huella, state })); else localStorage.removeItem(llave(quoteId, slot)) } catch { /* sin espacio: se sigue en pantalla */ }
}
