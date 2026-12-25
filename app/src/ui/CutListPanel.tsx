import { fromCutPieces } from '../data/labels'
import ToCutsButton from './ToCuts'
import { useEffect, useMemo, useState } from 'react'
import { sheetOf, type SheetSpec } from '../data/bases'
import { quoterSettings } from '../data/quoter'
import type { SavedPlan } from '../data/sheetPlan'
import OffcutTools from './OffcutTools'
import { usableRests } from '../data/offcuts'
import { cutListText, DEFAULT_SPECS, edgeMeters, furnitureLabels, hojaDe, KIND_LABEL, pack, planCm, projectTitle, projectPieces, type CutSpec, type FurnitureKind, type Material, type Piece, type SheetLayout } from '../data/cutlist'
import { whatsappLink } from '../data/reminder'
import { downloadBlob } from './share'
import type { Business, Quote } from '../data/types'
import MedFields, { medForm, medSpec, type MedForm } from './MedFields'
import Sketch from './Sketch'

const num = (s: string) => Math.max(0, parseFloat(s) || 0)
type Item = { kind: FurnitureKind; f: MedForm }
const toItem = (s: CutSpec): Item => ({ kind: s.kind, f: medForm(s) })
const toSpec = (it: Item, grosor: number): CutSpec => medSpec(it.kind, it.f, grosor)

const MATERIALS: [Material, (grosor: number) => string][] = [
  ['melamina', (g) => `Melamina de ${g} mm`],
  ['fondo', () => 'Fondo de 3 mm'],
]

/**
 * Despiece de un proyecto: uno o varios muebles, con las piezas por cortar y cómo acomodarlas
 * todas juntas en las hojas del taller.
 */
