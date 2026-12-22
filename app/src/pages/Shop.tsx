import { RefPhotoField, useRefs } from '../ui/RefPhoto'
import ToCutsButton from '../ui/ToCuts'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Check, ChevronLeft, ChevronRight, Mic, Printer, QrCode } from 'lucide-react'
import { edgeText } from '../data/bases'
import { getContact } from '../data/contacts'
import { findJob, listJobs, type JobItem } from '../data/jobs'
import { qrSvg } from '../data/qr'
import type { Business } from '../data/types'
import { assemblySteps, cutPlan, drillPlans, furnitureWeight, nextState, PIECE_STATES, pieceProgress, setPieceState, shopData, shopUnits, stateOf, toggleAssemblyStep, voiceCommand, type CutSheet, type DrillPlan, type ShopData } from '../data/workshop'
import { escHtml, openPrint } from '../ui/printHtml'
import { useWakeLock } from '../ui/useTilt'
import SheetMap from '../ui/SheetMap'
import PiecesEditor, { PiecesSource } from '../ui/PiecesEditor'
import { quoterSettings } from '../data/quoter'
import { baseName, materialCount, pieceCodes, pieceRole, shopStandards } from '../data/standards'

type Tab = 'corte' | 'piezas' | 'perforar' | 'armado' | 'material'
const TABS: [Tab, string][] = [['corte', 'Corte'], ['piezas', 'Piezas'], ['perforar', 'Perforar'], ['armado', 'Armado'], ['material', 'Material']]
type Code = ReturnType<typeof pieceCodes>

