import { useEffect, useMemo, useRef, useState } from 'react'
import { Mic, Plus, Square, X } from 'lucide-react'
import { edgeText, type Edges, type Tabla } from '../../data/bases'
import { edgesOf, fmtLen, MAX_QTY, toMm, UNIT_LABEL, type CutPiece, type Unit } from '../../data/cutProject'
import { readPieces, type BadRow } from '../../data/piecesReader'
import { canDictate, useDictation, useVerLoUltimo } from '../dictation'
import PiezaDibujo, { SIN_CANTO, type Cantos } from './PiezaDibujo'

/** Una pieza por agregar, en mm. */
export type Nueva = { n: string; l: number; a: number; q: number; cantos: Cantos; /** Su tablero y cómo va en la hoja, si viene de un mueble o de una obra. */ mat?: Tabla; giro?: CutPiece['giro']; lock?: boolean; material?: string; /** Es un fondo: sin grueso, va en el delgado. */ fondo?: boolean; mdf?: boolean; ranura?: boolean; fiel?: boolean; duda?: string }

/** Lo que se lleva escrito en la caja y todavía no entra a la lista. */
export type Pendiente = { texto: string; una: { l: string; a: string; q: string; n: string }; cantos: Cantos; repite: boolean }

const UNIDAD: Record<Unit, 'mm' | 'cm' | 'pulgada'> = { mm: 'mm', cm: 'cm', in: 'pulgada' }
const num = (s: string) => parseFloat(s.replace(',', '.')) || 0
const piezas = (n: number) => `${n} ${n === 1 ? 'pieza' : 'piezas'}`

/** Lo que se entendió, antes de que entre a la lista: lo dudoso va en amarillo y cada renglón se puede quitar. */
export function VistaPrevia({ titulo, filas, malas = [], unidad, onAgregar, onCancelar }: { titulo: string; filas: Nueva[]; malas?: BadRow[]; unidad: Unit; onAgregar: (f: Nueva[]) => void; onCancelar: () => void }) {
  const [fuera, setFuera] = useState<{ de: Nueva[]; no: number[] }>({ de: filas, no: [] })
  // Si cambia el texto, se vuelve a empezar.
  const no = fuera.de === filas ? fuera.no : []
  const van = filas.filter((_, i) => !no.includes(i)), total = van.reduce((s, x) => s + x.q, 0), dudas = van.filter((x) => x.duda).length
  const f = (mm: number) => fmtLen(mm, unidad)
  return (
    <div className="previa" role="region" aria-label="Revisa antes de agregar">
      <p className="previa-dice" role="status"><strong>{titulo}</strong> {dudas > 0 && <span className="previa-duda">{dudas === 1 ? '1 por revisar' : `${dudas} por revisar`}</span>}</p>
      {/* El botón va arriba de la lista: con el teclado abierto se alcanza sin deslizar. */}
      <div className="previa-hace">
        <button type="button" className="btn primary" disabled={!van.length} onClick={() => onAgregar(van)}><Plus aria-hidden /> Agregar {piezas(total)}</button>
        <button type="button" className="btn ghost" onClick={onCancelar}>Borrar</button>
      </div>
      <ul className="previa-lista">
        {filas.map((x, i) => no.includes(i) ? null : (
          <li key={i} className={x.duda ? 'duda' : ''}>
            <span className="num"><b>{x.q} ×</b> {f(x.l)} × {f(x.a)}</span>
            <span className="previa-nombre">{x.n || 'Pieza'}{Object.values(x.cantos).some(Boolean) && <small> · {edgeText([x.cantos.c1, x.cantos.c2, x.cantos.l1, x.cantos.l2].map((c) => c || '-').join('') as Edges)}</small>}{x.lock && <small> · sin girar</small>}{(x.mdf || x.fondo) && <small> · fondo</small>}{x.material && !(x.fondo && /^fondos?$/i.test(x.material)) && <small> · {x.material}</small>}</span>
            <button type="button" className="icon-btn" aria-label={`Quitar ${x.n || 'pieza'} ${f(x.l)} × ${f(x.a)}`} onClick={() => setFuera({ de: filas, no: [...no, i] })}><X aria-hidden /></button>
            {x.duda && <small className="previa-porque">{x.duda}</small>}
          </li>
        ))}
        {malas.map((m) => <li key={`m${m.fila}`} className="mala"><span className="previa-nombre">«{m.texto.slice(0, 60)}»</span><small className="previa-porque">Renglón {m.fila}: {m.motivo} No se agrega.{m.abajo && <> Las piezas de abajo van en <b>«{m.abajo}»</b>.</>}</small></li>)}
      </ul>
      <small className="muted">Medidas en {UNIT_LABEL[unidad]}: largo × ancho. El largo va con la veta.</small>
    </div>
  )
}

