/**
 * Otro UUID que siempre sale igual a partir de `id` y `n`. La venta de una cotización (y sus movimientos de inventario) lo
 * usan para que dos teléfonos que pasan la misma cotización a obra sin señal hagan la misma venta, no dos.
 */
export function derivedId(id: string, n: number): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || n > 0xffff) return crypto.randomUUID()
  const last = (parseInt(id.slice(-4), 16) + n) % 0x10000
  // La versión «8» lo separa de los que se inventan al azar (versión 4).
  return `${id.slice(0, 14)}8${id.slice(15, -4)}${last.toString(16).padStart(4, '0')}`.toLowerCase()
}

/** Un UUID que sale igual en los dos teléfonos a partir del mismo texto (para un ajuste que los dos hacen por su lado). */
export function hashId(text: string): string {
  let hex = ''
  for (let part = 0; part < 4; part++) {
    let h = 0x811c9dc5 ^ (part * 0x9e3779b1)
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
    h ^= h >>> 13
    hex += (h >>> 0).toString(16).padStart(8, '0')
  }
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`
}
