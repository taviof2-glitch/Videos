import { windowWhy } from '../../data/capacity'
import { linesWithKm, SIN_NOMBRE } from '../../data/quoter'
import { isVanity } from '../../data/vanity-sketch'
import { IVA_RATE, num } from '../quoterDraft'
import ZoneChips from '../ZoneChips'
import type { Cot } from './useCotizador'

/** A quién se le cotiza y a dónde se lleva. Los km y las zonas siempre a la vista: de ahí sale el flete. */
export default function Cliente({ c }: { c: Cot }) {
  const { e, set, cfg, types, mats, over, business, customers, win, miss, solo, form, lines } = c, { customer, phone, delivery, autoDel, desc, iva, quoteId, f } = e
  const conBoceto = !solo && (!!c.cutSpec || !!form.simple || isVanity(form.base?.key))
  const mas = [delivery.trim() && `entrega ${delivery.trim()}`, iva && 'con IVA', desc.trim() && 'con descripción', conBoceto && e.withSketch && 'con boceto'].filter(Boolean).join(' · ')
  return (
    <section className="card form cot-cliente">
      <h2>Cliente y entrega</h2>
      <div className="two">
        <label>
          Cliente
          <input id="cot-cliente" list="quoter-customers" value={customer} onChange={(x) => { const quien = customers.find((y) => y.name.localeCompare(x.target.value.trim(), 'es', { sensitivity: 'base' }) === 0); set({ customer: x.target.value, ...(quien && { phone: quien.phone }) }) }} placeholder="Nombre" autoComplete="off" />
          <datalist id="quoter-customers">{customers.map((x) => <option key={x.id} value={x.name} />)}</datalist>
        </label>
        <label>
          WhatsApp
          <input value={phone} onChange={(x) => set({ phone: x.target.value })} inputMode="tel" placeholder="378 123 4567" />
        </label>
      </div>
      {!customer.trim() && quoteId && !miss && <p className="notice warn">Quedó como «{phone.trim() || SIN_NOMBRE}»: falta el nombre del cliente. <button type="button" className="link" onClick={() => document.getElementById('cot-cliente')?.focus()}>Ponle nombre</button> antes de pasarla a obra y vuelve a guardarla.</p>}
      {!(form.board && !solo) && (
        <div className="cot-km">
          <label>
            Distancia
            <span className="con-unidad">
              <input value={f.km} aria-label="Distancia a la obra (km, ida)" onFocus={(x) => x.target.select()} onChange={(x) => c.ponerKm(x.target.value)} onBlur={() => { if (solo && !(num(f.km) > 0) && lines.some((l) => l.form.km > 0)) set({ lines: linesWithKm(cfg, types, lines, 0, mats, over) }) }} inputMode="decimal" />
              <small aria-hidden>km</small>
            </span>
          </label>
          <ZoneChips business={business} km={f.km} onPick={(km) => c.ponerKm(String(km))} />
        </div>
      )}
      <details className="mini-fold">
        <summary>Más datos {mas && <small className="muted">{mas}</small>}</summary>
        <div className="grupo">
          <label>
            Entrega aprox.
            <input value={delivery} onChange={(x) => set({ delivery: x.target.value, autoDel: false })} />
            {win && autoDel && <small className="hint">Se puso sola: {windowWhy(win)}. Si la cambias, se queda la tuya.</small>}
          </label>
          {win && !autoDel && <button type="button" className="btn ghost small" onClick={() => set({ autoDel: true })}>Poner la del taller: {win.text}</button>}
          <label>
            Descripción para el cliente
            <input value={desc} onChange={(x) => set({ desc: x.target.value })} placeholder="Ej. color nogal, 6 puertas" />
          </label>
          <label className="check"><input type="checkbox" checked={iva} onChange={(x) => set({ iva: x.target.checked })} /><span>Sumar IVA ({IVA_RATE} %) al precio</span></label>
          {conBoceto && <label className="check"><input type="checkbox" checked={e.withSketch} onChange={(x) => set({ withSketch: x.target.checked })} /><span>Incluir el boceto en la cotización (imagen y PDF)</span></label>}
        </div>
      </details>
    </section>
  )
}
