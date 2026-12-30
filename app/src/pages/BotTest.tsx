import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Send } from 'lucide-react'
import { formatMoney } from '../data/money'
import { putQuoteInbox } from '../data/quoteInbox'
import type { Business } from '../data/types'
import { pruebaBot, type RespuestaBot } from '../sync/bot'

type Globo = { de: 'cliente' | 'bot'; texto: string; imagenes?: string[] }
const IDEAS = ['¿Cuánto cuesta un clóset de 2.40?', 'Quiero una cocina en L de 3 por 2 metros', 'Un mueble para la tele de 1.80 color nogal', '¿Me haces un descuento?']

/** Se escribe como si uno fuera el cliente y contesta el bot, con los precios del negocio. Nada sale a WhatsApp. */
export default function BotTest({ business }: { business: Business }) {
  const navigate = useNavigate()
  const [log, setLog] = useState<Globo[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [para, setPara] = useState<RespuestaBot['para']>()
  const [pasar, setPasar] = useState<RespuestaBot['pasar']>()
  const fin = useRef<HTMLDivElement>(null), ultimo = useRef<HTMLDivElement>(null)
  /** Cambia al empezar de nuevo: una respuesta de la plática anterior ya no entra. */
  const vez = useRef(0)
  const money = (c: number) => formatMoney(c, business.currency)
  // Al llegar la respuesta se ve desde su imagen; mientras escribe, el final.
  useEffect(() => { if (log.at(-1)?.de === 'bot') ultimo.current?.scrollIntoView({ block: 'start' }); else if (log.length) fin.current?.scrollIntoView({ block: 'end' }) }, [log, busy])

  async function manda(t: string) {
    if (busy || !t.trim()) return
    const mia = vez.current, antes = log, nuevo: Globo[] = [...log, { de: 'cliente', texto: t.trim() }]
    setLog(nuevo); setText(''); setError(''); setBusy(true)
    try {
      const r = await pruebaBot(nuevo.map(({ de, texto }) => ({ de, texto })), business)
      if (vez.current !== mia) return
      setLog([...nuevo, { de: 'bot', texto: r.texto, imagenes: r.imagenes }])
      if (r.para) setPara(r.para)
      if (r.pasar) setPasar(r.pasar)
    } catch (e) {
      if (vez.current !== mia) return
      // El mensaje regresa a la caja para volver a mandarlo.
      setLog(antes); setText(t); setError(e instanceof Error ? e.message : 'El bot no pudo contestar.')
    } finally {
      if (vez.current === mia) setBusy(false)
    }
  }

  function otraVez() {
    vez.current++
    setLog([]); setPara(undefined); setPasar(undefined); setError(''); setText(''); setBusy(false)
  }

  function revisar() {
    if (!para) return
    const ok = putQuoteInbox(business.id, { accion: 'auto', origen: 'chat', items: para.items, entendi: para.entendi, precioVistoCents: para.precioVistoCents, vioEnLinea: para.vioEnLinea, ...(pasar?.nombre && { client: { nombre: pasar.nombre } }) })
    if (!ok) return setError('Tu teléfono no tiene espacio para pasar el mueble al Cotizador. Borra algo y vuelve a intentar.')
    navigate('/cotizador')
  }

  return (
    <div className="chat">
      <div className="row-between">
        <h1>Bot de WhatsApp</h1>
        {log.length > 0 && <button type="button" className="link" onClick={otraVez}>Empezar de nuevo</button>}
      </div>
      {log.length === 0 && (
        <section className="card chat-intro">
          <p><strong>Pruébalo como si fueras un cliente.</strong> Contesta con tus precios y manda la imagen del mueble. Todavía no está conectado a tu WhatsApp: aquí nadie más lo ve.</p>
          <div className="chips all">{IDEAS.map((i) => <button key={i} type="button" className="chip" disabled={busy} onClick={() => void manda(i)}>{i}</button>)}</div>
          <small className="muted">Cada plática gasta unos 1 a 3 pesos de tu saldo de Anthropic.</small>
        </section>
      )}
      <div className="chat-log" aria-live="polite">
        {log.map((m, i) => (
          <div key={i} ref={i === log.length - 1 ? ultimo : undefined} className={`bot-globo bubble ${m.de === 'cliente' ? 'user' : 'assistant'}`}>
            {m.imagenes?.map((x, n) => <img key={n} className="bot-imagen" src={`data:image/png;base64,${x}`} alt="Dibujo del mueble" />)}
            {m.texto}
          </div>
        ))}
        {busy && <div className="bubble assistant typing" role="status" aria-label="Escribiendo…"><i /><i /><i /></div>}
        {!busy && (para || pasar) && (
          <section className="card form bot-llega" aria-label="Lo que te llega a ti">
            <h2>Lo que te llega a ti</h2>
            {pasar && <p className="muted">{pasar.nombre && `${pasar.nombre}: `}{pasar.motivo}</p>}
            {para && <>
              <p>{para.entendi}</p>
              <p className="muted">Vio de {money(para.vioEnLinea.lo)} a {money(para.vioEnLinea.hi)}. Tu Cotizador da {money(para.precioVistoCents)}.</p>
              <button type="button" className="btn primary" onClick={revisar}>Revisar y poner el precio exacto</button>
            </>}
          </section>
        )}
        <div ref={fin} className="chat-end" />
      </div>
      <div className="chat-pie">
        {error && <p className="error" role="alert">{error}</p>}
        <form className="chat-form" onSubmit={(e) => { e.preventDefault(); void manda(text) }}>
          <textarea aria-label="Mensaje del cliente" rows={2} value={text} placeholder="Escribe como cliente" maxLength={1000} onChange={(e) => setText(e.target.value)} />
          <button type="submit" className="btn dark" disabled={busy || !text.trim()} aria-label="Enviar"><Send aria-hidden /></button>
        </form>
      </div>
    </div>
  )
}
