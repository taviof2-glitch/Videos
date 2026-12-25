import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Lock, Mic, Scissors, X } from 'lucide-react'
import type { JobItem } from '../data/jobs'
import type { Business } from '../data/types'
import { updateJob } from '../data/jobs'
import { hojasTexto } from '../data/bases'
import { cutPlan, cutText, drillPlans, jobSketchCut, measurePlan, type Corte, type MeasurePlan, setPieceState, setPieceStates, shopData, stateOf, tipoDeHoja, voiceCommand, type CutSheet, type CutStep, type DrillPlan, type ShopData } from '../data/workshop'
import SheetMap from './SheetMap'
import { downloadBlob } from './share'
import { micOpen } from './speech'
import JobOffcuts from './JobOffcuts'
import SobrantesAviso from './SobrantesAviso'
import { sobrasText, type SobraAviso } from '../data/avisoSobrantes'
import { explicar } from './forms'
import { useOverlay } from './useOverlay'

type Filter = 'faltan' | 'hechas' | 'todas'

/** Qué lleva una pieza además del corte: canto y perforaciones, en una línea. */
function carries(edges: string, holes: number, note?: string): string {
  const out = [edges === 'Fondo 3 mm' ? 'Fondo de 3 mm, sin canto' : edges === 'Sin canto' ? 'Sin canto' : `Canto: ${edges}`]
  if (holes) out.push(`${holes} ${holes === 1 ? 'perforación' : 'perforaciones'}`)
  if (note) out.push(note)
  return out.join(' · ')
}

/** Dónde va la pieza en la hoja y cómo se perfora. */
function detail(s: CutStep, d: DrillPlan | undefined, offcut: boolean) {
  return (
    <>
      <p>Va {s.w === s.l ? 'a lo largo' : 'atravesada'} en {offcut ? 'el retazo' : 'la hoja'}, a {Math.round(s.x)} mm de la orilla izquierda y {Math.round(s.y)} mm de arriba (dorada en el dibujo).</p>
      {d?.notes.length ? <ul>{d.notes.map((n) => <li key={n}>{n}</li>)}</ul> : <p className="empty-line">Sin perforaciones especiales.</p>}
    </>
  )
}

const mm = (n: number) => Math.round(n)

/** Cómo se llama la hoja en pantalla: «Tablero · hoja 2» o «Retazo 60 × 40 cm». */
export const sheetName = (s: CutSheet) => (s.offcut ? `Retazo ${Math.round(s.l) / 10} × ${Math.round(s.a) / 10} cm · ${tipoDeHoja(s)}` : `${tipoDeHoja(s)} · hoja ${s.index}`)
type Rec = { start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; lang: string; continuous: boolean }
const recognizer = () => { const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }; return w.SpeechRecognition ?? w.webkitSpeechRecognition }

/** Dónde se quedó en la hoja. Es una comodidad de este teléfono: el avance de verdad son las piezas marcadas. */
const lugarKey = (id: string) => `houselite.corte.${id}`
const huella = (s: CutSheet) => (s.saw ?? []).map((c) => `${c.guia}:${c.nos.join(',')}`).join('|')
function leeLugar(id: string, sheet: CutSheet): number {
  try { const v = JSON.parse(localStorage.getItem(lugarKey(id)) ?? 'null') as { h?: string; n?: number } | null; return v?.h === huella(sheet) ? v.n ?? 0 : 0 } catch { return 0 }
}
function guardaLugar(id: string, sheet: CutSheet, n: number) { try { localStorage.setItem(lugarKey(id), JSON.stringify({ h: huella(sheet), n })) } catch { /* sin memoria: se calcula con las marcas */ } }

/** En qué corte seguir una hoja: después del último que ya dejó piezas terminadas. */
function sigue(id: string, sheet: CutSheet, isCut: (no: number) => boolean): number {
  const saw = sheet.saw ?? [], falta = saw.findIndex((c) => c.salen.some((no) => !isCut(no)))
  if (falta < 0) return 0
  let n = falta
  while (n > 0 && !saw[n - 1].salen.length) n--
  return Math.max(n, Math.min(falta, leeLugar(id, sheet)))
}

