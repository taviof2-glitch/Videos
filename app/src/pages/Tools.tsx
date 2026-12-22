import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { Calculator, Camera, ChevronLeft, ChevronRight, ClipboardList, DraftingCompass, Hammer, Lightbulb, QrCode, Ruler, Scale, Sofa, Timer, Truck, Undo2, type LucideIcon } from 'lucide-react'
import { edgeText } from '../data/bases'
import { dayKey, formatDayLong } from '../data/dates'
import { listJobs } from '../data/jobs'
import { formatMoney, parseMoney } from '../data/money'
import { addMeasurePhoto, MAX_MEASURE_PHOTOS } from '../data/measurePhotos'
import { calcQuote, quoterSettings, type QuoterForm } from '../data/quoter'
import { listQuotes } from '../data/quotes'
import { calcDoor, calcDrawer, calcSpaces, DOOR_GAPS, DOOR_KIND, type DoorKind } from '../data/shopCalc'
import type { Business } from '../data/types'
import { worth } from '../data/worth'
import { Level, MoreCalcs } from './ToolsMore'
import { BusinessCard, Insights, Timers, ToolsInv, TruckFit, Visit } from './ToolsShop'
import Msg from '../ui/Msg'
import { done, fail, type Note } from '../ui/note'
import { readDraft, writeDraft } from '../ui/useDraft'
import { useWakeLock } from '../ui/useTilt'
import { loadImage } from '../ui/logo'
import { canShareFiles, downloadBlob, shareFile } from '../ui/share'
import LaserButton from '../ui/LaserButton'

type Tab = 'calc' | 'mas' | 'nivel' | 'visita' | 'tiempos' | 'herr' | 'negocio' | 'tarjeta' | 'camioneta' | 'conviene' | 'medidas' | 'montaje'
type Tool = { key: Tab; label: string; hint: string; icon: LucideIcon }
/** Las herramientas por momento del trabajo. La clave de cada una es su dirección: /herramientas/<clave>. */
const GROUPS: { title: string; color: string; tools: Tool[] }[] = [
  { title: 'Cortes y medidas', color: 'c-blue', tools: [
    { key: 'calc', label: 'Medidas de taller', hint: 'puertas y cajones', icon: Ruler },
    { key: 'mas', label: 'Más cálculos', hint: 'madera, closet, mezcla', icon: Calculator },
    { key: 'nivel', label: 'Nivel y ángulos', hint: 'con el teléfono', icon: DraftingCompass },
  ] },
  { title: 'En la visita', color: 'c-orange', tools: [
    { key: 'visita', label: 'Hoja de visita', hint: 'qué medir y revisar', icon: ClipboardList },
    { key: 'medidas', label: 'Foto con medidas', hint: 'marca la foto', icon: Camera },
    { key: 'montaje', label: 'Mueble en su casa', hint: 'así se vería', icon: Sofa },
  ] },
  { title: 'Taller', color: 'c-brown', tools: [
    { key: 'tiempos', label: 'Secado y pegado', hint: 'relojes que avisan', icon: Timer },
    { key: 'herr', label: 'Mis herramientas', hint: 'garantías y préstamos', icon: Hammer },
    { key: 'camioneta', label: '¿Cabe en la camioneta?', hint: 'viajes de entrega', icon: Truck },
  ] },
  { title: 'Negocio', color: 'c-green', tools: [
    { key: 'conviene', label: '¿Me conviene?', hint: 'antes de dar descuento', icon: Scale },
    { key: 'negocio', label: 'La app aprende', hint: 'horas y desperdicio', icon: Lightbulb },
    { key: 'tarjeta', label: 'Tarjeta QR', hint: 'para imprimir', icon: QrCode },
  ] },
]
const find = (key: string | undefined) => { for (const g of GROUPS) { const tool = g.tools.find((t) => t.key === key); if (tool) return { tool, color: g.color } } return undefined }
const num = (s: string) => parseFloat(s.replace(',', '.')) || 0

