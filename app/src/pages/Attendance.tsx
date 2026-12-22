import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Clock, LogIn, LogOut, Pencil, UserPlus } from 'lucide-react'
import { clockIn, clockOut, DEFAULT_RATE_CENTS, hoursLabel, LONG_SHIFT_MIN, listShifts, listWorkers, nowTime, payWorkerWeek, undoWorkerPay, weekPayments, removeShift, removeWorker, saveShift, saveWorker, shiftMinutes, timeLabel, weekRows, weekText, type Shift, type WeekRow, type Worker } from '../data/attendance'
import { addDays, dayKey, formatDay, weekStart, weekdayShort } from '../data/dates'
import { formatMoney, parseMoney } from '../data/money'
import { paidTo, weekPayroll, type PaidTo } from '../data/payroll'
import { whatsappLink } from '../data/reminder'
import type { Business } from '../data/types'
import { celebrate } from '../ui/celebrate'
import { explicar } from '../ui/forms'
import MoneyInput from '../ui/MoneyInput'

/** Horas del equipo: entrada y salida de cada persona, lo que gana por hora y el pago de la semana. */
export default function Attendance({ business }: { business: Business }) {
  const [today, setToday] = useState(() => dayKey(Date.now(), business.timezone))
  // La app puede pasar la noche abierta: el día se revisa al volver a la pantalla y cada minuto.
  useEffect(() => {
    const tick = () => setToday(dayKey(Date.now(), business.timezone))
    const id = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [business.timezone])
  const [monday, setMonday] = useState(() => weekStart(today))
  const workers = useLiveQuery(() => listWorkers(business.id), [business.id])
  const shifts = useLiveQuery(() => listShifts(business.id), [business.id])
  const already = useLiveQuery(() => weekPayroll(business, monday), [business.id, business.timezone, monday])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [editWorker, setEditWorker] = useState<Worker | 'new'>()
  const [editShift, setEditShift] = useState<Partial<Shift> & { workerId: string }>()
  const money = (c: number) => formatMoney(c, business.currency).replace(/\.00$/, '')
  if (!workers || !shifts || !already) return <p className="loading">Cargando…</p>

  const active = workers.filter((w) => w.active)
  const rows = weekRows(workers, shifts, monday)
  const total = rows.reduce((t, r) => t + r.payCents, 0)
  const due = rows.reduce((t, r) => t + r.dueCents, 0)
  const run = async (key: string, fn: () => Promise<unknown>) => {
    setError(''); setBusy(key)
    try { await fn() } catch (e) { setError(explicar(e, 'guardar')) } finally { setBusy('') }
  }
  // El día se toma al momento del toque. Una entrada de otro día no se cierra sola: se pide la hora de salida.
  const tapOut = (w: Worker, open: Shift) => {
    const now = dayKey(Date.now(), business.timezone)
    setToday(now)
    if (open.day !== now) setEditShift(open)
    else void run(w.id, () => clockOut(business.id, open.id, nowTime(business.timezone), now))
  }
  const tapIn = (w: Worker) => {
    const now = dayKey(Date.now(), business.timezone)
    setToday(now)
    void run(w.id, () => clockIn(business.id, w.id, now, nowTime(business.timezone)))
  }

  return (
    <>
      <section className="row-between">
        <h1>Horas del equipo</h1>
        <button type="button" className="btn primary small" onClick={() => setEditWorker('new')}><UserPlus aria-hidden /> Persona</button>
      </section>
      {error && <p className="error" role="alert">{error}</p>}
      {editWorker && <WorkerForm key={editWorker === 'new' ? 'new' : editWorker.id} business={business} worker={editWorker === 'new' ? undefined : editWorker} onDone={() => setEditWorker(undefined)} />}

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
              const left = !!open && open.day !== today
              const done = shifts.filter((s) => s.workerId === w.id && s.day === today && s.out)
              const mins = done.reduce((t, s) => t + shiftMinutes(s), 0)
              return (
                <li key={w.id}>
                  <div className="grow">
                    <strong>{w.name}</strong>
                    <small className={left ? 'neg' : open ? 'pos' : 'muted'}>{left ? `Se quedó abierto desde el ${weekdayShort(open.day)} ${timeLabel(open.in)}` : open ? `Trabajando · entró ${timeLabel(open.in)}` : done.length ? `Hoy lleva ${hoursLabel(mins)}` : 'Sin entrada hoy'}</small>
                  </div>
                  {open
                    ? <button type="button" className="btn expense small" disabled={busy === w.id} onClick={() => tapOut(w, open)}><LogOut aria-hidden /> {left ? 'Poner salida' : 'Salida'}</button>
                    : <button type="button" className="btn primary small" disabled={busy === w.id} onClick={() => tapIn(w)}><LogIn aria-hidden /> Entrada</button>}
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
              <WeekCard key={`${r.worker.id}-${monday}`} already={already} business={business} row={r} monday={monday} today={today} money={money} busy={busy === `pay-${r.worker.id}`}
                onEditWorker={() => setEditWorker(r.worker)} onShift={(s) => setEditShift(s)}
                onPay={() => void run(`pay-${r.worker.id}`, async () => { await payWorkerWeek(business.id, r, monday, r.dueCents); celebrate('Pago anotado') })}
                onUndo={(expenseId) => void run(`pay-${r.worker.id}`, () => undoWorkerPay(business.id, expenseId))} />
            ))}
          </ul>
          {rows.length > 1 && total > 0 && <p className="total-line"><span>Todos · {due > 0 && due < total ? `falta pagar ${money(due)} de ` : ''}</span><strong>{money(total)}</strong></p>}
          <small className="muted">«Pagar» anota el gasto en «Nómina» en efectivo y deja esos turnos como pagados. Si te equivocaste, «Deshacer pago» borra ese gasto y los turnos vuelven a quedar por pagar.</small>
        </section>
      )}
      {editShift && <ShiftForm key={editShift.id ?? `nuevo-${editShift.workerId}`} business={business} workers={workers} shift={editShift} today={today} onDone={() => setEditShift(undefined)} />}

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

