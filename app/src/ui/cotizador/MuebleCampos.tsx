import { esNotaFijo } from '../../data/altos'
import { AvisoFijo } from '../ClosetPrecio'
import { Star } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import { altosDe, calcBase, fieldCount, fieldMm, fieldShown, fieldWide, opcionesDe, CON_BANCO, CON_CAJ50, enBanco, MAX_COUNT, MAX_IGUALES, STD_NOTE, templateOf, type BaseState, type Field } from '../../data/bases'
import { DESIGN_KEY } from '../../data/design'
import { removeFavorite } from '../../data/favorites'
import { formDeBase } from '../../data/ficha'
import { cmTexto, rangoDe } from '../../data/medida'
import { listTemplates, removeTemplate, saveTemplate } from '../../data/quoteTemplates'
import { useCan } from '../actor'
import AltoPatas, { PreguntaPatas } from '../AltoPatas'
import FurniturePicker from '../FurniturePicker'
import { CampoCm, ConBanco, Contador } from '../MedFields'
import { altosLigados, conSugerida } from '../patas'
import { CON_MODULOS, formDeParte } from '../quoterDraft'
import ServicioCampos from '../ServicesPanel'
import { listaDelBuscador, NEW_KEYS, serviciosApagados, todoLoCotizable } from './catalogo'
import CocinaCampos from './CocinaCampos'
import type { Cot } from './useCotizador'

/** Lo que casi todos cotizan, mientras no haya guardadas de dónde sacarlo. */
const DE_ENTRADA = ['base:buro', 'closet', 'base:cocina', 'base:comoda', 'base:librero', 'puerta']

/** Qué se cotiza: el mueble puesto con «Cambiar», la estrella de siempre y, recién abierto, lo que más se usa. */
export default function MuebleCampos({ c, porEstilo }: { c: Cot; porEstilo: (cerrar: () => void) => React.ReactNode }) {
  const { form, types, business } = c
  const todo = useMemo(() => todoLoCotizable(types, c.servConf), [types, c.servConf])
  const items = useMemo(() => listaDelBuscador(todo, c.allQuotes ?? []), [todo, c.allQuotes])
  const apagados = useMemo(() => serviciosApagados(c.servConf), [c.servConf]), can = useCan()
  const [guarda, setGuarda] = useState<string>()
  const v = form.base ? `base:${form.base.key}` : form.serv ? `srv:${form.serv.key}` : form.type
  const nuevo = c.pristine && !c.lines.length
  const frecuentes = items.filter((i) => i.g === 'Lo que más cotizas'), rapidos = (frecuentes.length > 2 ? frecuentes : DE_ENTRADA.flatMap((x) => items.find((i) => i.v === x) ?? [])).slice(0, 6)
  return (
    <>
      <div className="cot-mueble">
        <FurniturePicker value={nuevo || c.solo ? '' : v} nombre={nuevo || c.solo ? undefined : form.base?.key === DESIGN_KEY || !items.some((i) => i.v === v) ? c.shownName : undefined} items={items} onPick={c.elegir} arriba={(cerrar) => <DeSiempre c={c} cerrar={cerrar} />} porEstilo={porEstilo} pide={c.pide} apagados={apagados} onEncender={can('balance') ? c.verServicios : undefined} />
        {!nuevo && !c.solo && <button type="button" className="icon-btn" aria-label="Guardar como «mueble de siempre»" title="Guardar como «mueble de siempre»" aria-expanded={guarda !== undefined} onClick={() => setGuarda(guarda === undefined ? c.shownName : undefined)}><Star aria-hidden /></button>}
      </div>
      {guarda !== undefined && (
        <div className="tpl-new">
          <input value={guarda} onChange={(e) => setGuarda(e.target.value)} aria-label="Nombre del mueble de siempre" maxLength={40} />
          <button type="button" className="btn small" disabled={!guarda.trim()} onClick={() => void saveTemplate(business, guarda.trim(), { form, desc: c.e.desc, byMed: c.e.byMed, ...(c.e.propio && { propio: c.e.propio }) }).then(() => { setGuarda(undefined); c.setMsg({ ok: true, text: `«${guarda.trim()}» ya está en tus muebles de siempre.` }) }, () => c.setMsg({ ok: false, text: 'No se pudo guardar.' }))}>Guardar</button>
          <button type="button" className="btn ghost small" onClick={() => setGuarda(undefined)}>No</button>
        </div>
      )}
      {nuevo && (
        <div className="chips wrap" role="group" aria-label={frecuentes.length > 2 ? 'Lo que más cotizas' : 'Para empezar rápido'}>
          {rapidos.map((i) => <button key={i.v} type="button" className="chip" onClick={() => c.elegir(i.v)}>{i.n}</button>)}
        </div>
      )}
      {nuevo && <DeSiempre c={c} />}
    </>
  )
}

