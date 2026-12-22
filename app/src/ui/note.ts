import { explicar } from './forms'

// Aviso corto bajo un formulario: salió bien (verde) o no se pudo (rojo). Lo pinta `ui/Msg`.
export type Note = { ok: boolean; text: string }

export const done = (text: string): Note => ({ ok: true, text })
export const bad = (text: string): Note => ({ ok: false, text })
/** Un error explicado: `que` es lo que se intentaba («guardar las medidas»). */
export const fail = (e: unknown, que: string): Note => bad(explicar(e, que))
