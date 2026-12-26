import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Camera, FolderOpen, Images } from 'lucide-react'
import { detectPhone } from '../data/phoneCalendar'
import { useAtras } from './useAtras'
import { useOverlay } from './useOverlay'

const ATRIBUTOS = ['accept', 'capture', 'multiple'] as const

/** Abre el campo con otros atributos y lo deja como estaba: el navegador los lee en el momento del toque. */
export function abrirCon(input: HTMLInputElement, camara: boolean): void {
  const antes = ATRIBUTOS.map((a) => [a, input.getAttribute(a)] as const)
  input.removeAttribute('capture')
  if (camara) {
    // Con varias fotos o con PDF permitido, Android no abre la cámara directo.
    input.removeAttribute('multiple')
    input.setAttribute('accept', 'image/*')
    input.setAttribute('capture', 'environment')
  }
  try { input.click() } finally {
    for (const [a, v] of antes) if (v === null) input.removeAttribute(a); else input.setAttribute(a, v)
  }
}

/** ¿Es un campo de archivo que recibe fotos? */
export const pideFoto = (t: EventTarget | null): t is HTMLInputElement =>
  t instanceof HTMLInputElement && t.type === 'file' && !t.disabled && /image\//.test(t.accept)

/**
 * En Android el selector de fotos ya solo enseña la galería, sin la cámara. Aquí, en un solo lugar para toda la app,
 * cualquier campo de foto pregunta primero: cámara o galería. En iPhone el propio teléfono ya da a escoger.
 */
export default function FotoOrigen() {
  const [campo, setCampo] = useState<HTMLInputElement>()
  const pasa = useRef(false)
  const caja = useRef<HTMLDivElement>(null)
  const cerrar = () => setCampo(undefined)
  useOverlay(!!campo, cerrar, caja)
  useAtras(!!campo, cerrar)
  useEffect(() => {
    if (detectPhone() !== 'google') return
    const toque = (e: MouseEvent) => {
      if (pasa.current || !pideFoto(e.target)) return
      e.preventDefault()
      setCampo(e.target)
    }
    document.addEventListener('click', toque, true)
    return () => document.removeEventListener('click', toque, true)
  }, [])
  if (!campo) return null
  const abrir = (camara: boolean) => {
    pasa.current = true
    try { abrirCon(campo, camara) } finally { pasa.current = false }
    cerrar()
  }
  const archivos = /pdf|csv|\.\w+/.test(campo.accept)
  return createPortal(
    <div className="sheet-backdrop foto-origen" role="dialog" aria-modal="true" aria-label="Agregar foto" onClick={(e) => { if (e.target === e.currentTarget) cerrar() }}>
      <div ref={caja} className="sheet">
        <h2>Agregar foto</h2>
        <button type="button" className="btn primary" onClick={() => abrir(true)}><Camera aria-hidden /> Tomar foto</button>
        <button type="button" className="btn ghost" onClick={() => abrir(false)}>{archivos ? <FolderOpen aria-hidden /> : <Images aria-hidden />} {archivos ? 'Escoger foto o archivo' : 'Escoger de la galería'}</button>
        <button type="button" className="link" onClick={cerrar}>Cancelar</button>
      </div>
    </div>, document.body)
}