/** Las medidas del mueble con despiece, de la cocina, de un servicio o de las partidas de antes. Lo demás está en `TrabajoMedidas`. */
export function MuebleMedidas({ c }: { c: Cot }) {
  const { form, e, set } = c
  return (
    <>
      {form.base && !CON_MODULOS.includes(form.base.key) && <Medidas c={c} st={form.base} />}
      <CocinaCampos key={c.vuelta} c={c} />
      {/* El diseño 3D lleva sus medidas en el diseñador; aquí solo el alto con sus patas. */}
      {!c.solo && form.base?.key === DESIGN_KEY && (altosLigados(form.base) ? <AltoPatas id="cot-alto" st={form.base} issue={c.issues.alto} onChange={c.ponerMueble} /> : <PreguntaPatas st={form.base} onChange={c.ponerMueble} />)}
      {form.serv && <ServicioCampos key={`${form.serv.key} ${c.vuelta}`} c={c} st={form.serv} />}
      {!!form.parts?.length && (
        <>
          <strong>{form.parts.length} partidas con un solo precio</strong>
          <ul className="fixed-paid">{form.parts.map((p) => <li key={p.id}>{p.name}</li>)}</ul>
          <button type="button" className="btn ghost small" onClick={() => { c.sumarTrabajos(form.parts!.map((p) => ({ form: formDeParte(p, 0), ...(!p.base && !p.serv && { nombre: p.name }) })), 'cada partida'); set({ partsSnap: undefined, propio: undefined, desc: '', f: { ...e.f, xmat: '0', xhrs: '0' }, soloKey: '*' }) }}>Separarlas para cambiarlas o quitarlas</button>
          <small className="muted">Cada una queda como un producto con su propio precio, al de hoy.</small>
        </>
      )}
    </>
  )
}

/** «Mis muebles de siempre»: los guardados aquí y los favoritos que se guardaban en Bases, en una sola lista. */
function DeSiempre({ c, cerrar }: { c: Cot; cerrar?: () => void }) {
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
          : <button key={t.k} type="button" className="chip" onClick={() => { cerrar?.(); t.usar() }}>{t.n}</button>)}
      </div>
    </div>
  )
}

/** El mueble no cabe en la hoja: se dice junto a la medida que lo pasa, con su arreglo. */
export function AvisoHoja({ c, k }: { c: Cot; /** La medida a la que va pegado; sin esto, cuando no es de una sola medida. */ k: string }) {
  const x = c.grande
  if (!x || x.k !== k) return null
  // El alto se dice del piso hasta arriba, como está escrito en su campo.
  const st = c.form.base, hasta = k === 'alto' && st ? altosDe({ ...st, values: { ...st.values, alto: x.hasta } }).total : x.hasta
  return (
    <div className="notice warn wide aviso-hoja" role="status">
      <span>No {x.piezas.length === 1 ? 'cabe' : 'caben'} en la hoja: {x.piezas.slice(0, 2).join(', ')}{x.piezas.length > 2 ? ` y ${x.piezas.length - 2} más` : ''}.{!x.k ? ' Cambia las medidas, o la hoja en Mis costos.' : x.luego ? ` Se pasa de ${x.k} y de ${x.luego}: primero baja el ${x.k} y luego arreglas el ${x.luego}.` : !c.enDos && (c.form.partido ? ' Este ya está partido en dos.' : ' No se puede partir en dos.')}</span>
      {x.k && (
        <span className="aviso-btns">
          {c.enDos && <button type="button" className="btn ghost small" onClick={c.partirEnDos}>Partir en 2</button>}
          {x.hasta > 0 && <button type="button" className="btn ghost small" onClick={c.bajarMedida}>{x.luego ? `Bajar el ${x.k} a` : 'Bajar a'} {cmTexto(hasta)}</button>}
        </span>
      )}
    </div>
  )
}

