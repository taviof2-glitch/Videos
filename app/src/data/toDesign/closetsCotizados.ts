// «Crear su 3D» de lo cotizado sin piezas: el clóset por medidas, el clóset por metro y el clóset sencillo del Cotizador.
// Del clóset solo se saben sus medidas y sus conteos, así que se arma uno NUEVO que se puede editar: mide lo mismo por fuera, lleva las
// mismas puertas, cajones, repisas y tubos, y vale lo mismo por metro. Siempre se dice que es nuevo. No guarda nada.
import { acomodoDe, calcBase, closetDe, defaultOpts, fieldIssues, templateOf, type BaseState } from '../bases'
import { setEmpotrado } from '../designEdit'
import { sellarBase } from '../carpentry'
import { conTope } from '../altos'
import { closetLayout, hasMaletero, altoMaletero, outerSides, puertasMaletero, type CutSpec } from '../cutlist'
import { DESIGN_KEY, leaf, split, type DNode } from '../design'
import { cmTexto } from '../medida'
import { closetCompleto, precioCloset, type Closet } from '../precioMetro'
import { closetDeMedidas, simpleState, type QuoterConfig, type SimpleCloset } from '../quoter'
import { armaDiseno, toDesign } from '../toDesign'
import { conAparte, presta, seccion } from './closets'
import { conPuertas, int, juntos, reparte } from './comun'

export type Creado3D = { base: BaseState; /** Lo que hay que decirle al dueño antes de guardarlo; la primera línea dice que es nuevo. */ avisos: string[] } | { no: string }
type Opts = Partial<Pick<BaseState['opts'], 'suave' | 'veta' | 'esp' | 'dificil' | 'cobro' | 'tv'>>

const nuevo = (por: 'medidas' | 'metro') => `Se cotizó por ${por}, así que este 3D se armó nuevo con sus mismas medidas, puertas y cajones. Revisa dónde quedó cada cosa antes de cortar.`
/** Una columna: su ancho por dentro (nada = lo que sobre) y lo que lleva. */
type Columna = { ancho: number | null; cajones: number; repisas: number; tubos: number }

/** Arma el clóset y revisa que quepa, que lleve lo mismo y que valga lo mismo. */
function crea(x0: Closet, cols: Columna[], maletero: number, cfg: QuoterConfig, o: Opts, nombre: string, por: 'medidas' | 'metro', empotrado = false, /** Puertas propias del maletero. */ aparte = 0): Creado3D {
  const tv = o.tv ?? 4, x: Closet = { ...x0, paredes: !conTope(tv) ? undefined : empotrado ? 0 : o.dificil ? 2 : 1 }
  // Son las opciones de siempre: con otras, el precio por metro subiría por algo que no se cotizó.
  const opts: BaseState['opts'] = { ...defaultOpts(cfg, templateOf(DESIGN_KEY)), ...o, fondo: x.sinFondo ? 'ninguno' : 'sobrepuesto', tv }, e = opts.esp
  const corr = x.corrediza && x.puertas > 0, k = corr ? Math.max(2, x.puertas) : x.puertas, arriba = maletero && !conTope(tv) ? maletero - e : maletero, alto = x.alto - 2 * e - (arriba ? arriba + e : 0)
  const abajo = juntos('col', cols.map((c) => seccion({ alto, e, tubos: c.tubos, repisas: c.repisas, cajones: c.cajones, tapado: k > 0, presta: presta(x.repisas, x.ancho) })), cols.map((c) => c.ancho))
  const dentro: DNode = !arriba || aparte ? abajo : { ...(abajo.kind === 'split' && abajo.dir === 'row' ? split('row', [leaf(), ...abajo.parts], [arriba, ...abajo.sizes]) : split('row', [leaf(), abajo], [arriba, null])), maletero: true }
  const values = { ancho: x.ancho, alto: x.alto, fondo: x.fondo }
  const caja = armaDiseno({ zoclo: 0, root: arriba && aparte ? conAparte(aparte, conPuertas(k, dentro, corr), arriba) : conPuertas(k, dentro, corr) }, { key: 'cot_closet', nombre, values, opts, mide: values }), base = empotrado ? setEmpotrado(caja, true) : caja, L = acomodoDe(base, cfg)
  const mal = [...new Set([...Object.values(fieldIssues(base, {}, cfg)).filter((i) => i.level === 'error').map((i) => i.text), ...L.faltas.map((f) => f.texto)])]
  if (!L.ok || mal.length) return { no: `Con lo que se cotizó no se puede armar un clóset pieza por pieza. ${mal.join(' ')}`.trim() }
  const y = closetDe(base)!, precio = calcBase(sellarBase(base, tv), cfg).precio, antes = precioCloset({ ...x, puertas: k }, cfg)
  if (y.puertas !== k || y.cajones !== x.cajones || y.tubos !== x.tubos || (antes != null && Math.abs((precio ?? 0) - antes) > 0.5)) return { no: 'Con estas medidas el 3D no sale igual a lo que se cotizó: corrige sus medidas y vuelve a intentar.' }
  return { base, avisos: [nuevo(por)] }
}

