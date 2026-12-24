import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { Check, Loader, Mic, Square, TriangleAlert, Undo2, Volume2 } from 'lucide-react'
import type { SalePlan } from '../data/assistant'
import { confirmables, dichoDePaso, enMarcha, nombreDePaso, porDeshacer, type Lote, type Paso } from '../data/assistantBatch'
import EscogerCard, { type Opcion } from './EscogerCard'
import SaleCard from './SaleCard'

/**
 * Lo que propuso el asistente, paso por paso. Solo guarda al tocar «Confirmar». Una venta sola sale con su tarjeta de siempre
 * (`ventas`: el plan de cada paso, de `repasar` o `agregar`).
 */
export default function LoteCard({ lote, currency, ventas = {}, pideDeshacer = false, onConfirmar, onQuitar, onEscoger, onAbrir, onDeshacer }: {
  lote: Lote
  currency: string
  ventas?: Record<string, SalePlan | undefined>
  /** Lo pidió en la plática: abre de una vez la pregunta. */
  pideDeshacer?: boolean
  /** `visto`: el lote como se está viendo; si ya no es ese, no se guarda. */
  onConfirmar: (visto: Lote, ids: string[]) => Promise<Lote>
  onQuitar: (ids: string[]) => void
  onEscoger: (id: string, campo: string, o: Opcion) => Promise<void>
  /** Tocó el botón que abre WhatsApp o una pantalla. */
  onAbrir: (p: Paso, e: MouseEvent) => void
  onDeshacer: () => Promise<{ hechos: string[]; no: string[] }>
}) {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [pregunta, setPregunta] = useState(pideDeshacer)
  const [pedido, setPedido] = useState(pideDeshacer)
  /** El paso donde se detuvo «Confirmar»: se lleva la pantalla ahí y se dice también junto al botón. */
  const [parado, setParado] = useState<{ id: string }>()
  const caja = useRef<HTMLElement>(null), duda = useRef<HTMLDivElement>(null)
  const [resultado, setResultado] = useState<{ hechos: string[]; no: string[] }>()
  // Lo volvió a pedir con la tarjeta ya en pantalla.
  if (pedido !== pideDeshacer) { setPedido(pideDeshacer); if (pideDeshacer) { setPregunta(true); setResultado(undefined) } }

  useEffect(() => {
    if (!parado) return
    const li = caja.current?.querySelector<HTMLElement>(`[data-paso="${parado.id}"]`)
    li?.scrollIntoView({ block: 'center' })
    li?.focus({ preventScroll: true })
  }, [parado])
  // Se abre hacia abajo, detrás de la caja de texto: hay que subirla para que se vean sus botones.
  const abierta = pregunta && !resultado
  useEffect(() => {
    if (!abierta) return
    duda.current?.focus({ preventScroll: true })
    duda.current?.querySelector('.quick')?.scrollIntoView({ block: 'nearest' })
  }, [abierta])

  const pasos = lote.pasos.filter((p) => p.estado !== 'quitado')
  const listos = confirmables(lote), faltan = pasos.filter((p) => p.estado !== 'hecho')
  const { si, no } = porDeshacer(lote)
  const trabaja = ocupado || enMarcha(lote)

  const haz = async (f: () => Promise<unknown>) => {
    setOcupado(true); setError('')
    try { await f() } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar') } finally { setOcupado(false) }
  }

  const confirma = (ids: string[]) => haz(async () => {
    setParado(undefined)
    // Lo que se deshizo antes ya se leyó: si se queda, tapa el botón para deshacer esto.
    setResultado(undefined)
    const p = (await onConfirmar(lote, ids)).pasos.find((x) => ids.includes(x.id) && x.error && x.estado !== 'hecho' && x.estado !== 'quitado')
    if (p) setParado({ id: p.id })
  })
  const detenido = parado && faltan.find((p) => p.id === parado.id && p.error)

  const avisoFin = resultado && (
    <div role="status" className="lote-fin">
      {resultado.hechos.length > 0 && <><strong>Se deshizo:</strong><ul>{resultado.hechos.map((t, i) => <li key={i}>{t}</li>)}</ul></>}
      {resultado.no.length > 0 && <><strong>Se quedó:</strong><ul>{resultado.no.map((t, i) => <li key={i}>{t}</li>)}</ul></>}
      {!resultado.hechos.length && !resultado.no.length && <p>No había nada que deshacer.</p>}
    </div>
  )
  if (!pasos.length) return avisoFin ? <section className="card form lote" aria-label="Deshacer"><h2>Deshacer</h2>{avisoFin}</section> : null

  const sola = pasos.length === 1 && pasos[0].action.type === 'venta' ? pasos[0] : undefined
  const plan = sola && ventas[sola.id]
  if (sola && plan && (sola.estado === 'pendiente' || (sola.estado === 'haciendo' && trabaja))) return (
    <>
      {sola.error && <p className="error" role="alert">{sola.error}</p>}
      <SaleCard plan={plan} currency={currency} onCancel={() => onQuitar([sola.id])} onEscoger={(o) => onEscoger(sola.id, 'cliente_id', o)}
        onConfirm={async () => {
          const p = (await onConfirmar(lote, [sola.id])).pasos.find((x) => x.id === sola.id)
          // `SaleCard` solo suelta su botón si algo falló.
          if (p?.estado !== 'hecho') throw new Error('No se guardó. Revisa la venta.')
        }} />
    </>
  )

  const titulo = !faltan.length ? 'Listo, quedó guardado' : pasos.length === 1 ? 'Por confirmar' : `${faltan.length === 1 ? 'Falta 1 cosa' : `Faltan ${faltan.length} cosas`} por confirmar`
  return (
    <section ref={caja} className="card form lote" aria-label={titulo} aria-busy={trabaja}>
      <h2>{titulo}</h2>
      <ol className="lote-pasos">
        {pasos.map((p) => (
          <li key={p.id} data-paso={p.id} tabIndex={-1} className={`lote-paso ${p.estado}${p.peligro && p.estado !== 'hecho' ? ' peligro' : ''}`}>
            <PasoVista p={p} varios={pasos.length > 1} trabaja={trabaja} onConfirmar={() => void confirma([p.id])} onQuitar={() => onQuitar([p.id])} onEscoger={(o) => onEscoger(p.id, p.escoger!.campo, o)} onAbrir={(e) => onAbrir(p, e)} />
          </li>
        ))}
      </ol>
      {error && <p className="error" role="alert">{error}</p>}
      {detenido && pasos.length > 1 && <p className="lote-aviso lote-parado" role="status"><TriangleAlert aria-hidden /><span>Me detuve en «{num(detenido)}. {nombreDePaso(detenido)}». Revísalo arriba.</span></p>}
      {listos.length > 1 && (
        <div className="lote-todo">
          <button type="button" className="btn primary" disabled={trabaja} onClick={() => void confirma(listos)}>{trabaja ? 'Guardando…' : `Confirmar ${listos.length === faltan.length ? 'todo' : `los ${listos.length} listos`}`}</button>
          <button type="button" className="btn ghost" disabled={trabaja} onClick={() => onQuitar(faltan.filter((p) => p.estado !== 'haciendo').map((p) => p.id))}>Quitar todo</button>
        </div>
      )}
      {avisoFin}
      {abierta ? (
        <div ref={duda} tabIndex={-1} className="lote-deshacer" role="group" aria-label="Deshacer lo último">
          {si.length > 0 ? <><strong>¿Deshacer esto?</strong><ul>{si.map((p) => <li key={p.id}>{nombreDePaso(p)}</li>)}</ul></> : <p>De lo último no hay nada que se pueda deshacer desde aquí.</p>}
          {no.length > 0 && <><strong>Esto se queda:</strong><ul>{no.map((p) => <li key={p.id}>{nombreDePaso(p)}</li>)}</ul></>}
          {si.some((p) => p.lineas.some((l) => /producto nuevo|^Proveedor nuevo|\(nueva\)$|^Cliente nuevo/.test(l))) && <p className="hint">Lo que se dio de alta de paso (cliente, proveedor, producto o categoría) se queda.</p>}
          <div className="quick">
            <button type="button" className="btn ghost" disabled={trabaja} onClick={() => setPregunta(false)}>{si.length ? 'No' : 'Cerrar'}</button>
            {si.length > 0 && <button type="button" className="btn expense" disabled={trabaja} onClick={() => void haz(async () => { setResultado(await onDeshacer()); setPregunta(false) })}>{trabaja ? 'Deshaciendo…' : 'Sí, deshacer'}</button>}
          </div>
        </div>
      ) : si.length > 0 && !resultado && <button type="button" className="btn ghost small lote-atras" disabled={trabaja} onClick={() => setPregunta(true)}><Undo2 aria-hidden /> Deshacer lo guardado</button>}
    </section>
  )
}

