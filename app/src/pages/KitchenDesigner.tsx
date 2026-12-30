import { huella3D, resumenMueble } from '../data/resumenMueble'
import { sellarBase } from '../data/carpentry'
import StylePicker from '../ui/StylePicker'
import { ConBanco } from '../ui/MedFields'
import ToCutsButton from '../ui/ToCuts'
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Copy, DoorOpen, Eye, Plus, Trash2, Undo2 } from 'lucide-react'
import { calcBase, nombreBase, conVetaDeMadera, CUBIERTA_LABEL, edgeText, piezasDe, type BaseState, type CubiertaTipo } from '../data/bases'
import { cabeBanco, CATALOG, DEFAULT_KITCHEN, KIND_NAME, kitchenTitle, kitchenWarnings, MAX_WALL, MIN_WALL, modDoors, modDrawers, modHeight, ponBanco, ponBancoModulo, safeKitchen, STD, vaEnBanco, wallLen, walls, type Forma, type KitchenState, type KKind, type KModule, type Pared, type Preset } from '../data/kitchen'
import { addPreset, dragModule, frozen, isUpper, moveModule, newModule, releaseModule, resizeWall, setModuleWidth, wallFit, withExtras } from '../data/kitchen3d'
import { cocinaDetallada } from '../data/kitchenDetalle'
import { GRUPOS_COCINA, gruposCocina, numera, PARTE_NOMBRE, ponTonoCocina, tonosModulo, tonosSinCocina, type EnCocina, type PiezaModulo } from '../data/kitchenTonos'
import { mismaRef, type BoxRef, type GrupoTono, type Tono } from '../data/design'
import { droppedNote, removeDoc, restoreDoc, saveDoc } from '../data/docs'
import { formatMoney } from '../data/money'
import { baseStd, priceFromCost, quoterSettings, saveQuoterQuote, type QuoterForm } from '../data/quoter'
import { deliveryNow } from '../data/deliveryNow'
import type { Slot, VistaPrevia } from '../data/furnitureEdit'
import { putQuoteInbox } from '../data/quoteInbox'
import { listSwatches } from '../data/swatches'
import { attachView, makeView } from '../data/view3d'
import type { Business, Quote } from '../data/types'
import { canShareFiles, downloadBlob, shareFile } from '../ui/share'
import { threeViews } from '../ui/threeViews'
import { MELAMINA_COLORS, MELAMINA_FALLBACK } from '../ui/colors'
import { COUNTER, fotosDe, paraCliente } from '../ui/cliente3D'
import { FilaColores, gruposDe, PintaMueble } from '../ui/Colores'
import VistaCliente from '../ui/VistaCliente'
import type { Api3D } from '../ui/Design3D'
import BackLink from '../ui/BackLink'
import { explicar } from '../ui/forms'
import { useBack } from '../ui/from'
import { cmTexto } from '../data/medida'
import { PasosBtns } from '../ui/PiezaSheet'
import NumField from '../ui/NumField'
import SavedDocs from '../ui/SavedDocs'
import { useToast } from '../ui/Toast'
import { useDocs } from '../ui/useDocs'
import { useOverlay } from '../ui/useOverlay'

const Design3D = lazy(() => import('../ui/Design3D'))
type Saved = { id: string; name: string; state: BaseState; color: string }
const FORMAS: [Forma, string][] = [['lineal', 'Recta'], ['L', 'En L'], ['U', 'En U'], ['paralela', 'Paralela']]
const KINDS: KKind[] = ['bajo', 'cajonera', 'fregadero', 'estufa', 'refri', 'torre', 'alacena', 'ajuste']
const HANDLES: ['barra' | 'boton' | 'ninguna', string][] = [['barra', 'Barra'], ['boton', 'Botón'], ['ninguna', 'Sin jaladera (push)']]

/** Dibujito del módulo visto de frente, para el catálogo. */
function ModIcon({ p }: { p: Preset }) {
  const m = { id: '', pared: 'A', ...p } as KModule
  const tall = p.kind === 'torre' || p.kind === 'refri', up = p.kind === 'alacena'
  const w = Math.max(14, Math.min(44, p.ancho / 20)), h = tall ? 50 : up ? Math.max(16, modHeight(m) / 22) : 30
  const x = (48 - w) / 2, y = up ? 6 : 54 - h
  const d = modDoors(m), c = modDrawers(m)
  return (
    <svg viewBox="0 0 48 58" width="48" height="58" aria-hidden>
      {!up && !tall && <rect x={x - 1} y={y - 3} width={w + 2} height="3" fill="currentColor" opacity=".55" />}
      <rect x={x} y={y} width={w} height={h} rx="1.5" fill={p.kind === 'refri' ? 'currentColor' : 'none'} fillOpacity=".18" stroke="currentColor" strokeWidth="1.6" />
      {d === 2 && <line x1="24" y1={y} x2="24" y2={y + h} stroke="currentColor" strokeWidth="1.2" />}
      {d > 0 && Array.from({ length: d }, (_, i) => <line key={i} x1={d === 2 ? 24 + (i ? 3 : -3) : x + w - 4} y1={y + h / 2 - 4} x2={d === 2 ? 24 + (i ? 3 : -3) : x + w - 4} y2={y + h / 2 + 4} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />)}
      {c > 0 && Array.from({ length: c }, (_, i) => <g key={i}>{i > 0 && <line x1={x} y1={y + (h * i) / c} x2={x + w} y2={y + (h * i) / c} stroke="currentColor" strokeWidth="1.2" />}<line x1="20" y1={y + (h * (i + 0.5)) / c} x2="28" y2={y + (h * (i + 0.5)) / c} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></g>)}
      {d === 0 && c === 0 && (p.kind === 'bajo' || up) && <line x1={x} y1={y + h / 2} x2={x + w} y2={y + h / 2} stroke="currentColor" strokeWidth="1.2" />}
      {p.kind === 'refri' && <line x1={x} y1={y + h * 0.35} x2={x + w} y2={y + h * 0.35} stroke="currentColor" strokeWidth="1.2" />}
      {p.kind === 'estufa' && [0, 1].map((i) => <circle key={i} cx={24 + (i ? 6 : -6)} cy={y - 6} r="2.6" fill="none" stroke="currentColor" strokeWidth="1.2" />)}
      {p.kind === 'fregadero' && <path d={`M${19} ${y - 4} v-5 h6`} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />}
    </svg>
  )
}

