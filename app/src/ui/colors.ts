// Colores de tablero para dibujar muebles (3D, plano y lo que ve el cliente). No son del tema de la app: un «Nogal»
// se ve igual en claro y en oscuro, por eso van aquí con su valor y no como token del CSS.
export const MELAMINA_COLORS: Record<string, string> = { Blanco: '#f1f0ec', Arena: '#d9c9ae', Encino: '#b98f5f', Roble: '#c49a6c', Tzalam: '#a9825d', Nogal: '#8a5a36', Chocolate: '#4a3226', Gris: '#9a9c9e', Grafito: '#55585c', Negro: '#2e2e2e' }
/** El color con que se dibuja cuando el elegido no está en la lista (por ejemplo, una foto del muestrario). */
export const MELAMINA_FALLBACK = MELAMINA_COLORS.Roble
