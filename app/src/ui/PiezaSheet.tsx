import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Copy, Move, Redo2, Trash2, Undo2 } from 'lucide-react'
import type { BaseState } from '../data/bases'
import type { BoxRef, DesignLayout } from '../data/design'
import { cambiaCampo, cambiaMedidas, piezaDe, quitaSuelto, type Cambio, type Campo, type Holgura } from '../data/designEdit'
import { lugares, noCaben, noSeToma, tomasDe, type LugarMover, type Toma } from '../data/designMove'
import { cmTexto } from '../data/medida'
import { CampoCm, Contador } from './MedFields'
import { camposEspacio, listaPiezas, otraIgual, quitaPieza } from './piezas'
import { useAtras } from './useAtras'

/** Lo que está elegido en el editor 3D: una pieza, un espacio vacío o la lista de piezas. */
export type Elegido = { t: 'pieza'; ref: BoxRef } | { t: 'espacio'; id: string; /** De cuál de las cajas del mueble es. */ cuerpo?: string } | { t: 'lista' }
type Valor = number | string | null

/** Un dato de una pieza: medida en cm con − y + (de 1 en 1), cuántos, si lleva o cuál. `mal`: por qué no se pudo cambiar. */
export function CampoPieza({ c, onValor, mal }: { c: Campo; onValor: (v: Valor) => void; mal?: string }) {
  const error = mal && <small className="hint error" role="alert">{mal}</small>
  if (c.tipo === 'cuenta') return <div className="pz-campo"><Contador label={c.label} n={Number(c.valor)} min={c.min} max={c.max} onChange={onValor} />{error}</div>
  if (c.tipo === 'si') return <div className="pz-campo"><label className="check"><input type="checkbox" checked={!!Number(c.valor)} onChange={(e) => onValor(e.target.checked ? 1 : 0)} /><span>{c.label}</span></label>{error}</div>
  if (c.tipo === 'opcion') return <div className="pz-campo"><label>{c.label}<select value={c.valor} onChange={(e) => onValor(e.target.value)}>{c.opciones?.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}</select></label>{error}</div>
  const v = Number(c.valor), corto = c.label.replace(/\s*\(.*\)$/, '').toLowerCase()
  // De un centímetro cerrado al siguiente: de 23.4 sube a 24 y baja a 23.
  const tope = c.crece ? Infinity : c.max, paso = (k: 1 | -1) => onValor(Math.max(c.min, Math.min(tope, k > 0 ? Math.floor(v / 10 + 1.0001) * 10 : Math.ceil(v / 10 - 1.0001) * 10)))
  return (
    <div className="pz-campo" role="group" aria-label={c.label}>
      <span className="pz-tit"><span>{c.label}</span>{c.auto && (c.fijo ? <button type="button" className="chip" aria-label={`Se reparte: ${corto}`} onClick={() => onValor(null)}>Se reparte</button> : <small className="muted">se reparte {/^altura/i.test(c.label) ? 'sola' : 'solo'}</small>)}</span>
      <span className="pz-mide">
        <button type="button" className="btn ghost small" aria-label={`Menos: ${corto}`} disabled={v <= c.min} onClick={() => paso(-1)}>−</button>
        <CampoCm nombre={c.label} mm={v} rango={c.crece ? [Math.min(50, c.min), 3000] : c.max <= 400 ? [5, 400] : [50, Math.max(3000, c.max)]} normal={v || undefined} placeholder="0" alSalir alVacio={() => { if (c.auto) onValor(null); else if (c.min <= 0) onValor(0) }} onChange={onValor} />
        <button type="button" className="btn ghost small" aria-label={`Más: ${corto}`} disabled={v >= tope} onClick={() => paso(1)}>+</button>
      </span>
      {error}
    </div>
  )
}

