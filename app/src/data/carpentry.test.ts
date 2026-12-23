import { describe, expect, it } from 'vitest'
import { TEMPLATES, buildBase, calcBase, defaultOpts, defaultValues, templateOf, type BaseOpts, type BaseState, type BPiece } from './bases'
import { cutSizeOf, doorSize, drawerBox, fixNotes, KITS, PRECIO_NUEVO, sellar, sellarBase, sellarSpec, shelfWarning, sinTv, slidingLeaf, usableSheet, usoDe } from './carpentry'
import { cutList, DEFAULT_SPECS, type CutSpec } from './cutlist'
import { DEFAULT_KITCHEN, planKitchen, rowEnd, rowStart, type KitchenState } from './kitchen'
import { calcQuote, DEFAULT_CONFIG, DEFAULT_CONFIG as cfg, DEFAULT_FORM, DEFAULT_TYPES, formCut, type QuoterForm } from './quoter'
import { standardWarnings } from './standards'

const state = (key: string, v: Record<string, number> = {}, o: Partial<BaseOpts> = {}): BaseState => { const t = templateOf(key); return sellarBase({ key, values: { ...defaultValues(t), ...v }, opts: { ...defaultOpts(cfg, t), ...o } }) }
const piezas = (s: BaseState) => buildBase(s, cfg).pieces
const SIN_CAJA = new Set(['disenador', 'cocina'])

describe('reglas de carpintería', () => {
  it('puertas, caja de cajón y corredizas', () => {
    expect(doorSize({ w: 800, h: 700 }, 2, 'sobrepuesta')).toEqual({ w: 395, h: 694 })
    expect(doorSize({ w: 770, h: 670 }, 2, 'metida')).toEqual({ w: 380, h: 664 })
    expect(doorSize({ w: 800, h: 700 }, 2, 'actual')).toEqual({ w: 392, h: 696 })
    // Hueco de 382 con corredera normal: caja de 356, por dentro 326.
    expect(drawerBox({ w: 382, fondo: 400 }, 15, 'normal')).toMatchObject({ ancho: 356, interior: 326 })
    expect(drawerBox({ w: 382, fondo: 400 }, 15, 'oculta').ancho).toBe(370)
  })
  it('las tres reglas de corredizas salen como hoy', () => {
    expect(slidingLeaf(KITS.closet, 1800, 2300, 2)).toEqual({ w: 892, h: 2122 })
    expect(slidingLeaf(KITS.soloPuertas, 2400, 2300, 3)).toEqual({ w: 825, h: 2240 })
    const hoja = cutList({ ...DEFAULT_SPECS.closet, largo: 180, alto: 220, puertas: 2, puertaTipo: 'corrediza' }).find((p) => /corrediza/i.test(p.name))!
    const { w, h } = slidingLeaf(KITS.medidas, 1800, 2200, 2)
    expect([Math.round(hoja.largo * 10), Math.round(hoja.ancho * 10)].sort()).toEqual([h, w].sort())
  })
  it('corte con canto: apagado da la medida terminada', () => {
    const p: BPiece = { n: 'Puerta', l: 700, a: 400, q: 1, e: 'GGDD' }
    expect(cutSizeOf(p, { d: 0.5, g: 2, descontar: false })).toEqual({ l: 700, a: 400 })
    expect(cutSizeOf(p, { d: 0.5, g: 2, descontar: true })).toEqual({ l: 699, a: 396 })
  })
  it('la hoja útil es la que queda ya refilada', () => {
    expect(usableSheet({ l: 2440, a: 1220, sierra: 3, refile: 10 })).toEqual({ l: 2420, a: 1200 })
  })
  it('repisas: avisa según lo que carga', () => {
    expect(shelfWarning(1170, 300, 15, 'libros')).toMatch(/117 cm con libros/)
    expect(shelfWarning(600, 300, 15, 'libros')).toBeUndefined()
    expect(usoDe('librero')).toBe('libros')
    expect(usoDe('torre')).toBe('trastes')
    expect(usoDe('ropero')).toBe('ropa')
  })
  it('los avisos de «no cabe» miden la hoja ya refilada', () => {
    const cfg = { ...DEFAULT_CONFIG, refile: 10 }
    const p = (l: number, a: number, mdf?: boolean): BPiece => ({ n: 'Panel', l, a, q: 1, e: '----', ...(mdf && { mdf: true }) })
    expect(standardWarnings([p(2420, 1200)], cfg)).toEqual([])
    expect(standardWarnings([p(2421, 600)], cfg)[0]).toMatch(/no cabe en una hoja/)
    expect(standardWarnings([p(1500, 1201)], cfg)[0]).toMatch(/no cabe en una hoja/)
    // Closet corredizo de 2,440 de alto: antes no decía nada.
    expect(calcBase(state('closet_corredizo', { alto: 2440 }), cfg).built.notes.join(' ')).toMatch(/no cabe en una hoja/)
    expect(calcBase(state('librero', { ancho: 1200 }), cfg).built.notes.join(' ')).toMatch(/con libros: se va a pandear/)
    expect(calcBase(state('librero', { ancho: 630 }), cfg).built.notes.join(' ')).not.toMatch(/pandear/)
  })
})

