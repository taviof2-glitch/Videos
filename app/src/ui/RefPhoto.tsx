import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Camera } from 'lucide-react'
import { loadRefs, setRefPhoto, type Ref } from '../data/refPhoto'
import { shrinkPhoto } from './photoShrink'

/** Fotos de referencia de todas las cotizaciones y ventas del negocio (para las listas). */
export function useRefs(businessId: string): Map<string, Ref> {
  return useLiveQuery(() => loadRefs(businessId), [businessId]) ?? EMPTY
}
const EMPTY = new Map<string, Ref>()

/** La foto de un producto es un Blob: se le saca una dirección temporal y se libera al terminar. */
function useSrc(r?: Ref): string | undefined {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!r?.blob) return setUrl(undefined)
    const u = URL.createObjectURL(r.blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [r?.blob])
  return r?.src ?? url
}

/** Fotito del mueble para los renglones de las listas. Si no hay foto, no ocupa lugar. */
export function RefThumb({ r, className = 'ref-thumb' }: { r?: Ref; className?: string }) {
  const src = useSrc(r)
  return src ? <img src={src} alt="" className={className} loading="lazy" /> : null
}

/** La foto en grande dentro de una obra, venta o cotización, con botones para ponerla, cambiarla o quitarla. */
export function RefPhotoField({ id, r, readOnly }: { id: string; r?: Ref; readOnly?: boolean }) {
  const src = useSrc(r)
  const input = useRef<HTMLInputElement>(null)
  const [big, setBig] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pick = async (file?: File) => {
    if (!file) return
    setBusy(true); setError('')
    try {
      // Dos intentos: si la primera queda pesada, se guarda más chica.
      let p = await shrinkPhoto(file, 900, 0.72)
      if (p.preview.length > 190_000) p = await shrinkPhoto(file, 640, 0.6)
      await setRefPhoto(id, p.preview)
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar la foto') }
    finally { setBusy(false); if (input.current) input.current.value = '' }
  }
  if (readOnly && !src) return null
  return (
    <div className="ref-field">
      {src && (
        <button type="button" className={`ref-big ${big ? 'on' : ''}`} onClick={() => setBig(!big)} aria-label={big ? 'Ver la foto más chica' : 'Ver la foto más grande'}>
          <img src={src} alt="Foto de referencia del mueble" />
        </button>
      )}
      {src && <small className="muted">{r?.own ? 'Foto de referencia' : 'Foto de tu producto'}</small>}
      {!readOnly && (
        <div className="quick">
          <input ref={input} type="file" accept="image/*" hidden onChange={(e) => void pick(e.target.files?.[0])} />
          <button type="button" className="btn ghost small" disabled={busy} onClick={() => input.current?.click()}><Camera size={16} aria-hidden /> {busy ? 'Guardando…' : r?.own ? 'Cambiar foto' : src ? 'Poner otra foto' : 'Poner foto de referencia'}</button>
          {r?.own && <button type="button" className="btn ghost small" disabled={busy} onClick={() => void setRefPhoto(id).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo quitar'))}>Quitar</button>}
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
