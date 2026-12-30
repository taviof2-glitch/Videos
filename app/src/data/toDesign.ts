// Pasa un mueble del catálogo (sus medidas y conteos) a uno que se edita pieza por pieza en el 3D: el mismo mueble, con sus espacios como
// columnas y niveles. Las piezas salen de `layoutDesign`; aquí solo se arma el árbol y se dice qué cambia contra el despiece del catálogo.
import { acomodoDe, buildBase, clampCounts, defaultValues, enBanco, PATA_NORMAL, patasDe, templateOf, TEMPLATES, type BaseState, type BPiece, type Built, type Extra, type Taller } from './bases'
import { AEREOS, conReglas, DESIGN_KEY, type Design } from './design'
import { extrasDe } from './designEdit'
import { cmTexto } from './medida'
import { BAJOS } from './toDesign/bajos'
import { CLOSETS, MISMA_PIEZA } from './toDesign/closets'
import { armando, TAPA, type Arma, type Familia } from './toDesign/comun'
import { GABINETES } from './toDesign/gabinetes'
import { MESAS, MESAS_OTRA_MEDIDA, MISMA_PIEZA_MESAS, NO_MESAS } from './toDesign/mesas'

export type AlDiseno = { base: BaseState; /** Todo lo que cambia contra el mueble del catálogo, en palabras. Vacío = sale igual. */ perdidas: string[] } | { no: string }

const ARMA: Familia = { ...BAJOS, ...CLOSETS, ...GABINETES, ...MESAS, ...MESAS_OTRA_MEDIDA }
/** Los muebles que se pueden pasar al 3D editable. */
export const A_DISENO = Object.keys(ARMA)
/** Los que no se pasan nunca y por qué: lo que se le dice a quien lo intenta. */
export const NO_SE_PUEDE: Record<string, string> = {
  esquinero_L: 'Es un esquinero en L: sus piezas van en dos direcciones y el editor solo arma muebles rectos.', esquinero_alto: 'Es un esquinero: sus piezas van en dos direcciones y el editor solo arma muebles rectos.', esquinero_repisas: 'Sus repisas son de esquina, no rectangulares, y el editor solo corta piezas rectas.',
  torre_castillo: 'Lleva piezas con forma de castillo y el editor solo corta piezas rectas.', por_hojas: 'Se cobra por hojas, no tiene piezas que mover.', puerta_mueble: 'Son puertas sueltas para un mueble que ya existe: no hay mueble que armar.', puertas_closet: 'Son puertas sueltas para un hueco: no hay mueble que armar.',
  cocina: 'La cocina completa se edita mueble por mueble en su propio 3D.', bote_basura: 'Su frente se abre hacia adelante con su canasto, y en 3D los frentes solo abren de lado o salen como cajón.', zapatera_abatible: 'Sus charolas se abren hacia adelante inclinadas, y en 3D los frentes solo abren de lado o salen como cajón.', ...NO_MESAS,
}

