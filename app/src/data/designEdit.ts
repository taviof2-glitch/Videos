// Editar un mueble tocando sus piezas en el 3D: qué se le puede cambiar a cada una, entre qué medidas, y cómo queda.
// Puro: cada función regresa un diseño o un mueble nuevo. Nunca se cambia una pieza de corte: se cambia el espacio, el cajón o el mueble y
// de ahí salen juntos el 3D, el despiece y el precio (`layoutDesign`). Medidas en mm.
import { acomodoDe, altosDe, conApoyo, conPatas, CUBIERTA_LABEL, CUERPO_MIN, patasDe, type BaseState, type CubiertaTipo } from './bases'
import { alturasRepisa, CAJON_MIN, DEFAULT_DESIGN, DESIGN_KEY, dragDivider, ESPACIO_MIN, findNode, gruesoCubierta, leaf, parentOf, puertasDe, setFill, type BoxRef, type Cubierta, type Design, type DesignLayout, type DNode, type Leaf, type Parte, type Split } from './design'

// ── Cambios al diseño ───────────────────────────────────────────────────────────────────────────────────────────────
const cambia = (n: DNode, id: string, fn: (x: DNode) => DNode): DNode => (n.id === id ? fn(n) : n.kind === 'split' ? { ...n, parts: n.parts.map((p) => cambia(p, id, fn)) } : n.dentro ? { ...n, dentro: cambia(n.dentro, id, fn) } : n)
const enHoja = (d: Design, id: string, fn: (x: Leaf) => Leaf): Design => ({ ...d, v: 2, root: cambia(d.root, id, (x) => (x.kind === 'leaf' ? fn(x) : x)) })
const lista = (l: (number | null)[] | undefined, k: number) => Array.from({ length: k }, (_, i) => l?.[i] ?? null)
/** Alguna parte tiene que absorber lo que queda: si todas quedaron fijas se suelta la de junto. */
const suelta = (l: (number | null)[], i: number) => { if (l.length > 1 && !l.includes(null)) l[i + 1 < l.length ? i + 1 : i - 1] = null; return l }
const cuantos = (n: Leaf) => Math.max(1, Math.round(n.n))