/** Herramientas del taller: el índice por grupos en /herramientas y cada herramienta en su propia dirección. */
export default function Tools({ business }: { business: Business }) {
  const { tab } = useParams()
  const open = find(tab)
  if (tab && !open) return <Navigate to="/herramientas" replace />
  return open ? <ToolPage business={business} tool={open.tool} /> : <ToolIndex business={business} />
}

function ToolIndex({ business }: { business: Business }) {
  const last = find(readDraft(business.id, 'pestana', ''))
  return (
    <>
      <h1>Herramientas</h1>
      {last && (
        <Link to={`/herramientas/${last.tool.key}`} className="card tool-last">
          <i className={`mod-ic ${last.color}`}><last.tool.icon aria-hidden strokeWidth={2.1} /></i>
          <span className="grow"><small className="muted">Seguir con</small><strong>{last.tool.label}</strong></span>
          <ChevronRight aria-hidden />
        </Link>
      )}
      <section className="card">
        {GROUPS.map((g) => (
          <div key={g.title} className="menu-group">
            <h3>{g.title}</h3>
            <div className="grid even">{g.tools.map((t) => <Link key={t.key} to={`/herramientas/${t.key}`} className="module"><i className={`mod-ic ${g.color}`}><t.icon aria-hidden strokeWidth={2.1} /></i><span>{t.label}<small>{t.hint}</small></span></Link>)}</div>
          </div>
        ))}
      </section>
    </>
  )
}

function ToolPage({ business, tool }: { business: Business; tool: Tool }) {
  const tab = tool.key
  // El índice ofrece arriba la última herramienta que abriste.
  useEffect(() => { writeDraft(business.id, 'pestana', tab) }, [business.id, tab])
  useWakeLock() // la pantalla no se apaga mientras usas las herramientas
  return (
    <>
      <section className="row-between">
        <Link to="/herramientas" className="back" aria-label="Volver a Herramientas"><ChevronLeft size={24} strokeWidth={2} aria-hidden /></Link>
        <h1 className="grow">{tool.label}</h1>
      </section>
      {tab === 'calc' && <><LaserButton /><Calc business={business} /></>}
      {tab === 'mas' && <MoreCalcs business={business} />}
      {tab === 'nivel' && <Level />}
      {tab === 'visita' && <Visit business={business} />}
      {tab === 'tiempos' && <Timers />}
      {tab === 'herr' && <ToolsInv business={business} />}
      {tab === 'negocio' && <Insights business={business} />}
      {tab === 'tarjeta' && <BusinessCard business={business} />}
      {tab === 'camioneta' && <TruckFit business={business} />}
      {tab === 'conviene' && <WorthIt business={business} />}
      {tab === 'medidas' && <MeasurePhoto business={business} />}
      {tab === 'montaje' && <Montage business={business} />}
    </>
  )
}