/** Meter piezas: pegar, dictar o escribir la lista (con vista previa), o una por una sin que se cierre el teclado. */
export default function Captura({ unidad, veta, materiales, actual, pendiente, onAgregar }: { /** Lo escrito y sin agregar, para que siga ahí si la caja se quita un momento (al ver «Mis despieces»). */ pendiente?: { current: Pendiente | undefined }; unidad: Unit; /** El material va con veta. */ veta?: boolean; /** Los materiales de la lista (uno por renglón) y el escogido. */ materiales?: string; actual?: string; onAgregar: (f: Nueva[]) => void }) {
  const [habia] = useState(() => pendiente?.current)
  const [texto, setTexto] = useState(habia?.texto ?? '')
  const [una, setUna] = useState(habia?.una ?? { l: '', a: '', q: '', n: '' })
  const [cantos, setCantos] = useState<Cantos>(habia?.cantos ?? SIN_CANTO)
  const [repite, setRepite] = useState(habia?.repite ?? false)
  useEffect(() => { if (pendiente) pendiente.current = { texto, una, cantos, repite } }, [pendiente, texto, una, cantos, repite])
  const [error, setError] = useState('')
  const [campo, setCampo] = useState<'l' | 'a' | 'q' | 'n'>('l')
  const refs = { l: useRef<HTMLInputElement>(null), a: useRef<HTMLInputElement>(null), q: useRef<HTMLInputElement>(null), n: useRef<HTMLInputElement>(null) }
  // Entre pieza y pieza se mide: se aguanta más silencio que al platicar con el asistente.
  const voz = useDictation(setTexto, setTexto, 6000)
  const cajaTexto = useRef<HTMLTextAreaElement>(null)
  useVerLoUltimo(cajaTexto, texto, voz.listening)

  // En milímetros se deja que la lista diga su unidad (72 × 56 casi seguro son cm); si se escogió otra, manda la escogida.
  const leido = useMemo(() => (texto.trim() ? readPieces(texto, { veta, actual, materiales: materiales?.split('\n'), ...(unidad !== 'mm' && { unidad: UNIDAD[unidad] }) }) : undefined), [texto, unidad, veta, materiales, actual])
  const filas = useMemo(() => leido?.piezas.map((p): Nueva => ({ n: p.n, l: p.l, a: p.a, q: p.q, cantos: edgesOf(p.e), fiel: true, ...(p.lock && { lock: true }), ...(p.material && { material: p.material }), ...(p.fondo && { fondo: true }), ...(p.duda && { duda: p.duda }) })) ?? [], [leido])

  const ir = (k: 'l' | 'a' | 'q') => { refs[k].current?.focus(); refs[k].current?.select() }
  const listas = num(una.l) > 0 && num(una.a) > 0
  const agrega = () => {
    const l = toMm(num(una.l), unidad), a = toMm(num(una.a), unidad), q = Math.min(MAX_QTY, Math.max(1, Math.round(num(una.q)) || 1))
    if (!(l > 0)) { setError('Pon el largo.'); return ir('l') }
    if (!(a > 0)) { setError('Pon el ancho.'); return ir('a') }
    onAgregar([{ n: una.n.trim(), l, a, q, cantos, fiel: true }])
    setUna({ l: '', a: repite ? una.a : '', q: '', n: '' })
    if (!repite) setCantos(SIN_CANTO)
    setError('')
    refs.l.current?.focus()
  }
  /** Lo mismo con la tecla del teclado que con el botón «Siguiente». */
  const sigue = () => {
    if (campo === 'l') { if (!(num(una.l) > 0)) { setError('Pon el largo.'); return ir('l') } setError(''); return ir(repite && num(una.a) > 0 ? 'q' : 'a') }
    if (campo === 'a') { if (!(num(una.a) > 0)) { setError('Pon el ancho.'); return ir('a') } setError(''); return ir('q') }
    agrega()
  }
  // Tocar un botón no le quita el cursor al campo: el teclado se queda abierto.
  const quieto = { onPointerDown: (e: React.PointerEvent) => e.preventDefault(), onMouseDown: (e: React.MouseEvent) => e.preventDefault() }
  const caja = (k: 'l' | 'a' | 'q', label: string, extra = {}) => (
    <label><small>{label}</small><input ref={refs[k]} id={`corte-${k}`} value={una[k]} onChange={(e) => { setUna({ ...una, [k]: e.target.value }); setError('') }} onFocus={() => setCampo(k)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); sigue() } }} inputMode="decimal" autoComplete="off" enterKeyHint={k === 'q' ? 'done' : 'next'} {...extra} /></label>
  )

  return (
    <div className="captura">
      <div className="captura-texto">
        <textarea ref={cajaTexto} rows={texto ? 4 : 2} aria-label="Pega, dicta o escribe tus piezas" value={texto} readOnly={voz.listening} onChange={(e) => { setTexto(e.target.value); voz.clearError() }} placeholder={voz.listening ? 'Te escucho… toca ■ al terminar' : 'Pega, dicta o escribe: 720 x 560, 2 laterales'} />
        {canDictate() && <button type="button" className={`icon-btn captura-voz ${voz.listening ? 'on' : ''}`} aria-label={voz.listening ? 'Terminar de dictar' : 'Dictar las piezas'} aria-pressed={voz.listening} onClick={() => voz.toggle(texto)}>{voz.listening ? <Square aria-hidden /> : <Mic aria-hidden />}</button>}
      </div>
      {voz.listening && <button type="button" className="btn ghost" onClick={voz.cancel}>Cancelar el dictado</button>}
      {voz.error && <p className="error" role="alert">{voz.error}</p>}
      {leido ? (
        <VistaPrevia titulo={filas.length ? `Entendí ${piezas(filas.reduce((s, x) => s + x.q, 0))} en ${filas.length} ${filas.length === 1 ? 'renglón' : 'renglones'}.` : 'Todavía no encuentro medidas.'} filas={filas} malas={leido.malas} unidad={unidad} onAgregar={(f) => { voz.cancel(); voz.clearError(); setTexto(''); onAgregar(f) }} onCancelar={() => { voz.cancel(); voz.clearError(); setTexto('') }} />
      ) : (
        <div className="una-pieza">
          <strong>O una por una</strong>
          <div className="una-medidas">{caja('l', `Largo (${UNIT_LABEL[unidad]})`)}{caja('a', `Ancho (${UNIT_LABEL[unidad]})`)}{caja('q', 'Cuántas', { inputMode: 'numeric', placeholder: '1' })}</div>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="una-hace">
            <button type="button" className={`chip ${repite ? 'on' : ''}`} aria-pressed={repite} onClick={() => setRepite(!repite)} {...quieto}>Repetir ancho</button>
            <button type="button" className="btn primary" onClick={sigue} {...quieto}>{(campo === 'q' || campo === 'n') && listas ? <><Plus aria-hidden /> Agregar</> : 'Siguiente'}</button>
          </div>
          <label className="una-nombre"><small>Nombre (si quieres)</small><input ref={refs.n} value={una.n} onChange={(e) => setUna({ ...una, n: e.target.value })} onFocus={() => setCampo('n')} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agrega() } }} placeholder="Ej. Lateral" autoComplete="off" enterKeyHint="done" /></label>
          <small className="muted">Toca la orilla que lleva canto: una vez delgado, dos veces grueso.</small>
          <PiezaDibujo cantos={cantos} onCantos={setCantos} largo={una.l} ancho={una.a} veta={veta} quieto />
        </div>
      )}
    </div>
  )
}
