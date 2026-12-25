import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, Trash2, Undo2 } from 'lucide-react'
import { droppedNote, relinkRooms, removeDoc, restoreDoc, saveDoc } from '../data/docs'
import SavedDocs from '../ui/SavedDocs'
import { useToast } from '../ui/Toast'
import { useDocs } from '../ui/useDocs'
import { linePrice, saveHouseQuote } from '../data/house'
import { addRoom, extent, houseArea, houseBoxes, newHousePlan, overlaps, placed, snapRoom, type HousePlan } from '../data/houseplan'
import { formatMoney } from '../data/money'
import { quoterSettings } from '../data/quoter'
import { area, itemLine, mergeLines, roomLines, type RoomState } from '../data/room'
import { allWarnings, planSvgInner } from '../data/room2'
import type { Business, HouseLine } from '../data/types'
import { attachView, makeView } from '../data/view3d'
import { canShareFiles, downloadBlob, shareFile } from '../ui/share'

const Design3D = lazy(() => import('../ui/Design3D'))
const num = (s: string) => parseFloat(String(s).replace(',', '.')) || 0
const DRAFT = (b: Business) => `houselite-plano-casa-${b.id}`
const CASA = (b: Business) => `houselite-casa-${b.id}`
type CasaDraft = { customer: string; phone: string; lines: HouseLine[]; iva: boolean; km: string }

