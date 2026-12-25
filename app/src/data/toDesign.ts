// Pasa un mueble del catálogo (sus medidas y conteos) a uno que se edita pieza por pieza en el 3D.
import type { BaseState } from './bases'

export type AlDiseno = { base: BaseState; /** Todo lo que cambia contra el mueble del catálogo, en palabras. Vacío = sale igual. */ perdidas: string[] } | { no: string }
/** Los muebles que se pueden pasar al 3D editable. */
export const A_DISENO = ['tv', 'tv_piso', 'buro', 'comoda', 'cajonera_alta', 'librero', 'credenza', 'trinchador', 'coffee_bar', 'caja_libre']
/** El mismo mueble, editable en 3D: mismas medidas por fuera, patas, puertas, cajones y materiales. No guarda nada. */
export function toDesign(s: BaseState, _cfg?: { holgCajon: number }): AlDiseno {
  if (!A_DISENO.includes(s.key)) return { no: 'Este mueble todavía no se puede editar en 3D.' }
  return { no: 'Todavía no.' }
}
/** Regresa al mueble del catálogo del que salió, como estaba antes de pasarlo al 3D. */
export function comoEstaba(s: BaseState): BaseState | undefined {
  const o = s.design?.origen
  return o && { key: o.key, values: o.values, opts: o.opts }
}
