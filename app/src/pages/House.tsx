import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Home, Plus, X } from 'lucide-react'
import { getContact } from '../data/contacts'
import { doorCut, houseTemplate, houseText, houseTotal, linePrice, lineQty, newHouseLine, saveHouseQuote } from '../data/house'
import { formatMoney, parseMoney } from '../data/money'
import { quoterSettings } from '../data/quoter'
import { getQuote } from '../data/quotes'
import { whatsappLink } from '../data/reminder'
import type { Business, HouseLine } from '../data/types'
import { useWakeLock } from '../ui/useTilt'

const IVA_RATE = 16
const num = (s: string) => parseFloat(String(s).replace(',', '.')) || 0
type Draft = { customer: string; phone: string; lines: HouseLine[]; iva: boolean; km: string }
const key = (b: Business) => `houselite-casa-${b.id}`
const load = (b: Business): Draft | undefined => { try { const d = JSON.parse(localStorage.getItem(key(b)) ?? 'null') as Draft | null; return d && Array.isArray(d.lines) ? d : undefined } catch { return undefined } }

/** Cotizar una casa: se va apuntando en la visita lo que lleva (puertas, cocina, closets…) y sale una sola cotización. */
export default function House({ business }: { business: Business }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const quoteId = params.get('id') ?? ''
  useWakeLock()
  const saved = quoteId ? undefined : load(business)
  const [customer, setCustomer] = useState(saved?.customer ?? '')
  const [phone, setPhone] = useState(saved?.phone ?? '')
  const [lines, setLines] = useState<HouseLine[]>(saved?.lines ?? houseTemplate())
  const [iva, setIva] = useState(saved?.iva ?? false)
  const [km, setKm] = useState(saved?.km ?? '0')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const money = (c: number) => formatMoney(c, business.currency)
  const { types, cfg } = quoterSettings(business)

  // Abrir una cotización de casa ya guardada para seguirla editando.
  const existing = useLiveQuery(async () => { if (!quoteId) return null; const q = await getQuote(quoteId); return q ? { q, c: await getContact(q.contactId) } : null }, [quoteId])
  useEffect(() => {
    if (!existing?.q.house) return
    setLines(existing.q.house); setCustomer(existing.c?.name ?? ''); setPhone(existing.c?.phone ?? ''); setIva(existing.q.taxRate > 0)
  }, [existing?.q.id]) // eslint-disable-line react-hooks/exhaustive-deps
  // Lo apuntado se guarda en el teléfono mientras se recorre la casa.
  useEffect(() => { if (!quoteId) try { localStorage.setItem(key(business), JSON.stringify({ customer, phone, lines, iva, km })) } catch { /* sin espacio */ } }, [business, quoteId, customer, phone, lines, iva, km])

  const set = (id: string, patch: Partial<HouseLine>) => setLines(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  const add = (type: string, name: string) => setLines([...lines, newHouseLine(type, name)])
  const sub = houseTotal(business, lines)
  const travel = Math.round(num(km) * 2 * cfg.km * 100)
  const total = Math.round((sub + travel) * (iva ? 1 + IVA_RATE / 100 : 1))
  const on = lines.filter((l) => l.on)
  const ADD: [string, string][] = [['puerta', 'Puerta'], ['closet', 'Closet'], ['cocina_inf', 'Cocina: bajos'], ['cocina_sup', 'Alacenas'], ['tv', 'Mueble de TV'], ['barra', 'Barra'], ['otro', 'Mueble de baño'], ['otro', 'Otro']]
  const extra = Object.entries(types).filter(([k]) => !ADD.some(([t]) => t === k) && k !== 'otro').map(([k, t]) => [k, t.n] as [string, string])

  async function save() {
    setBusy(true); setErr(''); setMsg('')
    try {
      const q = await saveHouseQuote(business, { customer, phone, lines, iva, ivaRate: IVA_RATE, km: num(km), quoteId: quoteId || undefined })
      if (!quoteId) try { localStorage.removeItem(key(business)) } catch { /* nada */ }
      navigate(`/cotizaciones/${q.id}`, { state: { nueva: !quoteId } })
    } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo guardar') }
    setBusy(false)
  }

  return (
    <>
      <h1><Home className="i-inline" aria-hidden /> Cotizar una casa</h1>
      <p className="muted">Recorre la casa y ve apuntando. Apaga lo que no se va a poner, corrige medidas y agrega lo que falte. Se va guardando solo en este teléfono.</p>
      <section className="card form">
        <div className="two">
          <label>Cliente<input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Nombre" /></label>
          <label>Teléfono<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="378 123 4567" /></label>
        </div>
      </section>

      {lines.map((l) => {
        const p = linePrice(business, l)
        const q = lineQty(business, l)
        const t = types[l.type]
        const perUnit = l.type !== 'otro' && t ? `por ${/metro/i.test(t.u) ? 'metro lineal' : /m²/i.test(t.u) ? 'm²' : 'pieza'}` : ''
        return (
          <section key={l.id} className={`card form house-line ${l.on ? '' : 'off'}`}>
            <div className="row-between">
              <label className="check house-head"><input type="checkbox" checked={l.on} aria-label={`Se pone: ${l.name}`} onChange={(e) => set(l.id, { on: e.target.checked })} /><span>{l.name || 'Mueble'}{l.place ? <small className="muted"> · {l.place}</small> : null}</span></label>
              <strong className="house-price">{l.on ? money(p.cents) : 'No va'}</strong>
              <button type="button" className="btn ghost small" aria-label={`Quitar ${l.name}`} onClick={() => setLines(lines.filter((x) => x.id !== l.id))}><X size={16} aria-hidden /></button>
            </div>
            {l.on && (
              <>
                <label>Qué es<input value={l.name} onChange={(e) => set(l.id, { name: e.target.value })} placeholder="Ej. Closet" /></label>
                <label>Dónde va<input value={l.place} onChange={(e) => set(l.id, { place: e.target.value })} placeholder="Ej. Recámara principal" /></label>
                <div className="house-nums">
                  <label>Ancho (m)<input defaultValue={l.ancho || ''} onChange={(e) => set(l.id, { ancho: num(e.target.value) })} inputMode="decimal" /></label>
                  <label>Alto (m)<input defaultValue={l.alto || ''} onChange={(e) => set(l.id, { alto: num(e.target.value) })} inputMode="decimal" /></label>
                  <label>Cuántos<input defaultValue={l.qty} onChange={(e) => set(l.id, { qty: Math.max(0, Math.round(num(e.target.value))) })} inputMode="numeric" /></label>
                </div>
                {l.type === 'puerta' && l.ancho > 0 && l.alto > 0 && <small className="muted">{doorCut(l)}</small>}
                <label>Precio por pieza, a mano <small className="muted">({p.auto ? `vacío = lo calcula el cotizador ${perUnit}: ${q.q} ${q.unit}` : l.manualCents === undefined ? 'este no tiene precio automático: ponlo aquí' : 'puesto a mano; bórralo para que lo calcule solo'})</small>
                  <input defaultValue={l.manualCents !== undefined ? (l.manualCents / 100).toString() : ''} onChange={(e) => set(l.id, { manualCents: e.target.value.trim() ? (parseMoney(e.target.value) ?? undefined) : undefined })} inputMode="decimal" placeholder={p.auto ? money(p.cents) : '$'} />
                </label>
                <label>Notas<input value={l.note} onChange={(e) => set(l.id, { note: e.target.value })} placeholder="Color, abre a la derecha, con chapa…" /></label>
              </>
            )}
          </section>
        )
      })}

      <section className="card form">
        <h3>Agregar</h3>
        <div className="chips wrap">{[...ADD, ...extra].map(([t, n]) => <button key={`${t}${n}`} type="button" className="chip" onClick={() => add(t in types ? t : 'otro', n)}><Plus size={14} aria-hidden /> {n}</button>)}</div>
      </section>

      <section className="card form">
        <div className="two">
          <label>Distancia a la casa (km)<input value={km} onChange={(e) => setKm(e.target.value)} inputMode="decimal" /></label>
          <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={iva} onChange={(e) => setIva(e.target.checked)} /><span>Con IVA</span></label>
        </div>
        <ul className="moves">
          <li><span>{on.length} {on.length === 1 ? 'trabajo' : 'trabajos'}</span><span>{money(sub)}</span></li>
          {travel > 0 && <li><span>Traslado</span><span>{money(travel)}</span></li>}
          {iva && <li><span>IVA {IVA_RATE}%</span><span>{money(total - sub - travel)}</span></li>}
        </ul>
        <p className="present-total"><span>Total</span><strong>{money(total)}</strong></p>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>{quoteId ? 'Actualizar cotización' : 'Guardar como cotización'}</button>
        <div className="quick">
          <a className="btn ghost" href={whatsappLink(houseText(business, customer, lines, money))} target="_blank" rel="noopener noreferrer">Mandarme la lista</a>
          {!quoteId && <button type="button" className="btn ghost" onClick={() => { setLines(houseTemplate()); setCustomer(''); setPhone(''); setKm('0'); setMsg('Lista nueva con lo de una casa típica.') }}>Empezar de nuevo</button>}
        </div>
        {err && <p className="error" role="alert">{err}</p>}
        {msg && <p className="success" role="status">{msg}</p>}
        <small className="muted">Los precios salen de «Mis costos» del Cotizador (por metro lineal o por pieza). Para el despiece exacto de un mueble, cotízalo después en Bases. <Link to="/cotizador">Ir al Cotizador</Link></small>
      </section>
    </>
  )
}
