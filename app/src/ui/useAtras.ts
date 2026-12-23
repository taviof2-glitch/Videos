import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

// El botón «Atrás» del teléfono con algo encima (hojas, detalle del precio, menús) cierra solo lo de encima, sin salirse de la pantalla.
// Cada hoja abierta agrega un paso con la misma dirección; al cerrarla de otro modo, el paso se quita.
const pila: (() => void)[] = []
const pasos = (): number => Number((history.state as { hoja?: number } | null)?.hoja) || 0
let espera = 0
/** Espera a que termine el toque: si llevó a otra pantalla, ese paso ya no está y no hay nada que quitar. */
const pareja = () => {
  if (espera) return
  espera = window.setTimeout(() => {
    espera = 0
    const n = pasos()
    if (pila.length < n) history.go(pila.length - n)
    else for (let i = n + 1; i <= pila.length; i++) history.pushState({ ...(history.state as object | null), hoja: i }, '')
  }, 0)
}
if (typeof window !== 'undefined') window.addEventListener('popstate', () => {
  const n = pasos()
  while (pila.length > n) pila.pop()!()
  // Se regresó a un paso de una hoja que ya se cerró (de ahí se fue a otra pantalla): ese no cuenta.
  if (n > pila.length) history.go(pila.length - n)
})

/** Mientras está abierto, «Atrás» lo cierra. Si se cambia de pantalla por otro lado, también se cierra. */
export function useAtras(abierto: boolean, cerrar: () => void): void {
  const { pathname } = useLocation(), ref = useRef(cerrar), donde = useRef(pathname)
  useEffect(() => { ref.current = cerrar })
  useEffect(() => {
    if (!abierto) return
    const f = () => ref.current()
    pila.push(f); pareja()
    return () => { const i = pila.indexOf(f); if (i >= 0) pila.splice(i, 1); pareja() }
  }, [abierto])
  useEffect(() => { if (donde.current === pathname) return; donde.current = pathname; if (abierto) ref.current() }, [pathname, abierto])
}