// ── Todo cabe ───────────────────────────────────────────────────────────────────────────────────────────────────────
type V = Record<string, number>
const e = 15
const dentro = (v: V) => v.ancho - 2 * e
const entre = (w: number, n: number) => (w - (n - 1) * e) / n
/** El hueco donde corren los cajones de cada mueble, medido a mano sobre el mueble y no con la fórmula de la plantilla. */
const HUECO: Record<string, (v: V) => number> = {
  coc_caj: dentro, buro: dentro, librero: dentro, zapatera: dentro, cocinero: dentro, carrito: dentro, columna_horno: dentro, columna_bano: dentro,
  vanity_flotado: (v) => (v.puertas && v.ancho - columnaBano(v) >= 250 ? columnaBano(v) - 2 * e : dentro(v)), vanity: (v) => (v.puertas ? columnaBano(v) - 2 * e : dentro(v)),
  archivero: dentro, coffee_bar: dentro, buro_flotante: dentro, cambiador: dentro,
  closet: () => 600 - 2 * e, ropero: (v) => entre(dentro(v), Math.max(1, v.secciones)),
  comoda: (v) => entre(dentro(v), v.columnas + (v.puertas ? 1 : 0)), tocador: (v) => entre(dentro(v), v.columnas), cajonera_alta: (v) => entre(dentro(v), v.columnas + (v.puertas ? 1 : 0)),
  escritorio: () => 400, escritorio_L: () => 400, escritorio_gamer: () => 400, escritorio_librero: () => 400, caja_cobro: () => 400, mesa_manicure: () => 350, trinchador: () => 450,
  barra: (v) => (v.puertas ? 450 : Math.min(v.baseLargo, v.ancho) - 2 * e), cabecera_buros: (v) => v.anchoBuro - 2 * e,
  cama_alta: () => 464, recepcion: () => 450 - 2 * e,
  mesa_centro: (v) => entre(dentro(v), v.cajones), consola: (v) => entre(dentro(v), v.cajones), escritorio_flotante: (v) => entre(dentro(v), v.cajones), estacion_barberia: (v) => entre(dentro(v), v.cajones),
  mesa_libre: (v) => entre(v.ancho - 90, v.cajones), tv_modular: (v) => entre(dentro(v), v.cajones),
  ropero_infantil: (v) => Math.min(v.colIzq - e, dentro(v) - 300),
  cama_baja: (v) => entre(largoCama() - 2 * e, v.cajones > 3 ? Math.ceil(v.cajones / 2) : v.cajones), cama_sofa: (v) => entre(largoCama() - 2 * e, v.cajones > 3 ? Math.ceil(v.cajones / 2) : v.cajones),
  vanity_doble: (v) => Math.min(500, Math.max(300, Math.round(v.ancho * 0.25))) - 2 * e, vanity_maquillaje: (v) => Math.min(400, Math.max(300, Math.round(v.ancho * 0.35))) - 2 * e,
  caja_libre: (v) => entre(dentro(v), v.divisiones + 1), closet_corredizo: (v) => entre(dentro(v), v.divisiones + 1), isla: (v) => entre(dentro(v), 2),
  juguetero: (v) => entre(dentro(v), v.columnas), pared: (v) => Math.floor(v.ancho / Math.ceil(v.ancho / 900)) - 2 * e,
}
const columnaBano = (v: V) => Math.min(450, Math.max(250, Math.round(v.ancho * 0.4)))
const largoCama = () => 1964
/** Alto libre donde va parada la división (de cara a cara de tablero). */
const CLARO: Record<string, (v: V) => number> = {
  ropero: (v) => v.alto - v.zoclo - 2 * e, comoda: (v) => v.alto - 80 - 2 * e, cajonera_alta: (v) => v.alto - 80 - 2 * e, tocador: (v) => v.alto - 50 - 2 * e,
  caja_libre: (v) => v.alto - 2 * e, closet_corredizo: (v) => v.alto - 80 - 2 * e, tv_modular: (v) => v.altoCaj - 2 * e, juguetero: (v) => v.alto - 2 * e, trinchador: (v) => v.alto - 80 - 2 * e,
  cama_baja: () => 300, cama_sofa: () => 300,
}