// ── Qué cambia contra el catálogo ───────────────────────────────────────────────────────────────────────────────────
/** Las piezas con un solo nombre para comparar: «Zoclo y amarre» son dos, y techo volado o cubierta es lo mismo. */
const MISMA: Record<string, string[]> = { ...MISMA_PIEZA, ...MISMA_PIEZA_MESAS, 'Zoclo y amarre': ['Zoclo', 'Amarre'], Techo: ['Cubierta'], Vertical: ['División vertical'], 'División': ['División vertical'], 'Repisa fija': ['Repisa'],
  'Amarre de arriba': ['Amarre'], 'Amarre para colgar': ['Amarre'], 'Amarre a muro': ['Amarre'], 'Trasera para fijar a la pared': ['Amarre'], 'Base y entrepaño del micro': ['Base', 'Repisa'], 'Base, techo y repisa': ['Repisa'], 'Piso de la base': ['Base'], Barra: ['Cubierta'], 'Cubierta de melamina': ['Cubierta'],
  'Cubierta del bajo': ['Repisa'], 'Base del hueco': ['Repisa'], 'Piso del hueco': ['Repisa'], 'Charola de arriba': ['Repisa'], 'Entrepaño fijo': ['Repisa'], 'Entrepaño bajo el horno': ['Repisa'], 'Entrepaño sobre el horno': ['Repisa'],
}
/** Lo que en un mueble hace el lugar de otra pieza: sus travesaños son los costados de la caja de cajones, por ejemplo. */
const MISMA_EN: Record<string, Record<string, string[]>> = {
  cama_baja: { 'Travesaño': ['Lateral'] }, cama_sofa: { 'Travesaño': ['Lateral'] }, sobre_wc: { 'Techo y base del gabinete': ['Repisa', 'Cubierta'] }, vanity_maquillaje: { 'Repisa fija': ['Amarre de la cajonera'] }, escritorio_L: { 'División de cajonera': ['Lateral'] },
}
/** El nombre sin decir de qué parte del mueble es: «Lateral de la cajonera» y «Repisa (con muescas)» son un lateral y una repisa. */
const sinDonde = (n: string) => n.replace(/ \((buró|con [^)]*|lleva espejo|en \d+ partes)\)$/, '').replace(/^(Lateral|Base|Base y techo|Techo y base|Fondo|División|Repisa|Puerta) (de la base|de la caja|de la cajonera|de cajonera|del gabinete|del bajo|de bodega|de cava|de arriba)$/, '$1')
function comparables(ps: BPiece[], key: string): Map<string, BPiece[]> {
  const out = new Map<string, BPiece[]>()
  for (const p of ps) {
    const n0 = sinDonde(p.n), nombres = MISMA_EN[key]?.[p.n] ?? MISMA[p.n] ?? MISMA[n0] ?? [n0]
    // Una y una: así ninguna se pierde aunque no alcance para repartir parejo.
    for (let i = 0; i < p.q; i++) { const n = p.n === 'Lateral y división' ? (i < 2 ? 'Lateral' : 'División vertical') : nombres[i % nombres.length]; out.set(n, [...(out.get(n) ?? []), { ...p, q: 1 }]) }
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
export function diferencias(antes: Built, ahora: Built, key = ''): string[] {
  const a = comparables(antes.pieces, key), b = comparables(ahora.pieces, key), out: string[] = [], poco: string[] = [], canto: string[] = []
  for (const n of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(n) ?? [], y = b.get(n) ?? []
    const dif = x.length !== y.length ? Infinity : Math.max(0, ...x.map((p, i) => Math.max(Math.abs(p.l - y[i].l), Math.abs(p.a - y[i].a))))
    if (dif >= 6) out.push(`${n}: antes ${describe(x)}, ahora ${describe(y)}.`)
    else if (dif > 0) poco.push(n)
    if (dif < Infinity && x.some((p, i) => p.e !== y[i].e)) canto.push(n)
  }
  const h = antes.hw, g = ahora.hw, corr = (c: Record<number, number>) => Object.entries(c).filter(([, q]) => q).map(([l, q]) => `${q} de ${cmTexto(+l)} cm`).join(' y ') || 'ninguna'
  for (const [n, p, q] of [['Bisagras', h.bis, g.bis], ['Jaladeras', h.jal, g.jal], ['Soportes', h.sop, g.sop], ['Patas niveladoras', h.pata, g.pata], ['Pistones', h.piston, g.piston]] as const) if (p !== q) out.push(`${n}: antes ${p}, ahora ${q}.`)
  const m = (x: number) => `${Math.round(x * 100) / 100} m`
  for (const [n, p, q] of [['Tubo', h.tubo, g.tubo], ['Riel de corredizas', h.riel, g.riel]] as const) if (Math.abs(p - q) > 0.02) out.push(`${n}: antes ${m(p)}, ahora ${m(q)}.`)
  const lleva = (xs: Extra[] | undefined) => new Map((xs ?? []).map((x) => [x.name, x])), xa = lleva(antes.extras), xb = lleva(ahora.extras)
  for (const n of new Set([...xa.keys(), ...xb.keys()])) { const p = xa.get(n), q = xb.get(n); if (Math.abs((p?.qty ?? 0) - (q?.qty ?? 0)) > 0.051) out.push(`${n}: antes ${p ? `${p.qty} ${p.unit}` : 'no llevaba'}, ahora ${q ? `${q.qty} ${q.unit}` : 'no lleva'}.`) }
  if (corr(h.corr) !== corr(g.corr)) out.push(`Pares de correderas: antes ${corr(h.corr)}, ahora ${corr(g.corr)}.`)
  if (poco.length) out.push(`Cambian menos de 6 mm: ${poco.join(', ')}.`)
  if (canto.length) out.push(`Lleva distinto canto: ${canto.join(', ')}.`)
  return out
}

/** Lo que va aparte del tablero y se le pasa tal cual al diseño. Pintura, jaladera corrida y push salen de sus opciones, no de aquí. */
const SE_PASA: Extra['price'][] = ['ledML', 'ledFuente', 'lambrinM2', 'vidrioM2', 'espejoM2', 'pataMadera']
/** ¿Se arma con las reglas de hoy? Lo ya cotizado sigue con las suyas. */
export const porReglas = (o: BaseState['opts']): boolean => (o.tv ?? 0) >= 5
export const porDentro = (o: BaseState['opts']): boolean => porReglas(o) && o.frentes !== 'fuera'
/** Arma el mueble editable de un árbol: también para lo cotizado por medidas (`key` «cot_…» y su `nombre`). No revisa si cabe. */
export function armaDiseno(a: Arma, o: { key: string; nombre?: string; values: Record<string, number>; opts: BaseState['opts']; mide: { ancho: number; alto: number; fondo: number } }): BaseState {
  const { root, zoclo, tapa, amarre, soportes, resto } = a, m = a.mide ?? o.mide, suelto = resto?.libres?.length || resto?.cuerpos?.length
  const design: Design = {
    root, zoclo, v: 2, fondo: o.opts.fondo !== 'ninguno', ...(tapa && { cubierta: { ...TAPA, esp: o.opts.esp } }), ...resto,
    armado: { fondo: o.opts.fondo === 'embutido' ? 'embutido' : 'sobrepuesto', ...(amarre && { amarre }), ...(soportes && { soportes }), ...resto?.armado },
    ...(suelto && { para: { W: m.ancho, H: m.alto, D: m.fondo } }), origen: { key: o.key, values: o.values, opts: o.opts, ...(o.nombre && { nombre: o.nombre }) },
  }
  // Lo nuevo va a tope y con los frentes por dentro. Lo que no es del catálogo es aéreo si va con soportes al muro.
  const aereo = AEREOS.has(o.key) || (/^cot_/.test(o.key) && !/tv/.test(o.key) && !!design.armado?.soportes)
  return { key: DESIGN_KEY, values: { ancho: m.ancho, alto: m.alto, fondo: m.fondo }, opts: o.opts, design: porReglas(o.opts) ? conReglas(design, aereo, o.opts.frentes) : design }
}

/** Le apunta a un diseño con qué se compara su precio: el del catálogo con las medidas `de`, que en 3D quedó como `igual`. */
function amarra(b: BaseState, de: Record<string, number>, igual: BaseState): BaseState {
  const { origen: _o, ...design } = igual.design!
  return { ...b, design: { ...b.design!, origen: { ...b.design!.origen!, lista: { de, mide: igual.values, design } } } }
}
/** Lo mismo para un diseño que no salió de `toDesign` (el de una foto), si el mueble `s` tiene precio de lista: contra ese mismo pasado al 3D o, si con sus medidas no se puede, contra el de fábrica. */
export function conLista(b: BaseState, s: BaseState, cfg?: Taller & { holgCajon: number }): BaseState {
  const t = templateOf(s.key)
  if (!t.lista && !t.ref) return b
  for (const values of [s.values, defaultValues(t)]) { const d = toDesign({ ...s, values }, cfg); if (!('no' in d)) return amarra(b, values, d.base) }
  return b
}

/** El mismo mueble, editable en 3D: mismas medidas por fuera, patas, puertas, cajones, luz y materiales. Se cobra por el material que lleva; los clósets, por metro, y lo que tiene precio de lista, desde ese precio. No guarda nada. */
export function toDesign(s: BaseState, cfg: Taller & { holgCajon: number } = { holgCajon: 20 }): AlDiseno {
  if (s.key === DESIGN_KEY) return { base: s, perdidas: [] }
  const arma = ARMA[s.key], t = templateOf(s.key)
  if (!arma) return { no: NO_SE_PUEDE[s.key] ?? 'Este mueble todavía no se puede editar en 3D.' }
  // Las patas del ropero infantil ya van en su alto: si no se dijo de cuánto, son las de siempre.
  const p = s.key === 'ropero_infantil' && s.opts.apoyo === 'madera' && !patasDe(s) ? { ...s, opts: { ...s.opts, patas: PATA_NORMAL } } : s
  const v = clampCounts(t, { ...defaultValues(t), ...s.values }), a = armando(porDentro(s.opts), () => arma(v, p))
  if ('no' in a) return a
  let base = armaDiseno(a, { key: s.key, values: s.values, opts: p.opts, mide: { ancho: v.ancho, alto: v.alto, fondo: v.fondo } })
  // Ya va en su jaladera: con el estilo de cocina puesto, el diseño saldría sin perfil.
  if (base.design!.jala?.k === 'gola') { const { gola: _g, ...opts } = base.opts; base = { ...base, opts } }
  if (p !== s) base = { ...base, design: { ...base.design!, origen: { ...base.design!.origen!, opts: s.opts } } }
  const L = acomodoDe(base, cfg)
  if (!L.ok) return { no: `Con estas medidas no se puede armar pieza por pieza. ${L.faltas.map((f) => f.texto).join(' ')}`.trim() }
  // El marco para banco de material sale de aquí mismo: no hay otro despiece contra el cual compararlo.
  if (enBanco(s)) return { base, perdidas: [] }
  const uno = (x: BaseState) => buildBase({ ...x, opts: { ...x.opts, iguales: 1 } }, cfg), antes = uno(porReglas(s.opts) ? { ...s, opts: { ...s.opts, tv: 4 } } : s)
  let ahora = uno(base)
  const faltan = extrasDe(antes.extras?.filter((x) => SE_PASA.includes(x.price) && !ahora.extras?.some((y) => y.name === x.name)), base.values.ancho, base.values.alto)
  if (faltan.length) { base = { ...base, design: { ...base.design!, extras: [...(base.design!.extras ?? []), ...faltan] } }; ahora = uno(base) }
  if (antes.puertas !== ahora.puertas || antes.cajones !== ahora.cajones) return { no: `Con estas medidas no caben sus ${antes.puertas} puertas y ${antes.cajones} cajones: corrige las medidas y vuelve a intentar.` }
  if (t.lista || t.ref) base = amarra(base, s.values, base)
  return { base, perdidas: porReglas(s.opts) ? [] : diferencias(antes, ahora, s.key) }
}
/** Regresa al mueble del catálogo del que salió, como estaba antes de pasarlo al 3D. Nada si no era del catálogo. */
export function comoEstaba(s: BaseState): BaseState | undefined {
  const o = s.design?.origen
  return o && TEMPLATES.some((t) => t.key === o.key) ? { key: o.key, values: o.values, opts: o.opts } : undefined
}
