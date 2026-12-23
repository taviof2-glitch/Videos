import { useMemo, useState } from 'react'
import { baseTitle, calcBase, defaultValues, fieldCount, fieldMm, fieldShown, fieldWide, MAX_COUNT, MAX_IGUALES, STD_NOTE, templateOf, type BaseState } from '../../data/bases'
import { DESIGN_KEY } from '../../data/design'
import { removeFavorite } from '../../data/favorites'
import { formDeBase } from '../../data/ficha'
import { listTemplates, removeTemplate } from '../../data/quoteTemplates'
import { serviceTitle } from '../../data/services'
import { isVanity, vanitySketch } from '../../data/vanity-sketch'
import FurniturePicker from '../FurniturePicker'
import LiveNum from '../LiveNum'
import Plan2D from '../Plan2D'
import { CON_MODULOS, formDeParte } from '../quoterDraft'
import Sketch from '../Sketch'
import { listaDelBuscador, NEW_KEYS, todoLoCotizable } from './catalogo'
import CocinaCampos from './CocinaCampos'
import MuebleOpciones from './MuebleOpciones'
import type { Cot } from './useCotizador'

/** Qué se cotiza: el buscador, los muebles de siempre y las medidas del mueble con despiece. */
export default function MuebleCampos({ c }: { c: Cot }) {
  const { form, types, e, set } = c
  const todo = useMemo(() => todoLoCotizable(types), [types])
  const items = useMemo(() => listaDelBuscador(todo, c.allQuotes ?? []), [todo, c.allQuotes])
  return (
    <>
      <h2 className="step-h" id="paso-1"><b>1</b>¿Qué vas a cotizar?</h2>
      <FurniturePicker value={form.base && todo.some((i) => i.v === `base:${form.base!.key}`) ? `base:${form.base.key}` : form.type} nombre={form.base?.key === DESIGN_KEY ? c.shownName : undefined} items={items} onPick={c.elegir} />
      <DeSiempre c={c} />
      <h2 className="step-h" id="paso-2"><b>2</b>Medidas y opciones</h2>
      {form.base && !CON_MODULOS.includes(form.base.key) && <Medidas c={c} st={form.base} />}
      <CocinaCampos key={c.vuelta} c={c} />
      {form.base && <MuebleOpciones c={c} />}
      {form.serv && (
        <div className="desk-box">
          <strong>{serviceTitle(form.serv)}</strong>
          <button type="button" className="btn ghost" onClick={() => { set({ serv: form.serv! }); c.setVuelta((n) => n + 1); c.setCambiaServicio(true); c.setTab('servicios') }}>Cambiar sus medidas</button>
        </div>
      )}
      {!!form.parts?.length && (
        <div className="desk-box">
          <strong>{form.parts.length} partidas con un solo precio</strong>
          <ul className="fixed-paid">{form.parts.map((p) => <li key={p.id}>{p.name}</li>)}</ul>
          <button type="button" className="btn ghost small" onClick={() => { c.sumarTrabajos(form.parts!.map((p) => ({ form: formDeParte(p, 0), ...(!p.base && !p.serv && { nombre: p.name }) })), 'cada partida'); set({ partsSnap: undefined, propio: undefined, desc: '', f: { ...e.f, xmat: '0', xhrs: '0' }, soloKey: '*' }) }}>Separarlas para cambiarlas o quitarlas</button>
          <small className="muted">Cada una queda como un producto con su propio precio, al de hoy.</small>
        </div>
      )}
    </>
  )
}

/** «Mis muebles de siempre»: los guardados aquí y los favoritos que se guardaban en Bases, en una sola lista. */
function DeSiempre({ c }: { c: Cot }) {
  const { business } = c, [quitar, setQuitar] = useState(false)
  const lista = [
    ...listTemplates(business).map((t) => ({ k: `t:${t.name}`, n: t.name, usar: () => c.ponerDeSiempre(t.state), borrar: () => removeTemplate(business, t.name) })),
    ...(business.favorites ?? []).flatMap((t) => {
      const st = t.state as BaseState | undefined
      return st?.key && st.values ? [{ k: `f:${t.name}`, n: t.name, usar: () => c.ponerDeSiempre({ form: formDeBase(structuredClone(st), business) }), borrar: () => removeFavorite(business, t.name) }] : []
    }),
  ]
  if (!lista.length && !quitar) return null
  return (
    <div className="tpl">
      <div className="row-between"><strong>Mis muebles de siempre</strong>{lista.length > 0 && <button type="button" className="link" onClick={() => setQuitar(!quitar)}>{quitar ? 'Listo' : 'Quitar'}</button>}</div>
      <div className="chips wrap">
        {lista.map((t) => quitar
          ? <button key={t.k} type="button" className="chip del" onClick={() => void t.borrar()}>✕ {t.n}</button>
          : <button key={t.k} type="button" className="chip" onClick={t.usar}>{t.n}</button>)}
      </div>
    </div>
  )
}

