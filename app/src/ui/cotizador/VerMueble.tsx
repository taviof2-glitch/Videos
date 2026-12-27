import { Layers, Scissors } from 'lucide-react'
import { lazy, Suspense, useMemo, useState } from 'react'
import { baseTitle, calcBase, edgeText, hojasTexto, medidas, sheetOf, tablaNombre, type BPiece } from '../../data/bases'
import { hojaDe } from '../../data/cutlist'
import { toeOf } from '../../data/front'
import { cmTexto } from '../../data/medida'
import { simpleSummary } from '../../data/quoter'
import { pieceCodes, type SheetPlan } from '../../data/sheetPlan'
import { simpleClosetSketch } from '../../data/sketch'
import { Hojas, VisorHojas, type Grupo } from '../cortes/Hojas'
import { FrontDraw } from '../Library'
import { planDe } from '../quoterDraft'
import Sketch from '../Sketch'
import BotonEn3D, { Ensena } from './BotonEn3D'
import type { Cot } from './useCotizador'

const Furniture3D = lazy(() => import('../Furniture3D'))
const plural = (n: number, uno: string, varios = `${uno}s`) => `${n} ${n === 1 ? uno : varios}`
const VISTA = 'houselite-vista-mueble', MUESTRA = 4
type Vista = 'dibujo' | '3d'

/** El mueble de un vistazo: dibujo (o 3D), sus piezas con medida y sus hojas. Se acuerda de la última vista. */
export default function VerMueble({ c, titulo }: { c: Cot; titulo: string }) {
  const { cfg, e, form, solo, business, cutSpec, acomodo: { rows, veta }, hojas: { board, mdf, tableros }, buscando } = c
  const [vista, setVista] = useState<Vista>(() => { try { return localStorage.getItem(VISTA) === '3d' ? '3d' : 'dibujo' } catch { return 'dibujo' } })
  const [todas, setTodas] = useState(false), [abre, setAbre] = useState(false)
  const base = solo ? undefined : form.base
  const r = useMemo(() => { try { return base && calcBase(base, cfg) } catch { return undefined } }, [base, cfg])
  const { W, cuerpo: H, patas, D } = base ? medidas(base) : { W: 0, cuerpo: 0, patas: 0, D: 0 }
  const n = rows.reduce((a, p) => a + p.q, 0), hojas = board.sheets.length + mdf.sheets.length
  const uso = board.sheets.length ? Math.min(100, Math.round(board.sheets.reduce((a, s) => a + s.usedPct, 0) / board.sheets.length)) : 0
  const varios = tableros.length > 1, suyo = (p: BPiece) => (p.mdf ? 'Fondo 3 mm' : varios ? tablaNombre(p.mat) : '')
  const dibujo = r && base && W > 0 && H > 0 ? 'base' : !solo && cutSpec ? 'med' : !solo && form.simple && form.simple.ancho > 0 && form.simple.alto > 0 ? 'simple' : undefined
  const cambia = (v: Vista) => { setVista(v); try { localStorage.setItem(VISTA, v) } catch { /* sin espacio */ } }
  const igual = r && base && { width: W, height: H, patas, doors: r.built.puertas, drawers: r.built.cajones, front: r.built.front, title: baseTitle(base), business: business.name }
  return (
    <>
      <div className="row-between">
        <h2><Scissors className="i-inline" aria-hidden /> Piezas y hojas</h2>
        {rows.length > MUESTRA && <button type="button" className="btn ghost small" aria-expanded={todas} onClick={() => setTodas(!todas)}>{todas ? 'Ver menos' : `Ver las ${n}`}</button>}
      </div>
      <div className={`cot-vista${vista === '3d' && igual ? ' grande' : ''}`}>
      {dibujo && (
        <div className="cot-dibujo">
          {igual && vista === '3d'
            ? <Suspense fallback={<p className="loading" role="status">Armando el 3D…</p>}><Furniture3D {...igual} depth={D || base!.opts.esp || 15} toe={toeOf(r!.built.pieces)} /></Suspense>
            : igual ? <FrontDraw state={base!} cfg={cfg} /> : dibujo === 'med' ? <Sketch spec={cutSpec} share={todas} /> : <Sketch drawing={{ title: `Clóset sencillo abierto ${simpleSummary(form.simple!)}`, sketch: simpleClosetSketch(form.simple!) }} share={todas} />}
        </div>
      )}
      <div className="cot-hojas">
        <span><strong>{hojasTexto(tableros.map((t) => ({ nombre: t.nombre, hojas: t.plan.sheets.length })))}{uso ? ` · ${uso} %` : ''}</strong><small className="muted">{mdf.sheets.length ? `${mdf.sheets.length} de fondo · ` : ''}{plural(n, 'pieza')}{lineasJuntas(c)}</small>{buscando && <small className="muted" role="status"> Buscando un acomodo mejor…</small>}</span>
        <span className="cot-ver"><button type="button" className="btn ghost small" disabled={!hojas} onClick={() => setAbre(true)}><Layers aria-hidden /> Ver hojas</button>
        {igual && <button type="button" className="btn ghost small" aria-label={vista === '3d' ? 'Ver dibujo' : 'Ver en 3D'} title={vista === '3d' ? 'Ver dibujo' : 'Ver en 3D'} onClick={() => cambia(vista === '3d' ? 'dibujo' : '3d')}>{vista === '3d' ? 'Dibujo' : '3D'}</button>}</span>
      </div>
      </div>
      <BotonEn3D c={c} />
      <Ensena c={c} />
      <ul className="cot-piezas" aria-label={`Piezas: ${n}`}>
        {(todas ? rows : rows.slice(0, MUESTRA)).map((p, i) => (
          <li key={i}>
            <b>{p.q}</b>
            <span>{p.n}<small className="muted">{[suyo(p), todas && !p.mdf && edgeText(p.e), todas && p.ranura && 'ranura'].filter(Boolean).join(' · ')}</small></span>
            <span className="money">{cmTexto(p.l)} × {cmTexto(p.a)} <small>cm</small></span>
          </li>
        ))}
      </ul>
      {todas && rows.some((p) => p.ranura) && <small className="muted">Ranura: para el fondo del cajón, de 4 mm de ancho y 8 de profundo, a 18 mm del borde.</small>}
      {abre && (varios
        ? <HojasDeVarios c={c} titulo={titulo} onClose={() => setAbre(false)} />
        : <Hojas pieces={rows} sheet={sheetOf(cfg)} opts={{ veta }} plan={planDe(c.acomodo, e.plan)} editable titulo={titulo} onPlan={c.ponerPlan} onClose={() => setAbre(false)} />)}
    </>
  )
}
const lineasJuntas = (c: Cot) => (c.lines.length > (c.solo ? 1 : 0) ? '. Van juntas las de toda la cotización.' : '')

