import { useState } from 'react'
import { CalendarPlus } from 'lucide-react'
import { avisosPorSonar, avisosTexto, yaPaso } from '../data/agenda'
import { calendarIcs, type CalEvent } from '../data/ics'
import { arrivesAlone, linkWorks, usePendingCalendar, usePhoneLink } from '../data/phoneCalendar'
import type { Business } from '../data/types'
import { downloadBlob } from './share'

export const ALARM_TRUTH = 'Suena como aviso del calendario, no como despertador: depende del volumen y del modo silencio de tu teléfono.'

type Sending = 'compartido' | 'bajado' | 'cancelado'

/**
 * Manda la cita al calendario del teléfono. Con el menú de compartir donde se deja (iPhone, también con la app instalada)
 * y si no, como descarga. Va solo el archivo, sin texto: con texto el menú esconde las opciones para archivos.
 */
async function sendToCalendar(event: CalEvent, business: Business, how: 'auto' | 'bajar' = 'auto'): Promise<Sending> {
  const file = new File([calendarIcs([event], { name: business.name, timeZone: business.timezone, method: 'PUBLISH' })], 'cita.ics', { type: 'text/calendar' })
  if (how === 'auto' && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'compartido'
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelado'
      // Android no deja compartir archivos de calendario: se descarga.
    }
  }
  return (await downloadBlob(file, 'cita.ics')) ? 'bajado' : 'cancelado'
}

/** Botón que manda la cita al calendario y dice qué sigue en el teléfono. Sin `label`, solo promete alarma si alguna alcanza a sonar. */
export default function CalendarButton({ event, business, label, cual, primary, onSent }: { event: CalEvent; business: Business; label?: string; /** De qué cita es, cuando hay varios botones juntos. */ cual?: string; primary?: boolean; onSent?: () => void }) {
  const [sent, setSent] = useState<Sending>()
  const [error, setError] = useState('')
  const link = usePhoneLink(business.id)
  const { ids } = usePendingCalendar(business.id)
  const send = (how?: 'bajar') => {
    setError('')
    // Un aviso cuya hora ya pasó no va en el archivo: algunos calendarios lo sonarían en ese momento.
    void sendToCalendar({ ...event, alarms: avisosPorSonar(event.alarms, event, business.timezone) }, business, how).then((r) => {
      setSent(r)
      if (r !== 'cancelado') onSent?.()
    }, (err: unknown) => setError(err instanceof Error ? err.message : 'No se pudo hacer el archivo'))
  }
  const suenan = event.cancelled ? [] : avisosPorSonar(event.alarms, event, business.timezone)
  const tarde = event.cancelled || yaPaso(event, business.timezone) ? [] : event.alarms.filter((m) => !suenan.includes(m))
  const last = event.cancelled ? 'Si no se quita sola, bórrala en tu calendario.' : link ? 'Si te sale repetida, borra la que no está en «Houselite».' : 'Si te sale repetida, borra la anterior.'
  // Con el calendario conectado, agregarla a mano la dejaría repetida. Mientras no se mande, no se promete que llega.
  const alone = !event.cancelled && !sent && arrivesAlone(link, event.date, business.timezone)
  const waiting = alone && ids.includes(event.id)
  // En iPhone, la de hoy o mañana se agrega a mano, y el enlace también la puede traer.
  const both = !event.cancelled && !sent && !alone && link?.via === 'iphone' && linkWorks(link) && !yaPaso(event, business.timezone)
  if (alone && !waiting) return <p className="hint" style={{ gridColumn: '1 / -1', margin: 0 }}>Llega sola a tu calendario; no hay que agregarla.</p>
  return (
    <div style={{ gridColumn: '1 / -1', display: 'grid', gap: 'var(--sp-2)' }}>
      {waiting && <p className="hint" role="status" style={{ margin: 0 }}>Falta mandarla a tu calendario. Deja la app abierta y con internet, o agrégala a mano.</p>}
      <button type="button" className={`btn small${cual ? ' wrap' : ''} ${primary ? 'primary' : 'ghost'}`} style={{ width: '100%' }} onClick={() => send()}><CalendarPlus aria-hidden /> {label ?? (suenan.length ? 'Agregar con alarma' : 'Agregar al calendario')}{cual && `: ${cual}`}</button>
      {both && <p className="hint" style={{ margin: 0 }}>Tu iPhone puede tardar en leerla: agrégala aquí. Si después la ves dos veces, borra la que no está en «Houselite».</p>}
      {tarde.length > 0 && <p className="hint" style={{ margin: 0 }}>{suenan.length ? `Ya no alcanza a sonar: ${avisosTexto(tarde, event.time)}.` : `No va a sonar ningún aviso: ya pasó su hora. Edítala en la Agenda ${event.time ? 'y escoge un aviso más cercano' : 'y ponle una hora'}.`}</p>}
      {sent && sent !== 'cancelado' && (
        <p className="hint" role="status" style={{ margin: 0 }}>
          {sent === 'compartido' ? 'Escoge Calendario. Si no aparece, guárdalo en Archivos y tócalo ahí.' : 'Abre el archivo «cita.ics» que se descargó y acepta en tu calendario.'} {last}
          {suenan.length > 0 && ` ${ALARM_TRUTH}`}
        </p>
      )}
      {sent === 'compartido' && <button type="button" className="btn ghost small" onClick={() => send('bajar')}>No me salió: descargar el archivo</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
