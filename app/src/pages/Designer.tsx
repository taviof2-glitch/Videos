import { huella3D, resumenMueble } from '../data/resumenMueble'
import { sellarBase } from '../data/carpentry'
import StylePicker from '../ui/StylePicker'
import ToCutsButton from '../ui/ToCuts'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Columns3, Copy, DoorOpen, Plus, Rows3, Trash2, Undo2 } from 'lucide-react'
import { APOYO_LABEL, altosDe, baseTitle, calcBase, conApoyo, conPatas, conTablero, CUERPO_MIN, faltaPatas, patasDe, conVetaDeMadera, edgeText, piezasDe, TABLERO_LABEL, type Apoyo, type BaseState, type Tablero } from '../data/bases'
import { addColumn, applyCombo, COMBOS, DEFAULT_DESIGN, DESIGN_KEY, DESIGN_PRESETS, divide, duplicatePart, findNode, layoutDesign, parentOf, removePart, setFill, setSize, unsplit, type Design, type DNode, dragDivider } from '../data/design'
import { formatMoney } from '../data/money'
import { baseStd, priceFromCost, quoterSettings, saveQuoterQuote, type QuoterForm } from '../data/quoter'
import { deliveryNow } from '../data/deliveryNow'
import { putQuoteInbox } from '../data/quoteInbox'
import { listSwatches } from '../data/swatches'
import { attachView, makeView } from '../data/view3d'
import { droppedNote, removeDoc, restoreDoc, saveDoc } from '../data/docs'
import { useDocs } from '../ui/useDocs'
import type { Business } from '../data/types'
import { canShareFiles, downloadBlob, shareFile } from '../ui/share'
import { threeViews } from '../ui/threeViews'
import { MELAMINA_COLORS, MELAMINA_FALLBACK } from '../ui/colors'
import type { Api3D } from '../ui/Design3D'
import { PreguntaPatas } from '../ui/AltoPatas'
import { conModelo } from '../ui/patas'
import NumField from '../ui/NumField'
import SavedDocs from '../ui/SavedDocs'
import { useToast } from '../ui/Toast'

const Design3D = lazy(() => import('../ui/Design3D'))
/** Medidas que sí se pueden fabricar (mm). Fuera de esto no se da precio. */
const LIMITS = { ancho: [200, 6000], alto: [200, 3000], fondo: [150, 1200] } as const
const DRAFT = (b: Business) => `houselite-diseno-${b.id}`
const HANDLES: ['barra' | 'boton' | 'ninguna', string][] = [['barra', 'Barra'], ['boton', 'Botón'], ['ninguna', 'Sin jaladera (push)']]

/** Dibujito de frente de un mueble o de lo que va en un espacio (sale del mismo acomodo que el 3D). */
function Thumb({ root, W, H, zoclo = 0 }: { root: DNode; W: number; H: number; zoclo?: number }) {
  const L = layoutDesign({ root, zoclo, fondo: false }, W, H, 400, 18)
  const k = Math.min(46 / W, 52 / H)
  const w = W * k, h = H * k, ox = (48 - w) / 2, oy = 56 - h
  const X = (x: number) => ox + x * k, Y = (y: number, hh: number) => oy + h - (y + hh) * k
  return (
    <svg viewBox="0 0 48 58" width="48" height="58" aria-hidden>
      <rect x={ox} y={oy} width={w} height={h} rx="1" fill="none" stroke="currentColor" strokeWidth="1.5" />
      {L.boxes.filter((b) => b.name === 'División' || b.name === 'Repisa fija').map((b, i) => <line key={i} x1={X(b.x)} y1={Y(b.y, b.name === 'División' ? b.h : 0)} x2={X(b.name === 'División' ? b.x : b.x + b.w)} y2={Y(b.y, 0)} stroke="currentColor" strokeWidth="1.1" />)}
      {L.regions.map((g) => (
        <g key={g.id} stroke="currentColor" fill="none" strokeLinecap="round">
          {g.fill === 'repisas' && Array.from({ length: g.n }, (_, i) => <line key={i} x1={X(g.x)} x2={X(g.x + g.w)} y1={Y(g.y + ((i + 1) * g.h) / (g.n + 1), 0)} y2={Y(g.y + ((i + 1) * g.h) / (g.n + 1), 0)} strokeWidth=".8" opacity=".7" />)}
          {(g.fill === 'tubo' || g.fill === 'tubo2') && [g.y + g.h - 60, ...(g.fill === 'tubo2' ? [g.y + g.h / 2 - 60] : [])].map((ty, i) => <g key={i}><line x1={X(g.x) + 1} x2={X(g.x + g.w) - 1} y1={Y(ty, 0)} y2={Y(ty, 0)} strokeWidth="1.6" /><path d={`M${X(g.x + g.w / 2)} ${Y(ty, 0)} l-3 5 h6 z`} strokeWidth=".8" opacity=".7" /></g>)}
          {g.fill === 'cajones' && Array.from({ length: g.n }, (_, i) => <g key={i}>{i > 0 && <line x1={X(g.x)} x2={X(g.x + g.w)} y1={Y(g.y + (i * g.h) / g.n, 0)} y2={Y(g.y + (i * g.h) / g.n, 0)} strokeWidth=".9" />}<line x1={X(g.x + g.w / 2) - 2.5} x2={X(g.x + g.w / 2) + 2.5} y1={Y(g.y + ((i + 0.5) * g.h) / g.n, 0)} y2={Y(g.y + ((i + 0.5) * g.h) / g.n, 0)} strokeWidth="1.4" /></g>)}
          {(g.fill === 'puerta' || g.fill === 'puertas') && <><rect x={X(g.x)} y={Y(g.y, g.h)} width={g.w * k} height={g.h * k} fill="currentColor" fillOpacity=".12" stroke="none" />{g.fill === 'puertas' && <line x1={X(g.x + g.w / 2)} x2={X(g.x + g.w / 2)} y1={Y(g.y, g.h)} y2={Y(g.y, 0)} strokeWidth=".9" />}{(g.fill === 'puertas' ? [-2, 2] : [g.w * k / 2 - 3]).map((dx, i) => <line key={i} x1={X(g.x + g.w / 2) + dx} x2={X(g.x + g.w / 2) + dx} y1={Y(g.y + g.h / 2, 0) - 2.5} y2={Y(g.y + g.h / 2, 0) + 2.5} strokeWidth="1.4" />)}</>}
        </g>
      ))}
    </svg>
  )
}

