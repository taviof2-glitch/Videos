import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useHere } from '../ui/from'
import { summarizeTransactions } from '../data/balance'
import { listCategories } from '../data/categories'
import { listContacts } from '../data/contacts'
import { groupPayments, listPayments } from '../data/debts'
import {
  addDays, dayKey, dayNumber, formatDay, monthStart, periodDays, periodLabel, periodRange, shiftAnchor, weekdayShort, weekStart,
  type Period,
} from '../data/dates'
import { quoteSaleConcept } from '../data/folio'
import { formatMoney } from '../data/money'
import { invoiceLocked, listTransactions, payrollHome, restoreTransaction, voidTransaction } from '../data/transactions'
import SwipeRow from '../ui/SwipeRow'
import { useToast } from '../ui/Toast'
import { useToday } from '../ui/useToday'
import { COBRADO, GANANCIA, GASTADO, REGISTRAR_GASTO, REGISTRAR_VENTA } from '../ui/words'
import { useCan } from '../ui/actor'
import type { Business, Transaction } from '../data/types'
import { METHOD_LABEL, movementTitle } from '../ui/forms'
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, ReceiptText, Minus, Plus } from 'lucide-react'

const PERIODS: { value: Period; label: string }[] = [
  { value: 'day', label: 'Día' },
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' },
  { value: 'all', label: 'Historial' },
]
type TypeFilter = 'all' | Transaction['type']

/** Una fila de la lista: venta, gasto o abono/pago de deuda. */
type Entry = {
  key: string
  date: string
  type: Transaction['type'] // dirección del dinero: sale = entra, expense = sale
  title: string
  /** Renglón chico, en pedazos que no se parten: quién, cómo se pagó y a qué hora. */
  sub: string[]
  amountCents: number
  href: string
  /** Borrarlo arrastra otras cosas (es obra, viene de cotización, tiene factura o es nómina): se decide en el detalle, que lo explica. */
  careful?: boolean
  /** Fiada o a crédito: todavía no entra ni sale dinero. */
  pending: boolean
  search: string
}
const TYPES: { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'sale', label: COBRADO },
  { value: 'expense', label: GASTADO },
]

/** Cuántos movimientos se pintan de entrada y con cada «Ver más» (el resumen de arriba siempre cuenta todos). */
const PAGE = 60

const normalize = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const isDayKey = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s)
const timeOnly = (iso: string, timeZone: string) => new Date(iso).toLocaleTimeString('es-MX', { timeZone, hour: 'numeric', minute: '2-digit' })

