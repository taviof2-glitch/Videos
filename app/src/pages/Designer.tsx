import { huella3D, resumenMueble } from '../data/resumenMueble'
import { sellarBase } from '../data/carpentry'
import StylePicker from '../ui/StylePicker'
import ToCutsButton from '../ui/ToCuts'
import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Columns3, Copy, DoorOpen, LayoutList, Maximize, Plus, Rows3, Trash2 } from 'lucide-react'
import { acomodoDe, APOYO_LABEL, altosDe, baseTitle, calcBase, conApoyo, conTablero, CUERPO_MIN, faltaPatas, patasDe, conVetaDeMadera, edgeText, piezasDe, nombreBase, TABLERO_LABEL, type Apoyo, type BaseState, type Tablero } from '../data/bases'
import { addColumn, applyCombo, COMBOS, DEFAULT_DESIGN, DESIGN_KEY, DESIGN_PRESETS, divide, conRuedas, findNode, jaladeraDe, layoutDesign, leaf, mismaRef, parentOf, puertasDe, removePart, split, type BoxRef, type Design, type DNode, type Region } from '../data/design'
import { arrastraPieza, cambiaMedidas, camposCasco, camposCubierta, camposExtras, camposMueble, libreNueva, ponLibre, setDentro, type Cambio, type Campo } from '../data/designEdit'
import { noSeToma, type LugarMover, type Toma } from '../data/designMove'
import type { Slot, VistaPrevia } from '../data/furnitureEdit'
import { cmTexto } from '../data/medida'
import { formatMoney } from '../data/money'
import { baseStd, priceFromCost, quoterSettings, saveQuoterQuote, type QuoterForm } from '../data/quoter'
import { deliveryNow } from '../data/deliveryNow'
import { putQuoteInbox } from '../data/quoteInbox'
import { listSwatches } from '../data/swatches'
import { attachView, makeView } from '../data/view3d'
import { droppedNote, removeDoc, restoreDoc, saveDoc } from '../data/docs'
import { useDocs } from '../ui/useDocs'
import type { Business, Quote } from '../data/types'
import { canShareFiles, downloadBlob, shareFile } from '../ui/share'
import { threeViews } from '../ui/threeViews'
import { MELAMINA_COLORS, MELAMINA_FALLBACK } from '../ui/colors'
import type { Api3D, Apunta } from '../ui/Design3D'
import { PreguntaPatas } from '../ui/AltoPatas'
import { conModelo } from '../ui/patas'
import BackLink from '../ui/BackLink'
import { useBack } from '../ui/from'
import { explicar } from '../ui/forms'
import NumField from '../ui/NumField'
import { haptic } from '../ui/celebrate'
import { destino, elegidoDe, faltaPista, lleva, loQueSube, queSeToma, soltarEn, vaSuelto, vioPista, type Destino, type Lleva } from '../ui/llevar'
import PiezaSheet, { CamposPieza, PasosBtns, type Elegido } from '../ui/PiezaSheet'
import { acomodoEn, cajasDuda, cambiaAcomodo, dudasDe, dudasTexto, guardarEdicion, juntaEspacio, leerEdicion, otroEspacio, prueba, sinDuda, trasCorrediza, type Duda } from '../ui/piezas'
import { useOverlay } from '../ui/useOverlay'
import SavedDocs from '../ui/SavedDocs'
import { useToast } from '../ui/Toast'

const Design3D = lazy(() => import('../ui/Design3D'))
/** Medidas que sí se pueden fabricar (mm). Fuera de esto no se da precio. */
const LIMITS = { ancho: [150, 6000], alto: [100, 3000], fondo: [100, 1200] } as const
/** Lo que se puede agregar suelto. */
const SUELTAS: [Parameters<typeof libreNueva>[1], string][] = [['tabla', 'Tabla acostada'], ['costado', 'Costado'], ['frente', 'Tabla de frente'], ['pata_madera', 'Pata de madera'], ['pata_metal', 'Pata de metal']]
const DRAFT = (b: Business) => `houselite-diseno-${b.id}`
const HANDLES: ['barra' | 'boton' | 'ninguna', string][] = [['barra', 'Barra'], ['boton', 'Botón'], ['ninguna', 'Sin jaladera (push)']]

/** Lo avanzado va plegado y se arma hasta que se abre. */
function Pliegue({ titulo, children }: { titulo: string; children: () => ReactNode }) {
  const [abierto, setAbierto] = useState(false)
  return <details className="mini-fold" onToggle={(e) => { if (e.target === e.currentTarget) setAbierto(e.currentTarget.open) }}><summary>{titulo}</summary>{abierto && children()}</details>
}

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

type Saved = { id: string; name: string; state: BaseState; color: string }

// Los dibujitos se arman una sola vez (cada `make()` da ids nuevos).
const models = DESIGN_PRESETS.map((p) => { const d = p.make(); return { ...p, root: d.root, zoclo: d.zoclo } })
const combos = COMBOS.map((c) => { const root = c.make(); return { ...c, root, fill: root.kind === 'leaf' ? root.fill : undefined } })

/** Un mueble ya cotizado, abierto para cambiarlo. */
type Cotizado = { quote: Quote; slot: Slot; nombre: string; huella: string; /** Como está hoy (o recién pasado a piezas). */ inicial: BaseState; state: BaseState; sigue?: boolean; aviso?: string; /** Se pasó del catálogo: guardar ya es un cambio. */ pasado: boolean; api: typeof import('../data/furnitureEdit') }

/** Diseñador de muebles en 3D: el de siempre o, con `?q=…&pieza=…`, el de un mueble que ya está en una cotización o en una obra. */
export default function Designer({ business }: { business: Business }) {
  const [params] = useSearchParams(), q = params.get('q'), pieza = (params.get('pieza') ?? 'main') as Slot
  return q ? <DeCotizacion key={`${q} ${pieza}`} business={business} id={q} slot={pieza} /> : <Editor business={business} />
}