/** Medida con botones de − y + (de 5 en 5 cm) para ajustar sin teclear; lo tecleado se aplica al salir del campo. */
function Size({ label, value, onChange, min, max, step = 50 }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number }) {
  return (
    <label className="size-step">{label} (mm)
      <span>
        <button type="button" aria-label={`Menos ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>−</button>
        <NumField value={value} min={min} max={max} unit="mm" onCommit={onChange} aria-label={`${label} (mm)`} />
        <button type="button" aria-label={`Más ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>+</button>
      </span>
    </label>
  )
}
type Saved = { id: string; name: string; state: BaseState; color: string }

// Los dibujitos se arman una sola vez (cada `make()` da ids nuevos).
const models = DESIGN_PRESETS.map((p) => { const d = p.make(); return { ...p, root: d.root, zoclo: d.zoclo } })
const combos = COMBOS.map((c) => { const root = c.make(); return { ...c, root, fill: root.kind === 'leaf' ? root.fill : undefined } })

/** Diseñador de muebles en 3D por módulos: medidas, divisiones y lo que va en cada espacio; sale el despiece y el precio. */
export default function Designer({ business }: { business: Business }) {
  const navigate = useNavigate()
  const { cfg } = quoterSettings(business)
  const draft = (() => { try { return JSON.parse(localStorage.getItem(DRAFT(business)) ?? 'null') as { state: BaseState; color: string; enviado?: string } | null } catch { return null } })()
  const [state, setState] = useState<BaseState>(draft?.state ? conVetaDeMadera(draft.state) : { key: DESIGN_KEY, values: { ancho: 1800, alto: 2400, fondo: 600 }, opts: { esp: cfg.esp, veta: false, suave: true, cubierta: false, iguales: 1, fondo: 'sobrepuesto', estilo: 'A' }, design: DEFAULT_DESIGN })
  const [color, setColor] = useState(draft?.color ?? 'Blanco')
  // Lo último que se pasó al Cotizador: si no se ha movido nada, se puede cambiar por otro sin preguntar.
  const [enviado] = useState(draft?.enviado && draft.enviado === huella3D(draft.state, draft.color) ? huella3D(state, color) : draft?.enviado)
  const [sel, setSel] = useState<string>()
  const [open, setOpen] = useState(false)
  const [history, setHistory] = useState<BaseState[]>([])
  const [customer, setCustomer] = useState('')
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [showCut, setShowCut] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const api = useRef<Api3D | null>(null)
  const [busy, setBusy] = useState(false)
  const [dims, setDims] = useState(false)
  const [dress, setDress] = useState(true)
  const swatches = listSwatches(business).filter((s) => !s.kind && s.photo)
  // Diseños y cocinas se guardan en el mismo cajón: aquí solo salen los muebles.
  const saved = useDocs<Saved>(business.id, 'design').filter((x) => !x.state.kitchen)
  const { toast, say } = useToast()
  const design = state.design ?? DEFAULT_DESIGN
  // `H` es el cuerpo; `total` va del piso hasta arriba (lo mismo si no lleva patas de madera).
  const W = state.values.ancho, H = state.values.alto, D = state.values.fondo, patas = patasDe(state), { total } = altosDe(state)
  const layout = useMemo(() => layoutDesign(design, W, H, D, state.opts.esp, undefined, patas), [design, W, H, D, state.opts.esp, patas])
  const r = useMemo(() => calcBase(sellarBase(state, 3), cfg), [state, cfg])
  const price = priceFromCost(cfg, r.material, r.hours, 0, state.opts.suave, baseStd(r))
  const money = (c: number) => formatMoney(c, business.currency)
  const swatch = swatches.find((s) => s.id === color)
  const colorHex = MELAMINA_COLORS[color] ?? MELAMINA_FALLBACK
  const sizeOk = (['ancho', 'alto', 'fondo'] as const).every((d) => { const v = d === 'alto' ? total : state.values[d]; return v >= LIMITS[d][0] && v <= LIMITS[d][1] }) && !(patas && H < CUERPO_MIN)
  const selNode = sel ? findNode(design.root, sel) : undefined
  const selParent = sel ? parentOf(design.root, sel) : undefined
  const selRegion = layout.regions.find((x) => x.id === sel)
  const handle: 'barra' | 'boton' | 'ninguna' = state.opts.pushOpen || state.opts.gola ? 'ninguna' : state.opts.jaladera ?? 'barra'
  const [allModels, setAllModels] = useState(false)

  useEffect(() => { try { localStorage.setItem(DRAFT(business), JSON.stringify({ state, color, enviado })) } catch { /* sin espacio */ } }, [business, state, color, enviado])

  const change = (next: BaseState) => { setHistory([...history.slice(-30), state]); setState(next) }
  const setDesign = (d: Design) => change({ ...state, design: d })
  const setVal = (k: string, v: number) => change({ ...state, values: { ...state.values, [k]: v } })
  // Aquí no se escoge la veta de la melamina: al volver de madera o MDF regresa la que traía.
  const vetaMelamina = useRef(!state.opts.tablero || state.opts.tablero === 'melamina' ? state.opts.veta : false)
  const setTablero = (v: Tablero) => {
    if ((state.opts.tablero ?? 'melamina') === 'melamina') vetaMelamina.current = state.opts.veta
    const opts = conTablero(state.opts, v)
    change({ ...state, opts: v === 'melamina' ? { ...opts, veta: vetaMelamina.current } : opts })
  }
  // Arrastrar divisiones y repisas fijas directo en el 3D; un toque elige el espacio.
  const dragBase = useRef<{ state: BaseState; sizes: number[]; saved: boolean }>(undefined)
  const [hud, setHud] = useState<string>()
  const onGrab = (id: string, delta: number, phase: 'start' | 'move' | 'end') => {
    const [splitId, idx] = id.split(':')
    // Lateral derecho y techo: estiran o encogen todo el mueble (de 1 cm en 1 cm).
    if (id === 'W' || id === 'H') {
      const key = id === 'W' ? 'ancho' : 'alto'
      if (phase === 'start') { dragBase.current = { state, sizes: [], saved: false }; return }
      const b = dragBase.current
      if (!b) return
      const v = Math.max(200, Math.min(id === 'H' ? 3000 - patas : 3000, Math.round((b.state.values[key] + delta) / 10) * 10))
      if (v !== b.state.values[key] && !b.saved) { b.saved = true; setHistory([...history.slice(-30), b.state]) }
      setState({ ...b.state, values: { ...b.state.values, [key]: v } })
      setHud(id === 'W' ? `Ancho ${v / 10} cm` : patas ? `Alto total ${(v + patas) / 10} cm` : `Alto ${v / 10} cm`)
      if (phase === 'end') { dragBase.current = undefined; setHud(undefined) }
      return
    }
    if (phase === 'start') {
      const sizes = layout.splits[splitId]
      if (!sizes) return
      dragBase.current = { state, sizes, saved: false }
      return
    }
    const b = dragBase.current
    if (!b) return
    const d = dragDivider(b.state.design ?? DEFAULT_DESIGN, id, b.sizes, delta)
    if (phase === 'move' && !b.saved) { b.saved = true; setHistory([...history.slice(-30), b.state]) }
    if (phase === 'end' && !b.saved) { dragBase.current = undefined; setHud(undefined); return }
    setState({ ...b.state, design: d })
    const n = findNode(d.root, splitId)
    const i = Number(idx)
    if (n?.kind === 'split') setHud(`${Math.round(n.sizes[i] ?? b.sizes[i]) / 10} cm · ${Math.round(n.sizes[i + 1] ?? b.sizes[i + 1]) / 10} cm`)
    if (phase === 'end') { dragBase.current = undefined; setHud(undefined) }
  }
  const onTap = (p: { x: number; y: number }) => setSel(layout.regions.find((g) => p.x >= g.x - 8 && p.x <= g.x + g.w + 8 && p.y >= g.y - 8 && p.y <= g.y + g.h + 8)?.id)
  const knobs = useMemo(() => [{ id: 'W', axis: 'x' as const, sign: 1 as const, x: W + 70, y: patas + H / 2, z: D }, { id: 'H', axis: 'y' as const, sign: 1 as const, x: W / 2, y: total + 70, z: D }], [W, H, D, patas, total])
  const undo = () => { const prev = history[history.length - 1]; if (prev) { setState(prev); setHistory(history.slice(0, -1)) } }

  async function image() {
    const c = canvas.current
    if (!c) return
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
    if (!b) return
    const f = new File([b], 'mueble-3d.png', { type: 'image/png' })
    if (canShareFiles()) await shareFile(f, 'Tu mueble', `${baseTitle(state)} · ${business.name}`).catch(() => downloadBlob(b, f.name))
    else await downloadBlob(b, f.name)
  }
  async function views() {
    const c = canvas.current
    if (!c || !api.current || busy) return
    setBusy(true)
    try {
      const b = await threeViews({ canvas: c, api: api.current, setOpen, wasOpen: open, title: baseTitle(state), business: business.name, logo: business.logo })
      if (!b) return
      const f = new File([b], 'mueble-3-vistas.jpg', { type: 'image/jpeg' })
      if (canShareFiles()) await shareFile(f, 'Tu mueble', `${baseTitle(state)} · ${business.name}`).catch(() => downloadBlob(b, f.name))
      else await downloadBlob(b, f.name)
    } finally { setBusy(false) }
  }
  const formDe = (): QuoterForm => ({ type: 'otro', q: 1, km: 0, suave: state.opts.suave, pint: false, cub: false, xmat: r.material, xhrs: r.hours, base: sellarBase(state, 3), tv: 3 })
  const descripcion = () => `${resumenMueble(state)}${swatch ? `. Color ${swatch.name}` : color !== 'Blanco' ? `. Color ${color}` : ''}`
  /** Lo abre en el Cotizador con el precio que se ve aquí (sin flete). */
  function toCotizador() {
    setErr('')
    const quien = { ...(customer.trim() && { nombre: customer.trim() }), ...(phone.trim() && { telefono: phone.trim() }) }
    const ok = putQuoteInbox(business.id, { accion: 'auto', origen: 'disenador', items: [{ kind: 'form', form: formDe(), label: baseTitle(state) }], entendi: baseTitle(state), desc: descripcion(), precioVistoCents: price.priceCents, client: quien, avisos: [{ mueble: 0, nivel: 'info', texto: 'Va sin flete: si la obra está lejos, pon los kilómetros.' }] })
    if (ok) { try { localStorage.setItem(DRAFT(business), JSON.stringify({ state, color, enviado: huella3D(state, color) })) } catch { /* sin espacio */ } navigate('/cotizador') }
    else setErr('Tu teléfono no tiene espacio para pasar el mueble al Cotizador. Borra algo y vuelve a intentar.')
  }
  async function toQuote() {
    setErr('')
    try {
      const win = await deliveryNow(business, r.hours)
      const q = await saveQuoterQuote(business, formDe(), { customer, phone, description: descripcion(), delivery: win.text, deliveryWin: win, iva: false, ivaRate: 16 })
      await attachView(q.id, makeView(`Mueble ${W}×${total}×${D}`, layout.boxes, { W, H: total, D }, { color: swatch ? MELAMINA_FALLBACK : colorHex, handle, shaker: state.opts.frente === 'shaker' })).catch(() => undefined)
      navigate(`/cotizaciones/${q.id}`, { state: { nueva: true } })
    } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo guardar') }
  }
  async function saveDesign() {
    const n = name.trim()
    if (!n) return
    const same = saved.find((x) => x.name.toLowerCase() === n.toLowerCase())
    const gone = await saveDoc(business.id, 'design', { id: same?.id ?? crypto.randomUUID(), name: n, state, color })
    setName(''); say(`Diseño «${n}» guardado.${droppedNote(gone)}`)
  }
  const openSaved = (x: Saved) => { change(conVetaDeMadera(x.state)); setColor(x.color); setSel(undefined) }
  async function removeSaved(x: Saved) {
    await removeDoc(x.id)
    say(`Se quitó «${x.name}».`, () => void restoreDoc(business.id, x.id))
  }

  // Lo que se le pone al espacio elegido: se muestra junto al dibujo de frente y también debajo del 3D.
  const comboStrip = selNode && selRegion ? <div className="mod-cat">{combos.map((c) => <button key={c.name} type="button" className={`mod-card ${c.fill && c.fill === selRegion.fill ? 'on' : ''}`} aria-pressed={!!c.fill && c.fill === selRegion.fill} onClick={() => { const r = applyCombo(design, selNode.id, c.make, selRegion); setDesign(r.design); setSel(r.id) }}><Thumb root={c.root} W={600} H={c.fill ? 700 : 1100} /><span>{c.name}</span></button>)}</div> : null
  const countRow = selNode && selRegion && (selRegion.fill === 'repisas' || selRegion.fill === 'cajones') ? (
    <div className="fav-row"><span className="grow">¿Cuántos{selRegion.fill === 'repisas' ? ' entrepaños' : ' cajones'}?</span>
      <button type="button" className="btn ghost small" aria-label="Uno menos" onClick={() => setDesign(setFill(design, selNode.id, selRegion.fill, Math.max(1, selRegion.n - 1)))}>−</button><strong>{selRegion.n}</strong>
      <button type="button" className="btn ghost small" aria-label="Uno más" onClick={() => setDesign(setFill(design, selNode.id, selRegion.fill, selRegion.n + 1))}>+</button></div>
  ) : null

  // Vista de frente: cada espacio se toca para elegirlo.
  const k = 300 / Math.max(W, total)
  const fw = W * k, fh = total * k
  const sy = (y: number, h: number) => fh - (y + h) * k

  return (
    <>
      <h1>Diseñar mueble en 3D</h1>
      <div className="split-view">
      <section className="card form">
        <div className="row-between"><strong>Modelos <small className="muted">· toca uno para empezar</small></strong><button type="button" className="link" onClick={() => setAllModels(!allModels)}>{allModels ? 'Ver menos' : 'Ver todos'}</button></div>
        <div className={`mod-cat ${allModels ? 'all' : ''}`}>{models.map((p) => <button key={p.name} type="button" className="mod-card" onClick={() => { change({ ...conModelo(state, p.v), design: p.make() }); setSel(undefined) }}><Thumb root={p.root} W={p.v.ancho} H={p.v.alto} zoclo={p.zoclo} /><span>{p.name}</span><small>{p.v.ancho / 10} × {p.v.alto / 10}</small></button>)}</div>
        {saved.length > 0 && <div className="chips wrap" role="group" aria-label="Tus diseños guardados">{saved.map((x) => <button key={x.id} type="button" className="chip" onClick={() => openSaved(x)}>{x.name}</button>)}</div>}
        <div className="size-rows">
          <Size label="Ancho" value={W} min={LIMITS.ancho[0]} max={LIMITS.ancho[1]} onChange={(v) => setVal('ancho', v)} />
          {patas > 0 ? (
            <>
              <Size label="Alto total" value={total} min={patas + CUERPO_MIN} max={LIMITS.alto[1]} onChange={(v) => change(conPatas(state, v, patas))} />
              <Size label="Patas" value={patas} min={50} max={Math.max(50, total - CUERPO_MIN)} onChange={(v) => change(conPatas(state, total, v))} />
              <Size label="Mueble" value={H} min={CUERPO_MIN} max={LIMITS.alto[1] - patas} onChange={(v) => change(conPatas(state, v + patas, patas))} />
            </>
          ) : <Size label="Alto" value={H} min={LIMITS.alto[0]} max={LIMITS.alto[1]} onChange={(v) => setVal('alto', v)} />}
          <Size label="Fondo" value={D} min={LIMITS.fondo[0]} max={LIMITS.fondo[1]} onChange={(v) => setVal('fondo', v)} />
        </div>
        <label>Apoyo en el piso<select value={state.opts.apoyo ?? 'normal'} onChange={(e) => change(conApoyo(state, e.target.value as Apoyo))}>{(Object.keys(APOYO_LABEL) as Apoyo[]).map((a) => <option key={a} value={a}>{APOYO_LABEL[a]}</option>)}</select></label>
        <PreguntaPatas st={state} onChange={change} mm />
        <div className={patas ? 'two' : 'house-nums'}>
          {!patas && <label>Zoclo (mm)<NumField value={design.zoclo} min={0} max={300} unit="mm" onCommit={(n) => setDesign({ ...design, zoclo: n })} /></label>}
          <label>Grosor (mm)<NumField value={state.opts.esp} min={9} max={40} unit="mm" onCommit={(n) => change({ ...state, opts: { ...state.opts, esp: n } })} /></label>
          <label>Tablero<select value={state.opts.tablero ?? 'melamina'} onChange={(e) => setTablero(e.target.value as Tablero)}>{(Object.keys(TABLERO_LABEL) as Tablero[]).map((t) => <option key={t} value={t}>{t === 'melamina' ? 'Melamina' : t === 'mdf' ? 'MDF' : 'Madera'}</option>)}</select></label>
        </div>
        <div className="row-between">
          <label className="check"><input type="checkbox" checked={design.fondo} onChange={(e) => setDesign({ ...design, fondo: e.target.checked })} /><span>Con fondo</span></label>
          <label className="check"><input type="checkbox" checked={state.opts.suave} onChange={(e) => change({ ...state, opts: { ...state.opts, suave: e.target.checked } })} /><span>Cierre suave</span></label>
        </div>
      </section>

      <section className="card form">
        <h2>De frente <small className="muted">· toca un espacio</small></h2>
        <svg viewBox={`-6 -6 ${fw + 12} ${fh + 12}`} className="design-front" role="img" aria-label="Vista de frente">
          <rect x={0} y={0} width={fw} height={H * k} fill="#e9e3d6" stroke="#555" strokeWidth="1.5" />
          {layout.boxes.filter((b) => b.role === 'casco' || b.role === 'zoclo').map((b, i) => <rect key={i} x={b.x * k} y={sy(b.y, b.h)} width={Math.max(1, b.w * k)} height={Math.max(1, b.h * k)} fill="#b9ad97" />)}
          {layout.boxes.filter((b) => b.role === 'madera').map((b, i) => <rect key={`p${i}`} x={b.x * k} y={sy(b.y, b.h)} width={b.w * k} height={b.h * k} fill="#b98d5c" />)}
          {layout.regions.map((g) => (
            <g key={g.id} onClick={() => setSel(g.id)} style={{ cursor: 'pointer' }}>
              <rect x={g.x * k} y={sy(g.y, g.h)} width={g.w * k} height={g.h * k} fill={sel === g.id ? 'rgba(201,162,74,.45)' : 'rgba(255,255,255,.55)'} stroke={sel === g.id ? '#c9a24a' : 'none'} strokeWidth="2" />
              {g.fill === 'repisas' && Array.from({ length: Math.max(1, g.n) }, (_, i) => <line key={i} x1={g.x * k + 2} x2={(g.x + g.w) * k - 2} y1={sy(g.y + ((i + 1) * g.h) / (g.n + 1), 0)} y2={sy(g.y + ((i + 1) * g.h) / (g.n + 1), 0)} stroke="#8b7d63" strokeWidth="1.5" />)}
              {(g.fill === 'tubo' || g.fill === 'tubo2') && [g.y + g.h - 60, ...(g.fill === 'tubo2' ? [g.y + g.h / 2 - 60] : [])].map((ty, i) => <line key={i} x1={g.x * k + 3} x2={(g.x + g.w) * k - 3} y1={sy(ty, 0)} y2={sy(ty, 0)} stroke="#777" strokeWidth="3" />)}
              {g.fill === 'cajones' && Array.from({ length: Math.max(1, g.n) }, (_, i) => <rect key={i} x={g.x * k + 2} y={sy(g.y + (i * g.h) / g.n, g.h / g.n) + 1} width={g.w * k - 4} height={(g.h / g.n) * k - 2} fill="none" stroke="#6b5d45" strokeWidth="1.2" />)}
              {(g.fill === 'puerta' || g.fill === 'puertas') && <>{g.fill === 'puertas' && <line x1={(g.x + g.w / 2) * k} x2={(g.x + g.w / 2) * k} y1={sy(g.y, g.h)} y2={sy(g.y, 0)} stroke="#6b5d45" strokeWidth="1.2" />}<text x={(g.x + g.w / 2) * k} y={sy(g.y + g.h / 2, 0)} textAnchor="middle" fontSize="9" fill="#6b5d45">{g.fill === 'puerta' ? 'Puerta' : '2 puertas'}</text></>}
              <text x={(g.x + g.w / 2) * k} y={sy(g.y, 0) - 3} textAnchor="middle" fontSize="9" fill="#444">{Math.round(g.w)}×{Math.round(g.h)}</text>
            </g>
          ))}
        </svg>
        {selNode && selRegion ? (
          <div className="design-tools">
            <strong>Espacio de {Math.round(selRegion.w)} × {Math.round(selRegion.h)} mm</strong>
            <small className="muted">¿Qué lleva? Toca uno:</small>
            {comboStrip}
            {countRow}
            <div className="quick">
              <button type="button" className="btn ghost" onClick={() => setDesign(divide(design, selNode.id, 'col', 2))}><Columns3 size={16} aria-hidden /> Dividir en columnas</button>
              <button type="button" className="btn ghost" onClick={() => setDesign(divide(design, selNode.id, 'row', 2))}><Rows3 size={16} aria-hidden /> Dividir en niveles</button>
            </div>
            <div className="house-tools">
              <button type="button" className="link" onClick={() => { const r = duplicatePart(design, selNode.id); setDesign(r.design); setSel(r.id) }}><Copy size={14} aria-hidden /> Otro igual</button>
              {selParent && <button type="button" className="link danger-link" onClick={() => { setDesign(removePart(design, selNode.id)); setSel(undefined) }}><Trash2 size={14} aria-hidden /> Quitar este espacio</button>}
            </div>
            {selParent && (
              <>
                <label>{selParent.dir === 'col' ? 'Ancho' : 'Alto'} fijo de este espacio (mm) <small className="muted">(vacío = se reparte)</small>
                  <NumField key={sel} value={selParent.sizes[selParent.parts.findIndex((p) => p.id === sel)] ?? undefined} min={50} max={selParent.dir === 'col' ? W : H} unit="mm" onCommit={(n) => setDesign(setSize(design, sel!, n))} onClear={() => setDesign(setSize(design, sel!, null))} />
                </label>
                <button type="button" className="link danger-link" onClick={() => { setDesign(unsplit(design, sel!)); setSel(undefined) }}>Quitar esta división (juntar el grupo)</button>
              </>
            )}
          </div>
        ) : <p className="muted">Toca un espacio del dibujo para dividirlo o decir qué lleva.</p>}
        <div className="quick">
          <button type="button" className="btn ghost small" onClick={() => { const r = addColumn(design); change({ ...state, design: r.design }); setSel(r.id) }}><Plus size={16} aria-hidden /> Agregar torre</button>
          <button type="button" className="btn ghost small" disabled={!history.length} onClick={undo}><Undo2 size={16} aria-hidden /> Deshacer</button>
        </div>
        {layout.notes.map((n) => <p key={n} className="note-box bad">{n}</p>)}
      </section>

      <section className="card form split-stage">
        <h2>En 3D <small className="muted">· gíralo con el dedo</small></h2>
        <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">Toca un espacio para elegirlo. Arrastra una división o repisa fija para moverla; las bolitas doradas hacen el mueble más ancho o más alto.</small></details>
        <Suspense fallback={<p className="loading">Cargando el 3D…</p>}>
          <Design3D boxes={layout.boxes} W={W} H={total} D={D} color={swatch ? '#ffffff' : colorHex} texture={swatch?.photo} handle={handle} shaker={state.opts.frente === 'shaker'} open={open} onCanvas={(c) => { canvas.current = c }} onApi={(a) => { api.current = a }} dims={dims} dress={dress} onGrab={onGrab} onTap={onTap} hud={hud} knobs={open ? undefined : knobs} highlight={selRegion && !open ? { x: selRegion.x, y: selRegion.y, z: 0, w: selRegion.w, h: selRegion.h, d: D } : undefined} />
        </Suspense>
        {selNode && selRegion && (
          <div className="design-tools">
            <div className="row-between"><strong>Espacio de {Math.round(selRegion.w / 10)} × {Math.round(selRegion.h / 10)} cm</strong><button type="button" className="link" onClick={() => setSel(undefined)}>Listo</button></div>
            {comboStrip}
            {countRow}
            <div className="chips wrap">
              <button type="button" className="chip" onClick={() => setDesign(divide(design, selNode.id, 'col', 2))}><Columns3 size={14} aria-hidden /> Partir en 2 columnas</button>
              <button type="button" className="chip" onClick={() => setDesign(divide(design, selNode.id, 'row', 2))}><Rows3 size={14} aria-hidden /> Partir en 2 niveles</button>
              <button type="button" className="chip" onClick={() => { const r = duplicatePart(design, selNode.id); setDesign(r.design); setSel(r.id) }}><Copy size={14} aria-hidden /> Otro igual</button>
              {selParent && <button type="button" className="chip danger-link" onClick={() => { setDesign(removePart(design, selNode.id)); setSel(undefined) }}><Trash2 size={14} aria-hidden /> Quitar</button>}
            </div>
          </div>
        )}
        <div className="chips scroll-x" role="group" aria-label="Color">
          {Object.keys(MELAMINA_COLORS).map((c) => <button key={c} type="button" className={`chip ${color === c ? 'on' : ''}`} aria-pressed={color === c} onClick={() => setColor(c)}><span className="swatch" style={{ background: MELAMINA_COLORS[c] }} />{c}</button>)}
          {swatches.map((s) => <button key={s.id} type="button" className={`chip ${color === s.id ? 'on' : ''}`} aria-pressed={color === s.id} onClick={() => setColor(s.id)}><span className="swatch" style={{ backgroundImage: `url(${s.photo})`, backgroundSize: 'cover' }} />{s.name}</button>)}
        </div>
        <details className="mini-fold"><summary>Jaladeras, medidas y ropa de ejemplo</summary>
        <div className="chips wrap" role="group" aria-label="Jaladeras"><small className="muted">Tipo de jaladera</small>{HANDLES.filter(([h]) => h !== 'ninguna').map(([h, l]) => <button key={h} type="button" className={`chip ${handle === h ? 'on' : ''}`} aria-pressed={handle === h} onClick={() => change({ ...state, opts: { ...state.opts, gola: false, pushOpen: h === 'ninguna', jaladera: h === 'boton' ? 'boton' : 'barra' } })}>{l}</button>)}</div>
        <StylePicker state={state} onChange={change} />
        <div className="chips wrap">
          <button type="button" className={`chip ${dims ? 'on' : ''}`} aria-pressed={dims} onClick={() => setDims(!dims)}>Medidas y persona</button>
          <button type="button" className={`chip ${dress ? 'on' : ''}`} aria-pressed={dress} onClick={() => setDress(!dress)}>Ropa de ejemplo</button>
        </div>
        </details>
        <div className="quick">
          <button type="button" className="btn ghost" onClick={() => setOpen(!open)}><DoorOpen size={16} aria-hidden /> {open ? 'Cerrar puertas' : 'Abrir puertas y cajones'}</button>
          <button type="button" className="btn primary" onClick={() => void image()}>Mandar imagen</button>
        </div>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => void views()}>{busy ? 'Armando las 3 vistas…' : 'Mandar 3 vistas juntas (con tu logo)'}</button>
        {swatches.length === 0 && <small className="muted">Para verlo con la madera real, agrega fotos de tus colores en Material del taller → Muestrario.</small>}
      </section>

      <section className="card form">
        <h2>Precio y despiece</h2>
        <div className="fixed-totals">
          <div><small className="muted">Precio</small><strong>{sizeOk ? money(price.priceCents) : '—'}</strong></div>
          <div><small className="muted">Hojas</small><strong>{r.board.sheets.length + r.board.tooBig.length}</strong></div>
          <div><small className="muted">Horas</small><strong>{Math.round(r.hours * 10) / 10}</strong></div>
        </div>
        <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">Material {money(Math.round(r.material * 100))} · {r.built.pieces.reduce((s, p) => s + p.q, 0)} piezas · {layout.puertas} puertas · {layout.cajones} cajones. Con tus costos de «Mis costos».</small></details>
        <button type="button" className="link" onClick={() => setShowCut(!showCut)}>{showCut ? 'Ocultar despiece' : 'Ver despiece'}</button>
        <ToCutsButton pieces={piezasDe(state, r.built.pieces)} veta={state.opts.veta} title={name.trim() || baseTitle(state)} className="btn ghost small" />
        {showCut && <table className="cut-table"><thead><tr><th>Pieza</th><th>Cant.</th><th>Medida</th><th>Cantos</th></tr></thead><tbody>{r.built.pieces.map((p, i) => <tr key={i}><td>{p.n}</td><td>{p.q}</td><td>{p.l} × {p.a}</td><td>{p.mdf ? 'Fondo 3 mm' : edgeText(p.e)}</td></tr>)}</tbody></table>}
        <div className="two">
          <label>Cliente<input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Nombre" /></label>
          <label>Teléfono<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></label>
        </div>
        {!sizeOk && <p className="notice warn" role="status">Revisa las medidas: así no se puede fabricar, por eso no sale precio.</p>}
        {faltaPatas(state) && <p className="notice warn" role="status">Contesta arriba si el alto ya incluye las patas para poder guardarla.</p>}
        <button type="button" className="btn primary" disabled={!layout.ok || !sizeOk} onClick={toCotizador}>Pasar al Cotizador</button>
        <button type="button" className="btn ghost" disabled={!layout.ok || !sizeOk || faltaPatas(state)} onClick={() => void toQuote()}>Guardar directo como cotización</button>
        <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">En el Cotizador le pones flete, IVA o más muebles y lo mandas. Lleva su despiece completo: al pasarla a obra sirven el taller (modo corte, piezas, perforaciones y armado), el material necesario y las etiquetas. Si la guardas directo, también lleva el 3D para que el cliente lo gire.</small></details>
        {err && <p className="error" role="alert">{err}</p>}
      </section>

      <section className="card form">
        <h2>Diseños guardados</h2>
        <div className="fav-row">
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void saveDesign() }} placeholder="Nombre del diseño" aria-label="Nombre del diseño" />
          <button type="button" className="btn ghost small" disabled={!name.trim()} onClick={() => void saveDesign()}>Guardar diseño</button>
        </div>
        {saved.length === 0 && <p className="empty-line">Ponle nombre y guárdalo para abrirlo otro día.</p>}
        <SavedDocs items={saved} detail={(x) => `${x.state.values.ancho} × ${x.state.values.alto + patasDe(x.state)} × ${x.state.values.fondo} mm`} onOpen={(x) => { openSaved(x); say(`Abriste «${x.name}».`) }} onRemove={(x) => void removeSaved(x)} />
      </section>
      </div>
      {toast}
    </>
  )
}
