import { sellarBase } from '../data/carpentry'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Copy, DoorOpen, Footprints, Plus, Printer, RotateCw, Sparkles, Trash2, TriangleAlert, Undo2, X } from 'lucide-react'
import { calcBase, type BaseState } from '../data/bases'
import { formDeBase, renglonesAEntrada } from '../data/ficha'
import { linePrice, lineQty, lineTitle, saveHouseQuote, vaConBajos } from '../data/house'
import { putQuoteInbox } from '../data/quoteInbox'
import { formatMoney, parseMoney } from '../data/money'
import { baseStd, priceFromCost, quoterSettings } from '../data/quoter'
import { altoMinimo, area, CATALOG, corners, FIXTURE_NAME, foot, fromDesign, fromHouse, gaps, itemLine, mergeLines, newItem, newRoom, openingZone, rotate, roomBoxes, roomLines, roomText, snapMove, wallName, wallsOf, type Fixture, type FixtureKind, type Obstacle, type Opening, type RoomItem, type RoomState } from '../data/room'
import { activeName, addVariant, allWarnings, ARRANGE_PRESETS, arrangeOptions, idealDiagonal, installerHtml, newFixture, planSvg, removeVariant, squareness, switchVariant, variantsOf } from '../data/room2'
import { saveOptions } from '../data/quoteOptions'
import { attachView, makeView } from '../data/view3d'
import { openPrint } from '../ui/printHtml'
import type { Business, HouseLine } from '../data/types'
import LaserButton from '../ui/LaserButton'
import NumField from '../ui/NumField'
import SavedDocs from '../ui/SavedDocs'
import { useToast } from '../ui/Toast'
import { useDocs, useDocsRaw } from '../ui/useDocs'
import { droppedNote, listDocs, removeDoc, restoreDoc, saveDoc } from '../data/docs'
import type { HousePlan } from '../data/houseplan'
import { canShareFiles, downloadBlob, shareFile } from '../ui/share'

import { MELAMINA_COLORS, MELAMINA_FALLBACK } from '../ui/colors'

const Design3D = lazy(() => import('../ui/Design3D'))
const num = (s: string) => parseFloat(String(s).replace(',', '.')) || 0
const FURN: Record<string, string> = Object.fromEntries(['Blanco', 'Nogal', 'Roble', 'Negro', 'Gris', 'Tzalam'].map((c) => [c, MELAMINA_COLORS[c]]))
const WALLS: Record<string, string> = { Hueso: '#ece9e2', Blanco: '#f8f8f6', Gris: '#c9c9c4', Arena: '#e3d3b8', Verde: '#c5d1bf', Azul: '#c3cfdb' }
const FLOORS: Record<string, string> = { 'Madera clara': '#c9a77c', 'Madera oscura': '#7a5636', Gris: '#a7a7a2', Blanco: '#e9e7e1', Barro: '#b86b48' }
const DRAFT = (b: Business) => `houselite-plano-${b.id}`
const CASA = (b: Business) => `houselite-casa-${b.id}`
type CasaDraft = { customer: string; phone: string; lines: HouseLine[]; iva: boolean; km: string }
const readCasa = (b: Business): CasaDraft | null => { try { const d = JSON.parse(localStorage.getItem(CASA(b)) ?? 'null') as CasaDraft | null; return d && Array.isArray(d.lines) ? d : null } catch { return null } }
const readJson = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as T | null } catch { return null } }

