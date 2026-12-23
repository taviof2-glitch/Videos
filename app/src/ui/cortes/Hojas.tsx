import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Lock, Scissors, X, ZoomIn, ZoomOut } from 'lucide-react'
import { edgeText, type BPiece, type Sheet, type SheetSpec } from '../../data/bases'
import { hojaDe, lectorPlan } from '../../data/cutlist'
import { pieceCodes, slotsDe, type PlanMode, type PlanOpts, type SavedPlan, type SheetPlan } from '../../data/sheetPlan'
import { sheetSvg } from '../sheetSvg'
import Pasos from './Pasos'

export type HojasProps = { pieces: BPiece[]; sheet: SheetSpec; fondo?: SheetSpec; opts?: PlanOpts; plan?: SavedPlan; editable?: boolean; onPlan: (p: SavedPlan) => void; onClose?: () => void; titulo: string }

/** Un material con sus piezas (`idx`: cuáles de la lista son suyas), su hoja y cómo se acomoda. */
export type Grupo = { id: string; nombre: string; pieces: (BPiece & { caz?: number })[]; idx: number[]; spec: SheetSpec; opts: PlanOpts; cods: string[]; /** Hojas que ya se cortaron: no se mueven. */ cortadas?: Cortada[] }
export type Cortada = { /** Su lugar entre las hojas. */ n: number; sheet: Sheet }
export type Slot = { sig: string; plan: SheetPlan }

const savedOf = (s?: Slot): SavedPlan | undefined => s && { at: '', tablero: s }
export const lectorDe = (g: Grupo) => lectorPlan(g.pieces, g.idx, g.spec, { ...g.opts, ...(g.cortadas?.length && { fijas: g.cortadas.map((c) => c.sheet) }) })
const huella = (s: Sheet) => s.placed.map((p) => [p.i, p.x, p.y, p.w, p.h].join(',')).sort().join(';')

/** Qué hojas del acomodo son las ya cortadas: lugar de la hoja → lugar en `cortadas`. Con dos hojas iguales, la de su número. */
export function lasCortadas(plan: Pick<SheetPlan, 'sheets'>, cortadas: Cortada[] = []): Map<number, number> {
  const out = new Map<number, number>()
  if (!cortadas.length) return out
  const todas = plan.sheets.map(huella)
  for (const [c, x] of cortadas.entries()) {
    const k = huella(x.sheet), si = todas[x.n] === k && !out.has(x.n) ? x.n : todas.findIndex((t, i) => t === k && !out.has(i))
    if (si >= 0) out.set(si, c)
  }
  return out
}
/** Las hojas ya cortadas se quedan en su número: la hoja 3 sigue siendo la 3 aunque se acomoden otras piezas. */
export function enSuLugar(plan: SheetPlan, cortadas: Cortada[] = []): SheetPlan {
  if (!cortadas.length) return plan
  const ya = lasCortadas(plan, cortadas), orden = plan.sheets.map((_, i) => i).filter((i) => !ya.has(i))
  for (const [i, c] of [...ya].sort((a, b) => cortadas[a[1]].n - cortadas[b[1]].n)) orden.splice(Math.min(cortadas[c].n, orden.length), 0, i)
  return { ...plan, sheets: orden.map((i) => plan.sheets[i]), cuts: plan.cuts.length === plan.sheets.length ? orden.map((i) => plan.cuts[i]) : plan.cuts }
}

/** «Hoja 2» o «Retazo 1»: los retazos propios se cuentan aparte. */
export function nombreHoja(plan: Pick<SheetPlan, 'sheets'>, si: number): string {
  const r = !!plan.sheets[si]?.size
  return `${r ? 'Retazo' : 'Hoja'} ${plan.sheets.slice(0, si + 1).filter((s) => !!s.size === r).length}`
}

/**
 * El acomodo de cada material: enseña al momento el guardado, el ya buscado o uno rápido, y busca uno mejor sin detener la
 * pantalla. Con uno guardado de estas mismas piezas no vuelve a buscar.
 */
