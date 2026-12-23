import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { crearDictado, escucharSi, ESPERA_SI_MS, esSi, joinResults, queContesto, type Recognition } from './dictation'

describe('dictado', () => {
  it('junta frases finales y lo que se está diciendo', () => {
    expect(joinResults([{ text: 'vendí un closet', final: true }, { text: ' a Juan', final: false }])).toBe('vendí un closet a Juan')
  })
  it('no repite cuando el navegador manda todo lo dicho otra vez', () => {
    expect(joinResults([{ text: 'vendí un closet', final: true }, { text: 'vendí un closet a Juan', final: true }])).toBe('vendí un closet a Juan')
    expect(joinResults([{ text: 'hola', final: true }, { text: 'hola', final: true }])).toBe('hola')
    expect(joinResults([{ text: 'vendí', final: true }, { text: 'vendí un closet', final: false }])).toBe('vendí un closet')
  })
  it('conserva los números repetidos, con cifras o con letras', () => {
    expect(joinResults([{ text: '33', final: true }, { text: '33', final: true }])).toBe('33 33')
    expect(joinResults([{ text: '720 por 560', final: true }, { text: '720 por 560', final: false }])).toBe('720 por 560 720 por 560')
    expect(joinResults([{ text: 'dos', final: true }, { text: 'dos', final: true }])).toBe('dos dos')
    expect(joinResults([{ text: '33', final: true }, { text: '33 y 20', final: true }])).toBe('33 33 y 20')
    expect(joinResults([{ text: '133', final: true }, { text: '33', final: true }])).toBe('133 33')
  })
  it('no confunde el principio de otra palabra con una repetición', () => {
    expect(joinResults([{ text: 'a', final: true }, { text: 'además', final: true }])).toBe('a además')
  })
})

describe('sí para confirmar', () => {
  it.each(['sí', 'Si', ' Sí. ', 'sí, confirmo', 'confirmo', 'sí, guárdalo'])('«%s» es un sí', (t) => expect(esSi(t)).toBe(true))
  it.each(['', 'sí pero mañana', '¿sí?', 'no', 'si quieres', 'sí a las 10', 'sí no', 'así'])('«%s» no es un sí', (t) => expect(esSi(t)).toBe(false))
})

/** Micrófono de mentira: guarda cada sesión y deja mandar los eventos a mano. */
class Falso implements Recognition {
  static todas: Falso[] = []
  static truena = false
  static mudo = false
  lang = ''; continuous = false; interimResults = false
  onstart: Recognition['onstart'] = null
  onresult: Recognition['onresult'] = null
  onerror: Recognition['onerror'] = null
  onend: Recognition['onend'] = null
  paradas = 0; abortos = 0
  partes: [string, boolean, number?][] = []
  constructor() { Falso.todas.push(this) }
  start() { if (Falso.truena) throw new Error('InvalidStateError'); if (!Falso.mudo) this.onstart?.() }
  stop() { this.paradas++ }
  abort() { this.abortos++ }
  /** Reemplaza el resultado i (como hace el navegador) y avisa. */
  oye(i: number, t: string, final = false, confidence?: number) {
    this.partes[i] = [t, final, confidence]
    this.avisa(i)
  }
  avisa(i = 0) {
    this.onresult?.({ resultIndex: i, results: this.partes.map(([transcript, isFinal, confidence]) => ({ isFinal, length: 1, 0: { transcript, confidence } })) })
  }
}
const ultimo = () => Falso.todas[Falso.todas.length - 1]

