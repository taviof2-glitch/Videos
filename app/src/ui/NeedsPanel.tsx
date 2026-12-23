import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, PackageCheck, TriangleAlert } from 'lucide-react'
import { listContacts } from '../data/contacts'
import { formatDay } from '../data/dates'
import { clashNote, materialNeeds } from '../data/materialNeeds'
import { saveMaterial } from '../data/materials'
import { formatMoney } from '../data/money'
import { buyLines, buyTotalCents, bySupplier, matchingOffcuts, orderMessage, type BuyLine } from '../data/purchaseList'
import { cantidad } from '../data/quantity'
import { whatsappLink } from '../data/reminder'
import { listShop, pendingShop } from '../data/shoppingNotes'
import { matchSupplier } from '../data/ticket'
import type { Business } from '../data/types'
import { explicar } from './forms'
import MaterialArrival from './MaterialArrival'
import ShoppingOrder from './ShoppingOrder'

export type Tab = 'material' | 'obras' | 'comprar'
type Msg = { ok: boolean; text: string; /** El gasto que se anotó al llegar el pedido. */ expenseId?: string }
const TABS: Tab[] = ['material', 'obras', 'comprar']
const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

/**
 * «Lo que falta según las obras»: cuánto piden, cuánto hay, qué falta comprar y qué obras ya se pueden cortar. Va aparte de
 * la pantalla porque carga las cuentas del cotizador: la lista que apunta el dueño abre sin esperarlas.
 * `onBuy` avisa lo que hay que comprar, para decir si algo apuntado a mano ya está aquí.
 */
