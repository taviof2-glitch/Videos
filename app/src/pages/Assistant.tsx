import { loadAct, loadChat, saveAct, saveChat } from '../ui/chatKeep'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Camera, Mic, Send, Sparkles, Square, Volume2, VolumeX, X } from 'lucide-react'
import { businessContext, clavesParaCotizar, executeSale, precioDicho, prepararCotizacion, saleLines, textoEnPantalla, type EnCotizador, planSale, saleSummary, type SaleAction, type SalePlan } from '../data/assistant'
import { ACTION_TYPES, prepareAction, type AppAction, type Prepared } from '../data/actions'
import { calendarFor, markInCalendar } from '../data/agenda'
import { formatMoney } from '../data/money'
import { itemKey, quoterSettings, type QLine, type QuoterForm } from '../data/quoter'
import { esOtroCliente, peekQuoteInbox, putQuoteInbox, type QuoteInbox } from '../data/quoteInbox'
import { calcular, IVA_RATE, leerBorrador, loadQuoterDraft, todoDe } from '../ui/quoterDraft'
import { dayKey } from '../data/dates'
import type { Business } from '../data/types'
import { listProducts } from '../data/products'
import { analyzeFurniture, askAssistant, fotoAEntrada, listaParaFotos, prepararFotos, type ChatMessage, type ClaseFoto } from '../sync/assistant'
import { useSyncStatus } from '../sync/runner'
import { useDictation, useVerLoUltimo } from '../ui/dictation'
import { canSpeak, readCard, setVoiceOn, speak, stopSpeaking, voiceOn } from '../ui/speech'
import CalendarButton from '../ui/CalendarButton'
import SaleCard from '../ui/SaleCard'
import TicketReader from '../ui/TicketReader'
import { jobNotice, notifyTeam } from '../sync/push'
import { notifyPayment, notifySale } from '../ui/jobNotify'
import { useActor } from '../ui/actor'

const IDEAS = ['Cotiza un clóset de ', 'Agrega una venta de ', '¿Qué tengo en la agenda esta semana?', '¿Cómo va la meta del mes?', '¿A quién le cobro primero?', '¿Qué mueble me deja más por hora?', 'Agenda una instalación ', '¿Para cuándo puedo entregar una obra nueva?']

// La conversación se queda aunque se cambie de pantalla o se cierre la app (se guarda en el teléfono).
const kept = new Map<string, ChatMessage[]>()

/** Lo que hay en el Cotizador en este momento: lo que va llegando o lo que quedó en pantalla. */
function enCotizador(business: Business): EnCotizador & { form?: QuoterForm; lines: QLine[]; cliente: string } {
  const businessId = business.id, d = loadQuoterDraft(businessId), iva = d.iva === true ? IVA_RATE : 0
  const llega = peekQuoteInbox(businessId)?.items[0]
  if (llega?.kind === 'form') return { form: llega.form, iva, cliente: typeof d.customer === 'string' ? d.customer : '', lines: Array.isArray(d.lines) ? (d.lines as QLine[]) : [] }
  let form = d.form && typeof d.form === 'object' ? (d.form as QuoterForm) : undefined
  let lines = Array.isArray(d.lines) ? (d.lines as QLine[]) : []
  // Lo de pantalla ya está en la lista: se cuenta una vez. Si la cotización lleva solo la lista, ese mueble no es parte de ella.
  if (form && lines.length && d.soloKey === itemKey(form)) {
    const at = lines.map((l) => itemKey(l.form)).lastIndexOf(d.soloKey)
    if (at >= 0) lines = lines.filter((_, i) => i !== at)
    else form = undefined
  }
  const mine = d.mine && typeof d.mine === 'object' ? (d.mine as EnCotizador['mine']) : undefined
  // Lo que suma hoy, con la misma cuenta de la pantalla. Recién abierto no hay nada a qué agregarle.
  let sumaCents: number | undefined
  if (form || lines.length) {
    const k = quoterSettings(business), e = leerBorrador(d, k), c = calcular(e, k)
    if (!c.pristine || d.elegido === true || e.lines.length) sumaCents = todoDe(e, d.elegido === true ? { ...c, pristine: false } : c, k).reduce((s, l) => s + l.priceCents, 0)
  }
  return { form, lines, iva, ...(sumaCents !== undefined && { sumaCents }), cliente: typeof d.customer === 'string' ? d.customer : '', ...(typeof d.quoteId === 'string' && { quoteId: d.quoteId }), ...(mine && mine.cents > 0 && { mine }) }
}
type PorAbrir = Omit<QuoteInbox, 'v' | 'id' | 'at'>
const SIN_ESPACIO = 'Tu teléfono no tiene espacio para pasar el mueble al Cotizador. Borra algo y vuelve a intentar.'