describe('sesión de dictado', () => {
  let textos: string[], hechos: string[], errores: string[], oyendo: boolean[]
  const nuevo = (silencioMs?: number) => crearDictado(Falso, {
    onText: (t) => textos.push(t), onDone: (t) => hechos.push(t), onError: (e) => errores.push(e), onListening: (l) => oyendo.push(l),
  }, silencioMs)
  beforeEach(() => { vi.useFakeTimers(); Falso.todas = []; Falso.truena = Falso.mudo = false; textos = []; hechos = []; errores = []; oyendo = [] })
  afterEach(() => vi.useRealTimers())

  it('un parcial que crece no se duplica y el final manda una vez', () => {
    const d = nuevo(); d.start('')
    ultimo().oye(0, 'pasa'); ultimo().oye(0, 'pasa lo de'); ultimo().oye(0, 'pasa lo de Lupita', true, 0.9)
    expect(textos).toEqual(['pasa', 'pasa lo de', 'pasa lo de Lupita'])
    d.stop(); ultimo().onend?.()
    expect(hechos).toEqual(['pasa lo de Lupita'])
    expect(d.listening()).toBe(false)
  })

  it('conserva 33 y 33 aunque el segundo llegue directo como final', () => {
    const d = nuevo(); d.start('')
    ultimo().oye(0, '33'); ultimo().oye(0, '33', true, 0.9)
    vi.advanceTimersByTime(1200)
    ultimo().oye(1, '33', true, 0.9)
    expect(textos.at(-1)).toBe('33 33')
    // Un tercer aviso con la misma lista no cambia nada.
    ultimo().avisa(1)
    expect(textos.at(-1)).toBe('33 33')
  })

  it('Android: finales repetidos con confianza 0 no se duplican, y el número repetido de verdad sí queda', () => {
    const d = nuevo(); d.start('')
    ultimo().oye(0, '3', true, 0); ultimo().oye(1, '33', true, 0); ultimo().oye(2, '33', true, 0.9)
    expect(textos.at(-1)).toBe('33')
    vi.advanceTimersByTime(1200)
    ultimo().oye(3, '33', true, 0); ultimo().oye(4, '33', true, 0.9)
    expect(textos.at(-1)).toBe('33 33')
  })

  it('una frase completa con un número no se repite aunque llegue tarde; las piezas iguales sí', () => {
    const dos = (t: string) => {
      const d = nuevo(); d.start('')
      ultimo().oye(0, t); ultimo().oye(0, t, true, 0.9)
      vi.advanceTimersByTime(600)
      ultimo().oye(1, t, true, 0.9)
      const r = textos.at(-1); d.cancel()
      return r
    }
    expect(dos('Agenda a Lupita mañana a las 10')).toBe('Agenda a Lupita mañana a las 10')
    for (const t of ['720 por 560', '2 laterales de 60 por 40', 'puerta de 60']) expect(dos(t)).toBe(`${t} ${t}`)
  })

  it('Android: el mismo final repetido al instante es eco', () => {
    const d = nuevo(); d.start('')
    ultimo().oye(0, '720 por 560'); ultimo().oye(0, '720 por 560', true, 0.9)
    vi.advanceTimersByTime(20)
    ultimo().oye(1, '720 por 560', true, 0.9)
    expect(textos.at(-1)).toBe('720 por 560')
  })

  it('iPhone: dos números que se vuelven finales juntos al parar se conservan', () => {
    const d = nuevo(); d.start('')
    ultimo().oye(0, '33'); vi.advanceTimersByTime(900); ultimo().oye(1, '33')
    d.stop()
    ultimo().partes = [['33', true, 0.8], ['33', true, 0.8]]
    ultimo().avisa(); ultimo().onend?.()
    expect(hechos).toEqual(['33 33'])
  })

  it('iPhone: un último aviso vacío no borra lo dicho', () => {
    const d = nuevo(); d.start('')
    ultimo().oye(0, 'cita con Lupita'); d.stop(); ultimo().oye(0, ''); ultimo().onend?.()
    expect(hechos).toEqual(['cita con Lupita'])
  })

  it('termina solo tras 2.5 s de silencio, contados desde lo último que se oyó', () => {
    const d = nuevo(); d.start('')
    ultimo().oye(0, 'gasto'); vi.advanceTimersByTime(2000)
    ultimo().oye(0, 'gasto de 200'); vi.advanceTimersByTime(2400)
    expect(ultimo().paradas).toBe(0)
    vi.advanceTimersByTime(200)
    expect(ultimo().paradas).toBe(1)
    ultimo().oye(0, 'gasto de 200 pesos', true, 0.9); ultimo().onend?.()
    expect(hechos).toEqual(['gasto de 200 pesos'])
  })

  it('un aviso que no trae nada nuevo no alarga el silencio', () => {
    const d = nuevo(); d.start('')
    ultimo().oye(0, 'hola'); vi.advanceTimersByTime(2000); ultimo().avisa(); vi.advanceTimersByTime(600)
    expect(ultimo().paradas).toBe(1)
  })

  it('si el navegador corta antes del silencio, sigue escuchando y junta las dos partes', () => {
    const d = nuevo(); d.start('ya escrito')
    ultimo().oye(0, '33', true, 0.9); vi.advanceTimersByTime(800); ultimo().onend?.()
    expect(hechos).toEqual([])
    expect(d.listening()).toBe(true)
    vi.advanceTimersByTime(200)
    expect(Falso.todas).toHaveLength(2)
    ultimo().oye(0, '33', true, 0.9)
    expect(textos.at(-1)).toBe('ya escrito 33 33')
    vi.advanceTimersByTime(2600); ultimo().onend?.()
    expect(hechos).toEqual(['ya escrito 33 33'])
    expect(oyendo).toEqual([true, false])
  })

  it('un aviso tardío de la sesión anterior no se mete', () => {
    const d = nuevo(); d.start('')
    const vieja = ultimo(); vieja.oye(0, 'uno', true, 0.9); vieja.onend?.(); vi.advanceTimersByTime(200)
    vieja.onresult?.({ resultIndex: 0, results: [{ isFinal: true, length: 1, 0: { transcript: 'basura' } }] })
    expect(textos.at(-1)).toBe('uno')
  })

  it('si no se puede reabrir el micrófono, deja lo dicho escrito y no manda', () => {
    const d = nuevo(); d.start('')
    ultimo().oye(0, 'vendí', true, 0.9); Falso.truena = true; ultimo().onend?.(); vi.advanceTimersByTime(200)
    expect(hechos).toEqual([]); expect(textos.at(-1)).toBe('vendí'); expect(errores.at(-1)).toMatch(/escrito/); expect(d.listening()).toBe(false)
  })

  it('si falla la red no manda la media frase: la deja en la caja y avisa', () => {
    const d = nuevo(); d.start('')
    ultimo().oye(0, 'vendí un closet a'); const r = ultimo(); r.onerror?.({ error: 'network' }); r.onend?.()
    vi.advanceTimersByTime(5000)
    expect(hechos).toEqual([]); expect(textos.at(-1)).toBe('vendí un closet a'); expect(errores.at(-1)).toMatch(/internet/)
    expect(d.listening()).toBe(false); expect(Falso.todas).toHaveLength(1)
  })

  it('una interrupción (llamada, otra app) tampoco manda', () => {
    const d = nuevo(); d.start('')
    ultimo().oye(0, 'vendí'); const r = ultimo(); r.onerror?.({ error: 'aborted' }); r.onend?.()
    expect(hechos).toEqual([]); expect(textos.at(-1)).toBe('vendí'); expect(d.listening()).toBe(false)
    d.start(''); ultimo().oye(0, 'vendí'); d.interrupt()
    expect(hechos).toEqual([]); expect(textos.at(-1)).toBe('vendí'); expect(d.listening()).toBe(false)
  })

  it('no-speech después de hablar no pierde nada', () => {
    const d = nuevo(); d.start('')
    ultimo().oye(0, 'hola'); vi.advanceTimersByTime(2600); ultimo().onerror?.({ error: 'no-speech' }); ultimo().onend?.()
    expect(hechos).toEqual(['hola']); expect(errores).toEqual([''])
  })

  it('sin decir nada: espera 8 s aunque el navegador corte, avisa y no manda', () => {
    const d = nuevo(); d.start('algo')
    vi.advanceTimersByTime(5000); ultimo().onerror?.({ error: 'no-speech' }); ultimo().onend?.()
    expect(d.listening()).toBe(true)
    vi.advanceTimersByTime(3100); ultimo().onend?.()
    expect(d.listening()).toBe(false); expect(hechos).toEqual([]); expect(errores.at(-1)).toMatch(/No te escuché/)
  })

  it('un micrófono que se cierra sin haber empezado no se reabre para siempre', () => {
    Falso.mudo = true
    const d = nuevo(); d.start('')
    const n = setInterval(() => ultimo().onend?.(), 200)
    // Un micrófono que nunca avisa que empezó.
    vi.advanceTimersByTime(9000); clearInterval(n)
    expect(d.listening()).toBe(false); expect(errores.at(-1)).toMatch(/No te escuché/)
  })

  it('cancelar regresa la caja a como estaba y no manda, aunque lleguen avisos tarde', () => {
    const d = nuevo(); d.start('antes')
    const r = ultimo(); r.oye(0, 'me equivoqué'); d.cancel(); r.oye(0, 'me equivoqué mucho', true, 0.9); r.onend?.()
    vi.advanceTimersByTime(5000)
    expect(textos.at(-1)).toBe('antes'); expect(hechos).toEqual([]); expect(r.abortos).toBe(1); expect(errores).toEqual([''])
  })

  it('iPhone: si nunca avisa que terminó, cierra solo y manda una sola vez', () => {
    const d = nuevo(); d.start('')
    const r = ultimo(); r.oye(0, 'hola'); d.stop(); vi.advanceTimersByTime(2100)
    expect(hechos).toEqual(['hola']); r.onend?.()
    expect(hechos).toEqual(['hola']); expect(d.listening()).toBe(false)
  })

  it('al salir de la pantalla se apaga sin avisar nada', () => {
    const d = nuevo(); d.start(''); const r = ultimo(); r.oye(0, 'hola'); const n = textos.length
    d.dispose(); r.onend?.(); vi.advanceTimersByTime(9000)
    expect(r.abortos).toBe(1); expect(textos).toHaveLength(n); expect(hechos).toEqual([])
  })

  it('tocar dos veces para empezar no abre dos micrófonos', () => {
    const d = nuevo(); d.start(''); d.start('')
    expect(Falso.todas).toHaveLength(1)
  })
})

