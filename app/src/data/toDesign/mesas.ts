// Mesas, escritorios, camas, cabeceras y lo demás que va con piezas sueltas (`sinCaja`, `libres`, `cuerpos`).
// Lo que se usa de frente (cajones, puertas) mira al frente (+z); los faldones y las cabeceras van atrás, en z = 0.
import type { BaseState } from '../bases'
import { deskReturn } from '../cutlist'
import { leaf, split, type Cuerpo, type Design, type DNode, type PiezaLibre } from '../design'
import type { NidoSpec } from '../nido'
import type { DeskSpec } from '../quoter'
import { bajo, espacio, int, juntos, paraCajones, reparte, TAPA, type Arma, type Familia, type V } from './comun'

type Tres = [number, number, number]
type Resto = NonNullable<Arma['resto']>
/** Un tablero suelto: su grueso va en `eje`, desde `[x, y, z]` y con esas medidas. Canto: primero los dos lados del ancho (o del alto si va de costado). */
const tabla = (id: string, n: string, eje: PiezaLibre['eje'], [x, y, z]: Tres, [w, h, d]: Tres, e = 'D---', mas: Partial<PiezaLibre> = {}): PiezaLibre => ({ id, n, mat: 'tablero', eje, x, y, z, w, h, d, e, ...mas })
const caja = (id: string, n: string, [x, y, z]: Tres, [w, h, d]: Tres, design: Partial<Design> & Pick<Design, 'root'>, ancla?: Cuerpo['ancla']): Cuerpo => ({ id, n, x, y, z, w, h, d, ...(ancla && { ancla }), design: { zoclo: 0, fondo: false, ...design } })
const suelto = (resto: Resto, mide?: Arma['mide']): Arma => ({ root: leaf(), zoclo: 0, resto: { sinCaja: true, fondo: false, ...resto }, ...(mide && { mide }) })
/** Cubierta al ras de los costados, de `capas` tableros pegados. */
const ras = (e: number, capas = 1) => ({ cubierta: { ...TAPA, esp: e * capas, vuelo: { f: 0, i: 0, d: 0 } } })
const conFondo = (s: BaseState): Pick<Design, 'fondo' | 'armado'> => ({ fondo: s.opts.fondo !== 'ninguno', armado: { fondo: s.opts.fondo === 'embutido' ? 'embutido' : 'sobrepuesto' } })
const entre = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
/** Fondo de 3 mm clavado por atrás; el que no cabe en una hoja va en dos partes a lo ancho. */
const fondoSuelto = (n: string, [x, y, w, h]: [number, number, number, number]): PiezaLibre[] => {
  const k = Math.max(w, h) > 2440 || Math.min(w, h) > 1220 ? 2 : 1
  return Array.from({ length: k }, (_, i) => ({ id: `fondo${i + 1}`, n: k > 1 ? `${n} (en 2 partes)` : n, mat: 'mdf', eje: 'z', x: x + (i * w) / k, y, z: -3, w: w / k, h, d: 3, ancla: { x: k > 1 ? 'p' : 'e', y: 'e', z: 'i' } }))
}
/** Lo más bajo que se arma en 3D (mm): ver los campos del diseñador. */
const ALTO_MIN = 200
const CHICO = { no: 'Mide menos de 20 cm de alto y el 3D arma desde 20. Hazlo más alto para poder pasarlo.' }
const CAJON_ESCRITORIO = 400

/** Cajones pegados a la cubierta y abajo abierto hasta el piso. */
const colgados = (n: number, frente: number, e: number, abajo?: number): DNode => split('row', [leaf('cajones', n), leaf()], abajo ? [null, abajo] : [paraCajones(n, frente, e, false, true), null])
const lado = (n: number): DNode => juntos('col', Array.from({ length: Math.max(1, n) }, () => leaf('cajones', 1)))
/** Faldón de `alto` mm atrás: una trasera de 12 cm hasta arriba y el resto en otra tabla abajo de ella; así las divisiones quedan enfrente. Entre las dos queda un grueso libre: si se le quita la cubierta, la trasera baja para el techo. */
const faldon = (W: number, tope: number, e: number, alto: number, n = 'Faldón'): PiezaLibre => tabla('faldon', n, 'z', [e, tope - alto, 0], [W - 2 * e, alto - 120 - e, e], 'D---', { ancla: { x: 'e', y: 'f', z: 'i' } })

/** Escritorio en L: la cubierta principal atrás y el retorno que sale hacia el frente por la izquierda; los cajones, a la derecha. */
function enL(o: { W: number; H: number; D: number; R: number; e: number; faldon: number; nc: number; frente: number; pata: number }): Arma {
  const { W, H, D, R, e, nc } = o, h = H - e, w = CAJON_ESCRITORIO + 2 * e, y = h - o.faldon
  return suelto({
    armado: { fondo: 'sobrepuesto', niveladoras: 6 },
    ...(nc && { cuerpos: [caja('cajonera', 'Cajonera', [W - w, 0, 0], [w, h, o.pata], { root: colgados(nc, o.frente, e), sinBase: true, arriba: 'abierto' }, { x: 'f', y: 'e', z: 'i' })] }),
    libres: [
      tabla('tablero', 'Tablero principal', 'y', [0, h, 0], [W, e, D], 'GGGG', { ancla: { x: 'e', y: 'f', z: 'i' } }), tabla('retorno', 'Tablero del retorno', 'y', [0, h, D], [D, e, R - D], 'GGGG', { ancla: { x: 'i', y: 'f', z: 'e' } }),
      tabla('pata_izq', 'Pata lateral', 'x', [0, 0, 0], [e, h, o.pata], 'D-D-', { ancla: { x: 'i', y: 'e', z: 'i' } }), ...(nc ? [] : [tabla('pata_der', 'Pata lateral', 'x', [W - e, 0, 0], [e, h, o.pata], 'D-D-', { ancla: { x: 'f', y: 'e', z: 'i' } })]),
      tabla('pata_ret', 'Pata lateral', 'z', [0, 0, R - e], [o.pata, h, e], '--DD', { ancla: { x: 'i', y: 'e', z: 'f' } }),
      tabla('faldon', 'Faldón principal', 'z', [e, y, 0], [W - e - (nc ? w : e), o.faldon, e], 'D---', { ancla: { x: 'e', y: 'f', z: 'i' } }), tabla('faldon_ret', 'Faldón del retorno', 'x', [0, y, D], [e, o.faldon, R - D - e], '--D-', { ancla: { x: 'i', y: 'f', z: 'e' } }),
    ],
  }, { ancho: W, alto: H, fondo: R })
}

