import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Camera } from 'lucide-react'
import { addRefPhoto, firstRefPhoto, loadRefs, MAX_REF_PHOTOS, removeRefPhoto, type Ref } from '../data/refPhoto'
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

/** Las fotos en grande dentro de una obra, venta o cotización: se agregan varias; la primera es la que sale en chico. */
export function RefPhotoField({ id, r, readOnly }: { id: string; r?: Ref; readOnly?: boolean }) {
  const main = useSrc(r)
  const list = r?.own ? [r.src!, ...(r.more ?? [])] : main ? [main] : []
  const input = useRef<HTMLInputElement>(null)
  const [at, setAt] = useState(0)
  const [big, setBig] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const i = Math.min(at, Math.max(0, list.length - 1))
  const src = list[i]
  const full = list.length >= MAX_REF_PHOTOS
  const run = (fn: () => Promise<void>, then?: () => void) => { setError(''); void fn().then(then, (e) => setError(e instanceof Error ? e.message : 'No se pudo guardar')) }
  const pick = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true); setError('')
    try {
      for (const file of [...files].slice(0, MAX_REF_PHOTOS)) {
        // Dos intentos: si la primera queda pesada, se guarda más chica.
        let p = await shrinkPhoto(file, 900, 0.72)
        if (p.preview.length > 190_000) p = await shrinkPhoto(file, 640, 0.6)
        await addRefPhoto(id, p.preview)
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar la foto') }
    finally { setBusy(false); if (input.current) input.current.value = '' }
  }
  if (readOnly && !src) return null
  return (
    <div className="ref-field">
      {src && (
        <button type="button" className={`ref-big ${big ? 'on' : ''}`} onClick={() => setBig(!big)} aria-label={big ? 'Ver la foto más chica' : 'Ver la foto más grande'}>
          <img src={src} alt={`Foto de referencia ${i + 1}`} />
        </button>
      )}
      {list.length > 1 && (
        <div className="ref-strip" role="group" aria-label="Fotos de referencia">
          {list.map((x, k) => <button key={k} type="button" className={k === i ? 'on' : ''} aria-pressed={k === i} aria-label={`Ver la foto ${k + 1}`} onClick={() => setAt(k)}><img src={x} alt="" /></button>)}
        </div>
      )}
      {src && <small className="muted">{!r?.own ? 'Foto de tu producto' : list.length > 1 ? `Foto ${i + 1} de ${list.length}${i === 0 ? ' · es la que sale en chico en las listas' : ''}` : 'Foto de referencia'}</small>}
      {!readOnly && (
        <div className="quick ref-acts">
          <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => void pick(e.target.files)} />
          {!full && <button type="button" className="btn ghost small" disabled={busy} onClick={() => input.current?.click()}><Camera size={16} aria-hidden /> {busy ? 'Guardando…' : r?.own ? 'Agregar otra foto' : src ? 'Poner otra foto' : 'Poner foto de referencia'}</button>}
          {r?.own && i > 0 && <button type="button" className="btn ghost small" disabled={busy} onClick={() => run(() => firstRefPhoto(id, i), () => setAt(0))}>Poner de primera</button>}
          {r?.own && <button type="button" className="btn ghost small" disabled={busy} onClick={() => run(() => removeRefPhoto(id, i), () => setAt(Math.max(0, i - 1)))}>{list.length > 1 ? 'Quitar esta' : 'Quitar'}</button>}
        </div>
      )}
      {full && !readOnly && <small className="muted">Ya son {MAX_REF_PHOTOS} fotos, que es el máximo.</small>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
