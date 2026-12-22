// Lo que vas capturando en una herramienta se queda guardado en este teléfono: si cambias de pestaña o de pantalla,
// al volver sigue ahí. Se borra con el botón «Limpiar» de cada herramienta.
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'

const KEY = (businessId: string, tool: string) => `houselite-draft:${businessId}:${tool}`

/** Lo guardado, o `initial` si no hay nada o lo guardado ya no tiene la misma forma (texto, lista u objeto). */
export function readDraft<T>(businessId: string, tool: string, initial: T): T {
  try {
    const raw = localStorage.getItem(KEY(businessId, tool))
    if (raw === null) return initial
    const v = JSON.parse(raw) as unknown
    const same = v !== null && typeof v === typeof initial && Array.isArray(v) === Array.isArray(initial)
    return same ? (v as T) : initial
  } catch { return initial }
}

export function writeDraft<T>(businessId: string, tool: string, value: T | undefined): void {
  try {
    if (value === undefined) localStorage.removeItem(KEY(businessId, tool))
    else localStorage.setItem(KEY(businessId, tool), JSON.stringify(value))
  } catch { /* sin espacio o modo privado: se queda solo en memoria */ }
}

/** Igual que `useState`, pero recuerda el valor. El tercer elemento lo regresa a como empezó y borra lo guardado. */
export function useDraft<T>(businessId: string, tool: string, initial: T): [T, Dispatch<SetStateAction<T>>, () => void] {
  const first = useRef(initial)
  const [value, setValue] = useState<T>(() => readDraft(businessId, tool, initial))
  useEffect(() => { writeDraft(businessId, tool, value === first.current ? undefined : value) }, [businessId, tool, value])
  const clear = useCallback(() => setValue(first.current), [])
  return [value, setValue, clear]
}