/** Base de cama con cajones por el frente: los cajones van en lugar del larguero de ese lado y las divisiones cargan la tapa. */
const baseCajones = (n: number, [x, y, z]: Tres, [w, h, d]: Tres) => caja('base', 'Base', [x, y, z], [w, h, d], { root: lado(n), sinBase: true, arriba: 'abierto', armado: { fondo: 'sobrepuesto' } }, { x: 'e', y: 'i', z: 'e' })

const KID: Record<number, [number, number]> = { 1: [1900, 900], 2: [1900, 800], 3: [1900, 1350] }
const COLCHON: Record<number, [number, number]> = { 1: [1900, 900], 2: [1900, 1350], 3: [2000, 1500], 4: [2000, 1900] }
const DOS_LADOS = { no: 'Sus cajones salen por los dos lados de la cama y en 3D solo se pueden poner por el frente. Déjalo en 3 cajones o menos para poder pasarlo.' }
/** Cama baja: por el lado largo. Regresa sus piezas ya corridas `x` a la derecha y `z` al frente. */
function camaBaja(v: V, e: number, x: number, z: number): { cuerpos?: Cuerpo[]; libres: PiezaLibre[]; L: number; A: number } {
  const [l, a] = KID[int(v.colchon)] ?? KID[1], L = l + 64, A = a + 60, n = int(v.cajones), H = 300
  const base = tabla('base_cama', 'Base', 'y', [x + 2, H, z + 20], [L - 4, e, A - 40], '----', { ancla: { x: 'e', y: 'i', z: 'e' } }), col = (id: string, cz: number, f: 'i' | 'f') => tabla(id, 'Columna (lateral)', 'z', [x, 0, cz], [L, H, e], 'GG--', { ancla: { x: 'e', y: 'i', z: f } })
  if (n) return { L, A, cuerpos: [baseCajones(n, [x, 0, z + e], [L, H, A - e])], libres: [col('lateral_atras', z, 'i'), base] }
  const tr = (id: string, tx: number, f: 'i' | 'f') => tabla(id, 'Travesaño', 'x', [tx, 0, z + e], [e, H, A - 2 * e], '--D-', { ancla: { x: f, y: 'i', z: 'e' } })
  return { L, A, libres: [col('lateral_atras', z, 'i'), col('lateral_frente', z + A - e, 'f'), tr('travesano1', x, 'i'), tr('travesano2', x + L - e, 'f'), base] }
}

/** Repisas de la mitad del ancho sobre un panel, una arriba de otra al centro. */
const repisasFlotantes = (r: number, W: number, y: number, paso: number, d: number, e: number): PiezaLibre[] => (r ? [tabla('repisa', 'Repisa flotante', 'y', [Math.round(W / 4), y, e], [Math.floor(W / 2), e, d], 'DDDD', { ancla: { x: 'p', y: 'p', z: 'i' }, ...(r > 1 && { q: r, paso: { y: paso } }) })] : [])

/** Buró, cómoda o tocador sin puertas: zoclo, amarre y techo encima. */
const cajonera = (v: V, zoclo: number): Arma => bajo(juntos('col', Array.from({ length: Math.max(1, int(v.columnas)) }, () => leaf('cajones', Math.max(1, int(v.porColumna))))), zoclo)
const comoCuerpo = (a: Arma, s: BaseState): Partial<Design> & Pick<Design, 'root'> => { const f = conFondo(s); return { root: a.root, zoclo: a.zoclo, ...f, armado: { ...f.armado!, amarre: true }, ...ras(s.opts.esp) } }

