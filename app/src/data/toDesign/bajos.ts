// Muebles de sala, recámara y comedor: tele, buró, cómoda, cajonera, librero, credenza, trinchador, cafetera y caja libre.
import { patasDe } from '../bases'
import { leaf, split, type PiezaLibre } from '../design'
import { bajo, espacio, int, juntos, paraCajones, paraFrente, reparte, TAPA, type Arma, type Familia, type V } from './comun'

const cajonera = (v: V, zoclo: number): Arma => {
  const cols = Math.max(1, int(v.columnas)), per = Math.max(1, int(v.porColumna)), np = int(v.puertas)
  return bajo(juntos('col', [...Array.from({ length: cols }, () => leaf('cajones', per)), ...(np ? [espacio(np, 0)] : [])]), zoclo)
}

export const BAJOS: Familia = {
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
    const nc = int(v.cajones), r = int(v.repisas)
    // La tabla que divide los cajones de las puertas cuenta como una de sus repisas.
    const a = bajo(nc ? split('row', [leaf('cajones', nc), espacio(int(v.puertas), Math.max(0, r - 1))], [paraCajones(nc, 160, s.opts.esp, false, true), null]) : espacio(int(v.puertas), r), 80)
    if (!v.alzada) return a
    // Por fuera también cuentan los 2 cm que vuela la cubierta. El repisero va atornillado encima de la cubierta: dos costados, su tapa y una repisa a la mitad.
    const e = s.opts.esp, W = v.ancho, H = v.alto, h = v.altoAlzada, tabla = (id: string, n: string, eje: 'x' | 'y', y: number, w: number, alto: number, mas: Partial<PiezaLibre>): PiezaLibre => ({ id, n, mat: 'tablero', eje, x: eje === 'x' ? 0 : e, y, z: 0, w, h: alto, d: 200, ...mas })
    return {
      root: leaf(), zoclo: 0, mide: { ancho: W, alto: H + h, fondo: v.fondo + TAPA.vuelo.f },
      resto: {
        sinCaja: true, fondo: false, armado: { fondo: 'sobrepuesto', soportes: 2 },
        cuerpos: [{ id: 'mueble', n: 'Mueble', x: 0, y: 0, z: 0, w: W, h: H, d: v.fondo, ancla: { x: 'e', y: 'e', z: 'e' }, design: { root: a.root, zoclo: a.zoclo, fondo: s.opts.fondo !== 'ninguno', armado: { fondo: s.opts.fondo === 'embutido' ? 'embutido' : 'sobrepuesto', amarre: true }, cubierta: { ...TAPA, esp: e } } }],
        libres: [
          tabla('costado', 'Costado del repisero', 'x', H, e, h, { e: 'D-DD', q: 2, paso: { x: W - e }, ancla: { x: 'e', y: 'f', z: 'i' } }),
          tabla('repisa', 'Repisa del repisero', 'y', H + Math.round((h - e) / 2), W - 2 * e, e, { e: 'D---', q: 2, paso: { y: h - e - Math.round((h - e) / 2) }, ancla: { x: 'e', y: 'f', z: 'i' } }),
          { id: 'respaldo', n: 'Respaldo del repisero', mat: 'mdf', eje: 'z', x: 0, y: H, z: -3, w: W, h, d: 3, ancla: { x: 'e', y: 'f', z: 'i' } },
        ],
      },
    }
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