/** Una medida en centímetros, como en el editor de muebles; adentro sigue en milímetros. */
const Cm = ({ value, min, max, onCommit }: { value: number; min: number; max: number; onCommit: (mm: number) => void }) => <NumField decimals value={value / 10} min={min / 10} max={max / 10} unit="cm" onCommit={(n) => onCommit(Math.round(n * 10))} />

const DRAFT = (b: Business) => `houselite-cocina3d-${b.id}`

// ── Cocina de una cotización o de una obra ──────────────────────────────────────────────────────────────────────────

/** Una cocina ya cotizada, abierta para cambiarla. */
type Cotizada = { quote: Quote; slot: Slot; nombre: string; huella: string; /** Como está hoy. */ inicial: BaseState; state: BaseState; aviso?: string; api: typeof import('../data/furnitureEdit') }

// Lo que queda a medias se guarda solo en este teléfono: la cotización no cambia hasta «Guardar».
const llave = (id: string, slot: string) => `houselite-cocina3d-${id}-${slot}`
function leerMedias(id: string, slot: string, huella: string): { state?: BaseState; viejo?: true } {
  try {
    const x = JSON.parse(localStorage.getItem(llave(id, slot)) ?? 'null') as { huella: string; state: BaseState } | null
    return !x?.state?.kitchen ? {} : x.huella === huella ? { state: x.state } : { viejo: true }
  } catch { return {} }
}
function guardarMedias(de: Cotizada, state: BaseState | undefined) {
  try { if (state) localStorage.setItem(llave(de.quote.id, de.slot), JSON.stringify({ huella: de.huella, state })); else localStorage.removeItem(llave(de.quote.id, de.slot)) } catch { /* sin espacio: se sigue en pantalla */ }
}

/** Diseñador de cocinas en 3D: el de siempre o, con `?q=…&pieza=…`, el de una cocina que ya está en una cotización o en una obra. */
export default function KitchenDesigner({ business }: { business: Business }) {
  const [params] = useSearchParams(), q = params.get('q'), pieza = (params.get('pieza') ?? 'main') as Slot
  return q ? <DeCotizacion key={`${q} ${pieza}`} business={business} id={q} slot={pieza} /> : <Editor business={business} />
}

/** Abre la cocina de la cotización. Aquí no se guarda nada. */
function DeCotizacion({ business, id, slot }: { business: Business; id: string; slot: Slot }) {
  const { to } = useBack(`/cotizaciones/${id}`), navigate = useNavigate(), [x, setX] = useState<{ no: string } | Cotizada>(), [vez, setVez] = useState(0)
  useEffect(() => {
    let vivo = true
    const abre = async (): Promise<{ no: string } | Cotizada> => {
      const [api, { getQuote }] = await Promise.all([import('../data/furnitureEdit'), import('../data/quotes')])
      const quote = await getQuote(id), m = quote && api.leerMueble(quote, slot)
      if (!quote) return { no: 'Esa cotización ya no existe.' }
      if (!m) return { no: 'Esa cocina ya no está en la cotización.' }
      if (m.base.key !== 'cocina') return { no: 'Ese mueble no es una cocina: ábrelo desde su cotización.' }
      const antes = leerMedias(id, slot, m.huella)
      return { quote, slot, nombre: api.mueblesDe(quote).find((y) => y.slot === slot)?.nombre ?? nombreBase(m.base), huella: m.huella, inicial: m.base, state: antes.state ?? m.base, api, ...((antes.state || antes.viejo) && { aviso: antes.state ? 'Sigues con lo que tenías a medias. Todavía no se guarda.' : 'Lo que tenías a medias ya no sirve: la cocina cambió en la cotización.' }) }
    }
    abre().then((y) => { if (vivo) setX(y) }, (e) => { if (vivo) setX({ no: explicar(e, 'abrir la cocina') }) })
    return () => { vivo = false }
  }, [id, slot, vez])
  if (!x) return <p className="loading">Abriendo la cocina…</p>
  if ('no' in x) return <><div className="page-head"><BackLink fallback={`/cotizaciones/${id}`} /><h1>Editar en 3D</h1></div><section className="card form"><p className="notice warn" role="status">{x.no}</p><button type="button" className="btn ghost" onClick={() => navigate(to)}>Regresar</button></section></>
  return <Editor key={vez} business={business} de={x} otraVez={() => { setX(undefined); setVez(vez + 1) }} />
}

/** Precio de antes y de ahora (o el acordado y lo que vale el cambio), qué cambia y lo que hay que saber. */
function QueCambia({ v, money, children }: { v: VistaPrevia; money: (c: number) => string; /** Lo que va después de los cambios y antes de los avisos. */ children?: ReactNode }) {
  const d = v.diferenciaCents, n = v.cambios.length
  return (
    <>
      <div className="fixed-totals d3-precios">
        <div><small className="muted">{v.precioFijo ? 'Precio acordado' : 'Antes'}</small><strong>{money(v.antesCents)}</strong></div>
        <div><small className="muted">{v.precioFijo ? 'El cambio vale' : 'Ahora'}</small><strong>{v.precioFijo ? `${d > 0 ? '+' : d < 0 ? '−' : ''}${money(Math.abs(d))}` : money(v.ahoraCents)}</strong></div>
      </div>
      {v.precioFijo && <small className="muted">{v.precioFijo}{d ? ' Lo que vale el cambio va sin IVA y no se cobra solo.' : ''}</small>}
      {v.mide.length > 0 && <ul className="d3-cambios d3-mide">{v.mide.map((t) => <li key={t}>{t}</li>)}</ul>}
      {n > 0 ? <details className="mini-fold"><summary>Piezas y herrajes que cambian ({n})</summary><ul className="d3-cambios">{v.cambios.map((t) => <li key={t}>{t}</li>)}</ul></details> : !v.error && <p className="muted">Las piezas que se cortan no cambian.</p>}
      {children}
      {v.avisos.length > 0 && <ul className="warn-list">{v.avisos.map((t) => <li key={t} className="warn">{t}</li>)}</ul>}
      {v.normas.length > 0 && <details className="mini-fold"><summary>Consejos del taller ({v.normas.length})</summary><ul className="warn-list">{v.normas.map((t) => <li key={t}>{t}</li>)}</ul></details>}
    </>
  )
}

