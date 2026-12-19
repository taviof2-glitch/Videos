import { describe, expect, it } from 'vitest'
import { calcBase, defaultOpts, defaultValues, templateOf, TEMPLATES } from './bases'
import { DEFAULT_CONFIG as cfg } from './quoter'
import { materialCount, pieceCodes, pieceRole, shopStandards, standardWarnings } from './standards'
import { assemblySteps, type CutSheet, type ShopData } from './workshop'

const calc = (key: string, v: Record<string, number> = {}) => { const t = templateOf(key); return calcBase({ key, values: { ...defaultValues(t), ...v }, opts: defaultOpts(cfg, t) }, cfg) }

describe('estándar del taller', () => {
  it('todas las piezas de todos los muebles tienen su lugar', () => {
    const sin = new Set<string>()
    for (const t of TEMPLATES) {
      if (['disenador', 'por_hojas'].includes(t.key)) continue
      for (const p of calc(t.key).built.pieces) if (!pieceRole(p.n).how && pieceRole(p.n).where.startsWith('Ve la nota')) sin.add(p.n)
    }
    // Las piezas raras (almenas, escalones, piezas de cama…) mandan a leer la nota; las de siempre, no.
    for (const n of ['Lateral', 'Base', 'Techo', 'Zoclo', 'Repisa', 'Puerta', 'Fondo', 'Tapa de cajón', 'Lateral de cajón', 'Fondo de cajón', 'Cubierta', 'División']) expect(sin.has(n)).toBe(false)
    expect(pieceRole('Lateral de cajón').where).toMatch(/cajón/)
    expect(pieceRole('Lateral').where).toMatch(/Costado del mueble/)
    expect(pieceRole('Fondo de cajón').where).toBe('Piso del cajón')
    expect(pieceRole('Fondo').where).toBe('Atrás del mueble')
  })

  it('da una letra a cada pieza distinta y la misma a las iguales', () => {
    const code = pieceCodes([{ n: 'Lateral', l: 700, a: 500 }, { n: 'Base', l: 570, a: 500 }, { n: 'Lateral', l: 700, a: 500 }, { n: 'Lateral', l: 600, a: 500 }])
    expect(code('Lateral', 700, 500)).toBe('A')
    expect(code('Lateral (2 de 2)', 700, 500)).toBe('A')
    expect(code('Base', 570, 500)).toBe('B')
    expect(code('Lateral', 600, 500)).toBe('C')
    const many = pieceCodes(Array.from({ length: 30 }, (_, i) => ({ n: `P${i}`, l: 100, a: 50 })))
    expect(many('P26', 100, 50)).toBe('AA')
  })

  it('avisa de puertas anchas, repisas largas y piezas que no caben', () => {
    expect(standardWarnings([{ n: 'Puerta', l: 1700, a: 640, q: 1, e: 'GGGG' }], cfg)[0]).toMatch(/máximo 60 cm/)
    expect(standardWarnings([{ n: 'Puerta', l: 700, a: 598, q: 2, e: 'GGGG' }], cfg)).toEqual([])
    expect(standardWarnings([{ n: 'Repisa', l: 1400, a: 300, q: 2, e: 'D---' }], cfg)[0]).toMatch(/se pandea/)
    expect(standardWarnings([{ n: 'Panel trasero', l: 1800, a: 1300, q: 1, e: 'DDDD' }], cfg)[0]).toMatch(/no cabe en una hoja/)
    expect(calc('gabinete_multiusos', { ancho: 1400, puertas: 2 }).built.notes.some((n) => /Aviso de estándar: Puerta/.test(n))).toBe(true)
    expect(calc('buro').built.notes.some((n) => /Aviso de estándar/.test(n))).toBe(false)
  })

  it('el panel del centro de entretenimiento que no cabe en la hoja va en 2 partes', () => {
    const ps = calc('centro_tv').built.pieces.filter((p) => p.n.startsWith('Panel trasero'))
    expect(ps).toHaveLength(1)
    expect(ps[0].n).toMatch(/en 2 partes/)
    expect(ps[0].q).toBe(2)
  })

  it('cuenta lo que se ocupa y lo que sobra', () => {
    const sheet: CutSheet = { kind: 'Tablero', index: 1, l: 2440, a: 1220, usedPct: 50, steps: [{ no: 1, name: 'Lateral', l: 2000, a: 600, edges: '', x: 0, y: 0, w: 2000, h: 600 }], rest: [{ l: 2440, a: 600 }, { l: 420, a: 600 }], cuts: [], sections: [] }
    const m = materialCount([sheet], [{ n: 'Lateral', l: 2000, a: 600, q: 1, e: 'D---' }, { n: 'Puerta', l: 700, a: 400, q: 1, e: 'GGGG' }], { bis: 2, corr: {}, jal: 1, pata: 0, sop: 0, tubo: 0, riel: 0, piston: 0 })
    expect(m.boards).toHaveLength(1)
    expect(m.boards[0]).toMatchObject({ hojas: 1, retazos: 0, m2Piezas: 1.2, m2Abierto: 2.98, m2Sobra: 1.78, pct: 40 })
    expect(m.boards[0].guardar[0]).toEqual({ l: 2440, a: 600 })
    expect(m.canto.d).toBe(2.2)
    expect(m.canto.g).toBe(2.5)
    expect(m.herrajes[0]).toMatch(/2 bisagras/)
    expect(m.herrajes.some((h) => /Tornillos/.test(h))).toBe(true)
  })

  it('las reglas salen con las medidas de Mis costos', () => {
    const rules = shopStandards({ ...cfg, esp: 18, holgCajon: 25 })
    expect(rules.map((g) => g.title)).toEqual(['Tablero y corte', 'Cantos', 'La caja', 'Fondos', 'Puertas', 'Cajones', 'Medidas de uso'])
    expect(rules[0].rules[0]).toMatch(/18 mm/)
    expect(rules[5].rules.join(' ')).toMatch(/25 mm libres atrás/)
  })

  it('el armado dice cada pieza con su letra y su medida', () => {
    const r = calc('buro')
    const d: ShopData = { pieces: r.built.pieces, hw: r.built.hw, puertas: 0, cajones: r.built.cajones, notes: [], source: 'medidas' }
    const caja = assemblySteps(d).find((s) => s.title === 'Arma la caja')!
    expect(caja.pieces[0]).toMatch(/^[A-Z] · 2 × Lateral de \d+ × \d+$/)
  })
})

