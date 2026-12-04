import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Box, Columns3, DoorOpen, Rows3, Undo2 } from 'lucide-react'
import { baseTitle, calcBase, edgeText, TABLERO_LABEL, type BaseState, type Tablero } from '../data/bases'
import { DEFAULT_DESIGN, DESIGN_KEY, DESIGN_PRESETS, designSummary, divide, FILL_LABEL, findNode, layoutDesign, parentOf, setFill, setSize, unsplit, type Design, type Fill, dragDivider } from '../data/design'
import { formatMoney } from '../data/money'
import { priceFromCost, quoterSettings, saveQuoterQuote, type QuoterForm } from '../data/quoter'
import { listSwatches } from '../data/swatches'
import { attachView, makeView } from '../data/view3d'
import { saveDoc } from '../data/docs'
import { useDocs } from '../ui/useDocs'
import type { Business } from '../data/types'
import { canShareFiles, downloadBlob, shareFile } from '../ui/share'

const Design3D = lazy(() => import('../ui/Design3D'))
const num = (s: string) => parseFloat(String(s).replace(',', '.')) || 0
const COLORS: Record<string, string> = { Blanco: '#f1f0ec', Nogal: '#8a5a36', Roble: '#c49a6c', Negro: '#2e2e2e', Gris: '#9a9c9e', Tzalam: '#a9825d' }
const DRAFT = (b: Business) => `houselite-diseno-${b.id}`
type Saved = { id: string; name: string; state: BaseState; color: string }