/** Varios datos juntos. Un cambio que no cabe no se aplica: se dice por qué junto al dato. */
export function CamposPieza({ base, campos, holg, onCambio }: { base: BaseState; campos: Campo[]; holg?: Holgura; onCambio: (r: Cambio) => void }) {
  const [mal, setMal] = useState<{ de: BaseState; k: string; texto: string }>()
  const clave = (c: Campo) => `${c.k} ${c.cuerpo ?? ''} ${c.node ?? ''} ${c.i ?? ''} ${c.label}`
  const pon = (c: Campo, v: Valor) => {
    // Del mueble completo se dice qué es lo que ya no cabe, no solo hasta dónde puede.
    const chico = !c.cuerpo && typeof v === 'number' && (v < c.min || v > c.max) && (c.k === 'ancho' || c.k === 'alto_total' || c.k === 'fondo') ? cambiaMedidas(base, c.k === 'alto_total' ? { total: v } : { [c.k]: v }, holg) : undefined
    const r = cambiaCampo(base, c, v, holg)
    if (r.ok) { setMal(undefined); onCambio(r) } else setMal({ de: base, k: clave(c), texto: [...new Set([...(chico && !chico.ok ? chico.avisos : []), ...r.avisos])].join(' ') })
  }
  return <>{campos.map((c) => <CampoPieza key={clave(c)} c={c} onValor={(v) => pon(c, v)} mal={mal?.de === base && mal.k === clave(c) ? mal.texto : undefined} />)}</>
}

/** Deshacer y Rehacer: van en la barra de abajo y en la hoja de la pieza, para alcanzarlos siempre. */
export function PasosBtns({ undo, redo }: { undo?: () => void; redo?: () => void }) {
  return (
    <span className="pz-pasos">
      <button type="button" className="btn ghost small" aria-label="Deshacer" disabled={!undo} onClick={undo}><Undo2 size={20} aria-hidden /></button>
      <button type="button" className="btn ghost small" aria-label="Rehacer" disabled={!redo} onClick={redo}><Redo2 size={20} aria-hidden /></button>
    </span>
  )
}

/** Los lugares por nombre y, plegado, dónde no cabe y por qué. */
export function Lugares({ base, t, holg, onLugar }: { base: BaseState; t: Toma; holg?: Holgura; onLugar: (l: LugarMover) => void }) {
  const ls = lugares(base, t, holg), nos = noCaben(base, t, holg).filter((x) => !/^Queda igual/.test(x.razon)), alturas = new Set(ls.map((l) => Math.round(l.caja.y))).size > 1, ojo = (l: LugarMover) => [alturas && `a ${cmTexto(Math.round(l.caja.y))} cm del piso`, t.t === 'nuevo' && l.avisos.join(' ')].filter(Boolean).join('. ')
  return (
    <>
      {ls.length > 0 && <ul className="pz-lista" aria-label="Lugares donde cabe">{ls.map((l) => <li key={l.id}><button type="button" onClick={() => onLugar(l)}><span>{l.label}</span>{ojo(l) && <small className="muted">{ojo(l)}</small>}</button></li>)}</ul>}
      {ls.length > 0 && nos.length > 0 && <details className="mini-fold"><summary>Dónde no cabe ({nos.length})</summary><ul className="warn-list">{nos.map((x) => <li key={x.id}>{x.label}: {x.razon}</li>)}</ul></details>}
    </>
  )
}

/** A dónde se puede mover, por nombre: lo mismo que dejar presionada la pieza, para lo que con el dedo no se alcanza. */
function MoverA({ base, t, opciones, holg, onToma, onLugar, onNo }: { base: BaseState; t: Toma; /** Lo demás que se puede tomar desde ahí: el grupo, el espacio, la columna. */ opciones: { t: Toma; label: string }[]; holg?: Holgura; onToma: (t: Toma) => void; onLugar: (l: LugarMover) => void; onNo: () => void }) {
  const no = lugares(base, t, holg).length ? undefined : noSeToma(base, t, holg), es = JSON.stringify(t)
  return (
    <>
      <div className="quick"><button type="button" className="btn ghost small" autoFocus onClick={onNo}><Undo2 size={16} aria-hidden /> No mover</button></div>
      {opciones.length > 1 && <div className="chips wrap" role="group" aria-label="Qué mover">{opciones.map((o) => { const on = JSON.stringify(o.t) === es; return <button key={o.label + JSON.stringify(o.t)} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onToma(o.t)}>{o.label}</button> })}</div>}
      {no ? <p className="notice warn" role="status">{no}</p> : <small className="muted">Escoge a dónde, o toca un lugar verde en el mueble.</small>}
      <Lugares base={base} t={t} holg={holg} onLugar={onLugar} />
    </>
  )
}