export default function CutListPanel({ business, initial, initialMore, initialGirar, quote, onSave, onSpecs }: {
  business: Business
  initial?: Partial<CutSpec>
  /** Los demás muebles del proyecto (de una cotización guardada). */
  initialMore?: CutSpec[]
  initialGirar?: boolean
  /** La cotización guardada de la que es, si ya hay. */
  quote?: Quote
  /** Si hay una cotización abierta: guarda este despiece en ella. */
  onSave?: (specs: CutSpec[], girar: boolean) => Promise<void>
  /** Avisa cada vez que cambia el proyecto (para que el cotizador sume los demás muebles). */
  onSpecs?: (specs: CutSpec[], girar: boolean) => void
}) {
  const [items, setItems] = useState<Item[]>(() => [toItem({ ...DEFAULT_SPECS[initial?.kind ?? 'escritorio'], ...initial }), ...(initialMore ?? []).map(toItem)])
  const [sel, setSel] = useState(0)
  const [grosor, setGrosor] = useState(String(initial?.grosor ?? 15))
  const [girar, setGirar] = useState(initialGirar ?? true)
  const [msg, setMsg] = useState('')

  const g = num(grosor) || 15
  const specs = useMemo(() => items.map((it) => toSpec(it, g)), [items, g]), tv = initial?.tv
  // Las piezas se enseñan con las mismas reglas con que se cotizó.
  const verlos = useMemo(() => (tv ? specs.map((s) => ({ ...s, tv })) : specs), [specs, tv])
  useEffect(() => onSpecs?.(specs, girar), [specs, girar]) // eslint-disable-line react-hooks/exhaustive-deps
  const labels = furnitureLabels(specs)
  const cur = items[Math.min(sel, items.length - 1)]
  const idx = items.indexOf(cur)
  const hasPieces = projectPieces(verlos).length > 0
  const patch = (fn: (it: Item) => Item) => { setItems(items.map((it, i) => (i === idx ? fn(it) : it))); setMsg('') }

  return (
    <>
      <section className="card form">
        <div className="proj-chips" role="tablist" aria-label="Muebles del proyecto">
          {items.map((_, i) => (
            <button key={i} type="button" role="tab" aria-selected={i === idx} className={`chip ${i === idx ? 'on' : ''}`} onClick={() => setSel(i)}>{i + 1}. {labels[i]}</button>
          ))}
          <button type="button" className="chip" onClick={() => { setItems([...items, toItem(DEFAULT_SPECS.bajo)]); setSel(items.length); setMsg('') }}>+ Agregar mueble</button>
        </div>
        {items.length > 1 && <p className="muted">Las piezas de los {items.length} muebles se acomodan juntas en las mismas hojas.</p>}
        <label>
          ¿Qué mueble es?
          <select value={cur.kind} onChange={(e) => { const k = e.target.value as FurnitureKind; patch(() => toItem(DEFAULT_SPECS[k])) }}>
            {(Object.keys(KIND_LABEL) as FurnitureKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
        </label>
        <MedFields kind={cur.kind} tv={tv ?? 0} form={cur.f} onChange={(f) => patch((it) => ({ ...it, f }))} />
        <Sketch spec={verlos[idx]} />
        {items.length > 1 && (
          <button type="button" className="btn danger-text" onClick={() => { setItems(items.filter((_, i) => i !== idx)); setSel(Math.max(0, idx - 1)); setMsg('') }}>Quitar este mueble del proyecto</button>
        )}
        <div className="two">
          <label>
            Grosor de la melamina (mm)
            <input value={grosor} onChange={(e) => { setGrosor(e.target.value); setMsg('') }} inputMode="numeric" />
          </label>
        </div>
        <label className="check"><input type="checkbox" checked={!girar} onChange={(e) => { setGirar(!e.target.checked); setMsg('') }} /><span>Respetar la veta (no girar piezas)</span></label>
      </section>

      <CutListResults business={business} specs={verlos} girar={girar} quote={quote} />
      {onSave && hasPieces && (
        <button type="button" className="btn primary" onClick={() => void onSave(specs, girar).then(() => setMsg(`Despiece guardado en la cotización${specs.length > 1 ? ` (${specs.length} muebles)` : ''}.`), (e) => setMsg(e instanceof Error ? e.message : 'No se pudo guardar'))}>Guardar despiece en la cotización</button>
      )}
      {msg && <p className="success" role="status">{msg}</p>}
    </>
  )
}

/** El dibujo de una hoja con sus piezas. Las piezas se numeran y la lista de abajo dice cuál es cuál. */
function Sheet({ layout, index, total, hoja }: { layout: SheetLayout; index: number; total: number; hoja: SheetSpec }) {
  const L = hoja.l / 10, A = hoja.a / 10
  return (
    <figure className="cut-sheet">
      <figcaption>Hoja {index} de {total} · {layout.usedPct} % aprovechado</figcaption>
      <svg viewBox={`-1 -1 ${L + 2} ${A + 2}`} role="img" aria-label={`Acomodo de la hoja ${index}: ${layout.pieces.length} piezas`}>
        <rect x="0" y="0" width={L} height={A} className="cut-board" />
        {layout.pieces.map((p, i) => {
          const small = Math.min(p.w, p.h) < 16 || Math.max(p.w, p.h) < 40
          return (
            <g key={i}>
              <rect x={p.x} y={p.y} width={p.w} height={p.h} className="cut-rect" />
              <text x={p.x + p.w / 2} y={p.y + p.h / 2} className={small ? 'cut-label small' : 'cut-label'} textAnchor="middle" dominantBaseline="central">
                {small ? i + 1 : `${i + 1} · ${p.w}×${p.h}`}
              </text>
            </g>
          )
        })}
      </svg>
      <ol className="cut-legend">
        {layout.pieces.map((p, i) => <li key={i}>{p.name} <small className="muted">{p.w} × {p.h}</small></li>)}
      </ol>
    </figure>
  )
}

/** La lista de piezas y el acomodo en hojas (también se usa para ver el despiece guardado en una cotización). */
export function CutListResults({ business, specs, girar, pieces: saved, sheetPlan, quote }: { business: Business; specs: CutSpec[]; girar: boolean; /** Piezas guardadas; si no, se calculan de las medidas. */ pieces?: Piece[]; /** El acomodo guardado con la cotización. */ sheetPlan?: SavedPlan; quote?: Quote }) {
  const [msg, setMsg] = useState('')
  const [busca, setBusca] = useState(false)
  const { cfg } = quoterSettings(business)
  const hoja = sheetOf(cfg)
  const o = { hoja, guardado: sheetPlan }
  const pieces = useMemo(() => saved ?? projectPieces(specs), [saved, JSON.stringify(specs)]) // eslint-disable-line react-hooks/exhaustive-deps
  const text = cutListText(specs, girar, saved, o)
  // Se busca un acomodo mejor sin trabar la pantalla; el número de hojas puede bajar.
  useEffect(() => {
    const quit = new AbortController()
    const pend = MATERIALS.map(([m]) => planCm(pieces, m, girar, o)).filter((p) => p.list.length && !p.plan.terminado)
    if (!pend.length) return
    const t = setTimeout(() => {
      setBusca(true)
      void Promise.all(pend.map((p) => p.lector.mejora(p.plan, quit.signal))).catch(() => undefined).then(() => { if (!quit.signal.aborted) setBusca(false) })
    }, 500)
    return () => { clearTimeout(t); quit.abort(); setBusca(false) }
  }, [pieces, girar, sheetPlan, hoja.l, hoja.a, hoja.sierra, hoja.refile]) // eslint-disable-line react-hooks/exhaustive-deps
  const grosor = specs[0]?.grosor ?? 15
  const canto = edgeMeters(pieces)

  async function labels() {
    try {
      const { cutLabelsPdf } = await import('./documents')
      const groups = MATERIALS.map(([material, label]) => ({ label: label(grosor), sheets: pack(pieces, material, girar, o).sheets })).filter((g) => g.sheets.length)
      const pdf = await cutLabelsPdf(projectTitle(specs), groups)
      if (await downloadBlob(new Blob([pdf as BlobPart], { type: 'application/pdf' }), 'etiquetas-de-corte.pdf')) setMsg('Etiquetas descargadas.')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudieron generar las etiquetas')
    }
  }

  async function sct(material: 'melamina' | 'fondo') {
    const { sketchCutFromCm } = await import('../data/bases')
    const name = `despiece${material === 'fondo' ? '-fondos' : ''}.sct`
    const ok = await downloadBlob(new Blob([sketchCutFromCm(pieces, material, girar, o)], { type: 'application/octet-stream' }), name)
    setMsg(ok ? `Se descargó ${name}: ábrelo en SketchCut PRO.` : 'No se pudo descargar el archivo.')
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setMsg('Lista copiada.')
    } catch {
      setMsg('No se pudo copiar. Usa el botón de WhatsApp.')
    }
  }

  return (
    <>
      {pieces.length === 0 ? (
        <p className="muted">Escribe las medidas del mueble para ver sus piezas.</p>
      ) : (
        MATERIALS.map(([material, label]) => {
          const mine = pieces.filter((p) => p.material === material)
          if (!mine.length) return null
          const h = hojaDe(material, hoja)
          const { sheets, tooBig } = pack(pieces, material, girar, o)
          return (
            <section className="card" key={material}>
              <div className="row-between">
                <h2>{label(grosor)}</h2>
                <strong>{sheets.length} {sheets.length === 1 ? 'hoja' : 'hojas'}</strong>
              </div>
              <table className="cut-table">
                <thead><tr><th>Cant.</th><th>Pieza</th><th>Largo</th><th>Ancho</th></tr></thead>
                <tbody>
                  {mine.map((p) => (
                    <tr key={p.name}><td>{p.qty}</td><td>{p.name}</td><td>{p.largo}</td><td>{p.ancho}</td></tr>
                  ))}
                </tbody>
              </table>
              {tooBig.map((p) => <p className="note-box bad" key={p.name}>{p.name} ({p.largo} × {p.ancho} cm) no cabe en una hoja de {h.l / 10} × {h.a / 10}: hay que unir dos piezas.</p>)}
              {sheets.map((s, i) => <Sheet key={i} layout={s} index={i + 1} total={sheets.length} hoja={h} />)}
            </section>
          )
        })
      )}

      {pieces.length > 0 && (
        <OffcutTools business={business} kerf={cfg.sierra} esp={grosor} fixed={!girar} quote={quote} title={projectTitle(specs)} sheetPrice={cfg.hoja} sheetArea={hoja.l * hoja.a}
          board={pieces.filter((p) => p.material === 'melamina').map((p) => ({ n: p.name, l: p.largo * 10, a: p.ancho * 10, q: p.qty, ...(p.fiel && { fiel: p.fiel }) }))}
          fondo={pieces.filter((p) => p.material === 'fondo').map((p) => ({ n: p.name, l: p.largo * 10, a: p.ancho * 10, q: p.qty }))}
          rests={(['melamina', 'fondo'] as const).flatMap((m) => pack(pieces, m, girar, o).sheets.flatMap((s, i) =>
            usableRests(s.free.map((f) => ({ w: f.w * 10, h: f.h * 10 })), m !== 'fondo' && !girar).map((r) => ({ ...r, esp: m === 'fondo' ? 3 : grosor, kind: m === 'fondo' ? ('fondo' as const) : ('tablero' as const), sheet: i + 1 })),
          ))} />
      )}
      {canto > 0 && <section className="card"><div className="row-between"><h2>Cubrecanto</h2><strong>{canto} m</strong></div><p className="muted">Puertas, frentes y cubiertas en sus cuatro lados; lo demás, solo el frente.</p></section>}
      {pieces.some((p) => p.material === 'tubo') && (
        <section className="card">
          <h2>Tubos</h2>
          <table className="cut-table">
            <thead><tr><th>Cant.</th><th>Pieza</th><th>Largo</th><th></th></tr></thead>
            <tbody>
              {pieces.filter((p) => p.material === 'tubo').map((p) => <tr key={p.name}><td>{p.qty}</td><td>{p.name}</td><td>{p.largo}</td><td></td></tr>)}
            </tbody>
          </table>
        </section>
      )}

      {pieces.length > 0 && (
        <>
          {busca && <p className="muted" role="status">Buscando un acomodo mejor…</p>}
          <p className="muted">Medidas en centímetros, hojas de {hoja.l / 10} × {hoja.a / 10} cm{hoja.refile > 0 ? ` refiladas ${hoja.refile / 10} cm por orilla` : ' sin refilar'} y {hoja.sierra} mm de disco entre cortes. Es una guía: revisa las medidas contra tu herraje (correderas, bisagras) antes de cortar.</p>
          <div className="quoter-actions">
            <a className="btn sale" href={whatsappLink(text, '', business.country)} target="_blank" rel="noopener noreferrer">Enviar lista por WhatsApp</a>
            <button type="button" className="btn ghost" onClick={() => void copy()}>Copiar lista</button>
            <button type="button" className="btn ghost" onClick={() => void labels()}>Etiquetas de corte (PDF)</button>
            <ToCutsButton pieces={fromCutPieces(pieces)} veta={!girar} title={projectTitle(specs)} />
            <button type="button" className="btn ghost" onClick={() => void sct('melamina')}>Descargar para SketchCut PRO (.sct)</button>
            {pieces.some((p) => p.material === 'fondo') && <button type="button" className="btn ghost" onClick={() => void sct('fondo')}>Fondos para SketchCut (.sct)</button>}
          </div>
          {msg && <p className="success" role="status">{msg}</p>}
        </>
      )}
    </>
  )
}