/** Ancho libre entre costados y divisiones donde entra la repisa (lo demás: el interior completo). */
const REPISA: Record<string, (v: V) => number> = {
  repisa: (v) => v.ancho, // va colgada, sin costados
  ropero: HUECO.ropero, caja_libre: HUECO.caja_libre, closet_corredizo: HUECO.closet_corredizo, juguetero: HUECO.juguetero, pared: HUECO.pared, closet: HUECO.closet,
  vanity: (v) => (v.cajones && v.puertas ? v.ancho - columnaBano(v) - e : dentro(v)), vanity_doble: (v) => (v.cajones ? (v.ancho - HUECO.vanity_doble(v) - 2 * e) / 2 - e : (dentro(v) - e) / 2),
  trinchador: (v) => (v.cajones ? (dentro(v) - 450 - 2 * e) / 2 : dentro(v)), isla: (v) => (v.cajones ? HUECO.isla(v) : dentro(v)),
  barra: (v) => { const w = Math.min(v.baseLargo, v.ancho) - 2 * e; return v.cajones && v.puertas ? w - 450 - e : w },
}

function casos(): [string, BaseState][] {
  const out: [string, BaseState][] = []
  for (const t of TEMPLATES) {
    if (SIN_CAJA.has(t.key)) continue
    const add = (n: string, v: V, o: Partial<BaseOpts> = {}) => out.push([`${t.key} · ${n}`, state(t.key, v, o)])
    add('fábrica', {})
    for (const p of t.presets ?? []) add(p.name, p.v)
    const c = t.fields.find((f) => f.k === 'cajones' || f.k === 'porColumna')
    if (!c) continue
    for (let n = c.min ?? 0; n <= (c.max ?? 4); n++) {
      add(`${n} cajones`, { [c.k]: n })
      add(`${n} cajones, corredera oculta`, { [c.k]: n }, { corredera: 'oculta' })
      const a = t.fields.find((f) => f.k === 'ancho')
      if (a) { add(`${n} cajones, lo más ancho`, { [c.k]: n, ancho: a.max! }); add(`${n} cajones, lo más angosto`, { [c.k]: n, ancho: a.min! }) }
      for (const k of ['divisiones', 'columnas']) { const d = t.fields.find((f) => f.k === k); if (d) for (let i = d.min ?? 0; i <= (d.max ?? 3); i++) add(`${n} cajones, ${i} ${k}`, { [c.k]: n, [k]: i }) }
    }
  }
  return out
}

