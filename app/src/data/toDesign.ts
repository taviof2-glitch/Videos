// Pasa un mueble del catálogo (sus medidas y conteos) a uno que se edita pieza por pieza en el 3D: el mismo mueble, con sus espacios como
// columnas y niveles. Las piezas salen de `layoutDesign`; aquí solo se arma el árbol y se dice qué cambia contra el despiece del catálogo.
import { acomodoDe, buildBase, clampCounts, defaultValues, patasDe, templateOf, type BaseState, type BPiece, type Built } from './bases'
import { DESIGN_KEY, leaf, split, type Cubierta, type Design, type DNode, type Leaf } from './design'
import { cmTexto } from './medida'

export type AlDiseno = { base: BaseState; /** Todo lo que cambia contra el mueble del catálogo, en palabras. Vacío = sale igual. */ perdidas: string[] } | { no: string }

const int = (x: number | undefined) => Math.max(0, Math.round(x || 0))
/** Un espacio con `k` puertas y `r` repisas (atrás de ellas si lleva). */
function espacio(k: number, r: number): Leaf {
  if (!k) return r ? leaf('repisas', r) : leaf()
  return { ...leaf(k === 1 ? 'puerta' : 'puertas', k > 2 ? k : 0), ...(r > 0 && { dentro: leaf('repisas', r) }) }
}
const juntos = (dir: 'col' | 'row', parts: DNode[], sizes?: (number | null)[]): DNode => (parts.length === 1 ? parts[0] : split(dir, parts, sizes))
/** Puertas repartidas en `sec` secciones: de las orillas al centro, y las que sobran otra vez igual. */
function reparte(n: number, sec: number): number[] {
  const orden = Array.from({ length: sec }, (_, i) => (i % 2 ? sec - 1 - Math.floor(i / 2) : i / 2)), out = Array<number>(sec).fill(0)
  for (let i = 0; i < n; i++) out[orden[i % sec]]++
  return out
}
/** Alto del espacio (por dentro) para que un frente mida `h`. Abajo del todo tapa la base entera; en medio, media repisa por lado. */
const paraFrente = (h: number, e: number, hastaAbajo: boolean, hastaArriba = false) => h - ((hastaAbajo ? e : e / 2) - 1.5) - (hastaArriba ? -2.5 : e / 2 - 1.5)
const paraCajones = (n: number, th: number, e: number, hastaAbajo: boolean, hastaArriba = false) => paraFrente(n * th + 3 * (n - 1), e, hastaAbajo, hastaArriba)
const TAPA: Cubierta = { mat: 'tablero', esp: 15, vuelo: { f: 20, i: 0, d: 0 } }

type V = Record<string, number>
type Arma = Pick<Design, 'root' | 'zoclo'> & { tapa?: true; amarre?: true; soportes?: number }
/** Zoclo con amarre atrás, cubierta encima con 2 cm de vuelo: así van los muebles bajos del catálogo. */
const bajo = (root: DNode, zoclo: number): Arma => ({ root, zoclo, tapa: true, amarre: true })
const cajonera = (v: V, zoclo: number): Arma => {
  const cols = Math.max(1, int(v.columnas)), per = Math.max(1, int(v.porColumna)), np = int(v.puertas)
  return bajo(juntos('col', [...Array.from({ length: cols }, () => leaf('cajones', per)), ...(np ? [espacio(np, 0)] : [])]), zoclo)
}