/** Fija el alto del frente de un cajón (`i` = de abajo hacia arriba); null = que se reparta. Con uno solo no hace nada: mide lo que su espacio. */
export function setAltoCajon(d: Design, id: string, i: number, mm: number | null): Design {
  const n = findNode(d.root, id)
  if (n?.kind !== 'leaf' || n.fill !== 'cajones' || i < 0 || i >= cuantos(n) || cuantos(n) === 1) return d
  const altos = lista(n.altos, cuantos(n))
  altos[i] = mm && mm > 0 ? Math.round(mm) : null
  suelta(altos, i)
  return enHoja(d, id, ({ altos: _a, ...x }) => ({ ...x, ...(altos.some((a) => a != null) && { altos }) }))
}
/** Fija a qué altura va una repisa (del piso de su espacio a su cara de abajo); null = que se reparta. */
export function setAlturaRepisa(d: Design, id: string, i: number, mm: number | null): Design {
  const n = findNode(d.root, id)
  if (n?.kind !== 'leaf' || n.fill !== 'repisas' || i < 0 || i >= cuantos(n)) return d
  const pos = lista(n.pos, cuantos(n))
  pos[i] = mm != null && mm >= 0 ? Math.round(mm) : null
  return enHoja(d, id, ({ pos: _p, ...x }) => ({ ...x, ...(pos.some((a) => a != null) && { pos }) }))
}
/** Fija el ancho de una columna o el alto de un nivel (por dentro, `id` = la parte); null = que se reparta. A diferencia de `setSize`, la medida escrita siempre se cumple: si las demás ya eran fijas, se suelta la de junto. */
export function setEspacio(d: Design, id: string, mm: number | null): Design {
  const p = parentOf(d.root, id)
  if (!p) return d
  const i = p.parts.findIndex((x) => x.id === id), sizes = lista(p.sizes, p.parts.length)
  sizes[i] = mm && mm > 0 ? Math.round(mm) : null
  suelta(sizes, i)
  return { ...d, root: cambia(d.root, p.id, (x) => (x.kind === 'split' ? { ...x, sizes } : x)) }
}
/** Cuántas puertas lleva un espacio. Al ponerlas, las repisas o el tubo que había quedan atrás; al quitarlas (0), quedan a la vista. */
export function setPuertas(d: Design, id: string, k: number): Design {
  const n = findNode(d.root, id)
  if (n?.kind !== 'leaf') return d
  const q = Math.max(0, Math.round(k)), hay = puertasDe(n) > 0
  if (!q) return !hay ? d : { ...d, root: cambia(d.root, id, () => (n.dentro ? ({ ...n.dentro, id } as DNode) : leafCon(id, 'abierto'))) }
  const dentro = hay ? n.dentro : n.fill === 'repisas' || n.fill === 'tubo' || n.fill === 'tubo2' ? { ...n, id: leaf().id } : undefined
  return { ...d, ...((dentro || q > 2) && { v: 2 as const }), root: cambia(d.root, id, () => ({ ...leafCon(id, q === 1 ? 'puerta' : 'puertas', q > 2 ? q : 0), ...(dentro && { dentro }) })) }
}
const leafCon = (id: string, fill: Leaf['fill'], n = 0): Leaf => ({ id, kind: 'leaf', fill, n })
/** Cuántas repisas lleva un espacio, a la vista o atrás de sus puertas. 0 = ninguna. */
export function setRepisas(d: Design, id: string, k: number): Design {
  const n = findNode(d.root, id), q = Math.max(0, Math.round(k))
  if (n?.kind !== 'leaf') return d
  if (!puertasDe(n)) return q ? setFill(d, id, 'repisas', q) : setFill(d, id, 'abierto')
  if (n.dentro) return q ? setFill(d, n.dentro.id, 'repisas', q) : enHoja(d, id, ({ dentro: _d, ...x }) => x)
  return q ? enHoja(d, id, (x) => ({ ...x, dentro: leaf('repisas', q) })) : d
}
/** Grueso de fábrica de cada cubierta comprada (mm). */
export const CUBIERTA_ESP: Record<CubiertaTipo, number> = { post: 30, piedra: 20, solido: 20 }
/** Pone, cambia o quita (null) la cubierta. Al cambiar de material se conserva lo que vuela. */
export function setCubierta(d: Design, c: Partial<Cubierta> | null, esp: number): Design {
  if (!c) { const { cubierta: _c, ...x } = d; return x }
  const antes = d.cubierta, mat = c.mat ?? antes?.mat ?? 'tablero'
  const v = { ...(antes?.vuelo ?? { f: 20, i: 0, d: 0 }), ...c.vuelo }, mm = (x: number) => Math.max(0, Math.round(x) || 0)
  return { ...d, v: 2, cubierta: { mat, esp: c.esp ?? (antes?.mat === mat ? antes.esp : mat === 'tablero' ? esp : CUBIERTA_ESP[mat]), vuelo: { f: mm(v.f), i: mm(v.i), d: mm(v.d) } } }
}
export const setZoclo = (d: Design, mm: number): Design => ({ ...d, zoclo: Math.max(0, Math.round(mm) || 0) })