/** Se cerró la app mientras pensaba: la última pregunta se quedó sin contestar. */
const sinContestar = (m: ChatMessage[]) => (m.at(-1)?.role === 'user' ? m.at(-1)!.content : '')

/** Asistente: preguntas sobre el negocio contestadas con los datos de la app. */
export default function Assistant({ business }: { business: Business }) {
  const st = useSyncStatus()
  const [previa] = useState<ChatMessage[]>(() => kept.get(business.id) ?? loadChat(business.id))
  const pendiente = sinContestar(previa)
  const [messages, setMessages] = useState<ChatMessage[]>(pendiente ? previa.slice(0, -1) : previa)
  const [text, setText] = useState(pendiente)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(pendiente ? 'No alcancé a contestarte. Tu pregunta está en el cuadro: vuelve a mandarla.' : '')
  const [pending, setPending] = useState<{ action: SaleAction; plan: SalePlan | string }>()
  const navigate = useNavigate()
  const [other, setOther] = useState<Prepared | string>()
  // La acción de esa tarjeta: al escoger entre varios («¿cuál Lupita?») se le pone el escogido y se arma otra vez.
  const [accion, setAccion] = useState<AppAction>()
  // El mueble de la tarjeta: se pone en el Cotizador hasta que se toca «Abrir en el Cotizador».
  const [porAbrir, setPorAbrir] = useState<PorAbrir>()
  // La pantalla se queda viva aunque te vayas: solo te lleva al Cotizador si sigues aquí cuando llega la respuesta.
  const donde = useLocation().pathname
  const aqui = useRef(donde)
  useEffect(() => { aqui.current = donde; return () => { aqui.current = '' } }, [donde])
  const [link, setLink] = useState<string>()
  // La cita que se acaba de guardar: se ofrece pasarla al calendario del teléfono. Si se borra en la Agenda, el botón se quita.
  const [citaId, setCitaId] = useState<string>()
  const cita = useLiveQuery(() => (citaId ? calendarFor(citaId) : undefined), [citaId])
  const [ticket, setTicket] = useState<{ data: string; preview: string }>()
  // Los tickets que faltan por leer cuando llegaron varias fotos: se leen de uno en uno.
  const [otras, setOtras] = useState<{ data: string; preview: string }[]>([])
  // Chats compartidos que llegaron mientras leía otra cosa.
  const [porLeer, setPorLeer] = useState<{ chat: string; recortado?: boolean }[]>([])
  // La última foto (o chat compartido): se queda para corregir qué era sin pedir otra.
  const [foto, setFoto] = useState<{ fotos: { data: string; preview: string }[]; text: string; clase?: ClaseFoto }>()
  const camara = useRef<HTMLInputElement>(null)
  const [allIdeas, setAllIdeas] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const actor = useActor()
  // Dictado: el texto aparece mientras hablas y se manda solo al terminar.
  // Si la pregunta fue dictada (o la voz está encendida), la respuesta se lee en voz alta.
  const [readAloud, setReadAloud] = useState(voiceOn)
  const askedByVoice = useRef(false)
  // La última pregunta fue dictada: al escoger con el dedo entre varios, la tarjeta que sigue también se lee.
  const conVoz = useRef(false)
  // Lo que se lee después de la respuesta: la tarjeta que llegó con ese mensaje, o por qué no se pudo armar.
  const porLeerVoz = useRef<{ title: string; lines: string[]; cierre?: string } | string>(undefined)
  const spoken = useRef(messages.length)
  const voice = useDictation(setText, (t) => { askedByVoice.current = true; void send(t) })
  const caja = useRef<HTMLTextAreaElement>(null)
  useVerLoUltimo(caja, text, voice.listening)
  // Uno a la vez, el más reciente: dictar quita el otro, y mandar algo quita el del dictado.
  const aviso = voice.error || problem
  // Lo llevó el propio asistente a otra pantalla («Ya está en el Cotizador»): esa respuesta sí se termina de leer allá.
  const llevado = useRef(false)
  const lleva = (a: string) => { llevado.current = true; navigate(a) }
  useEffect(() => {
    if (messages.length <= spoken.current) { spoken.current = messages.length; return }
    spoken.current = messages.length
    const last = messages[messages.length - 1]
    if (last?.role !== 'assistant') return
    const t = porLeerVoz.current
    porLeerVoz.current = undefined
    // En otra pantalla no hay botón para callarla.
    if ((readAloud || askedByVoice.current) && (aqui.current === '/asistente' || llevado.current)) {
      speak(typeof t === 'string' ? `${last.content} ${t}` : last.content)
      if (t && typeof t !== 'string') readCard(t.title, t.lines, t.cierre)
    }
    askedByVoice.current = false
  }, [messages, readAloud])
  // Al salir se calla: esta pantalla no se desmonta. Va después de leer, para no confundir el viaje que hizo el asistente.
  useEffect(() => {
    if (donde !== '/asistente' && !llevado.current) stopSpeaking()
    llevado.current = false
  }, [donde])
  useEffect(() => () => stopSpeaking(), [])
  // Si quedó una tarjeta sin confirmar al cerrar la app, se arma otra vez.
  const restoring = useRef(true)
  useEffect(() => {
    const act = loadAct<{ type?: string }>(business.id)
    if (!act?.type) { restoring.current = false; return }
    let alive = true
    void (async () => {
      try {
        if (act.type === 'venta') { const plan = await planSale(business, act as SaleAction); if (alive) setPending({ action: act as SaleAction, plan }) }
        else if (act.type === 'cotizar_mueble') {
          // La tarjeta vuelve tal cual se armó: con lo que hay ahora en el Cotizador podría ser la de otro cliente.
          const { pregunta = '', tarjeta } = act as { pregunta?: string; tarjeta?: { lines: string[]; inbox?: PorAbrir } }
          const c = tarjeta ?? (await prepararCotizacion(business, act, pregunta))
          if (alive && c) tarjetaDe(c.lines, c.inbox)
        } else if (ACTION_TYPES.includes(act.type!)) { const prep = await prepareAction(business, act as AppAction, actor); if (alive) { setAccion(act as AppAction); setOther(prep) } }
      } catch { saveAct(business.id, undefined) }
      restoring.current = false
    })()
    return () => { alive = false }
  // Quién entró no la vuelve a armar: al confirmar se revisa otra vez el permiso de quien esté en ese momento.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business])
  useEffect(() => { if (!restoring.current && !pending && !other) saveAct(business.id, undefined) }, [pending, other, business.id])
  useEffect(() => {
    kept.set(business.id, messages)
    saveChat(business.id, messages)
    // Con el chat vacío no se mueve la pantalla: se queda arriba, con el título y el aviso de la cuenta a la vista.
    if (messages.length || busy) end.current?.scrollIntoView({ block: 'end' })
  }, [messages, busy, business.id])
  useEffect(() => { if (cita?.appointment.id) end.current?.scrollIntoView({ block: 'end' }) }, [cita?.appointment.id])

  function tarjetaDe(lines: string[], inbox?: PorAbrir) {
    setPorAbrir(inbox)
    setOther({ title: inbox ? 'Cotización armada' : 'No pude armarla', lines, open: { href: '/cotizador', label: 'Abrir en el Cotizador', external: false }, run: async () => ({ message: '' }) })
  }

  /** Deja lista para leer en voz alta la tarjeta que va con el siguiente mensaje. */
  function leera(p: Prepared | string) {
    porLeerVoz.current = typeof p === 'string' ? p : { title: p.title, lines: p.lines, ...(p.escoger ? { cierre: 'Escoge en la pantalla.' } : p.open && { cierre: 'Toca el botón para abrir.' }) }
  }
  const propuesto = (p: Prepared | string) => `[Propuesto: ${typeof p === 'string' ? p : `${p.title}: ${p.lines.join('; ')}`}]`

  /** Había más de uno: con el escogido se arma la tarjeta de verdad. No guarda nada. */
  async function escoge(campo: string, o: { id: string; label: string }) {
    if (!accion) return
    const next = { ...accion, [campo]: o.id } as AppAction
    const prep = await prepareAction(business, next, actor)
    askedByVoice.current = conVoz.current
    leera(prep)
    // Queda en la plática para que el asistente sepa a quién se refería.
    setMessages((m) => [...m, { role: 'user', content: o.label }, { role: 'assistant', content: `Va.\n${propuesto(prep)}` }])
    setAccion(next)
    setOther(prep)
    saveAct(business.id, next)
  }

  function leeraVenta(plan: SalePlan | string) {
    porLeerVoz.current = typeof plan === 'string' ? plan : plan.escoger ? { title: plan.escoger.title, lines: plan.escoger.opciones.map((o) => o.label), cierre: 'Escoge en la pantalla.' } : { title: 'Venta por confirmar', lines: saleLines(plan, business.currency) }
  }
  /** Lo mismo con una venta: ¿a cuál cliente se le vendió? */
  async function escogeCliente(o: { id: string; label: string }) {
    if (!pending) return
    const action = { ...pending.action, cliente_id: o.id }
    const plan = await planSale(business, action)
    askedByVoice.current = conVoz.current
    leeraVenta(plan)
    setMessages((m) => [...m, { role: 'user', content: o.label }, { role: 'assistant', content: `Va.\n[Venta propuesta: ${saleSummary({ ...action, cliente: plan.contact?.name ?? action.cliente })}]` }])
    setPending({ action, plan })
    saveAct(business.id, action)
  }

  const contextRef = useRef<string | undefined>(undefined)
  async function send(question: string) {
    const q = question.trim()
    if (!q || busy) return
    voice.cancel()
    voice.clearError()
    const next: ChatMessage[] = [...messages, { role: 'user', content: q }]
    conVoz.current = askedByVoice.current
    porLeerVoz.current = undefined
    setMessages(next)
    setFoto(undefined)
    setText('')
    setProblem('')
    setOther(undefined)
    setPorAbrir(undefined)
    setLink(undefined)
    setCitaId(undefined)
    setBusy(true)
    try {
      // El resumen se congela durante la conversación para que el caché de la API lo reuse (cuesta ~10 %). Se vuelve a
      // armar al empezar, después de confirmar algo, o si se menciona un cliente o producto que no venía en el resumen.
      const fresh = await businessContext(business, dayKey(Date.now(), business.timezone), next.map((m) => m.content).join(' '))
      const ids = (t: string) => t.match(/\[[0-9a-f]{8}\]/g) ?? []
      if (!contextRef.current || ids(fresh).some((id) => !contextRef.current!.includes(id))) contextRef.current = `${fresh}\n${clavesParaCotizar(business)}`
      const context = contextRef.current
      const hay = enCotizador(business)
      const answer = await askAssistant(next, context, { cotiza: true, borrador: textoEnPantalla(business, hay.form, hay.cliente, hay.lines), avisos: true, zona: business.timezone })
      const act = answer.action
      if (act && (act.type as string) === 'cotizar_mueble') {
        const c = await prepararCotizacion(business, act, q, hay.form, hay)
        if (!c) { setMessages([...next, { role: 'assistant', content: answer.text }]); return }
        const abre = c.abrir && !!c.inbox && aqui.current === '/asistente'
        if (abre && !putQuoteInbox(business.id, c.inbox!)) { setMessages([...next, { role: 'assistant', content: c.sinAbrir ?? c.texto }]); setProblem(SIN_ESPACIO); return }
        if (!abre) leera({ title: c.inbox ? 'Cotización armada' : 'No pude armarla', lines: c.lines, open: { href: '', label: '', external: false }, run: async () => ({ message: '' }) })
        setMessages([...next, { role: 'assistant', content: `${abre ? c.texto : c.sinAbrir ?? c.texto}${abre ? ' Ya está en el Cotizador.' : ''}` }])
        if (abre) lleva('/cotizador')
        else { tarjetaDe(c.lines, c.inbox); saveAct(business.id, { ...act, pregunta: q, tarjeta: { lines: c.lines, inbox: c.inbox } }) }
        return
      }
      if (act && act.type === 'venta') {
        // La venta propuesta queda como mensaje (para que el asistente sepa qué propuso) y como tarjeta para confirmar.
        const sale = act as SaleAction
        const plan = await planSale(business, sale).catch((e: unknown) => (e instanceof Error ? e.message : 'No se pudo preparar la venta'))
        leeraVenta(plan)
        setMessages([...next, { role: 'assistant', content: `${answer.text}\n[Venta propuesta: ${saleSummary(sale)}]` }])
        setPending({ action: sale, plan })
        saveAct(business.id, sale)
      } else if (act && ACTION_TYPES.includes(act.type)) {
        const prep = await prepareAction(business, act as AppAction, actor).catch((e: unknown) => (e instanceof Error ? e.message : 'No se pudo preparar'))
        leera(prep)
        setMessages([...next, { role: 'assistant', content: `${answer.text}\n${propuesto(prep)}` }])
        setAccion(act as AppAction)
        setOther(prep)
        if (typeof prep !== 'string') saveAct(business.id, act)
      } else if (act) {
        // Algo que esta versión todavía no sabe hacer: se dice, nunca un «listo» que no pasó.
        setMessages([...next, { role: 'assistant', content: 'Eso todavía no lo puede hacer esta versión. Actualiza la app: ciérrala y vuelve a abrirla con internet.' }])
      } else setMessages([...next, { role: 'assistant', content: answer.text }])
    } catch (e) {
      // La pregunta vuelve al cuadro para no tener que escribirla otra vez.
      askedByVoice.current = false
      setMessages(messages)
      setText(q)
      setProblem(e instanceof Error ? e.message : 'El asistente no pudo contestar.')
    } finally {
      setBusy(false)
    }
  }

  /** Lee la foto (o el chat que se compartió) y abre lo que toca: el ticket aquí mismo, y un mueble o un chat en el Cotizador. */
  async function leerFoto(que: { files?: File[]; sobran?: number; text?: string; recortado?: boolean; clase?: ClaseFoto }) {
    if (busy) return
    voice.clearError()
    setProblem(que.sobran ? `Solo leo 4 fotos a la vez: ${que.sobran === 1 ? 'manda la otra' : `manda las otras ${que.sobran}`} después.` : ''); setOther(undefined); setPorAbrir(undefined); setLink(undefined); setCitaId(undefined); setTicket(undefined); setOtras([])
    setBusy(true)
    let f = foto
    const antes = messages
    const next: ChatMessage[] = [...messages, { role: 'user', content: que.clase === 'mueble' ? 'No, es un mueble.' : que.clase === 'ticket' ? 'No, es un ticket.' : que.text ? 'Cotiza este chat.' : que.files && que.files.length > 1 ? `Te mandé ${que.files.length} fotos.` : que.files ? 'Te mandé una foto.' : 'Vuelve a leerla.' }]
    const di = (content: string) => setMessages([...next, { role: 'assistant', content: que.recortado ? `${content} El chat es largo: leí solo lo último.` : content }])
    const abreTicket = (fotos: { data: string; preview: string }[], texto: string) => { setTicket(fotos[0]); setOtras(fotos.slice(1)); di(fotos.length > 1 ? `${texto} Empiezo con la primera foto; al terminar sigo con ${fotos.length === 2 ? 'la otra' : `las otras ${fotos.length - 1}`}.` : texto) }
    try {
      if (que.files) f = { fotos: await prepararFotos(que.files), text: '' }
      else if (que.text) f = { fotos: [], text: que.text }
      if (!f) return
      setMessages(next)
      // Ya se sabe que es un ticket: no hace falta volver a preguntar qué es.
      if (que.clase === 'ticket') { setFoto({ ...f, clase: 'ticket' }); abreTicket(f.fotos, 'Va, la leo como ticket de compra.'); return }
      setFoto({ ...f, clase: undefined })
      const products = await listProducts(business.id)
      const g = await analyzeFurniture({ ...(f.fotos.length > 0 && { images: f.fotos.map((x) => x.data), mediaType: 'image/jpeg' }), text: f.text, catalog: await listaParaFotos(business, products), ficha: 1, ...(que.clase && { clase: que.clase }) })
      const clase = g.clase ?? 'mueble'
      setFoto({ ...f, clase })
      if (clase === 'ticket' && f.fotos.length) { abreTicket(f.fotos, 'Es un ticket de compra: lo leo para que lo revises.'); return }
      if (clase === 'otro' || clase === 'ticket') { di(`No vi nada que cotizar.${g.explanation ? ` ${g.explanation}` : ''}`); return }
      const entrada = await fotoAEntrada(g, business, products, clase === 'chat' ? 'chat' : 'foto')
      if (!entrada) { di('No pude armar ese mueble. Dime qué es y sus medidas.'); return }
      const enPantalla = enCotizador(business), precio = precioDicho(entrada.precioVistoCents, business.currency, esOtroCliente(enPantalla.cliente, entrada.client?.nombre) ? 0 : enPantalla.iva), texto = `${entrada.entendi}. Sale en ${precio}.`
      const abre = aqui.current === '/asistente'
      if (abre && !putQuoteInbox(business.id, entrada)) { di(texto); setProblem(SIN_ESPACIO); return }
      di(`${texto}${abre ? ' Ya está en el Cotizador.' : ''}`)
      if (abre) lleva('/cotizador')
      else {
        const lines = [...(entrada.entendi ? [entrada.entendi] : []), `Precio: ${precio}`, ...(entrada.avisos ?? []).filter((a) => a.nivel !== 'info').map((a) => a.texto)]
        tarjetaDe(lines, entrada)
        saveAct(business.id, { type: 'cotizar_mueble', pregunta: '', tarjeta: { lines, inbox: entrada } })
      }
    } catch (e) {
      setMessages(antes)
      setProblem(e instanceof Error ? e.message : 'No se pudo leer la foto.')
    } finally {
      setBusy(false)
    }
  }
  // Un chat que se compartió desde WhatsApp («Cotizar este chat»).
  const lugar = useLocation()
  const compartido = useRef<string>(undefined)
  useEffect(() => {
    const chat = lugar.pathname === '/asistente' ? (lugar.state as { chat?: unknown } | null)?.chat : undefined
    if (typeof chat !== 'string' || !chat.trim() || compartido.current === lugar.key) return
    compartido.current = lugar.key
    // Se quita de la dirección para que recargar o regresar no lo vuelva a leer (y a cobrar).
    setPorLeer((l) => [...l, { chat, recortado: (lugar.state as { recortado?: boolean }).recortado }])
    navigate('/asistente', { replace: true, state: null })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lugar])
  useEffect(() => {
    if (busy || !porLeer.length || lugar.pathname !== '/asistente') return
    setPorLeer(porLeer.slice(1))
    void leerFoto({ text: porLeer[0].chat, recortado: porLeer[0].recortado })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, porLeer, lugar])

  return (
    <div className="chat">
      <div className="row-between">
        <h1>Asistente</h1>
        {canSpeak() && (
          <button type="button" className="btn ghost small" aria-pressed={readAloud} onClick={() => { const on = !readAloud; setReadAloud(on); setVoiceOn(on) }} title={readAloud ? 'No leer las respuestas' : 'Leer las respuestas en voz alta'}>
            {readAloud ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />} {readAloud ? 'Voz' : 'Sin voz'}
          </button>
        )}
        {messages.length > 0 && !busy && <button type="button" className="link" onClick={() => { voice.cancel(); voice.clearError(); setMessages([]); setPending(undefined); setOther(undefined); setLink(undefined); setCitaId(undefined); setTicket(undefined); setOtras([]); setFoto(undefined); stopSpeaking(); contextRef.current = undefined }}>Nueva conversación</button>}
      </div>
      {!st.session && (
        <Link to="/cuenta" className="alert">Entra a tu cuenta para usar el asistente<span>Entrar</span></Link>
      )}
      {messages.length === 0 && (
        <section className="card chat-intro">
          <div className="ai-hello" aria-hidden><span className="ai-big"><i /><svg viewBox="184 184 656 656"><g fill="none" stroke="currentColor" strokeWidth="92" strokeLinecap="round" strokeLinejoin="round"><path d="M344 314v396M680 314v396" /><path d="M344 534l168-90 168 90" /></g></svg></span><Sparkles className="s1" /><Sparkles className="s2" /><Sparkles className="s3" /></div>
          <h2 className="ai-title">Hola, ¿en qué te ayudo?</h2>
          <p>Pregúntame lo que sea de la app: ventas, obras, agenda, material, retacera, cotizaciones, corte, impuestos o ganancias. También registro ventas, gastos, abonos, citas y más, o te llevo a la pantalla que necesites. Con la cámara me mandas la foto de un mueble, un chat o un ticket de compra.</p>
          <div className={allIdeas ? 'chips all' : 'chips'}>
            {IDEAS.map((i) => <button key={i} type="button" className="chip" disabled={busy} onClick={() => { if (!i.endsWith(' ')) return void send(i); setText(i); voice.clearError() }}>{i}</button>)}
          </div>
          {!allIdeas && IDEAS.length > 4 && <button type="button" className="link more-ideas" onClick={() => setAllIdeas(true)}>Ver más ideas</button>}
          <small className="muted">Para contestar se envía a Claude (Anthropic) un resumen de tu negocio. No cambia nada en la app sin que tú lo confirmes.</small>
        </section>
      )}
      <div className="chat-log" aria-live="polite">
        {messages.map((m, i) => <div key={i} className={`bubble ${m.role}`}>{m.content}</div>)}
        {busy && <div className="bubble assistant typing" role="status" aria-label="Pensando…"><i /><i /><i /></div>}
        {pending && typeof pending.plan !== 'string' && (
          <SaleCard plan={pending.plan} currency={business.currency} onEscoger={escogeCliente} onCancel={() => { setPending(undefined); setMessages((m) => [...m, { role: 'assistant', content: 'Listo, no registré la venta.' }]) }}
            onConfirm={async () => {
              const sale = await executeSale(business, pending.action)
              contextRef.current = undefined
              void notifySale(business, sale.id, actor)
              setPending(undefined)
              setMessages((m) => [...m, { role: 'assistant', content: `Venta registrada por ${formatMoney(sale.amountCents, business.currency)}.` }])
              navigate(`/venta/${sale.id}/comprobante`, { state: { nueva: true, from: '/asistente' } })
            }} />
        )}
        {pending && typeof pending.plan === 'string' && <p className="error" role="alert">{pending.plan}</p>}
        {other && typeof other !== 'string' && (
          <ActionCard prep={other} onEscoger={escoge} onCancel={() => { setOther(undefined); if (!other.open) setMessages((m) => [...m, { role: 'assistant', content: 'Listo, no hice el cambio.' }]) }}
            onOpen={(e) => {
              if (porAbrir && !putQuoteInbox(business.id, porAbrir)) { e.preventDefault(); setProblem(SIN_ESPACIO); return }
              setPorAbrir(undefined); setOther(undefined)
            }}
            onConfirm={async () => {
              const r = await other.run()
              contextRef.current = undefined
              if (r.job) notifyTeam(business.id, jobNotice({ ...r.job, by: actor.name }), actor.id)
              if (r.payment) void notifyPayment(business, r.payment.contactId, r.payment.cents, actor)
              setOther(undefined)
              setMessages((m) => [...m, { role: 'assistant', content: r.message }])
              if (r.link) setLink(r.link)
              setCitaId(r.calendario?.citaId)
            }} />
        )}
        {other && typeof other === 'string' && <p className="error" role="alert">{other}</p>}
        {cita && <CalendarButton key={cita.appointment.id} event={cita.event} business={business} primary onSent={() => { markInCalendar(cita.appointment, cita.event); setTimeout(() => end.current?.scrollIntoView({ block: 'end' }), 50) }} />}
        {link && <Link to={link} className="btn ghost">Ver lo que se registró</Link>}
        {ticket && <TicketReader key={ticket.data.length} photo={ticket} business={business} onClose={() => setTicket(undefined)} onDone={(m, expenseId) => { contextRef.current = undefined; setTicket(undefined); setFoto(undefined); setMessages((ms) => [...ms, { role: 'assistant', content: m }]); setLink(expenseId ? `/gasto/${expenseId}` : '/material') }} />}
        {!ticket && !busy && otras.length > 0 && <button type="button" className="btn ghost" onClick={() => { setTicket(otras[0]); setOtras(otras.slice(1)) }}>Leer {otras.length === 1 ? 'la otra foto' : `la siguiente foto (faltan ${otras.length})`}</button>}
        {busy && porLeer.length > 0 && <small className="muted">Al terminar leo el otro chat que compartiste.</small>}
        {foto && !busy && !(foto.clase === 'chat' && !foto.fotos.length) && (
          <div className="chips wrap" role="group" aria-label={foto.fotos.length ? 'La foto' : 'El chat'}>
            {foto.clase && foto.clase !== 'mueble' && foto.clase !== 'chat' && <button type="button" className="chip" onClick={() => void leerFoto({ clase: 'mueble' })}>No, es un mueble</button>}
            {foto.clase && foto.clase !== 'ticket' && foto.fotos.length > 0 && <button type="button" className="chip" onClick={() => void leerFoto({ clase: 'ticket' })}>No, es un ticket</button>}
            {!foto.clase && <button type="button" className="chip" onClick={() => void leerFoto({})}>{foto.fotos.length ? 'Volver a leer la foto' : 'Volver a leer el chat'}</button>}
          </div>
        )}
        <div ref={end} className="chat-end" />
      </div>
      {/* El aviso va pegado a la caja: suelto quedaba detrás de ella y parecía que no había pasado nada. */}
      <div className="chat-pie">
        {aviso && <p className="error" role="alert">{aviso}</p>}
        <form className="chat-form" onSubmit={(e) => { e.preventDefault(); void send(text) }}>
          <textarea ref={caja} aria-label="Tu pregunta" rows={2} value={text} placeholder={voice.listening ? 'Te escucho… toca ■ al terminar' : 'Escribe o toca el micrófono'} maxLength={2000} readOnly={voice.listening} onChange={(e) => { setText(e.target.value); voice.clearError() }} />
          <button type="button" className={`btn ${voice.listening ? 'expense mic-on' : 'ghost'}`} disabled={busy} aria-pressed={voice.listening}
            aria-label={voice.listening ? 'Terminar y mandar' : 'Dictar con la voz'} onClick={() => { setProblem(''); voice.toggle(text) }}>
            {voice.listening ? <Square aria-hidden /> : <Mic aria-hidden />}
          </button>
          <input ref={camara} type="file" accept="image/*" multiple hidden onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) void leerFoto({ files: fs.slice(0, 4), sobran: Math.max(0, fs.length - 4) }) }} />
          {/* Sin nada escrito, el segundo botón es la cámara (mueble, chat o ticket: se reconoce solo); al escribir se vuelve «Enviar». */}
          {/* Cada botón con su `key`: si React reusara el de cancelar para «Enviar», el mismo toque mandaría el mensaje. */}
          {voice.listening
            ? <button key="cancelar" type="button" className="btn ghost" aria-label="Cancelar el dictado" title="Cancelar el dictado" onClick={voice.cancel}><X aria-hidden /></button>
            : text.trim()
            ? <button key="enviar" type="submit" className="btn dark" disabled={busy || !text.trim()} aria-label="Enviar"><Send aria-hidden /></button>
            : <button key="foto" type="button" className="btn ghost" disabled={busy} aria-label="Mandar una foto: un mueble, un chat o un ticket" title="Mandar una foto: un mueble, un chat o un ticket" onClick={() => camara.current?.click()}><Camera aria-hidden /></button>}
        </form>
      </div>
    </div>
  )
}

