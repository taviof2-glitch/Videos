/**
 * La huella de un dato, sin importar en qué orden vengan sus llaves. La nube (jsonb) las regresa en otro orden: para saber
 * si dos datos son iguales se compara esto, nunca `JSON.stringify` directo.
 */
export const stableKey = (x: unknown): string => JSON.stringify(x, (_k, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v) ?? ''
