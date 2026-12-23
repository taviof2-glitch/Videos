import { FilePlus2, RotateCw, X } from 'lucide-react'
import type { PlanOpts, SheetPlan } from '../../data/sheetPlan'
import { movePiece, snapSpots } from '../../data/sheetEdit'
import { enSuLugar, lasCortadas, type Grupo } from './Hojas'

/** La pieza que se está moviendo: de qué hoja sale, su lugar en `placed` y si se quiere girar. */
export type Movida = { de: number; j: number; girar: boolean }
/** Un lugar donde sí cabe, con la medida de la pieza ya puesta. */
export type Lugar = { x: number; y: number; w: number; h: number; girar: boolean }

/** Las opciones del material con sus hojas ya cortadas fijas. */
export const conFijas = (g: Grupo): PlanOpts => ({ ...g.opts, ...(g.cortadas?.length && { fijas: g.cortadas.map((c) => c.sheet) }) })
/** Cambia si se mueve cualquier pieza o si salen en otro orden. */
export const firma = (p: Pick<SheetPlan, 'sheets'>) => p.sheets.map((s) => s.placed.map((q) => [q.i, q.x, q.y, q.w, q.h].join()).join(';')).join('|')

/** Por qué no se puede girar; sin texto = sí se puede. */
export function noGira(g: Grupo, plan: SheetPlan, m: Pick<Movida, 'de' | 'j'>): string | undefined {
  const q = plan.sheets[m.de].placed[m.j], modo = g.opts.turn?.[q.i] ?? (g.opts.lock?.[q.i] || g.opts.veta ? 'largo' : 'libre')
  if (Math.abs(q.w - q.h) < 0.05) return 'Es cuadrada: girada queda igual.'
  if (modo === 'libre' || (modo === 'largo' ? q.rot : !q.rot)) return undefined
  return g.opts.veta && !g.opts.turn?.[q.i] ? 'No se puede girar: lleva la veta en ese sentido.' : 'No se puede girar: en la lista dice cómo va.'
}

/** Dónde cabe en esa hoja (el número que sigue de la última es una hoja nueva). Si como se pidió no cabe, prueba al revés. */
export function lugaresEn(g: Grupo, plan: SheetPlan, m: Movida, si: number): Lugar[] {
  // A una hoja ya cortada nunca se le ofrece lugar, aunque haya otra igual sin cortar.
  if (lasCortadas(plan, g.cortadas).has(si)) return []
  const q = plan.sheets[m.de].placed[m.j], o = conFijas(g), gira = !noGira(g, plan, m)
  for (const girar of gira ? [m.girar, !m.girar] : [false]) {
    const [w, h] = girar ? [q.h, q.w] : [q.w, q.h]
    // En su misma hoja, recorrerla menos de 2 cm no es cambiarla de lugar.
    let sale = snapSpots(plan, si, w, h, g.spec, si === m.de ? m.j : undefined).map((s) => ({ ...s, w, h, girar }))
      .filter((s) => si !== m.de || girar || Math.hypot(s.x - q.x, s.y - q.y) > 20)
    const sirve = (s: Lugar) => 'plan' in movePiece(plan, { de: m.de, pieza: m.j, a: si, x: s.x, y: s.y, girar }, g.pieces, g.spec, o)
    // Casi siempre sirven todos; si el primero no (una hoja fija), se revisan uno por uno.
    if (sale.length && !sirve(sale[0])) sale = sale.filter(sirve)
    if (sale.length) return sale
  }
  return []
}

/** Los que se dibujan: sin encimarse tanto que ya no se distingan. Los demás también se pueden tocar. */
export function aLaVista(l: Lugar[]): Lugar[] {
  const out: Lugar[] = []
  for (const a of l) {
    const tapa = out.some((b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) > a.w * a.h * 0.4)
    if (!tapa) out.push(a)
    if (out.length === 12) break
  }
  return out
}

/** El lugar que se quiso tocar. `cerca`: qué tanto se perdona con el dedo, en mm. */
export function lugarTocado(l: Lugar[], x: number, y: number, cerca: number): Lugar | undefined {
  const fuera = (s: Lugar) => Math.hypot(Math.max(0, s.x - x, x - s.x - s.w), Math.max(0, s.y - y, y - s.y - s.h)), centro = (s: Lugar) => Math.hypot(s.x + s.w / 2 - x, s.y + s.h / 2 - y)
  return l.filter((s) => fuera(s) <= cerca).sort((a, b) => fuera(a) - fuera(b) || centro(a) - centro(b))[0]
}