function WeekCard({ already, business, row, monday, today, money, busy, onEditWorker, onShift, onPay, onUndo }: { already: PaidTo[]; business: Business; row: WeekRow; monday: string; today: string; money: (c: number) => string; busy: boolean; onEditWorker: () => void; onShift: (s: Partial<Shift> & { workerId: string }) => void; onPay: () => void; onUndo: (expenseId: string) => void }) {
  const w = row.worker
  const payments = weekPayments(row.shifts)
  const [sure, setSure] = useState(false)
  // Lo que ya se le pagó esta semana por otro lado (la raya del cronómetro o un gasto a mano): se paga hasta el segundo toque.
  const other = paidTo(already, w.name, payments)
  const [warned, setWarned] = useState(false)
  const pay = () => { if (other > 0 && !warned) { setWarned(true); return } setWarned(false); onPay() }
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
      {warned && <p className="notice warn" role="alert">Ojo: a {w.name} ya se le pagaron {money(other)} esta semana. Si de verdad falta este pago, toca otra vez.</p>}
      <div className="quick">
        <button type="button" className="btn ghost small" onClick={() => onShift({ workerId: w.id, day: today >= monday && today <= addDays(monday, 6) ? today : monday })}>+ Horas a mano</button>
        {row.minutes > 0 && <a className="btn ghost small" href={whatsappLink(weekText(row, monday, money, weekdayShort), w.phone ?? '', business.country)} target="_blank" rel="noopener noreferrer">Mandar resumen</a>}
        {paidAll
          ? <span className="badge ok">Semana pagada</span>
          : row.dueCents > 0 && <button type="button" className="btn expense small" disabled={busy} onClick={pay}>{busy ? 'Guardando…' : `${warned ? 'Sí, pagar' : 'Pagar'} ${money(row.dueCents)}`}</button>}
      </div>
      {row.open && row.dueCents > 0 && <small className="muted">El turno que sigue abierto no entra en este pago.</small>}
      {payments.length > 0 && (sure ? (
        <div className="quick">
          <button type="button" className="btn ghost small" onClick={() => setSure(false)}>No, dejarlo</button>
          <button type="button" className="btn expense small" disabled={busy} onClick={() => { setSure(false); onUndo(payments[payments.length - 1]) }}>Sí, deshacer</button>
        </div>
      ) : (
        <button type="button" className="link" disabled={busy} onClick={() => setSure(true)}>Deshacer {payments.length > 1 ? 'el último pago' : 'el pago'}</button>
      ))}
    </li>
  )
}

