// Lo que comparten los convertidores de `data/toDesign/`: cada archivo es una familia y dice con qué árbol se arma cada mueble del catálogo.
// Para agregar uno basta ponerlo en el registro de su archivo; `toDesign` hace lo demás (medidas, LED, diferencias y precio).
import type { BaseState } from '../bases'
import { leaf, split, type Cubierta, type Design, type DNode, type Leaf } from '../design'

export const int = (x: number | undefined) => Math.max(0, Math.round(x || 0))
/** Un espacio con `k` puertas y `r` repisas (atrás de ellas si lleva). */
export function espacio(k: number, r: number): Leaf {
  if (!k) return r ? leaf('repisas', r) : leaf()
  return { ...leaf(k === 1 ? 'puerta' : 'puertas', k > 2 ? k : 0), ...(r > 0 && { dentro: leaf('repisas', r) }) }
}
/** Puertas al frente de lo que ya está armado; con `corrediza`, hojas en su riel. */
export const conPuertas = (k: number, dentro: DNode, corrediza = false): DNode => (!k ? dentro : { ...leaf(k === 1 ? 'puerta' : 'puertas', k > 2 ? k : 0), ...(corrediza && { corrediza: true as const }), dentro })
export const juntos = (dir: 'col' | 'row', parts: DNode[], sizes?: (number | null)[]): DNode => (parts.length === 1 ? parts[0] : split(dir, parts, sizes))
/** Puertas repartidas en `sec` secciones: de las orillas al centro, y las que sobran otra vez igual. */
export function reparte(n: number, sec: number): number[] {
  const orden = Array.from({ length: sec }, (_, i) => (i % 2 ? sec - 1 - Math.floor(i / 2) : i / 2)), out = Array<number>(sec).fill(0)
  for (let i = 0; i < n; i++) out[orden[i % sec]]++
  return out
}
/** Mientras se arma un mueble con los frentes por dentro, su espacio mide el frente más 3 mm arriba y abajo. */
let porDentro = false
export function armando<T>(dentro: boolean, f: () => T): T { const antes = porDentro; porDentro = dentro; try { return f() } finally { porDentro = antes } }
/** Alto del espacio (por dentro) para que un frente mida `h`. Abajo del todo tapa la base entera; en medio, media repisa por lado. */
export const paraFrente = (h: number, e: number, hastaAbajo: boolean, hastaArriba = false) => porDentro ? h + 6 : h - ((hastaAbajo ? e : e / 2) - 1.5) - (hastaArriba ? -2.5 : e / 2 - 1.5)
export const paraCajones = (n: number, th: number, e: number, hastaAbajo: boolean, hastaArriba = false) => paraFrente(n * th + 3 * (n - 1), e, hastaAbajo, hastaArriba)
export const TAPA: Cubierta = { mat: 'tablero', esp: 15, vuelo: { f: 20, i: 0, d: 0 } }

export type V = Record<string, number>
/** Cómo se arma: el árbol de espacios y, si hace falta, lo demás del diseño (`resto`: sin caja, piezas sueltas, otros cuerpos, armado, cubierta…). Las sueltas y los cuerpos van en mm del mueble sin patas. */
export type Arma = Pick<Design, 'root' | 'zoclo'> & {
  /** Cubierta de tablero con 2 cm de vuelo al frente. */ tapa?: true; amarre?: true; soportes?: number
  resto?: Partial<Omit<Design, 'root' | 'zoclo' | 'origen' | 'v' | 'para'>>
  /** Medidas por fuera, si las del catálogo no se llaman ancho, alto y fondo (torres, bases con cubierta aparte…). */ mide?: { ancho: number; alto: number; fondo: number }
}
/** Los convertidores de una familia, por clave del catálogo. `no`: por qué así no se puede. */
export type Familia = Record<string, (v: V, s: BaseState) => Arma | { no: string }>
/** Zoclo con amarre atrás, cubierta encima con 2 cm de vuelo: así van los muebles bajos del catálogo. */
export const bajo = (root: DNode, zoclo: number): Arma => ({ root, zoclo, tapa: true, amarre: true })