// ── Lo menos que puede medir ────────────────────────────────────────────────────────────────────────────────────────
/** Lo que piden varias partes: las fijas lo suyo y las automáticas, que siempre son iguales, lo de la más exigente cada una. */
const pide = (min: number[], fijas: (number | null)[]) => { const autos = min.filter((_, i) => fijas[i] == null); return fijas.reduce<number>((a, x) => a + (x ?? 0), 0) + (autos.length ? autos.length * Math.max(...autos) : 0) }
/** Lo menos que puede medir un espacio (mm) a lo ancho o a lo alto con lo que lleva y sus medidas fijas. */
export function minimoDe(n: DNode, dir: 'col' | 'row', esp: number): number {
  if (n.kind === 'split') {
    const m = n.parts.map((p) => minimoDe(p, dir, esp))
    if (n.dir !== dir) return Math.max(...m)
    const f = lista(n.sizes, n.parts.length)
    if (!f.includes(null)) f[f.length - 1] = null
    return pide(m, f) + esp * (m.length - 1)
  }
  const k = cuantos(n), adentro = n.dentro ? minimoDe(n.dentro, dir, esp) : 0
  if (dir === 'col') return Math.max(ESPACIO_MIN, adentro, n.fill === 'cajones' ? 86 + 2 * esp : puertasDe(n) * 123 - esp + 3)
  // El frente del cajón tapa por lo menos medio grueso de arriba y de abajo, menos si arriba va la cubierta.
  if (n.fill === 'cajones') { const a = lista(n.altos, k); if (!a.includes(null)) a[k - 1] = null; return a.reduce<number>((s, x) => s + (x ?? CAJON_MIN), 0) + 3 * (k - 1) + 4 - Math.floor(esp / 2) }
  if (n.fill === 'repisas') { const p = lista(n.pos, k), j = p.reduce<number>((q, x, i) => (x != null ? i : q), -1); return Math.max(ESPACIO_MIN, (j < 0 ? 0 : p[j]! + esp) + (k - 1 - j) * (esp + 1) + 1) }
  return Math.max(n.fill === 'tubo' || n.fill === 'tubo2' ? 200 : ESPACIO_MIN, adentro)
}
/** Lo menos que puede medir el mueble por fuera sin cubierta volada (mm): `cuerpo` sin patas. */
export function minimos(s: BaseState): { ancho: number; cuerpo: number; fondo: number } {
  const d = s.design ?? DEFAULT_DESIGN, e = s.opts.esp, z = patasDe(s) ? 0 : d.zoclo, techo = d.cubierta?.mat === 'tablero' ? 0 : e
  const lleva = (n: DNode): boolean => (n.kind === 'split' ? n.parts.some(lleva) : n.fill === 'cajones')
  return {
    ancho: Math.max(200, Math.ceil(minimoDe(d.root, 'col', e) + 2 * e)), cuerpo: Math.max(CUERPO_MIN, Math.ceil(minimoDe(d.root, 'row', e) + e + techo + z + gruesoCubierta(d.cubierta, e))),
    fondo: lleva(d.root) ? 250 + (d.armado ? (d.fondo && d.armado.fondo === 'embutido' ? 22 : 0) : 20) + 20 : 100,
  }
}

// ── Cambiar el mueble completo ──────────────────────────────────────────────────────────────────────────────────────
export type Cambio = { base: BaseState; /** Falso: así no se puede armar; `avisos` dice qué ya no cabe. */ ok: boolean; avisos: string[] }
/** Cómo queda el mueble: si todo cabe y, si no, qué no. */
function revisa(base: BaseState, extra: string[] = [], holgCajon?: number): Cambio {
  const L = acomodoDe(base, holgCajon ? { holgCajon } : undefined)
  return { base, ok: L.ok && !L.faltas.length, avisos: [...new Set([...L.faltas.map((f) => f.texto), ...extra])] }
}
const cm = (mm: number) => `${Math.round(mm) / 10} cm`

/**
 * Cambia el tamaño del mueble completo: `total` va del piso hasta arriba, con patas y cubierta; las patas no cambian. Lo que no está fijo se
 * vuelve a repartir solo y lo fijo se respeta; `ok` en falso y `avisos` dicen lo que ya no cabe. Donde todo estaba fijo (así queda al arrastrar una
 * división) se suelta la parte más grande y se avisa. Regresa el mueble aunque no quepa, para poder enseñarlo: no se guarda si `ok` es falso.
 */
