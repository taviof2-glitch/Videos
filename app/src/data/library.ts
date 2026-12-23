// Biblioteca de módulos: los muebles de Bases agrupados en colecciones, listos para ajustar, sumar a un proyecto y
// sacar el despiece de todo junto. Los nombres, textos y dibujos son nuestros.
import { sellarBase } from './carpentry'
import { apartaVeta, baseTitle, calcBaseOnce, combineBuilt, conTabla, hojasTexto, sheetOf, tablerosDe, defaultOpts, defaultValues, conAcomodo, edgeLength, golaFits, planesDe, TEMPLATES, templateOf, GROUPS, type BaseOpts, type BaseState, type Built, type Layout, type BPiece, type Template } from './bases'
import { lectorPlan } from './cutlist'
import { DESIGN_KEY } from './design'
import { lineOf, type JobOverrides, type JobType, type Mat, type QLine, type QuoterConfig } from './quoter'

export type Style = Pick<BaseOpts, 'gola' | 'frente' | 'corredera' | 'pushOpen'>
export type Collection = { key: string; name: string; hint: string; group: string; style: Style }

/** Muebles que no van en la biblioteca: se arman en su propia pantalla o no son un módulo. */
const SKIP = ['cocina', DESIGN_KEY, 'por_hojas']

export const COLLECTIONS: Collection[] = [
  { key: 'coc_jal', name: 'Cocinas con jaladera', hint: 'Bajos, cajoneras, alacenas y torres con jaladera.', group: 'Cocinas', style: {} },
  { key: 'coc_gola', name: 'Cocinas con gola', hint: 'Sin jaladeras: perfil de aluminio embutido en los bajos.', group: 'Cocinas', style: { gola: true } },
  { key: 'coc_shaker', name: 'Cocinas shaker', hint: 'Frentes con marco, pintados.', group: 'Cocinas', style: { frente: 'shaker' } },
  ...GROUPS.filter((g) => g !== 'Cocinas').map((g): Collection => ({ key: `g:${g}`, name: g, hint: '', group: g, style: {} })),
]

export type LibItem = { id: string; name: string; state: BaseState }

const withStyle = (o: BaseOpts, key: string, st: Style): BaseOpts => {
  const gola = !!st.gola && golaFits(key)
  return { ...o, gola, pushOpen: !gola && !!st.pushOpen, frente: st.frente ?? 'liso', corredera: st.corredera ?? 'tele' }
}

/** Cada mueble a su medida de fábrica y, además, cada una de sus medidas comunes como módulo aparte. */
export function itemsOf(c: Collection, cfg: Pick<QuoterConfig, 'esp'>): LibItem[] {
  const out: LibItem[] = []
  for (const t of TEMPLATES) {
    if (t.group !== c.group || SKIP.includes(t.key)) continue
    if (c.style.gola && !golaFits(t.key)) continue
    const opts = withStyle(defaultOpts(cfg, t), t.key, c.style)
    out.push({ id: `${c.key}|${t.key}`, name: t.name.replace(/^Cocina – /, '').replace(/^./, (x) => x.toUpperCase()), state: { key: t.key, values: defaultValues(t), opts } })
    for (const ps of t.presets ?? []) out.push({ id: `${c.key}|${t.key}|${ps.name}`, name: ps.name, state: { key: t.key, values: { ...defaultValues(t), ...ps.v }, opts } })
  }
  return out
}

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Busca en toda la biblioteca por nombre del módulo (y «gola» o «shaker»). */
export function searchItems(q: string, cfg: Pick<QuoterConfig, 'esp'>): LibItem[] {
  const words = plain(q).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const seen = new Set<string>()
  const out: LibItem[] = []
  for (const c of COLLECTIONS) {
    for (const it of itemsOf(c, cfg)) {
      const text = plain(`${it.name} ${templateOf(it.state.key).name}${c.style.gola ? ' gola' : c.style.frente === 'shaker' ? ' shaker' : ''}`)
      const id = `${it.state.key}|${it.name}|${c.style.gola ? 'g' : ''}${c.style.frente ?? ''}`
      if (!words.every((w) => text.includes(w)) || seen.has(id)) continue
      seen.add(id)
      out.push(c.style.gola || c.style.frente === 'shaker' ? { ...it, name: `${it.name} (${c.style.gola ? 'gola' : 'shaker'})` } : it)
    }
  }
  return out.slice(0, 60)
}

/** Cambia el estilo de un módulo sin tocar sus medidas. */
export const restyle = (s: BaseState, st: Style): BaseState => ({ ...s, opts: withStyle(s.opts, s.key, { gola: s.opts.gola, frente: s.opts.frente, corredera: s.opts.corredera, pushOpen: s.opts.pushOpen, ...st }) })

export const styleText = (o: BaseOpts) => [o.gola ? 'gola' : o.pushOpen ? 'push-open' : '', o.frente === 'shaker' ? 'shaker' : '', o.corredera === 'oculta' ? 'corredera oculta' : ''].filter(Boolean).join(', ')

