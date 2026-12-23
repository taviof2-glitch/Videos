import { stuckJobs, upcomingDates } from '../data/crm'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { backupStatus } from '../data/backup'
import { balanceForRange, changeVsYesterday } from '../data/balance'
import { debtSummary, orphanPayments } from '../data/debts'
import { fixedMonth } from '../data/fixed'
import { dueThisWeek, isDelivered, isLate, listJobs, pendingJobs, summarizeJobs } from '../data/jobs'
import { addDays, dayNumber, formatDay, periodRange, shiftAnchor, weekdayLong, weekdayShort } from '../data/dates'
import { listContacts } from '../data/contacts'
import GoalRing from '../ui/GoalRing'
import { awaitingAdvance, loadIncoming } from '../data/incoming'
import CountUp from '../ui/CountUp'
import { afterSaleDue } from '../data/aftersale'
import { followUpDue } from '../data/followup'
import { dueTasks, listMachines } from '../data/machines'
import { monthGoal } from '../data/cashcut'
import { formatTime, kindLabel, listAppointments } from '../data/agenda'
import { isLow, listMaterials } from '../data/materials'
import { formatMoney, formatMoneyShort } from '../data/money'
import { PRICES_STALE_DAYS, pricesAgeDays } from '../data/quoterPrices'
import { listProducts } from '../data/products'
import { listOrders } from '../data/orders'
import { deletingSoon, editableSales, listQuotes, needsAttention, purgeStaleQuotes } from '../data/quotes'
import { docNumber } from '../data/folio'
import { optionsToApply } from '../data/quoteOptions'
import type { Business } from '../data/types'
import { useToday } from '../ui/useToday'
import { bumpMenuUse, menuAllowed, readMenuUse, topMenu } from '../ui/menuUse'
import { COBRADO, GANANCIA, GASTADO, REGISTRAR_GASTO, REGISTRAR_VENTA } from '../ui/words'
import { useActor, useCan } from '../ui/actor'
import { abreTeclado } from '../ui/notes/teclado'
import { useSyncStatus } from '../sync/runner'
import { InstallBanner } from '../ui/install'
import { type LucideIcon, Banknote, MessageCircle, CalendarDays, ArrowDown, ArrowUp, CalendarClock, ChartLine, Hammer, ChevronRight, FileText, HardDriveDownload, Inbox, Minus, PartyPopper, Plus, Ruler, ShoppingCart, TriangleAlert, Wrench, Zap } from 'lucide-react'

// Lo que sale en «Lo que más usas» mientras no haya uso guardado. Cotizador y Obras no: ya tienen su botón arriba.
const FIRST_USED = ['/notas', '/material-necesario', '/cotizaciones', '/cortes', '/plan', '/agenda', '/clientes', '/modo-taller', '/herramientas', '/inventario']
// «Por comprar» abre la misma pantalla que «Qué comprar», así que no se repite abajo. «Notas» sí sale: es la lista de lo ya medido.
const HAS_BUTTON = ['/cotizador', '/obras', '/material-necesario']

/** De aquí se abre el formulario: su flecha regresa a Inicio. */
const HERE = { from: '/' }

