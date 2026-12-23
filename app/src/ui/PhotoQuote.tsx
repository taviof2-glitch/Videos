import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { createContact, listContacts } from '../data/contacts'
import { Camera, Sparkles } from 'lucide-react'
import { photoIntent, type PhotoIntent } from '../data/photoCatalog'
import { putQuoteInbox } from '../data/quoteInbox'
import type { Business, Product } from '../data/types'
import { analyzeFurniture, fotoAEntrada, listaParaFotos, prepararFotos, type FurnitureGuess } from '../sync/assistant'
import { useCan } from './actor'
import { shrinkPhoto } from './photoShrink'
import TicketReader from './TicketReader'

const CONF: Record<FurnitureGuess['confidence'], string> = { alta: 'Confianza alta', media: 'Confianza media: revisa las medidas', baja: 'Confianza baja: casi todo es estimado, revisa todo' }

/** Hasta cuántas fotos se mandan juntas (una lista de medidas en varias hojas). */
const MAX_PHOTOS = 4

/**
 * Cotizar desde una foto, de todo: el asistente reconoce si es un mueble, una tabla de picar, un trabajo por
 * medidas (closet, cocina, escritorio…), un servicio de obra o un producto del inventario, y la app lo pone aquí mismo con su precio.
 * Entra por el buzón del Cotizador, igual que lo que manda el asistente; `onIntent` es para cuando el teléfono no tiene espacio.
 */