export function useAcomodo(grupos: Grupo[], guardado: Record<string, Slot | undefined>, onSlot: (id: string, s: Slot) => void): { planes: Record<string, SheetPlan>; buscando: boolean } {
  const lectores = useMemo(() => grupos.map((g) => ({ g, lector: lectorDe(g) })), [grupos])
  const [previo, setPrevio] = useState(guardado)
  // El mismo contenido cuenta como lo mismo, aunque llegue en otro objeto.
  const igual = grupos.every((g) => previo[g.id] === guardado[g.id])
  if (!igual) setPrevio(guardado)
  const usa = igual ? previo : guardado
  const planes = useMemo(() => Object.fromEntries(lectores.map(({ g, lector }) => [g.id, enSuLugar(lector(savedOf(usa[g.id])), g.cortadas)])), [lectores, usa])
  const falta = lectores.find(({ g, lector }) => !lector.guardado(savedOf(guardado[g.id])))
  const clave = falta ? `${falta.g.id} ${falta.lector.huella()}` : ''
  const ahora = useRef({ falta, onSlot })
  useEffect(() => { ahora.current = { falta, onSlot } })
  useEffect(() => {
    if (!clave) return
    const alto = new AbortController()
    // Un respiro: mientras se siguen agregando piezas no se empieza a buscar.
    const t = setTimeout(() => {
      const x = ahora.current.falta
      if (!x) return
      const listo = (p: SheetPlan) => { if (!alto.signal.aborted) ahora.current.onSlot(x.g.id, x.lector.paraGuardar(enSuLugar(p, x.g.cortadas))) }
      void x.lector.mejora(undefined, alto.signal).then(listo, () => listo(x.lector()))
    }, 300)
    return () => { clearTimeout(t); alto.abort() }
  }, [clave])
  return { planes, buscando: !!clave }
}

/** Lo único que se escoge a la vista: menos hojas o más fácil de cortar. Las tiras van en Opciones. */
export function EligeAcomodo({ goal = 'hojas', mode = 'auto', onChange }: { goal?: PlanOpts['goal']; mode?: PlanMode; onChange: (o: { goal: 'hojas' | 'cortes'; mode: 'auto' | 'largo' | 'ancho' }) => void }) {
  const m = mode === 'mixto' ? 'auto' : mode
  return (
    <div className="elige-acomodo">
      <div className="seg" role="group" aria-label="Cómo acomodar">
        {([['hojas', 'Menos hojas'], ['cortes', 'Más fácil de cortar']] as const).map(([k, n]) => <button key={k} type="button" className={goal === k ? 'on' : ''} aria-pressed={goal === k} onClick={() => onChange({ goal: k, mode: m })}>{n}</button>)}
      </div>
      <details className="mini-fold"><summary>Opciones</summary>
        <div className="chips wrap" role="group" aria-label="Sentido de las tiras">
          {([['auto', 'Tiras combinadas'], ['largo', 'Tiras a lo largo'], ['ancho', 'Tiras a lo ancho']] as const).map(([k, n]) => <button key={k} type="button" className={`chip ${m === k ? 'on' : ''}`} aria-pressed={m === k} onClick={() => onChange({ goal, mode: k })}>{n}</button>)}
        </div>
      </details>
    </div>
  )
}