/** Pone la pieza ahí. Regresa el acomodo nuevo y en qué hoja y lugar quedó, o por qué no se puede. */
export function poner(g: Grupo, plan: SheetPlan, m: Movida, a: number, s: Pick<Lugar, 'x' | 'y' | 'girar'>): { plan: SheetPlan; si: number; j: number } | { error: string } {
  if (lasCortadas(plan, g.cortadas).has(a)) return { error: 'Esa hoja ya la cortaste: no se le meten piezas.' }
  const r = movePiece(plan, { de: m.de, pieza: m.j, a, x: s.x, y: s.y, girar: s.girar }, g.pieces, g.spec, conFijas(g))
  if ('error' in r) return r
  // La hoja que se queda vacía se quita, y las de después se recorren.
  const sola = a !== m.de && plan.sheets[m.de].placed.length === 1, puesta = r.plan.sheets[sola && a > m.de ? a - 1 : a]
  const final = enSuLugar(r.plan, g.cortadas)
  return { plan: final, si: final.sheets.indexOf(puesta), j: a === m.de ? m.j : puesta.placed.length - 1 }
}

/** Pone los lugares encima del dibujo de la hoja y deja que las piezas se escojan con el teclado. */
export function conLugares(svg: string, lugares: Lugar[] | undefined, o: { parada: boolean; ancho: number; hoja: string; unidad: string; fmt: (mm: number) => string }): string {
  // Un dibujo con botones adentro ya no es una sola imagen para el lector de pantalla.
  const vivo = svg.replace('role="img"', 'role="group"')
  if (!lugares) return vivo.replaceAll('<g data-i="', '<g role="button" tabindex="0" data-i="')
  const cajas = lugares.map((s, n) => {
    const b = o.parada ? { x: o.ancho - s.y - s.h, y: s.x, w: s.h, h: s.w } : s
    return `<g class="lugar" role="button" tabindex="0" data-lugar="${n}" aria-label="Poner aquí${s.girar ? ', girada' : ''}: ${o.hoja}, a ${o.fmt(s.x)} por ${o.fmt(s.y)} ${o.unidad} de la esquina"><rect x="${b.x + 5}" y="${b.y + 5}" width="${Math.max(1, b.w - 10)}" height="${Math.max(1, b.h - 10)}"/></g>`
  }).join('')
  return vivo.replace('</svg>', () => `${cajas}</svg>`)
}

/** Lo de abajo mientras se mueve una pieza: qué pieza es, en qué hojas cabe, girarla o dejarla como estaba. */
export function BarraMover({ titulo, dice, mal, hojas, aqui, girada, onHoja, onGirar, onNueva, onCancelar, children }: {
  titulo: React.ReactNode; dice: string; mal?: boolean; hojas: { si: number; nombre: string }[]; aqui: number; girada: boolean
  onHoja: (si: number) => void; onGirar: () => void; /** Sin esto no sale: ya está sola en su hoja. */ onNueva?: () => void; onCancelar: () => void
  /** Los botones para pasar de hoja. */ children?: React.ReactNode
}) {
  return (
    <>
      <p className="hojas-dice" role="status">{titulo}<br /><span className={mal ? 'hojas-no' : 'muted'}>{dice}</span></p>
      <div className="chips scroll-x hojas-cabe" role="group" aria-label="Hojas donde cabe">
        {hojas.map((h) => <button key={h.si} type="button" className={`chip ${h.si === aqui ? 'on' : ''}`} aria-pressed={h.si === aqui} onClick={() => onHoja(h.si)}>{h.nombre}</button>)}
        {onNueva && <button type="button" className="chip" onClick={onNueva}><FilePlus2 size={16} aria-hidden /> Hoja nueva</button>}
      </div>
      {children}
      <div className="hojas-hace">
        <button type="button" className="btn ghost" aria-pressed={girada} onClick={onGirar}><RotateCw aria-hidden /> Girar</button>
        <button type="button" className="btn ghost" onClick={onCancelar}><X aria-hidden /> Cancelar</button>
      </div>
    </>
  )
}
