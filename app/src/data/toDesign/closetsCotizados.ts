// «Crear su 3D» de lo cotizado sin piezas: el clóset por medidas, el clóset por metro y el clóset sencillo del Cotizador.
// Del clóset solo se saben sus medidas y sus conteos, así que se arma uno NUEVO que se puede editar: mide lo mismo por fuera, lleva las
// mismas puertas, cajones, repisas y tubos, y vale lo mismo por metro. Siempre se dice que es nuevo. No guarda nada.
import { acomodoDe, calcBase, closetDe, defaultOpts, fieldIssues, templateOf, type BaseState } from '../bases'
import { setEmpotrado } from '../designEdit'
import { sellarBase } from '../carpentry'
import { conTope } from '../altos'
import { closetLayout, comoCasa, PUERTA_CLOSET, hasMaletero, altoMaletero, outerSides, puertasMaletero, type CutSpec } from '../cutlist'
import { CAJONERA, cajonera, conMaleteroAtras, DESIGN_KEY, leaf, split, type DNode, type Leaf } from '../design'
import { cmTexto } from '../medida'
import { closetCompleto, precioCloset, type Closet } from '../precioMetro'
import { closetDeMedidas, simpleState, type QuoterConfig, type SimpleCloset } from '../quoter'
import { armaDiseno, porDentro, toDesign } from '../toDesign'
import { conAparte, presta, seccion } from './closets'
import { armando, conPuertas, espacio, int, juntos, reparte } from './comun'

export type Creado3D = { base: BaseState; /** Lo que hay que decirle al dueño antes de guardarlo; la primera línea dice que es nuevo. */ avisos: string[] } | { no: string }
type Opts = Partial<Pick<BaseState['opts'], 'suave' | 'veta' | 'esp' | 'dificil' | 'cobro' | 'tv'>>

const nuevo = (por: 'medidas' | 'metro') => `Se cotizó por ${por}, así que este 3D se armó nuevo con sus mismas medidas, puertas y cajones. Revisa dónde quedó cada cosa antes de cortar.`
/** Una columna: su ancho por dentro (nada = lo que sobre) y lo que lleva. */
type Columna = { ancho: number | null; cajones: number; repisas: number; tubos: number }

/** Arma el clóset y revisa que quepa, que lleve lo mismo y que valga lo mismo. */
function crea(x0: Closet, cols: Columna[], maletero: number, cfg: QuoterConfig, o: Opts, nombre: string, por: 'medidas' | 'metro', empotrado = false, /** Puertas propias del maletero. */ aparte = 0, /** Ya armado, como el clóset de la casa. */ propio?: DNode): Creado3D {
  const tv = o.tv ?? 4, x: Closet = { ...x0, paredes: !conTope(tv) ? undefined : empotrado ? 0 : o.dificil ? 2 : 1 }
  // Son las opciones de siempre: con otras, el precio por metro subiría por algo que no se cotizó.
  const opts: BaseState['opts'] = { ...defaultOpts(cfg, templateOf(DESIGN_KEY)), ...o, fondo: x.sinFondo ? 'ninguno' : 'sobrepuesto', tv }, e = opts.esp
  const corr = x.corrediza && x.puertas > 0, k = corr ? Math.max(2, x.puertas) : x.puertas, arriba = maletero && !conTope(tv) ? maletero - e : maletero, alto = x.alto - 2 * e - (arriba ? arriba + e : 0)
  const abajo = armando(porDentro(opts), () => juntos('col', cols.map((c) => seccion({ alto, e, tubos: c.tubos, repisas: c.repisas, cajones: c.cajones, tapado: k > 0, presta: presta(x.repisas, x.ancho) })), cols.map((c) => c.ancho)))
  const dentro: DNode = !arriba || aparte ? abajo : { ...(abajo.kind === 'split' && abajo.dir === 'row' ? split('row', [leaf(), ...abajo.parts], [arriba, ...abajo.sizes]) : split('row', [leaf(), abajo], [arriba, null])), maletero: true }
  const values = { ancho: x.ancho, alto: x.alto, fondo: x.fondo }
  const caja = armaDiseno({ zoclo: 0, root: propio ?? (arriba && aparte ? conAparte(aparte, conPuertas(k, dentro, corr), arriba) : conPuertas(k, dentro, corr)) }, { key: 'cot_closet', nombre, values, opts, mide: values }), base = empotrado ? setEmpotrado(caja, true) : caja, L = acomodoDe(base, cfg)
  const mal = [...new Set([...Object.values(fieldIssues(base, {}, cfg)).filter((i) => i.level === 'error').map((i) => i.text), ...L.faltas.map((f) => f.texto)])]
  if (!L.ok || mal.length) return { no: `Con lo que se cotizó no se puede armar un clóset pieza por pieza. ${mal.join(' ')}`.trim() }
  const y = closetDe(base)!, precio = calcBase(sellarBase(base, tv), cfg).precio, antes = precioCloset({ ...x, puertas: k }, cfg)
  if (y.puertas !== k || y.cajones !== x.cajones || y.tubos !== x.tubos || (antes != null && Math.abs((precio ?? 0) - antes) > 0.5)) return { no: 'Con estas medidas el 3D no sale igual a lo que se cotizó: corrige sus medidas y vuelve a intentar.' }
  return { base, avisos: [nuevo(por)] }
}

