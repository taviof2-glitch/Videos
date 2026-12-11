// «¿Dónde estoy?»: a qué grupo del menú Más pertenece cada pantalla, para mostrarlo arriba y poder regresar con un toque.
const GROUPS: [string, string[]][] = [
  ['Clientes y ventas', ['/clientes', '/cotizaciones', '/pedidos', '/campanas', '/galeria', '/catalogo', '/compartir']],
  ['Cotizar y diseñar', ['/casa', '/plano', '/plano-casa', '/disenar', '/cocina-3d', '/cortes']],
  ['Obras y taller', ['/obras', '/agenda', '/modo-taller', '/plan', '/herramientas', '/taller']],
  ['Material y compras', ['/material', '/material-necesario', '/compras', '/proveedores', '/inventario']],
  ['Dinero', ['/mi-dinero', '/corte', '/pagos', '/estadisticas']],
  ['Ajustes', ['/negocio', '/empleados', '/cuenta']],
]

/** Grupo del menú Más al que pertenece una ruta, o nada si es una pestaña de abajo u otra pantalla. */
export function groupOf(pathname: string): string | undefined {
  for (const [title, paths] of GROUPS) if (paths.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return title
  return undefined
}