/** Taller de la obra: modo corte paso a paso, avance de cada pieza (con QR), plano de perforaciones y hoja de armado. */
export default function Shop({ business }: { business: Business }) {
  const refs = useRefs(business.id)
  const { id = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>(params.get('p') ? 'piezas' : 'corte')
  const [msg, setMsg] = useState('')
  const [editing, setEditing] = useState(false)
  useWakeLock() // en el taller la pantalla se queda encendida
  const item = useLiveQuery(async () => findJob(await listJobs(business.id), id) ?? null, [business.id, id])
  const customer = useLiveQuery(async () => (item?.contactId ? (await getContact(item.contactId))?.name ?? '' : ''), [item?.contactId]) ?? ''
  const data = useMemo(() => shopData(item?.quote, business, item?.job, item?.hint ?? item?.title), [item?.quote, business, item?.job, item?.hint ?? item?.title])
  const units = useMemo(() => shopUnits(item?.quote, business, item?.job, item?.hint ?? item?.title), [item?.quote, business, item?.job, item?.hint ?? item?.title])
  const plan = useMemo(() => cutPlan(item?.quote, business, item?.job, item?.hint ?? item?.title), [item?.quote, business, item?.job, item?.hint ?? item?.title])

  const code = useMemo(() => pieceCodes(data.pieces), [data.pieces])
  const steps = useMemo(() => assemblySteps(data).length, [data])

  // Al escanear el QR de una pieza llega con ?p=<número>: esa pieza avanza un paso.
  const scanned = useRef('')
  useEffect(() => {
    const p = params.get('p')
    if (!p || !item || scanned.current === p) return
    scanned.current = p
    const u = units.find((x) => String(x.no) === p)
    if (!u) return
    const cur = stateOf(item.job, u.no)
    const nx = nextState(cur, u.mdf)
    void setPieceState(item.id, u.no, nx, data).then(() => setMsg(`Pieza #${u.no} «${u.name}»: ${PIECE_STATES[nx].toLowerCase()}.`))
    setParams({}, { replace: true })
  }, [params, item, units, data, setParams])

  if (item === undefined) return <p className="loading">Cargando…</p>
  if (!item) return <section className="card"><h1>Obra no encontrada</h1><Link to="/obras" className="btn primary">Volver a Obras</Link></section>
  const prog = pieceProgress(item.job, units)
  const title = [customer, item.title].filter(Boolean).join(' · ')

  return (
    <>
      <section className="row-between">
        <Link to="/obras" className="back" aria-label="Volver a Obras"><ChevronLeft size={24} strokeWidth={2} aria-hidden /></Link>
        <h1 className="grow">{item.title}</h1>
      </section>
      {customer && <p className="muted">{customer} · {item.folio}</p>}
      <RefPhotoField id={item.id} r={refs.get(item.id)} readOnly />
      {units.length > 0 && (() => { const w = furnitureWeight(data.pieces, quoterSettings(business).cfg.esp, item.quote?.quoter?.base?.opts.tablero ?? 'melamina'); return <p className="muted">Pesa unos <strong>{w.kg} kg</strong> ya armado: {w.people === 1 ? 'lo carga una persona' : w.people >= 4 ? 'llévalo desarmado o entre 4' : `se carga entre ${w.people}`}.</p> })()}
      <ToCutsButton pieces={data.pieces} title={item.title} color={item.quote?.color} className="btn ghost small" />
      {editing ? <section className="card"><PiecesEditor item={item} data={data} onClose={() => setEditing(false)} /></section> : <PiecesSource data={data} onEdit={() => setEditing(true)} />}
      {editing || units.length === 0 ? null : (
        <>
          <section className="card">
            <div className="fixed-totals">
              <div><small className="muted">Cortadas</small><strong>{prog.cut} de {prog.total}</strong></div>
              <div><small className="muted">Enchapadas</small><strong>{prog.edged}</strong></div>
              <div><small className="muted">Armadas</small><strong>{prog.built}</strong></div>
            </div>
            <div className="bar" aria-hidden><span style={{ width: `${prog.pct}%` }} /></div>
            {steps > 0 && <small className="muted">Armado: {Math.min(steps, item.job.assemblyDone?.length ?? 0)} de {steps} pasos</small>}
          </section>
          <div className="tabs tabs-tight" role="tablist">{TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`tab-btn ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
          {msg && <p className="success" role="status">{msg}</p>}
          {tab === 'corte' && <CutMode item={item} data={data} sheets={plan.sheets} tooBig={plan.tooBig.map((u) => `#${u.no} ${u.name}`)} code={code} />}
          {tab === 'piezas' && <Pieces item={item} data={data} units={units} title={title} code={code} />}
          {tab === 'perforar' && <Drilling plans={drillPlans(data.pieces)} />}
          {tab === 'armado' && <Assembly item={item} business={business} />}
          {tab === 'material' && <Material item={item} business={business} sheets={plan.sheets} title={title} />}
        </>
      )}
    </>
  )
}

type Rec = { start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; lang: string; continuous: boolean }

/** Modo corte: una pieza a la vez, en grande. «Listo» la marca cortada y pasa a la siguiente; también por voz. */
function CutMode({ item, data, sheets, tooBig, code }: { item: JobItem; data: ShopData; sheets: CutSheet[]; tooBig: string[]; code: Code }) {
  const flat = useMemo(() => sheets.flatMap((s, si) => s.steps.map((st) => ({ si, st }))), [sheets])
  const firstPending = Math.max(0, flat.findIndex((f) => stateOf(item.job, f.st.no) < 1))
  const [at, setAt] = useState(firstPending)
  const [voice, setVoice] = useState(false)
  const cur = flat[Math.min(at, flat.length - 1)]
  const allDone = flat.every((f) => stateOf(item.job, f.st.no) >= 1)
  const jobRef = useRef(item)
  jobRef.current = item
  const atRef = useRef(at)
  atRef.current = at

  // Lo último que se marcó por voz: se puede deshacer durante unos segundos, por si el micrófono oyó otra cosa.
  const [heard, setHeard] = useState<{ no: number; at: number }>()
  useEffect(() => {
    if (!heard) return
    const id = setTimeout(() => setHeard(undefined), 5000)
    return () => clearTimeout(id)
  }, [heard])

  const done = async (byVoice = false) => {
    const i = atRef.current
    const f = flat[i]
    if (!f) return
    if (stateOf(jobRef.current.job, f.st.no) < 1) {
      await setPieceState(jobRef.current.id, f.st.no, 1, data)
      if (byVoice) setHeard({ no: f.st.no, at: i })
    }
    setAt((a) => Math.min(flat.length - 1, a + 1))
  }
  const undoHeard = async () => {
    if (!heard) return
    await setPieceState(item.id, heard.no, 0)
    setAt(heard.at)
    setHeard(undefined)
  }
  const doneRef = useRef(done)
  doneRef.current = done

  useEffect(() => {
    if (!voice) return
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition
    if (!Ctor) { setVoice(false); return }
    const r = new Ctor()
    r.lang = 'es-MX'
    r.continuous = true
    let alive = true
    r.onresult = (e) => {
      const cmd = voiceCommand(e.results[e.results.length - 1]?.[0]?.transcript ?? '')
      if (cmd === 'listo') void doneRef.current(true)
      else if (cmd === 'atras') setAt((a) => Math.max(0, a - 1))
    }
    r.onend = () => { if (alive) try { r.start() } catch { /* ya estaba escuchando */ } }
    try { r.start() } catch { /* sin micrófono */ }
    return () => { alive = false; r.onend = null; try { r.stop() } catch { /* nada */ } }
  }, [voice])

  if (!cur) return <p className="empty-line">No hay piezas que cortar.</p>
  const sheet = sheets[cur.si]
  const st = cur.st
  const isDone = stateOf(item.job, st.no) >= 1
  const canVoice = typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)
  const role = pieceRole(st.name)
  return (
    <section className="card cut-step">
      {allDone && <p className="note-box ok"><Check className="i-inline" aria-hidden /> Todas las piezas están cortadas.</p>}
      <div className="row-between"><strong>{sheet.offcut ? `Retazo ${Math.round(sheet.l) / 10} × ${Math.round(sheet.a) / 10} cm · ${sheet.kind}` : `${sheet.kind} · hoja ${sheet.index}`}</strong><small className="muted">Corte {at + 1} de {flat.length}</small></div>
      <SheetMap sheet={sheet} current={st.no} done={(no) => stateOf(item.job, no) >= 1} />
      <div className="cut-now">
        <small className="muted">Pieza #{st.no} · letra <strong className="piece-code">{code(st.name, st.l, st.a)}</strong></small>
        <div className="cut-size">{st.l} × {st.a} <small>mm</small></div>
        <div><strong>{st.name}</strong></div>
        <small className="muted">Cantos: {st.edges}</small>
        <p className="cut-where"><strong>Dónde va:</strong> {role.where}.{role.how && <> {role.how}</>}</p>
      </div>
      {heard && <p className="notice ok cut-undo" role="status"><span>Marcada #{heard.no}</span><button type="button" className="btn ghost small" onClick={() => void undoHeard()}>Deshacer</button></p>}
      <div className="cut-nav">
        <button type="button" className="btn ghost" disabled={at === 0} onClick={() => setAt(at - 1)} aria-label="Anterior"><ChevronLeft size={20} aria-hidden /></button>
        <button type="button" className="btn primary grow big-btn" onClick={() => void done()}>{isDone ? 'Siguiente' : <><Check size={20} aria-hidden /> Listo, cortada</>}</button>
        <button type="button" className="btn ghost" disabled={at >= flat.length - 1} onClick={() => setAt(at + 1)} aria-label="Siguiente"><ChevronRight size={20} aria-hidden /></button>
      </div>
      {canVoice && <button type="button" className={`btn small ${voice ? 'sale' : 'ghost'}`} onClick={() => setVoice(!voice)}><Mic size={16} aria-hidden /> {voice ? 'Escuchando: di «listo» o «atrás»' : 'Manos libres (por voz)'}</button>}
      {tooBig.length > 0 && <p className="note-box bad">No caben en una hoja: {tooBig.join(', ')}.</p>}
      <small className="muted">Va de la pieza más grande a la más chica en cada hoja. Aprovechamiento de esta hoja: {Math.round(sheet.usedPct)} %.</small>
    </section>
  )
}

function Pieces({ item, data, units, title, code }: { item: JobItem; data: ShopData; units: ReturnType<typeof shopUnits>; title: string; code: Code }) {
  const [filter, setFilter] = useState(-1)
  const shown = units.filter((u) => filter < 0 || stateOf(item.job, u.no) === filter)
  const print = () => void openPrint(`Etiquetas · ${title}`, `<div class="grid">${units.map((u) => `<div class="lab">${qrSvg(`${location.origin}/taller/${item.id}?p=${u.no}`, 78)}<div><b>${escHtml(code(u.name, u.l, u.a))} · #${u.no}/${u.total}</b><br>${escHtml(u.name)}<br>${u.l} × ${u.a} mm<br><small>${escHtml(u.edges)}</small><br><small>Va: ${escHtml(pieceRole(u.name).where)}</small></div></div>`).join('')}</div>`)
  return (
    <section className="card">
      <div className="chips wrap" role="group" aria-label="Filtrar">
        {[['Todas', -1], ...PIECE_STATES.map((l, i) => [l, i] as [string, number])].map(([l, v]) => <button key={l} type="button" className={`chip ${filter === v ? 'on' : ''}`} aria-pressed={filter === v} onClick={() => setFilter(v as number)}>{l}</button>)}
      </div>
      <ul className="moves">
        {shown.map((u) => {
          const s = stateOf(item.job, u.no)
          return (
            <li key={u.no}>
              <span><strong className="piece-code">{code(u.name, u.l, u.a)}</strong> <strong>#{u.no}</strong> {u.name}<br /><small className="muted">{u.l} × {u.a} mm · {u.edges}</small><br /><small className="muted">Va: {pieceRole(u.name).where}</small></span>
              <button type="button" className={`btn small ${s >= 3 ? 'sale' : s > 0 ? 'primary' : 'ghost'}`} onClick={() => void setPieceState(item.id, u.no, s >= 3 ? 0 : nextState(s, u.mdf), data)}>{PIECE_STATES[s]}</button>
            </li>
          )
        })}
      </ul>
      {shown.length === 0 && <p className="muted">Ninguna pieza en ese estado.</p>}
      <button type="button" className="btn ghost" onClick={print}><QrCode size={18} aria-hidden /> Imprimir etiquetas con QR</button>
      <small className="muted">Toca el botón de una pieza para avanzarla. Con las etiquetas pegadas, escanea el QR con la cámara del teléfono y la pieza avanza sola.</small>
    </section>
  )
}

function DrillSvg({ p }: { p: DrillPlan }) {
  const k = 300 / Math.max(p.l, 1)
  const w = 300, h = Math.max(36, p.a * k)
  return (
    <svg viewBox={`-6 -6 ${w + 12} ${h + 26}`} className="drill-svg" role="img" aria-label={`Perforaciones de ${p.name}`}>
      <rect width={w} height={h} className="paper" strokeWidth="1.5" />
      {p.holes.map((o, i) => (
        <g key={i}>
          <circle cx={o.x * k} cy={Math.min(h - 3, Math.max(3, o.y * k))} r={Math.max(2.5, (o.d * k) / 2)} className="hole" strokeWidth="1.5" />
          {o.label && <text x={o.x * k} y={h + 14} textAnchor="middle" fontSize="10">{o.label}</text>}
        </g>
      ))}
    </svg>
  )
}

function Drilling({ plans }: { plans: DrillPlan[] }) {
  if (!plans.length) return <section className="card"><p className="muted">Esta obra no tiene piezas con perforaciones.</p></section>
  return (
    <>
      {plans.map((p, i) => (
        <section key={i} className="card">
          <div className="row-between"><strong>{p.q} × {p.name}</strong><small className="muted">{p.l} × {p.a} mm</small></div>
          <DrillSvg p={p} />
          <ul className="notes-list">{p.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </section>
      ))}
      <small className="muted">Medidas estándar (cazoleta de 35 mm, línea a 37 mm). Si tu herraje pide otra cosa, sigue la ficha del herraje.</small>
    </>
  )
}

function Exploded() {
  const box = (x: number, y: number, w: number, h: number, t: string) => (<g><rect x={x} y={y} width={w} height={h} className="paper" strokeWidth="1.5" rx="2" /><text x={x + w / 2} y={y + h / 2} textAnchor="middle" dominantBaseline="central" fontSize="10">{t}</text></g>)
  return (
    <svg viewBox="0 0 320 210" className="drill-svg" role="img" aria-label="Mueble desarmado">
      {box(100, 6, 120, 16, 'Techo o amarres')}
      {box(40, 34, 18, 120, '')}{box(262, 34, 18, 120, '')}
      <text x="49" y="168" textAnchor="middle" fontSize="10">Lateral</text><text x="271" y="168" textAnchor="middle" fontSize="10">Lateral</text>
      {box(100, 34, 120, 14, 'Repisa')}{box(100, 62, 120, 60, 'Fondo (atrás)')}
      {box(100, 136, 120, 16, 'Base')}{box(100, 164, 120, 12, 'Zoclo')}
      {box(70, 186, 80, 18, 'Puertas')}{box(170, 186, 80, 18, 'Cajones')}
      <path d="M66 94h26M254 94h-26M160 26v6M160 126v8M160 156v6" className="guide" strokeWidth="2" strokeDasharray="4 3" />
    </svg>
  )
}

function Assembly({ item, business }: { item: JobItem; business: Business }) {
  const data = useMemo(() => shopData(item.quote, business, item.job, item.hint ?? item.title), [item.quote, business, item.job, item.hint ?? item.title])
  const steps = useMemo(() => assemblySteps(data), [data])
  const done = item.job.assemblyDone ?? []
  const code = useMemo(() => pieceCodes(data.pieces), [data.pieces])
  const notes = [...new Set(data.notes)].filter((n) => !/^Precio amarrado/.test(n))
  const rules = useMemo(() => shopStandards(quoterSettings(business).cfg), [business])
  return (
    <>
    {notes.length > 0 && <section className="card"><h2>Notas de este mueble</h2><ul className="notes-list">{notes.map((n) => <li key={n}>{n}</li>)}</ul></section>}
    <section className="card">
      <h2>Qué pieza es cuál</h2>
      <div className="table-scroll">
        <table className="piece-map">
          <thead><tr><th>Letra</th><th>Cuántas</th><th>Pieza y medida</th><th>Dónde va</th></tr></thead>
          <tbody>{data.pieces.map((p, i) => <tr key={i}><td><strong className="piece-code">{code(p.n, p.l, p.a)}</strong></td><td>{p.q}</td><td>{baseName(p.n)}<br /><small className="muted">{p.l} × {p.a} mm</small></td><td>{pieceRole(p.n).where}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
    <section className="card">
      <h2>Armado paso a paso</h2>
      <Exploded />
      <ol className="assembly">
        {steps.map((s, i) => (
          <li key={i} className={done.includes(i) ? 'done' : ''}>
            <label className="check"><input type="checkbox" checked={done.includes(i)} onChange={() => void toggleAssemblyStep(item.id, i, data)} /><span><strong>{i + 1}. {s.title}</strong></span></label>
            <p>{s.text}</p>
            {s.pieces.length > 0 && <small className="muted">Piezas: {s.pieces.join(', ')}.</small>}
            {s.hardware.length > 0 && <small className="muted"> Herraje: {s.hardware.join(', ')}.</small>}
          </li>
        ))}
      </ol>
    </section>
    <details className="card fold-card">
      <summary><h2>Reglas del taller <small className="muted">· el estándar con el que se mide todo</small></h2></summary>
      {rules.map((g) => <div key={g.title}><h3>{g.title}</h3><ul className="notes-list">{g.rules.map((r) => <li key={r}>{r}</li>)}</ul></div>)}
    </details>
    </>
  )
}

const cmText = (r: { l: number; a: number }) => `${Math.round(r.l / 10)} × ${Math.round(r.a / 10)} cm`

/** Conteo exacto de la obra: hojas que se abren, lo que sobra y se guarda, canto y herrajes. Se puede imprimir como hoja de taller. */
function Material({ item, business, sheets, title }: { item: JobItem; business: Business; sheets: CutSheet[]; title: string }) {
  const data = useMemo(() => shopData(item.quote, business, item.job, item.hint ?? item.title), [item.quote, business, item.job, item.hint ?? item.title])
  const m = useMemo(() => materialCount(sheets, data.pieces, data.hw, !!item.quote?.quoter?.base?.opts.suave), [sheets, data, item.quote])
  const code = useMemo(() => pieceCodes(data.pieces), [data.pieces])
  const boardLine = (b: (typeof m.boards)[number]) => `${b.hojas} hoja${b.hojas === 1 ? '' : 's'} entera${b.hojas === 1 ? '' : 's'}${b.retazos ? ` y ${b.retazos} retazo${b.retazos === 1 ? '' : 's'} del taller` : ''}`
  const print = () => void openPrint(`Hoja de taller · ${title}`, [
    '<h2>Piezas</h2><table><thead><tr><th>Letra</th><th>Cant.</th><th>Pieza</th><th>Medida (mm)</th><th>Cantos</th><th>Dónde va</th></tr></thead><tbody>',
    ...data.pieces.map((p) => `<tr><td><b>${escHtml(code(p.n, p.l, p.a))}</b></td><td>${p.q}</td><td>${escHtml(p.n)}</td><td>${p.l} × ${p.a}</td><td>${escHtml(p.mdf ? 'Fondo 3 mm' : edgeText(p.e) || 'Sin canto')}</td><td>${escHtml(pieceRole(p.n).where)}</td></tr>`),
    '</tbody></table><h2>Material</h2><ul>',
    ...m.boards.map((b) => `<li><b>${b.kind}:</b> ${boardLine(b)}. Piezas ${b.m2Piezas} m², sobra ${b.m2Sobra} m².${b.guardar.length ? ` Guardar: ${b.guardar.slice(0, 8).map(cmText).join(', ')}.` : ''}</li>`),
    `<li>Canto delgado ${m.canto.d} m · canto grueso ${m.canto.g} m</li>`,
    ...[...m.herrajes, ...m.menudos].map((h) => `<li>${escHtml(h)}</li>`),
    '</ul><h2>Armado</h2><ol>',
    ...assemblySteps(data).map((s) => `<li><b>${escHtml(s.title)}.</b> ${escHtml(s.text)}${s.pieces.length ? `<br><small>Piezas: ${escHtml(s.pieces.join(', '))}.</small>` : ''}${s.hardware.length ? `<br><small>Herraje: ${escHtml(s.hardware.join(', '))}.</small>` : ''}</li>`),
    '</ol>',
  ].join(''))
  return (
    <section className="card">
      <h2>Lo que se ocupa y lo que sobra</h2>
      {m.boards.map((b) => (
        <div key={b.kind} className="mat-block">
          <strong>{b.kind}: {boardLine(b)}</strong>
          <div className="fixed-totals">
            <div><small className="muted">En piezas</small><strong>{b.m2Piezas} m²</strong></div>
            <div><small className="muted">Sobra</small><strong>{b.m2Sobra} m²</strong></div>
            <div><small className="muted">Se aprovecha</small><strong>{b.pct} %</strong></div>
          </div>
          {b.guardar.length > 0 ? <p className="note-box">Guarda estos retazos: {b.guardar.slice(0, 8).map(cmText).join(', ')}{b.guardar.length > 8 ? ` y ${b.guardar.length - 8} más chicos` : ''}.</p> : <small className="muted">No queda retazo que valga la pena guardar (menos de 30 × 10 cm).</small>}
        </div>
      ))}
      <h3>Canto</h3>
      <ul className="notes-list"><li>Delgado: {m.canto.d} m</li><li>Grueso (2 mm): {m.canto.g} m</li></ul>
      <small className="muted">Ya lleva 10 % de más por lo que se desperdicia al enchapar.</small>
      <h3>Herrajes y tornillos</h3>
      <ul className="notes-list">{[...m.herrajes, ...m.menudos].map((h) => <li key={h}>{h}</li>)}</ul>
      <button type="button" className="btn ghost" onClick={print}><Printer size={18} aria-hidden /> Imprimir hoja de taller</button>
      <small className="muted">La hoja trae todas las piezas con su letra, dónde va cada una, el material y los pasos de armado.</small>
    </section>
  )
}
