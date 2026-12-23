// Leer en voz alta las respuestas del asistente (voz del propio teléfono, gratis). Para usarlo con las manos ocupadas.

const KEY = 'assistant:voice'

export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window

export function voiceOn(): boolean {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}
export function setVoiceOn(on: boolean): void {
  try { localStorage.setItem(KEY, on ? '1' : '0') } catch { /* sin almacenamiento: solo dura esta vez */ }
  if (!on) stopSpeaking()
}

function pesos(menos: string, entero: string, centavos?: string): string {
  const c = Number((centavos ?? '').padEnd(2, '0').slice(0, 2))
  return `${menos ? 'menos ' : ''}${entero} ${entero === '1' ? 'peso' : 'pesos'}${c ? ` con ${c} ${c === 1 ? 'centavo' : 'centavos'}` : ''}`
}

/** Quita lo que no se lee bien en voz alta: asteriscos, viñetas, enlaces y lo que va entre corchetes. */
export function speakable(text: string): string {
  return text
    .replace(/\[[^\]]*\]/g, '')
    .replace(/https?:\/\/\S+/g, 'el enlace')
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

function encola(text: string): void {
  const s = window.speechSynthesis
  const voces = s.getVoices()
  const voice = voces.find((v) => v.lang === 'es-MX') ?? voces.find((v) => v.lang.startsWith('es'))
  for (const parte of enPartes(text)) {
    const u = new SpeechSynthesisUtterance(parte)
    u.lang = 'es-MX'
    if (voice) u.voice = voice
    u.rate = 1.05
    s.speak(u)
  }
}

export function speak(text: string): void {
  if (!canSpeak() || mic) return
  const t = speakable(text)
  if (!t) return
  window.speechSynthesis.cancel()
  encola(t)
}

/** Lee una tarjeta por confirmar. Se forma después de lo que ya se esté diciendo: va tras `speak(respuesta)`, sin cortarla. */
export function readCard(title: string, lines: string[], cierre?: string): void {
  if (!canSpeak() || mic) return
  encola(cardText(title, lines, cierre))
}

export function stopSpeaking(): void {
  if (canSpeak()) window.speechSynthesis.cancel()
}