export function cambiaMedidas(s: BaseState, m: { ancho?: number; total?: number; fondo?: number }, holgCajon?: number): Cambio {
  const antes = altosDe(s), avisos: string[] = []
  const ancho = Math.round(m.ancho ?? s.values.ancho), alto = Math.round((m.total ?? antes.total) - antes.patas), fondo = Math.round(m.fondo ?? s.values.fondo)
  const mueve = { col: ancho !== s.values.ancho, row: alto !== s.values.alto }, L = acomodoDe(s)
  const libera = (n: DNode): DNode => {
    if (n.kind === 'leaf') return n.dentro ? { ...n, dentro: libera(n.dentro) } : n
    const parts = n.parts.map(libera), igual = parts.every((p, i) => p === n.parts[i])
    const fijas = lista(n.sizes, n.parts.length)
    if (!mueve[n.dir] || fijas.includes(null)) return igual ? n : { ...n, parts }
    const sz = L.splits[n.id] ?? (fijas as number[]), i = sz.indexOf(Math.max(...sz))
    // Las demás se quedan con la medida que de verdad tenían.
    const sizes = sz.map((x, k) => (k === i ? null : x))
    avisos.push(n.dir === 'col' ? `Todas las columnas tenían medida fija: cambió la más ancha (${cm(sz[i])}).` : `Todos los niveles tenían medida fija: cambió el más alto (${cm(sz[i])}).`)
    return { ...n, parts, sizes }
  }
  return revisa({ ...s, key: DESIGN_KEY, values: { ...s.values, ancho, alto, fondo }, design: { ...(s.design ?? DEFAULT_DESIGN), root: libera((s.design ?? DEFAULT_DESIGN).root) } }, avisos, holgCajon)
}

// ── Tocar una pieza ─────────────────────────────────────────────────────────────────────────────────────────────────
export type CampoK = 'ancho' | 'alto_total' | 'fondo' | 'patas' | 'zoclo' | 'respaldo' | 'cubierta' | 'cubierta_esp' | 'vuelo_f' | 'vuelo_i' | 'vuelo_d' | 'ancho_espacio' | 'alto_espacio' | 'alto_cajon' | 'cajones' | 'altura_repisa' | 'repisas' | 'puertas'
export type Campo = {
  k: CampoK; label: string
  /** mm = medida, cuenta = cuántos, si = lleva o no (0/1), opcion = una de `opciones`. */
  tipo: 'mm' | 'cuenta' | 'si' | 'opcion'
  valor: number | string; min: number; max: number
  /** La puso él (se respeta al cambiar el mueble); falso = automática. */
  fijo: boolean
  /** Se puede dejar automática mandando null. */
  auto: boolean
  opciones?: { v: string; label: string }[]
  /** A qué espacio y a cuál de sus piezas se le aplica. */
  node?: string; i?: number
}
export type Pieza = { ref: BoxRef; nombre: string; /** Lo que mide la pieza ahora (mm), para enseñarlo: no se edita. */ mide: { w: number; h: number; d: number }; campos: Campo[]; /** Qué más se mueve o por qué no se cambia. */ nota?: string }

const NOMBRE: Record<Parte, string> = { lateral: 'Lateral', base: 'Base', techo: 'Techo', zoclo: 'Zoclo', amarre: 'Amarre de atrás', fondo: 'Fondo', cubierta: 'Cubierta', division: 'División', repisa_fija: 'Repisa fija', repisa: 'Repisa', tubo: 'Tubo', puerta: 'Puerta', cajon: 'Cajón', pata: 'Patas' }
const NOTA: Partial<Record<Parte, string>> = {
  division: 'Al arrastrarla, un lado crece y el otro se encoge.', repisa_fija: 'Al arrastrarla, un nivel crece y el otro se encoge.', cajon: 'Los demás cajones se reparten lo que queda.', puerta: 'La puerta mide lo de su espacio.',
  repisa: 'Las que no tienen medida se reparten.', pata: 'El alto total no cambia: el mueble se hace más chico o más alto.', tubo: 'Va hasta arriba de su espacio.',
}

