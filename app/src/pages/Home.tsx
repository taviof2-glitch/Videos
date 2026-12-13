import { stuckJobs, upcomingDates } from '../data/crm'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { useEffect, useState, type ReactNode } from 'react'
import { backupStatus } from '../data/backup'
import { balanceForRange, changeVsYesterday } from '../data/balance'
import { addDays, dayKey, periodRange, shiftAnchor } from '../data/dates'
import { debtSummary } from '../data/debts'
import { fixedMonth } from '../data/fixed'
import { dueThisWeek, isDelivered, isLate, jobLosing, jobProfit, jobSummary, listJobs, pendingJobs } from '../data/jobs'
import { dayNumber, formatDay, weekdayShort } from '../data/dates'
import { listContacts } from '../data/contacts'
import GoalRing from '../ui/GoalRing'
import { awaitingAdvance, loadIncoming } from '../data/incoming'
import CountUp from '../ui/CountUp'
import { afterSaleDue } from '../data/aftersale'
import { followUpDue } from '../data/followup'
import { dueTasks, listMachines } from '../data/machines'
import { monthGoal } from '../data/cashcut'
import { formatTime, KIND_LABEL, listAppointments } from '../data/agenda'
import { isLow, listMaterials } from '../data/materials'
import { formatMoney } from '../data/money'
import { PRICES_STALE_DAYS, pricesAgeDays } from '../data/quoter'
import { listProducts } from '../data/products'
import { listOrders } from '../data/orders'
import { deletingSoon, listQuotes, needsAttention, purgeStaleQuotes } from '../data/quotes'
import type { Business } from '../data/types'
import type { Permission } from '../data/team'
import { useActor, useCan } from '../ui/actor'
import { InstallBanner } from '../ui/install'
import { type LucideIcon, Banknote, MessageCircle, CalendarDays, ArrowDown, ArrowUp, CalendarClock, ChartLine, Hammer, ChevronRight, FileText, HardDriveDownload, Inbox, Minus, Package, Plus, ShoppingBag, ShoppingCart, Sparkles, TriangleAlert, Wrench, Truck, Users, Zap } from 'lucide-react'

