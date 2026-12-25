import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, Camera, Copy, Plus, X } from 'lucide-react'
import { createAppointment } from '../data/agenda'
import { dayKey, formatDayLong } from '../data/dates'
import { BUILTIN_TEMPLATES, boxLabels, byRoom, duplicateLine, freshLines, installPlan, listHouseTemplates, moveLine, multiHouse, pricePerM2, removeHouseTemplate, saveHouseTemplate, volumeDiscount } from '../data/house2'
import { readHousePlan, type PlanRead } from '../sync/assistant'
import { shrinkPhoto } from '../ui/photoShrink'
import { escHtml, openPrint } from '../ui/printHtml'
import DateInput from '../ui/DateInput'
import { getContact } from '../data/contacts'
import { abrirCasa, casaDeHoy, casaSubtotal, doorCut, faltaPrecio, houseTemplate, houseText, linePrice, lineQty, newHouseLine, saveHouseQuote, trabajosTexto, vaAparte, viajeCents, type Viaje } from '../data/house'
import { formatMoney, parseMoney } from '../data/money'
import { quoterSettings } from '../data/quoter'
import { getQuote, getQuoteItems, listQuotes } from '../data/quotes'
import { whatsappLink } from '../data/reminder'
import type { Business, HouseLine } from '../data/types'
import { useWakeLock } from '../ui/useTilt'
import LaserButton from '../ui/LaserButton'
import { explicar } from '../ui/forms'

const IVA_RATE = 16
const num = (s: string) => parseFloat(String(s).replace(',', '.')) || 0
type Draft = { customer: string; phone: string; lines: HouseLine[]; iva: boolean; km: string; m2?: string; casas?: string; desc?: string }
const key = (b: Business) => `houselite-casa-${b.id}`
const load = (b: Business): Draft | undefined => { try { const d = JSON.parse(localStorage.getItem(key(b)) ?? 'null') as Draft | null; return d && Array.isArray(d.lines) ? d : undefined } catch { return undefined } }

/** Cotizar una casa: se va apuntando en la visita lo que lleva (puertas, cocina, closets…) y sale una sola cotización. */
/** La lista típica, pero sin nada marcado: el total empieza en cero y se palomea lo que sí va. */
const blankHouse = () => houseTemplate().map((l) => ({ ...l, on: false }))

