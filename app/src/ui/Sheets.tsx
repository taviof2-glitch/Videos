import { useMemo, useState } from 'react'
import { ZoomIn } from 'lucide-react'
import type { BPiece, Layout } from '../data/bases'
import { pieceCodes, type SheetPlan } from '../data/sheetPlan'
import { VisorHojas, type Grupo } from './cortes/Hojas'
import { sheetSvg } from './sheetSvg'

/** Acomodo en hojas: cada hoja con la letra de sus piezas, la lista de qué es cada letra y, al tocarla, la hoja a pantalla completa. */
export default function Sheets({ layout, pieces, l, a, label, veta = false }: { layout: Layout; pieces: BPiece[]; l: number; a: number; label: string; veta?: boolean }) {
  const [open, setOpen] = useState<number>()
  const cods = useMemo(() => pieceCodes(pieces), [pieces])
  // El disco no viene aquí: por eso esta vista no enseña los pasos de la sierra.
  const grupos = useMemo((): Grupo[] => [{ id: 'hojas', nombre: label, pieces, idx: pieces.map((_, i) => i), spec: { l, a, sierra: 0, refile: 0 }, opts: { veta }, cods }], [label, pieces, l, a, veta, cods])
  const planes = useMemo(() => ({ hojas: { cuts: [], cutM: 0, cutCount: 0, tried: 0, mode: 'mixto', bound: 0, optimo: false, ajustes: 0, refilados: 0, motor: 2, terminado: true, ...layout } as SheetPlan }), [layout])
  const svgs = useMemo(() => layout.sheets.map((_, si) => sheetSvg({ material: { id: `s${l}x${a}`, l, a, veta }, pieces, layout }, si, cods, { min: 84 })), [layout, pieces, l, a, veta, cods])
  return (
    <>
      {layout.sheets.map((s, si) => {
        const counts = new Map<string, { i: number; q: number }>()
        for (const p of s.placed) { const c = cods[p.i], x = counts.get(c); if (x) x.q++; else counts.set(c, { i: p.i, q: 1 }) }
        return (
          <figure key={si} className="cut-sheet">
            <figcaption>{label} · hoja {si + 1} de {layout.sheets.length} · {s.usedPct} % de uso</figcaption>
            <button type="button" className="sheet-open" onClick={() => setOpen(si)} aria-label={`Ver en grande ${label}, hoja ${si + 1}: ${s.placed.length} piezas`}>
              <span dangerouslySetInnerHTML={{ __html: svgs[si] }} />
              <small className="muted"><ZoomIn aria-hidden /> Toca la hoja para verla en grande, con medidas y cantos</small>
            </button>
            <ol className="sheet-key">
              {[...counts].sort(([, x], [, y]) => x.i - y.i).map(([c, { i, q }]) => (
                <li key={c}><b>{c}</b><span>{pieces[i].n} <span className="money">{pieces[i].l}×{pieces[i].a}</span>{q > 1 ? ` · ${q} aquí` : ''}</span></li>
              ))}
            </ol>
          </figure>
        )
      })}
      {open !== undefined && layout.sheets[open] && <VisorHojas titulo={label} grupos={grupos} planes={planes} inicio={{ id: 'hojas', si: open }} sinPasos onClose={() => setOpen(undefined)} />}
    </>
  )
}
