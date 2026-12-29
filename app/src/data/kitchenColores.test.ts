import { describe, expect, it } from 'vitest'
import { buildBase, calcBase, piezasDe, tablaKey, type BaseState } from './bases'
import type { Box, Tono } from './design'
import { DEFAULT_KITCHEN, isUpper, modulesOf, type Forma, type KitchenState, type KKind, type KModule } from './kitchen'
import { layoutKitchen } from './kitchen3d'
import { cocinaDetallada } from './kitchenDetalle'
import { ponTonoCocina, tonosModulo, tonosSinCocina } from './kitchenTonos'
import { DEFAULT_CONFIG } from './quoter'

const cfg = DEFAULT_CONFIG
const base = (kitchen: KitchenState, tv: 3 | 4 | 5 = 5): BaseState => ({ key: 'cocina', values: {}, opts: { esp: 15, veta: false, suave: true, cubierta: true, cubiertaTipo: 'post', iguales: 1, fondo: 'embutido', estilo: 'A', tv }, kitchen: { ...kitchen, tv } })
const nogal: Tono = { n: 'Nogal', hex: '#5b3a29' }, gris: Tono = { n: 'Gris', hex: '#8a8d8f' }
const uno = (kind: KKind, x: Partial<KModule> = {}): KitchenState => ({ ...DEFAULT_KITCHEN, forma: 'lineal', modules: [{ id: 'm', pared: 'A', kind, ancho: 600, ...x }] })
const MODULOS: [string, KitchenState][] = [['bajo 1', uno('bajo', { ancho: 450 })], ['bajo 2', uno('bajo', { ancho: 800 })], ['botellero', uno('bajo', { ancho: 150, puertas: 0 })], ['cajonera', uno('cajonera', { cajones: 4 })], ['fregadero', uno('fregadero', { ancho: 900 })], ['estufa', uno('estufa')], ['alacena', uno('alacena', { alto: 700 })], ['alacena abierta', uno('alacena', { puertas: 0 })], ['sobre refri', uno('alacena', { ancho: 900, alto: 400 })], ['torre', uno('torre')], ['torre alta', uno('torre', { alto: 2400 })]]
const dos = (b: Box) => [b.w, b.h, b.d].sort((x, y) => y - x).slice(0, 2)
const sinColor = (ps: { n: string; l: number; a: number; q: number }[]) => { const m = new Map<string, number>(); for (const p of ps) { const k = `${p.n}|${p.l}|${p.a}`; m.set(k, (m.get(k) ?? 0) + p.q) } return [...m].sort() }

describe('cocina con sus piezas de verdad', () => {
  for (const tv of [4, 5] as const) for (const [n, k] of MODULOS) it(`${n} (reglas ${tv}): cada pieza pintada en el 3D es la misma que sale aparte en el despiece`, () => {
    const s = base(k, tv), boxes = cocinaDetallada(s, cfg).boxes.filter((b) => b.ref), van = new Map<string, number>()
    expect(boxes.length).toBeGreaterThan(3)
    let vistas = 0
    for (const b of boxes) {
      const p = b.ref!.part === 'libre' && /^Zoclo/.test(b.name) ? 'zoclo' : b.ref!.part, i = van.get(p) ?? 0
      van.set(p, i + 1)
      if (['libre', 'fondo', 'accesorio'].includes(p)) continue
      const kk = ponTonoCocina(s.kitchen!, { m: 'm', en: { p, i } }, nogal), pint = cocinaDetallada({ ...s, kitchen: kk }, cfg).boxes.filter((x) => x.tono)
      expect(pint, `${p} ${i}`).toHaveLength(1)
      const suyas = buildBase({ ...s, kitchen: kk }, cfg).pieces.filter((x) => x.tono)
      expect(suyas.reduce((t, x) => t + x.q, 0), `${p} ${i} ${b.name}`).toBe(1)
      // Con las reglas de antes el dibujo es aproximado; sus puertas y cajones sí se comparan justos.
      const [x, y] = dos(pint[0]), cerca = tv === 5 || p === 'puerta' || p === 'cajon' ? 10 : 135
      expect(Math.abs(suyas[0].l - x), `${b.name} ${suyas[0].l} × ${suyas[0].a} contra ${x} × ${y}`).toBeLessThanOrEqual(cerca)
      expect(Math.abs(suyas[0].a - y), `${b.name} ${suyas[0].l} × ${suyas[0].a} contra ${x} × ${y}`).toBeLessThanOrEqual(cerca)
      vistas++
    }
    expect(vistas).toBeGreaterThan(3)
  })
  for (const forma of ['lineal', 'L', 'U', 'paralela'] as Forma[]) it(`en ${forma}: cada puerta y cajón ve hacia el cuarto y nada queda fuera de su módulo`, () => {
    const s = base({ ...DEFAULT_KITCHEN, forma, paredes: { A: 3000, B: 2800, C: 2600 }, torre: true }), a = layoutKitchen(s.kitchen!, 15), d = cocinaDetallada(s, cfg)
    for (const m of modulesOf(s.kitchen!)) {
      const x = a.boxes.filter((b) => b.grab?.id === m.id && b.role === 'casco')[0], y = d.boxes.filter((b) => b.grab?.id === m.id && b.ref)
      if (!x || m.kind === 'esquinero') continue
      expect(y.length, m.kind).toBeGreaterThan(m.kind === 'ajuste' ? 0 : 3)
      for (const b of y) { expect(b.x).toBeGreaterThanOrEqual(x.x - 21); expect(b.x + b.w).toBeLessThanOrEqual(x.x + x.w + 21); expect(b.z).toBeGreaterThanOrEqual(x.z - 21); expect(b.z + b.d).toBeLessThanOrEqual(x.z + x.d + 21) }
    }
    const f = d.boxes.filter((b) => b.role === 'frente')
    expect(f.length).toBeGreaterThan(4); expect(f.every((b) => b.face)).toBe(true)
    // Cada una se abre sola: su nombre no se repite.
    expect(new Set(f.map((b) => JSON.stringify(b.ref))).size).toBe(f.length)
    expect(f.filter((b) => b.drawer).every((b) => b.caja)).toBe(true)
  })
})