export default function NeedsPanel({ business, asked, onBuy }: { business: Business; asked?: string | null; onBuy: (lines: BuyLine[]) => void }) {
  const [tab, setTab] = useState<Tab>(TABS.find((t) => t === asked) ?? 'material')
  const [accepted, setAccepted] = useState(false)
  const [msg, setMsg] = useState<Msg>()
  const [order, setOrder] = useState<string>()
  const [arrival, setArrival] = useState<{ supplier: string; lines: BuyLine[] }>()
  const n = useLiveQuery(() => materialNeeds(business, accepted), [business, accepted])
  const mine = useLiveQuery(async () => pendingShop(await listShop(business.id)).length, [business.id]) ?? 0
  const suppliers = useLiveQuery(() => listContacts(business.id, 'supplier'), [business.id]) ?? []
  const money = (c: number) => formatMoney(c, business.currency)
  // Una sola cuenta para toda la pantalla y para el pedido: lo que falta a las obras más lo que está bajo el mínimo.
  const buy = useMemo(() => (n ? buyLines(n, business) : []), [n, business])
  useEffect(() => onBuy(buy), [buy, onBuy])
  if (!n) return <p className="loading">Calculando lo de las obras…</p>
  const buyCents = buyTotalCents(buy)
  const ready = n.jobs.filter((j) => j.ready).length
  const clashes = n.lines.filter((l) => l.clash).length
  const choices = n.lines.filter((l) => l.choose).length
  const fail = (e: unknown) => setMsg({ ok: false, text: explicar(e, 'guardar') })

  // La obra a la que se carga el gasto: solo se propone si todo el pedido es para una sola.
  function arrivalJob(lines: BuyLine[]): string {
    const labels = [...new Set(lines.flatMap((l) => l.jobs))]
    return (labels.length === 1 && n?.jobs.find((j) => j.kind === 'obra' && j.label === labels[0])?.id) || ''
  }

  return (
    <>
      <h2 className="shop-h2">Lo que falta según las obras</h2>
      <p className="muted">Lo que piden las obras que faltan por cortar (despiece del Cotizador, estimado por metro y lo que agregues a mano) contra lo que hay en Material del taller.</p>
      <label className="check"><input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} /><span>Contar también las cotizaciones aceptadas que aún no son obra</span></label>

      <section className="card">
        <div className="fixed-totals">
          <div><small className="muted">Materiales</small><strong>{n.lines.length}</strong></div>
          <div><small className="muted">Por comprar</small><strong className={buy.length ? 'amount expense' : ''}>{buy.length}</strong></div>
          <div><small className="muted">Obras listas</small><strong>{ready} de {n.jobs.length}</strong></div>
        </div>
        {buy.length > 0 ? <p className="notice bad">Hay que comprar {plural(buy.length, 'material', 'materiales')}{buyCents ? `, unos ${money(buyCents)}` : ''}.</p> : n.lines.length && !choices ? <p className="notice ok">Tienes todo el material para las obras pendientes.</p> : null}
        {n.unknown.length > 0 && <small className="muted">{n.unknown.length === 1 ? '1 material no está dado' : `${n.unknown.length} materiales no están dados`} de alta en Material del taller; se {n.unknown.length === 1 ? 'cuenta' : 'cuentan'} como que no hay.</small>}
        {choices > 0 && <p className="notice warn">Falta elegir el color de {choices === 1 ? '1 material' : `${choices} materiales`}: tienes varios en el taller y no se sabe si alcanza. Elígelo en «Por material».</p>}
        {clashes > 0 && <p className="notice warn">{clashes === 1 ? '1 material se cuenta' : `${clashes} materiales se cuentan`} distinto en la obra y en el taller (por ejemplo piezas y cajas). No {clashes === 1 ? 'entra' : 'entran'} en la cuenta: {clashes === 1 ? 'revísalo' : 'revísalos'} en «Por material».</p>}
      </section>

      {n.jobs.some((j) => j.items.length === 0) && <p className="note-box">{n.jobs.filter((j) => j.items.length === 0).length === 1 ? '1 obra' : `${n.jobs.filter((j) => j.items.length === 0).length} obras`} sin material calculado. Agrégalo en cada obra (pestaña «Por obra»).</p>}
      {n.jobs.length === 0 && buy.length === 0 ? <section className="card empty-state"><PackageCheck aria-hidden strokeWidth={1.75} /><h2>No hay obras por cortar</h2><p className="muted">Las obras en anticipo, material o corte aparecen aquí con lo que les falta.</p></section> : (
        <>
          <div className="tabs" role="tablist">
            {([['material', 'Por material'], ['obras', 'Por obra'], ['comprar', `Comprar (${buy.length})`]] as [Tab, string][]).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`tab-btn ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}
          </div>
          {msg && (
            <p className={msg.ok ? 'notice ok' : 'notice bad'} role={msg.ok ? 'status' : 'alert'}>
              {msg.text}{msg.expenseId && <> <Link to={`/gasto/${msg.expenseId}`} state={{ from: '/material-necesario' }} className="link">Ver el gasto</Link></>}
            </p>
          )}

          {tab === 'material' && (
            <section className="card">
              {n.lines.length === 0 ? <p className="empty-line">Las obras por cortar no piden material todavía.</p> : (
                <table className="cut-table need-table">
                  <thead><tr><th>Material</th><th>Se necesita</th><th>Hay</th><th>Falta</th></tr></thead>
                  <tbody>
                    {n.lines.map((l) => (
                      <tr key={l.key} className={l.short > 0 ? 'short' : ''}>
                        <td>{l.name}<br /><small className="muted">{l.jobs.length === 1 ? l.jobs[0] : `${l.jobs.length} obras`}</small>{l.choose && <small className="need-note">No se sabe cuál color del taller es: falta elegirlo.</small>}{l.clash && <small className="need-note">{clashNote(l.unit, l.clash)}</small>}</td>
                        <td>{cantidad(l.need, l.unit)}</td>
                        <td>{l.clash ? `en ${l.clash}` : l.choose ? <Link to={l.choose.kind === 'obra' ? `/obras?abrir=${l.choose.id}` : `/cotizaciones/${l.choose.id}`} className="link">Elige el color</Link> : l.materialId ? `${l.have}` : <button type="button" className="link" onClick={() => void saveMaterial(business.id, { name: l.name, unit: l.unit, stock: 0 }).then(() => setMsg({ ok: true, text: `«${l.name}» dado de alta con 0. Anota cuánto tienes en Material del taller.` }), fail)}>Dar de alta</button>}</td>
                        <td>{l.clash || l.choose ? <span className="badge warn">{l.choose ? 'Sin color' : 'Revisa'}</span> : l.short > 0 ? <strong className="neg">{l.short}</strong> : <CheckCircle2 className="i-inline pos" aria-label="Alcanza" />}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}

          {tab === 'obras' && n.jobs.length === 0 && <section className="card"><p className="empty-line">No hay obras por cortar.</p></section>}
          {tab === 'obras' && n.jobs.map((j) => (
            <section key={j.id} className="card">
              <div className="row-between">
                <strong>{j.label}</strong>
                {j.items.length === 0 ? <span className="badge muted">Sin material</span> : j.ready ? <span className="badge ok">Lista para cortar</span> : j.items.some((i) => i.missing > 0) ? <span className="badge bad">Falta material</span> : <span className="badge warn">{j.items.some((i) => i.choose) ? 'Elige el color' : 'Revisa unidades'}</span>}
              </div>
              {j.due && <small className="muted">Entrega {formatDay(j.due)}</small>}
              {j.kind === 'obra' && <Link to={`/obras?abrir=${j.id}`} className="link">Editar su material en Obras →</Link>}
              {j.items.length === 0 && <p className="muted">Se cotizó sin medidas o a mano. Ábrela en Obras → Detalles → «Lo que lleva la obra» y agrega su material.</p>}
              <ul className="moves">
                {j.items.map((it, i) => (
                  <li key={i}>
                    <span>{cantidad(it.qty, it.unit)} · {it.name}{it.est && <small className="muted"> (aprox.)</small>}{it.clash && <><br /><small className="muted">{clashNote(it.unit, it.clash)}</small></>}</span>
                    {it.clash || (it.choose && it.missing <= 0) ? <span className="badge warn">{it.choose ? 'Sin color' : 'Revisa'}</span> : it.missing > 0 ? <strong className="neg"><TriangleAlert className="i-inline" aria-hidden /> {it.missing === 1 ? 'falta' : 'faltan'} {it.missing}</strong> : <CheckCircle2 className="i-inline pos" aria-label="Hay" />}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {tab === 'obras' && n.jobs.length > 0 && <small className="muted">El material del taller se reparte primero a la obra que se entrega antes.</small>}

          {tab === 'comprar' && (buy.length === 0 ? choices > 0 ? <p className="notice warn">Primero elige el color que falta en «Por material».</p> : <p className="notice ok">No hay nada que comprar: con lo que hay en el taller alcanza.</p> : bySupplier(buy).map((g) => {
            const contact = g.supplier ? matchSupplier(g.supplier, suppliers) : undefined
            return (
              <section key={g.supplier || 'sin'} className="card">
                <div className="row-between"><strong>{g.supplier || 'Sin proveedor con precio'}</strong>{g.totalCents > 0 && <strong className="money">{money(g.totalCents)}</strong>}</div>
                <ul className="moves">
                  {g.lines.map((l) => ({ ...l, rests: matchingOffcuts(l.name, business) })).map((l) => (
                    <li key={l.key}>
                      <span><strong>{cantidad(l.buy, l.unit)}</strong> · {l.name}<br /><small className="muted">{l.need > 0 ? `Las obras piden ${l.need}, hay ${l.have}` : `Bajó del mínimo, hay ${l.have}`}</small>{l.rests > 0 && <small className="need-rests">Tienes {plural(l.rests, 'retazo', 'retazos')} de este color: <Link to="/material" className="link">revísalos antes de pedir</Link></small>}</span>
                      {l.priceCents > 0 && <small className="muted money">{money(l.priceCents)} c/u</small>}
                    </li>
                  ))}
                </ul>
                <div className="stack tight">
                  {mine > 0
                    ? <button type="button" className="btn sale" onClick={() => setOrder(g.supplier)}>Pedir por WhatsApp</button>
                    : <a className="btn sale" href={whatsappLink(orderMessage(business.name, g.lines), contact?.phone ?? '', business.country)} target="_blank" rel="noopener noreferrer">Pedir por WhatsApp</a>}
                  <button type="button" className="btn ghost" onClick={() => { setMsg(undefined); setArrival({ supplier: g.supplier, lines: g.lines }) }}>Ya llegó: sumarlo al taller</button>
                </div>
                {g.supplier && !contact?.phone && <small className="muted">{g.supplier} no tiene teléfono guardado: en WhatsApp eliges a quién mandarlo.</small>}
              </section>
            )
          }))}
        </>
      )}
      <Link to="/material" className="btn ghost small">Ir a Material del taller</Link>
      {order !== undefined && <ShoppingOrder business={business} calc={buy} supplier={order} onClose={() => setOrder(undefined)} />}
      {arrival && <MaterialArrival business={business} supplier={arrival.supplier} lines={arrival.lines} jobId={arrivalJob(arrival.lines)} onClose={() => setArrival(undefined)} onDone={(d) => { setArrival(undefined); setMsg({ ok: true, ...d }) }} />}
    </>
  )
}
