// Lo que el editor 3D hace con la pieza elegida, además de sus medidas (data/designEdit): la lista para escogerla, otra igual y quitarla.
import { acomodoDe, altosDe, type BaseState } from '../data/bases'
import { conFrentes, DEFAULT_DESIGN, DESIGN_KEY, duplicatePart, findNode, frentesDe, mismaRef, parentOf, removePart, setFill, setSize, tubosDe, unsplit, type Box, type BoxRef, type Design, type DesignLayout, type DNode, type Leaf } from '../data/design'
import { alDia, cambiaPatas, camposMueble, muebleDe, otraLibre, otroAcc, perdidos, piezaDe, quitaAcc, quitaSuelto, setCasco, setCubierta, setPuertas, setRepisas, setZoclo, type Cambio, type Campo, type Holgura } from '../data/designEdit'

const diseno = (s: BaseState): Design => s.design ?? DEFAULT_DESIGN
/** Cómo queda el mueble; si algo que cabía ya no cabe, se queda como estaba y dice por qué. */
export function prueba(s: BaseState, r: BaseState, holgCajon?: Holgura, extra: string[] = perdidos(s, r)): Cambio {
  const cfg = typeof holgCajon === 'number' ? { holgCajon } : holgCajon, L = acomodoDe(r, cfg), antes = acomodoDe(s, cfg)
  const ok = L.faltas.length ? L.faltas.length <= antes.faltas.length && antes.faltas.length > 0 : L.ok || !antes.ok
  return ok ? { base: r, ok, avisos: [...L.faltas.map((f) => f.texto), ...extra] } : { base: s, ok, avisos: L.faltas.length ? L.faltas.map((f) => f.texto) : ['Así no se puede armar.'] }
}
const con = (s: BaseState, design: Design): BaseState => ({ ...s, key: DESIGN_KEY, design })
/** El mismo cambio, en otra caja del mueble (`cuerpos`): se hace como si fuera un mueble y se prueba con todo junto. */
function enCuerpo<T extends Cambio>(s: BaseState, id: string, holgCajon: Holgura | undefined, fn: (sub: BaseState) => T | undefined): T | undefined {
  const d = alDia(s), c = d.cuerpos?.find((x) => x.id === id), r = c && fn(muebleDe(s, c))
  if (!c || !r) return undefined
  // El zoclo de la caja no se guarda en cero solo porque el mueble va sobre patas.
  const zoclo = altosDe(s).patas > 0 && c.y < 1 ? c.design.zoclo : r.base.design!.zoclo
  return r.ok ? { ...r, ...prueba(s, con(s, { ...d, v: 2, cuerpos: d.cuerpos!.map((x) => (x.id === id ? { ...c, design: { ...r.base.design!, zoclo } } : x)) }), holgCajon) } : { ...r, base: s }
}
/** Un cambio al acomodo del mueble o al de una de sus cajas; si no cabe, no se hace. */
export const cambiaAcomodo = (s: BaseState, cuerpo: string | undefined, fn: (d: Design) => Design, holgCajon?: Holgura): Cambio =>
  (cuerpo ? enCuerpo(s, cuerpo, holgCajon, (sub) => prueba(sub, con(sub, fn(diseno(sub))), holgCajon)) : prueba(s, con(s, fn(diseno(s))), holgCajon)) ?? { base: s, ok: false, avisos: [] }
/** El acomodo donde está ese espacio o esa pieza: el del mueble o el de una de sus cajas. */
export const acomodoEn = (s: BaseState, cuerpo?: string): Design | undefined => (cuerpo ? alDia(s).cuerpos?.find((c) => c.id === cuerpo)?.design : diseno(s))
/** Otro espacio igual pegado a este. Si con las medidas fijas del grupo no cabe, se sueltan y se dice. */
export function otroEspacio(s: BaseState, id: string, holgCajon?: Holgura, cuerpo?: string): Cambio & { id: string } {
  if (cuerpo) return enCuerpo(s, cuerpo, holgCajon, (sub) => otroEspacio(sub, id, holgCajon)) ?? { base: s, ok: false, avisos: [], id }
  const r = duplicatePart(diseno(s), id), a = prueba(s, con(s, r.design), holgCajon), g = parentOf(r.design.root, id)
  if (a.ok || !g) return { ...a, id: r.id }
  const libre = g.parts.reduce((d, p) => setSize(d, p.id, null), r.design), b = prueba(s, con(s, libre), holgCajon)
  return { ...b, id: r.id, ...(b.ok && { avisos: ['Se soltaron las medidas fijas de ese grupo para que cupiera.'] }) }
}
const enHoja = (n: DNode, id: string, fn: (x: Leaf) => Leaf): DNode => (n.kind === 'split' ? { ...n, parts: n.parts.map((p) => enHoja(p, id, fn)) } : n.id === id ? fn(n) : n.dentro ? { ...n, dentro: enHoja(n.dentro, id, fn) } : n)
/** Quita la medida del que se fue: los demás conservan la suya. */
const sin = (l: (number | null)[] | undefined, n: number, i: number) => { const r = Array.from({ length: n }, (_, k) => l?.[k] ?? null).filter((_, k) => k !== i); return r.some((x) => x != null) ? r : undefined }

