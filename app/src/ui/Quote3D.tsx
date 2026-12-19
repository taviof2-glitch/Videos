import { lazy, Suspense, useMemo, useState } from 'react'
import { Box } from 'lucide-react'
import { whatsappLink } from '../data/reminder'
import { unpackBoxes } from '../data/room2'
import type { Business, Contact, Quote } from '../data/types'
import { ensureViewToken, viewLink } from '../data/view3d'

const Design3D = lazy(() => import('./Design3D'))

/** El 3D guardado con la cotización y el botón para mandarle al cliente el link donde lo gira. */
export default function Quote3D({ business, quote, contact }: { business: Business; quote: Quote; contact?: Contact }) {
  const v = quote.view3d
  const [show, setShow] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const boxes = useMemo(() => (v && show ? unpackBoxes(v.boxes) : []), [v, show])
  if (!v) return null
  async function share() {
    setErr('')
    try {
      const url = viewLink(await ensureViewToken(quote))
      const name = contact?.name.split(' ')[0] ?? ''
      window.open(whatsappLink(`Hola${name ? ` ${name}` : ''}, así va a quedar su ${v!.title.toLowerCase()}. Ábralo y gírelo con el dedo: ${url}`, contact?.phone ?? '', business.country), '_blank', 'noopener')
      setMsg(`Link: ${url}`)
    } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo') }
  }
  return (
    <section className="card form">
      <h2><Box className="i-inline" aria-hidden /> 3D para el cliente</h2>
      {show ? <Suspense fallback={<p className="loading">Cargando el 3D…</p>}><Design3D boxes={boxes} W={v.W} H={v.H} D={v.D} color={v.color} wallColor={v.wallColor} floorColor={v.floorColor} counterColor={v.counterColor} view={v.view} handle={v.handle} shaker={v.shaker} open={false} /></Suspense> : <button type="button" className="btn ghost small" onClick={() => setShow(true)}>Ver el 3D</button>}
      <button type="button" className="btn primary" onClick={() => void share()}>{v.token ? 'Mandar otra vez el link del 3D' : 'Mandar link del 3D por WhatsApp'}</button>
      <small className="muted">El cliente lo abre en su teléfono sin descargar nada, lo gira y abre puertas. El link solo existe desde que lo mandas.</small>
      {msg && <p className="ok" role="status">{msg}</p>}
      {err && <p className="error" role="alert">{err}</p>}
    </section>
  )
}