/** Abre el mueble de la cotización. Si es del catálogo, primero dice qué cambia al pasarlo a piezas libres y él decide. Aquí no se guarda nada. */
function DeCotizacion({ business, id, slot }: { business: Business; id: string; slot: Slot }) {
  const { to } = useBack(`/cotizaciones/${id}`), navigate = useNavigate()
  const [x, setX] = useState<{ no: string } | { cocina: true } | { ofrece: Cotizado; perdidas: string[]; vista: VistaPrevia; /** Las medidas de afuera que en piezas se cuentan distinto. */ afuera: string[] } | { abierto: Cotizado }>(), [vez, setVez] = useState(0)
  useEffect(() => {
    let vivo = true
    const abre = async (): Promise<NonNullable<typeof x>> => {
      const [api, { toDesign }, { getQuote }] = await Promise.all([import('../data/furnitureEdit'), import('../data/toDesign'), import('../data/quotes')])
      const quote = await getQuote(id), m = quote && api.leerMueble(quote, slot, business)
      if (!quote) return { no: 'Esa cotización ya no existe.' }
      if (!m) return { no: 'Ese mueble ya no está en la cotización.' }
      if (m.base.key === 'cocina') return { cocina: true }
      const d = toDesign(m.base, quoterSettings(business).cfg)
      if ('no' in d) return d
      const antes = leerEdicion(id, slot, m.huella), pasado = m.base.key !== DESIGN_KEY || !!m.nuevo, perdidas = m.nuevo ?? d.perdidas
      const c: Cotizado = { quote, slot, nombre: api.mueblesDe(quote).find((y) => y.slot === slot)?.nombre ?? nombreBase(m.base), huella: m.huella, inicial: d.base, state: antes.state ?? d.base, sigue: !!antes.state, pasado, api, ...(antes.viejo && { aviso: 'Lo que tenías a medias ya no sirve: el mueble cambió en la cotización.' }) }
      if (!pasado || antes.state) return { abierto: c }
      const vista = await api.vistaPrevia(quote, business, slot, d.base)
      return !perdidas.length && !api.cambiaDeMedida(m.base, d.base).length && !vista.error && vista.antesCents === vista.ahoraCents && !vista.diferenciaCents ? { abierto: c } : { ofrece: c, perdidas, vista, afuera: api.cambiaDeMedida(m.base, d.base) }
    }
    abre().then((y) => { if (vivo) setX(y) }, (e) => { if (vivo) setX({ no: explicar(e, 'abrir el mueble') }) })
    return () => { vivo = false }
  }, [id, slot, vez]) // eslint-disable-line react-hooks/exhaustive-deps
  const cabeza = <div className="page-head"><BackLink fallback={`/cotizaciones/${id}`} /><h1>Editar en 3D</h1></div>
  if (!x) return <p className="loading">Abriendo el mueble…</p>
  if ('cocina' in x) return <Navigate to={`/cocina-3d?q=${id}&pieza=${slot}`} replace />
  if ('no' in x) return <>{cabeza}<section className="card form"><p className="notice warn" role="status">{x.no}</p><button type="button" className="btn ghost" onClick={() => navigate(to)}>Regresar</button></section></>
  if ('abierto' in x) return <Editor key={vez} business={business} de={x.abierto} otraVez={() => { setX(undefined); setVez(vez + 1) }} />
  const { ofrece, perdidas, vista, afuera } = x, money = (c: number) => formatMoney(c, business.currency)
  return (
    <>
      {cabeza}
      <section className="card form d3-pasar">
        <h2>{ofrece.nombre}</h2>
        <p>Para cambiarlo pieza por pieza hay que pasarlo a piezas libres. {afuera.length ? 'Es el mismo mueble, pero ahora se cuenta lo que de verdad mide por fuera, y esto cambia:' : 'Queda de las mismas medidas, pero esto cambia:'}</p>
        {afuera.length > 0 && <ul className="d3-cambios d3-mide">{afuera.map((t) => <li key={t}>{t}</li>)}</ul>}
        {perdidas.length > 0 ? <ul className="warn-list">{perdidas.map((t) => <li key={t}>{t}</li>)}</ul> : <p className="muted">Sus piezas quedan iguales; solo cambia el precio.</p>}
        <Precios v={vista} money={money} />
        {vista.error && <p className="error" role="alert">{vista.error}</p>}
        <button type="button" className="btn primary" onClick={() => setX({ abierto: ofrece })}>Pasarlo a piezas y editar</button>
        <button type="button" className="btn ghost" onClick={() => navigate(to)}>No, dejarlo como está</button>
        <small className="muted">Todavía no se guarda nada: decides al final.</small>
      </section>
    </>
  )
}

/** Qué piezas y herrajes cambian. En la hoja de guardar van plegadas, para que se vea primero lo importante. */
function Cambios({ v, plegado }: { v: VistaPrevia; plegado?: boolean }) {
  const n = v.cambios.length, lista = n > 0 && <ul className="d3-cambios">{v.cambios.map((t) => <li key={t}>{t}</li>)}</ul>
  return (
    <>
      {v.mide.length + (v.movio?.length ?? 0) > 0 && <ul className="d3-cambios d3-mide">{[...v.mide, ...v.movio ?? []].map((t) => <li key={t}>{t}</li>)}</ul>}
      {!lista ? !v.error && <p className="muted">Las piezas que se cortan no cambian.</p> : plegado ? <details className="mini-fold"><summary>Piezas y herrajes que cambian ({n})</summary>{lista}</details> : lista}
    </>
  )
}

/** Lo que hay que saber antes de guardar y, plegados, los consejos del taller. */
function Avisos({ v }: { v: VistaPrevia }) {
  return <>{v.avisos.length > 0 && <ul className="warn-list">{v.avisos.map((t) => <li key={t} className="warn">{t}</li>)}</ul>}{v.normas.length > 0 && <details className="mini-fold"><summary>Consejos del taller ({v.normas.length})</summary><ul className="warn-list">{v.normas.map((t) => <li key={t}>{t}</li>)}</ul></details>}</>
}

/** Precio de antes y de ahora; con el precio acordado, cuánto valdría el cambio aparte. */
function Precios({ v, money }: { v: VistaPrevia; money: (c: number) => string }) {
  const d = v.diferenciaCents
  return (
    <>
      <div className="fixed-totals d3-precios">
        <div><small className="muted">{v.precioFijo ? 'Precio acordado' : 'Antes'}</small><strong>{money(v.antesCents)}</strong></div>
        <div><small className="muted">{v.precioFijo ? 'El cambio vale' : 'Ahora'}</small><strong>{v.precioFijo ? `${d > 0 ? '+' : d < 0 ? '−' : ''}${money(Math.abs(d))}` : money(v.ahoraCents)}</strong></div>
      </div>
      {v.precioFijo && <small className="muted">{v.precioFijo}{d ? ' Lo que vale el cambio va sin IVA y no se cobra solo.' : ''}</small>}
    </>
  )
}

