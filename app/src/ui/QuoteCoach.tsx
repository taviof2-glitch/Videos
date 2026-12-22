// «Aprendido»: lo que la app ha aprendido de tus cotizaciones y obras, mueble por mueble, y qué hacer con eso.
import { useMemo, useState } from 'react'
import type { JobItem } from '../data/jobs'
import { confWord } from '../data/priceLearning'
import { applyRaise, coach, m2Health } from '../data/quoteCoach'
import { quoterSettings } from '../data/quoter'
import type { Business, Quote } from '../data/types'

const sign = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)} %`
const pesos = (n: number) => `$${n.toLocaleString('es-MX')}`

export default function QuoteCoach({ business, quotes, jobs }: { business: Business; quotes: Quote[]; jobs: JobItem[] }) {
  const rows = useMemo(() => coach(business, quotes, jobs), [business, quotes, jobs])
  const { cfg } = useMemo(() => quoterSettings(business), [business])
  const health = m2Health(cfg)
  const [pct, setPct] = useState('5')
  const [msg, setMsg] = useState<string>()
  const n = Math.max(-30, Math.min(50, parseFloat(pct) || 0))
  const raise = () => {
    if (!window.confirm(`¿${n > 0 ? 'Subir' : 'Bajar'} tus precios ${Math.abs(n)} %?`)) return
    void applyRaise(business, n).then(() => setMsg('Listo. Tus precios ya cambiaron.'), (e: Error) => setMsg(e.message))
  }
  return (
    <>
      <section className="card">
        <h2>Lo que la app ha aprendido</h2>
        <p className="muted">Aprende sola de cada cotización que guardas, de las que te aceptan o rechazan y de las horas y el material que anotas en tus obras. Entre más la uses, más atina. Nunca cambia un precio sin que tú le digas.</p>
        {rows.length === 0 ? <p className="note-box">Todavía no hay con qué aprender. Guarda cotizaciones, márcalas como aceptadas o rechazadas y anota horas y material en tus obras.</p> : (
          <ul className="moves">
            {rows.map((r) => (
              <li key={r.key} style={{ display: 'block' }}>
                <strong>{r.name}</strong> <small className="muted">· {r.win?.sent ?? r.real?.jobs ?? 0} {(r.win?.sent ?? 0) === 1 ? 'cotización' : 'cotizaciones'}{r.win?.winPct !== undefined ? ` · te aceptan ${r.win.winPct} %` : ''}</small>
                <div className="muted" style={{ fontSize: '0.9em' }}>
                  {r.price && Math.abs(r.price.pct) >= 2 ? <div>Tu precio: {sign(r.price.pct)} contra el sugerido (confianza {confWord(r.price.conf)}).</div> : null}
                  {r.real?.hoursPct !== undefined && Math.abs(r.real.hoursPct) >= 5 ? <div>Horas reales: {sign(r.real.hoursPct)} contra lo cotizado.</div> : null}
                  {r.real?.matPct !== undefined && Math.abs(r.real.matPct) >= 5 ? <div>Material real: {sign(r.real.matPct)} contra lo cotizado.</div> : null}
                  {r.win?.tip ? <div><strong>{r.win.tip}</strong></div> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {health && (
        <section className="card">
          <h2>¿Todavía alcanza tu precio por m²?</h2>
          <p className={health.tone === 'ok' ? 'muted' : 'note-box'} role={health.tone === 'ok' ? undefined : 'alert'}>
            De cada {pesos(cfg.m2Precio)} que cobras por m², <strong>{pesos(health.boardPerM2)} ({health.sharePct} %)</strong> se van solo en tablero con su desperdicio.{' '}
            {health.tone === 'ok' ? 'Vas bien.' : health.tone === 'warn' ? `Ya aprieta: con ${pesos(health.suggest)} por m² vuelves a quedar holgado.` : `Casi no te deja: súbelo a unos ${pesos(health.suggest)} por m².`}
          </p>
        </section>
      )}
      <section className="card form">
        <h2>Subir mis precios de un jalón</h2>
        <p className="muted">Mueve tu precio por m², su mínimo y tus precios de lista por metro. Tus costos no se tocan.</p>
        <label>¿Cuánto? (%)
          <input inputMode="decimal" value={pct} onChange={(e) => { setPct(e.target.value); setMsg(undefined) }} aria-label="Porcentaje para subir precios" />
        </label>
        <p className="muted">Tu precio por m² quedaría en <strong>{pesos(Math.ceil((cfg.m2Precio * (1 + n / 100)) / 10) * 10)}</strong> (hoy {pesos(cfg.m2Precio)}).</p>
        <button type="button" className="btn primary" disabled={!n} onClick={raise}>{n < 0 ? 'Bajar' : 'Subir'} {Math.abs(n)} %</button>
        {msg && <p className="note-box" role="status">{msg}</p>}
      </section>
    </>
  )
}