/** Muebles de distinto tablero: cada uno en sus hojas, una detrás de otra. */
function HojasDeVarios({ c, titulo, onClose }: { c: Cot; titulo: string; onClose: () => void }) {
  const { cfg, e, acomodo, hojas, buscando } = c, { rows } = acomodo
  const cods = useMemo(() => pieceCodes(rows), [rows])
  const grupos = useMemo((): Grupo[] => [
    ...acomodo.tableros.map((t) => ({ id: t.key, nombre: t.nombre.replace(/^./, (x) => x.toUpperCase()), pieces: rows, idx: t.idx, spec: sheetOf(cfg), opts: { veta: t.veta }, cods })),
    { id: 'fondo', nombre: 'Fondo 3 mm', pieces: rows, idx: rows.flatMap((p, i) => (p.mdf ? [i] : [])), spec: hojaDe('fondo', sheetOf(cfg)), opts: {}, cods },
  ].filter((g) => g.idx.length), [acomodo, rows, cfg, cods])
  const planes: Record<string, SheetPlan> = { ...Object.fromEntries(hojas.tableros.map((t) => [t.key, t.plan])), fondo: hojas.mdf }
  // Lo que se mueve a mano se guarda en su tablero; los demás se quedan como estaban.
  const mano = (id: string, p: SheetPlan) => {
    const ya = planDe(acomodo, e.plan) ?? { at: '' }, at = new Date().toISOString()
    if (id === 'fondo') { c.ponerPlan({ ...ya, at, fondo: acomodo.planes.mdf.paraGuardar(p) }); return }
    const t = acomodo.tableros.find((x) => x.key === id)
    if (!t) return
    const [tablero, ...otros] = acomodo.tableros.map((x, i) => ({ ...x.lector.paraGuardar(x === t ? p : hojas.tableros[i].plan), mat: x.key }))
    c.ponerPlan({ ...ya, at, tablero, otros })
  }
  // Suelta solo las hojas de ese tablero (o del fondo) y la app vuelve a buscar las suyas.
  const volver = (id: string) => {
    const { tablero, fondo, otros, ...ya } = planDe(acomodo, e.plan) ?? { at: '' }, [uno, ...mas] = [tablero, ...(otros ?? [])].filter((s) => s && s.mat !== id)
    c.ponerPlan({ ...ya, at: new Date().toISOString(), ...(uno && { tablero: uno }), ...(mas.length && { otros: mas.filter((s) => !!s) }), ...(fondo && id !== 'fondo' && { fondo }) })
    c.buscarOtro()
  }
  return <VisorHojas titulo={titulo} grupos={grupos} planes={planes} buscando={buscando} onMano={mano} onVolver={volver} onClose={onClose} />
}