/** Una puerta de clóset más ancha que esto se vence; más angosta, no sirve. */
const PUERTA_ANCHA = () => PUERTA_CLOSET.max * 10, PUERTA_ANGOSTA = () => PUERTA_CLOSET.min * 10
type Casa = { cajoneras: { cajones: number; repisas: number }[]; /** Puertas de cada tramo entre cajoneras. */ puertas: number[]; tubos: number; maletero: number; /** El maletero lleva sus propias puertas. */ aparte?: boolean }
/**
 * El clóset de la casa: cajoneras de 50 cm con su puerta arriba y los cajones a la vista, y entre ellas las puertas grandes con los tubos atrás.
 * Nada si a ese ancho las puertas quedarían muy anchas o muy angostas.
 */
function deLaCasa(ancho: number, { cajoneras, puertas, tubos, maletero, aparte }: Casa): DNode | undefined {
  const tramo = (ancho - 500 * cajoneras.length) / puertas.length, cols: DNode[] = [], sizes: (number | null)[] = [], arriba: Leaf[] = [], atras = aparte ? 0 : maletero
  if (!cajoneras.length || puertas.some((k) => k < 1 || tramo / k > PUERTA_ANCHA() + 1 || tramo / k < PUERTA_ANGOSTA())) return undefined
  // Un tramo de 3 puertas va en una de una y otra de dos, para que haya donde atornillar las bisagras.
  const grupos = puertas.map((k) => [...(k % 2 ? [1] : []), ...Array<number>(Math.floor(k / 2)).fill(2)]), todos = grupos.flat(), suyos = todos.map(() => 0)
  // Los tubos: primero dos en cada par de puertas y lo que sobre en las sencillas.
  let quedan = tubos
  for (const cuantas of [2, 1]) for (let v = 0; v < 2; v++) todos.forEach((g, i) => { if (g === cuantas && quedan > 0) { suyos[i]++; quedan-- } })
  if (quedan > 0) return undefined
  let g = 0
  const cajon = (i: number) => { cols.push(cajonera(cajoneras[i].cajones, cajoneras[i].repisas, atras)); sizes.push(CAJONERA); arriba.push(leaf('puerta')) }
  for (let i = 0; i < Math.max(cajoneras.length, puertas.length); i++) {
    if (i < cajoneras.length) cajon(i)
    if (i < puertas.length) for (const k of grupos[i]) {
      const t = suyos[g++]
      cols.push(conMaleteroAtras(espacio(k, 0), t ? leaf(t === 1 ? 'tubo' : 'tubo2') : leaf(), atras))
      sizes.push(k === 1 && grupos[i].length > 1 ? Math.round(tramo / puertas[i]) - 15 : null)
      arriba.push(espacio(k, 0))
    }
  }
  const abajo = split('col', cols, sizes)
  return aparte && maletero ? { ...split('row', [split('col', arriba, [...sizes]), abajo], [maletero, null]), maletero: true } : abajo
}