describe('muebles nuevos de los más vendidos', () => {
  const NUEVOS = ['coffee_bar', 'zapatera_abatible', 'librero_escalera', 'cava', 'escritorio_gamer', 'escritorio_flotante', 'buro_flotante', 'cambiador', 'mesa_manicure', 'estacion_barberia', 'bote_basura', 'mesa_abatible', 'gabinete_multiusos', 'tv_piso']
  it('están todos y tienen precio y despiece', () => {
    for (const k of NUEVOS) {
      expect(TEMPLATES.some((t) => t.key === k), k).toBe(true)
      const r = calc(k)
      expect(r.precio!, k).toBeGreaterThan(0)
      expect(r.built.pieces.length, k).toBeGreaterThan(1)
    }
  })
  it('el mueble de cafetera: caja, cajón, 2 puertas y repisero', () => {
    const b = calc('coffee_bar').built
    const get = (n: string) => b.pieces.find((p) => p.n === n)!
    expect(get('Lateral')).toMatchObject({ l: 885, a: 400, q: 2 })
    expect(get('Cubierta')).toMatchObject({ l: 800, a: 420, q: 1, e: 'GGGG' })
    expect(get('Base')).toMatchObject({ l: 770, a: 400 })
    expect(get('Puerta')).toMatchObject({ l: 638, a: 392, q: 2 })
    expect(get('Frente y contrafrente de cajón').l).toBe(770 - 26 - 30)
    expect(get('Costado del repisero')).toMatchObject({ l: 600, a: 200, q: 2 })
    expect(b.cajones).toBe(1)
    expect(b.puertas).toBe(2)
    expect(b.hw.bis).toBe(4)
  })
  it('la cava dice cuántas botellas guarda y avisa si el nicho queda chico', () => {
    expect(calc('cava').built.notes[0]).toMatch(/Guarda 24 botellas/)
    expect(calc('cava', { columnas: 9 }).built.notes.some((n) => /menos de 95 mm/.test(n))).toBe(true)
  })
  it('el librero escalera va de fondo completo abajo a 20 cm arriba', () => {
    const ps = calc('librero_escalera').built.pieces
    expect(ps.find((p) => p.n === 'Repisa nivel 1')!.a).toBe(400)
    expect(ps.find((p) => p.n === 'Repisa nivel 5')!.a).toBe(200)
  })
  it('el mueble de TV de piso pone las puertas en las orillas', () => {
    const b = calc('tv_piso').built
    const kinds = [...b.front!].sort((x, y) => x.x - y.x).map((p) => p.kind)
    expect(kinds).toEqual(['door', 'open', 'door'])
  })
})
