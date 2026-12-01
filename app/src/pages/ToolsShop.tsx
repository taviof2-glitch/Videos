import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardList, Hammer, Lightbulb, Timer } from 'lucide-react'
import { dayKey, formatDay } from '../data/dates'
import { applyHours, hoursLearning, wasteByJob, whatIf } from '../data/insights'
import { listJobs } from '../data/jobs'
import { formatMoney, parseMoney } from '../data/money'
import { quoterSettings } from '../data/quoter'
import { listQuotes } from '../data/quotes'
import { whatsappLink, whatsappNumber } from '../data/reminder'
import { qrSvg } from '../data/qr'
import { escHtml, openPrint } from '../ui/printHtml'
import { leftText, loadTimers, storeTimers, TIMER_PRESETS, type RunningTimer } from '../data/timers'
import { lendTool, listTools, removeTool, saveTool, toolsValue, warrantyEnd } from '../data/toolsInv'
import type { Business } from '../data/types'
import { mmPerMeter, saveVisit, VISIT_TEMPLATES, visitTemplate, visitText } from '../data/visitSheet'
import DateInput from '../ui/DateInput'
import { useTilt } from '../ui/useTilt'

const num = (s: string) => parseFloat(String(s).replace(',', '.')) || 0

/** Hoja de visita: qué medir y revisar según el mueble; el desplome se mide con el teléfono. */
export function Visit({ business }: { business: Business }) {
  const [kind, setKind] = useState('cocina')
  const [values, setValues] = useState<Record<string, string>>({})
  const [checks, setChecks] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [quoteId, setQuoteId] = useState('')
  const [msg, setMsg] = useState('')
  const tilt = useTilt()
  const t = visitTemplate(kind)
  const quotes = useLiveQuery(async () => (await listQuotes(business.id)).filter((q) => q.status === 'pending' || q.status === 'accepted').slice(0, 40), [business.id])
  const sheet = { kind, values, checks, note, at: new Date().toISOString() }
  const text = visitText(sheet)
  const sensor = (k: string) => k === 'desplome' || k === 'piso'
  const missing = t.checks.length - checks.filter((c) => t.checks.includes(c)).length

  return (
    <section className="card form">
      <h2><ClipboardList className="i-inline" aria-hidden /> Hoja de visita</h2>
      <label>Qué vas a medir<select value={kind} onChange={(e) => { setKind(e.target.value); setChecks([]) }}>{VISIT_TEMPLATES.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}</select></label>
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
        <button type="button" className="btn ghost" onClick={() => void navigator.clipboard.writeText(text).then(() => setMsg('Copiada.'), () => setMsg('No se pudo copiar.'))}>Copiar</button>
        <a className="btn sale" href={whatsappLink(text)} target="_blank" rel="noopener noreferrer">Mandármela por WhatsApp</a>
      </div>
      {quotes && quotes.length > 0 && (
        <div className="fav-row">
          <select aria-label="Cotización" value={quoteId} onChange={(e) => setQuoteId(e.target.value)}><option value="">Guardar en una cotización…</option>{quotes.map((q) => <option key={q.id} value={q.id}>#{q.number} · {q.title}</option>)}</select>
          <button type="button" className="btn primary small" disabled={!quoteId} onClick={() => void saveVisit(quoteId, sheet).then(() => setMsg('Guardada en la cotización.'), (e) => setMsg(e instanceof Error ? e.message : 'No se pudo guardar'))}>Guardar</button>
        </div>
      )}
      <small className="muted">Si todavía no hay cotización, mándatela por WhatsApp o cópiala; al cotizar la guardas aquí mismo.</small>
      {msg && <p className="success" role="status">{msg}</p>}
    </section>
  )
}

/** Relojes de secado y pegado. Avisan con la app abierta; al volver a abrirla se ve cuáles ya terminaron. */
export function Timers() {
  const [list, setList] = useState<RunningTimer[]>(() => loadTimers())
  const [now, setNow] = useState(() => Date.now())
  const [key, setKey] = useState(TIMER_PRESETS[0].key)
  const [what, setWhat] = useState('')
  const preset = TIMER_PRESETS.find((p) => p.key === key) ?? TIMER_PRESETS[0]
  const [mins, setMins] = useState<Record<string, string>>({})

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t) }, [])
  useEffect(() => { storeTimers(list) }, [list])
  // Aviso (sonido corto, vibración y notificación si hay permiso) cuando alguno termina con la app abierta.
  useEffect(() => {
    const next = list.filter((t) => t.end > Date.now()).sort((a, b) => a.end - b.end)[0]
    if (!next) return
    const id = setTimeout(() => {
      setNow(Date.now())
      try { navigator.vibrate?.([300, 150, 300]) } catch { /* sin vibración */ }
      try { if ('Notification' in window && Notification.permission === 'granted') new Notification('Houselite: ya está', { body: next.label }) } catch { /* sin avisos */ }
    }, Math.max(0, next.end - Date.now()))
    return () => clearTimeout(id)
  }, [list])

  function start(step: string, minutes: number) {
    if (!(minutes > 0)) return
    if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission().catch(() => undefined)
    setList([...list, { id: crypto.randomUUID(), label: `${what.trim() ? `${what.trim()}: ` : ''}${preset.name} → ${step.toLowerCase()}`, end: Date.now() + minutes * 60000 }])
  }
  const sorted = [...list].sort((a, b) => a.end - b.end)
  return (
    <section className="card form">
      <h2><Timer className="i-inline" aria-hidden /> Tiempos de secado y pegado</h2>
      {sorted.length > 0 && (
        <ul className="moves">
          {sorted.map((t) => (
            <li key={t.id}>
              <span>{t.label}<br /><small className={t.end <= now ? 'pos' : 'muted'}>{t.end <= now ? '✓ Ya está' : `Faltan ${leftText(t.end - now)} · a las ${new Date(t.end).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })}`}</small></span>
              <button type="button" className="btn ghost small" onClick={() => setList(list.filter((x) => x.id !== t.id))}>Quitar</button>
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
      <small className="muted">Son tiempos de costumbre a temperatura normal; con frío o humedad tardan más, y manda lo que diga el envase. El aviso suena si tienes la app abierta; si la cierras, al volver verás cuáles ya terminaron.</small>
    </section>
  )
}

/** Herramientas del taller: compra, garantía y préstamos. */
export function ToolsInv({ business }: { business: Business }) {
  const list = listTools(business)
  const today = dayKey(Date.now(), business.timezone)
  const money = (c: number) => formatMoney(c, business.currency)
  const [adding, setAdding] = useState(false)
  const [f, setF] = useState({ name: '', brand: '', bought: '', price: '', warranty: '', note: '' })
  const [lend, setLend] = useState<{ id: string; to: string }>()
  const [msg, setMsg] = useState('')
  const run = (p: Promise<unknown>, ok = '') => void p.then(() => setMsg(ok), (e) => setMsg(e instanceof Error ? e.message : 'No se pudo'))
  const out = list.filter((t) => t.lentTo)
  return (
    <section className="card form">
      <h2><Hammer className="i-inline" aria-hidden /> Mis herramientas</h2>
      {list.length > 0 && <p className="muted">{list.length} herramientas{toolsValue(list) ? ` · valen ${money(toolsValue(list))}` : ''}{out.length ? ` · ${out.length} prestadas` : ''}.</p>}
      <ul className="moves">
        {list.map((t) => {
          const end = warrantyEnd(t)
          return (
            <li key={t.id}>
              <span><strong>{t.name}</strong>{t.brand ? ` · ${t.brand}` : ''}<br />
                <small className="muted">{[t.bought && `comprada ${formatDay(t.bought)}`, t.priceCents && money(t.priceCents), end && (end >= today ? `garantía hasta ${formatDay(end)}` : 'garantía vencida'), t.note].filter(Boolean).join(' · ')}</small>
                {t.lentTo && <><br /><small className="neg">Prestada a {t.lentTo}{t.lentAt ? ` desde ${formatDay(t.lentAt)}` : ''}</small></>}
              </span>
              <span style={{ display: 'grid', gap: '.3rem', justifyItems: 'end' }}>
                {t.lentTo ? <button type="button" className="btn small sale" onClick={() => run(lendTool(business.id, t.id, '', today), 'Ya regresó.')}>Ya regresó</button> : <button type="button" className="btn small ghost" onClick={() => setLend({ id: t.id, to: '' })}>Prestar</button>}
                <button type="button" className="link danger-link" onClick={() => run(removeTool(business.id, t.id))}>Quitar</button>
              </span>
            </li>
          )
        })}
      </ul>
      {lend && (
        <div className="fav-row">
          <input autoFocus value={lend.to} onChange={(e) => setLend({ ...lend, to: e.target.value })} placeholder="¿A quién se la prestas?" aria-label="A quién" />
          <button type="button" className="btn primary small" disabled={!lend.to.trim()} onClick={() => { run(lendTool(business.id, lend.id, lend.to, today), 'Anotado el préstamo.'); setLend(undefined) }}>Anotar</button>
          <button type="button" className="btn ghost small" onClick={() => setLend(undefined)}>Cancelar</button>
        </div>
      )}
      {adding ? (
        <>
          <label>Herramienta<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ej. Router de 2 HP" /></label>
          <div className="two">
            <label>Marca<input value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} /></label>
            <label>Lo que costó ($)<input value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} inputMode="decimal" /></label>
            <label>Día de compra<DateInput value={f.bought} onChange={(e) => setF({ ...f, bought: e.target.value })} /></label>
            <label>Garantía (meses)<input value={f.warranty} onChange={(e) => setF({ ...f, warranty: e.target.value })} inputMode="numeric" /></label>
          </div>
          <label>Nota<input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Dónde se compró, número de serie, brocas que lleva" /></label>
          <div className="quick">
            <button type="button" className="btn ghost" onClick={() => setAdding(false)}>Cancelar</button>
            <button type="button" className="btn primary" onClick={() => run(saveTool(business.id, { name: f.name, brand: f.brand, bought: f.bought || undefined, priceCents: parseMoney(f.price) ?? undefined, warrantyMonths: num(f.warranty) || undefined, note: f.note }).then(() => { setAdding(false); setF({ name: '', brand: '', bought: '', price: '', warranty: '', note: '' }) }), 'Herramienta guardada.')}>Guardar</button>
          </div>
        </>
      ) : <button type="button" className="btn ghost" onClick={() => setAdding(true)}>Agregar herramienta</button>}
      {msg && <p className="success" role="status">{msg}</p>}
    </section>
  )
}

/** La app aprende: horas reales contra cotizadas, desperdicio de hoja y «¿qué pasa si…?». */
export function Insights({ business }: { business: Business }) {
  const money = (c: number) => formatMoney(c, business.currency)
  const jobs = useLiveQuery(() => listJobs(business.id), [business.id])
  const quotes = useLiveQuery(() => listQuotes(business.id), [business.id])
  const { cfg } = quoterSettings(business)
  const [msg, setMsg] = useState('')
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
        {hours.length === 0 ? <p className="muted">Todavía no hay datos. Anota las «Horas trabajadas» en los detalles de cada obra al terminarla y aquí verás si tu cotizador se queda corto.</p> : (
          <ul className="moves">
            {hours.map((h) => (
              <li key={h.type}>
                <span><strong>{h.name}</strong><br /><small className={Math.abs(h.ratio - 1) >= 0.1 ? 'neg' : 'muted'}>{h.jobs} {h.jobs === 1 ? 'obra' : 'obras'}: cotizaste {h.quoted} h y te llevaste {h.real} h ({h.ratio >= 1 ? '+' : ''}{Math.round((h.ratio - 1) * 100)} %)</small></span>
                {h.canFix && <button type="button" className="btn primary small" onClick={() => void applyHours(business, h).then(() => setMsg(`Listo: ${h.name} ahora se cotiza con ${h.hrNew} horas por unidad (antes ${h.hrNow}).`), (e) => setMsg(e instanceof Error ? e.message : 'No se pudo'))}>Poner {h.hrNew} h</button>}
              </li>
            ))}
          </ul>
        )}
        {hours.some((h) => !h.canFix && Math.abs(h.ratio - 1) >= 0.1) && <small className="muted">El botón sale con 2 obras o más del mismo trabajo. Los muebles de Bases sacan sus horas del despiece: esos se corrigen en Cotizador → Mis costos.</small>}
        {msg && <p className="success" role="status">{msg}</p>}
      </section>

      <section className="card">
        <h2>Desperdicio de hoja</h2>
        {!waste || waste.rows.length === 0 ? <p className="muted">Sale con las obras que tienen despiece (Bases o Cotizar por medidas).</p> : (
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
            <p className="note-box">En tus últimas {wi.quotes} cotizaciones cobrarías <strong>{money(wi.newCents)}</strong> en vez de {money(wi.nowCents)} ({pct(wi.nowCents, wi.newCents) >= 0 ? '+' : ''}{pct(wi.nowCents, wi.newCents)} %).</p>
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
    <section className="card form">
      <h2>Tarjeta con QR del negocio</h2>
      {links.length === 0 ? <p className="muted">Pon tu teléfono en «Datos del negocio» para armar la tarjeta. La galería y el cotizador en línea salen cuando los tengas activados.</p> : (
        <>
          <div className="qr-cards">{links.map(([name, url, text]) => <figure key={name}><div dangerouslySetInnerHTML={{ __html: qrSvg(url, 130) }} /><figcaption><strong>{name}</strong><br /><small className="muted">{text}</small></figcaption></figure>)}</div>
          <div className="quick">
            <button type="button" className="btn primary" onClick={() => print(false)}>Imprimir tarjetas</button>
            <button type="button" className="btn ghost" onClick={() => print(true)}>Grande (camioneta)</button>
          </div>
          <small className="muted">El de WhatsApp abre un chat contigo. {!business.galleryToken && 'Activa la galería pública en Galería para que salga su QR. '}{!business.leadToken && 'Activa el cotizador en línea en Pedidos para que salga su QR.'}</small>
        </>
      )}
    </section>
  )
}