/** Otra igual junto a la pieza: un cajón, repisa o puerta más, u otro espacio como el que divide. Nada si de esa solo lleva una. */
export function otraIgual(s: BaseState, ref: BoxRef, holgCajon?: Holgura): (Cambio & { ref: BoxRef }) | undefined {
  if (ref.part === 'libre') return otraLibre(s, ref.node!, holgCajon)
  if (ref.part === 'accesorio') return otroAcc(s, ref, holgCajon) ?? { base: s, ok: false, avisos: ['Ya no cabe otro igual.'], ref }
  if (ref.cuerpo) { const { cuerpo, ...r } = ref, x = enCuerpo(s, cuerpo, holgCajon, (sub) => otraIgual(sub, r, holgCajon)); return x && { ...x, ref: { ...x.ref, cuerpo } } }
  const d = diseno(s), n = ref.node ? findNode(d.root, ref.node) : undefined
  if (n?.kind === 'split') { const p = n.parts[(ref.i ?? 0) + 1]; return p && { ...otroEspacio(s, p.id, holgCajon), ref: { ...ref, i: (ref.i ?? 0) + 1 } } }
  if (n?.kind !== 'leaf') return undefined
  const k = Math.max(1, Math.round(n.n))
  if (ref.part === 'cajon' || ref.part === 'repisa') return { ...prueba(s, con(s, setFill(d, n.id, n.fill, k + 1)), holgCajon), ref: { ...ref, i: k } }
  if (ref.part === 'puerta') { const q = n.fill === 'puerta' ? 1 : Math.max(2, k); return { ...prueba(s, con(s, setPuertas(d, n.id, q + 1)), holgCajon), ref: { ...ref, i: 0 } } }
  if (ref.part === 'tubo') { const t = tubosDe(n); return { ...prueba(s, con(s, t < 2 ? setFill(d, n.id, 'tubo2') : setFill(d, n.id, 'tubo2', t + 1)), holgCajon), ref: { ...ref, i: t } } }
  return undefined
}

/** Quita la pieza. Lo que ocupaba se reparte entre las demás. Nada si el mueble no se puede armar sin ella. */
export function quitaPieza(s: BaseState, ref: BoxRef, holgCajon?: Holgura): Cambio | undefined {
  if (ref.part === 'libre') return quitaSuelto(s, ref, holgCajon)
  if (ref.part === 'accesorio') return quitaAcc(s, ref, holgCajon)
  if (ref.cuerpo) { const { cuerpo, ...r } = ref; return enCuerpo(s, cuerpo, holgCajon, (sub) => quitaPieza(sub, r, holgCajon)) }
  const d = diseno(s), n = ref.node ? findNode(d.root, ref.node) : undefined, i = ref.i ?? 0, va = (x: Design) => prueba(s, con(s, x), holgCajon)
  if (n?.kind === 'split') {
    // Al quitar la tabla se juntan dos espacios: se queda el que lleva algo.
    const a = n.parts[i], b = n.parts[i + 1]
    return b && va(removePart(d, (b.kind === 'leaf' && b.fill === 'abierto' ? b : a.kind === 'leaf' && a.fill === 'abierto' ? a : b).id))
  }
  if (n?.kind === 'leaf') {
    const k = Math.max(1, Math.round(n.n)), vacio = () => va(setFill(d, n.id, 'abierto'))
    if (ref.part === 'cajon') { if (k < 2) return vacio(); return va({ ...d, root: enHoja(d.root, n.id, (x) => { const f = frentesDe(x).filter((_, j) => j !== i); if (f.every((y) => y.alto != null)) f[f.length - 1] = { ...f[f.length - 1], alto: null }; return conFrentes(x, f) }) }) }
    if (ref.part === 'repisa') { if (k < 2) return atrasDePuerta(d.root, n.id) ? va(setRepisas(d, atrasDePuerta(d.root, n.id)!, 0)) : vacio(); return va({ ...d, root: enHoja(d.root, n.id, ({ pos, ...x }) => { const l = sin(pos, k, i); return { ...x, n: k - 1, ...(l && { pos: l }) } }) }) }
    if (ref.part === 'puerta') {
      const f = frentesDe(n), q = f.length - 1
      // Se va esa puerta con lo suyo; las demás se quedan con su jaladera y sus accesorios.
      return va(setPuertas(q ? { ...d, root: enHoja(d.root, n.id, (x) => conFrentes({ ...x, fill: 'puertas', n: q + 1 }, [...f.filter((_, j) => j !== i), { alto: null, jala: null, acc: [] }])) } : d, n.id, q))
    }
    if (ref.part === 'tubo') {
      const t = tubosDe(n)
      return t < 2 ? vacio() : t === 2 ? va(setFill(d, n.id, 'tubo')) : va({ ...d, root: enHoja(d.root, n.id, ({ pos, ...x }) => { const l = sin(pos, t, i); return { ...x, n: t > 3 ? t - 1 : 0, ...(l && { pos: l }) } }) })
    }
  }
  if (ref.part === 'cubierta') return va(setCubierta(d, null, s.opts.esp))
  if (ref.part === 'fondo') return va({ ...d, fondo: false })
  if (ref.part === 'zoclo') return va(setZoclo(d, 0))
  if (ref.part === 'trasera') return va(setCasco(d, { traseras: (d.armado?.traseras ?? 1) - 1 }))
  if (ref.part === 'amarre' && i > 0) return va(setCasco(d, { arriba: 'abierto' }))
  if (ref.part === 'pata') return prueba(s, cambiaPatas(s, 0), holgCajon)
  return undefined
}
/** El espacio con puertas que tapa a este, si va atrás de unas. */
const atrasDePuerta = (n: DNode, id: string): string | undefined => (n.kind === 'split' ? n.parts.map((p) => atrasDePuerta(p, id)).find(Boolean) : n.dentro?.id === id ? n.id : n.dentro && atrasDePuerta(n.dentro, id))

