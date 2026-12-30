// De lo que se ve en una foto (o se dice) al mueble editable en 3D. El modelo solo dice cómo está repartido, en porcentajes; las medidas son
// las de verdad: aquí se revisa, se empareja lo casi igual, se arma el árbol con esas medidas y se comprueba que quepa. Si no sale, no se
// inventa: queda el mueble del catálogo, que también se puede pasar al 3D.
import { acomodoDe, CLOSET_POR_METRO, conApoyo, medidas, PATA_NORMAL, patasDe, type BaseState, type Taller } from './bases'
import { CAJON_MIN, DESIGN_KEY, ESPACIO_MIN, findNode, cuantosFrentes, internos, leaf, puertasDe, split, tonosSin, tubosDe, type Design, type DNode, type Fill, type GrupoTono, type Leaf, type Tono } from './design'
import { CUBIERTA_ESP, setJala } from './designEdit'
import { armaDiseno, conLista } from './toDesign'
import { int, juntos, reparte, TAPA } from './toDesign/comun'

const LLEVA = ['abierto', 'repisas', 'tubo', 'cajones', 'puertas'] as const, ADENTRO = ['no_se_ve', 'vacio', 'repisas', 'tubo', 'cajones'] as const
const JALA = ['no_se_ve', 'ninguna', 'barra', 'boton', 'arco', 'larga', 'concha', 'perfil', 'gola'] as const
const ABRE = ['normal', 'corrediza', 'arriba'] as const, BASE = ['no_se_ve', 'zoclo', 'patas', 'piso', 'colgado', 'ruedas'] as const, CUBIERTA = ['no', 'tablero', 'postformado', 'piedra'] as const, FONDO = ['no_se_ve', 'si', 'no'] as const
/** Un espacio del mueble. `mide`: qué parte (%) le toca de su columna o nivel. */
export type EspacioFoto = {
  mide: number; lleva: (typeof LLEVA)[number]; /** Repisas, tubos, cajones o puertas. */ cuantos: number
  /** Qué parte (%) mide cada cajón, de arriba hacia abajo; vacío = iguales. */ cajones: number[]
  abre: (typeof ABRE)[number]; vidrio: boolean; /** Sus frentes, si van de otro color. */ color?: Tono; /** Está dividido otra vez: sus espacios (sin otra división adentro). */ partido?: { en: 'columnas' | 'niveles'; espacios: EspacioFoto[] }
  /** Lo que hay atrás de sus puertas y cuántos. */ adentro: (typeof ADENTRO)[number]; atras: number; duda: string
}
/** Cómo está repartido el mueble, en porcentajes: columnas con niveles (de arriba hacia abajo) o niveles con espacios (de izquierda a derecha). */
export type DisenoFoto = {
  acomodo: 'columnas' | 'niveles'; partes: { mide: number; espacios: EspacioFoto[] }[]
  /** Espacio de lado a lado hasta arriba (% del alto; 0 = no lleva) y sus puertas. */ maletero: { mide: number; puertas: number }
  /** Puertas que tapan todo el mueble: lo de `partes` queda atrás. */ frente: { puertas: number; corredizas: boolean }
  /** En qué se apoya y qué parte (%) del alto total es. */ base: { tipo: (typeof BASE)[number]; mide: number }
  cubierta: (typeof CUBIERTA)[number]; fondo: (typeof FONDO)[number]
  /** Colores y jaladeras que se ven o se dijeron. */ acabado?: { colores: Partial<Record<GrupoTono, Tono>>; jaladera: (typeof JALA)[number]; shaker?: boolean }
}