/** Cualquier otra acción que preparó el asistente (gasto, abono, cotización, obra…): se revisa y solo se hace al confirmar. */
function ActionCard({ prep, onConfirm, onCancel, onOpen, onEscoger }: { prep: Prepared; onEscoger: (campo: string, o: { id: string; label: string }) => Promise<void>; onOpen: (e: MouseEvent) => void; onConfirm: () => Promise<void>; onCancel: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Los que se pueden escoger van como botones; abajo solo queda lo demás («Y 3 más…»).
  const lines = prep.escoger ? prep.lines.slice(prep.escoger.opciones.length) : prep.lines
  const escoge = (o: { id: string; label: string }) => {
    setBusy(true); setError('')
    void onEscoger(prep.escoger!.campo, o).catch((e: unknown) => setError(e instanceof Error ? e.message : 'No se pudo preparar')).finally(() => setBusy(false))
  }
  return (
    <section className="card form" aria-label={prep.title}>
      <h2>{prep.title}</h2>
      {prep.escoger && <div className="escoger" role="group" aria-label={prep.title}>{prep.escoger.opciones.map((o) => <button key={o.id} type="button" className="btn ghost" disabled={busy} onClick={() => escoge(o)}>{o.label}</button>)}</div>}
      {lines.length > 0 && <ul className="fixed-paid">{lines.map((l, i) => <li key={i} style={{ whiteSpace: 'pre-wrap' }}>{l}</li>)}</ul>}
      {error && <p className="error" role="alert">{error}</p>}
      {prep.escoger ? <button type="button" className="btn ghost" disabled={busy} onClick={onCancel}>Cancelar</button> : prep.open ? (
        <div className="quick">
          <button type="button" className="btn ghost" onClick={onCancel}>Cerrar</button>
          {prep.open.external
            ? <a className="btn primary" href={prep.open.href} target="_blank" rel="noopener noreferrer">{prep.open.label}</a>
            : <Link className="btn primary" to={prep.open.href} onClick={onOpen}>{prep.open.label}</Link>}
        </div>
      ) : (
      <div className="quick">
        <button type="button" className="btn ghost" disabled={busy} onClick={onCancel}>Cancelar</button>
        <button type="button" className="btn primary" disabled={busy} onClick={() => { setBusy(true); setError(''); void onConfirm().catch((e: unknown) => { setError(e instanceof Error ? e.message : 'No se pudo guardar'); setBusy(false) }) }}>{busy ? 'Guardando…' : 'Confirmar'}</button>
      </div>
      )}
    </section>
  )
}