/** Lo último antes de guardar: medidas, precios, qué hay que saber y qué piezas cambian. `yaQuedo`: el mueble se guardó, pero falta algo que hacer a mano. */
function Revisar({ v, dudas, nombre, money, busy, err, yaQuedo, onGuardar, onClose, onSalir }: { v: VistaPrevia; /** Lo que falta confirmar. */ dudas: string; nombre: string; money: (c: number) => string; busy: boolean; err: string; yaQuedo: string; onGuardar: (cobrar: boolean) => void; onClose: () => void; onSalir: () => void }) {
  const box = useRef<HTMLDivElement>(null), [cobrar, setCobrar] = useState(false)
  const cierra = yaQuedo ? onSalir : onClose
  useOverlay(true, cierra, box)
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Guardar el cambio" onClick={(e) => { if (e.target === e.currentTarget && !busy) cierra() }}>
      <div ref={box} className="sheet d3-revisar">
        <div className="d3-rev-cuerpo">
        <h2>{nombre}: así queda</h2>
        <Precios v={v} money={money} />
        <Cambios v={v} plegado />
        {!yaQuedo && v.obra && v.precioFijo && v.diferenciaCents > 0 && <label className="check"><input type="checkbox" checked={cobrar} onChange={(e) => setCobrar(e.target.checked)} /><span>Anotar {money(v.diferenciaCents)} como cambio pedido en la obra (falta que el cliente lo acepte)</span></label>}
        {dudas && <p className="notice warn" role="status">{dudas} Puedes guardarlo así, pero confírmalo antes de cortar.</p>}
        <Avisos v={v} />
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

/** El editor: mueble en 3D arriba, medidas, espacios, precio y despiece. Con `de`, el de una cotización: no se guarda hasta que él diga. */
function Editor({ business, de, otraVez }: { business: Business; de?: Cotizado; otraVez?: () => void }) {
  const navigate = useNavigate(), { to } = useBack(de ? `/cotizaciones/${de.quote.id}` : '/')
  // Se abrió desde el Cotizador: es el mueble que se está cotizando allá, no uno nuevo.
  const delCotizador = !!(useLocation().state as { cotizador?: boolean } | null)?.cotizador && !de
  // Con toda su configuración: de ahí salen también las reglas de las corredizas.
  const cfg = useMemo(() => quoterSettings(business).cfg, [business]), holg = cfg
  const draft = de ? null : (() => { try { return JSON.parse(localStorage.getItem(DRAFT(business)) ?? 'null') as { state: BaseState; color: string; enviado?: string; desde?: string } | null } catch { return null } })()
  const [pasos, setPasos] = useState<{ antes: BaseState[]; state: BaseState; luego: BaseState[] }>(() => ({ antes: [], luego: [], state: de ? de.state : draft?.state ? conVetaDeMadera(draft.state) : { key: DESIGN_KEY, values: { ancho: 1800, alto: 2400, fondo: 600 }, opts: { esp: cfg.esp, veta: false, suave: true, cubierta: false, iguales: 1, fondo: 'sobrepuesto', estilo: 'A' }, design: DEFAULT_DESIGN } }))
  const { state } = pasos
  // Mientras se arrastra solo se mueve el dibujo: el precio, el borrador y «Deshacer» esperan a que suelte.
  const [vivo, setVivo] = useState<BaseState>(), [mueve, setMueve] = useState(false), ver = vivo ?? state
  const [color, setColor] = useState(de ? de.quote.color ?? (de.quote.view3d ? '' : 'Blanco') : draft?.color ?? 'Blanco')
  // Lo último que se pasó al Cotizador: si no se ha movido nada, se puede cambiar por otro sin preguntar.
  const [enviado] = useState(draft?.enviado && draft.enviado === huella3D(draft.state, draft.color) ? huella3D(state, color) : draft?.enviado)
  const [desde] = useState(delCotizador ? draft?.desde : undefined)
  const [sel, setSel] = useState<Elegido>()
  // Cambia cuando hay que volver a centrar la vista: al abrir otro modelo o si él lo pide. Nunca por mover una medida.
  const [encuadre, setEncuadre] = useState(0)
  const [open, setOpen] = useState(false)
  const [customer, setCustomer] = useState('')
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [showCut, setShowCut] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const api = useRef<Api3D | null>(null)
  const [busy, setBusy] = useState(false)
  const [dims, setDims] = useState(false)
  const [dress, setDress] = useState(!de)
  const swatches = listSwatches(business).filter((s) => !s.kind && s.photo)
  // Diseños y cocinas se guardan en el mismo cajón: aquí solo salen los muebles.
  const saved = useDocs<Saved>(business.id, 'design').filter((x) => !x.state.kitchen)
  const { toast, say } = useToast()
  const design = state.design ?? DEFAULT_DESIGN
  // Medidas de lo que se ve: `H` es el cuerpo; `total` va del piso hasta arriba (lo mismo si no lleva patas de madera).
  const W = ver.values.ancho, D = ver.values.fondo, patas = patasDe(ver), { total } = altosDe(ver), H = state.values.alto
  const layout = useMemo(() => acomodoDe(ver, cfg), [ver, cfg])
  // El precio se calcula un instante después que el dibujo, para que el toque responda luego luego.
  const quieto = useDeferredValue(state), r = useMemo(() => calcBase(sellarBase(quieto, 3), cfg), [quieto, cfg]) // eslint-disable-line react-hooks/exhaustive-deps
  const price = priceFromCost(cfg, r.material, r.hours, 0, quieto.opts.suave, baseStd(r))
  const money = (c: number) => formatMoney(c, business.currency)
  const swatch = swatches.find((s) => (de ? s.name === color : s.id === color))
  const colorHex = de && !MELAMINA_COLORS[color] ? de.quote.view3d?.color ?? MELAMINA_FALLBACK : MELAMINA_COLORS[color] ?? MELAMINA_FALLBACK
  // Las camas y las cabeceras pasan de lo que mide un mueble de caja: sus límites son los de sus piezas.
  const suyas = !!design.sinCaja || !!design.origen
  const sizeOk = (['ancho', 'alto', 'fondo'] as const).every((d) => { const v = d === 'alto' ? total : state.values[d]; return (suyas ? v > 0 && v <= Math.max(3000, LIMITS[d][1]) : v >= LIMITS[d][0] && v <= LIMITS[d][1]) }) && !(patas && H < CUERPO_MIN)
  // El espacio elegido, o en el que está la pieza elegida (una división no es un espacio: junta dos).
  const selId = sel?.t === 'espacio' ? sel.id : sel?.t === 'pieza' ? sel.ref.node : undefined, selCuerpo = sel?.t === 'espacio' ? sel.cuerpo : sel?.t === 'pieza' ? sel.ref.cuerpo : undefined
  const acomodo = acomodoEn(state, selCuerpo), selHoja = selId && acomodo ? findNode(acomodo.root, selId) : undefined
  const selNode = selHoja?.kind === 'leaf' ? selHoja : undefined, selParent = selNode && parentOf(acomodo!.root, selNode.id)
  const selRegion = selNode && [...layout.regions, ...layout.adentro].find((x) => x.id === selNode.id && x.cuerpo === selCuerpo)
  const selCaja = sel?.t === 'pieza' ? layout.boxes.find((b) => mismaRef(b.ref, sel.ref)) : undefined
  // Si al deshacer la pieza ya no está, la hoja se cierra.
  const elegido = sel?.t === 'lista' || (sel?.t === 'pieza' && selCaja) || (sel?.t === 'espacio' && selRegion) ? sel : undefined
  const handle = jaladeraDe(state), dibujo = useMemo(() => conRuedas(layout.boxes, ver.opts.apoyo, W, D), [layout, ver.opts.apoyo, W, D])
  const [allModels, setAllModels] = useState(false)

  useEffect(() => {
    if (de) { guardarEdicion(de.quote.id, de.slot, de.huella, state === de.inicial ? undefined : state); return }
    try { localStorage.setItem(DRAFT(business), JSON.stringify({ state, color, enviado, desde })) } catch { /* sin espacio */ }
  }, [business, de, state, color, enviado, desde])

  const change = (next: BaseState) => setPasos((x) => ({ antes: [...x.antes.slice(-50), x.state], state: next, luego: [] }))
  const undo = pasos.antes.length ? () => setPasos((x) => (x.antes.length ? { antes: x.antes.slice(0, -1), state: x.antes[x.antes.length - 1], luego: [x.state, ...x.luego] } : x)) : undefined
  const redo = pasos.luego.length ? () => setPasos((x) => (x.luego.length ? { antes: [...x.antes, x.state], state: x.luego[0], luego: x.luego.slice(1) } : x)) : undefined
  const setDesign = (d: Design) => change({ ...state, design: d })
  /** Un cambio que puede no caber: si no cabe, no se hace y se dice por qué. */
  const aplica = (r: Cambio, luego?: Elegido) => { if (r.ok) { change(r.base); if (luego) setSel(luego) } if (r.avisos.length) say(r.avisos.join(' ')) }
  const intenta = (d: Design, luego?: Elegido) => aplica(prueba(state, { ...state, design: d }, holg), luego)
  // Aquí no se escoge la veta de la melamina: al volver de madera o MDF regresa la que traía.
  const vetaMelamina = useRef(!state.opts.tablero || state.opts.tablero === 'melamina' ? state.opts.veta : false)
  const setTablero = (v: Tablero) => {
    if ((state.opts.tablero ?? 'melamina') === 'melamina') vetaMelamina.current = state.opts.veta
    const opts = conTablero(state.opts, v)
    change({ ...state, opts: v === 'melamina' ? { ...opts, veta: vetaMelamina.current } : opts })
  }
  // Arrastrar en el 3D: divisiones, repisas fijas, la repisa o el cajón elegidos y las orillas del mueble. De 1 cm en 1 cm.
  const agarre = useRef<{ base: BaseState; r: BaseState; ref?: BoxRef; paso: number; avisos: string[]; tope?: boolean; /** Su ancho o su alto y hasta dónde llegan: se buscan una sola vez por arrastre. */ campo?: Campo; /** Lo que falta mover: se junta y se hace una vez por cuadro. */ falta?: { id: string; delta: number } }>(undefined)
  const [agarrado, setAgarrado] = useState<{ id: string; tope?: boolean }>()
  const onGrab = (id: string, delta: number, phase: 'start' | 'move' | 'end') => {
    const a = agarre.current
    if (phase !== 'move') { if (a) a.falta = undefined; mueveA(id, delta, phase); return }
    if (!a || a.falta) { if (a) a.falta = { id, delta }; return }
    a.falta = { id, delta }
    requestAnimationFrame(() => { const f = a.falta; a.falta = undefined; if (f && agarre.current === a) mueveA(f.id, f.delta, 'move') })
  }
  const mueveA = (id: string, delta: number, phase: 'start' | 'move' | 'end') => {
    const [grupo, i] = id.split(':'), split = findNode(design.root, grupo)
    if (phase === 'start') { agarre.current = { base: state, r: state, paso: 0, avisos: [], ref: id === 'pieza' ? (sel?.t === 'pieza' ? sel.ref : undefined) : split?.kind === 'split' ? { node: grupo, part: split.dir === 'col' ? 'division' : 'repisa_fija', i: Number(i) } : undefined }; return }
    const b = agarre.current
    if (!b) return
    const paso = Math.round(delta / 10)
    if (paso !== b.paso) {
      b.paso = paso; b.tope = false; b.avisos = []
      if (!paso) b.r = b.base
      else if (id === 'W' || id === 'H') {
        const c = (b.campo ??= camposMueble(b.base, holg).find((x) => x.k === (id === 'W' ? 'ancho' : 'alto_total'))!), v = Math.max(c.min, Math.min(c.max, Math.round((Number(c.valor) + delta) / 10) * 10)), n = cambiaMedidas(b.base, id === 'W' ? { ancho: v } : { total: v }, holg)
        if (n.ok) { b.r = n.base; b.avisos = n.avisos } else b.tope = true
      // La repisa fija llega medida hacia abajo (crece el nivel de arriba); `arrastraPieza` mide hacia arriba.
      } else if (b.ref) b.r = arrastraPieza(b.base, b.ref, b.ref.part === 'repisa_fija' && id !== 'pieza' ? -delta : delta, holg)
      setVivo(b.r === b.base ? undefined : b.r); setMueve(true); setAgarrado({ id, tope: b.tope })
    }
    if (phase === 'end') {
      agarre.current = undefined; setVivo(undefined); setMueve(false); setAgarrado(undefined)
      if (b.r !== b.base) { change(b.r); if (b.avisos.length) say(b.avisos.join(' ')) }
    }
  }
  // Una tabla acostada sube y baja; un costado, una tabla de frente, una pata o una división van a los lados.
  const suelta = selCaja?.ref?.part === 'libre' ? design.libres?.find((p) => p.id === selCaja.ref!.node) : undefined
  const agarraEje = selCaja?.ref?.part === 'division' || (suelta && !(suelta.eje === 'y' && suelta.mat !== 'madera' && suelta.mat !== 'metal')) ? 'x' : 'y'
  // Llevar algo a otro lado: se deja presionado (`carga`) o se escoge por nombre en la hoja (`mover`). El mueble cambia hasta soltarlo, en un solo paso.
  const [carga, setCarga] = useState<{ x: Lleva; d?: Destino }>(), cargando = useRef<{ x: Lleva; base: BaseState; d?: Destino }>(undefined)
  const [porNombre, setMover] = useState<{ t: Toma; de: BaseState }>(), mover = elegido && porNombre?.de === state ? porNombre.t : undefined
  const [pista, setPista] = useState(faltaPista)
  useEffect(() => { if (!pista) return; const t = setTimeout(() => { vioPista(); setPista(false) }, 9000); return () => clearTimeout(t) }, [pista])
  const soltar = useMemo(() => (carga ? soltarEn(state, carga.x.t, carga.d, holg) : mover ? soltarEn(state, mover, undefined, holg) : undefined), [carga, mover, state, holg])
  /** Lo deja en ese lugar y queda elegido ahí. */
  const ponEn = (l: LugarMover) => {
    change(l.base); setMover(undefined)
    if (l.adentro) setOpen(true)
    say(l.avisos.join(' '))
    const e = elegidoDe(l.base, l.sel, acomodoDe(l.base, cfg))
    if (e) elige(e); else setSel(undefined)
  }
  const onHold = (p: { x: number; y: number }, ref: BoxRef | undefined, a: Apunta) => {
    if (pista) { vioPista(); setPista(false) }
    // Las divisiones se arrastran de lado: no se levantan.
    if (ref?.part === 'division') return undefined
    // Con la hoja en «Mover a otro lado», lo que se escogió ahí (la columna, todos los cajones) se levanta de donde se vea.
    const g = ref && ref.part !== 'fondo' ? undefined : huecoEn(p, ref), sube = mover ? loQueSube(state, mover, layout, D) : [], c = mover && sube.length ? lleva(mover, '', sube).caja : undefined, q = c && a.en(c.z + c.d)
    const es = !!c && ((!!ref && sube.some((b) => mismaRef(b.ref, ref))) || (!!q && q.x >= c.x && q.x <= c.x + c.w && q.y >= c.y && q.y <= c.y + c.h))
    const x = es ? { t: mover!, label: '' } : ref && ref.part !== 'fondo' ? queSeToma(state, { ref }) : g && queSeToma(state, g)
    if (!x && !ref && !g) return undefined
    const no = !x ? 'Esa pieza va fija en el mueble: tócala para cambiar sus medidas.' : vaSuelto(x.t) ? undefined : noSeToma(state, x.t, holg)
    if (no || !x) { say(no ?? ''); return undefined }
    const cajas = loQueSube(state, x.t, layout, D)
    if (!cajas.length) return undefined
    haptic(18); say(''); setMover(undefined)
    cargando.current = { x: lleva(x.t, x.label, cajas, a), base: state }; setCarga({ x: cargando.current.x })
    return cajas
  }
  const onCarry = (a: Apunta | undefined, fase: 'move' | 'end' | 'cancel') => {
    const c = cargando.current
    if (!c) return undefined
    if (a && c.base === state) {
      const d = destino(state, c.x, a, D, holg), igual = d.l ? d.l.id === c.d?.l?.id && Math.round(d.l.caja.y) === Math.round(c.d.l.caja.y) && Math.round(d.l.caja.x) === Math.round(c.d.l.caja.x) : !c.d?.l && d.no === c.d?.no
      if (!igual) { if (d.l && d.l.id !== c.d?.l?.id) haptic(6); c.d = d; if (fase === 'move') setCarga({ x: c.x, d }) }
    }
    if (fase === 'move') return undefined
    cargando.current = undefined; setCarga(undefined)
    if (fase === 'cancel' || c.base !== state) return undefined
    if (c.d?.l) { ponEn(c.d.l); return c.d.l.caja }
    if (c.d?.no && !/^Queda igual/.test(c.d.no)) say(c.d.no)
    return undefined
  }
  const hud = useMemo(() => {
    if (carga) return carga.d?.l?.label ?? (carga.d?.no ? (/^Queda igual/.test(carga.d.no) ? 'Aquí estaba' : carga.d.no) : [carga.x.label, vaSuelto(carga.x.t) ? 'suelta donde quieras' : 'suelta en un lugar verde'].filter(Boolean).join(' · ').replace(/^s/, 'S'))
    if (!agarrado) return pista ? 'Deja presionada una pieza para moverla' : undefined
    const [grupo, i] = agarrado.id.split(':'), s = layout.splits[grupo], tope = agarrado.tope ? ' · ya no cabe' : ''
    if (agarrado.id === 'W') return `Ancho ${cmTexto(W)} cm${tope}`
    if (agarrado.id === 'H') return `${patas ? 'Alto total' : 'Alto'} ${cmTexto(total)} cm${tope}`
    if (s) return `${cmTexto(Math.round(s[Number(i)]))} cm · ${cmTexto(Math.round(s[Number(i) + 1]))} cm`
    if (selCaja?.ref?.part === 'libre') return agarraEje === 'x' ? `A ${cmTexto(Math.round(selCaja.x))} cm de la izquierda` : `A ${cmTexto(Math.round(selCaja.y))} cm del piso`
    if (selCaja?.ref?.part === 'division') return `${cmTexto(Math.round(selCaja.x))} cm`
    return selCaja && (selCaja.drawer ? `Cajón de ${cmTexto(Math.round(selCaja.h))} cm` : `A ${cmTexto(Math.round(selCaja.y - (selRegion?.y ?? 0)))} cm`)
  }, [agarrado, carga, pista, layout, W, total, patas, selCaja, selRegion, agarraEje])
  // Abierto, se ve y se elige lo de atrás de las puertas en lugar de la puerta.
  const huecos = useMemo(() => {
    const tapa = (g: Region) => layout.adentro.some((a) => a.cuerpo === g.cuerpo && a.x + a.w / 2 > g.x && a.x + a.w / 2 < g.x + g.w && a.y + a.h / 2 > g.y && a.y + a.h / 2 < g.y + g.h)
    return open ? [...layout.adentro, ...layout.regions.filter((g) => !tapa(g))] : layout.regions
  }, [open, layout])
  /** Un toque elige la pieza; en un hueco (se toca el fondo), el espacio. */
  const onTap = (p: { x: number; y: number }, ref?: BoxRef, a?: Apunta) => {
    if (pista) { vioPista(); setPista(false) }
    // Escogiendo a dónde moverla: tocar un lugar verde la deja ahí.
    if (mover && a && !vaSuelto(mover)) { const d = destino(state, lleva(mover, '', loQueSube(state, mover, layout, D)), a, D, holg); if (d.l) { ponEn(d.l); return } }
    if (ref && ref.part !== 'fondo') { elige({ t: 'pieza', ref }); return }
    const g = huecoEn(p, ref)
    if (g) elige({ t: 'espacio', id: g.id, cuerpo: g.cuerpo })
    else if (ref) elige({ t: 'pieza', ref })
  }
  const huecoEn = (p: { x: number; y: number }, ref?: BoxRef) => {
    const gs = huecos.filter((g) => p.x >= g.x - 8 && p.x <= g.x + g.w + 8 && p.y >= g.y - 8 && p.y <= g.y + g.h + 8)
    return gs.find((x) => x.cuerpo === ref?.cuerpo) ?? gs[0]
  }
  const escena = useRef<HTMLElement>(null)
  /** Abre la hoja de lo elegido y, en el teléfono, sube el 3D para que la hoja no lo tape. */
  const elige = (e: Elegido) => { setSel(e); setMover(undefined); if (!window.matchMedia?.('(min-width: 1024px)').matches) escena.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }
  const knobs = useMemo(() => [{ id: 'W', axis: 'x' as const, sign: 1 as const, x: W + 70, y: patas + (total - patas) / 2, z: D }, { id: 'H', axis: 'y' as const, sign: 1 as const, x: W / 2, y: total + 70, z: D }], [W, D, patas, total])
  const marca = selCaja ?? (sel?.t === 'espacio' && selRegion ? { ...selRegion, z: 0, d: D } : undefined)
  // Abiertos, el cajón sale, la corrediza se recorre y la puerta gira: el recuadro sigue a los dos primeros y en la que gira no se pone.
  const highlight = !marca || soltar || (open && selCaja?.ref?.part === 'puerta' && selCaja.corre == null) ? undefined : { x: marca.x - 3 + (open ? selCaja?.corre ?? 0 : 0), y: marca.y - 3, z: marca.z - 3 + (open && selCaja?.drawer && !trasCorrediza(layout.boxes, selCaja) ? Math.min(450, D * 0.45) : 0), w: marca.w + 6, h: marca.h + 6, d: marca.d + 6 }
  const agarra = sel?.t === 'pieza' && (['repisa', 'tubo', 'libre'].includes(sel.ref.part) || (!open && ((!!sel.ref.cuerpo && ['division', 'repisa_fija'].includes(sel.ref.part)) || (sel.ref.part === 'cajon' && (selNode?.n ?? 0) > 1)))) ? sel.ref : undefined

  // Lo que se supuso de la foto: va en rojo en el 3D y en una lista hasta que se confirma.
  const dudas = dudasDe(state), porConfirmar = dudasTexto(dudas), rojos = useMemo(() => cajasDuda(ver, layout, D), [ver, layout, D]), medidasEl = useRef<HTMLElement>(null)
  const verDuda = (x: Duda) => {
    const n = findNode(design.root, x.id)
    // Lo del mueble completo (su ancho o su alto) se confirma en sus medidas.
    if (n?.kind !== 'leaf' || x.id === design.root.id && /^El (ancho|alto) /.test(x.que)) { setSel(undefined); medidasEl.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return }
    if (puertasDe(n) || layout.adentro.some((r) => r.id === n.id)) setOpen(true)
    elige({ t: 'espacio', id: n.id })
  }
  /** Pone una pieza suelta donde quepa y la deja elegida para moverla. */
  const agrega = (que: (typeof SUELTAS)[number][0]) => {
    const r = ponLibre(state, libreNueva(state, que), holg)
    aplica(r)
    if (!r.ok) return
    if (layout.adentro.length) setOpen(true)
    elige({ t: 'pieza', ref: r.ref })
  }

  // Mueble de una cotización: qué pasaría al guardar. Se calcula cuando deja de moverle.
  const [vista, setVista] = useState<{ de: BaseState; v: VistaPrevia }>(), [revisa, setRevisa] = useState(false), [guardando, setGuardando] = useState(false)
  useEffect(() => {
    if (!de) return
    let vivo = true
    const t = setTimeout(() => void de.api.vistaPrevia(de.quote, business, de.slot, state).then((v) => { if (vivo) setVista({ de: state, v }) }), 250)
    return () => { vivo = false; clearTimeout(t) }
  }, [de, business, state])
  useEffect(() => { if (de?.sigue) say('Sigues con lo que tenías a medias. Todavía no se guarda.'); else if (de?.aviso) say(de.aviso) }, [de, say])
  const alDia = vista?.de === state ? vista.v : undefined
  async function guardarMueble(cobrar: boolean) {
    if (!de || !alDia) return
    setGuardando(true); setErr('')
    try {
      const aviso = await de.api.cambiarMueble(business, de.quote.id, de.slot, state, { huella: de.huella })
      guardarEdicion(de.quote.id, de.slot, de.huella, undefined)
      if (aviso) (await import('../data/avisoSobrantes')).avisaSobrantes(aviso)
      if (cobrar) {
        // El mueble ya quedó guardado: si esto falla se dice que solo faltó anotar el cambio.
        const anota = async () => {
          const [{ findJob, listJobs }, { addChange }] = await Promise.all([import('../data/jobs'), import('../data/changes')])
          const obra = findJob(await listJobs(business.id), de.quote.id) ?? findJob(await listJobs(business.id), de.quote.transactionId)
          if (!obra) throw new Error('sin obra')
          await addChange(obra, de.api.textoCambio(de.nombre, alDia), alDia.diferenciaCents)
        }
        try { await anota() } catch { setGuardando(false); setYaQuedo(`El mueble ya se guardó, pero no se pudo anotar el cambio de ${money(alDia.diferenciaCents)}. Anótalo en la obra, en «Cambios».`); return }
      }
      navigate(to)
    } catch (e) {
      setGuardando(false)
      if (e instanceof de.api.MuebleCambiado) { setRevisa(false); setCambiado(e.message) } else setErr(explicar(e, 'guardar el mueble'))
    }
  }
  const [cambiado, setCambiado] = useState(''), [yaQuedo, setYaQuedo] = useState('')
  const dejar = () => {
    if (delCotizador) {
      if (enviado !== huella3D(state, color) && !window.confirm('¿Quitar tus cambios y dejar el mueble como estaba?')) return
      try { localStorage.removeItem(DRAFT(business)) } catch { /* sin acceso */ }
      navigate('/cotizador'); return
    }
    if (!de || (state !== de.inicial && !window.confirm('¿Quitar tus cambios y dejar el mueble como estaba?'))) return
    guardarEdicion(de.quote.id, de.slot, de.huella, undefined); navigate(to)
  }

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
  const formDe = (r = calcBase(sellarBase(state, 3), cfg)): QuoterForm => ({ type: 'otro', q: 1, km: 0, suave: state.opts.suave, pint: false, cub: false, xmat: r.material, xhrs: r.hours, base: sellarBase(state, 3), tv: 3 })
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
    if (porConfirmar && !window.confirm(`${porConfirmar}\n\n¿Lo guardas así?`)) return
    try {
      const win = await deliveryNow(business, r.hours)
      const q = await saveQuoterQuote(business, formDe(), { customer, phone, description: descripcion(), delivery: win.text, deliveryWin: win, iva: false, ivaRate: 16 })
      await attachView(q.id, makeView(`Mueble ${W}×${total}×${D}`, dibujo, { W, H: total, D }, { color: swatch ? MELAMINA_FALLBACK : colorHex, handle, shaker: state.opts.frente === 'shaker' })).catch(() => undefined)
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
  const openSaved = (x: Saved) => { change(conVetaDeMadera(x.state)); setColor(x.color); setSel(undefined); setEncuadre((n) => n + 1) }
  async function removeSaved(x: Saved) {
    await removeDoc(x.id)
    say(`Se quitó «${x.name}».`, () => void restoreDoc(business.id, x.id))
  }

  // Los dibujos de los modelos no se rehacen en cada paso de un arrastre.
  const modelos = useMemo(() => <div className={`mod-cat ${allModels ? 'all' : ''}`}>{models.map((p) => <button key={p.name} type="button" className="mod-card" onClick={() => { change({ ...conModelo(state, p.v), design: p.make() }); setSel(undefined); setEncuadre((n) => n + 1) }}><Thumb root={p.root} W={p.v.ancho} H={p.v.alto} zoclo={p.zoclo} /><span>{p.name}</span><small>{p.v.ancho / 10} × {p.v.alto / 10}</small></button>)}</div>, [state, allModels]) // eslint-disable-line react-hooks/exhaustive-deps
  // Lo que lleva el espacio elegido y cómo partirlo: va en la hoja de abajo, junto a sus medidas.
  const irEspacio = (id: string): Elegido => ({ t: 'espacio', id, ...(selCuerpo && { cuerpo: selCuerpo }) })
  const enEste = (fn: (d: Design) => Design) => cambiaAcomodo(state, selCuerpo, fn, holg)
  const conHojas = !!selNode && puertasDe(selNode) > 0
  const espacio = selNode && selRegion && acomodo && (
    <details key={`lleva ${selNode.id}`} className="mini-fold" open={(sel?.t === 'espacio' && !conHojas) || undefined}>
      <summary>{conHojas ? 'Partir adentro o cambiar las puertas' : 'Qué lleva este espacio'}</summary>
      <div className="design-tools">
        {conHojas && selNode.dentro?.kind !== 'split' && (
          <div className="chips wrap" role="group" aria-label="Atrás de las puertas">
            {(['col', 'row'] as const).map((dir) => <button key={dir} type="button" className="chip" onClick={() => { const r = enEste((d) => setDentro(d, selNode.id, split(dir, [selNode.dentro ?? leaf(), leaf()]))); aplica(r, irEspacio(selNode.id)); if (r.ok) setOpen(true) }}>{dir === 'col' ? <Columns3 size={14} aria-hidden /> : <Rows3 size={14} aria-hidden />} {dir === 'col' ? 'Adentro, 2 columnas' : 'Adentro, 2 niveles'}</button>)}
          </div>
        )}
        {conHojas && <small className="muted">Para cambiar lo de adentro, toca «Abrir» y luego el espacio.</small>}
        <div className="mod-cat">{combos.map((c) => <button key={c.name} type="button" className={`mod-card ${c.fill && c.fill === selRegion.fill ? 'on' : ''}`} aria-pressed={!!c.fill && c.fill === selRegion.fill} onClick={() => { let id = selNode.id; const r = enEste((d) => { const y = applyCombo(d, selNode.id, c.make, selRegion); id = y.id; return y.design }); aplica(r, irEspacio(id)) }}><Thumb root={c.root} W={600} H={c.fill ? 700 : 1100} /><span>{c.name}</span></button>)}</div>
        <div className="chips wrap">
          <button type="button" className="chip" onClick={() => aplica(enEste((d) => divide(d, selNode.id, 'col', 2)), irEspacio(selNode.id))}><Columns3 size={14} aria-hidden /> Partir en 2 columnas</button>
          <button type="button" className="chip" onClick={() => aplica(enEste((d) => divide(d, selNode.id, 'row', 2)), irEspacio(selNode.id))}><Rows3 size={14} aria-hidden /> Partir en 2 niveles</button>
          <button type="button" className="chip" onClick={() => { const r = otroEspacio(state, selNode.id, holg, selCuerpo); aplica(r, irEspacio(r.id)) }}><Copy size={14} aria-hidden /> Otro espacio igual</button>
          {selParent && <button type="button" className="chip danger-link" onClick={() => { aplica(enEste((d) => removePart(d, selNode.id))); setSel(undefined) }}><Trash2 size={14} aria-hidden /> Quitar este espacio</button>}
          {selParent && <button type="button" className="chip danger-link" onClick={() => { aplica(juntaEspacio(state, selNode.id, holg, selCuerpo)); setSel(undefined) }}>{selParent.dir === 'col' ? 'Juntar las columnas' : 'Juntar los niveles'}</button>}
        </div>
      </div>
    </details>
  )

  // Vista de frente: sale de las mismas cajas que el 3D. Cada espacio se toca para elegirlo.
  const vuelo = design.cubierta?.vuelo, k = 300 / Math.max(W, total), fw = W * k, fh = total * k
  const sy = (y: number, h: number) => fh - (y + h) * k
  const faltas = [...new Set([...layout.faltas.map((f) => f.texto), ...layout.notes])]
  const cubierta = camposCubierta(state), medidas = useMemo(() => camposMueble(state, holg), [state, holg])

  return (
    <>
      {de ? <div className="page-head"><BackLink fallback={`/cotizaciones/${de.quote.id}`} /><h1>{de.nombre}</h1></div> : delCotizador ? <div className="page-head"><BackLink fallback="/cotizador" /><h1>{nombreBase(state)}</h1></div> : <h1>Diseñar mueble en 3D</h1>}
      {cambiado && <section className="card form"><p className="notice warn" role="alert">{cambiado}</p><button type="button" className="btn ghost" onClick={otraVez}>Abrirlo como está ahora</button></section>}
      <div className={`split-view ${elegido ? 'd3-con-hoja' : ''}`}>
      <div className="d3-edita">
      <section ref={escena} className="card form split-stage d3-escena">
        <h2 className="sr-only">En 3D</h2>
        <Suspense fallback={<div className="design-3d"><p className="loading">Cargando el 3D…</p></div>}>
          <Design3D boxes={dibujo} W={W} H={total} D={D} color={swatch ? '#ffffff' : colorHex} texture={swatch?.photo} handle={handle} shaker={state.opts.frente === 'shaker'} open={open} onCanvas={(c) => { canvas.current = c }} onApi={(a) => { api.current = a }} dims={dims} dress={dress} onGrab={onGrab} onTap={onTap} hud={hud} knobs={open || soltar ? undefined : knobs} onHold={onHold} onCarry={onCarry} soltar={soltar} highlight={highlight} encuadre={encuadre} moviendo={mueve} agarra={agarra} agarraEje={agarraEje} huecos dudas={rojos} />
        </Suspense>
        <div className="chips scroll-x" role="group" aria-label="Ver el mueble">
          <button type="button" className={`chip ${elegido?.t === 'lista' ? 'on' : ''}`} aria-pressed={elegido?.t === 'lista'} onClick={() => (elegido?.t === 'lista' ? setSel(undefined) : elige({ t: 'lista' }))}><LayoutList size={16} aria-hidden /> Piezas</button>
          <button type="button" className={`chip ${open ? 'on' : ''}`} aria-pressed={open} aria-label={open ? 'Cerrar puertas y cajones' : 'Abrir puertas y cajones'} onClick={() => setOpen(!open)}><DoorOpen size={16} aria-hidden /> {open ? 'Cerrar' : 'Abrir'}</button>
          <button type="button" className="chip" aria-label="Centrar el mueble" onClick={() => setEncuadre(encuadre + 1)}><Maximize size={16} aria-hidden /> Centrar</button>
        </div>
      </section>

      {dudas.length > 0 && (
        <section className="card form d3-dudas" aria-label="Falta confirmar">
          <h2>Falta confirmar <small className="muted">· va en rojo en el 3D</small></h2>
          <ul>{dudas.map((x, i) => (
            <li key={i}>
              <span>{x.que}</span>
              <button type="button" className="btn ghost small" aria-label={`Ver: ${x.que}`} onClick={() => verDuda(x)}>Ver</button>
              <button type="button" className="btn ghost small" aria-label={`Está bien: ${x.que}`} onClick={() => change(sinDuda(state, x))}>Está bien</button>
            </li>
          ))}</ul>
        </section>
      )}

      {elegido && <PiezaSheet base={state} layout={layout} sel={elegido} holg={holg} onSel={(e) => { setMover(undefined); setSel(e) }} mover={mover} onMover={(t) => setMover(t && { t, de: state })} onLugar={ponEn} onCambio={(r, luego) => { change(r.base); if (luego) setSel(luego) }} undo={undo} redo={redo} espacio={espacio} />}

      {!de && !delCotizador && (
        <section className="card form">
          <div className="row-between"><strong>Modelos <small className="muted">· toca uno para empezar</small></strong><button type="button" className="link" onClick={() => setAllModels(!allModels)}>{allModels ? 'Ver menos' : 'Ver todos'}</button></div>
          {modelos}
          {saved.length > 0 && <div className="chips wrap" role="group" aria-label="Tus diseños guardados">{saved.map((x) => <button key={x.id} type="button" className="chip" onClick={() => openSaved(x)}>{x.name}</button>)}</div>}
        </section>
      )}

      <section ref={medidasEl} className="card form d3-medidas">
        <h2>Medidas del mueble</h2>
        <CamposPieza base={state} campos={medidas} holg={holg} onCambio={(r) => aplica(r)} />
        {patas > 0 && <small className="muted">Sin las patas, el mueble mide {cmTexto(H)} cm de alto.</small>}
        <label>Apoyo en el piso<select value={state.opts.apoyo ?? 'normal'} onChange={(e) => change(conApoyo(state, e.target.value as Apoyo))}>{(Object.keys(APOYO_LABEL) as Apoyo[]).map((a) => <option key={a} value={a}>{APOYO_LABEL[a]}</option>)}</select></label>
        <PreguntaPatas st={state} onChange={change} />
        <CamposPieza base={state} campos={cubierta.slice(0, 1)} holg={holg} onCambio={(r) => aplica(r)} />
        {cubierta.length > 1 && <details className="mini-fold"><summary>Grueso y vuelo de la cubierta</summary><CamposPieza base={state} campos={cubierta.slice(1)} holg={holg} onCambio={(r) => aplica(r)} /></details>}
        <div className="two">
          <label>Grosor (mm)<NumField value={state.opts.esp} min={9} max={40} unit="mm" onCommit={(n) => change({ ...state, opts: { ...state.opts, esp: n } })} /></label>
          <label>Tablero<select value={state.opts.tablero ?? 'melamina'} onChange={(e) => setTablero(e.target.value as Tablero)}>{(Object.keys(TABLERO_LABEL) as Tablero[]).map((t) => <option key={t} value={t}>{t === 'melamina' ? 'Melamina' : t === 'mdf' ? 'MDF' : 'Madera'}</option>)}</select></label>
        </div>
        <div className="row-between">
          {!design.sinCaja && <label className="check"><input type="checkbox" checked={design.fondo} onChange={(e) => setDesign({ ...design, fondo: e.target.checked })} /><span>Con fondo</span></label>}
          <label className="check"><input type="checkbox" checked={state.opts.suave} onChange={(e) => change({ ...state, opts: { ...state.opts, suave: e.target.checked } })} /><span>Cierre suave</span></label>
        </div>
        <Pliegue titulo="Agregar una pieza suelta">{() => (
          <div className="pz-cuerpo">
            <small className="muted">Se pone donde quepa. Luego la mueves con el dedo o le escribes su lugar.</small>
            <div className="chips wrap" role="group" aria-label="Qué pieza">{SUELTAS.map(([que, l]) => <button key={que} type="button" className="chip" onClick={() => agrega(que)}><Plus size={14} aria-hidden /> {l}</button>)}</div>
          </div>
        )}</Pliegue>
        <Pliegue titulo={design.sinCaja ? 'Luz LED y extras' : 'Base, techo, maletero y luz'}>{() => <div className="pz-cuerpo"><CamposPieza base={state} campos={[...camposCasco(state, holg), ...camposExtras(state)]} holg={holg} onCambio={(r) => aplica(r)} /></div>}</Pliegue>
      </section>

      <section className="card form">
        <h2>De frente <small className="muted">· toca un espacio</small></h2>
        <svg viewBox={`${-6 - (vuelo?.i ?? 0) * k} -6 ${fw + 12 + ((vuelo?.i ?? 0) + (vuelo?.d ?? 0)) * k} ${fh + 12}`} className="design-front" role="img" aria-label="Vista de frente">
          {!design.sinCaja && <rect x={0} y={0} width={fw} height={(total - patas) * k} fill="#e9e3d6" stroke="#555" strokeWidth="1.5" />}
          {layout.boxes.filter((b) => b.role === 'casco' || b.role === 'zoclo' || b.role === 'cubierta').map((b, i) => <rect key={i} x={b.x * k} y={sy(b.y, b.h)} width={Math.max(1, b.w * k)} height={Math.max(1, b.h * k)} fill="#b9ad97" />)}
          {layout.boxes.filter((b) => b.role === 'madera' || (b.ref?.part === 'libre' && b.role !== 'casco')).map((b, i) => <rect key={`p${i}`} x={b.x * k} y={sy(b.y, b.h)} width={b.w * k} height={b.h * k} fill={b.role === 'madera' ? '#b98d5c' : b.role === 'vidrio' ? 'rgba(159,196,220,.5)' : '#a9adb1'} />)}
          {huecos.map((g) => <rect key={`${g.cuerpo ?? ''} ${g.id}`} onClick={() => elige({ t: 'espacio', id: g.id, cuerpo: g.cuerpo })} className="d3-hueco" x={g.x * k} y={sy(g.y, g.h)} width={g.w * k} height={g.h * k} fill={selId === g.id && selCuerpo === g.cuerpo ? 'rgba(201,162,74,.45)' : 'rgba(255,255,255,.55)'} stroke={selId === g.id && selCuerpo === g.cuerpo ? '#c9a24a' : 'none'} strokeWidth="2" />)}
          <g pointerEvents="none">
            {layout.boxes.map((b, i) => (b.role === 'repisa' || b.role === 'tubo' || (b.role === 'vidrio' && b.ref?.part === 'repisa') ? <line key={i} x1={b.x * k + 2} x2={(b.x + b.w) * k - 2} y1={sy(b.y, 0)} y2={sy(b.y, 0)} stroke={b.role === 'tubo' ? '#777' : '#8b7d63'} strokeWidth={b.role === 'tubo' ? 3 : 1.5} />
              : (b.role === 'frente' || b.ref?.part === 'puerta') && !(open && b.ref?.part === 'puerta') ? <rect key={i} x={b.x * k} y={sy(b.y, b.h)} width={b.w * k} height={b.h * k} fill="none" stroke="#6b5d45" strokeWidth="1.2" /> : null))}
            {huecos.map((g) => <text key={`${g.cuerpo ?? ''} ${g.id}`} x={(g.x + g.w / 2) * k} y={sy(g.y, 0) - 4} textAnchor="middle" fontSize="9" fill="#444">{cmTexto(Math.round(g.w))}×{cmTexto(Math.round(g.h))}</text>)}
          </g>
        </svg>
        {!design.sinCaja && <button type="button" className="btn ghost small" onClick={() => { const r = addColumn(design); intenta(r.design, { t: 'espacio', id: r.id }) }}><Plus size={16} aria-hidden /> Agregar torre</button>}
        {faltas.map((n) => <p key={n} className="note-box bad">{n}</p>)}
      </section>
      </div>

      <section className="card form">
        <h2>Cómo se ve</h2>
        {!de && <div className="chips scroll-x" role="group" aria-label="Color">
          {Object.keys(MELAMINA_COLORS).map((c) => <button key={c} type="button" className={`chip ${color === c ? 'on' : ''}`} aria-pressed={color === c} onClick={() => setColor(c)}><span className="swatch" style={{ background: MELAMINA_COLORS[c] }} />{c}</button>)}
          {swatches.map((s) => <button key={s.id} type="button" className={`chip ${color === s.id ? 'on' : ''}`} aria-pressed={color === s.id} onClick={() => setColor(s.id)}><span className="swatch" style={{ backgroundImage: `url(${s.photo})`, backgroundSize: 'cover' }} />{s.name}</button>)}
        </div>}
        <details className="mini-fold"><summary>Jaladeras, medidas y ropa de ejemplo</summary>
        <div className="chips wrap" role="group" aria-label="Jaladeras"><small className="muted">Tipo de jaladera</small>{HANDLES.filter(([h]) => h !== 'ninguna').map(([h, l]) => <button key={h} type="button" className={`chip ${handle === h ? 'on' : ''}`} aria-pressed={handle === h} onClick={() => change({ ...state, opts: { ...state.opts, gola: false, pushOpen: h === 'ninguna', jaladera: h === 'boton' ? 'boton' : 'barra' } })}>{l}</button>)}</div>
        <StylePicker state={state} onChange={change} />
        <div className="chips wrap">
          <button type="button" className={`chip ${dims ? 'on' : ''}`} aria-pressed={dims} onClick={() => setDims(!dims)}>Medidas y persona</button>
          <button type="button" className={`chip ${dress ? 'on' : ''}`} aria-pressed={dress} onClick={() => setDress(!dress)}>Ropa de ejemplo</button>
        </div>
        </details>
        <div className="quick">
          <button type="button" className="btn ghost" onClick={() => void image()}>Mandar imagen</button>
          <button type="button" className="btn ghost" disabled={busy} title="De tres cuartos, de frente y de lado, con tu logo" onClick={() => void views()}>{busy ? 'Armando…' : 'Mandar 3 vistas'}</button>
        </div>
        {!de && swatches.length === 0 && <small className="muted">Para verlo con la madera real, agrega fotos de tus colores en Material del taller → Muestrario.</small>}
      </section>

      {de && (
        <section className="card form">
          <h2>Qué cambia</h2>
          {!alDia ? <p className="muted" role="status">Calculando…</p> : alDia.igual ? <p className="muted">Está como en la cotización. Toca una pieza o cambia una medida.</p> : (
            <>
              <Precios v={alDia} money={money} />
              <Cambios v={alDia} />
              <Avisos v={alDia} />
            </>
          )}
          <button type="button" className="btn ghost" onClick={dejar}>Dejar como estaba</button>
          <small className="muted">La cotización no cambia hasta que toques «Guardar».</small>
        </section>
      )}

      {!de && <section className="card form">
        <h2>Precio y despiece</h2>
        <div className="fixed-totals">
          <div><small className="muted">Precio sin flete</small><strong>{sizeOk ? money(price.priceCents) : '—'}</strong></div>
          <div><small className="muted">Hojas</small><strong>{r.board.sheets.length + r.board.tooBig.length}</strong></div>
          <div><small className="muted">Horas</small><strong>{Math.round(r.hours * 10) / 10}</strong></div>
        </div>
        <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">Material {money(Math.round(r.material * 100))} · {r.built.pieces.reduce((s, p) => s + p.q, 0)} piezas · {layout.puertas} puertas · {layout.cajones} cajones. Con tus costos de «Mis costos».</small></details>
        <button type="button" className="link" onClick={() => setShowCut(!showCut)}>{showCut ? 'Ocultar despiece' : 'Ver despiece'}</button>
        {porConfirmar && <p className="note-box warn" role="note">{porConfirmar} Confírmalo antes de cortar.</p>}
        <ToCutsButton {...(porConfirmar && { falta: porConfirmar })} pieces={piezasDe(state, r.built.pieces)} veta={state.opts.veta} title={name.trim() || baseTitle(state)} className="btn ghost small" />
        {showCut && <table className="cut-table"><thead><tr><th>Pieza</th><th>Cant.</th><th>Medida</th><th>Cantos</th></tr></thead><tbody>{r.built.pieces.map((p, i) => <tr key={i}><td>{p.n}</td><td>{p.q}</td><td>{p.l} × {p.a}</td><td>{p.mdf ? 'Fondo 3 mm' : edgeText(p.e)}</td></tr>)}</tbody></table>}
        {!delCotizador && <div className="two">
          <label>Cliente<input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Nombre" /></label>
          <label>Teléfono<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></label>
        </div>}
        {!sizeOk && <p className="notice warn" role="status">Revisa las medidas: así no se puede fabricar, por eso no sale precio.</p>}
        {faltaPatas(state) && <p className="notice warn" role="status">Contesta arriba si el alto ya incluye las patas para poder guardarla.</p>}
        {delCotizador ? <><button type="button" className="btn ghost" onClick={dejar}>Dejar como estaba</button><small className="muted">El Cotizador no cambia hasta que toques «Pasar al Cotizador».</small></> : <>
        <button type="button" className="btn primary" disabled={!layout.ok || !sizeOk} onClick={toCotizador}>Pasar al Cotizador</button>
        <button type="button" className="btn ghost" disabled={!layout.ok || !sizeOk || faltaPatas(state)} onClick={() => void toQuote()}>Guardar directo como cotización</button>
        <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">En el Cotizador le pones flete, IVA o más muebles y lo mandas. Lleva su despiece completo: al pasarla a obra sirven el taller (modo corte, piezas, perforaciones y armado), el material necesario y las etiquetas. Si la guardas directo, también lleva el 3D para que el cliente lo gire.</small></details>
        </>}
        {err && !delCotizador && <p className="error" role="alert">{err}</p>}
      </section>}

      {!de && <section className="card form">
        <h2>Diseños guardados</h2>
        <div className="fav-row">
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void saveDesign() }} placeholder="Nombre del diseño" aria-label="Nombre del diseño" />
          <button type="button" className="btn ghost small" disabled={!name.trim()} onClick={() => void saveDesign()}>Guardar diseño</button>
        </div>
        {saved.length === 0 && <p className="empty-line">Ponle nombre y guárdalo para abrirlo otro día.</p>}
        <SavedDocs items={saved} detail={(x) => `${cmTexto(x.state.values.ancho)} × ${cmTexto(x.state.values.alto + patasDe(x.state))} × ${cmTexto(x.state.values.fondo)} cm`} onOpen={(x) => { openSaved(x); say(`Abriste «${x.name}».`) }} onRemove={(x) => void removeSaved(x)} />
      </section>}
      </div>
      <div className="sticky-total d3-barra">
        {de && alDia?.error && <small className="error" role="alert">{alDia.error}</small>}
        {delCotizador && err && <small className="error" role="alert">{err}</small>}
        <PasosBtns undo={undo} redo={redo} />
        <span className="d3-precio" role="status" aria-label="Precio">
          {de ? <><small className="muted">{alDia?.precioFijo ? 'Precio acordado' : !alDia || alDia.igual ? 'Precio' : `Antes ${money(alDia.antesCents)}`}</small><strong>{alDia ? money(alDia.ahoraCents) : '…'}</strong></>
            : <><small className="muted">Precio sin flete</small><strong>{sizeOk ? money(price.priceCents) : '—'}</strong></>}
        </span>
        {de && <button type="button" className="btn primary small" disabled={!alDia || !!alDia.error || alDia.igual || !!cambiado} onClick={() => { setErr(''); say(''); setRevisa(true) }}>Guardar</button>}
        {delCotizador && <button type="button" className="btn primary small" aria-label="Pasar al Cotizador" disabled={!layout.ok || !sizeOk} onClick={toCotizador}>Pasar</button>}
      </div>
      {revisa && de && alDia && <Revisar v={alDia} dudas={porConfirmar} nombre={de.nombre} money={money} busy={guardando} err={err} onGuardar={(c) => void guardarMueble(c)} yaQuedo={yaQuedo} onSalir={() => navigate(to)} onClose={() => { if (!guardando) setRevisa(false) }} />}
      {toast}
    </>
  )
}