/** Hoja inferior para los formularios: siempre queda a la vista, se cierra con «Cancelar», Esc o tocando afuera. */
function FormSheet({ label, onClose, onSubmit, children }: { label: string; onClose: () => void; onSubmit: (e: React.FormEvent) => void; children: ReactNode }) {
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    // El foco va al primer campo marcado (o al primero que haya), para escribir de una vez.
    const first = form.current?.querySelector<HTMLElement>('[data-first]') ?? form.current?.querySelector<HTMLElement>('input, select')
    first?.focus()
  }, [])
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => { if (e.target === e.currentTarget) onClose() }} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <form ref={form} className="sheet form att-sheet" onSubmit={onSubmit}>{children}</form>
    </div>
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
    } catch (err) { setError(explicar(err, 'guardar')) }
  }
  return (
    <FormSheet label={worker ? `Editar a ${worker.name}` : 'Agregar persona'} onClose={onDone} onSubmit={save}>
      <h2>{worker ? 'Editar persona' : 'Agregar persona'}</h2>
      <label>Nombre *<input data-first value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Ej. Juan Pérez" /></label>
      <label>Gana por hora<MoneyInput value={rate} onChange={setRate} placeholder="50.00" /></label>
      <label>WhatsApp (opcional)<input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Para mandarle su resumen" /></label>
      {worker && <label className="check"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /><span className="grow">Trabaja aquí actualmente</span></label>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="quick">
        <button type="button" className="btn ghost" onClick={onDone}>Cancelar</button>
        <button type="submit" className="btn primary">Guardar</button>
      </div>
      {worker && (confirm
        ? <div className="quick"><button type="button" className="btn ghost" onClick={() => setConfirm(false)}>No borrar</button><button type="button" className="btn expense" onClick={() => void removeWorker(business.id, worker.id).then(onDone, (err) => setError(explicar(err, 'borrar')))}>Sí, borrar con sus horas</button></div>
        : <button type="button" className="link neg" onClick={() => setConfirm(true)}>Borrar a esta persona</button>)}
    </FormSheet>
  )
}

function ShiftForm({ business, workers, shift, today, onDone }: { business: Business; workers: Worker[]; shift: Partial<Shift> & { workerId: string }; today: string; onDone: () => void }) {
  const [day, setDay] = useState(shift.day ?? today)
  const [tin, setIn] = useState(shift.in ?? '08:00')
  const [out, setOut] = useState(shift.out ?? (shift.id ? '' : '17:00'))
  const [brk, setBrk] = useState(shift.breakMin ? String(shift.breakMin) : '')
  const [error, setError] = useState('')
  // Turno muy largo: se guarda hasta el segundo toque.
  const [sure, setSure] = useState(false)
  const who = workers.find((w) => w.id === shift.workerId)?.name ?? ''
  // Entrada de otro día que nunca se cerró: no se puede guardar sin la hora de salida.
  const needOut = !!shift.id && !shift.out && !!shift.day && shift.day !== today
  const breakMin = brk.trim() ? Number(brk) : undefined
  const minutes = tin && out ? shiftMinutes({ in: tin, out, breakMin }) : 0
  const long = minutes > LONG_SHIFT_MIN
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (needOut && !out) { setError('Pon a qué hora salió'); return }
    if (long && !sure) { setSure(true); return }
    try {
      await saveShift(business.id, { id: shift.id, workerId: shift.workerId, day, in: tin, out: out || undefined, breakMin })
      onDone()
    } catch (err) { setError(explicar(err, 'guardar')) }
  }
  return (
    <FormSheet label={shift.id ? `Corregir turno de ${who}` : `Horas a mano de ${who}`} onClose={onDone} onSubmit={save}>
      <h2>{shift.id ? 'Corregir turno' : 'Horas a mano'} · {who}</h2>
      {needOut && <p className="notice warn">Se quedó abierto desde el {weekdayShort(shift.day!)} {formatDay(shift.day!)}. ¿A qué hora salió?</p>}
      <label>Día<input type="date" value={day} max={today} onChange={(e) => { setDay(e.target.value); setSure(false) }} /></label>
      <div className="att-times">
        <label>Entró<input type="time" data-first={needOut ? undefined : true} value={tin} onChange={(e) => { setIn(e.target.value); setSure(false) }} /></label>
        <label>Salió<input type="time" data-first={needOut ? true : undefined} value={out} onChange={(e) => { setOut(e.target.value); setSure(false) }} /></label>
      </div>
      <label>Minutos de comida que no se pagan (opcional)<input inputMode="numeric" value={brk} onChange={(e) => { setBrk(e.target.value.replace(/\D/g, '').slice(0, 3)); setSure(false) }} placeholder="0" /></label>
      {long && <p className="notice bad" role="alert">Son {hoursLabel(minutes)}. Revisa la hora de salida{sure ? '; si así fue, toca «Sí, guardar así».' : '.'}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="quick">
        <button type="button" className="btn ghost" onClick={onDone}>Cancelar</button>
        <button type="submit" className="btn primary">{long && sure ? 'Sí, guardar así' : 'Guardar'}</button>
      </div>
      {shift.id && <button type="button" className="link neg" onClick={() => void removeShift(business.id, shift.id!).then(onDone, (err) => setError(explicar(err, 'borrar')))}>Borrar este turno</button>}
    </FormSheet>
  )
}