describe('con las piezas corregidas todo cabe', () => {
  const todos = casos()
  it('caja de cajón + holgura = su hueco (1 mm)', () => {
    const mal: string[] = [], vistos = new Set<string>()
    for (const [n, s] of todos) {
      const ps = piezas(s)
      const cajas = ps.filter((p) => /^Frente y contrafrente de cajón/.test(p.n))
      if (!cajas.length || s.key === 'por_hojas') continue
      vistos.add(s.key)
      const hueco = HUECO[s.key]
      if (!hueco) { mal.push(`${n}: falta su hueco en la tabla`); continue }
      const h = hueco(s.values), holg = s.opts.corredera === 'oculta' ? 12 : 26
      for (const c of cajas) {
        // La pieza viene con su lado largo primero: en un cajón angosto y alto el ancho es el otro.
        const caja = [c.l, c.a].map((x) => x + 2 * e).sort((a, b) => Math.abs(a + holg - h) - Math.abs(b + holg - h))[0]
        if (Math.abs(caja + holg - h) > 1) mal.push(`${n}: caja ${caja} + ${holg} en hueco de ${h.toFixed(1)}`)
      }
    }
    expect(mal).toEqual([])
    expect(vistos.size).toBeGreaterThan(35)
  })
  it('división, repisa y fondo caben (1 mm)', () => {
    const mal: string[] = []
    for (const [n, s] of todos) {
      const ps = piezas(s), [W, H, D] = templateOf(s.key).dims(s.values)
      const claro = CLARO[s.key]
      for (const p of ps) {
        if (claro && /^(División( vertical| de la cajonera| de cajones)?|Vertical)$/.test(p.n)) {
          const alto = claro(s.values)
          if (Math.min(Math.abs(p.l - alto), Math.abs(p.a - alto)) > 1) mal.push(`${n}: ${p.n} de ${p.l}×${p.a} en claro de ${alto}`)
        }
        if (/^(Repisa|Entrepaño)( sobre cajones| \(con saque para el sifón\)| de la base)?$/.test(p.n)) {
          const w = (REPISA[s.key] ?? (() => W - 2 * e))(s.values)
          if (!((p.l <= w + 1 && p.a <= D) || (p.a <= w + 1 && p.l <= D))) mal.push(`${n}: ${p.n} de ${p.l}×${p.a} en ${w}×${D}`)
        }
        if (/^Fondo$/.test(p.n) && p.mdf && (Math.max(p.l, p.a) > Math.max(W, H) + 1 || Math.min(p.l, p.a) > Math.min(W, H) + 1)) mal.push(`${n}: ${p.n} de ${p.l}×${p.a} en ${W}×${H}`)
      }
    }
    expect(mal).toEqual([])
  })
  it('los casos del informe', () => {
    const una = (s: BaseState, re: RegExp) => piezas(s).find((p) => re.test(p.n))!
    // TV modular de 2 m con 5 cajones: caja de 356.
    expect(una(state('tv_modular'), /^Frente y contrafrente/).l + 2 * e).toBe(356)
    // Cómoda de fábrica: división de 690.
    expect(una(state('comoda'), /^Vertical/).l).toBe(690)
    // Barra: la puerta entra en su vano y la división de la mesa de centro existe.
    expect(una(state('barra', { puertas: 2 }), /^Puerta/).l).toBeLessThanOrEqual(1035 - 2 * e)
    expect(una(state('mesa_centro', { cajones: 2 }), /^División de cajones/).q).toBe(1)
    expect(una(state('mesa_libre', { cajones: 3 }), /^División de cajones/).q).toBe(2)
    // Librero de 500 de alto: la puerta ya no mide 700.
    for (const [alto, cajones] of [[500, 0], [800, 1], [1800, 0]]) {
      const ps = piezas(state('librero', { alto, cajones, puertas: 2 }))
      expect(ps.filter((p) => /^(Puerta|Tapa de cajón)/.test(p.n)).reduce((h, p) => h + (/^Puerta/.test(p.n) ? p.l : p.a * p.q), 0), `librero ${alto}`).toBeLessThanOrEqual(alto)
    }
    // Camas con cajones por los dos lados: las dos cajas caben a lo ancho.
    for (const key of ['cama_baja', 'cama_sofa']) for (const colchon of [1, 2]) {
      const ps = piezas(state(key, { cajones: 4, colchon })), ancho = Math.min(...ps.filter((p) => p.n === 'Travesaño').map((p) => p.l))
      expect(2 * una(state(key, { cajones: 4, colchon }), /^Lateral de cajón/).l, `${key} ${colchon}`).toBeLessThanOrEqual(ancho)
    }
  })
})

describe('muebles por medidas corregidos', () => {
  const frentes = (s: CutSpec) => cutList(s).filter((p) => /^(Puerta|Frente de cajón)/.test(p.name))
  const m2 = (s: CutSpec) => frentes(s).reduce((a, p) => a + (p.largo * p.ancho * p.qty) / 1e4, 0)
  it('las puertas y los cajones ya no van encimados', () => {
    for (const kind of ['tv', 'bano', 'librero', 'barra'] as const) for (const largo of [60, 135, 215]) for (const divisiones of [0, 1, 2]) for (const cajones of [1, 2, 3, 4]) {
      const s = sellarSpec({ ...DEFAULT_SPECS[kind], largo, puertas: 2, cajones, divisiones })
      expect(m2(s), `${kind} ${largo} ${divisiones}d ${cajones}c`).toBeLessThanOrEqual((largo * s.alto) / 1e4 + 1e-9)
      expect(cutList(s).every((p) => p.largo > 0 && p.ancho > 0)).toBe(true)
    }
  })
  it('el frente del cajón de cocina mide lo mismo que la puerta', () => {
    const s = sellarSpec({ ...DEFAULT_SPECS.bajo, largo: 200, puertas: 2, cajones: 3 })
    const ps = cutList(s), c = ps.find((p) => p.name === 'Frente de cajón')
    if (c) expect(Math.max(c.largo, c.ancho)).toBeGreaterThan(50)
    const viejo = cutList({ ...s, tv: undefined }).find((p) => p.name === 'Frente de cajón')
    if (c && viejo) expect(Math.max(c.largo, c.ancho) - Math.max(viejo.largo, viejo.ancho)).toBeCloseTo(1.5, 5)
  })
})

