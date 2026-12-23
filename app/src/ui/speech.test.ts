import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cardText, enPartes, micOpen, readCard, speak, speakable, stopSpeaking } from './speech'

describe('voz del asistente', () => {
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
