import { RefPhotoField, useRefs } from '../ui/RefPhoto'
import ToCutsButton from '../ui/ToCuts'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Check, ChevronLeft, Printer, QrCode } from 'lucide-react'
import { edgeText, tablerosDe } from '../data/bases'
import { getContact } from '../data/contacts'
import { findJob, listJobs, nombreObra, type JobItem } from '../data/jobs'
import { qrSvg } from '../data/qr'
import type { Business } from '../data/types'
import { assemblySteps, cutPlan, drillPlans, furnitureWeight, hasMarks, hojasEmpezadas, nextState, PIECE_STATES, pieceProgress, setPieceState, shopData, shopUnits, stateOf, toggleAssemblyStep, type CutSheet, type DrillPlan, type ShopData } from '../data/workshop'
import { explicar } from '../ui/forms'
import { escHtml, openPrint } from '../ui/printHtml'
import { useWakeLock } from '../ui/useTilt'
import SheetMap from '../ui/SheetMap'
import { CortesGuiados, EmpezarCorte, HojaFija, sheetName } from '../ui/WorkCuts'
import Editar3D from '../ui/Editar3D'
import PiecesEditor, { PiecesSource } from '../ui/PiecesEditor'
import { quoterSettings } from '../data/quoter'
import { baseName, materialCount, pieceRole, shopStandards } from '../data/standards'
import { pieceCodes } from '../data/sheetPlan'

type Tab = 'corte' | 'piezas' | 'perforar' | 'armado' | 'material'
const TABS: [Tab, string][] = [['corte', 'Corte'], ['piezas', 'Piezas'], ['perforar', 'Perforar'], ['armado', 'Armado'], ['material', 'Material']]

/** Taller de la obra: modo corte paso a paso, avance de cada pieza (con QR), plano de perforaciones y hoja de armado. */
export default function Shop({ business }: { business: Business }) {
  const refs = useRefs(business.id)
  const { id = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>(params.get('p') ? 'piezas' : 'corte')
  const [msg, setMsg] = useState(''), [err, setErr] = useState('')
  const [editing, setEditing] = useState(false)
  useWakeLock() // en el taller la pantalla se queda encendida
  const item = useLiveQuery(async () => findJob(await listJobs(business.id), id) ?? null, [business.id, id])
  const customer = useLiveQuery(async () => (item?.contactId ? (await getContact(item.contactId))?.name ?? '' : ''), [item?.contactId]) ?? ''
  const data = useMemo(() => shopData(item?.quote, business, item?.job, item?.hint ?? item?.title), [item?.quote, business, item?.job, item?.hint ?? item?.title])
  const units = useMemo(() => shopUnits(item?.quote, business, item?.job, item?.hint ?? item?.title), [item?.quote, business, item?.job, item?.hint ?? item?.title])
  const plan = useMemo(() => cutPlan(item?.quote, business, item?.job, item?.hint ?? item?.title), [item?.quote, business, item?.job, item?.hint ?? item?.title])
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
    void setPieceState(item.id, u.no, nx, data).then(() => setMsg(`Pieza #${u.no} «${u.name}»: ${PIECE_STATES[nx].toLowerCase()}.`), (e) => setErr(explicar(e, 'marcar la pieza')))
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
        <h1 className="grow">{nombreObra(item)}</h1>
      </section>
      {customer && <p className="muted">{customer} · {item.folio}</p>}
      <RefPhotoField id={item.id} r={refs.get(item.id)} readOnly />
      {units.length > 0 && (() => { const w = furnitureWeight(data.pieces, quoterSettings(business).cfg.esp, item.quote?.quoter?.base?.opts.tablero ?? 'melamina'); return <p className="muted">Pesa unos <strong>{w.kg} kg</strong> ya armado: {w.people === 1 ? 'lo carga una persona' : w.people >= 4 ? 'llévalo desarmado o entre 4' : `se carga entre ${w.people}`}.</p> })()}
      <ToCutsButton pieces={data.pieces} title={nombreObra(item)} color={item.quote?.color} plan={(hasMarks(item.job) ? data.acomodo?.() : undefined) ?? item.job.sheetPlan ?? item.quote?.quoter?.sheetPlan} {...((tablerosDe(data.pieces).length < 2 || item.job.rotate != null) && { veta: plan.veta })} obra={{ id: item.id, title: nombreObra(item) }} empezadas={hojasEmpezadas(item.job, data)} className="btn ghost small" />
      {!editing && <Editar3D business={business} quote={item.quote} />}
      {editing ? <section className="card"><PiecesEditor item={item} data={data} onClose={() => setEditing(false)} /></section> : <PiecesSource item={item} business={business} data={data} onEdit={() => setEditing(true)} />}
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
          {err && <p className="error" role="alert">{err}</p>}
          {tab === 'corte' && <CutMode item={item} data={data} sheets={plan.sheets} tooBig={plan.tooBig.map((u) => `#${u.no} ${u.name}`)} />}
          {tab === 'piezas' && <Pieces item={item} data={data} units={units} sheets={plan.sheets} title={title} onError={setErr} />}
          {tab === 'perforar' && <Drilling plans={drillPlans(data.pieces, data.source === 'medidas' && !data.hw.jal && !data.jalas?.length, data.jalas)} />}
          {tab === 'armado' && <Assembly item={item} business={business} onError={setErr} />}
          {tab === 'material' && <Material item={item} business={business} sheets={plan.sheets} title={title} />}
        </>
      )}
    </>
  )
}

