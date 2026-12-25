// Tomar algo del mueble y soltarlo en otro lado: un cajón o todos, las puertas, una repisa, un tubo, lo que lleva un espacio, una columna o un
// nivel, una pieza suelta. Puro: cada lugar trae el mueble como quedaría, ya probado con `acomodoDe`; lo que no cabe no se ofrece y dice por
// qué. Las medidas van en mm y en las coordenadas del acomodo (con patas).
import { acomodoDe, altosDe, type BaseState } from './bases'
import { ALTO_TUBO, alturasRepisa, alturasTubo, ESPACIO_MIN, findNode, gruesoRepisa, internos, leaf, parentOf, puertasDe, seEnciman, split, tubosDe, type Box, type BoxRef, type Design, type DesignLayout, type DNode, type Leaf, type Region, type Split } from './design'
import { alDia, type Holgura } from './designEdit'

/** Qué se toma. `pieza`: un cajón, una repisa, un tubo o una pieza suelta (de una puerta, todas las de su espacio); `cajones`: el grupo completo; `espacio`: todo lo que lleva; `parte`: la columna o el nivel con su medida; `cuerpo`: otra caja del mueble. */
export type Toma = { t: 'pieza'; ref: BoxRef } | { t: 'cajones' | 'espacio' | 'parte'; id: string; cuerpo?: string } | { t: 'cuerpo'; id: string }
export type Zona = { x: number; y: number; w: number; h: number }
export type Caja3D = Zona & { z: number; d: number }
export type LugarMover = {
  id: string; /** Corto, para enseñarlo mientras se arrastra. */ label: string
  /** Donde quedaría: lo que se ilumina. */ caja: Caja3D
  /** Dónde hay que tener el dedo para que sea este (ver `lugarEn`). */ zonas: Zona[]
  /** Va atrás de unas puertas. */ adentro?: true
  /** De qué altura a qué altura puede ir ahí (repisas: su cara de abajo): con `punto.y` en `mueve` queda fija a esa altura. */ rango?: [number, number]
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
const vacio = (n: DNode): boolean => n.kind === 'leaf' && n.fill === 'abierto' && !n.dentro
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
/** Todo listo para mover: sin lo que un diseño viejo guardaba y no se armaba, y con un espacio vacío atrás de las puertas que no llevan nada. */
const prepara = (n: DNode, v2: boolean, tapado = false): DNode => {
  if (n.kind === 'split') return { ...n, parts: n.parts.map((p) => prepara(p, v2, tapado)) }
  if (tapado && ((n.fill === 'cajones' && !n.interno) || puertasDe(n))) return { ...leaf(), id: n.id }
  // Un diseño viejo no hacía caso de lo nuevo (vidrio, corredizas, tubos a su altura): que no aparezca al moverle algo.
  const viejo = ({ vidrio: _v, corrediza: _c, abatible: _a, pos, ...y }: Leaf): Leaf => ({ ...y, ...(puertasDe(n) || tubosDe(n) ? { n: 0 } : pos && { pos }) }), x = v2 ? n : viejo(n)
  return puertasDe(x) ? { ...x, dentro: x.dentro ? prepara(x.dentro, v2, true) : { ...leaf(), id: `${x.id}~` } } : x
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
const zonaDe = (hs: Hoja[], cuerpo: string | undefined, n: DNode): Zona | undefined => { const z = hs.filter((h) => h.cuerpo === cuerpo && findNode(n, h.n.id)).map((h) => h.r); return z.length ? junta(z) : undefined }

// ── Quitar y juntar ─────────────────────────────────────────────────────────────────────────────────────────────────
/** Sube o baja lo que tiene su altura fija, para que no se mueva cuando cambia el piso de su espacio. */
const corre = (n: DNode, dy: number): DNode => (n.kind === 'leaf' && n.pos ? { ...n, pos: n.pos.map((p) => (p == null ? null : r1(p + dy))) } : n)
/** El grupo ya sin ese espacio, que estaba vacío: lo de junto crece. */
function sinParte(p: Split, i: number, sz: number[], esp: number): DNode {
  const hueco = sz[i] + esp, crece = i > 0 && (p.sizes[i - 1] == null || p.sizes[i + 1] !== null || i === p.parts.length - 1) ? i - 1 : i + 1, f = lista(p.sizes, p.parts.length)
  const parts = p.parts.map((x, k) => (k === crece && p.dir === 'row' && crece < i ? corre(x, hueco) : x)).filter((_, k) => k !== i)
  if (parts.length === 1) return parts[0]
  const sizes = f.map((x, k) => (k === crece ? (x == null || f[i] == null ? null : r1(x + hueco)) : x)).filter((_, k) => k !== i), { hecho: _h, ...r } = p
  return { ...r, parts, sizes }
}
/** Se fue lo que llevaba ese espacio: queda abierto y, si se había partido solo para eso, se vuelve a juntar como estaba. */
function vacia(b: Bosque, cuerpo: string | undefined, id: string, L: DesignLayout, esp: number): Bosque {
  const p = padre(b, cuerpo, id), v = en(b, cuerpo, id, () => ({ ...leaf(), id })), sz = p && L.splits[p.id]
  if (p?.hecho?.id !== id || !sz) return v
  const i = p.parts.findIndex((x) => x.id === id), otras = p.parts.filter((_, k) => k !== i)
  if (p.hecho.tablas) {
    if (!otras.every((x) => vacio(x) || (x.kind === 'leaf' && x.fill === 'repisas' && !x.vidrio))) return v
    // Sus tablas vuelven a ser repisas, a la altura donde están; si quedaron parejas, se reparten solas.
    const pos: number[] = []
    let y = 0
    for (let k = p.parts.length - 1; k >= 0; k--) { const x = p.parts[k] as Leaf; if (k !== i && x.fill === 'repisas') pos.push(...alturasRepisa(x, sz[k], esp).map((q) => r1(y + q))); y += sz[k]; if (k) { pos.push(r1(y)); y += esp } }
    const nueva: Leaf = { ...leaf('repisas', pos.length), id: otras[0].id }, parejas = alturasRepisa(nueva, y, esp).every((q, k) => Math.abs(q - pos[k]) < 1)
    return en(b, cuerpo, p.id, () => (parejas ? nueva : { ...nueva, pos }))
  }
  const [a, c] = otras
  if (otras.length === 2 && a.kind === 'leaf' && c.kind === 'leaf' && a.fill === 'repisas' && c.fill === 'repisas' && !a.vidrio === !c.vidrio) {
    const dy = sz[1] + sz[2] + 2 * esp
    return en(b, cuerpo, p.id, () => con({ ...a, n: cuantos(a) + cuantos(c) }, { pos: [...lista(c.pos, cuantos(c)), ...lista(a.pos, cuantos(a)).map((x) => (x == null ? null : r1(x + dy)))] }))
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
type Queda = { b: Bosque; sel: Toma; avisos?: string[] } | { s: BaseState; sel: Toma } | { no: string }
type Cand = { id: string; label: string; zonas: Zona[]; adentro?: boolean; rango?: [number, number]; /** Se prueban en orden: el primero que cabe. */ intentos: ((p?: Punto) => Queda)[] }
type Cuenta = { lugares: LugarMover[]; no: NoCabe[]; cands: Cand[]; razon?: string; prueba: (c: Cand, p?: Punto) => { q: LugarMover } | { razon: string } }
const NOMBRE_NO = 'Esa pieza va fija en el mueble: tócala para cambiar sus medidas.'
const IGUAL = 'Queda igual que como está.'
const pieza = (cuerpo: string | undefined, node: string, part: BoxRef['part'], i = 0): Toma => ({ t: 'pieza', ref: { node, part, i, ...(cuerpo && { cuerpo }) } })
const conCuerpo = (cuerpo?: string) => (cuerpo ? { cuerpo } : {})
const suya = (b: Box, t: Toma): boolean => (t.t === 'cuerpo' ? b.ref?.cuerpo === t.id : t.t === 'pieza' ? b.ref?.part === t.ref.part && b.ref.node === t.ref.node && b.ref.cuerpo === t.ref.cuerpo && (t.ref.part === 'libre' || t.ref.part === 'puerta' || (b.ref.i ?? 0) === (t.ref.i ?? 0)) : t.t === 'cajones' && b.ref?.part === 'cajon' && b.ref.node === t.id && b.ref.cuerpo === t.cuerpo)
/** Los grupos que se partieron solo para unos cajones: sus tablas van y vienen con ellos. */
const hechos = (n: DNode): string[] => (n.kind === 'split' ? [...(n.hecho && !n.hecho.tablas ? [n.id] : []), ...n.parts.flatMap(hechos)] : n.dentro ? hechos(n.dentro) : [])
/** Cuántos cajones, puertas, tubos y repisas (también las fijas) lleva: al mover no se pierde nada. */
export function cuantasPiezas(s: BaseState, L: DesignLayout = acomodoDe(s)): { cajones: number; puertas: number; tubos: number; repisas: number } {
  const suyos = new Set(bosque(alDia(s)).flatMap((r) => hechos(r.root))), n = (...p: BoxRef['part'][]) => L.boxes.filter((b) => p.includes(b.ref!.part) && !(b.ref!.part === 'repisa_fija' && suyos.has(b.ref!.node!))).length
  return { cajones: n('cajon'), puertas: n('puerta'), tubos: n('tubo'), repisas: n('repisa', 'repisa_fija') }
}
const huella = (L: DesignLayout) => JSON.stringify(L.boxes.map((b) => [b.name, b.hinge ?? '', ...[b.x, b.y, b.z, b.w, b.h, b.d].map((v) => Math.round(v))].join(' ')).sort())

function calcula(s: BaseState, t: Toma, holg?: Holgura): Cuenta {
  const cfg = typeof holg === 'number' ? { holgCajon: holg } : holg, e = s.opts.esp || 15, L0 = acomodoDe(s, cfg), d = alDia(s), b0 = bosque(d), D = s.values.fondo || 500
  const cuenta0 = cuantasPiezas(s, L0), huella0 = huella(L0), cands: Cand[] = []
  const cuerpo = t.t === 'pieza' ? t.ref.cuerpo : t.t === 'cuerpo' ? t.id : t.cuerpo, varios = !d.sinCaja && !!d.cuerpos?.length || (d.cuerpos?.length ?? 0) > 1
  const cajaDe = (L: DesignLayout, b: Bosque | undefined, sel: Toma): Caja3D | undefined => {
    const bs = L.boxes.filter((x) => suya(x, sel))
    if (bs.length) { const z = Math.min(...bs.map((x) => x.z)); return { ...junta(bs), z, d: Math.max(...bs.map((x) => x.z + x.d)) - z } }
    const n = b && (sel.t === 'espacio' || sel.t === 'parte') ? nodo(b, sel.cuerpo, sel.id) : undefined, z = n && zonaDe(hojas(b!, L), (sel as { cuerpo?: string }).cuerpo, n), c = d.cuerpos?.find((x) => x.id === (sel as { cuerpo?: string }).cuerpo)
    return z && { ...z, z: c?.z ?? 0, d: c?.d ?? D }
  }
  const prueba: Cuenta['prueba'] = (c, p) => {
    let razon = ''
    for (const f of c.intentos) {
      const q = f(p)
      if ('no' in q) { razon ||= q.no; continue }
      const base = 'b' in q ? arma(s, q.b) : q.s, L = acomodoDe(base, cfg)
      if (L.faltas.length ? !(L0.faltas.length >= L.faltas.length) : !L.ok && L0.ok) { razon ||= L.faltas.map((x) => x.texto).join(' ') || 'Así no se puede armar.'; continue }
      const n = cuantasPiezas(base, L), caja = cajaDe(L, 'b' in q ? q.b : undefined, q.sel)
      if (n.cajones !== cuenta0.cajones || n.puertas !== cuenta0.puertas || n.tubos !== cuenta0.tubos || n.repisas < cuenta0.repisas || !caja) { razon ||= 'Ahí se perdería una pieza.'; continue }
      if (!c.rango && huella(L) === huella0) return { razon: IGUAL }
      return { q: { id: c.id, label: c.label, caja, zonas: c.zonas, ...(c.adentro && { adentro: true as const }), ...(c.rango && { rango: c.rango }), base, avisos: ('avisos' in q && q.avisos) || [], sel: q.sel } }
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
    let r = raiz(b0, h.cuerpo)
    while (r?.kind === 'leaf' && r.dentro) r = r.dentro
    const k = r?.kind === 'split' && r.dir === 'col' ? r.parts.findIndex((p) => findNode(p, h.id)) : -1
    return [que, k >= 0 && `columna ${k + 1}`, varios && (h.cuerpo ? d.cuerpos!.find((c) => c.id === h.cuerpo)?.n ?? 'otra caja' : 'la principal'), h.adentro && 'atrás de la puerta'].filter(Boolean).join(' · ')
  }
  const clave = (h: Hoja, x: string | number) => `${h.cuerpo ?? ''}|${h.n.id}|${x}`
  const pon = (h: Hoja, x: string | number, que: string, zonas: Zona[], intentos: Cand['intentos'], rango?: [number, number]) => { cands.push({ id: clave(h, x), label: donde(que, { cuerpo: h.cuerpo, id: h.n.id, adentro: h.adentro }), zonas, intentos, ...(h.adentro && { adentro: true }), ...(rango && rango[1] >= rango[0] && { rango }) }) }
  const noVa = (h: Hoja, razon: string) => pon(h, 'no', 'Aquí no', [h.r], [() => ({ no: razon })])
  const pisos = (r: Zona, de: number, a: number): Zona => ({ x: r.x, w: r.w, y: r.y + de, h: a - de })

  // ── Lo suelto: se corre hasta topar con lo que tiene junto, de un lado a otro y de abajo hacia arriba.
  if (t.t === 'cuerpo' || (t.t === 'pieza' && t.ref.part === 'libre')) {
    const id = t.t === 'cuerpo' ? t.id : t.ref.node!, mias = L0.boxes.filter((x) => suya(x, t)), otras = L0.boxes.filter((x) => !suya(x, t) && x.role !== 'fondo')
    if (!mias.length) return fin('Esa pieza ya no está en el mueble.')
    const yo = cajaDe(L0, undefined, t)!, patas = Math.round(L0.boxes.find((x) => x.ref?.part === 'pata')?.h ?? 0), piso = { x: 0, y: patas, z: 0 }, tope = { x: s.values.ancho, y: patas + s.values.alto, z: D }, largo = { x: 'w', y: 'h', z: 'd' } as const
    const a = (dx: number, dy: number, dz = 0): Queda => {
      const m = <T extends { x: number; y: number; z: number; ancla?: Partial<Record<'x' | 'y' | 'z', string>> }>(o: T): T => {
        const r = { ...o, x: r1(o.x + dx), y: r1(o.y + dy), z: r1(o.z + dz) }, dif = { x: dx, y: dy, z: dz }
        // Ya no va pegada donde iba; si se estira o va en proporción, eso sigue.
        if (o.ancla) { const n = Object.fromEntries(Object.entries(o.ancla).filter(([k, v]) => !dif[k as 'x'] || v === 'e' || v === 'p')); delete r.ancla; if (Object.keys(n).length) r.ancla = n }
        return r
      }
      return { s: { ...s, design: { ...d, v: 2, ...(t.t === 'cuerpo' ? { cuerpos: d.cuerpos!.map((c) => (c.id === id ? m(c) : c)) } : { libres: d.libres!.map((p) => (p.id === id ? m(p) : p)) }) } }, sel: t }
    }
    const choca = (dx: number, dy: number) => mias.some((m) => otras.some((o) => seEnciman({ ...m, x: m.x + dx, y: m.y + dy }, o)))
    const imanes: Record<'x' | 'y' | 'z', number[]> = { x: [], y: [], z: [] }
    for (const k of ['x', 'y'] as const) {
      const l = largo[k], fin1 = tope[k] - yo[l], pega = otras.filter((o) => o.z < yo.z + yo.d && o.z + o.d > yo.z).flatMap((o) => mias.flatMap((m) => [o[k] + o[l], o[k] - m[l]].map((v) => v - m[k] + yo[k])))
      imanes[k] = [piso[k], fin1, ...pega]
      const van = [...new Set([piso[k], (piso[k] + fin1) / 2, fin1, ...pega].map(r1))].filter((v) => v >= piso[k] - 0.4 && v <= fin1 + 0.4 && Math.abs(v - yo[k]) >= 5 && !choca(k === 'x' ? v - yo.x : 0, k === 'y' ? v - yo.y : 0)).sort((p, q) => Math.abs(p - yo[k]) - Math.abs(q - yo[k])).slice(0, 12)
      for (const v of van) cands.push({ id: `${k}|${v}`, label: k === 'x' ? `A ${cm(v)} de la izquierda` : `A ${cm(v)} del piso`, zonas: [{ ...yo, [k]: v }], intentos: [() => (k === 'x' ? a(v - yo.x, 0) : a(0, v - yo.y))] })
    }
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

  const id0 = t.t === 'pieza' ? t.ref.node ?? '' : t.id, i0 = t.t === 'pieza' ? t.ref.i ?? 0 : 0, n0 = nodo(b0, cuerpo, id0)
  // ── Todo lo que lleva un espacio: se cambia por lo que lleva el otro.
  const cambiaCon = (n: Leaf, solo?: (h: Hoja) => boolean) => {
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
        const va = segun(limpia(n), h.adentro), sel: Toma = { ...t, id: n.id, ...conCuerpo(h.cuerpo) } as Toma
        if (!h.cuerpo) delete (sel as { cuerpo?: string }).cuerpo
        const avisos = suelta ? ['Se soltaron sus medidas fijas para que cupiera.'] : []
        const hueco = '?'
        // El espacio que deja estrena id: el suyo se va con lo que lleva.
        if (vacio(h.n)) return { b: en(en(vacia(b0, cuerpo, n.id, L0, e), cuerpo, n.id, () => leaf()), h.cuerpo, h.n.id, () => va), sel, avisos }
        return { b: en(en(en(b0, cuerpo, n.id, () => ({ ...leaf(), id: hueco })), h.cuerpo, h.n.id, () => va), cuerpo, hueco, () => segun(limpia(h.n), yo.adentro)), sel, avisos }
      }
      pon(h, 'todo', vacio(h.n) ? 'Todo aquí' : 'Cambiar uno por otro', [h.r], [hace(false), hace(true)])
    }
  }
  if (t.t === 'espacio') {
    if (n0?.kind !== 'leaf' || vacio(n0)) return fin('Ese espacio está vacío.')
    cambiaCon(n0)
    return fin()
  }

  // ── Las puertas: se van a tapar otro espacio (o un grupo completo) y lo de atrás se queda en su lugar.
  if (t.t === 'pieza' && t.ref.part === 'puerta') {
    if (n0?.kind !== 'leaf' || !puertasDe(n0)) return fin('Esa puerta ya no está en el mueble.')
    const { dentro: _d, ...hoja0 } = n0, deja = (n: Leaf): DNode => externos({ ...(n.dentro ?? leaf()), id: n.id }), b1 = en(b0, cuerpo, id0, (x) => deja(x as Leaf)), L1 = acomodoDe(arma(s, b1), cfg), hs = hojas(b1, L1)
    const tapa = (n: DNode, con: Omit<Leaf, 'dentro'>): Leaf => ({ ...con, id: n.id, ...(!vacio(n) && { dentro: internos({ ...n, id: leaf().id }) }) })
    const ve = (n: DNode, c?: string) => {
      const z = zonaDe(hs, c, n), propia = c === cuerpo && n.id === id0
      if (!z) return
      const cd = (que: string, f: () => Queda) => cands.push({ id: `${c ?? ''}|${n.id}|puertas`, label: donde(que, { cuerpo: c, id: n.id }), zonas: [z], intentos: [f] })
      if (n.kind === 'leaf' && puertasDe(n)) {
        const { dentro, ...suyas } = n
        cd('Cambiar unas por otras', () => ({ b: en(en(b1, c, n.id, () => ({ ...hoja0, id: n.id, ...(dentro && { dentro }) })), cuerpo, id0, (x) => tapa(x, suyas)), sel: pieza(c, n.id, 'puerta') }))
        return
      }
      if (!propia && !conPuertas(n)) cd(n.kind === 'split' ? 'Tapar todo el grupo' : 'Tapar este espacio', () => ({ b: en(b1, c, n.id, (x) => tapa(x, hoja0)), sel: pieza(c, n.id, 'puerta') }))
      if (n.kind === 'split') n.parts.forEach((p) => ve(p, c))
    }
    b1.forEach((r) => ve(r.root, r.cuerpo))
    return fin()
  }

  // ── Una repisa: a otra altura o a otro espacio. La tabla que divide un espacio vacío cuenta como repisa.
  if (t.t === 'pieza' && (t.ref.part === 'repisa' || t.ref.part === 'repisa_fija')) {
    let b1: Bosque, vidrio = false, fija: number | null = null
    if (n0?.kind === 'split') {
      const [a, c] = [n0.parts[i0], n0.parts[i0 + 1]], sz = L0.splits[n0.id], libre = (x?: DNode) => x?.kind === 'leaf' && x.fill !== 'cajones' && !puertasDe(x) && !x.vidrio
      if (n0.maletero && i0 === 0) return fin('Es la del maletero: arrástrala para subirla o bájala, o quítala en «Todo el mueble».')
      const k = c && vacio(c) && libre(a) ? i0 + 1 : a && vacio(a) && libre(c) ? i0 : -1
      if (k < 0 || !sz) return fin('Esa tabla divide dos espacios con cosas: arrástrala para subirla o bajarla.')
      // Se junta el vacío con el del otro lado de la tabla; las repisas que había ahí y los otros espacios no se mueven.
      const j = k === i0 ? i0 + 1 : i0, f = lista(n0.sizes, n0.parts.length), quieta = (x: DNode): DNode => (x.kind === 'leaf' && x.fill === 'repisas' ? { ...x, pos: alturasRepisa(x, sz[j], gruesoRepisa(x, e)).map(r1) } : x), parts = n0.parts.map((x, q) => (q === j ? corre(quieta(x), j < k ? sz[k] + e : 0) : x)).filter((_, q) => q !== k), { hecho: _h, ...r } = n0
      const sizes = f.map((x, q) => (q === j ? (f.some((y, z) => y == null && z !== j && z !== k) ? r1(sz[j] + sz[k] + e) : null) : x)).filter((_, q) => q !== k)
      b1 = en(b0, cuerpo, id0, () => (parts.length === 1 ? parts[0] : { ...r, parts, sizes }))
    } else if (n0?.kind === 'leaf' && n0.fill === 'repisas') {
      const k = cuantos(n0), l = lista(n0.pos, k)
      vidrio = !!n0.vidrio; fija = l[i0]
      b1 = k < 2 ? en(b0, cuerpo, id0, () => ({ ...leaf(), id: id0 })) : en(b0, cuerpo, id0, () => con({ ...n0, n: k - 1 }, { pos: l.filter((_, q) => q !== i0) }))
    } else return fin(NOMBRE_NO)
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
          return { b: en(b1, h.cuerpo, n.id, () => x), sel: pieza(h.cuerpo, x.id, 'repisa_fija') }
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
        const mete = (p?: Punto): Queda => { const y = p?.y != null ? Math.max(min, Math.min(max, Math.round((p.y - r.y) / 10) * 10)) : fija != null && fija >= min && fija <= max ? fija : null; return { b: en(b1, h.cuerpo, n.id, () => ({ ...con({ ...leaf('repisas', hay + 1), id: n.id }, { pos: [...pos.slice(0, j), y, ...pos.slice(j)] }), ...(vidrio && { vidrio: true as const }) })), sel: pieza(h.cuerpo, n.id, 'repisa', j) } }
        pon(h, j, hay ? `Repisa ${j + 1} de ${hay + 1}` : 'Repisa aquí', [pisos(r, j ? ys[j - 1] : 0, ys[j] ?? r.h)], [mete], [r.y + min, r.y + max])
      }
    }
    return fin()
  }

  // ── Un tubo: a otra altura, a un espacio abierto, con otros tubos o entre dos repisas.
  if (t.t === 'pieza' && t.ref.part === 'tubo') {
    if (n0?.kind !== 'leaf' || !tubosDe(n0)) return fin('Ese tubo ya no está en el mueble.')
    const k = tubosDe(n0), l = lista(n0.pos, k), fija = l[i0], tubos = (n: number, id: string, pos: (number | null)[]): Leaf => con({ ...leaf(n < 2 ? 'tubo' : 'tubo2', n > 2 ? n : 0), id }, { pos })
    const b1 = k < 2 ? vacia(b0, cuerpo, id0, L0, e) : en(b0, cuerpo, id0, () => tubos(k - 1, id0, l.filter((_, q) => q !== i0))), L1 = acomodoDe(arma(s, b1), cfg)
    for (const h of hojas(b1, L1)) {
      const { n, r } = h
      if (puertasDe(n)) continue
      if (n.fill === 'cajones') { noVa(h, 'Ahí van cajones: pon el tubo en otro espacio.'); continue }
      if (r.h < 120) { noVa(h, `En ${cm(r.h)} de alto no cabe el tubo.`); continue }
      if (n.fill === 'repisas') {
        if (n.vidrio) { noVa(h, 'El tubo no va entre repisas de vidrio.'); continue }
        const q = cuantos(n), ys = alturasRepisa(n, r.h, e)
        for (let j = 0; j <= q; j++) {
          const y0 = j ? ys[j - 1] + e : 0, y1 = ys[j] ?? r.h, pos = lista(n.pos, q), x = leaf('tubo')
          // Las dos repisas de junto quedan fijas y el tubo va en medio.
          const otras = (de: number, a: number, dy: number, id: string): Leaf => (a > de ? con({ ...leaf('repisas', a - de), id }, { pos: pos.slice(de, a).map((p) => (p == null ? null : r1(p - dy))) }) : { ...leaf(), id })
          const partes: DNode[] = [...(j < q ? [otras(j + 1, q, y1 + e, n.id)] : []), x, ...(j ? [otras(0, j - 1, 0, j < q ? leaf().id : n.id)] : [])], sizes = [...(j < q ? [null] : []), j < q ? r1(y1 - y0) : null, ...(j ? [r1(ys[j - 1])] : [])]
          pon(h, j, j === 0 ? 'Abajo de las repisas' : j === q ? 'Arriba de las repisas' : 'Entre repisas', [pisos(r, y0, y1)], [() => (y1 - y0 < 200 ? { no: `Entre repisas quedan ${cm(y1 - y0)}: no hay lugar para colgar.` } : { b: en(b1, h.cuerpo, n.id, () => ({ ...split('row', partes, sizes), hecho: { id: x.id, tablas: true } })), sel: pieza(h.cuerpo, x.id, 'tubo') })])
        }
        continue
      }
      const hay = tubosDe(n), ys = alturasTubo(n, r.h), pos = lista(n.pos, hay)
      for (let j = 0; j <= hay; j++) {
        const max = Math.floor((j ? ys[j - 1] : r.h) - ALTO_TUBO), min = Math.ceil(ys[j] == null ? 0 : ys[j] + ALTO_TUBO)
        const mete = (p?: Punto): Queda => { const y = p?.y != null ? Math.max(min, Math.min(max, Math.round((p.y - r.y) / 10) * 10)) : fija != null && fija >= min && fija <= max ? fija : null; return { b: en(b1, h.cuerpo, n.id, () => tubos(hay + 1, n.id, [...pos.slice(0, j), y, ...pos.slice(j)])), sel: pieza(h.cuerpo, n.id, 'tubo', j) } }
        pon(h, j, hay ? `Tubo ${j + 1} de ${hay + 1}` : 'Tubo aquí', [pisos(r, ys[j] ?? 0, j ? ys[j - 1] : r.h)], [mete], [r.y + min, r.y + max])
      }
    }
    return fin()
  }

  // ── Un cajón, o todos los de su espacio.
  if ((t.t === 'pieza' && t.ref.part === 'cajon') || t.t === 'cajones') {
    const todos = t.t === 'cajones', frentes = L0.boxes.filter((x) => x.ref?.part === 'cajon' && x.ref.node === id0 && x.ref.cuerpo === cuerpo)
    if (n0?.kind !== 'leaf' || n0.fill !== 'cajones' || !frentes.length) return fin('Ese cajón ya no está en el mueble.')
    const k0 = cuantos(n0), l0 = lista(n0.altos, k0), uno = todos ? undefined : frentes.find((x) => (x.ref!.i ?? 0) === i0)
    if (!todos && !uno) return fin('Ese cajón ya no está en el mueble.')
    const alto = todos ? junta(frentes).h : uno!.h, solo = todos || k0 < 2, q = todos ? k0 : 1
    // Lo que se lleva: su alto si estaba fijo, para volver a ponérselo en otro grupo.
    const X = (): Leaf => con({ ...leaf('cajones', q) }, { altos: todos ? l0 : [l0[i0]] })
    let b1 = solo ? vacia(b0, cuerpo, id0, L0, e) : en(b0, cuerpo, id0, () => con({ ...n0, n: k0 - 1 }, { altos: l0.filter((_, j) => j !== i0) }))
    if (!solo) b1 = estiraHecho(b1, cuerpo, id0, -(alto + 3)) ?? b1
    const L1 = acomodoDe(arma(s, b1), cfg), hs = hojas(b1, L1), sel = (h: Hoja, id: string, i = 0): Toma => (todos ? { t: 'cajones', id, ...conCuerpo(h.cuerpo) } : pieza(h.cuerpo, id, 'cajon', i)), que = todos && q > 1 ? 'Los cajones' : 'El cajón'
    /** Parte el espacio para ellos: del alto que traen (`H`, su frente) y lo demás sigue como estaba. `j` = cuántas repisas quedan abajo; en lo abierto y con tubo, 0 = abajo y 1 = arriba. */
    const parte = (h: Hoja, j: number, H: number) => (): Queda => {
      const x = segun(X(), h.adentro) as Leaf, { n, r } = h, reps = n.fill === 'repisas' ? cuantos(n) : 0, medio = reps > 0 && j > 0 && j < reps, arriba = reps ? j === reps : j === 1
      const pos = lista(n.pos, reps), arma1 = (a: number): DNode | string => {
        const resto = r.h - a - (medio ? 2 : 1) * e
        if (resto < (tubosDe(n) ? 200 : medio ? 2 * ESPACIO_MIN : ESPACIO_MIN)) return tubosDe(n) ? `Con ${que.toLowerCase()} ya no queda lugar para colgar en el tubo.` : `${que} de ${cm(H)} no ${todos && q > 1 ? 'caben' : 'cabe'}: ese espacio mide ${cm(r.h)} de alto.`
        const hecho = { id: x.id }
        if (!medio) return { ...split('row', arriba ? [x, n] : [corre(n, -(a + e)), x], arriba ? [a, null] : [null, a]), hecho }
        // Entre dos repisas: lo que queda se parte según cuántas van abajo y cuántas arriba, sin mover las que tienen su altura fija.
        const g = gruesoRepisa(n, e), min = pos[j - 1] != null ? pos[j - 1]! + g : 0, max = pos[j] != null ? pos[j]! - a - 2 * e : Infinity, abajo = Math.round(Math.max(min, Math.min(max, (resto * (j + 1)) / (reps + 2))))
        return { ...split('row', [con({ ...n, n: reps - j }, { pos: pos.slice(j).map((p) => (p == null ? null : r1(p - abajo - a - 2 * e))) }), x, con({ ...n, id: leaf().id, n: j }, { pos: pos.slice(0, j) })], [null, a, abajo]), hecho }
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
    const lleno = (h: Hoja, suelta = false) => (): Queda => (suelta && !X().altos ? { no: '' } : { b: en(b1, h.cuerpo, h.n.id, () => ({ ...(segun(suelta ? con(X(), {}) : X(), h.adentro) as Leaf), id: h.n.id })), sel: sel(h, h.n.id), avisos: suelta ? ['Se soltaron sus medidas fijas para que cupiera.'] : [] })
    const menos = todos ? [] : [200, 150].filter((x) => x < alto - 5)
    for (const h of hs) {
      const { n, r } = h, propio = h.cuerpo === cuerpo && n.id === id0
      if (puertasDe(n)) continue
      if (n.fill === 'cajones') {
        if (todos) continue
        const k = cuantos(n), l = lista(n.altos, k), nuevos = L1.boxes.filter((x) => x.ref?.part === 'cajon' && x.ref.node === n.id && x.ref.cuerpo === h.cuerpo), medio = nuevos.reduce((a, x) => a + x.h, 0) / k, p = padre(b1, h.cuerpo, n.id), crece = !!estiraHecho(b1, h.cuerpo, n.id, 0)
        const mete = (j: number, v: number | null, mas: number) => (): Queda => {
          const b = en(b1, h.cuerpo, n.id, () => con({ ...n, n: k + 1 }, { altos: [...l.slice(0, j), v, ...l.slice(j)] }))
          return { b: mas ? estiraHecho(b, h.cuerpo, n.id, mas)! : b, sel: sel(h, n.id, j), avisos: v == null && l0[i0] != null ? ['Se soltó su alto fijo para que cupiera.'] : [] }
        }
        for (let j = 0; j <= k; j++) {
          const v = l0[i0], zonas = [pisos(r, (r.h * j) / (k + 1), (r.h * (j + 1)) / (k + 1))]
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
        const llena = todos || propio || r.h <= 600, corte = llena ? r.h / 3 : r.h / 2
        if (!de(i + 1)) pon(h, 0, 'Abajo', [pisos(r, 0, corte)], [parte(h, 0, alto)])
        if (!de(i - 1)) pon(h, 1, 'Arriba', [pisos(r, r.h - corte, r.h)], [parte(h, 1, alto)])
        if (llena) pon(h, 'todo', 'Todo este espacio', [pisos(r, corte, r.h - corte)], [lleno(h), lleno(h, true)])
        continue
      }
      const ys = reps ? alturasRepisa(n, r.h, gruesoRepisa(n, e)) : [r.h / 2], ult = reps || 1
      for (let j = 0; j <= ult; j++) pon(h, j, j === 0 ? 'Abajo' : j === ult ? 'Arriba' : 'Entre repisas', [pisos(r, j ? ys[j - 1] : 0, ys[j] ?? r.h)], [alto, ...menos].map((H) => parte(h, j, H)))
    }
    if (todos) cambiaCon(n0, (h) => h.n.fill === 'cajones')
    return fin()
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
  const n = id ? nodo(b, cuerpo, id) : undefined, LABEL: Partial<Record<BoxRef['part'], string>> = { cajon: 'Este cajón', repisa: 'Esta repisa', repisa_fija: 'Esta tabla', tubo: 'Este tubo', puerta: n?.kind === 'leaf' && puertasDe(n) > 1 ? 'Las puertas' : 'La puerta', libre: 'Esta pieza' }
  if (ref && LABEL[ref.part]) out.push({ t: { t: 'pieza', ref }, label: LABEL[ref.part]! })
  if (n?.kind === 'leaf' && !vacio(n)) {
    if (n.fill === 'cajones') { if (cuantos(n) > 1 || !ref) out.push({ t: { t: 'cajones', id: n.id, ...c }, label: cuantos(n) > 1 ? `Los ${cuantos(n)} cajones` : 'El cajón' }) }
    out.push({ t: { t: 'espacio', id: n.id, ...c }, label: 'Todo el espacio' })
  }
  for (let cur = n?.kind === 'leaf' ? n.id : undefined; cur;) {
    const p = padre(b, cuerpo, cur)
    if (p) { if (!(p.maletero && p.parts[0].id === cur)) out.push({ t: { t: 'parte', id: cur, ...c }, label: p.dir === 'col' ? 'Toda la columna' : 'Todo el nivel' }); cur = p.id } else cur = dueno(raiz(b, cuerpo)!, cur)
  }
  if (cuerpo) out.push({ t: { t: 'cuerpo', id: cuerpo }, label: `Toda ${alDia(base).cuerpos?.find((q) => q.id === cuerpo)?.n ?? 'la caja'}` })
  return out
}
/** Las cajas de lo que se tomó: lo que se levanta y se ve seguir al dedo. */
export function cajasDe(base: BaseState, t: Toma, L: DesignLayout): Box[] {
  const n = t.t === 'espacio' || t.t === 'parte' ? nodo(bosque(alDia(base)), t.cuerpo, t.id) : undefined
  return L.boxes.filter((b) => (n ? b.ref?.cuerpo === (t as { cuerpo?: string }).cuerpo && !!b.ref?.node && !!findNode(n, b.ref.node) : suya(b, t)))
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
    return { d, lista, cols: JSON.stringify(bs.map((r) => [r.cuerpo, cols(r.root)])), mide: JSON.stringify([s.values, altosDe(s).total]) }
  }), out: string[] = []
  // Con otras columnas los números ya no dicen lo mismo: de eso avisan las piezas que cambian.
  if (a.cols === b.cols) for (const [que, uno, varios] of [['cajon', 'Cajón', 'cajones'], ['puerta', 'Puerta', 'puertas'], ['repisa', 'Repisa', 'repisas'], ['tubo', 'Tubo', 'tubos']] as const) {
    const n = (l: typeof a.lista) => l.filter((x) => x.que === que).reduce((m, x) => { const k = `${x.donde}${x.tapado ? ', atrás de la puerta' : ''}`; return m.set(k, (m.get(k) ?? 0) + 1) }, new Map<string, number>()), p = n(a.lista), q = n(b.lista)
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