/** Medidas del módulo en cm para la tarjeta. */
export function dimsText(s: BaseState): string {
  const t = templateOf(s.key)
  return t.dims({ ...defaultValues(t), ...s.values }).filter((x) => x > 0).map((x) => Math.round(x) / 10).join(' × ') + ' cm'
}

/**
 * El módulo como un producto de la cotización (mismo cálculo que al cotizarlo solo). Va sin flete: el flete se cobra una
 * vez por cotización, con los `km` del mueble principal.
 */
export function moduleLine(s0: BaseState, cfg: QuoterConfig, types: Record<string, JobType>, mats: Mat[] = [], over?: JobOverrides, km = 0): QLine {
  // Lo que sale de la Biblioteca es nuevo: el mismo precio que tendrá en el Cotizador.
  const s = sellarBase(s0, 3)
  const r = calcBaseOnce(s, cfg)
  const n = Math.max(1, Math.round(s.opts.iguales || 1))
  const l = lineOf(cfg, types, { type: 'otro', q: 1, km, suave: s.opts.suave, pint: false, cub: false, xmat: r.material, xhrs: r.hours, base: s, tv: 3 }, mats, over)
  return { ...l, name: baseTitle(s), detail: [n > 1 ? `${n} iguales` : '', styleText(s.opts)].filter(Boolean).join(', ') }
}

export type ProjMod = { id: string; state: BaseState }
export type ProjTotals = {
  lines: QLine[]
  /** Suma de los módulos, sin flete. */
  priceCents: number
  /** El flete de todo el proyecto: va una sola vez, en el primer módulo (el mueble principal al cotizar). */
  fleteCents: number
  /** Lo que sale al cotizar el proyecto: módulos más flete. */
  totalCents: number
  built: Built
  board: Layout
  mdf: Layout
  m2: number
  edge: { d: number; g: number }
  modules: number
  notes: string[]
  /** Lo que se manda a la Lista de cortes: con varios tableros, cada pieza dice el suyo; con uno, `veta` dice si se gira. */
  cortes: { pieces: BPiece[]; veta?: boolean }
  /** «2 hojas de tablero» o, con varios, «1 hoja de melamina 15 con veta + 1 de melamina 15». */
  hojas: string
}

/** Todo el proyecto junto: precio por módulo, un solo despiece y las hojas que pide acomodando todas las piezas juntas. */
export function projectTotals(mods: ProjMod[], cfg: QuoterConfig, types: Record<string, JobType>, mats: Mat[] = [], over?: JobOverrides, km = 0): ProjTotals {
  const results = mods.map((m) => calcBaseOnce(sellarBase(m.state, 3), cfg))
  const lines = mods.map((m) => moduleLine(m.state, cfg, types, mats, over))
  const built = combineBuilt(results.map((r) => r.built))
  const veta = mods.some((m) => m.state.opts.veta)
  const suyas = apartaVeta(mods.flatMap((m, i) => conTabla(results[i].built.pieces, m.state.opts.tablero ?? 'melamina', m.state.opts.esp, m.state.opts.veta))), tabs = tablerosDe(suyas), planes = planesDe(built.pieces, cfg, veta)
  const raw = edgeLength(built.pieces)
  const priceCents = lines.reduce((a, l) => a + l.priceCents, 0)
  const fleteCents = km > 0 && mods.length ? Math.max(0, moduleLine(mods[0].state, cfg, types, mats, over, km).priceCents - lines[0].priceCents) : 0
  return conAcomodo({
    cortes: tabs.length > 1 ? { pieces: suyas } : { pieces: tabs[0]?.mat ? conTabla(built.pieces, tabs[0].mat.t, tabs[0].mat.esp, veta) : built.pieces, veta },
    hojas: hojasTexto(tabs.length > 1 ? tabs.map((t) => ({ nombre: t.nombre, hojas: lectorPlan(suyas, t.idx, sheetOf(cfg), { veta: t.veta })().sheets.length })) : [{ nombre: 'tablero', hojas: planes.board().sheets.length }]),
    lines,
    priceCents,
    fleteCents,
    totalCents: priceCents + fleteCents,
    built,
    m2: results.reduce((a, r) => a + r.m2, 0),
    edge: { d: raw.d * 1.1, g: raw.g * 1.1 },
    modules: mods.reduce((a, m) => a + Math.max(1, Math.round(m.state.opts.iguales || 1)), 0),
    notes: [...new Set(results.flatMap((r) => r.built.notes).filter((n) => !n.startsWith('Precio amarrado')))],
  }, planes)
}

const KEY = (businessId: string) => `houselite-biblioteca-${businessId}`

export function loadProject(businessId: string): ProjMod[] {
  try {
    const d = JSON.parse(localStorage.getItem(KEY(businessId)) ?? '[]') as ProjMod[]
    return Array.isArray(d) ? d.filter((m) => m?.id && m.state && TEMPLATES.some((t) => t.key === m.state.key)) : []
  } catch { return [] }
}

export function saveProject(businessId: string, mods: ProjMod[]): void {
  try { localStorage.setItem(KEY(businessId), JSON.stringify(mods)) } catch { /* sin espacio: el proyecto sigue en pantalla */ }
}

export type { Template }