const MODULES: { label: string; to: string; icon: LucideIcon; color: string; need?: Permission }[] = [
  { label: 'Inventario', color: '#a2845e', to: '/inventario', icon: Package },
  { label: 'Estadísticas', color: '#34c759', to: '/estadisticas', icon: ChartLine, need: 'balance' },
  { label: 'Cotizaciones', color: '#0a84ff', to: '/cotizaciones', icon: FileText },
  { label: 'Cotizador', color: '#ff9500', to: '/cotizador', icon: Zap },
  { label: 'Obras', color: '#5856d6', to: '/obras', icon: Hammer },
  { label: 'Agenda', color: '#5856d6', to: '/agenda', icon: CalendarDays },
  { label: 'Pagos fijos', color: '#34c759', to: '/pagos', icon: CalendarClock, need: 'expenses' },
  { label: 'Clientes', color: '#0a84ff', to: '/clientes', icon: Users },
  { label: 'Proveedores', color: '#a2845e', to: '/proveedores', icon: Truck, need: 'expenses' },
  { label: 'Compras', color: '#a2845e', to: '/compras', icon: ShoppingCart, need: 'expenses' },
  { label: 'Pedidos', color: '#0a84ff', to: '/pedidos', icon: Inbox },
  ...(import.meta.env.VITE_SYNC !== 'off' ? [{ label: 'Asistente', color: '#1c1c1e', to: '/asistente', icon: Sparkles, need: 'balance' as Permission }] : []),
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
  const week = useLiveQuery(() => Promise.all(Array.from({ length: 7 }, (_, i) => balanceForRange(business.id, periodRange('day', addDays(today, i - 6), business.timezone)).then((b) => b.incomeCents))), [business.id, today, business.timezone])
  const months = useLiveQuery(() => {
    const anchors = [today]
    for (let i = 0; i < 5; i++) anchors.unshift(shiftAnchor('month', anchors[0], -1))
    return Promise.all(anchors.map((a) => balanceForRange(business.id, periodRange('month', a, business.timezone)).then((b) => b.incomeCents)))
  }, [business.id, today, business.timezone])
  const change = day && yesterday && (day.incomeCents > 0 || yesterday.incomeCents > 0) ? changeVsYesterday(day.incomeCents, yesterday.incomeCents) : undefined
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
  // «Qué sigue hoy»: lo concreto (a quién cobrarle, qué entregar, a quién escribirle), cada cosa con su botón.
  const next = useLiveQuery(async () => {
    const [inc, js, qs, cs] = await Promise.all([loadIncoming(business.id, today), listJobs(business.id), listQuotes(business.id), listContacts(business.id, 'customer')])
    const who = new Map(cs.map((c) => [c.id, c.name.split(/\s+/)[0]]))
    const name = (id?: string) => who.get(id ?? '') ?? 'cliente'
    const collect = inc.groups.filter((g) => g.key === 'tarde' || g.key === 's0').flatMap((g) => g.items.map((i) => ({ i, late: g.key === 'tarde' }))).sort((a, b) => b.i.cents - a.i.cents)
    const deliver = js.filter((j) => isLate(j.job, today) || dueThisWeek(j.job, today)).sort((a, b) => a.job.deliveryDate!.localeCompare(b.job.deliveryDate!))
    const follow = qs.filter((q) => !q.job && followUpDue(q, today) !== undefined)
    return {
      collect: collect.slice(0, 2).map(({ i, late }) => ({ to: i.kind === 'obra' ? `/obras?abrir=${i.id}` : i.kind === 'aceptada' ? `/cotizaciones/${i.id}` : i.contactId ? `/deudas/${i.contactId}` : '/deudas', text: `Cobrar ${formatMoney(i.cents, business.currency)} a ${name(i.contactId)}`, sub: `${i.title}${late ? ' · ya debió pagar' : ' · esta semana'}`, late })),
      deliver: deliver.slice(0, 2).map((j) => ({ to: `/obras?abrir=${j.id}`, text: `Entregar ${j.title.toLowerCase()} a ${name(j.contactId)}`, sub: isLate(j.job, today) ? `Atrasada · era el ${formatDay(j.job.deliveryDate!)}` : `${weekdayShort(j.job.deliveryDate!)} ${formatDay(j.job.deliveryDate!)}`, late: isLate(j.job, today) })),
      follow: follow.slice(0, 2).map((q) => ({ to: `/cotizaciones/${q.id}`, text: `Escribirle a ${name(q.contactId)}`, sub: `Cotización de ${q.title.toLowerCase()} sin respuesta`, late: false })),
      more: { collect: collect.length, deliver: deliver.length, follow: follow.length },
    }
  }, [business.id, business.currency, today])
  // La semana de un vistazo: qué se entrega, qué citas hay y qué se cobra cada día.
  const weekDays = useLiveQuery(async () => {
    const [js, ap, inc] = await Promise.all([listJobs(business.id), listAppointments(business.id, today, addDays(today, 6)), loadIncoming(business.id, today)])
    const owedItems = inc.groups.flatMap((g) => g.items)
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(today, i)
      return {
        d,
        deliver: js.filter((j) => j.job.deliveryDate === d && !isDelivered(j.job)).map((j) => ({ to: `/obras?abrir=${j.id}`, text: `Entregar ${j.title.toLowerCase()}` })),
        appts: ap.filter((a) => a.date === d && !a.done).map((a) => ({ to: '/agenda', text: `${KIND_LABEL[a.kind]}${a.time ? ` a las ${formatTime(a.time)}` : ''}${a.title ? ` · ${a.title}` : ''}` })),
        collect: owedItems.filter((x) => x.date === d).map((x) => ({ to: x.kind === 'obra' ? `/obras?abrir=${x.id}` : x.contactId ? `/deudas/${x.contactId}` : '/deudas', text: `Cobrar ${formatMoney(x.cents, business.currency)} · ${x.title}` })),
      }
    })
  }, [business.id, business.currency, today])
  const [pickDay, setPickDay] = useState<string>()
  // Obras que ya van perdiendo: gastaron más de lo cotizado (solo con gastos reales anotados).
  const losing = useLiveQuery(async () => (can('balance') ? (await listJobs(business.id)).filter((j) => j.job.stage !== 'liquidado' && jobLosing(jobProfit(business, j))) : []), [business]) ?? []
  const backup = useLiveQuery(() => backupStatus(), [])
  const restock = useLiveQuery(() => listProducts(business.id, { onlyRestock: true }), [business.id]) ?? []
  const money = (c: number) => formatMoney(c, business.currency)
  const crm = useLiveQuery(async () => {
    const [contacts, quotes, js] = await Promise.all([listContacts(business.id, 'customer'), listQuotes(business.id), listJobs(business.id)])
    return { dates: upcomingDates(contacts, quotes, today), stuck: stuckJobs(js, today) }
  }, [business.id, today])
  // Pendientes del día en orden de importancia: primero lo de hoy y lo que es dinero.
  const TONE = new Map<LucideIcon, string>([[CalendarDays, '#ff3b30'], [Hammer, '#ff9500'], [HardDriveDownload, '#0a84ff'], [FileText, '#5856d6'], [CalendarClock, '#af52de'], [Inbox, '#30b0c7'], [TriangleAlert, '#ffb300'], [ChartLine, '#34c759'], [Wrench, '#8e8e93']])
  const I = (C: LucideIcon) => <i className="al-ic" style={{ background: TONE.get(C) ?? '#8e8e93' }}><C aria-hidden strokeWidth={2.1} /></i>
  const alerts: { pri: number; to: string; icon: ReactNode; text: string; act: string }[] = []
  if (crm?.dates.length) alerts.push({ pri: 3, to: `/clientes/${crm.dates[0].contactId}`, icon: I(CalendarClock), act: 'Ver', text: crm.dates.length === 1 ? `${crm.dates[0].text} (${crm.dates[0].day === today ? 'hoy' : formatDay(crm.dates[0].day)})` : `${crm.dates[0].text} y ${crm.dates.length - 1} fecha${crm.dates.length > 2 ? 's' : ''} más esta semana` })
  if (crm?.stuck.length) alerts.push({ pri: 2, to: `/obras?abrir=${crm.stuck[0].id}`, icon: I(Hammer), act: 'Ver', text: crm.stuck.length === 1 ? `«${crm.stuck[0].title}» lleva ${crm.stuck[0].days} días en la misma etapa` : `${crm.stuck.length} obras llevan más de 10 días en la misma etapa` })
  const lowMats = can('inventory') ? listMaterials(business).filter(isLow) : []
  const machineTasks = dueTasks(listMachines(business), today)
  if (visits.length) alerts.push({ pri: 1, to: '/agenda', icon: I(CalendarDays), act: 'Ver', text: visits.length === 1 ? `Hoy: ${KIND_LABEL[visits[0].kind].toLowerCase()}${visits[0].time ? ` a las ${formatTime(visits[0].time)}` : ''}${visits[0].title ? ` · ${visits[0].title}` : ''}` : `${visits.length} citas hoy` })
  if (losing.length) alerts.push({ pri: 1, to: `/obras?abrir=${losing[0].id}`, icon: I(TriangleAlert), act: 'Revisar', text: losing.length === 1 ? `«${losing[0].title}» ya gastó más de lo cotizado` : `${losing.length} obras ya gastaron más de lo cotizado` })
  if (jobs && jobs.unpaid > 0) alerts.push({ pri: 2, to: '/obras', icon: I(Hammer), act: 'Cobrar', text: jobs.unpaid === 1 ? '1 obra instalada sin liquidar' : `${jobs.unpaid} obras instaladas sin liquidar` })
  // Todas las cotizaciones salen de «Mis costos»: si llevan meses sin revisarse, se cotiza con precios viejos.
  const priceAge = pricesAgeDays(business)
  if (isOwner && business.quoter && (priceAge === undefined || priceAge >= PRICES_STALE_DAYS)) alerts.push({ pri: 3, to: '/cotizador?costos=1', icon: I(TriangleAlert), act: 'Revisar', text: priceAge === undefined ? 'Revisa que los precios de «Mis costos» sigan al día' : `Hace ${Math.round(priceAge / 30)} meses que no revisas los precios de «Mis costos»` })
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
  if (machineTasks.length) alerts.push({ pri: 12, to: '/material', icon: I(Wrench), act: 'Ver', text: `Mantenimiento: ${machineTasks.map((x) => `${x.task.name.toLowerCase()} (${x.machine.name})`).slice(0, 2).join(', ')}${machineTasks.length > 2 ? '…' : ''}` })
  if (afterSale > 0) alerts.push({ pri: 13, to: '/obras', icon: I(Hammer), act: 'Ver', text: afterSale === 1 ? '1 cliente para pedir reseña o dar ajuste' : `${afterSale} clientes para pedir reseña o dar ajuste` })
  if (soonDeleted > 0) alerts.push({ pri: 14, to: '/cotizaciones', icon: I(FileText), act: 'Ver', text: soonDeleted === 1 ? '1 cotización sin concretar se borra en unos días' : `${soonDeleted} cotizaciones sin concretar se borran en unos días` })
  if (restock.length > 0) alerts.push({ pri: 15, to: '/inventario?reabastecer=1', icon: I(TriangleAlert), act: 'Ver', text: restock.length === 1 ? `Reabastece ${restock[0].name}` : `${restock.length} productos necesitan reabastecerse` })
  if (can('balance') && Number(today.slice(8, 10)) <= 5) alerts.push({ pri: 16, to: '/corte', icon: I(ChartLine), act: 'Ver', text: 'Ya puedes bajar el reporte del mes pasado para tu contador' })
  alerts.sort((x, y) => x.pri - y.pri)
  // Lo concreto va primero; el aviso general de lo mismo solo se queda si hay más de lo que ya se enlistó.
  const steps = [
    ...(can('balance') ? (next?.collect ?? []).map((s) => ({ ...s, icon: Banknote, color: '#34c759', act: 'Cobrar' })) : []),
    ...(next?.deliver ?? []).map((s) => ({ ...s, icon: Hammer, color: '#ff9500', act: 'Abrir' })),
    ...(next?.follow ?? []).map((s) => ({ ...s, icon: MessageCircle, color: '#0a84ff', act: 'Escribir' })),
  ]
  const covered = (t: string) => !!next && ((/obras? atrasadas?|entregas? esta semana/.test(t) && next.more.deliver <= 2) || (/por dar seguimiento/.test(t) && next.more.follow <= 2))
  const rest = alerts.filter((x) => !covered(x.text))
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
      <>
      <section className="hero" aria-label="Tu negocio hoy">
        <h2>Tu negocio hoy</h2>
        <div className="hero-main">
          <strong className="hero-big">{day ? <CountUp cents={day.incomeCents} format={money} /> : '…'}</strong>
          <small>{day ? `Cobrado hoy · ${day.salesCount === 1 ? '1 venta anotada' : `${day.salesCount} ventas anotadas`}` : 'Cobrado hoy'}</small>
        </div>
        <div className="hero-row">
          {change ? (
          <span className={`pill ${change.kind === 'pct' && change.pct < 0 ? 'down' : 'up'}`}>
            {change.kind === 'new' ? 'Mejor que ayer' : <>{change.pct < 0 ? <ArrowDown aria-hidden /> : <ArrowUp aria-hidden />}{Math.abs(change.pct).toFixed(1)}% vs ayer</>}
          </span>
        ) : <span />}
          {week && week.filter((v) => v > 0).length > 1 && <Spark values={week} />}
        </div>
        <div className="hero-stats">
          <Link to="/balance" aria-label="Ver el balance completo">
            <strong className={day && day.profitCents < 0 ? 'neg' : 'pos'}>{day ? <CountUp cents={day.profitCents} format={money} /> : '…'}</strong>
            <small>Balance del día</small>
          </Link>
          <Link to="/balance">
            <strong>{day ? money(day.expenseCents) : '…'}</strong>
            <small>{day ? `Gastos hoy · ${day.expenseCount === 1 ? '1 gasto' : `${day.expenseCount} gastos`}` : 'Gastos hoy'}</small>
          </Link>
        </div>
      </section>
      <div className="acts">
        <Link to="/venta/nueva" className="act sale"><i><Plus aria-hidden strokeWidth={2.6} /></i>Registrar venta</Link>
        <Link to="/gasto/nuevo" className="act"><i><Minus aria-hidden strokeWidth={2.6} /></i>Registrar gasto</Link>
      </div>
      </>
      )}
      <InstallBanner />
      {weekDays && weekDays.some((x) => x.deliver.length + x.appts.length + x.collect.length > 0) && (() => {
        const sel = weekDays.find((x) => x.d === pickDay)
        const items = sel ? [...sel.deliver.map((x) => ({ ...x, c: 'd' })), ...sel.appts.map((x) => ({ ...x, c: 'a' })), ...sel.collect.map((x) => ({ ...x, c: 'c' }))] : []
        return (
          <section className="card week-strip" aria-label="Tu semana">
            <div className="ws-days">
              {weekDays.map((x, i) => (
                <button key={x.d} type="button" className={`${x.d === pickDay ? 'on' : ''} ${i === 0 ? 'today' : ''}`} aria-pressed={x.d === pickDay} aria-label={`${weekdayShort(x.d)} ${dayNumber(x.d)}: ${x.deliver.length} entregas, ${x.appts.length} citas, ${x.collect.length} cobros`} onClick={() => setPickDay(x.d === pickDay ? undefined : x.d)}>
                  <small>{i === 0 ? 'Hoy' : weekdayShort(x.d)}</small><b>{dayNumber(x.d)}</b>
                  <span className="ws-dots">{x.deliver.length > 0 && <i className="d" />}{x.appts.length > 0 && <i className="a" />}{x.collect.length > 0 && <i className="c" />}</span>
                </button>
              ))}
            </div>
            {sel ? (items.length ? <ul className="ws-list">{items.map((x) => <li key={x.c + x.text}><Link to={x.to}><i className={x.c} />{x.text}</Link></li>)}</ul> : <p className="muted ws-none">Nada apuntado ese día.</p>)
              : <p className="ws-legend"><span><i className="d" />Entregas</span><span><i className="a" />Citas</span><span><i className="c" />Cobros</span></p>}
          </section>
        )
      })()}
      {steps.length + rest.length > 0 && (
        <section className="todo" aria-label="Qué sigue hoy">
          <h3>Qué sigue hoy · {steps.length + rest.length}</h3>
          <div className="todo-list">
            {steps.map((x) => <Link key={x.to + x.text} to={x.to} className={`alert step ${x.late ? 'late' : ''}`}><i className="al-ic" style={{ background: x.color }}><x.icon aria-hidden strokeWidth={2.1} /></i><b>{x.text}<small>{x.sub}</small></b><span className="go">{x.act}</span></Link>)}
            {rest.slice(0, Math.max(2, 5 - steps.length)).map((x) => <Link key={x.text} to={x.to} className="alert">{x.icon}<b>{x.text}</b><span>{x.act}</span><ChevronRight aria-hidden className="chev" /></Link>)}
          </div>
          {rest.length > Math.max(2, 5 - steps.length) && (
            <details className="todo-more">
              <summary>Ver {rest.length - Math.max(2, 5 - steps.length)} más</summary>
              <div className="todo-list">{rest.slice(Math.max(2, 5 - steps.length)).map((x) => <Link key={x.text} to={x.to} className="alert">{x.icon}<b>{x.text}</b><span>{x.act}</span><ChevronRight aria-hidden className="chev" /></Link>)}</div>
            </details>
          )}
        </section>
      )}
      {can('balance') && month && (month.incomeCents > 0 || month.expenseCents > 0) && (
        <Link to="/balance?p=month" className="card month-card" aria-label="Resumen del mes">
          <div className="row-between">
            <div><strong>Este mes</strong><small className="muted"> · {new Intl.DateTimeFormat('es-MX', { month: 'long' }).format(new Date(`${today}T12:00:00`))}</small></div>
            {months && months.filter((v) => v > 0).length > 1 && <div className="mini-bars" aria-hidden>{months.map((v, i) => <span key={i} className={i === months.length - 1 ? 'on' : ''} style={{ height: `${Math.max(8, (v / Math.max(...months, 1)) * 100)}%` }} />)}</div>}
          </div>
          <div className="month-grid">
            <div><small className="muted">Cobraste</small><strong className="pos">{money(month.incomeCents)}</strong></div>
            <div><small className="muted">Gastaste</small><strong className="neg">{money(month.expenseCents)}</strong></div>
            <div><small className="muted">Te quedó</small><strong className={month.profitCents < 0 ? 'neg' : 'pos'}>{money(month.profitCents)}</strong></div>
          </div>
          {lastMonth && (lastMonth.incomeCents > 0 || lastMonth.expenseCents > 0) && <small className="muted">El mes pasado completo: vendiste {money(lastMonth.incomeCents)} y te quedó {money(lastMonth.profitCents)}.</small>}
        </Link>
      )}
      {goal && (
        <Link to="/corte" className="card goal-card ring">
          <GoalRing pct={goal.pct} expectedPct={(goal.expectedCents / Math.max(1, goal.goalCents)) * 100} done={goal.soldCents >= goal.goalCents} />
          <div>
            <strong>Meta del mes</strong>
            <span className="goal-num">{formatMoney(goal.soldCents, business.currency)} <small className="muted">de {formatMoney(goal.goalCents, business.currency)}</small></span>
            <small className="muted">{goal.soldCents >= goal.goalCents ? '¡Meta cumplida! 🎉' : `${goal.soldCents >= goal.expectedCents ? 'Vas adelantado' : 'Vas atrasado'} · te faltan ${formatMoney(goal.goalCents - goal.soldCents, business.currency)}${goal.daysLeft > 0 ? ` (${formatMoney(goal.perDayCents, business.currency)} por día)` : ''}`}</small>
          </div>
        </Link>
      )}
      {!goal && can('balance') && isOwner && !business.monthGoalCents && month && month.incomeCents > 0 && (
        <Link to="/corte" className="card goal-card ring empty">
          <GoalRing pct={0} expectedPct={0} done={false} />
          <div><strong>Ponte una meta del mes</strong><small className="muted">Dime cuánto quieres vender y te voy diciendo si vas bien.</small></div>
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
            <strong className={payable?.totalCents ? 'neg' : ''}>{formatMoney(payable?.totalCents ?? 0, business.currency)}</strong>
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
            <i className="mod-ic" style={{ background: m.color }}><m.icon aria-hidden strokeWidth={2.1} /></i>
            {m.label}
          </Link>
        ))}
      </div>
    </>
  )
}

/** Rayita de lo vendido en los últimos 7 días (hoy al final). */
function Spark({ values }: { values: number[] }) {
  const max = Math.max(...values, 1)
  const pts = values.map((v, i) => [2 + (i * 116) / (values.length - 1), 44 - (v / max) * 38] as const)
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('')
  const last = pts[pts.length - 1]
  return (
    <svg className="spark" viewBox="0 0 120 50" aria-hidden>
      <path d={`${d}V50H2Z`} className="spark-area" />
      <path d={d} className="spark-line" pathLength={1} />
      <circle cx={last[0]} cy={last[1]} r={3.5} className="spark-dot" />
    </svg>
  )
}