/** S03: balance del periodo (cobrado, gastado, ganancia) y lista de movimientos con filtros. */
export default function Movements({ business }: { business: Business }) {
  const tz = business.timezone
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  // La lista se filtra con un pasito de retraso para que teclear no se trabe con miles de movimientos.
  const query = useDeferredValue(search)
  const { toast, say } = useToast()
  const today = useToday(tz)

  const periodParam = params.get('p')
  const period: Period = PERIODS.some((p) => p.value === periodParam) ? (periodParam as Period) : 'day'
  const dayParam = params.get('d')
  const anchor = isDayKey(dayParam) && dayParam <= today ? dayParam : today
  const typeParam = params.get('t')
  const type: TypeFilter = TYPES.some((t) => t.value === typeParam) ? (typeParam as TypeFilter) : 'all'

  function update(next: { p?: Period; d?: string; t?: TypeFilter }) {
    const q = new URLSearchParams(params)
    for (const [k, v] of Object.entries(next)) {
      // los valores por defecto no se escriben en la URL
      if (v === undefined || (k === 'p' && v === 'day') || (k === 't' && v === 'all') || (k === 'd' && v === today)) q.delete(k)
      else q.set(k, v)
    }
    setParams(q, { replace: true })
  }

  const range = useMemo(() => periodRange(period, anchor, tz), [period, anchor, tz])
  const rows = useLiveQuery(() => listTransactions(business.id, range), [business.id, range.from, range.to])
  const paymentRows = useLiveQuery(() => listPayments(business.id, range), [business.id, range.from, range.to])
  const categories = useLiveQuery(() => listCategories(business.id, 'expense'), [business.id])
  const customers = useLiveQuery(() => listContacts(business.id, 'customer'), [business.id])
  const suppliers = useLiveQuery(() => listContacts(business.id, 'supplier'), [business.id])

  const money = (c: number) => formatMoney(c, business.currency)
  const days = periodDays(period, anchor)
  const canGoForward = !!days && days.end < today
  const strip = period === 'day' ? Array.from({ length: 7 }, (_, i) => addDays(weekStart(anchor), i)) : []

  // Al cambiar de periodo, de tipo o de búsqueda la lista vuelve a empezar en la primera tanda.
  const listKey = `${period}|${anchor}|${type}|${query}`
  const [page, setPage] = useState({ key: listKey, limit: PAGE })
  const limit = page.key === listKey ? page.limit : PAGE

  const view = useMemo(() => {
    if (!rows || !paymentRows) return undefined
    const names = new Map([...(customers ?? []), ...(suppliers ?? [])].map((c) => [c.id, c.name]))
    const catNames = new Map((categories ?? []).map((c) => [c.id, c.name]))
    const time = (iso: string) => timeOnly(iso, tz)
    const entries: Entry[] = [
      ...rows.map((t): Entry => {
        const cat = t.categoryId ? catNames.get(t.categoryId) : undefined
        const full = movementTitle(t, cat)
        // La venta de una cotización se llama «Cotización #12 · Clóset»: aquí va primero el mueble, que es lo que se busca con la vista.
        const fromQuote = t.type === 'sale' ? quoteSaleConcept(t.concept) : undefined
        const title = fromQuote?.title ? `${fromQuote.title} · Cot. ${fromQuote.folio}` : full
        const who = t.contactId ? (names.get(t.contactId) ?? '') : ''
        const how = t.status === 'credit' ? (t.type === 'sale' ? 'Fiada' : 'A crédito') : METHOD_LABEL[t.paymentMethod]
        return {
          // La categoría va en el renglón chico solo si el título ya es el concepto (sin concepto, el título es la categoría).
          key: t.id, date: t.date, type: t.type, title, sub: [who, cat !== full ? cat : undefined, how, time(t.date)].filter((x): x is string => !!x), amountCents: t.amountCents,
          href: `/${t.type === 'sale' ? 'venta' : 'gasto'}/${t.id}`, pending: t.status === 'credit', search: `${full} ${who} ${cat ?? ''} ${how}`,
          careful: !!t.job || !!fromQuote || invoiceLocked(t) || !!payrollHome(t),
        }
      }),
      ...groupPayments(paymentRows).map((b): Entry => {
        const who = names.get(b.contactId) ?? ''
        const title = b.direction === 'in' ? `Abono de ${who}` : `Pago a ${who}`
        return {
          key: b.batchId, date: b.date, type: b.direction === 'in' ? 'sale' : 'expense', title, sub: [METHOD_LABEL[b.method], time(b.date)],
          amountCents: b.amountCents, href: `/deudas/${b.contactId}`, pending: false, search: `${title} ${METHOD_LABEL[b.method]}`,
        }
      }),
    ].sort((a, b) => b.date.localeCompare(a.date))
    const q = normalize(query.trim())
    const shown = entries.filter((e) => (type === 'all' || e.type === type) && (!q || normalize(e.search).includes(q)))
    const groups: { key: string; entries: Entry[] }[] = []
    for (const e of shown.slice(0, limit)) {
      const key = period === 'all' ? monthStart(dayKey(e.date, tz)) : dayKey(e.date, tz)
      const last = groups[groups.length - 1]
      if (last?.key === key) last.entries.push(e)
      else groups.push({ key, entries: [e] })
    }
    return { balance: summarizeTransactions(rows, paymentRows), groups, empty: entries.length === 0, more: Math.max(0, shown.length - limit) }
  }, [rows, paymentRows, query, type, period, tz, customers, suppliers, categories, limit])

  const onDeleted = useCallback((e: Entry) => {
    const id = e.key
    say(e.type === 'sale' ? 'Venta borrada' : 'Gasto borrado', () => void restoreTransaction(id).catch((x) => say(x instanceof Error ? x.message : 'No se pudo deshacer')))
  }, [say])

  const groupLabel = (key: string) =>
    period === 'all'
      ? periodLabel('month', key)
      : key === today ? 'Hoy' : key === addDays(today, -1) ? 'Ayer' : formatDay(key)

  return (
    <>
      <section className="row-between">
        <h1>Balance</h1>
        <Link to="/estadisticas" className="btn ghost small">Estadísticas y reportes</Link>
      </section>

      <div className="tabs" role="tablist" aria-label="Periodo">
        {PERIODS.map((p) => (
          <button key={p.value} type="button" role="tab" aria-selected={period === p.value} className={`tab-btn ${period === p.value ? 'on' : ''}`} onClick={() => update({ p: p.value, d: anchor })}>
            {p.label}
          </button>
        ))}
      </div>

      {period !== 'all' && (
        <div className="period-nav">
          <button type="button" className="icon-btn" aria-label="Periodo anterior" onClick={() => update({ d: shiftAnchor(period, anchor, -1) })}><ChevronLeft aria-hidden /></button>
          <strong className="grow">{periodLabel(period, anchor)}</strong>
          <button type="button" className="icon-btn" aria-label="Periodo siguiente" disabled={!canGoForward} onClick={() => update({ d: shiftAnchor(period, anchor, 1) })}><ChevronRight aria-hidden /></button>
        </div>
      )}

      {period === 'day' && (
        <div className="day-strip" role="group" aria-label="Días de la semana">
          {strip.map((k) => (
            <button key={k} type="button" disabled={k > today} className={`day ${k === anchor ? 'on' : ''}`} aria-pressed={k === anchor} aria-label={formatDay(k)} onClick={() => update({ d: k })}>
              <small>{weekdayShort(k)}</small>
              <strong>{dayNumber(k)}</strong>
            </button>
          ))}
        </div>
      )}

      <section className="card balance" aria-label="Resumen del periodo">
        <div className="balance-cols">
          <div><small><ArrowUpRight className="i-inline" aria-hidden /> {COBRADO}</small><strong className="pos">{money(view?.balance.incomeCents ?? 0)}</strong></div>
          <div><small><ArrowDownLeft className="i-inline" aria-hidden /> {GASTADO}</small><strong className="neg">{money(view?.balance.expenseCents ?? 0)}</strong></div>
        </div>
        <div className="balance-total">
          <span>{GANANCIA}</span>
          <strong className={(view?.balance.profitCents ?? 0) < 0 ? 'neg' : ''}>{money(view?.balance.profitCents ?? 0)}</strong>
        </div>
      </section>

      <div className="quick">
        <Link to="/venta/nueva" className="btn sale"><Plus aria-hidden strokeWidth={2.25} /> {REGISTRAR_VENTA}</Link>
        <Link to="/gasto/nuevo" className="btn expense"><Minus aria-hidden strokeWidth={2.25} /> {REGISTRAR_GASTO}</Link>
      </div>

      <div className="tabs" role="tablist" aria-label="Tipo de movimiento">
        {TYPES.map((t) => (
          <button key={t.value} type="button" role="tab" aria-selected={type === t.value} className={`tab-btn ${type === t.value ? 'on' : ''}`} onClick={() => update({ t: t.value })}>
            {t.label}
          </button>
        ))}
      </div>
      <input type="search" placeholder="Buscar por concepto, cliente o categoría" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar movimiento" />

      {!view ? (
        <p className="loading">Cargando…</p>
      ) : view.groups.length === 0 ? (
        <section className="card empty-state">
          <ReceiptText aria-hidden strokeWidth={1.75} />
          {view?.empty ? (
            <>
              <h2>{period === 'all' ? 'Todavía no hay movimientos' : 'Sin movimientos en este periodo'}</h2>
              <p className="muted">{period === 'all' ? 'Registra tu primera venta para empezar a ver cómo va tu negocio.' : 'Cambia de día o de periodo, o registra una venta.'}</p>
              {period === 'all' && <Link to="/venta/nueva" className="btn primary">Registrar mi primera venta</Link>}
            </>
          ) : (
            <h2>Ningún movimiento coincide</h2>
          )}
        </section>
      ) : (<>
        {view.groups.map((g) => (
          <section key={g.key} aria-label={groupLabel(g.key)}>
            <h2 className="group-title">{groupLabel(g.key)}</h2>
            <div className="card list">
              {g.entries.map((e) => (
                <MoveRow key={e.key} e={e} onError={say} onDeleted={onDeleted}>
                  <div className={`dot ${e.type}`} aria-hidden>{e.type === 'sale' ? <ArrowUpRight aria-hidden /> : <ArrowDownLeft aria-hidden />}</div>
                  <div className="grow">
                    <strong>{e.title}</strong>
                    <small className="muted move-sub">{e.sub.map((part, i) => <span key={i}>{part}</span>)}</small>
                  </div>
                  <strong className={`money ${e.pending ? 'muted' : e.type === 'sale' ? 'pos' : 'neg'}`}>{e.type === 'sale' ? '+' : '−'}{money(e.amountCents)}</strong>
                </MoveRow>
              ))}
            </div>
          </section>
        ))}
        {view.more > 0 && <button type="button" className="btn ghost" onClick={() => setPage({ key: listKey, limit: limit + PAGE })}>Ver más ({view.more})</button>}
      </>)}
      {toast}
    </>
  )
}

