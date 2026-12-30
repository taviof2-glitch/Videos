// El renglón que la app escribe sola en la descripción de una cocina o un diseño 3D: medidas, cubierta y qué lleva.
import { altosDe, baseTitle, baseTitleMm, CUBIERTA_LABEL, type BaseState } from './bases'
import { DEFAULT_DESIGN, DESIGN_KEY, designSummary } from './design'
import { cabeBanco, modulesOf, vaEnBanco } from './kitchen'
import { cmTexto } from './medida'
import { stableKey } from './stableKey'

/** Se arman con módulos (cocina completa) o con piezas libres (diseño 3D): su resumen sí va en la descripción. */
export const CON_MODULOS = ['cocina', DESIGN_KEY]

/** Cuáles van en el banco de material que ya tiene el cliente. */
const bancos = (s: BaseState): string => { const k = s.kitchen, ms = k ? modulesOf(k).filter(cabeBanco) : [], n = ms.filter((m) => vaEnBanco(k!, m)).length; return !n ? '' : n === ms.length ? ', los de puertas en su banco de material (solo marco y puertas)' : `, ${n} de puertas en su banco de material (solo marco y puertas)` }

/** `mm`: como se escribía antes, para reconocer lo ya guardado. */
export function resumenMueble(s: BaseState, mm = false): string {
  const nombre = mm ? baseTitleMm(s) : baseTitle(s), m = (x: number) => (mm ? x : cmTexto(x))
  if (s.key === 'cocina') return `${nombre}${s.opts.cubierta ? `, cubierta de ${CUBIERTA_LABEL[s.opts.cubiertaTipo ?? 'post'].toLowerCase()}` : ', sin cubierta'}${bancos(s)}`
  if (s.key === DESIGN_KEY) return `Diseño ${m(s.values.ancho)}×${m(altosDe(s).total)}×${m(s.values.fondo)} ${mm ? 'mm' : 'cm'}: ${designSummary(s.design ?? DEFAULT_DESIGN)}`
  return nombre
}

/**
 * La descripción después de cambiar el mueble. Lo que escribió la app se vuelve a escribir con lo de ahora; lo que agregó el
 * dueño se queda. `completo`: el renglón que trae su diseñador 3D (con el color de ahí).
 */
export function descDe(antes: BaseState | undefined, ahora: BaseState, desc: string, completo?: string): string {
  if (!CON_MODULOS.includes(ahora.key)) return desc && !(antes && [baseTitle(antes), baseTitleMm(antes)].includes(desc)) ? desc : ''
  if (!desc.trim()) return completo ?? baseTitle(ahora)
  if (!antes) return desc
  // Antes se escribía «cajónes» y en milímetros: lo guardado así también se reconoce.
  const cortos = [baseTitle(antes), baseTitleMm(antes)]
  for (const t of [...[resumenMueble(antes), resumenMueble(antes, true)].flatMap((x) => [x, x.replace('cajones', 'cajónes')]), ...cortos]) {
    const at = desc.indexOf(t)
    if (at < 0) continue
    const sigue = desc.slice(at + t.length), entero = !cortos.includes(t) || !sigue.startsWith(',')
    const color = completo && entero ? /^\. Color [^·\n,.;]+?(?=\s*([·\n,.;]|$))/.exec(sigue)?.[0] ?? '' : ''
    return desc.slice(0, at) + (cortos.includes(t) ? (completo && entero ? completo : baseTitle(ahora)) : completo ?? resumenMueble(ahora)) + sigue.slice(color.length)
  }
  return desc
}

/** Lo que hay en un diseñador 3D, para saber si ya se pasó al Cotizador. */
export const huella3D = (state: BaseState, color: string): string => stableKey([JSON.parse(JSON.stringify(state)), color])