/** Corte: el botón para cortar paso a paso y las hojas de la obra, cada una con lo que le falta. */
function CutMode({ item, data, sheets, tooBig }: { item: JobItem; data: ShopData; sheets: CutSheet[]; tooBig: string[] }) {
  const [open, setOpen] = useState<number>()
  const isCut = (no: number) => stateOf(item.job, no) >= 1
  if (!sheets.length) return <p className="empty-line">No hay piezas que cortar.</p>
  return (
    <section className="card">
      {sheets.every((s) => s.steps.every((p) => isCut(p.no))) && <p className="note-box ok"><Check className="i-inline" aria-hidden /> Todas las piezas están cortadas.</p>}
      <EmpezarCorte item={item} data={data} sheets={sheets} />
      {tooBig.length > 0 && <p className="note-box bad">No caben en una hoja: {tooBig.join(', ')}.</p>}
      <ul className="hojas-taller">
        {sheets.map((s, i) => {
          const left = s.steps.filter((p) => !isCut(p.no)).length
          return (
            <li key={i}>
              <div className="row-between"><strong>{sheetName(s)}</strong><small className="muted">{left ? `Faltan ${left} de ${s.steps.length}` : 'Completa'}</small></div>
              {left < s.steps.length && <HojaFija toda={!left} />}
              <SheetMap sheet={s} done={isCut} />
              <button type="button" className="btn ghost" onClick={() => setOpen(i)}>{left ? 'Cortar esta hoja' : 'Ver sus cortes'}</button>
            </li>
          )
        })}
      </ul>
      {open !== undefined && <CortesGuiados item={item} data={data} sheets={sheets} start={open} onClose={() => setOpen(undefined)} />}
    </section>
  )
}

