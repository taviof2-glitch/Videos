import { describe, expect, it } from 'vitest'

// Candado del diseño: los colores viven solo en los dos bloques de tokens de index.css y todo lo demás los usa.
const css = import.meta.glob<string>(['../index.css', './*.css'], { query: '?raw', import: 'default', eager: true })
const code = import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/*.test.*'], { query: '?raw', import: 'default', eager: true })

const clean = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '))
const blank = (c: string) => c.replace(/[^\n]/g, ' ')
/** Sin comentarios y sin los dos bloques de tokens. */
const rules = (text: string) => clean(text).replace(/^:root(\[data-theme='dark'\])? \{[\s\S]*?^\}/gm, blank)

/** Renglones que cumplen la condición, como «archivo:renglón texto», para encontrarlos rápido. */
const find = (test: (line: string) => boolean) =>
  Object.entries(css).flatMap(([file, text]) => rules(text).split('\n').flatMap((line, i) => (test(line) ? [`${file}:${i + 1} ${line.trim().slice(0, 120)}`] : [])))

describe('hojas de estilo', () => {
  it('lee las hojas de verdad', () => {
    expect(Object.keys(css).length).toBeGreaterThan(5)
    expect(css['../index.css']).toContain('--brand:')
  })

  it('no hay colores fijos fuera de los tokens', () => {
    // #000 dentro de una máscara solo dice qué se ve y qué no: no es un color.
    expect(find((l) => /#[0-9a-f]{3,8}\b|\b(rgb|hsl)a?\(/i.test(l.replace(/mask(-image)?:[^;]*;/g, '')))).toEqual([])
  })

  it('todo token que se usa existe', () => {
    const all = Object.values(css).map(clean).join('\n')
    const scripts = Object.values(code).join('\n')
    const known = new Set([...all.matchAll(/(--[\w-]+)\s*:/g), ...scripts.matchAll(/['"](--[\w-]+)['"]/g)].map((m) => m[1]))
    // Los que traen valor de reserva, var(--x, …), pueden no estar definidos.
    const used = [...all.matchAll(/var\((--[\w-]+)\s*\)/g), ...scripts.matchAll(/var\((--[\w-]+)\s*\)/g)].map((m) => m[1])
    expect([...new Set(used)].filter((t) => !known.has(t))).toEqual([])
  })

  it('las capas usan los tokens --z-*', () => {
    expect(find((l) => /z-index:\s*[1-9]/.test(l))).toEqual([])
  })

  it('no hay letra menor a 12 px', () => {
    const px = (l: string) => [...l.matchAll(/font-size:\s*([\d.]+)(rem|px)/g)].map((m) => Number(m[1]) * (m[2] === 'rem' ? 16 : 1))
    // En la dona y en el dibujo del corte la letra se mide en unidades del dibujo, no en píxeles.
    expect(find((l) => !/^\.(donut|cut-label)/.test(l) && px(l).some((n) => n < 12))).toEqual([])
  })

  it('letra, peso, radio y espacio salen de la escala', () => {
    // El número gigante del corte (cut-size) se lee de lejos en el taller: es el único fuera de la escala.
    expect(find((l) => /font-size:\s*[\d.]+rem/.test(l) && !l.includes('.cut-size'))).toEqual([])
    expect(find((l) => /font-weight:\s*\d/.test(l) && [...l.matchAll(/font-weight:\s*(\d+)/g)].some((m) => !['400', '600', '700', '800'].includes(m[1])))).toEqual([])
    // Hasta 5 px es adorno: puntos y barritas.
    expect(find((l) => [...l.matchAll(/border-radius:\s*([^;}]+)/g)].some((m) => (m[1].match(/[\d.]+px/g) ?? []).some((v) => parseFloat(v) > 5)))).toEqual([])
    expect(find((l) => /(^|[^-\w])(row-|column-)?gap:\s*[^;}]*\d(rem|px)/.test(l))).toEqual([])
  })

  it('solo se fuerza una regla para ocultar y para «menos movimiento»', () => {
    expect(find((l) => l.includes('!important') && !/^\s*(\[hidden\]|\*, \*::before|\.celebrate)/.test(l) && !/animation-duration: 1ms/.test(l))).toEqual([])
  })
})
