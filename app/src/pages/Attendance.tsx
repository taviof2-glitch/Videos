import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Clock, LogIn, LogOut, Pencil, UserPlus } from 'lucide-react'
import { clockIn, clockOut, DEFAULT_RATE_CENTS, hoursLabel, listShifts, listWorkers, nowTime, payWorkerWeek, removeShift, removeWorker, saveShift, saveWorker, shiftMinutes, timeLabel, weekRows, weekText, type Shift, type WeekRow, type Worker } from '../data/attendance'
import { addDays, dayKey, formatDay, weekStart, weekdayShort } from '../data/dates'
import { formatMoney, parseMoney } from '../data/money'
import { whatsappLink } from '../data/reminder'
import type { Business } from '../data/types'
import { celebrate } from '../ui/celebrate'
import MoneyInput from '../ui/MoneyInput'

const msgOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback)

/** Horas del equipo: entrada y salida de cada persona, lo que gana por hora y el pago de la semana. */
export default function Attendance({ business }: { business: Business }) {
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
  const [monday, setMonday] = useState(() => weekStart(today))
  const workers = useLiveQuery(() => listWorkers(business.id), [business.id])
  const shifts = useLiveQuery(() => listShifts(business.id), [business.id])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [editWorker, setEditWorker] = useState<Worker | 'new'>()
  const [editShift, setEditShift] = useState<Partial<Shift> & { workerId: string }>()
  const money = (c: number) => formatMoney(c, business.currency).replace(/\.00$/, '')
  if (!workers || !shifts) return <p className="loading">Cargando…</p>

  const active = workers.filter((w) => w.active)
  const rows = weekRows(workers, shifts, monday)
  const total = rows.reduce((t, r) => t + r.payCents, 0)
  const due = rows.reduce((t, r) => t + r.dueCents, 0)
  const run = async (key: string, fn: () => Promise<unknown>) => {
    setError(''); setBusy(key)
    try { await fn() } catch (e) { setError(msgOf(e, 'No se pudo guardar')) } finally { setBusy('') }
  }

  return (
    <>
      <section className="row-between">
        <h1>Horas del equipo</h1>
        <button type="button" className="btn primary small" onClick={() => setEditWorker('new')}><UserPlus aria-hidden /> Persona</button>
      </section>
      {error && <p className="error" role="alert">{error}</p>}
      {editWorker && <WorkerForm business={business} worker={editWorker === 'new' ? undefined : editWorker} onDone={() => setEditWorker(undefined)} />}

      {workers.length === 0 && !editWorker && (
        <section className="card empty-state">
          <Clock aria-hidden strokeWidth={1.75} />
          <h2>Aún no agregas a nadie</h2>
          <p className="muted">Agrega a quien trabaja contigo. Luego marcas su entrada y su salida, y la app saca sus horas y cuánto le toca a {money(DEFAULT_RATE_CENTS)} la hora (lo puedes cambiar por persona).</p>
          <button type="button" className="btn primary" onClick={() => setEditWorker('new')}>Agregar persona</button>
        </section>
      )}

      {active.length > 0 && (
        <section className="card" aria-labelledby="hoy-h">
          <h2 id="hoy-h">Hoy · {weekdayShort(today)} {formatDay(today)}</h2>
          <ul className="att-today">
            {active.map((w) => {
              const open = shifts.find((s) => s.workerId === w.id && !s.out)
              const done = shifts.filter((s) => s.workerId === w.id && s.day === today && s.out)
              const mins = done.reduce((t, s) => t + shiftMinutes(s), 0)
              return (
                <li key={w.id}>
                  <div className="grow">
                    <strong>{w.name}</strong>
                    <small className={open ? 'pos' : 'muted'}>{open ? `Trabajando · entró ${open.day === today ? '' : `${weekdayShort(open.day)} `}${timeLabel(open.in)}` : done.length ? `Hoy lleva ${hoursLabel(mins)}` : 'Sin entrada hoy'}</small>
                  </div>
                  {open
                    ? <button type="button" className="btn expense small" disabled={busy === w.id} onClick={() => void run(w.id, () => clockOut(business.id, open.id, nowTime(business.timezone)))}><LogOut aria-hidden /> Salida</button>
                    : <button type="button" className="btn primary small" disabled={busy === w.id} onClick={() => void run(w.id, () => clockIn(business.id, w.id, today, nowTime(business.timezone)))}><LogIn aria-hidden /> Entrada</button>}
                </li>
              )
            })}
          </ul>
          <small className="muted">La hora se toma sola al tocar el botón. Si se les olvidó marcar, abajo puedes corregir o agregar horas a mano.</small>
        </section>
      )}

      {workers.length > 0 && (
        <section className="card" aria-labelledby="sem-h">
          <h2 id="sem-h">Semana</h2>
          <div className="period-nav">
            <button type="button" className="icon-btn" aria-label="Semana anterior" onClick={() => setMonday(addDays(monday, -7))}><ChevronLeft aria-hidden /></button>
            <strong className="grow">Del {formatDay(monday)} al {formatDay(addDays(monday, 6))}</strong>
            <button type="button" className="icon-btn" aria-label="Semana siguiente" disabled={monday >= weekStart(today)} onClick={() => setMonday(addDays(monday, 7))}><ChevronRight aria-hidden /></button>
          </div>
          <ul className="payroll-rows">
            {rows.map((r) => (
              <WeekCard key={r.worker.id} business={business} row={r} monday={monday} today={today} money={money} busy={busy === `pay-${r.worker.id}`}
                onEditWorker={() => setEditWorker(r.worker)} onShift={(s) => setEditShift(s)}
                onPay={() => void run(`pay-${r.worker.id}`, async () => { await payWorkerWeek(business.id, r, monday, r.dueCents); celebrate('Pago anotado') })} />
            ))}
          </ul>
          {rows.length > 1 && total > 0 && <p className="total-line"><span>Todos · {due > 0 && due < total ? `falta pagar ${money(due)} de ` : ''}</span><strong>{money(total)}</strong></p>}
          <small className="muted">«Pagar» anota el gasto en «Nómina» en efectivo y deja esos turnos como pagados.</small>
        </section>
      )}
      {editShift && <ShiftForm business={business} workers={workers} shift={editShift} today={today} onDone={() => setEditShift(undefined)} />}

      {workers.some((w) => !w.active) && (
        <details className="card">
          <summary>Personas que ya no trabajan aquí ({workers.filter((w) => !w.active).length})</summary>
          <ul className="fixed-paid">
            {workers.filter((w) => !w.active).map((w) => <li key={w.id}><button type="button" className="link" onClick={() => setEditWorker(w)}>{w.name}</button></li>)}
          </ul>
        </details>
      )}
      <p className="muted">¿Quieres que alguien entre a la app con su PIN? Eso está en <Link to="/empleados">Empleados</Link>.</p>
    </>
  )
}

