import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { useEffect, useState, type ReactNode } from 'react'
import { backupStatus } from '../data/backup'
import { balanceForRange, changeVsYesterday } from '../data/balance'
import { addDays, dayKey, periodRange, shiftAnchor } from '../data/dates'
import { debtSummary } from '../data/debts'
import { fixedMonth } from '../data/fixed'
import { jobSummary, listJobs, pendingJobs } from '../data/jobs'
import { awaitingAdvance, loadIncoming } from '../data/incoming'
import CountUp from '../ui/CountUp'
import { afterSaleDue } from '../data/aftersale'
import { followUpDue } from '../data/followup'
import { dueTasks, listMachines } from '../data/machines'
import { monthGoal } from '../data/cashcut'
import { formatTime, KIND_LABEL, listAppointments } from '../data/agenda'
import { isLow, listMaterials } from '../data/materials'
import { formatMoney } from '../data/money'
import { listProducts } from '../data/products'
import { listOrders } from '../data/orders'
import { deletingSoon, listQuotes, needsAttention, purgeStaleQuotes } from '../data/quotes'
import type { Business } from '../data/types'
import type { Permission } from '../data/team'
import { useActor, useCan } from '../ui/actor'
import { InstallBanner } from '../ui/install'
import { type LucideIcon, CalendarDays, ArrowDown, ArrowUp, CalendarClock, ChartLine, Hammer, ChevronRight, FileText, HardDriveDownload, Inbox, Minus, Package, Plus, ShoppingBag, ShoppingCart, Sparkles, TriangleAlert, Truck, Users, Zap } from 'lucide-react'

const MODULES: { label: string; to: string; icon: LucideIcon; need?: Permission }[] = [
  { label: 'Inventario', to: '/inventario', icon: Package },
  { label: 'Estadísticas', to: '/estadisticas', icon: ChartLine, need: 'balance' },
  { label: 'Cotizaciones', to: '/cotizaciones', icon: FileText },
  { label: 'Cotizador', to: '/cotizador', icon: Zap },
  { label: 'Obras', to: '/obras', icon: Hammer },
  { label: 'Agenda', to: '/agenda', icon: CalendarDays },
  { label: 'Pagos fijos', to: '/pagos', icon: CalendarClock, need: 'expenses' },
  { label: 'Clientes', to: '/clientes', icon: Users },
  { label: 'Proveedores', to: '/proveedores', icon: Truck, need: 'expenses' },
  { label: 'Compras', to: '/compras', icon: ShoppingCart, need: 'expenses' },
  { label: 'Pedidos', to: '/pedidos', icon: Inbox },
  ...(import.meta.env.VITE_SYNC !== 'off' ? [{ label: 'Asistente', to: '/asistente', icon: Sparkles, need: 'balance' as Permission }] : []),
]

