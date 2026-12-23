import { useMemo } from 'react'
import { sellar } from '../../data/carpentry'
import type { Style } from '../../data/library'
import { conId, displayQty, qtyText } from '../../data/quoter'
import QuoterAddOns from '../QuoterAddOns'
import { seEdita } from '../quoterDraft'
import type { Cot } from './useCotizador'

/** Los demás muebles del mismo proyecto (los de «Ajustar el despiece») y si se suman al precio. */
export function Proyecto({ c }: { c: Cot }) {
  const { moreSpecs, project, type, r, money, set } = c, { sumMore } = c.e
  if (!moreSpecs.length || c.solo) return null
  return (
    <div className="grupo">
      <strong>Proyecto de {moreSpecs.length + 1} muebles</strong>
      <label className="check"><input type="checkbox" checked={sumMore} onChange={(e) => set({ sumMore: e.target.checked })} /><span>Sumar al precio los demás muebles del proyecto</span></label>
      {sumMore && (
        <ul className="fixed-paid">
          <li className="row-between"><span>{type.n}</span><strong>{money(r.priceCents)}</strong></li>
          {project.map((e, i) => <li key={i} className="row-between"><span>{e.name} <small className="muted">{e.summary.split(',')[0]}</small></span><strong>{money(e.result.priceCents)}</strong></li>)}
        </ul>
      )}
      <small className="muted">Se agregan y se quitan en «Ajustar el despiece», en «Piezas y hojas».</small>
    </div>
  )
}

const ESTILOS: [string, Style][] = [['Jaladera', { gola: false, pushOpen: false } as Style], ['Gola', { gola: true, pushOpen: false } as Style], ['Push-open', { gola: false, pushOpen: true } as Style], ['Liso', { frente: 'liso' } as Style], ['Shaker', { frente: 'shaker' } as Style]]

/** Todo lo que lleva la cotización, con su precio, y cómo sumarle más. */
export default function Productos({ c }: { c: Cot }) {
  const { cfg, types, mats, over, money, lines, moreSpecs, solo, form, type, r, r0, shownName } = c
  // Los módulos de un proyecto de «Por estilo»: se cambia el estilo de todos de un jalón.
  const modulos = useMemo(() => lines.filter((l) => l.form.base && !l.form.base.design && !l.form.base.kitchen), [lines])
  return (
    <section className={`card cot-productos${lines.length || moreSpecs.length || c.quitado !== undefined ? '' : ' sola'}`}>
        <div className="row-between">
          <h2>En esta cotización</h2>
          {!solo && <button type="button" className="btn ghost small" aria-label="Agregar otro producto" disabled={!!c.miss || !!r0.error || !(form.q > 0) || r.priceCents <= 0 || c.pristine} onClick={c.agregarOtro}>＋ Agregar otro</button>}
        </div>
        <Proyecto c={c} />
        {lines.length > 0 && (
          <ol className="moves quoter-lines">
            {lines.map((l, i) => {
              const id = l.id ?? String(i)
              return (
                <li key={id}>
                  <span>{i + 1}. {l.name} · {qtyText(l.q, l.u)}{l.detail ? <><br /><small className="muted">{l.detail}</small></> : null}</span>
                  <strong className="money">{money(l.priceCents)}</strong>
                  <span className="linea-btns">
                    {seEdita(l) && <button type="button" className="btn ghost small" onClick={() => c.editarLinea(id)} aria-label={`Editar ${l.name}`}>Editar</button>}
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
                <span className="linea-btns"><button type="button" className="btn ghost small" onClick={c.soloLoAgregado} aria-label={`Quitar ${shownName}`}>Quitar</button></span>
              </li>
            )}
          </ol>
        )}
        {c.quitado !== undefined && <p className="note-box row-between" role="status"><span>{c.quitado ? `Quitaste ${c.quitado.toLowerCase()}.` : 'Cambiaste el estilo de todos.'}</span><button type="button" className="btn ghost small" onClick={c.regresarLinea}>Deshacer</button></p>}
        {modulos.length + (!solo && form.base && !form.base.design && !form.base.kitchen ? 1 : 0) > 1 && (
          <details className="mini-fold"><summary>Cambiar el estilo de todos</summary>
            <div className="chips wrap" role="group" aria-label="Estilo de todos los muebles">{ESTILOS.map(([n, st]) => <button key={n} type="button" className="chip" onClick={() => c.estiloDeTodos(st)}>{n}</button>)}</div>
          </details>
        )}
        {solo && <small className="muted">Para sumar otro, elige el mueble arriba.</small>}
        <QuoterAddOns cfg={cfg} types={types} mats={mats} over={over} money={money} onAdd={(more, what, pack) => c.sumar(more.map((l) => conId({ ...l, materialCents: l.materialCents ?? (l.hours ? 0 : l.costCents), form: sellar(l.form, 3) })), what, !!pack)} />
    </section>
  )
}