/** Las medidas de un mueble con despiece, con sus avisos, modelos de referencia y dibujo. */
function Medidas({ c, st }: { c: Cot; st: BaseState }) {
  const { cfg, business, e, set } = c, t = templateOf(st.key)
  const br = useMemo(() => { try { return calcBase(st, cfg) } catch { return undefined } }, [st, cfg])
  const clave = `houselite-medidas-ok-${st.key}`
  const [, setVisto] = useState(0)
  const revisadas = (() => { try { return localStorage.getItem(clave) === '1' } catch { return true } })()
  const [W, H, D] = t.dims({ ...defaultValues(t), ...st.values })
  const boceto = isVanity(st.key) ? vanitySketch(st) : undefined
  return (
    <>
      {NEW_KEYS.has(st.key) && !revisadas && (
        <p className="note-box" role="note">Este mueble trae medidas estándar. Revísalas contra lo que tú fabricas antes de cortar. <button type="button" className="link" onClick={() => { try { localStorage.setItem(clave, '1') } catch { /* sin espacio */ } setVisto((n) => n + 1) }}>Ya las revisé</button></p>
      )}
            <div className="two fields">
              {t.fields.filter((fd) => fieldShown(fd, st.values)).map((fd) => (
                <label key={fd.k} className={fieldWide(fd) ? 'wide' : undefined}>
                  <span>{fd.label}{fieldMm(fd) && <small className="muted"> (mm)</small>}</span>
                  {fd.choices ? (
                    <select value={st.values[fd.k] ?? fd.def} onChange={(e) => c.ponerMueble({ ...st, values: { ...st.values, [fd.k]: Number(e.target.value) } })}>
                      {fd.choices.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  ) : (
                    <LiveNum value={st.values[fd.k] ?? fd.def} inputMode="numeric" aria-invalid={c.issues[fd.k]?.level === 'error' || undefined} onChange={(n) => c.ponerMueble({ ...st, values: { ...st.values, [fd.k]: fieldCount(fd) ? Math.min(n, fd.max ?? MAX_COUNT) : n } })} />
                  )}
                  {c.issues[fd.k]
                    ? <small className={`hint ${c.issues[fd.k].level === 'error' ? 'error' : 'field-warn'}`} role={c.issues[fd.k].level === 'error' ? 'alert' : 'note'}>{c.issues[fd.k].text}</small>
                    : !fd.choices && fieldMm(fd) && (st.values[fd.k] ?? fd.def) > 0 && <small className="muted mm-eq">= {(st.values[fd.k] ?? fd.def) / 10} cm</small>}
                </label>
              ))}
              <label>
                ¿Cuántos iguales?
                <LiveNum value={st.opts.iguales || 1} inputMode="numeric" onChange={(n) => c.ponerMueble({ ...st, opts: { ...st.opts, iguales: Math.max(1, Math.min(MAX_IGUALES, Math.round(n) || 1)) } })} />
              </label>
            </div>
      {!!t.presets?.length && (
        <div className="chips wrap" role="group" aria-label="Medidas comunes">
          {t.presets.map((ps) => <button key={ps.name} type="button" className="chip" onClick={() => c.ponerMueble({ ...st, values: { ...st.values, ...ps.v } })}>{ps.name}</button>)}
        </div>
      )}
      {br && <small className="muted">{Math.round(br.m2 * 100) / 100} m² de tablero en piezas{br.porMetro ? ' · a tu precio por metro, mueble completo' : br.precio == null ? '' : t.lista || t.ref ? ' · precio amarrado a tu precio de lista' : ` · a $${cfg.m2Precio.toLocaleString('es-MX')} el m², más herrajes y trabajo que pasen del ${cfg.m2Herr} %`}</small>}
      {br?.built.notes.filter((n) => n.startsWith(STD_NOTE)).map((n) => <p key={n} className="notice warn" role="note">{n.slice(STD_NOTE.length)}</p>)}
      {br && W > 0 && H > 0 && <details className="mini-fold" open><summary>Dibujo con medidas</summary><Plan2D width={W} height={H} depth={D || 400} doors={br.built.puertas} drawers={br.built.cajones} front={br.built.front} title={baseTitle(st)} business={business.name} customer={e.customer} /></details>}
      {boceto && (
        <>
          <Sketch drawing={{ title: baseTitle(st), sketch: boceto }} />
          <label className="check"><input type="checkbox" checked={e.withSketch} onChange={(ev) => set({ withSketch: ev.target.checked })} /><span>Incluir el boceto en la cotización (imagen y PDF)</span></label>
        </>
      )}
    </>
  )
}
