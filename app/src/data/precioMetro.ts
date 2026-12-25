// Lo que el dueño cobra por metro: clóset y ropero completos, y cocina con bajos, alacenas y cubierta. Una sola cuenta para
// todos los caminos (por metro, por medidas, torres, corredizo, ropero, asistente de cocina): el mueble completo de esa
// medida vale su precio por metro, y con menos o más cosas baja o sube en proporción a su costo (material y horas).
// Solo entra en lo nuevo (`tv: 3` en adelante); lo guardado sigue con su precio de antes. Desde `tv: 4` el clóset empotrado tiene un
// precio y el que lleva paredes otro (y otro si da más trabajo), y uno más ancho nunca sale más barato.
import type { QuoterConfig } from './quoter'

type Costos = Pick<QuoterConfig, 'closetMl' | 'closetPar' | 'closetDif' | 'closetCaj' | 'hoja' | 'fondo' | 'desp' | 'tcD' | 'tcG' | 'bisS' | 'corr' | 'jal' | 'rielML' | 'tuboML' | 'hPieza' | 'hCajon' | 'hPuerta' | 'hInst' | 'sueldo' | 'gastos' | 'dias' | 'hDia'>

export const HOJA_M2 = 2.44 * 1.22
export const costoHora = (c: Pick<QuoterConfig, 'sueldo' | 'gastos' | 'dias' | 'hDia'>) => (c.sueldo + c.gastos) / (c.dias * c.hDia || 1)

/** Un clóset visto igual por cualquier camino. Medidas en mm y cantidades de todo el mueble. */
export type Closet = { ancho: number; alto: number; fondo: number; puertas: number; corrediza: boolean; cajones: number; repisas: number; tubos: number; sinFondo?: boolean; /** Lo nuevo: 0 = empotrado, 1 = con sus paredes, 2 = con paredes y más trabajo. Sin esto, la cuenta de antes. */ paredes?: Paredes }
export type Paredes = 0 | 1 | 2

/** Cada módulo de clóset mide unos 60 cm. */
const MODULO = 600
/** Repisas y tubos que ya van en el precio, por cada módulo de 60 cm. */
const REPISAS = 4, TUBOS = 1
/** Un cajón: lo que lleva de tablero y de fondo (m²) si el mueble mide 60 de fondo. */
const CAJON_M2 = 0.33, CAJON_FONDO = 0.27

/** Puertas abatibles del clóset completo: una por cada 60 cm de frente. */
const puertasCompleto = (ancho: number) => Math.max(1, Math.round(ancho / MODULO))
/** Con el frente ya completo, partir una puerta de 60 en dos de 30 es el mismo mueble y vale lo mismo; más angostas, sube. */
function puertasQueCuentan(x: Closet): number {
  if (!(x.puertas > 0)) return 0
  if (x.corrediza) return Math.max(2, x.puertas)
  const n = puertasCompleto(x.ancho)
  return x.puertas <= n ? x.puertas : Math.max(n, x.puertas - n)
}

/** Lo que cuesta (material y horas, en pesos). Siempre sube al agregar una puerta, un cajón, una repisa o un tubo. */
export function costoCloset(x: Closet, c: Costos, n = puertasQueCuentan(x)): number {
  const W = x.ancho / 1000, H = x.alto / 1000, D = x.fondo / 1000, mod = x.ancho / MODULO
  const m2 = (c.hoja * (1 + c.desp / 100)) / HOJA_M2, fondo = (c.fondo * (1 + c.desp / 100)) / HOJA_M2, hora = costoHora(c)
  // Caja: costados, techo, piso, maletero, zoclo, repisas de siempre, fondo y un tubo.
  const caja = ((mod + 1) * H * D + 3 * W * D + 0.1 * W + 1.5 * W * D) * m2 + (x.sinFondo ? 0 : W * H * fondo) + ((mod + 1) * H + 5 * W) * c.tcD + W * c.tuboML + (6 + 4 * mod) * c.hPieza * hora + c.hInst * hora
  // Las puertas tapan todo el frente: con una más no hay menos tablero, solo más herraje y más trabajo.
  const bis = x.alto <= 1000 ? 2 : x.alto <= 1600 ? 3 : 4
  const puertas = !n ? 0 : W * H * m2 + (2 * n * H + 2 * W) * c.tcG + n * (c.jal + c.hPuerta * hora) + (x.corrediza ? W * c.rielML : n * bis * c.bisS)
  const cajones = x.cajones * (CAJON_M2 * (0.5 + D / 1.2) * m2 + CAJON_FONDO * fondo + c.corr + c.jal + (c.hCajon + c.hPieza) * hora)
  const demas = Math.max(0, x.repisas - REPISAS * mod) * (0.6 * D * m2 + c.hPieza * hora) + Math.max(0, x.tubos - TUBOS * Math.max(1, mod)) * 0.6 * c.tuboML
  return caja + puertas + cajones + demas
}

