import { loadAct, loadChat, loadPlatica, saveAct, saveChat, savePlatica, type Platica } from '../ui/chatKeep'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Camera, Mic, Send, Sparkles, Square, Volume2, VolumeX, X } from 'lucide-react'
import { businessContext, clavesParaCotizar, executeSale, precioDicho, prepararCotizacion, saleLines, textoEnPantalla, type EnCotizador, planSale, saleSummary, type SaleAction, type SalePlan } from '../data/assistant'
import { ACTION_TYPES, prepareAction, type AppAction, type Prepared } from '../data/actions'
import { calendarFor, formatTime, markInCalendar } from '../data/agenda'
import { agregar, agregarOCambiar, confirmar, corregir, deshacer, dichoDePaso, huellaDeLote, nombreDePaso, nuevoLote, paraLeer, quitar, repasar, type LecturaLote, type Lote, type Paso, type PreparadoLote } from '../data/assistantBatch'
import { formatMoney } from '../data/money'
import { itemKey, quoterSettings, type QLine, type QuoterForm } from '../data/quoter'
import { esOtroCliente, peekQuoteInbox, putQuoteInbox, type QuoteInbox } from '../data/quoteInbox'
import { calcular, IVA_RATE, leerBorrador, loadQuoterDraft, todoDe } from '../ui/quoterDraft'
import { dayKey, formatDay } from '../data/dates'
import { sinPrivado } from '../data/privado'
import type { Business } from '../data/types'
import { listProducts } from '../data/products'
import { analyzeFurniture, askAssistant, fotoAEntrada, listaParaFotos, prepararFotos, type ChatMessage, type ClaseFoto } from '../sync/assistant'
import { ahoraTexto, correrTurno, mensajeDe, tocaHiloNuevo } from '../sync/assistantLoop'
import { creaUsa, hechoDe, porConfirmar, renglonesVivos, siembra, vozDe } from '../sync/assistantUsa'
import { pideV2, puedeDe } from '../sync/assistantV2'
import { useSyncStatus } from '../sync/runner'
import { canDictate, escucharSi, useDictation, useVerLoUltimo } from '../ui/dictation'
import { canSpeak, cardText, leerCompleto, readCard, setSiOn, setVoiceOn, siOn, speak, speakable, stopSpeaking, voiceOn } from '../ui/speech'
import CalendarButton from '../ui/CalendarButton'
import LoteCard, { SiVoz, type SiEstado } from '../ui/LoteCard'
import SaleCard from '../ui/SaleCard'
import TicketReader from '../ui/TicketReader'
import { jobNotice, notifyTeam } from '../sync/push'
import { notifyPayment, notifySale } from '../ui/jobNotify'
import { useActor } from '../ui/actor'

const IDEAS = ['Cotiza un clóset de ', 'Agrega una venta de ', '¿Qué tengo en la agenda esta semana?', '¿Cómo va la meta del mes?', '¿A quién le cobro primero?', '¿Qué mueble me deja más por hora?', 'Agenda una instalación ', '¿Para cuándo puedo entregar una obra nueva?']

// La conversación se queda aunque se cambie de pantalla o se cierre la app (se guarda en el teléfono).
const kept = new Map<string, ChatMessage[]>()
const platicas = new Map<string, Platica>()
const SIN_RED = 'Sin internet no puedo contestar. Tu pregunta se queda aquí: mándala cuando vuelva la señal.'
const SIN_LUGAR = 'Tu teléfono casi no tiene espacio: si cierras la app se pierde lo que falta por confirmar.'
/** Con el servidor de antes se pregunta por el ciclo viejo; pasado este rato se vuelve a probar el nuevo. */
const VIEJO_MS = 10 * 60_000
/** Correcciones seguidas dichas de viva voz sin tocar nada: con la tele prendida no se queda platicando solo. */
const MAX_CADENA = 3
/** Que acabe de sonar la bocina antes de abrir el micrófono. */
const RESPIRO_MS = 500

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
  const actor = useActor()
  // Cada quien su plática: la del dueño trae cuentas que un empleado no puede ver.
  const clave = actor.role === 'owner' ? business.id : `${business.id}-${actor.id ?? actor.name}`
  return <Chat key={clave} clave={clave} business={business} />
}