/** Lo que lleva un espacio, para su título: «Espacio con 3 cajones». */
const conQue = ({ fill, n }: { fill: string; n: number }) => { const k = Math.max(1, Math.round(n)); return fill === 'cajones' ? ` con ${k > 1 ? `${k} cajones` : 'un cajón'}` : fill === 'repisas' ? ` con ${k > 1 ? `${k} repisas` : 'una repisa'}` : '' }
/** Hoja de abajo con lo que se tocó en el 3D. No tapa el mueble ni bloquea la pantalla: se cambia una medida y se ve ahí mismo. */
export default function PiezaSheet({ base, layout, sel, holg, onSel, onCambio, undo, redo, espacio, mover, onMover, onLugar, agregar, sinOtra, color }: {
  base: BaseState; layout: DesignLayout; sel: Elegido; holg?: Holgura; onSel: (s: Elegido | undefined) => void; onCambio: (r: Cambio, sel?: Elegido) => void
  undo?: () => void; redo?: () => void; /** Qué lleva el espacio y cómo partirlo. */ espacio?: ReactNode
  /** Lo que se está moviendo por nombre. */ mover?: Toma; onMover: (t: Toma | undefined) => void; onLugar: (l: LugarMover) => void
  /** El color de la pieza elegida. */ color?: ReactNode
  /** Lo de «Agregar»: otro igual, algo más o su jaladera. */ agregar?: ReactNode; /** «Poner otro igual» ya está arriba. */ sinOtra?: boolean
}) {
  const [dice, setDice] = useState<{ de: BaseState; texto: string }>(), cuerpo = useRef<HTMLDivElement>(null)
  useAtras(true, () => onSel(undefined))
  const pieza = useMemo(() => (sel.t === 'pieza' ? piezaDe(base, sel.ref, holg) : undefined), [base, sel, holg])
  const region = sel.t === 'espacio' ? [...layout.regions, ...layout.adentro].find((r) => r.id === sel.id && r.cuerpo === sel.cuerpo) : undefined
  const lista = useMemo(() => (sel.t === 'lista' ? listaPiezas(base, layout, holg) : []), [base, layout, sel.t, holg])
  // Cuántas repisas, cajones o puertas lleva el espacio: el mismo dato que al tocar una de ellas.
  const campos = useMemo(() => {
    if (pieza) return pieza.campos
    if (sel.t !== 'espacio' || !region) return []
    const part = ({ repisas: 'repisa', cajones: 'cajon', puerta: 'puerta', puertas: 'puerta', tubo: 'tubo', tubo2: 'tubo' } as const)[region.fill as 'repisas']
    const suyos = part ? piezaDe(base, { node: region.id, part, i: 0, ...(region.cuerpo && { cuerpo: region.cuerpo }) }, holg)?.campos ?? [] : []
    return [...suyos.filter((c) => c.tipo !== 'mm'), ...camposEspacio(base, region.id, holg, region.cuerpo), ...suyos.filter((c) => /^caja_/.test(c.k))]
  }, [pieza, region, sel, base, holg])
  const otra = pieza && sel.t === 'pieza' ? otraIgual(base, sel.ref, holg) : undefined, quita = pieza && sel.t === 'pieza' ? quitaPieza(base, sel.ref, holg) : undefined
  // Una caja completa dentro del mueble (la cajonera de un escritorio, un buró) se quita desde cualquiera de sus tablas.
  const caja = sel.t === 'pieza' && sel.ref.cuerpo ? { nombre: base.design?.cuerpos?.find((c) => c.id === sel.ref.cuerpo)?.n ?? 'esta caja', r: quitaSuelto(base, { part: 'lateral', cuerpo: sel.ref.cuerpo }, holg) } : undefined
  const opciones = useMemo(() => (sel.t === 'pieza' ? tomasDe(base, { ref: sel.ref }) : sel.t === 'espacio' && region ? tomasDe(base, sel) : []), [base, sel, region]), grupo = sel.t === 'pieza' && sel.ref.part === 'cajon' ? opciones.find((o) => o.t.t === 'cajones') : undefined
  const muevela = (t: Toma | undefined) => { setDice(undefined); onMover(t); cuerpo.current?.scrollTo({ top: 0 }) }
  const cm = (mm: number) => cmTexto(Math.round(mm)), titulo = sel.t === 'lista' ? 'Piezas del mueble' : pieza?.nombre ?? (region ? `Espacio${conQue(region)}` : '')
  const mide = pieza ? (['cajon', 'puerta', 'fondo'].includes(pieza.ref.part) ? `${cm(pieza.mide.w)} × ${cm(pieza.mide.h)} cm` : `${cm(pieza.mide.w)} × ${cm(pieza.mide.h)} × ${cm(pieza.mide.d)} cm`) : region ? `${cm(region.w)} × ${cm(region.h)} cm por dentro` : 'Toca una para cambiarla'
  const cambia = (r: Cambio, nuevo?: Elegido) => { if (r.ok) { setDice(r.avisos.length ? { de: r.base, texto: r.avisos.join(' ') } : undefined); onCambio(r, nuevo) } else setDice({ de: base, texto: r.avisos.join(' ') }) }
  const elige = (ref: BoxRef) => { onSel({ t: 'pieza', ref }); cuerpo.current?.scrollTo({ top: 0 }) }
  return (
    <section className="sheet pz-hoja" role="dialog" aria-label={titulo} onKeyDown={(e) => { if (e.key === 'Escape') onSel(undefined) }}>
      <header className="pz-cabeza">
        <span className="grow"><strong>{titulo}</strong><small className="muted">{mide}</small></span>
        <PasosBtns undo={undo} redo={redo} />
        <button type="button" className="btn ghost small" onClick={() => onSel(undefined)}>Listo</button>
      </header>
      <div className="pz-cuerpo" ref={cuerpo}>
        {dice?.de === base && <p className="notice warn" role="status">{dice.texto}</p>}
        {mover ? <MoverA base={base} t={mover} opciones={opciones} holg={holg} onToma={muevela} onLugar={onLugar} onNo={() => muevela(undefined)} /> : <>
        {agregar}
        {lista.map((g) => (
          <div key={g.grupo} role="group" aria-label={g.grupo}>
            <small className="muted">{g.grupo}</small>
            <ul className="pz-lista">{g.piezas.map((p) => <li key={`${p.ref.part} ${p.ref.cuerpo ?? ''} ${p.ref.node ?? ''} ${p.ref.i ?? ''}`}><button type="button" onClick={() => elige(p.ref)}><span>{p.nombre}</span><small className="muted">{p.mide}</small></button></li>)}</ul>
          </div>
        ))}
        <CamposPieza key={sel.t === 'pieza' ? `campos ${sel.ref.part} ${sel.ref.cuerpo} ${sel.ref.node} ${sel.ref.i}` : sel.t === 'espacio' ? `campos ${sel.id}` : 'campos lista'} base={base} campos={campos} holg={holg} onCambio={cambia} />
        {color}
        {pieza?.nota && <small className="muted">{pieza.nota}</small>}
        {((otra && !sinOtra) || quita || caja || opciones.length > 0) && (
          <div className="quick">
            {opciones.length > 0 && <button type="button" className="btn ghost small" onClick={() => muevela(opciones[0].t)}><Move size={16} aria-hidden /> Mover a otro lado</button>}
            {grupo && <button type="button" className="btn ghost small" onClick={() => muevela(grupo.t)}><Move size={16} aria-hidden /> Mover {grupo.label.toLowerCase()}</button>}
            {otra && !sinOtra && <button type="button" className="btn ghost small" onClick={() => cambia(otra, { t: 'pieza', ref: otra.ref })}><Copy size={16} aria-hidden /> Otra igual</button>}
            {quita && <button type="button" className="btn ghost small danger-link" onClick={() => cambia(quita, quita.ok ? { t: 'lista' } : undefined)}><Trash2 size={16} aria-hidden /> Quitar</button>}
            {caja && <button type="button" className="btn ghost small danger-link" onClick={() => cambia(caja.r, caja.r.ok ? { t: 'lista' } : undefined)}><Trash2 size={16} aria-hidden /> Quitar {caja.nombre} completo</button>}
          </div>
        )}
        {espacio}
        {sel.t !== 'lista' && <button type="button" className="link" onClick={() => onSel({ t: 'lista' })}>Ver todas las piezas</button>}
        </>}
      </div>
    </section>
  )
}
