// Tomar algo del mueble y soltarlo en otro lado: un cajón o todos, las puertas, una repisa, un tubo, lo que lleva un espacio, una columna o un
// nivel, una pieza suelta. Puro: cada lugar trae el mueble como quedaría, ya probado con `acomodoDe`; lo que no cabe no se ofrece y dice por
// qué. Las medidas van en mm y en las coordenadas del acomodo (con patas).
import { accDe, type AccItem } from './accesorios'
import { acomodoDe, altosDe, type BaseState } from './bases'
import { accsDe, accsTodos, ALTO_TUBO, cajaAcc, conFrentes, conLoDe, enFrente, frentesDe, pideAcc, alturasRepisa, alturasTubo, ESPACIO_MIN, findNode, gruesoRepisa, internos, leaf, parentOf, puertasDe, seEnciman, split, tubosDe, type Acc, type Box, type BoxRef, type Design, type DesignLayout, type DNode, type Leaf, type Region, type Split } from './design'
import { alDia, deCajones, type Holgura } from './designEdit'

/** Qué se toma. `pieza`: un cajón, una repisa, un tubo o una pieza suelta (de una puerta, todas las de su espacio; con `sola`, nada más esa hoja); `cajones`: el grupo completo; `espacio`: todo lo que lleva; `parte`: la columna o el nivel con su medida; `cuerpo`: otra caja del mueble. */
export type Toma = { t: 'pieza'; ref: BoxRef; sola?: true } | { t: 'cajones' | 'espacio' | 'parte'; id: string; cuerpo?: string } | { t: 'cuerpo'; id: string }
  /** Algo que todavía no está en el mueble: los `lugar` del catálogo ('pared_v', 'cajon'…) o el id de un accesorio. */
  | { t: 'nuevo'; que: string; cuerpo?: undefined; id?: undefined }
export type Zona = { x: number; y: number; w: number; h: number }
export type Caja3D = Zona & { z: number; d: number }
export type LugarMover = {
  id: string; /** Corto, para enseñarlo mientras se arrastra. */ label: string
  /** Donde quedaría: lo que se ilumina. */ caja: Caja3D
  /** Dónde hay que tener el dedo para que sea este (ver `lugarEn`). */ zonas: Zona[]
  /** Va atrás de unas puertas. */ adentro?: true
  /** De qué altura a qué altura puede ir ahí (repisas: su cara de abajo): con `punto.y` en `mueve` queda fija a esa altura. */ rango?: [number, number]
  /** Para qué lado corre su `rango`. Sin esto, 'y'. */ eje?: 'x'
  base: BaseState; avisos: string[]; /** Lo mismo que se tomó, ya en su lugar. */ sel: Toma
}
export type NoCabe = { id: string; label: string; zonas: Zona[]; adentro?: true; razon: string }
export type Movido = { base: BaseState; ok: boolean; avisos: string[]; sel: Toma }
/** Para repisas y tubos cuenta `y` (su altura); en lo suelto, la esquina de abajo a la izquierda. Se cierra a 1 cm. */
export type Punto = { x?: number; y?: number; z?: number }

// ── El mueble como árboles: el de la caja y el de cada cuerpo ───────────────────────────────────────────────────────
type Raiz = { cuerpo?: string; root: DNode }
type Bosque = Raiz[]
type Hoja = { cuerpo?: string; n: Leaf; r: Region; adentro: boolean }
const cuantos = (n: Leaf) => Math.max(1, Math.round(n.n)), r1 = (x: number) => Math.round(x * 10) / 10, cm = (mm: number) => `${Math.round(mm) / 10} cm`
const lista = (l: (number | null)[] | undefined, k: number) => Array.from({ length: k }, (_, i) => l?.[i] ?? null)
const vacio = (n: DNode): boolean => n.kind === 'leaf' && n.fill === 'abierto' && !n.dentro && !n.acc?.length
/** El espacio con esos accesorios en lugar de los suyos. */
const conAcc = ({ acc: _a, ...n }: Leaf, acc: Acc[]): Leaf => ({ ...n, ...(acc.length && { acc }) })
/** Los accesorios, contados desde otro piso: el que tiene su altura fija no se mueve. */
const subeAcc = (l: Acc[], dy: number): Acc[] => l.map((a) => (a.y != null && !enFrente(a) ? { ...a, y: Math.max(0, r1(a.y + dy)) } : a))
const cambia = (n: DNode, id: string, fn: (x: DNode) => DNode): DNode => (n.id === id ? fn(n) : n.kind === 'split' ? { ...n, parts: n.parts.map((p) => cambia(p, id, fn)) } : n.dentro ? { ...n, dentro: cambia(n.dentro, id, fn) } : n)
const en = (b: Bosque, cuerpo: string | undefined, id: string, fn: (x: DNode) => DNode): Bosque => b.map((r) => (r.cuerpo === cuerpo ? { ...r, root: cambia(r.root, id, fn) } : r))
const raiz = (b: Bosque, cuerpo?: string): DNode | undefined => b.find((r) => r.cuerpo === cuerpo)?.root
const nodo = (b: Bosque, cuerpo: string | undefined, id: string): DNode | undefined => { const r = raiz(b, cuerpo); return r && findNode(r, id) }
const padre = (b: Bosque, cuerpo: string | undefined, id: string): Split | undefined => { const r = raiz(b, cuerpo); return r && parentOf(r, id) }
const con = <T extends { pos?: (number | null)[]; altos?: (number | null)[] }>({ pos: _p, altos: _a, ...x }: T, l: { pos?: (number | null)[]; altos?: (number | null)[] }) => ({ ...x, ...(l.pos?.some((v) => v != null) && { pos: l.pos }), ...(l.altos?.some((v) => v != null) && { altos: l.altos }) }) as T
/** Lo mismo, para ir a la vista: el frente de sus cajones ya no va metido. */
const externos = (n: DNode): DNode => { if (n.kind === 'split') return { ...n, parts: n.parts.map(externos) }; const { interno: _i, ...x } = n; return x }
const segun = (n: DNode, adentro: boolean) => (adentro ? internos(n) : externos(n))
const conPuertas = (n: DNode): boolean => (n.kind === 'split' ? n.parts.some(conPuertas) : puertasDe(n) > 0)
const idsDe = (n: DNode): string[] => [n.id, ...(n.kind === 'split' ? n.parts.flatMap(idsDe) : [...(n.acc ?? []).map((a) => a.id), ...(n.dentro ? idsDe(n.dentro) : [])])]
/** Con otros ids: para entrar a un árbol donde ya hay uno igual. */
const renombra = (n: DNode, m = new Map(idsDe(n).map((id) => [id, leaf().id]))): DNode => {
  const id = m.get(n.id)!
  return n.kind === 'split' ? { ...n, id, parts: n.parts.map((p) => renombra(p, m)), ...(n.hecho && { hecho: { ...n.hecho, id: m.get(n.hecho.id) ?? n.hecho.id } }) } : { ...n, id, ...(n.acc && { acc: n.acc.map((a) => ({ ...a, id: m.get(a.id)! })) }), ...(n.dentro && { dentro: renombra(n.dentro, m) }) }
}
/** Todo listo para mover: sin lo que un diseño viejo guardaba y no se armaba, y con un espacio vacío atrás de las puertas que no llevan nada. */
const prepara = (n: DNode, v2: boolean, tapado = false, ids = new Set(idsDe(n))): DNode => {
  if (n.kind === 'split') return { ...n, parts: n.parts.map((p) => prepara(p, v2, tapado, ids)) }
  if (tapado && ((n.fill === 'cajones' && !n.interno) || puertasDe(n))) return { ...leaf(), id: n.id }
  // Un diseño viejo no hacía caso de lo nuevo (vidrio, corredizas, tubos a su altura): que no aparezca al moverle algo.
  const viejo = ({ vidrio: _v, corrediza: _c, abatible: _a, pos, ...y }: Leaf): Leaf => ({ ...y, ...(puertasDe(n) || tubosDe(n) ? { n: 0 } : pos && { pos }) }), x = v2 ? n : viejo(n)
  if (!puertasDe(x)) return x
  if (x.dentro) return { ...x, dentro: prepara(x.dentro, v2, true, ids) }
  // El que antes estaba aquí pudo irse a otro lado con su id: dos iguales harían que un cambio cayera en los dos.
  let id = `${x.id}~`
  while (ids.has(id)) id += '~'
  return { ...x, dentro: { ...leaf(), id } }
}
const pule = (n: DNode): DNode => { if (n.kind === 'split') return { ...n, parts: n.parts.map(pule) }; const { dentro, ...x } = n; return dentro && !vacio(dentro) ? { ...x, dentro: pule(dentro) } : x }
const bosque = (d: Design): Bosque => [...(d.sinCaja ? [] : [{ root: prepara(d.root, d.v === 2) }]), ...(d.cuerpos ?? []).map((c) => ({ cuerpo: c.id, root: prepara(c.design.root, true) }))]
/** El mueble con esos árboles. Lo que no se tocó queda como estaba. */
function arma(s: BaseState, b: Bosque): BaseState {
  const d = alDia(s), antes = bosque(d), de = (cuerpo?: string) => { const x = raiz(b, cuerpo); return x && JSON.stringify(x) !== JSON.stringify(raiz(antes, cuerpo)) ? pule(x) : undefined }, r = de()
  return { ...s, design: { ...d, v: 2, root: r ?? (d.v === 2 || d.sinCaja ? d.root : pule(antes[0].root)), ...(d.cuerpos && { cuerpos: d.cuerpos.map((c) => { const x = de(c.id); return x ? { ...c, design: { ...c.design, root: x } } : c }) }) } }
}
const hojas = (b: Bosque, L: DesignLayout): Hoja[] => {
  const dentro = new Set(L.adentro.map((r) => `${r.cuerpo} ${r.id}`)), rs = new Map([...L.regions, ...L.adentro].map((r) => [`${r.cuerpo} ${r.id}`, r])), out: Hoja[] = []
  const ve = (n: DNode, cuerpo?: string, tapa?: Region) => {
    if (n.kind === 'split') { n.parts.forEach((p) => ve(p, cuerpo, tapa)); return }
    const k = `${cuerpo} ${n.id}`, r = rs.get(k) ?? (tapa && { ...tapa, id: n.id, fill: n.fill, n: n.n })
    if (r) out.push({ cuerpo, n, r, adentro: dentro.has(k) || !!tapa })
    if (n.dentro && r) ve(n.dentro, cuerpo, r)
  }
  b.forEach((x) => ve(x.root, x.cuerpo))
  return out
}
const junta = (zs: Zona[]): Zona => { const x = Math.min(...zs.map((z) => z.x)), y = Math.min(...zs.map((z) => z.y)); return { x, y, w: Math.max(...zs.map((z) => z.x + z.w)) - x, h: Math.max(...zs.map((z) => z.y + z.h)) - y } }
/** Lo que ocupa un espacio o un grupo. */
/** La zona sin ese pedazo: lo que queda a los lados, abajo y arriba. */
const recorta = (z: Zona, h: Zona): Zona[] => {
  const x0 = Math.max(z.x, h.x), x1 = Math.min(z.x + z.w, h.x + h.w), y0 = Math.max(z.y, h.y), y1 = Math.min(z.y + z.h, h.y + h.h)
  if (x1 <= x0 || y1 <= y0) return [z]
  return [{ ...z, w: x0 - z.x }, { ...z, x: x1, w: z.x + z.w - x1 }, { x: x0, y: z.y, w: x1 - x0, h: y0 - z.y }, { x: x0, y: y1, w: x1 - x0, h: z.y + z.h - y1 }].filter((q) => q.w > 1 && q.h > 1)
}
const zonaDe = (hs: Hoja[], cuerpo: string | undefined, n: DNode): Zona | undefined => { const z = hs.filter((h) => h.cuerpo === cuerpo && findNode(n, h.n.id)).map((h) => h.r); return z.length ? junta(z) : undefined }