describe('contestar «sí» para guardar', () => {
  const LEIDO = 'Te lo dejé listo. Gasto por confirmar. Gasolina: 500 pesos. De contado (efectivo). ¿Lo guardo?'
  it.each(['sí', 'Sí.', 'confirmo', 'sí, guárdalo', '¿Lo guardo? sí', 'guardo sí'])('«%s» guarda', (t) => expect(queContesto(t, LEIDO)).toBe('si'))
  it.each(['no', 'No.', 'cancela', 'todavía no', 'lo guardo no'])('«%s» no guarda', (t) => expect(queContesto(t, LEIDO)).toBe('no'))
  it.each(['sí pero', 'sí, bueno no', 'así', 'si llega Juan', 'no, eran 600', 'sí sí claro que sí mi amor', '¿sí?', 'y ahora el clima en Guadalajara'])('«%s» no es un sí: va como corrección', (t) => expect(queContesto(t, LEIDO)).toEqual({ dijo: t }))
  it.each(['', '...', '¿lo guardo?', 'guardo', 'contado efectivo lo guardo', 'gasolina 500 pesos de contado'])('«%s» es ruido o su propia voz', (t) => expect(queContesto(t, LEIDO)).toBe('nada'))
  it('si lo leído acaba en «sí», oír «sí» no basta', () => {
    expect(queContesto('sí', 'Nota: el cliente dijo que sí. ¿Lo guardo?')).toBe('nada')
  })

  let fin: unknown[], abiertos: number
  const oye = () => escucharSi(LEIDO, { onOye: () => { abiertos++ }, onFin: (r) => fin.push(r) }, Falso)
  /** Pasa el silencio y el navegador cierra. */
  const calla = () => { vi.advanceTimersByTime(1600); ultimo().onend?.() }
  beforeEach(() => { vi.useFakeTimers(); Falso.todas = []; Falso.truena = Falso.mudo = false; fin = []; abiertos = 0 })
  afterEach(() => vi.useRealTimers())

  it('un «sí» firme guarda una vez, después del silencio', () => {
    oye(); ultimo().oye(0, 'sí', true, 0.9)
    expect(fin).toEqual([])
    calla()
    expect([fin, abiertos, Falso.todas.length]).toEqual([['si'], 1, 1])
  })
  it('«sí… bueno, no» no guarda, aunque el «sí» ya fuera firme', () => {
    oye(); ultimo().oye(0, 'sí', true, 0.9); vi.advanceTimersByTime(1200); ultimo().oye(1, 'bueno no'); ultimo().oye(1, 'bueno no', true, 0.9); calla()
    expect(fin).toEqual([{ dijo: 'sí bueno no' }])
  })
  it('«sí… bueno no» que el navegador retira o cierra vacío no guarda', () => {
    for (const quita of [() => ultimo().oye(1, '', true), () => ultimo().oye(0, 'sí', true, 0.9)]) {
      fin = []; oye(); ultimo().oye(0, 'sí', true, 0.9); vi.advanceTimersByTime(400); ultimo().oye(1, 'bueno no'); vi.advanceTimersByTime(400); quita(); ultimo().oye(1, '', true); vi.advanceTimersByTime(1600); calla()
      expect(fin).toEqual(['dudoso'])
    }
  })
  it('lo que va creciendo hasta el «sí» completo sí guarda', () => {
    oye(); ultimo().oye(0, 'sí'); ultimo().oye(0, 'sí guarda'); ultimo().oye(0, 'sí guárdalo', true, 0.9); calla()
    expect(fin).toEqual(['si'])
  })
  it('lo que llega mientras cierra también cuenta', () => {
    oye(); ultimo().oye(0, 'sí', true, 0.9); vi.advanceTimersByTime(1600); ultimo().oye(1, 'pero mañana', true, 0.9); ultimo().onend?.()
    expect(fin).toEqual([{ dijo: 'sí pero mañana' }])
  })
  it('un «sí» sin confirmar por el navegador, o que se oyó mal, no guarda', () => {
    oye(); ultimo().oye(0, 'sí'); vi.advanceTimersByTime(1600); vi.advanceTimersByTime(2100)
    oye(); ultimo().oye(0, 'sí', true, 0.2); calla()
    expect(fin).toEqual(['dudoso', 'dudoso'])
  })
  it('silencio: deja de oír y no vuelve a abrir', () => {
    oye(); vi.advanceTimersByTime(ESPERA_SI_MS + 10); ultimo().onend?.(); vi.advanceTimersByTime(60_000)
    expect([fin, Falso.todas.length]).toEqual([['nada'], 1])
    oye(); ultimo().onerror?.({ error: 'no-speech' }); ultimo().onend?.(); vi.advanceTimersByTime(60_000)
    expect([fin, Falso.todas.length]).toEqual([['nada', 'nada'], 2])
  })
  it('oírse a sí mismo no contesta: sigue esperando el «sí» de la persona', () => {
    oye(); ultimo().oye(0, 'lo guardo', true, 0.9); vi.advanceTimersByTime(3000)
    expect(fin).toEqual([])
    ultimo().oye(1, 'sí', true, 0.9); calla()
    expect(fin).toEqual(['si'])
  })
  it('la tele que no se calla no guarda ni manda nada', () => {
    oye(); for (let i = 0; i < 40; i++) { ultimo().oye(0, 'sí y en otras noticias '.repeat(i + 1)); vi.advanceTimersByTime(1000) }
    expect(fin).toEqual(['nada'])
  })
  it('iPhone: si no abre sin un toque, lo dice', () => {
    Falso.truena = true; oye()
    Falso.truena = false; Falso.mudo = true; oye(); vi.advanceTimersByTime(4100)
    oye(); ultimo().onerror?.({ error: 'not-allowed' }); oye(); ultimo().onend?.()
    expect(fin).toEqual(['sin_microfono', 'sin_microfono', 'sin_microfono', 'sin_microfono'])
  })
  it('si falla a media respuesta no guarda, y cancelar no avisa nada', () => {
    oye(); ultimo().oye(0, 'sí', true, 0.9); ultimo().onerror?.({ error: 'network' })
    expect(fin).toEqual(['cortado'])
    const d = oye(); ultimo().oye(0, 'sí', true, 0.9); d.cancel(); vi.advanceTimersByTime(60_000)
    expect(fin).toEqual(['cortado'])
  })
})
