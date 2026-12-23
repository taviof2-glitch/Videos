// El renglón que la app escribe sola en la descripción de una cocina o un diseño 3D: medidas, cubierta y qué lleva.
import { baseTitle, CUBIERTA_LABEL, type BaseState } from './bases'
import { DEFAULT_DESIGN, DESIGN_KEY, designSummary } from './design'
import { stableKey } from './stableKey'

/** Se arman con módulos (cocina completa) o con piezas libres (diseño 3D): su resumen sí va en la descripción. */
export const CON_MODULOS = ['cocina', DESIGN_KEY]

export function resumenMueble(s: BaseState): string {
  if (s.key === 'cocina') return `${baseTitle(s)}${s.opts.cubierta ? `, cubierta de ${CUBIERTA_LABEL[s.opts.cubiertaTipo ?? 'post'].toLowerCase()}` : ', sin cubierta'}`
  if (s.key === DESIGN_KEY) return `Diseño ${s.values.ancho}×${s.values.alto}×${s.values.fondo} mm: ${designSummary(s.design ?? DEFAULT_DESIGN)}`
  return baseTitle(s)
}

/**
 * La descripción después de cambiar el mueble. Lo que escribió la app se vuelve a escribir con lo de ahora; lo que agregó el
 * dueño se queda. `completo`: el renglón que trae su diseñador 3D (con el color de ahí).
 */
export function descDe(antes: BaseState | undefined, ahora: BaseState, desc: string, completo?: string): string {
  if (!CON_MODULOS.includes(ahora.key)) return desc && !(antes && desc === baseTitle(antes)) ? desc : ''
  if (!desc.trim()) return completo ?? baseTitle(ahora)
  if (!antes) return desc
  const suyo = resumenMueble(antes)
  // Antes se escribía «cajónes»: lo guardado así también se reconoce.
  for (const t of [suyo, suyo.replace('cajones', 'cajónes'), baseTitle(antes)]) {
    const at = desc.indexOf(t)
    if (at < 0) continue
    const sigue = desc.slice(at + t.length), entero = t !== baseTitle(antes) || !sigue.startsWith(',')
    const color = completo && entero ? /^\. Color [^·\n,.;]+?(?=\s*([·\n,.;]|$))/.exec(sigue)?.[0] ?? '' : ''
    return desc.slice(0, at) + (t === baseTitle(antes) ? (completo && entero ? completo : baseTitle(ahora)) : completo ?? resumenMueble(ahora)) + sigue.slice(color.length)
  }
  return desc
}

/** Lo que hay en un diseñador 3D, para saber si ya se pasó al Cotizador. */
export const huella3D = (state: BaseState, color: string): string => stableKey([JSON.parse(JSON.stringify(state)), color])
