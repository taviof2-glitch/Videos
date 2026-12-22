import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarClock } from 'lucide-react'
import { quoteHours, windowWhy } from '../data/capacity'
import { deliveryNow } from '../data/deliveryNow'
import type { Business, Quote } from '../data/types'

/** «Si te la aceptan hoy, la podrías entregar…», según el trabajo del taller. Si la entrega se puso sola, de eso ya avisa la revisión. */
export default function DeliveryHint({ business, quote }: { business: Business; quote: Quote }) {
  const show = !quote.job && quote.status !== 'converted' && quote.status !== 'rejected' && !quote.quoter?.deliveryAuto
  const win = useLiveQuery(async () => (show ? deliveryNow(business, quoteHours(business, quote), quote.id) : undefined), [business, quote, show])
  return win ? <p className="muted"><CalendarClock className="i-inline" aria-hidden /> Si te la aceptan hoy, podrías entregarla <strong>{win.text}</strong>: {windowWhy(win)}.</p> : null
}
