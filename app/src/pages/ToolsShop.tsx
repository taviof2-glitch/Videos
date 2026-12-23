import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Lightbulb, Plus } from 'lucide-react'
import { calcBase, defaultValues, templateOf } from '../data/bases'
import { db } from '../data/db'
import { DEFAULT_TRUCK, planTrips, type Load } from '../data/truck'
import { furnitureWeight } from '../data/workshop'
import { dayKey, formatDay } from '../data/dates'
import { applyHours, hoursLearning, wasteByJob, whatIf } from '../data/insights'
import { listJobs } from '../data/jobs'
import { formatMoney, parseMoney } from '../data/money'
import { quoterSettings } from '../data/quoter'
import { listQuotes } from '../data/quotes'
import { whatsappLink, whatsappNumber } from '../data/reminder'
import { qrSvg } from '../data/qr'
import { escHtml, openPrint } from '../ui/printHtml'
import { addTimer, leftText, loadTimers, onTimersChange, removeTimer, TIMER_PRESETS } from '../data/timers'
import { lendTool, listTools, removeTool, saveTool, toolsValue, warrantyEnd } from '../data/toolsInv'
import type { Business, ShopTool } from '../data/types'
import { mmPerMeter, saveVisit, VISIT_TEMPLATES, visitTemplate, visitText } from '../data/visitSheet'
import DateInput from '../ui/DateInput'
import Msg from '../ui/Msg'
import { bad, done, fail, type Note } from '../ui/note'
import { unlockSound } from '../ui/timerSound'
import { useDraft } from '../ui/useDraft'
import { useTilt } from '../ui/useTilt'

const num = (s: string) => parseFloat(String(s).replace(',', '.')) || 0

