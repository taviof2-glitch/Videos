// Muebles de sala, recámara y comedor: tele, buró, cómoda, cajonera, librero, credenza, trinchador, cafetera y caja libre.
import { patasDe } from '../bases'
import { leaf, split } from '../design'
import { bajo, espacio, int, juntos, paraCajones, paraFrente, reparte, type Arma, type Familia, type V } from './comun'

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