export default function Home({ business }: { business: Business }) {
  const actor = useActor()
  const can = useCan()
  const isOwner = actor.role === 'owner'
  const [today, setToday] = useState(() => dayKey(Date.now(), business.timezone))
  // Si la app se queda abierta pasada la medianoche, «hoy» cambia solo.
  useEffect(() => {
    const tick = () => setToday(dayKey(Date.now(), business.timezone))
    const id = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [business.timezone])
  const day = useLiveQuery(() => balanceForRange(business.id, periodRange('day', today, business.timezone)), [business.id, today, business.timezone])
  const yesterday = useLiveQuery(() => balanceForRange(business.id, periodRange('day', addDays(today, -1), business.timezone)), [business.id, today, business.timezone])
  const month = useLiveQuery(() => balanceForRange(business.id, periodRange('month', today, business.timezone)), [business.id, today, business.timezone])
  const lastMonth = useLiveQuery(() => balanceForRange(business.id, periodRange('month', shiftAnchor('month', today, -1), business.timezone)), [business.id, today, business.timezone])
  const change = day && yesterday ? changeVsYesterday(day.incomeCents, yesterday.incomeCents) : undefined
  const receivable = useLiveQuery(() => debtSummary(business.id, 'receivable', today), [business.id, today])
  const payable = useLiveQuery(() => debtSummary(business.id, 'payable', today), [business.id, today])
  // Las cotizaciones que nunca se concretaron se borran solas a los 30 días (con aviso 5 días antes).
  useEffect(() => { void purgeStaleQuotes(business.id, today, business.timezone).catch(() => undefined) }, [business.id, today, business.timezone])
  const soonDeleted = useLiveQuery(async () => deletingSoon(await listQuotes(business.id), today, business.timezone).length, [business.id, today, business.timezone]) ?? 0
  const followUps = useLiveQuery(async () => (await listQuotes(business.id)).filter((q) => followUpDue(q, today) !== undefined).length, [business.id, today]) ?? 0
  const afterSale = useLiveQuery(async () => afterSaleDue(await listJobs(business.id), today).length, [business.id, today]) ?? 0
  const goal = useLiveQuery(() => (business.monthGoalCents && can('balance') ? monthGoal(business.id, business.monthGoalCents, today, business.timezone) : Promise.resolve(undefined)), [business.id, business.monthGoalCents, today])
  const dueQuotes = useLiveQuery(async () => (await listQuotes(business.id)).filter((q) => needsAttention(q, today)).length, [business.id, today]) ?? 0
  const openOrders = useLiveQuery(async () => (await listOrders(business.id)).filter((o) => o.status === 'pending').length, [business.id]) ?? 0
  const jobs = useLiveQuery(() => jobSummary(business, today), [business, today])
  const owed = useLiveQuery(async () => (await loadIncoming(business.id, today)).totalCents, [business.id, today])
  const noAdvance = useLiveQuery(async () => awaitingAdvance(await listQuotes(business.id), today).length, [business.id, today]) ?? 0
  const sinObra = useLiveQuery(async () => (await pendingJobs(business.id, today)).length, [business.id, today]) ?? 0
  const visits = useLiveQuery(async () => (await listAppointments(business.id, today, today)).filter((a) => !a.done), [business.id, today]) ?? []
  const fixed = useLiveQuery(async () => {
    const m = await fixedMonth(business, today, today)
    return { late: m.rows.filter((r) => r.state === 'vencido').length, pending: m.rows.filter((r) => r.state === 'pendiente').length, remainingCents: m.remainingCents }
  }, [business, today])
  const backup = useLiveQuery(() => backupStatus(), [])
  const restock = useLiveQuery(() => listProducts(business.id, { onlyRestock: true }), [business.id]) ?? []
  const money = (c: number) => formatMoney(c, business.currency)
  // Pendientes del día en orden de importancia: primero lo de hoy y lo que es dinero.
  const I = (C: LucideIcon) => <C className="i-inline" aria-hidden />
  const alerts: { pri: number; to: string; icon: ReactNode; text: string; act: string }[] = []
  const lowMats = can('inventory') ? listMaterials(business).filter(isLow) : []
  const machineTasks = dueTasks(listMachines(business), today)
  if (visits.length) alerts.push({ pri: 1, to: '/agenda', icon: I(CalendarDays), act: 'Ver', text: visits.length === 1 ? `Hoy: ${KIND_LABEL[visits[0].kind].toLowerCase()}${visits[0].time ? ` a las ${formatTime(visits[0].time)}` : ''}${visits[0].title ? ` · ${visits[0].title}` : ''}` : `${visits.length} citas hoy` })
  if (jobs && jobs.unpaid > 0) alerts.push({ pri: 2, to: '/obras', icon: I(Hammer), act: 'Cobrar', text: jobs.unpaid === 1 ? '1 obra instalada sin liquidar' : `${jobs.unpaid} obras instaladas sin liquidar` })
  if (isOwner && backup?.due) alerts.push({ pri: 3, to: '/mas', icon: I(HardDriveDownload), act: 'Hacer copia', text: backup.ageDays === null ? 'Aún no has hecho una copia de seguridad' : `Hace ${backup.ageDays} días que no haces una copia de seguridad` })
  if (noAdvance > 0) alerts.push({ pri: 3, to: '/deudas', icon: I(FileText), act: 'Ver', text: noAdvance === 1 ? '1 cotización aceptada hace 3 días o más sin anticipo' : `${noAdvance} cotizaciones aceptadas hace 3 días o más sin anticipo` })
  if (sinObra > 0) alerts.push({ pri: 4, to: '/obras#sin-obra', icon: I(Hammer), act: 'Ver', text: sinObra === 1 ? '1 venta sin pasar a obra' : `${sinObra} ventas sin pasar a obra` })
  if (jobs && jobs.late > 0) alerts.push({ pri: 4, to: '/obras', icon: I(Hammer), act: 'Ver', text: jobs.late === 1 ? '1 obra atrasada' : `${jobs.late} obras atrasadas` })
  if (followUps > 0) alerts.push({ pri: 5, to: '/cotizaciones', icon: I(FileText), act: 'Escribir', text: followUps === 1 ? '1 cotización por dar seguimiento' : `${followUps} cotizaciones por dar seguimiento` })
  if (can('expenses') && fixed && fixed.late + fixed.pending > 0) alerts.push({ pri: fixed.late > 0 ? 6 : 11, to: '/pagos', icon: I(CalendarClock), act: 'Ver', text: `${fixed.late > 0 ? (fixed.late === 1 ? '1 pago fijo vencido' : `${fixed.late} pagos fijos vencidos`) : fixed.pending === 1 ? '1 pago fijo pendiente este mes' : `${fixed.pending} pagos fijos pendientes este mes`}${can('balance') ? ` · faltan ${money(fixed.remainingCents)}` : ''}` })
  if (openOrders > 0) alerts.push({ pri: 7, to: '/pedidos', icon: I(Inbox), act: 'Ver', text: openOrders === 1 ? '1 pedido pendiente' : `${openOrders} pedidos pendientes` })
  if (dueQuotes > 0) alerts.push({ pri: 8, to: '/cotizaciones', icon: I(FileText), act: 'Ver', text: dueQuotes === 1 ? '1 cotización por vencer o vencida' : `${dueQuotes} cotizaciones por vencer o vencidas` })
  if (jobs && jobs.thisWeek > 0) alerts.push({ pri: 9, to: '/obras', icon: I(Hammer), act: 'Ver', text: jobs.thisWeek === 1 ? '1 entrega esta semana' : `${jobs.thisWeek} entregas esta semana` })
  if (lowMats.length) alerts.push({ pri: 10, to: '/material', icon: I(TriangleAlert), act: 'Ver', text: lowMats.length === 1 ? `Falta material: ${lowMats[0].name}` : `${lowMats.length} materiales del taller por comprar` })
  if (machineTasks.length) alerts.push({ pri: 12, to: '/material', icon: <span aria-hidden>🔧</span>, act: 'Ver', text: `Mantenimiento: ${machineTasks.map((x) => `${x.task.name.toLowerCase()} (${x.machine.name})`).slice(0, 2).join(', ')}${machineTasks.length > 2 ? '…' : ''}` })
  if (afterSale > 0) alerts.push({ pri: 13, to: '/obras', icon: I(Hammer), act: 'Ver', text: afterSale === 1 ? '1 cliente para pedir reseña o dar ajuste' : `${afterSale} clientes para pedir reseña o dar ajuste` })
  if (soonDeleted > 0) alerts.push({ pri: 14, to: '/cotizaciones', icon: I(FileText), act: 'Ver', text: soonDeleted === 1 ? '1 cotización sin concretar se borra en unos días' : `${soonDeleted} cotizaciones sin concretar se borran en unos días` })
  if (restock.length > 0) alerts.push({ pri: 15, to: '/inventario?reabastecer=1', icon: I(TriangleAlert), act: 'Ver', text: restock.length === 1 ? `Reabastece ${restock[0].name}` : `${restock.length} productos necesitan reabastecerse` })
  if (can('balance') && Number(today.slice(8, 10)) <= 5) alerts.push({ pri: 16, to: '/corte', icon: I(ChartLine), act: 'Ver', text: 'Ya puedes bajar el reporte del mes pasado para tu contador' })
  alerts.sort((x, y) => x.pri - y.pri)
  return (
    <>
      {!can('balance') && (
        <section className="card today" aria-label="Registrar">
          <h2>{actor.id ? `Hola, ${actor.name}` : 'Hoy'}</h2>
          <Link to="/venta/nueva" className="btn dark"><Plus aria-hidden strokeWidth={2.25} /> Registrar venta</Link>
          {can('expenses') && <Link to="/gasto/nuevo" className="btn ghost"><Minus aria-hidden strokeWidth={2.25} /> Registrar gasto</Link>}
        </section>
      )}
      {can('balance') && (
      <section className="card today" aria-label="Tu negocio hoy">
        <h2>Tu negocio hoy</h2>
        <div className="today-top">
          <div>
            <strong className="today-sales">{day ? <CountUp cents={day.incomeCents} format={money} /> : '…'}</strong>
            <small className="muted">{day ? `Vendido hoy · ${day.salesCount === 1 ? '1 venta' : `${day.salesCount} ventas`}` : 'Vendido hoy'}</small>
          </div>
          {change && (
            <div className="today-vs">
              <small className="muted">vs ayer</small>
              <span className={`pill ${change.kind === 'pct' && change.pct < 0 ? 'down' : 'up'}`}>
                {change.kind === 'new' ? 'Nuevo' : <>{change.pct < 0 ? <ArrowDown aria-hidden /> : <ArrowUp aria-hidden />}{Math.abs(change.pct).toFixed(1)}%</>}
              </span>
            </div>
          )}
        </div>
        <Link to="/balance" className="today-bottom" aria-label="Ver el balance completo">
          <div>
            <strong className={day && day.profitCents < 0 ? 'neg' : 'pos'}>{day ? <CountUp cents={day.profitCents} format={money} /> : '…'}</strong>
            <small className="muted">Balance del día</small>
          </div>
          <div className="right">
            <strong className="neg">{day ? money(day.expenseCents) : '…'}</strong>
            <small className="muted">{day ? `Gastos hoy · ${day.expenseCount === 1 ? '1 gasto' : `${day.expenseCount} gastos`}` : 'Gastos hoy'}</small>
          </div>
        </Link>
        <Link to="/venta/nueva" className="btn dark"><Plus aria-hidden strokeWidth={2.25} /> Registrar venta</Link>
        <Link to="/gasto/nuevo" className="btn ghost"><Minus aria-hidden strokeWidth={2.25} /> Registrar gasto</Link>
        <small className="muted">Cuenta lo que ya cobraste y pagaste; lo fiado cuenta cuando se cobra.</small>
      </section>
      )}
      <InstallBanner />
      {alerts.length > 0 && (
        <section className="todo" aria-label="Pendientes">
          {alerts.slice(0, 5).map((x) => <Link key={x.text} to={x.to} className="alert">{x.icon} {x.text}<span>{x.act}</span></Link>)}
          {alerts.length > 5 && (
            <details className="todo-more">
              <summary>Ver {alerts.length - 5} {alerts.length - 5 === 1 ? 'pendiente más' : 'pendientes más'}</summary>
              {alerts.slice(5).map((x) => <Link key={x.text} to={x.to} className="alert">{x.icon} {x.text}<span>{x.act}</span></Link>)}
            </details>
          )}
        </section>
      )}
      {can('balance') && month && (month.incomeCents > 0 || month.expenseCents > 0) && (
        <Link to="/balance?p=month" className="card month-card" aria-label="Resumen del mes">
          <div className="row-between"><strong>Este mes</strong><small className="muted">{new Intl.DateTimeFormat('es-MX', { month: 'long' }).format(new Date(`${today}T12:00:00`))}</small></div>
          <div className="month-grid">
            <div><small className="muted">Vendiste</small><strong className="pos">{money(month.incomeCents)}</strong></div>
            <div><small className="muted">Gastaste</small><strong className="neg">{money(month.expenseCents)}</strong></div>
            <div><small className="muted">Te quedó</small><strong className={month.profitCents < 0 ? 'neg' : 'pos'}>{money(month.profitCents)}</strong></div>
          </div>
          {lastMonth && (lastMonth.incomeCents > 0 || lastMonth.expenseCents > 0) && <small className="muted">El mes pasado completo: vendiste {money(lastMonth.incomeCents)} y te quedó {money(lastMonth.profitCents)}.</small>}
        </Link>
      )}
      {goal && (
        <Link to="/corte" className="card goal-card">
          <div className="row-between"><strong>Meta del mes</strong><small className="muted">{formatMoney(goal.soldCents, business.currency)} de {formatMoney(goal.goalCents, business.currency)}</small></div>
          <div className="goal-bar" aria-hidden><span style={{ width: `${goal.pct}%` }} /><i style={{ left: `${Math.min(100, (goal.expectedCents / goal.goalCents) * 100)}%` }} /></div>
          <small className="muted">{goal.soldCents >= goal.goalCents ? '¡Meta cumplida! 🎉' : `${goal.pct} % · ${goal.soldCents >= goal.expectedCents ? 'vas adelantado' : 'vas atrasado'}`}</small>
        </Link>
      )}
      {can('balance') && ((owed ?? receivable?.totalCents ?? 0) > 0 || (payable?.totalCents ?? 0) > 0) && (
        <section className="stats">
          <Link to="/deudas" className="card stat plain">
            <small>Te deben</small>
            <strong className="pos">{formatMoney(owed ?? receivable?.totalCents ?? 0, business.currency)}</strong>
          </Link>
          <Link to="/deudas?t=pagar" className="card stat plain">
            <small>Debes</small>
            <strong className="neg">{formatMoney(payable?.totalCents ?? 0, business.currency)}</strong>
          </Link>
        </section>
      )}
      <h2 className="discover">Descubre todo lo que puedes hacer</h2>
      {isOwner && <Link to="/catalogo" className="banner">
        <ShoppingBag className="banner-icon" aria-hidden strokeWidth={1.75} />
        <span className="grow">
          <strong>Catálogo</strong>
          <small>Comparte tus productos y recibe pedidos</small>
        </span>
        <ChevronRight aria-hidden className="chev" />
      </Link>}
      <div className="tiles">
        {MODULES.filter((m) => !m.need || can(m.need)).map((m) => (
          <Link key={m.label} to={m.to} className="tile">
            <m.icon aria-hidden strokeWidth={1.75} />
            {m.label}
          </Link>
        ))}
      </div>
    </>
  )
}
