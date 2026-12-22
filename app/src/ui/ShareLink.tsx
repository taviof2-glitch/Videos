import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { whatsappLink } from '../data/reminder'
import { isInCloud, readyToShare, useSyncStatus, type ShareBlock } from '../sync/runner'
import { explicar } from './forms'

type Props = {
  /** La fila que guarda el código (cotización, obra o negocio): el enlace abre cuando ya está en la nube. */
  rowId: string
  /** El código guardado; sin él todavía no hay enlace. */
  token: string | undefined
  create: () => Promise<unknown>
  urlOf: (token: string) => string
  /** El mensaje para el cliente, ya con el enlace. */
  text: (url: string) => string
  phone?: string
  country?: string
  /** Con título también se ofrece el menú de compartir del teléfono (Facebook, Instagram…). */
  shareTitle?: string
  disabled?: boolean
  /** Lo que solo sirve con el enlace listo (imprimir QR, desactivar…). */
  children?: (url: string) => ReactNode
}

/**
 * Enlace para el cliente en dos pasos: «Crear enlace» lo sube a la nube y, ya que de verdad abre, salen «Mandar por
 * WhatsApp» y «Copiar». Así nadie recibe un enlace que todavía no funciona.
 */
export default function ShareLink({ rowId, token, create, urlOf, text, phone = '', country, shareTitle, disabled, children }: Props) {
  const { phase } = useSyncStatus()
  const [ready, setReady] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [block, setBlock] = useState<ShareBlock>()
  const [msg, setMsg] = useState('')

  // El que ya se había subido se enseña listo, sin volver a pedirlo.
  useEffect(() => {
    if (!token) return
    let alive = true
    void isInCloud(rowId).then((ok) => { if (alive && ok) { setReady(token); setBlock(undefined) } })
    return () => { alive = false }
  }, [token, rowId, phase, busy])

  async function prepare() {
    setBusy(true); setBlock(undefined); setMsg('')
    try {
      await create()
      setBlock(await readyToShare(rowId))
    } catch (e) { setBlock({ text: explicar(e, 'crear el enlace') }) }
    setBusy(false)
  }

  if (!token || ready !== token) {
    return (
      <>
        <button type="button" className="btn ghost" disabled={busy || disabled} onClick={() => void prepare()}>{busy ? 'Subiendo…' : token ? 'Preparar enlace' : 'Crear enlace'}</button>
        {block && !busy && <p className="notice warn" role="alert">{block.text}{block.account && <> <Link to="/cuenta">Abrir «Cuenta y nube»</Link></>}</p>}
      </>
    )
  }

  const url = urlOf(token)
  return (
    <>
      <p className="track-url">{url}</p>
      <div className="quick">
        <a className="btn sale" href={whatsappLink(text(url), phone, country)} target="_blank" rel="noopener noreferrer">Mandar por WhatsApp</a>
        <button type="button" className="btn ghost" onClick={() => void navigator.clipboard.writeText(url).then(() => setMsg('Enlace copiado.'), () => setMsg('No se pudo copiar: mantén el dedo sobre el enlace.'))}>Copiar</button>
      </div>
      {shareTitle && 'share' in navigator && <button type="button" className="btn ghost" onClick={() => void navigator.share({ title: shareTitle, text: text(url) }).catch(() => undefined)}>Compartir en otra app</button>}
      {msg && <p className="notice ok" role="status">{msg}</p>}
      {children?.(url)}
    </>
  )
}