/** Qué se hace en este corte, sin palabras de más. */
function dice(c: Corte, fmt: (mm: number) => string, unidad: string): string {
  if (c.tipo === 'refila') return c.guia > 0 ? 'Quítale esto a cada una de las 4 orillas de la hoja, para que quede derecha.' : c.texto
  const t = c.trozo, v = c.sentido === 'ancho', corta = c.tipo === 'ajuste' ? 'rebaja la orilla' : v ? 'corta atravesado' : 'corta a lo largo'
  return `${c.circular ? 'Con la sierra circular' : 'En la sierra de mesa'}: toma el pedazo de ${fmt(mm(t.w))} × ${fmt(mm(t.h))} ${unidad} y ${corta}, por la línea roja.`
}

/**
 * Cortes guiados a pantalla completa: uno por uno, desde el refilado, con la medida de la guía en grande. «Listo» marca las
 * piezas que salen con ese corte. Todo cabe en un teléfono sin deslizar.
 */
export function CortesGuiados({ item, data, ...o }: { item: JobItem; data: ShopData; sheets: CutSheet[]; /** Hoja con la que se abre. */ start?: number; onClose: () => void }) {
  return <PasoAPaso {...o} id={item.id} isCut={(no) => stateOf(item.job, no) >= 1} marca={(nos, ya) => setPieceStates(item.id, nos, ya ? 1 : 0, data)} fin="Ya puedes pasar la obra a armado." />
}
type Guiado = {
  /** De qué obra o despiece son, para acordarse del corte en que se quedó. */ id: string
  sheets: CutSheet[]; start?: number; onClose: () => void
  isCut: (no: number) => boolean
  /** Marca (o desmarca) esas piezas; dice qué pasó con los retazos. */ marca: (nos: number[], ya: boolean) => Promise<SobraAviso | undefined>
  /** Qué sigue cuando ya se cortó todo. */ fin: string
  /** En un despiece suelto las piezas no llevan número de etiqueta: se conocen por su letra. */ suelto?: boolean
  fmt?: (mm: number) => string; unidad?: string
}
/** Lo mismo para una obra que para un despiece suelto: cada quien dice cómo se marcan sus piezas. */
export function PasoAPaso({ id, sheets, start, onClose, isCut, marca, fin: alFinal, suelto, fmt = String, unidad = 'mm' }: Guiado) {
  const [at, setAt] = useState(() => {
    const s = start ?? Math.max(0, sheets.findIndex((x) => x.steps.some((p) => !isCut(p.no))))
    return { s, n: sheets[s] ? sigue(id, sheets[s], isCut) : 0 }
  })
  const [undo, setUndo] = useState<{ nos: number[]; at: typeof at; /** Lo que pasó con los retazos al marcarlas. */ sobra?: SobraAviso }>()
  const [fin, setFin] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [voice, setVoice] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useOverlay(true, onClose, box)
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(undefined), 6000); return () => clearTimeout(t) }, [undo])
  const sheet = sheets[Math.min(at.s, sheets.length - 1)], saw = sheet?.saw ?? [], n = Math.min(at.n, Math.max(0, saw.length - 1)), c = saw[n]
  const go = (s: number, k: number) => { setFin(false); setAt({ s, n: k }); if (sheets[s]) guardaLugar(id, sheets[s], k) }
  const back = () => { if (n > 0) go(at.s, n - 1); else if (at.s > 0) go(at.s - 1, Math.max(0, (sheets[at.s - 1].saw?.length ?? 1) - 1)) }
  const next = (hechas: number[] = []) => {
    if (n < saw.length - 1) return go(at.s, n + 1)
    const ya = (no: number) => isCut(no) || hechas.includes(no)
    const libre = (s: CutSheet) => s.steps.some((p) => !ya(p.no))
    const after = sheets.findIndex((s, i) => i > at.s && libre(s)), otra = after >= 0 ? after : sheets.findIndex(libre)
    if (otra < 0) return setFin(true)
    go(otra, sigue(id, sheets[otra], ya))
  }
  const listo = async () => {
    if (!c || busy) return
    const nos = c.salen.filter((no) => !isCut(no))
    setBusy(true); setErr('')
    try {
      const sobra = await marca(nos, true)
      setUndo(nos.length ? { nos, at, sobra } : undefined)
      next(nos)
    } catch (e) { setErr(explicar(e, 'guardar el corte')) } finally { setBusy(false) }
  }
  const deshacer = async () => {
    if (!undo) return
    try { await marca(undo.nos, false); go(undo.at.s, undo.at.n); setUndo(undefined) } catch (e) { setErr(explicar(e, 'deshacer')) }
  }
  const cmds = useRef({ listo, back })
  useEffect(() => { cmds.current = { listo, back } })
  useEffect(() => {
    const Ctor = voice ? recognizer() : undefined
    if (!Ctor) return
    const r = new Ctor()
    r.lang = 'es-MX'
    r.continuous = true
    let alive = true
    micOpen(true)
    r.onresult = (e) => { const cmd = voiceCommand(e.results[e.results.length - 1]?.[0]?.transcript ?? ''); if (cmd === 'listo') void cmds.current.listo(); else if (cmd === 'atras') cmds.current.back() }
    r.onend = () => { if (alive) try { r.start() } catch { /* ya estaba escuchando */ } }
    try { r.start() } catch { /* sin micrófono */ }
    return () => { alive = false; micOpen(false); r.onend = null; try { r.stop() } catch { /* nada */ } }
  }, [voice])
  if (!sheet || !c) return null
  const salen = c.salen.map((no) => sheet.steps.find((s) => s.no === no)!).filter(Boolean)
  const ya = c.salen.length > 0 && c.salen.every(isCut)
  const total = sheets.reduce((t, s) => t + s.steps.length, 0), made = sheets.reduce((t, s) => t + s.steps.filter((p) => isCut(p.no)).length, 0)
  return (
    <div className="guiado" role="dialog" aria-modal="true" aria-label="Cortar paso a paso" ref={box} tabIndex={-1}>
      <header>
        <div><strong>{sheetName(sheet)}</strong><small>{fin ? `${made} de ${total} piezas` : `Corte ${n + 1} de ${saw.length} · ${made} de ${total} piezas`}</small></div>
        {recognizer() && <button type="button" className={`icon-btn ${voice ? 'on' : ''}`} aria-pressed={voice} aria-label="Manos libres: di «listo» o «atrás»" onClick={() => setVoice(!voice)}><Mic aria-hidden /></button>}
        <button type="button" className="icon-btn" aria-label="Cerrar" onClick={onClose}><X aria-hidden /></button>
      </header>
      <div className="wm-bar" aria-hidden><i style={{ width: `${total ? (made / total) * 100 : 0}%` }} /></div>
      {fin ? (
        <div className="guiado-fin"><Check aria-hidden /><strong>Todo cortado</strong><p>{alFinal}</p></div>
      ) : (
        <>
          <div className="guiado-map"><SheetMap sheet={sheet} corte={c} done={isCut} /></div>
          <div className="guiado-guia" aria-live="polite">
            <small>{c.guia <= 0 ? 'Esta hoja' : c.tipo === 'refila' ? 'Refila las 4 orillas' : c.misma ? 'La guía se queda en' : c.circular ? 'Mide desde la orilla azul' : 'Pon la guía a'}</small>
            <div className="cut-size">{c.guia > 0 ? <>{fmt(c.guia)} <small>{unidad}</small></> : 'Completa'}</div>
            <p>{dice(c, fmt, unidad)}</p>
          </div>
          <div className="guiado-sale">
            {salen.length ? <>
              <small>{ya ? 'Ya cortadas' : salen.length === 1 ? 'Con este corte sale' : `Con este corte salen ${salen.length}`}</small>
              <ul>{salen.map((s) => <li key={s.no}><strong className="piece-code">{s.code}</strong><span>{s.name}<small>{!suelto && `#${s.no} · `}{s.edges === 'Sin canto' || s.edges === 'Fondo 3 mm' ? s.edges : `Canto: ${s.edges}`}</small></span><b>{fmt(s.l)} × {fmt(s.a)}</b></li>)}</ul>
            </> : <small>Todavía no sale ninguna pieza: el pedazo se sigue cortando.</small>}
          </div>
        </>
      )}
      {err && <p className="error" role="alert">{err}</p>}
      {/* Un solo aviso con un solo «Deshacer»: al quitar la marca también salen los retazos que dejó esa hoja. */}
      {fin ? <SobrantesAviso dentro /> : !undo && <SobrantesAviso dentro sinGuardar />}
      {undo && !fin && <p className="notice ok cut-undo" role="status"><span>Marcada{undo.nos.length > 1 ? 's' : ''} {suelto ? [...new Set(undo.nos.map((x) => sheets.flatMap((s) => s.steps).find((s) => s.no === x)?.code))].join(', ') : undo.nos.map((x) => `#${x}`).join(', ')}{undo.sobra && `. ${sobrasText(undo.sobra)}`}</span><button type="button" className="btn ghost small" onClick={() => void deshacer()}>Deshacer</button></p>}
      <footer>
        {fin ? <button type="button" className="btn primary big-btn" onClick={onClose}>Terminar</button> : <>
          <button type="button" className="btn ghost" aria-label="Corte anterior" disabled={at.s === 0 && n === 0} onClick={back}><ChevronLeft aria-hidden /></button>
          <button type="button" className="btn primary big-btn" disabled={busy} onClick={() => void listo()}><Check size={20} aria-hidden /> {ya ? 'Siguiente' : 'Listo'}</button>
          <button type="button" className="btn ghost" aria-label="Saltar este corte" onClick={() => next()}><ChevronRight aria-hidden /></button>
        </>}
      </footer>
    </div>
  )
}

