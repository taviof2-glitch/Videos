// Lo que las pantallas necesitan de las patas de madera (el cálculo está en data/bases): los tres altos ligados y cómo moverlos.
import { altosDe, CON_PATAS, conPatas, faltaPatas, PATA_NORMAL, patasDe, type BaseState } from '../data/bases'

/** Lleva patas de madera y ya se sabe su alto: en lugar de «Alto» van «Alto total», «Patas» y «Mueble». */
export const altosLigados = (s: BaseState): boolean => s.opts.apoyo === 'madera' && CON_PATAS.includes(s.key) && !faltaPatas(s)
/** Los tres altos a la vista (mm). El ropero infantil sin alto de patas dicho las lleva de 20 cm. */
export function altosVista(s: BaseState): { total: number; patas: number; cuerpo: number } {
  const a = altosDe(s)
  return a.patas || !altosLigados(s) ? a : { total: a.total, patas: PATA_NORMAL, cuerpo: a.total - PATA_NORMAL }
}
/** Cambia medidas del mueble. Con patas, el `alto` que llega es el total: las patas se quedan y se mueve el cuerpo. */
export function conMedidas(s: BaseState, v: Record<string, number>): BaseState {
  const st = { ...s, values: { ...s.values, ...v } }, patas = patasDe(s)
  return patas && v.alto !== undefined ? conPatas(st, v.alto, patas) : st
}