/** El ancho y el alto de un espacio, por dentro; donde el mueble no está partido en esa dirección, los del mueble. */
export function camposEspacio(s: BaseState, id: string, holgCajon?: Holgura, cuerpo?: string): Campo[] {
  const root = acomodoEn(s, cuerpo)?.root, por: { col?: Campo; row?: Campo } = {}
  if (!root) return []
  for (let cur: string | undefined = id; cur;) {
    const p = parentOf(root, cur)
    // Lo que va atrás de unas puertas mide lo que su hueco.
    if (!p) { cur = atrasDePuerta(root, cur); continue }
    const de = cur
    cur = p.id
    if (por[p.dir]) continue
    const i = p.parts.findIndex((x) => x.id === de), ref: BoxRef = { node: p.id, part: p.dir === 'col' ? 'division' : 'repisa_fija', i: Math.min(i, p.parts.length - 2), ...(cuerpo && { cuerpo }) }
    const c = piezaDe(s, ref, holgCajon)?.campos.find((x) => x.node === de)
    if (c) por[p.dir] = { ...c, label: p.dir === 'col' ? 'Ancho del espacio (por dentro)' : 'Alto del espacio (por dentro)' }
  }
  if (cuerpo) return [por.col, por.row].filter((c) => !!c)
  const m = camposMueble(s, holgCajon)
  return [por.col ?? m.find((c) => c.k === 'ancho')!, por.row ?? m.find((c) => c.k === 'alto_total')!]
}
/** Quita la división: el grupo de ese espacio vuelve a ser uno solo. */
export const juntaEspacio = (s: BaseState, id: string, holgCajon?: Holgura, cuerpo?: string): Cambio => cambiaAcomodo(s, cuerpo, (d) => unsplit(d, id), holgCajon)

