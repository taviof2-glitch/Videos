// Leer en voz alta las respuestas del asistente (voz del propio teléfono, gratis). Para usarlo con las manos ocupadas.

const KEY = 'assistant:voice'
const KEY_SI = 'assistant:si'

export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window

export function voiceOn(): boolean {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}
export function setVoiceOn(on: boolean): void {
  try { localStorage.setItem(KEY, on ? '1' : '0') } catch { /* sin almacenamiento: solo dura esta vez */ }
  if (!on) stopSpeaking()
}

/** Guardar diciendo «sí»: prendido mientras no lo apaguen. Solo funciona con la voz prendida. */
export function siOn(): boolean {
  try { return localStorage.getItem(KEY_SI) !== '0' } catch { return false }
}
export function setSiOn(on: boolean): void {
  try { localStorage.setItem(KEY_SI, on ? '1' : '0') } catch { /* sin almacenamiento: solo dura esta vez */ }
}

function pesos(menos: string, entero: string, centavos?: string): string {
  const c = Number((centavos ?? '').padEnd(2, '0').slice(0, 2))
  return `${menos ? 'menos ' : ''}${entero} ${entero === '1' ? 'peso' : 'pesos'}${c ? ` con ${c} ${c === 1 ? 'centavo' : 'centavos'}` : ''}`
}

