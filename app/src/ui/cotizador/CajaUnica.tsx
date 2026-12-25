import { Camera, Mic, Pencil, Send, Square, X } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { formDeIntent } from '../../data/photoCatalog'
import type { FichaCambio } from '../../data/ficha'
import { canDictate, useDictation, useVerLoUltimo } from '../dictation'
import { RespuestaPedido, usePedido } from '../PhotoQuote'
import { aMedias, apartadasDe, medidasMal, preguntasVivas, tiraDeAhora, type QuoterDraft, type Tira } from '../quoterDraft'
import { DESIGN_KEY } from '../../data/design'
import { dudasDe } from '../piezas'
import { AbreEn3D } from './BotonEn3D'
import type { Cot } from './useCotizador'

/** Una sola caja para pedir: se escribe, se dicta (se manda sola al terminar) o se manda foto. Abajo, lo que se entendió. */
export default function CajaUnica({ c }: { c: Cot }) {
  const { business, tira, lines, solo } = c, campo = useRef<HTMLTextAreaElement>(null)
  const p = usePedido({
    business, products: c.products,
    // El teléfono sin espacio para el buzón: se pone directo.
    onIntent: (i, g) => {
      const q = g.client
      c.cargarAqui({ accion: 'auto', origen: 'foto', items: [formDeIntent(i, business)], entendi: i.label, ...(q && { client: { ...(q.name && { nombre: q.name }), ...(q.phone && { telefono: q.phone }), ...(q.when && { cuando: q.when }), ...(q.address && { direccion: q.address }) } }) })
    },
  })
  const voz = useDictation(p.setText, (t) => { p.setText(t); void p.analyze(undefined, t) })
  useVerLoUltimo(campo, p.text, voz.listening)
  const hay = !!p.text.trim() || p.photos.length > 0
  const corregir = () => { if (!p.text.trim()) p.setText(p.ultimo || tira?.entendi || ''); requestAnimationFrame(() => campo.current?.focus()) }
  return (
    <section className="cot-caja" aria-label="Pedir una cotización">
      <form className="cot-pide" onSubmit={(e) => { e.preventDefault(); voz.clearError(); void p.analyze() }}>
        <textarea ref={campo} rows={hay ? 3 : 1} value={p.text} readOnly={voz.listening} maxLength={6000} aria-label="Escribe, dicta o manda foto" placeholder={voz.listening ? 'Te escucho…' : 'Dime qué cotizar'} onChange={(e) => { p.setText(e.target.value); voz.clearError() }} />
        <label className="icon-btn" title="Tomar o elegir fotos">
          <Camera aria-hidden /><span className="sr-only">Tomar o elegir fotos</span>
          <input type="file" accept="image/*" multiple className="sr-only" disabled={p.lleno} onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; void p.agregar(fs) }} />
        </label>
        {voz.listening && <button type="button" className="icon-btn" aria-label="Cancelar el dictado" title="Cancelar el dictado" onClick={voz.cancel}><X aria-hidden /></button>}
        {hay && !voz.listening
          ? <button key="mandar" type="submit" className="icon-btn cot-manda" disabled={p.busy} aria-label="Cotizar esto" title="Cotizar esto"><Send aria-hidden /></button>
          : canDictate() && <button key="dictar" type="button" className="icon-btn" aria-pressed={voz.listening} aria-label={voz.listening ? 'Terminar de dictar' : 'Dictar'} title={voz.listening ? 'Terminar de dictar' : 'Dictar'} onClick={() => voz.toggle(p.text)}>{voz.listening ? <Square aria-hidden /> : <Mic aria-hidden />}</button>}
      </form>
      {p.photos.length > 0 && (
        <div className="photo-quote-list">
          {p.photos.map((f, i) => (
            <span key={i} className="photo-quote-thumb">
              <img src={f.preview} alt={`Foto ${i + 1} para cotizar`} className="photo-quote-img" />
              <button type="button" className="btn ghost small" aria-label={`Quitar foto ${i + 1}`} onClick={() => p.setPhotos((old) => old.filter((_, j) => j !== i))}><X aria-hidden /></button>
            </span>
          ))}
        </div>
      )}
      {p.photos.length > 0 && !p.busy && <small className="muted">Agrega las medidas si las tienes, o mándala así.</small>}
      {p.busy && <p className="muted" role="status">Viendo qué es y sacando su precio…</p>}
      {voz.error && <p className="error" role="alert">{voz.error}</p>}
      {tira && <TiraEntrada en3D={!solo && (tira.origen === 'foto' || (tira.origen === 'disenador' && c.form.base?.key === DESIGN_KEY)) && tira.lugares.includes('*') && !medidasMal(c) && <AbreEn3D c={c} />} dudas={!solo && tira.lugares.includes('*') ? dudasDe(c.form.base).length : 0} tira={tiraDeAhora(tira, lines, solo ? undefined : c.r.priceCents, business.currency)} preguntas={preguntasVivas(tira, lines, solo ? undefined : c.shownName)} movida={c.movida} onCerrar={c.soltarTira} onDeshacer={c.deshacer} onRecuperar={c.recuperar} onBorrar={c.borrarApartada} onAgregar={c.agregarALaAnterior} onResponder={c.responder} onCorregir={corregir} />}
      <RespuestaPedido business={business} p={p} />
    </section>
  )
}