function Pieces({ item, data, units, sheets, title, onError }: { item: JobItem; data: ShopData; units: ReturnType<typeof shopUnits>; sheets: CutSheet[]; title: string; onError: (t: string) => void }) {
  const hoja = useMemo(() => new Map(sheets.flatMap((s) => s.steps.map((p) => [p.no, sheetName(s)] as const))), [sheets])
  const [filter, setFilter] = useState(-1)
  const shown = units.filter((u) => filter < 0 || stateOf(item.job, u.no) === filter)
  const print = () => void openPrint(`Etiquetas · ${title}`, `<div class="grid">${units.map((u) => `<div class="lab">${qrSvg(`${location.origin}/taller/${item.id}?p=${u.no}`, 78)}<div><b>${escHtml(u.code)} · #${u.no}/${u.total}</b><br>${escHtml(u.name)}<br>${u.l} × ${u.a} mm<br>${hoja.has(u.no) ? `<small>${escHtml(hoja.get(u.no)!)}</small><br>` : ''}<small>${escHtml(u.edges)}</small><br><small>Va: ${escHtml(pieceRole(u.name).where)}</small></div></div>`).join('')}</div>`)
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
              <span><strong className="piece-code">{u.code}</strong> <strong>#{u.no}</strong> {u.name}<br /><small className="muted">{u.l} × {u.a} mm · {u.edges}</small><br /><small className="muted">Va: {pieceRole(u.name).where}</small></span>
              <button type="button" className={`btn small ${s >= 3 ? 'sale' : s > 0 ? 'primary' : 'ghost'}`} onClick={() => void setPieceState(item.id, u.no, s >= 3 ? 0 : nextState(s, u.mdf), data).then(() => onError(''), (e) => onError(explicar(e, 'marcar la pieza')))}>{PIECE_STATES[s]}</button>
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

function Exploded({ abajo }: { abajo: string }) {
  const box = (x: number, y: number, w: number, h: number, t: string) => (<g><rect x={x} y={y} width={w} height={h} className="paper" strokeWidth="1.5" rx="2" /><text x={x + w / 2} y={y + h / 2} textAnchor="middle" dominantBaseline="central" fontSize="10">{t}</text></g>)
  return (
    <svg viewBox="0 0 320 210" className="drill-svg" role="img" aria-label="Mueble desarmado">
      {box(100, 6, 120, 16, 'Techo o amarres')}
      {box(40, 34, 18, 120, '')}{box(262, 34, 18, 120, '')}
      <text x="49" y="168" textAnchor="middle" fontSize="10">Lateral</text><text x="271" y="168" textAnchor="middle" fontSize="10">Lateral</text>
      {box(100, 34, 120, 14, 'Repisa')}{box(100, 62, 120, 60, 'Fondo (atrás)')}
      {box(100, 136, 120, 16, 'Base')}{box(100, 164, 120, 12, abajo)}
      {box(70, 186, 80, 18, 'Puertas')}{box(170, 186, 80, 18, 'Cajones')}
      <path d="M66 94h26M254 94h-26M160 26v6M160 126v8M160 156v6" className="guide" strokeWidth="2" strokeDasharray="4 3" />
    </svg>
  )
}

function Assembly({ item, business, onError }: { item: JobItem; business: Business; onError: (t: string) => void }) {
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
          <tbody>{data.pieces.map((p, i) => <tr key={i}><td><strong className="piece-code">{code[i]}</strong></td><td>{p.q}</td><td>{baseName(p.n)}<br /><small className="muted">{p.l} × {p.a} mm</small></td><td>{pieceRole(p.n).where}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
    <section className="card">
      <h2>Armado paso a paso</h2>
      <Exploded abajo={data.pieces.some((p) => /^Zoclo/i.test(p.n)) || !data.apoyo?.otros.length ? 'Zoclo' : data.apoyo.otros.some((a) => a.tipo !== 'ruedas') ? 'Patas' : 'Ruedas'} />
      <ol className="assembly">
        {steps.map((s, i) => (
          <li key={i} className={done.includes(i) ? 'done' : ''}>
            <label className="check"><input type="checkbox" checked={done.includes(i)} onChange={() => void toggleAssemblyStep(item.id, i, data).then(() => onError(''), (e) => onError(explicar(e, 'marcar el paso')))} /><span><strong>{i + 1}. {s.title}</strong></span></label>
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
  const m = useMemo(() => materialCount(sheets, data.pieces, data.hw, !!item.quote?.quoter?.base?.opts.suave, data.apoyo, data.cubiertas), [sheets, data, item.quote])
  const code = useMemo(() => pieceCodes(data.pieces), [data.pieces])
  const boardLine = (b: (typeof m.boards)[number]) => `${b.hojas} hoja${b.hojas === 1 ? '' : 's'} entera${b.hojas === 1 ? '' : 's'}${b.retazos ? ` y ${b.retazos} retazo${b.retazos === 1 ? '' : 's'} del taller` : ''}`
  const print = () => void openPrint(`Hoja de taller · ${title}`, [
    '<h2>Piezas</h2><table><thead><tr><th>Letra</th><th>Cant.</th><th>Pieza</th><th>Medida (mm)</th><th>Cantos</th><th>Dónde va</th></tr></thead><tbody>',
    ...data.pieces.map((p, i) => `<tr><td><b>${escHtml(code[i])}</b></td><td>${p.q}</td><td>${escHtml(p.n)}</td><td>${p.l} × ${p.a}</td><td>${escHtml(p.mdf ? 'Fondo 3 mm' : edgeText(p.e) || 'Sin canto')}</td><td>${escHtml(pieceRole(p.n).where)}</td></tr>`),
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