export const MESAS: Familia = {
  escritorio: (v, s) => {
    const e = s.opts.esp, capas = v.doble ? 2 : 1, nc = int(v.cajones), th = entre(Math.floor((v.alto - e * capas - 150 - 3 * (nc - 1)) / Math.max(1, nc)), 100, 250)
    return { zoclo: 0, root: nc ? split('col', [colgados(nc, th, e), leaf()], [CAJON_ESCRITORIO, null]) : leaf(), resto: { sinBase: true, fondo: false, ...ras(e, capas), armado: { fondo: 'sobrepuesto', traseras: 2, niveladoras: 4 } } }
  },
  escritorio_librero: (v, s) => {
    const e = s.opts.esp, W = v.ancho, H = v.alto, Wi = W - 2 * e, nc = int(v.cajones), r = Math.max(1, int(v.repisas)), abajo = 750 - e, arriba = H - 750
    const th = entre(Math.floor((abajo - 150) / Math.max(1, nc)), 100, 200), cajones = paraCajones(nc, th, e, false)
    // Arriba sus repisas de 25 cm sueltas; el tablero es la tabla fija que parte el mueble a 75 cm.
    return {
      zoclo: 0, root: split('row', [leaf(), nc ? split('col', [split('row', [leaf('cajones', nc), leaf()], [cajones, null]), leaf()], [CAJON_ESCRITORIO, null]) : leaf()], [null, abajo]),
      resto: {
        sinBase: true, arriba: 'abierto', fondo: false,
        libres: [
          tabla('techo', 'Techo del librero', 'y', [e, H - e, 0], [Wi, e, 250], 'D---', { ancla: { x: 'e', y: 'f', z: 'i' } }),
          tabla('repisa', 'Repisa de arriba', 'y', [e, 750 + Math.round((arriba - e - r * e) / (r + 1)), 0], [Wi, e, 250], 'D---', { ancla: { x: 'e', y: 'p', z: 'i' }, ...(r > 1 && { q: r, paso: { y: Math.round((arriba - e - r * e) / (r + 1)) + e } }) }),
          // Con cajones el faldón llega hasta su división.
          tabla('faldon', 'Faldón', 'z', [nc ? 2 * e + CAJON_ESCRITORIO : e, abajo - 300, 0], [nc ? Wi - CAJON_ESCRITORIO - e : Wi, 300, e], 'D---', { ancla: { x: 'e', y: 'i', z: 'i' } }),
          ...(s.opts.fondo === 'ninguno' ? [] : fondoSuelto('Fondo del librero', [0, 750, W, arriba])),
        ],
      },
    }
  },
  mesa_manicure: (v, s) => {
    const e = s.opts.esp, W = v.ancho, h = v.alto - e, nc = int(v.cajones), w = 350, atras = faldon(W, h, e, 300)
    // El faldón llega hasta la división. Va sin el zoclo de la cajonera: chocaría con la base si se le pone.
    return { zoclo: 0, root: nc ? split('col', [leaf(), colgados(nc, 0, e, 80)], [null, w]) : leaf(), resto: { sinBase: true, fondo: false, ...ras(e), armado: { fondo: 'sobrepuesto', traseras: 1 }, libres: [nc ? { ...atras, w: W - 3 * e - w } : atras] } }
  },
  mesa_centro: (v, s) => {
    const e = s.opts.esp, nc = int(v.cajones)
    return { zoclo: 0, root: split('row', [...(nc ? [lado(nc)] : []), leaf(), leaf()], [...(nc ? [paraCajones(1, 100, e, false, true)] : []), null, 80]), resto: { sinBase: true, fondo: false, ...ras(e), armado: { fondo: 'sobrepuesto', traseras: 1 } } }
  },
  consola: (v, s) => {
    const e = s.opts.esp, nc = int(v.cajones), F = nc ? v.frente : 0, rep = Math.min(v.repisa, v.alto - 3 * e - F - 100), conRepisa = rep > 0
    if (conRepisa && rep < 60) return { no: 'Su repisa de abajo va a menos de 6 cm del piso: súbela o quítala para poder pasarlo.' }
    const partes: [DNode, number | null][] = [...(nc ? [[lado(nc), F] as [DNode, number]] : []), [leaf(), null], ...(conRepisa ? [[leaf(), rep] as [DNode, number]] : [])]
    return {
      zoclo: 0, root: juntos('row', partes.map((p) => p[0]), partes.map((p) => p[1])),
      resto: {
        sinBase: true, fondo: false, ...ras(e), armado: { fondo: 'sobrepuesto', traseras: 1 },
        ...(conRepisa && { libres: [tabla('faldon', 'Faldón de la repisa', 'z', [e, rep - 60, v.fondo - 20 - e], [v.ancho - 2 * e, 60, e], 'D---', { ancla: { x: 'e', y: 'i', z: 'f' } })] }),
      },
    }
  },
  mesa_comedor: (v, s) => {
    const e = s.opts.esp, L = v.ancho, D = v.fondo, capas = v.doble ? 2 : 1, h = v.alto - e * capas
    return suelto({
      ...ras(e, capas),
      libres: [
        tabla('pata', 'Pata de panel', 'x', [150, 0, 100], [e, h, D - 200], 'D-D-', { q: 2, paso: { x: L - 300 - e } }),
        tabla('travesano', 'Travesaño central', 'z', [150 + e, h - 350, (D - e) / 2], [L - 300 - 2 * e, 350, e], 'D-D-', { ancla: { x: 'e', y: 'f', z: 'c' } }),
        // Los refuerzos van acostados bajo la cubierta, uno adelante y otro atrás de las patas.
        tabla('refuerzo', 'Refuerzo bajo cubierta', 'y', [150, h - e, 0], [L - 300, e, 100], '----', { q: 2, paso: { z: D - 100 } }),
      ],
    })
  },
  mesa_juntas: (v, s) => {
    const e = s.opts.esp, L = v.ancho, D = v.fondo, h = v.alto - e, n = L > 2440 ? 3 : 2, paso = Math.round((L - 600) / (n - 1)), x0 = (L - e - paso * (n - 1)) / 2, rl = Math.min(2400, L - 200)
    return suelto({
      ...(n === 2 && ras(e)),
      libres: [
        // De más de 2.44 m la cubierta no sale de una hoja: va en dos partes, con pata y junta al centro.
        ...(n > 2 ? [0, 1].map((i) => tabla(`cubierta${i + 1}`, 'Cubierta (en 2 partes)', 'y', [(i * L) / 2, h, 0], [L / 2, e, D], 'GGGG', { ancla: { x: 'p', y: 'f', z: 'e' } })) : []),
        tabla('pata', 'Pata de panel', 'x', [x0, 0, 150], [e, h, D - 300], 'D-D-', { q: n, paso: { x: paso } }),
        ...Array.from({ length: n - 1 }, (_, i) => tabla(`faldon${i + 1}`, 'Faldón central', 'z', [x0 + e + i * paso, h - 400, (D - e) / 2], [paso - e, 400, e], 'D---', { ancla: { x: n > 2 ? 'p' : 'e', y: 'f', z: 'c' } })),
        tabla('refuerzo', 'Refuerzo bajo cubierta', 'y', [(L - rl) / 2, h - e, 0], [rl, e, 100], '----', { q: 2, paso: { z: D - 100 } }),
      ],
    })
  },
  mesa_libre: (v, s) => {
    const e = s.opts.esp, L = v.ancho, H = v.alto, D = v.fondo, capas = v.doble ? 2 : 1, h = H - e * capas, Wi = L - 2 * e - 60, r = int(v.repisas), nc = int(v.cajones), fa = Math.min(200, Math.round(H / 3)), hueco = Math.round((h - r * e) / (r + 1))
    // Con cajones, las patas son los costados de una caja abierta: las divisiones cargan las correderas.
    if (nc) return suelto({ ...ras(e, capas), cuerpos: [caja('patas', 'Patas', [30, 0, 20], [L - 60, h, D - 40], { root: split('row', [lado(nc), espacio(0, r)], [paraCajones(1, 120, e, false, true), null]), sinBase: true, arriba: 'abierto', armado: { fondo: 'sobrepuesto', traseras: 1 } }, { x: 'e', y: 'e', z: 'e' })] })
    return suelto({
      ...ras(e, capas),
      libres: [
        tabla('pata', 'Pata de panel', 'x', [30, 0, 20], [e, h, D - 40], 'D-D-', { q: 2, paso: { x: L - 60 - e } }), tabla('faldon', 'Faldón', 'z', [30 + e, h - fa, 20], [Wi, fa, e], 'D---', { ancla: { x: 'e', y: 'f', z: 'i' } }),
        ...(r ? [tabla('repisa', 'Repisa', 'y', [30 + e, hueco, 20 + e], [Wi, e, D - 60], 'D---', { ancla: { x: 'e', y: 'p', z: 'e' }, ...(r > 1 && { q: r, paso: { y: hueco + e } }) })] : []),
      ],
    })
  },
  mesa_abatible: (v, s) => {
    const e = s.opts.esp
    return suelto({ armado: { fondo: 'sobrepuesto', soportes: 2 }, libres: [tabla('cubierta', 'Cubierta abatible', 'y', [0, v.alto - e, 0], [v.ancho, e, v.fondo], 'GGGG', { ancla: { x: 'e', y: 'f', z: 'e' } }), tabla('larguero', 'Larguero de muro', 'z', [0, v.alto - e - 100, 0], [v.ancho, 100, e], 'DDDD', { ancla: { x: 'e', y: 'f', z: 'i' } })] })
  },
  tocador: (v) => cajonera(v, 50),
  cabecera_buros: (v, s) => {
    const e = s.opts.esp, W = v.cama + 2 * v.anchoBuro, buro = () => comoCuerpo(cajonera({ columnas: 1, porColumna: v.cajones }, 50), s), t: Tres = [v.anchoBuro, v.altoBuro, v.fondo]
    // La cabecera queda entre los dos burós, atornillada a sus costados.
    return suelto({
      cuerpos: [caja('buro_izq', 'Buró izquierdo', [0, 0, 0], t, buro(), { x: 'i', y: 'i', z: 'e' }), caja('buro_der', 'Buró derecho', [W - v.anchoBuro, 0, 0], t, buro(), { x: 'f', y: 'i', z: 'e' })],
      libres: [tabla('cabecera', 'Cabecera', 'z', [v.anchoBuro, 0, 0], [v.cama, v.altoCab, e], 'GGGG', { ancla: { x: 'e', y: 'e', z: 'i' } })],
    }, { ancho: W, alto: v.altoCab, fondo: v.fondo })
  },
  cambiador: (v, s) => {
    const e = s.opts.esp, W = v.ancho, D = v.fondo, H = v.alto
    return suelto({
      cuerpos: [caja('comoda', 'Cómoda', [0, 0, 0], [W, H, D], comoCuerpo(cajonera({ columnas: 1, porColumna: Math.max(2, int(v.cajones)) }, 80), s), { x: 'e', y: 'e', z: 'e' })],
      libres: [
        tabla('baranda', 'Baranda del cambiador (frente y atrás)', 'z', [0, H, 0], [W, 100, e], 'D-DD', { q: 2, paso: { z: D - e }, ancla: { x: 'e', y: 'f', z: 'e' } }),
        tabla('baranda_lado', 'Baranda del cambiador (costados)', 'x', [0, H, e], [e, 100, D - 2 * e], '--D-', { q: 2, paso: { x: W - e }, ancla: { x: 'e', y: 'f', z: 'e' } }),
      ],
    }, { ancho: W, alto: H + 100, fondo: D })
  },
  buro_flotante: (v) => (v.alto < ALTO_MIN ? CHICO : { zoclo: 0, soportes: 2, root: leaf('cajones', Math.max(1, int(v.cajones))), resto: { armado: { fondo: 'sobrepuesto', traseras: 1 } } }),
  centro_tv: (v, s) => {
    const e = s.opts.esp, W = v.ancho, H = v.alto, hm = v.altoMesa, r = int(v.repisas), f = conFondo(s), k = Math.min(W, H - hm) > 1220 ? 2 : 1, hueco = Math.round((H - hm - r * e) / (r + 1))
    return suelto({
      armado: { fondo: 'sobrepuesto', soportes: 2 * r + 5 },
      cuerpos: [caja('mesa', 'Mesa', [0, 0, 0], [W, hm, v.fondo], { root: split('col', reparte(int(v.puertas), 2).map((n) => espacio(n, 0))), ...f, ...ras(e) }, { x: 'e', y: 'i', z: 'e' })],
      libres: [
        ...Array.from({ length: k }, (_, i) => tabla(`panel${i + 1}`, k > 1 ? 'Panel trasero (en 2 partes)' : 'Panel trasero', 'z', [(i * W) / k, hm, 0], [W / k, H - hm, e], 'DDDD', { ancla: { x: k > 1 ? 'p' : 'e', y: 'e', z: 'i' } })),
        ...repisasFlotantes(r, W, hm + hueco, hueco + e, 250, e),
      ],
    })
  },
}