// ── Quitar y juntar ─────────────────────────────────────────────────────────────────────────────────────────────────
/** Sube o baja lo que tiene su altura fija, para que no se mueva cuando cambia el piso de su espacio. */
const corre = (n: DNode, dy: number): DNode => (n.kind === 'leaf' && (n.pos || n.acc) ? { ...n, ...(n.pos && { pos: n.pos.map((p) => (p == null ? null : r1(p + dy))) }), ...(n.acc && { acc: subeAcc(n.acc, dy) }) } : n)
/** El grupo ya sin ese espacio, que estaba vacío: lo de junto crece. */
function sinParte(p: Split, i: number, sz: number[], esp: number): DNode {
  const hueco = sz[i] + esp, crece = i > 0 && (p.sizes[i - 1] == null || p.sizes[i + 1] !== null || i === p.parts.length - 1) ? i - 1 : i + 1, f = lista(p.sizes, p.parts.length)
  const parts = p.parts.map((x, k) => (k === crece && p.dir === 'row' && crece < i ? corre(x, hueco) : x)).filter((_, k) => k !== i)
  if (parts.length === 1) return parts[0]
  const sizes = f.map((x, k) => (k === crece ? (x == null || f[i] == null ? null : r1(x + hueco)) : x)).filter((_, k) => k !== i), { hecho: _h, ...r } = p
  return { ...r, parts, sizes }
}
/** Se fue lo que llevaba ese espacio: queda abierto (con sus accesorios, salvo que también se vayan: `todo`) y, si se había partido solo para eso, se vuelve a juntar como estaba. */
function vacia(b: Bosque, cuerpo: string | undefined, id: string, L: DesignLayout, esp: number, todo = false): Bosque {
  const p = padre(b, cuerpo, id), v = en(b, cuerpo, id, (x) => (todo || x.kind !== 'leaf' ? { ...leaf(), id } : conLoDe(x, { ...leaf(), id }))), sz = p && L.splits[p.id]
  if (p?.hecho?.id !== id || !sz || !vacio(nodo(v, cuerpo, id)!)) return v
  const i = p.parts.findIndex((x) => x.id === id), otras = p.parts.filter((_, k) => k !== i)
  if (p.hecho.tablas) {
    if (!otras.every((x) => vacio(x) || (x.kind === 'leaf' && x.fill === 'repisas' && !x.vidrio))) return v
    // Sus tablas vuelven a ser repisas, a la altura donde están; si quedaron parejas, se reparten solas.
    const pos: number[] = [], acc: Acc[] = []
    let y = 0
    for (let k = p.parts.length - 1; k >= 0; k--) { const x = p.parts[k] as Leaf; if (k !== i) acc.push(...subeAcc(x.acc ?? [], y)); if (k !== i && x.fill === 'repisas') pos.push(...alturasRepisa(x, sz[k], esp).map((q) => r1(y + q))); y += sz[k]; if (k) { pos.push(r1(y)); y += esp } }
    const nueva: Leaf = conAcc({ ...leaf('repisas', pos.length), id: otras[0].id }, acc), parejas = alturasRepisa(nueva, y, esp).every((q, k) => Math.abs(q - pos[k]) < 1)
    return en(b, cuerpo, p.id, () => (parejas ? nueva : { ...nueva, pos }))
  }
  const [a, c] = otras
  if (otras.length === 2 && a.kind === 'leaf' && c.kind === 'leaf' && a.fill === 'repisas' && c.fill === 'repisas' && !a.vidrio === !c.vidrio) {
    const dy = sz[1] + sz[2] + 2 * esp
    return en(b, cuerpo, p.id, () => con({ ...conAcc(a, [...(c.acc ?? []), ...subeAcc(a.acc ?? [], dy)]), n: cuantos(a) + cuantos(c) }, { pos: [...lista(c.pos, cuantos(c)), ...lista(a.pos, cuantos(a)).map((x) => (x == null ? null : r1(x + dy)))] }))
  }
  return en(b, cuerpo, p.id, () => sinParte(p, i, sz, esp))
}
/** El espacio de un grupo de cajones que se partió al soltarlos crece o se encoge con ellos. */
const estiraHecho = (b: Bosque, cuerpo: string | undefined, id: string, dif: number): Bosque | undefined => {
  const p = padre(b, cuerpo, id), i = p?.parts.findIndex((x) => x.id === id) ?? -1, s = p?.sizes[i]
  if (p?.hecho?.id !== id || p.hecho.tablas || s == null) return undefined
  const sizes = p.sizes.map((x, k) => (k === i ? r1(s + dif) : x))
  if (!sizes.includes(null)) sizes[i ? i - 1 : i + 1] = null
  return en(b, cuerpo, p.id, () => ({ ...p, sizes }))
}

// ── Calcular los lugares ────────────────────────────────────────────────────────────────────────────────────────────
type Queda = { b: Bosque; sel: Toma; avisos?: string[] } | { s: BaseState; sel: Toma; avisos?: string[]; /** Por qué no cabe, con nombres. */ porque?: () => string } | { no: string }
type Cand = { id: string; label: string; zonas: Zona[]; adentro?: boolean; rango?: [number, number]; eje?: 'x'; /** Se ofrece aunque se vea igual. */ siempre?: true; /** Se prueban en orden: el primero que cabe. */ intentos: ((p?: Punto) => Queda)[] }
type Cuenta = { lugares: LugarMover[]; no: NoCabe[]; cands: Cand[]; razon?: string; prueba: (c: Cand, p?: Punto) => { q: LugarMover } | { razon: string } }
const NOMBRE_NO = 'Esa pieza va fija en el mueble: tócala para cambiar sus medidas.'
const IGUAL = 'Queda igual que como está.'
/** Un cajón de más de 40 cm casi nunca se quiere: no se ofrece, salvo que ya fuera así de alto. */
const muyAlto = (h: number, antes: number) => h > Math.max(400, 1.5 * antes)
const pieza = (cuerpo: string | undefined, node: string, part: BoxRef['part'], i = 0): Toma => ({ t: 'pieza', ref: { node, part, i, ...(cuerpo && { cuerpo }) } })
const conCuerpo = (cuerpo?: string) => (cuerpo ? { cuerpo } : {})
const suya = (b: Pick<Box, 'ref'>, t: Toma): boolean => (t.t === 'cuerpo' ? b.ref?.cuerpo === t.id : t.t === 'pieza' ? b.ref?.part === t.ref.part && b.ref.node === t.ref.node && b.ref.cuerpo === t.ref.cuerpo && (t.ref.part === 'libre' || t.ref.part === 'accesorio' || (t.ref.part === 'puerta' && !t.sola) || (b.ref.i ?? 0) === (t.ref.i ?? 0)) : t.t === 'cajones' && b.ref?.part === 'cajon' && b.ref.node === t.id && b.ref.cuerpo === t.cuerpo)
/** Los grupos que se partieron solo para unos cajones: sus tablas van y vienen con ellos. */
const hechos = (n: DNode): string[] => (n.kind === 'split' ? [...(n.hecho && !n.hecho.tablas ? [n.id] : []), ...n.parts.flatMap(hechos)] : n.dentro ? hechos(n.dentro) : [])
/** Cuántos cajones, puertas, tubos y repisas (también las fijas) lleva: al mover no se pierde nada. */
export function cuantasPiezas(s: BaseState, L: DesignLayout = acomodoDe(s)): { cajones: number; puertas: number; tubos: number; repisas: number } {
  const suyos = new Set(bosque(alDia(s)).flatMap((r) => hechos(r.root))), n = (...p: BoxRef['part'][]) => L.boxes.filter((b) => p.includes(b.ref!.part) && !(b.ref!.part === 'repisa_fija' && suyos.has(b.ref!.node!))).length
  return { cajones: n('cajon'), puertas: n('puerta'), tubos: n('tubo'), repisas: n('repisa', 'repisa_fija') }
}
/** Lo que debe haber de más. Todo en cero al mover. */
const masDe = (que?: string): ReturnType<typeof cuantasPiezas> => ({ cajones: que === 'cajon' ? 1 : que === 'cajones' ? 3 : 0, puertas: que === 'puertas' || que === 'corredizas' ? 2 : que === 'puerta' || que === 'abatible' || que === 'puerta_vidrio' ? 1 : 0, tubos: que === 'tubo' ? 1 : que === 'tubo2' ? 2 : 0, repisas: que === 'repisa' || que === 'repisa_vidrio' || que === 'pared_h' ? 1 : 0 })
/** De qué alto empieza el frente de un cajón nuevo (mm). */
const ALTO_NUEVO = 180
const cerca = (v: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(v / 10) * 10))
/** De un lado al otro, de 5 en 5 cm, con la orilla. */
const pasos = (de: number, a: number, cada = 50): number[] => [...new Set([...Array.from({ length: Math.max(0, Math.floor((a - de) / cada)) + 1 }, (_, i) => Math.round(de + i * cada)), Math.floor(a)])]
/** El espacio que lleva ese accesorio. */
const duenoDe = (b: Bosque, cuerpo: string | undefined, id: string): { n: Leaf; acc: Acc } | undefined => {
  const baja = (n: DNode): { n: Leaf; acc: Acc } | undefined => { if (n.kind === 'split') { for (const p of n.parts) { const r = baja(p); if (r) return r } return undefined } const acc = n.acc?.find((a) => a.id === id); return acc ? { n, acc } : n.dentro && baja(n.dentro) }, r = raiz(b, cuerpo)
  return r && baja(r)
}
const huella = (L: DesignLayout) => JSON.stringify([...L.boxes, ...(L.enCajon ?? [])].map((b) => [b.name, b.hinge ?? '', b.jala ? JSON.stringify(b.jala) : '', ...[b.x, b.y, b.z, b.w, b.h, b.d].map((v) => Math.round(v))].join(' ')).sort())