const obj = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {})
const num = (x: unknown, max: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(max, x)) : 0)
const uno = <T extends string>(x: unknown, de: readonly T[]): T => (de.includes(x as T) ? (x as T) : de[0])
/** «Nogal #8a5a36». */
const tonoDe = (x: unknown): Tono | undefined => { const m = typeof x === 'string' ? /^\s*([^#]{2,60}?)\s*#([0-9a-f]{6})\b/i.exec(x) : null; return m ? { n: m[1][0].toUpperCase() + m[1].slice(1, 40), hex: `#${m[2].toLowerCase()}` } : undefined }
/** Lee lo que mandó el modelo sin confiar en nada; `undefined` si no describe un mueble. */
export function leerDiseno(raw: unknown): DisenoFoto | undefined {
  const r = obj(raw), m = obj(r.maletero), f = obj(r.frente), b = obj(r.base)
  const lista = (x: unknown, sub = false): EspacioFoto[] => (Array.isArray(x) ? x : []).slice(0, 8).map((y): EspacioFoto => {
    const e = obj(y), color = tonoDe(e.color), en = obj(e.partido), partido = !sub && e.lleva === 'partido' ? lista(en.espacios, true) : []
    return {
      mide: num(e.mide, 100), lleva: uno(e.lleva, LLEVA), cuantos: Math.round(num(e.cuantos, 12)), cajones: (Array.isArray(e.cajones) ? e.cajones : []).slice(0, 12).map((c) => num(c, 100)),
      abre: uno(e.abre, ABRE), vidrio: e.vidrio === true, adentro: uno(e.adentro, ADENTRO), atras: Math.round(num(e.atras, 10)), duda: typeof e.duda === 'string' ? e.duda.trim().slice(0, 120) : '',
      ...(color && { color }), ...(partido.length && { partido: { en: en.en === 'niveles' ? 'niveles' : 'columnas', espacios: partido } }),
    }
  })
  const a = obj(r.acabado), colores = Object.fromEntries((['cuerpo', 'frentes', 'cajones', 'dentro', 'fondo'] as const).flatMap((k) => { const t = tonoDe(a[k]); return t ? [[k === 'cuerpo' ? 'todo' : k, t]] : [] })) as Partial<Record<GrupoTono, Tono>>
  const acabado = r.acabado ? { colores, jaladera: uno(a.jaladera, JALA), ...(a.estilo === 'shaker' && { shaker: true }) } : undefined
  const partes = (Array.isArray(r.partes) ? r.partes : []).slice(0, 8).flatMap((p) => {
    const espacios = lista(obj(p).espacios)
    return espacios.length ? [{ mide: num(obj(p).mide, 100), espacios }] : []
  })
  const frente = { puertas: Math.round(num(f.puertas, 12)), corredizas: f.corredizas === true }
  if (!partes.length && !frente.puertas) return undefined
  return { acomodo: r.acomodo === 'niveles' ? 'niveles' : 'columnas', partes, maletero: { mide: num(m.mide, 50), puertas: Math.round(num(m.puertas, 12)) }, frente, base: { tipo: uno(b.tipo, BASE), mide: num(b.mide, 60) }, cubierta: uno(r.cubierta, CUBIERTA), fondo: uno(r.fondo, FONDO), ...(acabado && { acabado }) }
}

/** Los muebles de caja recta, que se arman con columnas y niveles. Los demás (mesas, camas, esquineros…) van con su plantilla. */
const CAJAS = ['alacena', 'sobre_refri', 'closet', 'closet_sencillo', 'ropero', 'ropero_infantil', 'closet_corredizo', 'cot_closet', 'buro', 'buro_flotante', 'comoda', 'cajonera_alta', 'librero', 'multiusos8', 'tv', 'tv_piso', 'torre', 'zapatera', 'cocinero', 'portamicro', 'mostrador', 'caja_libre', 'columna_bano', 'archivero', 'credenza', 'trinchador', 'vitrina', 'exhibidor', 'juguetero', 'coffee_bar', 'gabinete_multiusos']
export const esCaja = (b: Pick<BaseState, 'key' | 'values'>): boolean => CAJAS.includes(b.key) && !(b.key === 'coffee_bar' && b.values.alzada)
const esCloset = (key: string) => /closet|ropero/.test(key)

const r5 = (x: number) => Math.round(x / 5) * 5
/**
 * De porcentajes a medidas (mm): a ojo, lo que casi mide lo mismo es igual. El grupo con más partes queda en `null` (se reparte solo) y los
 * demás con la medida que les toca; si todos se parecen, todos se reparten.
 */
export function parejas(p: number[], total: number): (number | null)[] {
  const s = p.reduce((a, x) => a + x, 0), igual = p.map(() => null)
  if (p.length < 2 || p.some((x) => !(x > 0))) return igual
  const f = p.map((x) => x / s), grupos: number[][] = []
  for (const i of [...f.keys()].sort((a, b) => f[a] - f[b])) { const g = grupos.at(-1); if (g && f[i] - f[g[0]] <= 0.2 / p.length + 1e-9) g.push(i); else grupos.push([i]) }
  const suelto = grupos.reduce((a, g) => (g.length >= a.length ? g : a)), out: (number | null)[] = [...igual]
  for (const g of grupos) if (g !== suelto) for (const i of g) out[i] = Math.max(ESPACIO_MIN, r5((g.reduce((a, j) => a + f[j], 0) / g.length) * total))
  return out
}

const hojas = (n: DNode): Leaf[] => (n.kind === 'split' ? n.parts.flatMap(hojas) : [n, ...(n.dentro ? hojas(n.dentro) : [])])
const enHojas = (n: DNode, fn: (l: Leaf) => DNode): DNode => (n.kind === 'split' ? { ...n, parts: n.parts.map((p) => enHojas(p, fn)) } : fn(n.dentro ? { ...n, dentro: enHojas(n.dentro, fn) } : n))
const conPuertas = (n: number, corrediza: boolean, dentro?: DNode): Leaf => { const k = corrediza ? Math.max(2, n) : Math.max(1, n); return { ...leaf(k === 1 ? 'puerta' : 'puertas', k > 2 ? k : 0), ...(corrediza && { corrediza: true }), ...(dentro && { dentro }) } }
const sinPuerta = (n: DNode): DNode => enHojas(n, ({ interno: _i, ...l }) => (puertasDe(l) ? (l.dentro ?? { ...leaf(), id: l.id }) : l))
/** El mueble abierto: lo de atrás de las puertas queda a la vista. */
const abierto = (d: Design): Design => limpia({ ...d, root: sinPuerta(d.root) })
/** Puertas en todo el frente, con lo que lleva atrás. */
const cerrado = (d: Design, n: number, corrediza: boolean): Design => { const { root } = abierto(d); return limpia({ ...d, root: conPuertas(n, corrediza, internos(root)) }) }

// ── Lo que se supuso ────────────────────────────────────────────────────────────────────────────────────────────────
const SIN_VER = 'No se ve adentro', SIN_MEDIDA = { ancho: 'El ancho no se dijo', alto: 'El alto no se dijo' } as const
/** Quita las dudas de piezas que ya no están. */
function limpia(d: Design, quita: (x: { id: string; que: string }) => boolean = () => false): Design {
  const { revisa, ...x } = d, l = revisa?.filter((r) => !quita(r) && findNode(d.root, r.id))
  return { ...x, ...(l?.length && { revisa: l }) }
}
const sinVer = (d?: Design): string[] => (d?.revisa ?? []).filter((r) => r.que.startsWith(SIN_VER)).map((r) => r.id)

/** Lo normal atrás de unas puertas de clóset: un espacio arriba (con sus repisas), el tubo y los cajones abajo, en columnas de unos 90 cm. */
function interior(w: number, h: number, cajones: number, repisas: number): DNode {
  const n = Math.max(1, Math.min(4, Math.round(w / 900))), cs = reparte(cajones, n), rs = reparte(repisas, n)
  return juntos('col', cs.map((c, i) => {
    const arriba = Math.min(h * 0.6, 300 * Math.max(1, rs[i] || 0)), abajo = c * 180
    if (h - arriba - abajo < 600) return c ? split('row', [rs[i] ? leaf('repisas', rs[i]) : leaf(), { ...leaf('cajones', c), interno: true as const }]) : rs[i] ? leaf('repisas', rs[i]) : leaf()
    return split('row', [rs[i] ? leaf('repisas', rs[i]) : leaf(), leaf('tubo'), ...(c ? [{ ...leaf('cajones', c), interno: true as const }] : [])], [r5(arriba), null, ...(c ? [abajo] : [])])
  }))
}
/** Llena lo que no se ve con esas repisas y cajones (en un clóset, repartidos; en lo demás, repisas por espacio). */
function llena(b: BaseState, ids: string[], cfg: Taller, repisas: number, cajones: number): BaseState {
  const L = acomodoDe(b, cfg), closet = esCloset(b.design!.origen?.key ?? ''), cs = reparte(cajones, Math.max(1, ids.length)), rs = reparte(repisas, Math.max(1, ids.length))
  return { ...b, design: { ...b.design!, root: enHojas(b.design!.root, ({ dentro, ...l }) => {
    const i = ids.indexOf(l.id), r = [...L.regions, ...L.adentro].find((x) => x.id === l.id)
    if (i < 0 || !r) return dentro ? { ...l, dentro } : l
    const d = closet ? interior(r.w, r.h, cs[i], rs[i]) : repisas ? leaf('repisas', repisas) : undefined
    return { ...l, ...(d && { dentro: d }) }
  }) } }
}

type Lo = { /** Lo que dijo la persona: manda sobre la foto. Cajones y puertas, en total. */ dicho: Record<string, number>; /** Clóset del que no se dijo si lleva puertas: con las de siempre. */ normal?: { puertas: number; cajones: number; corrediza: boolean }; /** Medidas que nadie dijo ni se leyeron. */ sinMedida?: { ancho?: boolean; alto?: boolean }; /** Las de un clóset cotizado por medidas y cómo se llama. */ mide?: { ancho: number; alto: number; fondo: number }; nombre?: string }
export type DeFoto = { base: BaseState; /** Lo que hay que revisar, con su lugar. */ dudas: string[]; /** Cuántos espacios cerrados no se ven por dentro. */ sinVer: number; cajones: number; puertas: number }

const NIVEL = (d: DisenoFoto, i: number, j: number) => {
  const alto = (k: number, n: number) => (n < 2 ? '' : k === 0 ? 'arriba' : k === n - 1 ? 'abajo' : `nivel ${k + 1} desde arriba`), lado = (k: number, n: number) => (n < 2 ? '' : `columna ${k + 1}`), n = d.partes.length, m = d.partes[i].espacios.length
  const t = (d.acomodo === 'columnas' ? [lado(i, n), alto(j, m)] : [alto(i, n), lado(j, m)]).filter(Boolean).join(', ')
  return t ? `${t[0].toUpperCase()}${t.slice(1)}: ` : ''
}

/** Pone un conteo dicho (cajones o puertas en total) en los espacios que lo llevan. `undefined`: no hay forma de cumplirlo sin inventar. */
function ajusta(root: DNode, de: (l: Leaf) => number, pon: (l: Leaf, n: number) => Leaf, pide: number | undefined): DNode | undefined {
  const ls = hojas(root).filter((l) => de(l) > 0), hay = ls.reduce((a, l) => a + de(l), 0)
  if (pide === undefined || pide === hay) return root
  if (!ls.length || pide % ls.length || pide / ls.length > 12 || (ls.length > 1 && ls.some((l) => de(l) !== de(ls[0])))) return undefined
  return enHojas(root, (l) => (de(l) > 0 ? pon(l, pide / ls.length) : l))
}

/**
 * Arma el mueble de la foto con las medidas de verdad de `b` (el mueble del catálogo, ya con lo que se dijo). `undefined` si no es de caja
 * recta, si contradice lo que se dijo o si no se puede armar: entonces se queda `b`.
 */
export function disenoDeFoto(f: DisenoFoto | undefined, b: BaseState, o: Lo, cfg: Taller & { holgCajon: number }): DeFoto | undefined {
  // Uno «de puertas corredizas» que se pidió sin puertas se contradice: se queda como estaba.
  if (!esCaja(b) || (b.key === 'closet_corredizo' && o.dicho.puertas === 0)) return undefined
  const closet = esCloset(b.key), dudas: string[] = [], revisa: { id: string; que: string }[] = []
  if (!f) {
    // Un clóset del que no se sabe cómo va: puertas en todo el frente y lo normal adentro. Si va abierto, se le quitan ya armado.
    if (!closet || !o.normal) return undefined
    const n = o.dicho.puertas ?? o.normal.puertas, r = disenoDeFoto(leerDiseno({ frente: { puertas: Math.max(1, n), corredizas: n > 1 && o.normal.corrediza } }), b, { ...o, dicho: { ...o.dicho, puertas: Math.max(1, n) } }, cfg)
    return r && (n ? r : { ...r, base: { ...r.base, design: abierto(r.base.design!) }, puertas: 0, sinVer: 0, dudas: ['No se ve bien cómo va: puse lo normal, con su tubo.', ...r.dudas] })
  }
  let s = b
  const m0 = o.mide ? { W: o.mide.ancho, D: o.mide.fondo, total: o.mide.alto } : medidas(b), apoyo = f.base.tipo
  // Patas que se ven y nadie dijo: en proporción al alto de verdad. «Sin patas» se respeta.
  let patas = patasDe(s)
  if (!patas && apoyo === 'patas' && o.dicho.patas === undefined) {
    patas = Math.max(50, Math.min(Math.round(m0.total * 0.6), f.base.mide > 0 ? Math.round((m0.total * f.base.mide) / 1000) * 10 : PATA_NORMAL))
    s = { ...s, opts: { ...s.opts, apoyo: 'madera', patas } }
    dudas.push(`Patas: puse ${Math.round(patas) / 10} cm por lo que se ve. Mídelas.`)
  } else if (!patas && s.opts.apoyo === 'madera') s = conApoyo(s, 'normal')
  if (!patas && apoyo === 'ruedas') s = conApoyo(s, 'ruedas')
  const fondo = f.fondo === 'no' ? 'ninguno' : f.fondo === 'si' && s.opts.fondo === 'ninguno' ? 'sobrepuesto' : s.opts.fondo
  s = { ...s, opts: { ...s.opts, fondo } }
  const mide = { ancho: m0.W, alto: m0.total - patas, fondo: m0.D }

  // El árbol, primero con todo parejo; `pct` guarda lo que se vio de cada grupo y de cada cajonera.
  const pct = new Map<string, number[]>(), oculto: string[] = []
  const hoja = (e: EspacioFoto, donde: string): DNode => {
    if (e.partido) return grupo(e.partido.en === 'columnas' ? 'col' : 'row', e.partido.espacios.map((x) => hoja(x, donde)), e.partido.espacios.map((x) => x.mide))
    const n = Math.max(1, e.cuantos)
    let l: Leaf = e.lleva === 'abierto' || (e.lleva === 'repisas' && !e.cuantos) ? leaf() : e.lleva === 'tubo' ? leaf(n > 1 ? 'tubo2' : 'tubo', n > 2 ? n : 0) : e.lleva === 'puertas' ? conPuertas(n, e.abre === 'corrediza') : leaf(e.lleva as Fill, n)
    if (e.lleva === 'puertas') {
      const k = Math.max(1, e.atras), d = e.adentro === 'repisas' ? leaf('repisas', k) : e.adentro === 'tubo' ? leaf(k > 1 ? 'tubo2' : 'tubo') : e.adentro === 'cajones' ? { ...leaf('cajones', k), interno: true as const } : undefined
      l = { ...l, ...(d && { dentro: d }), ...(e.abre === 'arriba' && { abatible: true as const }) }
      if (e.adentro === 'no_se_ve') oculto.push(l.id)
    }
    if (e.vidrio && (e.lleva === 'puertas' || l.fill === 'repisas') && !l.corrediza && !l.abatible) l = { ...l, vidrio: true }
    if (l.fill === 'cajones' && e.cajones.length === n) pct.set(l.id, e.cajones)
    if (e.color && cuantosFrentes(l)) l = { ...l, tonos: Array.from({ length: cuantosFrentes(l) }, () => e.color!) }
    if (e.duda) { revisa.push({ id: l.id, que: e.duda }); dudas.push(`${donde}${e.duda}`) }
    return l
  }
  const grupo = (dir: 'col' | 'row', parts: DNode[], p: number[]) => { const g = juntos(dir, parts); if (parts.length > 1) pct.set(g.id, p); return g }
  const [fuera, por] = f.acomodo === 'columnas' ? (['col', 'row'] as const) : (['row', 'col'] as const)
  let root: DNode = f.partes.length ? grupo(fuera, f.partes.map((p, i) => grupo(por, p.espacios.map((e, j) => hoja(e, NIVEL(f, i, j))), p.espacios.map((e) => e.mide))), f.partes.map((p) => p.mide)) : leaf()
  const tapado = f.frente.puertas > 0
  // Atrás de las puertas del frente no van otras puertas.
  const tapa = (n: DNode) => { const l = conPuertas(f.frente.puertas, f.frente.corredizas, f.partes.length ? internos(n) : undefined); if (!f.partes.length) oculto.push(l.id); return l }
  if (tapado && f.maletero.puertas) root = tapa(root)
  if (f.maletero.mide > 0) { root = grupo('row', [f.maletero.puertas ? conPuertas(f.maletero.puertas, false) : leaf(), root], [f.maletero.mide, 100 - f.maletero.mide]); if (root.kind === 'split') root.maletero = true }
  if (tapado && !f.maletero.puertas) root = tapa(root)

  // Lo que se dijo manda.
  const { dicho } = o, cols = f.acomodo === 'columnas' ? f.partes.length : Math.max(0, ...f.partes.map((p) => p.espacios.length)), nCol = dicho.columnas ?? dicho.torres ?? dicho.secciones
  if (cols && ((nCol !== undefined && nCol !== cols) || (dicho.divisiones !== undefined && dicho.divisiones !== cols - 1))) return undefined
  const cajonesDe = (l: Leaf) => (l.fill === 'cajones' ? Math.max(1, int(l.n)) : 0), hay = (de: (l: Leaf) => number) => hojas(root).reduce((a, l) => a + de(l), 0)
  const corre = dicho.corredizas ?? dicho.corrediza
  // Lo pidió abierto y en la foto está cerrado: no se sabe qué lleva.
  if (dicho.puertas === 0) { if (closet && oculto.length) return undefined; root = sinPuerta(root) }
  else if (closet && !hay(puertasDe) && (dicho.puertas ?? o.normal?.puertas)) root = conPuertas(dicho.puertas ?? o.normal!.puertas, !!(corre ?? o.normal?.corrediza), internos(root))
  if (corre === 0) root = enHojas(root, ({ corrediza: _c, ...l }) => l)
  // Pidió corredizas y en la foto son de bisagra: en un clóset van en todo el frente; en lo demás, no se adivina.
  else if (corre && hay(puertasDe) && !hojas(root).some((l) => l.corrediza)) { if (!closet || oculto.length) return undefined; root = conPuertas(dicho.puertas ?? o.normal?.puertas ?? 2, true, internos(sinPuerta(root))) }
  const conP = ajusta(root, puertasDe, (l, n) => ({ ...l, fill: n === 1 ? 'puerta' : 'puertas', n: n > 2 ? n : 0 }), dicho.puertas)
  if (!conP || hojas(conP).some((l) => l.corrediza && l.fill === 'puerta')) return undefined
  root = conP
  const vistos = oculto.filter((id) => findNode(root, id))
  if (dicho.cajones === 0) root = enHojas(root, (l) => (cajonesDe(l) ? { ...leaf(), id: l.id } : l))
  else if (!(closet && vistos.length && !hay(cajonesDe))) {
    const conC = ajusta(root, cajonesDe, (l, n) => { pct.delete(l.id); return { ...l, n } }, dicho.cajones)
    if (!conC) return undefined
    root = conC
  }
  const quedan = closet && vistos.length && !hay(cajonesDe) ? (dicho.cajones ?? o.normal?.cajones ?? 0) : 0
  const repisas = dicho.repisas ?? dicho.entrepanos

  const zoclo = patas ? 0 : apoyo === 'zoclo' ? Math.max(40, Math.min(150, f.base.mide > 0 ? Math.round((mide.alto * f.base.mide) / 1000) * 10 : 80)) : 0
  const cub = f.cubierta === 'postformado' ? 'post' as const : f.cubierta === 'piedra' ? 'piedra' as const : undefined
  const arma = (r: DNode): BaseState => armaDiseno({ root: r, zoclo, ...(zoclo && { amarre: true as const }), ...(f.cubierta === 'tablero' && { tapa: true as const }), ...(apoyo === 'colgado' && !patas && { soportes: mide.ancho > 1200 ? 3 : 2 }), ...(cub && { resto: { cubierta: { ...TAPA, mat: cub, esp: CUBIERTA_ESP[cub] } } }) }, { key: b.key, ...(o.nombre && { nombre: o.nombre }), values: b.values, opts: b.opts, mide })
  // `armaDiseno` guarda en el origen el mueble de antes; el que se arma lleva las patas, el fondo y las ruedas de la foto.
  const con = (r: DNode, x = s): BaseState => { const y = arma(r); return { ...y, opts: x.opts, design: { ...y.design!, fondo: x.opts.fondo !== 'ninguno' } } }

  // De afuera hacia adentro: cada grupo se mide cuando ya se sabe cuánto lugar le toca. Si con lo que se vio no cabe, todo parejo.
  const cabe = (x: BaseState) => { const L = acomodoDe(x, cfg); return L.ok && !L.faltas.length }
  const conMedidas = (): BaseState => {
    let x = con(root)
    const cambia = (id: string, fn: (n: DNode) => DNode) => { const ve = (n: DNode): DNode => (n.id === id ? fn(n) : n.kind === 'split' ? { ...n, parts: n.parts.map(ve) } : n.dentro ? { ...n, dentro: ve(n.dentro) } : n); x = { ...x, design: { ...x.design!, root: ve(x.design!.root) } } }
    const orden = (n: DNode): string[] => (n.kind === 'split' ? [n.id, ...n.parts.flatMap(orden)] : [n.id, ...(n.dentro ? orden(n.dentro) : [])])
    for (const id of orden(root)) {
      const p = pct.get(id)
      if (!p) continue
      const L = acomodoDe(x, cfg), n = findNode(x.design!.root, id)!
      if (n.kind === 'split') { const sz = L.splits[id]; if (sz) cambia(id, (y) => ({ ...y, sizes: parejas(p, sz.reduce((a, q) => a + q, 0)) }) as DNode); continue }
      const altos = parejas([...p].reverse(), L.boxes.filter((q) => q.ref?.node === id && q.ref.part === 'cajon').reduce((a, q) => a + q.h, 0)).map((q) => (q === null ? null : Math.max(CAJON_MIN, q)))
      if (altos.some((q) => q !== null)) cambia(id, (y) => ({ ...y, altos }) as DNode)
    }
    return x
  }
  const termina = (x: BaseState): BaseState | undefined => {
    if (!vistos.length) return cabe(x) ? x : undefined
    const L = acomodoDe(x, cfg), alto = Math.max(0, ...[...L.regions, ...L.adentro].filter((r) => vistos.includes(r.id)).map((r) => r.h))
    // Lo que se dijo o, si no, una repisa por cada 40 cm; en un clóset, lo de siempre.
    const y = llena(x, vistos, cfg, repisas ?? (closet ? 0 : Math.max(0, Math.min(5, Math.round(alto / 400) - 1))), quedan)
    return cabe(y) ? y : undefined
  }
  let base = termina(conMedidas())
  if (!base) { base = termina(con(root)); if (base) dudas.push('Con lo que se ve no cabía todo: repartí los espacios parejos.') }
  if (!base) return undefined

  const L = acomodoDe(base, cfg)
  // Lo contado aparte tiene que salir igual.
  if ((dicho.cajones !== undefined && L.cajones !== dicho.cajones) || (dicho.puertas !== undefined && L.puertas !== dicho.puertas)) return undefined
  const repisasHay = L.boxes.filter((x) => x.ref?.part === 'repisa' || x.ref?.part === 'repisa_fija').length, tubosHay = hojas(base.design!.root).reduce((a, l) => a + tubosDe(l), 0)
  if (repisas !== undefined && !vistos.length && !hojas(base.design!.root).some((l) => l.fill === 'repisas' && l.n === repisas) && repisas !== repisasHay && repisas !== repisasHay - 1) dudas.push(`Dijiste ${repisas} repisas y en el 3D quedaron ${repisasHay}. Revisa.`)
  const tubos = dicho.tubos ?? dicho.tubo
  if (tubos !== undefined && tubos !== tubosHay) dudas.push(`Dijiste ${tubos} ${tubos === 1 ? 'tubo' : 'tubos'} y en el 3D ${tubosHay === 1 ? 'quedó 1' : `quedaron ${tubosHay}`}. Revisa.`)
  const { id } = base.design!.root
  for (const k of ['ancho', 'alto'] as const) if (o.sinMedida?.[k]) revisa.push({ id, que: `${SIN_MEDIDA[k]}: confírmalo.` })
  // Con las repisas dichas ya no hay qué preguntar.
  if (repisas === undefined) for (const v of vistos) revisa.push({ id: v, que: `${SIN_VER}: puse lo normal.` })
  // Los colores y las jaladeras de la foto. Sin jaladera a la vista no se cambia la de siempre.
  const { colores = {}, jaladera = 'no_se_ve', shaker } = f.acabado ?? {}
  if (Object.keys(colores).length) base = { ...base, design: tonosSin({ ...base.design!, tonos: colores }, '') }
  if (shaker) base = { ...base, opts: { ...base.opts, frente: 'shaker' } }
  if (dicho.gola) { const j = setJala(base, { k: 'gola' }, undefined, cfg); if (j.ok) base = j.base }
  if (jaladera !== 'no_se_ve' && L.puertas + L.cajones && dicho.gola === undefined && dicho.pushOpen === undefined && dicho.jaladera === undefined) { const j = setJala(base, { k: jaladera }, undefined, cfg); if (j.ok) base = j.base }
  return { base: conLista({ ...base, design: limpia({ ...base.design!, revisa }) }, b, cfg), dudas: dudas.slice(0, 5), sinVer: repisas === undefined ? vistos.length : 0, cajones: L.cajones, puertas: L.puertas }
}

// ── Contestar lo que se preguntó ────────────────────────────────────────────────────────────────────────────────────
/** Lo que se le puede contestar a un mueble de 3D con los botones: cuántas repisas lleva adentro lo que no se ve y, en un clóset por metro, sus puertas. */
export function camposDeFoto(b: BaseState, cfg: Taller): Record<string, number> {
  if (b.key !== DESIGN_KEY || !b.design) return {}
  const ids = sinVer(b.design), ls = hojas(b.design.root).filter((l) => ids.includes(l.id)), rs = (l: Leaf) => (l.dentro ? hojas(l.dentro) : []).reduce((a, x) => a + (x.fill === 'repisas' ? x.n : 0), 0)
  return {
    ...(ls.length && { repisasAdentro: esCloset(b.design.origen?.key ?? '') ? ls.reduce((a, l) => a + rs(l), 0) : rs(ls[0]) }),
    ...(CLOSET_POR_METRO.includes(b.design.origen?.key ?? '') && !b.design.cuerpos?.length && { puertas: acomodoDe(b, cfg).puertas }),
  }
}
/** Pone lo que se contestó. `b` ya trae las medidas nuevas; `antes`, las que tenía: lo que se midió por porcentaje crece con ellas. */
export function contestaFoto(antes: BaseState, b: BaseState, v: Record<string, number>, tocados: Set<string>, cfg: Taller): BaseState {
  if (b.key !== DESIGN_KEY || !b.design) return b
  let d = b.design
  for (const [k, dir] of [['ancho', 'col'], ['alto', 'row']] as const) {
    if (!tocados.has(k) || !d.revisa?.some((r) => r.que.startsWith(SIN_MEDIDA[k]))) continue
    const x = b.values[k] / antes.values[k], por = (l: (number | null)[]) => l.map((q) => (q === null ? null : Math.max(ESPACIO_MIN, r5(q * x))))
    const crece = (n: DNode): DNode => (n.kind === 'split' ? { ...n, parts: n.parts.map(crece), ...(n.dir === dir && { sizes: por(n.sizes) }) } : { ...n, ...(k === 'alto' && n.altos && { altos: por(n.altos).map((q) => (q === null ? null : Math.max(CAJON_MIN, q))) }), ...(n.dentro && { dentro: crece(n.dentro) }) })
    d = limpia({ ...d, root: crece(d.root) }, (r) => r.que.startsWith(SIN_MEDIDA[k]))
  }
  let s = d === b.design ? b : { ...b, design: d }
  const ids = sinVer(d)
  if (tocados.has('repisasAdentro') && ids.length) {
    const cajones = hojas(d.root).filter((l) => ids.includes(l.id)).reduce((a, l) => a + (l.dentro ? hojas(l.dentro) : []).reduce((q, y) => q + (y.fill === 'cajones' ? int(y.n) : 0), 0), 0)
    s = llena(s, ids, cfg, int(v.repisasAdentro), cajones)
    s = { ...s, design: limpia(s.design!, (r) => r.que.startsWith(SIN_VER)) }
  }
  if (tocados.has('puertas') && CLOSET_POR_METRO.includes(d.origen?.key ?? '')) {
    const n = int(v.puertas), hoy = acomodoDe(s, cfg).puertas
    if (n !== hoy) s = { ...s, design: n ? cerrado(s.design!, n, hojas(s.design!.root).some((l) => !!l.corrediza)) : abierto(s.design!) }
  }
  return s
}