/** El grupo más cercano que parte ese espacio en esa dirección, y cuál de sus partes lo contiene. */
function grupo(root: DNode, id: string, dir: 'col' | 'row'): { s: Split; i: number } | undefined {
  let mejor: { s: Split; i: number } | undefined
  const baja = (n: DNode): boolean => {
    if (n.id === id) return true
    if (n.kind === 'leaf') return !!n.dentro && baja(n.dentro)
    const i = n.parts.findIndex(baja)
    if (i >= 0 && !mejor && n.dir === dir) mejor = { s: n, i }
    return i >= 0
  }
  baja(root)
  return mejor
}
function campoEspacio(L: DesignLayout, s: Split, i: number, esp: number, label?: string): Campo {
  const sz = L.splits[s.id] ?? [], f = lista(s.sizes, s.parts.length), min = minimoDe(s.parts[i], s.dir, esp), libre = sz.reduce((a, x) => a + x, 0)
  const fijo = f[i] != null && !(i === f.length - 1 && !f.includes(null)), prueba = [...f]
  prueba[i] = 0
  suelta(prueba, i)
  const otros = pide(s.parts.map((p) => minimoDe(p, s.dir, esp)), prueba)
  const valor = sz[i] ?? min
  return { k: s.dir === 'col' ? 'ancho_espacio' : 'alto_espacio', label: label ?? (s.dir === 'col' ? 'Ancho del espacio (por dentro)' : 'Alto del espacio (por dentro)'), tipo: 'mm', valor, min: Math.min(valor, Math.ceil(min)), max: Math.max(valor, Math.floor(libre - otros)), fijo, auto: true, node: s.parts[i].id }
}
const cuenta = (k: CampoK, label: string, valor: number, min: number, max: number, node: string): Campo => ({ k, label, tipo: 'cuenta', valor, min, max: Math.max(valor, max), fijo: true, auto: false, node })

/** Lo menos que mide de alto un mueble del diseñador (mm), con patas: con menos no se guarda (ver `fieldIssues`). */
const ALTO_MIN = 200
/** Los campos del mueble completo (también para una hoja «Todo el mueble»). */
export function camposMueble(s: BaseState): Campo[] {
  const { total, patas, cuerpo } = altosDe(s), m = minimos(s), de = (k: CampoK, label: string, valor: number, min: number, max: number): Campo => ({ k, label, tipo: 'mm', valor, min: Math.min(valor, min), max: Math.max(valor, max), fijo: true, auto: false })
  return [
    de('ancho', 'Ancho del mueble', s.values.ancho, m.ancho, 6000), de('alto_total', patas ? 'Alto total con patas' : 'Alto del mueble', total, Math.max(ALTO_MIN, m.cuerpo + patas), 3000), de('fondo', 'Fondo del mueble', s.values.fondo, m.fondo, 1200),
    ...(patas ? [de('patas', 'Alto de las patas', patas, 30, Math.max(30, total - m.cuerpo))] : [de('zoclo', 'Alto del zoclo', s.design?.zoclo ?? 0, 0, Math.min(250, (s.design?.zoclo ?? 0) + cuerpo - m.cuerpo))]),
  ]
}
/** Los campos de la cubierta; sin cubierta solo sale de qué ponerla. */
export function camposCubierta(s: BaseState): Campo[] {
  const c = s.design?.cubierta, e = s.opts.esp
  const mat: Campo = { k: 'cubierta', label: 'Cubierta', tipo: 'opcion', valor: c?.mat ?? 'no', min: 0, max: 0, fijo: true, auto: false, opciones: [{ v: 'no', label: 'Sin cubierta' }, { v: 'tablero', label: 'Del mismo tablero' }, ...(Object.keys(CUBIERTA_LABEL) as CubiertaTipo[]).map((v) => ({ v, label: CUBIERTA_LABEL[v] }))] }
  if (!c) return [mat]
  const mm = (k: CampoK, label: string, valor: number, max: number, min = 0): Campo => ({ k, label, tipo: 'mm', valor, min: Math.min(min, valor), max: Math.max(valor, max), fijo: true, auto: false })
  const g = gruesoCubierta(c, e)
  return [mat, c.mat === 'tablero'
    ? { ...mat, k: 'cubierta_esp', label: 'Grueso', valor: String(Math.round(g / e)), opciones: [1, 2].map((n) => ({ v: String(n), label: n === 1 ? `Sencilla (${cm(e)})` : `Doble (${cm(2 * e)})` })) }
    : mm('cubierta_esp', 'Grueso', g, 100, 10), mm('vuelo_f', 'Vuela al frente', c.vuelo.f, 400), mm('vuelo_i', 'Vuela a la izquierda', c.vuelo.i, 400), mm('vuelo_d', 'Vuela a la derecha', c.vuelo.d, 400)]
}