/** El botón grande para cortar paso a paso, y su pantalla. */
export function EmpezarCorte({ item, data, sheets }: { item: JobItem; data: ShopData; sheets: CutSheet[] }) {
  const [open, setOpen] = useState(false)
  const nos = sheets.flatMap((s) => s.steps.map((p) => p.no)), made = nos.filter((no) => stateOf(item.job, no) >= 1).length
  if (!nos.length || (made === nos.length && !open)) return null
  return (
    <>
      <button type="button" className="btn primary big-btn guiado-abre" onClick={() => setOpen(true)}><Scissors size={20} aria-hidden /> {made ? 'Seguir cortando' : 'Empezar a cortar'}</button>
      {open && <CortesGuiados item={item} data={data} sheets={sheets} onClose={() => setOpen(false)} />}
    </>
  )
}

/** Letrero de una hoja que ya se empezó: lo que se cambie después no la mueve. */
export const HojaFija = ({ toda }: { toda: boolean }) => <small className="hoja-fija"><Lock size={14} aria-hidden /> {toda ? 'Ya está cortada' : 'Ya se empezó'}: esta hoja no se mueve</small>

/** Todo el trabajo por medida de guía: se pone la guía una vez y se corta todo lo que lleve esa medida. */
function MeasureOrder({ plan }: { plan: MeasurePlan }) {
  if (!plan.groups.length && !plan.sectioning.length) return null
  return (
    <section className="wm-sheet wm-medida" aria-label={`Cortes por medida · ${plan.kind}`}>
      <h3>{plan.kind === 'Tablero' ? 'Cortes por medida' : 'Fondos de 3 mm por medida'}</h3>
      {plan.sectioning.length > 0 && <>
        <h4>1. Seccionar con la sierra circular</h4>
        {plan.sectioning.map((s) => (
          <div key={s.title}>{plan.sectioning.length > 1 && <strong>{s.title}</strong>}<ol className="wm-order s1">{s.cuts.map((c, n) => <li key={n}>{cutText(c)}</li>)}</ol></div>
        ))}
      </>}
      <h4>{plan.sectioning.length ? '2. ' : ''}En la sierra de mesa: {plan.groups.length} {plan.groups.length === 1 ? 'medida' : 'medidas'} de guía</h4>
      <small className="muted">Pon la guía en la medida y corta todo lo de esa medida, de todas las hojas, antes de moverla. De cada pedazo saca las tiras en el orden que quieras; lo último que queda ya no se corta.</small>
      <ol className="wm-medidas">
        {plan.groups.map((g, n) => (
          <li key={n}>
            <div className="wm-guia"><b>Guía a {g.m} mm</b><small>{g.cuts} {g.cuts === 1 ? 'corte' : 'cortes'}</small></div>
            <ul>{g.items.map((it) => <li key={it.text}>{it.count > 1 && <b>{it.count} × </b>}{it.text} <small className="muted">({[...new Set(it.nos)].sort((a, b) => a - b).map((x) => `#${x}`).join(', ')})</small></li>)}</ul>
          </li>
        ))}
      </ol>
      {plan.missing.length > 0 && <small className="muted">{plan.missing.join(', ')}: no sale con cortes de orilla a orilla; su orden está abajo, en su hoja.</small>}
    </section>
  )
}