function Calc({ business }: { business: Business }) {
  const { cfg: cfg0 } = quoterSettings(business)
  const [espText, setEspText] = useState(String(cfg0.esp))
  // El grosor se puede cambiar aquí (MDF de 9 o 12, tablero de 18…) sin tocar el de «Mis costos».
  const cfg = { ...cfg0, esp: num(espText) > 0 ? num(espText) : cfg0.esp }
  const [d, setD] = useState({ ancho: '800', alto: '700', puertas: '2', luz: String(DOOR_GAPS.luz), junta: String(DOOR_GAPS.junta) })
  const [kind, setKind] = useState<DoorKind>('completa')
  // La puerta metida entre los laterales lleva la misma luz por todos lados; la de cubrir, la junta del estándar.
  const pickKind = (k: DoorKind) => { setKind(k); setD({ ...d, junta: k === 'interior' ? d.luz : String(DOOR_GAPS.junta) }) }
  const [c, setC] = useState({ ancho: '450', fondo: '520', alto: '180', holg: '12.7', atras: String(cfg.holgCajon ?? 20) })
  const door = calcDoor({ ancho: num(d.ancho), alto: num(d.alto), esp: cfg.esp, puertas: num(d.puertas) || 1, kind, luz: num(d.luz), junta: num(d.junta) })
  const drawer = calcDrawer({ ancho: num(c.ancho), fondo: num(c.fondo), altoFrente: num(c.alto), esp: cfg.esp, holgura: num(c.holg), atras: Math.max(0, num(c.atras)) })
  const inp = (v: string, on: (s: string) => void) => <input value={v} onChange={(e) => on(e.target.value)} inputMode="decimal" />
  const [sp, setSp] = useState({ total: '1800', n: '5' })
  const [ext, setExt] = useState(true)
  const spaces = calcSpaces({ total: num(sp.total), espacios: num(sp.n) || 1, esp: cfg.esp, exterior: ext })
  return (
    <>
      <section className="card form">
        <label>Grosor del tablero (mm)<input value={espText} onChange={(e) => setEspText(e.target.value)} inputMode="decimal" /></label>
        <div className="chips wrap" role="group" aria-label="Grosores comunes">{[3, 6, 9, 12, 15, 18].map((g) => <button key={g} type="button" className={`chip ${num(espText) === g ? 'on' : ''}`} aria-pressed={num(espText) === g} onClick={() => setEspText(String(g))}>{g} mm</button>)}</div>
        <small className="muted">Se usa en los tres cálculos de esta pantalla.</small>
      </section>
      <section className="card form">
        <h2><Calculator className="i-inline" aria-hidden /> Espacios iguales</h2>
        <p className="muted">Para repartir divisiones, repisas o torres. En mm, con tablero de {cfg.esp} mm.</p>
        <div className="two">
          <label>Medida total{inp(sp.total, (v) => setSp({ ...sp, total: v }))}</label>
          <label>Espacios{inp(sp.n, (v) => setSp({ ...sp, n: v }))}</label>
        </div>
        <label className="check"><input type="checkbox" checked={ext} onChange={(e) => setExt(e.target.checked)} /><span>La medida es por fuera (incluye los dos laterales)</span></label>
        {spaces.each > 0 ? (
          <>
            <div className="note-box"><small>Cada espacio mide</small><div className="result-big">{spaces.each} mm</div>{spaces.divisiones > 0 ? `Lleva ${spaces.divisiones} ${spaces.divisiones === 1 ? 'división' : 'divisiones'} de ${cfg.esp} mm.` : 'Sin divisiones.'}</div>
            {spaces.marks.length > 0 && <ul className="notes-list"><li>Marca dónde empieza cada división, midiendo desde {ext ? 'la orilla de afuera' : 'el lateral'}: <strong>{spaces.marks.join(', ')} mm</strong>.</li>{spaces.sobra > 0 && <li>Sobra {spaces.sobra} mm por el redondeo: déjalo en el último espacio.</li>}</ul>}
          </>
        ) : <p className="note-box bad">No caben tantos espacios en esa medida.</p>}
      </section>
      <section className="card form">
        <h2><Calculator className="i-inline" aria-hidden /> Puertas</h2>
        <p className="muted">Pon el hueco libre por dentro del mueble (de lateral a lateral y de base a techo), en mm. Tablero de {cfg.esp} mm.</p>
        <div className="two">
          <label>Ancho del hueco{inp(d.ancho, (v) => setD({ ...d, ancho: v }))}</label>
          <label>Alto del hueco{inp(d.alto, (v) => setD({ ...d, alto: v }))}</label>
          <label>Puertas{inp(d.puertas, (v) => setD({ ...d, puertas: v }))}</label>
          <label>Luz en las orillas (mm){inp(d.luz, (v) => setD({ ...d, luz: v }))}</label>
          {num(d.puertas) > 1 && <label>Entre puertas (mm){inp(d.junta, (v) => setD({ ...d, junta: v }))}</label>}
        </div>
        <label>Cómo va la puerta<select value={kind} onChange={(e) => pickKind(e.target.value as DoorKind)}>{(Object.keys(DOOR_KIND) as DoorKind[]).map((k) => <option key={k} value={k}>{DOOR_KIND[k].label}</option>)}</select></label>
        {!(num(d.ancho) > 0 && num(d.alto) > 0) ? <p className="note-box">Pon el ancho y el alto del hueco.</p> : door.w <= 0 || door.h <= 0 ? <p className="note-box bad">Con esas medidas no sale la puerta: revisa el hueco, las puertas y las luces.</p> : (
          <>
            <div className="note-box"><small>Corta {Math.max(1, Math.round(num(d.puertas)))} {num(d.puertas) > 1 ? 'puertas' : 'puerta'} de</small><div className="result-big">{door.w} × {door.h} mm</div>{door.hinge} · {door.hinges} bisagras por puerta, a {door.positions.join(', ')} mm desde arriba.</div>
            <ul className="notes-list">{door.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </>
        )}
      </section>
      <section className="card form">
        <h2><Calculator className="i-inline" aria-hidden /> Cajón</h2>
        <div className="two">
          <label>Ancho del hueco{inp(c.ancho, (v) => setC({ ...c, ancho: v }))}</label>
          <label>Fondo libre{inp(c.fondo, (v) => setC({ ...c, fondo: v }))}</label>
          <label>Alto de la tapa{inp(c.alto, (v) => setC({ ...c, alto: v }))}</label>
          <label>Holgura de corredera por lado{inp(c.holg, (v) => setC({ ...c, holg: v }))}</label>
          <label>Libre atrás del cajón{inp(c.atras, (v) => setC({ ...c, atras: v }))}</label>
        </div>
        {!(num(c.ancho) > 0 && num(c.fondo) > 0 && num(c.alto) > 0) ? <p className="note-box">Pon el ancho, el fondo y el alto de la tapa.</p> : drawer.pieces.some((p) => !(p.l > 0 && p.a > 0)) ? <p className="note-box bad">Con esas medidas no sale el cajón: revisa el hueco y las holguras.</p> : (
          <>
            <table className="cut-table">
              <thead><tr><th>Pieza</th><th>Cant.</th><th>Medida (mm)</th><th>Cantos</th></tr></thead>
              <tbody>{drawer.pieces.map((p) => <tr key={p.n}><td>{p.n}</td><td>{p.q}</td><td>{p.l} × {p.a}</td><td>{p.mdf ? '—' : edgeText(p.e) || '—'}</td></tr>)}</tbody>
            </table>
            <ul className="notes-list">{drawer.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </>
        )}
      </section>
    </>
  )
}

function WorthIt({ business }: { business: Business }) {
  const money = (x: number) => formatMoney(x, business.currency)
  const quotes = useLiveQuery(async () => (await listQuotes(business.id)).filter((q) => q.quoter && (q.status === 'pending' || q.status === 'accepted')).slice(0, 40), [business.id])
  const jobs = useLiveQuery(() => listJobs(business.id), [business.id])
  const [pick, setPick] = useState('')
  const [offer, setOffer] = useState('')
  const [material, setMaterial] = useState('')
  const [hours, setHours] = useState('')
  const [tax, setTax] = useState(false)
  const [asked, setAsked] = useState(0)
  const [today] = useState(() => dayKey(Date.now(), business.timezone))

  function choose(id: string) {
    setPick(id)
    const q = quotes?.find((x) => x.id === id)
    if (!q?.quoter) return
    const { cfg, types, mats, over } = quoterSettings(business)
    let r
    try { r = calcQuote(cfg, types, q.quoter as unknown as QuoterForm, mats, over) } catch { r = undefined }
    setMaterial(r ? (r.materialCents / 100).toFixed(0) : '')
    setHours(r ? String(Math.round(r.hours * 10) / 10) : '')
    setTax(q.taxRate > 0)
    setAsked(q.totalCents)
  }
  const w = useMemo(() => (jobs && parseMoney(offer) ? worth(business, jobs, today, { offeredCents: parseMoney(offer) ?? 0, materialCents: parseMoney(material) ?? 0, hours: num(hours), withTax: tax }) : undefined), [business, jobs, today, offer, material, hours, tax])
  return (
    <section className="card form tool-card">
      <p className="muted">Pon lo que el cliente quiere pagar. Si ya lo cotizaste, elígelo y se llenan solos el material y las horas.</p>
      {quotes && quotes.length > 0 && <label>Cotización<select value={pick} onChange={(e) => choose(e.target.value)}><option value="">Escribir a mano</option>{quotes.map((q) => <option key={q.id} value={q.id}>#{q.number} · {q.title} · {money(q.totalCents)}</option>)}</select></label>}
      <label>Lo que ofrece pagar ($)<input value={offer} onChange={(e) => setOffer(e.target.value)} inputMode="decimal" placeholder="Ej. 18000" /></label>
      <div className="two">
        <label>Material ($)<input value={material} onChange={(e) => setMaterial(e.target.value)} inputMode="decimal" placeholder="0" /></label>
        <label>Horas de trabajo<input value={hours} onChange={(e) => setHours(e.target.value)} inputMode="decimal" placeholder="0" /></label>
      </div>
      <label className="check"><input type="checkbox" checked={tax} onChange={(e) => setTax(e.target.checked)} /><span>El precio lleva IVA</span></label>
      {w && (
        <>
          <p className={`note-box ${w.verdict === 'mal' ? 'bad' : ''}`}>
            <strong>{w.verdict === 'bien' ? 'Sí conviene.' : w.verdict === 'justo' ? 'Sale, pero sin tu ganancia normal.' : 'No conviene: pierdes.'}</strong>{' '}
            Después del material y los gastos del taller te quedan {money(w.leftCents)}{num(hours) > 0 && <>, o sea <strong>{money(w.perHourCents)} por hora</strong> (tú te pagas {money(w.wageHourCents)})</>}.
          </p>
          <ul className="moves">
            <li><span>Lo mínimo que puedes aceptar</span><strong>{money(w.minCents)}</strong></li>
            <li><span>Con tu ganancia normal</span><strong>{money(w.idealCents)}</strong></li>
            {asked > 0 && <li><span>Lo que cotizaste</span><span>{money(asked)} ({Math.round(((parseMoney(offer) ?? 0) / asked - 1) * 100)} %)</span></li>}
            <li><span>Podrías entregarlo</span><span>{formatDayLong(w.delivery)}</span></li>
          </ul>
          <small className="muted">Tienes {w.backlogDays} días de trabajo en el taller antes de este. {w.verdict !== 'bien' && 'Si quieres bajarle, mejor quita algo (herraje, cajones, LED) en vez de regalar tus horas.'}</small>
        </>
      )}
    </section>
  )
}

type Line = { x1: number; y1: number; x2: number; y2: number; text: string }

/** Foto del espacio con las medidas marcadas encima: arrastras para trazar la línea y escribes cuánto mide. */
function MeasurePhoto({ business }: { business: Business }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [img, setImg] = useState<HTMLImageElement>()
  const [lines, setLines] = useState<Line[]>([])
  const [draft, setDraft] = useState<Line>()
  const [ask, setAsk] = useState<Line>()
  const [text, setText] = useState('')
  const [msg, setMsg] = useState<Note>()
  const [quoteId, setQuoteId] = useState('')
  const quotes = useLiveQuery(async () => (await listQuotes(business.id)).filter((q) => q.status === 'pending' || q.status === 'accepted').slice(0, 40), [business.id])

  useEffect(() => {
    const c = canvas.current
    if (!c || !img) return
    const k = Math.min(1, 1400 / Math.max(img.width, img.height))
    c.width = Math.round(img.width * k)
    c.height = Math.round(img.height * k)
    const ctx = c.getContext('2d')!
    ctx.drawImage(img, 0, 0, c.width, c.height)
    const u = Math.max(2, c.width / 260)
    for (const l of [...lines, ...(draft ? [draft] : [])]) {
      const [x1, y1, x2, y2] = [l.x1 * c.width, l.y1 * c.height, l.x2 * c.width, l.y2 * c.height]
      ctx.lineCap = 'round'
      for (const [color, wd] of [['#000', u * 2.2], ['#ffd23f', u]] as const) {
        ctx.strokeStyle = color; ctx.lineWidth = wd
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke()
        const a = Math.atan2(y2 - y1, x2 - x1) + Math.PI / 2
        for (const [x, y] of [[x1, y1], [x2, y2]]) { ctx.beginPath(); ctx.moveTo(x - Math.cos(a) * u * 4, y - Math.sin(a) * u * 4); ctx.lineTo(x + Math.cos(a) * u * 4, y + Math.sin(a) * u * 4); ctx.stroke() }
      }
      if (l.text) {
        ctx.font = `700 ${u * 9}px system-ui, sans-serif`
        const tw = ctx.measureText(l.text).width
        const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2]
        ctx.fillStyle = 'rgba(0,0,0,.78)'
        ctx.fillRect(mx - tw / 2 - u * 3, my - u * 7, tw + u * 6, u * 13)
        ctx.fillStyle = '#ffd23f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText(l.text, mx, my)
      }
    }
  }, [img, lines, draft])

  const pos = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) } }
  const out = () => new Promise<Blob | null>((ok) => canvas.current!.toBlob(ok, 'image/jpeg', 0.85))
  async function send() {
    const b = await out()
    if (!b) return
    const f = new File([b], 'medidas.jpg', { type: 'image/jpeg' })
    if (canShareFiles()) await shareFile(f, 'Medidas', 'Medidas del espacio').catch(() => downloadBlob(b, f.name))
    else await downloadBlob(b, f.name)
  }
  async function saveToQuote() {
    const c = canvas.current!
    const k = Math.min(1, 900 / Math.max(c.width, c.height))
    const small = document.createElement('canvas')
    small.width = Math.round(c.width * k); small.height = Math.round(c.height * k)
    small.getContext('2d')!.drawImage(c, 0, 0, small.width, small.height)
    await addMeasurePhoto(quoteId, small.toDataURL('image/jpeg', 0.7)).then(() => setMsg(done('Guardada en la cotización.')), (e) => setMsg(fail(e, 'guardar en la cotización')))
  }

  return (
    <section className="card form tool-card">
      <p className="muted">Toma la foto del espacio, arrastra el dedo de un punto a otro y escribe cuánto mide.</p>
      <label className="btn ghost photo-add"><Camera className="i-inline" aria-hidden /> {img ? 'Cambiar foto' : 'Tomar o elegir foto'}
        <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void loadImage(URL.createObjectURL(f)).then((i) => { setImg(i); setLines([]); setMsg(undefined) }) }} />
      </label>
      {img && (
        <>
          <div className="measure-stage">
            <canvas ref={canvas}
              onPointerDown={(e) => { if (ask) return; e.currentTarget.setPointerCapture(e.pointerId); const p = pos(e); setDraft({ x1: p.x, y1: p.y, x2: p.x, y2: p.y, text: '' }) }}
              onPointerMove={(e) => { if (draft) { const p = pos(e); setDraft({ ...draft, x2: p.x, y2: p.y }) } }}
              onPointerUp={() => { if (draft && Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) > 0.04) { setAsk(draft); setText('') } setDraft(undefined) }} />
          </div>
          {ask && (
            <div className="fav-row">
              <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Ej. 2.40 m" aria-label="Medida" onKeyDown={(e) => { if (e.key === 'Enter') { setLines([...lines, { ...ask, text: text.trim() }]); setAsk(undefined) } }} />
              <button type="button" className="btn primary small" onClick={() => { setLines([...lines, { ...ask, text: text.trim() }]); setAsk(undefined) }}>Poner</button>
              <button type="button" className="btn ghost small" onClick={() => setAsk(undefined)}>Cancelar</button>
            </div>
          )}
          <div className="quick">
            <button type="button" className="btn ghost" disabled={!lines.length} onClick={() => setLines(lines.slice(0, -1))}><Undo2 size={16} aria-hidden /> Deshacer</button>
            <button type="button" className="btn primary" onClick={() => void send()}>Mandar o guardar</button>
          </div>
          {quotes && quotes.length > 0 && (
            <div className="fav-row">
              <select aria-label="Cotización" value={quoteId} onChange={(e) => setQuoteId(e.target.value)}><option value="">Guardar en una cotización…</option>{quotes.map((q) => <option key={q.id} value={q.id}>#{q.number} · {q.title}</option>)}</select>
              <button type="button" className="btn ghost small" disabled={!quoteId} onClick={() => void saveToQuote()}>Guardar</button>
            </div>
          )}
          <small className="muted">En cada cotización caben {MAX_MEASURE_PHOTOS} fotos con medidas; se ven en su detalle y en la obra.</small>
        </>
      )}
      <Msg note={msg} />
    </section>
  )
}