/** El 3D de un clóset cotizado por medidas (`cutSpecOf`): torres a los lados (de 50 las nuevas) con sus cajones y repisas, y los tubos en lo que queda libre. */
export function closetPorMedidas(s: CutSpec, cfg: QuoterConfig, o: Opts = {}, nombre = 'Clóset'): Creado3D {
  if (s.kind !== 'closet') return { no: 'Solo los clósets cotizados por medidas se arman aquí.' }
  const x = closetDeMedidas(s), e = o.esp ?? s.grosor ?? cfg.esp, { n, espacios, ancho: T } = closetLayout(s), torre = T * 10, c = int(s.cajones), r = int(s.entrepanos)
  // Lo que queda libre entre torres tiene que servir para colgar; si es muy poco, las torres toman todo el ancho.
  const libres = espacios && (x.ancho - torre * n) / espacios - (n === 1 ? e : 0) >= 250 ? espacios : 0, t = int(x.tubos), ts = reparte(t, libres || n)
  const cols: Columna[] = []
  for (let i = 0; i < n; i++) {
    cols.push({ ancho: libres ? torre - 2 * e : null, cajones: c, repisas: r, tubos: libres ? 0 : ts[i] })
    if (i < libres) cols.push({ ancho: null, cajones: 0, repisas: 0, tubos: ts[i] })
  }
  // Se cotizó empotrado: sale solo con su marco. Si así no cabe, con sus laterales, y se avisa.
  const mal = hasMaletero(s) ? altoMaletero(s) * 10 : 0, casa = comoCasa(s)
  // Si sus puertas alcanzan, va como el clóset de la casa; si no, con todas las puertas al frente y las torres atrás.
  const propio = casa ? deLaCasa(x.ancho, { cajoneras: Array.from({ length: n }, () => ({ cajones: c, repisas: r })), puertas: casa.tramos, tubos: t, maletero: mal, aparte: !!s.aparte }) : undefined
  const de = (emp: boolean, p?: DNode) => crea({ ...x, tubos: t }, cols, mal, cfg, { ...o, esp: e, ...(s.dificil && { dificil: true }), ...(s.cobro && { cobro: s.cobro }) }, nombre, 'medidas', emp, s.aparte && int(s.puertas) ? puertasMaletero(s) : 0, p)
  const arma = (emp: boolean) => { const d = propio && de(emp, propio); return d && !('no' in d) ? d : de(emp) }
  const emp = outerSides(s) === 0 ? arma(true) : undefined, va = !!emp && !('no' in emp), d = va ? emp! : arma(false)
  if ('no' in d) return d
  if (s.sinFijo && d.base.design) d.base = { ...d.base, design: { ...d.base.design, v: 2, fijo: { si: false } } }
  return { ...d, avisos: [...d.avisos, ...(va ? ['Va empotrado entre muros: solo lleva su marco. Si no, quítale «Clóset empotrado».'] : outerSides(s) < 2 ? ['En el 3D lleva sus dos laterales.'] : []), ...(t && !libres && !propio ? ['No queda espacio libre para colgar: los tubos van dentro de las torres.'] : [])] }
}