/** Piezas que no caben en la hoja y que no arregla cambiar una medida del mueble (tablas sueltas, otros productos). */
export function SinHoja({ piezas }: { piezas: string[] }) {
  return <p className="notice warn aviso-hoja" role="status">No {piezas.length === 1 ? 'cabe' : 'caben'} en la hoja: {piezas.slice(0, 3).join(', ')}{piezas.length > 3 ? ` y ${piezas.length - 3} más` : ''}. {piezas.length === 1 ? 'Pártela en dos o cambia' : 'Pártelas en dos o cambia'} la medida de la hoja en Mis costos.</p>
}

/** «600×400×400 · 2 cajones» viene en milímetros: aquí todo se dice en centímetros. */
const enCm = (n: string) => n.replace(/\d{3,4}(?:×\d{2,4})+/g, (m) => m.split('×').map((x) => cmTexto(Number(x))).join('×'))

/** Lo raro de una medida, dicho en centímetros. */
function avisoDe(fd: Field, mm: number, issue?: { level: string }): string | undefined {
  if (!issue) return undefined
  if (!(mm > 0)) return `Falta: ${fd.label.toLowerCase()}`
  return issue.level === 'error' ? `Muy chico: ${fd.max === undefined ? `lo menos es ${cmTexto(fd.min ?? 0)}` : `lo normal es de ${cmTexto(fd.min ?? 0)} a ${cmTexto(fd.max)}`} cm.` : `Más de lo normal (${cmTexto(fd.max ?? 0)} cm). Revisa.`
}

/** Lo que ese mueble trae en cero (puertas abajo, cajones de un librero…) va en «Más opciones»: así las medidas caben en un vistazo. */
const deVez = (fd: Field) => fd.def === 0 && !fd.choices
export const conteosDeVez = (st: BaseState) => templateOf(st.key).fields.filter((fd) => fieldShown(fd, st.values) && deVez(fd))

export const sinCero = (t: string) => t.replace(/ \(0 = sin\)$/, '')

/** Un conteo, una medida o una elección del mueble con despiece. */
export function Conteo({ c, st, fd }: { c: Cot; st: BaseState; fd: Field }) {
  const v = st.values[fd.k] ?? fd.def
  if (fieldMm(fd)) return <CampoCm id={`cot-${fd.k}`} label={sinCero(fd.label)} mm={v} rango={rangoDe(fd)} normal={fd.def} aviso={avisoDe(fd, v || (fd.min ?? 1), c.issues[fd.k])} error={c.issues[fd.k]?.level === 'error'} onChange={(mm) => c.ponerValor(st, fd.k, mm)} />
  if (fieldCount(fd)) return <Contador id={`cot-${fd.k}`} label={sinCero(fd.label)} n={v} min={fd.min ?? 0} max={fd.max ?? MAX_COUNT} onChange={(n) => c.ponerValor(st, fd.k, n)} />
  return (
    <label className={fieldWide(fd) ? 'wide' : undefined}>
      <span>{fd.label}</span>
      <select id={`cot-${fd.k}`} value={v} onChange={(e) => c.ponerValor(st, fd.k, Number(e.target.value))}>
        {opcionesDe(fd, c.form.tv ?? 0).map(([x, l]) => <option key={x} value={x}>{l}</option>)}
      </select>
    </label>
  )
}