/** El orden de los cortes: primero seccionar con la sierra circular y luego cada sección en la sierra de mesa. */
function CutOrder({ sheet }: { sheet: CutSheet }) {
  const no = new Map(sheet.cuts.map((c, n) => [c, n + 1]))
  const first = sheet.cuts.filter((c) => c.stage === 1)
  if (!first.length) return <ol className="wm-order" aria-label="Orden de los cortes">{sheet.cuts.map((c, n) => <li key={n}>{cutText(c)}</li>)}</ol>
  return (
    <div className="wm-seccion" aria-label="Orden de los cortes">
      <h4>1. Seccionar con la sierra circular</h4>
      <ol className="wm-order s1">{first.map((c, n) => <li key={n}>{cutText(c)}</li>)}</ol>
      <small className="muted">Quedan {sheet.sections.length} {sheet.sections.length === 1 ? 'sección' : 'secciones'}: {sheet.sections.map((s) => `${s.label} (${mm(s.w)} × ${mm(s.h)} mm)`).join(', ')}. Lo demás es sobrante.</small>
      <h4>2. En la sierra de mesa, sección por sección</h4>
      {sheet.sections.map((s) => {
        const cs = sheet.cuts.filter((c) => c.sec === s.label)
        return (
          <div key={s.label} className="wm-sec">
            <strong><span className="wm-sec-tag">{s.label}</span> {mm(s.w)} × {mm(s.h)} mm · {s.nos.length === 1 ? 'pieza' : 'piezas'} {s.nos.map((n) => `#${n}`).join(', ')}</strong>
            {cs.length ? <ol className="wm-order" start={no.get(cs[0])}>{cs.map((c, n) => <li key={n}>{cutText(c, s)}</li>)}</ol> : <small className="muted">Ya sale a la medida: no lleva más cortes.</small>}
          </div>
        )
      })}
      <small className="muted">En cada sección las medidas son desde su orilla izquierda y de arriba, como queda en el dibujo.</small>
    </div>
  )
}