function WeekCard({ business, row, monday, today, money, busy, onEditWorker, onShift, onPay }: { business: Business; row: WeekRow; monday: string; today: string; money: (c: number) => string; busy: boolean; onEditWorker: () => void; onShift: (s: Partial<Shift> & { workerId: string }) => void; onPay: () => void }) {
  const w = row.worker
  const paidAll = row.minutes > 0 && row.dueCents === 0 && !row.open
  return (
    <li>
      <div className="row-between">
        <button type="button" className="link att-name" onClick={onEditWorker} aria-label={`Editar a ${w.name}`}><strong>{w.name}</strong> <Pencil size={14} aria-hidden /></button>
        <strong>{hoursLabel(row.minutes)}</strong>
      </div>
      <small className="muted">{money(w.rateCents)} la hora{row.minutes > 0 ? ` · le tocan ${money(row.payCents)}` : ''}</small>
      {row.shifts.length > 0 && (
        <ul className="att-shifts">
          {row.shifts.map((s) => (
            <li key={s.id}>
              <button type="button" className="att-shift" disabled={!!s.paidAt} onClick={() => onShift(s)} aria-label={`Corregir el turno del ${weekdayShort(s.day)}`}>
                <span>{weekdayShort(s.day)} {s.day.slice(8)}</span>
                <span className="grow">{timeLabel(s.in)} – {s.out ? timeLabel(s.out) : 'sigue'}{s.breakMin ? ` · comida ${s.breakMin} min` : ''}</span>
                <strong>{s.out ? hoursLabel(shiftMinutes(s)) : '…'}</strong>
                {s.paidAt && <span className="badge ok">Pagado</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="quick">
        <button type="button" className="btn ghost small" onClick={() => onShift({ workerId: w.id, day: today >= monday && today <= addDays(monday, 6) ? today : monday })}>+ Horas a mano</button>
        {row.minutes > 0 && <a className="btn ghost small" href={whatsappLink(weekText(row, monday, money, weekdayShort), w.phone ?? '', business.country)} target="_blank" rel="noopener noreferrer">Mandar resumen</a>}
        {paidAll
          ? <span className="badge ok">Semana pagada</span>
          : row.dueCents > 0 && <button type="button" className="btn expense small" disabled={busy} onClick={onPay}>{busy ? 'Guardando…' : `Pagar ${money(row.dueCents)}`}</button>}
      </div>
      {row.open && row.dueCents > 0 && <small className="muted">El turno que sigue abierto no entra en este pago.</small>}
    </li>
  )
}

function WorkerForm({ business, worker, onDone }: { business: Business; worker?: Worker; onDone: () => void }) {
  const [name, setName] = useState(worker?.name ?? '')
  const [rate, setRate] = useState(((worker?.rateCents ?? DEFAULT_RATE_CENTS) / 100).toFixed(2))
  const [phone, setPhone] = useState(worker?.phone ?? '')
  const [active, setActive] = useState(worker?.active ?? true)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    try {
      await saveWorker(business.id, { id: worker?.id, name, rateCents: rate.trim() ? parseMoney(rate) ?? -1 : DEFAULT_RATE_CENTS, phone, active })
      onDone()
    } catch (err) { setError(msgOf(err, 'No se pudo guardar')) }
  }
  return (
    <form className="card form" onSubmit={save} aria-label={worker ? `Editar a ${worker.name}` : 'Agregar persona'}>
      <h2>{worker ? 'Editar persona' : 'Agregar persona'}</h2>
      <label>Nombre *<input value={name} onChange={(e) => setName(e.target.value)} autoFocus={!worker} maxLength={60} placeholder="Ej. Juan Pérez" /></label>
      <label>Gana por hora<MoneyInput value={rate} onChange={setRate} placeholder="50.00" /></label>
      <label>WhatsApp (opcional)<input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Para mandarle su resumen" /></label>
      {worker && <label className="check"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /><span className="grow">Trabaja aquí actualmente</span></label>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="quick">
        <button type="button" className="btn ghost" onClick={onDone}>Cancelar</button>
        <button type="submit" className="btn primary">Guardar</button>
      </div>
      {worker && (confirm
        ? <div className="quick"><button type="button" className="btn ghost" onClick={() => setConfirm(false)}>No borrar</button><button type="button" className="btn expense" onClick={() => void removeWorker(business.id, worker.id).then(onDone, (err) => setError(msgOf(err, 'No se pudo borrar')))}>Sí, borrar con sus horas</button></div>
        : <button type="button" className="link neg" onClick={() => setConfirm(true)}>Borrar a esta persona</button>)}
    </form>
  )
}

function ShiftForm({ business, workers, shift, today, onDone }: { business: Business; workers: Worker[]; shift: Partial<Shift> & { workerId: string }; today: string; onDone: () => void }) {
  const [day, setDay] = useState(shift.day ?? today)
  const [tin, setIn] = useState(shift.in ?? '08:00')
  const [out, setOut] = useState(shift.out ?? (shift.id ? '' : '17:00'))
  const [brk, setBrk] = useState(shift.breakMin ? String(shift.breakMin) : '')
  const [error, setError] = useState('')
  const who = workers.find((w) => w.id === shift.workerId)?.name ?? ''
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    try {
      await saveShift(business.id, { id: shift.id, workerId: shift.workerId, day, in: tin, out: out || undefined, breakMin: brk.trim() ? Number(brk) : undefined })
      onDone()
    } catch (err) { setError(msgOf(err, 'No se pudo guardar')) }
  }
  return (
    <form className="card form" onSubmit={save} aria-label="Horas a mano">
      <h2>{shift.id ? 'Corregir turno' : 'Horas a mano'} · {who}</h2>
      <label>Día<input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} /></label>
      <div className="att-times">
        <label>Entró<input type="time" value={tin} onChange={(e) => setIn(e.target.value)} /></label>
        <label>Salió<input type="time" value={out} onChange={(e) => setOut(e.target.value)} /></label>
      </div>
      <label>Minutos de comida que no se pagan (opcional)<input inputMode="numeric" value={brk} onChange={(e) => setBrk(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="0" /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="quick">
        <button type="button" className="btn ghost" onClick={onDone}>Cancelar</button>
        <button type="submit" className="btn primary">Guardar</button>
      </div>
      {shift.id && <button type="button" className="link neg" onClick={() => void removeShift(business.id, shift.id!).then(onDone, (err) => setError(msgOf(err, 'No se pudo borrar')))}>Borrar este turno</button>}
    </form>
  )
}