/** Lo último antes de guardar. `yaQuedo`: la cocina se guardó, pero falta algo que hacer a mano. */
function Revisar({ v, nombre, money, busy, err, obra, yaQuedo, onGuardar, onClose, onSalir }: { v: VistaPrevia; nombre: string; money: (c: number) => string; busy: boolean; err: string; obra: boolean; yaQuedo: string; onGuardar: (cobrar: boolean) => void; onClose: () => void; onSalir: () => void }) {
  const box = useRef<HTMLDivElement>(null), [cobrar, setCobrar] = useState(false), cierra = yaQuedo ? onSalir : onClose
  useOverlay(true, cierra, box)
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Guardar el cambio" onClick={(e) => { if (e.target === e.currentTarget && !busy) cierra() }}>
      <div ref={box} className="sheet d3-revisar">
        <div className="d3-rev-cuerpo">
          <h2>{nombre}: así queda</h2>
          <QueCambia v={v} money={money}>
            {!yaQuedo && obra && v.precioFijo && v.diferenciaCents > 0 && <label className="check"><input type="checkbox" checked={cobrar} onChange={(e) => setCobrar(e.target.checked)} /><span>Anotar {money(v.diferenciaCents)} como cambio pedido en la obra (falta que el cliente lo acepte)</span></label>}
          </QueCambia>
        </div>
        <div className="d3-rev-pie">
          {err && <p className="error" role="alert">{err}</p>}
          {yaQuedo ? <><p className="notice warn" role="alert">{yaQuedo}</p><button type="button" className="btn primary" onClick={onSalir}>Regresar</button></> : <>
            <button type="button" className="btn primary" disabled={busy} onClick={() => onGuardar(cobrar)}>{busy ? 'Guardando…' : 'Guardar el cambio'}</button>
            <button type="button" className="btn ghost" disabled={busy} onClick={onClose}>Seguir editando</button>
          </>}
        </div>
      </div>
    </div>
  )
}

