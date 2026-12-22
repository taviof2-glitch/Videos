import { useSyncExternalStore } from 'react'

const QUERY = '(min-width: 1024px)'
const watch = (fn: () => void) => { const q = matchMedia(QUERY); q.addEventListener('change', fn); return () => q.removeEventListener('change', fn) }

/** ¿Hay lugar para dos columnas? El mismo corte de computadora que usa index.css. */
export const useWide = () => useSyncExternalStore(watch, () => matchMedia(QUERY).matches)