/** El mismo clóset, completo: puertas en todo el frente y los cajones por metro de «Mis costos». */
export function closetCompleto(x: Closet, c: Pick<QuoterConfig, 'closetCaj'>): Closet {
  const corrediza = x.corrediza && x.puertas > 0
  return {
    ...x, corrediza, sinFondo: false, repisas: 0, tubos: 0,
    puertas: corrediza ? Math.max(2, Math.ceil(x.ancho / 1220 - 1e-9)) : puertasCompleto(x.ancho),
    cajones: Math.max(0, Math.floor((c.closetCaj * x.ancho) / 1000 + 1e-9)),
  }
}

const entre = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
/**
 * Contra qué se compara: el clóset completo de ese ancho. Los cajones y puertas que ya incluye crecen junto con el ancho, no de golpe (antes, al
 * pasar de 2.49 a 2.50 m ya incluía un cajón más y salía más barato). Un cajón o una puerta de diferencia por el redondeo no mueve el precio; lo demás
 * lo sube o lo baja en lo que cuesta, contra el completo de siempre.
 */
function parejo(x0: Closet, c: Costos): number {
  // El metro vale lo mismo sea cual sea el alto: lo que le falta o le sobra se mide en uno de 2.40, para que uno más alto no salga más barato.
  const x: Closet = { ...x0, alto: 2400 }
  const corrediza = x.corrediza && x.puertas > 0, m = Math.max(1, x.ancho / MODULO), caj = (c.closetCaj * x.ancho) / 1000, hojas = x.ancho / 1220
  const completo: Closet = { ...x, corrediza, sinFondo: false, repisas: 0, tubos: 0, cajones: caj }, normal = corrediza ? Math.max(2, hojas) : m
  const n = corrediza ? Math.max(2, entre(x.puertas, hojas, hojas + 1)) : x.puertas > 0 ? entre(x.puertas, Math.max(1, m - 0.5), m + 0.5) : m
  // Partir una puerta de 60 en dos de 30 vale lo mismo; más angostas, sube.
  const lleva = corrediza ? Math.max(2, x.puertas) : x.puertas <= n ? Math.max(0, x.puertas) : Math.max(n, x.puertas - n)
  return 1 + (costoCloset(x, c, lleva) - costoCloset({ ...completo, cajones: entre(x.cajones, Math.max(0, caj - 1), caj) }, c, n)) / costoCloset(completo, c, normal)
}
/** Lo que se cobra por metro: empotrado, con paredes o con paredes y más trabajo. */
export const closetPorMl = (c: Pick<QuoterConfig, 'closetMl' | 'closetPar' | 'closetDif'>, p: Paredes = 0): number => (!(c.closetMl > 0) ? 0 : Math.max(c.closetMl, p > 0 ? c.closetPar || 0 : 0, p === 2 ? c.closetDif || 0 : 0))

/** Precio de un clóset o ropero ($, sin redondear ni flete); nada si el precio por metro está en 0. */
export function precioCloset(x: Closet, c: Costos): number | undefined {
  if (!(c.closetMl > 0) || !(x.ancho > 0) || !(x.alto > 0) || !(x.fondo > 0)) return undefined
  if (x.paredes != null) return (closetPorMl(c, x.paredes) * x.ancho * parejo(x, c)) / 1000
  return (c.closetMl * x.ancho * costoCloset(x, c)) / costoCloset(closetCompleto(x, c), c) / 1000
}
