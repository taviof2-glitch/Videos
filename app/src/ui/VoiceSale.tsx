import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useBack } from './from'
import { Mic, Sparkles, Square, X } from 'lucide-react'
import { executeSale, planSale, saleContext, saleSummary, type SaleAction, type SalePlan } from '../data/assistant'
import { dayKey } from '../data/dates'
import type { Business } from '../data/types'
import { askAssistant, type ChatMessage } from '../sync/assistant'
import { useActor } from './actor'
import { useDictation, useVerLoUltimo } from './dictation'
import { notifySale } from './jobNotify'
import SaleCard from './SaleCard'

const HINT = 'Ej. «Vendí un closet de 2 metros a Juan Pérez en 8,500, fiado, dejó 4,000 de anticipo»'

/** Dictar la venta (o escribirla) y que el asistente la prepare; se revisa y solo se guarda al confirmar. */
export default function VoiceSale({ business }: { business: Business }) {
  const navigate = useNavigate()
  const back = useBack('/balance')
  const actor = useActor()
  const [text, setText] = useState('')
  const [chat, setChat] = useState<ChatMessage[]>([])
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<{ action: SaleAction; plan: SalePlan }>()
  const voice = useDictation(setText, (t) => void ask(t))
  const caja = useRef<HTMLTextAreaElement>(null)
  useVerLoUltimo(caja, text, voice.listening)
  // El aviso sale al final de la tarjeta: en un teléfono chico quedaría detrás de la barra de abajo.
  const aviso = voice.error || error
  const avisoRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (aviso) avisoRef.current?.scrollIntoView({ block: 'nearest' }) }, [aviso])

  async function ask(said: string) {
    const q = said.trim()
    if (!q || busy) return
    setBusy(true)
    setError('')
    voice.clearError()
    setReply('')
    setPending(undefined)
    // La primera vez se le pide que registre una venta; si pregunta algo, la respuesta sigue la misma conversación.
    const next: ChatMessage[] = [...chat, { role: 'user', content: chat.length ? q : `Quiero registrar esta venta: ${q}` }]
    try {
      const context = await saleContext(business, dayKey(Date.now(), business.timezone), next.map((m) => m.content).join(' '))
      const answer = await askAssistant(next, context, { zona: business.timezone })
      if (answer.action && answer.action.type === 'venta') {
        const action = answer.action as SaleAction
        const plan = await planSale(business, action)
        setChat([...next, { role: 'assistant', content: `${answer.text}\n[Venta propuesta: ${saleSummary(action)}]` }])
        setPending({ action, plan })
      } else {
        setChat([...next, { role: 'assistant', content: answer.text }])
        setReply(answer.text)
      }
      setText('')
    } catch (e) {
      setText(q)
      setError(e instanceof Error ? e.message : 'El asistente no pudo preparar la venta.')
    } finally {
      setBusy(false)
    }
  }

  async function escoge(o: { id: string; label: string }) {
    if (!pending) return
    const action = { ...pending.action, cliente_id: o.id }
    setPending({ action, plan: await planSale(business, action) })
  }

  const reset = () => { voice.cancel(); voice.clearError(); setChat([]); setReply(''); setPending(undefined); setText(''); setError('') }

  return (
    <section className="card form" aria-label="Dictar la venta">
      <h2><Sparkles className="i-inline" aria-hidden /> Dictar la venta</h2>
      {!pending && (
        <>
          <p className="muted">{chat.length ? 'Contesta lo que te preguntó:' : 'Dila como se la contarías a alguien; el asistente llena todo y tú confirmas.'}</p>
          {reply && <p className="bubble assistant">{reply}</p>}
          <textarea ref={caja} rows={3} value={text} onChange={(e) => { setText(e.target.value); voice.clearError() }} readOnly={voice.listening} placeholder={voice.listening ? 'Te escucho… toca ■ al terminar' : HINT} aria-label="Venta dictada" maxLength={1500} />
          <div className="quick">
            <button type="button" className={`btn ${voice.listening ? 'expense mic-on' : 'primary'}`} disabled={busy} onClick={() => { setError(''); voice.toggle(text) }} aria-pressed={voice.listening}>
              {voice.listening ? <><Square aria-hidden /> Terminar</> : <><Mic aria-hidden /> Dictar</>}
            </button>
            {voice.listening
              ? <button key="cancelar" type="button" className="btn ghost" onClick={voice.cancel}><X aria-hidden /> Cancelar</button>
              : <button key="mandar" type="button" className="btn ghost" disabled={busy || !text.trim()} onClick={() => void ask(text)}>{busy ? 'Preparando…' : 'Preparar venta'}</button>}
          </div>
          {chat.length > 0 && !busy && <button type="button" className="link" onClick={reset}>Empezar de nuevo</button>}
        </>
      )}
      {busy && <p className="muted">El asistente está preparando la venta…</p>}
      {pending && (
        <SaleCard plan={pending.plan} currency={business.currency} onCancel={reset} onEscoger={escoge}
          onConfirm={async () => {
            const sale = await executeSale(business, pending.action)
            void notifySale(business, sale.id, actor)
            navigate(`/venta/${sale.id}/comprobante`, { replace: true, state: { nueva: true, ...back.state } })
          }} />
      )}
      {aviso && <p ref={avisoRef} className="error sobre-barra" role="alert">{aviso}</p>}
    </section>
  )
}