/** Los que ya se arman bien, pero por fuera no miden lo que dice el catálogo (el retorno de la L, la repisa del monitor, los barandales…) o su precio es de referencia.
 *  Aparte de `MESAS` porque el registro pide hoy las mismas medidas y precio por material. */
export const MESAS_OTRA_MEDIDA: Familia = {
  escritorio_L: (v, s) => {
    const e = s.opts.esp, nc = int(v.cajones), h = v.alto - e
    return enL({ W: v.ancho, H: v.alto, D: v.fondo, R: Math.max(v.fondo + 300, v.retorno), e, faldon: 300, nc, frente: entre(Math.floor((h - 150 - 3 * (nc - 1)) / Math.max(1, nc)), 100, 250), pata: v.fondo - 20 })
  },
  escritorio_gamer: (v, s) => {
    const e = s.opts.esp, W = v.ancho, H = v.alto, D = v.fondo, nc = int(v.cajones), lm = Math.round((W * 0.6) / 10) * 10, x = (W - lm) / 2
    const cols: [DNode, number | null][] = [...(v.cpu ? [[split('row', [leaf(), leaf()], [null, 80]), 250] as [DNode, number]] : []), [leaf(), null], ...(nc ? [[colgados(nc, 0, e, 80), CAJON_ESCRITORIO] as [DNode, number]] : [])]
    const design: Pick<Design, 'root'> & Partial<Design> = { root: juntos('col', cols.map((c) => c[0]), cols.map((c) => c[1])), sinBase: true, ...ras(e), armado: { fondo: 'sobrepuesto', traseras: 1 } }, atras = faldon(W, H - e, e, 300, 'Faldón trasero')
    if (!v.elevador) return { zoclo: 0, root: design.root, resto: { ...design, fondo: false, libres: [atras] } }
    return suelto({
      cuerpos: [caja('escritorio', 'Escritorio', [0, 0, 0], [W, H, D], design, { x: 'e', y: 'e', z: 'e' })],
      libres: [atras, tabla('monitor', 'Repisa de monitor', 'y', [x, H + 100, 100], [lm, e, 230], 'GGGG', { ancla: { x: 'e', y: 'f', z: 'i' } }), tabla('pata_monitor', 'Pata de repisa de monitor', 'x', [x, H, 100], [e, 100, 230], '-DDD', { q: 2, paso: { x: lm - e }, ancla: { x: 'e', y: 'f', z: 'i' } })],
    }, { ancho: W, alto: H + 100 + e, fondo: D })
  },
  escritorio_flotante: (v, s) => {
    const e = s.opts.esp, W = v.ancho, H = v.alto, nc = int(v.cajones), r = int(v.repisasArriba), total = r ? H + 400 * r + e : H
    if (total < ALTO_MIN) return CHICO
    if (H - 2 * e < 120) return { no: 'Su caja es muy baja: en 3D la tabla que va a la pared mide 12 cm y no le cabe. Hazla más alta para poder pasarlo.' }
    const design: Pick<Design, 'root'> & Partial<Design> = { root: nc ? lado(nc) : leaf(), ...ras(e), armado: { fondo: 'sobrepuesto', traseras: 1, soportes: 4 + 2 * r } }
    if (!r) return { zoclo: 0, root: design.root, resto: { ...design, fondo: false } }
    return suelto({
      cuerpos: [caja('escritorio', 'Escritorio', [0, 0, 0], [W, H, v.fondo], design, { x: 'e', y: 'i', z: 'e' })],
      libres: [tabla('repisa', 'Repisa flotante', 'y', [0, H + 400, 0], [W, e, 200], 'GGGG', { ancla: { x: 'e', y: r > 1 ? 'e' : 'f', z: 'i' }, ...(r > 1 && { q: r, paso: { y: 400 } }) })],
    }, { ancho: W, alto: total, fondo: v.fondo })
  },
  estacion: (v, s) => {
    const e = s.opts.esp, p = Math.max(1, int(v.puestos)), W = v.ancho * p, H = v.alto, h = H - e, D = v.fondo, filas = <T>(fn: (i: number) => T) => Array.from({ length: p }, (_, i) => fn(i))
    // El faldón que no sale de una hoja va en una parte por puesto.
    const k = W - 2 * e > 2440 ? p : 1, x = (i: number) => (i === 0 ? e : i === k ? W - e : v.ancho * i)
    return suelto({
      armado: { fondo: 'sobrepuesto', niveladoras: 2 * (p + 1) },
      cuerpos: [caja('patas', 'Patas', [0, 0, 0], [W, h, D], { root: juntos('col', filas(() => leaf())), sinBase: true, arriba: 'abierto', armado: { fondo: 'sobrepuesto', traseras: 1 } }, { x: 'e', y: 'e', z: 'e' })],
      libres: [
        ...filas((i) => tabla(`tablero${i + 1}`, 'Tablero', 'y', [v.ancho * i, h, 0], [v.ancho, e, D], 'GGGG', { ancla: { x: p > 1 ? 'p' : 'e', y: 'f', z: 'e' } })),
        ...Array.from({ length: k }, (_, i) => tabla(`faldon${i + 1}`, 'Faldón', 'z', [x(i), h - 300, 0], [x(i + 1) - x(i), 180, e], 'D---', { ancla: { x: k > 1 ? 'p' : 'e', y: 'f', z: 'i' } })),
        ...(v.mampara ? filas((i) => tabla(`mampara${i + 1}`, 'Mampara al frente', 'z', [v.ancho * i, H, 0], [v.ancho, 450, e], 'GGGG', { ancla: { x: p > 1 ? 'p' : 'e', y: 'f', z: 'i' } })) : []),
      ],
    }, { ancho: W, alto: H + (v.mampara ? 450 : 0), fondo: D })
  },
  carrito: (v, s) => {
    const e = s.opts.esp, RUEDA = 50, CEJA = 60, nc = int(v.cajones), Hb = v.alto - RUEDA, nicho = nc ? Math.max(0, Math.min(v.nicho, Hb - CEJA - 3 * e - nc * 100)) : 0
    // Los costados suben alrededor de la charola: la ceja es de 6 cm, lo menos que puede medir un espacio.
    const partes: [DNode, number | null][] = [[leaf(), CEJA], ...(!nc || nicho > 0 ? [[leaf(), nc ? nicho : null] as [DNode, number | null]] : []), ...(nc ? [[leaf('cajones', nc), null] as [DNode, null]] : [])]
    return suelto({
      cuerpos: [caja('carrito', 'Carrito', [0, RUEDA, 0], [v.ancho, Hb, v.fondo], { root: split('row', partes.map((p) => p[0]), partes.map((p) => p[1])), arriba: 'abierto', ...conFondo(s) }, { x: 'e', y: 'e', z: 'e' })],
      libres: [tabla('respaldo', 'Respaldo de la charola', 'z', [e, v.alto - CEJA, s.opts.fondo === 'embutido' ? 22 : 0], [v.ancho - 2 * e, CEJA, e], 'D---', { ancla: { x: 'e', y: 'f', z: 'i' } })],
    })
  },
  panel_tv: (v, s) => {
    const e = s.opts.esp, W = v.ancho, H = v.alto, r = int(v.repisas), hueco = Math.round((H - r * e) / (r + 1))
    if (!r) return { no: 'Es un solo panel de una pieza: cambia su ancho y su alto en sus medidas, no hace falta el 3D.' }
    return suelto({ armado: { fondo: 'sobrepuesto', soportes: 5 + 2 * r }, libres: [tabla('panel', 'Panel', 'z', [0, 0, 0], [W, H, e], 'DDDD', { ancla: { x: 'e', y: 'e', z: 'i' } }), ...repisasFlotantes(r, W, hueco, hueco + e, v.fondoRepisa, e)] }, { ancho: W, alto: H, fondo: v.fondoRepisa + e })
  },
  tv_modular: (v, s) => {
    const e = s.opts.esp, f = conFondo(s), caj = v.cajonera === 1, marco = v.marco === 1, puente = v.repisa === 1, torre = v.torre === 1
    if (!caj && !marco && !puente && !torre) return { no: 'No lleva ninguna parte de tablero: elige cajonera, marco, repisa o torre.' }
    const n = int(v.cajones), HC = caj ? v.altoCaj : 0, HP = puente ? v.repisaAlto + e : 0, sobre = HC + HP, y0 = marco && sobre ? sobre + 100 : sobre, MW = v.marcoAncho, MH = v.marcoAlto, B = v.marcoBorde, MF = v.marcoFondo
    const centro = Math.max(caj ? v.ancho : 0, marco ? MW : 0, puente ? v.repisaLargo : 0), W = centro + (torre ? v.torreAncho : 0)
    const H = Math.max(sobre, marco ? y0 + MH : 0, torre ? v.torreAlto : 0), D = Math.max(caj ? v.fondo : 0, marco ? MF + e : 0, puente ? v.repisaFondo : 0, torre ? v.torreFondo : 0)
    if (H < ALTO_MIN) return CHICO
    if (D < 100) return { no: 'Sale menos de 10 cm de la pared y el 3D arma desde 10. Hazlo más grueso para poder pasarlo.' }
    // De abajo para arriba y al centro: cajonera, repisa puente y marco de la tele; la torre, a la derecha.
    const mx = (centro - MW) / 2, px = (centro - v.repisaLargo) / 2, C = { x: 'c', y: 'i', z: 'i' } as const, fijo = { ancla: C }
    return suelto({
      armado: { fondo: 'sobrepuesto', soportes: (caj ? Math.max(3, Math.ceil(v.ancho / 600)) : 0) + (marco ? 4 : 0) + (torre ? 2 : 0) },
      cuerpos: [
        ...(caj ? [caja('cajonera', 'Cajonera', [(centro - v.ancho) / 2, 0, 0], [v.ancho, HC, v.fondo], { root: n ? lado(n) : leaf(), ...f }, torre ? { x: 'i', y: 'i', z: 'i' } : { x: v.ancho === W ? 'e' : 'c', y: 'i', z: 'i' })] : []),
        ...(torre ? [caja('torre', 'Torre', [centro, 0, 0], [v.torreAncho, v.torreAlto, v.torreFondo], { root: espacio(0, int(v.torreRepisas)), ...f }, { x: 'f', y: 'i', z: 'i' })] : []),
      ],
      libres: ([
        ...(puente ? [tabla('puente', 'Repisa puente', 'y', [px, HC + v.repisaAlto, 0], [v.repisaLargo, e, v.repisaFondo], 'DDDD', fijo), tabla('pata_puente', 'Pata de la repisa', 'x', [px, HC, 0], [e, v.repisaAlto, v.repisaFondo], '--D-', { q: 2, paso: { x: v.repisaLargo - e }, ...fijo })] : []),
        ...(marco ? [
          tabla('marco_h', 'Panel del marco (arriba y abajo)', 'z', [mx, y0, MF], [MW, B, e], 'DDDD', { q: 2, paso: { y: MH - B }, ...fijo }), tabla('marco_v', 'Panel del marco (lados)', 'z', [mx, y0 + B, MF], [B, MH - 2 * B, e], '--DD', { q: 2, paso: { x: MW - B }, ...fijo }),
          ...(MF > 0 ? [
            tabla('fuera_h', 'Costado del marco por fuera (arriba y abajo)', 'y', [mx, y0, 0], [MW, e, MF], 'D---', { q: 2, paso: { y: MH - e }, ...fijo }), tabla('fuera_v', 'Costado del marco por fuera (lados)', 'x', [mx, y0 + e, 0], [e, MH - 2 * e, MF], 'D---', { q: 2, paso: { x: MW - e }, ...fijo }),
            tabla('dentro_h', 'Costado del marco por dentro (arriba y abajo)', 'y', [mx + B, y0 + B, 0], [MW - 2 * B, e, MF], 'D---', { q: 2, paso: { y: MH - 2 * B - e }, ...fijo }), tabla('dentro_v', 'Costado del marco por dentro (lados)', 'x', [mx + B, y0 + B + e, 0], [e, MH - 2 * B - 2 * e, MF], 'D---', { q: 2, paso: { x: MW - 2 * B - e }, ...fijo }),
          ] : []),
        ] : []),
      ] as PiezaLibre[]).map((p) => (torre ? { ...p, ancla: { ...p.ancla, x: 'i' as const } } : p)),
    }, { ancho: W, alto: H, fondo: D })
  },
  cabecera: (v, s) => {
    const e = s.opts.esp, W = v.ancho, H = v.alto
    if (!v.repisa) return { no: 'Es un solo panel de una pieza: cambia su ancho y su alto en sus medidas, no hace falta el 3D.' }
    return suelto({
      armado: { fondo: 'sobrepuesto', soportes: W > 1600 ? 4 : 3 }, ...ras(e),
      libres: [tabla('panel', 'Panel de cabecera', 'z', [e, 0, 0], [W, H, e], 'GGGG', { ancla: { x: 'e', y: 'e', z: 'i' } }), tabla('costado', 'Costado', 'x', [0, 0, 0], [e, H, v.fondo], 'D-D-', { q: 2, paso: { x: W + e }, ancla: { x: 'e', y: 'e', z: 'e' } })],
    }, { ancho: W + 2 * e, alto: H + e, fondo: v.fondo })
  },
  cama: (v, s) => {
    const e = s.opts.esp, [L, A] = COLCHON[int(v.colchon)] ?? COLCHON[3], n = Math.max(2, Math.ceil(L / 400)), W = A + 172, z = 2 * e, D = L + 118 + z, x = (W - A - 136) / 2, dentro = (W - A + 100) / 2, ph = (A + 136) / 2, paso = Math.floor((L - e) / (n - 1))
    // La cabecera con sus parantes atrás; la base de 30 cm con su placa encima y, alrededor, los laterales que tapan el canto (10 cm arriba del piso).
    return suelto({
      armado: { fondo: 'sobrepuesto', soportes: 20 },
      libres: [
        tabla('parante', 'Parante de cabecera', 'z', [0, 0, 0], [300, 900, e], '--D-', { q: 2, paso: { x: W - 300 }, ancla: { x: 'e', y: 'e', z: 'i' } }), tabla('cabecera', 'Cabecera', 'z', [0, 0, e], [W, 900, e], 'GGGG', { ancla: { x: 'e', y: 'e', z: 'i' } }),
        tabla('lateral', 'Lateral', 'x', [dentro - e, 0, z], [e, 300, L], '--D-', { q: 2, paso: { x: A - 100 + e }, ancla: { x: 'e', y: 'i', z: 'e' } }), tabla('division', 'División central', 'z', [dentro, 0, z], [A - 100, 300, e], 'D---', { q: n, paso: { z: paso }, ancla: { x: 'e', y: 'i', z: 'e' } }),
        ...[0, 1].map((i) => tabla(`placa${i + 1}`, 'Placa de cama (en 2 partes)', 'y', [x + i * ph, 300, z], [ph, e, L + 100], '----', { ancla: { x: 'p', y: 'i', z: 'e' } })),
        tabla('flotante', 'Lateral flotante', 'x', [x - e, 100, z], [e, 300, L + 118], 'D-DD', { q: 2, paso: { x: A + 136 + e }, ancla: { x: 'e', y: 'i', z: 'e' } }), tabla('frente', 'Frente', 'z', [x, 100, D - e], [A + 136, 300, e], 'D-DD', { ancla: { x: 'e', y: 'i', z: 'f' } }),
      ],
    }, { ancho: W, alto: 900, fondo: D })
  },
  cama_baja: (v, s) => {
    if (int(v.cajones) > 3) return DOS_LADOS
    const e = s.opts.esp, cab = v.cabecera ? 1 : 0, { L, A, cuerpos, libres } = camaBaja(v, e, cab * e, cab * 20)
    return suelto({ ...(cuerpos && { cuerpos }), libres: [...libres, ...(cab ? [tabla('cabecera', 'Cabecera y piecera', 'x', [0, 0, 0], [e, 450, A + 40], 'GGGG', { q: 2, paso: { x: L + e }, ancla: { x: 'e', y: 'e', z: 'e' } })] : [])] }, { ancho: L + 2 * e * cab, alto: cab ? 450 : 300 + e, fondo: A + 40 * cab })
  },
  cama_sofa: (v, s) => {
    if (int(v.cajones) > 3) return DOS_LADOS
    const e = s.opts.esp, { L, A, cuerpos, libres } = camaBaja(v, e, e, 0), H = 350 + v.respaldo
    // El respaldo se para en la orilla de atrás de la base; los brazos cierran las dos cabeceras.
    return suelto({ ...(cuerpos && { cuerpos }), libres: [...libres, tabla('respaldo', 'Respaldo', 'z', [e, 300 + e, 0], [L, v.respaldo, e], 'GGGG', { ancla: { x: 'e', y: 'i', z: 'i' } }), tabla('brazo', 'Brazo', 'x', [0, 0, 0], [e, H, A], 'GGGG', { q: 2, paso: { x: L + e }, ancla: { x: 'e', y: 'e', z: 'e' } })] }, { ancho: L + 2 * e, alto: H, fondo: A })
  },
  litera: (v, s) => {
    const e = s.opts.esp, [l, a] = KID[int(v.colchon) === 2 ? 2 : 1], L = l + 64, A = a + 100, H = v.alto, arriba = H - 450 - e, W = L + 2 * e, n = Math.max(3, int(v.peldanos)), hl = H - 300, xl = W - 2 * e - 400 - 2 * e, sube = Math.floor(hl / (n + 1))
    const largo = { x: 'e', y: 'i', z: 'e' } as const, deArriba = { x: 'e', y: 'f', z: 'e' } as const
    // A lo largo: cabecera y piecera a los lados y la escalera al frente, a la derecha.
    return suelto({
      libres: [
        tabla('cabecera', 'Cabecera y piecera', 'x', [0, 0, 0], [e, H, A], 'GGGG', { q: 2, paso: { x: L + e }, ancla: { x: 'e', y: 'e', z: 'e' } }),
        tabla('lateral', 'Lateral de cama de abajo', 'z', [e, 50, 0], [L, 250, e], 'GG--', { q: 2, paso: { z: A - e }, ancla: largo }), tabla('base_abajo', 'Base de cama', 'y', [e, 300, 0], [L, e, A], 'DDDD', { ancla: largo }),
        tabla('base_arriba', 'Base de cama', 'y', [e, arriba, 0], [L, e, A], 'DDDD', { ancla: deArriba }), tabla('baranda', 'Baranda de arriba', 'z', [e, arriba + e, 0], [L, 450, e], 'GG--', { q: 2, paso: { z: A - e }, ancla: deArriba }),
        tabla('larguero', 'Larguero de escalera', 'x', [xl, 0, A], [e, hl, 80], 'DDDD', { q: 2, paso: { x: 400 + e }, ancla: { x: 'f', y: 'e', z: 'f' } }), tabla('peldano', 'Peldaño', 'y', [xl + e, sube, A], [400, e, 80], 'DD--', { q: n, paso: { y: sube }, ancla: { x: 'f', y: 'e', z: 'f' } }),
      ],
    }, { ancho: W, alto: H, fondo: A + 80 })
  },
}

