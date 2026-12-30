// Clósets, roperos, zapateras, lockers y gabinetes altos. Los clósets y roperos se siguen cobrando por metro (ver `closetDe`).
import { conTope, MALETERO_MM } from '../altos'
import { patasDe, type BaseOpts } from '../bases'
import { CAJONERA, leaf, split, type Cuerpo, type Design, type DNode, type Leaf, type PiezaLibre } from '../design'
import { conPuertas, espacio, int, juntos, paraCajones, paraFrente, reparte, TAPA, type Arma, type Familia } from './comun'

/** Techo encima de los laterales, sin volar. */
const TECHO = { cubierta: { ...TAPA, vuelo: { f: 0, i: 0, d: 0 } } }
const NIVELADORAS = { armado: { fondo: 'sobrepuesto' as const, niveladoras: 4 } }
/** Repisas (y tubos) que ya van en el metro de un clóset, por cada 60 cm: ver `precioMetro.ts`. */
const REPISAS_METRO = 4
/** Las repisas fijas no se cuentan en el metro: solo se toman de las que lleva si eso no mueve el precio. */
export const presta = (repisas: number, ancho: number): boolean => repisas <= (REPISAS_METRO * ancho) / 600

/** Alto por dentro para `n` cajones con tapa de 20 cm: atrás de una puerta llevan su frente metido. */
const altoCajones = (n: number, e: number, tapado: boolean): number => (tapado ? 200 * n + 3 * (n - 1) + 6 : paraCajones(n, 200, e, true))
/** Un zoclo de menos de 2 cm no se puede cortar ni atornillar. */
const ZOCLO_BAJO = { no: 'Su zoclo mide menos de 2 cm: quítalo o hazlo más alto para poder pasarlo.' }
const tubo = (n: number): Leaf => (n === 1 ? leaf('tubo') : leaf('tubo2', n > 2 ? n : 0))

export type Seccion = { alto: number; e: number; tubos: number; repisas: number; cajones: number; /** Va atrás de puertas. */ tapado: boolean; /** Las tablas que separan salen de sus repisas; si no, van de más. */ presta: boolean }
/** Una sección de clóset, de arriba para abajo: repisas, tubos y cajones, con una tabla fija entre cada cosa. */
export function seccion({ alto, e, tubos: t, repisas, cajones: c, tapado, presta }: Seccion): DNode {
  const cajon = c ? { ...leaf('cajones', c), ...(tapado && { interno: true as const }) } : undefined, caj = c ? altoCajones(c, e, tapado) : 0, libre = alto - (c ? caj + e : 0)
  // Ya no queda lugar arriba: los cajones toman todo el alto.
  if (cajon && !t && !repisas && libre < 100) return cajon
  let r = repisas
  if (c && presta && r) r--
  const abajo = cajon ? [cajon] : [], suyo = cajon ? [caj] : []
  if (!t || !r) return juntos('row', [t ? tubo(t) : espacio(0, r), ...abajo], [null, ...suyo])
  if (presta) r--
  return split('row', [espacio(0, r), tubo(t), ...abajo], [Math.round(Math.min(libre / 2, 300 * (r + 1))), null, ...suyo])
}

/** Un cuerpo que ocupa su parte del ancho y todo el alto y fondo; al estirar el mueble crece en proporción. */
export const alLado = (id: string, n: string, x: number, w: number, alto: number, fondo: number, design: Partial<Design> & Pick<Design, 'root' | 'zoclo' | 'fondo'>): Cuerpo => ({ id, n, x, y: 0, z: 0, w, h: alto, d: fondo, ancla: { x: 'p', y: 'e', z: 'e' }, design: { v: 2, ...design } })
/** Sin caja propia: solo sus cuerpos y sus piezas sueltas. */
export const enCuerpos = (cuerpos: Cuerpo[], libres?: PiezaLibre[], mas: Partial<Arma['resto']> = {}): Arma => ({ zoclo: 0, root: leaf(), resto: { sinCaja: true, cuerpos, ...(libres && { libres }), ...mas } })
const fondoDe = (f: string) => ({ fondo: f !== 'ninguno', armado: { fondo: f === 'embutido' ? 'embutido' as const : 'sobrepuesto' as const } })

