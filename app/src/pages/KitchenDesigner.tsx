import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Copy, CookingPot, DoorOpen, Plus, Trash2, Undo2 } from 'lucide-react'
import { calcBase, CUBIERTA_LABEL, edgeText, type BaseState, type CubiertaTipo } from '../data/bases'
import { DEFAULT_KITCHEN, KIND_NAME, kitchenTitle, kitchenWarnings, STD, walls, type Forma, type KitchenState, type KKind, type Pared } from '../data/kitchen'
import { dragModule, frozen, isUpper, layoutKitchen, moveModule, newModule, wallFit } from '../data/kitchen3d'
import { formatMoney } from '../data/money'
import { priceFromCost, quoterSettings, saveQuoterQuote, type QuoterForm } from '../data/quoter'
import { listSwatches } from '../data/swatches'
import { attachView, makeView } from '../data/view3d'
import type { Business } from '../data/types'
import { canShareFiles, downloadBlob, shareFile } from '../ui/share'

const Design3D = lazy(() => import('../ui/Design3D'))
const num = (s: string) => parseFloat(String(s).replace(',', '.')) || 0
const COLORS: Record<string, string> = { Blanco: '#f1f0ec', Nogal: '#8a5a36', Roble: '#c49a6c', Negro: '#2e2e2e', Gris: '#9a9c9e', Tzalam: '#a9825d' }
const COUNTER: Record<CubiertaTipo, string> = { post: '#d8d4cc', piedra: '#3a3836', solido: '#f2f0ea' }
const FORMAS: [Forma, string][] = [['lineal', 'Recta'], ['L', 'En L'], ['U', 'En U'], ['paralela', 'Paralela']]
const KINDS: KKind[] = ['bajo', 'cajonera', 'fregadero', 'estufa', 'refri', 'torre', 'alacena', 'ajuste']
const DRAFT = (b: Business) => `houselite-cocina3d-${b.id}`

