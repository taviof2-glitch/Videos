import { useLocation } from 'react-router-dom'

type FromState = { from?: string } | null

/** Para el `state` de un enlace que abre un movimiento: así su flecha de regresar vuelve a esta misma pantalla. */
export function useHere(): { from: string } {
  const { pathname, search } = useLocation()
  return { from: pathname + search }
}

/**
 * A dónde regresar: la pantalla desde la que se abrió o, si no se sabe, `fallback`. No se usa el historial porque al
 * guardar una edición queda dos veces el mismo detalle. `state` se pasa a las pantallas de en medio (editar, comprobante).
 */
export function useBack(fallback: string): { to: string; state: { from: string } | undefined } {
  const from = (useLocation().state as FromState)?.from
  return { to: from ?? fallback, state: from ? { from } : undefined }
}
