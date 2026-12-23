import { useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { BPiece, Sheet, SheetSpec } from '../../data/bases'
import type { Cut } from '../../data/cutOptimizer'
import { sawSteps, type SawStep } from '../../data/sheetPlan'
import { sheetSvg } from '../sheetSvg'

/** Los pasos de la hoja; si no se refila, ese paso no sale. */
const pasosDe = (s: Sheet, spec: SheetSpec): SawStep[] => sawSteps(s, spec).filter((x) => x.tipo !== 'refila' || x.guia > 0)

/** La línea del corte: la del plan si es de este paso; si no, la que marcan las piezas. */
function lineaDe(s: Sheet, paso: SawStep, cuts: Cut[] | undefined, pasos: number): Cut | undefined {
  if (paso.tipo === 'refila') return undefined
  const v = paso.sentido === 'ancho', c = cuts?.length === pasos ? cuts[paso.n - 1] : undefined
  if (c && v === (Math.abs(c.x1 - c.x2) < 0.1)) return c
  const q = paso.piezas.map((j) => s.placed[j]).filter(Boolean)
  if (!q.length) return undefined
  const x0 = Math.min(...q.map((p) => p.x)), x1 = Math.max(...q.map((p) => p.x + p.w)), y0 = Math.min(...q.map((p) => p.y)), y1 = Math.max(...q.map((p) => p.y + p.h))
  return v ? { x1, y1: y0, x2: x1, y2: y1 } : { x1: x0, y1, x2: x1, y2: y1 }
}

export type PasosProps = {
  hoja: Sheet; spec: SheetSpec; cuts?: Cut[]; pieces: (Pick<BPiece, 'n' | 'e' | 'ranura'> & { caz?: number })[]; cods: (string | number)[]
  veta?: boolean; parada?: boolean; min?: number; fmt?: (mm: number) => string; unidad?: string
  /** Al terminar el último corte. */ onListo?: () => void; cortada?: boolean
}

/** Los cortes de una hoja, uno por uno: el que toca va resaltado en el dibujo, con su guía en grande. */
export default function Pasos({ hoja, spec, cuts, pieces, cods, veta = false, parada, min, fmt = (mm) => String(Math.round(mm * 10) / 10), unidad = 'mm', onListo, cortada }: PasosProps) {
  const [at, setAt] = useState(0)
  const lista = useRef<HTMLOListElement>(null)
  const pasos = useMemo(() => pasosDe(hoja, spec), [hoja, spec])
  const total = pasos.filter((x) => x.tipo !== 'refila').length
  const i = Math.min(at, Math.max(0, pasos.length - 1)), paso = pasos[i]
  const html = useMemo(() => (paso ? sheetSvg({ material: { id: 'pasos', l: spec.l, a: spec.a, veta }, pieces, layout: { sheets: [hoja] } }, 0, cods, { fmt, parada, min, corte: { linea: lineaDe(hoja, paso, cuts, total), n: paso.n, piezas: paso.tipo === 'refila' ? [] : paso.piezas } }) : ''), [hoja, spec, paso, cuts, total, pieces, cods, veta, parada, min, fmt])
  if (!paso) return <p className="empty-line">Esta hoja va entera: no lleva cortes.</p>
  const letras = (x: SawStep) => { const c = new Map<string, number>(); for (const j of x.piezas) { const k = String(cods[hoja.placed[j].i]); c.set(k, (c.get(k) ?? 0) + 1) } return [...c].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)).join(', ') }
  const dice = (x: SawStep) => (x.tipo === 'refila' ? `Quita ${fmt(x.guia)} ${unidad} de las 4 orillas.` : x.texto.replace(/^Guía a [\d.]+ cm\. /, ''))
  const ir = (n: number) => { setAt(n); requestAnimationFrame(() => (lista.current?.children[n] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' })) }
  return (
    <div className="pasos">
      <div className="pasos-dibujo" dangerouslySetInnerHTML={{ __html: html }} />
      <div className="pasos-lado">
        <div className="paso-ahora" aria-live="polite">
          <small className="muted">{paso.tipo === 'refila' ? 'Antes de empezar' : `Corte ${paso.n} de ${total}`}</small>
          <strong className="num">{paso.tipo === 'refila' ? 'Refilar' : <>Guía a {fmt(paso.guia)} <small>{unidad}</small></>}</strong>
          <span>{dice(paso)}{paso.tipo !== 'refila' && <> Piezas: <b>{letras(paso)}</b>.</>}</span>
        </div>
        <div className="paso-nav">
          <button type="button" className="btn ghost" disabled={i === 0} onClick={() => ir(i - 1)}><ChevronLeft aria-hidden /> Anterior</button>
          {i < pasos.length - 1
            ? <button type="button" className="btn primary" onClick={() => ir(i + 1)}>Siguiente <ChevronRight aria-hidden /></button>
            : onListo && <button type="button" className="btn primary" onClick={onListo}>{cortada ? 'Terminar' : 'Ya corté la hoja'}</button>}
        </div>
        <ol className="paso-lista" ref={lista}>
          {pasos.map((x, n) => <li key={x.n}><button type="button" className={n === i ? 'on' : ''} aria-current={n === i ? 'step' : undefined} onClick={() => setAt(n)}><b>{x.n || '·'}</b><span>{x.tipo === 'refila' ? 'Refilar las orillas' : <>{fmt(x.guia)} {unidad} · {x.sentido === 'largo' ? 'a lo largo' : 'a lo ancho'}</>}</span>{x.tipo !== 'refila' && <small>{letras(x)}</small>}</button></li>)}
        </ol>
      </div>
    </div>
  )
}
