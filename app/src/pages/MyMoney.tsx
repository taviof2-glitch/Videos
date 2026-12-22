import MoneyInput, { liveMoney } from '../ui/MoneyInput'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { dayKey, dayRange, formatDay, periodDays, periodLabel, periodRange, shiftAnchor } from '../data/dates'
import { formatMoney, parseMoney } from '../data/money'
import { addMove, businessSplit, cfgOf, listMoves, owed, PERSONAL_CATS, pocket, removeMove, saveCfg, syncOwnerPay, type PKind, type PMove } from '../data/personal'
import type { Business, PaymentMethod } from '../data/types'
import { useAnchor, useToday } from '../ui/useToday'
import { COBRADO, GASTADO } from '../ui/words'
import DateInput from '../ui/DateInput'
import Fold from '../ui/Fold'

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const KIND_LABEL: Record<PKind, string> = { gasto: 'Gasto mío', ingreso: 'Otro ingreso mío', retiro: 'Me pagué del negocio' }
/** De dónde sale lo que te pagas: de la caja o del banco (así cuadra el corte de caja). */
const PAY_METHODS: { value: PaymentMethod; label: string }[] = [{ value: 'cash', label: 'Efectivo' }, { value: 'transfer', label: 'Transferencia' }]

function MethodSeg({ value, onChange }: { value: PaymentMethod; onChange: (m: PaymentMethod) => void }) {
  return (
    <div className="seg" role="tablist" aria-label="Cómo te lo pagaste">
      {PAY_METHODS.map((m) => <button key={m.value} type="button" role="tab" aria-selected={value === m.value} onClick={() => onChange(m.value)}>{m.label}</button>)}
    </div>
  )
}

/**
 * Mi dinero: de cada cobro del negocio sale tu sueldo; aquí ves cuánto le queda al negocio, cuánto te debe y llevas tus
 * gastos personales. Nada de esta pantalla cambia el balance del negocio.
 */