const ARMA: Record<string, (v: V, s: BaseState) => Arma | { no: string }> = {
  tv: (v) => { const sec = int(v.divisiones) + 1; return { zoclo: 0, soportes: 3, root: juntos('col', reparte(int(v.puertas), sec).map((k) => espacio(k, 0))) } },
  tv_piso: (v) => { const sec = int(v.divisiones) + 1; return bajo(juntos('col', reparte(Math.min(sec, int(v.puertas)), sec).map((k) => espacio(k, k ? 1 : int(v.repisas)))), 60) },
  buro: (v) => cajonera({ ...v, columnas: 1, porColumna: v.cajones, puertas: 0 }, 50),
  comoda: (v) => cajonera(v, 80),
  cajonera_alta: (v) => cajonera(v, 80),
  credenza: (v) => { const sec = int(v.divisiones) + 1; return bajo(juntos('col', reparte(int(v.puertas), sec).map((k) => espacio(k, int(v.repisas)))), 80) },
  trinchador: (v) => {
    const nc = int(v.cajones), n = int(v.puertas), r = int(v.repisas)
    return bajo(nc ? split('col', [espacio(Math.ceil(n / 2), r), leaf('cajones', nc), espacio(Math.floor(n / 2), r)], [null, 450, null]) : espacio(n, r), 80)
  },
  coffee_bar: (v, s) => {
    if (v.alzada) return { no: 'Lleva repisero arriba y ese todavía no se edita en 3D. Quítaselo para poder pasarlo.' }
    const nc = int(v.cajones), r = int(v.repisas)
    // La tabla que divide los cajones de las puertas cuenta como una de sus repisas.
    return bajo(nc ? split('row', [leaf('cajones', nc), espacio(int(v.puertas), Math.max(0, r - 1))], [paraCajones(nc, 160, s.opts.esp, false, true), null]) : espacio(int(v.puertas), r), 80)
  },
  librero: (v, s) => {
    const e = s.opts.esp, z = patasDe(s) ? 0 : 100, nc = int(v.cajones), n = int(v.puertas), r = int(v.repisas), libre = v.alto - 2 * e - z
    const hd = s.opts.tv || patasDe(s) ? Math.min(700, Math.max(150, v.alto - (patasDe(s) ? 6 : 106) - nc * 183)) : 700
    const cajones = nc ? paraCajones(nc, 180, e, !n) : 0, puertas = n ? paraFrente(hd, e, true) : 0, tablas = (nc ? 1 : 0) + (n ? 1 : 0)
    // De arriba para abajo: lo abierto, los cajones y las puertas. Si arriba ya no queda lugar, las puertas toman todo lo que hay.
    const arriba = libre - cajones - puertas - tablas * e >= 100, seps = arriba ? tablas : tablas - 1, q = Math.max(0, r - Math.max(0, seps))
    const atras = !n ? 0 : arriba ? Math.round((q * hd) / v.alto) : q
    return { zoclo: 100, root: juntos('row', [...(arriba ? [espacio(0, q - atras)] : []), ...(nc ? [leaf('cajones', nc)] : []), ...(n ? [espacio(n, atras)] : [])], [...(arriba ? [null] : []), ...(nc ? [arriba || n ? cajones : null] : []), ...(n ? [arriba ? puertas : null] : [])]) }
  },
  caja_libre: (v, s) => {
    const e = s.opts.esp, sec = int(v.divisiones) + 1, nc = int(v.cajones), r = int(v.repisas), filas = Math.ceil(nc / sec), ps = reparte(int(v.puertas), sec)
    const lugar = v.alto - 2 * e - paraCajones(filas, 180, e, true) - e >= 100
    return { zoclo: 0, root: juntos('col', ps.map((k, i) => {
      const suyos = Math.floor(nc / sec) + (i < nc % sec ? 1 : 0)
      if (!suyos) return espacio(k, r)
      if (!lugar) return leaf('cajones', suyos)
      return split('row', [espacio(k, Math.max(0, r - 1)), leaf('cajones', suyos)], [null, paraFrente(filas * 183 - 3, e, true)])
    })) }
  },
}
/** Los muebles que se pueden pasar al 3D editable. */
export const A_DISENO = Object.keys(ARMA)

