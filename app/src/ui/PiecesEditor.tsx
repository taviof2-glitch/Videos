import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { edgeText, type BPiece } from '../data/bases'
import type { JobItem } from '../data/jobs'
import { saveJobPieces, type ShopData } from '../data/workshop'

type Row = { n: string; l: string; a: string; q: string; e: string; mdf: boolean; rest: Partial<BPiece> }
const EDGES: [string, string][] = [['----', 'Sin canto'], ['D---', '1 largo'], ['DD--', '2 largos'], ['D-D-', '1 largo y 1 ancho'], ['DDD-', '2 largos y 1 ancho'], ['DDDD', '4 lados'], ['G---', '1 largo grueso'], ['GGGG', '4 lados grueso']]
const toRow = (p: BPiece): Row => { const { n, l, a, q, e, mdf, ...rest } = p; return { n, l: String(l), a: String(a), q: String(q), e: e || '----', mdf: !!mdf, rest } }
const num = (s: string) => Number(s.replace(',', '.')) || 0

/** Aviso de dónde salió el despiece de la obra y botón para corregirlo. */
export function PiecesSource({ data, onEdit }: { data: ShopData; onEdit: () => void }) {
  const text = data.source === 'guardado' ? 'Despiece guardado por ti.'
    : data.source === 'propuesto' ? `Despiece propuesto con medidas normales (${data.from}). Revísalo: si algo no es así, corrígelo y guárdalo.`
    : data.source === 'medidas' ? 'Despiece sacado de las medidas de la cotización.'
    : 'Esta obra no trae despiece: no se supo qué mueble es. Agrega sus piezas y queda guardado.'
  return (
    <p className={`note-box ${data.source === 'propuesto' || data.source === 'vacio' ? 'warn' : ''}`}>
      {text} <button type="button" className="link-btn" onClick={onEdit}>{data.source === 'vacio' ? 'Agregar piezas' : 'Corregir despiece'}</button>
    </p>
  )
}

/** Tabla para corregir el despiece de una obra: medidas en mm, cantidad, canto y si es fondo de 3 mm. */
export default function PiecesEditor({ item, data, onClose }: { item: JobItem; data: ShopData; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>(() => data.pieces.map(toRow))
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...patch } : x)))
  const total = rows.reduce((t, r) => t + Math.max(0, Math.round(num(r.q))), 0)
  const run = (pieces: BPiece[] | undefined) => {
    setBusy(true)
    void saveJobPieces(item.id, pieces).then(onClose, (e) => { setErr(e instanceof Error ? e.message : 'No se pudo guardar'); setBusy(false) })
  }
  const save = () => {
    const bad = rows.findIndex((r) => r.n.trim() && !(num(r.l) > 0 && num(r.a) > 0 && num(r.q) > 0))
    if (bad >= 0) return setErr(`Al renglón ${bad + 1} («${rows[bad].n}») le falta largo, ancho o cantidad.`)
    const pieces = rows.filter((r) => r.n.trim()).map((r) => ({ ...r.rest, n: r.n, l: num(r.l), a: num(r.a), q: num(r.q), e: r.mdf ? '----' : r.e, ...(r.mdf && { mdf: true }) }) as BPiece)
    if (!pieces.length) return setErr('Agrega al menos una pieza.')
    run(pieces)
  }
  return (
    <div className="pz-edit">
      <div className="row-between"><strong>Corregir despiece</strong><span className="muted">{total} {total === 1 ? 'pieza' : 'piezas'}</span></div>
      <small className="muted">Medidas en milímetros. Al guardar, las palomitas de avance empiezan de cero porque cambian los números de pieza.</small>
      <ul className="pz-rows">
        {rows.map((r, i) => (
          <li key={i}>
            <div className="pz-top">
              <input aria-label={`Nombre de la pieza ${i + 1}`} value={r.n} placeholder="Nombre de la pieza" onChange={(e) => set(i, { n: e.target.value })} />
              <button type="button" className="icon-btn" aria-label={`Quitar ${r.n || 'pieza'}`} onClick={() => setRows((x) => x.filter((_, k) => k !== i))}><Trash2 aria-hidden /></button>
            </div>
            <div className="pz-nums">
              <label><span>Largo</span><input inputMode="decimal" value={r.l} onChange={(e) => set(i, { l: e.target.value })} /></label>
              <label><span>Ancho</span><input inputMode="decimal" value={r.a} onChange={(e) => set(i, { a: e.target.value })} /></label>
              <label><span>Cant.</span><input inputMode="numeric" value={r.q} onChange={(e) => set(i, { q: e.target.value })} /></label>
            </div>
            <div className="pz-opts">
              <select aria-label={`Canto de ${r.n || 'la pieza'}`} value={r.e} disabled={r.mdf} onChange={(e) => set(i, { e: e.target.value })}>
                {!EDGES.some(([v]) => v === r.e) && <option value={r.e}>{edgeText(r.e)}</option>}
                {EDGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <label className="check"><input type="checkbox" checked={r.mdf} onChange={(e) => set(i, { mdf: e.target.checked })} /><span>Fondo 3 mm</span></label>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className="btn ghost" onClick={() => setRows((r) => [...r, { n: '', l: '', a: '', q: '1', e: '----', mdf: false, rest: {} }])}><Plus aria-hidden /> Agregar pieza</button>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="row-end">
        <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn primary" disabled={busy} onClick={save}>Guardar despiece</button>
      </div>
      {data.source === 'guardado' && <button type="button" className="link-btn" disabled={busy} onClick={() => run(undefined)}>Borrar mis cambios y volver al despiece automático</button>}
    </div>
  )
}