describe('colores de la cocina', () => {
  const L = { ...DEFAULT_KITCHEN }
  it('sin colores, el despiece y el dibujo son los de siempre', () => {
    const s = base(L)
    expect(buildBase(s, cfg).pieces.some((p) => p.tono)).toBe(false)
    expect(layoutKitchen(L).boxes.some((b) => b.tono)).toBe(false)
  })
  it('abajo de un color y arriba de otro: las puertas salen aparte, con las mismas piezas y el mismo costo de material', () => {
    const k = ponTonoCocina(ponTonoCocina(L, 'abajo', nogal), 'arriba', gris), s = base(L), t = base(k)
    const a = buildBase(s, cfg).pieces, b = buildBase(t, cfg).pieces
    expect(sinColor(b)).toEqual(sinColor(a))
    expect(new Set(b.filter((p) => /^Puerta/.test(p.n)).map((p) => p.tono))).toEqual(new Set(['Nogal', 'Gris']))
    expect(b.filter((p) => !/^(Puerta|Panel)/.test(p.n)).every((p) => !p.tono)).toBe(true)
    expect(new Set(piezasDe(t, b).filter((p) => !p.mdf).map((p) => tablaKey(p.mat!))).size).toBe(3)
    expect(calcBase(t, cfg).material).toBeCloseTo(calcBase(s, cfg).material, 5)
    for (const lay of [layoutKitchen(k), cocinaDetallada(t, cfg)]) for (const m of modulesOf(k)) for (const x of lay.boxes.filter((q) => q.grab?.id === m.id && q.role === 'frente')) expect(x.tono?.n).toBe(isUpper(m) ? 'Gris' : 'Nogal')
  })
  it('un módulo con su color manda sobre el de la cocina, y pintar el grupo completo lo empareja', () => {
    const k0 = ponTonoCocina(L, 'abajo', nogal), m = modulesOf(k0).find((x) => x.kind === 'bajo' || x.kind === 'fregadero')!
    const k = ponTonoCocina(k0, { m: m.id, en: 'todo' }, gris)
    expect(tonosModulo(k, k.modules!.find((x) => x.id === m.id)!)).toEqual({ todo: gris })
    expect(ponTonoCocina(k, { m: m.id, en: 'todo' }, null).modules!.some((x) => x.tonos)).toBe(false)
    const p = ponTonoCocina(k0, { m: m.id, en: { p: 'puerta', i: 1 } }, gris)
    expect(ponTonoCocina(p, 'arriba', gris).modules!.find((x) => x.id === m.id)!.tonos).toBeDefined()
    expect(ponTonoCocina(p, 'abajo', gris).modules!.some((x) => x.tonos)).toBe(false)
  })
  it('lo que queda del color de la cocina deja de ir aparte', () => {
    const k = tonosSinCocina(ponTonoCocina(ponTonoCocina(L, 'abajo', { ...nogal, n: 'Blanco' }), 'arriba', gris), 'Blanco'), m = modulesOf(k).find(isUpper)!
    expect(k.tonos).toEqual({ arriba: gris })
    // Una alacena blanca entre las grises sí lo necesita; un bajo blanco, no.
    const x = tonosSinCocina(ponTonoCocina(k, { m: m.id, en: 'frentes' }, { n: 'Blanco', hex: '#fff' }), 'Blanco'), bajo = modulesOf(k).find((q) => !isUpper(q))!
    expect(x.modules!.find((q) => q.id === m.id)!.tonos?.frentes?.n).toBe('Blanco')
    expect(tonosSinCocina(ponTonoCocina(k, { m: bajo.id, en: 'frentes' }, { n: 'Blanco', hex: '#fff' }), 'Blanco').modules!.some((q) => q.tonos)).toBe(false)
  })
})
