import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { windowWhy } from '../../data/capacity'
import { SIN_NOMBRE } from '../../data/quoter'
import { saveTemplate } from '../../data/quoteTemplates'
import { whatsappLink } from '../../data/reminder'
import { IVA_RATE } from '../quoterDraft'
import type { Cot } from './useCotizador'

/** Cliente, entrega, y guardar o mandar la cotización. */
export default function Cliente({ c }: { c: Cot }) {
  const { e, set, business, customers, win, miss, busy, msg, setMsg, form, text } = c
  const { customer, phone, delivery, autoDel, desc, iva, quoteId, byMed } = e
  const navigate = useNavigate()
  const nombreRef = useRef<HTMLInputElement>(null)
  const [tplName, setTplName] = useState<string>()

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setMsg({ ok: true, text: 'Texto copiado.' })
    } catch {
      setMsg({ ok: false, text: 'No se pudo copiar. Usa el botón de WhatsApp.' })
    }
  }

  return (
    <>
    <section className="card form">
      <h2 className="step-h" id="paso-4"><b>4</b>Cliente y entrega</h2>
      <div className="two">
        <label>
          Cliente
          <input ref={nombreRef} list="quoter-customers" value={customer} onChange={(e) => { const quien = customers.find((x) => x.name.localeCompare(e.target.value.trim(), 'es', { sensitivity: 'base' }) === 0); set({ customer: e.target.value, ...(quien && { phone: quien.phone }) }) }} placeholder="Nombre" autoComplete="off" />
          <datalist id="quoter-customers">{customers.map((x) => <option key={x.id} value={x.name} />)}</datalist>
        </label>
        <label>
          WhatsApp <small className="muted">(opcional)</small>
          <input value={phone} onChange={(e) => set({ phone: e.target.value })} inputMode="tel" placeholder="378 123 4567" />
        </label>
      </div>
      <label>
        Entrega aprox.
        <input value={delivery} onChange={(e) => set({ delivery: e.target.value, autoDel: false })} />
        {win && autoDel && <small className="hint">Se puso sola: {windowWhy(win)}. Si la cambias, se queda la tuya.</small>}
      </label>
      {win && !autoDel && <button type="button" className="btn ghost small" onClick={() => set({ autoDel: true })}>Poner la del taller: {win.text}</button>}
      <label>
        Descripción para el cliente
        <input value={desc} onChange={(e) => set({ desc: e.target.value })} placeholder="Ej. color nogal, 6 puertas" />
      </label>
      <label className="check"><input type="checkbox" checked={iva} onChange={(e) => set({ iva: e.target.checked })} /><span>Sumar IVA ({IVA_RATE} %) al precio</span></label>
    </section>

    {miss && <p className="notice bad" role="status">Para guardarla o mandarla falta un dato: {miss}</p>}
    <div className="quoter-actions">
      <button type="button" className="btn primary" disabled={busy || !!miss} onClick={() => void c.guardar({ sinNombre: true })}>{quoteId ? 'Actualizar cotización' : 'Guardar cotización'}</button>
      {(form.type !== 'otro' || form.base) && (tplName === undefined
        ? <button type="button" className="link tpl-save" onClick={() => setTplName('')}>★ Guardar como «mueble de siempre»</button>
        : (
          <div className="tpl-new">
            <input autoFocus value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Nombre, ej. Closet 2.40 con puertas" maxLength={60} />
            <button type="button" className="btn small primary" disabled={!tplName.trim()} onClick={() => void saveTemplate(business, tplName, { form, desc, byMed, ...(e.propio && { propio: e.propio }) }).then(() => { setTplName(undefined); setMsg({ ok: true, text: 'Guardado en «Mis muebles de siempre»: lo encuentras arriba.' }) }, (err) => setMsg({ ok: false, text: err instanceof Error ? err.message : 'No se pudo guardar' }))}>Guardar</button>
            <button type="button" className="btn small ghost" onClick={() => setTplName(undefined)}>Cancelar</button>
          </div>
        ))}
      {miss
        ? <button type="button" className="btn sale" disabled>Enviar por WhatsApp</button>
        : <a className="btn sale" href={whatsappLink(text, phone, business.country)} target="_blank" rel="noopener noreferrer" onClick={() => void c.guardar({ sinNombre: true, envio: true })}>Enviar por WhatsApp</a>}
      <button type="button" className="btn ghost" disabled={!!miss} onClick={() => void copy()}>Copiar texto</button>
    </div>
    {msg && <p className={msg.ok ? 'success' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
    {!customer.trim() && !miss && (quoteId
      ? <p className="notice warn">Quedó como «{phone.trim() || SIN_NOMBRE}»: falta el nombre del cliente. <button type="button" className="link" onClick={() => nombreRef.current?.focus()}>Ponle nombre</button> antes de pasarla a obra y vuelve a guardarla.</p>
      : <small className="muted">Sin el nombre del cliente también se guarda: queda como «{phone.trim() || SIN_NOMBRE}» y se lo pones después.</small>)}
    {quoteId && (
      <div className="quick">
        <button type="button" className="btn ghost" onClick={() => navigate(`/cotizaciones/${quoteId}`)}>Ver la cotización</button>
        <button type="button" className="btn ghost" onClick={c.nueva}>Nueva cotización</button>
      </div>
    )}
    </>
  )
}