/** El editor: forma y paredes, módulo por módulo, y el 3D con cubierta, alacenas y aparatos. Con `de`, la de una cotización: no se guarda hasta que él diga. */
function Editor({ business, de, otraVez }: { business: Business; de?: Cotizada; otraVez?: () => void }) {
  const navigate = useNavigate(), { to } = useBack(de ? `/cotizaciones/${de.quote.id}` : '/')
  const { cfg } = quoterSettings(business)
  const draft = de ? null : (() => { try { return JSON.parse(localStorage.getItem(DRAFT(business)) ?? 'null') as { state: BaseState; color: string; enviado?: string } | null } catch { return null } })()
  const [state, setState] = useState<BaseState>(de ? de.state : sellarBase(draft?.state ? { ...conVetaDeMadera(draft.state), ...(draft.state.kitchen && { kitchen: safeKitchen(draft.state.kitchen) }) } : { key: 'cocina', values: {}, opts: { esp: cfg.esp, veta: false, suave: true, cubierta: true, cubiertaTipo: 'post', iguales: 1, fondo: 'embutido', estilo: 'A' }, kitchen: DEFAULT_KITCHEN }, 5))
  const [color, setColor] = useState(de ? de.quote.color ?? 'Blanco' : draft?.color ?? 'Blanco')
  // Lo que no es de una cotización se dibuja con las mismas reglas con que se cobra y se corta (`tv: 5`).
  // Lo último que se pasó al Cotizador: si no se ha movido nada, se puede cambiar por otro sin preguntar.
  const [enviado] = useState(draft?.enviado && draft.enviado === huella3D(draft.state, draft.color) ? huella3D(state, color) : draft?.enviado)
  const [sel, setSel] = useState<string>(), [pieza, setPieza] = useState<PiezaModulo & { m: string }>(), [ensena, setEnsena] = useState(false)
  const [open, setOpen] = useState(false)
  const [history, setHistory] = useState<BaseState[]>([]), [luego, setLuego] = useState<BaseState[]>([])
  const [customer, setCustomer] = useState('')
  const [phone, setPhone] = useState('')
  const [err, setErr] = useState('')
  const [showCut, setShowCut] = useState(false)
  const [wall, setWall] = useState<Pared>('A')
  const canvas = useRef<HTMLCanvasElement>(null)
  const api = useRef<Api3D | null>(null)
  const [busy, setBusy] = useState(false)
  const [dims, setDims] = useState(false)
  const [name, setName] = useState('')
  const { toast, say } = useToast()
  // Diseños de mueble y cocinas se guardan en el mismo cajón: aquí solo salen las cocinas.
  const saved = useDocs<Saved>(business.id, 'design').filter((x) => x.state.kitchen)
  const k = state.kitchen ?? DEFAULT_KITCHEN
  // Con sus piezas de verdad: al abrir una puerta se ve adentro.
  const layout = useMemo(() => cocinaDetallada({ ...state, kitchen: k }, cfg), [state, k, cfg])
  const r = useMemo(() => calcBase(de ? state : sellarBase(state, 5), cfg), [state, cfg, de])
  const price = priceFromCost(cfg, r.material, r.hours, 0, state.opts.suave, baseStd(r))
  const money = (c: number) => formatMoney(c, business.currency)
  const swatches = listSwatches(business).filter((s) => !s.kind && s.photo)
  const swatch = swatches.find((s) => s.id === color)
  const colorN = swatch?.name ?? color, colorHex = MELAMINA_COLORS[color] ?? MELAMINA_FALLBACK, fotos = useMemo(() => fotosDe(business), [business])
  const mods = frozen(k)
  const selMod = mods.find((m) => m.id === sel)
  const warns = kitchenWarnings(k)
  const handle: 'barra' | 'boton' | 'ninguna' = state.opts.pushOpen || state.opts.gola ? 'ninguna' : state.opts.jaladera ?? 'barra'
  const toWall: Pared = selMod?.pared ?? (walls(k).includes(wall) ? wall : 'A')
  const patchMod = (id: string, patch: Partial<KModule>) => setMods(mods.map((m) => (m.id === id ? { ...m, ...patch } : m)))
  /** Medida a mano: ese módulo queda fijo y los demás de su fila se reparten en partes iguales. */
  const setWidth = (id: string, ancho: number) => setMods(setModuleWidth(k, mods, id, ancho))
  const add = (p: Preset) => { const r = addPreset(mods, p, toWall, sel); setMods(r.list); setSel(r.id) }

  useEffect(() => {
    if (de) { guardarMedias(de, state === de.inicial ? undefined : state); return }
    try { localStorage.setItem(DRAFT(business), JSON.stringify({ state, color, enviado })) } catch { /* sin espacio */ }
  }, [business, de, state, color, enviado])

  // Cocina de una cotización: qué pasaría al guardar. Se calcula cuando deja de moverle.
  const [vista, setVista] = useState<{ de: BaseState; v: VistaPrevia }>(), [revisa, setRevisa] = useState(false), [guardando, setGuardando] = useState(false), [cambiado, setCambiado] = useState(''), [yaQuedo, setYaQuedo] = useState('')
  useEffect(() => {
    if (!de) return
    let vivo = true
    const t = setTimeout(() => void de.api.vistaPrevia(de.quote, business, de.slot, state).then((v) => { if (vivo) setVista({ de: state, v }) }), 250)
    return () => { vivo = false; clearTimeout(t) }
  }, [de, business, state])
  useEffect(() => { if (de?.aviso) say(de.aviso) }, [de, say])
  const alDia = vista?.de === state ? vista.v : undefined
  async function guardarCocina(cobrar: boolean) {
    if (!de || !alDia) return
    setGuardando(true); setErr('')
    try {
      const aviso = await de.api.cambiarMueble(business, de.quote.id, de.slot, state, { huella: de.huella })
      guardarMedias(de, undefined)
      if (aviso) (await import('../data/avisoSobrantes')).avisaSobrantes(aviso)
      if (cobrar) {
        // La cocina ya quedó guardada: si esto falla se dice que solo faltó anotar el cambio.
        try {
          const [{ findJob, listJobs }, { addChange }] = await Promise.all([import('../data/jobs'), import('../data/changes')])
          const obras = await listJobs(business.id), obra = findJob(obras, de.quote.id) ?? findJob(obras, de.quote.transactionId)
          if (!obra) throw new Error('sin obra')
          await addChange(obra, de.api.textoCambio(de.nombre, alDia), alDia.diferenciaCents)
        } catch { setGuardando(false); setYaQuedo(`La cocina ya se guardó, pero no se pudo anotar el cambio de ${money(alDia.diferenciaCents)}. Anótalo en la obra, en «Cambios».`); return }
      }
      navigate(to)
    } catch (e) {
      setGuardando(false)
      if (e instanceof de.api.MuebleCambiado) { setRevisa(false); setCambiado(e.message) } else setErr(explicar(e, 'guardar la cocina'))
    }
  }
  const dejar = () => {
    if (!de || (state !== de.inicial && !window.confirm('¿Quitar tus cambios y dejar la cocina como estaba?'))) return
    guardarMedias(de, undefined); navigate(to)
  }

  const change = (next: BaseState) => { setHistory([...history.slice(-30), state]); setLuego([]); setState(next) }
  const setK = (patch: Partial<KitchenState>) => change({ ...state, kitchen: { ...k, ...patch } })
  /**
   * Cambios de forma o de lugar de los aparatos: se vuelve a repartir todo. Si la lista ya se había acomodado a mano,
   * avisa y deja regresar a como estaba.
   */
  const setShape = (patch: Partial<KitchenState>) => {
    const before = state
    change({ ...state, kitchen: { ...k, ...patch, modules: undefined } })
    setSel(undefined)
    if (k.modules) say('Se volvieron a repartir los módulos.', () => { setState(before); setHistory((h) => h.slice(0, Math.max(0, h.lastIndexOf(before)))) })
  }
  /** Alacenas, torre y mueble sobre el refri: con la lista hecha a mano solo entran o salen esos módulos. */
  const setExtras = (patch: Partial<Pick<KitchenState, 'alacenas' | 'torre' | 'sobreRefri'>>) => setK({ ...patch, ...(k.modules && { modules: withExtras(k, k.modules, patch) }) })
  /** Largo de una pared: con la lista hecha a mano se conserva y solo se reparten los de abajo sin medida fija. */
  const setWallLen = (w: Pared, len: number) => { const next = { ...k, paredes: { ...k.paredes, [w]: len } }; setK({ paredes: next.paredes, ...(k.modules && { modules: resizeWall(next, k.modules, w) }) }) }
  const setMods = (list: typeof mods) => setK({ modules: list })
  // Arrastrar un módulo en el 3D lo cambia de lugar en su pared (brinca a sus vecinos); un toque lo elige.
  const dragUsed = useRef<number>(undefined)
  const dragSaved = useRef(false)
  const antes = useRef<string>(undefined)
  const suyas = selMod ? layout.boxes.filter((b) => b.grab?.id === selMod.id) : [], numeros = numera(suyas), laPieza = pieza && pieza.m === sel ? suyas.find((_b, i) => numeros[i]?.p === pieza.p && numeros[i]?.i === pieza.i) : undefined
  /** El primer toque elige el módulo; tocarlo otra vez, la pieza que está bajo el dedo. */
  const onTap = (_p: unknown, ref?: BoxRef) => {
    const n = ref?.cuerpo && ref.cuerpo === antes.current ? numeros[suyas.findIndex((b) => mismaRef(b.ref, ref))] : undefined
    setPieza(n && !(pieza?.m === sel && pieza?.p === n.p && pieza.i === n.i) ? { ...n, m: ref!.cuerpo! } : undefined)
  }
  const pinta = (en: EnCocina, t: Tono | null) => change({ ...state, kitchen: tonosSinCocina(ponTonoCocina({ ...k, ...(typeof en !== 'string' && { modules: mods }) }, en, t), colorN) })
  const cambiaColor = (id: string, nombre: string) => { setColor(id); if (JSON.stringify(k).includes('"tonos"')) change({ ...state, kitchen: tonosSinCocina(k, nombre) }) }
  const onGrab = (id: string, delta: number, phase: 'start' | 'move' | 'end') => {
    if (phase === 'start') { antes.current = sel; setSel(id); dragUsed.current = 0; dragSaved.current = false; return }
    if (dragUsed.current === undefined) return
    const r = dragModule(mods, id, delta - dragUsed.current)
    if (r.used) { dragUsed.current += r.used; if (!dragSaved.current) { dragSaved.current = true; setHistory([...history.slice(-30), state]); setLuego([]) } setState({ ...state, kitchen: { ...k, modules: r.list } }) }
    if (phase === 'end') dragUsed.current = undefined
  }
  const selBoxes = laPieza ? [laPieza] : sel ? layout.boxes.filter((b) => b.grab?.id === sel) : []
  const selBox = selBoxes.length ? (() => {
    const x0 = Math.min(...selBoxes.map((b) => b.x)), y0 = Math.min(...selBoxes.map((b) => b.y)), z0 = Math.min(...selBoxes.map((b) => b.z))
    return { x: x0, y: y0, z: z0, w: Math.max(...selBoxes.map((b) => b.x + b.w)) - x0, h: Math.max(...selBoxes.map((b) => b.y + b.h)) - y0, d: Math.max(...selBoxes.map((b) => b.z + b.d)) - z0 }
  })() : undefined
  const undo = () => { const p = history[history.length - 1]; if (p) { setState(p); setHistory(history.slice(0, -1)); setLuego([state, ...luego]) } }
  const redo = () => { const p = luego[0]; if (p) { setState(p); setHistory([...history, state]); setLuego(luego.slice(1)) } }

  async function saveKitchen() {
    const n = name.trim()
    if (!n) return
    const same = saved.find((x) => x.name.toLowerCase() === n.toLowerCase())
    const gone = await saveDoc(business.id, 'design', { id: same?.id ?? crypto.randomUUID(), name: n, state: { ...state, kitchen: { ...k, modules: mods } }, color })
    setName(''); say(`Cocina «${n}» guardada.${droppedNote(gone)}`)
  }
  const openSaved = (x: Saved) => { change(sellarBase({ ...conVetaDeMadera(x.state), ...(x.state.kitchen && { kitchen: safeKitchen(x.state.kitchen) }) }, 5)); setColor(x.color); setSel(undefined); say(`Abriste «${x.name}».`) }
  async function removeSaved(x: Saved) {
    await removeDoc(x.id)
    say(`Se quitó «${x.name}».`, () => void restoreDoc(business.id, x.id))
  }

  async function image() {
    const c = canvas.current
    if (!c) return
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
    if (!b) return
    const f = new File([b], 'cocina-3d.png', { type: 'image/png' })
    if (canShareFiles()) await shareFile(f, 'Tu cocina', `${kitchenTitle(k)} · ${business.name}`).catch(() => downloadBlob(b, f.name))
    else await downloadBlob(b, f.name)
  }
  async function views() {
    const c = canvas.current
    if (!c || !api.current || busy) return
    setBusy(true)
    try {
      const b = await threeViews({ canvas: c, api: api.current, setOpen, wasOpen: open, title: kitchenTitle(k), business: business.name, logo: business.logo })
      if (!b) return
      const f = new File([b], 'cocina-3-vistas.jpg', { type: 'image/jpeg' })
      if (canShareFiles()) await shareFile(f, 'Tu cocina', `${kitchenTitle(k)} · ${business.name}`).catch(() => downloadBlob(b, f.name))
      else await downloadBlob(b, f.name)
    } finally { setBusy(false) }
  }
  const formDe = (): QuoterForm => ({ type: 'otro', q: 1, km: 0, suave: state.opts.suave, pint: false, cub: false, xmat: r.material, xhrs: r.hours, base: sellarBase({ ...state, kitchen: { ...k, modules: mods } }, 5), tv: 5 })
  const descripcion = () => `${resumenMueble(state)}${swatch ? `. Color ${swatch.name}` : color !== 'Blanco' ? `. Color ${color}` : ''}`
  /** Lo abre en el Cotizador con el precio que se ve aquí (sin flete). */
  function toCotizador() {
    setErr('')
    const quien = { ...(customer.trim() && { nombre: customer.trim() }), ...(phone.trim() && { telefono: phone.trim() }) }
    const ok = putQuoteInbox(business.id, { accion: 'auto', origen: 'cocina3d', items: [{ kind: 'form', form: formDe(), label: kitchenTitle(k) }], entendi: kitchenTitle(k), desc: descripcion(), precioVistoCents: price.priceCents, client: quien, avisos: [{ mueble: 0, nivel: 'info', texto: 'Va sin flete: si la obra está lejos, pon los kilómetros.' }] })
    if (ok) { try { localStorage.setItem(DRAFT(business), JSON.stringify({ state, color, enviado: huella3D(state, color) })) } catch { /* sin espacio */ } navigate('/cotizador') }
    else setErr('Tu teléfono no tiene espacio para pasar el mueble al Cotizador. Borra algo y vuelve a intentar.')
  }
  async function toQuote() {
    setErr('')
    try {
      const win = await deliveryNow(business, r.hours)
      const q = await saveQuoterQuote(business, formDe(), { customer, phone, description: descripcion(), delivery: win.text, deliveryWin: win, iva: false, ivaRate: 16 })
      await attachView(q.id, makeView(kitchenTitle(k), layout.boxes, layout, { color: swatch ? MELAMINA_FALLBACK : MELAMINA_COLORS[color] ?? MELAMINA_FALLBACK, counterColor: COUNTER[state.opts.cubiertaTipo ?? 'post'], view: 'cocina', handle, shaker: state.opts.frente === 'shaker' })).catch(() => undefined)
      navigate(`/cotizaciones/${q.id}`, { state: { nueva: true } })
    } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo guardar') }
  }

  return (
    <>
      {de ? <div className="page-head"><BackLink fallback={`/cotizaciones/${de.quote.id}`} /><h1>{de.nombre}</h1></div> : <h1>Diseñar cocina en 3D</h1>}
      {cambiado && <section className="card form"><p className="notice warn" role="alert">{cambiado}</p><button type="button" className="btn ghost" onClick={otraVez}>Abrirla como está ahora</button></section>}
      <div className="split-view">
      <section className="card form">
        <div className="chips wrap" role="group" aria-label="Forma">{FORMAS.map(([f, l]) => <button key={f} type="button" className={`chip ${k.forma === f ? 'on' : ''}`} aria-pressed={k.forma === f} onClick={() => setShape({ forma: f })}>{l}</button>)}</div>
        <div className="house-nums">{walls(k).map((w) => <label key={w}>Pared {w} (cm)<Cm value={k.paredes[w]} min={MIN_WALL} max={MAX_WALL} onCommit={(n) => setWallLen(w, n)} /></label>)}</div>
        <details>
          <summary>Dónde van fregadero, estufa y refri</summary>
          {(['fregadero', 'estufa', 'refri'] as const).map((a) => (
            <div key={a} className="house-nums">
              <label>{a === 'fregadero' ? 'Fregadero' : a === 'estufa' ? 'Estufa' : 'Refri'}: pared<select value={k[a].pared} onChange={(e) => setShape({ [a]: { ...k[a], pared: e.target.value as Pared } })}>{walls(k).map((w) => <option key={w} value={w}>{w}</option>)}</select></label>
              <label>Desde el inicio (cm)<Cm value={k[a].pos} min={0} max={Math.max(0, wallLen(k, k[a].pared) - k[a].ancho)} onCommit={(n) => setShape({ [a]: { ...k[a], pos: n } })} /></label>
              <label>Ancho (cm)<Cm value={k[a].ancho} min={300} max={1200} onCommit={(n) => setShape({ [a]: { ...k[a], ancho: n } })} /></label>
            </div>
          ))}
        </details>
        <div className="row-between">
          <label className="check"><input type="checkbox" checked={k.alacenas} onChange={(e) => setExtras({ alacenas: e.target.checked })} /><span>Alacenas</span></label>
          <label className="check"><input type="checkbox" checked={k.torre} onChange={(e) => setExtras({ torre: e.target.checked })} /><span>Torre</span></label>
          <label className="check"><input type="checkbox" checked={!!k.sobreRefri} onChange={(e) => setExtras({ sobreRefri: e.target.checked })} /><span>Mueble arriba del refri</span></label>
          <label className="check"><input type="checkbox" checked={state.opts.suave} onChange={(e) => change({ ...state, opts: { ...state.opts, suave: e.target.checked } })} /><span>Cierre suave</span></label>
        </div>
        <ConBanco si={!!k.banco} onChange={(si) => change({ ...state, kitchen: ponBanco(k, si) })} />
        <label className="check"><input type="checkbox" checked={state.opts.cubierta} onChange={(e) => change({ ...state, opts: { ...state.opts, cubierta: e.target.checked } })} /><span>Incluir cubierta</span></label>
        {state.opts.cubierta && <label>Tipo de cubierta<select value={state.opts.cubiertaTipo ?? 'post'} onChange={(e) => change({ ...state, opts: { ...state.opts, cubiertaTipo: e.target.value as CubiertaTipo } })}>{(Object.keys(CUBIERTA_LABEL) as CubiertaTipo[]).map((c) => <option key={c} value={c}>{CUBIERTA_LABEL[c]}</option>)}</select></label>}
        {warns.map((w) => <p key={w} className="note-box bad">{w}</p>)}
      </section>

      <section className="card form split-stage">
        <h2>En 3D <small className="muted">· gírala con el dedo</small></h2>
        <small className="muted">Arrastra un mueble sobre su pared para cambiarlo de lugar. Tócalo para elegirlo y otra vez para pintar solo esa pieza.</small>
        <Suspense fallback={<p className="loading">Cargando el 3D…</p>}>
          <Design3D view="cocina" boxes={layout.boxes} W={layout.W} H={layout.H} D={layout.D} color={swatch ? '#ffffff' : MELAMINA_COLORS[color] ?? MELAMINA_FALLBACK} texture={swatch?.photo} counterColor={COUNTER[state.opts.cubiertaTipo ?? 'post']} handle={handle} shaker={state.opts.frente === 'shaker'} open={open} onCanvas={(c) => { canvas.current = c }} onApi={(a) => { api.current = a }} dims={dims} fotos={fotos} onGrab={onGrab} onTap={onTap} highlight={open ? undefined : selBox} />
        </Suspense>
        <div className="chips scroll-x" role="group" aria-label="Color">
          {Object.keys(MELAMINA_COLORS).map((c) => <button key={c} type="button" className={`chip ${color === c ? 'on' : ''}`} aria-pressed={color === c} onClick={() => cambiaColor(c, c)}><span className="swatch" style={{ background: MELAMINA_COLORS[c] }} />{c}</button>)}
          {swatches.map((s) => <button key={s.id} type="button" className={`chip ${color === s.id ? 'on' : ''}`} aria-pressed={color === s.id} onClick={() => cambiaColor(s.id, s.name)}><span className="swatch" style={{ backgroundImage: `url(${s.photo})`, backgroundSize: 'cover' }} />{s.name}</button>)}
        </div>
        <details className="mini-fold"><summary>Otro color arriba, abajo o por dentro</summary><PintaMueble business={business} tonos={k.tonos} {...(de && { todo: { n: colorN, hex: colorHex } })} hay={{ ...gruposCocina(k, layout.boxes), ...(!de && !k.tonos?.todo && { todo: false }) }} grupos={GRUPOS_COCINA} como="Como la cocina" onPon={pinta} /></details>
        <details className="mini-fold"><summary>Jaladeras y medidas</summary>
        <div className="chips wrap" role="group" aria-label="Jaladeras"><small className="muted">Tipo de jaladera</small>{HANDLES.filter(([h]) => h !== 'ninguna').map(([h, l]) => <button key={h} type="button" className={`chip ${handle === h ? 'on' : ''}`} aria-pressed={handle === h} onClick={() => change({ ...state, opts: { ...state.opts, gola: false, pushOpen: h === 'ninguna', jaladera: h === 'boton' ? 'boton' : 'barra' } })}>{l}</button>)}</div>
        <StylePicker state={state} onChange={change} />
        <div className="chips wrap"><button type="button" className={`chip ${dims ? 'on' : ''}`} aria-pressed={dims} onClick={() => setDims(!dims)}>Medidas de las paredes</button></div>
        </details>
        <button type="button" className="btn ghost" onClick={() => setEnsena(true)}><Eye size={18} aria-hidden /> Enseñar al cliente</button>
        <div className="quick">
          <button type="button" className="btn ghost" onClick={() => setOpen(!open)}><DoorOpen size={16} aria-hidden /> {open ? 'Cerrar puertas' : 'Abrir puertas y cajones'}</button>
          <button type="button" className="btn primary" onClick={() => void image()}>Mandar imagen</button>
        </div>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => void views()}>{busy ? 'Armando las 3 vistas…' : 'Mandar 3 vistas juntas (con tu logo)'}</button>
      </section>

      <details className="card form fold-card">
        <summary><h2>Agregar un módulo <small className="muted">· catálogo</small></h2></summary>
        {walls(k).length > 1 && <div className="chips wrap" role="group" aria-label="En qué pared"><small className="muted">En la pared</small>{walls(k).map((w) => <button key={w} type="button" className={`chip ${toWall === w ? 'on' : ''}`} aria-pressed={toWall === w} onClick={() => { setWall(w); setSel(undefined) }}>{w}</button>)}</div>}
        {CATALOG.map((g) => (
          <div key={g.group} className="mod-group">
            <small className="muted">{g.group}</small>
            <div className="mod-cat">{g.items.map((p) => <button key={p.name} type="button" className="mod-card" onClick={() => add(p)}><ModIcon p={p} /><span>{p.name}</span><small>{p.ancho / 10} cm</small></button>)}</div>
          </div>
        ))}
        <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">Se agrega {selMod ? `después de «${KIND_NAME[selMod.kind]} ${Math.round(selMod.ancho / 10)}»` : `al final de la pared ${toWall}`}. Luego arrástralo en el 3D para acomodarlo y cámbiale medidas, puertas o cajones aquí abajo.</small></details>
      </details>

      <section className="card form">
        <h2>Módulos <small className="muted">· toca uno para cambiarlo</small></h2>
        {walls(k).map((w) => {
          const fit = wallFit(k, w)
          return (
            <div key={w} className="kitchen-wall">
              <div className="row-between"><strong>Pared {w}</strong><small className={Math.abs(fit.diff) > 5 ? 'neg' : 'muted'}>{fit.diff > 5 ? `sobran ${cmTexto(fit.diff)} cm` : fit.diff < -5 ? `te pasas ${cmTexto(-fit.diff)} cm` : 'cierra exacto'}</small></div>
              {[false, true].map((up) => (
                <div key={String(up)} className="chips wrap kitchen-row">
                  <small className="muted">{up ? 'Arriba' : 'Abajo'}</small>
                  {mods.filter((m) => m.pared === w && isUpper(m) === up).map((m) => <button key={m.id} type="button" className={`chip ${sel === m.id ? 'on' : ''}`} aria-pressed={sel === m.id} onClick={() => { if (!k.modules && !de) setMods(mods); setSel(m.id) }}>{KIND_NAME[m.kind]} {Math.round(m.ancho / 10)}</button>)}
                  <button type="button" className="chip" aria-label={`Agregar ${up ? 'alacena' : 'módulo'} en la pared ${w}`} onClick={() => { const nm = newModule(w, up ? 'alacena' : 'bajo', 600); setMods([...mods, nm]); setSel(nm.id) }}><Plus size={14} aria-hidden /></button>
                </div>
              ))}
            </div>
          )
        })}
        {selMod && (
          <div className="design-tools">
            <strong>{KIND_NAME[selMod.kind]} de {cmTexto(selMod.ancho)} cm · pared {selMod.pared}{selMod.fijo ? ' · medida fija' : ''}</strong>
            <div className="chips wrap" role="group" aria-label="Tipo de módulo">{KINDS.map((x) => <button key={x} type="button" className={`chip ${selMod.kind === x ? 'on' : ''}`} aria-pressed={selMod.kind === x} onClick={() => setMods(mods.map((m) => (m.id === selMod.id ? { ...m, kind: x } : m)))}>{KIND_NAME[x]}</button>)}</div>
            <div className="chips wrap" role="group" aria-label="Ancho en centímetros">{STD.map((wd) => <button key={wd} type="button" className={`chip ${selMod.ancho === wd ? 'on' : ''}`} aria-pressed={selMod.ancho === wd} onClick={() => setWidth(selMod.id, wd)}>{wd / 10}</button>)}</div>
            <div className="two">
              <label>Ancho a mano (cm)<Cm key={selMod.id} value={selMod.ancho} min={20} max={1200} onCommit={(n) => setWidth(selMod.id, n)} /></label>
              {(selMod.kind === 'alacena' || selMod.kind === 'torre') && <label>Alto (cm)<Cm key={`${selMod.id}-${selMod.kind}`} value={modHeight(selMod)} min={selMod.kind === 'torre' ? 1500 : 250} max={selMod.kind === 'torre' ? 2400 : 1000} onCommit={(n) => patchMod(selMod.id, { alto: n })} /></label>}
            </div>
            {(selMod.kind === 'bajo' || selMod.kind === 'fregadero' || selMod.kind === 'alacena') && <div className="chips wrap" role="group" aria-label="Puertas"><small className="muted">Puertas</small>{[0, 1, 2].map((n) => <button key={n} type="button" className={`chip ${modDoors(selMod) === n ? 'on' : ''}`} aria-pressed={modDoors(selMod) === n} onClick={() => patchMod(selMod.id, { puertas: n })}>{n === 0 ? 'Abierto' : n}</button>)}</div>}
            {cabeBanco(selMod) && <div className="chips wrap" role="group" aria-label="Cómo se arma"><small className="muted">Lleva</small>{[false, true].map((si) => <button key={String(si)} type="button" className={`chip ${vaEnBanco(k, selMod) === si ? 'on' : ''}`} aria-pressed={vaEnBanco(k, selMod) === si} onClick={() => change({ ...state, kitchen: ponBancoModulo({ ...k, modules: mods }, selMod.id, si) })}>{si ? 'Solo marco y puertas' : 'Caja completa'}</button>)}</div>}
            {selMod.kind === 'cajonera' && <div className="chips wrap" role="group" aria-label="Cajones"><small className="muted">Cajones</small>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" className={`chip ${modDrawers(selMod) === n ? 'on' : ''}`} aria-pressed={modDrawers(selMod) === n} onClick={() => patchMod(selMod.id, { cajones: n })}>{n}</button>)}</div>}
            {selMod.fijo ? <button type="button" className="btn ghost small" onClick={() => setMods(releaseModule(k, mods, selMod.id))}>Quitar medida fija (que se reparta sola)</button> : <small className="muted">Si le pones medida, queda fija y los demás de esta fila sin medida fija se reparten en partes iguales.</small>}
            {(() => {
              // Cerrar la pared con este módulo: se encoge o se estira lo que falte (solo los de abajo cuentan para el largo).
              if (isUpper(selMod)) return null
              const fit = wallFit({ ...k, modules: mods }, selMod.pared)
              const to = selMod.ancho + fit.diff
              if (Math.abs(fit.diff) <= 5 || to < 100 || to > 1200) return null
              return <button type="button" className="btn ghost small" onClick={() => patchMod(selMod.id, { ancho: Math.round(to) })}>{fit.diff < 0 ? 'Encoger' : 'Estirar'} a {Math.round(to) / 10} cm para que cierre la pared</button>
            })()}
            {laPieza && pieza ? <><strong>Color de esta pieza: {PARTE_NOMBRE[pieza.p]?.toLowerCase()}{suyas.filter((_b, i) => numeros[i]?.p === pieza.p).length > 1 ? ` ${pieza.i + 1}` : ''}</strong><FilaColores business={business} label="Color de esta pieza" valor={selMod.tonos?.piezas?.find((x) => x.p === pieza.p && x.i === pieza.i)?.c} como="Como el módulo" onPon={(t) => pinta({ m: selMod.id, en: { p: pieza.p, i: pieza.i } }, t)} /></>
              : suyas.length > 0 && selMod.kind !== 'refri' && <details className="mini-fold"><summary>Color de este módulo</summary><PintaMueble key={selMod.id} business={business} tonos={tonosModulo(k, selMod) as Partial<Record<GrupoTono, Tono>>} todo={{ n: colorN, hex: colorHex }} hay={gruposDe(suyas)} como="Como la cocina" onPon={(g, t) => pinta({ m: selMod.id, en: g }, t)} /></details>}
            <div className="house-tools">
              <button type="button" className="link" onClick={() => setMods(moveModule(mods, selMod.id, -1))}><ArrowLeft size={14} aria-hidden /> Antes</button>
              <button type="button" className="link" onClick={() => setMods(moveModule(mods, selMod.id, 1))}>Después <ArrowRight size={14} aria-hidden /></button>
              <button type="button" className="link" onClick={() => { const i = mods.indexOf(selMod); const c = { ...selMod, id: newModule(selMod.pared, selMod.kind, selMod.ancho).id }; setMods([...mods.slice(0, i + 1), c, ...mods.slice(i + 1)]) }}><Copy size={14} aria-hidden /> Otro igual</button>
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
        <h2>{de ? 'Qué cambia' : 'Precio y despiece'}</h2>
        {de ? !alDia ? <p className="muted" role="status">Calculando…</p> : alDia.igual ? <p className="muted">Está como en la cotización. Toca un módulo o cambia una medida.</p> : <QueCambia v={alDia} money={money} />
          : <div className="fixed-totals">
            <div><small className="muted">Precio sin flete</small><strong>{money(price.priceCents)}</strong></div>
            <div><small className="muted">Hojas</small><strong>{r.board.sheets.length + r.board.tooBig.length}</strong></div>
            <div><small className="muted">Horas</small><strong>{Math.round(r.hours * 10) / 10}</strong></div>
          </div>}
        <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">Material {money(Math.round(r.material * 100))}{state.opts.cubierta ? ' con cubierta' : ''} · {r.built.pieces.reduce((s, p) => s + p.q, 0)} piezas · {r.built.puertas} puertas · {r.built.cajones} cajones.</small></details>
        <button type="button" className="link" onClick={() => setShowCut(!showCut)}>{showCut ? 'Ocultar despiece' : 'Ver despiece'}</button>
        <ToCutsButton pieces={piezasDe(state, r.built.pieces)} veta={state.opts.veta} title={kitchenTitle(k)} className="btn ghost small" />
        {showCut && <table className="cut-table"><thead><tr><th>Pieza</th><th>Cant.</th><th>Medida</th><th>Cantos</th></tr></thead><tbody>{r.built.pieces.map((p, i) => <tr key={i}><td>{p.n}</td><td>{p.q}</td><td>{p.l} × {p.a}</td><td>{p.mdf ? 'Fondo 3 mm' : edgeText(p.e)}</td></tr>)}</tbody></table>}
        {de ? <>
          <button type="button" className="btn ghost" onClick={dejar}>Dejar como estaba</button>
          <small className="muted">La cotización no cambia hasta que toques «Guardar».</small>
        </> : <>
        <div className="two">
          <label>Cliente<input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Nombre" /></label>
          <label>Teléfono<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></label>
        </div>
        <button type="button" className="btn primary" onClick={toCotizador}>Pasar al Cotizador</button>
        <button type="button" className="btn ghost" onClick={() => void toQuote()}>Guardar directo como cotización</button>
        <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">En el Cotizador le pones flete, IVA o más muebles y la mandas. Lleva su despiece por módulo para el taller y el material. Si la guardas directo, también lleva el 3D para que el cliente lo gire. <Link to="/disenar">Diseñar otro mueble</Link></small></details>
        </>}
        {err && !de && <p className="error" role="alert">{err}</p>}
      </section>

      {!de && <section className="card form">
        <h2>Cocinas guardadas</h2>
        <div className="fav-row">
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void saveKitchen() }} placeholder="Ej. Cocina de la Sra. Lupita" aria-label="Nombre de la cocina" />
          <button type="button" className="btn ghost small" disabled={!name.trim()} onClick={() => void saveKitchen()}>Guardar cocina</button>
        </div>
        {saved.length === 0 && <p className="empty-line">Ponle nombre y guárdala para abrirla otro día.</p>}
        <SavedDocs items={saved} detail={(x) => kitchenTitle(x.state.kitchen ?? DEFAULT_KITCHEN)} onOpen={openSaved} onRemove={(x) => void removeSaved(x)} />
      </section>}
      </div>
      {de && (
        <div className="sticky-total d3-barra">
          {alDia?.error && <small className="error" role="alert">{alDia.error}</small>}
          <PasosBtns undo={history.length ? undo : undefined} redo={luego.length ? redo : undefined} />
          <span className="d3-precio" role="status" aria-label="Precio"><small className="muted">{alDia?.precioFijo ? 'Precio acordado' : !alDia || alDia.igual ? 'Precio' : `Antes ${money(alDia.antesCents)}`}</small><strong>{alDia ? money(alDia.ahoraCents) : '…'}</strong></span>
          <button type="button" className="btn primary small" disabled={!alDia || !!alDia.error || alDia.igual || !!cambiado} onClick={() => { setErr(''); say(''); setRevisa(true) }}>Guardar</button>
        </div>
      )}
      {revisa && de && alDia && <Revisar v={alDia} nombre={de.nombre} money={money} busy={guardando} err={err} obra={!!de.quote.job || !!de.quote.transactionId} onGuardar={(c) => void guardarCocina(c)} yaQuedo={yaQuedo} onSalir={() => navigate(to)} onClose={() => { if (!guardando) setRevisa(false) }} />}
      {ensena && <VistaCliente business={business} muebles={[{ id: 'este', nombre: paraCliente(de?.nombre ?? (name.trim() || kitchenTitle(k))), base: { ...state, kitchen: k } }]} look={{ color: swatch ? '#ffffff' : colorHex, texture: swatch?.photo, nombre: colorN }} onColores={(b) => change({ ...state, kitchen: tonosSinCocina(b.kitchen!, colorN) })} onClose={() => setEnsena(false)} />}
      {toast}
    </>
  )
}