function calcula(s: BaseState, t: Toma, holg?: Holgura): Cuenta {
  const cfg = typeof holg === 'number' ? { holgCajon: holg } : holg, e = s.opts.esp || 15, L0 = acomodoDe(s, cfg), d = alDia(s), b0 = bosque(d), D = s.values.fondo || 500
  const cuenta0 = cuantasPiezas(s, L0), huella0 = huella(L0), cands: Cand[] = [], nuevo = t.t === 'nuevo' ? t.que : undefined, mas = masDe(nuevo), accs0 = [...accsTodos(d).map((a) => a.k), ...(nuevo && accDe(nuevo) ? [nuevo] : [])].sort()
  const cuerpo = t.t === 'pieza' ? t.ref.cuerpo : t.t === 'cuerpo' ? t.id : t.cuerpo, varios = !d.sinCaja && !!d.cuerpos?.length || (d.cuerpos?.length ?? 0) > 1
  const cajaDe = (L: DesignLayout, b: Bosque | undefined, sel: Toma): Caja3D | undefined => {
    const bs = [...L.boxes, ...(L.enCajon ?? [])].filter((x) => suya(x, sel))
    if (bs.length) { const z = Math.min(...bs.map((x) => x.z)); return { ...junta(bs), z, d: Math.max(...bs.map((x) => x.z + x.d)) - z } }
    const n = b && (sel.t === 'espacio' || sel.t === 'parte') ? nodo(b, sel.cuerpo, sel.id) : undefined, z = n && zonaDe(hojas(b!, L), (sel as { cuerpo?: string }).cuerpo, n), c = d.cuerpos?.find((x) => x.id === (sel as { cuerpo?: string }).cuerpo)
    return z && { ...z, z: c?.z ?? 0, d: c?.d ?? D }
  }
  const tablas = (L: DesignLayout) => L.boxes.filter((b) => b.ref?.part === 'repisa' || b.ref?.part === 'repisa_fija').length, tablas0 = tablas(L0), esRepisa = (t.t === 'pieza' && /^repisa/.test(t.ref.part)) || mas.repisas > 0
  const altosEn = (L: DesignLayout, deja: (b: Box) => boolean) => { const m = new Map<string, number[]>(); for (const b of L.boxes) if (b.ref?.part === 'cajon' && deja(b)) m.set(b.ref.node!, [...(m.get(b.ref.node!) ?? []), b.h]); return m }
  const quedan0 = altosEn(L0, (b) => !suya(b, t)), mios0 = (() => { const n = 'id' in t ? t.id == null ? undefined : nodo(b0, cuerpo, t.id) : undefined; return L0.boxes.filter((b) => b.ref?.part === 'cajon' && (suya(b, t) || (n && t.t === 'espacio' && b.ref.node === n.id && b.ref.cuerpo === cuerpo))).map((b) => b.h) })()
  /** Los cajones que tuvieron que crecer para llenar su espacio: se dice, porque cambia el precio. */
  const crecen = (L: DesignLayout, sel: Toma): string[] => {
    const es = (b: Box) => suya(b, sel) || (sel.t === 'espacio' && b.ref?.node === sel.id && b.ref.cuerpo === sel.cuerpo), pares = [...altosEn(L, (b) => !es(b))].map(([id, l]) => ({ l, l0: quedan0.get(id), fijos: findNode(raiz(b0, cuerpo) ?? leaf(), id) as Leaf | undefined }))
    pares.push({ l: L.boxes.filter((b) => b.ref?.part === 'cajon' && es(b)).map((b) => b.h), l0: mios0, fijos: undefined })
    const mas = pares.flatMap(({ l, l0, fijos }) => (l0?.length === l.length ? l.map((h, i) => ({ h, de: l0[i], fijo: !!fijos?.altos })).filter((x) => x.h - x.de >= (x.fijo ? 20 : 50) && (x.fijo || x.h >= 300 || x.h >= 1.5 * x.de)) : [])).sort((p, q) => q.h - q.de - p.h + p.de)
    return mas.length ? [`${mas.length > 1 ? 'Hay cajones que crecen' : 'Un cajón crece'} de ${Math.round(mas[0].de) / 10} a ${cm(mas[0].h)} de alto para llenar su espacio.`] : []
  }
  const prueba: Cuenta['prueba'] = (c, p) => {
    let razon = ''
    for (const f of c.intentos) {
      const q = f(p)
      if ('no' in q) { razon ||= q.no; continue }
      const base = 'b' in q ? arma(s, q.b) : q.s, L = acomodoDe(base, cfg)
      if (L.faltas.length ? !(L0.faltas.length >= L.faltas.length) : !L.ok && L0.ok) { razon ||= ('porque' in q && q.porque?.()) || L.faltas[0]?.texto || 'Así no se puede armar.'; continue }
      const n = cuantasPiezas(base, L), caja = cajaDe(L, 'b' in q ? q.b : undefined, q.sel)
      const accs = accsTodos(base.design!).map((a) => a.k).sort(), falta = accs.join() === accs0.join() ? undefined : accs0.find((k, i) => accs[i] !== k)
      if (falta) { razon ||= falta === 'cerradura' ? 'Atrás de una puerta no se alcanza la cerradura: quítala primero.' : `Ahí no cabe con ${(accDe(falta)?.nombre ?? 'un accesorio').toLowerCase()}: quítalo o muévelo primero.`; continue }
      if (n.cajones !== cuenta0.cajones + mas.cajones || n.puertas !== cuenta0.puertas + mas.puertas || n.tubos !== cuenta0.tubos + mas.tubos || n.repisas < cuenta0.repisas + mas.repisas || (esRepisa && tablas(L) !== tablas0 + mas.repisas) || !caja) { razon ||= 'Ahí se perdería una pieza.'; continue }
      if ((!c.rango || (t.t === 'pieza' && t.ref.part === 'accesorio' && !p && c.rango[1] - c.rango[0] < 10)) && !c.siempre && huella(L) === huella0) return { razon: IGUAL }
      // Uno nuevo de más de un metro se pandea y pesa: se dice al ponerlo.
      const ancho = mas.cajones ? Math.max(...L.boxes.filter((x) => suya(x, q.sel)).map((x) => x.w), 0) : 0
      return { q: { id: c.id, label: c.label, caja, zonas: c.zonas, ...(c.adentro && { adentro: true as const }), ...(c.rango && { rango: c.rango }), ...(c.eje && { eje: c.eje }), base, avisos: [...(('avisos' in q && q.avisos) || []), ...crecen(L, q.sel), ...(ancho > 1000 ? [`Queda un cajón de ${cm(ancho)} de ancho: es muy ancho. Mejor pon una pared en medio.`] : [])], sel: q.sel } }
    }
    return { razon }
  }
  const fin = (razon?: string): Cuenta => {
    const lugares: LugarMover[] = [], no: NoCabe[] = []
    for (const c of cands) { const r = prueba(c); if ('q' in r) lugares.push(r.q); else no.push({ id: c.id, label: c.label, zonas: c.zonas, ...(c.adentro && { adentro: true as const }), razon: r.razon }) }
    return { lugares, no, cands, prueba, ...(razon && { razon }) }
  }
  /** Dónde es, en palabras: «columna 2 · atrás de la puerta». */
  const donde = (que: string, h: { cuerpo?: string; id: string; adentro?: boolean }) => {
    // La columna es la del primer grupo de columnas donde está, aunque arriba lleve maletero.
    let r = raiz(b0, h.cuerpo)
    while (r && r.id !== h.id && (r.kind === 'leaf' ? r.dentro : r.dir === 'row')) r = r.kind === 'leaf' ? r.dentro : r.parts.find((p) => findNode(p, h.id))
    const k = r?.kind === 'split' && r.dir === 'col' ? r.parts.findIndex((p) => findNode(p, h.id)) : -1
    return [que, k >= 0 && `columna ${k + 1}`, varios && (h.cuerpo ? d.cuerpos!.find((c) => c.id === h.cuerpo)?.n ?? 'otra caja' : 'la principal'), h.adentro && 'atrás de la puerta'].filter(Boolean).join(' · ')
  }
  const clave = (h: Hoja, x: string | number) => `${h.cuerpo ?? ''}|${h.n.id}|${x}`
  const pon = (h: Hoja, x: string | number, que: string, zonas: Zona[], intentos: Cand['intentos'], rango?: [number, number], eje?: 'x') => { cands.push({ id: clave(h, x), label: donde(que, { cuerpo: h.cuerpo, id: h.n.id, adentro: h.adentro }), zonas, intentos, ...(h.adentro && { adentro: true }), ...(rango && rango[1] >= rango[0] && { rango, ...(eje && { eje }) }) }) }
  const noVa = (h: Hoja, razon: string) => pon(h, 'no', 'Aquí no', [h.r], [() => ({ no: razon })])
  const pisos = (r: Zona, de: number, a: number): Zona => ({ x: r.x, w: r.w, y: r.y + de, h: a - de })

  /** Sin punto, y solo si algo estorba donde iría: las alturas que quedan, para dar con una libre. */
  const busca = (n: Leaf, mete: (p?: Punto) => Queda, de: number, a: number) => (n.acc?.length ? pasos(0, a - de).map((v) => (p?: Punto): Queda => (p ? { no: '' } : mete({ y: de + v }))) : [])
  /** Los accesorios de un espacio según de qué lado de esos cortes está cada uno (mm desde su esquina). */
  const repartidos = (h: Hoja, cortes: number[], L: DesignLayout, eje: 'x' | 'y' = 'y'): Acc[][] => {
    const out: Acc[][] = Array.from({ length: cortes.length + 1 }, () => [])
    for (const a of h.n.acc ?? []) { const b = L.boxes.find((x) => x.ref?.part === 'accesorio' && x.ref.node === a.id && x.ref.cuerpo === h.cuerpo), v = b ? (eje === 'x' ? b.x + b.w / 2 - h.r.x : b.y + b.h / 2 - h.r.y) : 0; if (!enFrente(a)) out[cortes.filter((c) => v > c).length].push(a) }
    return out
  }
  /** Los de los frentes van con sus cajones. */
  const frentesAcc = (n: Leaf, x: Leaf) => (x.fill === 'cajones' ? (n.acc ?? []).filter(enFrente) : [])
  const tubos = (n: number, id: string, pos: (number | null)[]): Leaf => con({ ...leaf(n < 2 ? 'tubo' : 'tubo2', n > 2 ? n : 0), id }, { pos })
  /** Con todos los altos fijos y lugar de sobra, el de arriba lo llena: que se guarde así y no con un alto que ya no es. */
  const afloja = (l: (number | null)[], hueco: number) => (l.length && !l.includes(null) && hueco - l.reduce<number>((a, x) => a + x! + 3, 0) > 40 ? [...l.slice(0, -1), null] : l)

  // ── Lo suelto: se corre hasta topar con lo que tiene junto, de un lado a otro y de abajo hacia arriba.
  if (t.t === 'cuerpo' || (t.t === 'pieza' && t.ref.part === 'libre')) {
    const id = t.t === 'cuerpo' ? t.id : t.ref.node!, mias = L0.boxes.filter((x) => suya(x, t)), otras = L0.boxes.filter((x) => !suya(x, t) && x.role !== 'fondo')
    if (!mias.length) return fin('Esa pieza ya no está en el mueble.')
    const yo = cajaDe(L0, undefined, t)!, patas = Math.round(L0.boxes.find((x) => x.ref?.part === 'pata')?.h ?? 0), piso = { x: 0, y: patas, z: 0 }, tope = { x: s.values.ancho, y: patas + s.values.alto, z: D }, largo = { x: 'w', y: 'h', z: 'd' } as const
    const nom = (c?: { n?: string }) => (c?.n ?? 'otra caja').replace(/^El /, 'el ').replace(/^La /, 'la '), quien = (o: Box) => (o.ref?.cuerpo ? nom(d.cuerpos?.find((c) => c.id === o.ref!.cuerpo)) : o.ref?.part === 'libre' ? nom({ n: o.name }) : d.sinCaja ? nom({ n: o.name }) : 'el mueble')
    // Entre los cajones no se deja una pieza que él agregó: se escondería y les estorbaría. La que ya estaba ahí sí se acomoda.
    const corren = t.t === 'pieza' && d.libres?.find((p) => p.id === id)?.nueva ? deCajones(L0, D) : [], enCajones = (dx: number, dy: number, dz: number) => mias.some((b) => corren.some((o) => seEnciman({ ...b, x: b.x + dx, y: b.y + dy, z: b.z + dz }, o))), yaEstaba = enCajones(0, 0, 0)
    const a = (dx: number, dy: number, dz = 0): Queda => {
      if (!yaEstaba && enCajones(dx, dy, dz)) return { no: 'Ahí corren los cajones: déjala en otro lado.' }
      const m = <T extends { x: number; y: number; z: number; ancla?: Partial<Record<'x' | 'y' | 'z', string>> }>(o: T): T => {
        const r = { ...o, x: r1(o.x + dx), y: r1(o.y + dy), z: r1(o.z + dz) }, dif = { x: dx, y: dy, z: dz }
        // Ya no va pegada donde iba; si se estira o va en proporción, eso sigue.
        if (o.ancla) { const n = Object.fromEntries(Object.entries(o.ancla).filter(([k, v]) => !dif[k as 'x'] || v === 'e' || v === 'p')); delete r.ancla; if (Object.keys(n).length) r.ancla = n }
        return r
      }
      return { s: { ...s, design: { ...d, v: 2, ...(t.t === 'cuerpo' ? { cuerpos: d.cuerpos!.map((c) => (c.id === id ? m(c) : c)) } : { libres: d.libres!.map((p) => (p.id === id ? m(p) : p)) }) } }, sel: t, porque: () => {
        const con = [...new Set(otras.filter((o) => mias.some((b) => seEnciman({ ...b, x: b.x + dx, y: b.y + dy, z: b.z + dz }, o))).map(quien))]
        return con.length ? `Ahí se encima con ${con.slice(0, 2).join(' y ')}.` : ''
      } }
    }
    const choca = (dx: number, dy: number) => mias.some((m) => otras.some((o) => seEnciman({ ...m, x: m.x + dx, y: m.y + dy }, o)))
    // Otra caja: se cambia de lugar con ella y lo que hay en medio se recorre, para que no queden huecos.
    if (t.t === 'cuerpo') for (const o of d.cuerpos!) {
      const m = d.cuerpos!.find((c) => c.id === id)!, k = (['x', 'y'] as const).find((q) => m[q] + m[largo[q]] <= o[q] + 0.5 || o[q] + o[largo[q]] <= m[q] + 0.5)
      if (o.id === id || !k) continue
      const l = largo[k], [i, f] = m[k] < o[k] ? [m, o] : [o, m], corre2 = f[l] - i[l], medio = <T extends { x: number; y: number; w: number; h: number }>(q: T): T => (corre2 && q[k] >= i[k] + i[l] - 0.5 && q[k] + q[l] <= f[k] + 0.5 ? { ...q, [k]: r1(q[k] + corre2) } : q)
      // Cómo se acomodan al cambiar de medida también se cambia: el de la izquierda sigue pegado a la izquierda.
      const pon2 = (c: typeof m, v: number, ot: typeof m) => ({ ...c, [k]: r1(v), ...(c.ancla?.[k] && ot.ancla?.[k] && c.ancla[k] !== 'e' && ot.ancla[k] !== 'e' && { ancla: { ...c.ancla, [k]: ot.ancla[k] } }) })
      const base: BaseState = { ...s, design: { ...d, v: 2, cuerpos: d.cuerpos!.map((c) => (c.id === i.id ? pon2(i, f[k] + f[l] - i[l], f) : c.id === f.id ? pon2(f, i[k], i) : medio(c))), ...(d.libres && { libres: d.libres.map(medio) }) } }
      const suyas = L0.boxes.filter((b) => b.ref?.cuerpo === o.id)
      if (suyas.length) cands.push({ id: `cambia|${o.id}`, label: `Cambiar por ${nom(o)}`, zonas: [junta(suyas)], siempre: true, intentos: [() => ({ s: base, sel: t, porque: () => `No caben al revés: ${nom(m)} y ${nom(o)} no miden lo mismo.`, avisos: huella(acomodoDe(base, cfg)) === huella0 ? ['Se cambiaron de lugar, pero son iguales: se ven igual.'] : [] })] })
    }
    const imanes: Record<'x' | 'y' | 'z', number[]> = { x: [], y: [], z: [] }
    for (const k of ['x', 'y'] as const) {
      const l = largo[k], fin1 = tope[k] - yo[l], pega = otras.filter((o) => o.z < yo.z + yo.d && o.z + o.d > yo.z).flatMap((o) => mias.flatMap((m) => [o[k] + o[l], o[k] - m[l]].map((v) => v - m[k] + yo[k])))
      imanes[k] = [piso[k], fin1, ...pega]
      const van = [...new Set([piso[k], (piso[k] + fin1) / 2, fin1, ...pega].map(r1))].filter((v) => v >= piso[k] - 0.4 && v <= fin1 + 0.4 && Math.abs(v - yo[k]) >= 5 && !choca(k === 'x' ? v - yo.x : 0, k === 'y' ? v - yo.y : 0)).sort((p, q) => Math.abs(p - yo[k]) - Math.abs(q - yo[k])).slice(0, 12)
      for (const v of van) cands.push({ id: `${k}|${v}`, label: k === 'x' ? `A ${cm(v)} de la izquierda` : `A ${cm(v)} del piso`, zonas: [{ ...yo, [k]: v }], intentos: [() => (k === 'x' ? a(v - yo.x, 0) : a(0, v - yo.y))] })
    }
    // Si de lado o para arriba no hay a dónde, se busca en los dos sentidos a la vez.
    if (!cands.length) for (const x of new Set(imanes.x.map(r1))) for (const y of new Set(imanes.y.map(r1))) if (cands.length < 8 && x >= piso.x - 0.4 && y >= piso.y - 0.4 && x <= tope.x - yo.w + 0.4 && y <= tope.y - yo.h + 0.4 && Math.abs(x - yo.x) >= 5 && Math.abs(y - yo.y) >= 5 && !choca(x - yo.x, y - yo.y)) cands.push({ id: `xy|${x}|${y}`, label: `A ${cm(x)} de la izquierda y ${cm(y)} del piso`, zonas: [{ ...yo, x, y }], intentos: [() => a(x - yo.x, y - yo.y)] })
    const r = fin(), cierra = (v: number | undefined, k: 'x' | 'y' | 'z', justo = false) => {
      if (v == null) return 0
      // A menos de 1.2 cm de otra pieza se pega a ella.
      if (Math.abs(v - yo[k]) < 5) return 0
      const pegado = imanes[k].filter((m) => Math.abs(m - v) <= 12).sort((p, q) => Math.abs(p - v) - Math.abs(q - v))[0]
      return Math.max(piso[k], Math.min(tope[k] - yo[largo[k]], justo ? v : pegado ?? Math.round(v / 10) * 10)) - yo[k]
    }
    r.cands.push({ id: 'punto', label: 'Aquí', zonas: [], intentos: [false, true].map((j) => (p) => a(cierra(p?.x, 'x', j), cierra(p?.y, 'y', j), cierra(p?.z, 'z', j))) })
    return r
  }

  // ── Una columna o un nivel: cambia de lugar con su medida.
  if (t.t === 'parte') {
    const p = padre(b0, cuerpo, t.id), hs = hojas(b0, L0)
    if (!p) return fin('Es el único espacio: no hay con cuál cambiarlo.')
    const i = p.parts.findIndex((x) => x.id === t.id), f = lista(p.sizes, p.parts.length)
    if (p.maletero && i === 0) return fin('El maletero va hasta arriba: súbelo o bájalo desde su tabla.')
    if (!f.includes(null)) f[f.length - 1] = null
    p.parts.forEach((x, k) => {
      const z = zonaDe(hs, cuerpo, x)
      if (k === i || !z) return
      const mete = <T,>(l: T[]) => { const r = l.filter((_, q) => q !== i); r.splice(k, 0, l[i]); return r }, no = p.maletero && k === 0
      cands.push({ id: `${cuerpo ?? ''}|${p.id}|${k}`, label: donde(p.dir === 'col' ? `Lugar ${k + 1} de izquierda a derecha` : `Nivel ${k + 1} de arriba hacia abajo`, { cuerpo, id: '' }), zonas: [z], adentro: hs.some((h) => h.adentro && h.cuerpo === cuerpo && findNode(x, h.n.id)) && !hs.some((h) => !h.adentro && h.cuerpo === cuerpo && findNode(x, h.n.id)), intentos: [() => (no ? { no: 'Hasta arriba va el maletero.' } : { b: en(b0, cuerpo, p.id, () => ({ ...p, parts: mete(p.parts), sizes: mete(f) })), sel: t })] })
    })
    return fin()
  }

  const id0 = t.t === 'pieza' ? t.ref.node ?? '' : t.id ?? '', i0 = t.t === 'pieza' ? t.ref.i ?? 0 : 0, n0 = nodo(b0, cuerpo, id0)
  // ── Todo lo que lleva un espacio: se cambia por lo que lleva el otro.
  const cambiaCon = (n: Leaf, solo?: (h: Hoja) => boolean, zona = (h: Hoja): Zona => h.r) => {
    const hs = hojas(b0, L0), yo = hs.find((h) => h.cuerpo === cuerpo && h.n.id === n.id)!
    const p = padre(b0, cuerpo, n.id), hecho = p?.hecho?.id === n.id ? p : undefined
    for (const h of hs) {
      if ((h.cuerpo === cuerpo && (h.n.id === n.id || findNode(n, h.n.id) || findNode(h.n, n.id))) || (solo && !solo(h))) continue
      // Dentro de lo que se partió para él ya está su lugar: eso se acomoda moviendo la pieza.
      if (hecho && h.cuerpo === cuerpo && findNode(hecho, h.n.id) && vacio(h.n)) continue
      const hace = (suelta: boolean) => (): Queda => {
        if ((h.adentro && conPuertas(n)) || (yo.adentro && conPuertas(h.n))) return { no: 'Atrás de una puerta no caben otras puertas.' }
        const limpia = (x: Leaf) => (suelta ? con(x, {}) : x)
        if (suelta && !n.pos && !n.altos && !h.n.pos && !h.n.altos) return { no: '' }
        // En otra caja puede haber ya un espacio con ese mismo id.
        const cabeId = (x: Leaf, c?: string) => { const hay = new Set(h.cuerpo === cuerpo ? [] : idsDe(raiz(b0, c)!)); return idsDe(x).some((id) => hay.has(id)) ? (renombra(x) as Leaf) : x }
        const va = segun(cabeId(limpia(n), h.cuerpo), h.adentro), sel: Toma = { ...t, id: va.id, ...conCuerpo(h.cuerpo) } as Toma
        if (!h.cuerpo) delete (sel as { cuerpo?: string }).cuerpo
        const avisos = suelta ? ['Se soltaron sus medidas fijas para que cupiera.'] : []
        const hueco = '?'
        // El espacio que deja estrena id: el suyo se va con lo que lleva.
        if (vacio(h.n)) return { b: en(en(vacia(b0, cuerpo, n.id, L0, e, true), cuerpo, n.id, () => leaf()), h.cuerpo, h.n.id, () => va), sel, avisos }
        return { b: en(en(en(b0, cuerpo, n.id, () => ({ ...leaf(), id: hueco })), h.cuerpo, h.n.id, () => va), cuerpo, hueco, () => segun(cabeId(limpia(h.n), cuerpo), yo.adentro)), sel, avisos }
      }
      pon(h, 'todo', vacio(h.n) ? 'Todo aquí' : 'Cambiar uno por otro', [zona(h)], [hace(false), hace(true)])
    }
  }
  if (t.t === 'espacio') {
    if (n0?.kind !== 'leaf' || vacio(n0)) return fin('Ese espacio está vacío.')
    // Con cajones se va por lo de los cajones, para que en un hueco alto no salgan enormes.
    if (n0.fill !== 'cajones') { cambiaCon(n0); return fin() }
  }

  // ── Las puertas: se van a tapar otro espacio (o un grupo completo) y lo de atrás se queda en su lugar.
  if (t.t === 'pieza' && t.ref.part === 'puerta') {
    if (n0?.kind !== 'leaf' || !puertasDe(n0)) return fin('Esa puerta ya no está en el mueble.')
    const k0 = puertasDe(n0), f0 = frentesDe(n0), deja = (n: Leaf): DNode => externos({ ...(n.dentro ?? leaf()), id: n.id })
    if (t.sola && n0.corrediza && k0 < 3) return fin('Las dos hojas corredizas van juntas: con una sola no se tapa el hueco.')
    const { dentro: _d, ...hoja0 } = t.sola ? conFrentes(n0, [f0[i0] ?? f0[0]]) : n0
    return ramaPuerta(en(b0, cuerpo, id0, (x) => (t.sola && k0 > 1 ? conFrentes(x as Leaf, f0.filter((_, i) => i !== i0)) : deja(x as Leaf))), hoja0, { sola: !!t.sola })
  }
  function ramaPuerta(b1: Bosque, hoja0: Omit<Leaf, 'dentro'>, { sola }: { sola: boolean }): Cuenta {
    const una = sola || puertasDe(hoja0 as Leaf) < 2, nuevas = frentesDe(hoja0 as Leaf), L1 = acomodoDe(arma(s, b1), cfg), hs = hojas(b1, L1), quien = (c: string | undefined, id: string, i = 0): Toma => ({ ...pieza(c, id, 'puerta', i), ...(sola && { sola: true as const }) }) as Toma
    const tapa = (n: DNode, con: Omit<Leaf, 'dentro'>): Leaf => ({ ...con, id: n.id, ...(!vacio(n) && { dentro: internos({ ...n, id: leaf().id }) }) })
    const anchas = (b: Bosque): string[] => { const w = Math.max(...acomodoDe(arma(s, b), cfg).boxes.filter((x) => x.ref?.part === 'puerta' && x.corre == null && !x.sube).map((x) => x.w), 0), w0 = Math.max(...L0.boxes.filter((x) => x.ref?.part === 'puerta').map((x) => x.w)); return w > 600 && w > w0 + 50 ? [`Queda una puerta de ${cm(w)} de ancho: es muy ancha.`] : [] }, raizDe = (c?: string) => raiz(b1, c)!
    /** Una hoja más grande que el tablero (1.22 × 2.44 m) no se puede cortar. */
    const grande = (b: Bosque): string => { const x = acomodoDe(arma(s, b), cfg).boxes.find((y) => y.ref?.part === 'puerta' && y.corre == null && (Math.min(y.w, y.h) > 1220 || Math.max(y.w, y.h) > 2440)); return x ? `Quedaría una puerta de ${cm(x.w)} × ${cm(x.h)}: no sale de una hoja. ${una ? 'Pon 2 puertas, corredizas o una' : 'Pon corredizas o unas'} por espacio.` : '' }
    const ve = (n: DNode, c?: string, franjas: Zona[] = []) => {
      const z = zonaDe(hs, c, n), esPropia = (q: DNode) => c === cuerpo && q.id === id0, propia = esPropia(n)
      if (!z) return
      const libre2 = (zs: Zona[]) => { const q = franjas.reduce((a, f) => a.flatMap((y) => recorta(y, f)), zs); return q.length ? q : zs }
      const cd = (que: string, f: () => Queda, x = 'puertas', zs: Zona[] = [z]) => cands.push({ id: `${c ?? ''}|${n.id}|${x}`, label: donde(que, { cuerpo: c, id: n.id }), zonas: libre2(zs), intentos: [f] })
      if (n.kind === 'leaf' && puertasDe(n)) {
        if (propia) return
        const { dentro, ...suyas } = n, igual = !n.corrediza === !hoja0.corrediza && !n.abatible === !hoja0.abatible && !n.vidrio === !hoja0.vidrio, k = puertasDe(n), media = una && !sola && !nuevo && igual
        if (nuevo && !una) cd('Aquí no', () => ({ no: 'Ahí ya hay puertas.' }))
        else if (!sola && !nuevo) cd('Cambiar unas por otras', () => ({ b: en(en(b1, c, n.id, () => ({ ...hoja0, id: n.id, ...(dentro && { dentro }) })), cuerpo, id0, (x) => tapa(x, suyas)), sel: pieza(c, n.id, 'puerta') }), 'puertas', [media ? { ...z, w: z.w / 2 } : z])
        // Una sola hoja también cabe junto a las que ya hay.
        if (una && (igual || sola || nuevo)) cd('Una puerta más aquí', () => { if (!igual) return { no: 'Esas puertas abren de otra forma o son de otro material: no van juntas.' }; const b = en(b1, c, n.id, (x) => conFrentes(x as Leaf, [...frentesDe(x as Leaf), ...nuevas])); return { b, sel: { ...pieza(c, n.id, 'puerta', k), sola: true }, avisos: anchas(b) } }, 'una', [media ? { ...z, x: z.x + z.w / 2, w: z.w / 2 } : z])
        return
      }
      // El grupo completo se toca en una franja a la mitad (y donde estaba la puerta); cada espacio, en lo demás.
      const cabe = !propia && !conPuertas(n), fw = Math.min(300, z.w * 0.3), fh = Math.min(300, z.h * 0.3), franja: Zona | undefined = cabe && n.kind === 'split' ? (n.dir === 'col' ? { ...z, x: z.x + (z.w - fw) / 2, w: fw } : { ...z, y: z.y + (z.h - fh) / 2, h: fh }) : undefined
      const suyas2 = franja && n.kind === 'split' ? [franja, ...n.parts.filter(esPropia).flatMap((p) => recorta(zonaDe(hs, c, p) ?? franja, franja))] : [z]
      // Una puerta nueva tapa el espacio que se toca; el grupo completo se escoge aparte, por su nombre (sin zonas).
      const p = padre(b1, c, n.id), deMaletero = !!nuevo && !!p?.maletero && p.parts[0].id !== n.id, grupo = nuevo && n.id === raizDe(c).id ? 'Tapar todo el mueble' : deMaletero ? 'Tapar todo abajo del maletero' : 'Tapar todo el grupo'
      if (cabe) cd(n.kind === 'split' ? grupo : 'Tapar este espacio', () => { if (hoja0.corrediza && sola) return { no: 'Una hoja corrediza sola no tapa: van de dos en dos.' }; const b = en(b1, c, n.id, (x) => tapa(x, hoja0)), g = nuevo ? grande(b) : ''; return g ? { no: g } : { b, sel: quien(c, n.id), avisos: sola || nuevo ? anchas(b) : [] } }, 'puertas', nuevo && n.kind === 'split' ? [] : suyas2)
      if (n.kind === 'split') n.parts.forEach((p) => ve(p, c, franja && !nuevo ? [...franjas, franja] : franjas))
    }
    b1.forEach((r) => ve(r.root, r.cuerpo))
    return fin()
  }

  // ── Una repisa: a otra altura o a otro espacio. La tabla que divide un espacio vacío cuenta como repisa.
  if (t.t === 'pieza' && (t.ref.part === 'repisa' || t.ref.part === 'repisa_fija')) {
    let b1: Bosque, vidrio = false, fija: number | null = null
    const dice: string[] = []
    if (n0?.kind === 'split') {
      const [a, c] = [n0.parts[i0], n0.parts[i0 + 1]], sz = L0.splits[n0.id], cajones = (x?: DNode) => x?.kind === 'leaf' && x.fill === 'cajones'
      if (!a || !c || !sz) return fin(NOMBRE_NO)
      const k = vacio(c) && !cajones(a) ? i0 + 1 : vacio(a) && !cajones(c) ? i0 : -1, f = lista(n0.sizes, n0.parts.length), piso = sz[i0 + 1] + e
      if (k < 0 && (vacio(a) || vacio(c))) return fin('Sin esa tabla los cajones crecerían hasta llenar todo: arrástrala para subirla o bajarla.')
      // Lo que queda sin la tabla: lo vacío se junta con lo del otro lado; repisas con repisas, tubos con tubos y cajones con cajones van en un solo espacio.
      const quieta = (x: DNode, h: number): DNode => (x.kind === 'leaf' && x.fill === 'repisas' ? { ...x, pos: alturasRepisa(x, h, gruesoRepisa(x, e)).map(r1) } : x), une = (): DNode | undefined => {
        if (k >= 0) return k === i0 ? quieta(c, sz[i0 + 1]) : corre(quieta(a, sz[i0]), piso)
        if (a.kind !== 'leaf' || c.kind !== 'leaf') return undefined
        const juntos = [...(c.acc ?? []), ...subeAcc(a.acc ?? [], piso)]
        if (a.fill === 'repisas' && c.fill === 'repisas' && !a.vidrio === !c.vidrio) { const p = [c, a].map((x, q) => (quieta(x, sz[i0 + 1 - q]) as Leaf).pos!); return { ...conAcc(a, juntos), n: cuantos(a) + cuantos(c), pos: [...p[0], ...p[1].map((y) => r1(y! + piso))] } }
        if (tubosDe(a) && tubosDe(c)) { const q = tubosDe(a) + tubosDe(c); return { ...conAcc({ ...leaf('tubo2', q > 2 ? q : 0), id: a.id }, juntos), pos: [...alturasTubo(a, sz[i0]).map((y) => r1(y + piso)), ...alturasTubo(c, sz[i0 + 1]).map(r1)] } }
        if (cajones(a) && cajones(c)) { const l = [...lista(c.altos, cuantos(c)), ...lista(a.altos, cuantos(a))]; if (!l.includes(null)) l[l.length - 1] = null; return conFrentes(a, [...frentesDe(c), ...frentesDe(a)].map((x, i) => ({ ...x, alto: l[i] }))) }
        return undefined
      }, x = une()
      if (!x) return fin('Esa tabla divide dos espacios con cosas distintas: arrástrala para subirla o bajarla.')
      if (n0.maletero && i0 === 0) dice.push('Era la tabla del maletero: lo de abajo sube hasta el techo.')
      else if (conPuertas(x)) dice.push('Las puertas de junto crecen para tapar todo.')
      else if (x.kind === 'split' || (k < 0 && x.fill !== 'repisas')) dice.push('Sin esa tabla, los dos espacios quedan en uno.')
      const { hecho: _h, maletero: m, ...r } = n0, parts = [...n0.parts.slice(0, i0), x, ...n0.parts.slice(i0 + 2)], deLos = [i0, i0 + 1]
      const sizes = [...f.slice(0, i0), f.some((y, q) => y == null && !deLos.includes(q)) ? r1(sz[i0] + piso) : null, ...f.slice(i0 + 2)]
      b1 = en(b0, cuerpo, id0, () => (parts.length === 1 ? parts[0] : { ...r, ...(m && i0 > 0 && { maletero: m }), parts, sizes }))
    } else if (n0?.kind === 'leaf' && n0.fill === 'repisas') {
      const k = cuantos(n0), l = lista(n0.pos, k)
      vidrio = !!n0.vidrio; fija = l[i0]
      b1 = k < 2 ? en(b0, cuerpo, id0, () => conLoDe(n0, { ...leaf(), id: id0 })) : en(b0, cuerpo, id0, () => con({ ...n0, n: k - 1 }, { pos: l.filter((_, q) => q !== i0) }))
    } else return fin(NOMBRE_NO)
    return ramaRepisa(b1, { vidrio, fija, dice })
  }
  function ramaRepisa(b1: Bosque, { vidrio, fija, dice }: { vidrio: boolean; fija: number | null; dice: string[] }): Cuenta {
    const g = vidrio ? gruesoRepisa({ ...leaf(), vidrio }, e) : e, L1 = acomodoDe(arma(s, b1), cfg)
    for (const h of hojas(b1, L1)) {
      const { n, r } = h
      if (puertasDe(n)) continue
      if (n.fill === 'cajones') { noVa(h, 'Ahí van cajones: pon la repisa en otro espacio.'); continue }
      if (tubosDe(n)) {
        if (vidrio) { noVa(h, 'Una repisa de vidrio no va con el tubo.'); continue }
        const abajo = (alto: number): DNode => split('row', [corre(n, -(alto + e)), leaf()], [null, alto]), arriba = (alto: number): DNode => split('row', [leaf(), n], [alto, null]), normal = Math.max(ESPACIO_MIN, Math.min(300, Math.round(r.h / 40) * 10))
        // Los tubos con su altura fija no se mueven: la repisa va arriba o abajo de ellos.
        const kt = tubosDe(n), fijos = lista(n.pos, kt).flatMap((p, i) => (p == null ? [] : [{ p, i }])), piso = Math.max(200, 60 * kt, ...fijos.map((x) => Math.ceil(x.p + ALTO_TUBO * (x.i + 1))))
        const rango: [number, number] = [ESPACIO_MIN, Math.floor(Math.min(r.h - e - Math.max(200, 60 * kt), ...fijos.map((x) => x.p - e - ALTO_TUBO * (kt - 1 - x.i))))], va = (hazlo: (y?: number) => DNode, min: number, max: number) => (p?: Punto): Queda => {
          if (max < min) return { no: `En ${cm(r.h)} de alto no caben la repisa y el tubo.` }
          const x = hazlo(p?.y == null ? undefined : Math.max(min, Math.min(max, Math.round((p.y - r.y) / 10) * 10)))
          return { b: en(b1, h.cuerpo, n.id, () => x), sel: pieza(h.cuerpo, x.id, 'repisa_fija'), avisos: dice }
        }
        pon(h, 1, 'Arriba del tubo', [pisos(r, r.h / 2, r.h)], [va((y) => arriba(y == null ? Math.min(normal, r1(r.h - e - piso)) : r1(r.h - e - y)), piso, r.h - e - ESPACIO_MIN)], [r.y + piso, r.y + r.h - e - ESPACIO_MIN])
        pon(h, 0, 'Abajo del tubo', [pisos(r, 0, r.h / 2)], [va((y) => abajo(y ?? Math.min(normal, rango[1])), rango[0], rango[1])], [r.y + rango[0], r.y + rango[1]])
        continue
      }
      const hay = n.fill === 'repisas' ? cuantos(n) : 0, ys = hay ? alturasRepisa(n, r.h, g) : []
      if (hay && !n.vidrio !== !vidrio) { noVa(h, vidrio ? 'Esas repisas son de tablero y esta es de vidrio.' : 'Esas repisas son de vidrio y esta es de tablero.'); continue }
      for (let j = 0; j <= hay; j++) {
        // Las que no tienen medida se corren para dejarla: solo topa con las fijas y con lo que ocupan las que quedan en medio.
        const pos = lista(n.pos, hay), a = pos.slice(0, j).reduce<number>((q, p, i) => (p != null ? i : q), -1), k = pos.findIndex((p, q) => q >= j && p != null), c = k < 0 ? hay : k, m = g + 1
        const min = Math.ceil(Math.min(j ? ys[j - 1] + g : 0, (a < 0 ? 0 : pos[a]! + g) + (j - 1 - a) * m)), max = Math.floor(Math.max((ys[j] ?? r.h) - g, (k < 0 ? r.h : pos[k]!) - g - (c - j) * m))
        const mete = (p?: Punto): Queda => { const y = p?.y != null ? Math.max(min, Math.min(max, Math.round((p.y - r.y) / 10) * 10)) : fija != null && fija >= min && fija <= max ? fija : null; return { b: en(b1, h.cuerpo, n.id, () => conLoDe(n, { ...con({ ...leaf('repisas', hay + 1), id: n.id }, { pos: [...pos.slice(0, j), y, ...pos.slice(j)] }), ...(vidrio && { vidrio: true as const }) })), sel: pieza(h.cuerpo, n.id, 'repisa', j), avisos: dice } }
        pon(h, j, hay ? `Repisa ${j + 1} de ${hay + 1}` : 'Repisa aquí', [pisos(r, j ? ys[j - 1] : 0, ys[j] ?? r.h)], [mete, ...busca(n, mete, r.y + min, r.y + max)], [r.y + min, r.y + max])
      }
    }
    return fin()
  }

  // ── Un tubo: a otra altura, a un espacio abierto, con otros tubos o entre dos repisas.
  if (t.t === 'pieza' && t.ref.part === 'tubo') {
    if (n0?.kind !== 'leaf' || !tubosDe(n0)) return fin('Ese tubo ya no está en el mueble.')
    const k = tubosDe(n0), l = lista(n0.pos, k), fija = l[i0]
    return ramaTubo(k < 2 ? vacia(b0, cuerpo, id0, L0, e) : en(b0, cuerpo, id0, () => conLoDe(n0, tubos(k - 1, id0, l.filter((_, q) => q !== i0)))), fija)
  }
  function ramaTubo(b1: Bosque, fija: number | null, q = 1): Cuenta {
    const L1 = acomodoDe(arma(s, b1), cfg)
    for (const h of hojas(b1, L1)) {
      const { n, r } = h
      if (puertasDe(n)) continue
      if (n.fill === 'cajones') { noVa(h, 'Ahí van cajones: pon el tubo en otro espacio.'); continue }
      if (r.h < 120) { noVa(h, `En ${cm(r.h)} de alto no cabe el tubo.`); continue }
      if (q > 1) {
        if (n.fill === 'repisas' || tubosDe(n)) { noVa(h, n.fill === 'repisas' ? 'Ahí van repisas: pon el doble tubo en un espacio abierto.' : 'Ahí ya hay tubo: agrega solo otro tubo.'); continue }
        if (r.h < 1800) { noVa(h, `El doble tubo necesita 1.80 m de alto y hay ${cm(r.h)}.`); continue }
        pon(h, 'doble', 'Doble tubo aquí', [r], [() => ({ b: en(b1, h.cuerpo, n.id, () => conLoDe(n, tubos(2, n.id, []))), sel: pieza(h.cuerpo, n.id, 'tubo') })])
        continue
      }
      if (n.fill === 'repisas') {
        if (n.vidrio) { noVa(h, 'El tubo no va entre repisas de vidrio.'); continue }
        const q = cuantos(n), ys = alturasRepisa(n, r.h, e)
        for (let j = 0; j <= q; j++) {
          const y0 = j ? ys[j - 1] + e : 0, y1 = ys[j] ?? r.h, pos = lista(n.pos, q), x = leaf('tubo')
          // Las dos repisas de junto quedan fijas y el tubo va en medio.
          const otras = (de: number, a: number, dy: number, id: string): Leaf => (a > de ? con({ ...leaf('repisas', a - de), id }, { pos: pos.slice(de, a).map((p) => (p == null ? null : r1(p - dy))) }) : { ...leaf(), id })
          const de = repartidos(h, [y0, y1], L1), partes: DNode[] = [...(j < q ? [conAcc(otras(j + 1, q, y1 + e, n.id), subeAcc(de[2], -y1 - e))] : []), conAcc(x, subeAcc(de[1], -y0)), ...(j ? [conAcc(otras(0, j - 1, 0, j < q ? leaf().id : n.id), de[0])] : [])], sizes = [...(j < q ? [null] : []), j < q ? r1(y1 - y0) : null, ...(j ? [r1(ys[j - 1])] : [])]
          pon(h, j, j === 0 ? 'Abajo de las repisas' : j === q ? 'Arriba de las repisas' : 'Entre repisas', [pisos(r, y0, y1)], [() => (y1 - y0 < 200 ? { no: `Entre repisas quedan ${cm(y1 - y0)}: no hay lugar para colgar.` } : { b: en(b1, h.cuerpo, n.id, () => ({ ...split('row', partes, sizes), hecho: { id: x.id, tablas: true } })), sel: pieza(h.cuerpo, x.id, 'tubo') })])
        }
        continue
      }
      const hay = tubosDe(n), ys = alturasTubo(n, r.h), pos = lista(n.pos, hay)
      for (let j = 0; j <= hay; j++) {
        const max = Math.floor((j ? ys[j - 1] : r.h) - ALTO_TUBO), min = Math.ceil(ys[j] == null ? 0 : ys[j] + ALTO_TUBO)
        const mete = (p?: Punto): Queda => { const y = p?.y != null ? Math.max(min, Math.min(max, Math.round((p.y - r.y) / 10) * 10)) : fija != null && fija >= min && fija <= max ? fija : null; return { b: en(b1, h.cuerpo, n.id, () => conLoDe(n, tubos(hay + 1, n.id, [...pos.slice(0, j), y, ...pos.slice(j)]))), sel: pieza(h.cuerpo, n.id, 'tubo', j) } }
        pon(h, j, hay ? `Tubo ${j + 1} de ${hay + 1}` : 'Tubo aquí', [pisos(r, ys[j] ?? 0, j ? ys[j - 1] : r.h)], [mete, ...busca(n, mete, r.y + min, r.y + max)], [r.y + min, r.y + max])
      }
    }
    return fin()
  }

  // ── Un cajón, o todos los de su espacio.
  if ((t.t === 'pieza' && t.ref.part === 'cajon') || t.t === 'cajones' || t.t === 'espacio') {
    const esp = t.t === 'espacio', todos = esp || t.t === 'cajones', frentes = L0.boxes.filter((x) => x.ref?.part === 'cajon' && x.ref.node === id0 && x.ref.cuerpo === cuerpo)
    if (n0?.kind !== 'leaf' || n0.fill !== 'cajones' || !frentes.length) return fin('Ese cajón ya no está en el mueble.')
    const k0 = cuantos(n0), l0 = lista(n0.altos, k0), uno = todos ? undefined : frentes.find((x) => (x.ref!.i ?? 0) === i0)
    if (!todos && !uno) return fin('Ese cajón ya no está en el mueble.')
    const alto = todos ? junta(frentes).h : uno!.h, solo = todos || k0 < 2, q = todos ? k0 : 1, cada = Math.max(...(todos ? frentes : [uno!]).map((x) => x.h))
    // Lo que se lleva: su alto si estaba fijo, para volver a ponérselo en otro grupo.
    const f0 = frentesDe(n0), lleva = todos ? f0 : [f0[i0]], X = (): Leaf => conFrentes(leaf('cajones', q), lleva)
    let b1 = solo ? vacia(b0, cuerpo, id0, L0, e) : en(b0, cuerpo, id0, () => conFrentes(n0, f0.filter((_, j) => j !== i0)))
    if (!solo) b1 = estiraHecho(b1, cuerpo, id0, -(alto + 3)) ?? en(b1, cuerpo, id0, (x) => con(x as Leaf, { altos: afloja(lista((x as Leaf).altos, k0 - 1), hojas(b0, L0).find((h) => h.cuerpo === cuerpo && h.n.id === id0)!.r.h) }))
    return ramaCajon(b1, X, { q, alto, cada, todos, fijos: lleva.map((x) => x.alto), propio: { l: l0.filter((_, j) => j !== i0) }, sel: esp ? 'espacio' : 'cajones', ...(todos && { mas: () => cambiaCon(n0, (h) => (esp ? !vacio(h.n) : h.n.fill === 'cajones'), esp ? undefined : (h) => pisos(h.r, h.r.h / 3, (h.r.h * 2) / 3)) }) })
  }
  /** `fijos`: el alto de cada uno si lo tenía fijo. `propio`: los altos de los que se quedan en su mismo espacio, para regresar a él. */
  function ramaCajon(b1: Bosque, X: () => Leaf, { q, alto, cada, todos, fijos: fijos0, propio, sel: que0, mas: otras }: { q: number; alto: number; cada: number; todos: boolean; fijos: (number | null)[]; propio?: { l: (number | null)[] }; sel: 'cajones' | 'espacio'; /** Lo demás que se ofrece. */ mas?: () => void }): Cuenta {
    const suyos = frentesDe(X()), junta2 = (n: Leaf, j: number, altos: (number | null)[]): Leaf => { const f = frentesDe(n); return conFrentes(n, [...f.slice(0, j), ...suyos, ...f.slice(j)].map((x, i) => ({ ...x, alto: altos[i] ?? null }))) }
    const L1 = acomodoDe(arma(s, b1), cfg), hs = hojas(b1, L1), sel = (h: Hoja, id: string, i = 0): Toma => (todos ? { t: que0, id, ...conCuerpo(h.cuerpo) } : pieza(h.cuerpo, id, 'cajon', i)), que = todos && q > 1 ? 'Los cajones' : 'El cajón'
    /** Parte el espacio para ellos: del alto que traen (`H`, su frente) y lo demás sigue como estaba. `j` = cuántas repisas quedan abajo; en lo abierto y con tubo, 0 = abajo y 1 = arriba. */
    const parte = (h: Hoja, j: number, H: number) => (): Queda => {
      const x = segun(X(), h.adentro) as Leaf, { n, r } = h, reps = n.fill === 'repisas' ? cuantos(n) : 0, medio = reps > 0 && j > 0 && j < reps, arriba = reps ? j === reps : j === 1
      const pos = lista(n.pos, reps), ysR = medio ? alturasRepisa(n, r.h, gruesoRepisa(n, e)) : [], de = medio ? repartidos(h, [(ysR[j - 1] + ysR[j]) / 2], L1) : [], arma1 = (a: number): DNode | string => {
        const resto = r.h - a - (medio ? 2 : 1) * e
        if (resto < (tubosDe(n) ? 200 : medio ? 2 * ESPACIO_MIN : ESPACIO_MIN)) return tubosDe(n) ? `Con ${que.toLowerCase()} ya no queda lugar para colgar en el tubo.` : `${que} de ${cm(H)} no ${todos && q > 1 ? 'caben' : 'cabe'}: ese espacio mide ${cm(r.h)} de alto.`
        const hecho = { id: x.id }
        if (!medio) return { ...split('row', arriba ? [x, n] : [corre(n, -(a + e)), x], arriba ? [a, null] : [null, a]), hecho }
        // Entre dos repisas: lo que queda se parte según cuántas van abajo y cuántas arriba, sin mover las que tienen su altura fija.
        const g = gruesoRepisa(n, e), min = pos[j - 1] != null ? pos[j - 1]! + g : 0, max = pos[j] != null ? pos[j]! - a - 2 * e : Infinity, abajo = Math.round(Math.max(min, Math.min(max, (resto * (j + 1)) / (reps + 2))))
        return { ...split('row', [con({ ...conAcc(n, subeAcc(de[1], -abajo - a - 2 * e)), n: reps - j }, { pos: pos.slice(j).map((p) => (p == null ? null : r1(p - abajo - a - 2 * e))) }), x, con({ ...conAcc(n, de[0]), id: leaf().id, n: j }, { pos: pos.slice(0, j) })], [null, a, abajo]), hecho }
      }
      const pone = (nd: DNode) => en(b1, h.cuerpo, n.id, () => nd)
      // Lo que tapa el frente depende de qué tiene arriba y abajo: se arma una vez, se mide y se corrige.
      let a = r1(H - e + 3), nd = arma1(a)
      if (typeof nd === 'string') return { no: nd }
      const fr = acomodoDe(arma(s, pone(nd)), cfg).boxes.filter((c) => c.ref?.part === 'cajon' && c.ref.node === x.id)
      if (fr.length) { a = r1(a + H - junta(fr).h); nd = arma1(a) }
      if (typeof nd === 'string') return { no: nd }
      return { b: pone(nd), sel: sel(h, x.id), avisos: Math.abs(H - alto) > 1 ? [`${que} ${todos && q > 1 ? 'quedan' : 'queda'} de ${cm(H)} para que ${todos && q > 1 ? 'quepan' : 'quepa'}.`] : [] }
    }
    const lleno = (h: Hoja, suelta = false) => (): Queda => (suelta && !X().altos ? { no: '' } : { b: en(b1, h.cuerpo, h.n.id, () => ({ ...(segun(suelta ? con(X(), {}) : con(X(), { altos: afloja(lista(X().altos, q), h.r.h) }), h.adentro) as Leaf), id: h.n.id })), sel: sel(h, h.n.id), avisos: suelta ? ['Se soltaron sus medidas fijas para que cupiera.'] : [] })
    const menos = todos ? [] : [200, 150].filter((x) => x < alto - 5)
    for (const h of hs) {
      const { n, r } = h, suyo = !!propio && h.cuerpo === cuerpo && n.id === id0
      if (puertasDe(n) || (que0 === 'espacio' && todos && !vacio(n))) continue
      if (n.fill === 'cajones') {
        if (todos) {
          // Con los de otro grupo se juntan arriba o abajo de ellos; en medio, se cambian unos por otros.
          const k = cuantos(n), l = lista(n.altos, k), crece = !!estiraHecho(b1, h.cuerpo, n.id, 0), mete = (abajo: boolean, fijos: boolean, mas: boolean) => (): Queda => {
            const m = fijos ? fijos0 : fijos0.map(() => null), altos = abajo ? [...m, ...l] : [...l, ...m], b = en(b1, h.cuerpo, n.id, () => junta2(n, abajo ? 0 : k, mas ? altos : afloja(altos, r.h)))
            return { b: mas ? estiraHecho(b, h.cuerpo, n.id, alto + 3)! : b, sel: sel(h, n.id), avisos: [`Quedan ${k + q} cajones juntos.`, ...(fijos || !fijos0.some((v) => v != null) ? [] : ['Se soltaron sus medidas fijas para que cupiera.'])] }
          }
          for (const abajo of [true, false]) pon(h, abajo ? 'junto0' : 'junto1', abajo ? 'Juntarlos, abajo de estos' : 'Juntarlos, arriba de estos', [abajo ? pisos(r, 0, r.h / 3) : pisos(r, (r.h * 2) / 3, r.h)], [...(crece ? [mete(abajo, true, true)] : []), mete(abajo, true, false), mete(abajo, false, false)])
          continue
        }
        const k = cuantos(n), l = suyo ? propio.l : lista(n.altos, k), nuevos = L1.boxes.filter((x) => x.ref?.part === 'cajon' && x.ref.node === n.id && x.ref.cuerpo === h.cuerpo), medio = nuevos.reduce((a, x) => a + x.h, 0) / k, p = padre(b1, h.cuerpo, n.id), crece = !!estiraHecho(b1, h.cuerpo, n.id, 0)
        const mete = (j: number, v: number | null, mas: number) => (): Queda => {
          const b = en(b1, h.cuerpo, n.id, () => junta2(n, j, mas ? [...l.slice(0, j), v, ...l.slice(j)] : afloja([...l.slice(0, j), v, ...l.slice(j)], r.h)))
          return { b: mas ? estiraHecho(b, h.cuerpo, n.id, mas)! : b, sel: sel(h, n.id, j), avisos: v == null && fijos0[0] != null ? ['Se soltó su alto fijo para que cupiera.'] : [] }
        }
        for (let j = 0; j <= k; j++) {
          const v = fijos0[0], zonas = [pisos(r, (r.h * j) / (k + 1), (r.h * (j + 1)) / (k + 1))]
          // Lo vacío que quedó junto a ellos es su lugar para crecer: soltarlo ahí es ponerlo en el grupo.
          if (crece) { const i = p!.parts.findIndex((x) => x.id === n.id), junto = j === k ? p!.parts[i - 1] : j === 0 ? p!.parts[i + 1] : undefined, z = junto && vacio(junto) && hs.find((x) => x.cuerpo === h.cuerpo && x.n.id === junto.id)?.r; if (z) zonas.push(j ? pisos(z, 0, z.h / 2) : pisos(z, z.h / 2, z.h)) }
          pon(h, j, `Cajón ${j + 1} de ${k + 1}`, zonas, [...(crece ? [mete(j, v ?? (Math.abs(alto - medio) > 1 ? r1(alto) : null), alto + 3)] : []), mete(j, v, 0), ...(v != null ? [mete(j, null, 0)] : [])])
        }
        continue
      }
      const reps = n.fill === 'repisas' ? cuantos(n) : 0
      if (!reps && !tubosDe(n)) {
        const cabe = r.h - alto >= 100, vec = padre(b1, h.cuerpo, n.id), i = vec?.parts.findIndex((x) => x.id === n.id) ?? -1, de = (k: number) => !todos && vec?.dir === 'row' && !!vec.hecho && vec.parts[k]?.id === vec.hecho.id && (vec.parts[k] as Leaf).fill === 'cajones'
        if (!cabe) { pon(h, 'todo', 'Todo este espacio', [r], [lleno(h), lleno(h, true)]); continue }
        const l = X().altos ?? [], llena = (todos || suyo || r.h <= 600) && !muyAlto((r.h - l.reduce<number>((a, x) => a + (x ?? 0), 0)) / Math.max(1, q - l.filter((x) => x != null).length), cada), corte = llena ? r.h / 3 : r.h / 2
        if (!de(i + 1)) pon(h, 0, 'Abajo', [pisos(r, 0, corte)], [parte(h, 0, alto)])
        if (!de(i - 1)) pon(h, 1, 'Arriba', [pisos(r, r.h - corte, r.h)], [parte(h, 1, alto)])
        if (llena) pon(h, 'todo', 'Todo este espacio', [pisos(r, corte, r.h - corte)], [lleno(h), lleno(h, true)])
        continue
      }
      const ys = reps ? alturasRepisa(n, r.h, gruesoRepisa(n, e)) : [r.h / 2], ult = reps || 1
      for (let j = 0; j <= ult; j++) pon(h, j, j === 0 ? 'Abajo' : j === ult ? 'Arriba' : 'Entre repisas', [pisos(r, j ? ys[j - 1] : 0, ys[j] ?? r.h)], [alto, ...menos].map((H) => parte(h, j, H)))
    }
    otras?.()
    return fin()
  }

  // ── Una pared nueva: parte el espacio donde está el dedo y nada más se mueve. Si ese espacio ya es de un grupo partido para el mismo lado, entra al grupo: así cada columna se mide sola y se pueden repartir parejas.
  function ramaPared(b1: Bosque, dir: 'col' | 'row'): Cuenta {
    const L1 = acomodoDe(arma(s, b1), cfg), col = dir === 'col'
    for (const h of hojas(b1, L1)) {
      const { n, r } = h, largo = col ? r.w : r.h, de = col ? r.x : r.y
      if (puertasDe(n)) continue
      if (!col && n.fill === 'cajones') { noVa(h, 'Ahí van cajones: pon la pared en otro espacio.'); continue }
      if (largo < 2 * ESPACIO_MIN + e) { noVa(h, `En ${cm(largo)} no caben dos espacios.`); continue }
      const rango: [number, number] = [de + ESPACIO_MIN, de + largo - ESPACIO_MIN - e], reps = n.fill === 'repisas' ? cuantos(n) : 0
      /** `a` = lo que mide el lado izquierdo (o el de abajo). Lo que hay se queda en el lado más grande; con `cada`, los accesorios se quedan del lado donde están. */
      const parte = (otro: boolean, cada: boolean) => (p?: Punto): Queda => {
        const v = col ? p?.x : p?.y, a = r1((v == null ? de + (largo - e) / 2 : Math.max(rango[0], Math.min(rango[1], Math.round(v / 10) * 10))) - de), c = r1(largo - e - a), menor = a >= c !== otro, sube = a + e
        // Lo que tenía su altura y ahí ya no cabe se vuelve a acomodar solo.
        const pone = (x: Leaf, dy: number, alto: number): Leaf => (col ? x : con(x, { pos: lista(x.pos, x.pos?.length ?? 0).map((q) => (q == null || q - dy < 0 || q - dy > alto - ALTO_TUBO ? null : r1(q - dy))) }))
        const mueve2 = (l: Acc[], dif: number) => (col ? l.map((q) => (q.x != null && !enFrente(q) ? { ...q, x: Math.max(0, r1(q.x - dif)) } : q)) : subeAcc(l, -dif))
        const [ac0, ac1] = cada ? repartidos(h, [a + e / 2], L1, col ? 'x' : 'y') : menor ? [n.acc ?? [], []] : [[], n.acc ?? []]
        let x0: Leaf, x1: Leaf
        if (!col && reps) {
          const ys = alturasRepisa(n, r.h, gruesoRepisa(n, e)), k = ys.filter((y) => y + gruesoRepisa(n, e) / 2 < a + e / 2).length, pos = lista(n.pos, reps), hoja = (i: number, j: number, dy: number, alto: number): Leaf => (j > i ? pone(con({ ...conAcc(n, []), n: j - i }, { pos: pos.slice(i, j) }), dy, alto) : leaf())
          x0 = hoja(0, k, 0, a); x1 = hoja(k, reps, sube, c)
          // El espacio de siempre es el más grande de los que llevan repisas.
          const suyo0 = k > 0 && (k === reps || a >= c)
          x0 = { ...x0, id: suyo0 ? n.id : leaf().id }; x1 = { ...x1, id: suyo0 ? leaf().id : n.id }
        } else { const lleno = conAcc(n, []); x0 = menor ? pone(lleno, 0, a) : leaf(); x1 = menor ? leaf() : pone(lleno, sube, c) }
        const izq = conAcc(x0, [...frentesAcc(n, x0), ...mueve2(ac0, 0)]), der = conAcc(x1, [...frentesAcc(n, x1), ...mueve2(ac1, sube)]), x = col ? split('col', [izq, der], [a, null]) : split('row', [der, izq], [c, null])
        const part = col ? 'division' as const : 'repisa_fija' as const, g = padre(b1, h.cuerpo, n.id), i = g?.parts.findIndex((y) => y.id === n.id) ?? -1, sz = g && L1.splits[g.id]
        // Arriba del maletero y en lo que se partió solo para unos cajones sigue siendo su propio grupo.
        if (!g || !sz || g.dir !== dir || g.hecho || (g.maletero && !i)) return { b: en(b1, h.cuerpo, n.id, () => x), sel: pieza(h.cuerpo, x.id, part) }
        const f = lista(g.sizes, g.parts.length), entre = <T,>(l: T[], dos: T[]) => [...l.slice(0, i), ...dos, ...l.slice(i + 1)]
        // Los demás se quedan donde están: si alguno se reparte solo y este tenía su medida, los dos nuevos llevan la suya; si no, uno absorbe lo que cambie.
        const sizes = f[i] != null && f.includes(null) ? entre(f, col ? [a, c] : [c, a]) : entre<number | null>(sz, col ? [a, null] : [c, null])
        return { b: en(b1, h.cuerpo, g.id, () => ({ ...g, parts: entre<DNode>(g.parts, x.parts), sizes })), sel: pieza(h.cuerpo, g.id, part, i) }
      }
      // Con accesorios, primero cada quien de su lado; si así no cabe, todo junto del más grande y luego del otro.
      const sueltos = n.acc?.some((a) => !enFrente(a))
      pon(h, 'pared', col ? 'Pared aquí' : 'Pared acostada aquí', [r], [...(sueltos ? [parte(false, true)] : []), parte(false, false), ...(vacio(n) ? [] : [parte(true, false)])], rango, col ? 'x' : undefined)
    }
    return fin()
  }

  // ── Un accesorio, nuevo o de los que ya lleva: cada lugar donde puede ir según qué es.
  function ramaAcc(b1: Bosque, a: Acc, it: AccItem): Cuenta {
    const L1 = acomodoDe(arma(s, b1), cfg), pide = pideAcc(a, it), sel = (c?: string): Toma => pieza(c, a.id, 'accesorio'), nom = it.nombre
    if (it.va === 'cubierta') {
      if (!d.cubierta) return fin(`${nom} necesita cubierta: agrégala primero.`)
      const tapa = L0.boxes.find((x) => x.ref?.part === 'cubierta')!, tina = it.rol === 'tarja', techo = !!it.abajo && !d.sinCaja && !d.arriba && d.cubierta.mat !== 'tablero', otros = (d.acc ?? []).filter((x) => x.id !== a.id), x0 = tina && !d.sinCaja ? e : 0, W = s.values.ancho, lx = Math.max(0, W - 2 * x0 - pide.w)
      const mete = (v?: number) => (p?: Punto): Queda => (v != null && p ? { no: '' } : { s: { ...s, design: { ...d, v: 2, ...(techo && { arriba: 'amarres' as const }), acc: [...otros, { ...a, ...((p?.x ?? v) != null && { x: p?.x != null ? cerca(p.x - x0, 0, lx) : v }) }] } }, sel: sel(), avisos: techo ? [`El techo se cambió por dos amarres para que quepa la ${nom.toLowerCase()}.`] : [] })
      cands.push({ id: '|cubierta', label: 'En la cubierta', zonas: [{ x: 0, y: Math.max(0, tapa.y - 100), w: W, h: 160 }], intentos: [mete(), ...pasos(0, lx).map(mete)], rango: [x0, x0 + lx], eje: 'x' })
      return fin()
    }
    const mete = (h: Hoja, m: Partial<Acc>) => en(b1, h.cuerpo, h.n.id, (n) => (n.kind === 'leaf' ? { ...n, acc: [...(n.acc ?? []), { ...a, ...m }] } : n))
    for (const h of hojas(b1, L1)) {
      const { n, r } = h, k = frentesDe(n), tipo = n.fill === 'cajones' ? 'cajon' as const : puertasDe(n) ? 'puerta' as const : undefined
      if (it.va === 'cajon' || it.va === 'frente') {
        if (!tipo || !(it.va === 'cajon' ? tipo === 'cajon' : it.en?.includes(tipo))) continue
        for (const [i, f] of k.entries()) {
          const b = L1.boxes.find((x) => x.ref?.part === tipo && x.ref.node === n.id && x.ref.cuerpo === h.cuerpo && (x.ref.i ?? 0) === i)
          if (!b) continue
          const donde1 = `${tipo === 'cajon' ? 'Cajón' : 'Puerta'}${k.length > 1 ? ` ${i + 1} de ${k.length}` : ''}`, zona = [{ x: b.x, y: b.y, w: b.w, h: b.h }], va = i ? { i } : {}
          if (it.va === 'cajon') { pon(h, `cajon${i}`, donde1, zona, [() => (f.acc.some((x) => accDe(x.k)?.va === 'cajon') ? { no: 'Ese cajón ya lleva uno.' } : { b: mete(h, va), sel: sel(h.cuerpo) })]); continue }
          const y0 = it.cara === 'dentro' ? Math.max(b.y, r.y) : b.y, y1 = it.cara === 'dentro' ? Math.min(b.y + b.h, r.y + r.h) : b.y + b.h, c = cajaAcc(a, it, { x: b.x, y: y0, z: 0, w: b.w, h: y1 - y0, d: 9999 }), ly = Math.max(0, y1 - y0 - ('no' in c ? pide.h : c.h))
          const pone = (v?: number) => (p?: Punto): Queda => (v != null && p ? { no: '' } : { b: mete(h, { ...va, ...((p?.y ?? v) != null && { y: p?.y != null ? cerca(p.y - y0, 0, ly) : v }) }), sel: sel(h.cuerpo) })
          pon(h, `frente${i}`, donde1, zona, [pone(), ...(it.cara === 'dentro' || f.acc.length ? pasos(0, ly).reverse().map(pone) : [])], [y0, y0 + ly])
        }
        continue
      }
      if (tipo === 'puerta') continue
      if (tipo === 'cajon') { noVa(h, 'Ahí van cajones: ponlo en otro espacio.'); continue }
      if (it.va === 'llena') {
        if (!vacio(n)) { noVa(h, `${nom} usa todo el espacio: ponlo en uno vacío.`); continue }
        const tope = typeof it.h === 'number' ? it.h : it.h.max, H = Math.max(pide.h, Math.min(tope, a.h ?? tope)), todo = (): Queda => ({ b: mete(h, {}), sel: sel(h.cuerpo) })
        if (r.h - H - e < ESPACIO_MIN) { pon(h, 'todo', 'Todo este espacio', [r], [todo]); continue }
        // Más alto que él: se parte, y si se va se vuelve a juntar.
        const parte = (arriba: boolean) => (): Queda => { const x: Leaf = { ...leaf(), acc: [a] }; return { b: en(b1, h.cuerpo, n.id, () => ({ ...split('row', arriba ? [x, n] : [n, x], arriba ? [H, null] : [null, H]), hecho: { id: x.id } })), sel: sel(h.cuerpo) } }
        pon(h, 0, 'Abajo', [pisos(r, 0, r.h / 2)], [parte(false)])
        pon(h, 1, 'Arriba', [pisos(r, r.h / 2, r.h)], [parte(true)])
        continue
      }
      const reps = n.fill === 'repisas' ? cuantos(n) : 0, g = gruesoRepisa(n, e), ys = reps ? alturasRepisa(n, r.h, g) : [], cuerpoZ = 9999
      if (it.va === 'lado') {
        for (const der of [false, true]) {
          const c = cajaAcc(a, it, { x: 0, y: 0, z: 0, w: r.w, h: r.h, d: cuerpoZ }), ly = Math.max(0, r.h - ('no' in c ? pide.h : c.h)), pone = (v?: number) => (p?: Punto): Queda => (v != null && p ? { no: '' } : { b: mete(h, { ...(der && { lado: 'd' as const }), ...((p?.y ?? v) != null && { y: p?.y != null ? cerca(p.y - r.y, 0, ly) : v }) }), sel: sel(h.cuerpo) })
          pon(h, der ? 'der' : 'izq', der ? 'En el lado derecho' : 'En el lado izquierdo', [{ ...r, x: r.x + (der ? r.w / 2 : 0), w: r.w / 2 }], [pone(), ...pasos(0, ly).reverse().map(pone)], [r.y, r.y + ly])
        }
        continue
      }
      const chico = it.edita?.includes('w') ? { w: pide.w } : {}
      /** De lado a lado, a esa altura. Sin punto: a la mitad y, si algo estorba, en el primer lugar libre. */
      const aLoAncho = (x: string | number, que: string, zona: Zona, y: number | undefined, alto: number) => {
        const c = cajaAcc(a, it, { x: 0, y: 0, z: 0, w: r.w, h: alto, d: cuerpoZ }), lx = 'no' in c ? 0 : Math.max(0, r.w - c.w), m = y == null ? {} : { y }
        if ('no' in c) { pon(h, x, que, [zona], [() => ({ no: c.no })]); return }
        const pone = (v?: number) => (p?: Punto): Queda => (v != null && p ? { no: '' } : { b: mete(h, { ...m, ...(v != null && chico), ...((p?.x ?? v) != null && { x: p?.x != null ? cerca(p.x - r.x, 0, lx) : v }) }), sel: sel(h.cuerpo) })
        pon(h, x, que, [zona], [pone(), ...(n.acc?.length ? pasos(0, Math.max(0, r.w - (chico.w ?? c.w))).map(pone) : [])], [r.x, r.x + lx], 'x')
      }
      if (it.va === 'piso' || it.va === 'cuelga') {
        const piso = it.va === 'piso'
        for (let j = 0; j <= reps; j++) {
          const y0 = j ? ys[j - 1] + g : 0, y1 = ys[j] ?? r.h, propia = piso ? j === 0 : j === reps
          aLoAncho(j, piso ? (j ? `Arriba de la repisa ${j}` : 'En el piso') : j === reps ? 'Arriba' : `Abajo de la repisa ${j + 1}`, pisos(r, y0, y1), propia ? undefined : Math.round(piso ? y0 : Math.max(0, y1 - pide.h)), y1 - y0)
        }
        continue
      }
      // Al fondo: a lo ancho y a lo alto.
      const c = cajaAcc(a, it, { x: 0, y: 0, z: 0, w: r.w, h: r.h, d: cuerpoZ })
      if ('no' in c) { noVa(h, c.no); continue }
      const lx = r.w - c.w, ly = r.h - c.h, pone = (x?: number, y?: number) => (p?: Punto): Queda => (y != null && p ? { no: '' } : { b: mete(h, { ...(y != null && chico), ...((p?.x ?? x) != null && { x: p?.x != null ? cerca(p.x - r.x, 0, lx) : x }), ...((p?.y ?? y) != null && { y: p?.y != null ? cerca(p.y - r.y, 0, ly) : y }) }), sel: sel(h.cuerpo) })
      pon(h, 'fondo', 'Al fondo', [r], [pone(), ...pasos(0, ly, 100).reverse().flatMap((y) => [pone(undefined, y), ...(n.acc?.length ? pasos(0, Math.max(0, r.w - (chico.w ?? c.w)), 100).map((x) => pone(x, y)) : [])])], [r.y, r.y + ly])
    }
    return fin(cands.length ? undefined : it.va === 'cajon' ? 'No hay cajones donde ponerlo: agrega uno primero.' : it.va === 'frente' ? `No hay ${it.en?.includes('cajon') ? 'puertas ni cajones' : 'puertas'} donde ponerlo: agrega ${it.en?.includes('cajon') ? 'algo de eso' : 'una'} primero.` : 'No hay un espacio donde ponerlo.')
  }

  // ── Un accesorio que ya está: se toma y va por lo mismo que uno nuevo.
  if (t.t === 'pieza' && t.ref.part === 'accesorio') {
    const o = duenoDe(b0, cuerpo, id0), a = o?.acc ?? (cuerpo ? undefined : d.acc?.find((x) => x.id === id0)), it = a && accDe(a.k)
    if (!a || !it) return fin(a ? 'Trae un accesorio que esta versión no conoce: actualiza la app.' : 'Ese accesorio ya no está en el mueble.')
    const { x: _x, y: _y, i: _i, lado: _l, ...suyo } = a
    if (!o) return ramaAcc(b0, suyo, it)
    const sin = en(b0, cuerpo, o.n.id, (x) => conAcc(x as Leaf, o.n.acc!.filter((q) => q.id !== id0)))
    return ramaAcc(vacio(nodo(sin, cuerpo, o.n.id)!) ? vacia(sin, cuerpo, o.n.id, L0, e) : sin, suyo, it)
  }

  // ── Algo nuevo: no se quita nada, y va por lo mismo que uno de los que ya están.
  if (nuevo) {
    const it = accDe(nuevo), ls = (k: number): (number | null)[] => Array.from({ length: k }, () => null)
    if (it) return ramaAcc(b0, { id: leaf().id, k: it.id }, it)
    if (!b0.length) return fin('Primero agrega una caja.')
    const caj = (q: number) => ramaCajon(b0, () => leaf('cajones', q), { q, alto: ALTO_NUEVO * q + 3 * (q - 1), cada: ALTO_NUEVO, todos: q > 1, fijos: ls(q), sel: 'cajones' }), pta = (n: Leaf) => ramaPuerta(b0, n, { sola: false })
    switch (nuevo) {
      case 'pared_v': return ramaPared(b0, 'col')
      case 'pared_h': return ramaPared(b0, 'row')
      case 'repisa': case 'repisa_vidrio': return ramaRepisa(b0, { vidrio: nuevo === 'repisa_vidrio', fija: null, dice: [] })
      case 'cajon': return caj(1)
      case 'cajones': return caj(3)
      case 'puerta': return pta(leaf('puerta'))
      case 'puertas': return pta(leaf('puertas'))
      case 'corredizas': return pta({ ...leaf('puertas'), corrediza: true })
      case 'abatible': return pta({ ...leaf('puerta'), abatible: true })
      case 'puerta_vidrio': return pta({ ...leaf('puerta'), vidrio: true })
      case 'tubo': return ramaTubo(b0, null)
      case 'tubo2': return ramaTubo(b0, null, 2)
    }
    return fin('Eso todavía no se puede agregar.')
  }
  return fin(NOMBRE_NO)
}