/** Plano del cuarto: dibujar el cuarto, acomodar muebles con el dedo, verlo en 3D y cotizar lo que es tuyo. */
export default function RoomPlanner({ business }: { business: Business }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { cfg } = quoterSettings(business)
  const savedRaw = useDocsRaw<RoomState>(business.id, 'room')
  const saved = savedRaw ?? []
  const designs = useDocs<{ id: string; name: string; state: BaseState }>(business.id, 'design')
  const [room, setRoom] = useState<RoomState>(() => {
    const cuarto = params.get('cuarto')?.trim()
    if (cuarto) {
      return fromHouse(newRoom(cuarto), readCasa(business)?.lines ?? [])
    }
    const d = readJson<{ room: RoomState }>(DRAFT(business))
    return d?.room?.items ? d.room : newRoom()
  })
  const [furn, setFurn] = useState(() => readJson<{ furn: string }>(DRAFT(business))?.furn ?? 'Roble')
  const [history, setHistory] = useState<RoomState[]>([])
  const [sel, setSel] = useState<string>()
  const [low, setLow] = useState(false)
  const [open, setOpen] = useState(false)
  const [walk, setWalk] = useState(false)
  const [show3d, setShow3d] = useState(false)
  const [arr, setArr] = useState<{ name: string; options: RoomItem[][] }>()
  const [compare, setCompare] = useState(false)
  const [customer, setCustomer] = useState(() => readCasa(business)?.customer ?? '')
  const [phone, setPhone] = useState(() => readCasa(business)?.phone ?? '')
  const { toast, say } = useToast()
  const [err, setErr] = useState('')
  const svgRef = useRef<SVGSVGElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ id: string; dx: number; dz: number; start: RoomState; moved: boolean } | null>(null)
  const money = (c: number) => formatMoney(c, business.currency)

  // Si se abrió desde un cuarto de la casa y ya hay un plano guardado con ese nombre, se abre ese.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current || !savedRaw) return
    opened.current = true
    const cuarto = params.get('cuarto')?.trim().toLowerCase()
    const s = cuarto && savedRaw.find((r) => r.name.toLowerCase() === cuarto)
    if (s) setRoom(s)
  }, [savedRaw, params])
  useEffect(() => { try { localStorage.setItem(DRAFT(business), JSON.stringify({ room, furn })) } catch { /* sin espacio */ } }, [business, room, furn])

  const change = (next: RoomState) => { setHistory([...history.slice(-40), room]); setRoom(next) }
  const set = (patch: Partial<RoomState>) => change({ ...room, ...patch })
  const setItem = (id: string, patch: Partial<RoomItem>) => change({ ...room, items: room.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) })
  const setOp = (id: string, patch: Partial<Opening>) => change({ ...room, openings: room.openings.map((o) => (o.id === id ? { ...o, ...patch } : o)) })
  const setFx = (id: string, patch: Partial<Fixture>) => change({ ...room, fixtures: (room.fixtures ?? []).map((f) => (f.id === id ? { ...f, ...patch } : f)) })
  const setOb = (id: string, patch: Partial<Obstacle>) => change({ ...room, obstacles: (room.obstacles ?? []).map((o) => (o.id === id ? { ...o, ...patch } : o)) })
  const undo = () => { const p = history[history.length - 1]; if (p) { setRoom(p); setHistory(history.slice(0, -1)) } }
  const add = (it: RoomItem) => { change({ ...room, items: [...room.items, it] }); setSel(it.id) }

  const view = useMemo(() => roomBoxes(room, { low, esp: cfg.esp, cfg }), [room, low, cfg])
  const warns = useMemo(() => allWarnings(room), [room])
  const walls = wallsOf(room)
  const selIt = room.items.find((it) => it.id === sel)
  const priceOf = (it: RoomItem) => linePrice(business, itemLine(room, it), roomLines(room)).cents
  const mine = room.items.filter((it) => it.mine)
  const total = mine.reduce((s, it) => s + priceOf(it), 0)
  const casa = readCasa(business)
  const casaHere = casa?.lines.filter((l) => l.on && l.place.trim().toLowerCase() === room.name.trim().toLowerCase()) ?? []
  const kitchenDraft = readJson<{ state: BaseState }>(`houselite-cocina3d-${business.id}`)
  const designDraft = readJson<{ state: BaseState }>(`houselite-diseno-${business.id}`)
  const designPrice = (st: BaseState) => { try { const r = calcBase(sellarBase(st, 4), cfg); return priceFromCost(cfg, r.material, r.hours, 0, st.opts.suave, baseStd(r)).priceCents } catch { return 0 } }

  // ---- Arrastrar en el plano ----
  const toPlan = (e: React.PointerEvent) => {
    const svg = svgRef.current!
    const m = svg.getScreenCTM()
    if (!m) return { x: 0, z: 0 }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { x: p.x, z: p.y }
  }
  const down = (e: React.PointerEvent, it: RoomItem) => {
    e.stopPropagation()
    setSel(it.id)
    const p = toPlan(e)
    drag.current = { id: it.id, dx: p.x - it.x, dz: p.z - it.z, start: room, moved: false }
    svgRef.current?.setPointerCapture(e.pointerId)
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const it = room.items.find((x) => x.id === d.id)
    if (!it) return
    const p = toPlan(e)
    const s = snapMove(room, it, p.x - d.dx, p.z - d.dz)
    if (s.x === it.x && s.z === it.z) return
    if (!d.moved) { d.moved = true; setHistory([...history.slice(-40), d.start]) }
    setRoom({ ...room, items: room.items.map((x) => (x.id === d.id ? { ...x, ...s } : x)) })
  }
  const up = () => { drag.current = null }

  async function shareBlob(b: Blob, name: string, title: string) {
    const f = new File([b], name, { type: 'image/png' })
    if (canShareFiles()) await shareFile(f, title, `${room.name} · ${business.name}`).catch(() => downloadBlob(b, name))
    else await downloadBlob(b, name)
  }
  async function image3d() {
    const c = canvas.current
    if (!c) return
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
    if (b) await shareBlob(b, 'cuarto-3d.png', room.name)
  }
  async function imagePlan() {
    const svg = svgRef.current
    if (!svg) return
    const vb = svg.viewBox.baseVal
    const W = 1600, H = Math.round((W * vb.height) / vb.width)
    const clone = svg.cloneNode(true) as SVGSVGElement
    clone.setAttribute('width', String(W)); clone.setAttribute('height', String(H))
    clone.querySelectorAll('.plan-sel').forEach((n) => n.classList.remove('plan-sel'))
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }))
    try {
      const img = new Image()
      await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url })
      const c = document.createElement('canvas')
      c.width = W; c.height = H
      const g = c.getContext('2d')!
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H)
      const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
      if (b) await shareBlob(b, 'plano.png', `Plano · ${room.name}`)
    } finally { URL.revokeObjectURL(url) }
  }
  async function saveRoom() {
    const gone = await saveDoc(business.id, 'room', room)
    say(`Plano «${room.name}» guardado.${droppedNote(gone)}`)
  }
  async function removeRoom(r: RoomState) {
    // Si el cuarto está puesto en una casa guardada, sale de ahí: mejor avisar antes.
    const houses = (await listDocs<HousePlan>(business.id, 'housePlan')).filter((h) => h.rooms.some((x) => x.roomId === r.id))
    if (houses.length && !window.confirm(`Este cuarto está en ${houses.length === 1 ? 'la casa' : 'las casas'} ${houses.map((h) => `«${h.name}»`).join(', ')}. Si lo quitas, sale de ahí. ¿Quitarlo?`)) return
    await removeDoc(r.id)
    say(`Se quitó «${r.name}».`, () => void restoreDoc(business.id, r.id))
  }
  function toHouse() {
    const d = readCasa(business)
    const next: CasaDraft = d ? { ...d, customer: d.customer || customer, phone: d.phone || phone, lines: mergeLines(d.lines, room) } : { customer, phone, lines: roomLines(room), iva: false, km: '0' }
    try { localStorage.setItem(CASA(business), JSON.stringify(next)) } catch { /* sin espacio */ }
    navigate('/casa')
  }
  /** Los muebles de este cuarto al Cotizador, cada uno con el precio que se ve aquí. */
  function toCotizador() {
    setErr('')
    const { types } = quoterSettings(business)
    const x = renglonesAEntrada(mine.map((it) => {
      const l = itemLine(room, it), cents = priceOf(it), q = lineQty(business, l).q
      return { nombre: lineTitle(l), cents, q: q || 1, ...(it.src ? { form: formDeBase(it.src, business, 0) } : l.manualCents === undefined && types[l.type] && { form: { type: l.type, q, km: 0, suave: true, pint: false, cub: !!types[l.type].cub, xmat: 0, xhrs: 0, ...(vaConBajos(l, roomLines(room)) && { conBajos: true as const }) } }) }
    }), business)
    if (!x) return setErr('Ningún mueble tiene precio todavía: ponle medida o precio.')
    const quien = { ...(customer.trim() && { nombre: customer.trim() }), ...(phone.trim() && { telefono: phone.trim() }) }
    if (putQuoteInbox(business.id, { accion: 'auto', origen: 'disenador', ...x, entendi: `${room.name}: ${mine.filter((it) => priceOf(it) > 0).map((it) => it.name).join(', ')}`, client: quien })) navigate('/cotizador')
    else setErr('Tu teléfono no tiene espacio para pasar el mueble al Cotizador. Borra algo y vuelve a intentar.')
  }
  async function toQuote() {
    setErr('')
    try {
      // Con varias propuestas: la cotización lleva la más barata y las demás como opciones para que el cliente escoja.
      const vs = variantsOf(room).map((v) => ({ ...v, total: v.items.filter((it) => it.mine).reduce((s, it) => s + linePrice(business, itemLine(room, it), roomLines({ ...room, items: v.items })).cents, 0) })).filter((v) => v.total > 0).sort((a, b) => a.total - b.total)
      const base = vs.length > 1 ? { ...room, items: vs[0].items } : room
      const q = await saveHouseQuote(business, { customer, phone, lines: roomLines(base), iva: false, ivaRate: 16, km: 0, m2: area(room) })
      if (vs.length > 1) await saveOptions(q.id, vs.map((v) => ({ name: v.name, priceCents: v.total, desc: v.items.filter((it) => it.mine).map((it) => it.name).join(', ') })))
      const vb = roomBoxes(base, { esp: cfg.esp, cfg })
      await attachView(q.id, makeView(room.name, vb.boxes, vb, { color: furnHex, wallColor: room.wallColor, floorColor: room.floorColor, view: 'cocina' })).catch(() => undefined)
      navigate(`/cotizaciones/${q.id}`, { state: { nueva: true } })
    } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo guardar') }
  }

  /** Dónde se para al «caminar adentro»: en la primera puerta, viendo hacia el cuarto. */
  const eye = (() => {
    const d = room.openings.find((o) => o.kind === 'puerta')
    const w = d && walls[d.wall]
    if (d && w) return { x: w.ax + w.dx * (d.pos + d.ancho / 2) + w.nx * 450, z: w.az + w.dz * (d.pos + d.ancho / 2) + w.nz * 450, dx: w.nx, dz: w.nz }
    return { x: room.largo / 2, z: room.ancho - 450, dx: 0, dz: -1 }
  })()
  const totalOf = (items: RoomItem[]) => items.filter((it) => it.mine).reduce((s, it) => s + priceOf(it), 0)
  const variants = variantsOf(room)
  const fixtures = room.fixtures ?? []
  const obstacles = room.obstacles ?? []
  const sq = squareness(room)
  async function shareCompare() {
    const W = 900, imgs = await Promise.all(variants.map(async (v) => {
      const url = URL.createObjectURL(new Blob([planSvg({ ...room, items: v.items }, { furn: furnHex, width: W })], { type: 'image/svg+xml' }))
      const img = new Image()
      await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url })
      URL.revokeObjectURL(url)
      return { v, img }
    }))
    const h = Math.max(...imgs.map((x) => x.img.height)) + 90
    const c = document.createElement('canvas')
    c.width = W * imgs.length; c.height = h
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, h)
    imgs.forEach(({ v, img }, i) => {
      g.drawImage(img, i * W, 70)
      g.fillStyle = '#111'; g.font = 'bold 34px system-ui, sans-serif'; g.textAlign = 'center'
      g.fillText(`${v.name} · ${money(totalOf(v.items))}`, i * W + W / 2, 48)
    })
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
    if (b) await shareBlob(b, 'opciones.png', `Opciones · ${room.name}`)
  }

  // ---- Dibujo ----
  const pad = 450 + (room.openings.some((o) => o.kind === 'puerta' && o.swing === 'out') ? Math.max(0, ...room.openings.map((o) => o.ancho)) - 300 : 0)
  const T = 100
  const fs = Math.max(room.largo, room.ancho) / 30
  const pts = corners(room).map((p) => p.join(',')).join(' ')
  const furnHex = FURN[furn] ?? MELAMINA_FALLBACK
  const frontEdge = (it: RoomItem) => {
    const { fw, fd } = foot(it)
    const { x, z } = it
    switch (it.rot) { case 90: return [x, z, x, z + fd]; case 180: return [x, z, x + fw, z]; case 270: return [x + fw, z, x + fw, z + fd]; default: return [x, z + fd, x + fw, z + fd] }
  }
  const g = selIt ? gaps(room, selIt) : undefined
  const groups = [...new Set(Object.values(CATALOG).map((c) => c.group))]

  return (
    <>
      <h1>Plano del cuarto</h1>
      <div className="split-view">
      <section className="card form">
        <div className="two">
          <label>Cuarto<input value={room.name} onChange={(e) => set({ name: e.target.value })} placeholder="Recámara principal" /></label>
          <label>Forma<select value={room.forma} onChange={(e) => set({ forma: e.target.value as RoomState['forma'] })}><option value="rect">Rectangular</option><option value="L">En L</option></select></label>
        </div>
        <div className="house-nums">
          <label>Largo (mm)<NumField value={room.largo} min={500} max={20000} unit="mm" onCommit={(n) => set({ largo: n })} /></label>
          <label>Ancho (mm)<NumField value={room.ancho} min={500} max={20000} unit="mm" onCommit={(n) => set({ ancho: n })} /></label>
          <label>Alto (mm)<NumField value={room.alto} min={1500} max={4000} unit="mm" onCommit={(n) => set({ alto: n })} /></label>
        </div>
        {room.forma === 'L' && <div className="two">
          <label>Le falta a lo largo (mm)<NumField value={room.cutX} min={0} max={Math.max(0, room.largo - 300)} unit="mm" onCommit={(n) => set({ cutX: n })} /></label>
          <label>Le falta a lo ancho (mm)<NumField value={room.cutZ} min={0} max={Math.max(0, room.ancho - 300)} unit="mm" onCommit={(n) => set({ cutZ: n })} /></label>
        </div>}
        <LaserButton />
        <details>
          <summary>Puertas y ventanas ({room.openings.length})</summary>
          {room.openings.map((o) => (
            <div key={o.id} className="room-op">
              <div className="row-between"><strong>{o.kind === 'puerta' ? 'Puerta' : 'Ventana'}</strong><button type="button" className="btn ghost small" aria-label={`Quitar ${o.kind}`} onClick={() => set({ openings: room.openings.filter((x) => x.id !== o.id) })}><X size={16} aria-hidden /></button></div>
              <label>En la<select value={o.wall} onChange={(e) => setOp(o.id, { wall: Number(e.target.value) })}>{walls.map((w) => <option key={w.i} value={w.i}>{wallName(room, w.i)} · {w.len} mm</option>)}</select></label>
              <div className="house-nums">
                <label>Desde la esquina<NumField value={o.pos} min={0} max={20000} unit="mm" onCommit={(n) => setOp(o.id, { pos: n })} /></label>
                <label>Ancho<NumField value={o.ancho} min={100} max={6000} unit="mm" onCommit={(n) => setOp(o.id, { ancho: n })} /></label>
                <label>Alto<NumField value={o.alto} min={100} max={4000} unit="mm" onCommit={(n) => setOp(o.id, { alto: n })} /></label>
                {o.kind === 'puerta' && <label>Abre hacia<select value={o.swing ?? 'in'} onChange={(e) => setOp(o.id, { swing: e.target.value as 'in' | 'out' })}><option value="in">Adentro del cuarto</option><option value="out">Afuera del cuarto</option></select></label>}
                {o.kind === 'puerta' && <label>Bisagras<select value={o.hinge ?? 'a'} onChange={(e) => setOp(o.id, { hinge: e.target.value as 'a' | 'b' })}><option value="a">Izquierda</option><option value="b">Derecha</option></select></label>}
                {o.kind === 'ventana' && <label>Del piso<NumField value={o.sill} min={0} max={4000} unit="mm" onCommit={(n) => setOp(o.id, { sill: n })} /></label>}
              </div>
            </div>
          ))}
          <div className="quick">
            <button type="button" className="btn ghost small" onClick={() => set({ openings: [...room.openings, { id: crypto.randomUUID(), kind: 'puerta', wall: 0, pos: 200, ancho: 900, alto: 2100, sill: 0 }] })}><Plus size={14} aria-hidden /> Puerta</button>
            <button type="button" className="btn ghost small" onClick={() => set({ openings: [...room.openings, { id: crypto.randomUUID(), kind: 'ventana', wall: 0, pos: 500, ancho: 1200, alto: 1200, sill: 900 }] })}><Plus size={14} aria-hidden /> Ventana</button>
          </div>
        </details>
        <details>
          <summary>Contactos, apagadores y salidas ({fixtures.length})</summary>
          {fixtures.map((f) => (
            <div key={f.id} className="room-op">
              <div className="row-between"><label>Qué es<select value={f.kind} onChange={(e) => setFx(f.id, { kind: e.target.value as FixtureKind })}>{(Object.keys(FIXTURE_NAME) as FixtureKind[]).map((k) => <option key={k} value={k}>{FIXTURE_NAME[k]}</option>)}</select></label><button type="button" className="btn ghost small" aria-label="Quitar" onClick={() => set({ fixtures: fixtures.filter((x) => x.id !== f.id) })}><X size={16} aria-hidden /></button></div>
              <label>En la<select value={f.wall} onChange={(e) => setFx(f.id, { wall: Number(e.target.value) })}>{walls.map((w) => <option key={w.i} value={w.i}>{wallName(room, w.i)}</option>)}</select></label>
              <div className="two">
                <label>Desde la esquina<NumField value={f.pos} min={0} max={20000} unit="mm" onCommit={(n) => setFx(f.id, { pos: n })} /></label>
                <label>Del piso<NumField value={f.y} min={0} max={4000} unit="mm" onCommit={(n) => setFx(f.id, { y: n })} /></label>
              </div>
            </div>
          ))}
          <div className="chips wrap">{(Object.keys(FIXTURE_NAME) as FixtureKind[]).map((k) => <button key={k} type="button" className="chip" onClick={() => set({ fixtures: [...fixtures, newFixture(k, 0, Math.round(walls[0].len / 2))] })}><Plus size={14} aria-hidden /> {FIXTURE_NAME[k]}</button>)}</div>
          <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">En el plano: C contacto, A apagador, H agua, D desagüe, G gas. Avisa si un mueble los tapa o si el mueble de baño no queda sobre su salida.</small></details>
        </details>
        <details>
          <summary>Columnas, vigas y bajadas ({obstacles.length})</summary>
          {obstacles.map((o) => (
            <div key={o.id} className="room-op">
              <div className="row-between"><label>Qué es<select value={o.kind} onChange={(e) => setOb(o.id, { kind: e.target.value as Obstacle['kind'] })}><option value="columna">Columna o castillo</option><option value="viga">Viga</option><option value="bajada">Bajada de plafón</option></select></label><button type="button" className="btn ghost small" aria-label="Quitar" onClick={() => set({ obstacles: obstacles.filter((x) => x.id !== o.id) })}><X size={16} aria-hidden /></button></div>
              <div className="house-nums">
                <label>De la pared izq.<NumField value={o.x} min={0} max={20000} unit="mm" onCommit={(n) => setOb(o.id, { x: n })} /></label>
                <label>De la de arriba<NumField value={o.z} min={0} max={20000} unit="mm" onCommit={(n) => setOb(o.id, { z: n })} /></label>
                <label>Ancho<NumField value={o.w} min={10} max={20000} unit="mm" onCommit={(n) => setOb(o.id, { w: n })} /></label>
                <label>Fondo<NumField value={o.d} min={10} max={20000} unit="mm" onCommit={(n) => setOb(o.id, { d: n })} /></label>
                {o.kind !== 'columna' && <label>Empieza a (del piso)<NumField value={o.y} min={0} max={room.alto - 10} unit="mm" onCommit={(n) => setOb(o.id, { y: n, h: Math.max(10, room.alto - n) })} /></label>}
              </div>
            </div>
          ))}
          <div className="quick">
            <button type="button" className="btn ghost small" onClick={() => set({ obstacles: [...obstacles, { id: crypto.randomUUID(), kind: 'columna', x: 0, z: 0, w: 300, d: 300, y: 0, h: room.alto }] })}><Plus size={14} aria-hidden /> Columna</button>
            <button type="button" className="btn ghost small" onClick={() => set({ obstacles: [...obstacles, { id: crypto.randomUUID(), kind: 'viga', x: 0, z: 0, w: room.largo, d: 250, y: room.alto - 300, h: 300 }] })}><Plus size={14} aria-hidden /> Viga</button>
            <button type="button" className="btn ghost small" onClick={() => set({ obstacles: [...obstacles, { id: crypto.randomUUID(), kind: 'bajada', x: 0, z: 0, w: room.largo, d: 600, y: room.alto - 250, h: 250 }] })}><Plus size={14} aria-hidden /> Bajada</button>
          </div>
          <small className="muted">Si un mueble tuyo choca con una columna o viga, te avisa para hacerle la muesca o recortarlo.</small>
        </details>
        <details>
          <summary>Escuadra y desplome{sq && sq.shift >= 5 && <> <TriangleAlert className="i-inline" role="img" aria-label="Revisar" /></>}</summary>
          {room.forma === 'rect' && <div className="two">
            <label>Diagonal 1 (mm)<NumField value={room.diag1} min={100} max={30000} unit="mm" onCommit={(n) => set({ diag1: n })} onClear={() => set({ diag1: undefined })} placeholder={String(idealDiagonal(room))} /></label>
            <label>Diagonal 2 (mm)<NumField value={room.diag2} min={100} max={30000} unit="mm" onCommit={(n) => set({ diag2: n })} onClear={() => set({ diag2: undefined })} placeholder={String(idealDiagonal(room))} /></label>
          </div>}
          {sq && <p className={sq.shift >= 5 ? 'note-box bad' : 'muted'}>{sq.shift >= 5 ? `Fuera de escuadra: la pared de enfrente se corre unos ${sq.shift} mm.` : 'Está a escuadra (menos de 5 mm).'}</p>}
          <small className="muted">Desplome de cada pared (mm), medido con el nivel de Herramientas o con plomada:</small>
          <div className="house-nums">{walls.map((w) => <label key={w.i}>Pared {w.i + 1}<NumField value={room.plomo?.[w.i] || undefined} min={-200} max={200} unit="mm" onCommit={(n) => set({ plomo: { ...room.plomo, [w.i]: n } })} onClear={() => set({ plomo: { ...room.plomo, [w.i]: 0 } })} placeholder="0" /></label>)}</div>
          <small className="muted">Las diagonales van de esquina a esquina por dentro; si está a escuadra, las dos miden {idealDiagonal(room)} mm.</small>
        </details>
        <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">{area(room)} m² de piso. La «esquina» de cada pared es donde empieza, siguiendo el cuarto como las manecillas del reloj desde arriba a la izquierda.</small></details>
      </section>

      <section className="card form split-stage">
        <h2>Plano <small className="muted">· arrastra los muebles con el dedo</small></h2>
        <div className="chips wrap" role="group" aria-label="Propuestas">
          {variants.map((v) => <button key={v.id} type="button" className={`chip ${v.name === activeName(room) ? 'on' : ''}`} aria-pressed={v.name === activeName(room)} onClick={() => { if (v.name !== activeName(room)) { change(switchVariant(room, v.name)); setSel(undefined) } }}>{v.name}{variants.length > 1 ? ` · ${money(totalOf(v.items))}` : ''}</button>)}
          <button type="button" className="chip" onClick={() => change(addVariant(room))}><Plus size={14} aria-hidden /> Otra opción</button>
          {variants.length > 1 && <button type="button" className="chip" onClick={() => setCompare(!compare)}>{compare ? 'Ocultar comparación' : 'Comparar'}</button>}
          {variants.length > 1 && <button type="button" className="chip" onClick={() => { change(removeVariant(room)); setSel(undefined) }}>Quitar esta</button>}
        </div>
        {compare && variants.length > 1 && <>
          <div className="plan-thumbs">{variants.map((v) => <button key={v.id} type="button" className={v.name === activeName(room) ? 'on' : ''} aria-pressed={v.name === activeName(room)} onClick={() => v.name !== activeName(room) && change(switchVariant(room, v.name))}><span dangerouslySetInnerHTML={{ __html: planSvg({ ...room, items: v.items }, { furn: furnHex }) }} /><strong>{v.name}</strong> · {money(totalOf(v.items))}</button>)}</div>
          <button type="button" className="btn ghost small" onClick={() => void shareCompare()}>Mandar comparación</button>
        </>}
        <svg ref={svgRef} className="room-plan" viewBox={`${-pad} ${-pad} ${room.largo + pad * 2} ${room.ancho + pad * 2}`} xmlns="http://www.w3.org/2000/svg" onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerDown={() => setSel(undefined)} role="img" aria-label={`Plano de ${room.name}`}>
          <polygon points={pts} fill="#f7f5ef" />
          {walls.map((w) => {
            // El muro va por fuera: la medida del cuarto es la de adentro, de pared a pared.
            const p = (t: number, o: number) => `${w.ax + w.dx * t - w.nx * o},${w.az + w.dz * t - w.nz * o}`
            return <polygon key={`m${w.i}`} points={[p(-T, 0), p(w.len + T, 0), p(w.len + T, T), p(-T, T)].join(' ')} fill="#3b3a37" />
          })}
          {walls.map((w) => {
            const mx = w.ax + (w.dx * w.len) / 2 - w.nx * 260, mz = w.az + (w.dz * w.len) / 2 - w.nz * 260
            return <text key={w.i} x={mx} y={mz} fontSize={fs} textAnchor="middle" dominantBaseline="middle" fill="#6b6964">{(w.len / 1000).toFixed(2)} m</text>
          })}
          {room.openings.map((o) => {
            const w = walls[o.wall]
            if (!w) return null
            const ax = w.ax + w.dx * o.pos, az = w.az + w.dz * o.pos, bx = ax + w.dx * o.ancho, bz = az + w.dz * o.ancho
            // Hueco en el muro (por fuera de la línea del cuarto).
            const gap = (c: string, sw: number) => <line x1={ax - w.nx * T / 2} y1={az - w.nz * T / 2} x2={bx - w.nx * T / 2} y2={bz - w.nz * T / 2} stroke={c} strokeWidth={sw} />
            if (o.kind === 'ventana') return <g key={o.id}>{gap('#ffffff', T + 4)}{gap('#5f8fb3', 30)}</g>
            const out = o.swing === 'out'
            const s0 = out ? -T : 0
            const [hx, hz, ox, oz] = o.hinge === 'b' ? [bx, bz, ax, az] : [ax, az, bx, bz]
            const Hx = hx + w.nx * s0, Hz = hz + w.nz * s0, Ox = ox + w.nx * s0, Oz = oz + w.nz * s0
            const dir = out ? -1 : 1
            const lx = Hx + w.nx * o.ancho * dir, lz = Hz + w.nz * o.ancho * dir
            const sweep = (lx - Hx) * (Oz - Hz) - (lz - Hz) * (Ox - Hx) > 0 ? 1 : 0
            const z = openingZone(room, o)
            return <g key={o.id}>{z && <rect x={z.x0} y={z.z0} width={z.x1 - z.x0} height={z.z1 - z.z0} fill="#e8b04b" opacity={0.08} />}{gap('#ffffff', T + 4)}<line x1={Hx} y1={Hz} x2={lx} y2={lz} stroke="#8a5a36" strokeWidth={30} /><path d={`M ${lx} ${lz} A ${o.ancho} ${o.ancho} 0 0 ${sweep} ${Ox} ${Oz}`} fill="none" stroke="#8a5a36" strokeWidth={12} strokeDasharray="40 30" /></g>
          })}
          {obstacles.map((o) => <rect key={o.id} x={o.x} y={o.z} width={o.w} height={o.d} fill="#3b3a37" fillOpacity={o.kind === 'columna' ? 1 : 0.12} stroke="#3b3a37" strokeWidth={20} strokeDasharray={o.kind === 'columna' ? undefined : '60 40'} pointerEvents="none" />)}
          {[...room.items].sort((a, b) => a.y - b.y).map((it) => {
            const { fw, fd } = foot(it)
            const [ex1, ez1, ex2, ez2] = frontEdge(it)
            const f = Math.max(60, Math.min(fs, Math.min(fw, fd) / 3))
            return (
              <g key={it.id} className={`plan-item ${sel === it.id ? 'plan-sel' : ''}`} onPointerDown={(e) => down(e, it)}>
                <rect x={it.x} y={it.z} width={fw} height={fd} fill={it.mine ? furnHex : '#d9d5cc'} fillOpacity={it.y > 300 ? 0.45 : 0.85} stroke={sel === it.id ? '#1f6feb' : '#55524c'} strokeWidth={sel === it.id ? 40 : 15} strokeDasharray={it.y > 300 ? '60 40' : undefined} />
                <line x1={ex1} y1={ez1} x2={ex2} y2={ez2} stroke="#1f1f1f" strokeWidth={35} />
                <text x={it.x + fw / 2} y={it.z + fd / 2} fontSize={f} textAnchor="middle" dominantBaseline="middle" fill={it.mine && (furn === 'Negro' || furn === 'Nogal') ? '#fff' : '#222'} pointerEvents="none">{it.name.length > 16 ? `${it.name.slice(0, 15)}…` : it.name}</text>
              </g>
            )
          })}
          {fixtures.map((f) => {
            const w = walls[f.wall]
            if (!w) return null
            const x = w.ax + w.dx * f.pos + w.nx * 60, z = w.az + w.dz * f.pos + w.nz * 60
            const c = f.kind === 'agua' ? '#2f7fd1' : f.kind === 'desague' ? '#6b5b3e' : f.kind === 'gas' ? '#e0832b' : '#d13b3b'
            return <g key={f.id} pointerEvents="none"><circle cx={x} cy={z} r={55} fill="#fff" stroke={c} strokeWidth={22} /><text x={x} y={z} fontSize={70} textAnchor="middle" dominantBaseline="central" fill={c} fontWeight={700}>{f.kind === 'contacto' ? 'C' : f.kind === 'apagador' ? 'A' : f.kind === 'agua' ? 'H' : f.kind === 'desague' ? 'D' : 'G'}</text></g>
          })}
          {selIt && g && (() => {
            const { fw, fd } = foot(selIt)
            const cx = selIt.x + fw / 2, cz = selIt.z + fd / 2
            const lab = (x: number, z: number, v: number) => v > 0 && <text x={x} y={z} fontSize={fs * 0.85} textAnchor="middle" dominantBaseline="middle" fill="#1f6feb" pointerEvents="none">{Math.round(v / 10)}</text>
            return <g pointerEvents="none" stroke="#1f6feb" strokeWidth={10} strokeDasharray="30 25">
              {g.izq > 0 && <line x1={0} y1={cz} x2={selIt.x} y2={cz} />}{g.der > 0 && <line x1={selIt.x + fw} y1={cz} x2={room.largo} y2={cz} />}
              {g.arr > 0 && <line x1={cx} y1={0} x2={cx} y2={selIt.z} />}{g.aba > 0 && <line x1={cx} y1={selIt.z + fd} x2={cx} y2={room.ancho} />}
              {lab(selIt.x / 2, cz - fs * 0.6, g.izq)}{lab(selIt.x + fw + g.der / 2, cz - fs * 0.6, g.der)}{lab(cx + fs, selIt.z / 2, g.arr)}{lab(cx + fs, selIt.z + fd + g.aba / 2, g.aba)}
            </g>
          })()}
        </svg>
        <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">La raya negra es el frente del mueble. Lo punteado va colgado (tele, alacenas). Las bisagras izquierda o derecha son viendo esa pared desde adentro del cuarto. Los números azules son los centímetros libres hasta cada pared.</small></details>
        {warns.map((w) => <p key={w} className="note-box bad">{w}</p>)}

        {selIt && (
          <div className="design-tools">
            <strong>{selIt.name}{selIt.mine ? ` · ${money(priceOf(selIt))}` : ' · de referencia'}</strong>
            <label>Nombre<input key={`n${selIt.id}`} defaultValue={selIt.name} onChange={(e) => setItem(selIt.id, { name: e.target.value || 'Mueble' })} /></label>
            <div className="house-nums">
              <label>Ancho<input key={`w${selIt.id}${selIt.w}`} defaultValue={selIt.w} onBlur={(e) => { const v = num(e.target.value); if (v >= 50) setItem(selIt.id, { w: Math.round(v) }) }} inputMode="numeric" /></label>
              <label>Fondo<input key={`d${selIt.id}${selIt.d}`} defaultValue={selIt.d} onBlur={(e) => { const v = num(e.target.value); if (v >= 20) setItem(selIt.id, { d: Math.round(v) }) }} inputMode="numeric" /></label>
              <label>Alto<input key={`h${selIt.id}${selIt.h}`} defaultValue={selIt.h} onBlur={(e) => { const v = num(e.target.value), h = Math.max(altoMinimo(selIt), Math.round(v)); if (v >= 20) { e.target.value = String(h); setItem(selIt.id, { h }) } }} inputMode="numeric" /></label>
            </div>
            <div className="house-nums">
              <label>De la pared izq.<input key={`x${selIt.id}${selIt.x}`} defaultValue={selIt.x} onBlur={(e) => setItem(selIt.id, snapMove(room, selIt, num(e.target.value), selIt.z, 0))} inputMode="numeric" /></label>
              <label>De la pared de arriba<input key={`z${selIt.id}${selIt.z}`} defaultValue={selIt.z} onBlur={(e) => setItem(selIt.id, snapMove(room, selIt, selIt.x, num(e.target.value), 0))} inputMode="numeric" /></label>
              <label>Del piso<input key={`y${selIt.id}${selIt.y}`} defaultValue={selIt.y} onBlur={(e) => setItem(selIt.id, { y: Math.max(0, num(e.target.value)) })} inputMode="numeric" /></label>
            </div>
            {selIt.mine && (selIt.type === 'otro' || selIt.manualCents !== undefined) && <label>Precio a mano<input key={`p${selIt.id}`} defaultValue={selIt.manualCents !== undefined ? String(selIt.manualCents / 100) : ''} onBlur={(e) => { const c = parseMoney(e.target.value); setItem(selIt.id, c !== null && c > 0 ? { manualCents: c } : { manualCents: undefined }) }} inputMode="decimal" placeholder="$" /></label>}
            <div className="house-tools">
              <button type="button" className="link" onClick={() => change({ ...room, items: room.items.map((it) => (it.id === selIt.id ? rotate(room, it) : it)) })}><RotateCw size={14} aria-hidden /> Girar</button>
              <button type="button" className="link" onClick={() => add(newItem(selIt.ref, room, { ...selIt, id: crypto.randomUUID(), lineId: undefined }))}><Copy size={14} aria-hidden /> Otro igual</button>
              <label className="check"><input type="checkbox" checked={selIt.mine} onChange={(e) => setItem(selIt.id, { mine: e.target.checked, type: selIt.type ?? 'otro' })} /><span>Lo hago yo (se cobra)</span></label>
              <button type="button" className="link danger-link" onClick={() => { change({ ...room, items: room.items.filter((it) => it.id !== selIt.id) }); setSel(undefined) }}><Trash2 size={14} aria-hidden /> Quitar</button>
            </div>
          </div>
        )}
        <div className="quick">
          <button type="button" className="btn ghost small" disabled={!history.length} onClick={undo}><Undo2 size={16} aria-hidden /> Deshacer</button>
          <button type="button" className="btn ghost small" onClick={() => void imagePlan()}>Mandar plano</button>
        </div>
        <button type="button" className="btn ghost" onClick={() => void openPrint(`${room.name} · plano para instalar`, installerHtml(room, business.name, customer))}><Printer size={16} aria-hidden /> Plano para el instalador</button>
      </section>

      <section className="card form">
        <h2>Agregar muebles</h2>
        {groups.map((gname) => {
          const chips = <div className="chips wrap">{Object.entries(CATALOG).filter(([, c]) => c.group === gname).map(([k, c]) => <button key={k} type="button" className="chip" onClick={() => add(newItem(k, room))}>{c.name}</button>)}</div>
          return gname === 'Tuyos'
            ? <div key={gname}><small className="muted">Tuyos (se cobran)</small>{chips}</div>
            : <details key={gname} className="mini-fold"><summary>{gname} <small className="muted">· de referencia</small></summary>{chips}</details>
        })}
        {(saved.length > 0 || designs.length || kitchenDraft?.state.kitchen || designDraft?.state.design) && <>
          <small className="muted">De tus diseños 3D</small>
          <div className="chips wrap">
            {designDraft?.state.design && <button type="button" className="chip" onClick={() => add(fromDesign('Mueble diseñado', designDraft.state, room, designPrice(designDraft.state)))}>El que estás diseñando</button>}
            {kitchenDraft?.state.kitchen && <button type="button" className="chip" onClick={() => add(fromDesign('Cocina', kitchenDraft.state, room, designPrice(kitchenDraft.state)))}>La cocina 3D</button>}
            {designs.map((d) => <button key={d.id} type="button" className="chip" onClick={() => add(fromDesign(d.name, d.state, room, designPrice(d.state)))}>{d.name}</button>)}
          </div>
        </>}
        {casaHere.length > 0 && <button type="button" className="btn ghost small" onClick={() => change(fromHouse(room, casa?.lines ?? []))}>Traer lo apuntado en «Cotizar una casa» ({casaHere.length})</button>}
        <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">Los muebles «tuyos» sacan su precio igual que en Cotizar una casa. Para uno a la medida que no está, usa «Cajonera» o «Librero», cámbiale nombre y medidas y ponle precio a mano. <Link to="/disenar">Diseñar un mueble en 3D</Link></small></details>
      </section>

      <details className="card form fold-card">
        <summary><h2><Sparkles className="i-inline" aria-hidden /> Acomodar solo</h2></summary>
        <div className="chips wrap">
          {ARRANGE_PRESETS.map((p) => <button key={p.key} type="button" className="chip" onClick={() => setArr({ name: p.name, options: arrangeOptions(room, p.refs) })}>{p.name}</button>)}
          {room.items.length > 1 && <button type="button" className="chip" onClick={() => setArr({ name: 'Lo que ya tengo', options: arrangeOptions(room, room.items.map((it) => it.ref), room.items) })}>Lo que ya tengo</button>}
        </div>
        {arr && <>
          <small className="muted">{arr.name}: toca la que te guste (respeta puertas, ventanas y pasos de 90 cm hasta donde se puede).</small>
          <div className="plan-thumbs">{arr.options.map((items, i) => {
            const n = allWarnings({ ...room, items }).length
            return <button key={i} type="button" onClick={() => { change({ ...room, items }); setArr(undefined); setSel(undefined) }}><span dangerouslySetInnerHTML={{ __html: planSvg({ ...room, items }, { furn: furnHex, cotas: false }) }} /><strong>Acomodo {i + 1}</strong> · {n ? `${n} aviso${n > 1 ? 's' : ''}` : 'sin avisos'}</button>
          })}</div>
          <small className="muted">Si ya tenías muebles, se reemplazan (puedes deshacer). Luego muévelos a tu gusto.</small>
        </>}
      </details>

      <details className="card form fold-card" open={show3d} onToggle={(e) => setShow3d((e.currentTarget as HTMLDetailsElement).open)}>
        <summary><h2>Verlo en 3D <small className="muted">· {show3d ? (walk ? 'camina con las flechas' : 'gíralo con el dedo') : 'toca para abrir'}</small></h2></summary>
        {show3d && <>
        <Suspense fallback={<p className="loading">Cargando el 3D…</p>}>
          <Design3D view="cocina" boxes={view.boxes} W={view.W} H={view.H} D={view.D} color={furnHex} open={open} wallColor={room.wallColor} floorColor={room.floorColor} onCanvas={(c) => { canvas.current = c }} {...(walk && { walk: eye })} />
        </Suspense>
        <details className="mini-fold"><summary>Colores de muebles, paredes y piso</summary>
        <small className="muted">Muebles</small>
        <div className="chips wrap">{Object.keys(FURN).map((c) => <button key={c} type="button" className={`chip ${furn === c ? 'on' : ''}`} aria-pressed={furn === c} onClick={() => setFurn(c)}><span className="swatch" style={{ background: FURN[c] }} />{c}</button>)}</div>
        <small className="muted">Paredes</small>
        <div className="chips wrap">{Object.entries(WALLS).map(([n, c]) => <button key={n} type="button" className={`chip ${room.wallColor === c ? 'on' : ''}`} aria-pressed={room.wallColor === c} onClick={() => set({ wallColor: c })}><span className="swatch" style={{ background: c }} />{n}</button>)}</div>
        <small className="muted">Piso</small>
        <div className="chips wrap">{Object.entries(FLOORS).map(([n, c]) => <button key={n} type="button" className={`chip ${room.floorColor === c ? 'on' : ''}`} aria-pressed={room.floorColor === c} onClick={() => set({ floorColor: c })}><span className="swatch" style={{ background: c }} />{n}</button>)}</div>
        </details>
        <div className="quick">
          <button type="button" className="btn ghost" onClick={() => setWalk(!walk)}><Footprints size={16} aria-hidden /> {walk ? 'Ver desde afuera' : 'Caminar adentro'}</button>
          {!walk && <button type="button" className="btn ghost" onClick={() => setLow(!low)}>{low ? 'Paredes completas' : 'Paredes bajas'}</button>}
          <button type="button" className="btn ghost" onClick={() => setOpen(!open)}><DoorOpen size={16} aria-hidden /> {open ? 'Cerrar puertas' : 'Abrir puertas'}</button>
          <button type="button" className="btn primary" onClick={() => void image3d()}>Mandar imagen</button>
        </div>
        </>}
      </details>

      <section className="card form">
        <h2>Lo que se cobra{variants.length > 1 ? ` · ${activeName(room)}` : ''}</h2>
        {mine.length ? <ul className="moves">{mine.map((it) => <li key={it.id}><span>{it.name}<br /><small className="muted">{it.w} × {it.h} × {it.d} mm</small></span><strong>{priceOf(it) > 0 ? money(priceOf(it)) : <span className="neg">Sin precio</span>}</strong></li>)}</ul> : <p className="muted">Agrega algún mueble tuyo para que salga el precio.</p>}
        <div className="row-between"><strong>Total</strong><strong>{money(total)}</strong></div>
        <div className="two">
          <label>Cliente<input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Nombre" /></label>
          <label>Teléfono<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></label>
        </div>
        <div className="quick">
          <button type="button" className="btn primary" disabled={!mine.length} onClick={toCotizador}>Pasar al Cotizador</button>
          <button type="button" className="btn ghost" disabled={!mine.length} onClick={() => void toQuote()}>Guardar directo</button>
          <button type="button" className="btn ghost" disabled={!mine.length} onClick={toHouse}>Pasar a Cotizar una casa</button>
          <button type="button" className="btn ghost small" disabled={!mine.length} onClick={() => void navigator.clipboard?.writeText(roomText(room, (it) => money(priceOf(it)))).then(() => say('Lista copiada.'))}>Copiar lista</button>
        </div>
        <small className="muted">Los precios van sin flete.</small>
        {variants.length > 1 && <small className="muted">«Pasar al Cotizador» lleva la opción que estás viendo. «Guardar directo», con {variants.length} opciones, lleva la más barata y las demás como opciones: el cliente escoge desde su enlace.</small>}
        <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">«Pasar a Cotizar una casa» agrega estos muebles al cuarto «{room.name}» de la casa que estás apuntando (si ya estaban, solo se actualizan).</small></details>
        {err && <p className="error" role="alert">{err}</p>}
      </section>

      <details className="card form fold-card">
        <summary><h2>Planos guardados</h2></summary>
        <div className="quick">
          <button type="button" className="btn primary small" onClick={() => void saveRoom()}>Guardar este plano</button>
          <button type="button" className="btn ghost small" onClick={() => { change(newRoom()); setSel(undefined) }}>Cuarto nuevo</button>
          <Link to="/plano-casa" className="btn ghost small">Toda la casa</Link>
        </div>
        <SavedDocs items={saved} detail={(r) => `${(r.largo / 1000).toFixed(2)} × ${(r.ancho / 1000).toFixed(2)} m · ${r.items.length} ${r.items.length === 1 ? 'mueble' : 'muebles'}`} onOpen={(r) => { change(r); setSel(undefined); say(`Abriste «${r.name}».`) }} onRemove={(r) => void removeRoom(r)} />
      </details>
      </div>
      {toast}
    </>
  )
}
