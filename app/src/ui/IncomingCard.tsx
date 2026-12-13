import { useLiveQuery } from 'dexie-react-hooks'
import { celebrate } from './celebrate'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatDay } from '../data/dates'
import { db } from '../data/db'
import { collectMessage, loadIncoming, recordIncomingPayment, setPayDate, type IncomingItem } from '../data/incoming'
import { formatMoney, parseMoney } from '../data/money'
import { whatsappLink } from '../data/reminder'
import type { Business, PaymentMethod } from '../data/types'
import { useActor } from './actor'
import { toInput } from './advance'
import CountUp from './CountUp'
import DateInput from './DateInput'
import { METHODS } from './forms'
import { notifyPayment } from './jobNotify'
import TransferReader from './TransferReader'

const KIND: Record<IncomingItem['kind'], string> = { obra: 'Saldo de obra', fiado: 'Fiado', aceptada: 'Aceptada, falta el anticipo' }
const WHY: Record<IncomingItem['why'], string> = { entrega: 'el día de la entrega', acordado: 'día acordado', limite: 'fecha límite', '': '' }
const linkOf = (i: IncomingItem) => i.kind === 'obra' ? `/obras?abrir=${i.id}` : i.kind === 'aceptada' ? `/cotizaciones/${i.id}` : i.contactId ? `/deudas/${i.contactId}` : '/deudas'