const COLORS: Record<string, [string, string, string]> = { Blanco: ['#f4f4f1', '#d6d6d1', '#ffffff'], Nogal: ['#8a5a36', '#6d4527', '#a06c45'], Roble: ['#c49a6c', '#a87f54', '#d6b085'], Negro: ['#2b2b2b', '#1a1a1a', '#3a3a3a'], Gris: ['#9a9c9e', '#7e8082', '#b2b4b6'], Tzalam: ['#a9825d', '#8d6a49', '#bf9873'] }

/** Fotomontaje: el mueble (con sus medidas, color, puertas y cajones) encima de la foto del espacio del cliente. */
function Montage({ business }: { business: Business }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [img, setImg] = useState<HTMLImageElement>()
  const [m, setM] = useState({ w: '240', h: '240', d: '60', doors: '4', drawers: '0' })
  const [color, setColor] = useState('Blanco')
  const [view, setView] = useState({ x: 0.5, y: 0.82, scale: 0.6, skew: 0.35, flip: false })
  const drag = useRef<{ x: number; y: number } | undefined>(undefined)

  useEffect(() => {
    const c = canvas.current
    if (!c || !img) return
    const k = Math.min(1, 1400 / Math.max(img.width, img.height))
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
    const ctx = c.getContext('2d')!
    ctx.drawImage(img, 0, 0, c.width, c.height)
    const W = Math.max(10, num(m.w)), H = Math.max(10, num(m.h)), D = Math.max(5, num(m.d))
    const s = (c.width * view.scale) / (W + D * view.skew)
    const w = W * s, h = H * s, dx = D * s * view.skew * (view.flip ? -1 : 1), dy = D * s * view.skew * 0.55
    const x0 = view.x * c.width - w / 2, y1 = view.y * c.height, y0 = y1 - h
    const [face, side, top] = COLORS[color]
    const line = color === 'Negro' ? 'rgba(255,255,255,.25)' : 'rgba(0,0,0,.35)'
    const poly = (pts: number[][], fill: string) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = line; ctx.lineWidth = Math.max(1, c.width / 700); ctx.stroke() }
    // Sombra en el piso.
    ctx.save(); ctx.filter = `blur(${Math.max(4, c.width / 90)}px)`; ctx.fillStyle = 'rgba(0,0,0,.35)'
    ctx.beginPath(); ctx.ellipse(x0 + w / 2 + dx / 2, y1 + dy * 0.2, w * 0.56, Math.max(6, dy * 0.9), 0, 0, Math.PI * 2); ctx.fill(); ctx.restore()
    const edge = view.flip ? x0 : x0 + w
    poly([[x0, y0], [x0 + dx, y0 - dy], [x0 + w + dx, y0 - dy], [x0 + w, y0]], top)
    poly([[edge, y0], [edge + dx, y0 - dy], [edge + dx, y1 - dy], [edge, y1]], side)
    poly([[x0, y0], [x0 + w, y0], [x0 + w, y1], [x0, y1]], face)
    const doors = Math.max(0, Math.round(num(m.doors))), drawers = Math.max(0, Math.round(num(m.drawers)))
    const pad = Math.max(1.5, w / 160)
    const dw = drawers && doors ? w / 3 : drawers ? w : 0
    ctx.fillStyle = line
    for (let i = 0; i < drawers; i++) { const y = y0 + pad + (i * (h - pad)) / drawers, hh = (h - pad) / drawers - pad; ctx.strokeRect(x0 + pad, y, dw - pad * 2, hh); ctx.fillRect(x0 + dw / 2 - dw / 8, y + hh * 0.2, dw / 4, Math.max(2, h / 200)) }
    for (let i = 0; i < doors; i++) { const ww = (w - dw - pad) / doors - pad, x = x0 + dw + pad + (i * (w - dw - pad)) / doors; ctx.strokeRect(x, y0 + pad, ww, h - pad * 2); ctx.fillRect(i % 2 ? x + ww * 0.08 : x + ww * 0.9, y0 + h / 2 - h / 16, Math.max(2, w / 220), h / 8) }
  }, [img, m, color, view])

  const set = (k: keyof typeof m) => (e: React.ChangeEvent<HTMLInputElement>) => setM({ ...m, [k]: e.target.value })
  async function send() {
    const b = await new Promise<Blob | null>((ok) => canvas.current!.toBlob(ok, 'image/jpeg', 0.88))
    if (!b) return
    const f = new File([b], 'asi-se-veria.jpg', { type: 'image/jpeg' })
    if (canShareFiles()) await shareFile(f, 'Así se vería', `Así se vería tu mueble · ${business.name}`).catch(() => downloadBlob(b, f.name))
    else await downloadBlob(b, f.name)
  }
  return (
    <section className="card form tool-card">
      <p className="muted">Toma la foto del espacio, pon las medidas y acomoda el mueble con el dedo. Es un montaje para que el cliente se dé una idea, no una foto real.</p>
      <label className="btn ghost photo-add"><Camera className="i-inline" aria-hidden /> {img ? 'Cambiar foto' : 'Tomar o elegir foto'}
        <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void loadImage(URL.createObjectURL(f)).then(setImg) }} />
      </label>
      {img && (
        <>
          <div className="measure-stage">
            <canvas ref={canvas}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY } }}
              onPointerMove={(e) => { if (!drag.current) return; const r = e.currentTarget.getBoundingClientRect(); const nx = (e.clientX - drag.current.x) / r.width, ny = (e.clientY - drag.current.y) / r.height; drag.current = { x: e.clientX, y: e.clientY }; setView((v) => ({ ...v, x: Math.min(1.2, Math.max(-0.2, v.x + nx)), y: Math.min(1.2, Math.max(0, v.y + ny)) })) }}
              onPointerUp={() => { drag.current = undefined }} />
          </div>
          <label>Tamaño<input type="range" min="0.1" max="1.2" step="0.01" value={view.scale} onChange={(e) => setView({ ...view, scale: +e.target.value })} /></label>
          <label>Ángulo<input type="range" min="0" max="0.8" step="0.01" value={view.skew} onChange={(e) => setView({ ...view, skew: +e.target.value })} /></label>
          <div className="two">
            <label>Ancho (cm)<input value={m.w} onChange={set('w')} inputMode="decimal" /></label>
            <label>Alto (cm)<input value={m.h} onChange={set('h')} inputMode="decimal" /></label>
            <label>Fondo (cm)<input value={m.d} onChange={set('d')} inputMode="decimal" /></label>
            <label>Puertas<input value={m.doors} onChange={set('doors')} inputMode="numeric" /></label>
            <label>Cajones<input value={m.drawers} onChange={set('drawers')} inputMode="numeric" /></label>
          </div>
          <div className="chips wrap" role="group" aria-label="Color">{Object.keys(COLORS).map((k) => <button key={k} type="button" className={`chip ${color === k ? 'on' : ''}`} aria-pressed={color === k} onClick={() => setColor(k)}><span className="swatch" style={{ background: COLORS[k][0] }} />{k}</button>)}</div>
          <div className="quick">
            <button type="button" className="btn ghost" onClick={() => setView({ ...view, flip: !view.flip })}>Girar</button>
            <button type="button" className="btn primary" onClick={() => void send()}>Mandar imagen</button>
          </div>
        </>
      )}
      <Link to="/cotizador" className="btn ghost small">Ir al Cotizador</Link>
    </section>
  )
}