export default function Home({ business }: { business: Business }) {
  const actor = useActor()
  const can = useCan()
  const isOwner = actor.role === 'owner'
  const sync = useSyncStatus()
  // La sesión de la nube caducó con el negocio conectado: nada sube hasta volver a entrar.
  const cloudOut = !!sync.link && sync.phase === 'signed-out'
  const cloudOutText = `Se cerró tu sesión de la nube.${sync.pending > 0 ? ` ${sync.pending === 1 ? 'Hay 1 cambio' : `Hay ${sync.pending} cambios`} sin subir.` : ' Tus cambios no se están subiendo.'}`
  const today = useToday(business.timezone)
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
  // Cotizaciones y obras se leen una sola vez para todo Inicio: cada lectura trae las fotos de las obras y antes se
  // repetía en más de diez consultas.
  const desk = useLiveQuery(async () => {
    const quotes = await listQuotes(business.id)
    const js = await listJobs(business.id, quotes)
    const [inc, pending, customers, ap] = await Promise.all([
      loadIncoming(business.id, today, { quotes, jobs: js }), pendingJobs(business.id, today, quotes),
      listContacts(business.id, 'customer'), listAppointments(business.id, today, addDays(today, 6)),
    ])
    return { quotes, jobs: js, inc, sinObra: pending.length, customers, ap, unpaid: await editableSales(quotes) }
  }, [business.id, today])
  const tz = business.timezone
  const soonDeleted = useMemo(() => (desk ? deletingSoon(desk.quotes, today, tz).length : 0), [desk, today, tz])
  const followUps = useMemo(() => (desk ? desk.quotes.filter((q) => followUpDue(q, today, tz) !== undefined).length : 0), [desk, today, tz])
  const afterSale = useMemo(() => (desk ? afterSaleDue(desk.jobs, today).length : 0), [desk, today])
  const dueQuotes = useMemo(() => (desk ? desk.quotes.filter((q) => needsAttention(q, today)).length : 0), [desk, today])
  const jobs = useMemo(() => (desk ? summarizeJobs(desk.jobs, today) : undefined), [desk, today])
  const owed = desk?.inc.totalCents
  // El cliente eligió una opción en su enlace: el precio no se cambia solo, se avisa para que el dueño lo ponga.
  const picked = useMemo(() => (desk ? optionsToApply(desk.quotes, desk.unpaid) : []), [desk])
  const noAdvance = useMemo(() => (desk ? awaitingAdvance(desk.quotes, today, tz, 3, desk.unpaid).length : 0), [desk, today, tz])
  const sinObra = desk?.sinObra ?? 0
  const goal = useLiveQuery(() => (business.monthGoalCents && can('balance') ? monthGoal(business.id, business.monthGoalCents, today, business.timezone) : Promise.resolve(undefined)), [business.id, business.monthGoalCents, today])
  const openOrders = useLiveQuery(async () => (await listOrders(business.id)).filter((o) => o.status === 'pending').length, [business.id]) ?? 0
  const visits = useLiveQuery(async () => (await listAppointments(business.id, today, today)).filter((a) => !a.done), [business.id, today]) ?? []
  const fixed = useLiveQuery(async () => {
    const m = await fixedMonth(business, today, today)
    return { late: m.rows.filter((r) => r.state === 'vencido').length, pending: m.rows.filter((r) => r.state === 'pendiente').length, remainingCents: m.remainingCents }
  }, [business, today])
  // «Qué sigue hoy»: lo concreto (a quién cobrarle, qué entregar, a quién escribirle), cada cosa con su botón.
  const next = useMemo(() => {
    if (!desk) return undefined
    const who = new Map(desk.customers.map((c) => [c.id, c.name.split(/\s+/)[0]]))
    const name = (id?: string) => who.get(id ?? '') ?? 'cliente'
    const collect = desk.inc.groups.filter((g) => g.key === 'tarde' || g.key === 's0').flatMap((g) => g.items.map((i) => ({ i, late: g.key === 'tarde' }))).sort((a, b) => b.i.cents - a.i.cents)
    const deliver = desk.jobs.filter((j) => isLate(j.job, today) || dueThisWeek(j.job, today)).sort((a, b) => a.job.deliveryDate!.localeCompare(b.job.deliveryDate!))
    const follow = desk.quotes.filter((q) => !q.job && followUpDue(q, today, tz) !== undefined)
    return {
      collect: collect.slice(0, 2).map(({ i, late }) => ({ to: i.kind === 'obra' ? `/obras?abrir=${i.id}` : i.kind === 'aceptada' ? `/cotizaciones/${i.id}` : i.contactId ? `/deudas/${i.contactId}` : '/deudas', text: `Cobrar ${formatMoney(i.cents, business.currency)} a ${name(i.contactId)}`, sub: `${i.title}${late ? ' · ya debió pagar' : ' · esta semana'}`, late })),
      deliver: deliver.slice(0, 2).map((j) => ({ to: `/obras?abrir=${j.id}`, text: `Entregar ${j.title.toLowerCase()} a ${name(j.contactId)}`, sub: isLate(j.job, today) ? `Atrasada · era el ${formatDay(j.job.deliveryDate!)}` : `${weekdayShort(j.job.deliveryDate!)} ${formatDay(j.job.deliveryDate!)}`, late: isLate(j.job, today) })),
      follow: follow.slice(0, 2).map((q) => ({ to: `/cotizaciones/${q.id}`, text: `Escribirle a ${name(q.contactId)}`, sub: `Cotización de ${q.title.toLowerCase()} sin respuesta`, late: false })),
      more: { collect: collect.length, deliver: deliver.length, follow: follow.length },
    }
  }, [desk, business.currency, today, tz])
  // La semana de un vistazo: qué se entrega, qué citas hay y qué se cobra cada día.
  const weekDays = useMemo(() => {
    if (!desk) return undefined
    const owedItems = desk.inc.groups.flatMap((g) => g.items)
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(today, i)
      return {
        d,
        deliver: desk.jobs.filter((j) => j.job.deliveryDate === d && !isDelivered(j.job)).map((j) => ({ to: `/obras?abrir=${j.id}`, text: `Entregar ${j.title.toLowerCase()}` })),
        appts: desk.ap.filter((a) => a.date === d && !a.done).map((a) => ({ to: '/agenda', text: `${kindLabel(a.kind)}${a.time ? ` a las ${formatTime(a.time)}` : ''}${a.title ? ` · ${a.title}` : ''}` })),
        collect: owedItems.filter((x) => x.date === d).map((x) => ({ to: x.kind === 'obra' ? `/obras?abrir=${x.id}` : x.contactId ? `/deudas/${x.contactId}` : '/deudas', text: `Cobrar ${formatMoney(x.cents, business.currency)} · ${x.title}` })),
      }
    })
  }, [desk, business.currency, today])
  const [pickDay, setPickDay] = useState<string>()
  // Obras que ya van perdiendo: gastaron más de lo cotizado (solo con gastos reales anotados).
  const seesMoney = can('balance')
  const engine = useJobEngine(!!desk?.jobs.length)
  const losing = useMemo(() => (engine && desk && seesMoney ? desk.jobs.filter((j) => j.job.stage !== 'liquidado' && engine.jobLosing(engine.jobProfit(business, j))) : []), [engine, desk, seesMoney, business])
  const seesStock = can('inventory')
  const toBuy = useMemo(() => (engine && desk && seesStock ? engine.materialDue(business, desk.jobs, today) : []), [engine, desk, seesStock, business, today])
  const undated = useMemo(() => (desk ? desk.jobs.filter((j) => !j.job.deliveryDate && !isDelivered(j.job)) : []), [desk])
  const [used] = useState(readMenuUse)
  const tiles = topMenu(used, { allowed: (it) => menuAllowed(it, isOwner, can), fill: FIRST_USED, skip: HAS_BUTTON })
  const backup = useLiveQuery(() => backupStatus(), [])
  const orphans = useLiveQuery(() => orphanPayments(business.id), [business.id]) ?? []
  const restock = useLiveQuery(() => listProducts(business.id, { onlyRestock: true }), [business.id]) ?? []
  const money = (c: number) => formatMoney(c, business.currency)
  const short = (c: number) => formatMoneyShort(c, business.currency)
  const crm = useMemo(() => (desk ? { dates: upcomingDates(desk.customers, desk.quotes, today), stuck: stuckJobs(desk.jobs, today, tz) } : undefined), [desk, today, tz])
  // Pendientes del día en orden de importancia: primero lo de hoy y lo que es dinero.
  const TONE = new Map<LucideIcon, string>([[CalendarDays, 'c-red'], [Hammer, 'c-orange'], [HardDriveDownload, 'c-blue'], [FileText, 'c-indigo'], [CalendarClock, 'c-purple'], [Inbox, 'c-teal'], [TriangleAlert, 'c-gold'], [ChartLine, 'c-green'], [Wrench, 'c-gray'], [ShoppingCart, 'c-brown']])
  const I = (C: LucideIcon) => <i className={`al-ic ${TONE.get(C) ?? 'c-gray'}`}><C aria-hidden strokeWidth={2.1} /></i>
  const alerts: { pri: number; to: string; icon: ReactNode; text: string; act: string }[] = []
  if (crm?.dates.length) alerts.push({ pri: 3, to: `/clientes/${crm.dates[0].contactId}`, icon: I(CalendarClock), act: 'Ver', text: crm.dates.length === 1 ? `${crm.dates[0].text} (${crm.dates[0].day === today ? 'hoy' : formatDay(crm.dates[0].day)})` : `${crm.dates[0].text} y ${crm.dates.length - 1} fecha${crm.dates.length > 2 ? 's' : ''} más esta semana` })
  if (crm?.stuck.length) alerts.push({ pri: 2, to: `/obras?abrir=${crm.stuck[0].id}`, icon: I(Hammer), act: 'Ver', text: crm.stuck.length === 1 ? `«${crm.stuck[0].title}» lleva ${crm.stuck[0].days} días en la misma etapa` : `${crm.stuck.length} obras llevan más de 10 días en la misma etapa` })
  if (can('void') && orphans.length) alerts.push({ pri: 1, to: orphans.length === 1 && !orphans[0].gone ? `/deudas/${orphans[0].contactId}` : orphans.some((o) => o.type === 'sale') ? '/deudas' : '/deudas?t=pagar', icon: I(TriangleAlert), act: 'Revisar', text: `Hay ${money(orphans.reduce((sum, o) => sum + o.cents, 0))} en ${orphans.some((o) => o.type === 'sale') ? 'abonos de una venta' : 'pagos de un gasto'} que se borró` })
  const lowMats = can('inventory') ? listMaterials(business).filter(isLow) : []
  const machineTasks = dueTasks(listMachines(business), today)
  if (visits.length) alerts.push({ pri: 1, to: '/agenda', icon: I(CalendarDays), act: 'Ver', text: visits.length === 1 ? `Hoy: ${kindLabel(visits[0].kind).toLowerCase()}${visits[0].time ? ` a las ${formatTime(visits[0].time)}` : ''}${visits[0].title ? ` · ${visits[0].title}` : ''}` : `${visits.length} citas hoy` })
  if (losing.length) alerts.push({ pri: 1, to: `/obras?abrir=${losing[0].id}`, icon: I(TriangleAlert), act: 'Revisar', text: losing.length === 1 ? `«${losing[0].title}» ya gastó más de lo cotizado` : `${losing.length} obras ya gastaron más de lo cotizado` })
  if (picked.length) alerts.push({ pri: 1, to: picked.length === 1 ? `/cotizaciones/${picked[0].quote.id}` : '/cotizaciones', icon: I(FileText), act: 'Abrir', text: picked.length === 1 ? `${docNumber(picked[0].quote)}: el cliente eligió ${picked[0].option.name}. Pon ese precio` : `${picked.length} clientes eligieron opción: pon ese precio en su cotización` })
  if (jobs && jobs.unpaid > 0) alerts.push({ pri: 2, to: '/obras', icon: I(Hammer), act: 'Cobrar', text: jobs.unpaid === 1 ? '1 obra instalada sin liquidar' : `${jobs.unpaid} obras instaladas sin liquidar` })
  if (toBuy.length) {
    const [b] = toBuy
    const when = b.due < today ? `se debía entregar el ${formatDay(b.due)}` : b.due === today ? 'se entrega hoy' : `se entrega el ${weekdayLong(b.due)}`
    alerts.push({ pri: 2, to: '/material-necesario', icon: I(ShoppingCart), act: 'Ver', text: toBuy.length === 1 ? `Compra material para «${b.title}»: ${b.missing === 1 ? 'falta 1 cosa' : `faltan ${b.missing} cosas`} y ${when}` : `Compra material para ${toBuy.length} obras que se entregan pronto; la primera, «${b.title}», ${when}` })
  }
  if (undated.length) alerts.push({ pri: 5, to: undated.length === 1 ? `/obras?abrir=${undated[0].id}` : '/obras', icon: I(CalendarDays), act: 'Poner', text: undated.length === 1 ? `«${undated[0].title}» no tiene fecha de entrega` : `${undated.length} obras sin fecha de entrega` })
  // Todas las cotizaciones salen de «Mis costos»: si llevan meses sin revisarse, se cotiza con precios viejos.
  const priceAge = pricesAgeDays(business)
  if (isOwner && business.quoter && (priceAge === undefined || priceAge >= PRICES_STALE_DAYS)) alerts.push({ pri: 3, to: '/cotizador?costos=1', icon: I(TriangleAlert), act: 'Revisar', text: priceAge === undefined ? 'Revisa que los precios de «Mis costos» sigan al día' : `Hace ${Math.round(priceAge / 30)} meses que no revisas los precios de «Mis costos»` })
  if (isOwner && backup?.due) alerts.push({ pri: 3, to: '/mas', icon: I(HardDriveDownload), act: 'Hacer copia', text: backup.ageDays === null ? 'Aún no has hecho una copia de seguridad' : `Hace ${backup.ageDays} días que no haces una copia de seguridad` })
  if (noAdvance > 0) alerts.push({ pri: 3, to: '/deudas', icon: I(FileText), act: 'Ver', text: noAdvance === 1 ? '1 cotización aceptada hace 3 días o más sin anticipo recibido' : `${noAdvance} cotizaciones aceptadas hace 3 días o más sin anticipo recibido` })
  if (sinObra > 0) alerts.push({ pri: 4, to: '/obras#sin-obra', icon: I(Hammer), act: 'Ver', text: sinObra === 1 ? '1 trabajo aceptado sin pasar a obra' : `${sinObra} trabajos aceptados sin pasar a obra` })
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
    ...(can('balance') ? (next?.collect ?? []).map((s) => ({ ...s, icon: Banknote, color: 'c-green', act: 'Cobrar' })) : []),
    ...(next?.deliver ?? []).map((s) => ({ ...s, icon: Hammer, color: 'c-orange', act: 'Abrir' })),
    ...(next?.follow ?? []).map((s) => ({ ...s, icon: MessageCircle, color: 'c-blue', act: 'Escribir' })),
  ]
  const shopActs = <>
    <Link to="/cotizador" className="act sale"><i><Zap aria-hidden strokeWidth={2.4} /></i>Cotizar</Link>
    <Link to="/obras" className="act"><i><Hammer aria-hidden strokeWidth={2.4} /></i>Obras</Link>
    {/* Un toque y a escribir, como el blog de notas: abren con el cursor listo. */}
    <Link to="/notas/nueva" state={HERE} className="act" onClick={() => abreTeclado('text')}><i><Ruler aria-hidden strokeWidth={2.4} /></i>Voy a medir</Link>
    <Link to="/material-necesario?apuntar=1" className="act" onClick={() => abreTeclado('text')}><i><ShoppingCart aria-hidden strokeWidth={2.4} /></i>Por comprar</Link>
  </>
  const covered = (t: string) => !!next && ((/obras? atrasadas?|entregas? esta semana/.test(t) && next.more.deliver <= 2) || (/por dar seguimiento/.test(t) && next.more.follow <= 2))
  const rest = alerts.filter((x) => !covered(x.text))
  return (
    <>
      {!can('balance') && (
        <section className="card today" aria-label="Registrar">
          <h2>{actor.id ? `Hola, ${actor.name}` : 'Hoy'}</h2>
          <Link to="/venta/nueva" state={HERE} className="btn dark"><Plus aria-hidden strokeWidth={2.25} /> {REGISTRAR_VENTA}</Link>
          {can('expenses') && <Link to="/gasto/nuevo" state={HERE} className="btn ghost"><Minus aria-hidden strokeWidth={2.25} /> {REGISTRAR_GASTO}</Link>}
        </section>
      )}
      {!can('balance') && <div className="acts">{shopActs}</div>}
      {can('balance') && (
      <>
      <section className="hero" aria-label="Tu negocio hoy">
        <h2>Tu negocio hoy</h2>
        <div>
          <strong className="hero-big">{day ? <CountUp cents={day.incomeCents} format={money} /> : '…'}</strong>
          <small>{day ? `${COBRADO} hoy · ${day.salesCount === 1 ? '1 venta anotada' : `${day.salesCount} ventas anotadas`}` : `${COBRADO} hoy`}</small>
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
            <small>{GANANCIA} de hoy</small>
          </Link>
          <Link to="/balance">
            <strong>{day ? money(day.expenseCents) : '…'}</strong>
            <small>{day ? `${GASTADO} hoy · ${day.expenseCount === 1 ? '1 gasto' : `${day.expenseCount} gastos`}` : `${GASTADO} hoy`}</small>
          </Link>
        </div>
      </section>
      <div className="acts">
        {shopActs}
        <Link to="/venta/nueva" state={HERE} className="act"><i><Plus aria-hidden strokeWidth={2.6} /></i>{REGISTRAR_VENTA}</Link>
        <Link to="/gasto/nuevo" state={HERE} className="act"><i><Minus aria-hidden strokeWidth={2.6} /></i>{REGISTRAR_GASTO}</Link>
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
      {cloudOut && (isOwner
        ? <Link to="/cuenta" className="notice bad go" role="status"><span className="grow">{cloudOutText}</span><strong>Volver a entrar</strong></Link>
        : <p className="notice bad" role="status">{cloudOutText} Avísale al dueño.</p>)}
      {steps.length + rest.length > 0 && (
        <section className="todo" aria-label="Qué sigue hoy">
          <h3>Qué sigue hoy · {steps.length + rest.length}</h3>
          <div className="todo-list">
            {steps.map((x) => <Link key={x.to + x.text} to={x.to} className={`alert step ${x.late ? 'late' : ''}`}><i className={`al-ic ${x.color}`}><x.icon aria-hidden strokeWidth={2.1} /></i><b>{x.text}<small>{x.sub}</small></b><span className="go">{x.act}</span></Link>)}
            {rest.slice(0, Math.max(2, 5 - steps.length)).map((x) => <Link key={x.text} to={x.to} className="alert">{x.icon}<b>{x.text}</b><span className="sr-only">{x.act}</span><ChevronRight aria-hidden className="chev" /></Link>)}
          </div>
          {rest.length > Math.max(2, 5 - steps.length) && (
            <details className="todo-more">
              <summary>Ver {rest.length - Math.max(2, 5 - steps.length)} más</summary>
              <div className="todo-list">{rest.slice(Math.max(2, 5 - steps.length)).map((x) => <Link key={x.text} to={x.to} className="alert">{x.icon}<b>{x.text}</b><span className="sr-only">{x.act}</span><ChevronRight aria-hidden className="chev" /></Link>)}</div>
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
            <div><small className="muted">{COBRADO}</small><strong className="pos">{short(month.incomeCents)}</strong></div>
            <div><small className="muted">{GASTADO}</small><strong className="neg">{short(month.expenseCents)}</strong></div>
            <div><small className="muted">{GANANCIA}</small><strong className={month.profitCents < 0 ? 'neg' : 'pos'}>{short(month.profitCents)}</strong></div>
          </div>
          {lastMonth && (lastMonth.incomeCents > 0 || lastMonth.expenseCents > 0) && <small className="muted">El mes pasado completo: cobrado {money(lastMonth.incomeCents)}, ganancia {money(lastMonth.profitCents)}.</small>}
        </Link>
      )}
      {goal && (
        <Link to="/corte" className="card goal-card ring">
          <GoalRing pct={goal.pct} expectedPct={(goal.expectedCents / Math.max(1, goal.goalCents)) * 100} done={goal.soldCents >= goal.goalCents} />
          <div>
            <strong>Meta del mes</strong>
            <span className="goal-num">{formatMoney(goal.soldCents, business.currency)} <small className="muted">de {formatMoney(goal.goalCents, business.currency)}</small></span>
            <small className="muted">{goal.soldCents >= goal.goalCents ? <><PartyPopper className="i-inline" aria-hidden /> ¡Meta cumplida!</> : `${goal.soldCents >= goal.expectedCents ? 'Vas adelantado' : 'Vas atrasado'} · te faltan ${formatMoney(goal.goalCents - goal.soldCents, business.currency)}${goal.daysLeft > 0 ? ` (${formatMoney(goal.perDayCents, business.currency)} por día)` : ''}`}</small>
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
      {tiles.length > 0 && (
        <section className="most-used" aria-label="Lo que más usas">
          <div className="row-between"><h2>Lo que más usas</h2><Link to="/mas" className="link">Ver todo</Link></div>
          <div className="tiles">
            {tiles.map(({ it, color }) => (
              <Link key={it.to} to={it.to} className="tile" onClick={() => bumpMenuUse(it.to)}>
                <i className={`mod-ic ${color}`}><it.icon aria-hidden strokeWidth={2.1} /></i>
                {it.label}
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

type JobEngine = Pick<typeof import('../data/jobProfit'), 'jobProfit' | 'jobLosing'> & Pick<typeof import('../data/materialNeeds'), 'materialDue'>

/** Lo que calcula ganancia y material usa todo el cotizador, que pesa: se carga cuando Inicio ya se ve y solo si hay obras. */
function useJobEngine(need: boolean): JobEngine | undefined {
  const [engine, setEngine] = useState<JobEngine>()
  useEffect(() => {
    if (!need) return
    let on = true
    // Sin internet y sin la copia guardada no se puede cargar: Inicio sigue igual, solo sin esos avisos.
    void Promise.all([import('../data/jobProfit'), import('../data/materialNeeds')]).then(([p, m]) => { if (on) setEngine({ jobProfit: p.jobProfit, jobLosing: p.jobLosing, materialDue: m.materialDue }) }, () => undefined)
    return () => { on = false }
  }, [need])
  return engine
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
