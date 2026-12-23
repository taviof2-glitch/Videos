/**
 * Un recordatorio viaja como «otro» con la marca `recordatorio` (ver `toServer` en sync/engine.ts), para no hacer fallar a los
 * teléfonos sin actualizar. Aquí se guarda como recordatorio y sin la marca. Si un teléfono viejo le cambió el tipo, vale ese.
 */
export function citaDeLaNube<T extends Record<string, unknown>>(data: T): T {
  if (!data?.recordatorio) return data
  const { recordatorio: _r, ...row } = data
  return (row.kind === 'otro' ? { ...row, kind: 'recordatorio' } : row) as unknown as T
}