/** Por qué estos no se pasan. Para sumar a `NO_SE_PUEDE`. */
export const NO_MESAS: Record<string, string> = {
  repisa: 'Son repisas sueltas de una pieza: cambia su largo, fondo y cantidad en sus medidas, no hace falta el 3D.',
  banca_baul: 'Su tapa abre hacia arriba con bisagras y pistones, y en 3D la cubierta va fija: los perdería.',
  casa_mascota: 'Su frente lleva la entrada recortada y el editor solo corta piezas rectas.',
  librero_escalera: 'Sus costados van cortados en diagonal y el editor solo corta piezas rectas.',
  cama_alta: 'Los costados de su escalera van recortados en escalones y el editor solo corta piezas rectas.',
}
/** Cómo se llaman igual las piezas del catálogo y las del 3D, para que la lista de lo que cambia compare lo mismo con lo mismo. */
export const MISMA_PIEZA_MESAS: Record<string, string[]> = {
  Tablero: ['Cubierta'], 'Tablero (2 pegados)': ['Cubierta (2 pegadas)'], 'Pata lateral': ['Lateral'], Costado: ['Lateral'], 'División de cajonera': ['División vertical'], 'División de cajones': ['División vertical'], 'Vertical de cajonera': ['División vertical'], 'División del nicho de CPU': ['División vertical'],
  'Repisa de abajo': ['Repisa'], 'Tablero del escritorio': ['Repisa'], 'Piso de cajones': ['Repisa'], 'Base de cajonera': ['Repisa'], 'Base del nicho de CPU': ['Repisa'], 'Lateral de la mesa': ['Lateral'], 'Tablero de la mesa': ['Cubierta'], 'Base de la mesa': ['Base'], 'División de la mesa': ['División vertical'],
  'Techo y base': ['Base y techo'], 'Lateral de la torre': ['Lateral'], 'Repisa de la torre': ['Repisa'], 'División de la cajonera': ['División vertical'],
}

