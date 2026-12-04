import { useState } from 'react'
import { Link } from 'react-router-dom'
import { createContact, listContacts } from '../data/contacts'
import { Camera, Sparkles } from 'lucide-react'
import type { BaseOpts } from '../data/bases'
import { photoCatalog, photoIntent, type PhotoIntent } from '../data/photoCatalog'
import type { Business, Product } from '../data/types'
import { analyzeFurniture, type FurnitureGuess } from '../sync/assistant'
import { shrinkPhoto } from './photoShrink'

const CONF: Record<FurnitureGuess['confidence'], string> = { alta: 'Confianza alta', media: 'Confianza media: revisa las medidas', baja: 'Confianza baja: casi todo es estimado, revisa todo' }
const WHERE: Record<PhotoIntent['kind'], string> = { base: 'ya está en Bases', board: 'ya está en Cotizar', tablas: 'ya está en Cotizar', cotizar: 'ya está en Cotizar', serv: 'ya está en Servicios', product: 'producto de tu inventario' }

/**
 * Cotizar desde una foto, de todo: el asistente reconoce si es un mueble de Bases, una tabla de picar, un trabajo de
 * Cotizar (closet, cocina, escritorio…), un servicio de obra o un producto del inventario, y la app abre lo que corresponde.
 */
/** Hasta cuántas fotos se mandan juntas (una lista de medidas en varias hojas). */
const MAX_PHOTOS = 4

export default function PhotoQuote({ business, products, baseOpts, onIntent }: { business: Business; products: Product[]; baseOpts: BaseOpts; onIntent: (i: PhotoIntent) => void }) {
  const [photos, setPhotos] = useState<{ data: string; preview: string }[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [guess, setGuess] = useState<FurnitureGuess & { intent: PhotoIntent }>()
  const [saved, setSaved] = useState<{ id: string; name: string; isNew: boolean }>()

  /** Guarda al cliente del chat (o lo encuentra por teléfono o nombre). */
  async function saveClient(c: NonNullable<FurnitureGuess['client']>) {
    const all = await listContacts(business.id, 'customer')
    const digits = (s: string) => s.replace(/\D/g, '').slice(-10)
    const found = all.find((x) => (c.phone && digits(x.phone ?? '') === digits(c.phone)) || (c.name && x.name.trim().toLowerCase() === c.name.trim().toLowerCase()))
    if (found) return setSaved({ id: found.id, name: found.name, isNew: false })
    const made = await createContact(business.id, 'customer', { name: c.name || `Cliente ${c.phone}`, ...(c.phone.length >= 7 && { phone: c.phone }), ...(c.address && { address: c.address }) })
    setSaved({ id: made.id, name: made.name, isNew: true })
  }

  async function analyze() {
    setBusy(true)
    setError('')
    setGuess(undefined)
    setSaved(undefined)
    try {
      const g = await analyzeFurniture({ ...(photos.length > 0 && { images: photos.map((p) => p.data), mediaType: 'image/jpeg' }), text, catalog: photoCatalog(business, products) })
      const intent = photoIntent(g, business, products, baseOpts)
      if (!intent) throw new Error('El asistente eligió algo que ya no está en la lista. Intenta de nuevo.')
      onIntent(intent)
      setGuess({ ...g, intent })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo analizar la foto')
    }
    setBusy(false)
  }

  return (
    <details className="card photo-quote">
      <summary><Sparkles className="i-inline" aria-hidden /> <strong>Cotizar desde una foto o un chat</strong> <small className="muted">· con el asistente</small></summary>
      <div className="form">
        <p className="muted">Toma o elige la foto y escribe las medidas o detalles que tengas. También puedes pegar la conversación de WhatsApp con el cliente (o subir su captura): saca lo que pidió, sus medidas y sus datos. El asistente reconoce qué es (mueble, closet, cocina, escritorio, tabla de picar, trabajo de obra o un producto tuyo). Si mandas una lista de medidas para cortar (en una o varias fotos, o escrita), la abre en «Tablas de melamina» con cada medida. y abre su cotización ya llena.</p>
        <label className="btn ghost photo-add">
          <Camera className="i-inline" aria-hidden /> {photos.length ? 'Agregar otra foto' : 'Tomar o elegir fotos'}
          <input type="file" accept="image/*" multiple hidden disabled={photos.length >= MAX_PHOTOS} onChange={(e) => { const fs = [...(e.target.files ?? [])].slice(0, MAX_PHOTOS - photos.length); e.target.value = ''; void Promise.all(fs.map((f) => shrinkPhoto(f, 1600))).then((ps) => setPhotos((old) => [...old, ...ps].slice(0, MAX_PHOTOS)), (err) => setError(err instanceof Error ? err.message : 'No se pudo leer la foto')) }} />
        </label>
        {photos.length > 0 && (
          <div className="photo-quote-list">
            {photos.map((p, i) => (
              <span key={i} className="photo-quote-thumb">
                <img src={p.preview} alt={`Foto ${i + 1} para cotizar`} className="photo-quote-img" />
                <button type="button" className="btn ghost small" aria-label={`Quitar foto ${i + 1}`} onClick={() => setPhotos((old) => old.filter((_, j) => j !== i))}>✕</button>
              </span>
            ))}
          </div>
        )}
        {photos.length > 1 && <small className="muted">{photos.length} fotos: el asistente junta lo de todas (por ejemplo, una lista de medidas en varias hojas).</small>}
        <label>
          Medidas, detalles o el chat pegado
          <textarea rows={3} value={text} maxLength={6000} onChange={(e) => setText(e.target.value)} placeholder="Ej. closet de 2.40 de ancho con corredizas · 20 tablas de parota de 30 × 45 · muro de tablaroca de 4 × 2.40" />
        </label>
        <button type="button" className="btn primary" disabled={busy || (!photos.length && !text.trim())} onClick={() => void analyze()}>{busy ? 'Analizando…' : 'Analizar y cotizar'}</button>
        {error && <p className="error" role="alert">{error}</p>}
        {guess && (
          <div className="note-box" role="status">
            <strong>{guess.intent.label} ({WHERE[guess.intent.kind]}).</strong> {guess.explanation}
            {guess.assumptions.length > 0 && <ul>{guess.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>}
            <small className="muted">{CONF[guess.confidence]}. Puedes corregir cualquier dato.</small>
            {guess.client && (
              <div className="chat-client">
                <strong>Del chat:</strong> {[guess.client.name, guess.client.phone, guess.client.when && `lo quiere: ${guess.client.when}`, guess.client.address].filter(Boolean).join(' · ')}
                {guess.client.summary && <><br />{guess.client.summary}</>}
                <div className="quick">
                  {(guess.client.name || guess.client.phone) && !saved && <button type="button" className="btn ghost small" onClick={() => void saveClient(guess.client!).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo guardar el cliente'))}>Guardar cliente</button>}
                  {saved && <span className="muted">{saved.isNew ? '✓ Cliente guardado' : '✓ Ya lo tenías'}: {saved.name}</span>}
                  <Link className="btn ghost small" to="/agenda" state={{ cita: { kind: 'medir', contactId: saved?.id, title: guess.intent.label, note: [guess.client.when, guess.client.address].filter(Boolean).join(' · ') } }}>Agendar visita</Link>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </details>
  )
}
