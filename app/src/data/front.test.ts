import { describe, expect, it } from 'vitest'
import { autoFront, fDoors, fDrawers, toeOf } from './front'
import { buildBase, defaultOpts, defaultValues, templateOf, TEMPLATES } from './bases'
import { DEFAULT_CONFIG } from './quoter'

const piece = (n: string, l: number, a: number, q = 1) => ({ n, l, a, q, e: '----' as const })

describe('frente del mueble para el dibujo', () => {
  it('reparte puertas y cajones sin salirse', () => {
    const d = fDoors(0, 0, 900, 700, 2)
    expect(d).toHaveLength(2)
    expect(d[1].x + d[1].w).toBeCloseTo(900)
    const c = fDrawers(0, 0, 400, 600, 3)
    expect(c[2].y + c[2].h).toBeCloseTo(600)
  })
  it('sin puertas ni cajones dibuja huecos con repisas', () => {
    const f = autoFront({ pieces: [piece('División vertical', 1800, 300), piece('Repisa', 400, 280, 6)], puertas: 0, cajones: 0 }, 900, 1800)
    expect(f).toHaveLength(2)
    expect(f.every((p) => p.kind === 'open' && p.shelves === 3)).toBe(true)
  })
  it('deja libre el zoclo', () => {
    const pieces = [piece('Zoclo', 800, 80)]
    expect(toeOf(pieces)).toBe(80)
    const f = autoFront({ pieces, puertas: 2, cajones: 0 }, 900, 800)
    expect(f[0].h).toBe(720)
  })
  it('todos los muebles con medidas traen frente y cabe dentro del mueble', () => {
    for (const t of TEMPLATES) {
      if (t.key === 'cocina' || t.key === 'disenador') continue
      const v = defaultValues(t)
      const [W, H] = t.dims(v)
      if (!(W > 0 && H > 0)) continue
      const b = buildBase({ key: t.key, values: v, opts: defaultOpts(DEFAULT_CONFIG, t) }, DEFAULT_CONFIG)
      expect(b.front, t.key).toBeDefined()
      for (const p of b.front!) {
        expect(Number.isFinite(p.x + p.y + p.w + p.h), t.key).toBe(true)
        expect(p.w > 0 && p.h > 0, `${t.key} tamaño`).toBe(true)
        expect(p.x >= -1 && p.y >= -1 && p.x + p.w <= W + 1 && p.y + p.h <= H + 1, `${t.key} se sale: ${JSON.stringify(p)} en ${W}×${H}`).toBe(true)
      }
    }
  })
})

// Los 22 muebles que se dibujaban distinto de su lista de piezas (cajones a la izquierda y puertas de piso a techo).
describe('el dibujo dice lo mismo que la lista', () => {
  const LOS_22 = ['cabecera_buros', 'cama_alta', 'cama_baja', 'cama_sofa', 'centro_tv', 'closet_corredizo', 'coc_bajo', 'coc_caj', 'coc_fregadero', 'cocinero', 'columna_horno', 'escritorio_L', 'esquinero_L', 'lavabo', 'portamicro', 'puertas_closet', 'recepcion', 'ropero', 'ropero_infantil', 'torre', 'tv_modular', 'zapatera']
  const lados = (w: number, h: number) => [Math.max(w, h), Math.min(w, h)]
  it.each(LOS_22)('%s: mismas puertas y cajones, con sus medidas (25 mm)', (key) => {
    const t = templateOf(key)
    const cajones = t.fields.find((f) => f.k === 'cajones')
    const vs = [{}, ...(t.presets ?? []).map((p) => p.v), ...(cajones ? [1, 2, 3].filter((n) => n >= (cajones.min ?? 0) && n <= (cajones.max ?? 9)).map((n) => ({ cajones: n })) : [])]
    for (const v of vs) for (const tv of [undefined, 2] as const) {
      const s = { key, values: { ...defaultValues(t), ...v }, opts: { ...defaultOpts(DEFAULT_CONFIG, t), ...(tv && { tv }) } }
      const b = buildBase(s, DEFAULT_CONFIG), [W, H] = t.dims(s.values), dibujo = b.front ?? []
      for (const [kind, re] of [['door', /^(Puerta|Hoja)/], ['drawer', /^Tapa de caj/]] as const) {
        const lista = b.pieces.filter((p) => re.test(p.n)).flatMap((p) => Array.from({ length: p.q }, () => lados(p.l, p.a))).sort((a, c) => c[0] - a[0] || c[1] - a[1])
        // Con 4 o más cajones la cama lleva la mitad por el otro lado: de frente se ve solo una mitad.
        const seVen = kind === 'drawer' && /^cama_(baja|sofa)$/.test(key) && lista.length > 3 ? lista.slice(0, Math.ceil(lista.length / 2)) : lista
        const pintadas = dibujo.filter((p) => p.kind === kind).map((p) => lados(p.w, p.h)).sort((a, c) => c[0] - a[0] || c[1] - a[1])
        const q = `${key} ${JSON.stringify(v)} tv=${tv} ${kind}: lista ${JSON.stringify(seVen)} dibujo ${JSON.stringify(pintadas)}`
        expect(pintadas.length, q).toBe(seVen.length)
        pintadas.forEach((p, i) => { expect(Math.abs(p[0] - seVen[i][0]), q).toBeLessThanOrEqual(25); expect(Math.abs(p[1] - seVen[i][1]), q).toBeLessThanOrEqual(25) })
      }
      for (const p of dibujo) { expect(p.x).toBeGreaterThanOrEqual(-1); expect(p.y).toBeGreaterThanOrEqual(-1); expect(p.x + p.w).toBeLessThanOrEqual(W + 1); expect(p.y + p.h).toBeLessThanOrEqual(H + 1) }
    }
  })
})