/** Fila de Balance: una venta o gasto se desliza para editar o borrar; un abono solo se abre. */
function MoveRow({ e, children, onError, onDeleted }: { e: Entry; children: ReactNode; onError: (m: string) => void; onDeleted: (e: Entry) => void }) {
  const can = useCan()
  const navigate = useNavigate()
  const here = useHere()
  const [sure, setSure] = useState(false)
  // «¿Seguro?» no se queda armado: se desarma solo a los 3 segundos o al cerrar la fila.
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 3000); return () => clearTimeout(t) }, [sure])
  const disarm = useCallback(() => setSure(false), [])
  const row = <Link to={e.href} state={here} className="product-row move-row">{children}</Link>
  const id = /^\/(venta|gasto)\/(.+)$/.exec(e.href)?.[2]
  if (!id || !can('void')) return row
  const del = () => {
    if (e.careful) navigate(e.href, { state: here })
    else if (!sure) setSure(true)
    else void voidTransaction(id).then(() => onDeleted(e), (x) => { setSure(false); onError(x instanceof Error ? x.message : 'No se pudo borrar') })
  }
  return (
    <SwipeRow onClose={disarm} actions={<>
      <Link to={`${e.href}/editar`} state={here} className="swipe-act msg">Editar</Link>
      <button type="button" className="swipe-act del" onClick={del}>{sure ? '¿Seguro?' : 'Borrar'}</button>
    </>}>{row}</SwipeRow>
  )
}
