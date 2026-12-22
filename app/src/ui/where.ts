// «¿Dónde estoy?»: a qué grupo del menú Más pertenece cada pantalla, para mostrarlo arriba y poder regresar con un toque.
import { MENU, MENU_TABS } from './menu'

const NAMES = new Map(MENU.flatMap((g) => g.items.map((it) => [it.to, it.label] as const)))
/** Nombre de la pantalla en el menú, para cuando su título todavía no carga. */
export const nameOf = (pathname: string): string | undefined => NAMES.get(pathname)

/** Pantallas que no tienen botón propio en el menú pero viven dentro de un grupo. */
const EXTRA: Record<string, string[]> = {
  'Clientes y ventas': ['/compartir'],
  'Cotizar y diseñar': ['/plano-casa'],
  'Obras y taller': ['/taller'],
  Ajustes: ['/cuenta'],
}

const GROUPS: [string, string[]][] = MENU.map((g) => [g.title, [...g.items.map((it) => it.to).filter((to) => !MENU_TABS.includes(to)), ...(EXTRA[g.title] ?? [])]])

/** Grupo del menú Más al que pertenece una ruta, o nada si es una pestaña de abajo u otra pantalla. */
export function groupOf(pathname: string): string | undefined {
  for (const [title, paths] of GROUPS) if (paths.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return title
  return undefined
}
