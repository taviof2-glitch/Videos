import { conId, displayQty, noCaben, qtyText } from '../../data/quoter'
import { sellar } from '../../data/carpentry'
import QuoterAddOns from '../QuoterAddOns'
import { seEdita } from '../quoterDraft'
import type { Cot } from './useCotizador'

/** Los demás muebles del mismo proyecto (se agregan en «Despiece») y si se suman al precio. */
export function Proyecto({ c }: { c: Cot }) {
  const { moreSpecs, project, type, r, money, set } = c, { sumMore } = c.e
  return (
    <>
      {moreSpecs.length > 0 && (
        <div className="desk-box">
          <strong>Proyecto de {moreSpecs.length + 1} muebles</strong>
          <label className="check"><input type="checkbox" checked={sumMore} onChange={(e) => set({ sumMore: e.target.checked })} /><span>Sumar al precio los demás muebles del proyecto</span></label>
          {sumMore && (
            <ul className="fixed-paid">
              <li className="row-between"><span>{type.n}</span><strong>{money(r.priceCents)}</strong></li>
              {project.map((e, i) => <li key={i} className="row-between"><span>{e.name} <small className="muted">{e.summary.split(',')[0]}</small></span><strong>{money(e.result.priceCents)}</strong></li>)}
            </ul>
          )}
          <small className="muted">Los demás muebles se agregan y se quitan en la pestaña «Despiece».</small>
        </div>
      )}
    </>
  )
}

/** El botón que pasa el mueble armado a la lista. */
export function AgregarOtro({ c }: { c: Cot }) {
  const { cfg, acomodo: { shop }, r0, r, form, solo } = c
  const grandes = shop.source === 'propuesto' ? [] : noCaben(cfg, shop.pieces, c.acomodo.veta)
  return (
    <>
      {grandes.length > 0 && <p className="notice warn" role="status">No {grandes.length === 1 ? 'cabe' : 'caben'} en la hoja: {grandes.slice(0, 4).join(', ')}{grandes.length > 4 ? ` y ${grandes.length - 4} más` : ''}. {grandes.length === 1 ? 'Pártela en dos' : 'Pártelas en dos'} o cambia la medida de la hoja en Mis costos.</p>}
      <button type="button" className="btn ghost" disabled={!!c.miss || !!r0.error || !(form.q > 0) || r.priceCents <= 0} onClick={c.agregarOtro}>{solo ? '＋ Agregar otro igual a esta cotización' : '＋ Agregar otro producto a esta cotización'}</button>
    </>
  )
}

/** Todo lo que lleva la cotización: agregados rápidos y la lista de productos con su precio. */
export default function Productos({ c }: { c: Cot }) {
  const { cfg, types, mats, over, money, lines, solo, form, type, r, shownName, setMsg } = c
  return (
    <>
      <QuoterAddOns cfg={cfg} types={types} mats={mats} over={over} money={money} onAdd={(more, what, pack) => c.sumar(more.map((l) => conId({ ...l, materialCents: l.materialCents ?? (l.hours ? 0 : l.costCents), form: sellar(l.form, 3) })), what, !!pack)} />
      {lines.length > 0 && (
        <section className="card">
          <h2>Productos de esta cotización</h2>
          <ol className="moves quoter-lines">
            {lines.map((l, i) => {
              const id = l.id ?? String(i)
              return (
                <li key={id}>
                  <span>{i + 1}. {l.name} · {qtyText(l.q, l.u)}{l.detail ? <><br /><small className="muted">{l.detail}</small></> : null}</span>
                  <strong className="money">{money(l.priceCents)}</strong>
                  <span className="linea-btns">
                    {seEdita(l) && <button type="button" className="btn ghost small" onClick={() => c.editarLinea(id)} aria-label={`Cambiar ${l.name}`}>Cambiar</button>}
                    <button type="button" className="btn ghost small" onClick={() => c.duplicarLinea(id)} aria-label={`Duplicar ${l.name}`}>Duplicar</button>
                    <button type="button" className="btn ghost small" onClick={() => c.quitarLinea(id)} aria-label={`Quitar ${l.name}`}>Quitar</button>
                  </span>
                </li>
              )
            })}
            {!solo && (
              <li>
                <span><strong>{lines.length + 1}. El que estás armando:</strong> {shownName} · {qtyText(displayQty(form), type.u)}</span>
                <strong className="money">{money(r.priceCents)}</strong>
                <span className="linea-btns"><button type="button" className="btn ghost small" onClick={() => { c.soloLoAgregado(); setMsg({ ok: true, text: `Quitaste ${shownName.toLowerCase()}: la cotización lleva solo lo de la lista.` }) }} aria-label={`Quitar ${shownName}`}>Quitar</button></span>
              </li>
            )}
          </ol>
          {solo && <button type="button" className="btn ghost" onClick={() => { setMsg({ ok: true, text: 'Elige arriba el siguiente producto.' }); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>＋ Armar otro producto</button>}
          <small className="muted">{solo ? 'La cotización lleva solo estos productos. Para sumar otro, elige el mueble arriba o cambia sus medidas.' : 'El precio de arriba ya es la suma de todos. El mensaje y la cotización guardada llevan cada producto con su precio.'}</small>
        </section>
      )}
    </>
  )
}