/** El 3D de un clóset cotizado por medidas (`cutSpecOf`): torres de 60 a los lados con sus cajones y repisas, y los tubos en lo que queda libre. */
export function closetPorMedidas(s: CutSpec, cfg: QuoterConfig, o: Opts = {}, nombre = 'Clóset'): Creado3D {
  if (s.kind !== 'closet') return { no: 'Solo los clósets cotizados por medidas se arman aquí.' }
  const x = closetDeMedidas(s), e = o.esp ?? s.grosor ?? cfg.esp, { n, espacios } = closetLayout(s), c = int(s.cajones), r = int(s.entrepanos)
  // Lo que queda libre entre torres tiene que servir para colgar; si es muy poco, las torres toman todo el ancho.
  const libres = espacios && (x.ancho - 600 * n) / espacios - (n === 1 ? e : 0) >= 250 ? espacios : 0, t = int(x.tubos), ts = reparte(t, libres || n)
  const cols: Columna[] = []
  for (let i = 0; i < n; i++) {
    cols.push({ ancho: libres ? 600 - 2 * e : null, cajones: c, repisas: r, tubos: libres ? 0 : ts[i] })
    if (i < libres) cols.push({ ancho: null, cajones: 0, repisas: 0, tubos: ts[i] })
  }
  // Se cotizó empotrado: sale solo con su marco. Si así no cabe, con sus laterales, y se avisa.
  const arma = (emp: boolean) => crea({ ...x, tubos: t }, cols, hasMaletero(s) ? altoMaletero(s) * 10 : 0, cfg, { ...o, esp: e, ...(s.dificil && { dificil: true }), ...(s.cobro && { cobro: s.cobro }) }, nombre, 'medidas', emp, s.aparte && int(s.puertas) ? puertasMaletero(s) : 0)
  const emp = outerSides(s) === 0 ? arma(true) : undefined, va = !!emp && !('no' in emp), d = va ? emp! : arma(false)
  if ('no' in d) return d
  return { ...d, avisos: [...d.avisos, ...(va ? ['Va empotrado entre muros: solo lleva su marco. Si no, quítale «Clóset empotrado».'] : outerSides(s) < 2 ? ['En el 3D lleva sus dos laterales.'] : []), ...(t && !libres ? ['No queda espacio libre para colgar: los tubos van dentro de las torres.'] : [])] }
}

/** El 3D de un clóset cotizado solo por metro: el clóset completo de ese largo, de 2.40 de alto y 60 de fondo. */
export function closetPorMetro(metros: number, cfg: QuoterConfig, { sinFondo, paredes, ...o0 }: Opts & { sinFondo?: boolean; paredes?: 1 | 2 } = {}, nombre = 'Clóset'): Creado3D {
  const ancho = Math.round(metros * 1000)
  if (!(ancho >= 400)) return { no: 'Para armar su 3D dile primero cuántos metros mide (de 40 cm en adelante).' }
  const x = closetCompleto({ ancho, alto: 2400, fondo: 600, puertas: 1, corrediza: false, cajones: 0, repisas: 0, tubos: 0 }, cfg), n = Math.max(1, Math.round(ancho / 900)), cs = reparte(x.cajones, n)
  const o: Opts = { tv: 4, ...o0, ...(paredes === 2 && { dificil: true }) }, arma = (emp: boolean) => crea({ ...x, tubos: n, sinFondo }, cs.map((c) => ({ ancho: null, cajones: c, repisas: 0, tubos: 1 })), altoMaletero(o) * 10, cfg, o, nombre, 'metro', emp), emp = paredes || !conTope(o.tv) ? undefined : arma(true), va = !!emp && !('no' in emp), d = va ? emp! : arma(false)
  return 'no' in d ? d : { ...d, avisos: [...d.avisos, ...(va ? ['Va empotrado entre muros: solo lleva su marco. Si lleva paredes, quítale «Clóset empotrado».'] : []), `Solo se sabían sus metros: se puso de ${cmTexto(2400)} cm de alto y ${cmTexto(600)} de fondo. Cámbialo a sus medidas de verdad.`] }
}

/** El 3D del clóset sencillo del Cotizador: ese sí tiene sus piezas y sale igual. */
export function sencilloPorMedidas(s: SimpleCloset, cfg: QuoterConfig): Creado3D {
  const d = toDesign(simpleState(s, cfg), cfg)
  return 'no' in d ? d : { base: d.base, avisos: d.perdidas }
}
