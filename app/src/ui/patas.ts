// Lo que las pantallas necesitan de las patas de madera (el cálculo está en data/bases): los tres altos ligados y cómo moverlos.
import { conPatas, fieldIssues, patasDe, type BaseState } from '../data/bases'

/** Lleva patas de madera con su alto dicho: en lugar de «Alto» van «Alto total», «Patas» y «Mueble». */
export const altosLigados = (s: BaseState): boolean => patasDe(s) > 0
/** Cambia medidas del mueble. Con patas, el `alto` que llega es el total: las patas se quedan y se mueve el cuerpo. */
export function conMedidas(s: BaseState, v: Record<string, number>): BaseState {
  const st = { ...s, values: { ...s.values, ...v } }, patas = patasDe(s)
  return patas && v.alto !== undefined ? conPatas(st, v.alto, patas) : st
}
/**
 * Una medida sugerida («150 cm · 2 puertas»). Con patas, su alto solo cuenta si su nombre lo dice («600×400×400») y al mueble le
 * queda más de la mitad; si no, se queda el alto que ya tenía: las sugeridas están pensadas sin patas y lo aplastarían.
 */
export function conSugerida(s: BaseState, { name, v }: { name: string; v: Record<string, number> }): BaseState {
  const patas = patasDe(s), { alto, ...resto } = v
  if (!patas || alto === undefined) return conMedidas(s, v)
  const con = conMedidas(s, v), dice = (name.match(/\d+(\.\d+)?/g) ?? []).some((n) => Number(n) === alto || Number(n) * 10 === alto)
  return dice && alto - patas > alto / 2 && fieldIssues(con).alto?.level !== 'error' ? con : conMedidas(s, resto)
}
/** Un modelo del diseñador, que dice su alto: es el total o, si las patas se comerían la mitad, el del mueble con ellas aparte. */
export function conModelo(s: BaseState, v: Record<string, number>): BaseState {
  const patas = patasDe(s)
  return conMedidas(s, patas && v.alto - patas <= v.alto / 2 ? { ...v, alto: v.alto + patas } : v)
}
