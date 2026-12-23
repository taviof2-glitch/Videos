// Dictado: convierte la voz en texto con el reconocimiento de voz del propio navegador (gratis, sin enviar audio a nuestro servidor).
import { useEffect, useRef, useState, type RefObject } from 'react'
import { useLocation } from 'react-router-dom'
import { micOpen } from './speech'

interface Alternative { transcript: string; confidence?: number }
interface Result { isFinal: boolean; 0: Alternative; length: number }
interface ResultEvent { resultIndex: number; results: { length: number; [i: number]: Result } }
export interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onstart: (() => void) | null
  onresult: ((e: ResultEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type RecognitionCtor = new () => Recognition

function ctor(): RecognitionCtor | undefined {
  const w = globalThis as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export const canDictate = () => !!ctor()

export interface Part {
  text: string
  final: boolean
  /** Final sin confianza que llegó sin parcial antes: Android lo manda como adelanto y el siguiente lo corrige. */
  previo?: boolean
  /** Final que llegó pegado al anterior y sin parcial antes: nadie habla tan rápido, es el mismo repetido. */
  eco?: boolean
}

const NUMERO = /\d|(?<!\p{L})(uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|veinte|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|medio|media)(?!\p{L})/iu

const DE_MEDIDA = /^(por|x|y|con|punto|coma|mm|cm|m|metros?|cent[ií]metros?|mil[ií]metros?|pulgadas?|pesos)$/iu

/**
 * Una frase de cinco palabras o más que apenas trae números («Agenda a Lupita mañana a las 10»). Nadie la dice dos veces
 * seguidas; las medidas y las piezas cortas («33», «2 laterales de 60 por 40») sí.
 */
function esFrase(t: string): boolean {
  const p = t.split(/\s+/).map((x) => x.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean)
  return p.length >= 5 && p.filter((x) => NUMERO.test(x) || DE_MEDIDA.test(x)).length * 2 < p.length
}

/** ¿`t` es otra vez lo que ya se tenía (igual, o con más al final)? */
function repite(prev: Part, t: Part): boolean {
  const a = prev.text.toLowerCase(), b = t.text.toLowerCase()
  if (!b.startsWith(a)) return false
  if (prev.previo || t.eco) return true
  // Sin señal del navegador: las palabras repetidas son del navegador, pero los números repetidos («33, 33») son medidas y se quedan.
  return (!NUMERO.test(a) || esFrase(a)) && (b.length === a.length || /[^\p{L}\p{N}]/u.test(b[a.length]))
}

/**
 * Junta los resultados en un solo texto. Cada resultado es un pedazo distinto; pero en Chrome de Android un resultado final a
 * veces trae otra vez lo dicho hasta ahí: ese reemplaza a lo que ya se tenía en vez de repetirlo.
 */
export function joinResults(parts: Part[]): string {
  const out: Part[] = []
  for (const p of parts) {
    const t = { ...p, text: p.text.trim() }
    if (!t.text) continue
    const last = out[out.length - 1]
    if (out.length > 1 && repite({ ...last, text: out.map((x) => x.text).join(' ') }, t)) out.length = 0
    else if (last && repite(last, t)) out.pop()
    out.push(t)
  }
  return out.map((x) => x.text).join(' ')
}

const SIES = new Set(['si', 'si confirmo', 'confirmo', 'si guardalo', 'guardalo', 'si por favor'])

/** ¿La frase completa es un «sí» y nada más? */
export function esSi(texto: string): boolean {
  if (/[¿?]/.test(texto)) return false
  return SIES.has(llano(texto))
}
const llano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const NOES = new Set(['no', 'no no', 'no gracias', 'no guardes', 'no lo guardes', 'no lo guardes no', 'mejor no', 'todavia no', 'cancela', 'cancelar', 'cancelalo'])

/** Lo que contestó: `nada` si no se oyó o fue el propio teléfono; `dudoso`, un «sí» que no se oyó claro. */
export type Contesta = 'si' | 'no' | 'nada' | 'dudoso' | { dijo: string }
/** Las últimas palabras de lo leído: lo que el micrófono alcanza a oír del propio teléfono. */
const COLA = 8

/** Entiende la respuesta a «¿Lo guardo?». `leido`: lo que acaba de decir el teléfono, para no tomarlo como respuesta. */
export function queContesto(texto: string, leido: string): Contesta {
  const l = llano(leido).split(' '), dichas = texto.trim().split(/\s+/).filter((x) => llano(x))
  const igual = (a: string[], b: string[]) => a.join(' ') === b.join(' ')
  // «…lo guardo? sí»: se quita el principio que es el final de lo leído.
  for (let n = Math.min(l.length, dichas.length); n > 0; n--) {
    if (igual(dichas.slice(0, n).map(llano), l.slice(-n))) { dichas.splice(0, n); break }
  }
  const queda = dichas.join(' '), t = llano(queda)
  if (!t) return 'nada'
  if (NOES.has(t)) return 'no'
  const hay = (en: string[]) => ` ${en.join(' ')} `.includes(` ${t} `)
  if (hay(l.slice(-COLA)) || (dichas.length >= 3 && hay(l))) return 'nada'
  return esSi(queda) ? 'si' : { dijo: queda }
}

const ERRORS: Record<string, string> = {
  'not-allowed': 'Da permiso de usar el micrófono para dictar (en los ajustes del navegador).',
  'service-not-allowed': 'Este navegador no deja dictar aquí. Usa el micrófono del teclado.',
  'audio-capture': 'No se encontró el micrófono.',
  network: 'Para dictar se necesita internet.',
}
const OTRA_VEZ = 'No se pudo dictar. Vuelve a intentar.'
const CORTADO = 'Se cortó el dictado. Lo que dijiste quedó escrito: revísalo.'

/** Silencio con el que se da por terminado el dictado. */
export const SILENCIO_MS = 2500
/** Lo que se espera a que empiece a hablar. */
const EMPEZAR_MS = 8000
/** Un final tan pegado al anterior es el mismo repetido. */
const ECO_MS = 300
const REABRIR_MS = 120
/** Lo que se espera el último resultado después de parar: en iPhone a veces nunca avisa que terminó. */
const CERRAR_MS = 2000

export interface Avisos {
  onText: (t: string) => void
  onDone: (t: string) => void
  onError: (e: string) => void
  onListening: (l: boolean) => void
}

/** Un dictado, sin React para poder probarlo. Puede abrir el micrófono varias veces: el navegador lo corta cuando quiere. */
export function crearDictado(C: RecognitionCtor, avisa: Avisos, silencioMs = SILENCIO_MS) {
  let activo = false
  let cerrando = false
  let rec: Recognition | undefined
  /** Lo que había en la caja, lo de sesiones anteriores del micrófono, y todo junto. */
  let prefijo = '', base = '', texto = ''
  let silencio: ReturnType<typeof setTimeout> | undefined
  let otro: ReturnType<typeof setTimeout> | undefined

  /** Suelta el micrófono: lo que mande después esa sesión ya no cuenta. */
  function suelta(abortar: boolean) {
    const r = rec
    rec = undefined
    if (!r) return
    r.onstart = r.onresult = r.onerror = r.onend = null
    if (abortar) try { r.abort() } catch { /* ya estaba cerrado */ }
  }

  function apaga(abortar: boolean) {
    clearTimeout(silencio)
    clearTimeout(otro)
    silencio = otro = undefined
    suelta(abortar)
    activo = cerrando = false
    micOpen(false)
  }

  function termina(o: { manda: boolean; error?: string; abortar?: boolean }) {
    if (!activo) return
    apaga(o.abortar ?? false)
    avisa.onListening(false)
    if (o.error) avisa.onError(o.error)
    if (o.manda && texto.trim() && texto !== prefijo) avisa.onDone(texto)
  }

  const callado = () => texto === prefijo
  const acaba = (abortar: boolean) => termina({ manda: true, abortar, error: callado() ? 'No te escuché. Vuelve a intentar.' : undefined })

  function para() {
    if (!activo || cerrando) return
    if (!rec) return acaba(false)
    cerrando = true
    clearTimeout(silencio)
    otro = setTimeout(() => acaba(true), CERRAR_MS)
    try { rec.stop() } catch { acaba(true) }
  }

  function espera(ms: number) {
    clearTimeout(silencio)
    silencio = setTimeout(para, ms)
  }

  function abre(primera: boolean) {
    const r = new C()
    rec = r
    r.lang = 'es-MX'
    r.continuous = true
    r.interimResults = true
    /** Por número de resultado: si tuvo parcial, y cómo llegó su final. */
    const vistos: { final: boolean; previo?: boolean; eco?: boolean }[] = []
    let ultimoFinal = -Infinity
    // El reloj arranca cuando ya se está oyendo, no mientras se contesta el permiso del micrófono.
    r.onstart = () => { if (primera && callado()) espera(EMPEZAR_MS) }
    r.onresult = (e) => {
      const ahora = Date.now()
      const parts: Part[] = []
      for (let i = 0; i < e.results.length; i++) {
        const { isFinal, 0: alt } = e.results[i]
        const antes = vistos[i]
        if (!antes?.final) {
          const directo = isFinal && !antes
          vistos[i] = { final: isFinal, previo: directo && alt.confidence === 0, eco: directo && ahora - ultimoFinal < ECO_MS }
          if (isFinal) ultimoFinal = ahora
        }
        parts.push({ text: alt.transcript, final: isFinal, previo: vistos[i].previo, eco: vistos[i].eco })
      }
      const dicho = joinResults(parts)
      // iPhone a veces cierra con un resultado vacío: no se borra lo que ya estaba.
      if (!dicho) return
      const nuevo = [base, dicho].filter(Boolean).join(' ')
      if (nuevo === texto) return
      texto = nuevo
      if (!cerrando) espera(silencioMs)
      avisa.onText(texto)
    }
    r.onerror = (e) => {
      if (e.error === 'no-speech') return // sigue `onend`
      // Cualquier otra falla deja la frase a medias: se queda en la caja y no se manda.
      termina({ manda: false, abortar: true, error: ERRORS[e.error] ?? (callado() ? OTRA_VEZ : CORTADO) })
    }
    r.onend = () => {
      suelta(false)
      if (cerrando) return acaba(false)
      // El navegador cortó antes de tiempo: se vuelve a abrir y el reloj de silencio sigue corriendo.
      base = texto
      if (!silencio) espera(EMPEZAR_MS) // ni siquiera avisó que empezó: que no se quede reabriendo sin fin
      otro = setTimeout(() => {
        try { abre(false) } catch { termina({ manda: false, error: callado() ? OTRA_VEZ : CORTADO }) }
      }, REABRIR_MS)
    }
    r.start()
  }

  return {
    listening: () => activo,
    start(prefix = '') {
      if (activo) return
      activo = true
      prefijo = base = texto = prefix.trim()
      avisa.onError('')
      micOpen(true)
      try {
        abre(true)
      } catch {
        termina({ manda: false, abortar: true, error: OTRA_VEZ })
        return
      }
      if (activo) avisa.onListening(true)
    },
    /** Termina y manda lo dicho. */
    stop: para,
    /** Se fue a otra app o entró una llamada: deja lo dicho en la caja, sin mandarlo. */
    interrupt() { termina({ manda: false, abortar: true, error: callado() ? undefined : CORTADO }) },
    /** Se arrepintió: la caja queda como estaba antes de dictar. */
    cancel() {
      if (!activo) return
      termina({ manda: false, abortar: true })
      if (!callado()) avisa.onText(prefijo)
    },
    /** Se cerró la pantalla: se apaga sin avisar nada. */
    dispose() { if (activo) apaga(true) },
  }
}

/** Lo que se espera a que el micrófono abra: el iPhone puede no abrirlo sin un toque, y no siempre lo dice. */
const ABRIR_MS = 4000
/** Lo que se espera el «sí»; si no llega, se deja de oír. */
export const ESPERA_SI_MS = 8000
/** Silencio después de lo último que se oyó: que alcance a decir «sí… bueno, no». */
const REMATE_MS = 1500
/** Aunque la tele siga hablando, ya no se oye más. */
const TOPE_SI_MS = 25_000

/**
 * Oye una sola respuesta, una sola vez: nunca vuelve a abrir el micrófono. `sin_microfono`: no se pudo abrir; `cortado`: falló
 * a media respuesta. Ante cualquier duda no contesta «si».
 */
export function escucharSi(leido: string, avisa: { onOye: () => void; onFin: (r: Contesta | 'sin_microfono' | 'cortado') => void }, C: RecognitionCtor | undefined = ctor()): { cancel: () => void } {
  let rec: Recognition | undefined, vivo = true, abierto = false, cerrando = false
  let texto = '', firme = false, seguro = true
  /** Todo lo que pareció una respuesta, aunque el navegador después lo haya quitado. */
  const oidas = new Set<string>()
  let abrir: ReturnType<typeof setTimeout> | undefined, espera: ReturnType<typeof setTimeout> | undefined, remate: ReturnType<typeof setTimeout> | undefined, tope: ReturnType<typeof setTimeout> | undefined

  function apaga(abortar: boolean) {
    vivo = false
    for (const t of [abrir, espera, remate, tope]) clearTimeout(t)
    const r = rec
    rec = undefined
    if (r) {
      r.onstart = r.onresult = r.onerror = r.onend = null
      if (abortar) try { r.abort() } catch { /* ya estaba cerrado */ }
    }
    micOpen(false)
  }
  function fin(r: Contesta | 'sin_microfono' | 'cortado', abortar = true) {
    if (!vivo) return
    apaga(abortar)
    avisa.onFin(r)
  }
  /** Con todo lo que se oyó. Un «sí» solo vale si el navegador ya lo dio por firme y nunca se oyó algo más: «sí… bueno no» que se quedó en «sí» no vale. */
  function juzga(abortar: boolean) {
    const r = queContesto(texto, leido), solo = [...oidas].every((x) => llano(texto).startsWith(x))
    fin(r === 'si' && !(firme && seguro && solo) ? 'dudoso' : r, abortar)
  }
  function para() {
    if (!vivo || cerrando) return
    cerrando = true
    clearTimeout(remate); clearTimeout(espera)
    remate = setTimeout(() => juzga(true), CERRAR_MS)
    try { rec!.stop() } catch { juzga(true) }
  }

  if (!C) { avisa.onFin('sin_microfono'); return { cancel: () => undefined } }
  micOpen(true)
  try {
    const r = new C()
    rec = r
    r.lang = 'es-MX'; r.continuous = true; r.interimResults = true
    r.onstart = () => {
      if (abierto) return
      abierto = true
      clearTimeout(abrir)
      espera = setTimeout(para, ESPERA_SI_MS)
      tope = setTimeout(() => fin('nada'), TOPE_SI_MS)
      avisa.onOye()
    }
    r.onresult = (e) => {
      const parts: Part[] = []
      let todoFirme = true, claro = true
      for (let i = 0; i < e.results.length; i++) {
        const { isFinal, 0: alt } = e.results[i]
        if (!alt.transcript.trim()) continue
        if (!isFinal) todoFirme = false
        // Cero o nada es que el navegador no lo sabe, no que se oyó mal.
        if (alt.confidence && alt.confidence < 0.5) claro = false
        parts.push({ text: alt.transcript, final: isFinal })
      }
      const dicho = joinResults(parts)
      if (!dicho) return
      const cambio = dicho !== texto
      texto = dicho; firme = todoFirme; seguro = claro
      if (queContesto(dicho, leido) !== 'nada') oidas.add(llano(dicho))
      if (cerrando || !cambio) return
      clearTimeout(remate)
      // Si solo se ha oído al propio teléfono, se sigue esperando la respuesta.
      if (queContesto(texto, leido) === 'nada') return
      clearTimeout(espera)
      remate = setTimeout(para, REMATE_MS)
    }
    r.onerror = (e) => {
      if (e.error === 'no-speech') return // sigue `onend`
      fin(abierto && !/not-allowed$/.test(e.error) ? 'cortado' : 'sin_microfono')
    }
    r.onend = () => (abierto ? juzga(false) : fin('sin_microfono', false))
    abrir = setTimeout(() => fin('sin_microfono'), ABRIR_MS)
    r.start()
  } catch { fin('sin_microfono') }
  return { cancel: () => { if (vivo) apaga(true) } }
}

/**
 * Dictar en un campo de texto. `onText` recibe el texto mientras se habla; `onDone` el texto final cuando se termina
 * (al tocar otra vez el botón o al dejar de hablar). `silencioMs`: cuánto silencio se aguanta antes de terminar solo.
 */
export function useDictation(onText: (t: string) => void, onDone: (t: string) => void, silencioMs = SILENCIO_MS) {
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const dictado = useRef<ReturnType<typeof crearDictado> | null>(null)
  const { pathname } = useLocation()
  const cbs = useRef({ onText, onDone })
  useEffect(() => {
    cbs.current = { onText, onDone }
  })
  useEffect(() => {
    const sale = () => { if (document.visibilityState === 'hidden') dictado.current?.interrupt() }
    document.addEventListener('visibilitychange', sale)
    return () => {
      document.removeEventListener('visibilitychange', sale)
      dictado.current?.dispose()
    }
  }, [])

  // El Asistente y el Cotizador siguen vivos al cambiar de pantalla: el micrófono no se queda abierto ni manda lo que oiga allá.
  useEffect(() => () => dictado.current?.interrupt(), [pathname])

  function start(prefix = '') {
    const C = ctor()
    if (!C) {
      setError(ERRORS['service-not-allowed'])
      return
    }
    dictado.current = crearDictado(C, { onText: (t) => cbs.current.onText(t), onDone: (t) => cbs.current.onDone(t), onError: setError, onListening: setListening }, silencioMs)
    dictado.current.start(prefix)
  }

  return {
    listening,
    error,
    /** Empieza a escuchar, o termina (y manda) si ya estaba escuchando. */
    toggle: (prefix?: string) => (dictado.current?.listening() ? dictado.current.stop() : start(prefix)),
    /** Deja de escuchar sin mandar nada y regresa el texto a como estaba. */
    cancel: () => dictado.current?.cancel(),
    /** Ya se mandó: el aviso del dictado anterior no tiene por qué seguir ahí. */
    clearError: () => setError(''),
  }
}

/** Mientras se dicta, la caja enseña lo último que se oyó y no el principio. */
export function useVerLoUltimo(caja: RefObject<HTMLTextAreaElement | HTMLInputElement | null>, text: string, listening: boolean) {
  useEffect(() => {
    const el = caja.current
    if (!el || !listening) return
    el.scrollTo(el instanceof HTMLInputElement ? el.scrollWidth : 0, el.scrollHeight)
  }, [caja, text, listening])
}