/** Qué se le puede cambiar a la pieza que se tocó, cuánto mide y entre qué medidas. Nada si esa pieza ya no está. */
export function piezaDe(s: BaseState, ref: BoxRef, holgCajon?: number): Pieza | undefined {
  const d = s.design ?? DEFAULT_DESIGN, e = s.opts.esp, L = acomodoDe(s, holgCajon ? { holgCajon } : undefined)
  const caja = L.boxes.find((b) => b.ref?.part === ref.part && b.ref.node === ref.node && (b.ref.i ?? 0) === (ref.i ?? 0))
  if (!caja) return undefined
  const mueble = camposMueble(s), del = (...k: CampoK[]) => mueble.filter((c) => k.includes(c.k)), i = ref.i ?? 0
  const n = ref.node ? findNode(d.root, ref.node) : undefined, campos: Campo[] = []
  let nombre = NOMBRE[ref.part], nota = NOTA[ref.part]
  // El ancho y el alto del espacio donde está; si no está partido en esa dirección, los del mueble.
  const espacio = (id: string) => (['row', 'col'] as const).flatMap((dir): Campo[] => { const g = grupo(d.root, id, dir); return g ? [campoEspacio(L, g.s, g.i, e)] : del(dir === 'col' ? 'ancho' : 'alto_total') })
  if (n?.kind === 'split') {
    const [a, b] = n.dir === 'col' ? ['Ancho a la izquierda', 'Ancho a la derecha'] : ['Alto de arriba', 'Alto de abajo']
    campos.push(campoEspacio(L, n, i, e, a), campoEspacio(L, n, i + 1, e, b))
  } else if (n?.kind === 'leaf') {
    const k = cuantos(n)
    if (ref.part === 'cajon') {
      if (k > 1) {
        nombre = `Cajón ${i + 1} de ${k} (de abajo hacia arriba)`
        const r = [...L.boxes.filter((b) => b.ref?.node === n.id && b.ref.part === 'cajon')], hay = r.reduce((a, b) => a + b.h, 0), altos = lista(n.altos, k), prueba = [...altos]
        prueba[i] = 0
        suelta(prueba, i)
        const fijo = altos[i] != null && !(i === k - 1 && !altos.includes(null))
        campos.push({ k: 'alto_cajon', label: 'Alto del cajón (su frente)', tipo: 'mm', valor: caja.h, min: Math.min(caja.h, CAJON_MIN), max: Math.max(caja.h, Math.floor(hay - prueba.reduce<number>((a, x, j) => a + (j === i ? 0 : x ?? CAJON_MIN), 0))), fijo, auto: true, node: n.id, i })
      } else nota = 'Es el único: mide lo de su espacio.'
      // Los que tienen su alto fijo ocupan lo suyo: solo en lo que sobra caben más, de lo menos que mide un cajón.
      const fijos = lista(n.altos, k).filter((a): a is number => a != null), hueco = L.boxes.filter((b) => b.ref?.node === n.id && b.ref.part === 'cajon').reduce((a, b) => a + b.h + 3, 0)
      campos.push(cuenta('cajones', 'Cuántos cajones', k, 1, Math.max(1, fijos.length + Math.floor((hueco - fijos.reduce((a, x) => a + x + 3, 0)) / (CAJON_MIN + 3))), n.id))
    } else if (ref.part === 'repisa') {
      const h = [...L.regions, ...L.adentro].find((r) => r.id === n.id)!.h, ys = alturasRepisa(n, h, e), pos = lista(n.pos, k)
      const abajo = pos.slice(0, i).reduce<{ y: number; j: number }>((a, p, j) => (p != null ? { y: p + e, j } : a), { y: 0, j: -1 }), j2 = pos.findIndex((p, j) => j > i && p != null), arriba = j2 < 0 ? { y: h, j: k } : { y: pos[j2]!, j: j2 }
      if (k > 1) nombre = `Repisa ${i + 1} de ${k} (de abajo hacia arriba)`
      campos.push({ k: 'altura_repisa', label: 'A qué altura va', tipo: 'mm', valor: ys[i], min: Math.min(ys[i], Math.ceil(abajo.y + (i - abajo.j - 1) * (e + 1))), max: Math.max(ys[i], Math.floor(arriba.y - e - (arriba.j - i - 1) * (e + 1))), fijo: pos[i] != null, auto: true, node: n.id, i })
      campos.push(cuenta('repisas', 'Cuántas repisas', k, 0, Math.min(20, Math.max(1, Math.floor(h / (e + 60)))), n.id))
    } else if (ref.part === 'puerta') {
      const r = L.regions.find((x) => x.id === n.id)!, adentro = !n.dentro ? 0 : n.dentro.kind === 'leaf' && (n.dentro.fill === 'repisas' || n.dentro.fill === 'abierto') ? (n.dentro.fill === 'repisas' ? cuantos(n.dentro) : 0) : undefined
      campos.push(cuenta('puertas', 'Cuántas puertas', puertasDe(n), 0, Math.max(1, Math.min(6, Math.floor((r.w + e) / 200))), n.id))
      if (adentro !== undefined) campos.push(cuenta('repisas', 'Repisas adentro', adentro, 0, Math.min(20, Math.max(1, Math.floor(r.h / (e + 60)))), n.id))
    }
    campos.push(...espacio(n.id))
  } else if (ref.part === 'cubierta') campos.push(...camposCubierta(s), ...del('ancho', 'fondo'))
  else if (ref.part === 'techo') campos.push(...del('alto_total', 'ancho'), ...camposCubierta(s))
  else if (ref.part === 'lateral') campos.push(...del('alto_total', 'fondo', 'ancho'))
  else if (ref.part === 'pata') campos.push(...del('patas', 'alto_total'))
  else if (ref.part === 'fondo') campos.push({ k: 'respaldo', label: 'Lleva fondo', tipo: 'si', valor: d.fondo ? 1 : 0, min: 0, max: 1, fijo: true, auto: false }, ...del('ancho', 'alto_total'))
  else campos.push(...del('zoclo', 'ancho', 'fondo'))
  return { ref, nombre, mide: { w: caja.w, h: caja.h, d: caja.d }, campos, ...(nota && { nota }) }
}

