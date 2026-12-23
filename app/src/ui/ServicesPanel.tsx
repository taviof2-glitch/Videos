import { useState } from 'react'
import { fieldWide } from '../data/bases'
import { readNumber } from '../data/number'
import { whatsappLink } from '../data/reminder'
import { calcService, metrosDeMas, materialText, serviceOf, type ServState } from '../data/services'
import { useCan } from './actor'
import { CampoCm, pasaDe } from './MedFields'
import type { Cot } from './cotizador/useCotizador'

/** Los campos de un servicio (drywall, resina, pintura, herrería, espejo…) dentro del Cotizador, con su lista de material. El precio es el de la barra. */
export default function ServicioCampos({ c, st }: { c: Cot; st: ServState }) {
  const { cfg, servConf, money, business } = c, current = serviceOf(st.key), showCosts = useCan()('balance')
  const [raw, setRaw] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const r = calcService(st, cfg, servConf), lista = materialText(st, r), pesos = (p: number) => money(Math.round(p * 100))
  const val = (k: string, def: number) => st.values[k] ?? def

  // Lo que quedó vacío o con letras no se cotiza como 0: sigue el número de antes y se dice.
  function setValue(k: string, v: string) {
    setRaw({ ...raw, [k]: v })
    const n = readNumber(v)
    if (n !== null) c.ponerServicio({ ...st, values: { ...st.values, [k]: n } })
  }
  async function copy() {
    try { await navigator.clipboard.writeText(lista); setMsg({ ok: true, text: 'Copiado.' }) } catch { setMsg({ ok: false, text: 'No se pudo copiar. Usa el botón de WhatsApp.' }) }
  }
  return (
    <>
      <small className="muted">{current.desc}</small>
      <div className="two fields">
        {current.fields.map((fd) => {
          const mal = !fd.choices && raw[fd.k] !== undefined && readNumber(raw[fd.k]) === null
          if (fd.unit === 'cm' || (fd.unit === 'm' && fd.rango)) {
            // Las medidas de puertas y ventanas se escriben en cm como en todo lo demás; los de «m» se guardan en metros, como siempre.
            const u = fd.unit === 'm' ? 1000 : 10, v = Math.round(val(fd.k, fd.def) * u) / 10, rango: [number, number] = fd.rango ? [fd.rango[0] * 10, fd.rango[1] * 10] : [10, 6000]
            return <CampoCm key={fd.k} label={fd.label} mm={v * 10} rango={rango} normal={fd.def * u} error={raw[fd.k] === ''} aviso={raw[fd.k] === '' ? `Falta este número. Sigue en ${v}.` : pasaDe(v * 10, rango)} onChange={(mm, hay) => { if (hay) setValue(fd.k, String(mm / u)); else setRaw({ ...raw, [fd.k]: '' }) }} />
          }
          const seria = metrosDeMas(fd, val(fd.k, fd.def))
          return (
            <label key={fd.k} className={fieldWide(fd) ? 'wide' : undefined}>
              <span>{fd.label}</span>
              {fd.choices ? (
                <select value={val(fd.k, fd.def)} onChange={(e) => setValue(fd.k, e.target.value)}>
                  {fd.choices.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              ) : (
                <span className="con-unidad"><input value={raw[fd.k] ?? String(val(fd.k, fd.def))} onChange={(e) => setValue(fd.k, e.target.value)} onFocus={(e) => e.target.select()} inputMode="decimal" aria-invalid={mal || undefined} />{fd.unit && <small aria-hidden>{fd.unit}</small>}</span>
              )}
              {!mal && seria !== undefined && <><small className="hint field-warn" role="note">Son {val(fd.k, fd.def)} metros, más de lo normal. Revisa.</small><button type="button" className="chip otra-medida" onClick={() => setValue(fd.k, String(seria))}>¿Son {seria} m?</button></>}
              {mal && <small className="hint error" role="alert">{raw[fd.k].trim() ? 'Solo números' : 'Falta este número'}. Sigue en {val(fd.k, fd.def)}.</small>}
            </label>
          )
        })}
      </div>
      {current.warning && <p className="note-box bad">{current.warning}</p>}
      <details className="mini-fold">
        <summary>Material y horas <small className="muted">{r.lines.length} {r.lines.length === 1 ? 'material' : 'materiales'} · {Math.round(r.hours * 10) / 10} h{r.days ? ` · ~${r.days} días de secado` : ''}</small></summary>
        <div className="scroll">
          <table className="cut-table">
            <thead><tr><th>Material</th><th>Cant.</th><th>Unidad</th>{showCosts && <th>Importe</th>}</tr></thead>
            <tbody>{r.lines.map((l) => <tr key={l.n}><td>{l.n}</td><td>{l.qty}</td><td>{l.unit}</td>{showCosts && <td>{pesos(l.qty * l.price)}</td>}</tr>)}</tbody>
          </table>
        </div>
        {r.notes.length > 0 && <ul className="fixed-paid">{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        <div className="quick">
          <button type="button" className="btn ghost small" onClick={() => void copy()}>Copiar material</button>
          <a className="btn ghost small" href={whatsappLink(lista, '', business.country)} target="_blank" rel="noopener noreferrer">Material por WhatsApp</a>
        </div>
        {msg && <p className={msg.ok ? 'success' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
        <small className="muted">Los precios de material se cambian en Mis costos → Servicios.</small>
      </details>
    </>
  )
}
