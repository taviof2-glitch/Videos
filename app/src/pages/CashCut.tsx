import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Banknote, ChevronLeft, ChevronRight, PartyPopper } from 'lucide-react'
import { cashCut, cashDrawer, closeCut, lastMonthAnchor, listCloses, monthGoal, saveMonthGoal, type CashClose, type CashDrawer } from '../data/cashcut'
import { addDays, addMonths, formatDay, monthStart } from '../data/dates'
import { formatMoney, formatMoneyShort, parseMoney } from '../data/money'
import { reportFileName, reportPdf, reportXlsx } from '../data/reports'
import { computeStats, statsLabel } from '../data/stats'
import type { Business } from '../data/types'
import { canShareFiles, downloadBlob, shareFile } from '../ui/share'
import ForecastCard from '../ui/ForecastCard'
import TaxCard from '../ui/TaxCard'
import AsideCard from '../ui/AsideCard'
import MoneyInput, { liveMoney } from '../ui/MoneyInput'
import { useAnchor, useToday } from '../ui/useToday'
import { COBRADO, GASTADO, VENDIDO } from '../ui/words'

const asText = (cents: number) => liveMoney(String(cents / 100))

/** Corte de caja del día o de la semana, meta de ventas del mes y reporte del mes pasado para el contador. */
export default function CashCut({ business }: { business: Business }) {
  const today = useToday(business.timezone)
  const [period, setPeriod] = useState<'day' | 'week'>('day')
  const [anchor, setAnchor] = useAnchor(today)
  const cut = useLiveQuery(() => cashCut(business.id, period, anchor, business.timezone), [business.id, period, anchor, business.timezone])
  const goal = useLiveQuery(() => (business.monthGoalCents ? monthGoal(business.id, business.monthGoalCents, today, business.timezone) : Promise.resolve(undefined)), [business.id, business.monthGoalCents, today])
  const drawer = useLiveQuery(() => cashDrawer(business.id, anchor, business.timezone), [business.id, anchor, business.timezone])
  const closes = useLiveQuery(() => listCloses(business.id), [business.id])
  const [goalText, setGoalText] = useState(business.monthGoalCents ? asText(business.monthGoalCents) : '')
  const [goalMsg, setGoalMsg] = useState<{ ok: boolean; text: string }>()
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const money = (c: number) => formatMoney(c, business.currency)
  const short = (c: number) => formatMoneyShort(c, business.currency)
  const step = period === 'day' ? 1 : 7
  const bankCents = cut ? cut.rows.filter((r) => r.method === 'transfer' || r.method === 'card').reduce((s, r) => s + r.netCents, 0) : 0
  const otherCents = cut?.rows.find((r) => r.method === 'other')?.netCents ?? 0
  const when = period === 'day' ? (anchor === today ? 'Hoy' : 'Ese día') : 'Esa semana'

  /** Campo vacío quita la meta; un monto la guarda; otra cosa no toca nada y lo dice (antes la borraba sin avisar). */
  async function saveGoal() {
    const text = goalText.trim()
    const cents = text ? parseMoney(text) : undefined
    if (text && !cents) { setGoalMsg({ ok: false, text: 'Escribe solo el número, ej. 80000' }); return }
    if ((cents ?? undefined) === (business.monthGoalCents ?? undefined)) { setGoalMsg(undefined); return }
    try {
      await saveMonthGoal(business.id, cents ?? undefined)
      setGoalMsg({ ok: true, text: cents ? 'Meta guardada' : 'Meta quitada' })
    } catch (e) { setGoalMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo guardar la meta' }) }
  }
  const [last, setLast] = useState(() => lastMonthAnchor(today))

  async function report(kind: 'xlsx' | 'pdf', send = false) {
    setBusy(true)
    setMsg('')
    try {
      const stats = await computeStats(business.id, 'month', last, business.timezone)
      const bytes = kind === 'xlsx' ? await reportXlsx(business, 'month', last, stats) : reportPdf(business, 'month', last, stats)
      const name = reportFileName(business, 'month', last, kind)
      const type = kind === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf'
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type })
      if (send) await shareFile(new File([blob], name, { type }), `Reporte para el contador · ${statsLabel('month', last)}`, `Ventas, gastos, cobros, pagos y facturas de ${business.name} · ${statsLabel('month', last)}`)
      else if (await downloadBlob(blob, name)) setMsg(`Se guardó ${name}.`)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo crear el reporte')
    }
    setBusy(false)
  }

  return (
    <>
      <h1>Corte de caja</h1>
      <div className="tabs" role="tablist">
        {(['day', 'week'] as const).map((p) => <button key={p} type="button" role="tab" aria-selected={period === p} className={`tab-btn ${period === p ? 'on' : ''}`} onClick={() => { setPeriod(p); setAnchor(today) }}>{p === 'day' ? 'Día' : 'Semana'}</button>)}
      </div>
      <div className="row-between period-nav">
        <button type="button" className="btn ghost small" aria-label="Anterior" onClick={() => setAnchor(addDays(anchor, -step))}><ChevronLeft aria-hidden /></button>
        <strong className="grow">{cut ? (period === 'day' ? (cut.from === today ? 'Hoy' : formatDay(cut.from)) : `${formatDay(cut.from)} – ${formatDay(cut.to)}`) : '…'}</strong>
        <button type="button" className="btn ghost small" aria-label="Siguiente" disabled={anchor >= today} onClick={() => setAnchor(addDays(anchor, step))}><ChevronRight aria-hidden /></button>
      </div>

      {cut && (
        <section className="card">
          <div className="fixed-totals">
            <div><small className="muted">{COBRADO}</small><strong className="amount sale">{short(cut.inCents)}</strong></div>
            <div><small className="muted">{GASTADO}</small><strong className="amount expense">{short(cut.outCents)}</strong></div>
            <div><small className="muted">Queda</small><strong>{short(cut.netCents)}</strong></div>
          </div>
          {cut.rows.length === 0 ? <p className="muted">No hubo movimientos de dinero.</p> : (
            <ul className="moves pay-rows" aria-label="Por forma de pago">
              {cut.rows.map((r) => (
                <li key={r.method}>
                  <span className="grow">
                    <strong>{r.label}</strong>
                    <small className="muted move-sub"><span>cobrado {money(r.inCents)}</span><span>gastado {money(r.outCents)}</span></small>
                  </span>
                  <strong className={`money ${r.netCents < 0 ? 'neg' : ''}`}>{money(r.netCents)}</strong>
                </li>
              ))}
            </ul>
          )}
          {cut.rows.length > 0 && (
            <p className="note-box">
              <Banknote className="i-inline" aria-hidden /> {cut.cashCents < 0
                ? <>{when} salió más efectivo del que entró: <strong className="money">{money(-cut.cashCents)}</strong></>
                : <>{when} quedó en efectivo: <strong className="money">{money(cut.cashCents)}</strong></>}
              {bankCents !== 0 && <> · en banco (transferencia y tarjeta): <span className="money">{money(bankCents)}</span></>}
              {otherCents !== 0 && <> · de otra forma: <span className="money">{money(otherCents)}</span></>}
            </p>
          )}
          <small className="muted">Cuenta ventas de contado, abonos, gastos pagados y pagos a proveedores. Lo fiado cuenta cuando te lo pagan. {cut.salesCount} {cut.salesCount === 1 ? 'venta de contado' : 'ventas de contado'}.</small>
        </section>
      )}

      {period === 'day' && drawer && <CloseCard key={`${anchor}${drawer.closed?.closedAt ?? ''}`} business={business} day={anchor} today={today} drawer={drawer} closes={closes ?? []} />}

      <AsideCard business={business} today={today} />

      <section className="card form">
        <h2>Meta de ventas del mes</h2>
        <label>Meta ($)<MoneyInput value={goalText} onChange={(v) => { setGoalText(v); setGoalMsg(undefined) }} onBlur={() => void saveGoal()} placeholder="Ej. 80,000" /><small className="hint">Déjalo vacío para quitar la meta.</small></label>
        {goalMsg && <p className={goalMsg.ok ? 'success' : 'error'} role={goalMsg.ok ? 'status' : 'alert'}>{goalMsg.text}</p>}
        {goal && (
          <>
            <div className="goal-bar" role="progressbar" aria-valuenow={goal.pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${goal.pct}%` }} /><i style={{ left: `${Math.min(100, (goal.expectedCents / goal.goalCents) * 100)}%` }} /></div>
            <p className="muted">{VENDIDO} {money(goal.soldCents)} de {money(goal.goalCents)} ({goal.pct} %). {goal.soldCents >= goal.goalCents ? <><PartyPopper className="i-inline" aria-hidden /> ¡Meta cumplida!</> : `${goal.soldCents >= goal.expectedCents ? 'Vas adelantado' : 'Vas atrasado'}: faltan ${money(goal.goalCents - goal.soldCents)}${goal.daysLeft ? `, unos ${money(goal.perDayCents)} por día en los ${goal.daysLeft} días que quedan` : ''}.`}</p>
          </>
        )}
      </section>

      <ForecastCard business={business} today={today} />

      <TaxCard business={business} today={today} />

      <section className="card form">
        <h2>Reporte para el contador</h2>
        <div className="period-nav">
          <button type="button" className="icon-btn" aria-label="Mes anterior" onClick={() => setLast(addMonths(last, -1))}><ChevronLeft aria-hidden /></button>
          <strong className="grow">{statsLabel('month', last)}</strong>
          <button type="button" className="icon-btn" aria-label="Mes siguiente" disabled={last >= monthStart(today)} onClick={() => setLast(addMonths(last, 1))}><ChevronRight aria-hidden /></button>
        </div>
        <p className="muted">Todo el mes en un archivo: ventas, gastos, cobros, pagos, facturas e inventario.</p>
        {canShareFiles() && <button type="button" className="btn primary" disabled={busy} onClick={() => void report('xlsx', true)}>Mandar al contador</button>}
        <div className="quick">
          <button type="button" className="btn ghost" disabled={busy} onClick={() => void report('xlsx')}>Excel</button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => void report('pdf')}>PDF</button>
        </div>
        {msg && <p className="muted" role="status">{msg}</p>}
      </section>
    </>
  )
}

/** La diferencia de un corte en palabras: cuadra, sobra o falta. */
function Diff({ cents, money }: { cents: number; money: (c: number) => string }) {
  if (cents === 0) return <span className="badge ok">Cuadra</span>
  return cents > 0 ? <span className="badge warn">Sobran {money(cents)}</span> : <span className="badge bad">Faltan {money(-cents)}</span>
}

/**
 * Contar la caja de un día: lo que había, lo que debe haber con el efectivo que se movió, lo que se contó y la diferencia.
 * Lo contado se arrastra al día siguiente como «Había en caja».
 */
function CloseCard({ business, day, today, drawer, closes }: { business: Business; day: string; today: string; drawer: CashDrawer; closes: CashClose[] }) {
  const money = (c: number) => formatMoney(c, business.currency)
  const { closed } = drawer
  const [editing, setEditing] = useState(!closed)
  const [openText, setOpenText] = useState(() => (closed ? asText(closed.openCents) : drawer.openCents !== undefined ? asText(Math.max(0, drawer.openCents)) : ''))
  const [countText, setCountText] = useState(() => (closed ? asText(closed.countedCents) : ''))
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const openCents = openText.trim() ? parseMoney(openText) : 0
  const counted = countText.trim() ? parseMoney(countText) : null
  const expected = openCents === null ? null : openCents + drawer.movedCents
  const past = closes.filter((c) => c.day !== day).slice(0, 12)

  async function close() {
    if (busy) return
    if (openCents === null || counted === null) { setErr('Escribe cuánto contaste en la caja'); return }
    setBusy(true); setErr('')
    try { await closeCut(business.id, day, business.timezone, { openCents, countedCents: counted }) } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo cerrar el corte') }
    setBusy(false)
  }

  return (
    <section className="card form">
      <h2>Contar la caja</h2>
      {closed && !editing ? (
        <>
          <ul className="moves">
            <li><span>Había en caja</span><strong className="money">{money(closed.openCents)}</strong></li>
            <li><span>Debe haber</span><strong className="money">{money(closed.expectedCents)}</strong></li>
            <li><span>Conté</span><strong className="money">{money(closed.countedCents)}</strong></li>
          </ul>
          <p className="present-total"><span>Corte cerrado</span><Diff cents={closed.diffCents} money={money} /></p>
          {closed.expectedCents !== (closed.openCents + drawer.movedCents) && <p className="notice warn">Después de cerrar se anotó o se borró algo en efectivo de este día: ahora debería haber {money(closed.openCents + drawer.movedCents)}. Toca «Corregir» para cerrarlo otra vez.</p>}
          <button type="button" className="btn ghost" onClick={() => setEditing(true)}>Corregir</button>
        </>
      ) : (
        <>
          <p className="muted">Cuenta el efectivo al cerrar {day === today ? 'el día' : `el ${formatDay(day)}`} y aquí ves si sobra o falta. Lo que cuentes pasa al día siguiente.</p>
          <label>Había en caja al empezar
            <MoneyInput value={openText} onChange={setOpenText} placeholder="0.00" />
            <small className="hint">{drawer.since ? `Sale de tu corte del ${formatDay(drawer.since)}. Cámbialo si no es así.` : 'Es tu primer corte: escribe con cuánto empezaste (déjalo vacío si era nada).'}</small>
          </label>
          <ul className="moves">
            <li><span>Efectivo que se movió {day === today ? 'hoy' : 'ese día'}</span><strong className={`money ${drawer.movedCents < 0 ? 'neg' : ''}`}>{drawer.movedCents < 0 ? '−' : '+'}{money(Math.abs(drawer.movedCents))}</strong></li>
            <li><span>Debe haber</span><strong className="money">{expected === null ? '…' : money(expected)}</strong></li>
          </ul>
          <label>Conté<MoneyInput className="amount" value={countText} onChange={setCountText} placeholder="0.00" /></label>
          {expected !== null && counted !== null && <p className="present-total"><span>Diferencia</span><Diff cents={counted - expected} money={money} /></p>}
          {err && <p className="error" role="alert">{err}</p>}
          <div className="quick">
            {closed && <button type="button" className="btn ghost" onClick={() => setEditing(false)}>Cancelar</button>}
            <button type="button" className="btn dark" disabled={busy || counted === null} onClick={() => void close()}>{busy ? 'Guardando…' : 'Cerrar corte'}</button>
          </div>
        </>
      )}
      {past.length > 0 && (
        <details className="mini-fold"><summary>Cortes anteriores ({past.length})</summary>
          <ul className="moves">{past.map((c) => <li key={c.id}><span>{formatDay(c.day)}<br /><small className="muted">Conté {money(c.countedCents)} · debía haber {money(c.expectedCents)}</small></span><Diff cents={c.diffCents} money={money} /></li>)}</ul>
        </details>
      )}
    </section>
  )
}