const ZOOMS = [1, 1.7, 2.6, 4]
const MAX_ZOOM = 5
/** El tamaño de la ventana, para saber cuántos milímetros tapa una letra que se lea. */
function useVentana() {
  const [v, setV] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useEffect(() => { const f = () => setV({ w: window.innerWidth, h: window.innerHeight }); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  return v
}

export type VisorProps = {
  titulo: string; grupos: Grupo[]; planes: Record<string, SheetPlan>; buscando?: boolean
  /** Con qué hoja abre. */ inicio?: { id: string; si: number }
  fmt?: (mm: number) => string; unidad?: string
  /** Marca o desmarca una hoja como ya cortada. Sin esto no sale el botón. */ onCortada?: (id: string, si: number, ya: boolean) => void
  /** Sin el botón de los cortes (cuando no se sabe el grueso del disco). */ sinPasos?: boolean
  onClose?: () => void; pie?: ReactNode
}

/** Las hojas a pantalla completa: de pie en el teléfono, se pasa de una a otra con el dedo y se acercan. */
export function VisorHojas({ titulo, grupos, planes, buscando, inicio, fmt = (mm) => String(Math.round(mm * 10) / 10), unidad = 'mm', onCortada, sinPasos, onClose, pie }: VisorProps) {
  const todas = useMemo(() => grupos.flatMap((g) => { const plan = planes[g.id], ya = plan && lasCortadas(plan, g.cortadas); return (plan?.sheets ?? []).map((s, si) => ({ g, si, s, plan, ya: ya.has(si) })) }), [grupos, planes])
  const [quiere, setAt] = useState(() => Math.max(0, inicio ? todas.findIndex((t) => t.g.id === inicio.id && t.si === inicio.si) : 0))
  const [zoom, setZoom] = useState(1)
  const [pasos, setPasos] = useState(false)
  const [sel, setSel] = useState<{ id: string; i: number }>()
  const tira = useRef<HTMLDivElement>(null), dedos = useRef<{ d: number; z: number }>(undefined), toque = useRef(0), aqui = useRef(quiere)
  const { w, h } = useVentana()
  const parada = h > w, at = Math.min(quiere, Math.max(0, todas.length - 1)), hoja = todas[at]

  const ir = (n: number, suave = true) => { const to = Math.min(todas.length - 1, Math.max(0, n)); aqui.current = to; setAt(to); setZoom(1); setSel(undefined); tira.current?.scrollTo({ left: to * tira.current.clientWidth, behavior: suave ? 'smooth' : 'instant' }) }
  // Al abrir, al regresar de los pasos o al girar el teléfono, la tira se para en la hoja que toca.
  useEffect(() => { if (!pasos) tira.current?.scrollTo({ left: aqui.current * tira.current.clientWidth, behavior: 'instant' }) }, [pasos, w])
  // Lo de atrás no se alcanza con el teclado ni con el lector de pantalla mientras están abiertas.
  useEffect(() => { const r = document.getElementById('root'); if (!r || r.inert) return; r.inert = true; return () => { r.inert = false } }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (pasos) setPasos(false); else onClose?.() }
      else if (!pasos && e.key === 'ArrowRight') ir(at + 1)
      else if (!pasos && e.key === 'ArrowLeft') ir(at - 1)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })
  const dibujos = useMemo(() => todas.map((t, n) => {
    if (Math.abs(n - at) > 1) return ''
    const L = t.s.size?.l ?? t.g.spec.l, A = t.s.size?.a ?? t.g.spec.a, [W, H] = parada ? [A, L] : [L, A]
    // 12 px en la pantalla, con lo que está acercado.
    const min = Math.max(18, Math.min(140, (12 * Math.max((W + 120) / (w - 16), (H + 60) / Math.max(200, h - 230))) / (n === at ? zoom : 1)))
    return sheetSvg({ material: { id: `v${n}`, l: t.g.spec.l, a: t.g.spec.a, veta: !!t.g.opts.veta }, pieces: t.g.pieces, layout: t.plan }, t.si, t.g.cods, { fmt, parada, min, sel: sel?.id === t.g.id ? sel.i : -1, cortada: t.ya })
  }), [todas, at, parada, w, h, zoom, fmt, sel])

  const lejos = (t: React.TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
  const tocar = (e: React.MouseEvent) => {
    // Dos toques seguidos acercan y alejan.
    const now = e.timeStamp
    if (now - toque.current < 300) { toque.current = 0; setZoom(zoom > 1 ? 1 : 2.6); return }
    toque.current = now
    const i = (e.target as Element).closest('[data-i]')?.getAttribute('data-i')
    setSel(i == null || (sel?.i === Number(i) && sel.id === hoja.g.id) ? undefined : { id: hoja.g.id, i: Number(i) })
  }
  const ya = !!hoja?.ya
  const nombre = hoja ? nombreHoja(hoja.plan, hoja.si) : ''
  const delMaterial = hoja ? hoja.plan.sheets.filter((s) => !!s.size === !!hoja.s.size).length : 0
  const p = sel && hoja && sel.id === hoja.g.id ? hoja.g.pieces[sel.i] : undefined
  const cerca = ZOOMS.find((z) => z > zoom + 0.05), menos = [...ZOOMS].reverse().find((z) => z < zoom - 0.05)

  return createPortal(
    <div className="hojas" role="dialog" aria-modal="true" aria-label={titulo}>
      <header>
        <div className="grow"><strong>{pasos ? 'Cortes · ' : ''}{nombre || titulo}{hoja && delMaterial > 1 ? ` de ${delMaterial}` : ''}{ya && <span className="hoja-ya"><Lock aria-hidden /> Cortada</span>}</strong><small className="muted">{hoja ? `${grupos.length > 1 ? `${hoja.g.nombre} · ` : ''}${hoja.s.usedPct} % aprovechado` : titulo}</small></div>
        {!pasos && <><button type="button" className="icon-btn" aria-label="Alejar" disabled={!menos} onClick={() => setZoom(menos ?? 1)}><ZoomOut aria-hidden /></button>
        <button type="button" className="icon-btn" aria-label="Acercar" disabled={!cerca} onClick={() => setZoom(cerca ?? MAX_ZOOM)}><ZoomIn aria-hidden /></button></>}
        {(pasos || onClose) && <button type="button" className="icon-btn" aria-label={pasos ? 'Regresar a la hoja' : 'Cerrar'} autoFocus onClick={() => (pasos ? setPasos(false) : onClose?.())}><X aria-hidden /></button>}
      </header>
      {!hoja ? <p className="empty-line">Todavía no hay piezas con medidas.</p> : pasos ? (
        <Pasos key={`${hoja.g.id}${hoja.si}`} hoja={hoja.s} spec={hoja.g.spec} cuts={hoja.plan.cuts[hoja.si]} pieces={hoja.g.pieces} cods={hoja.g.cods} veta={!!hoja.g.opts.veta} fmt={fmt} unidad={unidad} min={w >= 900 ? 40 : 88} cortada={ya}
          onListo={() => { setPasos(false); if (!ya) onCortada?.(hoja.g.id, hoja.si, true); aqui.current = Math.min(todas.length - 1, at + 1); setAt(aqui.current) }} />
      ) : <>
        <div className={`hojas-tira ${zoom > 1 ? 'cerca' : ''}`} ref={tira}
          onScroll={(e) => { if (zoom > 1) return; const n = Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)); if (n !== aqui.current && n < todas.length) { aqui.current = n; setAt(n); setSel(undefined) } }}
          onTouchStart={(e) => { dedos.current = e.touches.length === 2 ? { d: lejos(e.touches), z: zoom } : undefined }}
          onTouchMove={(e) => { const x = dedos.current; if (x && e.touches.length === 2) setZoom(Math.min(MAX_ZOOM, Math.max(1, Math.round(((x.z * lejos(e.touches)) / x.d) * 10) / 10))) }}>
          {todas.map((t, n) => (
            <div key={`${t.g.id}${t.si}`} className="hojas-una" aria-hidden={n !== at}>
              <div style={n === at && zoom > 1 ? { width: `${zoom * 100}%`, height: `${zoom * 100}%` } : undefined} onClick={n === at ? tocar : undefined} dangerouslySetInnerHTML={{ __html: dibujos[n] }} />
            </div>
          ))}
        </div>
        <footer>
          <p className="hojas-dice" role="status">{p ? <><b>{hoja.g.cods[sel!.i]}</b> {p.n} · {fmt(p.l)} × {fmt(p.a)} {unidad} · {hoja.s.placed.filter((q) => q.i === sel!.i).length} en esta hoja · {edgeText(p.e)}{p.ranura ? ' · ranura' : ''}</> : buscando ? 'Buscando un acomodo mejor…' : 'Toca una pieza para ver cuál es.'}</p>
          {todas.length > 1 && <div className="hojas-nav"><button type="button" className="icon-btn" aria-label="Hoja anterior" disabled={at === 0} onClick={() => ir(at - 1)}><ChevronLeft aria-hidden /></button><span className="num">{at + 1} / {todas.length}</span><button type="button" className="icon-btn" aria-label="Hoja siguiente" disabled={at === todas.length - 1} onClick={() => ir(at + 1)}><ChevronRight aria-hidden /></button></div>}
          {!(sinPasos && !onCortada) && <div className="hojas-hace">
            {!sinPasos && <button type="button" className="btn primary" onClick={() => { setZoom(1); setPasos(true) }}><Scissors aria-hidden /> Cortar paso a paso</button>}
            {onCortada && <button type="button" className="btn ghost" aria-pressed={ya} onClick={() => onCortada(hoja.g.id, hoja.si, !ya)}><Lock aria-hidden /> {ya ? 'Quitar la marca' : 'Ya la corté'}</button>}
          </div>}
          {pie}
        </footer>
      </>}
    </div>, document.body)
}

