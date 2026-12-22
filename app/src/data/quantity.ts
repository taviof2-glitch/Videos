import { normalizeNumber } from './number'

/** "3", "2.5", "0,250" o "1,500" -> número con hasta 3 decimales (piezas, kg, metros). null si no es válido. */
export function parseQuantity(input: string): number | null {
  const clean = normalizeNumber(input)
  if (clean === null || !/^\d+(\.\d{0,3})?$/.test(clean)) return null
  return roundQty(Number(clean))
}

/** Evita errores de coma flotante al sumar cantidades (0.1 + 0.2). */
export function roundQty(n: number): number {
  return Math.round(n * 1000) / 1000
}

export function formatQuantity(n: number, locale = 'es-MX'): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(n)
}

const UNIT_ONE: Record<string, string> = { 'metros lineales': 'metro', juegos: 'juego', servicios: 'servicio', trabajos: 'trabajo', horas: 'hora', hojas: 'hoja', piezas: 'pieza', pares: 'par', metros: 'metro', litros: 'litro', cajas: 'caja', pies: 'pie', rollos: 'rollo', bolsas: 'bolsa', kilos: 'kilo', tramos: 'tramo' }
/** El plural de cada unidad que se conoce en singular («pieza» → «piezas»). */
const UNIT_MANY = Object.fromEntries(Object.entries(UNIT_ONE).map(([many, one]) => [one, many])) as Record<string, string>
const UNIT_ALIAS: Record<string, string> = { pza: 'pieza', pzas: 'pieza', pz: 'pieza', m: 'metro', mt: 'metro', mts: 'metro', l: 'litro', lt: 'litro', lts: 'litro', kg: 'kilo' }

/** La unidad en singular y sin mayúsculas («Hojas» → «hoja», «pzas» → «pieza»), para comparar dos unidades. */
function unitKey(unit: string): string {
  const u = unit.trim().toLowerCase().replace(/\.$/, '')
  return UNIT_ALIAS[u] ?? UNIT_ONE[u] ?? u
}

/** ¿Las dos unidades cuentan lo mismo? («piezas» y «pieza» sí; «piezas» y «cajas» no). */
export const sameUnit = (a: string, b: string) => unitKey(a) === unitKey(b)

/** El nombre de una sola unidad: «piezas» → «pieza», «metros lineales» → «metro». */
export const unitOne = (unit: string): string => UNIT_ONE[unit.trim().toLowerCase()] ?? unit.trim()

/** Cantidad con su unidad en singular o plural, venga como venga guardada: «1 hoja», «2 juegos», «0.5 metros». */
export function cantidad(n: number, unit: string): string {
  const u = unit.trim()
  return `${formatQuantity(n)} ${n === 1 ? unitOne(u) : UNIT_MANY[u.toLowerCase()] ?? u}`
}

/**
 * Renglón de un pedido como se dice de palabra, sin repetir la unidad si el nombre ya empieza con ella:
 * «1 hoja de fondo de 3 mm», «4 bisagras», «9 metros de cubrecanto».
 */
export function pedido(n: number, unit: string, name: string): string {
  const clean = name.trim()
  const [first, ...rest] = clean.split(/\s+/)
  // Siglas (MDF, LED) se quedan en mayúsculas.
  const lower = first === first.toUpperCase() && first.length > 1 ? clean : clean.charAt(0).toLowerCase() + clean.slice(1)
  if (sameUnit(first, unit)) return [cantidad(n, unit), ...rest].join(' ')
  if (unitKey(unit) === 'pieza' && n !== 1 && /s$/i.test(first)) return `${formatQuantity(n)} ${lower}`
  return `${cantidad(n, unit)} de ${lower}`
}
