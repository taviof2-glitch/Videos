// La foto de precios. `priceLock.json` se guardó con el código de antes de corregir la carpintería (commit a3152d6):
// precio, costo, material, horas y anticipo de cada mueble con dos configuraciones de costos, y la huella de sus piezas.
// Si esta prueba falla es que un cambio movió el precio o el despiece de algo ya cotizado. No se vuelve a guardar la foto
// para que pase: solo cambia el renglón de un mueble cuando el dueño acepta su precio nuevo (ver PRECIO_NUEVO en carpentry.ts).
import { describe, expect, it } from 'vitest'
import { TEMPLATES, calcBase, defaultOpts, defaultValues, templateOf, type BaseState } from './bases'
import { cutList, deFabrica, DEFAULT_SPECS, type CutSpec, type FurnitureKind } from './cutlist'
import { DESIGN_PRESETS } from './design'
import { DEFAULT_KITCHEN, type KitchenState } from './kitchen'
import { calcQuote, DEFAULT_CONFIG, DEFAULT_DESK, DEFAULT_FORM, DEFAULT_RECEPTION, DEFAULT_SIMPLE, DEFAULT_TYPES, DESK_KEY, MEASURED_KIND, receptionState, RECEPTION_KEY, SIMPLE_KEY, type QuoterConfig, type QuoterForm } from './quoter'
import { sellar } from './carpentry'
import lock from './priceLock.json'

/** La de fábrica y otra de un taller que cobra por costo + ganancia (sin precio por m²) y con sus propios costos. */
const CONFIGS: QuoterConfig[] = [
  DEFAULT_CONFIG,
  { ...DEFAULT_CONFIG, m2Precio: 0, hoja: 731, fondo: 287, margen: 43, sueldo: 17350, gastos: 11870, desp: 11, corr: 137, corrOculta: 412, bisS: 37, jal: 61, tcD: 7.3, tcG: 16.9, anticipo: 55, hPieza: 0.13 },
]

const flat: QuoterForm = { ...DEFAULT_FORM, type: 'otro', q: 1, km: 0 }
const ofBase = (base: BaseState): QuoterForm => ({ ...flat, base })
const ofMed = (type: string, med: CutSpec, more: Partial<QuoterForm> = {}): QuoterForm => ({ ...flat, type, med, ...more })

/** Los muebles de la foto: de fábrica, sus medidas comunes, cocinas, por medidas y los trabajos que se arman al vuelo. */
function cases(): Record<string, QuoterForm> {
  const out: Record<string, QuoterForm> = {}
  for (const t of TEMPLATES) {
    if (t.key === 'cocina' || t.key === 'disenador') continue
    const opts = defaultOpts(DEFAULT_CONFIG, t)
    out[`${t.key} · fábrica`] = ofBase({ key: t.key, values: defaultValues(t), opts })
    ;(t.presets ?? []).forEach((p, i) => { out[`${t.key} · ${i} ${p.name}`] = ofBase({ key: t.key, values: { ...defaultValues(t), ...p.v }, opts }) })
  }
  for (const p of DESIGN_PRESETS) out[`disenador · ${p.name}`] = ofBase({ key: 'disenador', values: { ...p.v }, opts: defaultOpts(DEFAULT_CONFIG, templateOf('disenador')), design: p.make() })
  const kitchens: Record<string, KitchenState> = {
    fábrica: DEFAULT_KITCHEN,
    lineal: { ...DEFAULT_KITCHEN, forma: 'lineal', estufa: { pared: 'A', pos: 2200, ancho: 600 } },
    'L corta': { ...DEFAULT_KITCHEN, paredes: { A: 2650, B: 2100, C: 2000 } },
    U: { ...DEFAULT_KITCHEN, forma: 'U' },
    paralela: { ...DEFAULT_KITCHEN, forma: 'paralela', torre: true },
    'a mano': { ...DEFAULT_KITCHEN, forma: 'lineal', modules: [{ id: 'a', pared: 'A', kind: 'cajonera', ancho: 600, cajones: 4 }, { id: 'b', pared: 'A', kind: 'bajo', ancho: 800 }, { id: 'c', pared: 'A', kind: 'ajuste', ancho: 50 }, { id: 'd', pared: 'A', kind: 'torre', ancho: 600 }, { id: 'e', pared: 'A', kind: 'alacena', ancho: 800 }] },
  }
  const k = templateOf('cocina')
  for (const [n, kitchen] of Object.entries(kitchens)) {
    out[`cocina · ${n}`] = ofBase({ key: 'cocina', values: {}, opts: defaultOpts(DEFAULT_CONFIG, k), kitchen })
    out[`cocina · ${n}, gola y oculta`] = ofBase({ key: 'cocina', values: {}, opts: { ...defaultOpts(DEFAULT_CONFIG, k), gola: true, corredera: 'oculta', cubierta: true }, kitchen })
  }
  for (const [type, kind] of Object.entries(MEASURED_KIND) as [string, FurnitureKind][]) {
    const d = deFabrica(kind)
    out[`${type} · por medidas`] = ofMed(type, d)
    for (const largo of [60, 135, 215]) for (const [puertas, cajones] of [[0, 0], [2, 0], [0, 3], [2, 2]]) for (const divisiones of [0, 2]) {
      out[`${type} · ${largo} cm, ${puertas}p ${cajones}c ${divisiones}d`] = ofMed(type, { ...d, largo, puertas, cajones, divisiones, ...(cajones === 2 && { grosor: 18 }) }, cajones === 3 ? { sinFondo: true, q: 2, km: 12 } : {})
    }
  }
  out['closet · corrediza'] = ofMed('closet', { ...DEFAULT_SPECS.closet, puertas: 2, puertaTipo: 'corrediza', costados: 2 })
  for (const cajoneras of [0, 1, 2]) out[`recepción · ${cajoneras}`] = { ...flat, type: RECEPTION_KEY, q: cajoneras || 1, recep: { ...DEFAULT_RECEPTION, cajoneras, retorno: cajoneras === 2 ? 150 : 0 } }
  for (const cajones of [0, 2, 4]) out[`escritorio · ${cajones}`] = { ...flat, type: DESK_KEY, desk: { ...DEFAULT_DESK, cajones, ...(cajones === 4 && { retorno: 140 }) } }
  out['closet sencillo'] = { ...flat, type: SIMPLE_KEY, simple: DEFAULT_SIMPLE }
  for (const type of ['cocina_inf', 'cocina_sup', 'closet', 'tv', 'barra']) out[`${type} · por metro`] = { ...flat, type, q: 3, km: 5 }
  return out
}

