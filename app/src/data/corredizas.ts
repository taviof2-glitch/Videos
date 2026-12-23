// La regla de las puertas corredizas con riel doble J, una sola para todos los muebles. El hueco es el claro libre de
// verdad: entre los costados, y del piso al techo. Se cambia en «Mis costos».
/** `alto`: lo que la hoja es más baja que el hueco. `ancho`: lo que cada hoja pasa de la mitad. `riel`: lo que el riel es más corto (mm). */
export type ReglaCorrediza = { alto: number; ancho: number; riel: number }
export const RIEL_DOBLE_J: ReglaCorrediza = { alto: 50, ancho: 50, riel: 5 }

type Costos = { corrAlto?: number; corrAncho?: number; corrRiel?: number }
export const reglaDe = (c: Costos): ReglaCorrediza => ({ alto: c.corrAlto ?? RIEL_DOBLE_J.alto, ancho: c.corrAncho ?? RIEL_DOBLE_J.ancho, riel: c.corrRiel ?? RIEL_DOBLE_J.riel })

/** Medida de cada una de las `n` hojas y del riel para un hueco de W × H (mm). Entre dos hojas se enciman el doble de `ancho`. */
export function hojaCorrediza(W: number, H: number, n: number, r: ReglaCorrediza = RIEL_DOBLE_J): { w: number; h: number; riel: number } {
  const k = Math.max(2, Math.round(n || 2))
  return { w: Math.floor((W + 2 * r.ancho * (k - 1)) / k), h: Math.floor(H - r.alto), riel: Math.max(0, W - r.riel) }
}

/** Una hoja más ancha que el tablero no sale de una pieza. */
export const HOJA_ANCHA = 1220
export const avisoHojaAncha = (w: number): string | undefined =>
  w > HOJA_ANCHA ? `Cada hoja corrediza queda de ${Math.round(w) / 10} cm de ancho y el tablero mide 122: pon otra hoja o consigue un tablero más ancho.` : undefined