describe('cocina con esquinero', () => {
  it('en L y en U los muebles nunca rebasan la pared', () => {
    const base: KitchenState = { ...DEFAULT_KITCHEN, tv: 2 }
    const cocinas: KitchenState[] = [{ ...base, forma: 'U' }, { ...base, paredes: { A: 2650, B: 2100, C: 2000 } }, { ...base, forma: 'U', paredes: { A: 3000, B: 3600, C: 2400 } }, { ...base, forma: 'L', paredes: { A: 4000, B: 2400, C: 2000 } }]
    for (const k of cocinas) for (const pared of k.forma === 'U' ? (['A', 'B', 'C'] as const) : (['A', 'B'] as const)) {
      const mods = planKitchen(k).filter((m) => m.pared === pared && m.kind !== 'alacena' && !/esquin/i.test(m.kind))
      const largo = mods.reduce((s, m) => s + m.ancho, 0), libre = k.paredes[pared] - rowStart(k, pared) - rowEnd(k, pared)
      expect(largo, `${k.forma} pared ${pared}`).toBeLessThanOrEqual(libre + 1)
    }
  })
})

describe('el candado', () => {
  const f = (base: BaseState): QuoterForm => ({ ...DEFAULT_FORM, type: 'otro', q: 1, km: 0, base: { ...base } })
  it('se pone y se quita sin dejar rastro', () => {
    const form = sinTv(f(state('comoda')))
    expect(form.base!.opts.tv).toBeUndefined()
    expect(sellar(form)).toMatchObject({ tv: 2, base: { opts: { tv: 2 } } })
    expect(sinTv(sellar(form))).toEqual(form)
    expect(defaultOpts(cfg, templateOf('comoda')).tv).toBeUndefined()
  })
  it('dice qué piezas cambian, o nada si ya salía bien', () => {
    expect(fixNotes(f(state('comoda'))).join(' ')).toMatch(/Vertical: 69 × 50 cm \(antes 70\.5 × 50 cm\)/)
    expect(fixNotes(f(state('mesa_centro', { cajones: 2 }))).join(' ')).toMatch(/División de cajones: se agrega 1 pieza/)
    expect(fixNotes(f(state('buro')))).toEqual([])
    expect(fixNotes({ ...DEFAULT_FORM, type: 'tv', med: { ...DEFAULT_SPECS.tv, puertas: 2, cajones: 3 } }).length).toBeGreaterThan(0)
  })
  it('el corte guardado sale con las corregidas y el precio no se mueve', () => {
    const med = { ...DEFAULT_SPECS.tv, puertas: 2, cajones: 3 }
    const viejo: QuoterForm = { ...DEFAULT_FORM, type: 'tv', med }, nuevo = sellar(viejo)
    expect(calcQuote(cfg, DEFAULT_TYPES, nuevo).priceCents).toBe(calcQuote(cfg, DEFAULT_TYPES, viejo).priceCents)
    const nombres = (x: QuoterForm) => JSON.stringify(formCut(DEFAULT_TYPES, x))
    expect(nombres(nuevo)).not.toBe(nombres(viejo))
  })
  it('un mueble con precio nuevo aceptado sí cobra con sus piezas corregidas', () => {
    const f2 = f(state('tv_modular'))
    // Costos en un objeto nuevo cada vez: lo ya calculado se recuerda por objeto.
    const precio = () => { const c = { ...cfg }, r = calcBase(f2.base!, c); return calcQuote(c, DEFAULT_TYPES, { ...f2, xmat: r.material, xhrs: r.hours }).priceCents }
    const antes = precio()
    PRECIO_NUEVO.add('tv_modular')
    try { expect(precio()).toBe(antes - 5000) } finally { PRECIO_NUEVO.delete('tv_modular') }
  })
})