/** Diseñador de muebles en 3D por módulos: medidas, divisiones y lo que va en cada espacio; sale el despiece y el precio. */
export default function Designer({ business }: { business: Business }) {
  const navigate = useNavigate()
  const { cfg } = quoterSettings(business)
  const draft = (() => { try { return JSON.parse(localStorage.getItem(DRAFT(business)) ?? 'null') as { state: BaseState; color: string } | null } catch { return null } })()
  const [state, setState] = useState<BaseState>(draft?.state ?? { key: DESIGN_KEY, values: { ancho: 1800, alto: 2400, fondo: 600 }, opts: { esp: cfg.esp, veta: false, suave: true, cubierta: false, iguales: 1, fondo: 'sobrepuesto', estilo: 'A' }, design: DEFAULT_DESIGN })
  const [color, setColor] = useState(draft?.color ?? 'Blanco')
  const [sel, setSel] = useState<string>()
  const [open, setOpen] = useState(false)
  const [history, setHistory] = useState<BaseState[]>([])
  const [customer, setCustomer] = useState('')
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [showCut, setShowCut] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const swatches = listSwatches(business).filter((s) => !s.kind && s.photo)
  const saved = useDocs<Saved>(business.id, 'design')
  const design = state.design ?? DEFAULT_DESIGN
  const W = state.values.ancho, H = state.values.alto, D = state.values.fondo
  const layout = useMemo(() => layoutDesign(design, W, H, D, state.opts.esp), [design, W, H, D, state.opts.esp])
  const r = useMemo(() => calcBase(state, cfg), [state, cfg])
  const price = priceFromCost(cfg, r.material, r.hours, 0, state.opts.suave)
  const money = (c: number) => formatMoney(c, business.currency)
  const swatch = swatches.find((s) => s.id === color)
  const colorHex = COLORS[color] ?? '#c49a6c'
  const selNode = sel ? findNode(design.root, sel) : undefined
  const selParent = sel ? parentOf(design.root, sel) : undefined
  const selRegion = layout.regions.find((x) => x.id === sel)

  useEffect(() => { try { localStorage.setItem(DRAFT(business), JSON.stringify({ state, color })) } catch { /* sin espacio */ } }, [business, state, color])

  const change = (next: BaseState) => { setHistory([...history.slice(-30), state]); setState(next) }
  const setDesign = (d: Design) => change({ ...state, design: d })
  const setVal = (k: string, v: number) => change({ ...state, values: { ...state.values, [k]: v } })
  // Arrastrar divisiones y repisas fijas directo en el 3D; un toque elige el espacio.
  const dragBase = useRef<{ state: BaseState; sizes: number[] }>(undefined)
  const [hud, setHud] = useState<string>()
  const onGrab = (id: string, delta: number, phase: 'start' | 'move' | 'end') => {
    const [splitId, idx] = id.split(':')
    if (phase === 'start') {
      const sizes = layout.splits[splitId]
      if (!sizes) return
      dragBase.current = { state, sizes }
      setHistory([...history.slice(-30), state])
      return
    }
    const b = dragBase.current
    if (!b) return
    const d = dragDivider(b.state.design ?? DEFAULT_DESIGN, id, b.sizes, delta)
    setState({ ...b.state, design: d })
    const n = findNode(d.root, splitId)
    const i = Number(idx)
    if (n?.kind === 'split') setHud(`${Math.round(n.sizes[i] ?? b.sizes[i]) / 10} cm · ${Math.round(n.sizes[i + 1] ?? b.sizes[i + 1]) / 10} cm`)
    if (phase === 'end') { dragBase.current = undefined; setHud(undefined) }
  }
  const onTap = (p: { x: number; y: number }) => setSel(layout.regions.find((g) => p.x >= g.x - 8 && p.x <= g.x + g.w + 8 && p.y >= g.y - 8 && p.y <= g.y + g.h + 8)?.id)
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
  async function toQuote() {
    setErr('')
    try {
      const form = { type: 'otro', q: 1, km: 0, suave: state.opts.suave, pint: false, cub: false, xmat: r.material, xhrs: r.hours, base: state } as QuoterForm
      const q = await saveQuoterQuote(business, form, { customer, phone, description: `Diseño ${W}×${H}×${D} mm: ${designSummary(design)}${swatch ? `. Color ${swatch.name}` : color !== 'Blanco' ? `. Color ${color}` : ''}`, delivery: '', iva: false, ivaRate: 16 })
      await attachView(q.id, makeView(`Mueble ${W}×${H}×${D}`, layout.boxes, { W, H, D }, { color: swatch ? '#c49a6c' : colorHex })).catch(() => undefined)
      navigate(`/cotizaciones/${q.id}`, { state: { nueva: true } })
    } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo guardar') }
  }
  async function saveDesign() {
    const n = name.trim()
    if (!n) return
    const same = saved.find((x) => x.name.toLowerCase() === n.toLowerCase())
    await saveDoc(business.id, 'design', { id: same?.id ?? crypto.randomUUID(), name: n, state, color })
    setName(''); setMsg(`Diseño «${n}» guardado.`)
  }

  // Vista de frente: cada espacio se toca para elegirlo.
  const k = 300 / Math.max(W, H)
  const fw = W * k, fh = H * k
  const sy = (y: number, h: number) => fh - (y + h) * k

  return (
    <>
      <h1><Box className="i-inline" aria-hidden /> Diseñar mueble en 3D</h1>
      <section className="card form">
        <label>Empezar con<select value="" onChange={(e) => { const p = DESIGN_PRESETS[+e.target.value]; if (p) { change({ ...state, values: { ...p.v }, design: p.make() }); setSel(undefined) } }}><option value="">Elige un mueble…</option>{DESIGN_PRESETS.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}</select></label>
        {saved.length > 0 && <div className="chips wrap">{saved.map((x) => <button key={x.id} type="button" className="chip" onClick={() => { change(x.state); setColor(x.color); setSel(undefined) }}>{x.name}</button>)}</div>}
        <div className="house-nums">
          <label>Ancho (mm)<input value={W} onChange={(e) => setVal('ancho', num(e.target.value))} inputMode="numeric" /></label>
          <label>Alto (mm)<input value={H} onChange={(e) => setVal('alto', num(e.target.value))} inputMode="numeric" /></label>
          <label>Fondo (mm)<input value={D} onChange={(e) => setVal('fondo', num(e.target.value))} inputMode="numeric" /></label>
        </div>
        <div className="house-nums">
          <label>Zoclo (mm)<input value={design.zoclo} onChange={(e) => setDesign({ ...design, zoclo: num(e.target.value) })} inputMode="numeric" /></label>
          <label>Grosor<input value={state.opts.esp} onChange={(e) => change({ ...state, opts: { ...state.opts, esp: num(e.target.value) || 15 } })} inputMode="numeric" /></label>
          <label>Tablero<select value={state.opts.tablero ?? 'melamina'} onChange={(e) => change({ ...state, opts: { ...state.opts, tablero: e.target.value as Tablero } })}>{(Object.keys(TABLERO_LABEL) as Tablero[]).map((t) => <option key={t} value={t}>{t === 'melamina' ? 'Melamina' : t === 'mdf' ? 'MDF' : 'Madera'}</option>)}</select></label>
        </div>
        <div className="row-between">
          <label className="check"><input type="checkbox" checked={design.fondo} onChange={(e) => setDesign({ ...design, fondo: e.target.checked })} /><span>Con fondo</span></label>
          <label className="check"><input type="checkbox" checked={state.opts.suave} onChange={(e) => change({ ...state, opts: { ...state.opts, suave: e.target.checked } })} /><span>Cierre suave</span></label>
        </div>
      </section>

      <section className="card form">
        <h2>De frente <small className="muted">· toca un espacio</small></h2>
        <svg viewBox={`-6 -6 ${fw + 12} ${fh + 12}`} className="design-front" role="img" aria-label="Vista de frente">
          <rect x={0} y={0} width={fw} height={fh} fill="#e9e3d6" stroke="#555" strokeWidth="1.5" />
          {layout.boxes.filter((b) => b.role === 'casco' || b.role === 'zoclo').map((b, i) => <rect key={i} x={b.x * k} y={sy(b.y, b.h)} width={Math.max(1, b.w * k)} height={Math.max(1, b.h * k)} fill="#b9ad97" />)}
          {layout.regions.map((g) => (
            <g key={g.id} onClick={() => setSel(g.id)} style={{ cursor: 'pointer' }}>
              <rect x={g.x * k} y={sy(g.y, g.h)} width={g.w * k} height={g.h * k} fill={sel === g.id ? 'rgba(201,162,74,.45)' : 'rgba(255,255,255,.55)'} stroke={sel === g.id ? '#c9a24a' : 'none'} strokeWidth="2" />
              {g.fill === 'repisas' && Array.from({ length: Math.max(1, g.n) }, (_, i) => <line key={i} x1={g.x * k + 2} x2={(g.x + g.w) * k - 2} y1={sy(g.y + ((i + 1) * g.h) / (g.n + 1), 0)} y2={sy(g.y + ((i + 1) * g.h) / (g.n + 1), 0)} stroke="#8b7d63" strokeWidth="1.5" />)}
              {(g.fill === 'tubo' || g.fill === 'tubo2') && [g.y + g.h - 60, ...(g.fill === 'tubo2' ? [g.y + g.h / 2 - 60] : [])].map((ty, i) => <line key={i} x1={g.x * k + 3} x2={(g.x + g.w) * k - 3} y1={sy(ty, 0)} y2={sy(ty, 0)} stroke="#777" strokeWidth="3" />)}
              {g.fill === 'cajones' && Array.from({ length: Math.max(1, g.n) }, (_, i) => <rect key={i} x={g.x * k + 2} y={sy(g.y + (i * g.h) / g.n, g.h / g.n) + 1} width={g.w * k - 4} height={(g.h / g.n) * k - 2} fill="none" stroke="#6b5d45" strokeWidth="1.2" />)}
              {(g.fill === 'puerta' || g.fill === 'puertas') && <>{g.fill === 'puertas' && <line x1={(g.x + g.w / 2) * k} x2={(g.x + g.w / 2) * k} y1={sy(g.y, g.h)} y2={sy(g.y, 0)} stroke="#6b5d45" strokeWidth="1.2" />}<text x={(g.x + g.w / 2) * k} y={sy(g.y + g.h / 2, 0)} textAnchor="middle" fontSize="9" fill="#6b5d45">{g.fill === 'puerta' ? 'Puerta' : '2 puertas'}</text></>}
              <text x={(g.x + g.w / 2) * k} y={sy(g.y, 0) - 3} textAnchor="middle" fontSize="7" fill="#444">{Math.round(g.w)}×{Math.round(g.h)}</text>
            </g>
          ))}
        </svg>
        {selNode && selRegion ? (
          <div className="design-tools">
            <strong>Espacio de {Math.round(selRegion.w)} × {Math.round(selRegion.h)} mm</strong>
            <div className="chips wrap">{(Object.keys(FILL_LABEL) as Fill[]).map((f) => <button key={f} type="button" className={`chip ${selRegion.fill === f ? 'on' : ''}`} onClick={() => setDesign(setFill(design, selNode.id, f))}>{FILL_LABEL[f]}</button>)}</div>
            {(selRegion.fill === 'repisas' || selRegion.fill === 'cajones') && (
              <div className="fav-row"><span className="grow">¿Cuántos{selRegion.fill === 'repisas' ? ' entrepaños' : ' cajones'}?</span>
                <button type="button" className="btn ghost small" onClick={() => setDesign(setFill(design, selNode.id, selRegion.fill, Math.max(1, selRegion.n - 1)))}>−</button><strong>{selRegion.n}</strong>
                <button type="button" className="btn ghost small" onClick={() => setDesign(setFill(design, selNode.id, selRegion.fill, selRegion.n + 1))}>+</button></div>
            )}
            <div className="quick">
              <button type="button" className="btn ghost" onClick={() => setDesign(divide(design, selNode.id, 'col', 2))}><Columns3 size={16} aria-hidden /> Dividir en columnas</button>
              <button type="button" className="btn ghost" onClick={() => setDesign(divide(design, selNode.id, 'row', 2))}><Rows3 size={16} aria-hidden /> Dividir en niveles</button>
            </div>
            {selParent && (
              <>
                <label>{selParent.dir === 'col' ? 'Ancho' : 'Alto'} fijo de este espacio (mm) <small className="muted">(vacío = se reparte)</small>
                  <input key={sel} defaultValue={selParent.sizes[selParent.parts.findIndex((p) => p.id === sel)] ?? ''} onChange={(e) => setDesign(setSize(design, sel!, e.target.value.trim() ? num(e.target.value) : null))} inputMode="numeric" />
                </label>
                <button type="button" className="link danger-link" onClick={() => { setDesign(unsplit(design, sel!)); setSel(undefined) }}>Quitar esta división (juntar el grupo)</button>
              </>
            )}
          </div>
        ) : <p className="muted">Toca un espacio del dibujo para dividirlo o decir qué lleva.</p>}
        <button type="button" className="btn ghost small" disabled={!history.length} onClick={undo}><Undo2 size={16} aria-hidden /> Deshacer</button>
        {layout.notes.map((n) => <p key={n} className="note-box bad">{n}</p>)}
      </section>

      <section className="card form">
        <h2>En 3D <small className="muted">· gíralo con el dedo</small></h2>
        <small className="muted">Toca un espacio para elegirlo. Agarra una división o una repisa fija y arrástrala para moverla.</small>
        <Suspense fallback={<p className="loading">Cargando el 3D…</p>}>
          <Design3D boxes={layout.boxes} W={W} H={H} D={D} color={swatch ? '#ffffff' : colorHex} texture={swatch?.photo} open={open} onCanvas={(c) => { canvas.current = c }} onGrab={onGrab} onTap={onTap} hud={hud} highlight={selRegion && !open ? { x: selRegion.x, y: selRegion.y, z: 0, w: selRegion.w, h: selRegion.h, d: D } : undefined} />
        </Suspense>
        <div className="chips wrap">
          {Object.keys(COLORS).map((c) => <button key={c} type="button" className={`chip ${color === c ? 'on' : ''}`} onClick={() => setColor(c)}><span className="swatch" style={{ background: COLORS[c] }} />{c}</button>)}
          {swatches.map((s) => <button key={s.id} type="button" className={`chip ${color === s.id ? 'on' : ''}`} onClick={() => setColor(s.id)}><span className="swatch" style={{ backgroundImage: `url(${s.photo})`, backgroundSize: 'cover' }} />{s.name}</button>)}
        </div>
        <div className="quick">
          <button type="button" className="btn ghost" onClick={() => setOpen(!open)}><DoorOpen size={16} aria-hidden /> {open ? 'Cerrar puertas' : 'Abrir puertas y cajones'}</button>
          <button type="button" className="btn primary" onClick={() => void image()}>Mandar imagen</button>
        </div>
        {swatches.length === 0 && <small className="muted">Para verlo con la madera real, agrega fotos de tus colores en Material del taller → Muestrario.</small>}
      </section>

      <section className="card form">
        <h2>Precio y despiece</h2>
        <div className="fixed-totals">
          <div><small className="muted">Precio</small><strong>{money(price.priceCents)}</strong></div>
          <div><small className="muted">Hojas</small><strong>{r.board.sheets.length + r.board.tooBig.length}</strong></div>
          <div><small className="muted">Horas</small><strong>{Math.round(r.hours * 10) / 10}</strong></div>
        </div>
        <small className="muted">Material {money(Math.round(r.material * 100))} · {r.built.pieces.reduce((s, p) => s + p.q, 0)} piezas · {layout.puertas} puertas · {layout.cajones} cajones. Con tus costos de «Mis costos».</small>
        <button type="button" className="link" onClick={() => setShowCut(!showCut)}>{showCut ? 'Ocultar despiece' : 'Ver despiece'}</button>
        {showCut && <table className="cut-table"><thead><tr><th>Pieza</th><th>Cant.</th><th>Medida</th><th>Cantos</th></tr></thead><tbody>{r.built.pieces.map((p, i) => <tr key={i}><td>{p.n}</td><td>{p.q}</td><td>{p.l} × {p.a}</td><td>{p.mdf ? 'Fondo 3 mm' : edgeText(p.e)}</td></tr>)}</tbody></table>}
        <div className="two">
          <label>Cliente<input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Nombre" /></label>
          <label>Teléfono<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></label>
        </div>
        <button type="button" className="btn primary" disabled={!layout.ok} onClick={() => void toQuote()}>Guardar como cotización</button>
        <div className="fav-row">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del diseño" aria-label="Nombre del diseño" />
          <button type="button" className="btn ghost small" disabled={!name.trim()} onClick={() => void saveDesign()}>Guardar diseño</button>
        </div>
        <small className="muted">Al guardarlo como cotización lleva su despiece completo: al pasarla a obra sirven el taller (modo corte, piezas, perforaciones y armado), el material necesario y las etiquetas. <Link to="/cotizador">Ir al Cotizador</Link></small>
        {err && <p className="error" role="alert">{err}</p>}
        {msg && <p className="success" role="status">{msg}</p>}
      </section>
    </>
  )
}