// ── Qué cambia contra el catálogo ───────────────────────────────────────────────────────────────────────────────────
/** Las piezas con un solo nombre para comparar: «Zoclo y amarre» son dos, y techo volado o cubierta es lo mismo. */
function comparables(ps: BPiece[]): Map<string, BPiece[]> {
  const out = new Map<string, BPiece[]>()
  for (const p of ps) {
    const nombres = p.n === 'Zoclo y amarre' ? ['Zoclo', 'Amarre'] : p.n === 'Techo' ? ['Cubierta'] : p.n === 'Vertical' || p.n === 'División' ? ['División vertical'] : p.n === 'Repisa fija' ? ['Repisa'] : p.n.startsWith('Fondo (') ? ['Fondo'] : [p.n]
    for (const n of nombres) out.set(n, [...(out.get(n) ?? []), ...Array.from({ length: p.q / nombres.length }, () => ({ ...p, q: 1 }))])
  }
  for (const l of out.values()) l.sort((a, b) => b.l - a.l || b.a - a.a)
  return out
}
const describe = (l: BPiece[] | undefined): string => {
  if (!l?.length) return 'ninguna'
  const c = new Map<string, number>()
  for (const p of l) { const k = `${cmTexto(p.l)} × ${cmTexto(p.a)}`; c.set(k, (c.get(k) ?? 0) + 1) }
  return `${[...c].map(([m, q]) => `${q} de ${m}`).join(' y ')} cm`
}
/** Lo que cambia entre dos despieces, renglón por renglón; lo de menos de 6 mm va junto en uno solo. */
export function diferencias(antes: Built, ahora: Built): string[] {
  const a = comparables(antes.pieces), b = comparables(ahora.pieces), out: string[] = [], poco: string[] = [], canto: string[] = []
  for (const n of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(n) ?? [], y = b.get(n) ?? []
    const dif = x.length !== y.length ? Infinity : Math.max(0, ...x.map((p, i) => Math.max(Math.abs(p.l - y[i].l), Math.abs(p.a - y[i].a))))
    if (dif >= 6) out.push(`${n}: antes ${describe(x)}, ahora ${describe(y)}.`)
    else if (dif > 0) poco.push(n)
    if (dif < Infinity && x.some((p, i) => p.e !== y[i].e)) canto.push(n)
  }
  const h = antes.hw, g = ahora.hw, corr = (c: Record<number, number>) => Object.entries(c).filter(([, q]) => q).map(([l, q]) => `${q} de ${cmTexto(+l)} cm`).join(' y ') || 'ninguna'
  for (const [n, p, q] of [['Bisagras', h.bis, g.bis], ['Jaladeras', h.jal, g.jal], ['Soportes', h.sop, g.sop], ['Patas niveladoras', h.pata, g.pata]] as const) if (p !== q) out.push(`${n}: antes ${p}, ahora ${q}.`)
  if (corr(h.corr) !== corr(g.corr)) out.push(`Pares de correderas: antes ${corr(h.corr)}, ahora ${corr(g.corr)}.`)
  if (poco.length) out.push(`Cambian menos de 6 mm: ${poco.join(', ')}.`)
  if (canto.length) out.push(`Lleva distinto canto: ${canto.join(', ')}.`)
  return out
}

/** El mismo mueble, editable en 3D: mismas medidas por fuera, patas, puertas, cajones y materiales; se cobra por el material que lleva. No guarda nada. */
export function toDesign(s: BaseState, cfg: { holgCajon: number } = { holgCajon: 20 }): AlDiseno {
  if (s.key === DESIGN_KEY) return { base: s, perdidas: [] }
  const arma = ARMA[s.key], t = templateOf(s.key)
  if (!arma) return { no: 'Este mueble todavía no se puede editar en 3D.' }
  const v = clampCounts(t, { ...defaultValues(t), ...s.values }), a = arma(v, s)
  if ('no' in a) return a
  const { root, zoclo, tapa, amarre, soportes } = a
  const design: Design = {
    root, zoclo, v: 2, fondo: s.opts.fondo !== 'ninguno', ...(tapa && { cubierta: { ...TAPA, esp: s.opts.esp } }),
    armado: { fondo: s.opts.fondo === 'embutido' ? 'embutido' : 'sobrepuesto', ...(amarre && { amarre }), ...(soportes && { soportes }) },
    origen: { key: s.key, values: s.values, opts: s.opts },
  }
  const base: BaseState = { key: DESIGN_KEY, values: { ancho: v.ancho, alto: v.alto, fondo: v.fondo }, opts: s.opts, design }
  const L = acomodoDe(base, cfg)
  if (!L.ok) return { no: `Con estas medidas no se puede armar pieza por pieza. ${L.faltas.map((f) => f.texto).join(' ')}`.trim() }
  const uno = (x: BaseState) => buildBase({ ...x, opts: { ...x.opts, iguales: 1 } }, cfg), antes = uno(s), ahora = uno(base)
  if (antes.puertas !== ahora.puertas || antes.cajones !== ahora.cajones) return { no: `Con estas medidas no caben sus ${antes.puertas} puertas y ${antes.cajones} cajones: corrige las medidas y vuelve a intentar.` }
  return { base, perdidas: [...(t.lista || t.ref ? ['Se cobra por el material que lleva, ya no por su precio de lista.'] : []), ...diferencias(antes, ahora)] }
}
/** Regresa al mueble del catálogo del que salió, como estaba antes de pasarlo al 3D. */
export function comoEstaba(s: BaseState): BaseState | undefined {
  const o = s.design?.origen
  return o && { key: o.key, values: o.values, opts: o.opts }
}