export type SiEstado = 'leyendo' | 'oyendo' | 'guardando'
/** En qué va lo de guardar diciendo «sí»; va fijo junto a la caja de texto. `aviso`: cómo acabó, cuando ya no está oyendo. */
export function SiVoz({ estado, aviso, onParar }: { estado?: SiEstado; aviso: string; onParar: () => void }) {
  if (!estado) return aviso ? <p className="si-voz quieto" role="status">{aviso}</p> : null
  return (
    <div className={`si-voz ${estado}`} role="status">
      {estado === 'leyendo' ? <Volume2 aria-hidden /> : estado === 'oyendo' ? <Mic aria-hidden /> : <Loader aria-hidden />}
      <strong>{estado === 'leyendo' ? 'Te leo lo que se va a guardar…' : estado === 'oyendo' ? 'Di sí para guardar' : 'Guardando…'}</strong>
      {estado !== 'guardando' && <button type="button" className="btn ghost small" onClick={onParar} aria-label={estado === 'leyendo' ? 'Dejar de leer' : 'Dejar de escuchar'}><Square aria-hidden /> Parar</button>}
    </div>
  )
}

const num = (p: Paso) => p.id.slice(1)

function PasoVista({ p, varios, trabaja, onConfirmar, onQuitar, onEscoger, onAbrir }: { p: Paso; varios: boolean; trabaja: boolean; onConfirmar: () => void; onQuitar: () => void; onEscoger: (o: Opcion) => Promise<void>; onAbrir: (e: MouseEvent) => void }) {
  const n = num(p), titulo = p.titulo || 'Cambió: falta volver a verlo'
  // Con varios pasos hay varios botones iguales: cada uno dice de cuál es a quien usa lector de pantalla.
  const de = (boton: string) => (varios ? { 'aria-label': `${boton} ${n}: ${p.titulo ? nombreDePaso(p) : titulo}` } : {})
  if (p.estado === 'hecho') return (
    <div className="lote-hecho">
      <Check aria-hidden />
      <span className="lote-texto">{dichoDePaso(p)}</span>
      {p.link && <Link to={p.link} className="btn ghost small" {...de('Ver')}>Ver</Link>}
    </div>
  )
  if (p.escoger) return <EscogerCard suelta={false} titulo={`${varios ? `${n}. ` : ''}${titulo}`} opciones={p.escoger.opciones} resto={p.lineas.slice(p.escoger.opciones.length)} nombreQuitar={de('Quitar')['aria-label']} disabled={trabaja} onEscoger={onEscoger} onCancelar={onQuitar} />
  const si = p.estado === 'fallo' ? 'Volver a intentar' : p.boton ?? (p.peligro ? 'Sí, borrar' : varios ? 'Confirmar este' : 'Confirmar')
  const aMedias = p.estado === 'haciendo' && !trabaja
  return (
    <>
      <h3>{varios && `${n}. `}{titulo}{p.estado === 'haciendo' && trabaja && <span className="badge muted"><Loader aria-hidden /> Guardando…</span>}</h3>
      <ul className="fixed-paid">{p.lineas.map((l, i) => <li key={i} className="lote-texto">{l}</li>)}</ul>
      {p.peligro && <p className="lote-aviso"><TriangleAlert aria-hidden /><span>{[...p.peligro.arrastra, p.peligro.recuperable ? 'Se puede recuperar en Más → Papelera.' : 'No se puede recuperar.'].join(' ')}</span></p>}
      {aMedias && <p className="lote-aviso"><TriangleAlert aria-hidden /><span>La app se cerró mientras se guardaba. Revisa si se guardó antes de volver a pedirlo.</span></p>}
      {p.error && <p className="error lote-texto" role="alert">{p.error}</p>}
      {aMedias ? <button type="button" className="btn ghost small" onClick={onQuitar} {...de('Ya lo revisé')}>Ya lo revisé</button> : p.estado !== 'haciendo' && (
        <div className="lote-botones">
          <button type="button" className="btn ghost small" disabled={trabaja} onClick={onQuitar} {...de('Quitar')}>Quitar</button>
          {p.open
            ? p.open.external
              ? <a className="btn primary small wrap" href={p.open.href} target="_blank" rel="noopener noreferrer" onClick={onAbrir}>{p.open.label}</a>
              : <Link className="btn primary small wrap" to={p.open.href} onClick={onAbrir}>{p.open.label}</Link>
            : <button type="button" className={`btn small ${p.peligro ? 'expense' : varios ? 'ghost' : 'primary'}`} disabled={trabaja || !p.lineas.length} onClick={onConfirmar} {...de(si)}>{si}</button>}
        </div>
      )}
    </>
  )
}