export default function PhotoQuote({ business, products, onIntent }: { business: Business; products: Product[]; onIntent: (i: PhotoIntent, g: FurnitureGuess) => void }) {
  const navigate = useNavigate()
  const puede = useCan()
  const [photos, setPhotos] = useState<{ file: File; preview: string }[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [guess, setGuess] = useState<FurnitureGuess & { label: string }>()
  const [saved, setSaved] = useState<{ id: string; name: string; isNew: boolean }>()
  /** No era un mueble: se dice y se puede corregir con la misma foto. */
  const [otra, setOtra] = useState<{ clase: 'ticket' | 'otro'; explica: string }>()
  const [ticket, setTicket] = useState<{ data: string; preview: string }>()
  const [listo, setListo] = useState('')

  /** Guarda al cliente del chat (o lo encuentra por teléfono o nombre). */
  async function saveClient(c: NonNullable<FurnitureGuess['client']>) {
    const all = await listContacts(business.id, 'customer')
    const digits = (s: string) => s.replace(/\D/g, '').slice(-10)
    const found = all.find((x) => (c.phone && digits(x.phone ?? '') === digits(c.phone)) || (c.name && x.name.trim().toLowerCase() === c.name.trim().toLowerCase()))
    if (found) return setSaved({ id: found.id, name: found.name, isNew: false })
    const made = await createContact(business.id, 'customer', { name: c.name || `Cliente ${c.phone}`, ...(c.phone.length >= 7 && { phone: c.phone }), ...(c.address && { address: c.address }) })
    setSaved({ id: made.id, name: made.name, isNew: true })
  }

  async function analyze(clase?: 'mueble') {
    setBusy(true)
    setError(''); setListo('')
    setGuess(undefined); setSaved(undefined); setOtra(undefined); setTicket(undefined)
    try {
      const fotos = await prepararFotos(photos.map((p) => p.file))
      const g = await analyzeFurniture({ ...(fotos.length > 0 && { images: fotos.map((p) => p.data), mediaType: 'image/jpeg' }), text, catalog: await listaParaFotos(business, products), ficha: 1, ...(clase && { clase }) })
      if (g.clase === 'ticket' || g.clase === 'otro') { setOtra({ clase: g.clase, explica: g.explanation }); return }
      const entrada = await fotoAEntrada(g, business, products, g.clase === 'chat' ? 'chat' : 'foto')
      if (!entrada) throw new Error('El asistente eligió algo que ya no está en la lista. Vuelve a intentar.')
      if (putQuoteInbox(business.id, entrada)) navigate('/cotizador')
      else {
        const i = photoIntent(g, business, products)
        if (!i) throw new Error('Tu teléfono no tiene espacio para poner el mueble. Borra algo y vuelve a intentar.')
        onIntent(i, g)
      }
      setGuess({ ...g, label: entrada.entendi || entrada.items[0].label })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo analizar la foto')
    } finally {
      setBusy(false)
    }
  }

  async function agregar(fs: File[]) {
    try {
      const ps = await Promise.all(fs.map(async (file) => ({ file, preview: (await shrinkPhoto(file, 500)).preview })))
      setPhotos((old) => [...old, ...ps].slice(0, MAX_PHOTOS))
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo leer la foto') }
  }

  return (
    <details className="card photo-quote">
      <summary><Sparkles className="i-inline" aria-hidden /> <strong>Cotizar desde una foto o un chat</strong> <small className="muted">· con el asistente</small></summary>
      <div className="form">
        <p className="muted">Toma o elige la foto y escribe las medidas que tengas. También puedes pegar el chat de WhatsApp con el cliente o subir su captura. Si mandas una lista de medidas para cortar, queda en «Tablas de melamina» con cada medida.</p>
        <label className="btn ghost photo-add">
          <Camera className="i-inline" aria-hidden /> {photos.length ? 'Agregar otra foto' : 'Tomar o elegir fotos'}
          <input type="file" accept="image/*" multiple hidden disabled={photos.length >= MAX_PHOTOS} onChange={(e) => { const fs = [...(e.target.files ?? [])].slice(0, MAX_PHOTOS - photos.length); e.target.value = ''; void agregar(fs) }} />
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
        {listo && <p className="note-box" role="status">{listo}</p>}
        {otra && (
          <div className="note-box" role="status">
            <strong>{otra.clase === 'ticket' ? 'Parece un ticket de compra, no un mueble.' : 'No vi un mueble que cotizar.'}</strong> {otra.explica}
            <div className="chips wrap">
              <button type="button" className="chip" disabled={busy} onClick={() => void analyze('mueble')}>No, es un mueble</button>
              {photos.length > 0 && puede('expenses') && puede('inventory') && !ticket && <button type="button" className="chip" onClick={() => void prepararFotos([photos[0].file]).then(([f]) => setTicket(f), () => setError('No se pudo leer la foto'))}>{otra.clase === 'ticket' ? 'Registrar el ticket' : 'Es un ticket'}</button>}
            </div>
          </div>
        )}
        {ticket && <TicketReader business={business} photo={ticket} onClose={() => setTicket(undefined)} onDone={(m) => { setTicket(undefined); setOtra(undefined); setPhotos([]); setListo(m) }} />}
        {guess && (
          <div className="note-box" role="status">
            <strong>{guess.label}: ya está en el Cotizador con su precio.</strong> {guess.explanation}
            <br /><small className="muted">{CONF[guess.confidence]}. Puedes corregir cualquier dato.</small>
            {guess.client && (
              <div>
                <strong>Del chat:</strong> {[guess.client.name, guess.client.phone, guess.client.when && `lo quiere: ${guess.client.when}`, guess.client.address].filter(Boolean).join(' · ')}
                {guess.client.summary && <><br />{guess.client.summary}</>}
                <div className="quick">
                  {(guess.client.name || guess.client.phone) && !saved && <button type="button" className="btn ghost small" onClick={() => void saveClient(guess.client!).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo guardar el cliente'))}>Guardar cliente</button>}
                  {saved && <span className="muted">{saved.isNew ? '✓ Cliente guardado' : '✓ Ya lo tenías'}: {saved.name}</span>}
                  <Link className="btn ghost small" to="/agenda" state={{ cita: { kind: 'medir', contactId: saved?.id, title: guess.label, note: [guess.client.when, guess.client.address].filter(Boolean).join(' · ') } }}>Agendar visita</Link>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </details>
  )
}