/** Aplica un campo de `piezaDe` (null = automático). Si así no se puede armar, regresa el mueble como estaba, `ok` en falso y por qué. */
export function cambiaCampo(s: BaseState, c: Campo, valor: number | string | null, holgCajon?: number): Cambio {
  const d = s.design ?? DEFAULT_DESIGN, e = s.opts.esp, no = (t: string): Cambio => ({ base: s, ok: false, avisos: [t] })
  const x = typeof valor === 'number' ? valor : NaN, mide = c.tipo === 'mm' || c.tipo === 'cuenta', u = (v: number) => (c.tipo === 'mm' ? cm(v) : String(v))
  if (valor === null && !c.auto) return no('Esta medida no puede quedar en automático.')
  if (valor !== null && mide && !Number.isFinite(x)) return no(`Falta: ${c.label}`)
  if (valor !== null && mide && (x < c.min - 0.5 || x > c.max + 0.5)) return no(`${c.label}: ${c.min === c.max ? `solo puede ser ${u(c.min)}` : `puede ir de ${u(c.min)} a ${u(c.max)}`}.`)
  const mm = valor === null ? null : x, con = (design: Design): BaseState => ({ ...s, design }), vuela = (k: 'f' | 'i' | 'd') => con(setCubierta(d, { vuelo: { ...d.cubierta!.vuelo, [k]: x } }, e))
  let r: Cambio
  switch (c.k) {
    case 'ancho': case 'fondo': r = cambiaMedidas(s, { [c.k]: x }, holgCajon); break
    case 'alto_total': r = cambiaMedidas(s, { total: x }, holgCajon); break
    case 'patas': r = revisa(cambiaPatas(s, x), [], holgCajon); break
    case 'zoclo': r = revisa(con(setZoclo(d, x)), [], holgCajon); break
    case 'respaldo': r = revisa(con({ ...d, fondo: !!Number(valor) }), [], holgCajon); break
    case 'cubierta': r = revisa(con(setCubierta(d, valor === 'no' ? null : { mat: valor as Cubierta['mat'] }, e)), [], holgCajon); break
    case 'cubierta_esp': r = revisa(con(setCubierta(d, { esp: d.cubierta?.mat === 'tablero' ? Number(valor) * e : x }, e)), [], holgCajon); break
    case 'vuelo_f': r = revisa(vuela('f'), [], holgCajon); break
    case 'vuelo_i': r = revisa(vuela('i'), [], holgCajon); break
    case 'vuelo_d': r = revisa(vuela('d'), [], holgCajon); break
    case 'ancho_espacio': case 'alto_espacio': r = revisa(con(setEspacio(d, c.node!, mm)), [], holgCajon); break
    case 'alto_cajon': r = revisa(con(setAltoCajon(d, c.node!, c.i ?? 0, mm)), [], holgCajon); break
    case 'altura_repisa': r = revisa(con(setAlturaRepisa(d, c.node!, c.i ?? 0, mm)), [], holgCajon); break
    case 'cajones': r = revisa(con(setFill(d, c.node!, 'cajones', x)), [], holgCajon); break
    case 'repisas': r = revisa(con(setRepisas(d, c.node!, x)), [], holgCajon); break
    case 'puertas': r = revisa(con(setPuertas(d, c.node!, x)), [], holgCajon); break
  }
  // Un mueble que ya traía algo que no cabe se deja arreglar poco a poco.
  const cfg = holgCajon ? { holgCajon } : undefined, ya = r.ok ? 0 : acomodoDe(s, cfg).faltas.length
  if (ya && acomodoDe(r.base, cfg).faltas.length <= ya) return { ...r, ok: true }
  return r.ok ? r : { ...r, base: s, avisos: r.avisos.length ? r.avisos : ['Así no se puede armar.'] }
}
/** Pone patas de madera de ese alto, o las quita con 0. El alto total no cambia. */
export const cambiaPatas = (s: BaseState, mm: number): BaseState => (mm > 0 ? conPatas(s, altosDe(s).total, Math.round(mm)) : conApoyo(s, 'normal'))