/** El maletero con sus propias puertas, arriba de lo demás. */
export const conAparte = (k: number, abajo: DNode, alto = MALETERO_MM): DNode => ({ ...split('row', [conPuertas(k, leaf()), abajo], [alto, null]), maletero: true })
/** Sin maletero (0), atrás de las mismas puertas (1) o aparte (2). */
const conMaletero = (m: number, k: number, ancho: number, corr: boolean, dentro: (tapado: boolean) => DNode): DNode => {
  if (m === 2 && k) return conAparte(corr ? Math.max(1, Math.round(ancho / 600)) : k, conPuertas(k, dentro(true), corr))
  const x = dentro(k > 0)
  return conPuertas(k, m ? { ...split('row', [leaf(), x], [MALETERO_MM, null]), maletero: true } : x, corr)
}

/** Repisas repartidas entre espacios según su alto. */
function porAlto(r: number, altos: number[]): number[] {
  const out = altos.map(() => 0)
  for (let i = 0; i < r; i++) out[altos.reduce((m, h, k) => (h / (out[k] + 1) > altos[m] / (out[m] + 1) ? k : m), 0)]++
  return out
}

/** Sus secciones: la de los cajones de 50 por fuera y lo demás parejo, si a las otras les quedan 25 cm o más. Con una sola sección se le hace su columna. */
function conCajonera(n0: number, ancho: number, e: number, c: number, o: BaseOpts): { n: number; anchos?: (number | null)[] } {
  const n = Math.max(2, n0)
  return o.caj50 && (o.tv ?? 0) >= 5 && c && (ancho - 2 * e - CAJONERA - (n - 1) * e) / (n - 1) >= 250 ? { n, anchos: [CAJONERA, ...Array<null>(n - 1).fill(null)] } : { n: n0 }
}