// ── Lo cotizado por medidas (`armaDiseno` con su `key` «cot_…» y su nombre) ──────────────────────────────────────────────────────────────────
/** El escritorio por medidas (cm), recto o en L: faldón de 35 atrás y cajonera de 40 a la derecha con frentes de 18 (o lo que quepa dejando 6 cm libres abajo). */
export function escritorioMedido(d: DeskSpec, esp = 15): Arma {
  const e = esp, W = Math.round(d.largo * 10), H = Math.round(d.alto * 10), D = Math.round(d.fondo * 10), h = H - e, nc = int(d.cajones), frente = Math.min(177, Math.floor((h - 62 - 2 * e) / Math.max(1, nc)) - 3), retorno = deskReturn(d)
  if (retorno > 0) return enL({ W, H, D, R: D + Math.round(retorno * 10), e, faldon: 350, nc, frente, pata: D })
  return { zoclo: 0, root: nc ? split('col', [leaf(), colgados(nc, frente, e)], [null, CAJON_ESCRITORIO]) : leaf(), resto: { sinBase: true, fondo: false, ...ras(e), armado: { fondo: 'sobrepuesto', traseras: 1 }, libres: [{ ...faldon(W, h, e, 350, 'Faldón trasero'), w: nc ? W - 3 * e - CAJON_ESCRITORIO : W - 2 * e }] }, mide: { ancho: W, alto: H, fondo: D } }
}
/** La base de cama por medidas: solo la sencilla de melamina, con cajones por un lado o sin ellos. Va a lo largo, con los cajones al frente y la cabecera a la izquierda. */
export function baseCamaMedida(s: NidoSpec, esp = 15): Arma | { no: string } {
  if (s.individual !== false) return { no: 'Lleva una cama individual que se saca con ruedas y el editor todavía no arma camas que salen.' }
  if (s.material && s.material !== 'melamina') return { no: 'Va en madera o MDF, con piezas que se cobran por pie o pintadas: en 3D solo se arma en melamina.' }
  const e = esp, L = Math.round(s.colchonL * 10) + 20, A = Math.round(s.colchonA * 10) + 20, H = Math.round(s.alto * 10), n = Math.max(0, Math.min(6, Math.round(s.cajones))), Li = L - 2 * e, util = H - e - 30, prof = Math.round((A - 3 * e) / 2), cab = s.cabecera ? Math.round(s.altoCabecera * 10) : 0
  if (n && s.cajonesLados === 2) return { no: 'Sus cajones salen por los dos lados de la cama y en 3D solo se pueden poner por el frente.' }
  const todo = { x: 'e', y: 'i', z: 'e' } as const
  return suelto({
    ...(n && { cuerpos: [baseCajones(n, [0, 0, e], [L, H, A - e])] }),
    libres: [
      ...(n ? [tabla('larguero', 'Larguero', 'z', [0, 0, 0], [L, H, e], 'D---', { ancla: { x: 'e', y: 'i', z: 'i' } })] : [
        tabla('cabecera', 'Cabecera y piecera', 'x', [0, 0, 0], [e, H, A], '--D-', { q: 2, paso: { x: L - e }, ancla: todo }), tabla('larguero', 'Larguero', 'z', [e, 0, 0], [Li, H, e], 'D---', { q: 2, paso: { z: A - e }, ancla: todo }),
        tabla('divisor', 'Divisor al centro', 'z', [e, 0, e + prof], [Li, util, e], '----', { ancla: { x: 'e', y: 'i', z: 'c' } }),
        ...[0, 1].map((i) => tabla(`travesano${i + 1}`, 'Travesaños', 'x', [Math.round(L / 3), 0, i ? 2 * e + prof : e], [e, util, i ? A - 3 * e - prof : prof], '----', { q: 2, paso: { x: Math.round(L / 3) }, ancla: { x: 'p', y: 'i', z: i ? 'f' : 'i' } })),
      ]),
      ...[0, 1].map((i) => tabla(`tapa${i + 1}`, 'Tapa (donde va el colchón)', 'y', [0, H, (i * A) / 2], [L, e, A / 2], '----', { ancla: { x: 'e', y: 'i', z: 'p' } })),
      ...(cab ? [tabla('cabecera_alta', 'Cabecera alta', 'x', [0, H + e, 0], [e, cab, A], 'DDDD', { ancla: { x: 'i', y: 'e', z: 'e' } })] : []),
    ],
  }, { ancho: L, alto: H + e + cab, fondo: A })
}
