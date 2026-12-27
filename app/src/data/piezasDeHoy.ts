import type { CutSpec, Piece } from './cutlist'

/** Quién arma las piezas de lo nuevo por medidas (`tv: 5`): lo pone `medidoHoy.ts` al cargarse. Va aparte para que se pueda cargar en cualquier orden. */
export const piezasDeHoy: { arma?: (s: CutSpec) => Piece[] | undefined } = {}