export default function House({ business }: { business: Business }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const quoteId = params.get('id') ?? ''
  useWakeLock()
  const saved = quoteId ? undefined : load(business)
  const [customer, setCustomer] = useState(saved?.customer ?? '')
  const [phone, setPhone] = useState(saved?.phone ?? '')
  const [lines, setLines] = useState<HouseLine[]>(saved?.lines ?? blankHouse())
  const [iva, setIva] = useState(saved?.iva ?? false)
  const [ivaRate, setIvaRate] = useState(IVA_RATE)
  const [km, setKm] = useState(saved?.km ?? '0')
  const [viaje, setViaje] = useState<Viaje>()
  const [m2, setM2] = useState(saved?.m2 ?? '')
  const [casas, setCasas] = useState(saved?.casas ?? '1')
  const [desc, setDesc] = useState(saved?.desc ?? '')
  const [tplName, setTplName] = useState('')
  const [editing, setEditing] = useState<string>()
  const [closed, setClosed] = useState<Set<string>>(() => new Set(byRoom(business, lines).slice(1).map((g) => g.room)))
  const [plan, setPlan] = useState<PlanRead & { preview: string }>()
  const [reading, setReading] = useState(false)
  const [start, setStart] = useState(() => dayKey(Date.now(), business.timezone))
  const [instPct, setInstPct] = useState('25')
  const allQuotes = useLiveQuery(() => listQuotes(business.id), [business.id])
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const money = (c: number) => formatMoney(c, business.currency)
  const { types, cfg } = quoterSettings(business)

  // Abrir una cotización de casa ya guardada para seguirla editando.
  const existing = useLiveQuery(async () => { if (!quoteId) return null; const q = await getQuote(quoteId); return q ? { q, c: await getContact(q.contactId), items: await getQuoteItems(quoteId) } : null }, [quoteId])
  useEffect(() => {
    if (!existing?.q.house) return
    // Llega con lo que ya se le cobró: solo cambia de precio lo que se toque.
    const g = abrirCasa(existing.q, existing.items)
    setLines(g.lines); setKm(String(g.km)); setViaje(g.viaje); if (existing.q.taxRate > 0) setIvaRate(existing.q.taxRate)
    setCustomer(existing.c?.name ?? ''); setPhone(existing.c?.phone ?? ''); setIva(existing.q.taxRate > 0)
    setM2(existing.q.houseInfo?.m2 ? String(existing.q.houseInfo.m2) : ''); setCasas(String(existing.q.houseInfo?.casas ?? 1)); setDesc((existing.q.houseInfo?.casas ?? 1) > 1 ? String(existing.q.houseInfo?.descPct ?? 0) : '')
  }, [existing?.q.id]) // eslint-disable-line react-hooks/exhaustive-deps
  // Lo apuntado se guarda en el teléfono mientras se recorre la casa.
  useEffect(() => { if (!quoteId) try { localStorage.setItem(key(business), JSON.stringify({ customer, phone, lines, iva, km, m2, casas, desc })) } catch { /* sin espacio */ } }, [business, quoteId, customer, phone, lines, iva, km, m2, casas, desc])

  const set = (id: string, patch: Partial<HouseLine>) => setLines(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  const add = (type: string, name: string) => { const l = newHouseLine(type, name); setLines([...lines, l]); setEditing(l.id) }
  const nCasas = Math.max(1, Math.round(num(casas)))
  const descPct = nCasas > 1 ? (desc.trim() ? Math.max(0, Math.min(50, num(desc))) : volumeDiscount(nCasas)) : 0
  const multi = multiHouse(business, lines, nCasas, descPct)
  const sub = multi.totalCents
  const travel = viajeCents(business, num(km), viaje)
  const perM2 = num(m2) > 0 ? Math.round(multi.oneCents / num(m2)) : 0
  const avgM2 = allQuotes ? pricePerM2(allQuotes) : { avgCents: 0, n: 0 }
  const own = listHouseTemplates(business)
  const days = installPlan(business, lines, start, cfg.hDia || 8, Math.max(5, Math.min(100, num(instPct) || 25)))
  const kitchen = (t: string) => t === 'cocina_inf' || t === 'cocina_sup'
  const applyTemplate = (v: string) => {
    if (!v) return
    const b = BUILTIN_TEMPLATES.find((t) => t.id === v)
    const o = own.find((t) => t.id === v)
    const next = b ? b.make() : o ? freshLines(o.lines) : undefined
    if (next) { setLines(next); setMsg(`Lista cambiada a «${b?.name ?? o?.name}».`) }
  }
  async function readPlanPhoto(file: File) {
    setReading(true); setErr(''); setPlan(undefined)
    try {
      const ph = await shrinkPhoto(file, 2000, 0.85)
      const r = await readHousePlan({ image: ph.data, mediaType: 'image/jpeg', text: '', types: Object.entries(types).filter(([k]) => k !== 'otro').map(([k, t]) => ({ key: k, name: t.n })) })
      setPlan({ ...r, preview: ph.preview })
    } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo leer el plano') }
    setReading(false)
  }
  const applyPlan = (replace: boolean) => {
    if (!plan) return
    const got: HouseLine[] = plan.lines.map((l) => ({ id: crypto.randomUUID(), on: true, type: l.type in types || l.type === 'puerta' ? l.type : 'otro', name: l.name, place: l.place, ancho: l.ancho, alto: l.alto, tv: 4, qty: l.qty, note: l.note, ...(l.corners ? { corners: l.corners } : {}) }))
    setLines(replace ? got : [...lines, ...got])
    if (plan.m2 > 0) setM2(String(plan.m2))
    setPlan(undefined); setMsg(`Se agregaron ${got.length} renglones del plano. Revisa las medidas.`)
  }
  const printLabels = () => void openPrint(`Etiquetas · ${customer || 'Casa'}`, `<div class="grid">${boxLabels(lines, customer).map((b) => `<div class="lab" style="display:block"><b style="font-size:16px">${escHtml(b.room)}</b><br>${escHtml(b.what)}<br><b>Caja ${b.n} de ${b.of}</b>${b.customer ? `<br><small>${escHtml(b.customer)}</small>` : ''}</div>`).join('')}</div>`)
  async function scheduleInstall() {
    setErr('')
    try {
      for (const d of days) await createAppointment(business.id, { kind: 'instalar', date: d.date, time: '09:00', title: customer || 'Casa', note: `${d.rooms.join(', ')}: ${d.lines.map((l) => l.name).join(', ')}`, ...(existing?.q && { contactId: existing.q.contactId, linkId: existing.q.id }) })
      setMsg(`Se agendaron ${days.length} ${days.length === 1 ? 'día' : 'días'} de instalación en la Agenda.`)
    } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo agendar') }
  }
  const conIva = (c: number) => Math.round(c * (iva ? 1 + ivaRate / 100 : 1))
  const total = conIva(sub + travel)
  // Una casa guardada conserva lo que ya se cobró; si hoy sale en otra cosa, se dice.
  const hoy = quoteId ? conIva(casaSubtotal(business, casaDeHoy(lines), nCasas, descPct) + viajeCents(business, num(km))) : total
  const on = lines.filter((l) => l.on)
  const ADD: [string, string][] = [['puerta', 'Puerta'], ['closet', 'Closet'], ['cocina_inf', 'Cocina: bajos'], ['cocina_sup', 'Alacenas'], ['tv', 'Mueble de TV'], ['barra', 'Barra'], ['otro', 'Mueble de baño'], ['otro', 'Otro']]
  const extra = Object.entries(types).filter(([k]) => !ADD.some(([t]) => t === k) && k !== 'otro').map(([k, t]) => [k, t.n] as [string, string])

  async function save() {
    setBusy(true); setErr(''); setMsg('')
    try {
      const q = await saveHouseQuote(business, { customer, phone, lines, iva, ivaRate, km: num(km), viaje, quoteId: quoteId || undefined, m2: num(m2), casas: nCasas, descPct })
      if (!quoteId) try { localStorage.removeItem(key(business)) } catch { /* nada */ }
      navigate(`/cotizaciones/${q.id}`, { state: { nueva: !quoteId } })
    } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo guardar'); showWhatFails() }
    setBusy(false)
  }
  /** Lleva a lo que no dejó guardar: el nombre del cliente o el renglón prendido que no tiene precio. */
  function showWhatFails() {
    if (!customer.trim()) { const el = document.getElementById('casa-cliente'); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); el?.focus({ preventScroll: true }); return }
    const zero = lines.find((l) => faltaPrecio(business, l, lines))
    if (!zero) return
    const room = byRoom(business, lines).find((g) => g.lines.some((l) => l.id === zero.id))?.room
    if (room !== undefined) setClosed((c) => { const n = new Set(c); n.delete(room); return n })
    setEditing(zero.id)
    // El renglón se pinta al abrir su cuarto: se espera a que exista para llevar la pantalla ahí.
    requestAnimationFrame(() => document.getElementById(`casa-${zero.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
  }

  return (
    <>
      <h1>Cotizar una casa</h1>
      <p className="muted">Recorre la casa y ve apuntando. Apaga lo que no se va a poner, corrige medidas y agrega lo que falte. Se va guardando solo en este teléfono.</p>
      <section className="card form">
        <div className="two">
          <label>Cliente<input id="casa-cliente" value={customer} onChange={(e) => { setCustomer(e.target.value); setErr('') }} placeholder="Nombre" /></label>
          <label>Teléfono<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="378 123 4567" /></label>
        </div>
        <LaserButton />
        <Link to="/plano-casa" className="link">Plano de toda la casa (cuartos juntos en 3D)</Link>
      </section>
      {hoy !== total && (
        <div className="note-box warn price-drift" role="status">
          <p>Se respeta el precio que ya le diste al cliente ({money(total)}). Calculado hoy sale en <strong>{money(hoy)}</strong>.</p>
          <div className="price-drift-btns"><button type="button" className="btn ghost small" onClick={() => { setLines(casaDeHoy(lines)); setViaje(undefined) }}>Usar el de hoy</button></div>
        </div>
      )}
      <p className="tab-help">Palomea lo que sí va en esta casa y corrige sus medidas. Lo que no palomees no se cobra.</p>

      <section className="card form">
        <label>Empezar con<select value="" onChange={(e) => applyTemplate(e.target.value)}><option value="">Elige una lista…</option><optgroup label="De fábrica">{BUILTIN_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>{own.length > 0 && <optgroup label="Mis plantillas">{own.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}</select></label>
        <label className="btn ghost photo-add"><Camera className="i-inline" aria-hidden /> {reading ? 'Leyendo el plano…' : 'Llenar desde una foto del plano'}
          <input type="file" accept="image/*" hidden disabled={reading} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void readPlanPhoto(f) }} />
        </label>
        {plan && (
          <div className="note-box">
            <img src={plan.preview} alt="Plano" style={{ maxWidth: 160, borderRadius: 8 }} />
            <p><strong>Encontré {plan.lines.length} cosas{plan.m2 ? ` y ${plan.m2} m² de construcción` : ''}.</strong> Confianza {plan.confidence}.</p>
            <ul>{plan.lines.slice(0, 12).map((l, i) => <li key={i}>{l.qty > 1 ? `${l.qty} × ` : ''}{l.name} · {l.place} · {l.ancho}{l.alto ? ` × ${l.alto}` : ''} m</li>)}{plan.lines.length > 12 && <li>…y {plan.lines.length - 12} más</li>}</ul>
            {plan.assumptions.length > 0 && <small>Supuse: {plan.assumptions.join(' ')}</small>}
            <div className="quick">
              <button type="button" className="btn primary small" disabled={!plan.lines.length} onClick={() => applyPlan(true)}>Usar en lugar de la lista</button>
              <button type="button" className="btn ghost small" disabled={!plan.lines.length} onClick={() => applyPlan(false)}>Agregar a la lista</button>
            </div>
          </div>
        )}
        <details>
          <summary>Guardar esta lista como plantilla</summary>
          <div className="fav-row">
            <input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Ej. Casa del fraccionamiento Los Pinos" aria-label="Nombre de la plantilla" />
            <button type="button" className="btn primary small" disabled={!tplName.trim()} onClick={() => void saveHouseTemplate(business.id, tplName, lines).then(() => { setMsg(`Plantilla «${tplName.trim()}» guardada.`); setTplName('') }, (e) => setErr(explicar(e, 'guardar la plantilla')))}>Guardar</button>
          </div>
          {own.length > 0 && <ul className="moves">{own.map((t) => <li key={t.id}><span>{t.name} <small className="muted">· {t.lines.length} renglones</small></span><button type="button" className="link danger-link" onClick={() => void removeHouseTemplate(business.id, t.id)}>Quitar</button></li>)}</ul>}
        </details>
      </section>

      {byRoom(business, lines).map((g) => (<details key={g.room} className="house-room" open={!closed.has(g.room)} onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; setClosed((c) => { const n = new Set(c); if (o) n.delete(g.room); else n.add(g.room); return n }) }}>
      <summary><span>{g.room} <small className="muted">· {g.lines.filter((l) => l.on).length} de {g.lines.length}</small></span><span><Link className="link small-link" to={`/plano?cuarto=${encodeURIComponent(g.room)}`} onClick={(e) => e.stopPropagation()}>Plano</Link> <strong>{money(g.cents)}</strong></span></summary>
      {g.lines.map((l) => {
        const p = linePrice(business, l, lines)
        const q = lineQty(business, l)
        const t = types[l.type]
        const perUnit = l.type !== 'otro' && t ? `por ${/metro/i.test(t.u) ? 'metro lineal' : /m²/i.test(t.u) ? 'm²' : 'pieza'}` : ''
        return (
          <section key={l.id} id={`casa-${l.id}`} className={`card form house-line ${l.on ? '' : 'off'}`}>
            <div className="row-between">
              <label className="check house-head"><input type="checkbox" checked={l.on} aria-label={`Se pone: ${l.name}`} onChange={(e) => set(l.id, { on: e.target.checked })} /><span>{l.name || 'Mueble'}</span></label>
              <strong className="house-price">{l.on ? (faltaPrecio(business, l, lines) ? 'Falta precio' : money(p.cents)) : 'No va'}</strong>
              <button type="button" className="btn ghost small" aria-label={`Quitar ${l.name}`} onClick={() => setLines(lines.filter((x) => x.id !== l.id))}><X size={16} aria-hidden /></button>
            </div>
            {editing !== l.id && l.on && <button type="button" className="house-sum" onClick={() => setEditing(l.id)}>{l.ancho > 0 ? `${l.ancho}${l.alto > 0 ? ` × ${l.alto}` : ''} m` : 'Sin medida'}{l.qty > 1 ? ` · ${l.qty} piezas` : ''}{vaAparte(l, nCasas) ? ` para las ${nCasas} casas` : ''}{l.note.trim() ? ` · ${l.note.trim()}` : ''} <span className="link">Editar</span></button>}
            {editing === l.id && <div className="house-tools">
              <button type="button" className="link" onClick={() => setLines(duplicateLine(lines, l.id))}><Copy size={16} aria-hidden /> Otro igual</button>
              <button type="button" className="link" aria-label="Subir" onClick={() => setLines(moveLine(lines, l.id, -1))}><ArrowUp size={18} aria-hidden /></button>
              <button type="button" className="link" aria-label="Bajar" onClick={() => setLines(moveLine(lines, l.id, 1))}><ArrowDown size={18} aria-hidden /></button>
              <button type="button" className="link" onClick={() => setEditing(undefined)}>Listo</button>
            </div>}
            {l.on && editing === l.id && (
              <>
                <label>Qué es<input value={l.name} onChange={(e) => set(l.id, { name: e.target.value })} placeholder="Ej. Closet" /></label>
                <label>Dónde va<input value={l.place} onChange={(e) => set(l.id, { place: e.target.value })} placeholder="Ej. Recámara principal" /></label>
                <div className="house-nums">
                  <label>Ancho (m)<input defaultValue={l.ancho || ''} onChange={(e) => set(l.id, { ancho: num(e.target.value) })} inputMode="decimal" data-unit="m" /></label>
                  <label>Alto (m)<input defaultValue={l.alto || ''} onChange={(e) => set(l.id, { alto: num(e.target.value) })} inputMode="decimal" data-unit="m" /></label>
                  <label>{vaAparte(l, nCasas) ? 'En total' : 'Cuántos'}<input defaultValue={l.qty} onChange={(e) => set(l.id, { qty: Math.max(0, Math.round(num(e.target.value))) })} inputMode="numeric" /></label>
                </div>
                {l.type === 'puerta' && l.ancho > 0 && l.alto > 0 && <small className="muted">{doorCut(l)}</small>}
                {kitchen(l.type) && <label>Forma<select value={l.corners ?? 0} onChange={(e) => set(l.id, { corners: +e.target.value || undefined })}><option value={0}>Recta</option><option value={1}>En L (ancho = los dos muros)</option><option value={2}>En U (ancho = los tres muros)</option></select></label>}
                {kitchen(l.type) && (l.corners ?? 0) > 0 && <small className="muted">Se cobran {q.q} m: ya se quitó la esquina que se cuenta en los dos muros.</small>}
                <label>Precio por pieza, a mano <small className="muted">({p.auto ? `vacío = lo calcula el cotizador ${perUnit}: ${q.q} ${q.unit}` : l.manualCents === undefined ? 'este no tiene precio automático: ponlo aquí' : 'puesto a mano; bórralo para que lo calcule solo'})</small>
                  <input defaultValue={l.manualCents !== undefined ? (l.manualCents / 100).toString() : ''} onChange={(e) => set(l.id, { manualCents: e.target.value.trim() ? (parseMoney(e.target.value) ?? undefined) : undefined })} inputMode="decimal" placeholder={p.auto ? money(p.cents) : '$'} />
                </label>
                <label>Cajas o paquetes <small className="muted">(para las etiquetas)</small><input defaultValue={l.cajas ?? 1} onChange={(e) => set(l.id, { cajas: Math.max(1, Math.round(num(e.target.value))) })} inputMode="numeric" style={{ maxWidth: 90 }} /></label>
                <label>Notas<input value={l.note} onChange={(e) => set(l.id, { note: e.target.value })} placeholder="Color, abre a la derecha, con chapa…" /></label>
              </>
            )}
          </section>
        )
      })}
      </details>))}

      <div className="sticky-total house-bar">
        {err && <p className="error" role="alert">{err}</p>}
        <span>{trabajosTexto(lines, nCasas)}<br /><strong>{money(total)}</strong></span>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>{quoteId ? 'Actualizar' : 'Guardar'}</button>
      </div>

      <section className="card form">
        <h3>Agregar</h3>
        <div className="chips wrap">{[...ADD, ...extra].map(([t, n]) => <button key={`${t}${n}`} type="button" className="chip" onClick={() => add(t in types ? t : 'otro', n)}><Plus size={14} aria-hidden /> {n}</button>)}</div>
      </section>

      <details className="card form fold-card">
        <summary><h2>Precio por m²</h2></summary>
        <label>Metros de construcción de la casa<input value={m2} onChange={(e) => setM2(e.target.value)} inputMode="decimal" placeholder="Ej. 120" /></label>
        {perM2 > 0 && <p className="note-box">Esta casa sale a <strong>{money(perM2)} por m²</strong> de construcción.</p>}
        {avgM2.n > 0 && <small className="muted">En tus {avgM2.n} {avgM2.n === 1 ? 'casa cotizada' : 'casas cotizadas'} cobras en promedio {money(avgM2.avgCents)} por m²{num(m2) > 0 ? `: para ${num(m2)} m² serían unos ${money(Math.round(avgM2.avgCents * num(m2)))}` : ''}. Úsalo para dar un estimado por teléfono.</small>}
      </details>

      <details className="card form fold-card">
        <summary><h2>Varias casas iguales</h2></summary>
        <div className="two">
          <label>Cuántas casas<input value={casas} onChange={(e) => setCasas(e.target.value)} inputMode="numeric" /></label>
          <label>Descuento (%)<input value={desc} onChange={(e) => setDesc(e.target.value)} inputMode="decimal" placeholder={nCasas > 1 ? `${volumeDiscount(nCasas)} sugerido` : '0'} /></label>
        </div>
        {nCasas > 1 && (
          <ul className="moves">
            <li><span>Cada casa</span><span>{money(Math.round(multi.oneCents * (1 - descPct / 100)))}</span></li>
            <li><span>{nCasas} casas{descPct ? ` con ${descPct} % menos` : ''}</span><strong>{money(multi.totalCents - multi.aparteCents)}</strong></li>
            {multi.aparteCents > 0 && <li><span>Aparte, una sola vez</span><span>{money(multi.aparteCents)}</span></li>}
            {multi.savedCents > 0 && <li><span>Le ahorras al cliente</span><span>{money(multi.savedCents)}</span></li>}
            <li><span>Material de todas</span><span>{money(multi.materialCents)}</span></li>
            <li><span>Trabajo</span><span>{multi.hours} h · unas {multi.weeks} semanas</span></li>
          </ul>
        )}
      </details>

      <details className="card form fold-card">
        <summary><h2>Plan de instalación</h2></summary>
        <div className="two">
          <label>Empezar el<DateInput value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label>Instalar es el % de las horas<input value={instPct} onChange={(e) => setInstPct(e.target.value)} inputMode="numeric" /></label>
        </div>
        {days.length > 0 ? <ul className="moves">{days.map((d) => <li key={d.date}><span><strong>{formatDayLong(d.date)}</strong><br /><small className="muted">{d.rooms.join(', ')} · {d.lines.map((l) => l.name).join(', ')}</small></span><small>{d.hours} h</small></li>)}</ul> : <p className="muted">Prende algún renglón para armar el plan.</p>}
        <div className="quick">
          <button type="button" className="btn ghost" disabled={!days.length} onClick={() => void scheduleInstall()}>Agendar estos días</button>
          <button type="button" className="btn ghost" disabled={!on.length} onClick={printLabels}>Imprimir etiquetas por cuarto</button>
        </div>
        <small className="muted">Un cuarto por día hasta llenar tus {cfg.hDia || 8} horas, sin domingos. Ajusta el % si tus instalaciones tardan más o menos.</small>
      </details>

      <section className="card form">
        <div className="two">
          <label>Distancia a la casa (km)<input value={km} onChange={(e) => setKm(e.target.value)} inputMode="decimal" /></label>
          <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={iva} onChange={(e) => setIva(e.target.checked)} /><span>Con IVA</span></label>
        </div>
        <ul className="moves">
          <li><span>{trabajosTexto(lines, nCasas)}</span><span>{money(sub)}</span></li>
          {travel > 0 && <li><span>Traslado</span><span>{money(travel)}</span></li>}
          {iva && <li><span>IVA {ivaRate}%</span><span>{money(total - sub - travel)}</span></li>}
        </ul>
        <p className="present-total"><span>Total</span><strong>{money(total)}</strong></p>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>{quoteId ? 'Actualizar cotización' : 'Guardar como cotización'}</button>
        <div className="quick">
          <a className="btn ghost" href={whatsappLink(houseText(business, customer, lines, money, nCasas, descPct, travel))} target="_blank" rel="noopener noreferrer">Mandarme la lista</a>
          {!quoteId && <button type="button" className="btn ghost" onClick={() => { setLines(blankHouse()); setCustomer(''); setPhone(''); setKm('0'); setM2(''); setCasas('1'); setDesc(''); setMsg('Lista nueva con lo de una casa típica.') }}>Empezar de nuevo</button>}
        </div>
        {msg && <p className="success" role="status">{msg}</p>}
        <details className="mini-fold tip"><summary>¿Cómo funciona?</summary><small className="muted">Los precios salen de «Mis costos» del Cotizador (por metro lineal o por pieza). Para el despiece exacto de un mueble, búscalo por su nombre en el Cotizador. <Link to="/cotizador">Ir al Cotizador</Link></small></details>
      </section>
    </>
  )
}