/**
 * Lista de cortes del modo taller: el despiece completo acomodado hoja por hoja, con lo que lleva cada pieza,
 * para ir palomeando lo que ya se cortó y ver lo que falta.
 */
export default function WorkCuts({ item, business, onError }: { item: JobItem; business: Business; onError: (m: string) => void }) {
  const plan = useMemo(() => cutPlan(item.quote, business, item.job, item.hint ?? item.title), [item.quote, business, item.job, item.hint ?? item.title])
  const data = useMemo(() => shopData(item.quote, business, item.job, item.hint ?? item.title), [item.quote, business, item.job, item.hint ?? item.title])
  const drill = useMemo(() => new Map(drillPlans(data.pieces, data.source === 'medidas' && !data.hw.jal && !data.jalas?.length, data.jalas).map((d) => [`${d.name}|${d.l}|${d.a}`, d])), [data])
  const [filter, setFilter] = useState<Filter>('todas')
  const [open, setOpen] = useState<number | null>(null)
  // De dónde se escogió la pieza: tocando el dibujo sale su ficha justo debajo de la hoja; tocando la lista se abre ahí.
  const [fromMap, setFromMap] = useState(false)
  const pickRef = useRef<HTMLDivElement>(null)
  useEffect(() => { if (fromMap && open != null) pickRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [fromMap, open])
  const pickList = (no: number) => { setFromMap(false); setOpen(open === no ? null : no) }
  const pickMap = (no: number) => { setFromMap(true); setOpen(open === no && fromMap ? null : no) }
  const [order, setOrder] = useState(false)
  const [how, setHow] = useState<'medida' | 'hoja'>('medida')
  const dir = item.job.cutDir ?? 'auto'
  const veta = !!item.quote?.quoter?.base?.opts.veta
  const turn = item.job.rotate ?? !veta
  const { job } = item
  const all = plan.sheets.flatMap((s) => s.steps)
  const isCut = (no: number) => stateOf(job, no) >= 1
  const made = all.filter((s) => isCut(s.no)).length
  const toggle = (no: number) => {
    const st = stateOf(job, no)
    if (st > 1) return onError('Esa pieza ya está enchapada o armada: cámbiala en «Todas las piezas».')
    onError('')
    void setPieceState(item.id, no, st ? 0 : 1, data).catch((e) => onError(explicar(e, 'guardar el corte')))
  }
  const sheetAll = (nos: number[]) => void setPieceStates(item.id, nos.filter((no) => !isCut(no)), 1, data).catch((e) => onError(explicar(e, 'guardar el corte')))
  const [sent, setSent] = useState('')
  // El archivo se arma antes, para que al tocar el botón el menú de compartir abra al instante (si tarda, el teléfono lo bloquea).
  const base = (item.title || 'obra').normalize('NFD').replace(/[^\w ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'obra'
  const sct = useMemo(() => ({
    board: jobSketchCut(item.quote, business, item.job, item.hint ?? item.title, false, base),
    fondo: jobSketchCut(item.quote, business, item.job, item.hint ?? item.title, true, base),
  }), [item.quote, business, item.job, item.hint ?? item.title, base])
  const sendSct = async (fondo: boolean) => {
    const list = fondo ? sct.fondo : sct.board
    if (!list.length) return setSent('No hay piezas de ese material en el despiece.')
    const files = list.map((f) => new File([f.text], f.name, { type: 'application/octet-stream' }))
    const many = files.length > 1 ? ` (${files.length} archivos: las hojas${files.length > 2 ? ` y ${files.length - 1} retazos` : ' y 1 retazo'})` : ''
    setSent('')
    let shared = false
    try {
      if (typeof navigator.share === 'function' && (typeof navigator.canShare !== 'function' || navigator.canShare({ files }))) {
        await navigator.share({ files, title: files[0].name })
        shared = true
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
    }
    if (shared) return setSent(`Listo${many}: ábrelos con SketchCut PRO desde donde los mandaste.`)
    try {
      let ok = true
      for (const f of files) ok = (await downloadBlob(f, f.name)) && ok
      setSent(ok ? `Se descargó${many || ` ${files[0].name}`} en Descargas del teléfono. Ábrelo con SketchCut PRO.` : 'No se descargó.')
    } catch (e) {
      setSent(e instanceof Error ? e.message : 'No se pudo descargar el archivo.')
    }
  }
  const whole = plan.sheets.filter((s) => !s.offcut)
  const offs = plan.sheets.filter((s) => s.offcut)
  const cuantas = (t: string) => whole.filter((s) => tipoDeHoja(s) === t).length, tableros = [...new Set(whole.filter((s) => s.kind === 'Tablero').map(tipoDeHoja))]
  const fondos = cuantas('Fondo 3 mm'), dicho = hojasTexto(tableros.length ? tableros.map((t) => ({ nombre: t === 'Tablero' || /^MDF/.test(t) ? t : t.toLowerCase(), hojas: cuantas(t) })) : [{ nombre: 'tablero', hojas: 0 }])
  return (
    <div className="wm-cuts">
      <div className="row-between"><strong>Lista de cortes</strong><strong>{made} de {all.length} cortadas</strong></div>
      <div className="wm-bar" aria-hidden><i style={{ width: `${all.length ? (made / all.length) * 100 : 0}%` }} /></div>
      <EmpezarCorte item={item} data={data} sheets={plan.sheets} />
      <small className="muted">
        {dicho}{fondos ? ` y ${fondos} de fondo` : ''}{offs.length ? `, más ${offs.length} ${offs.length === 1 ? 'retazo' : 'retazos'}` : ''}. Toca una pieza cuando la cortes; toca el renglón de abajo para ver cómo va.
      </small>
      <div className="wm-sct">
        <button type="button" className="btn ghost small" onClick={() => void sendSct(false)}>Mandar a SketchCut (.sct)</button>
        {fondos > 0 && <button type="button" className="btn ghost small" onClick={() => void sendSct(true)}>Fondos a SketchCut (.sct)</button>}
        <small className="muted">Va el despiece completo tal como está aquí (con tus correcciones), para acomodarlo en SketchCut PRO.{offs.length ? ' Cada retazo escogido va en su propio archivo, con sus piezas.' : ''}</small>
        {sent && <p className="wm-sct-msg" role="status">{sent}</p>}
      </div>
      <JobOffcuts item={item} business={business} plan={plan} onError={onError} />
      <div className="wm-dir">
        <small className="muted">Sentido de los cortes (todos van derechos, de orilla a orilla)</small>
        <div className="chips" role="group" aria-label="Sentido de los cortes">
          {([['auto', 'Mixto'], ['largo', 'Horizontal'], ['ancho', 'Vertical']] as const).map(([k, l]) => (
            <button key={k} type="button" className={`chip ${dir === k ? 'on' : ''}`} aria-pressed={dir === k} onClick={() => void updateJob(item.id, { cutDir: k === 'auto' ? undefined : k }).catch((e) => onError(explicar(e, 'guardar el corte')))}>{l}</button>
          ))}
        </div>
        <small className="muted">{dir === 'largo' ? 'Tiras a lo largo de la hoja: primero cortes largos, luego cada tira se troza.' : dir === 'ancho' ? 'Tiras a lo ancho de la hoja: primero cortes cortos, luego cada tira se troza.' : 'Combina los dos sentidos para gastar menos hojas.'}</small>
        <label className="check"><input type="checkbox" checked={turn} onChange={(e) => void updateJob(item.id, { rotate: e.target.checked }).catch((er) => onError(explicar(er, 'guardar el corte')))} /><span>Se pueden girar las piezas{veta && !turn ? ' (la cotización dice color con veta)' : ''}</span></label>
        <label className="check"><input type="checkbox" checked={order} onChange={(e) => setOrder(e.target.checked)} /><span>Ver el orden de los cortes</span></label>
        {order && (
          <div className="chips" role="group" aria-label="Cómo ordenar los cortes">
            {([['medida', 'Por medida (sin mover la guía)'], ['hoja', 'Hoja por hoja']] as const).map(([k, l]) => (
              <button key={k} type="button" className={`chip ${how === k ? 'on' : ''}`} aria-pressed={how === k} onClick={() => setHow(k)}>{l}</button>
            ))}
          </div>
        )}
      </div>
      <div className="chips" role="group" aria-label="Qué piezas ver">
        {([['todas', `Todas (${all.length})`], ['faltan', `Faltan (${all.length - made})`], ['hechas', `Hechas (${made})`]] as [Filter, string][]).map(([k, l]) => (
          <button key={k} type="button" className={`chip ${filter === k ? 'on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      {order && how === 'medida' && (['Tablero', 'Fondo 3 mm'] as const).map((k) => <MeasureOrder key={k} plan={measurePlan(plan.sheets, k)} />)}
      {plan.tooBig.length > 0 && <p className="error" role="alert">No caben en la hoja: {plan.tooBig.map((u) => `#${u.no} ${u.name}`).join(', ')}.</p>}
      {plan.sheets.map((sh) => {
        const steps = sh.steps.filter((s) => filter === 'todas' || (filter === 'hechas') === isCut(s.no))
        const left = sh.steps.filter((s) => !isCut(s.no))
        if (!steps.length) return null
        return (
          <section key={`${tipoDeHoja(sh)}${sh.offcut ? 'r' : ''}${sh.index}`} className="wm-sheet">
            <div className="row-between">
              <h3>{sh.offcut ? `Retazo ${Math.round(sh.l) / 10} × ${Math.round(sh.a) / 10} cm · ${tipoDeHoja(sh)}` : `${tipoDeHoja(sh)} · hoja ${sh.index} de ${Math.max(sh.index, cuantas(tipoDeHoja(sh)))}`}</h3>
              <small className="muted">{left.length ? `faltan ${left.length}` : 'completa'} · se usa {Math.round(sh.usedPct)} %</small>
            </div>
            {left.length < sh.steps.length && <HojaFija toda={!left.length} />}
            <SheetMap sheet={sh} current={open ?? undefined} done={isCut} onPick={pickMap} order={order && (how === 'hoja' || !sh.roots || 'lines')} />
            {fromMap && (() => {
              const s = sh.steps.find((x) => x.no === open)
              if (!s) return null
              const d = drill.get(`${s.name.replace(/ \(\d+ de \d+\)$/, '')}|${s.l}|${s.a}`)
              const cut = isCut(s.no)
              return (
                <div className={`wm-pick ${cut ? 'done' : ''}`} ref={pickRef} role="status">
                  <div className="wm-pick-head">
                    <button type="button" className="wm-check" role="checkbox" aria-checked={cut} aria-label={`Pieza ${s.no} ${s.name}: ${cut ? 'cortada' : 'por cortar'}`} onClick={() => toggle(s.no)}>{cut && <Check aria-hidden />}</button>
                    <div>
                      <small>Esta es la pieza</small>
                      <strong><span className="piece-code">{s.code}</span> #{s.no} {s.name}</strong>
                    </div>
                    <button type="button" className="icon-btn" aria-label="Cerrar" onClick={() => setOpen(null)}><X aria-hidden /></button>
                  </div>
                  <p className="wm-pick-size">{s.l} × {s.a} mm</p>
                  <small>{carries(s.edges, d?.holes.length ?? 0)}{cut ? ' · ya cortada' : ''}</small>
                  {detail(s, d, !!sh.offcut)}
                </div>
              )
            })()}
            {order && (how === 'hoja' || !sh.roots) && sh.cuts.length > 0 && <CutOrder sheet={sh} />}
            <ul className="wm-cutlist">
              {steps.map((s) => {
                const d = drill.get(`${s.name.replace(/ \(\d+ de \d+\)$/, '')}|${s.l}|${s.a}`)
                const cut = isCut(s.no)
                return (
                  <li key={s.no} className={`${cut ? 'done' : ''} ${open === s.no ? 'open' : ''}`}>
                    <button type="button" className="wm-check" role="checkbox" aria-checked={cut} aria-label={`Pieza ${s.no} ${s.name}: ${cut ? 'cortada' : 'por cortar'}`} onClick={() => toggle(s.no)}>{cut && <Check aria-hidden />}</button>
                    <button type="button" className="wm-cutrow" aria-expanded={open === s.no && !fromMap} onClick={() => pickList(s.no)}>
                      <span><strong className="piece-code">{s.code}</strong> <b>#{s.no}</b> {s.name}</span>
                      <strong>{s.l} × {s.a} mm</strong>
                      <small>{carries(s.edges, d?.holes.length ?? 0)}</small>
                    </button>
                    {open === s.no && !fromMap && <div className="wm-cutmore">{detail(s, d, !!sh.offcut)}</div>}
                  </li>
                )
              })}
            </ul>
            {left.length > 1 && <button type="button" className="btn ghost small" onClick={() => sheetAll(left.map((s) => s.no))}>Marcar toda la hoja como cortada</button>}
          </section>
        )
      })}
      {all.length > 0 && made === all.length && <p className="success" role="status">Todo cortado. Ya puedes pasar la obra a armado.</p>}
    </div>
  )
}
