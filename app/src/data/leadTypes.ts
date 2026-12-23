// Tipos de mueble del cotizador en línea y el rango de precio. Sin nada del navegador (lo usa api/cotiza.ts).

export const LEAD_TYPES: [string, string, number][] = [
  ['closet', 'Closet', 650000],
  ['cocina', 'Cocina integral (por metro lineal)', 900000],
  ['tv', 'Mueble de TV', 450000],
  ['librero', 'Librero o repisero', 350000],
  ['bano', 'Mueble de baño', 400000],
  ['escritorio', 'Escritorio', 300000],
]

/** Rango que ve el cliente: ±15 % del precio por metro × metros (redondeado a cientos). */
export function estimateRange(perMeterCents: number, meters: number): [number, number] {
  const mid = perMeterCents * Math.max(0.3, meters)
  const r = (c: number) => Math.round(c / 10000) * 10000
  return [r(mid * 0.85), r(mid * 1.15)]
}

/** El mueble del Cotizador que toca a cada tipo del cotizador en línea. */
const CLAVE: Record<string, string> = { closet: 'cot_closet', cocina: 'cocina', tv: 'cot_tv', librero: 'cot_librero', bano: 'cot_bano', escritorio: 'cot_escritorio' }
const pesos = (s: string) => Math.round(Number(s.replace(/[^\d.]/g, '')) * 100)

/** Lo que pidió el cliente en línea, leído del renglón de su pedido («Closet de 2 m (estimado $11,100–$15,000)»). `undefined` si no es de ahí. */
export function leerPedidoEnLinea(name: string): { tipo: string; clave: string; metros: number; altoM?: number; lo: number; hi: number } | undefined {
  const m = /^(.+?) de (\d+(?:[.,]\d+)?) m(?: × (\d+(?:[.,]\d+)?) m de alto)?.*\(estimado \$?([\d,.]+)\s*[–-]\s*\$?([\d,.]+)\)/.exec(name.trim())
  if (!m) return undefined
  const n = (s: string) => Number(s.replace(',', '.'))
  const tipo = LEAD_TYPES.find(([, l]) => l.replace(/ \(.*\)/, '') === m[1])?.[0]
  if (!tipo || !(n(m[2]) > 0)) return undefined
  return { tipo, clave: CLAVE[tipo], metros: n(m[2]), ...(m[3] && n(m[3]) > 0 && { altoM: n(m[3]) }), lo: pesos(m[4]), hi: pesos(m[5]) }
}
