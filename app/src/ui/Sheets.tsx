import { useEffect, useMemo, useState } from 'react'
import { RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react'
import type { BPiece, Layout } from '../data/bases'
import { sheetSvg } from './sheetSvg'

const TONES = 8
const MIN_NUM = 100 // unidades del dibujo: unos 12 px en un teléfono de 360
const MAX_NUM = 150

/** Acomodo en hojas: cada hoja con el número de sus piezas en grande, la lista de qué es cada número y, al tocarla, la hoja a pantalla completa. */
export default function Sheets({ layout, pieces, l, a, label, veta = false }: { layout: Layout; pieces: BPiece[]; l: number; a: number; label: string; veta?: boolean }) {
  const [open, setOpen] = useState<number>()
  return (
    <>
      {layout.sheets.map((s, si) => {
        const title = `${label} · hoja ${si + 1} de ${layout.sheets.length}`
        const counts = new Map<number, number>()
        for (const p of s.placed) counts.set(p.i, (counts.get(p.i) ?? 0) + 1)
        return (
          <figure key={si} className="cut-sheet">
            <figcaption>{title} · {s.usedPct} % de uso</figcaption>
            <button type="button" className="sheet-open" onClick={() => setOpen(si)} aria-label={`Ver en grande ${label}, hoja ${si + 1}: ${s.placed.length} piezas`}>
              <svg viewBox={`-4 -4 ${l + 8} ${a + 8}`} aria-hidden>
                <rect x="0" y="0" width={l} height={a} className="cut-board" />
                {s.placed.map((p, k) => {
                  const n = String(p.i + 1)
                  // El número más grande que cabe en la pieza; si no llega a leerse, la pieza va sin número (está en la lista y en la vista grande).
                  const fs = Math.min(MAX_NUM, p.h * 0.85, (p.w * 0.85) / (0.6 * n.length))
                  return (
                    <g key={k} className={`pz pz${p.i % TONES}`}>
                      <rect x={p.x} y={p.y} width={p.w} height={p.h} />
                      {fs >= MIN_NUM && <text x={p.x + p.w / 2} y={p.y + p.h / 2} fontSize={fs} textAnchor="middle" dominantBaseline="central">{n}</text>}
                    </g>
                  )
                })}
              </svg>
              <small className="muted"><ZoomIn aria-hidden /> Toca la hoja para verla en grande, con medidas y cantos</small>
            </button>
            <ol className="sheet-key">
              {[...counts].sort(([x], [y]) => x - y).map(([i, q]) => (
                <li key={i}><b className={`pz${i % TONES}`}>{i + 1}</b><span>{pieces[i].n} <span className="money">{pieces[i].l}×{pieces[i].a}</span>{q > 1 ? ` · ${q} aquí` : ''}</span></li>
              ))}
            </ol>
          </figure>
        )
      })}
      {open !== undefined && layout.sheets[open] && (
        <SheetFull title={`${label} · hoja ${open + 1} de ${layout.sheets.length}`} layout={layout} si={open} pieces={pieces} l={l} a={a} veta={veta} onClose={() => setOpen(undefined)} />
      )}
    </>
  )
}

const ZOOMS = [1, 1.6, 2.4, 3.4]

/** La hoja a pantalla completa: girada a lo largo en el teléfono, con acercar y alejar; cada pieza con número, medida y cantos. */
function SheetFull({ title, layout, si, pieces, l, a, veta, onClose }: { title: string; layout: Layout; si: number; pieces: BPiece[]; l: number; a: number; veta: boolean; onClose: () => void }) {
  const [turned, setTurned] = useState(() => window.innerHeight > window.innerWidth)
  const [zoom, setZoom] = useState(0)
  const html = useMemo(() => {
    const size = layout.sheets[si].size
    const W = (size?.l ?? l) + 60
    const H = (size?.a ?? a) + 60
    const flat = sheetSvg({ material: { id: `bases${l}x${a}`, l, a, veta }, pieces, layout }, si, pieces.map((_, i) => i + 1))
    // Girada: el mismo dibujo dentro de otro, a 90°, para que el largo de la hoja corra hacia abajo de la pantalla.
    return turned ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${H} ${W}" class="sheet-map" role="img" aria-label="${title}"><g transform="translate(${H} 0) rotate(90)">${flat.replace('class="sheet-map"', `width="${W}" height="${H}"`)}</g></svg>` : flat
  }, [layout, si, pieces, l, a, veta, turned, title])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="sheet-full" role="dialog" aria-modal="true" aria-label={title}>
      <header>
        <strong className="grow">{title}</strong>
        <button type="button" className="icon-btn" aria-label="Girar la hoja" onClick={() => setTurned(!turned)}><RotateCw aria-hidden /></button>
        <button type="button" className="icon-btn" aria-label="Alejar" disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}><ZoomOut aria-hidden /></button>
        <button type="button" className="icon-btn" aria-label="Acercar" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom(zoom + 1)}><ZoomIn aria-hidden /></button>
        <button type="button" className="icon-btn" aria-label="Cerrar" autoFocus onClick={onClose}><X aria-hidden /></button>
      </header>
      <div className="sheet-full-scroll">
        <div style={{ width: `${ZOOMS[zoom] * 100}%` }} dangerouslySetInnerHTML={{ __html: html }} />
      </div>
      <small className="muted">Verde: canto delgado · naranja: canto grueso · rayado: retazo que sobra. Medidas en mm.</small>
    </div>
  )
}
