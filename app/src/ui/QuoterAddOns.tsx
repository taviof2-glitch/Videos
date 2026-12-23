import { useState } from 'react'
import { APPLIANCES, applianceLine, PACKAGES, packageLines } from '../data/packages'
import type { JobOverrides, JobType, Mat, QLine, QuoterConfig } from '../data/quoter'

const toCents = (v: string) => Math.round((Number(v.replace(/[^0-9.]/g, '')) || 0) * 100)

/** Dentro del Cotizador: paquetes de varios muebles y electrodomésticos como renglón aparte. Cerrado, para no alargar la pantalla. */
export default function QuoterAddOns(props: { cfg: QuoterConfig; types: Record<string, JobType>; mats: Mat[]; over: JobOverrides; money: (c: number) => string; /** `pack` = es un paquete completo (no un renglón suelto). */ onAdd: (lines: QLine[], what: string, pack?: boolean) => void }) {
  const { cfg, types, mats, over, money, onAdd } = props
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [cost, setCost] = useState('')
  const ok = name.trim() && toCents(price) > 0
  return (
    <details className="card form fold-card">
      <summary><h2>Paquetes y electrodomésticos</h2></summary>
      <p className="muted">Un paquete mete varios muebles de un jalón, con descuento. Luego puedes quitar el que no quieras.</p>
      <ul className="plain-list con-boton">
        {PACKAGES.map((pk) => {
          const lines = packageLines(cfg, types, pk, mats, over)
          const total = lines.reduce((a, l) => a + l.priceCents, 0)
          return (
            <li key={pk.key}>
              <span><strong>{pk.name}</strong> · {money(total)}<br /><small className="muted">{pk.hint} · {pk.off}% menos</small></span>
              <button type="button" className="btn ghost small" disabled={!lines.length} onClick={() => onAdd(lines, `el paquete «${pk.name}»`, true)}>Agregar</button>
            </li>
          )
        })}
      </ul>
      <h3>Electrodoméstico (opcional)</h3>
      <div className="chips scroll-x">
        {APPLIANCES.map((a) => <button key={a} type="button" className={name === a ? 'chip on' : 'chip'} onClick={() => setName(a)}>{a}</button>)}
      </div>
      <label>
        Cuál es
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Estufa de 6 quemadores" />
      </label>
      <div className="two">
        <label>
          Precio al cliente
          <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="$" />
        </label>
        <label>
          A ti te cuesta
          <input value={cost} onChange={(e) => setCost(e.target.value)} inputMode="decimal" placeholder="$" />
        </label>
      </div>
      <button type="button" className="btn ghost" disabled={!ok} onClick={() => { onAdd([applianceLine(name, toCents(price), toCents(cost))], name.trim()); setName(''); setPrice(''); setCost('') }}>＋ Agregar a la cotización</button>
    </details>
  )
}