/** Arrastrar una pieza `delta` mm desde donde estaba al agarrarla (a la derecha o hacia arriba), de 1 cm en 1 cm y sin pasarse de lo que cabe. Del cajón se jala su orilla de arriba. `s` es el mueble al empezar. */
export function arrastraPieza(s: BaseState, ref: BoxRef, delta: number, holgCajon?: number): BaseState {
  if ((ref.part === 'division' || ref.part === 'repisa_fija') && ref.node) {
    const d = s.design ?? DEFAULT_DESIGN, L = acomodoDe(s), sz = L.splits[ref.node]
    if (!sz) return s
    const r = { ...s, design: dragDivider(d, `${ref.node}:${ref.i ?? 0}`, sz, ref.part === 'division' ? delta : -delta) }
    return acomodoDe(r).faltas.length > L.faltas.length ? s : r
  }
  const k: CampoK | undefined = ({ repisa: 'altura_repisa', cajon: 'alto_cajon', lateral: 'ancho', techo: 'alto_total', cubierta: 'alto_total' } as Partial<Record<Parte, CampoK>>)[ref.part]
  const cs = k && piezaDe(s, ref, holgCajon)?.campos, c = cs && (cs.find((x) => x.k === k) ?? (ref.part === 'cubierta' ? camposMueble(s).find((x) => x.k === k) : undefined))
  if (!c || typeof c.valor !== 'number') return s
  const v = Math.max(c.min, Math.min(c.max, Math.round((c.valor + delta) / 10) * 10))
  const r = cambiaCampo(s, c, v, holgCajon)
  return r.ok ? r.base : s
}
