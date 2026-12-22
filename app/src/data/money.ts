import { normalizeNumber } from './number'

/** "12.50", "12,50", "1,250.50" o "$1500" -> centavos. Devuelve null si no es un importe válido. */
export function parseMoney(input: string): number | null {
  const clean = normalizeNumber(input)
  if (clean === null || !/^\d+(\.\d{0,2})?$/.test(clean)) return null
  const [whole, frac = ''] = clean.split('.')
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'))
}

export function formatMoney(cents: number, currency = 'MXN', locale = 'es-MX'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(cents / 100)
}

/** Para cuadros muy angostos: pesos sin centavos y, desde un millón, «$1.25 M». */
export function formatMoneyTiny(cents: number, currency = 'MXN', locale = 'es-MX'): string {
  const pesos = Math.round(cents / 100)
  if (Math.abs(pesos) >= 1_000_000) return `${new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 2 }).format(pesos / 1_000_000)} M`
  return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(pesos)
}

/** Para tarjetas de resumen: desde $100,000 va sin centavos, para que la cifra quepa completa en su cuadro. */
export function formatMoneyShort(cents: number, currency = 'MXN', locale = 'es-MX'): string {
  if (Math.abs(cents) < 100_000_00) return formatMoney(cents, currency, locale)
  return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(Math.round(cents / 100))
}