function Chat({ business, clave }: { business: Business; clave: string }) {
  const st = useSyncStatus()
  const actor = useActor()
  const [previa] = useState<ChatMessage[]>(() => kept.get(clave) ?? loadChat(clave))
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
  const [citaIds, setCitaIds] = useState<string[]>([])
  const citas = useLiveQuery(async () => (await Promise.all(citaIds.map(calendarFor))).filter((c) => !!c), [citaIds]) ?? []
  // Lo del asistente nuevo. `platica` es lo que se guarda; `lote`, lo que se ve.
  const [guardada] = useState<Platica>(() => platicas.get(clave) ?? loadPlatica(clave))
  const platica = useRef(guardada)
  const [lote, setLote] = useState<Lote | undefined>(guardada.lote)
  const [preps, setPreps] = useState<Record<string, PreparadoLote>>({})
  const [pideDeshacer, setPideDeshacer] = useState(false)
  const [oculto, setOculto] = useState(guardada.oculto)
  const [paso, setPaso] = useState('')
  const para = useRef<AbortController>(undefined)
  const [seParaTurno, setSeParaTurno] = useState(false)
  const viejoHasta = useRef(0)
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
  // Guardar diciendo «sí»: primero se lee todo lo que se va a guardar y, si se oyó completo, se escucha una sola respuesta.
  const [conSi, setConSi] = useState(siOn)
  const [siEstado, setSiEstado] = useState<SiEstado>()
  const [siAviso, setSiAviso] = useState('')
  const siVivo = useRef<{ huella: string; corta: () => void }>(undefined)
  /** Lo que llegó con la última respuesta, listo para leerse. */
  const siListo = useRef<LecturaLote>(undefined)
  const cadena = useRef(0)
  const ultimas = useRef<{ send: (q: string) => Promise<void>; confirmaLote: typeof confirmaLote }>(undefined)
  useEffect(() => { ultimas.current = { send, confirmaLote } })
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
    const si = siListo.current
    siListo.current = undefined
    // Con otra tarjeta en pantalla, o si ya está escribiendo, no se sabría a qué contesta el «sí».
    if (si && si.huella === huellaDeLote(platica.current.lote) && readAloud && conSi && aqui.current === '/asistente' && !llevado.current && document.visibilityState === 'visible' && !pending && !other && !ticket && !pideDeshacer && !text.trim() && !voice.listening && cadena.current < MAX_CADENA) {
      askedByVoice.current = false
      pideSi(last.content, si)
      return
    }
    // En otra pantalla no hay botón para callarla.
    if ((readAloud || askedByVoice.current) && (aqui.current === '/asistente' || llevado.current)) {
      speak(typeof t === 'string' ? `${last.content} ${t}` : last.content)
      if (t && typeof t !== 'string') readCard(t.title, t.lines, t.cierre)
    }
    askedByVoice.current = false
  // Solo al llegar un mensaje: lo demás se lee como está en ese momento.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, readAloud])
  // Al salir se calla: esta pantalla no se desmonta. Va después de leer, para no confundir el viaje que hizo el asistente.
  useEffect(() => {
    if (donde !== '/asistente') paraSi()
    if (donde !== '/asistente' && !llevado.current) stopSpeaking()
    llevado.current = false
  }, [donde])
  useEffect(() => {
    const sale = () => { if (document.visibilityState === 'hidden') paraSi() }
    document.addEventListener('visibilitychange', sale)
    return () => {
      document.removeEventListener('visibilitychange', sale)
      const v = siVivo.current
      siVivo.current = undefined
      v?.corta()
      stopSpeaking()
    }
  }, [])
  // Solo al empezar: si sube a revisar las tarjetas mientras lee o escucha, no se le mueve la pantalla.
  useEffect(() => { if (siEstado === 'leyendo') end.current?.scrollIntoView({ block: 'end' }) }, [siEstado])
  // Si quedó una tarjeta sin confirmar al cerrar la app, se arma otra vez.
  const restoring = useRef(true), claveMueble = `${clave}-mueble`
  useEffect(() => {
    const act = loadAct<{ type?: string }>(clave), m = loadAct<PorAbrir & { lines: string[]; inbox: PorAbrir }>(claveMueble)
    if (m) tarjetaDe(m.lines, m.inbox)
    if (!act?.type) { restoring.current = false; return }
    let alive = true
    void (async () => {
      try {
        if (act.type === 'venta') { const plan = await planSale(business, act as SaleAction); if (alive) setPending({ action: act as SaleAction, plan }) }
        else if (act.type === 'cotizar_mueble') {
          // Así lo guardaba la versión anterior. La tarjeta vuelve tal cual se armó: con lo que hay ahora en el Cotizador podría ser la de otro cliente.
          const { pregunta = '', tarjeta } = act as { pregunta?: string; tarjeta?: { lines: string[]; inbox?: PorAbrir } }
          const c = tarjeta ?? (await prepararCotizacion(business, act, pregunta))
          if (alive && c) tarjetaDe(c.lines, c.inbox)
        } else if (ACTION_TYPES.includes(act.type!)) { const prep = await prepareAction(business, act as AppAction, actor); if (alive) { setAccion(act as AppAction); setOther(prep) } }
      } catch { saveAct(clave, undefined) }
      restoring.current = false
    })()
    return () => { alive = false }
  // Quién entró no la vuelve a armar: al confirmar se revisa otra vez el permiso de quien esté en ese momento.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business])
  // El mueble va en su propio lugar: una venta por confirmar no lo borra, ni él a ella.
  useEffect(() => {
    if (restoring.current) return
    if (!pending && (!other || porAbrir)) saveAct(clave, undefined)
    saveAct(claveMueble, porAbrir && other && typeof other !== 'string' ? { lines: other.lines, inbox: porAbrir } : undefined)
  }, [pending, other, porAbrir, clave, claveMueble])
  useEffect(() => {
    kept.set(clave, messages)
    saveChat(clave, messages)
    // Con el chat vacío no se mueve la pantalla: se queda arriba, con el título y el aviso de la cuenta a la vista.
    if (messages.length || busy) end.current?.scrollIntoView({ block: 'end' })
  }, [messages, busy, clave])
  // Si algo se detuvo, la tarjeta ya llevó la pantalla ahí.
  useEffect(() => { if (citas.length && !porConfirmar(platica.current.lote).some((p) => p.error)) end.current?.scrollIntoView({ block: 'end' }) }, [citas.length])
  const guardaPlatica = () => { platicas.set(clave, platica.current); return savePlatica(clave, platica.current) }
  function ponLote(l: Lote | undefined, p?: Record<string, PreparadoLote>) {
    platica.current = { ...platica.current, lote: l }
    // Ya no es lo que se está leyendo: ese «sí» no vale.
    if (siVivo.current && siVivo.current.huella !== huellaDeLote(l)) paraSi()
    setLote(l)
    if (p) setPreps(p)
    return guardaPlatica()
  }
  const avisa = (que: 'hechos' | 'quitados', t: string[]) => { platica.current = { ...platica.current, [que]: [...platica.current[que], ...t] } }
  // Al abrir, las tarjetas que faltan se arman otra vez con los datos de hoy.
  useEffect(() => {
    const l = platica.current.lote
    if (!l || !porConfirmar(l).length) return
    let alive = true
    void repasar(l, business, actor).then((r) => { if (alive) ponLote(r.lote, r.preps) }).catch(() => undefined)
    return () => { alive = false }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business])
  useEffect(() => () => para.current?.abort(), [])

  const quitaMueble = () => { setPorAbrir(undefined); setOther(undefined) }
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
    saveAct(clave, next)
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
    saveAct(clave, action)
  }

  /** Deja de leer o de oír, sin guardar nada. Las tarjetas se quedan. */
  function paraSi(aviso = '') {
    const v = siVivo.current
    siVivo.current = undefined
    setSiEstado(undefined)
    setSiAviso(aviso)
    v?.corta()
  }
  /** Lee todo lo que falta por confirmar y escucha una respuesta. Solo un «sí» claro guarda, y solo lo que se leyó. `otra`: ya se había leído y cambió. */
  function pideSi(antes: string, l: LecturaLote, otra = false) {
    paraSi()
    const leido = `${speakable(antes)} ${cardText(l.titulo, l.lineas, '¿Lo guardo?')}`.trim()
    const yo = { huella: l.huella, corta: () => stopSpeaking() }
    const mio = () => siVivo.current === yo
    siVivo.current = yo
    setSiEstado('leyendo')
    leerCompleto(leido, (completa) => {
      if (!mio()) return
      if (!completa) return paraSi('No se leyó completo. Confirma con el botón.')
      const reloj = setTimeout(() => {
        if (!mio()) return
        let acabo = false
        const oido = escucharSi(leido, {
          onOye: () => { if (mio()) setSiEstado('oyendo') },
          onFin: (r) => {
            acabo = true
            if (!mio()) return
            if (r === 'si') return void guardaConSi(l, mio, otra)
            if (typeof r === 'object') {
              paraSi()
              cadena.current++
              askedByVoice.current = true
              void ultimas.current?.send(r.dijo)
              return
            }
            paraSi(r === 'no' ? 'No guardé nada. Ahí quedan las tarjetas.' : r === 'dudoso' ? 'No te oí bien y no guardé nada. Confirma con el botón.' : r === 'sin_microfono' ? 'Tu teléfono no dejó abrir el micrófono sin tocarlo. Confirma con el botón.' : r === 'cortado' ? 'Se cortó el micrófono y no guardé nada. Confirma con el botón.' : 'No te escuché. Cuando quieras, confirma con el botón.')
          },
        })
        if (!acabo) yo.corta = oido.cancel
      }, RESPIRO_MS)
      yo.corta = () => clearTimeout(reloj)
    })
  }
  async function guardaConSi(l: LecturaLote, mio: () => boolean, otra: boolean) {
    setSiEstado('guardando')
    try {
      // Se arma otra vez con lo que hay ahora: solo se guarda si es exactamente lo que se leyó.
      const hoy = await repasar(platica.current.lote!, business, actor), ahora = await paraLeer(hoy.lote, hoy.preps, business)
      // Entre tanto la tocó, la quitó o se fue de aquí.
      if (!mio() || aqui.current !== '/asistente') return
      siVivo.current = undefined
      if (ahora?.huella !== l.huella) {
        ponLote(hoy.lote, hoy.preps)
        if (ahora && !otra) pideSi('Algo cambió y no he guardado nada. Ahora queda así:', ahora, true)
        else paraSi(porConfirmar(hoy.lote).length ? 'Algo cambió y no guardé nada. Revísalo y confirma con el botón.' : 'Ya no hay nada por confirmar.')
        return
      }
      // Una venta sola abre su comprobante: el «guardado» se dice allá.
      llevado.current = true
      const fin = await ultimas.current!.confirmaLote(hoy.lote, l.ids)
      const todo = l.ids.every((id) => fin.pasos.find((p) => p.id === id)?.estado === 'hecho')
      const dice = todo ? 'Listo, quedó guardado.' : 'No se guardó todo. Revisa la pantalla.'
      paraSi(todo ? '' : dice)
      setTimeout(() => { llevado.current = false; if (voiceOn()) speak(dice) }, 400)
    } catch (e) {
      llevado.current = false
      paraSi(`${e instanceof Error ? e.message : 'No se pudo guardar.'} Revisa la tarjeta y confirma con el botón.`)
    }
  }
  /** Lo que se acaba de poner o cambiar, si se puede guardar con un «sí». */
  async function preparaSi() {
    siListo.current = undefined
    const l = platica.current.lote
    if (!l || !readAloud || !conSi || !canDictate() || !porConfirmar(l).length) return
    const r = await repasar(l, business, actor)
    ponLote(r.lote, r.preps)
    siListo.current = await paraLeer(r.lote, r.preps, business)
  }

  /** Lo de `Confirmar`: guarda, avisa al equipo y ofrece el calendario. */
  async function confirmaLote(l: Lote, ids: string[]): Promise<Lote> {
    const guarda = (x: Lote) => { platica.current = { ...platica.current, lote: x }; if (!guardaPlatica()) throw new Error('sin espacio') }
    const fin = await confirmar(l, ids, business, actor, guarda, (p, r) => {
      contextRef.current = undefined
      avisa('hechos', [hechoDe(p)])
      if (p.action.type === 'venta' && r.creado) void notifySale(business, r.creado.id, actor)
      if (r.job) notifyTeam(business.id, jobNotice({ ...r.job, by: actor.name }), actor.id)
      if (r.payment) void notifyPayment(business, r.payment.contactId, r.payment.cents, actor)
      if (r.calendario) setCitaIds((c) => [...c, r.calendario!.citaId])
    })
    const r = await repasar(fin, business, actor)
    ponLote(r.lote, r.preps)
    // Una venta sola abre su comprobante, como siempre.
    const sola = r.lote.pasos.filter((p) => p.estado !== 'quitado')
    if (sola.length === 1 && sola[0].estado === 'hecho' && sola[0].action.type === 'venta' && sola[0].creado && aqui.current === '/asistente') navigate(`/venta/${sola[0].creado.id}/comprobante`, { state: { nueva: true, from: '/asistente' } })
    return r.lote
  }
  function quitaDelLote(ids: string[]) {
    const l = platica.current.lote
    if (!l) return
    avisa('quitados', porConfirmar(l).filter((p) => ids.includes(p.id)).map((p) => `${p.id}: ${p.titulo}`))
    const next = quitar(l, ids)
    ponLote(next)
    void repasar(next, business, actor).then((r) => ponLote(r.lote, r.preps))
  }
  async function escogeEnLote(id: string, campo: string, o: { id: string; label: string }) {
    const r = await corregir(platica.current.lote!, id, [{ campo, valor: o.id }], business, actor)
    const todo = await repasar(r.lote, business, actor)
    ponLote(todo.lote, todo.preps)
    cadena.current = 0
    const si = readAloud && conSi && canDictate() && !other && !pending && !ticket && !pideDeshacer && !text.trim() && !busy && !voice.listening ? await paraLeer(todo.lote, todo.preps, business) : undefined
    if (si && aqui.current === '/asistente') return pideSi('', si)
    const voz = vozDe([r.paso])
    if ((readAloud || conVoz.current) && voz) { stopSpeaking(); readCard(voz.title, voz.lines, voz.cierre) }
  }
  function abreDelLote(p: Paso) {
    // Cuando el toque ya abrió: quitar el botón antes podría detenerlo.
    setTimeout(() => {
      const l = platica.current.lote
      if (!l) return
      avisa('hechos', [`${p.id}: se abrió «${p.open?.label ?? p.titulo}». No se sabe si la persona terminó ahí.`])
      ponLote(quitar(l, [p.id]))
    }, 0)
  }
  async function deshaceLote() {
    const r = await deshacer(platica.current.lote!, business, actor)
    contextRef.current = undefined
    avisa('hechos', r.hechos.map((t) => `Se deshizo: ${t}`))
    ponLote(r.lote)
    setCitaIds([])
    return r
  }

  /** Donde se ponen las tarjetas. Mientras la suya siga en pantalla se usa el mismo, aunque ya lo haya confirmado todo: si no, se perdería sin decirlo ni poder deshacerlo. */
  const loteDe = (): Lote => {
    const l = platica.current.lote
    return l && l.id !== platica.current.oculto ? l : nuevoLote(business.id, l)
  }
  /** El mueble armado que no se ha abierto también está en pantalla. */
  const armado = () => (porAbrir && other && typeof other !== 'string' ? [`sin número: Cotización armada: ${other.lines.join('; ')}. Falta que la persona toque «Abrir en el Cotizador»; todavía no está ahí. Para cambiarla o agregarle, vuelve a armarla completa con cotizar_mueble, accion nuevo.`] : [])

  /**
   * Antes de preguntar, la tarjeta suelta (de la versión anterior o del ciclo viejo) pasa al lote: así no se pierde, hay una
   * sola de cada cosa y el asistente sabe que está. Ahí se queda conteste el servidor que conteste: si volviera a su lugar,
   * una ya guardada saldría otra vez por confirmar.
   */
  async function pasaAlLote(): Promise<void> {
    const viejas = [pending && typeof pending.plan !== 'string' ? pending.action : undefined, other && typeof other !== 'string' && !other.open ? accion : undefined].filter((x) => !!x)
    // Se quitan de una vez: mientras se arman de nuevo no se pueden confirmar en los dos lados.
    setPending(undefined)
    // El mueble armado se queda hasta que lo abra, lo cierre o pida otro.
    if (!porAbrir) setOther(undefined)
    for (const v of viejas) {
      try {
        const r = await agregar(loteDe(), v, business, actor)
        ponLote(r.lote, { ...preps, [r.paso.id]: r.prep })
      } catch (e) { setProblem(`Se quitó lo que estaba por confirmar: ${e instanceof Error ? e.message : 'ya no se puede guardar.'}`) }
    }
    if (viejas.length && platica.current.lote) { const r = await repasar(platica.current.lote, business, actor); ponLote(r.lote, r.preps) }
  }

  /** Lo que propuso el ciclo viejo cuando ya hay tarjetas en pantalla: va con ellas, y si corrige una, la cambia. */
  async function sumaAlLote(act: SaleAction | AppAction): Promise<string> {
    const r = await agregarOCambiar(loteDe(), act, business, actor)
    if (!ponLote(r.lote, r.preps)) setProblem(SIN_LUGAR)
    if (r.cambiada) avisa('quitados', [`${r.cambiada.id}: ${r.cambiada.titulo}`])
    porLeerVoz.current = vozDe([r.paso])
    await preparaSi()
    return [
      r.cambiada && `Cambié la tarjeta «${nombreDePaso(r.cambiada)}» por esta. Si eran dos cosas distintas, dímelo.`,
      r.guardada && `Ojo: ya se guardó «${nombreDePaso(r.guardada)}». Si esta la corrige, primero deshaz la otra.`,
      r.parecida && `También sigue por confirmar «${nombreDePaso(r.parecida)}». Si esta la corrige, quita la otra.`,
      propuesto({ title: r.paso.titulo, lines: r.paso.lineas, run: async () => ({ message: '' }) }),
    ].filter(Boolean).join('\n')
  }

  /**
   * El asistente nuevo: consulta y arma tarjetas en el teléfono hasta que contesta. `false`: el servidor es el de antes y hay
   * que preguntar por el ciclo viejo.
   */
  async function turnoNuevo(q: string, antes: ChatMessage[]): Promise<boolean> {
    const hoy = dayKey(Date.now(), business.timezone)
    const hay = enCotizador(business)
    let h = platica.current.hilo
    if (!h || !h.hilo.length || tocaHiloNuevo(h.hilo, h.dia, hoy)) {
      // Congelado mientras viva el hilo: así cada pregunta reusa el caché. Lo que cambie llega por consultas y por <hecho>.
      h = { hilo: siembra(antes), dia: hoy, claves: clavesParaCotizar(business), resumen: await businessContext(business, hoy, q, actor) }
    }
    const { hechos, quitados } = platica.current
    const mensaje = mensajeDe({ texto: q, ahora: ahoraTexto(Date.now(), business.timezone), hechos, quitados, porConfirmar: [...renglonesVivos(platica.current.lote), ...armado()], enPantalla: textoEnPantalla(business, hay.form, hay.cliente, hay.lines) })
    const viejo = platica.current.lote, huellaAntes = huellaDeLote(viejo)
    const nuevos = new Set<string>()
    let mueble: { c: NonNullable<Awaited<ReturnType<typeof prepararCotizacion>>> } | undefined
    const ctrl = new AbortController()
    para.current = ctrl
    setSeParaTurno(true)
    const usa = creaUsa({
      business, paso: setPaso,
      lote: loteDe, enPantalla: () => platica.current.lote,
      pon: (l, p) => {
        const ya = new Set(viejo?.id === l.id ? viejo.pasos.map((x) => x.id) : [])
        for (const x of l.pasos) if (!ya.has(x.id)) nuevos.add(x.id)
        if (!ponLote(l, p)) setProblem(SIN_LUGAR)
      },
      preguntaDeshacer: () => setPideDeshacer(true),
      cotiza: async (input) => {
        if (mueble) throw new Error('Ya armaste una cotización en esta respuesta. Van todos los muebles en una sola llamada.')
        const act = { ...(input as object), type: 'cotizar_mueble' }
        const c = await prepararCotizacion(business, act, q, hay.form, hay)
        if (!c) return 'No se armó ningún mueble con eso.'
        mueble = { c }
        return [c.texto, ...c.lines].join('\n').replace(/[<>]/g, '')
      },
    })
    const v = await correrTurno({ v: 2, ...(h.pv && { pv: h.pv }), nivel: 'normal', puede: puedeDe(actor), pantallas: 1, claves: h.claves, resumen: h.resumen, hilo: [...h.hilo, mensaje] }, { pide: pideV2, usa, ahora: () => Date.now() }, ctrl.signal)
      .finally(() => { para.current = undefined; setSeParaTurno(false); setPaso('') })
    if (v.error === 'usa_v1') return false
    const muereHilo = v.error === 'malo' || v.error === 'largo'
    // Lo que pasó mientras contestaba (confirmó algo) todavía no lo sabe: solo se quita lo que sí se mandó.
    const listo = v.estado === 'listo'
    platica.current = {
      ...platica.current, hilo: muereHilo ? undefined : { ...h, hilo: v.hilo, pv: v.pv },
      ...(listo && { hechos: platica.current.hechos.slice(hechos.length), quitados: platica.current.quitados.slice(quitados.length) }),
    }
    guardaPlatica()
    const next: ChatMessage[] = [...antes, { role: 'user', content: q }]
    if (!listo) {
      askedByVoice.current = false
      if (v.estado === 'rechazo') { setMessages([...next, { role: 'assistant', content: v.text }]); return true }
      // La pregunta vuelve al cuadro para no tener que escribirla otra vez. Las tarjetas que ya se pusieron se quedan.
      setMessages(antes)
      devuelve(q)
      setProblem(v.estado === 'sin_red' ? (navigator.onLine ? v.text : SIN_RED) : v.text)
      return true
    }
    const tarjetas = porConfirmar(platica.current.lote).filter((p) => nuevos.has(p.id))
    const m = mueble as typeof mueble
    if (!m) {
      porLeerVoz.current = vozDe(tarjetas)
      // También si solo corrigió una: hay que volver a leerla. Si no cambió nada, no se vuelve a preguntar.
      if (huellaDeLote(platica.current.lote) !== huellaAntes) await preparaSi()
      setMessages([...next, { role: 'assistant', content: v.text }])
      return true
    }
    // Un mueble solo se abre de una vez en el Cotizador. Con otras tarjetas por confirmar se queda aquí con su botón, para no dejarlas atrás.
    const { c } = m, abre = c.abrir && !!c.inbox && !porConfirmar(platica.current.lote).length && aqui.current === '/asistente'
    const cupo = !abre || putQuoteInbox(business.id, c.inbox!)
    // Lo que contestó va siempre: puede traer la respuesta a otra pregunta del mismo mensaje.
    const suyo = /^(Revisa y confirma:|No tengo respuesta para eso\.)$/.test(v.text) ? '' : v.text
    const deLaApp = abre && cupo ? `${c.texto} Ya está en el Cotizador.` : c.sinAbrir ?? c.texto
    const dice = tarjetas.length ? v.text : [suyo, deLaApp].filter(Boolean).join('\n')
    if (!cupo) setProblem(SIN_ESPACIO)
    if (!abre) porLeerVoz.current = vozDe(tarjetas) ?? { title: c.inbox ? 'Cotización armada' : 'No pude armarla', lines: c.lines, cierre: 'Toca el botón para abrir.' }
    setMessages([...next, { role: 'assistant', content: dice }])
    // Esta es la que vale: la que estaba sin abrir se cambia por ella.
    if (abre && cupo) { quitaMueble(); lleva('/cotizador') }
    else if (!abre) tarjetaDe(c.lines, c.inbox)
    return true
  }

  /** Lo ya guardado se queda dicho en el chat y su tarjeta deja el lugar; vuelve si pide deshacer. */
  function recoge(): ChatMessage[] {
    const l = platica.current.lote
    if (!l || l.id === oculto || porConfirmar(l).length) return messages
    platica.current = { ...platica.current, oculto: l.id }
    setOculto(l.id)
    guardaPlatica()
    const dicho = l.pasos.filter((p) => p.estado === 'hecho').map((p) => dichoDePaso(p)).join(' ')
    return dicho ? [...messages, { role: 'assistant', content: dicho }] : messages
  }

  /** La pregunta que no se contestó vuelve al cuadro, antes de lo que haya escrito mientras tanto. */
  const devuelve = (q: string) => setText((t) => (t.trim() ? `${q}\n${t}` : q))

  const contextRef = useRef<string | undefined>(undefined)
  const guardando = useRef(false)
  const guardaSuelta = async (f: () => Promise<void>) => { guardando.current = true; try { await f() } finally { guardando.current = false } }
  async function send(question: string) {
    const q = question.trim()
    // Se está guardando una tarjeta suelta: hasta que termine no se sabe si hay que pasarla al lote.
    if (!q || busy || guardando.current) return
    paraSi()
    siListo.current = undefined
    voice.cancel()
    voice.clearError()
    // Sin señal ni se intenta: la pregunta se queda en el cuadro, y las tarjetas en su lugar.
    if (!navigator.onLine) { askedByVoice.current = false; setText(q); setProblem(SIN_RED); return }
    const antes = recoge()
    const next: ChatMessage[] = [...antes, { role: 'user', content: q }]
    conVoz.current = askedByVoice.current
    porLeerVoz.current = undefined
    setMessages(next)
    setFoto(undefined)
    setText('')
    setProblem('')
    setLink(undefined)
    setCitaIds([])
    setPideDeshacer(false)
    setBusy(true)
    try {
      await pasaAlLote()
      if (Date.now() > viejoHasta.current) {
        if (await turnoNuevo(q, antes)) return
        viejoHasta.current = Date.now() + VIEJO_MS
        // Lo que se platique por el ciclo viejo no queda en el hilo: al volver, empieza otro con lo que se ve.
        platica.current = { ...platica.current, hilo: undefined }
      }
      // El resumen se congela durante la conversación para que el caché de la API lo reuse (cuesta ~10 %). Se vuelve a
      // armar al empezar, después de confirmar algo, o si se menciona un cliente o producto que no venía en el resumen.
      const fresh = await businessContext(business, dayKey(Date.now(), business.timezone), next.map((m) => m.content).join(' '), actor)
      const ids = (t: string) => t.match(/\[[0-9a-f]{8}\]/g) ?? []
      if (!contextRef.current || ids(fresh).some((id) => !contextRef.current!.includes(id))) contextRef.current = `${fresh}\n${clavesParaCotizar(business)}`
      const context = contextRef.current
      const hay = enCotizador(business)
      // Este ciclo no tiene dónde ver las tarjetas: se le cuentan con la pregunta, sin que se vea en el chat.
      const vivas = [...renglonesVivos(platica.current.lote), ...armado()]
      const manda = [...antes.map((m) => (m.role === 'assistant' ? { ...m, content: m.content.split('\n').map(sinPrivado).join('\n') } : m)), { role: 'user' as const, content: vivas.length ? `${q}\n\n[Aviso de la app: en la pantalla hay esto por confirmar, todavía sin guardar:\n${vivas.map(sinPrivado).join('\n')}\nNo lo propongas otra vez. Si la persona corrige algo de ahí, proponlo completo con el mismo concepto o nombre y la app cambia la tarjeta.]` : q }]
      const answer = await askAssistant(manda, context, { cotiza: true, borrador: textoEnPantalla(business, hay.form, hay.cliente, hay.lines), avisos: true, zona: business.timezone })
      const act = answer.action
      if (act && (act.type as string) === 'cotizar_mueble') {
        const c = await prepararCotizacion(business, act, q, hay.form, hay)
        if (!c) { setMessages([...next, { role: 'assistant', content: answer.text }]); return }
        const abre = c.abrir && !!c.inbox && aqui.current === '/asistente'
        if (abre && !putQuoteInbox(business.id, c.inbox!)) { setMessages([...next, { role: 'assistant', content: c.sinAbrir ?? c.texto }]); setProblem(SIN_ESPACIO); return }
        if (!abre) leera({ title: c.inbox ? 'Cotización armada' : 'No pude armarla', lines: c.lines, open: { href: '', label: '', external: false }, run: async () => ({ message: '' }) })
        setMessages([...next, { role: 'assistant', content: `${abre ? c.texto : c.sinAbrir ?? c.texto}${abre ? ' Ya está en el Cotizador.' : ''}` }])
        if (abre) { quitaMueble(); lleva('/cotizador') }
        else tarjetaDe(c.lines, c.inbox)
        return
      }
      // Con algo ya en pantalla todo va junto: dos tarjetas sueltas de lo mismo se podrían guardar las dos.
      if (act && (act.type === 'venta' || ACTION_TYPES.includes(act.type)) && (porAbrir || porConfirmar(platica.current.lote).length || vivas.length)) {
        const dice = await sumaAlLote(act).catch((e: unknown) => (e instanceof Error ? e.message : 'No se pudo preparar.'))
        setMessages([...next, { role: 'assistant', content: `${answer.text}\n${dice}` }])
      } else if (act && act.type === 'venta') {
        // La venta propuesta queda como mensaje (para que el asistente sepa qué propuso) y como tarjeta para confirmar.
        const sale = act as SaleAction
        const plan = await planSale(business, sale).catch((e: unknown) => (e instanceof Error ? e.message : 'No se pudo preparar la venta'))
        leeraVenta(plan)
        setMessages([...next, { role: 'assistant', content: `${answer.text}\n[Venta propuesta: ${saleSummary(sale)}]` }])
        setPending({ action: sale, plan })
        saveAct(clave, sale)
      } else if (act && ACTION_TYPES.includes(act.type)) {
        const prep = await prepareAction(business, act as AppAction, actor).catch((e: unknown) => (e instanceof Error ? e.message : 'No se pudo preparar'))
        leera(prep)
        setMessages([...next, { role: 'assistant', content: `${answer.text}\n${propuesto(prep)}` }])
        setAccion(act as AppAction)
        setOther(prep)
        if (typeof prep !== 'string') saveAct(clave, act)
      } else if (act) {
        // Algo que esta versión todavía no sabe hacer: se dice, nunca un «listo» que no pasó.
        setMessages([...next, { role: 'assistant', content: 'Eso todavía no lo puede hacer esta versión. Actualiza la app: ciérrala y vuelve a abrirla con internet.' }])
      } else setMessages([...next, { role: 'assistant', content: answer.text }])
    } catch (e) {
      // La pregunta vuelve al cuadro para no tener que escribirla otra vez.
      askedByVoice.current = false
      setMessages(antes)
      devuelve(q)
      setProblem(e instanceof Error ? e.message : 'El asistente no pudo contestar.')
    } finally {
      setBusy(false)
    }
  }

  /** Lee la foto (o el chat que se compartió) y abre lo que toca: el ticket aquí mismo, y un mueble o un chat en el Cotizador. */
  async function leerFoto(que: { files?: File[]; sobran?: number; text?: string; recortado?: boolean; clase?: ClaseFoto }) {
    if (busy || guardando.current) return
    paraSi()
    voice.clearError()
    setProblem(que.sobran ? `Solo leo 4 fotos a la vez: ${que.sobran === 1 ? 'manda la otra' : `manda las otras ${que.sobran}`} después.` : ''); setLink(undefined); setCitaIds([]); setTicket(undefined); setOtras([])
    setBusy(true)
    let f = foto
    const antes = messages
    const next: ChatMessage[] = [...messages, { role: 'user', content: que.clase === 'mueble' ? 'No, es un mueble.' : que.clase === 'ticket' ? 'No, es un ticket.' : que.text ? 'Cotiza este chat.' : que.files && que.files.length > 1 ? `Te mandé ${que.files.length} fotos.` : que.files ? 'Te mandé una foto.' : 'Vuelve a leerla.' }]
    const di = (content: string) => setMessages([...next, { role: 'assistant', content: que.recortado ? `${content} El chat es largo: leí solo lo último.` : content }])
    const abreTicket = (fotos: { data: string; preview: string }[], texto: string) => { setTicket(fotos[0]); setOtras(fotos.slice(1)); di(fotos.length > 1 ? `${texto} Empiezo con la primera foto; al terminar sigo con ${fotos.length === 2 ? 'la otra' : `las otras ${fotos.length - 1}`}.` : texto) }
    try {
      await pasaAlLote()
      if (que.files) f = { fotos: await prepararFotos(que.files), text: '' }
      else if (que.text) f = { fotos: [], text: que.text }
      if (!f) return
      setMessages(next)
      // Ya se sabe que es un ticket: no hace falta volver a preguntar qué es.
      if (que.clase === 'ticket') { setFoto({ ...f, clase: 'ticket' }); abreTicket(f.fotos, 'Va, la leo como ticket de compra.'); return }
      setFoto({ ...f, clase: undefined })
      const products = await listProducts(business.id)
      const g = await analyzeFurniture({ ...(f.fotos.length > 0 && { images: f.fotos.map((x) => x.data), mediaType: 'image/jpeg' }), text: f.text, catalog: await listaParaFotos(business, products), ficha: 1, diseno: 1, ...(que.clase && { clase: que.clase }) })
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

  /** Tocar cualquier botón, campo o tarjeta (la cámara también) es seguir con el dedo: ya no se espera el «sí». Parar tiene lo suyo. */
  const conElDedo = (e: MouseEvent) => {
    const t = e.target as Element
    if (siVivo.current && !t.closest('.si-voz') && t.closest('button, a, input, textarea, label, .lote-caja')) paraSi()
  }

  return (
    <div className="chat" onClickCapture={conElDedo}>
      <div className="row-between">
        <h1>Asistente</h1>
        {canSpeak() && (
          <button type="button" className="btn ghost small" aria-pressed={readAloud} onClick={() => { const on = !readAloud; paraSi(); setReadAloud(on); setVoiceOn(on) }} title={readAloud ? 'No leer las respuestas' : 'Leer las respuestas en voz alta'}>
            {readAloud ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />} {readAloud ? 'Voz' : 'Sin voz'}
          </button>
        )}
        {messages.length > 0 && !busy && <button type="button" className="link" onClick={() => { paraSi(); cadena.current = 0; voice.cancel(); voice.clearError(); setMessages([]); setPending(undefined); quitaMueble(); setLink(undefined); setCitaIds([]); platica.current = { hechos: [], quitados: [] }; ponLote(undefined, {}); setPideDeshacer(false); setTicket(undefined); setOtras([]); setFoto(undefined); stopSpeaking(); contextRef.current = undefined }}>Nueva conversación</button>}
      </div>
      {readAloud && canSpeak() && canDictate() && (
        <label className="check si-switch"><input type="checkbox" checked={conSi} onChange={(e) => { paraSi(); setConSi(e.target.checked); setSiOn(e.target.checked) }} /><span>Guardar diciendo «sí» (cosas sencillas, hasta $5,000)</span></label>
      )}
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
        {busy && <div className="bubble assistant typing" role="status" aria-label={paso || 'Pensando…'}>{paso && <span>{paso}</span>}<i /><i /><i /></div>}
        {pending && typeof pending.plan !== 'string' && (
          <SaleCard plan={pending.plan} currency={business.currency} onEscoger={escogeCliente} onCancel={() => { setPending(undefined); setMessages((m) => [...m, { role: 'assistant', content: 'Listo, no registré la venta.' }]) }}
            onConfirm={() => guardaSuelta(async () => {
              const sale = await executeSale(business, pending.action)
              contextRef.current = undefined
              void notifySale(business, sale.id, actor)
              setPending(undefined)
              setMessages((m) => [...m, { role: 'assistant', content: `Venta registrada por ${formatMoney(sale.amountCents, business.currency)}.` }])
              navigate(`/venta/${sale.id}/comprobante`, { state: { nueva: true, from: '/asistente' } })
            })} />
        )}
        {pending && typeof pending.plan === 'string' && <p className="error" role="alert">{pending.plan}</p>}
        {other && typeof other !== 'string' && (
          <ActionCard prep={other} onEscoger={escoge} onCancel={() => { quitaMueble(); if (porAbrir) avisa('quitados', ['la cotización armada']); if (!other.open) setMessages((m) => [...m, { role: 'assistant', content: 'Listo, no hice el cambio.' }]) }}
            onOpen={(e) => {
              if (porAbrir && !putQuoteInbox(business.id, porAbrir)) { e.preventDefault(); setProblem(SIN_ESPACIO); return }
              setPorAbrir(undefined); setOther(undefined)
            }}
            onConfirm={() => guardaSuelta(async () => {
              const r = await other.run()
              contextRef.current = undefined
              if (r.job) notifyTeam(business.id, jobNotice({ ...r.job, by: actor.name }), actor.id)
              if (r.payment) void notifyPayment(business, r.payment.contactId, r.payment.cents, actor)
              setOther(undefined)
              setMessages((m) => [...m, { role: 'assistant', content: r.message }])
              if (r.link) setLink(r.link)
              setCitaIds(r.calendario ? [r.calendario.citaId] : [])
            })} />
        )}
        {other && typeof other === 'string' && <p className="error" role="alert">{other}</p>}
        {lote && (lote.id !== oculto || pideDeshacer || porConfirmar(lote).length > 0) && <div className="lote-caja" inert={siEstado === 'guardando'} onClickCapture={() => { cadena.current = 0; paraSi() }}><LoteCard key={lote.id} lote={lote} currency={business.currency} ventas={Object.fromEntries(Object.entries(preps).map(([id, p]) => [id, p.venta]))} pideDeshacer={pideDeshacer}
          onConfirmar={confirmaLote} onQuitar={quitaDelLote} onEscoger={escogeEnLote} onAbrir={abreDelLote} onDeshacer={deshaceLote} /></div>}
        {citas.map((cita) => <CalendarButton key={cita.appointment.id} event={cita.event} business={business} primary cual={citas.length > 1 ? `${cita.event.title}, ${formatDay(cita.event.date)}${cita.event.time ? ` ${formatTime(cita.event.time).toLowerCase()}` : ''}` : undefined} onSent={() => { markInCalendar(cita.appointment, cita.event); setTimeout(() => end.current?.scrollIntoView({ block: 'end' }), 50) }} />)}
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
        {/* Aquí y no junto a las tarjetas: con el micrófono abierto, el aviso y «Parar» se ven aunque suba a revisarlas. */}
        <SiVoz estado={siEstado} aviso={siAviso} onParar={() => paraSi()} />
        {aviso && <p className="error" role="alert">{aviso}</p>}
        <form className="chat-form" onSubmit={(e) => { e.preventDefault(); cadena.current = 0; void send(text) }}>
          <textarea ref={caja} aria-label="Tu pregunta" rows={2} value={text} placeholder={voice.listening ? 'Te escucho… toca ■ al terminar' : 'Escribe o toca el micrófono'} maxLength={2000} readOnly={voice.listening} onChange={(e) => { paraSi(); setText(e.target.value); voice.clearError() }} />
          <button type="button" className={`btn ${voice.listening ? 'expense mic-on' : 'ghost'}`} disabled={busy} aria-pressed={voice.listening}
            aria-label={voice.listening ? 'Terminar y mandar' : 'Dictar con la voz'} onClick={() => { paraSi(); cadena.current = 0; setProblem(''); voice.toggle(text) }}>
            {voice.listening ? <Square aria-hidden /> : <Mic aria-hidden />}
          </button>
          <input ref={camara} type="file" accept="image/*" multiple hidden onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) void leerFoto({ files: fs.slice(0, 4), sobran: Math.max(0, fs.length - 4) }) }} />
          {/* Sin nada escrito, el segundo botón es la cámara (mueble, chat o ticket: se reconoce solo); al escribir se vuelve «Enviar». */}
          {/* Cada botón con su `key`: si React reusara el de cancelar para «Enviar», el mismo toque mandaría el mensaje. */}
          {voice.listening
            ? <button key="cancelar" type="button" className="btn ghost" aria-label="Cancelar el dictado" title="Cancelar el dictado" onClick={voice.cancel}><X aria-hidden /></button>
            : seParaTurno
            ? <button key="parar" type="button" className="btn ghost" aria-label="Detener la respuesta" title="Detener la respuesta" onClick={() => para.current?.abort()}><Square aria-hidden /></button>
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