// ── Lo que usa la pantalla ──────────────────────────────────────────────────────────────────────────────────────────
// Se pregunta varias veces mientras se arrastra y el mueble no cambia hasta soltar: se guarda lo último.
let ultima: { s: BaseState; t: string; holg?: Holgura; c: Cuenta } | undefined
const cuenta = (s: BaseState, t: Toma, holg?: Holgura): Cuenta => {
  const k = JSON.stringify(t)
  if (ultima?.s !== s || ultima.t !== k || ultima.holg !== holg) ultima = { s, t: k, holg, c: calcula(s, t, holg) }
  return ultima.c
}
/** Dónde se puede soltar: cada lugar ya se probó y trae el mueble como quedaría. */
export const lugares = (base: BaseState, t: Toma, holg?: Holgura): LugarMover[] => cuenta(base, t, holg).lugares
/** Los lugares donde no cabe y por qué, para decirlo cuando el dedo pasa por ahí. */
export const noCaben = (base: BaseState, t: Toma, holg?: Holgura): NoCabe[] => cuenta(base, t, holg).no
/** Por qué no se puede tomar eso; nada si sí se puede. */
export const noSeToma = (base: BaseState, t: Toma, holg?: Holgura): string | undefined => { const c = cuenta(base, t, holg); return c.razon ?? (c.lugares.length ? undefined : c.no.find((x) => x.razon !== IGUAL)?.razon ?? 'No hay otro lugar donde quepa.') }
/** Por qué no cabe en ese lugar; nada si sí cabe. */
export function razonNoCabe(base: BaseState, t: Toma, lugarId: string, holg?: Holgura): string | undefined {
  const c = cuenta(base, t, holg)
  return c.lugares.some((x) => x.id === lugarId) ? undefined : c.no.find((x) => x.id === lugarId)?.razon ?? c.razon ?? 'Ese lugar ya no está en el mueble.'
}
/** Lo suelta en ese lugar. `punto`: a qué altura (repisas y tubos) o, con el lugar «punto», en qué esquina (piezas sueltas y cajas). Si no cabe regresa el mueble como estaba y dice por qué. */
export function mueve(base: BaseState, t: Toma, lugarId: string, holg?: Holgura, punto?: Punto): Movido {
  const c = cuenta(base, t, holg), l = c.lugares.find((x) => x.id === lugarId), cand = c.cands.find((x) => x.id === lugarId)
  if (l && !punto) return { base: l.base, ok: true, avisos: l.avisos, sel: l.sel }
  const r = cand && punto ? c.prueba(cand, punto) : undefined
  return r && 'q' in r ? { base: r.q.base, ok: true, avisos: r.q.avisos, sel: r.q.sel } : { base, ok: false, avisos: [r?.razon || razonNoCabe(base, t, lugarId, holg) || 'Ahí no cabe.'], sel: t }
}
/** El lugar que está bajo el dedo (mm, de frente). `abierto`: se está viendo lo de atrás de las puertas. Entre varios, el que más se parece al tamaño de lo que se trae (`mide`) y luego el más chico. */
export function lugarEn<T extends { zonas: Zona[]; adentro?: true }>(ls: T[], p: { x: number; y: number }, o: { abierto?: boolean; mide?: { w: number; h: number } } = {}): T | undefined {
  const tocan = ls.flatMap((l) => l.zonas.filter((z) => p.x >= z.x - 8 && p.x <= z.x + z.w + 8 && p.y >= z.y - 8 && p.y <= z.y + z.h + 8).map((z) => ({ l, z })))
  const pesa = ({ l, z }: { l: T; z: Zona }) => (!!l.adentro === !!o.abierto ? 0 : 1e9) + (o.mide ? 1e6 * Math.min(100, Math.abs(Math.log(z.w / o.mide.w)) + Math.abs(Math.log(z.h / o.mide.h))) : 0) + (z.w * z.h) / 1e4
  return tocan.sort((a, b) => pesa(a) - pesa(b))[0]?.l
}
/** El espacio con puertas que tapa a este. */
const dueno = (n: DNode, id: string): string | undefined => (n.kind === 'split' ? n.parts.map((p) => dueno(p, id)).find(Boolean) : n.dentro?.id === id ? n.id : n.dentro && dueno(n.dentro, id))
/** Todo lo que se puede tomar desde una pieza o un espacio, de lo más chico a lo más grande: el cajón, los cajones, el espacio, el nivel, la columna. */
export function tomasDe(base: BaseState, x: { ref: BoxRef } | { id: string; cuerpo?: string }): { t: Toma; label: string }[] {
  const ref = 'ref' in x ? x.ref : undefined, cuerpo = ref ? ref.cuerpo : (x as { cuerpo?: string }).cuerpo, id = ref ? ref.node : (x as { id: string }).id, b = bosque(alDia(base)), c = conCuerpo(cuerpo), out: { t: Toma; label: string }[] = []
  const n = !id ? undefined : ref?.part === 'accesorio' ? duenoDe(b, cuerpo, id)?.n : nodo(b, cuerpo, id), LABEL: Partial<Record<BoxRef['part'], string>> = { cajon: 'Este cajón', repisa: 'Esta repisa', repisa_fija: 'Esta tabla', tubo: 'Este tubo', puerta: n?.kind === 'leaf' && puertasDe(n) > 1 ? 'Las puertas' : 'La puerta', libre: 'Esta pieza', accesorio: 'Este accesorio' }
  if (ref && LABEL[ref.part]) out.push({ t: { t: 'pieza', ref: ref.part === 'accesorio' ? { ...ref, i: 0 } : ref }, label: LABEL[ref.part]! })
  if (ref?.part === 'puerta' && n?.kind === 'leaf' && puertasDe(n) > 1) out.push({ t: { t: 'pieza', ref, sola: true }, label: 'Solo esta puerta' })
  if (n?.kind === 'leaf' && !vacio(n)) {
    if (n.fill === 'cajones') { if (cuantos(n) > 1 || !ref) out.push({ t: { t: 'cajones', id: n.id, ...c }, label: cuantos(n) > 1 ? `Los ${cuantos(n)} cajones` : 'El cajón' }) }
    out.push({ t: { t: 'espacio', id: n.id, ...c }, label: 'Todo el espacio' })
  }
  for (let cur = n?.kind === 'leaf' ? n.id : undefined; cur;) {
    const p = padre(b, cuerpo, cur)
    if (p) { if (!(p.maletero && p.parts[0].id === cur)) out.push({ t: { t: 'parte', id: cur, ...c }, label: p.dir === 'col' ? 'Toda la columna' : 'Todo el nivel' }); cur = p.id } else cur = dueno(raiz(b, cuerpo)!, cur)
  }
  if (cuerpo) out.push({ t: { t: 'cuerpo', id: cuerpo }, label: `${alDia(base).cuerpos?.find((q) => q.id === cuerpo)?.n ?? 'La caja'}, con todo` })
  return out
}
/** Las cajas de lo que se tomó: lo que se levanta y se ve seguir al dedo. */
export function cajasDe(base: BaseState, t: Toma, L: DesignLayout): Box[] {
  const n = t.t === 'espacio' || t.t === 'parte' ? nodo(bosque(alDia(base)), t.cuerpo, t.id) : undefined
  const suyos = n && new Set(accsDe(n).map((a) => a.id)), es = (b: Pick<Box, 'ref'>) => (n ? b.ref?.cuerpo === (t as { cuerpo?: string }).cuerpo && !!b.ref?.node && (suyos!.has(b.ref.node) || !!findNode(n, b.ref.node)) : suya(b, t))
  // Lo que va pegado a una puerta o a un cajón se levanta con él.
  return [...L.boxes, ...(t.t === 'pieza' && t.ref.part === 'accesorio' ? L.enCajon ?? [] : [])].filter((b) => es(b) || (!!b.acc?.pega && es({ ref: b.acc.pega })))
}