export default function MyMoney({ business }: { business: Business }) {
  const today = useToday(business.timezone)
  const cfg = cfgOf(business, today)
  const [anchor, setAnchor] = useAnchor(today)
  const days = periodDays('month', anchor)!
  const split = useLiveQuery(() => businessSplit(business, cfg, periodRange('month', anchor, business.timezone)), [business, anchor, cfg.mode, cfg.pct])
  const sinceSplit = useLiveQuery(() => businessSplit(business, cfg, { from: dayRange(cfg.desde, business.timezone).from }), [business, cfg.desde, cfg.mode, cfg.pct])
  const moves = useLiveQuery(() => listMoves(business.id), [business.id]) ?? []
  const pk = pocket(moves, days.start, days.end)
  const debe = sinceSplit ? owed(sinceSplit.sueldoCents, moves, cfg.desde) : undefined
  const monthMoves = moves.filter((m) => m.date >= days.start && m.date <= days.end).sort((a, b) => b.date.localeCompare(a.date))
  const money = (c: number) => formatMoney(c, business.currency)

  // Los pagos que ya te habías hecho sin gasto de nómina, se anotan en el negocio.
  useEffect(() => { void syncOwnerPay(business.id) }, [business.id])
  const [kind, setKind] = useState<PKind>('gasto')
  const [amount, setAmount] = useState('')
  const [concept, setConcept] = useState('')
  const [cat, setCat] = useState<string>('Comida')
  const [date, setDate] = useAnchor(today)
  const [method, setMethod] = useState<PaymentMethod>('cash')
  // «Me pagué»: primero se confirma cuánto y cómo; un solo toque ya no anota nómina.
  const [pay, setPay] = useState<{ amount: string; method: PaymentMethod }>()
  // La X pide un segundo toque; se desarma sola a los 3 segundos.
  const [sure, setSure] = useState('')
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(''), 3000); return () => clearTimeout(t) }, [sure])
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [payMsg, setPayMsg] = useState('')
  const [payErr, setPayErr] = useState('')
  // Mientras se guarda o se borra algo no se acepta otro toque: dos toques seguidos anotaban dos retiros.
  const [busy, setBusy] = useState(false)

  const RETIRO_OK = 'Listo: entró a tu bolsa y en el negocio quedó como gasto de Nómina.'
  async function save() {
    if (busy) return
    setErr(''); setMsg('')
    setBusy(true)
    try {
      await addMove(business.id, { kind, amountCents: parseMoney(amount) ?? 0, concept: concept || (kind === 'retiro' ? 'Mi sueldo' : ''), category: kind === 'gasto' ? cat : kind === 'retiro' ? 'Sueldo' : 'Ingreso', date, ...(kind === 'retiro' && { method }) })
      setAmount(''); setConcept('')
      setMsg(kind === 'gasto' ? 'Gasto anotado en tu bolsa.' : kind === 'retiro' ? RETIRO_OK : 'Ingreso anotado.')
    } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo guardar') } finally { setBusy(false) }
  }
  /** Lo que te debe el negocio, ya confirmado el monto y la forma de pago. */
  async function payMe() {
    if (busy || !pay) return
    setPayErr('')
    setBusy(true)
    try {
      await addMove(business.id, { kind: 'retiro', amountCents: parseMoney(pay.amount) ?? 0, concept: 'Mi sueldo', category: 'Sueldo', date: today, method: pay.method })
      setPay(undefined)
      setPayMsg(RETIRO_OK)
    } catch (e) { setPayErr(e instanceof Error ? e.message : 'No se pudo guardar') } finally { setBusy(false) }
  }
  async function remove(m: PMove) {
    if (busy) return
    if (sure !== m.id) { setSure(m.id); return }
    setErr(''); setMsg(''); setSure('')
    setBusy(true)
    try { await removeMove(m) } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo borrar') } finally { setBusy(false) }
  }
  const top = Math.max(1, ...pk.byCat.map((c) => c.cents))

  return (
    <>
      <h1>Mi dinero</h1>
      <p className="muted">Tu sueldo sale solo de lo que cobra el negocio. Lo que te pagas sale del negocio: se anota como gasto de «Nómina» en su balance. Tus gastos personales sí van aparte y no tocan el negocio.</p>

      <div className="month-nav">
        <button type="button" className="btn ghost small" aria-label="Mes anterior" onClick={() => setAnchor(shiftAnchor('month', anchor, -1))}><ChevronLeft size={18} aria-hidden /></button>
        <strong>{cap(periodLabel('month', anchor))}</strong>
        <button type="button" className="btn ghost small" aria-label="Mes siguiente" disabled={days.end >= today} onClick={() => setAnchor(shiftAnchor('month', anchor, 1))}><ChevronRight size={18} aria-hidden /></button>
      </div>

      <section className="card">
        <h2>El negocio y tú</h2>
        <ul className="moves">
          <li><span>{COBRADO}</span><strong className="money">{split ? money(split.cobradoCents) : '…'}</strong></li>
          <li><span>{GASTADO}</span><strong className={`money ${split?.gastosCents ? 'neg' : ''}`}>{split ? `${split.gastosCents ? '−' : ''}${money(split.gastosCents)}` : '…'}</strong></li>
          <li><span>Tu sueldo <small className="muted">(de cada cobro{split?.pagadoCents ? `; ya te pagaste ${money(split.pagadoCents)} como nómina` : ''})</small></span><strong className="money">{split ? `−${money(split.sueldoCents)}` : '…'}</strong></li>
        </ul>
        <p className="present-total"><span>Le queda al negocio</span><strong className={split && split.negocioCents < 0 ? 'neg' : 'pos'}>{split ? money(split.negocioCents) : '…'}</strong></p>
        {split && split.negocioCents < 0 && <p className="note-box bad">Este mes el negocio gastó más de lo que cobró después de tu sueldo: conviene no sacar más hasta cobrar lo pendiente.</p>}
        {split && split.rows.length > 0 && (
          <details className="mini-fold"><summary>Tu sueldo, cobro por cobro ({split.rows.length})</summary>
            <ul className="moves">{split.rows.map((r, i) => <li key={i}><span>{r.label}<br /><small className="muted">{formatDay(dayKey(r.date, business.timezone))} · cobro {money(r.cobroCents)} · {Math.round(r.pct * 100)} % {r.from === 'cotizador' ? 'mano de obra del cotizador' : 'fijo'}</small></span><strong>{money(r.sueldoCents)}</strong></li>)}</ul>
          </details>
        )}
      </section>

      <section className="card form">
        <h2>Te debe el negocio</h2>
        <p className="present-total"><span>Desde el {formatDay(cfg.desde)}</span><strong className={debe !== undefined && debe < 0 ? 'neg' : 'pos'}>{debe === undefined ? '…' : money(debe)}</strong></p>
        <small className="muted">Tu sueldo ganado desde esa fecha ({sinceSplit ? money(sinceSplit.sueldoCents) : '…'}) menos lo que ya te pagaste.{debe !== undefined && debe < 0 ? ' Te has pagado de más: es dinero que le debes al negocio.' : ''}</small>
        {debe !== undefined && debe > 0 && !pay && <button type="button" className="btn ghost" onClick={() => { setPayMsg(''); setPayErr(''); setPay({ amount: liveMoney(String(debe / 100)), method: 'cash' }) }}>Me pagué {money(debe)}…</button>}
        {pay && (
          <div className="pay-confirm form">
            <label>¿Cuánto te pagaste?<MoneyInput className="amount" value={pay.amount} onChange={(v) => setPay({ ...pay, amount: v })} placeholder="0.00" /></label>
            <MethodSeg value={pay.method} onChange={(m) => setPay({ ...pay, method: m })} />
            <small className="muted">Se anota hoy como gasto de «Nómina» del negocio.</small>
            {payErr && <p className="error" role="alert">{payErr}</p>}
            <div className="quick">
              <button type="button" className="btn ghost" disabled={busy} onClick={() => setPay(undefined)}>Cancelar</button>
              <button type="button" className="btn dark" disabled={busy || !parseMoney(pay.amount)} onClick={() => void payMe()}>{busy ? 'Guardando…' : 'Sí, me lo pagué'}</button>
            </div>
          </div>
        )}
        {payMsg && <p className="success" role="status">{payMsg}</p>}
      </section>

      <section className="card">
        <h2>Mi bolsa · {periodLabel('month', anchor)}</h2>
        <ul className="moves">
          <li><span>Me pagué del negocio</span><strong className="money pos">{money(pk.retirosCents)}</strong></li>
          {pk.ingresosCents > 0 && <li><span>Otros ingresos</span><strong className="money pos">{money(pk.ingresosCents)}</strong></li>}
          <li><span>Mis gastos</span><strong className={`money ${pk.gastosCents ? 'neg' : ''}`}>{pk.gastosCents ? '−' : ''}{money(pk.gastosCents)}</strong></li>
        </ul>
        <p className="present-total"><span>Me queda</span><strong className={pk.quedaCents < 0 ? 'neg' : 'pos'}>{money(pk.quedaCents)}</strong></p>
        {pk.byCat.length > 0 && (
          <ul className="ranking quoter-bars" aria-label="En qué se fue tu dinero">
            {pk.byCat.map((c) => <li key={c.cat}><div className="row-between"><span>{c.cat}</span><strong>{money(c.cents)}</strong></div><div className="meter" aria-hidden><span style={{ width: `${Math.max(2, (c.cents / top) * 100)}%` }} /></div></li>)}
          </ul>
        )}
      </section>

      <section className="card form">
        <h2>Anotar</h2>
        <div className="chips wrap" role="group" aria-label="Qué es">{(Object.keys(KIND_LABEL) as PKind[]).map((k) => <button key={k} type="button" className={`chip ${kind === k ? 'on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)}>{KIND_LABEL[k]}</button>)}</div>
        <div className="two my-entry">
          <label>Monto<MoneyInput className="amount" value={amount} onChange={setAmount} placeholder="0.00" /></label>
          <label>Fecha<DateInput value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <label>Concepto<input value={concept} onChange={(e) => setConcept(e.target.value)} placeholder={kind === 'gasto' ? 'Ej. Súper de la semana' : kind === 'retiro' ? 'Mi sueldo' : 'Ej. Venta de mi carro'} /></label>
        {kind === 'retiro' && <MethodSeg value={method} onChange={setMethod} />}
        {kind === 'gasto' && <div className="chips wrap" role="group" aria-label="Categoría">{PERSONAL_CATS.map((c) => <button key={c} type="button" className={`chip ${cat === c ? 'on' : ''}`} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</div>}
        <button type="button" className="btn primary" disabled={busy || !parseMoney(amount)} onClick={() => void save()}>{busy ? 'Guardando…' : 'Guardar'}</button>
        {msg && <p className="success" role="status">{msg}</p>}
        {err && <p className="error" role="alert">{err}</p>}
        {monthMoves.length > 0 && <ul className="moves">{monthMoves.map((m) => <li key={m.id}><span>{m.concept || m.category}<br /><small className="muted">{formatDay(m.date)} · {m.kind === 'gasto' ? m.category : KIND_LABEL[m.kind]}{m.kind === 'retiro' && m.method === 'transfer' ? ' · Transferencia' : ''}</small></span><span className="row-end"><strong className={`money ${m.kind === 'gasto' ? 'neg' : 'pos'}`}>{m.kind === 'gasto' ? '−' : ''}{money(m.amountCents)}</strong><button type="button" className={`btn small ${sure === m.id ? 'danger-text' : 'ghost'}`} aria-label={`Borrar ${m.concept || m.category}`} disabled={busy} onClick={() => void remove(m)}>{sure === m.id ? '¿Seguro?' : <X size={16} aria-hidden />}</button></span></li>)}</ul>}
      </section>

      <Fold title="Cómo se calcula tu sueldo" hint={cfg.mode === 'cotizador' ? `mano de obra del cotizador y ${cfg.pct} % en lo demás` : `${cfg.pct} % de cada cobro`}>
        <div className="form">
          <label className="check"><input type="radio" name="mode" checked={cfg.mode === 'cotizador'} onChange={() => void saveCfg(business.id, { ...cfg, mode: 'cotizador' })} /><span>En obras del cotizador, la mano de obra que calculó (tu sueldo por las horas); en ventas sin cotizador, un porcentaje</span></label>
          <label className="check"><input type="radio" name="mode" checked={cfg.mode === 'fijo'} onChange={() => void saveCfg(business.id, { ...cfg, mode: 'fijo' })} /><span>Siempre el mismo porcentaje de cada cobro</span></label>
          <div className="two">
            <label>Porcentaje (%)<input key={`p${cfg.pct}`} defaultValue={cfg.pct} onBlur={(e) => { const v = Number(e.target.value.replace(',', '.')); if (v >= 0 && v <= 100) void saveCfg(business.id, { ...cfg, pct: v }) }} inputMode="decimal" /></label>
            <label>Contar desde<DateInput value={cfg.desde} onChange={(e) => e.target.value && void saveCfg(business.id, { ...cfg, desde: e.target.value })} /></label>
          </div>
          <small className="muted">Se cuenta cuando el dinero entra de verdad (venta de contado o abono), igual que el balance. «Contar desde» es el día desde el que se suma lo que te debe el negocio: ponlo en el día en que empezaste a llevar esto.</small>
        </div>
      </Fold>
    </>
  )
}