/** El 3D de un clóset cotizado solo por metro: el clóset completo de ese largo, armado como el de la casa: de 2.60 de alto (con su fijo) y 60 de fondo. */
export function closetPorMetro(metros: number, cfg: QuoterConfig, { sinFondo, paredes, ...o0 }: Opts & { sinFondo?: boolean; paredes?: 1 | 2 } = {}, nombre = 'Clóset'): Creado3D {
  const ancho = Math.round(metros * 1000)
  if (!(ancho >= 400)) return { no: 'Para armar su 3D dile primero cuántos metros mide (de 40 cm en adelante).' }
  const o: Opts = { tv: 5, ...o0, ...(paredes === 2 && { dificil: true }) }, nueva = conTope(o.tv)
  const completo = (alto: number): Closet => ({ ...closetCompleto({ ancho, alto, fondo: 600, puertas: 1, corrediza: false, cajones: 0, repisas: 0, tubos: 0 }, cfg), sinFondo })
  const mal = altoMaletero(o) * 10, empieza = !paredes && nueva
  const intenta = (hace: (emp: boolean) => Creado3D): [Creado3D, boolean] => { const d = empieza ? hace(true) : undefined; return d && !('no' in d) ? [d, true] : [hace(false), false] }
  let alto = 2600, [d, va] = nueva ? intenta((emp) => casaPorMetro(completo(alto), mal, cfg, o, nombre, emp)) : [{ no: '' } as Creado3D, false]
  if ('no' in d) {
    // Muy angosto o con otros cajones por metro: columnas parejas con las puertas al frente.
    alto = 2400
    const x = completo(alto), n = Math.max(1, Math.round(ancho / 900)), cs = reparte(x.cajones, n);
    [d, va] = intenta((emp) => crea({ ...x, tubos: n }, cs.map((c) => ({ ancho: null, cajones: c, repisas: 0, tubos: 1 })), mal, cfg, o, nombre, 'metro', emp))
  }
  return 'no' in d ? d : { ...d, avisos: [...d.avisos, ...(va ? ['Va empotrado entre muros: solo lleva su marco. Si lleva paredes, quítale «Clóset empotrado».'] : []), `Solo se sabían sus metros: se puso de ${cmTexto(alto)} cm de alto y ${cmTexto(600)} de fondo. Cámbialo a sus medidas de verdad.`] }
}
/** El clóset de la casa a ese largo, sin que se mueva su precio por metro: una cajonera por cada 6 cajones que ya incluye el metro. */
function casaPorMetro(x: Closet, maletero: number, cfg: QuoterConfig, o: Opts, nombre: string, emp: boolean): Creado3D {
  const no = { no: 'No sale como el clóset de la casa.' }, incluye = (cfg.closetCaj * x.ancho) / 1000, n = Math.max(1, Math.floor(incluye / 3 + 1e-9)), tramos = Math.max(1, n - 1)
  // Un cajón menos de los que incluye no mueve el precio; de preferencia 3 por cajonera.
  const cajones = Math.min(Math.floor(incluye + 1e-9), Math.max(3 * n, Math.ceil(incluye - 1 - 1e-9)))
  if (cajones < n) return no
  const libre = (x.ancho - 500 * n) / tramos, k = Math.max(1, Math.ceil(libre / PUERTA_ANCHA() - 1e-9)), puertas = Array<number>(tramos).fill(k)
  const pares = tramos * Math.floor(k / 2), caben = Math.max(1, Math.floor(x.ancho / 600 + 1e-9)), tubos = Math.min(caben, pares ? 2 * pares + tramos * (k % 2) : tramos)
  const root = deLaCasa(x.ancho, { cajoneras: reparte(cajones, n).map((c) => ({ cajones: c, repisas: 2 })), puertas, tubos, maletero })
  if (!root) return no
  const y: Closet = { ...x, puertas: n + tramos * k, cajones, tubos }, paredes = emp ? 0 : o.dificil ? 2 : 1
  if (Math.abs((precioCloset({ ...y, paredes }, cfg) ?? 0) - (precioCloset({ ...x, paredes }, cfg) ?? 0)) > 0.5) return no
  return crea(y, [], maletero, cfg, o, nombre, 'metro', emp, 0, root)
}

/** El 3D del clóset sencillo del Cotizador: ese sí tiene sus piezas y sale igual. */
export function sencilloPorMedidas(s: SimpleCloset, cfg: QuoterConfig): Creado3D {
  const d = toDesign(simpleState(s, cfg), cfg)
  return 'no' in d ? d : { base: d.base, avisos: d.perdidas }
}
