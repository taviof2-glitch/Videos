import { describe, expect, it } from 'vitest'
import { TEMPLATES, buildBase, calcBase, clampCounts, defaultOpts, defaultValues, fieldCount, fieldIssue, fieldIssues, fieldMm, templateOf, type BaseState } from './bases'
import { COLLECTIONS, itemsOf } from './library'
import { DEFAULT_CONFIG } from './quoter'

const cfg = DEFAULT_CONFIG
const st = (key: string, v: Record<string, number> = {}): BaseState => { const t = templateOf(key); return { key, values: { ...defaultValues(t), ...v }, opts: defaultOpts(cfg, t) } }

describe('medidas raras en Bases', () => {
  const ancho = templateOf('coc_bajo').fields.find((f) => f.k === 'ancho')!
  it('vacío, con letras o muy chico es error; más grande de lo normal solo avisa', () => {
    expect(fieldIssue(ancho, '', 0)).toEqual({ level: 'error', text: 'Falta: Ancho' })
    expect(fieldIssue(ancho, 'abc', 0)).toMatchObject({ level: 'error', text: 'Solo números en: Ancho' })
    expect(fieldIssue(ancho, '90', 90)?.level).toBe('error')
    expect(fieldIssue(ancho, '90', 90)?.text).toContain('Aquí se escribe en centímetros')
    expect(fieldIssue(ancho, '900', 900)).toBeUndefined()
    expect(fieldIssue(ancho, '30000', 30000)?.level).toBe('warn')
  })
  it('los muebles de fábrica, sus modelos y la biblioteca no salen con error', () => {
    const bad = (s: BaseState) => Object.values(fieldIssues(s)).filter((x) => x.level === 'error').map((x) => x.text)
    for (const t of TEMPLATES) {
      expect(bad(st(t.key)), t.key).toEqual([])
      for (const p of t.presets ?? []) expect(bad(st(t.key, p.v)), `${t.key} / ${p.name}`).toEqual([])
    }
    for (const c of COLLECTIONS) for (const it of itemsOf(c, cfg)) expect(bad(it.state), `${c.name} / ${it.name}`).toEqual([])
  })
  it('toda medida que no puede ser 0 trae su mínimo y su máximo', () => {
    const sin = TEMPLATES.flatMap((t) => t.fields.filter((f) => !f.choices && fieldMm(f) && f.def > 0 && f.max === undefined).map((f) => `${t.key}.${f.k}`))
    expect(sin).toEqual([])
  })
  it('ninguna cantidad (peldaños, puertas…) sale como medida en mm', () => {
    const mal = TEMPLATES.flatMap((t) => t.fields.filter((f) => fieldMm(f) && f.max !== undefined && f.max <= 40 && f.def <= 40).map((f) => `${t.key}.${f.k}`))
    expect(mal).toEqual([])
  })
  it('un ancho absurdo no da metros de tubo negativos', () => {
    for (const k of ['closet', 'closet_sencillo', 'ropero']) expect(buildBase(st(k, { ancho: 10, secciones: 1 }), cfg).hw.tubo, k).toBeGreaterThanOrEqual(0)
  })
})

describe('tope de las cantidades', () => {
  it('5000 repisas se quedan en lo que el mueble puede llevar', () => {
    const t = templateOf('coc_bajo')
    expect(clampCounts(t, { repisas: 5000, ancho: 900 })).toMatchObject({ repisas: 4, ancho: 900 })
    expect(calcBase(st('coc_bajo', { repisas: 5000 }), cfg).built.pieces).toEqual(calcBase(st('coc_bajo', { repisas: 4 }), cfg).built.pieces)
  })
  it('ningún mueble pasa de las piezas que da su propio tope', () => {
    for (const t of TEMPLATES) {
      if (t.key === 'cocina' || t.key === 'disenador') continue
      const s = st(t.key, Object.fromEntries(t.fields.filter(fieldCount).map((f) => [f.k, 5000])))
      expect(buildBase(s, cfg).pieces.reduce((a, p) => a + p.q, 0), t.key).toBeLessThan(1000)
    }
  })
})