/** Hoja de visita: qué medir y revisar según el mueble; el desplome se mide con el teléfono. */
export function Visit({ business }: { business: Business }) {
  // Lo capturado se queda en el teléfono: una visita se llena a ratos, entre medir y platicar con el cliente.
  const [draft, setDraft, clear] = useDraft(business.id, 'visita', { kind: 'cocina', values: {} as Record<string, string>, checks: [] as string[], note: '' })
  const { kind, values, checks, note } = draft
  const setValues = (v: Record<string, string>) => setDraft((d) => ({ ...d, values: v }))
  const setChecks = (c: string[]) => setDraft((d) => ({ ...d, checks: c }))
  const setNote = (n: string) => setDraft((d) => ({ ...d, note: n }))
  const [quoteId, setQuoteId] = useState('')
  const [msg, setMsg] = useState<Note>()
  const tilt = useTilt()
  const t = visitTemplate(kind)
  const quotes = useLiveQuery(async () => (await listQuotes(business.id)).filter((q) => q.status === 'pending' || q.status === 'accepted').slice(0, 40), [business.id])
  const sheet = { kind, values, checks, note, at: new Date().toISOString() }
  const text = visitText(sheet)
  const sensor = (k: string) => k === 'desplome' || k === 'piso'
  const missing = t.checks.length - checks.filter((c) => t.checks.includes(c)).length

  return (
    <section className="card form">
      <label>Qué vas a medir<select value={kind} onChange={(e) => { const k = e.target.value; setDraft((d) => ({ ...d, kind: k, checks: [] })) }}>{VISIT_TEMPLATES.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}</select></label>
      {t.fields.map((f) => (
        <label key={f.k}>{f.label}{f.unit ? <small className="muted"> ({f.unit})</small> : null}
          <div className="fav-row">
            <input value={values[f.k] ?? ''} onChange={(e) => setValues({ ...values, [f.k]: e.target.value })} inputMode={f.unit ? 'decimal' : 'text'} />
            {sensor(f.k) && (tilt.on
              ? <button type="button" className="btn primary small" onClick={() => setValues({ ...values, [f.k]: String(mmPerMeter(tilt.a.flat ? tilt.a.slope : f.k === 'desplome' ? 90 - tilt.a.edge : tilt.a.edge)) })}>Tomar ({mmPerMeter(tilt.a.flat ? tilt.a.slope : f.k === 'desplome' ? 90 - tilt.a.edge : tilt.a.edge)})</button>
              : <button type="button" className="btn ghost small" onClick={() => void tilt.start()}>Medir con el teléfono</button>)}
          </div>
        </label>
      ))}
      {tilt.on && <small className="muted">Desplome: apoya el lado largo del teléfono parado contra el muro. Desnivel del piso: acuéstalo en el piso. Luego toca «Tomar».</small>}
      {tilt.err && <p className="error" role="alert">{tilt.err}</p>}
      <h3>Que no se te pase <small className="muted">({missing === 0 ? 'todo revisado' : `faltan ${missing}`})</small></h3>
      {t.checks.map((c) => <label key={c} className="check"><input type="checkbox" checked={checks.includes(c)} onChange={() => setChecks(checks.includes(c) ? checks.filter((x) => x !== c) : [...checks, c])} /><span>{c}</span></label>)}
      <label>Notas<textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Lo que pidió el cliente, colores, detalles" /></label>
      <div className="quick">
        <button type="button" className="btn ghost" onClick={() => void navigator.clipboard.writeText(text).then(() => setMsg(done('Copiada.')), () => setMsg(bad('No se pudo copiar.')))}>Copiar</button>
        <a className="btn sale" href={whatsappLink(text)} target="_blank" rel="noopener noreferrer">Mandármela por WhatsApp</a>
      </div>
      {quotes && quotes.length > 0 && (
        <div className="fav-row">
          <select aria-label="Cotización" value={quoteId} onChange={(e) => setQuoteId(e.target.value)}><option value="">Guardar en una cotización…</option>{quotes.map((q) => <option key={q.id} value={q.id}>#{q.number} · {q.title}</option>)}</select>
          <button type="button" className="btn primary small" disabled={!quoteId} onClick={() => void saveVisit(quoteId, sheet).then(() => setMsg(done('Guardada en la cotización.')), (e) => setMsg(fail(e, 'guardar en la cotización')))}>Guardar</button>
        </div>
      )}
      <small className="muted">Si todavía no hay cotización, mándatela por WhatsApp o cópiala; al cotizar la guardas aquí mismo. Lo que llevas escrito se queda guardado en este teléfono aunque salgas de la pantalla.</small>
      <button type="button" className="btn ghost small" onClick={() => { clear(); setQuoteId(''); setMsg(undefined) }}>Limpiar la hoja</button>
      <Msg note={msg} />
    </section>
  )
}

/** Relojes de secado y pegado. Aquí solo se ponen y se ven: el aviso lo da `TimerAlerts` desde cualquier pantalla de la app. */
export function Timers() {
  const [list, setList] = useState(() => loadTimers())
  const [now, setNow] = useState(() => Date.now())
  const [key, setKey] = useState(TIMER_PRESETS[0].key)
  const [what, setWhat] = useState('')
  const preset = TIMER_PRESETS.find((p) => p.key === key) ?? TIMER_PRESETS[0]
  const [mins, setMins] = useState<Record<string, string>>({})

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t) }, [])
  useEffect(() => onTimersChange(() => { setList(loadTimers()); setNow(Date.now()) }), [])

  function start(step: string, minutes: number) {
    if (!(minutes > 0)) return
    unlockSound()
    if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission().catch(() => undefined)
    addTimer(`${what.trim() ? `${what.trim()}: ` : ''}${preset.name} → ${step.toLowerCase()}`, minutes)
  }
  const sorted = [...list].sort((a, b) => a.end - b.end)
  return (
    <section className="card form">
      {sorted.length > 0 && (
        <ul className="moves">
          {sorted.map((t) => (
            <li key={t.id}>
              <span>{t.label}<br /><small className={t.end <= now ? 'pos' : 'muted'}>{t.end <= now ? '✓ Ya está' : `Faltan ${leftText(t.end - now)} · a las ${new Date(t.end).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })}`}</small></span>
              <button type="button" className="btn ghost small" onClick={() => removeTimer(t.id)}>Quitar</button>
            </li>
          ))}
        </ul>
      )}
      <label>Qué aplicaste<select value={key} onChange={(e) => setKey(e.target.value)}>{TIMER_PRESETS.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select></label>
      <label>En qué pieza u obra <small className="muted">(opcional)</small><input value={what} onChange={(e) => setWhat(e.target.value)} placeholder="Ej. cubierta de parota" /></label>
      {preset.steps.map(([step, m]) => {
        const k = `${preset.key}|${step}`
        return (
          <div key={k} className="fav-row">
            <span className="grow">{step}</span>
            <input aria-label={`Minutos para ${step}`} value={mins[k] ?? String(m)} onChange={(e) => setMins({ ...mins, [k]: e.target.value })} inputMode="numeric" style={{ width: 80 }} />
            <small className="muted">min</small>
            <button type="button" className="btn primary small" onClick={() => start(step, num(mins[k] ?? String(m)))}>Poner reloj</button>
          </div>
        )
      })}
      <small className="muted">Son tiempos de costumbre a temperatura normal; con frío o humedad tardan más, y manda lo que diga el envase. Con la app abierta (en cualquier pantalla) suena y sale un aviso; en Android también vibra. Si cierras la app o se bloquea el teléfono puede no sonar: al volver te avisa cuáles ya terminaron.</small>
    </section>
  )
}