export type EnLista = { ref: BoxRef; nombre: string; mide: string }
const GRUPO: [string, BoxRef['part'][]][] = [['Cajones', ['cajon']], ['Puertas', ['puerta']], ['Repisas y tubos', ['repisa', 'repisa_fija', 'tubo']], ['Divisiones', ['division']], ['Cuerpo', ['cubierta', 'techo', 'lateral', 'base', 'fondo', 'zoclo', 'amarre', 'trasera', 'pata']], ['Accesorios', ['accesorio']], ['Piezas sueltas', ['libre']]]
/** Todas las piezas, por tipo, para escoger las que con el dedo no se alcanzan. Una entrada por pieza (las capas o mitades de una van juntas). */
export function listaPiezas(s: BaseState, L: DesignLayout, holgCajon?: Holgura): { grupo: string; piezas: EnLista[] }[] {
  const root = diseno(s).root, cajas = new Map((s.design?.cuerpos ?? []).map((c) => [c.id, c.n ?? 'otra caja'])), columna = (id?: string) => { if (!id || root.kind !== 'split' || root.dir !== 'col' || root.id === id) return ''; const i = root.parts.findIndex((p) => findNode(p, id)); return i < 0 ? '' : `columna ${i + 1}` }
  return GRUPO.map(([grupo, partes]) => {
    const vistas: BoxRef[] = [], piezas: EnLista[] = []
    for (const b of partes.includes('accesorio') ? [...L.boxes, ...(L.enCajon ?? [])] : L.boxes) {
      const ref = b.ref
      if (!ref || !partes.includes(ref.part) || vistas.some((x) => mismaRef(x, ref) || (x.part === ref.part && x.cuerpo === ref.cuerpo && (['cubierta', 'fondo', 'pata'].includes(ref.part) || ((ref.part === 'libre' || ref.part === 'accesorio') && x.node === ref.node))))) continue
      vistas.push(ref)
      const p = piezaDe(s, ref, holgCajon, true)
      if (!p) continue
      const lado = ref.part === 'lateral' ? (ref.i ? 'derecho' : 'izquierdo') : columna(ref.node), c = (mm: number) => Math.round(mm) / 10
      // Una tabla se dice por sus dos lados grandes; un cajón o una puerta, por su frente.
      const [x, y] = ref.part === 'cajon' || ref.part === 'puerta' || ref.part === 'fondo' || ref.part === 'zoclo' ? [p.mide.w, p.mide.h] : [p.mide.w, p.mide.h, p.mide.d].sort((m, n) => n - m)
      piezas.push({ ref, nombre: [p.nombre.replace(/ \(de (abajo|arriba) hacia (abajo|arriba)\)/, ''), lado, ref.cuerpo && cajas.get(ref.cuerpo)].filter(Boolean).join(' · '), mide: `${c(x)} × ${c(y)} cm` })
    }
    return { grupo, piezas }
  }).filter((g) => g.piezas.length)
}

/** Ese cajón va atrás de una hoja corrediza: aunque se abra el mueble, no puede salir a través de ella. */
export const trasCorrediza = (boxes: Box[], b: Box): boolean => !!b.drawer && boxes.some((c) => c.corre != null && b.x < c.x + c.w - 5 && b.x + b.w > c.x + 5 && b.y < c.y + c.h - 5 && b.y + b.h > c.y + 5)

/** Un frente con otro pegado por delante: el cajón de atrás de una puerta o la hoja corrediza que pasa por atrás de la otra. Cerrado, su jaladera no se ve. */
export const trasOtro = (boxes: Box[], b: Box): boolean => (!b.face || b.face === '+z') && boxes.some((c) => c !== b && !c.drawer && (c.role === 'frente' || (c.role === 'vidrio' && c.ref?.part === 'puerta')) && (!c.face || c.face === '+z') && c.z > b.z && c.z - b.z <= 80 && b.x < c.x + c.w - 5 && b.x + b.w > c.x + 5 && b.y < c.y + c.h - 5 && b.y + b.h > c.y + 5)

// ── Lo que falta confirmar de un mueble que salió de una foto ───────────────────────────────────────────────────────
export type Duda = { id: string; que: string }
/** Lo que se supuso y nadie ha confirmado. */
export const dudasDe = (s?: Pick<BaseState, 'design'>): Duda[] => { const d = s?.design; return (d?.revisa ?? []).filter((x) => findNode(d!.root, x.id)) }
/** El mueble con esa duda ya confirmada; sin decir cuál, con todas. */
export function sinDuda(s: BaseState, x?: Duda): BaseState {
  if (!s.design) return s
  const { revisa, ...d } = s.design, l = x ? revisa?.filter((y) => y.id !== x.id || y.que !== x.que) : undefined
  return { ...s, design: { ...d, ...(l?.length && { revisa: l }) } }
}
const hojasDe = (n: DNode): string[] => (n.kind === 'split' ? n.parts.flatMap(hojasDe) : [n.id])
/** Dónde está cada duda (mm), para marcarla en el 3D: su espacio o, si es del mueble completo, todo. */
export function cajasDuda(s: BaseState, L: DesignLayout, D: number): { x: number; y: number; z: number; w: number; h: number; d: number }[] {
  const root = diseno(s).root
  return [...new Set(dudasDe(s).map((x) => x.id))].flatMap((id) => {
    const n = findNode(root, id), ids = n ? hojasDe(n) : [], rs = [...L.regions, ...L.adentro].filter((r) => !r.cuerpo && ids.includes(r.id))
    if (!rs.length) return []
    const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y))
    return [{ x, y, z: 0, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y, d: D + 20 }]
  })
}
/** Las dudas en un renglón, para avisar antes de mandar o de cortar. */
export const dudasTexto = (ds: Duda[]): string => (ds.length ? `Falta confirmar: ${[...new Set(ds.map((d) => d.que))].join(' ')}` : '')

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