/** Qué pasó de un lado a otro, en palabras: «Cajón: pasó de la columna 1 a la columna 3». Compara los dos muebles, así lo que se regresa no cuenta. */
export function movidos(antes: BaseState, ahora: BaseState, holg?: Holgura): string[] {
  if (!antes.design || !ahora.design) return []
  const cfg = typeof holg === 'number' ? { holgCajon: holg } : holg, cols = (r?: DNode): number => (r?.kind === 'split' ? (r.dir === 'col' ? r.parts.length : 1) : r?.dentro ? cols(r.dentro) : 1)
  const [a, b] = [antes, ahora].map((s) => {
    const d = alDia(s), bs = bosque(d), L = acomodoDe(s, cfg), tapados = new Set(L.adentro.map((r) => `${r.cuerpo} ${r.id}`)), suyos = new Set(bs.flatMap((r) => hechos(r.root)))
    const lista = L.boxes.flatMap((x) => {
      const r = x.ref!, root = raiz(bs, r.cuerpo), que = r.part === 'repisa_fija' ? (suyos.has(r.node!) ? undefined : 'repisa') : r.part
      if (!root || !r.node || !['cajon', 'puerta', 'repisa', 'tubo'].includes(que ?? '')) return []
      let q = root
      while (q.kind === 'leaf' && q.dentro) q = q.dentro
      const i = q.kind === 'split' && q.dir === 'col' ? q.parts.findIndex((p) => findNode(p, r.node!)) : -1, caja = r.cuerpo ? d.cuerpos!.find((c) => c.id === r.cuerpo)?.n ?? 'otra caja' : ''
      return [{ que: que!, y: x.y, donde: [i >= 0 && `la columna ${i + 1}`, caja && `${i >= 0 ? 'de ' : ''}${caja}`].filter(Boolean).join(' ') || 'la caja principal', tapado: tapados.has(`${r.cuerpo} ${r.node}`) }]
    })
    const accs = [...L.boxes, ...(L.enCajon ?? [])].flatMap((x) => {
      const r = x.ref!, root = raiz(bs, r.cuerpo), id = r.part === 'accesorio' && !r.i ? duenoDe(bs, r.cuerpo, r.node!)?.n.id : undefined
      if (!root || !id) return []
      let q = root
      while (q.kind === 'leaf' && q.dentro) q = q.dentro
      const i = q.kind === 'split' && q.dir === 'col' ? q.parts.findIndex((p) => findNode(p, id)) : -1, caja = r.cuerpo ? d.cuerpos!.find((c) => c.id === r.cuerpo)?.n ?? 'otra caja' : '', nombre = (x.acc && accDe(x.acc.k)?.nombre) || x.name
      return [{ que: nombre, y: x.y, donde: [i >= 0 && `la columna ${i + 1}`, caja && `${i >= 0 ? 'de ' : ''}${caja}`].filter(Boolean).join(' ') || 'la caja principal', tapado: false }]
    })
    return { d, lista, accs, cols: JSON.stringify(bs.map((r) => [r.cuerpo, cols(r.root)])), mide: JSON.stringify([s.values, altosDe(s).total]) }
  }), out: string[] = []
  // Con otras columnas los números ya no dicen lo mismo: de eso avisan las piezas que cambian.
  if (a.cols === b.cols) for (const [que, uno, varios] of [['cajon', 'Cajón', 'cajones'], ['puerta', 'Puerta', 'puertas'], ['repisa', 'Repisa', 'repisas'], ['tubo', 'Tubo', 'tubos'], ...[...new Set(a.accs.map((x) => x.que))].map((q) => [q, q, `de ${q.toLowerCase()}`] as const)] as [string, string, string][]) {
    const n = (l: { que: string; donde: string; tapado: boolean }[]) => l.filter((x) => x.que === que).reduce((m, x) => { const k = `${x.donde}${x.tapado ? ', atrás de la puerta' : ''}`; return m.set(k, (m.get(k) ?? 0) + 1) }, new Map<string, number>()), p = n([...a.lista, ...a.accs]), q = n([...b.lista, ...b.accs])
    const dif = (x: Map<string, number>, y: Map<string, number>) => [...x].map(([k, c]) => ({ k, n: c - (y.get(k) ?? 0) })).filter((z) => z.n > 0), salen = dif(p, q), llegan = dif(q, p), suma = (l: { n: number }[]) => l.reduce((t, x) => t + x.n, 0)
    if (suma(salen) !== suma(llegan)) continue
    for (const l of llegan) for (const s of salen) { const c = Math.min(l.n, s.n); if (!c) continue; l.n -= c; s.n -= c; out.push(`${c > 1 ? `${c} ${varios}: pasaron` : `${uno}: pasó`} de ${s.k} a ${l.k}`) }
  }
  // Lo mismo en la misma columna, pero en otro orden de arriba hacia abajo.
  const orden = (l: typeof a.lista) => { const m = new Map<string, string[]>(); for (const x of [...l].filter((y) => !y.tapado && y.que !== 'puerta').sort((x, y) => y.y - x.y)) { const o = m.get(x.donde) ?? []; if (o[o.length - 1] !== x.que) o.push(x.que); m.set(x.donde, o) } return m }, veces = (l: typeof a.lista, d: string) => l.filter((x) => x.donde === d).map((x) => x.que).sort().join()
  if (a.cols === b.cols && a.mide === b.mide) for (const [d, o] of orden(a.lista)) if (veces(a.lista, d) === veces(b.lista, d) && o.join() !== orden(b.lista).get(d)?.join()) out.push(`Cambió el orden de lo que lleva ${d}`)
  if (a.mide === b.mide) for (const [x, y] of [[a.d.cuerpos, b.d.cuerpos], [a.d.libres, b.d.libres]] as const) for (const c of x ?? []) { const z = y?.find((w) => w.id === c.id); if (z && [c.x - z.x, c.y - z.y, c.z - z.z].some((v) => Math.abs(v) >= 5)) out.push(`${c.n ?? 'Una pieza suelta'}: cambió de lugar`) }
  return out
}