/** Las medidas de un mueble con despiece, con sus avisos junto a cada campo. */
function Medidas({ c, st }: { c: Cot; st: BaseState }) {
  const { cfg } = c, t = templateOf(st.key)
  const br = useMemo(() => { try { return calcBase(st, cfg) } catch { return undefined } }, [st, cfg])
  const clave = `houselite-medidas-ok-${st.key}`
  const [, setVisto] = useState(0)
  const revisadas = (() => { try { return localStorage.getItem(clave) === '1' } catch { return true } })()
  const ligados = altosLigados(st), pon = (x: BaseState) => { c.visto('alto'); c.ponerMueble(x) }
  const banco = enBanco(st), campos = t.fields.filter((fd) => fieldShown(fd, st.values, c.form.tv ?? 0) && !(banco && fd.k === 'repisas')).map((fd) => (banco && fd.k === 'alto' ? { ...fd, label: 'Alto del hueco' } : fd)), mide = campos.filter((fd) => fieldMm(fd) && !deVez(fd) && !(ligados && fd.k === 'alto')), resto = campos.filter((fd) => !fieldMm(fd))
  const val = (fd: Field) => st.values[fd.k] ?? fd.def
  const tres = mide.length === (ligados ? 2 : 3) && !mide.some((fd) => fd.label.length > 12)
  const avisos = br?.built.notes.filter((n) => n.startsWith(STD_NOTE) && !(c.grande && n.includes('no cabe en una hoja'))) ?? []
  const fijo = br?.built.notes.find(esNotaFijo), aparte = t.fields.some((fd) => fd.k === 'maletero')
  const conteos = (
    <>
        {resto.filter((fd) => !deVez(fd)).map((fd) => <Conteo key={fd.k} c={c} st={st} fd={fd} />)}
        <Contador label="¿Cuántos iguales?" n={st.opts.iguales || 1} min={1} max={MAX_IGUALES} onChange={(n) => c.ponerMueble({ ...st, opts: { ...st.opts, iguales: n } })} />
    </>
  )
  return (
    <>
      {NEW_KEYS.has(st.key) && !revisadas && (
        <p className="cot-otro" role="note"><span>Medidas estándar: revísalas antes de cortar.</span> <button type="button" className="link" onClick={() => { try { localStorage.setItem(clave, '1') } catch { /* sin espacio */ } setVisto((n) => n + 1) }}>Ya las revisé</button></p>
      )}
      <div className={tres && !ligados ? 'three cm-tres' : 'two fields'}>
        {mide.map((fd) => <Fragment key={fd.k}><CampoCm id={`cot-${fd.k}`} label={fd.label} mm={val(fd)} rango={rangoDe(fd)} normal={fd.def} error={c.issues[fd.k]?.level === 'error'} aviso={c.grande?.k === fd.k ? undefined : avisoDe(fd, val(fd), c.issues[fd.k])} onChange={(mm) => c.ponerValor(st, fd.k, mm)} />{c.grande?.k === fd.k && <AvisoHoja c={c} k={fd.k} />}</Fragment>)}
        {ligados ? <AltoPatas id="cot-alto" st={st} issue={c.grande?.k === 'alto' ? undefined : c.issues.alto} onChange={pon} /> : <PreguntaPatas st={st} onChange={pon} />}
        {c.grande && !mide.some((fd) => fd.k === c.grande!.k) && <AvisoHoja c={c} k={c.grande.k} />}
        {!tres && conteos}
      </div>
      {tres && <div className="two fields">{conteos}</div>}
      {!!t.presets?.length && (
        <div className="chips scroll-x" role="group" aria-label="Medidas comunes">
          {t.presets.map((ps) => <button key={ps.name} type="button" className="chip" onClick={() => { c.visto(...Object.keys(ps.v)); c.ponerMueble(conSugerida(st, ps)) }}>{enCm(ps.name)}</button>)}
        </div>
      )}
      {CON_CAJ50.includes(st.key) && (c.form.tv ?? 0) >= 5 && st.values.cajones !== 0 && (
        <label className="check"><input type="checkbox" checked={!!st.opts.caj50} onChange={(e) => c.ponerMueble({ ...st, opts: { ...st.opts, caj50: e.target.checked } })} /><span>Cajonera de 50 cm de ancho</span></label>
      )}
      {CON_BANCO.includes(st.key) && st.values.puertas !== 0 && <ConBanco si={!!st.opts.banco} onChange={(si) => c.ponerMueble({ ...st, opts: { ...st.opts, banco: si || undefined } })} />}
      <AvisoFijo nota={fijo} onAparte={aparte ? () => c.ponerMueble({ ...st, values: { ...st.values, maletero: 2 } }) : undefined} />
      {avisos.length > 0 && <div className="notice warn cot-avisos" role="note">{avisos.map((n) => <span key={n}>{n.slice(STD_NOTE.length)}</span>)}</div>}
    </>
  )
}