/** Plano de toda la casa: los cuartos guardados juntos, pared con pared, con el 3D completo y el precio de todo. */
export default function HousePlanner({ business }: { business: Business }) {
  const navigate = useNavigate()
  const { cfg } = quoterSettings(business)
  const rooms = useDocs<RoomState>(business.id, 'room')
  const savedPlans = useDocs<HousePlan>(business.id, 'housePlan')
  const [plan, setPlan] = useState<HousePlan>(() => { try { const d = JSON.parse(localStorage.getItem(DRAFT(business)) ?? 'null') as HousePlan | null; return d?.rooms ? d : newHousePlan() } catch { return newHousePlan() } })
  const [history, setHistory] = useState<HousePlan[]>([])
  const [sel, setSel] = useState<string>()
  const [low, setLow] = useState(false)
  const [customer, setCustomer] = useState('')
  const [phone, setPhone] = useState('')
  const { toast, say } = useToast()
  const [err, setErr] = useState('')
  const svgRef = useRef<SVGSVGElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ id: string; dx: number; dz: number; start: HousePlan; moved: boolean } | null>(null)
  const money = (c: number) => formatMoney(c, business.currency)

  useEffect(() => { try { localStorage.setItem(DRAFT(business), JSON.stringify(plan)) } catch { /* sin espacio */ } }, [business, plan])
  // Un cuarto que se borró y se recuperó vuelve con otro id: la casa que está abierta lo sigue encontrando.
  useEffect(() => {
    if (!rooms.length || plan.rooms.every((p) => rooms.some((r) => r.id === p.roomId))) return
    let off = false
    void relinkRooms(business.id, plan).then((next) => { if (!off && next !== plan) setPlan(next) })
    return () => { off = true }
  }, [business.id, plan, rooms])

  const change = (next: HousePlan) => { setHistory([...history.slice(-40), plan]); setPlan(next) }
  const ps = placed(plan, rooms)
  const e = extent(plan, rooms)
  const view = useMemo(() => houseBoxes(plan, rooms, { low, esp: cfg.esp, cfg }), [plan, rooms, low, cfg])
  const free = rooms.filter((r) => !plan.rooms.some((p) => p.roomId === r.id))
  const selP = ps.find((p) => p.roomId === sel)
  const roomTotal = (id: string) => { const r = rooms.find((x) => x.id === id); return r ? r.items.filter((it) => it.mine).reduce((s, it) => s + linePrice(business, itemLine(r, it), roomLines(r)).cents, 0) : 0 }
  const total = ps.reduce((s, p) => s + roomTotal(p.roomId), 0)
  const warns = [...overlaps(plan, rooms), ...ps.flatMap((p) => allWarnings(p.room).map((w) => `${p.room.name}: ${w}`))]

  const toPlan = (ev: React.PointerEvent) => { const m = svgRef.current?.getScreenCTM(); if (!m) return { x: 0, z: 0 }; const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse()); return { x: p.x, z: p.y } }
  const down = (ev: React.PointerEvent, id: string) => {
    ev.stopPropagation()
    setSel(id)
    const p = toPlan(ev), r = plan.rooms.find((x) => x.roomId === id)!
    drag.current = { id, dx: p.x - r.ox, dz: p.z - r.oz, start: plan, moved: false }
    svgRef.current?.setPointerCapture(ev.pointerId)
  }
  const move = (ev: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const p = toPlan(ev)
    const s = snapRoom(plan, rooms, d.id, p.x - d.dx, p.z - d.dz)
    const cur = plan.rooms.find((x) => x.roomId === d.id)
    if (!cur || (cur.ox === s.ox && cur.oz === s.oz)) return
    if (!d.moved) { d.moved = true; setHistory([...history.slice(-40), d.start]) }
    setPlan({ ...plan, rooms: plan.rooms.map((x) => (x.roomId === d.id ? { ...x, ...s } : x)) })
  }
  const up = () => { drag.current = null }

  const allLines = () => ps.flatMap((p) => roomLines(p.room))
  function toHouse() {
    let d: CasaDraft | null = null
    try { d = JSON.parse(localStorage.getItem(CASA(business)) ?? 'null') as CasaDraft | null } catch { d = null }
    let lines = d?.lines ?? []
    for (const p of ps) lines = mergeLines(lines, p.room)
    try { localStorage.setItem(CASA(business), JSON.stringify({ ...(d ?? { iva: false, km: '0' }), customer: d?.customer || customer, phone: d?.phone || phone, lines })) } catch { /* sin espacio */ }
    navigate('/casa')
  }
  async function toQuote() {
    setErr('')
    try {
      const q = await saveHouseQuote(business, { customer, phone, lines: allLines(), iva: false, ivaRate: 16, km: 0, m2: houseArea(plan, rooms, area) })
      await attachView(q.id, makeView(plan.name || 'Casa', view.boxes, view, { color: '#c49a6c', wallColor: ps[0]?.room.wallColor, floorColor: ps[0]?.room.floorColor, view: 'cocina' })).catch(() => undefined)
      navigate(`/cotizaciones/${q.id}`, { state: { nueva: true } })
    } catch (er) { setErr(er instanceof Error ? er.message : 'No se pudo guardar') }
  }
  async function savePlan() {
    const gone = await saveDoc(business.id, 'housePlan', plan)
    say(`«${plan.name}» quedó guardada.${droppedNote(gone)}`)
  }
  async function removePlan(x: HousePlan) {
    await removeDoc(x.id)
    say(`Se quitó «${x.name}».`, () => void restoreDoc(business.id, x.id))
  }
  async function image3d() {
    const c = canvas.current
    if (!c) return
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
    if (!b) return
    const f = new File([b], 'casa-3d.png', { type: 'image/png' })
    if (canShareFiles()) await shareFile(f, plan.name, business.name).catch(() => downloadBlob(b, f.name))
    else await downloadBlob(b, f.name)
  }

  const pad = 600
  const fs = Math.max(1000, e.x1 - e.x0, e.z1 - e.z0) / 28

  return (
    <>
      <h1>Plano de toda la casa</h1>
      <section className="card form">
        <label>Nombre<input value={plan.name} onChange={(ev) => change({ ...plan, name: ev.target.value })} placeholder="Casa de la familia López" /></label>
        {rooms.length === 0 ? <p className="muted">Primero dibuja y guarda los cuartos en <Link to="/plano">Plano del cuarto</Link> (botón «Guardar este plano»). Aquí se juntan.</p> : <>
          <small className="muted">Agregar cuartos guardados</small>
          <div className="chips wrap">{free.map((r) => <button key={r.id} type="button" className="chip" onClick={() => { change(addRoom(plan, rooms, r.id)); setSel(r.id) }}><Plus size={14} aria-hidden /> {r.name}</button>)}{!free.length && <small className="muted">Ya están todos.</small>}</div>
        </>}
      </section>

      {ps.length > 0 && <section className="card form">
        <h2>Plano <small className="muted">· arrastra los cuartos; se pegan pared con pared</small></h2>
        <svg ref={svgRef} className="room-plan" viewBox={`${e.x0 - pad} ${e.z0 - pad} ${e.x1 - e.x0 + pad * 2} ${e.z1 - e.z0 + pad * 2}`} xmlns="http://www.w3.org/2000/svg" onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerDown={() => setSel(undefined)} role="img" aria-label="Plano de la casa">
          {ps.map((p) => (
            <g key={p.roomId} transform={`translate(${p.ox} ${p.oz})`} className="plan-item" onPointerDown={(ev) => down(ev, p.roomId)}>
              <g dangerouslySetInnerHTML={{ __html: planSvgInner(p.room, { cotas: false }) }} />
              <rect x={0} y={0} width={p.room.largo} height={p.room.ancho} fill="none" stroke={sel === p.roomId ? '#1f6feb' : 'none'} strokeWidth={50} />
              <text x={p.room.largo / 2} y={p.room.ancho / 2} fontSize={fs} textAnchor="middle" dominantBaseline="middle" fill="#1f3b5b" fontWeight={700} pointerEvents="none">{p.room.name}</text>
              <text x={p.room.largo / 2} y={p.room.ancho / 2 + fs * 1.2} fontSize={fs * 0.7} textAnchor="middle" dominantBaseline="middle" fill="#55524c" pointerEvents="none">{(p.room.largo / 1000).toFixed(2)} × {(p.room.ancho / 1000).toFixed(2)} m</text>
            </g>
          ))}
        </svg>
        {selP && <div className="design-tools">
          <strong>{selP.room.name} · {money(roomTotal(selP.roomId))}</strong>
          <div className="two">
            <label>Desde la izquierda (mm)<input key={`x${selP.ox}`} defaultValue={selP.ox - e.x0} onBlur={(ev) => change({ ...plan, rooms: plan.rooms.map((x) => (x.roomId === selP.roomId ? { ...x, ox: num(ev.target.value) + e.x0 } : x)) })} inputMode="numeric" /></label>
            <label>Desde arriba (mm)<input key={`z${selP.oz}`} defaultValue={selP.oz - e.z0} onBlur={(ev) => change({ ...plan, rooms: plan.rooms.map((x) => (x.roomId === selP.roomId ? { ...x, oz: num(ev.target.value) + e.z0 } : x)) })} inputMode="numeric" /></label>
          </div>
          <div className="house-tools">
            <Link className="link" to={`/plano?cuarto=${encodeURIComponent(selP.room.name)}`}>Editar este cuarto</Link>
            <button type="button" className="link danger-link" onClick={() => { change({ ...plan, rooms: plan.rooms.filter((x) => x.roomId !== selP.roomId) }); setSel(undefined) }}><Trash2 size={14} aria-hidden /> Quitar de la casa</button>
          </div>
        </div>}
        {warns.slice(0, 12).map((w) => <p key={w} className="note-box bad">{w}</p>)}
        <div className="quick"><button type="button" className="btn ghost small" disabled={!history.length} onClick={() => { const p = history[history.length - 1]; if (p) { setPlan(p); setHistory(history.slice(0, -1)) } }}><Undo2 size={16} aria-hidden /> Deshacer</button></div>
        <small className="muted">{houseArea(plan, rooms, area)} m² por dentro. Los pasillos son el espacio que dejas entre cuartos. Para cambiar un cuarto, ábrelo con «Editar este cuarto» y guárdalo otra vez.</small>
      </section>}

      {ps.length > 0 && <section className="card form">
        <h2>En 3D <small className="muted">· gírala con el dedo</small></h2>
        <Suspense fallback={<p className="loading">Cargando el 3D…</p>}>
          <Design3D view="cocina" boxes={view.boxes} W={view.W} H={view.H} D={view.D} color="#c49a6c" open={false} wallColor={ps[0]?.room.wallColor} floorColor={ps[0]?.room.floorColor} onCanvas={(c) => { canvas.current = c }} />
        </Suspense>
        <div className="quick">
          <button type="button" className="btn ghost" onClick={() => setLow(!low)}>{low ? 'Paredes completas' : 'Paredes bajas'}</button>
          <button type="button" className="btn primary" onClick={() => void image3d()}>Mandar imagen</button>
        </div>
      </section>}

      {ps.length > 0 && <section className="card form">
        <h2>Lo que se cobra</h2>
        <ul className="moves">{ps.map((p) => <li key={p.roomId}><span>{p.room.name}<br /><small className="muted">{p.room.items.filter((it) => it.mine).map((it) => it.name).join(', ') || 'sin muebles tuyos'}</small></span><strong>{money(roomTotal(p.roomId))}</strong></li>)}</ul>
        <div className="row-between"><strong>Total</strong><strong>{money(total)}</strong></div>
        <div className="two">
          <label>Cliente<input value={customer} onChange={(ev) => setCustomer(ev.target.value)} placeholder="Nombre" /></label>
          <label>Teléfono<input value={phone} onChange={(ev) => setPhone(ev.target.value)} inputMode="tel" /></label>
        </div>
        <div className="quick">
          <button type="button" className="btn primary" disabled={!total} onClick={() => void toQuote()}>Guardar como cotización</button>
          <button type="button" className="btn ghost" disabled={!total} onClick={toHouse}>Pasar a Cotizar una casa</button>
        </div>
        <small className="muted">Los precios van sin flete. Para cobrarlo, pasa a «Cotizar una casa» y pon la distancia.</small>
        {err && <p className="error" role="alert">{err}</p>}
      </section>}

      <section className="card form">
        <h2>Casas guardadas</h2>
        <div className="quick">
          <button type="button" className="btn primary small" disabled={!plan.rooms.length} onClick={() => void savePlan()}>Guardar esta casa</button>
          <button type="button" className="btn ghost small" onClick={() => { change(newHousePlan()); setSel(undefined) }}>Casa nueva</button>
        </div>
        <SavedDocs items={savedPlans} detail={(x) => `${x.rooms.length} ${x.rooms.length === 1 ? 'cuarto' : 'cuartos'}`} onOpen={(x) => { change(x); setSel(undefined); say(`Abriste «${x.name}».`) }} onRemove={(x) => void removePlan(x)} />
      </section>
      {toast}
    </>
  )
}