/** Las hojas de un mueble o una lista, encima de la pantalla que las pide. Lo que se acomode regresa por `onPlan`. */
export function Hojas({ pieces, sheet, fondo, opts, plan, editable = false, onPlan, onClose, titulo }: HojasProps) {
  const [mio, setMio] = useState<{ goal?: 'hojas' | 'cortes'; mode?: PlanMode }>({})
  // El que se traía al abrir se queda para poder regresar a él.
  const [traia] = useState(plan)
  const [hechos, setHechos] = useState<Record<string, Slot>>({})
  const base = useMemo((): Grupo[] => {
    const cods = pieceCodes(pieces), de = (mdf: boolean) => pieces.flatMap((p, i) => (!!p.mdf === mdf && p.q > 0 ? [i] : []))
    const { stock: _s, stockRefile: _r, fijas: _f, ...delFondo } = opts ?? {}
    return [
      { id: 'tablero', nombre: 'Tablero', pieces, idx: de(false), spec: sheet, opts: opts ?? {}, cods },
      { id: 'fondo', nombre: 'Fondo 3 mm', pieces, idx: de(true), spec: fondo ?? hojaDe('fondo', sheet), opts: { ...delFondo, veta: false }, cods },
    ].filter((g) => g.idx.length)
  }, [pieces, sheet, fondo, opts])
  const grupos = useMemo(() => (mio.goal ? base.map((g) => ({ ...g, opts: { ...g.opts, ...mio } })) : base), [base, mio])
  /** El que ya se tiene para estas opciones: el buscado aquí o el que se traía. */
  const tengo = (g: Grupo): Slot | undefined => { const l = lectorDe(g); return hechos[`${g.id} ${l.huella()}`] ?? slotsDe(traia).find((x) => x && l.guardado({ at: '', tablero: x })) }
  const guardado = Object.fromEntries(grupos.map((g) => [g.id, tengo(g)]))
  const ultimo = useRef<SavedPlan | undefined>(plan)
  // La pantalla que abre las hojas conoce sus piezas con sus opciones de siempre: con esa huella se le regresa.
  const regresa = (id: string, p: SheetPlan) => {
    const g = base.find((x) => x.id === id)
    if (!g) return
    ultimo.current = { ...ultimo.current, at: new Date().toISOString(), [id]: lectorDe(g).paraGuardar(p) }
    onPlan(ultimo.current)
  }
  const { planes, buscando } = useAcomodo(grupos, guardado, (id, s) => {
    const g = grupos.find((x) => x.id === id)!
    setHechos((h) => ({ ...h, [`${id} ${s.sig}`]: s }))
    regresa(id, lectorDe(g).deGuardado(s.plan))
  })
  const elegir = (o: { goal: 'hojas' | 'cortes'; mode: 'auto' | 'largo' | 'ancho' }) => {
    setMio(o)
    // Uno ya buscado con esas opciones se usa de una vez; si no, se busca y se regresa al terminar.
    for (const g of base) { const c = { ...g, opts: { ...g.opts, ...o } }, s = tengo(c); if (s) regresa(g.id, lectorDe(c).deGuardado(s.plan)) }
  }
  return <VisorHojas titulo={titulo} grupos={grupos} planes={planes} buscando={buscando} onClose={onClose} pie={editable ? <EligeAcomodo goal={mio.goal ?? opts?.goal} mode={mio.mode ?? opts?.mode} onChange={elegir} /> : undefined} />
}
