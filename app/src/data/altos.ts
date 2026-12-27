// Clósets más altos (o más largos) que la hoja. Una puerta completa llega al máximo de la hoja y lo que falta para arriba va en un
// «Fijo de arriba»; las demás tablas salen en partes. El maletero normal es de 50 cm. Solo entra en lo nuevo (`tv: 4`).
import type { BPiece } from './bases'
import { hojaCorrediza, type ReglaCorrediza } from './corredizas'

/** El largo y el ancho de la hoja de tablero (mm). */
export const HOJA_ALTO = 2440, HOJA_FRENTE = 1220
/** Lo que mide por dentro el maletero (mm). */
export const MALETERO_MM = 500
/** Lo menos que puede medir el fijo: más angosto no se puede atornillar. Y la luz entre la puerta y el fijo. */
export const FIJO_MIN = 50
const LUZ = 3
export const LUZ_FIJO = LUZ
/** Una puerta que comparte la línea del fijo no puede quedar más corta que esto: mejor llega hasta arriba. */
export const PUERTA_CORTA = 250
/** Una punta más corta que esto no se une bien: se le quita a la otra parte. */
const PUNTA_MIN = 150

/** ¿Este mueble ya se arma con estas reglas? */
export const conTope = (tv?: number): boolean => (tv ?? 0) >= 4
/** Lo de hoy (`tv: 5`): todo lo que pasa de 2.44 m lleva su fijo, aunque sus puertas quepan en la hoja, para que terminen parejas. */
export const fijoSiempre = (tv?: number): boolean => (tv ?? 0) >= 5
export const FIJO = 'Fijo de arriba'
const cm = (mm: number) => `${Math.round(mm) / 10} cm`
export const notaFijo = (fijo: number) => `Pasa de 2.44 m: arriba lleva un fijo de ${cm(fijo)} y todas las puertas terminan parejas. Si lo prefieres, ponle el maletero aparte con sus propias puertas.`
/** ¿Esa nota es la de la puerta con su fijo? (Se enseña junto a las medidas, con el botón para cambiarlo.) */
export const esNotaFijo = (n: string) => n.startsWith('Pasa de 2.44 m')
export const NOTA_PARTES = 'Hay tablas de más de 2.44 m que van en partes: refuerza cada unión por atrás y, en las acostadas, que caiga sobre una división o un lateral.'

/** Cuánto mide la puerta de un frente de ese alto y cuánto queda para el fijo (0 = no hace falta). `lleva`: va con fijo aunque quepa. */
export function puertaYFijo(alto: number, lleva = false): { puerta: number; fijo: number } {
  if (!lleva && alto <= HOJA_ALTO + 0.01) return { puerta: alto, fijo: 0 }
  const puerta = Math.min(HOJA_ALTO, alto - LUZ - FIJO_MIN)
  return { puerta, fijo: alto - LUZ - puerta }
}
/** Lo mismo para corredizas: si la hoja no cabe, el riel baja y arriba queda el fijo. */
export function corredizaConFijo(W: number, H: number, n: number, r?: ReglaCorrediza, lleva = false): ReturnType<typeof hojaCorrediza> & { fijo: number } {
  const x = hojaCorrediza(W, H, n, r)
  if (!lleva && x.h <= HOJA_ALTO) return { ...x, fijo: 0 }
  const h = Math.min(HOJA_ALTO, x.h - FIJO_MIN)
  return { ...x, h, fijo: x.h - h }
}
/** Las tiras del fijo: a lo largo del frente, en las partes que hagan falta. */
export function tirasFijo(ancho: number, alto: number): { q: number; l: number; a: number } {
  const q = Math.max(1, Math.ceil(ancho / HOJA_ALTO - 1e-9))
  return { q, l: ancho / q, a: alto }
}
export const piezaFijo = (ancho: number, alto: number, veces = 1): BPiece => { const t = tirasFijo(ancho, alto); return { n: FIJO, l: Math.round(t.l), a: Math.round(t.a), q: t.q * veces, e: 'GGGG' } }

/** En cuántas partes sale una tabla de l × a para que cada una quepa en la hoja. */
export function enPartes(l: number, a: number): [number, number] {
  const cabe = (x: number, y: number) => Math.max(x, y) <= HOJA_ALTO + 0.01 && Math.min(x, y) <= HOJA_FRENTE + 0.01
  for (let n = 1; n <= 12; n++) for (let i = n; i >= 1; i--) if (n % i === 0 && cabe(l / i, a / (n / i))) return [i, n / i]
  return [1, 1]
}
const DE_PIE = /^(Lateral|Marco de lado|Costado|Divisi[oó]n|Vertical)/i, PUERTA = /^(Puerta|Hoja corrediza)/i, YA = / \(en (\d+) partes\)$/
/**
 * Las tablas que pasan de la hoja, en partes; las puertas, con su fijo arriba. Las de pie salen «(abajo)» y «(arriba)»: la de abajo del máximo de la
 * hoja. Las acostadas y los fondos, en partes iguales.
 */
export function aLaHoja(ps: BPiece[]): { pieces: BPiece[]; notes: string[] } {
  const out: BPiece[] = [], notes = new Set<string>()
  for (const p of ps) {
    const [i, j] = enPartes(p.l, p.a)
    if (i * j === 1) { out.push(p); continue }
    if (PUERTA.test(p.n) && p.a <= HOJA_FRENTE && !p.mdf) {
      const { puerta, fijo } = puertaYFijo(p.l)
      out.push({ ...p, l: puerta }, piezaFijo(p.q * p.a + (p.q - 1) * LUZ, fijo))
      notes.add(notaFijo(fijo))
      continue
    }
    if (DE_PIE.test(p.n) && j === 1 && i === 2 && !p.mdf) {
      const abajo = Math.min(HOJA_ALTO, p.l - PUNTA_MIN)
      // El saque va en la punta de arriba.
      out.push({ ...p, n: `${p.n.replace(' (con saque)', '')} (abajo)`, l: abajo }, { ...p, n: `${p.n} (arriba)`, l: p.l - abajo })
    } else {
      const ya = +(YA.exec(p.n)?.[1] ?? 1)
      out.push({ ...p, n: `${p.n.replace(YA, '')} (en ${ya * i * j} partes)`, l: p.l / i, a: p.a / j, q: p.q * i * j })
    }
    if (!p.mdf) notes.add(NOTA_PARTES)
  }
  return { pieces: out, notes: [...notes] }
}
