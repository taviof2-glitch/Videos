import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cardText, enPartes, leerCompleto, micOpen, readCard, speak, speakable, stopSpeaking } from './speech'

describe('voz del asistente', () => {
  it('las medidas se leen con «por» y nunca se juntan los números', () => {
    expect(speakable('60*40')).toBe('60 por 40')
    expect(speakable('Tapa 60*40*90 cm')).toBe('Tapa 60 por 40 por 90 cm')
    expect(speakable('60 x 40, 60x40, 60 * 40, 60cm*40cm y 2×3')).toBe('60 por 40, 60 por 40, 60 por 40, 60cm por 40cm y 2 por 3')
    expect(speakable('60_40')).toBe('60 40')
    expect(speakable('Son **5** y van *10*')).toBe('Son 5 y van 10')
    expect(cardText('Venta', ['Medidas de Repisa: 60*40'], '¿Lo guardo?')).toBe('Venta. Medidas de Repisa: 60 por 40. ¿Lo guardo?')
  })
  it('limpia el texto para leerlo', () => {
    expect(speakable('**Listo**: vendiste $4,500 hoy.\n[Venta propuesta: x] Ver https://x.com/a')).toBe('Listo: vendiste 4,500 pesos hoy. Ver el enlace')
  })
  it('lee bien los centavos', () => {
    expect(speakable('Total $4,500.00, resta $1,200.50 y -$1.00')).toBe('Total 4,500 pesos, resta 1,200 pesos con 50 centavos y menos 1 peso')
  })
  it('arma la tarjeta completa, renglón por renglón y sin perder lo que va entre corchetes', () => {
    expect(cardText('Gasto nuevo', ['Taquetes [caja]: $350.00', '', '2 × Bisagra — $80.00', 'Obra · Lupita.']))
      .toBe('Gasto nuevo. Taquetes caja: 350 pesos. 2 por Bisagra, 80 pesos. Obra, Lupita. Falta que lo confirmes en la pantalla.')
  })
  it('si hay que escoger o abrir algo, no dice que falta confirmar', () => {
    expect(cardText('¿Cuál es «Lupita»?', ['Lupita Gómez'], 'Escoge en la pantalla.')).toBe('¿Cuál es «Lupita»? Lupita Gómez. Escoge en la pantalla.')
  })
  it('parte lo largo en frases sin perder palabras ni cortar cifras', () => {
    const t = `${'Vendiste 4,500.50 pesos hoy. '.repeat(20)}${'palabra '.repeat(60)}`.trim()
    const p = enPartes(t)
    expect(p.length).toBeGreaterThan(1)
    expect(p.every((x) => x.length <= 180)).toBe(true)
    expect(p.join(' ')).toBe(t)
    expect(enPartes('')).toEqual([])
  })
})

describe('hablar y callar', () => {
  const cola: string[] = []
  const cancel = vi.fn(() => { cola.length = 0 })
  beforeEach(() => {
    cola.length = 0; cancel.mockClear()
    const speechSynthesis = { cancel, getVoices: () => [], speak: (u: { text: string }) => cola.push(u.text) }
    vi.stubGlobal('window', { speechSynthesis })
    vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; constructor(t: string) { this.text = t } })
  })
  afterEach(() => { micOpen(false); vi.unstubAllGlobals() })

  it('la tarjeta se lee después de la respuesta, sin cortarla', () => {
    speak('Te la preparé.'); readCard('Gasto', ['Total: $10.00'])
    expect(cola).toEqual(['Te la preparé.', 'Gasto. Total: 10 pesos. Falta que lo confirmes en la pantalla.'])
  })
  it('una respuesta nueva calla la anterior', () => {
    speak('uno'); speak('dos')
    expect(cola).toEqual(['dos'])
    stopSpeaking(); expect(cola).toEqual([])
  })
  it('abrir el micrófono calla la voz y no la deja hablar hasta cerrarlo', () => {
    speak('uno'); micOpen(true)
    expect(cola).toEqual([])
    speak('dos'); readCard('x', []); expect(cola).toEqual([])
    micOpen(false); speak('tres'); expect(cola).toEqual(['tres'])
  })
})

describe('leer todo antes de guardar con un «sí»', () => {
  interface U { text: string; onstart?: () => void; onend?: () => void; onerror?: () => void }
  let cola: U[], fin: boolean[]
  const lee = (t = 'Gasto. Gasolina: 500 pesos. ¿Lo guardo?') => leerCompleto(t, (x) => fin.push(x))
  const termina = (u: U, ms = 3000) => { u.onstart?.(); vi.advanceTimersByTime(ms); u.onend?.() }
  beforeEach(() => {
    vi.useFakeTimers(); cola = []; fin = []
    vi.stubGlobal('window', { speechSynthesis: { cancel: () => undefined, getVoices: () => [], speak: (u: U) => cola.push(u) } })
    vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; constructor(t: string) { this.text = t } })
  })
  afterEach(() => { stopSpeaking(); micOpen(false); vi.unstubAllGlobals(); vi.useRealTimers() })

  it('avisa que terminó hasta la última parte, una sola vez', () => {
    lee(`${'Vendiste 4,500 pesos hoy. '.repeat(12)}¿Lo guardo?`)
    expect(cola.length).toBeGreaterThan(1)
    cola.slice(0, -1).forEach((u) => termina(u, 8000))
    expect(fin).toEqual([])
    termina(cola.at(-1)!); cola.at(-1)!.onend?.()
    expect(fin).toEqual([true])
  })
  it('callada, interrumpida por otra o por el micrófono no cuenta, aunque el navegador diga que terminó', () => {
    for (const corta of [stopSpeaking, () => speak('otra cosa'), () => micOpen(true)]) {
      fin = []; cola = []; micOpen(false); lee(); const u = cola[0]; u.onstart?.(); vi.advanceTimersByTime(3000)
      corta(); u.onend?.()
      expect(fin).toEqual([false])
    }
  })
  it('si falla, nunca empieza o nunca termina, no cuenta', () => {
    lee(); cola[0].onerror?.(); expect(fin).toEqual([false])
    fin = []; lee(); vi.advanceTimersByTime(6100); expect(fin).toEqual([false])
    fin = []; cola = []; lee(); cola[0].onstart?.(); vi.advanceTimersByTime(60_000); expect(fin).toEqual([false])
  })
  it('un teléfono que «termina» al instante no leyó nada', () => {
    lee(); termina(cola[0], 20)
    expect(fin).toEqual([false])
  })
  it('un solo pedazo que no se pronunció basta para no darla por leída', () => {
    lee(`${'Vendiste 4,500 pesos hoy. '.repeat(20)}¿Lo guardo?`)
    expect(cola.length).toBeGreaterThan(2)
    cola.forEach((u, i) => termina(u, i === 1 ? 0 : u.text.length * 70))
    expect(fin).toEqual([false])
  })
  it('sin voz o con el micrófono abierto avisa de una vez', () => {
    micOpen(true); lee(); expect(fin).toEqual([false]); expect(cola).toEqual([])
    micOpen(false); vi.stubGlobal('window', {}); lee(); expect(fin).toEqual([false, false])
    vi.stubGlobal('window', { speechSynthesis: { cancel: () => undefined } })
  })
})
