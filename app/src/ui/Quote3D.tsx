import { lazy, Suspense, useMemo, useState } from 'react'
import { Box } from 'lucide-react'
import { unpackBoxes } from '../data/room2'
import type { Business, Contact, Quote } from '../data/types'
import { ensureViewToken, viewLink, vistaAtrasada } from '../data/view3d'
import ShareLink from './ShareLink'

const Design3D = lazy(() => import('./Design3D'))

/** El 3D guardado con la cotización y el botón para mandarle al cliente el enlace donde lo gira. */
export default function Quote3D({ business, quote, contact }: { business: Business; quote: Quote; contact?: Contact }) {
  const v = quote.view3d
  const [show, setShow] = useState(false)
  const boxes = useMemo(() => (v && show ? unpackBoxes(v.boxes, v.tonos) : []), [v, show])
  if (!v) return null
  const name = contact?.name.split(' ')[0] ?? ''
  return (
    <section className="card form">
      <h2><Box className="i-inline" aria-hidden /> 3D para el cliente</h2>
      {vistaAtrasada(quote) && <p className="note-box warn" role="note">Puede estar atrasado: los muebles cambiaron después de hacer este 3D. Revísalo antes de mandarlo.</p>}
      {show ? <Suspense fallback={<p className="loading">Cargando el 3D…</p>}><Design3D boxes={boxes} W={v.W} H={v.H} D={v.D} color={v.color} wallColor={v.wallColor} floorColor={v.floorColor} counterColor={v.counterColor} view={v.view} handle={v.handle} shaker={v.shaker} open={false} vivo /></Suspense> : <button type="button" className="btn ghost small" onClick={() => setShow(true)}>Ver el 3D</button>}
      <ShareLink rowId={quote.id} token={v.token} create={() => ensureViewToken(quote)} urlOf={viewLink} text={(url) => `Hola${name ? ` ${name}` : ''}, así va a quedar su ${v.title.toLowerCase()}. Ábralo y gírelo con el dedo: ${url}`} phone={contact?.phone} country={business.country} />
      <small className="muted">El cliente lo abre en su teléfono sin descargar nada, lo gira y abre cada puerta y cajón al tocarlo. El enlace solo existe desde que lo creas.</small>
    </section>
  )
}