const NO_TOOL = { name: '', brand: '', bought: '', price: '', warranty: '', note: '' }

/** Herramientas del taller: compra, garantía y préstamos. */
export function ToolsInv({ business }: { business: Business }) {
  const list = listTools(business)
  const [today] = useState(() => dayKey(Date.now(), business.timezone))
  const money = (c: number) => formatMoney(c, business.currency)
  // El formulario sirve para agregar ('new') y para corregir una que ya está (su id).
  const [editing, setEditing] = useState<string>()
  const [f, setF] = useState(NO_TOOL)
  const [lend, setLend] = useState<{ id: string; to: string }>()
  const [asking, setAsking] = useState<string>()
  const [msg, setMsg] = useState<Note>()
  const run = (p: Promise<unknown>, ok: string) => void p.then(() => setMsg(done(ok)), (e) => setMsg(fail(e, 'guardar la herramienta')))
  const out = list.filter((t) => t.lentTo)
  const close = () => { setEditing(undefined); setF(NO_TOOL) }
  const edit = (t: ShopTool) => {
    setF({ name: t.name, brand: t.brand ?? '', bought: t.bought ?? '', price: t.priceCents ? String(t.priceCents / 100) : '', warranty: t.warrantyMonths ? String(t.warrantyMonths) : '', note: t.note ?? '' })
    setEditing(t.id); setLend(undefined); setAsking(undefined); setMsg(undefined)
  }
  const save = () => run(saveTool(business.id, { id: editing === 'new' ? undefined : editing, name: f.name, brand: f.brand, bought: f.bought || undefined, priceCents: parseMoney(f.price) ?? undefined, warrantyMonths: num(f.warranty) || undefined, note: f.note }).then(close), editing === 'new' ? 'Herramienta guardada.' : 'Cambios guardados.')
  return (
    <section className="card form tool-card">
      {list.length === 0 ? !editing && <p className="empty-line">Anota aquí tus herramientas: cuánto costaron, hasta cuándo tienen garantía y a quién se las prestas.</p>
        : <p className="muted">{list.length} {list.length === 1 ? 'herramienta' : 'herramientas'}{toolsValue(list) ? ` · ${list.length === 1 ? 'vale' : 'valen'} ${money(toolsValue(list))}` : ''}{out.length ? ` · ${out.length} ${out.length === 1 ? 'prestada' : 'prestadas'}` : ''}.</p>}
      <ul className="tool-list">
        {list.map((t) => {
          const end = warrantyEnd(t)
          const details = [t.bought && `comprada ${formatDay(t.bought)}`, t.priceCents && money(t.priceCents), end && (end >= today ? `garantía hasta ${formatDay(end)}` : 'garantía vencida'), t.note].filter(Boolean).join(' · ')
          return (
            <li key={t.id}>
              <p><strong>{t.name}</strong>{t.brand ? ` · ${t.brand}` : ''}</p>
              {details && <small className="muted">{details}</small>}
              {t.lentTo && <small className="neg">Prestada a {t.lentTo}{t.lentAt ? ` desde ${formatDay(t.lentAt)}` : ''}</small>}
              {lend?.id === t.id ? (
                <div className="fav-row">
                  <input autoFocus className="grow" value={lend.to} onChange={(e) => setLend({ ...lend, to: e.target.value })} placeholder="¿A quién se la prestas?" aria-label={`A quién le prestas ${t.name}`} />
                  <button type="button" className="btn primary small" disabled={!lend.to.trim()} onClick={() => { run(lendTool(business.id, t.id, lend.to, today), 'Anotado el préstamo.'); setLend(undefined) }}>Anotar</button>
                  <button type="button" className="btn ghost small" onClick={() => setLend(undefined)}>Cancelar</button>
                </div>
              ) : asking === t.id ? (
                <div className="quick" role="group" aria-label={`¿Quitar ${t.name}?`}>
                  <button type="button" className="btn ghost small" onClick={() => setAsking(undefined)}>No</button>
                  <button type="button" className="btn small expense" onClick={() => { run(removeTool(business.id, t.id), 'Herramienta quitada.'); setAsking(undefined); if (editing === t.id) close() }}>Sí, quitar</button>
                </div>
              ) : (
                <div className="tool-acts">
                  {t.lentTo ? <button type="button" className="btn small sale" onClick={() => run(lendTool(business.id, t.id, '', today), 'Ya regresó.')}>Ya regresó</button> : <button type="button" className="btn small ghost" onClick={() => { setLend({ id: t.id, to: '' }); setAsking(undefined) }}>Prestar</button>}
                  <button type="button" className="btn small ghost" onClick={() => edit(t)}>Editar</button>
                  <button type="button" className="link danger-link" onClick={() => { setAsking(t.id); setLend(undefined) }}>Quitar</button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {editing ? (
        <>
          <h2>{editing === 'new' ? 'Herramienta nueva' : 'Editar herramienta'}</h2>
          <label>Herramienta<input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ej. Router de 2 HP" /></label>
          <div className="two">
            <label>Marca<input value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} /></label>
            <label>Lo que costó ($)<input value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} inputMode="decimal" /></label>
            <label>Día de compra<DateInput value={f.bought} onChange={(e) => setF({ ...f, bought: e.target.value })} /></label>
            <label>Garantía (meses)<input value={f.warranty} onChange={(e) => setF({ ...f, warranty: e.target.value })} inputMode="numeric" /></label>
          </div>
          <label>Nota<input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Dónde se compró, número de serie, brocas que lleva" /></label>
          <div className="quick">
            <button type="button" className="btn ghost" onClick={close}>Cancelar</button>
            <button type="button" className="btn primary" onClick={save}>Guardar</button>
          </div>
        </>
      ) : <button type="button" className="btn ghost" onClick={() => { setF(NO_TOOL); setEditing('new'); setMsg(undefined) }}>Agregar herramienta</button>}
      <Msg note={msg} />
    </section>
  )
}

/** La app aprende: horas reales contra cotizadas, desperdicio de hoja y «¿qué pasa si…?». */
export function Insights({ business }: { business: Business }) {
  const money = (c: number) => formatMoney(c, business.currency)
  const jobs = useLiveQuery(() => listJobs(business.id), [business.id])
  const quotes = useLiveQuery(() => listQuotes(business.id), [business.id])
  const { cfg } = quoterSettings(business)
  const [msg, setMsg] = useState<Note>()
  const [w, setW] = useState({ margen: String(cfg.margen), sueldo: String(cfg.sueldo), hoja: String(cfg.hoja) })
  const hours = useMemo(() => (jobs ? hoursLearning(business, jobs) : []), [business, jobs])
  const waste = useMemo(() => (jobs ? wasteByJob(business, jobs.filter((j) => j.job.stage !== 'liquidado' || (j.job.deliveredAt ?? '') >= dayKey(Date.now() - 60 * 86400000, business.timezone))) : undefined), [business, jobs])
  const wi = useMemo(() => (quotes ? whatIf(business, quotes.slice(0, 60), { margen: num(w.margen), sueldo: num(w.sueldo), hoja: num(w.hoja) }) : undefined), [business, quotes, w])
  if (!jobs || !quotes) return <p className="loading">Calculando…</p>
  const pct = (a: number, b: number) => (a > 0 ? Math.round((b / a - 1) * 100) : 0)
  return (
    <>
      <section className="card form">
        <h2><Lightbulb className="i-inline" aria-hidden /> Tus horas: cotizadas contra reales</h2>
        {hours.length === 0 ? <p className="empty-line">Todavía no hay datos. Anota las «Horas trabajadas» en los detalles de cada obra al terminarla y aquí verás si tu cotizador se queda corto.</p> : (
          <ul className="moves">
            {hours.map((h) => (
              <li key={h.type}>
                <span><strong>{h.name}</strong><br /><small className={Math.abs(h.ratio - 1) >= 0.1 ? 'neg' : 'muted'}>{h.jobs} {h.jobs === 1 ? 'obra' : 'obras'}: cotizaste {h.quoted} h y te llevaste {h.real} h ({h.ratio >= 1 ? '+' : ''}{Math.round((h.ratio - 1) * 100)} %)</small></span>
                {h.canFix && <button type="button" className="btn primary small" onClick={() => void applyHours(business, h).then(() => setMsg(done(`Listo: ${h.name} ahora se cotiza con ${h.hrNew} horas por unidad (antes ${h.hrNow}).`)), (e) => setMsg(fail(e, 'cambiar las horas')))}>Poner {h.hrNew} h</button>}
              </li>
            ))}
          </ul>
        )}
        {hours.some((h) => !h.canFix && Math.abs(h.ratio - 1) >= 0.1) && <small className="muted">El botón sale con 2 obras o más del mismo trabajo. Los muebles con despiece sacan sus horas del despiece: esos se corrigen en Cotizador → Mis costos.</small>}
        <Msg note={msg} />
      </section>

      <section className="card">
        <h2>Desperdicio de hoja</h2>
        {!waste || waste.rows.length === 0 ? <p className="muted">Sale con las obras que tienen despiece (las hechas en el Cotizador con medidas).</p> : (
          <>
            <div className="fixed-totals">
              <div><small className="muted">Hojas</small><strong>{waste.sheets}</strong></div>
              <div><small className="muted">Aprovechas</small><strong>{waste.usedPct} %</strong></div>
              <div><small className="muted">Se va en sobrante</small><strong className="amount expense">{money(waste.wasteCents)}</strong></div>
            </div>
            <ul className="moves">{waste.rows.slice(0, 8).map((r) => <li key={r.id}><span>{r.label}<br /><small className="muted">{r.sheets} {r.sheets === 1 ? 'hoja' : 'hojas'} · aprovecha {r.usedPct} %</small></span><Link to={`/taller/${r.id}`} className="link">{money(r.wasteCents)} →</Link></li>)}</ul>
            <small className="muted">Obras activas y las entregadas en los últimos 60 días. Parte del sobrante se rescata en la retacera; lo que más ayuda es cortar juntas dos obras del mismo color.</small>
          </>
        )}
      </section>

      <section className="card form">
        <h2>¿Qué pasa si…?</h2>
        <p className="muted">Mueve los números y ve cómo cambiarían tus últimas cotizaciones. No guarda nada.</p>
        <div className="two">
          <label>Ganancia del negocio (%)<input value={w.margen} onChange={(e) => setW({ ...w, margen: e.target.value })} inputMode="decimal" /></label>
          <label>Tu sueldo al mes ($)<input value={w.sueldo} onChange={(e) => setW({ ...w, sueldo: e.target.value })} inputMode="decimal" /></label>
          <label>Precio de la hoja ($)<input value={w.hoja} onChange={(e) => setW({ ...w, hoja: e.target.value })} inputMode="decimal" /></label>
        </div>
        {wi && wi.quotes > 0 ? (
          <>
            <p className="note-box">{wi.quotes === 1 ? 'En tu última cotización' : `En tus últimas ${wi.quotes} cotizaciones`} cobrarías <strong>{money(wi.newCents)}</strong> en vez de {money(wi.nowCents)} ({pct(wi.nowCents, wi.newCents) >= 0 ? '+' : ''}{pct(wi.nowCents, wi.newCents)} %).</p>
            <ul className="moves">
              <li><span>Te quedaría (sueldo + ganancia)</span><strong>{money(wi.profitNewCents)}</strong></li>
              <li><span>Hoy te queda</span><span>{money(wi.profitNowCents)}</span></li>
              <li><span>Diferencia</span><strong className={wi.profitNewCents >= wi.profitNowCents ? 'pos' : 'neg'}>{wi.profitNewCents >= wi.profitNowCents ? '+' : '−'}{money(Math.abs(wi.profitNewCents - wi.profitNowCents))}</strong></li>
            </ul>
            <small className="muted">Para dejarlo así de fijo, cámbialo en Cotizador → Mis costos. Las tablas de picar no entran (se cobran por cm²).</small>
          </>
        ) : <p className="muted">Sale cuando tengas cotizaciones hechas con el Cotizador.</p>}
      </section>
    </>
  )
}

/** Tarjeta del negocio con QR (WhatsApp, galería y cotizador en línea) para imprimir o pegar en la camioneta. */
export function BusinessCard({ business }: { business: Business }) {
  const wa = whatsappNumber(business.phone ?? '', business.country)
  const links: [string, string, string][] = []
  if (wa) links.push(['WhatsApp', `https://wa.me/${wa}?text=${encodeURIComponent('Hola, quiero cotizar un mueble.')}`, 'Escríbenos'])
  if (business.galleryToken) links.push(['Galería', `${location.origin}/g/${business.galleryToken}`, 'Mira nuestros trabajos'])
  if (business.leadToken) links.push(['Cotizador', `${location.origin}/cotiza/${business.leadToken}`, 'Cotiza tu mueble'])
  const print = (big: boolean) => void openPrint(`Tarjeta · ${business.name}`, `<div class="row">${links.map(([, url, text]) => `<div class="big" style="${big ? 'width:120mm' : ''}">${business.logo ? `<img src="${business.logo}" style="width:${big ? 34 : 20}mm;height:${big ? 34 : 20}mm;object-fit:contain">` : ''}<b style="font-size:${big ? 22 : 15}px">${escHtml(business.name)}</b>${qrSvg(url, big ? 330 : 170)}<span style="font-size:${big ? 18 : 13}px">${escHtml(text)}</span><small>${escHtml(business.phone ?? '')}</small></div>`).join('')}</div>`)
  return (
    <section className="card form tool-card">
      {links.length === 0 ? <p className="muted">Pon tu teléfono en <Link to="/negocio" className="link">Datos del negocio</Link> para armar la tarjeta. La galería y el cotizador en línea salen cuando los tengas activados.</p> : (
        <>
          <div className="qr-cards">{links.map(([name, url, text]) => <figure key={name}><div dangerouslySetInnerHTML={{ __html: qrSvg(url, 130) }} /><figcaption><strong>{name}</strong><br /><small className="muted">{text}</small></figcaption></figure>)}</div>
          <div className="quick">
            <button type="button" className="btn primary" onClick={() => print(false)}>Imprimir tarjetas</button>
            <button type="button" className="btn ghost" onClick={() => print(true)}>Grande (camioneta)</button>
          </div>
          <small className="muted">El de WhatsApp abre un chat contigo. {!business.galleryToken && <>Comparte tu galería una vez en <Link to="/galeria" className="link">Galería</Link> para que salga su QR. </>}{!business.leadToken && <>Activa el cotizador en línea en <Link to="/negocio" className="link">Datos del negocio</Link> para que salga su QR.</>}</small>
        </>
      )}
    </section>
  )
}

/** ¿Cabe en la camioneta? Muebles armados de las obras (o a mano) contra la caja de la camioneta. */
export function TruckFit({ business }: { business: Business }) {
  const saved = business.truck ?? DEFAULT_TRUCK
  const [t, setT] = useState({ l: String(saved.l), a: String(saved.a), h: String(saved.h), kg: String(saved.kg) })
  const [items, setItems, clearItems] = useDraft<Load[]>(business.id, 'camioneta', [])
  const [f, setF] = useState({ name: '', l: '', a: '', h: '', kg: '' })
  const [msg, setMsg] = useState<Note>()
  const jobs = useLiveQuery(() => listJobs(business.id), [business.id])
  const truck = { l: num(t.l), a: num(t.a), h: num(t.h), kg: num(t.kg) || 1000 }
  const r = planTrips(truck, items)
  const fromJob = (id: string) => {
    const j = jobs?.find((x) => x.id === id)
    const base = j?.quote?.quoter?.base
    if (!j || !base) return setMsg(bad('Esa obra no trae mueble con medidas: agrégala a mano con sus medidas.'))
    const tpl = templateOf(base.key)
    const [W, H, D] = tpl.dims({ ...defaultValues(tpl), ...base.values })
    const w = furnitureWeight(calcBase(base, quoterSettings(business).cfg).built.pieces, quoterSettings(business).cfg.esp, base.opts.tablero ?? 'melamina')
    const n = Math.max(1, Math.round(base.opts.iguales || 1))
    setItems([...items, ...Array.from({ length: n }, (_, i) => ({ id: crypto.randomUUID(), name: `${j.title}${n > 1 ? ` (${i + 1})` : ''}`, l: W, a: D || 400, h: H, kg: Math.round(w.kg / n) }))])
    setMsg(undefined)
  }
  return (
    <section className="card form tool-card">
      <p className="muted">Medidas de la caja por dentro, en mm.</p>
      <div className="two">
        <label>Largo<input value={t.l} onChange={(e) => setT({ ...t, l: e.target.value })} inputMode="numeric" /></label>
        <label>Ancho<input value={t.a} onChange={(e) => setT({ ...t, a: e.target.value })} inputMode="numeric" /></label>
        <label>Alto (redilas o caja)<input value={t.h} onChange={(e) => setT({ ...t, h: e.target.value })} inputMode="numeric" /></label>
        <label>Carga (kg)<input value={t.kg} onChange={(e) => setT({ ...t, kg: e.target.value })} inputMode="numeric" /></label>
      </div>
      <button type="button" className="btn ghost small" onClick={() => void db.business.update(business.id, { truck, updatedAt: new Date().toISOString() }).then(() => setMsg(done('Medidas de la camioneta guardadas.')), (e) => setMsg(fail(e, 'guardar las medidas')))}>Guardar mi camioneta</button>
      {jobs && jobs.some((j) => j.quote?.quoter?.base && j.job.stage !== 'liquidado') && (
        <label>Agregar una obra<select value="" onChange={(e) => fromJob(e.target.value)}><option value="">Elige…</option>{jobs.filter((j) => j.quote?.quoter?.base && j.job.stage !== 'liquidado').map((j) => <option key={j.id} value={j.id}>{j.title} · {j.folio}</option>)}</select></label>
      )}
      <div className="edge-row" style={{ gridTemplateColumns: 'repeat(4, 1fr) auto' }}>
        <label style={{ gridColumn: '1 / -1' }}><small>Mueble</small><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label><small>Largo</small><input value={f.l} onChange={(e) => setF({ ...f, l: e.target.value })} inputMode="numeric" /></label>
        <label><small>Fondo</small><input value={f.a} onChange={(e) => setF({ ...f, a: e.target.value })} inputMode="numeric" /></label>
        <label><small>Alto</small><input value={f.h} onChange={(e) => setF({ ...f, h: e.target.value })} inputMode="numeric" /></label>
        <label><small>kg</small><input value={f.kg} onChange={(e) => setF({ ...f, kg: e.target.value })} inputMode="numeric" /></label>
        <button type="button" className="btn primary small" disabled={!(num(f.l) && num(f.a) && num(f.h))} onClick={() => { setItems([...items, { id: crypto.randomUUID(), name: f.name.trim() || 'Mueble', l: num(f.l), a: num(f.a), h: num(f.h), kg: num(f.kg) }]); setF({ name: '', l: '', a: '', h: '', kg: '' }) }}><Plus size={16} aria-hidden /></button>
      </div>
      {items.length > 0 && (
        <>
          <p className="note-box"><span className="result-big">{r.trips.length} {r.trips.length === 1 ? 'viaje' : 'viajes'}</span>{r.noFit.length ? ` y ${r.noFit.length} que no ${r.noFit.length === 1 ? 'cabe armado' : 'caben armados'}` : ''}</p>
          {r.trips.map((tr, i) => <div key={i}><strong>Viaje {i + 1}</strong> <small className="muted">({tr.reduce((s, x) => s + x.kg, 0)} kg)</small><ul className="moves">{tr.map((x) => <li key={x.id}><span>{x.name}<br /><small className="muted">acomodado {x.dims[0]} × {x.dims[1]} mm de piso, {x.dims[2]} mm de alto{x.why ? ` · ${x.why}` : ''}</small></span><button type="button" className="link danger-link" onClick={() => setItems(items.filter((y) => y.id !== x.id))}>Quitar</button></li>)}</ul></div>)}
          {r.noFit.map((x) => <p key={x.id} className="note-box bad truck-nofit"><span>{x.name}: {x.why}.</span><button type="button" className="link" onClick={() => setItems(items.filter((y) => y.id !== x.id))}>Quitar</button></p>)}
          <small className="muted">Es un acomodo aproximado por el piso de la caja (deja 15 % para amarres y cobijas). Los muebles altos los toma acostados si no caben parados.</small>
          <button type="button" className="btn ghost small" onClick={() => { clearItems(); setMsg(undefined) }}>Limpiar la lista</button>
        </>
      )}
      <Msg note={msg} />
    </section>
  )
}