/** «60*40», «60 x 40», «60cm*40cm»: el signo entre dos medidas se dice «por». */
const MEDIDA_POR = /(\d(?: ?(?:mm|cm|m|in|pulg))?["”']*)( ?)[*xX×]\2(?=\d)/g

/** Quita lo que no se lee bien en voz alta: asteriscos, viñetas, enlaces y lo que va entre corchetes. */
export function speakable(text: string): string {
  return text
    .replace(/\[[^\]]*\]/g, '')
    .replace(/https?:\/\/\S+/g, 'el enlace')
    .replace(MEDIDA_POR, '$1 por ')
    // Pegado entre letras o números deja un espacio: «60_40» no es 6040.
    .replace(/(?<=[\p{L}\p{N}])[*_#`>•]+(?=[\p{L}\p{N}])/gu, ' ')
    .replace(/[*_#`>•]/g, '')
    .replace(/([-−]?)\$(\d+(?:,\d{3})*)(?:\.(\d{1,2}))?/g, (_, menos: string, entero: string, centavos?: string) => pesos(menos, entero, centavos))
    .replace(/\s+/g, ' ')
    .trim()
}

/** Lo que se dice de una tarjeta por confirmar: título y todos sus renglones. Aquí los corchetes sí cuentan: son parte del dato. */
export function cardText(title: string, lines: string[], cierre = 'Falta que lo confirmes en la pantalla.'): string {
  const frases = [title, ...lines, cierre]
    .map((l) => speakable(l.replace(/[[\]]/g, '').replace(/\s*×\s*/g, ' por ').replace(/\s+[·—]\s+/g, ', ')))
    .filter(Boolean)
  return frases.map((f) => (/[.!?:;]$/.test(f) ? f : `${f}.`)).join(' ')
}

/** Parte lo largo en frases: algunos teléfonos Android se callan a la mitad si se les da un texto largo de una vez. */
export function enPartes(text: string, max = 180): string[] {
  const out: string[] = []
  let parte = ''
  const cierra = () => { if (parte) out.push(parte); parte = '' }
  for (const frase of text.split(/(?<=[.!?;:]) /)) {
    if (parte && parte.length + 1 + frase.length > max) cierra()
    for (const palabra of frase.split(' ').filter(Boolean)) {
      if (parte && parte.length + 1 + palabra.length > max) cierra()
      parte = parte ? `${parte} ${palabra}` : palabra
    }
  }
  cierra()
  return out
}

// Con el micrófono abierto no se habla: el dictado escribiría lo que dice el propio teléfono.
let mic = false

/** Lo llama el dictado al abrir y cerrar el micrófono: al abrirlo, calla la voz. */
export function micOpen(open: boolean): void {
  mic = open
  if (open) stopSpeaking()
}

/** Lo que se está leyendo para guardarlo con un «sí»: hay que saber si se oyó completo. */
interface Lectura { us: SpeechSynthesisUtterance[]; faltan: number; reloj?: ReturnType<typeof setTimeout>; arranque?: ReturnType<typeof setTimeout>; fin: (completa: boolean) => void }
let lectura: Lectura | undefined
function acaba(l: Lectura, completa: boolean): void {
  if (lectura !== l) return
  lectura = undefined
  clearTimeout(l.reloj)
  clearTimeout(l.arranque)
  l.fin(completa)
}
/** Calla lo que se esté diciendo; una lectura a medias cuenta como interrumpida aunque el navegador diga que terminó. */
function calla(): void {
  const l = lectura
  if (l) acaba(l, false)
  window.speechSynthesis.cancel()
}

function encola(text: string): SpeechSynthesisUtterance[] {
  const us: SpeechSynthesisUtterance[] = []
  const s = window.speechSynthesis
  const voces = s.getVoices()
  const voice = voces.find((v) => v.lang === 'es-MX') ?? voces.find((v) => v.lang.startsWith('es'))
  for (const parte of enPartes(text)) {
    const u = new SpeechSynthesisUtterance(parte)
    u.lang = 'es-MX'
    if (voice) u.voice = voice
    u.rate = 1.05
    us.push(u)
  }
  return us
}
const di = (us: SpeechSynthesisUtterance[]) => { for (const u of us) window.speechSynthesis.speak(u) }

export function speak(text: string): void {
  if (!canSpeak() || mic) return
  const t = speakable(text)
  if (!t) return
  calla()
  di(encola(t))
}

/** Lee una tarjeta por confirmar. Se forma después de lo que ya se esté diciendo: va tras `speak(respuesta)`, sin cortarla. */
export function readCard(title: string, lines: string[], cierre?: string): void {
  if (!canSpeak() || mic) return
  di(encola(cardText(title, lines, cierre)))
}

/** Nadie habla más rápido: un teléfono sin voz en español «termina» al instante sin haber dicho nada. */
const LETRAS_POR_S = 45
const ARRANQUE_MS = 6000

/**
 * Lee todo y avisa una vez cómo acabó: `true` solo si terminó sola, sin fallas y sin que nadie la callara. Con el micrófono
 * abierto, o sin voz en el teléfono, avisa `false` de una vez. Se revisa pedazo por pedazo: con uno que no se oyó, no se leyó completo.
 */
export function leerCompleto(text: string, fin: (completa: boolean) => void): void {
  if (!canSpeak() || mic || !text.trim()) return fin(false)
  calla()
  const us = encola(text)
  // Se guardan aquí: Chrome a veces tira las frases en espera y entonces nunca avisa que terminó.
  const l: Lectura = { us, faltan: us.length, fin }
  lectura = l
  let desde = Date.now()
  for (const u of us) {
    const letras = u.text.replace(/[^\p{L}\p{N}]/gu, '').length
    u.onstart = () => { clearTimeout(l.arranque); desde = Date.now() }
    u.onend = () => {
      if (lectura !== l) return
      if ((Date.now() - desde) / 1000 < letras / LETRAS_POR_S) return calla()
      desde = Date.now()
      if (!--l.faltan) acaba(l, true)
    }
    u.onerror = () => { if (lectura === l) calla() }
  }
  // El iPhone puede negarse a hablar sin un toque, y no lo dice.
  l.arranque = setTimeout(() => { if (lectura === l) calla() }, ARRANQUE_MS)
  l.reloj = setTimeout(() => { if (lectura === l) calla() }, 15_000 + text.length * 200)
  di(us)
}

export function stopSpeaking(): void {
  if (canSpeak()) calla()
}