/** Huella corta de un texto (cyrb53): alcanza para saber si una lista de piezas cambió. */
function huella(s: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

/** El mueble con su material y sus horas, como lo manda la pantalla al Cotizador. */
function filled(f: QuoterForm, cfg: QuoterConfig): QuoterForm {
  if (!f.base) return f
  const r = calcBase(f.base, cfg)
  return { ...f, xmat: r.material, xhrs: r.hours }
}
const money = (f: QuoterForm) => CONFIGS.map((cfg) => {
  const r = calcQuote(cfg, DEFAULT_TYPES, filled(f, cfg))
  return [r.priceCents, r.costCents, r.materialCents, Math.round(r.hours * 1e4) / 1e4, r.advanceCents].join(' ')
})
/** Las piezas en su orden (con cantos y ranura) y los herrajes. */
function pieces(f: QuoterForm): string {
  const base = f.base ?? (f.type === RECEPTION_KEY ? receptionState(f.recep!, DEFAULT_CONFIG, f.q, f.suave) : undefined)
  if (base) { const b = calcBase(base, DEFAULT_CONFIG).built; return huella(JSON.stringify([b.pieces.map((p) => [p.n, p.l, p.a, p.q, p.e, !!p.mdf, !!p.ranura]), b.hw])) }
  if (f.desk) return huella(JSON.stringify(cutList({ kind: 'escritorio', largo: f.desk.largo, alto: f.desk.alto, fondo: f.desk.fondo, cajones: f.desk.cajones, puertas: 0, entrepanos: 0, divisiones: 0, grosor: 15, ...(f.desk.retorno && { retorno: f.desk.retorno }) })))
  return f.med ? huella(JSON.stringify(cutList(f.med))) : ''
}
type Row = { m: string[]; p: string }

// ——— Prueba ———
const saved = lock as unknown as { casos: Record<string, Row>; semilla: number; azar: (Row & { f: QuoterForm })[] }

describe('foto de precios', () => {
  const now = cases()
  const names = Object.keys(saved.casos)

  it('la foto cubre todos los muebles de fábrica, sus medidas comunes y 200 combinaciones al azar', () => {
    expect(names.length).toBeGreaterThan(400)
    expect(saved.azar).toHaveLength(200)
    expect(names.filter((n) => !now[n])).toEqual([])
  })
  it('sin el candado, piezas iguales y en el mismo orden', () => {
    expect(names.filter((n) => pieces(now[n]) !== saved.casos[n].p)).toEqual([])
    expect(saved.azar.flatMap((r, i) => (pieces(r.f) !== r.p ? [`${i} ${r.f.base?.key ?? r.f.type}`] : []))).toEqual([])
  }, 120_000)
  it('sin el candado, el mismo dinero al centavo', () => {
    expect(Object.fromEntries(names.map((n) => [n, money(now[n])]))).toEqual(Object.fromEntries(names.map((n) => [n, saved.casos[n].m])))
    expect(saved.azar.map((r) => money(r.f))).toEqual(saved.azar.map((r) => r.m))
  }, 120_000)
  it('con las piezas corregidas (tv: 2), el mismo dinero al centavo', () => {
    expect(Object.fromEntries(names.map((n) => [n, money(sellar(now[n]))]))).toEqual(Object.fromEntries(names.map((n) => [n, saved.casos[n].m])))
    expect(saved.azar.map((r) => money(sellar(r.f)))).toEqual(saved.azar.map((r) => r.m))
  }, 120_000)
})
