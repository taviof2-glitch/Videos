import { RefThumb } from './RefPhoto'
import type { Ref } from '../data/refPhoto'
import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, GripVertical } from 'lucide-react'
import { formatDay } from '../data/dates'
import { isLate, STAGE_LABEL, STAGES, type JobItem } from '../data/jobs'
import type { Business, JobStage } from '../data/types'
import { useActor } from './actor'
import { celebrate } from './celebrate'
import { advanceJob } from './jobNotify'
import type { CutNote } from '../data/materialUse'

const COLS = STAGES.filter((s) => s !== 'liquidado')

/**
 * Tablero de obras: una columna por etapa. Una obra se pasa de etapa arrastrándola de la agarradera (o con las flechas).
 * Liquidar se hace desde la lista, porque ahí se registra el cobro. `onMoved` recibe la obra y el aviso de lo que
 * se descontó del taller al entrar a corte (si lo hay).
 */
export default function JobBoard({ business, jobs, names, today, money, onOpen, onError, onMoved, refs }: { refs?: Map<string, Ref>; business: Business; jobs: JobItem[]; names: Map<string, string>; today: string; money: (c: number) => string; onOpen: (id: string) => void; onError: (m: string) => void; onMoved: (id: string, note?: CutNote) => void }) {
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number; over?: JobStage }>()
  const start = useRef<{ x: number; y: number }>(undefined)
  const wrap = useRef<HTMLDivElement>(null)
  const actor = useActor()
  const move = (item: JobItem, stage: JobStage) => {
    if (stage === item.job.stage) return
    void advanceJob(business, item, stage, { today, actor, customer: names.get(item.contactId ?? '') ?? 'Cliente' }).then(({ cut }) => {
      celebrate(STAGE_LABEL[stage])
      onMoved(item.id, cut)
    }, (e) => onError(e instanceof Error ? e.message : 'No se pudo mover'))
  }
  const stageAt = (x: number, y: number) => (document.elementsFromPoint(x, y).find((el) => (el as HTMLElement).dataset?.stage) as HTMLElement | undefined)?.dataset.stage as JobStage | undefined
  const down = (e: React.PointerEvent, id: string) => { e.preventDefault(); start.current = { x: e.clientX, y: e.clientY }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setDrag({ id, dx: 0, dy: 0 }) }
  const onMove = (e: React.PointerEvent) => {
    if (!drag || !start.current) return
    // Cerca de las orillas el tablero se recorre solo.
    const w = wrap.current
    if (w) { const r = w.getBoundingClientRect(); if (e.clientX > r.right - 44) w.scrollLeft += 14; else if (e.clientX < r.left + 44) w.scrollLeft -= 14 }
    setDrag({ id: drag.id, dx: e.clientX - start.current.x, dy: e.clientY - start.current.y, over: stageAt(e.clientX, e.clientY) })
  }
  const up = (e: React.PointerEvent, item: JobItem) => {
    const to = drag ? stageAt(e.clientX, e.clientY) : undefined
    setDrag(undefined); start.current = undefined
    if (to) move(item, to)
  }
  return (
    <div className="board" ref={wrap}>
      {COLS.map((stage) => {
        const here = jobs.filter((j) => j.job.stage === stage)
        return (
          <section key={stage} className={`board-col ${drag?.over === stage ? 'over' : ''}`} data-stage={stage} aria-label={STAGE_LABEL[stage]}>
            <h3>{STAGE_LABEL[stage]} <small>{here.length}</small></h3>
            {here.length === 0 && <p className="board-empty">Suelta aquí</p>}
            {here.map((j) => {
              const i = COLS.indexOf(stage)
              const me = drag?.id === j.id
              return (
                <article key={j.id} className={`board-card ${me ? 'dragging' : ''}`} style={me ? { transform: `translate(${drag.dx}px, ${drag.dy}px) rotate(2deg)` } : undefined}>
                  <button type="button" className="board-grip" aria-label={`Arrastrar ${j.title}`} onPointerDown={(e) => down(e, j.id)} onPointerMove={onMove} onPointerUp={(e) => up(e, j)} onPointerCancel={() => { setDrag(undefined); start.current = undefined }}><GripVertical aria-hidden /></button>
                  <button type="button" className="board-main" onClick={() => onOpen(j.id)}>
                    <RefThumb r={refs?.get(j.id)} />
                    <strong>{names.get(j.contactId ?? '') ?? 'Cliente'}</strong>
                    <span>{j.title}</span>
                    <small className={isLate(j.job, today) ? 'late' : ''}>{j.job.deliveryDate ? `${isLate(j.job, today) ? 'Atrasada · ' : 'Entrega '}${formatDay(j.job.deliveryDate)}` : 'Sin fecha'}{j.balanceCents > 0 ? ` · falta ${money(j.balanceCents)}` : ' · pagada'}</small>
                  </button>
                  <div className="board-arrows">
                    <button type="button" disabled={i === 0} aria-label="Etapa anterior" onClick={() => move(j, COLS[i - 1])}><ChevronLeft aria-hidden /></button>
                    <button type="button" disabled={i === COLS.length - 1} aria-label="Pasar a la siguiente etapa" onClick={() => move(j, COLS[i + 1])}><ChevronRight aria-hidden /></button>
                  </div>
                </article>
              )
            })}
          </section>
        )
      })}
    </div>
  )
}