export const CLOSETS: Familia = {
  closet: (v, s) => {
    const e = s.opts.esp, n = Math.max(1, int(v.torres)), H = v.alto, c = int(v.cajones), t = int(v.tubos), corr = !!v.corrediza, k = corr ? 0 : int(v.puertas), mide = { ancho: n * 600, alto: H, fondo: 600 }
    const dentro = H - 2 * e - 100, arriba = v.maletero ? (conTope(s.opts.tv) ? MALETERO_MM : 350) : 0, aparte = v.maletero === 2 && conTope(s.opts.tv), alto = dentro - (arriba ? arriba + e : 0)
    const maletero = (x: DNode): DNode => {
      if (!arriba) return x
      // El maletero, el tubo y los cajones van en el mismo grupo, para que se muevan uno contra otro.
      const mio = x.kind === 'split' && x.dir === 'row'
      return { ...split('row', [leaf(), ...(mio ? x.parts : [x])], [arriba, ...(mio ? x.sizes : [null])]), maletero: true }
    }
    const torre = (tapado: boolean) => seccion({ alto, e, tubos: t, repisas: 0, cajones: c, tapado, presta: false })
    if (corr) {
      if (mide.ancho > 2400) return { no: 'Dos hojas corredizas no tapan más de 2.40 m. Hazlo en dos clósets para poder pasarlo.' }
      // Las hojas corren entre los costados y las torres quedan atrás del riel.
      const torres = juntos('col', Array.from({ length: n }, () => torre(true)))
      return { mide, zoclo: 100, amarre: true, root: aparte ? conAparte(n, conPuertas(2, torres, true)) : conPuertas(2, maletero(torres), true), resto: { armado: { ...fondoDe(s.opts.fondo).armado, amarre: true, niveladoras: 4 * n } } }
    }
    const root = () => (aparte && k ? conAparte(k, conPuertas(k, torre(true))) : conPuertas(k, maletero(torre(k > 0)))), mas = { ...fondoDe(s.opts.fondo).armado, amarre: true as const, niveladoras: 4 }
    if (n === 1) return { mide, zoclo: 100, root: root(), resto: { armado: mas } }
    return { ...enCuerpos(Array.from({ length: n }, (_, i) => alLado(`torre${i + 1}`, `Torre ${i + 1}`, i * 600, 600, H, 600, { root: root(), zoclo: 100, fondo: s.opts.fondo !== 'ninguno', armado: mas }))), mide }
  },
  closet_sencillo: (v, s) => {
    const e = s.opts.esp, z = int(v.zoclo), k = int(v.puertas)
    if (z && z < 20) return ZOCLO_BAJO
    return { zoclo: z, root: conPuertas(k, seccion({ alto: v.alto - 2 * e - z, e, tubos: int(v.tubos), repisas: int(v.repisas), cajones: 0, tapado: k > 0, presta: true })) }
  },
  ropero: (v, s) => {
    const e = s.opts.esp, z = int(v.zoclo), tp = int(v.tapeta), c = int(v.cajones), { n, anchos } = conCajonera(Math.max(1, int(v.secciones)), v.ancho, e, c, s.opts), t = Math.min(Math.max(1, int(v.secciones)), int(v.tubos)), corr = !!v.corrediza, k = corr ? 2 : int(v.puertas), H = v.alto - tp
    if (z && z < 20) return ZOCLO_BAJO
    // Los cajones van en la sección 1; los tubos, de la última para acá.
    const m = conTope(s.opts.tv) ? int(v.maletero) : 0
    const root = conMaletero(m, k, v.ancho, corr, (tapado) => juntos('col', Array.from({ length: n }, (_, i) => seccion({ alto: H - 2 * e - z - (m ? MALETERO_MM + e : 0), e, tubos: i >= n - t ? 1 : 0, repisas: 0, cajones: i ? 0 : c, tapado, presta: false })), anchos))
    const armado = { ...fondoDe(s.opts.fondo).armado, amarre: true as const, niveladoras: 4 }, techo = s.opts.estilo === 'B' ? { cubierta: { ...TECHO.cubierta, esp: e } } : {}
    if (!tp) return { zoclo: z, root, resto: { armado, ...techo } }
    // La tapeta tapa lo que queda del techo del ropero al del cuarto.
    if (tp < 20) return { no: 'Su tapeta mide menos de 2 cm: quítala o hazla más alta para poder pasarlo.' }
    return enCuerpos([alLado('ropero', 'Ropero', 0, v.ancho, H, v.fondo, { root, zoclo: z, fondo: s.opts.fondo !== 'ninguno', armado, ...techo })],
      [{ id: 'tapeta', n: 'Tapeta', mat: 'tablero', eje: 'z', x: e, y: H, z: v.fondo - e, w: v.ancho - 2 * e, h: tp, d: e, e: 'D---', ancla: { x: 'e', y: 'f', z: 'f' } }])
  },
  closet_corredizo: (v, s) => {
    const e = s.opts.esp, r = int(v.repisas), c = int(v.cajones), { n, anchos } = conCajonera(int(v.divisiones) + 1, v.ancho, e, c, s.opts), t = int(v.tubos), m = conTope(s.opts.tv) ? int(v.maletero) : 0, alto = v.alto - 2 * e - 80 - (m ? MALETERO_MM + e : 0), p = presta(r, v.ancho)
    // La sección 1 lleva los cajones y repisas; los tubos van en las demás. Las repisas que ya no caben bien ahí se pasan a las otras.
    const ts = n > 1 ? [0, ...reparte(t, n - 1)] : [t], sobre = Math.max(0, alto - (c ? altoCajones(c, e, true) + e : 0)), caben = n > 1 ? Math.min(r, Math.max(1, Math.floor(sobre / 250))) : r
    const rs = [caben, ...(n > 1 ? reparte(r - caben, n - 1) : [])]
    return { zoclo: 80, root: conMaletero(m, 2, v.ancho, true, () => juntos('col', ts.map((tt, i) => seccion({ alto, e, tubos: tt, repisas: rs[i], cajones: i ? 0 : c, tapado: true, presta: p })), anchos)) }
  },
  ropero_infantil: (v, s) => {
    const e = s.opts.esp, patas = patasDe(s)
    if (s.opts.apoyo === 'madera' && !patas) return { no: 'Di primero de qué alto son sus patas (lo normal es 20 cm) para poder pasarlo.' }
    const H = v.alto - patas, ras = v.tapa === 2 && (s.opts.tv ?? 0) >= 5, tapa = v.tapa > 0, c = int(v.cajones), k = int(v.puertasDer), r = int(v.repisasDer), Wi = v.ancho - 2 * e, izq = Math.min(v.colIzq - e, Wi - 300)
    const alto = H - 2 * e, frente = c * v.altoCajon + 3 * (c - 1), arriba = alto - paraFrente(frente, e, true) - e
    const cajones = !c ? leaf() : arriba > 100 ? split('row', [leaf(), leaf('cajones', c)], [null, paraFrente(frente, e, true)]) : leaf('cajones', c)
    // La repisa del lado del tubo va abajo, a 35 cm del piso del mueble.
    const lado = !v.tubo ? espacio(0, r) : !r ? leaf('tubo') : split('row', [leaf('tubo'), espacio(0, r - 1)], [null, Math.round(Math.min(alto / 2, 350 * r))])
    return { mide: { ancho: v.ancho, alto: H, fondo: v.fondo }, zoclo: 0, root: split('col', [cajones, conPuertas(k, lado)], [izq, null]), resto: { ...(ras && { aTope: true as const }), ...(tapa && { cubierta: { ...TAPA, esp: e, vuelo: { f: 10, i: ras ? 0 : 10, d: ras ? 0 : 10 } } }) } }
  },
  zapatera: (v, s) => {
    const e = s.opts.esp, c = int(v.cajones), k = int(v.puertas), up = int(v.arriba), r = int(v.repisas)
    if (k && up) return { no: 'Lleva puertas normales y puertas que abren hacia arriba en el mismo lugar: deja solo unas para poder pasarla.' }
    // Las tablas entre los cajones y cada puerta salen de sus repisas.
    const pisos = Math.max(1, up), seps = pisos - 1 + (c ? 1 : 0), rs = reparte(Math.max(0, r - seps), pisos)
    const abajo = up ? rs.map((q): DNode => ({ ...espacio(1, q), abatible: true })) : [espacio(k, rs[0])]
    return { zoclo: 80, root: juntos('row', [...(c ? [leaf('cajones', c)] : []), ...abajo], [...(c ? [paraCajones(c, 180, e, false, true)] : []), ...abajo.map(() => null)]), resto: { cubierta: { ...TECHO.cubierta, esp: e } } }
  },
  locker: (v) => {
    const n = Math.max(1, int(v.columnas)), per = Math.max(1, int(v.porColumna))
    return { mide: { ancho: n * v.ancho + (n + 1) * 15, alto: v.alto, fondo: v.fondo }, zoclo: 80, root: juntos('col', Array.from({ length: n }, () => juntos('row', Array.from({ length: per }, () => leaf('puerta'))))), resto: { sinJaladeras: true } }
  },
  multiusos8: (v) => { const r = Math.max(2, int(v.niveles)) - 1; return { zoclo: 0, root: split('col', [leaf('repisas', r), leaf('repisas', r)]) } },
  gabinete_multiusos: (v, s) => {
    const r = Math.max(1, int(v.repisas)), resto = { cubierta: { ...TECHO.cubierta, esp: s.opts.esp } }
    if (v.puertas !== 4) return { zoclo: 80, root: espacio(v.puertas === 1 ? 1 : 2, r), resto }
    return { zoclo: 80, root: split('row', reparte(r - 1, 2).map((q) => espacio(2, q))), resto }
  },
  torre: (v, s) => {
    const e = s.opts.esp, n = int(v.puertas), r = int(v.repisas), resto = { armado: { ...NIVELADORAS.armado, ...fondoDe(s.opts.fondo).armado } }
    if (n < 2) return { zoclo: 100, root: espacio(n, r), resto }
    const k = Math.max(1, Math.round(n / 2)), abajo = paraFrente(900, e, true), [a, b] = porAlto(Math.max(0, r - 1), [v.alto - 100 - 3 * e - abajo, abajo])
    return { zoclo: 100, root: split('row', [espacio(k, a), espacio(k, b)], [null, abajo]), resto }
  },
  lavanderia: (v, s) => {
    const e = s.opts.esp, G = v.alto, W = v.ancho, k = int(v.puertas), r = int(v.repisas), H = Math.max(G, v.total)
    // Colgado y con tubo abajo: el gabinete es un cuerpo y el tubo va suelto debajo. Por fuera cuentan los 10 cm donde va el tubo.
    if (!v.piso && v.tubo) return {
      ...enCuerpos([{ id: 'gabinete', n: 'Gabinete', x: 0, y: 100, z: 0, w: W, h: G, d: v.fondo, ancla: { x: 'e', y: 'e', z: 'e' }, design: { v: 2, root: espacio(k, r), zoclo: 0, ...fondoDe(s.opts.fondo) } }],
        [{ id: 'tubo', n: 'Tubo para colgar', mat: 'tubo', eje: 'y', x: e, y: 40, z: Math.round(v.fondo / 2) - 12, w: W - 2 * e, h: 25, d: 25, ancla: { x: 'e', y: 'i', z: 'c' } }], { fondo: false, armado: { fondo: 'sobrepuesto', soportes: W > 1200 ? 3 : 2 } }),
      mide: { ancho: W, alto: G + 100, fondo: v.fondo },
    }
    if (!v.piso) return { zoclo: 0, soportes: W > 1200 ? 3 : 2, root: espacio(k, r) }
    if (H - G < 150) return { no: 'Abajo del gabinete quedan menos de 15 cm: sube el alto total para poder pasarlo.' }
    // Arriba el gabinete y abajo abierto al piso, con su tubo: la base del gabinete es la repisa fija. El fondo es solo del gabinete.
    const emb = s.opts.fondo === 'embutido', q = emb ? 11 : 0
    return {
      mide: { ancho: W, alto: H, fondo: v.fondo }, zoclo: 0, root: split('row', [espacio(k, r), v.tubo ? leaf('tubo') : leaf()], [G - 2 * e, null]),
      resto: {
        sinBase: true, fondo: false, libres: [
          { id: 'amarre', n: 'Amarre trasero', mat: 'tablero', eje: 'z', x: e, y: 0, z: 0, w: W - 2 * e, h: 100, d: e, e: '----', ancla: { x: 'e', y: 'i', z: 'i' } },
          ...(s.opts.fondo === 'ninguno' ? [] : [{ id: 'fondo', n: 'Fondo', mat: 'mdf' as const, eje: 'z' as const, x: q, y: H - G + q, z: emb ? 8 : 0, w: W - 2 * q, h: G - 2 * q, d: 3, ancla: { x: 'e' as const, y: 'f' as const, z: 'i' as const } }]),
        ],
      },
    }
  },
  recibidor: (v, s) => {
    const e = s.opts.esp, W = v.ancho, H = v.alto, D = v.fondo, P = H - 450, r = int(v.repisas)
    return enCuerpos([{ id: 'banca', n: 'Banca', x: 0, y: 0, z: 0, w: W, h: 450, d: D - 10, ancla: { x: 'e', y: 'i', z: 'e' }, design: { v: 2, root: espacio(0, r), zoclo: 0, fondo: false, cubierta: { ...TAPA, esp: e, vuelo: { f: 10, i: 0, d: 0 } }, armado: { fondo: 'sobrepuesto', traseras: 1 } } }], [
      { id: 'panel', n: 'Panel para ganchos', mat: 'tablero', eje: 'z', x: 0, y: 450, z: 0, w: W, h: P, d: e, e: 'GGGG', ancla: { x: 'e', y: 'e', z: 'i' } },
      { id: 'repisa', n: 'Repisa de arriba', mat: 'tablero', eje: 'y', x: 0, y: H - e, z: e, w: W, h: e, d: 250, e: 'GGGG', ancla: { x: 'e', y: 'f', z: 'i' } },
      { id: 'mensula', n: 'Ménsula', mat: 'tablero', eje: 'x', x: 100, y: H - e - 230, z: e, w: e, h: 230, d: 200, e: 'D-D-', q: 2, paso: { x: W - 200 - e }, ancla: { x: 'e', y: 'f', z: 'i' } },
    ], { fondo: false, armado: { fondo: 'sobrepuesto', soportes: 4 } })
  },
  pared: (v, s) => {
    const e = s.opts.esp, H = v.alto, n = Math.max(1, Math.ceil(v.ancho / 900)), w = Math.floor(v.ancho / n), k = w > 500 ? 2 : 1, cerr = int(v.cerrado), z = 80, alto = H - 2 * e - z
    const r = Math.max(0, Math.round((H - 80) / Math.max(200, v.cada)) - 1), cs = reparte(int(v.cajones), n), baja = Math.min(800, H - 80) - 6, todo = cerr === 2 || H - 80 <= 800 + e + 60
    const modulo = (c: number): DNode => {
      // De arriba para abajo: lo abierto (o con puertas), los cajones y las puertas de abajo. Cada tabla que separa es una de sus repisas.
      const puertas = !cerr ? 0 : k, bajo = cerr && !todo ? paraFrente(baja, e, true) : 0, caj = c ? paraCajones(c, 180, e, !bajo) : 0
      const seps = (c ? 1 : 0) + (bajo ? 1 : 0), arriba = alto - bajo - caj - seps * e, q = porAlto(Math.max(0, r - seps), bajo ? [arriba, bajo] : [arriba])
      return juntos('row', [espacio(bajo ? 0 : puertas, q[0]), ...(c ? [leaf('cajones', c)] : []), ...(bajo ? [espacio(puertas, q[1])] : [])], [null, ...(c ? [caj] : []), ...(bajo ? [bajo] : [])])
    }
    if (n === 1) return { zoclo: z, root: modulo(cs[0]) }
    return enCuerpos(cs.map((c, i) => alLado(`modulo${i + 1}`, `Módulo ${i + 1}`, i * w, w, H, v.fondo, { root: modulo(c), zoclo: z, ...fondoDe(s.opts.fondo) })))
  },
  planchador: (v, s) => {
    const e = s.opts.esp, H = v.alto, r = int(v.repisas), dentro = H - 2 * e, largo = 400
    // Abajo sus repisas; arriba el tubo, con lugar para el porta-planchador pegado al costado (un tablero más abajo del techo, por si se le quita la tapa de encima).
    const abajo = r ? Math.min(dentro - 2 * e - largo - 10, 250 * r) : 0
    return {
      zoclo: 0, root: r ? split('row', [leaf('tubo'), espacio(0, r - 1)], [null, Math.round(abajo)]) : leaf('tubo'),
      resto: { fondo: false, cubierta: { ...TECHO.cubierta, esp: e }, libres: [{ id: 'porta', n: 'Porta-planchador', mat: 'tablero', eje: 'x', x: e, y: H - 2 * e - largo, z: 0, w: e, h: largo, d: 120, e: 'DDDD', ancla: { x: 'i', y: 'f', z: 'i' } }] },
    }
  },
  juguetero: (v, s) => {
    const e = s.opts.esp, n = Math.max(1, int(v.columnas)), niv = Math.max(1, int(v.niveles)), c = Math.min(n, int(v.cajones)), alto = (v.alto - 2 * e - (niv - 1) * e) / niv
    return { zoclo: 0, root: juntos('col', Array.from({ length: n }, (_, i) => (i >= c ? espacio(0, niv - 1) : niv === 1 ? leaf('cajones', 1) : split('row', [espacio(0, niv - 2), leaf('cajones', 1)], [null, Math.round(alto * 10) / 10])))) }
  },
  cubo: (v) => {
    const c = Math.max(1, int(v.cantidad))
    if (c > 1) return { no: `Son ${c} cubos sueltos: deja 1 en «Cantidad» y pon ${c} en «¿Cuántos iguales?» para poder pasarlo.` }
    return { zoclo: 0, soportes: 2, root: leaf(), resto: { fondo: false } }
  },
  archivero: (v, s) => ({ zoclo: 80, root: leaf('cajones', Math.max(1, int(v.cajones))), resto: { cubierta: { ...TECHO.cubierta, esp: s.opts.esp } } }),
}

/** Cómo se llaman igual las piezas del catálogo y las del 3D, para que la lista de lo que cambia compare lo mismo con lo mismo. Con dos nombres, la mitad es de cada uno. */
export const MISMA_PIEZA: Record<string, string[]> = {
  'Techo y base': ['Base y techo'], 'Techo y piso': ['Base y techo'], 'Zoclo (frente y atrás)': ['Zoclo', 'Amarre'], 'Zoclo y amarres': ['Zoclo', 'Amarre', 'Amarre'], 'Repisa sobre cajones': ['Repisa'], 'Repisa sobre los cajones': ['Repisa'],
  'Repisa del lado del tubo': ['Repisa'], 'Repisa para zapatos': ['Repisa'], 'Entrepaño': ['Repisa'], 'Vertical central': ['División vertical'], 'Puerta de abajo': ['Puerta'], 'Puerta de arriba': ['Puerta'], 'Lateral (hasta el piso)': ['Lateral'],
  'Tapa de arriba': ['Cubierta'], 'Asiento': ['Cubierta'], 'Lateral de banca': ['Lateral'], 'Piso de banca': ['Base'],
}