/** Diseñador de cocinas en 3D: forma y paredes, módulo por módulo, y el 3D con cubierta, alacenas y aparatos. */
export default function KitchenDesigner({ business }: { business: Business }) {
  const navigate = useNavigate()
  const { cfg } = quoterSettings(business)
  const draft = (() => { try { return JSON.parse(localStorage.getItem(DRAFT(business)) ?? 'null') as { state: BaseState; color: string } | null } catch { return null } })()
  const [state, setState] = useState<BaseState>(draft?.state ?? { key: 'cocina', values: {}, opts: { esp: cfg.esp, veta: false, suave: true, cubierta: true, cubiertaTipo: 'post', iguales: 1, fondo: 'embutido', estilo: 'A' }, kitchen: DEFAULT_KITCHEN })
  const [color, setColor] = useState(draft?.color ?? 'Blanco')
  const [sel, setSel] = useState<string>()
  const [open, setOpen] = useState(false)
  const [history, setHistory] = useState<BaseState[]>([])
  const [customer, setCustomer] = useState('')
  const [phone, setPhone] = useState('')
  const [err, setErr] = useState('')
  const [showCut, setShowCut] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const k = state.kitchen ?? DEFAULT_KITCHEN
  const layout = useMemo(() => layoutKitchen(k, state.opts.esp), [k, state.opts.esp])
  const r = useMemo(() => calcBase(state, cfg), [state, cfg])
  const price = priceFromCost(cfg, r.material, r.hours, 0, state.opts.suave)
  const money = (c: number) => formatMoney(c, business.currency)
  const swatches = listSwatches(business).filter((s) => !s.kind && s.photo)
  const swatch = swatches.find((s) => s.id === color)
  const mods = frozen(k)
  const selMod = mods.find((m) => m.id === sel)
  const warns = kitchenWarnings(k)

  useEffect(() => { try { localStorage.setItem(DRAFT(business), JSON.stringify({ state, color })) } catch { /* sin espacio */ } }, [business, state, color])

  const change = (next: BaseState) => { setHistory([...history.slice(-30), state]); setState(next) }
  const setK = (patch: Partial<KitchenState>) => change({ ...state, kitchen: { ...k, ...patch } })
  /** Cambios de forma o medidas vuelven a repartir solo (si la lista no se había tocado). */
  const setShape = (patch: Partial<KitchenState>) => change({ ...state, kitchen: { ...k, ...patch, modules: undefined } })
  const setMods = (list: typeof mods) => setK({ modules: list })
  // Arrastrar un módulo en el 3D lo cambia de lugar en su pared (brinca a sus vecinos); un toque lo elige.
  const dragUsed = useRef<number>(undefined)
  const onGrab = (id: string, delta: number, phase: 'start' | 'move' | 'end') => {
    if (phase === 'start') { setSel(id); dragUsed.current = 0; setHistory([...history.slice(-30), state]); return }
    if (dragUsed.current === undefined) return
    const r = dragModule(mods, id, delta - dragUsed.current)
    if (r.used) { dragUsed.current += r.used; setState({ ...state, kitchen: { ...k, modules: r.list } }) }
    if (phase === 'end') dragUsed.current = undefined
  }
  const selBoxes = sel ? layout.boxes.filter((b) => b.grab?.id === sel) : []
  const selBox = selBoxes.length ? (() => {
    const x0 = Math.min(...selBoxes.map((b) => b.x)), y0 = Math.min(...selBoxes.map((b) => b.y)), z0 = Math.min(...selBoxes.map((b) => b.z))
    return { x: x0, y: y0, z: z0, w: Math.max(...selBoxes.map((b) => b.x + b.w)) - x0, h: Math.max(...selBoxes.map((b) => b.y + b.h)) - y0, d: Math.max(...selBoxes.map((b) => b.z + b.d)) - z0 }
  })() : undefined
  const undo = () => { const p = history[history.length - 1]; if (p) { setState(p); setHistory(history.slice(0, -1)) } }

  async function image() {
    const c = canvas.current
    if (!c) return
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
    if (!b) return
    const f = new File([b], 'cocina-3d.png', { type: 'image/png' })
    if (canShareFiles()) await shareFile(f, 'Tu cocina', `${kitchenTitle(k)} · ${business.name}`).catch(() => downloadBlob(b, f.name))
    else await downloadBlob(b, f.name)
  }
  async function toQuote() {
    setErr('')
    try {
      const form = { type: 'otro', q: 1, km: 0, suave: state.opts.suave, pint: false, cub: false, xmat: r.material, xhrs: r.hours, base: { ...state, kitchen: { ...k, modules: mods } } } as QuoterForm
      const q = await saveQuoterQuote(business, form, { customer, phone, description: `${kitchenTitle(k)}${state.opts.cubierta ? `, cubierta de ${CUBIERTA_LABEL[state.opts.cubiertaTipo ?? 'post'].toLowerCase()}` : ', sin cubierta'}${swatch ? `. Color ${swatch.name}` : color !== 'Blanco' ? `. Color ${color}` : ''}`, delivery: '', iva: false, ivaRate: 16 })
      await attachView(q.id, makeView(kitchenTitle(k), layout.boxes, layout, { color: swatch ? '#c49a6c' : COLORS[color] ?? '#c49a6c', counterColor: COUNTER[state.opts.cubiertaTipo ?? 'post'], view: 'cocina' })).catch(() => undefined)
      navigate(`/cotizaciones/${q.id}`, { state: { nueva: true } })
    } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo guardar') }
  }

  return (
    <>
      <h1><CookingPot className="i-inline" aria-hidden /> Diseñar cocina en 3D</h1>
      <section className="card form">
        <div className="chips wrap" role="group" aria-label="Forma">{FORMAS.map(([f, l]) => <button key={f} type="button" className={`chip ${k.forma === f ? 'on' : ''}`} onClick={() => setShape({ forma: f })}>{l}</button>)}</div>
        <div className="house-nums">{walls(k).map((w) => <label key={w}>Pared {w} (mm)<input value={k.paredes[w]} onChange={(e) => setShape({ paredes: { ...k.paredes, [w]: num(e.target.value) } })} inputMode="numeric" /></label>)}</div>
        <details>
          <summary>Dónde van fregadero, estufa y refri</summary>
          {(['fregadero', 'estufa', 'refri'] as const).map((a) => (
            <div key={a} className="house-nums">
              <label>{a === 'fregadero' ? 'Fregadero' : a === 'estufa' ? 'Estufa' : 'Refri'}: pared<select value={k[a].pared} onChange={(e) => setShape({ [a]: { ...k[a], pared: e.target.value as Pared } })}>{walls(k).map((w) => <option key={w} value={w}>{w}</option>)}</select></label>
              <label>Desde el inicio (mm)<input value={k[a].pos} onChange={(e) => setShape({ [a]: { ...k[a], pos: num(e.target.value) } })} inputMode="numeric" /></label>
              <label>Ancho (mm)<input value={k[a].ancho} onChange={(e) => setShape({ [a]: { ...k[a], ancho: num(e.target.value) } })} inputMode="numeric" /></label>
            </div>
          ))}
        </details>
        <div className="row-between">
          <label className="check"><input type="checkbox" checked={k.alacenas} onChange={(e) => setShape({ alacenas: e.target.checked })} /><span>Alacenas</span></label>
          <label className="check"><input type="checkbox" checked={k.torre} onChange={(e) => setShape({ torre: e.target.checked })} /><span>Torre</span></label>
          <label className="check"><input type="checkbox" checked={state.opts.suave} onChange={(e) => change({ ...state, opts: { ...state.opts, suave: e.target.checked } })} /><span>Cierre suave</span></label>
        </div>
        <div className="two">
          <label className="check"><input type="checkbox" checked={state.opts.cubierta} onChange={(e) => change({ ...state, opts: { ...state.opts, cubierta: e.target.checked } })} /><span>Incluir cubierta</span></label>
          <label>Cubierta<select value={state.opts.cubiertaTipo ?? 'post'} onChange={(e) => change({ ...state, opts: { ...state.opts, cubiertaTipo: e.target.value as CubiertaTipo } })}>{(Object.keys(CUBIERTA_LABEL) as CubiertaTipo[]).map((c) => <option key={c} value={c}>{CUBIERTA_LABEL[c]}</option>)}</select></label>
        </div>
        {warns.map((w) => <p key={w} className="note-box bad">{w}</p>)}
      </section>

      <section className="card form">
        <h2>En 3D <small className="muted">· gírala con el dedo</small></h2>
        <small className="muted">Agarra un mueble y arrástralo sobre su pared para cambiarlo de lugar.</small>
        <Suspense fallback={<p className="loading">Cargando el 3D…</p>}>
          <Design3D view="cocina" boxes={layout.boxes} W={layout.W} H={layout.H} D={layout.D} color={swatch ? '#ffffff' : COLORS[color] ?? '#c49a6c'} texture={swatch?.photo} counterColor={COUNTER[state.opts.cubiertaTipo ?? 'post']} open={open} onCanvas={(c) => { canvas.current = c }} onGrab={onGrab} highlight={open ? undefined : selBox} />
        </Suspense>
        <div className="chips wrap">
          {Object.keys(COLORS).map((c) => <button key={c} type="button" className={`chip ${color === c ? 'on' : ''}`} onClick={() => setColor(c)}><span className="swatch" style={{ background: COLORS[c] }} />{c}</button>)}
          {swatches.map((s) => <button key={s.id} type="button" className={`chip ${color === s.id ? 'on' : ''}`} onClick={() => setColor(s.id)}><span className="swatch" style={{ backgroundImage: `url(${s.photo})`, backgroundSize: 'cover' }} />{s.name}</button>)}
        </div>
        <div className="quick">
          <button type="button" className="btn ghost" onClick={() => setOpen(!open)}><DoorOpen size={16} aria-hidden /> {open ? 'Cerrar puertas' : 'Abrir puertas y cajones'}</button>
          <button type="button" className="btn primary" onClick={() => void image()}>Mandar imagen</button>
        </div>
      </section>

      <section className="card form">
        <h2>Módulos <small className="muted">· toca uno para cambiarlo</small></h2>
        {walls(k).map((w) => {
          const fit = wallFit(k, w)
          return (
            <div key={w} className="kitchen-wall">
              <div className="row-between"><strong>Pared {w}</strong><small className={Math.abs(fit.diff) > 5 ? 'neg' : 'muted'}>{fit.diff > 5 ? `sobran ${fit.diff} mm` : fit.diff < -5 ? `te pasas ${-fit.diff} mm` : 'cierra exacto'}</small></div>
              {[false, true].map((up) => (
                <div key={String(up)} className="chips wrap kitchen-row">
                  <small className="muted">{up ? 'Arriba' : 'Abajo'}</small>
                  {mods.filter((m) => m.pared === w && isUpper(m) === up).map((m) => <button key={m.id} type="button" className={`chip ${sel === m.id ? 'on' : ''}`} onClick={() => { if (!k.modules) setMods(mods); setSel(m.id) }}>{KIND_NAME[m.kind]} {Math.round(m.ancho / 10)}</button>)}
                  <button type="button" className="chip" aria-label={`Agregar ${up ? 'alacena' : 'módulo'} en la pared ${w}`} onClick={() => { const nm = newModule(w, up ? 'alacena' : 'bajo', 600); setMods([...mods, nm]); setSel(nm.id) }}><Plus size={14} aria-hidden /></button>
                </div>
              ))}
            </div>
          )
        })}
        {selMod && (
          <div className="design-tools">
            <strong>{KIND_NAME[selMod.kind]} de {selMod.ancho} mm · pared {selMod.pared}</strong>
            <div className="chips wrap">{KINDS.map((x) => <button key={x} type="button" className={`chip ${selMod.kind === x ? 'on' : ''}`} onClick={() => setMods(mods.map((m) => (m.id === selMod.id ? { ...m, kind: x } : m)))}>{KIND_NAME[x]}</button>)}</div>
            <div className="chips wrap">{STD.map((wd) => <button key={wd} type="button" className={`chip ${selMod.ancho === wd ? 'on' : ''}`} onClick={() => setMods(mods.map((m) => (m.id === selMod.id ? { ...m, ancho: wd } : m)))}>{wd / 10}</button>)}</div>
            <label>Ancho a mano (mm)<input key={selMod.id} defaultValue={selMod.ancho} onChange={(e) => { const v = num(e.target.value); if (v >= 20) setMods(mods.map((m) => (m.id === selMod.id ? { ...m, ancho: Math.round(v) } : m))) }} inputMode="numeric" /></label>
            <div className="house-tools">
              <button type="button" className="link" onClick={() => setMods(moveModule(mods, selMod.id, -1))}><ArrowLeft size={14} aria-hidden /> Antes</button>
              <button type="button" className="link" onClick={() => setMods(moveModule(mods, selMod.id, 1))}>Después <ArrowRight size={14} aria-hidden /></button>
              <button type="button" className="link" onClick={() => { const i = mods.indexOf(selMod); const c = newModule(selMod.pared, selMod.kind, selMod.ancho); setMods([...mods.slice(0, i + 1), c, ...mods.slice(i + 1)]) }}><Copy size={14} aria-hidden /> Otro igual</button>
              <button type="button" className="link danger-link" onClick={() => { setMods(mods.filter((m) => m.id !== selMod.id)); setSel(undefined) }}><Trash2 size={14} aria-hidden /> Quitar</button>
            </div>
          </div>
        )}
        <div className="quick">
          <button type="button" className="btn ghost small" disabled={!history.length} onClick={undo}><Undo2 size={16} aria-hidden /> Deshacer</button>
          <button type="button" className="btn ghost small" disabled={!k.modules} onClick={() => { setK({ modules: undefined }); setSel(undefined) }}>Repartir solo otra vez</button>
        </div>
        <small className="muted">El ancho es por fuera, de costado a costado. «Ajuste» es el panel de relleno para cerrar contra el muro.</small>
      </section>

      <section className="card form">
        <h2>Precio y despiece</h2>
        <div className="fixed-totals">
          <div><small className="muted">Precio</small><strong>{money(price.priceCents)}</strong></div>
          <div><small className="muted">Hojas</small><strong>{r.board.sheets.length + r.board.tooBig.length}</strong></div>
          <div><small className="muted">Horas</small><strong>{Math.round(r.hours * 10) / 10}</strong></div>
        </div>
        <small className="muted">Material {money(Math.round(r.material * 100))}{state.opts.cubierta ? ' con cubierta' : ''} · {r.built.pieces.reduce((s, p) => s + p.q, 0)} piezas · {r.built.puertas} puertas · {r.built.cajones} cajones.</small>
        <button type="button" className="link" onClick={() => setShowCut(!showCut)}>{showCut ? 'Ocultar despiece' : 'Ver despiece'}</button>
        {showCut && <table className="cut-table"><thead><tr><th>Pieza</th><th>Cant.</th><th>Medida</th><th>Cantos</th></tr></thead><tbody>{r.built.pieces.map((p, i) => <tr key={i}><td>{p.n}</td><td>{p.q}</td><td>{p.l} × {p.a}</td><td>{p.mdf ? 'Fondo 3 mm' : edgeText(p.e)}</td></tr>)}</tbody></table>}
        <div className="two">
          <label>Cliente<input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Nombre" /></label>
          <label>Teléfono<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></label>
        </div>
        <button type="button" className="btn primary" onClick={() => void toQuote()}>Guardar como cotización</button>
        <small className="muted">Es la misma cocina de Bases → Cocina completa: la cotización lleva su despiece por módulo para el taller y el material. <Link to="/disenar">Diseñar otro mueble</Link></small>
        {err && <p className="error" role="alert">{err}</p>}
      </section>
    </>
  )
}