/** Cuánto dinero viene: lo que te deben los clientes, acomodado por la semana en que debería entrar. */
export default function IncomingCard({ business, today }: { business: Business; today: string }) {
  const data = useLiveQuery(async () => {
    const r = await loadIncoming(business.id, today)
    const ids = [...new Set(r.groups.flatMap((g) => g.items.map((i) => i.contactId)).filter((x): x is string => !!x))]
    const contacts = (await db.contact.bulkGet(ids)).filter((c) => !!c)
    const names = new Map(contacts.map((c) => [c!.id, c!.name]))
    const phones = new Map(contacts.map((c) => [c!.id, c!.phone ?? '']))
    return { r, names, phones }
  }, [business.id, today])
  const [open, setOpen] = useState<string>()
  const [editing, setEditing] = useState<string>()
  const [error, setError] = useState('')
  const [paying, setPaying] = useState<{ id: string; value: string; method: PaymentMethod }>()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const actor = useActor()
  if (!data || (data.r.totalCents === 0 && !done)) return done ? <p className="success" role="status">{done}</p> : null
  const { r, names, phones } = data
  const money = (c: number) => formatMoney(c, business.currency)
  const groups = r.groups.filter((g) => g.items.length)
  const label = (g: (typeof groups)[number]) => g.label || `Del ${formatDay(g.from!)} al ${formatDay(g.to!)}`
  const save = async (i: IncomingItem, date: string) => {
    setError('')
    try { await setPayDate(i, date); setEditing(undefined) } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }
  const pay = async (i: IncomingItem) => {
    if (!paying) return
    setError('')
    const cents = parseMoney(paying.value) ?? 0
    setBusy(true)
    try {
      const res = await recordIncomingPayment(business.id, i, cents, paying.method)
      if (i.contactId) void notifyPayment(business, i.contactId, cents, actor, i.kind === 'aceptada')
      const who = names.get(i.contactId ?? '') ?? 'El cliente'
      setDone(`✓ ${who}: se anotó ${money(cents)}${res.settled || cents === i.cents ? ' y ya quedó liquidado.' : `. Le falta ${money(i.cents - cents)}.`}`)
      setPaying(undefined)
      celebrate('Pago anotado')
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const message = (i: IncomingItem) => whatsappLink(collectMessage(i, { customer: names.get(i.contactId ?? '') ?? '', businessName: business.name, currency: business.currency, today }), phones.get(i.contactId ?? '') ?? '')
  return (
    <section className="card incoming" aria-labelledby="incoming-h">
      <h2 id="incoming-h">Cuánto dinero viene</h2>
      <div className="incoming-total">
        <span>Te deben en total</span>
        <strong className="pos"><CountUp cents={r.totalCents} format={money} /></strong>
      </div>
      {done && <p className="success" role="status">{done}</p>}
      {import.meta.env.VITE_SYNC !== 'off' && <TransferReader business={business} items={r.groups.flatMap((g) => g.items)} names={names} onDone={setDone} />}
      <p className="muted">
        En las próximas 4 semanas: <strong>{money(r.next4Cents)}</strong>
        {r.lateCents > 0 && <> · <span className="neg">ya debió entrar {money(r.lateCents)}</span></>}
        {r.undatedCents > 0 && <> · sin fecha {money(r.undatedCents)}</>}
      </p>
      <ul className="incoming-weeks">
        {groups.map((g) => (
          <li key={g.key} className={g.key === 'tarde' ? 'late' : ''}>
            <button type="button" className="incoming-week" aria-expanded={open === g.key} onClick={() => setOpen(open === g.key ? undefined : g.key)}>
              <span>{label(g)} <small className="muted">· {g.items.length} {g.items.length === 1 ? 'cobro' : 'cobros'}</small></span>
              <strong className={g.key === 'tarde' ? 'neg' : 'pos'}>{money(g.cents)}</strong>
            </button>
            {open === g.key && (
              <ul className="incoming-items">
                {g.items.map((i) => (
                  <li key={i.id}>
                    <div className="row-between">
                      <Link to={linkOf(i)} className="grow">
                        <strong>{names.get(i.contactId ?? '') ?? 'Cliente'}</strong>
                        <small className="muted"> · {i.title}</small>
                      </Link>
                      <strong>{money(i.cents)}</strong>
                    </div>
                    <small className="muted">
                      {KIND[i.kind]}{i.date ? ` · ${formatDay(i.date)} (${WHY[i.why]})` : ''}
                      {' · '}<button type="button" className="link" onClick={() => setEditing(editing === i.id ? undefined : i.id)}>{i.date ? 'Cambiar fecha' : '¿Cuándo te paga?'}</button>
                    </small>
                    <div className="incoming-actions">
                      <button type="button" className="btn sale small" onClick={() => { setDone(''); setPaying(paying?.id === i.id ? undefined : { id: i.id, value: toInput(i.cents), method: 'cash' }) }}>Ya me pagó</button>
                      <a className="btn ghost small" href={message(i)} target="_blank" rel="noreferrer">Mensaje para cobrar</a>
                    </div>
                    {paying?.id === i.id && (
                      <div className="incoming-edit">
                        <label>¿Cuánto te pagó?
                          <input value={paying.value} onChange={(e) => setPaying({ ...paying, value: e.target.value })} inputMode="decimal" />
                        </label>
                        <label>Cómo
                          <select value={paying.method} onChange={(e) => setPaying({ ...paying, method: e.target.value as PaymentMethod })}>
                            {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                          </select>
                        </label>
                        <button type="button" className="btn sale small" disabled={busy} onClick={() => void pay(i)}>{busy ? 'Guardando…' : 'Anotar pago'}</button>
                        <small className="muted">{i.kind === 'aceptada' ? 'Se vuelve venta con este anticipo.' : 'Ya está puesto todo el saldo; cámbialo si te dio menos.'}</small>
                      </div>
                    )}
                    {editing === i.id && (
                      <div className="incoming-edit">
                        <label>{i.kind === 'fiado' ? 'Fecha límite de pago' : 'Día en que te va a pagar'}
                          <DateInput value={i.date} onChange={(e) => void save(i, e.target.value)} />
                        </label>
                        {(i.why === 'acordado' || i.why === 'limite') && <button type="button" className="btn ghost small" onClick={() => void save(i, '')}>Quitar fecha</button>}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {error && <p className="note-box bad">{error}</p>}
      <small className="muted">Las obras cuentan el saldo el día de la entrega, o el día que pongas. Toca una semana para ver quién.</small>
    </section>
  )
}
