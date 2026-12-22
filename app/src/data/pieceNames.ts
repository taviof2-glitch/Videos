// Un solo vocabulario para las piezas de un mueble, venga del Cotizador por medidas o de Bases:
// Lateral (de pie, en la orilla), División (de pie, en medio), Base (abajo), Techo (arriba) y Repisa (acostada adentro).
// «Costado» se queda para el tablero que baja hasta el piso en escritorios y consolas (se ve por las dos caras).
export const PIEZA = {
  lateral: 'Lateral',
  base: 'Base',
  techo: 'Techo',
  repisa: 'Repisa',
  maletero: 'Maletero',
} as const

// Las cotizaciones y obras ya guardadas traen los nombres de antes (Costado, Piso, Entrepaño): el taller reconoce los dos.
/** De pie en la orilla del mueble (no el lateral del cajón ni el costado de una canasta o de un marco). */
export const SIDE_RE = /^(Lateral|Costado)(?! (de caj|de canasta|del marco))/i
/** El piso del mueble. */
export const BOTTOM_RE = /^(Base|Piso(?! de canasta))/i
/** Acostada adentro del mueble. */
export const SHELF_RE = /^(Repisa|Entrepa[ñn]o)/i