const TIRA_TITULO: Record<Tira['modo'], string> = { puesto: 'Entendí', nueva: 'Entendí', agregado: 'Lo agregué a tu cotización', cambiado: 'Cambié' }

/** Arriba de Cotizar: qué se entendió, lo que falta por decir (con botones) y cómo regresar a lo de antes. */
function TiraEntrada({ en3D, dudas, tira, preguntas, movida, onCerrar, onDeshacer, onRecuperar, onBorrar, onAgregar, onResponder, onCorregir }: { /** El mueble de la foto se abre de una vez en 3D. */ en3D: ReactNode; /** Cuántas cosas de la foto faltan por confirmar. */ dudas: number; onCorregir: () => void; tira: Tira; preguntas: ReturnType<typeof preguntasVivas>; movida: boolean; onCerrar: () => void; onDeshacer: () => void; onRecuperar: (i: number) => void; onBorrar: (i: number) => void; onAgregar: () => void; onResponder: (i: number, cambios: FichaCambio[]) => void }) {
  const que = tira.modo === 'cambiado' ? tira.cambio?.join(' · ') || tira.entendi : tira.entendi
  const revisar = tira.avisos?.filter((a) => a.nivel !== 'info') ?? [], info = tira.avisos?.filter((a) => a.nivel === 'info') ?? []
  const quien = (d: QuoterDraft) => (typeof d.customer === 'string' && d.customer.trim() ? ` de ${d.customer.trim()}` : '')
  const de = quien(tira.antes), apartadas = apartadasDe(tira)
  // La que se acaba de quitar ya tiene «Deshacer» y «Agregar a la anterior»; las demás se ofrecen siempre.
  const reciente = tira.modo === 'nueva' && !movida && !tira.nota && !tira.previa && aMedias(tira.antes)
  const hayAlgo = !!que || !!tira.nota || !!preguntas.length || !!tira.avisos?.length
  const otras = apartadas.map((a, i) => ({ a, i })).filter(({ i }) => !(reciente && i === 0))
  const fila = ({ a, i }: { a: QuoterDraft; i: number }) => (
    <div key={i} className="price-drift-btns">
      <span>Tu cotización anterior{quien(a)} sigue apartada.{typeof a.resumen === 'string' && <><br /><small className="muted">{a.resumen}</small></>}</span>
      <button type="button" className="btn ghost small" onClick={() => onRecuperar(i)}>{tira.nota && !i ? 'Volver a la otra' : 'Recuperarla'}</button>
      <button type="button" className="btn ghost small" aria-label={`Borrar la cotización apartada${quien(a)}`} onClick={() => onBorrar(i)}>Borrar</button>
    </div>
  )
  if (movida && !que && !apartadas.length) return null
  return (
    <section className="cot-tira price-drift" role="status" aria-label="Lo que llegó al Cotizador">
      {que && <button type="button" className="cot-entendi" title="Toca para corregirlo" onClick={onCorregir}><span><strong>{TIRA_TITULO[tira.modo]}:</strong> {que}.{tira.modo !== 'cambiado' && tira.cambio?.length ? ` ${tira.cambio.join(' · ')}.` : ''}</span><Pencil aria-hidden /></button>}
      {tira.nota && <div>{tira.nota}</div>}
      {revisar.map((a, i) => <div key={i} className="field-warn">{a.texto}</div>)}
      {dudas > 0 && <div className="field-warn">{dudas === 1 ? 'Falta confirmar una cosa: va' : `Faltan ${dudas} cosas por confirmar: van`} en rojo en el 3D.</div>}
      {info.map((a, i) => <small key={i} className="muted">{a.texto}</small>)}
      {preguntas.slice(0, 2).map(({ p, i, de: cual }) => (
        <div key={i}>
          <div>{cual && <><small className="muted">{cual}</small><br /></>}<strong>{p.texto}</strong></div>
          {p.botones.length > 0 && <div className="chips wrap" role="group" aria-label={cual ? `${cual}: ${p.texto}` : p.texto}>{p.botones.map((b) => <button key={b.texto} type="button" className="chip" onClick={() => onResponder(i, b.cambios)}>{b.texto}</button>)}</div>}
        </div>
      ))}
      {tira.modo === 'nueva' && !movida && !tira.nota && !tira.previa && <div>Empecé una cotización nueva. {tira.antes.intacta ? 'Con «Deshacer» vuelves al mueble que estaba.' : tira.antes.clean ? `La${de} sigue guardada sin cambios.` : `La anterior${de} quedó apartada.`}</div>}
      {otras.length === 1 ? fila(otras[0]) : otras.length > 1 && (
        <details className="mini-fold"><summary>Tienes {otras.length} cotizaciones apartadas</summary>{otras.map(fila)}</details>
      )}
      <div className="price-drift-btns">
        {en3D}
        {!movida && !tira.nota && tira.modo === 'nueva' && tira.lugares.length > 0 && !tira.antes.vacio && <button type="button" className="btn ghost small" onClick={onAgregar}>Agregar a la anterior</button>}
        {!movida && (!tira.nota || tira.modo !== 'nueva') && <button type="button" className="btn ghost small" onClick={onDeshacer}>{tira.previa && tira.previa.tira.modo === tira.modo ? 'Deshacer este cambio' : 'Deshacer'}</button>}
        {hayAlgo && <button type="button" className="btn ghost small" onClick={onCerrar}>Cerrar</button>}
      </div>
    </section>
  )
}
