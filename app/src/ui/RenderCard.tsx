import { useState } from 'react'
import { docNumber } from '../data/folio'
import type { Quote } from '../data/types'
import { renderSpace } from '../sync/render'
import { shrinkPhoto } from './photoShrink'
import { canShareFiles, downloadBlob, shareFile } from './share'

/** Foto del lugar del cliente → imagen de cómo quedaría con el mueble (IA de Google). Es para darse una idea, no un plano. */
export default function RenderCard({ quote }: { quote: Quote }) {
  const [photo, setPhoto] = useState<{ data: string; preview: string } | null>(null)
  const [furniture, setFurniture] = useState([quote.title, quote.quoter?.desc].filter(Boolean).join('. '))
  const [extra, setExtra] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState('')
  const [msg, setMsg] = useState('')
  async function pick(f?: File) {
    if (!f) return
    setMsg(''); setResult('')
    try { setPhoto(await shrinkPhoto(f, 1280, 0.85)) } catch { setMsg('No se pudo leer la foto.') }
  }
  async function make() {
    if (!photo) return setMsg('Primero toma o elige la foto del lugar.')
    if (!furniture.trim()) return setMsg('Escribe qué mueble va ahí.')
    setBusy(true); setMsg('')
    try { setResult(await renderSpace({ image: photo.data, mediaType: 'image/jpeg', furniture, color: quote.color, extra })) } catch (e) { setMsg(e instanceof Error ? e.message : 'No se pudo hacer la imagen.') }
    setBusy(false)
  }
  async function save() {
    const blob = await (await fetch(result)).blob()
    const name = `como-quedaria-${docNumber(quote)}.${blob.type.includes('jpeg') ? 'jpg' : 'png'}`
    const file = new File([blob], name, { type: blob.type })
    if (canShareFiles()) await shareFile(file, 'Cómo quedaría', quote.title || 'Tu mueble').catch(() => downloadBlob(blob, name))
    else await downloadBlob(blob, name)
  }
  return (
    <section className="card form">
      <h2>Cómo quedaría (imagen con IA)</h2>
      <small className="muted">Toma una foto del lugar del cliente y la app le pone el mueble encima. Es para que el cliente se dé una idea: no sale con medidas exactas. Cada imagen cuesta unos centavos en tu cuenta de Google.</small>
      <label>Foto del lugar<input type="file" accept="image/*" onChange={(e) => void pick(e.target.files?.[0])} /></label>
      <label>Qué mueble va ahí<textarea rows={2} value={furniture} onChange={(e) => setFurniture(e.target.value)} placeholder="Ej. Cocina integral en L con alacenas hasta el techo" /></label>
      <label>Algo más (opcional)<input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Ej. Cubierta de granito negro, jaladeras negras" /></label>
      {quote.color && <small className="muted">Color: {quote.color} (el que escogió el cliente).</small>}
      <button type="button" className="btn primary" disabled={busy} onClick={() => void make()}>{busy ? 'Haciendo la imagen… (hasta 1 minuto)' : result ? 'Hacer otra' : 'Hacer la imagen'}</button>
      {(photo || result) && (
        <div className="render-pair">
          {photo && <figure><img src={photo.preview} alt="Foto del lugar como está hoy" /><figcaption>Hoy</figcaption></figure>}
          {result && <figure><img src={result} alt="Imagen de cómo quedaría con el mueble" /><figcaption>Cómo quedaría</figcaption></figure>}
        </div>
      )}
      {result && <button type="button" className="btn ghost" onClick={() => void save()}>Guardar o compartir la imagen</button>}
      {msg && <p className="error" role="alert">{msg}</p>}
    </section>
  )
}
